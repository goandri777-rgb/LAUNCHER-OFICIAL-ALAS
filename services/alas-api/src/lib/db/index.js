// Selección de motor: D1 (por defecto), Postgres (Supabase) o PGlite (desarrollo/tests).
//
//   sin DB_ENGINE (o cualquier otro valor, p. ej. 'sqlite' del servidor Node de pruebas)
//       → env intacto (cero overhead; producción en D1 hasta el corte)
//   DB_ENGINE=postgres → todos los bindings van a DATABASE_URL, cada uno con su schema.
//       Variables: DATABASE_URL (secreto: tiene la clave; nunca loguearla),
//                  DATABASE_POOL_MODE ('session' | 'transaction'; por defecto según el
//                  puerto: 6543 = transaction, otro = session), DATABASE_CA_CERT (PEM,
//                  opcional: verifica el certificado), DATABASE_POOL_MAX (por defecto 3).
//   DB_ENGINE=pglite   → Postgres en WASM; PGLITE_DIR = carpeta de datos (sin ella, en memoria).
//
// Uso por request:
//   const dbEnv = withDatabases(env, ctx)
//   try { … } finally { releaseDatabases(dbEnv, ctx) }

import { createPostgresDatabase, closePostgresPools, isWorkersRuntime } from './postgres.js'
import { createPgliteDatabase, closePglite } from './pglite.js'

// binding → sufijo (lo usa server/sqlite-d1.mjs para nombrar los .sqlite locales)
export const DB_BINDINGS = {
  DB: 'CORE',
  DB_FLETE: 'FLETE',
  DB_MP: 'MP',
  DB_OTIF: 'OTIF',
  DB_BORRADOS: 'BORRADOS',
  DB_CAJA: 'CAJA',
  DB_FACTURAS: 'FACTURAS',
  DB_CALENDARIO: 'CALENDARIO',
  DB_PERSONAL: 'PERSONAL',
}

// binding → schema de Postgres
export const DB_SCHEMAS = Object.freeze(
  Object.fromEntries(Object.entries(DB_BINDINGS).map(([b, s]) => [b, s.toLowerCase()])),
)

const OPENED = Symbol('alas.databases')
const cache = new Map()   // bindings compartidos entre requests (Node)

export const dbEngine = env => String(env?.DB_ENGINE || '').trim().toLowerCase()

function buildBindings(env, engine) {
  const out = {}
  for (const [binding, schema] of Object.entries(DB_SCHEMAS)) {
    out[binding] = engine === 'postgres'
      ? createPostgresDatabase({
        connectionString: env.DATABASE_URL,
        schema,
        mode: env.DATABASE_POOL_MODE,
        ca: env.DATABASE_CA_CERT,
        max: env.DATABASE_POOL_MAX,
      })
      : createPgliteDatabase({ schema, dataDir: env.PGLITE_DIR || undefined })
  }
  return out
}

export function withDatabases(env, ctx) {
  const engine = dbEngine(env)
  if (engine !== 'postgres' && engine !== 'pglite') return env
  if (engine === 'postgres' && !env.DATABASE_URL) throw new Error('DB_ENGINE=postgres requiere DATABASE_URL')
  // En Workers cada request abre (y cierra) sus pools; en Node los bindings se reutilizan.
  const perRequest = engine === 'postgres' && isWorkersRuntime()
  let bindings
  if (perRequest) bindings = buildBindings(env, engine)
  else {
    const key = engine === 'postgres'
      ? JSON.stringify([engine, env.DATABASE_URL, env.DATABASE_POOL_MODE || '', env.DATABASE_CA_CERT || '', env.DATABASE_POOL_MAX || ''])
      : JSON.stringify([engine, env.PGLITE_DIR || ''])
    bindings = cache.get(key)
    if (!bindings) { bindings = buildBindings(env, engine); cache.set(key, bindings) }
  }
  // Copia superficial: el resto de los bindings (KV, vars, secretos) sigue igual.
  const out = Object.assign({}, env, bindings)
  Object.defineProperty(out, OPENED, { value: perRequest ? Object.values(bindings) : [], enumerable: false })
  return out
}

// Cierra lo abierto por el request (solo Workers; en Node los pools son compartidos).
export function releaseDatabases(dbEnv, ctx) {
  const opened = dbEnv?.[OPENED]
  if (!opened?.length) return Promise.resolve()
  const done = Promise.allSettled(opened.map(db => db.close())).then(() => {})
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(done)
  return done
}

// Apagado ordenado del servidor Node / fin de tests: pools de Postgres e instancias PGlite.
export async function closeAllPools() {
  cache.clear()
  await Promise.allSettled([closePostgresPools(), closePglite()])
}
