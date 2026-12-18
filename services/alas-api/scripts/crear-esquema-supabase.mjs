// Crea en Supabase (Postgres) todas las tablas del launcher: aplica
// supabase/schema/*.sql y después supabase/seed/*.sql, en orden.
// Se puede volver a correr: los scripts usan IF NOT EXISTS / ON CONFLICT.
//
// Uso (desde services/alas-api):
//   node scripts/crear-esquema-supabase.mjs
//
// La conexión se lee de DATABASE_URL (variable de entorno o archivo .env de
// esta carpeta, que está en .gitignore). Usar la cadena "Session pooler"
// (puerto 5432) de Supabase → Connect. Nunca se imprime.
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const envFile = join(root, '.env')
if (!process.env.DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile)
const url = process.env.DATABASE_URL
if (!url) {
  console.error('Falta DATABASE_URL.')
  console.error('Creá services/alas-api/.env con una línea:')
  console.error('  DATABASE_URL=<cadena "Session pooler" de Supabase, con tu contraseña>')
  process.exit(1)
}

const files = []
for (const dir of ['schema', 'seed']) {
  const full = join(root, 'supabase', dir)
  for (const f of readdirSync(full).filter(f => f.endsWith('.sql')).sort()) files.push(join(full, f))
}

// SSL siempre (Supabase lo exige), salvo sslmode=disable (pruebas locales). Se
// quitan los parámetros ssl* de la URL para que no pisen esta opción.
const clean = new URL(url)
const sinSsl = clean.searchParams.get('sslmode') === 'disable'
for (const k of [...clean.searchParams.keys()]) if (/^ssl|^pgbouncer$/i.test(k)) clean.searchParams.delete(k)
const client = new pg.Client({ connectionString: clean.toString(), ssl: sinSsl ? false : { rejectUnauthorized: false } })

try {
  await client.connect()
} catch (e) {
  console.error(`No se pudo conectar a la base (${e.code || 'error'}). Revisá la cadena y la contraseña del .env.`)
  process.exit(1)
}

let ok = 0
try {
  for (const file of files) {
    const name = file.slice(join(root, 'supabase').length + 1).replace(/\\/g, '/')
    process.stdout.write(`· ${name} … `)
    await client.query('BEGIN')
    try {
      await client.query(readFileSync(file, 'utf8'))
      await client.query('COMMIT')
      ok++
      console.log('ok')
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {})
      console.log('ERROR')
      console.error(`  ${e.code || ''} ${e.message}`)
      process.exitCode = 1
      break
    }
  }
  if (ok === files.length) {
    const { rows } = await client.query(`
      SELECT n.nspname AS schema, count(*)::int AS tablas
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE c.relkind = 'r' AND n.nspname = ANY($1)
       GROUP BY n.nspname ORDER BY n.nspname`,
      [['core', 'flete', 'mp', 'otif', 'borrados', 'caja', 'facturas', 'calendario', 'personal']])
    const total = rows.reduce((s, r) => s + r.tablas, 0)
    console.log(`\nListo: ${total} tablas en ${rows.length} schemas.`)
    for (const r of rows) console.log(`  ${r.schema.padEnd(11)} ${r.tablas}`)
  }
} finally {
  await client.end()
}
