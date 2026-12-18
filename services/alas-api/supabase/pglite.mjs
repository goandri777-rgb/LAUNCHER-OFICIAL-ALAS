// Utilidades compartidas por supabase/verificar-esquema.mjs y scripts/copiar-d1-a-supabase.mjs:
// ubicar los .sql de supabase/, cargar paquetes opcionales (PGlite, pg) y abrir una PGlite
// (Postgres real compilado a WASM, en memoria) con el esquema aplicado.
//
// Paquetes: se buscan primero en el directorio que indique ALAS_NODE_MODULES (un directorio que
// contiene node_modules/, p. ej. otra versión de PGlite para probar otra versión de Postgres) y
// después en services/alas-api/node_modules.

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const SUPABASE_DIR = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.dirname(SUPABASE_DIR)
export const SCHEMA_DIR = path.join(SUPABASE_DIR, 'schema')
export const SEED_DIR = path.join(SUPABASE_DIR, 'seed')

// Orden de aplicación = prefijo NN de supabase/schema/NN_<modulo>.sql
export const MODULOS = ['core', 'flete', 'mp', 'otif', 'borrados', 'caja', 'facturas', 'calendario', 'personal']

// Migraciones SQLite (D1) de cada módulo (wrangler.jsonc → migrations_dir).
export const MIGRACIONES = {
  core: 'migrations', flete: 'migrations-flete', mp: 'migrations-mp', otif: 'migrations-otif',
  borrados: 'migrations-borrados', caja: 'migrations-caja', facturas: 'migrations-facturas',
  calendario: 'migrations-calendario', personal: 'migrations-personal',
}

/** Archivo supabase/schema/NN_<modulo>.sql */
export function archivoEsquema(modulo) {
  const f = readdirSync(SCHEMA_DIR).find(n => new RegExp(`^\\d\\d_${modulo}\\.sql$`).test(n))
  if (!f) throw new Error(`No existe supabase/schema/NN_${modulo}.sql`)
  return path.join(SCHEMA_DIR, f)
}

/** Archivo supabase/seed/<modulo>.sql (o null si el módulo no tiene datos de partida). */
export function archivoSeed(modulo) {
  const f = path.join(SEED_DIR, `${modulo}.sql`)
  return existsSync(f) ? f : null
}

/** Importa un paquete de node_modules (ALAS_NODE_MODULES primero, después services/alas-api). null si no está. */
export async function importarPaquete(nombre) {
  const bases = [process.env.ALAS_NODE_MODULES, ROOT].filter(Boolean)
  for (const base of bases) {
    const dir = path.join(base, 'node_modules', ...nombre.split('/'))
    const pj = path.join(dir, 'package.json')
    if (!existsSync(pj)) continue
    const pkg = JSON.parse(readFileSync(pj, 'utf8'))
    const e = pkg.exports?.['.'] ?? pkg.exports
    const pick = (x) => typeof x === 'string' ? x : x && (pick(x.import) ?? pick(x.default) ?? pick(x.node))
    const entry = pick(e) ?? pkg.module ?? pkg.main ?? 'index.js'
    const mod = await import(pathToFileURL(path.join(dir, entry)).href)
    return mod.default && !mod.PGlite && !mod.Client ? mod.default : mod
  }
  return null
}

/** PGlite en memoria con el esquema de los módulos pedidos aplicado (y los seeds si seeds = true). */
export async function nuevaPGlite({ modulos = MODULOS, esquema = true, seeds = false } = {}) {
  const mod = await importarPaquete('@electric-sql/pglite')
  if (!mod?.PGlite) {
    throw new Error('Falta @electric-sql/pglite. Instalarlo en services/alas-api (npm i -D @electric-sql/pglite) ' +
      'o en otro directorio y apuntar ALAS_NODE_MODULES a ese directorio.')
  }
  const db = new mod.PGlite()
  await db.waitReady
  if (esquema) for (const m of MODULOS.filter(x => modulos.includes(x))) await db.exec(readFileSync(archivoEsquema(m), 'utf8'))
  if (seeds) for (const m of MODULOS.filter(x => modulos.includes(x))) { const f = archivoSeed(m); if (f) await db.exec(readFileSync(f, 'utf8')) }
  return db
}
