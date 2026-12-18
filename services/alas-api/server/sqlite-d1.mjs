// Adaptador de DESARROLLO: SQLite local (node:sqlite) con la API de D1.
// Sirve para probar el servidor Node sin MySQL (DB_ENGINE=sqlite). No es para producción.
//
//   db.prepare(sql).bind(...args).first(col?) | .all() | .run() | .raw({ columnNames })
//   db.batch([stmts])  → transaccional (todo o nada)
//   db.exec(sql)       → varias sentencias, { count, duration }
//
// Una base por binding: migrations → DB, migrations-<x> → DB_<X> (igual que wrangler.jsonc).
// Al abrir cada base se aplican las migraciones pendientes de su carpeta y se
// registran en la tabla d1_migrations (mismo esquema que wrangler).
import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync, mkdirSync, existsSync } from 'node:fs'
import path from 'node:path'

// Carpeta de migraciones por binding: DB → migrations, DB_FLETE → migrations-flete, …
// bindings: { DB: 'CORE', DB_FLETE: 'FLETE', … } (DB_BINDINGS de src/lib/db/index.js).
// Sin lista, se deduce de las carpetas migrations* de la raíz del servicio.
export function migrationDirs(serviceRoot, bindings) {
  const out = {}
  if (bindings) {
    for (const [binding, suffix] of Object.entries(bindings)) {
      out[binding] = path.join(serviceRoot, binding === 'DB' ? 'migrations' : `migrations-${String(suffix).toLowerCase()}`)
    }
    return out
  }
  for (const e of readdirSync(serviceRoot, { withFileTypes: true })) {
    if (!e.isDirectory()) continue
    const m = /^migrations(?:-([a-z0-9_]+))?$/i.exec(e.name)
    if (!m) continue
    out[m[1] ? `DB_${m[1].toUpperCase()}` : 'DB'] = path.join(serviceRoot, e.name)
  }
  return out
}

// ── valores ────────────────────────────────────────────────────────────────

// Como D1: undefined, objetos y funciones dan error; booleanos → 0/1;
// enteros como INTEGER (node:sqlite liga todo number como REAL: 5 → '5.0' en una columna TEXT).
function toSqlite(value, index) {
  if (value === null) return null
  switch (typeof value) {
    case 'string': return value
    case 'boolean': return value ? 1n : 0n
    case 'bigint': return value
    case 'number':
      if (Number.isSafeInteger(value) && !Object.is(value, -0)) return BigInt(value)
      if (!Number.isFinite(value)) throw new TypeError(`D1_TYPE_ERROR: número no finito en el parámetro ${index + 1}`)
      return value
    case 'object':
      if (value instanceof ArrayBuffer) return new Uint8Array(value)
      if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
      if (Array.isArray(value) && value.every(n => Number.isInteger(n) && n >= 0 && n < 256)) return Uint8Array.from(value)
      break
  }
  throw new TypeError(`D1_TYPE_ERROR: Type '${value === undefined ? 'undefined' : typeof value}' not supported for value '${String(value)}' (parámetro ${index + 1})`)
}

// Filas como objetos comunes; BLOB como array de bytes (así los devuelve D1).
function fromSqlite(v) {
  return v instanceof Uint8Array ? Array.from(v) : v
}

function plainRow(row) {
  const out = {}
  for (const k in row) out[k] = fromSqlite(row[k])
  return out
}

const READ_ONLY_RX = /^\s*(?:--[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*(SELECT|VALUES|PRAGMA|EXPLAIN)\b/i

function wrapError(err) {
  if (err && !String(err.message).startsWith('D1_')) {
    const e = new Error(`D1_ERROR: ${err.message}`, { cause: err })
    e.code = err.code
    return e
  }
  return err
}

// ── statement ──────────────────────────────────────────────────────────────

class SqlitePreparedStatement {
  constructor(db, sql, params = []) {
    this._db = db
    this._sql = String(sql)
    this._params = params
  }

  bind(...values) {
    return new SqlitePreparedStatement(this._db, this._sql, values.map(toSqlite))
  }

  // Ejecuta en forma sincrónica y arma el resultado de D1.
  _exec() {
    const db = this._db._open()
    const started = performance.now()
    let stmt
    try {
      stmt = db.prepare(this._sql)
      const returnsRows = stmt.columns().length > 0
      let results = []
      let changes = 0
      let lastRowId = 0
      if (returnsRows) {
        results = stmt.all(...this._params).map(plainRow)
        if (!READ_ONLY_RX.test(this._sql)) {
          // INSERT/UPDATE/DELETE … RETURNING
          const info = db.prepare('SELECT changes() AS c, last_insert_rowid() AS r').get()
          changes = Number(info.c)
          lastRowId = Number(info.r)
        }
      } else {
        const info = stmt.run(...this._params)
        changes = Number(info.changes)
        lastRowId = Number(info.lastInsertRowid)
      }
      const duration = performance.now() - started
      return {
        success: true,
        results,
        meta: {
          duration,
          changes,
          last_row_id: lastRowId,
          changed_db: changes > 0,
          rows_read: results.length,
          rows_written: changes,
          size_after: 0,
          served_by: 'node-sqlite',
        },
      }
    } catch (err) {
      throw wrapError(err)
    }
  }

  async all() { return this._exec() }

  async run() { return this._exec() }

  async first(col) {
    const { results } = this._exec()
    const row = results[0]
    if (!row) return null
    if (col === undefined) return row
    if (!(col in row)) throw new Error(`D1_COLUMN_NOTFOUND: Column not found (${col})`)
    return row[col]
  }

  async raw({ columnNames = false } = {}) {
    const db = this._db._open()
    try {
      const stmt = db.prepare(this._sql)
      const cols = stmt.columns().map(c => c.name)
      if (!cols.length) { stmt.run(...this._params); return columnNames ? [[]] : [] }
      // node:sqlite no tiene modo "array": se arma con el orden de columns()
      // (las columnas repetidas se pisan en el objeto; se toma el índice).
      const rows = stmt.all(...this._params).map(r => {
        const vals = Object.values(r)
        return vals.length === cols.length ? vals.map(fromSqlite) : cols.map(c => fromSqlite(r[c]))
      })
      return columnNames ? [cols, ...rows] : rows
    } catch (err) {
      throw wrapError(err)
    }
  }
}

// ── base ───────────────────────────────────────────────────────────────────

export class SqliteD1Database {
  constructor(file, { migrationsDir } = {}) {
    this.dialect = 'sqlite'
    this._file = file
    this._migrationsDir = migrationsDir
    this._db = null
  }

  _open() {
    if (this._db) return this._db
    mkdirSync(path.dirname(this._file), { recursive: true })
    const db = new DatabaseSync(this._file)
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
    this._db = db
    if (this._migrationsDir) applyMigrations(db, this._migrationsDir)
    return db
  }

  prepare(sql) { return new SqlitePreparedStatement(this, sql) }

  async batch(statements) {
    if (!Array.isArray(statements)) throw new TypeError('batch() espera un array de statements')
    for (const s of statements) {
      if (!(s instanceof SqlitePreparedStatement) || s._db !== this) throw new TypeError('batch(): statement de otra base')
    }
    if (!statements.length) return []
    const db = this._open()
    db.exec('BEGIN IMMEDIATE')
    try {
      const out = statements.map(s => s._exec())
      db.exec('COMMIT')
      return out
    } catch (err) {
      try { db.exec('ROLLBACK') } catch { /* ya revertida */ }
      throw err
    }
  }

  async exec(sql) {
    const db = this._open()
    const started = performance.now()
    const text = String(sql)
    try {
      db.exec(text)
    } catch (err) {
      throw wrapError(err)
    }
    // D1 cuenta una sentencia por línea no vacía.
    return { count: text.split('\n').filter(l => l.trim()).length, duration: performance.now() - started }
  }

  async close() {
    if (this._db) { try { this._db.close() } catch { /* nada */ } this._db = null }
  }
}

// Migraciones estilo wrangler: archivos .sql en orden, registrados en d1_migrations.
export function applyMigrations(db, dir) {
  db.exec(`CREATE TABLE IF NOT EXISTS d1_migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE,
    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
  )`)
  if (!existsSync(dir)) return []
  const done = new Set(db.prepare('SELECT name FROM d1_migrations').all().map(r => r.name))
  const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
  const applied = []
  for (const name of files) {
    if (done.has(name)) continue
    const sql = readFileSync(path.join(dir, name), 'utf8')
    db.exec('BEGIN')
    try {
      db.exec(sql)
      db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(name)
      db.exec('COMMIT')
    } catch (err) {
      try { db.exec('ROLLBACK') } catch { /* nada */ }
      throw new Error(`Migración ${path.basename(dir)}/${name}: ${err.message}`, { cause: err })
    }
    applied.push(name)
  }
  return applied
}

// Abre (y migra) una base por binding en sqliteDir. Devuelve { DB, DB_FLETE, … }.
export function openSqliteDatabases(serviceRoot, sqliteDir, bindings) {
  const out = {}
  for (const [binding, migrationsDir] of Object.entries(migrationDirs(serviceRoot, bindings))) {
    const db = new SqliteD1Database(path.join(sqliteDir, `${binding.toLowerCase()}.sqlite`), { migrationsDir })
    db._open()
    out[binding] = db
  }
  return out
}
