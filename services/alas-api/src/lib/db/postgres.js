// Adaptador Postgres (Supabase) con la API de D1 (ver ./dialect.js para el contrato).
//
// Un binding = un schema (core, flete, mp, …) de la misma base. Cada binding usa un
// pg.Pool propio, creado a nivel de módulo y compartido entre requests (Vercel Fluid y
// el servidor Node reutilizan la instancia). max 3 conexiones, ociosas se cierran a los 10 s.
//
// search_path — dos modos (DATABASE_POOL_MODE; por defecto según el puerto de la URL):
//   · 'session' (puerto 5432: Supavisor en modo sesión o conexión directa):
//       al tomar una conexión del pool por primera vez se ejecuta
//       `SET search_path TO "<schema>", public` y queda fijo mientras viva la conexión.
//       Costo: 1 ida y vuelta por sentencia. Límite: en modo sesión cada conexión del
//       pool ocupa una conexión real de Postgres (en el plan gratis el pool de Supavisor
//       es chico, ~15): 9 schemas × 3 × instancias puede agotarlo.
//   · 'transaction' (puerto 6543: Supavisor en modo transacción):
//       la conexión real cambia entre transacciones, así que un SET de sesión no sirve.
//       Cada sentencia va en `BEGIN; SET LOCAL search_path …` + sentencia + `COMMIT`
//       (3 idas y vueltas). Escala mejor (las conexiones reales se comparten).
//   Recomendado para Vercel: modo sesión (5432 del pooler) mientras el tráfico sea bajo;
//   si aparece "max clients reached in session mode", pasar la URL al 6543 (o fijar
//   DATABASE_POOL_MODE=transaction) sin tocar código.
//
// SSL: siempre (salvo sslmode=disable en la URL, para un Postgres local). Con
// DATABASE_CA_CERT (PEM del certificado de Supabase) se verifica el servidor; sin él,
// la conexión va cifrada pero sin verificar el certificado (como sslmode=require de libpq).
//
// Traducción de SQL (fuera de 'literales', "identificadores", $$dólar$$ y comentarios):
//   ?      → $n   (semántica SQLite: n = mayor índice visto + 1)
//   ?NNN   → $NNN (mismo número = mismo parámetro)
//   `id`   → "id"
// Ojo: los operadores jsonb ?, ?| y ?& no se pueden usar (se tomarían como parámetros):
// usar jsonb_exists / jsonb_exists_any / jsonb_exists_all.

import pg from 'pg'

export const isWorkersRuntime = () =>
  typeof navigator !== 'undefined' && navigator?.userAgent === 'Cloudflare-Workers'

const quoteIdent = s => '"' + String(s).replace(/"/g, '""') + '"'
const isIdentChar = c => c !== undefined && /[A-Za-z0-9_$\u0080-\uffff]/.test(c)

// ── SQL: escáner ───────────────────────────────────────────────────────────

// Recorre el SQL saltando literales, identificadores, dollar-quotes y comentarios.
// onToken(kind, text): 'sql' | 'param' ('?' o '?NNN') | 'ident' (`backtick`, ya en "…") | 'semi'.
function scanSql(sql, onToken) {
  const n = sql.length
  let i = 0
  let start = 0
  const flush = end => { if (end > start) onToken('sql', sql.slice(start, end)) }
  while (i < n) {
    const c = sql[i]
    if (c === "'") {
      // E'…' admite \' ; en '…' normal (standard_conforming_strings) la \ es literal.
      const escapes = (sql[i - 1] === 'E' || sql[i - 1] === 'e') && !isIdentChar(sql[i - 2])
      i++
      while (i < n) {
        if (escapes && sql[i] === '\\') { i += 2; continue }
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") { i += 2; continue }
          i++
          break
        }
        i++
      }
      continue
    }
    if (c === '"') {
      i++
      while (i < n) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') { i += 2; continue }
          i++
          break
        }
        i++
      }
      continue
    }
    if (c === '`') {
      flush(i)
      let j = i + 1
      let name = ''
      while (j < n) {
        if (sql[j] === '`') {
          if (sql[j + 1] === '`') { name += '`'; j += 2; continue }
          j++
          break
        }
        name += sql[j++]
      }
      onToken('ident', quoteIdent(name))
      i = j
      start = i
      continue
    }
    if (c === '-' && sql[i + 1] === '-') {
      while (i < n && sql[i] !== '\n') i++
      continue
    }
    if (c === '/' && sql[i + 1] === '*') {
      // Postgres anida comentarios de bloque.
      let depth = 1
      i += 2
      while (i < n && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') { depth++; i += 2 } else if (sql[i] === '*' && sql[i + 1] === '/') { depth--; i += 2 } else i++
      }
      continue
    }
    if (c === '$' && !isIdentChar(sql[i - 1])) {
      const m = /^\$([A-Za-z_\u0080-\uffff][A-Za-z0-9_\u0080-\uffff]*)?\$/.exec(sql.slice(i, i + 64))
      if (m) {
        const end = sql.indexOf(m[0], i + m[0].length)
        i = end < 0 ? n : end + m[0].length
        continue
      }
    }
    if (c === '?') {
      flush(i)
      let j = i + 1
      while (j < n && sql[j] >= '0' && sql[j] <= '9') j++
      onToken('param', sql.slice(i, j))
      i = j
      start = i
      continue
    }
    if (c === ';') {
      flush(i)
      onToken('semi', ';')
      i++
      start = i
      continue
    }
    i++
  }
  flush(n)
}

const translated = new Map()
const TRANSLATE_CACHE = 1000

// SQL estilo D1 → { text, params } con $n. params = cantidad de valores que espera.
export function translateSql(sql) {
  sql = String(sql)
  const hit = translated.get(sql)
  if (hit) return hit
  let out = ''
  let max = 0
  scanSql(sql, (kind, text) => {
    if (kind !== 'param') { out += text; return }
    const idx = text.length > 1 ? Number(text.slice(1)) : max + 1
    if (!(idx >= 1 && idx <= 32767)) throw new RangeError('D1_ERROR: parámetro inválido ' + text)
    if (idx > max) max = idx
    out += '$' + idx
  })
  const res = Object.freeze({ text: out, params: max })
  if (translated.size >= TRANSLATE_CACHE) translated.delete(translated.keys().next().value)
  translated.set(sql, res)
  return res
}

// Divide un script en sentencias no vacías (solo para contar en exec()).
export function splitStatements(sql) {
  const out = []
  let cur = ''
  scanSql(String(sql), (kind, text) => {
    if (kind === 'semi') { out.push(cur); cur = '' } else cur += text
  })
  out.push(cur)
  return out.map(s => s.trim()).filter(s => s && !/^(?:--[^\n]*\n?|\/\*[\s\S]*?\*\/|\s)*$/.test(s))
}

// ── valores ────────────────────────────────────────────────────────────────

function typeName(v) {
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'array'
  return typeof v === 'object' ? (v.constructor?.name || 'object') : typeof v
}

// Valor JS → parámetro de pg. Mismos tipos que acepta D1.
export function toParam(v) {
  if (v === undefined) throw new TypeError("D1_TYPE_ERROR: Type 'undefined' not supported for value 'undefined'")
  if (v === null) return null
  switch (typeof v) {
    case 'boolean': return v ? 1 : 0
    case 'number':
      if (!Number.isFinite(v)) throw new TypeError(`D1_TYPE_ERROR: Type 'number' not supported for value '${v}'`)
      return v
    case 'bigint': return v.toString()
    case 'string': return v
  }
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(v)) return v
  if (v instanceof ArrayBuffer) return Buffer.from(v)
  if (ArrayBuffer.isView(v)) return Buffer.from(v.buffer, v.byteOffset, v.byteLength)
  // D1 rechaza objetos, arrays y Date; pg los convertiría (JSON, arrays de Postgres, fechas locales).
  throw new TypeError(`D1_TYPE_ERROR: Type '${typeName(v)}' not supported for value '${String(v).slice(0, 40)}'`)
}

// ── tipos devueltos (formato texto) ────────────────────────────────────────

const asIs = v => v
function parseBigNumber(v) {
  const n = Number(v)
  if (Number.isInteger(n) && !Number.isSafeInteger(n)) return v   // int8 > 2^53: texto exacto
  return n
}

// oid → parser. Imita a D1: números como number, fechas como texto, JSON como texto,
// booleanos como 1/0 (en SQLite no hay boolean: el código existente compara con 1/0).
export const PG_TYPE_PARSERS = Object.freeze({
  16: v => (v === 't' || v === 'true' ? 1 : 0), // bool
  20: parseBigNumber,   // int8 (COUNT, bigserial)
  1700: parseBigNumber, // numeric (SUM/AVG de enteros)
  1082: asIs,           // date
  1114: asIs,           // timestamp
  1184: asIs,           // timestamptz
  1083: asIs,           // time
  1266: asIs,           // timetz
  114: asIs,            // json
  3802: asIs,           // jsonb
})

export const PG_TYPES = {
  getTypeParser(oid, format) {
    if (format !== 'binary' && PG_TYPE_PARSERS[oid]) return PG_TYPE_PARSERS[oid]
    return pg.types.getTypeParser(oid, format)
  },
}

// ── errores ────────────────────────────────────────────────────────────────

// Columnas de "Key (a, b)=(valor…)" sin el valor.
export function keyColumnsFromDetail(detail) {
  const m = /^Key \((.*?)\)=\(/s.exec(String(detail || ''))
  return m ? m[1].split(/,\s*/).map(s => s.trim()).filter(Boolean) : []
}

const SQLSTATE = /^[0-9A-Z]{5}$/

// Envuelve un error de pg/PGlite sin arrastrar SQL, valores ni el detalle (Key (…)=(valor),
// "Failing row contains (…)"). Mensaje con prefijo estilo SQLite para que el código que
// hoy busca 'UNIQUE constraint failed' / 'NOT NULL constraint failed' siga funcionando.
export function wrapPgError(err) {
  if (!err || err.alasDialect === 'postgres') return err
  if (typeof err !== 'object') return new Error(String(err))
  const code = typeof err.code === 'string' && err.code ? err.code : 'PG_ERROR'
  const base = String(err.message || err)
  const table = err.table || ''
  let prefix = ''
  if (code === '23505') {
    const cols = keyColumnsFromDetail(err.detail)
    const target = table && cols.length ? cols.map(c => `${table}.${c}`).join(', ') : (err.constraint || table)
    prefix = `UNIQUE constraint failed: ${target} · `
  } else if (code === '23502') {
    prefix = `NOT NULL constraint failed: ${table ? table + '.' : ''}${err.column || ''} · `
  } else if (code === '23503') {
    prefix = 'FOREIGN KEY constraint failed · '
  } else if (code === '23514') {
    prefix = `CHECK constraint failed: ${err.constraint || table} · `
  }
  const e = new Error(`${prefix}${code}: ${base}`)
  e.code = code
  if (SQLSTATE.test(code)) e.sqlState = code
  for (const k of ['constraint', 'table', 'schema', 'column', 'severity', 'routine']) {
    if (err[k]) e[k] = err[k]
  }
  if (code === '23505') e.keyColumns = keyColumnsFromDetail(err.detail)
  e.alasDialect = 'postgres'
  return e
}

// Errores que dejan la conexión inservible (no son de SQL).
export const isConnectionError = err => !err || !SQLSTATE.test(String(err.code || '')) || /^(08|57P0)/.test(String(err.code))

// ── resultados ─────────────────────────────────────────────────────────────

const DML = new Set(['INSERT', 'UPDATE', 'DELETE', 'MERGE'])

// res normalizado: { rows, fields: [{ name }], rowCount, command }
export function toD1Result(res, started) {
  const duration = Date.now() - started
  const rows = Array.isArray(res?.rows) ? res.rows : []
  const dml = DML.has(res?.command)
  const changes = dml ? Number(res.rowCount) || 0 : 0
  let lastRowId = null
  if (dml && rows.length) {
    const last = rows[rows.length - 1]
    if (last && !Array.isArray(last) && last.id !== undefined) lastRowId = last.id
  }
  return {
    success: true,
    results: rows,
    meta: {
      changes,
      last_row_id: lastRowId,
      rows_read: dml ? 0 : rows.length,
      rows_written: changes,
      duration,
      changed_db: changes > 0,
    },
  }
}

// ── statement ──────────────────────────────────────────────────────────────

export class PgPreparedStatement {
  constructor(db, sql, params = []) {
    this._db = db
    this._sql = String(sql)
    this._params = params
    Object.freeze(this)
  }

  bind(...values) {
    return new PgPreparedStatement(this._db, this._sql, values.map(toParam))
  }

  // { text, values } listos para enviar (valida la cantidad de parámetros).
  _query() {
    const { text, params } = translateSql(this._sql)
    if (params !== this._params.length) {
      throw new RangeError(`D1_ERROR: Wrong number of parameter bindings for SQL query (espera ${params}, recibió ${this._params.length})`)
    }
    return { text, values: this._params }
  }

  async all() {
    const q = this._query()
    const started = Date.now()
    const res = await this._db._driver.query(q.text, q.values)
    return toD1Result(res, started)
  }

  async run() { return this.all() }

  async first(col) {
    const { results } = await this.all()
    const row = results[0]
    if (!row) return null
    if (col === undefined) return row
    if (!(col in row)) throw new Error(`D1_COLUMN_NOTFOUND: Column not found (${col})`)
    return row[col]
  }

  async raw({ columnNames = false } = {}) {
    const q = this._query()
    const res = await this._db._driver.query(q.text, q.values, { rowMode: 'array' })
    const rows = DML.has(res.command) && !res.fields?.length ? [] : (res.rows || [])
    if (columnNames) return [(res.fields || []).map(f => f.name), ...rows]
    return rows
  }
}

// ── base ───────────────────────────────────────────────────────────────────

// Misma API que D1 sobre un "driver":
//   query(text, values, { rowMode })   → { rows, fields, rowCount, command }
//   transaction(async run => …)        → run(text, values, opts) dentro de BEGIN…COMMIT
//   script(text)                        → script multi-sentencia sin parámetros
//   close()
export class PgDatabase {
  constructor(driver, schema) {
    this.dialect = 'postgres'
    this.schema = schema
    this._driver = driver
  }

  prepare(sql) { return new PgPreparedStatement(this, sql) }

  async batch(statements) {
    if (!Array.isArray(statements)) throw new TypeError('batch() espera un array de statements')
    for (const s of statements) {
      if (!(s instanceof PgPreparedStatement)) throw new TypeError('batch(): statement de otra base o motor')
      if (s._db.schema !== this.schema) throw new TypeError(`batch(): statement del schema ${s._db.schema} en ${this.schema}`)
    }
    if (!statements.length) return []
    // Traducir y validar todo antes de abrir la transacción.
    const queries = statements.map(s => s._query())
    return this._driver.transaction(async run => {
      const out = []
      for (const q of queries) {
        const started = Date.now()
        out.push(toD1Result(await run(q.text, q.values), started))
      }
      return out
    })
  }

  async exec(sql) {
    const started = Date.now()
    const count = splitStatements(sql).length
    if (count) await this._driver.script(String(sql))
    return { count, duration: Date.now() - started }
  }

  async close() { await this._driver.close?.() }
}

// ── driver pg.Pool ─────────────────────────────────────────────────────────

const setPath = schema => `SET search_path TO ${quoteIdent(schema)}, public`
const setLocalPath = schema => `SET LOCAL search_path TO ${quoteIdent(schema)}, public`
const touchesSearchPath = text => /search_path/i.test(text)

// Rows normalizadas de pg.Result (o del último de un multi-statement).
const fromPg = r => ({ rows: r.rows, fields: r.fields || [], rowCount: r.rowCount, command: r.command })

export class PgPoolDriver {
  // pool: pg.Pool (o compatible). mode: 'session' | 'transaction'. owns: cerrar el pool en close().
  constructor({ pool, schema, mode = 'session', owns = false }) {
    if (!['session', 'transaction'].includes(mode)) throw new Error(`Modo de pool inválido: ${mode}`)
    this.pool = pool
    this.schema = schema
    this.mode = mode
    this.owns = owns
    this._paths = new WeakMap()  // client → search_path fijado (modo sesión)
  }

  async _withClient(fn, { tx = false, text = '' } = {}) {
    let client
    try { client = await this.pool.connect() } catch (err) { throw wrapPgError(err) }
    let broken
    try {
      if (this.mode === 'session' && this._paths.get(client) !== this.schema) {
        await client.query(setPath(this.schema))
        this._paths.set(client, this.schema)
      }
      if (!tx && this.mode === 'session') return await fn(client)
      await client.query(this.mode === 'transaction' ? `BEGIN; ${setLocalPath(this.schema)}` : 'BEGIN')
      try {
        const out = await fn(client)
        await client.query('COMMIT')
        return out
      } catch (err) {
        try { await client.query('ROLLBACK') } catch (e) { broken = e }
        throw err
      }
    } catch (err) {
      if (isConnectionError(err)) broken = broken || err
      throw wrapPgError(err)
    } finally {
      if (text && touchesSearchPath(text)) this._paths.delete(client)
      client.release(broken ? true : undefined)
    }
  }

  _send(client, text, values, opts = {}) {
    return client.query({ text, values, rowMode: opts.rowMode, types: PG_TYPES }).then(fromPg)
  }

  query(text, values = [], opts = {}) {
    return this._withClient(c => this._send(c, text, values, opts), { text })
  }

  transaction(fn) {
    return this._withClient(c => fn((text, values, opts) => this._send(c, text, values, opts)), { tx: true })
  }

  script(text) {
    // Protocolo simple (sin parámetros): admite varias sentencias.
    return this._withClient(c => c.query(text), { tx: this.mode === 'transaction', text })
  }

  async close() {
    if (!this.owns) return
    const p = this.pool
    this.pool = null
    await p?.end()
  }
}

// ── configuración de conexión ──────────────────────────────────────────────

// URL de Supabase → config de pg.Pool. Saca de la URL los parámetros ssl* (pg los
// aplicaría por encima de la opción ssl). Nunca incluir la URL en errores: tiene la clave.
export function pgPoolConfig({ connectionString, mode, ca, max } = {}) {
  if (!connectionString) throw new Error('Postgres: falta DATABASE_URL')
  let u
  try { u = new URL(connectionString) } catch { throw new Error('Postgres: DATABASE_URL inválida (se espera postgresql://usuario:clave@host:puerto/base)') }
  if (!/^postgres(?:ql)?:$/.test(u.protocol)) throw new Error('Postgres: DATABASE_URL debe empezar con postgresql://')
  const sslmode = (u.searchParams.get('sslmode') || '').toLowerCase()
  for (const k of ['sslmode', 'ssl', 'sslcert', 'sslkey', 'sslrootcert', 'sslpassword', 'uselibpqcompat', 'pgbouncer']) u.searchParams.delete(k)
  const port = Number(u.port) || 5432
  const poolMode = String(mode || '').trim().toLowerCase() || (port === 6543 ? 'transaction' : 'session')
  if (!['session', 'transaction'].includes(poolMode)) throw new Error('Postgres: DATABASE_POOL_MODE debe ser "session" o "transaction"')
  let ssl
  if (sslmode === 'disable') ssl = false
  else if (ca) ssl = { ca: String(ca).replace(/\\n/g, '\n'), rejectUnauthorized: true }
  else ssl = { rejectUnauthorized: false }
  return {
    mode: poolMode,
    pool: {
      connectionString: u.toString(),
      ssl,
      max: Number(max) > 0 ? Number(max) : 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      allowExitOnIdle: true,
      types: PG_TYPES,
    },
  }
}

const pools = new Map()      // clave → pg.Pool (compartidos entre requests)

function sharedPool(key, poolConfig) {
  let pool = pools.get(key)
  if (!pool) {
    pool = new pg.Pool(poolConfig)
    // Sin este handler, un error en una conexión ociosa (p. ej. Supabase la corta) tumba el proceso.
    pool.on('error', err => console.error('[alas-api] postgres: conexión ociosa descartada:', err?.code || err?.message || err))
    pools.set(key, pool)
  }
  return pool
}

// Opciones: { connectionString, schema, mode?, ca?, max? } o { pool, schema, mode? } (tests).
export function createPostgresDatabase(options = {}) {
  const schema = options.schema
  if (!schema || !/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error(`Postgres: schema inválido: ${schema}`)
  if (options.pool) {
    return new PgDatabase(new PgPoolDriver({ pool: options.pool, schema, mode: options.mode || 'session' }), schema)
  }
  const { mode, pool: poolConfig } = pgPoolConfig(options)
  // En Cloudflare Workers no se pueden reutilizar sockets entre requests: pool propio
  // por request (releaseDatabases lo cierra). En Node, pool compartido por schema.
  if (options.shared === false || isWorkersRuntime()) {
    const pool = new pg.Pool(poolConfig)
    pool.on('error', () => {})
    return new PgDatabase(new PgPoolDriver({ pool, schema, mode, owns: true }), schema)
  }
  const key = JSON.stringify([poolConfig.connectionString, schema, mode, poolConfig.max, !!poolConfig.ssl, poolConfig.ssl?.ca || ''])
  return new PgDatabase(new PgPoolDriver({ pool: sharedPool(key, poolConfig), schema, mode }), schema)
}

// Cierra todos los pools compartidos (apagado ordenado / tests).
export async function closePostgresPools() {
  const all = [...pools.values()]
  pools.clear()
  await Promise.allSettled(all.map(p => p.end()))
}
