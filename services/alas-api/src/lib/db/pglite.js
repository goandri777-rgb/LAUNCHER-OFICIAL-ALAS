// Adaptador D1 sobre PGlite (Postgres compilado a WASM, sin servidor) para desarrollo
// y tests. Misma traducción de SQL, tipos y errores que ./postgres.js.
//
// Una instancia PGlite (en memoria, o en disco si hay dataDir / PGLITE_DIR) para todos
// los schemas. Al abrirla se aplican, en orden alfabético, los .sql de supabase/schema/,
// después los de supabase/migraciones/ (cambios para bases ya creadas, idempotentes) y
// por último los de supabase/seed/ que todavía no se hayan aplicado (quedan anotados en
// public._alas_pglite_aplicados, así una base en disco no se re-aplica).
//
// PGlite es una sola conexión: un candado serializa las operaciones, y antes de cada
// una se fija el search_path del binding si cambió (SET search_path TO "<schema>", public).
//
// Los módulos (@electric-sql/pglite, node:fs, …) se cargan con import() dinámico de
// especificador variable: el bundle del Worker no los incluye.

import { PgDatabase, PG_TYPE_PARSERS, isConnectionError, wrapPgError } from './postgres.js'

const load = spec => import(/* @vite-ignore */ spec)

const quoteIdent = s => '"' + String(s).replace(/"/g, '""') + '"'
const DML = new Set(['INSERT', 'UPDATE', 'DELETE', 'MERGE'])

// Roles que el DDL de Supabase suele nombrar en GRANT / políticas RLS.
const SUPABASE_ROLES = ['anon', 'authenticated', 'service_role']

async function defaultDirs() {
  const { fileURLToPath } = await load('node:url')
  return {
    schemaDir: fileURLToPath(new URL('../../../supabase/schema/', import.meta.url)),
    seedDir: fileURLToPath(new URL('../../../supabase/seed/', import.meta.url)),
    migracionesDir: fileURLToPath(new URL('../../../supabase/migraciones/', import.meta.url)),
  }
}

async function sqlFiles(dir) {
  if (!dir) return []
  const fs = await load('node:fs/promises')
  const path = await load('node:path')
  let names
  try { names = await fs.readdir(dir) } catch (err) { if (err?.code === 'ENOENT') return []; throw err }
  return names.filter(n => n.toLowerCase().endsWith('.sql')).sort().map(n => path.join(dir, n))
}

// Una instancia PGlite con candado. Usar openPglite() para crearla.
export class PgliteHandle {
  constructor(db) {
    this.db = db
    this.searchPath = null
    this._lock = Promise.resolve()
  }

  // Ejecuta fn con la instancia en exclusiva.
  async exclusive(fn) {
    const prev = this._lock
    let unlock
    this._lock = new Promise(r => { unlock = r })
    try {
      await prev
      return await fn(this.db)
    } finally {
      unlock()
    }
  }

  async _setPath(schema) {
    if (this.searchPath === schema) return
    await this.db.query(`SET search_path TO ${quoteIdent(schema)}, public`)
    this.searchPath = schema
  }

  async close() {
    await this.exclusive(db => db.close())
  }
}

// opciones: { dataDir?, schemaDir?, migracionesDir?, seedDir?, setupSql? (texto o lista, se corre después) }
// schemaDir/migracionesDir/seedDir: undefined = supabase/schema, supabase/migraciones y supabase/seed
// del servicio; null = ninguno. Sin schemaDir (null), migracionesDir por defecto también es null.
export async function openPglite(options = {}) {
  const { PGlite } = await load('@electric-sql/pglite')
  const db = options.dataDir ? new PGlite(options.dataDir) : new PGlite()
  await db.waitReady
  const handle = new PgliteHandle(db)
  const dirs = (options.schemaDir === undefined || options.seedDir === undefined) ? await defaultDirs() : {}
  const schemaDir = options.schemaDir === undefined ? dirs.schemaDir : options.schemaDir
  const seedDir = options.seedDir === undefined ? dirs.seedDir : options.seedDir
  const migracionesDir = options.migracionesDir !== undefined ? options.migracionesDir
    : schemaDir === null ? null : (dirs.migracionesDir ?? (await defaultDirs()).migracionesDir)
  const fs = await load('node:fs/promises')
  const path = await load('node:path')

  await db.exec(`
    CREATE TABLE IF NOT EXISTS public._alas_pglite_aplicados (archivo text PRIMARY KEY, aplicado text NOT NULL);
    DO $$ DECLARE r text; BEGIN
      FOREACH r IN ARRAY ARRAY[${SUPABASE_ROLES.map(r => `'${r}'`).join(', ')}] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('CREATE ROLE %I NOLOGIN', r); END IF;
      END LOOP;
    END $$;`)
  const done = new Set((await db.query('SELECT archivo FROM public._alas_pglite_aplicados')).rows.map(r => r.archivo))
  for (const [kind, dir] of [['schema', schemaDir], ['migracion', migracionesDir], ['seed', seedDir]]) {
    for (const file of await sqlFiles(dir)) {
      const key = `${kind}/${path.basename(file)}`
      if (done.has(key)) continue
      const text = await fs.readFile(file, 'utf8')
      try {
        await db.exec(text)
        await db.exec('RESET search_path')
      } catch (err) {
        try { await db.exec('ROLLBACK') } catch { /* sin transacción abierta */ }
        const e = wrapPgError(err)
        e.message = `PGlite: falló ${key}: ${e.message}`
        throw e
      }
      await db.query('INSERT INTO public._alas_pglite_aplicados (archivo, aplicado) VALUES ($1, $2)', [key, new Date().toISOString()])
    }
  }
  for (const text of [].concat(options.setupSql || [])) {
    await db.exec(text)
    await db.exec('RESET search_path')
  }
  return handle
}

// ── driver ─────────────────────────────────────────────────────────────────

const fromPglite = r => ({
  rows: r.rows || [],
  fields: r.fields || [],
  rowCount: DML.has(r.command) ? (r.affectedRows ?? r.rowCount ?? 0) : (r.rows?.length ?? 0),
  command: r.command,
})

class PgliteDriver {
  constructor(getHandle, schema) {
    this._getHandle = getHandle   // () => Promise<PgliteHandle>
    this.schema = schema
  }

  async _run(fn, text = '') {
    let handle
    try { handle = await this._getHandle() } catch (err) { throw wrapPgError(err) }
    return handle.exclusive(async db => {
      try {
        await handle._setPath(this.schema)
        return await fn(db, handle)
      } catch (err) {
        if (isConnectionError(err)) handle.searchPath = null
        throw wrapPgError(err)
      } finally {
        if (text && /search_path/i.test(text)) handle.searchPath = null
      }
    })
  }

  _send(db, text, values, opts = {}) {
    return db.query(text, values, { rowMode: opts.rowMode || 'object', parsers: PG_TYPE_PARSERS }).then(fromPglite)
  }

  query(text, values = [], opts = {}) {
    return this._run(db => this._send(db, text, values, opts), text)
  }

  transaction(fn) {
    return this._run(async db => {
      await db.query('BEGIN')
      try {
        const out = await fn((text, values, opts) => this._send(db, text, values, opts))
        await db.query('COMMIT')
        return out
      } catch (err) {
        try { await db.query('ROLLBACK') } catch { /* nada */ }
        throw err
      }
    })
  }

  script(text) {
    return this._run(async (db, handle) => {
      try { return await db.exec(text) } finally { handle.searchPath = null }
    })
  }

  close() { /* la instancia es compartida: closePglite() */ }
}

// ── API ────────────────────────────────────────────────────────────────────

const shared = new Map()   // dataDir | ':memory:' → Promise<PgliteHandle>

export function sharedPglite(options = {}) {
  const key = options.dataDir || ':memory:'
  let p = shared.get(key)
  if (!p) {
    p = openPglite(options)
    p.catch(() => { if (shared.get(key) === p) shared.delete(key) })
    shared.set(key, p)
  }
  return p
}

// opciones: { schema, handle? (PgliteHandle o su promesa), dataDir?, schemaDir?, seedDir? }
// Sin handle usa la instancia compartida de dataDir (o en memoria).
export function createPgliteDatabase(options = {}) {
  const schema = options.schema
  if (!schema || !/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error(`PGlite: schema inválido: ${schema}`)
  const getHandle = options.handle ? () => Promise.resolve(options.handle) : () => sharedPglite(options)
  return new PgDatabase(new PgliteDriver(getHandle, schema), schema)
}

export async function closePglite() {
  const all = [...shared.values()]
  shared.clear()
  await Promise.allSettled(all.map(p => p.then(h => h.close())))
}
