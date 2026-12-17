// Crea en el launcher nuevo (D1 alas-core) los usuarios del launcher viejo.
//
//   node scripts/importar-usuarios.mjs <usuarios.json|csv> --local|--remote --salida <claves.csv>
//
// La lista sale de esta consulta (solo lectura) en el SQL Editor del Supabase viejo,
// exportada como JSON o CSV:
//
//   select coalesce(p.username, split_part(u.email, '@', 1)) as username, p.full_name,
//          p.role::text as role, p.is_active, p.is_blocked,
//          coalesce(string_agg(m.key, ',' order by m.key), '') as modulos
//     from public.profiles p
//     join auth.users u on u.id = p.id
//     left join public.permissions pe on pe.user_id = p.id
//     left join public.modules m on m.id = pe.module_id
//    group by p.id, u.email order by 1;
//
// Las contraseñas NO se pueden migrar (Supabase usa bcrypt): cada usuario nuevo
// recibe una clave provisoria que queda en el archivo --salida para entregarla
// y que tiene que cambiar la primera vez que entra (requiere la migración 0003).
// Los usuarios que ya existen en el launcher nuevo no se tocan.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomInt, randomUUID, webcrypto } from 'node:crypto'

const ROLES = ['admin', 'supervisor', 'operador', 'invitado', 'registro', 'calendario', 'acuses', 'proveedor-bg']
const USERNAME_RX = /^[a-z0-9._-]{3,32}$/
const ITER = 100_000 // igual que src/lib/crypto.js
// Claves de módulo del launcher viejo que cambiaron de nombre ('recepcion' se retiró).
const ALIAS = { 'calculadora-flete': 'flete', acuses: 'calendario' }

const args = process.argv.slice(2)
const input = args[0]
const target = args.includes('--remote') ? '--remote' : args.includes('--local') ? '--local' : null
const out = args.includes('--salida') ? args[args.indexOf('--salida') + 1] : null
if (!input || !target || !out) {
  console.error('Uso: node scripts/importar-usuarios.mjs <usuarios.json|csv> --local|--remote --salida <claves.csv>')
  process.exit(1)
}

const WRANGLER = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url))
function d1(list, json = true) {
  const o = execFileSync(process.execPath, [WRANGLER, 'd1', 'execute', 'alas-core', target, ...(json ? ['--json'] : []), ...list], {
    encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, CI: '1', WRANGLER_HIDE_BANNER: 'true' },
  })
  return json ? JSON.parse(o.slice(o.indexOf('[')))[0].results : o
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
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  const [head, ...body] = rows.filter(r => r.some(Boolean))
  return body.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), r[i]])))
}
const raw = readFileSync(input, 'utf8').replace(/^\uFEFF/, '')
const list = raw.trim().startsWith('[') ? JSON.parse(raw) : parseCsv(raw)
const bool = (v, def) => (v === null || v === undefined || v === '' ? def : v === true || /^(true|t|1)$/i.test(String(v)))
const mods = (v) => [...new Set((Array.isArray(v) ? v : String(v ?? '').replace(/[{}"]/g, '').split(',')).map(s => s.trim()).filter(Boolean).map(k => ALIAS[k] ?? k))]

// ── Estado actual del launcher nuevo ──
const existing = new Set(d1(['--command', 'SELECT lower(username) AS u FROM users']).map(r => r.u))
const modules = new Map(d1(['--command', 'SELECT key, id FROM modules']).map(r => [r.key, r.id]))

async function hash(password) {
  const salt = webcrypto.getRandomValues(new Uint8Array(16))
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = new Uint8Array(await webcrypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, key, 256))
  const b64 = (b) => Buffer.from(b).toString('base64url')
  return `pbkdf2_sha256$${ITER}$${b64(salt)}$${b64(bits)}`
}
const ALPHA = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const tempPassword = () => Array.from({ length: 12 }, () => ALPHA[randomInt(ALPHA.length)]).join('')
const s = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`)

const sql = []
const creds = []
const skipped = { existentes: [], invalidos: [] }
const unknownMods = new Set()
const seen = new Set()
for (const r of list) {
  const username = String(r.username ?? '').trim().toLowerCase()
  if (!USERNAME_RX.test(username) || seen.has(username)) { skipped.invalidos.push(username || '(vacío)'); continue }
  seen.add(username)
  if (existing.has(username)) { skipped.existentes.push(username); continue }
  const role = ROLES.includes(r.role) ? r.role : 'invitado'
  const id = randomUUID()
  const password = tempPassword()
  sql.push(`INSERT INTO users (id, username, full_name, role, password_hash, is_active, is_blocked, must_change_password) VALUES (${s(id)}, ${s(username)}, ${s(r.full_name || null)}, ${s(role)}, ${s(await hash(password))}, ${bool(r.is_active, true) ? 1 : 0}, ${bool(r.is_blocked, false) ? 1 : 0}, 1);`)
  for (const k of mods(r.modulos)) {
    if (!modules.has(k)) { unknownMods.add(k); continue }
    sql.push(`INSERT OR IGNORE INTO permissions (user_id, module_id) VALUES (${s(id)}, ${s(modules.get(k))});`)
  }
  creds.push({ username, full_name: r.full_name || '', role, password, rolOriginal: r.role })
}

if (sql.length) {
  const dir = mkdtempSync(join(tmpdir(), 'alas-usuarios-'))
  try {
    writeFileSync(join(dir, 'u.sql'), sql.join('\n'))
    d1(['--file', join(dir, 'u.sql'), '--yes'], false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
const csv = ['usuario,nombre,rol,clave_provisoria', ...creds.map(c => [c.username, c.full_name, c.role, c.password].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))]
writeFileSync(out, '\uFEFF' + csv.join('\r\n'))

console.log(`Usuarios en la lista: ${list.length}`)
console.log(`Creados: ${creds.length}`)
console.log(`Ya existían (sin cambios): ${skipped.existentes.length}${skipped.existentes.length ? ' → ' + skipped.existentes.join(', ') : ''}`)
if (skipped.invalidos.length) console.log(`Saltados por usuario inválido o repetido: ${skipped.invalidos.join(', ')}`)
const roleFix = creds.filter(c => c.role !== c.rolOriginal).map(c => c.username)
if (roleFix.length) console.log(`Rol desconocido, quedaron como invitado: ${roleFix.join(', ')}`)
if (unknownMods.size) console.log(`Módulos que no existen en el launcher nuevo (permiso no copiado): ${[...unknownMods].join(', ')}`)
console.log(`Claves provisorias en: ${out}`)
