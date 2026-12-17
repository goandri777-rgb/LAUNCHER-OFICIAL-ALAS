// POST /data/:module/:table — consultas tipo supabase-js sobre D1.
// Solo tablas y columnas registradas; identificadores validados contra el
// esquema real; valores siempre como parámetros (nunca concatenados).
import { HttpError, json, readJson } from '../lib/http.js'
import { requireModuleAccess } from '../lib/sso.js'
import { DATA_MODULES } from '../data/registry.js'

const MAX_ROWS = 10000
const MAX_WRITE_ROWS = 500
const MAX_IN = 500
const OPS = new Set(['select', 'insert', 'update', 'upsert', 'delete'])
const FILTER_OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }

// Columnas por tabla (PRAGMA), cacheadas por instancia del Worker.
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

function resolveTarget(env, moduleKey, table) {
  const mod = DATA_MODULES[moduleKey]
  if (!mod) throw new HttpError(404, 'Módulo sin datos')
  const opts = mod.tables[table]
  if (!opts) throw new HttpError(404, `Tabla no disponible: ${table}`)
  const db = env[mod.binding]
  if (!db) throw new HttpError(500, `Falta el binding ${mod.binding}`)
  return { db, opts, cacheKey: `${moduleKey}.${table}` }
}

function makeCodec(opts) {
  const jsonCols = new Set(opts.json || [])
  const boolCols = new Set(opts.bool || [])
  return {
    toDb(col, v) {
      if (v === undefined) return null
      if (jsonCols.has(col)) return v === null ? null : JSON.stringify(v)
      if (boolCols.has(col) || typeof v === 'boolean') return v === null ? null : (v ? 1 : 0)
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

function columnList(spec, cols) {
  const s = String(spec ?? '*').trim()
  if (s === '*' || s === '') return '*'
  const list = s.split(',').map(x => x.trim()).filter(Boolean)
  for (const c of list) {
    if (!cols.has(c)) throw new HttpError(400, `Columna desconocida: ${c}`)
  }
  return list.map(q).join(', ')
}

// filters: [{ col, op, value }] o [{ or: [{ col, op, value }, ...] }]
function buildWhere(filters, cols, codec) {
  const parts = []
  const args = []
  const one = (f) => {
    const { col, op } = f
    if (!cols.has(col)) throw new HttpError(400, `Columna desconocida: ${col}`)
    if (FILTER_OPS[op]) { args.push(codec.toDb(col, f.value)); return `${q(col)} ${FILTER_OPS[op]} ?` }
    if (op === 'in') {
      if (!Array.isArray(f.value) || f.value.length > MAX_IN) throw new HttpError(400, `Filtro in inválido en ${col}`)
      if (!f.value.length) return '0'
      f.value.forEach(v => args.push(codec.toDb(col, v)))
      return `${q(col)} IN (${f.value.map(() => '?').join(', ')})`
    }
    if (op === 'is') {
      if (f.value === null) return `${q(col)} IS NULL`
      if (f.value === true || f.value === false) return `${q(col)} = ${f.value ? 1 : 0}`
      throw new HttpError(400, 'is solo admite null, true o false')
    }
    if (op === 'not_is') {
      if (f.value === null) return `${q(col)} IS NOT NULL`
      throw new HttpError(400, 'not.is solo admite null')
    }
    if (op === 'like' || op === 'ilike') {
      args.push(String(f.value ?? ''))
      return `lower(${q(col)}) LIKE lower(?)`
    }
    throw new HttpError(400, `Operador no soportado: ${op}`)
  }
  for (const f of filters || []) {
    if (Array.isArray(f.or)) {
      if (!f.or.length || f.or.length > 20) throw new HttpError(400, 'Filtro or inválido')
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

function friendlyDbError(err) {
  const msg = String(err?.message || err)
  if (/UNIQUE constraint failed/i.test(msg)) return new HttpError(409, 'Ya existe un registro con ese valor')
  if (/CHECK constraint failed/i.test(msg)) return new HttpError(400, 'Valor no permitido para esa columna')
  if (/NOT NULL constraint failed/i.test(msg)) return new HttpError(400, 'Falta un dato obligatorio')
  if (/FOREIGN KEY constraint failed/i.test(msg)) return new HttpError(409, 'El registro está relacionado con otro')
  return null
}

export async function query(request, env, { module: moduleKey, table }) {
  await requireModuleAccess(request, env, moduleKey)
  const { db, opts, cacheKey } = resolveTarget(env, moduleKey, table)
  const body = await readJson(request)
  const op = String(body.op || 'select')
  if (!OPS.has(op)) throw new HttpError(400, 'Operación inválida')
  if (op !== 'select' && opts.readOnly) throw new HttpError(403, `La tabla ${table} es de solo lectura`)

  const cols = await tableColumns(db, cacheKey, table)
  const codec = makeCodec(opts)
  const returning = op === 'select' || body.returning === true
  const retCols = columnList(body.columns, cols)
  const ret = returning ? ` RETURNING ${retCols}` : ''

  try {
    if (op === 'select') {
      const where = buildWhere(body.filters, cols, codec)
      const limit = Math.min(Number.isInteger(body.limit) && body.limit >= 0 ? body.limit : MAX_ROWS, MAX_ROWS)
      const offset = Number.isInteger(body.offset) && body.offset > 0 ? body.offset : 0
      const sql = `SELECT ${retCols} FROM ${q(table)}${where.sql}${buildOrder(body.order, cols)} LIMIT ? OFFSET ?`
      const { results } = await db.prepare(sql).bind(...where.args, limit, offset).all()
      return json(200, { ok: true, data: results.map(codec.fromDb) })
    }

    if (op === 'insert' || op === 'upsert') {
      const rows = rowsOf(body.values)
      let conflict = ''
      if (op === 'upsert') {
        const target = String(body.onConflict || opts.pk || 'id').split(',').map(s => s.trim())
        for (const c of target) if (!cols.has(c)) throw new HttpError(400, `Columna desconocida: ${c}`)
        conflict = { target }
      }
      const stmts = rows.map(row => {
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
      const data = returning ? results.flatMap(r => r.results || []).map(codec.fromDb) : null
      return json(200, { ok: true, data })
    }

    // update / delete: siempre con filtro, como exige supabase-js.
    if (!Array.isArray(body.filters) || !body.filters.length) {
      throw new HttpError(400, `${op === 'update' ? 'update' : 'delete'} requiere al menos un filtro`)
    }
    const where = buildWhere(body.filters, cols, codec)
    if (op === 'update') {
      if (!body.values || typeof body.values !== 'object' || Array.isArray(body.values)) throw new HttpError(400, 'Valores inválidos')
      const keys = checkWriteCols(body.values, cols)
      const sql = `UPDATE ${q(table)} SET ${keys.map(k => `${q(k)} = ?`).join(', ')}${where.sql}${ret}`
      const res = await db.prepare(sql).bind(...keys.map(k => codec.toDb(k, body.values[k])), ...where.args).all()
      return json(200, { ok: true, data: returning ? res.results.map(codec.fromDb) : null })
    }
    const res = await db.prepare(`DELETE FROM ${q(table)}${where.sql}${ret}`).bind(...where.args).all()
    return json(200, { ok: true, data: returning ? res.results.map(codec.fromDb) : null })
  } catch (err) {
    if (err instanceof HttpError) throw err
    const friendly = friendlyDbError(err)
    if (friendly) throw friendly
    throw err
  }
}
