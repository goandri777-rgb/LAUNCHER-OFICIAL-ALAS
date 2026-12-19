// Carga en el launcher nuevo (core.users, Supabase Postgres) las contraseñas del
// launcher viejo (Supabase Auth, bcrypt), para que cada usuario siga entrando con SU
// contraseña de siempre. La API acepta bcrypt al verificar y, en el primer ingreso
// correcto, la vuelve a guardar en su formato propio (PBKDF2).
//
//   node scripts/importar-claves-bcrypt.mjs <claves.csv|json> [--dry-run] [--forzar] [--pglite <carpeta>]
//
// Sin --pglite se conecta con DATABASE_URL (variable de entorno o .env de esta carpeta;
// igual que scripts/crear-esquema-supabase.mjs). --pglite <carpeta>: base PGlite local
// (pruebas). --dry-run: informa qué haría, sin escribir nada.
// Los usuarios que YA eligieron su clave en el launcher nuevo (must_change_password = 0
// y hash propio, no bcrypt) no se tocan, para no revertirles la clave; --forzar los pisa.
//
// El archivo de entrada sale de esta consulta (SOLO LECTURA) en el SQL Editor del
// Supabase VIEJO, exportada como CSV o JSON (columnas username, encrypted_password).
// Es la misma regla de username que scripts/importar-usuarios.mjs:
//
//   select coalesce(p.username, split_part(u.email, '@', 1)) as username,
//          u.encrypted_password
//     from public.profiles p
//     join auth.users u on u.id = p.id
//    where p.is_active
//      and u.deleted_at is null
//      and coalesce(u.encrypted_password, '') <> ''
//      and u.encrypted_password ~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'
//    order by 1;
//
// Por cada username (sin distinguir mayúsculas, igual que el login) que YA exista en
// core.users: password_hash = bcrypt y must_change_password = 0 (deja sin efecto la
// clave provisoria). No crea usuarios. Todo en una transacción: si algo falla, no
// cambia nada. Solo informa cantidades y los usernames no encontrados; nunca imprime
// hashes. El archivo de entrada contiene hashes de contraseñas: borrarlo al terminar.
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BCRYPT_RX } from '../src/lib/crypto.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const USO = 'Uso: node scripts/importar-claves-bcrypt.mjs <claves.csv|json> [--dry-run] [--forzar] [--pglite <carpeta>]'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const forzar = args.includes('--forzar')
const pgliteAt = args.indexOf('--pglite')
const pgliteDir = pgliteAt >= 0 ? args[pgliteAt + 1] : null
const input = args.find((a, i) => !a.startsWith('--') && (pgliteAt < 0 || i !== pgliteAt + 1))
if (!input || (pgliteAt >= 0 && !pgliteDir) || !existsSync(input)) {
  console.error(USO)
  process.exit(1)
}

// ── Lectura (JSON del SQL Editor o CSV) ──
function parseCsv(text) {
  const rows = []
  let row = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c
    } else if (c === '"') q = true
    else if (c === ',' || c === ';') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  const [head = [], ...body] = rows.filter(r => r.some(Boolean))
  return body.map(r => Object.fromEntries(head.map((h, i) => [h.trim().toLowerCase(), r[i]])))
}

let list
try {
  const raw = readFileSync(input, 'utf8').replace(/^\uFEFF/, '')
  list = raw.trim().startsWith('[') ? JSON.parse(raw) : parseCsv(raw)
  if (!Array.isArray(list)) throw new Error()
} catch {
  console.error('No se pudo leer el archivo (se espera CSV o JSON con columnas username y encrypted_password).')
  process.exit(1)
}

// Valida y normaliza. Un username repetido con hashes distintos es ambiguo: no se carga.
let invalidos = 0
const porUsuario = new Map()
const ambiguos = new Set()
for (const r of list) {
  const username = String(r?.username ?? '').trim().toLowerCase()
  const hash = String(r?.encrypted_password ?? '').trim()
  if (!username || username.length > 64 || !BCRYPT_RX.test(hash)) { invalidos++; continue }
  if (porUsuario.has(username) && porUsuario.get(username) !== hash) ambiguos.add(username)
  porUsuario.set(username, hash)
}
for (const u of ambiguos) porUsuario.delete(u)

// ── Conexión: { query(text, params) → { rows, rowCount }, close() } ──
async function connect() {
  if (pgliteDir) {
    const { openPglite } = await import('../src/lib/db/pglite.js')
    const handle = await openPglite({ dataDir: pgliteDir })
    return {
      query: async (text, params) => {
        const r = await handle.db.query(text, params)
        return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }
      },
      close: () => handle.close(),
    }
  }
  const envFile = join(root, '.env')
  if (!process.env.DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile)
  const url = process.env.DATABASE_URL
  if (!url) {
    console.error('Falta DATABASE_URL (variable de entorno o services/alas-api/.env). Ver scripts/crear-esquema-supabase.mjs.')
    process.exit(1)
  }
  const { default: pg } = await import('pg')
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
  return { query: (text, params) => client.query(text, params), close: () => client.end() }
}

const db = await connect()
let actualizados = 0
const noEncontrados = []
const conClavePropia = []
try {
  await db.query('BEGIN')
  try {
    const { rows } = await db.query(
      "SELECT id, lower(username) AS u, must_change_password AS mcp, (password_hash LIKE '$2%') AS es_bcrypt FROM core.users")
    const usuarios = new Map(rows.map(r => [r.u, r]))
    const at = new Date().toISOString()
    for (const [username, hash] of porUsuario) {
      const row = usuarios.get(username)
      if (!row) { noEncontrados.push(username); continue }
      if (!forzar && Number(row.mcp) === 0 && !row.es_bcrypt) { conClavePropia.push(username); continue }
      if (!dryRun) {
        const r = await db.query('UPDATE core.users SET password_hash = $1, must_change_password = 0, updated_at = $2 WHERE id = $3', [hash, at, row.id])
        if (r.rowCount !== 1) throw new Error('fila no actualizada')
      }
      actualizados++
    }
    await db.query(dryRun ? 'ROLLBACK' : 'COMMIT')
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {})
    console.error(`Error: no se cambió nada (${e.code || e.message || 'error'}).`)
    process.exitCode = 1
  }
} finally {
  await db.close()
}

if (!process.exitCode) {
  console.log(dryRun ? 'Simulación (--dry-run): no se escribió nada.' : 'Listo.')
  console.log(`Filas en el archivo: ${list.length}`)
  console.log(`${dryRun ? 'Se actualizarían' : 'Actualizados'}: ${actualizados}`)
  console.log(`No encontrados en el launcher nuevo: ${noEncontrados.length}${noEncontrados.length ? ' → ' + noEncontrados.sort().join(', ') : ''}`)
  console.log(`Formato inválido (sin cargar): ${invalidos}`)
  if (conClavePropia.length) console.log(`Ya eligieron su clave en el launcher nuevo (sin tocar; --forzar para pisarla): ${conClavePropia.length} → ${conClavePropia.sort().join(', ')}`)
  if (ambiguos.size) console.log(`Repetidos con claves distintas (sin cargar): ${ambiguos.size} → ${[...ambiguos].sort().join(', ')}`)
}
console.log(`IMPORTANTE: borrá el archivo de entrada (${input}): contiene hashes de contraseñas.`)
