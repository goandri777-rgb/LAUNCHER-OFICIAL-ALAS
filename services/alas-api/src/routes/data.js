// POST /data/:module/:table — consultas tipo supabase-js sobre D1.
// POST /rpc/:module/:fn     — funciones propias de cada módulo.
// Solo tablas y columnas registradas; identificadores validados contra el
// esquema real; valores siempre como parámetros (nunca concatenados).
import { foldCase } from '../lib/fold.js'
import { HttpError, json, readJson } from '../lib/http.js'
import { requireModuleAccess, moduleScope } from '../lib/sso.js'
import { DATA_MODULES } from '../data/registry.js'

const MAX_ROWS = 20000
const MAX_WRITE_ROWS = 1000
const MAX_IN = 5000
const DATA_MAX_BYTES = 8 * 1024 * 1024
const OPS = new Set(['select', 'insert', 'update', 'upsert', 'delete', 'version'])
const FILTER_OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/

// Columnas por tabla o vista (PRAGMA), cacheadas por instancia del Worker.
const columnCache = new Map()
async function tableColumns(db, cacheKey, table) {
  if (columnCache.has(cacheKey)) return columnCache.get(cacheKey)
  const { results } = await db.prepare(`PRAGMA table_info("${table}")`).all()
  if (!results.length) throw new HttpError(500, `La tabla ${table} no existe en la base`)
  const cols = new Set(results.map(r => r.name))
  columnCache.set(cacheKey, cols)
  return cols
}

const q = (id) => `"${id}"`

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

function parseColumns(spec, cols, opts) {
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
    ? '*' + named.filter(p => p.alias).map(p => `, ${q(p.col)} AS ${q(p.alias)}`).join('')
    : named.map(p => p.alias ? `${q(p.col)} AS ${q(p.alias)}` : q(p.col)).join(', ')
  return { sqlCols, star, named, embeds }
}

/* ── filtros ─────────────────────────────────────────────────────
   [{ col, op, value }] o [{ or: [...] }] — los IN viajan como un único
   parámetro JSON (D1 admite pocas variables por consulta).              */
function buildWhere(filters, cols, codec) {
  const parts = []
  const args = []
  const inList = (col, values) => {
    if (!Array.isArray(values) || values.length > MAX_IN) throw new HttpError(400, `Filtro in inválido en ${col}`)
    args.push(JSON.stringify(values.map(v => codec.toDb(col, v))))
    return `(SELECT value FROM json_each(?))`
  }
  const one = (f) => {
    const { col, op } = f
    if (!cols.has(col)) throw new HttpError(400, `Columna desconocida: ${col}`)
    if (FILTER_OPS[op]) {
      if (f.value === null) return op === 'neq' ? `${q(col)} IS NOT NULL` : '0'
      args.push(codec.toDb(col, f.value))
      return `${q(col)} ${FILTER_OPS[op]} ?`
    }
    if (op === 'in') return Array.isArray(f.value) && !f.value.length ? '0' : `${q(col)} IN ${inList(col, f.value)}`
    if (op === 'not_in') return Array.isArray(f.value) && !f.value.length ? '1' : `(${q(col)} IS NULL OR ${q(col)} NOT IN ${inList(col, f.value)})`
    if (op === 'is' || op === 'not_is') {
      const not = op === 'not_is' ? 'NOT ' : ''
      if (f.value === null) return `${q(col)} IS ${not}NULL`
      if (f.value === true || f.value === false) return `${q(col)} IS ${not}${f.value ? 1 : 0}`
      throw new HttpError(400, 'is solo admite null, true o false')
    }
    if (op === 'like' || op === 'ilike' || op === 'not_like' || op === 'not_ilike') {
      const not = op.startsWith('not_') ? 'NOT ' : ''
      if (op.endsWith('ilike')) {
        args.push(String(f.value ?? '').toLowerCase())
        return `${foldCase(q(col))} ${not}LIKE ?`
      }
      args.push(String(f.value ?? ''))
      return `${q(col)} ${not}LIKE ?`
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

function buildOrder(order, cols) {
  if (!Array.isArray(order) || !order.length) return ''
  return ' ORDER BY ' + order.map(o => {
    if (!cols.has(o.col)) throw new HttpError(400, `Columna desconocida: ${o.col}`)
    const dir = o.ascending === false ? 'DESC' : 'ASC'
    const nulls = o.nullsFirst === true ? ' NULLS FIRST' : o.nullsFirst === false ? ' NULLS LAST' : ''
    return `${q(o.col)} ${dir}${nulls}`
  }).join(', ')
}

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

export function friendlyDbError(err) {
  const msg = String(err?.message || err)
  if (/UNIQUE constraint failed/i.test(msg)) return new HttpError(409, 'Ya existe un registro con ese valor', { code: '23505' })
  if (/CHECK constraint failed/i.test(msg)) return new HttpError(400, 'Valor no permitido para esa columna', { code: '23514' })
  if (/NOT NULL constraint failed/i.test(msg)) return new HttpError(400, 'Falta un dato obligatorio', { code: '23502' })
  if (/FOREIGN KEY constraint failed/i.test(msg)) return new HttpError(409, 'El registro está relacionado con otro', { code: '23503' })
  return null
}

// Relaciones embebidas: una consulta extra por relación, con IN por JSON.
async function attachEmbeds(env, mod, rows, embeds, parentCols) {
  for (const e of embeds) {
    const { table, local, foreign, many } = e.rel
    const relOpts = mod.tables?.[table]
    if (!relOpts) throw new HttpError(500, `Relación hacia tabla no registrada: ${table}`)
    const db = env[mod.binding]
    const relCols = await tableColumns(db, `${mod.key}.${table}`, table)
    const parsed = parseColumns(e.inner, relCols, relOpts)
    if (parsed.embeds.length) throw new HttpError(400, 'Relaciones anidadas no soportadas')
    if (!parentCols.has(local) || !relCols.has(foreign)) throw new HttpError(500, `Relación mal declarada: ${table}`)
    const keys = [...new Set(rows.map(r => r[local]).filter(v => v !== null && v !== undefined))]
    const codec = makeCodec(relOpts)
    let found = []
    if (keys.length) {
      const extra = parsed.star || parsed.named.some(p => p.col === foreign && !p.alias) ? '' : `, ${q(foreign)} AS "__fk"`
      const sql = `SELECT ${parsed.sqlCols}${extra} FROM ${q(table)} WHERE ${q(foreign)} IN (SELECT value FROM json_each(?))${relOpts.order ? ' ORDER BY ' + relOpts.order : ''}`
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
    await env.DB.batch(tables.map(t => env.DB.prepare(
      `INSERT INTO data_versions (module, tbl, version, updated_at) VALUES (?, ?, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
       ON CONFLICT (module, tbl) DO UPDATE SET version = version + 1, updated_at = excluded.updated_at`,
    ).bind(moduleKey, t)))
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
  const access = await requireModuleAccess(request, env, moduleKey)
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
  const access = await requireModuleAccess(request, env, moduleKey)
  const { mod, db, opts, cacheKey } = resolveTarget(env, moduleKey, table)
  const body = await readJson(request, DATA_MAX_BYTES)
  const op = String(body.op || 'select')
  if (!OPS.has(op)) throw new HttpError(400, 'Operación inválida')

  if (op === 'version') {
    const row = await env.DB.prepare('SELECT version FROM data_versions WHERE module = ? AND tbl = ?').bind(versionKey(moduleKey), table).first()
    return json(200, { ok: true, data: { version: row?.version ?? 0 } })
  }
  if (op !== 'select') assertCanWrite(opts, access, table)

  const cols = await tableColumns(db, cacheKey, table)
  const codec = makeCodec(opts)
  const modInfo = { ...mod, key: moduleKey }

  try {
    if (op === 'select') {
      const parsed = parseColumns(body.columns, cols, opts)
      const where = buildWhere(body.filters, cols, codec)
      const limit = Math.min(Number.isInteger(body.limit) && body.limit >= 0 ? body.limit : MAX_ROWS, MAX_ROWS)
      const offset = Number.isInteger(body.offset) && body.offset > 0 ? body.offset : 0
      // count: 'exact' → total que cumple el filtro; head → solo el total.
      let count = null
      if (body.count === 'exact' || body.count === 'planned' || body.count === 'estimated') {
        const row = await db.prepare(`SELECT COUNT(*) AS n FROM ${q(table)}${where.sql}`).bind(...where.args).first()
        count = row?.n ?? 0
      }
      if (body.head === true) return json(200, { ok: true, data: null, count })
      // Para embeber hace falta la clave local aunque no se haya pedido.
      const hidden = parsed.star ? [] : parsed.embeds
        .map(e => e.rel.local)
        .filter((c, i, a) => a.indexOf(c) === i && !parsed.named.some(p => p.col === c && !p.alias))
      const sqlCols = parsed.sqlCols + hidden.map(c => `, ${q(c)}`).join('')
      const sql = `SELECT ${sqlCols} FROM ${q(table)}${where.sql}${buildOrder(body.order, cols)} LIMIT ? OFFSET ?`
      const { results } = await db.prepare(sql).bind(...where.args, limit, offset).all()
      const rows = results.map(codec.fromDb)
      if (parsed.embeds.length) await attachEmbeds(env, modInfo, rows, parsed.embeds, cols)
      for (const r of rows) for (const c of hidden) delete r[c]
      return json(200, { ok: true, data: rows, count })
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
      const rows = rowsOf(body.values)
      let conflict = null
      if (op === 'upsert') {
        const target = String(body.onConflict || opts.pk || 'id').split(',').map(s => s.trim())
        for (const c of target) if (!cols.has(c)) throw new HttpError(400, `Columna desconocida: ${c}`)
        conflict = { target }
      }
      const defaults = typeof opts.defaults === 'function' ? onlyCols(opts.defaults(access), cols) : {}
      const forced = typeof opts.force === 'function' ? onlyCols(opts.force(access), cols) : {}
      const stmts = rows.map(raw => {
        const row = { ...defaults, ...raw, ...forced }
        const keys = checkWriteCols(row, cols)
        let sql = `INSERT INTO ${q(table)} (${keys.map(q).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`
        if (conflict) {
          const updates = keys.filter(k => !conflict.target.includes(k))
          sql += ` ON CONFLICT (${conflict.target.map(q).join(', ')}) DO `
          sql += body.ignoreDuplicates || !updates.length
            ? 'NOTHING'
            : 'UPDATE SET ' + updates.map(k => `${q(k)} = excluded.${q(k)}`).join(', ')
        }
        return db.prepare(sql + ret).bind(...keys.map(k => codec.toDb(k, row[k])))
      })
      const results = await db.batch(stmts)
      data = returning ? results.flatMap(r => r.results || []).map(codec.fromDb) : null
    } else {
      // update / delete: siempre con filtro, como exige supabase-js.
      if (!Array.isArray(body.filters) || !body.filters.length) {
        throw new HttpError(400, `${op} requiere al menos un filtro`)
      }
      const where = buildWhere(body.filters, cols, codec)
      if (op === 'update') {
        if (!body.values || typeof body.values !== 'object' || Array.isArray(body.values)) throw new HttpError(400, 'Valores inválidos')
        // Las columnas "force" las fija el servidor al insertar: no se pueden reescribir.
        const forcedKeys = typeof opts.force === 'function' ? Object.keys(opts.force(access)) : []
        const values = Object.fromEntries(Object.entries(body.values).filter(([k]) => !forcedKeys.includes(k)))
        if (!Object.keys(values).length) throw new HttpError(400, 'Nada para actualizar')
        const keys = checkWriteCols(values, cols)
        const sql = `UPDATE ${q(table)} SET ${keys.map(k => `${q(k)} = ?`).join(', ')}${where.sql}${ret}`
        const res = await db.prepare(sql).bind(...keys.map(k => codec.toDb(k, values[k])), ...where.args).all()
        data = returning ? res.results.map(codec.fromDb) : null
      } else {
        const res = await db.prepare(`DELETE FROM ${q(table)}${where.sql}${ret}`).bind(...where.args).all()
        data = returning ? res.results.map(codec.fromDb) : null
      }
    }
    if (opts.live) await bumpVersion(env, moduleKey, table)
    return json(200, { ok: true, data })
  } catch (err) {
    if (err instanceof HttpError) throw err
    const friendly = friendlyDbError(err)
    if (friendly) throw friendly
    throw err
  }
}

export { IDENT }
