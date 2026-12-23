// POST /data/:module/:table — consultas tipo supabase-js sobre D1 o Postgres.
// POST /rpc/:module/:fn     — funciones propias de cada módulo.
// Solo tablas y columnas registradas; identificadores validados contra el
// esquema real; valores siempre como parámetros (nunca concatenados).
//
// Dos motores (src/lib/db/dialect.js): el SQL es común (comillas dobles,
// RETURNING, ON CONFLICT); difieren el esquema (PRAGMA vs pg_catalog), las
// listas JSON (json_each vs jsonb_array_elements_text, con cast al tipo de la
// columna), ilike, `IS` y la detección de errores.
import { foldCase } from '../lib/fold.js'
import { HttpError, json, readJson } from '../lib/http.js'
import { requireModuleAccess, assertLentOp, moduleScope } from '../lib/sso.js'
import { DATA_MODULES } from '../data/registry.js'
import { isPostgres, nowIso } from '../lib/db/dialect.js'
import { isUniqueViolation } from '../lib/db/errors.js'
import { jsonListSql, pgCastType } from '../data/sql-json.js'
import { allowedFor } from '../lib/scopes.js'

const MAX_ROWS = 20000
const MAX_WRITE_ROWS = 1000
const MAX_IN = 5000
const DATA_MAX_BYTES = 8 * 1024 * 1024
const OPS = new Set(['select', 'insert', 'update', 'upsert', 'delete', 'version'])
const FILTER_OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/
// Condiciones constantes válidas en los dos motores (Postgres no acepta WHERE 0).
const NEVER = '1 = 0'
const ALWAYS = '1 = 1'

// Identificador entre comillas dobles (SQLite y Postgres). Los nombres ya
// vienen validados contra el esquema real.
const qi = (id) => `"${String(id).replace(/"/g, '""')}"`

/* ── esquema: columnas y tipos ───────────────────────────────────────
   SQLite: PRAGMA table_info. Postgres: pg_catalog, resolviendo la tabla o vista
   con el search_path del módulo (como cualquier nombre sin schema).
   Cacheado por instancia del Worker.                                      */
export function columnsSql(db, table) {
  if (!isPostgres(db)) return { sql: `PRAGMA table_info(${qi(table)})`, args: [] }
  return {
    sql: `SELECT a.attname AS name, format_type(a.atttypid, NULL) AS type
            FROM pg_catalog.pg_attribute a
            JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
           WHERE c.relname::text = ? AND pg_catalog.pg_table_is_visible(c.oid)
             AND c.relkind IN ('r', 'v', 'm', 'p', 'f')
             AND a.attnum > 0 AND NOT a.attisdropped
           ORDER BY a.attnum`,
    args: [table],
  }
}

export function metaFromColumns(results) {
  return {
    cols: new Set(results.map(r => r.name)),
    types: Object.fromEntries(results.map(r => [r.name, String(r.type || '').toLowerCase()])),
  }
}

const metaCache = new Map()
async function tableMeta(db, cacheKey, table) {
  if (metaCache.has(cacheKey)) return metaCache.get(cacheKey)
  const { sql, args } = columnsSql(db, table)
  const { results } = await db.prepare(sql).bind(...args).all()
  if (!results.length) throw new HttpError(500, `La tabla ${table} no existe en la base`)
  const meta = metaFromColumns(results)
  metaCache.set(cacheKey, meta)
  return meta
}

function moduleOf(moduleKey) {
  const mod = DATA_MODULES[moduleKey]
  if (!mod) throw new HttpError(404, 'Módulo sin datos')
  return mod
}

function resolveTarget(env, moduleKey, table) {
  const mod = moduleOf(moduleKey)
  const opts = mod.tables?.[table]
  if (!opts) throw new HttpError(404, `Tabla no disponible: ${table}`)
  const db = env[mod.binding]
  if (!db) throw new HttpError(500, `Falta el binding ${mod.binding}`)
  return { mod, db, opts, cacheKey: `${moduleKey}.${table}` }
}

// Fechas: se guardan siempre como ISO UTC ("2026-12-17T13:00:00.000Z") para que
// comparar y ordenar texto sea correcto aunque el cliente mande -03:00.
function toUtc(v) {
  if (v === null || v === undefined || v === '') return v ?? null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? v : d.toISOString()
}

export function makeCodec(opts = {}) {
  const jsonCols = new Set(opts.json || [])
  const boolCols = new Set(opts.bool || [])
  const tsCols = new Set(opts.ts || [])
  return {
    toDb(col, v) {
      if (v === undefined) return null
      if (jsonCols.has(col)) return v === null ? null : JSON.stringify(v)
      if (boolCols.has(col) || typeof v === 'boolean') return v === null ? null : (v ? 1 : 0)
      if (tsCols.has(col)) return toUtc(v)
      if (v !== null && typeof v === 'object') throw new HttpError(400, `La columna ${col} no acepta objetos`)
      return v
    },
    fromDb(row) {
      for (const c of jsonCols) {
        if (typeof row[c] === 'string') { try { row[c] = JSON.parse(row[c]) } catch {} }
      }
      for (const c of boolCols) if (row[c] === 0 || row[c] === 1) row[c] = row[c] === 1
      return row
    },
  }
}

/* ── columnas y relaciones embebidas ──────────────────────────────
   "id,nombre"                         columnas
   "*, supplier:suppliers(nombre)"     relación 1→1 declarada en el registro
   "*, acuse_detalle(cantidad)"        relación 1→N
   "user:users!fk_name(nombre)"        relación elegida por su nombre (!hint)   */
function splitTop(s) {
  const out = []
  let depth = 0, cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { out.push(cur); cur = '' } else cur += ch
  }
  if (depth !== 0) throw new HttpError(400, 'Paréntesis desbalanceados en select')
  out.push(cur)
  return out.map(x => x.trim()).filter(Boolean)
}

export function parseColumns(spec, cols, opts) {
  const s = String(spec ?? '*').trim() || '*'
  const plain = []
  const embeds = []
  for (const item of splitTop(s)) {
    const m = item.match(/^(?:([A-Za-z_][A-Za-z0-9_]*)\s*:\s*)?([A-Za-z_][A-Za-z0-9_]*)(?:!([A-Za-z_][A-Za-z0-9_]*))?\s*\((.*)\)$/s)
    if (m) {
      const [, alias, name, hint, inner] = m
      const rels = opts.relations || {}
      const rel = (hint && rels[`${name}!${hint}`]) || rels[name]
      if (!rel) throw new HttpError(400, `Relación no disponible: ${name}${hint ? '!' + hint : ''}`)
      embeds.push({ key: alias || name, rel, inner: inner.trim() || '*' })
      continue
    }
    if (item === '*') { plain.push('*'); continue }
    // "col::text" o "alias:col" de PostgREST: se aceptan en su forma simple.
    const simple = item.replace(/::[a-z]+$/i, '')
    const am = simple.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([A-Za-z_][A-Za-z0-9_]*)$/)
    if (am) {
      if (!cols.has(am[2])) throw new HttpError(400, `Columna desconocida: ${am[2]}`)
      plain.push({ col: am[2], alias: am[1] })
      continue
    }
    if (!cols.has(simple)) throw new HttpError(400, `Columna desconocida: ${simple}`)
    plain.push({ col: simple })
  }
  const star = plain.includes('*') || !plain.length
  const named = plain.filter(p => p !== '*')
  const sqlCols = star
    ? '*' + named.filter(p => p.alias).map(p => `, ${qi(p.col)} AS ${qi(p.alias)}`).join('')
    : named.map(p => p.alias ? `${qi(p.col)} AS ${qi(p.alias)}` : qi(p.col)).join(', ')
  return { sqlCols, star, named, embeds }
}

/* ── filtros ─────────────────────────────────────────────────────
   [{ col, op, value }] o [{ or: [...] }] — los IN viajan como un único
   parámetro JSON (D1 admite pocas variables por consulta).
   types: tipo de cada columna (en Postgres: cast de la lista IN y de LIKE).
   Diferencias entre motores:
     ilike    SQLite: lower() + pliegue de acentos y LIKE · Postgres: ILIKE
     like     SQLite: LIKE (no distingue mayúsculas ASCII) · Postgres: LIKE
              (distingue, como PostgREST/supabase-js, para el que se escribieron las apps)
     is       SQLite: `col IS 1` · Postgres: `col IS NOT DISTINCT FROM ?` (el
              parámetro toma el tipo de la columna: sirve para 0/1 y boolean)
   Los valores de eq/gt/… van como parámetro sin tipo: Postgres los convierte al
   tipo de la columna ('5' contra bigint funciona; 'abc' contra bigint da 22P02 → 400). */
export function buildWhere(db, filters, cols, codec, types = {}) {
  const pg = isPostgres(db)
  const parts = []
  const args = []
  const inList = (col, values) => {
    if (!Array.isArray(values) || values.length > MAX_IN) throw new HttpError(400, `Filtro in inválido en ${col}`)
    args.push(JSON.stringify(values.map(v => codec.toDb(col, v))))
    return jsonListSql(db, types[col])
  }
  const one = (f) => {
    const { col, op } = f
    if (!cols.has(col)) throw new HttpError(400, `Columna desconocida: ${col}`)
    const c = qi(col)
    if (FILTER_OPS[op]) {
      if (f.value === null) return op === 'neq' ? `${c} IS NOT NULL` : NEVER
      args.push(codec.toDb(col, f.value))
      return `${c} ${FILTER_OPS[op]} ?`
    }
    if (op === 'in') return Array.isArray(f.value) && !f.value.length ? NEVER : `${c} IN ${inList(col, f.value)}`
    if (op === 'not_in') return Array.isArray(f.value) && !f.value.length ? ALWAYS : `(${c} IS NULL OR ${c} NOT IN ${inList(col, f.value)})`
    if (op === 'is' || op === 'not_is') {
      const not = op === 'not_is' ? 'NOT ' : ''
      if (f.value === null) return `${c} IS ${not}NULL`
      if (f.value === true || f.value === false) {
        const b = f.value ? 1 : 0
        if (!pg) return `${c} IS ${not}${b}`
        args.push(b)
        return `${c} IS ${op === 'not_is' ? '' : 'NOT '}DISTINCT FROM ?`
      }
      throw new HttpError(400, 'is solo admite null, true o false')
    }
    if (op === 'like' || op === 'ilike' || op === 'not_like' || op === 'not_ilike') {
      const not = op.startsWith('not_') ? 'NOT ' : ''
      const ci = op.endsWith('ilike')
      if (pg) {
        args.push(String(f.value ?? ''))
        // LIKE no existe para números/fechas en Postgres: se compara su texto.
        const target = pgCastType(types[col]) ? `CAST(${c} AS text)` : c
        return `${target} ${not}${ci ? 'ILIKE' : 'LIKE'} ?`
      }
      if (ci) {
        args.push(String(f.value ?? '').toLowerCase())
        return `${foldCase(c)} ${not}LIKE ?`
      }
      args.push(String(f.value ?? ''))
      return `${c} ${not}LIKE ?`
    }
    throw new HttpError(400, `Operador no soportado: ${op}`)
  }
  for (const f of filters || []) {
    if (Array.isArray(f.or)) {
      if (!f.or.length || f.or.length > 50) throw new HttpError(400, 'Filtro or inválido')
      parts.push('(' + f.or.map(one).join(' OR ') + ')')
    } else {
      parts.push(one(f))
    }
  }
  return { sql: parts.length ? ' WHERE ' + parts.join(' AND ') : '', args }
}

// Sin nullsFirst cada motor usa su orden: SQLite pone NULL primero en ASC,
// Postgres al final (lo mismo que hacía Supabase, para el que se escribieron
// las apps). Con nullsFirst explícito el resultado es igual en los dos.
export function buildOrder(order, cols) {
  if (!Array.isArray(order) || !order.length) return ''
  return ' ORDER BY ' + order.map(o => {
    if (!cols.has(o.col)) throw new HttpError(400, `Columna desconocida: ${o.col}`)
    const dir = o.ascending === false ? 'DESC' : 'ASC'
    const nulls = o.nullsFirst === true ? ' NULLS FIRST' : o.nullsFirst === false ? ' NULLS LAST' : ''
    return `${qi(o.col)} ${dir}${nulls}`
  }).join(', ')
}

/* ── SQL de lectura y escritura (igual en los dos motores) ── */
export const countSql = (table, where) => `SELECT COUNT(*) AS n FROM ${qi(table)}${where.sql}`

export const selectSql = (table, sqlCols, where, orderSql = '') =>
  `SELECT ${sqlCols} FROM ${qi(table)}${where.sql}${orderSql} LIMIT ? OFFSET ?`

// INSERT simple, o upsert con conflict = { target, updates } (updates vacío → DO NOTHING).
export function insertSql(table, keys, conflict = null, ret = '') {
  let sql = `INSERT INTO ${qi(table)} (${keys.map(qi).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`
  if (conflict) {
    sql += ` ON CONFLICT (${conflict.target.map(qi).join(', ')}) DO `
    sql += conflict.updates.length
      ? 'UPDATE SET ' + conflict.updates.map(k => `${qi(k)} = excluded.${qi(k)}`).join(', ')
      : 'NOTHING'
  }
  return sql + ret
}

export const updateSql = (table, keys, whereSql, ret = '') =>
  `UPDATE ${qi(table)} SET ${keys.map(k => `${qi(k)} = ?`).join(', ')}${whereSql}${ret}`

export const deleteSql = (table, whereSql, ret = '') => `DELETE FROM ${qi(table)}${whereSql}${ret}`

export function embedSql(db, { sqlCols, extra, table, foreign, foreignType, order }) {
  return `SELECT ${sqlCols}${extra} FROM ${qi(table)} WHERE ${qi(foreign)} IN ${jsonListSql(db, foreignType)}${order ? ' ORDER BY ' + order : ''}`
}

// version + 1 calificado: en Postgres `version` solo sería ambiguo con excluded.
export const BUMP_VERSION_SQL = `INSERT INTO data_versions (module, tbl, version, updated_at) VALUES (?, ?, 1, ?)
       ON CONFLICT (module, tbl) DO UPDATE SET version = data_versions.version + 1, updated_at = excluded.updated_at`

function rowsOf(values) {
  const rows = Array.isArray(values) ? values : [values]
  if (!rows.length || rows.length > MAX_WRITE_ROWS) throw new HttpError(400, 'Cantidad de filas inválida')
  for (const r of rows) if (!r || typeof r !== 'object' || Array.isArray(r)) throw new HttpError(400, 'Fila inválida')
  return rows
}

function checkWriteCols(row, cols) {
  const keys = Object.keys(row).filter(k => row[k] !== undefined)
  for (const k of keys) if (!cols.has(k)) throw new HttpError(400, `Columna desconocida: ${k}`)
  if (!keys.length) throw new HttpError(400, 'Fila sin columnas')
  return keys
}

// SQLSTATE de Postgres (code) y mensajes de SQLite → error HTTP con el código
// que devolvía PostgREST. Se mira también err.cause (adaptadores que envuelven).
function pgCode(err) {
  for (let e = err, i = 0; e && i < 5; e = e.cause, i++) {
    const c = e?.code ?? e?.sqlState
    if (typeof c === 'string' && /^[0-9A-Z]{5}$/.test(c)) return c
  }
  return null
}

export function friendlyDbError(err) {
  const msg = String(err?.message || err)
  const code = pgCode(err)
  if (code === '23505' || isUniqueViolation(err) || /UNIQUE constraint failed|duplicate key value violates unique constraint/i.test(msg)) {
    return new HttpError(409, 'Ya existe un registro con ese valor', { code: '23505' })
  }
  if (code === '23514' || /CHECK constraint failed|violates check constraint/i.test(msg)) {
    return new HttpError(400, 'Valor no permitido para esa columna', { code: '23514' })
  }
  if (code === '23502' || /NOT NULL constraint failed|violates not-null constraint/i.test(msg)) {
    return new HttpError(400, 'Falta un dato obligatorio', { code: '23502' })
  }
  if (code === '23503' || /FOREIGN KEY constraint failed|violates foreign key constraint/i.test(msg)) {
    return new HttpError(409, 'El registro está relacionado con otro', { code: '23503' })
  }
  // Postgres es estricto con los tipos (SQLite comparaba cualquier cosa): un
  // texto que no es número/fecha contra una columna numérica/fecha → 400.
  if (code === '22P02' || code === '22007' || code === '22008' || code === '22003') {
    return new HttpError(400, 'Valor con formato inválido para esa columna', { code })
  }
  return null
}

// Relaciones embebidas: una consulta extra por relación, con IN por JSON.
async function attachEmbeds(env, mod, rows, embeds, parentCols) {
  for (const e of embeds) {
    const { table, local, foreign, many } = e.rel
    const relOpts = mod.tables?.[table]
    if (!relOpts) throw new HttpError(500, `Relación hacia tabla no registrada: ${table}`)
    const db = env[mod.binding]
    const relMeta = await tableMeta(db, `${mod.key}.${table}`, table)
    const relCols = relMeta.cols
    const parsed = parseColumns(e.inner, relCols, relOpts)
    if (parsed.embeds.length) throw new HttpError(400, 'Relaciones anidadas no soportadas')
    if (!parentCols.has(local) || !relCols.has(foreign)) throw new HttpError(500, `Relación mal declarada: ${table}`)
    const keys = [...new Set(rows.map(r => r[local]).filter(v => v !== null && v !== undefined))]
    const codec = makeCodec(relOpts)
    let found = []
    if (keys.length) {
      const extra = parsed.star || parsed.named.some(p => p.col === foreign && !p.alias) ? '' : `, ${qi(foreign)} AS ${qi('__fk')}`
      const sql = embedSql(db, { sqlCols: parsed.sqlCols, extra, table, foreign, foreignType: relMeta.types[foreign], order: relOpts.order })
      const res = await db.prepare(sql).bind(JSON.stringify(keys)).all()
      found = res.results.map(codec.fromDb)
    }
    const fkOf = (r) => ('__fk' in r ? r.__fk : r[foreign])
    const groups = new Map()
    for (const r of found) {
      const k = fkOf(r)
      if (!groups.has(k)) groups.set(k, [])
      const copy = { ...r }
      delete copy.__fk
      groups.get(k).push(copy)
    }
    for (const row of rows) {
      const list = groups.get(row[local]) || []
      row[e.key] = many ? list : (list[0] ?? null)
    }
  }
}

/* ── versiones por tabla: el "tiempo real" del cliente compara este número ── */
// Los módulos que comparten despliegue (calendario/inventario) comparten contador.
const versionKey = (moduleKey) => moduleScope(moduleKey)[0]

export async function bumpVersion(env, moduleKey, ...tables) {
  moduleKey = versionKey(moduleKey)
  if (!tables.length) return
  try {
    const db = env.DB
    const now = nowIso()
    await db.batch(tables.map(t => db.prepare(BUMP_VERSION_SQL).bind(moduleKey, t, now)))
  } catch (err) {
    console.error('[alas-api] bumpVersion', err?.message || err)
  }
}

function assertCanWrite(opts, access, table) {
  if (opts.readOnly || opts.view) throw new HttpError(403, `La tabla ${table} es de solo lectura`)
  if (Array.isArray(opts.writeRoles) && !opts.writeRoles.includes(access.user.role)) {
    throw new HttpError(403, 'Tu rol no puede modificar estos datos', { code: '42501' })
  }
}

// POST /rpc/:module/:fn — cada función está escrita a mano en el registro.
const onlyCols = (obj, cols) => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => cols.has(k)))

export async function rpc(request, env, { module: moduleKey, fn }) {
  const access = await requireModuleAccess(request, env, moduleKey, { rpc: fn })
  const mod = moduleOf(moduleKey)
  const handler = mod.rpc?.[fn]
  if (typeof handler !== 'function') throw new HttpError(404, `Función no disponible: ${fn}`, { code: 'PGRST202' })
  const db = mod.binding ? env[mod.binding] : null
  if (mod.binding && !db) throw new HttpError(500, `Falta el binding ${mod.binding}`)
  const body = await readJson(request, DATA_MAX_BYTES)
  const args = body.args && typeof body.args === 'object' && !Array.isArray(body.args) ? body.args : {}
  try {
    const bump = (...tables) => bumpVersion(env, moduleKey, ...tables)
    const data = await handler({ env, db, access, args, request, bump, user: access.user })
    return json(200, { ok: true, data: data === undefined ? null : data })
  } catch (err) {
    if (err instanceof HttpError) throw err
    const friendly = friendlyDbError(err)
    if (friendly) throw friendly
    throw err
  }
}

export async function query(request, env, { module: moduleKey, table }) {
  const access = await requireModuleAccess(request, env, moduleKey, { table })
  const target = resolveTarget(env, moduleKey, table)
  const body = await readJson(request, DATA_MAX_BYTES)
  assertLentOp(access, String(body.op || 'select'))
  return json(200, await execData(env, { ...target, moduleKey, table, body, access }))
}

/* ── ejecución (sin HTTP): exportada para probarla con una base falsa ── */
export async function execData(env, { mod, db, opts, cacheKey, moduleKey, table, body, access }) {
  const op = String(body.op || 'select')
  if (!OPS.has(op)) throw new HttpError(400, 'Operación inválida')

  if (op === 'version') {
    const row = await env.DB.prepare('SELECT version FROM data_versions WHERE module = ? AND tbl = ?').bind(versionKey(moduleKey), table).first()
    return { ok: true, data: { version: Number(row?.version ?? 0) } }
  }
  if (op !== 'select') assertCanWrite(opts, access, table)

  const meta = await tableMeta(db, cacheKey, table)
  const cols = meta.cols
  const codec = makeCodec(opts)
  const modInfo = { ...mod, key: moduleKey }

  // rowScope { col, scope }: el usuario solo ve y toca las filas cuyo valor en `col`
  // está entre los habilitados para él (lib/scopes.js). Sin restricción: null.
  const rs = opts.rowScope
  const allowed = rs ? await allowedFor(env, access, rs.scope) : null
  const scopeFilter = allowed ? [{ col: rs.col, op: 'in', value: allowed }] : []
  const denyValue = (v) => {
    if (allowed && !allowed.includes(v)) {
      throw new HttpError(403, `No tenés habilitado ${v == null || v === '' ? 'ese almacén' : '«' + v + '»'}`, { code: '42501' })
    }
  }

  try {
    if (op === 'select') {
      const parsed = parseColumns(body.columns, cols, opts)
      const where = buildWhere(db, [...(body.filters || []), ...scopeFilter], cols, codec, meta.types)
      const limit = Math.min(Number.isInteger(body.limit) && body.limit >= 0 ? body.limit : MAX_ROWS, MAX_ROWS)
      const offset = Number.isInteger(body.offset) && body.offset > 0 ? body.offset : 0
      // count: 'exact' → total que cumple el filtro; head → solo el total.
      let count = null
      if (body.count === 'exact' || body.count === 'planned' || body.count === 'estimated') {
        const row = await db.prepare(countSql(table, where)).bind(...where.args).first()
        count = Number(row?.n ?? 0)
      }
      if (body.head === true) return { ok: true, data: null, count }
      // Para embeber hace falta la clave local aunque no se haya pedido.
      const hidden = parsed.star ? [] : parsed.embeds
        .map(e => e.rel.local)
        .filter((c, i, a) => a.indexOf(c) === i && !parsed.named.some(p => p.col === c && !p.alias))
      const sqlCols = parsed.sqlCols + hidden.map(c => `, ${qi(c)}`).join('')
      const sql = selectSql(table, sqlCols, where, buildOrder(body.order, cols))
      const { results } = await db.prepare(sql).bind(...where.args, limit, offset).all()
      const rows = results.map(codec.fromDb)
      if (parsed.embeds.length) await attachEmbeds(env, modInfo, rows, parsed.embeds, cols)
      for (const r of rows) for (const c of hidden) delete r[c]
      return { ok: true, data: rows, count }
    }

    const returning = body.returning === true
    let ret = ''
    if (returning) {
      const parsed = parseColumns(body.columns, cols, opts)
      if (parsed.embeds.length) throw new HttpError(400, 'Las escrituras no devuelven relaciones')
      ret = ` RETURNING ${parsed.sqlCols}`
    }

    let data = null
    if (op === 'insert' || op === 'upsert') {
      // Un upsert podría pisar una fila de otro almacén por su clave: con restricción, no.
      if (allowed && op === 'upsert') throw new HttpError(403, 'Operación no permitida con almacenes restringidos', { code: '42501' })
      const rows = rowsOf(body.values)
      let target = null
      if (op === 'upsert') {
        target = String(body.onConflict || opts.pk || 'id').split(',').map(s => s.trim())
        for (const c of target) if (!cols.has(c)) throw new HttpError(400, `Columna desconocida: ${c}`)
      }
      const defaults = typeof opts.defaults === 'function' ? onlyCols(opts.defaults(access), cols) : {}
      const forced = typeof opts.force === 'function' ? onlyCols(opts.force(access), cols) : {}
      const stmts = rows.map(raw => {
        const row = { ...defaults, ...raw, ...forced }
        if (allowed) denyValue(row[rs.col])
        const keys = checkWriteCols(row, cols)
        let conflict = null
        if (target) {
          const updates = body.ignoreDuplicates ? [] : keys.filter(k => !target.includes(k))
          conflict = { target, updates }
        }
        return db.prepare(insertSql(table, keys, conflict, ret)).bind(...keys.map(k => codec.toDb(k, row[k])))
      })
      const results = await db.batch(stmts)
      data = returning ? results.flatMap(r => r.results || []).map(codec.fromDb) : null
    } else {
      // update / delete: siempre con filtro, como exige supabase-js.
      if (!Array.isArray(body.filters) || !body.filters.length) {
        throw new HttpError(400, `${op} requiere al menos un filtro`)
      }
      const where = buildWhere(db, [...body.filters, ...scopeFilter], cols, codec, meta.types)
      if (op === 'update') {
        if (!body.values || typeof body.values !== 'object' || Array.isArray(body.values)) throw new HttpError(400, 'Valores inválidos')
        // Las columnas "force" las fija el servidor al insertar: no se pueden reescribir.
        const forcedKeys = typeof opts.force === 'function' ? Object.keys(opts.force(access)) : []
        const values = Object.fromEntries(Object.entries(body.values).filter(([k]) => !forcedKeys.includes(k)))
        if (!Object.keys(values).length) throw new HttpError(400, 'Nada para actualizar')
        if (allowed && Object.prototype.hasOwnProperty.call(values, rs.col)) denyValue(values[rs.col])
        const keys = checkWriteCols(values, cols)
        const res = await db.prepare(updateSql(table, keys, where.sql, ret)).bind(...keys.map(k => codec.toDb(k, values[k])), ...where.args).all()
        data = returning ? res.results.map(codec.fromDb) : null
      } else {
        const res = await db.prepare(deleteSql(table, where.sql, ret)).bind(...where.args).all()
        data = returning ? res.results.map(codec.fromDb) : null
      }
    }
    if (opts.live) await bumpVersion(env, moduleKey, table)
    return { ok: true, data }
  } catch (err) {
    if (err instanceof HttpError) throw err
    const friendly = friendlyDbError(err)
    if (friendly) throw friendly
    throw err
  }
}

export { IDENT }
