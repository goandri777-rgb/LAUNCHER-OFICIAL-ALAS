// Crea (o restablece) un usuario administrador directamente en D1.
// La contraseña se hashea en esta PC: nunca viaja en texto plano.
//
//   npm run create-admin -- --username admin --name "Administrador" --remote
//   npm run create-admin -- --username admin --local
//
// Pide la contraseña por consola (oculta). Para pruebas automáticas se puede
// pasar en la variable de entorno ADMIN_PASSWORD.
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import readline from 'node:readline'

const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined }
const target = args.includes('--remote') ? '--remote' : '--local'
const username = String(opt('username') || 'admin').trim().toLowerCase()
const fullName = String(opt('name') || 'Administrador').trim()

if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
  console.error('Usuario inválido: 3 a 32 caracteres (a-z 0-9 . _ -)')
  process.exit(1)
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => { if (s.startsWith(question)) rl.output.write(s); else rl.output.write('') }
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer) })
  })
}

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
const sq = (s) => `'${String(s).replace(/'/g, "''")}'`

let password = process.env.ADMIN_PASSWORD
if (!password) {
  password = await askHidden(`Contraseña para "${username}" (mín. 8): `)
  const again = await askHidden('Repetila: ')
  if (password !== again) { console.error('Las contraseñas no coinciden'); process.exit(1) }
}
if (password.length < 8) { console.error('La contraseña debe tener al menos 8 caracteres'); process.exit(1) }

const iterations = 100000
const salt = randomBytes(16)
const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256')
const passwordHash = `pbkdf2_sha256$${iterations}$${b64url(salt)}$${b64url(hash)}`

const sql = `INSERT INTO users (id, username, full_name, role, password_hash, is_active, is_blocked)
VALUES (${sq(randomUUID())}, ${sq(username)}, ${sq(fullName)}, 'admin', ${sq(passwordHash)}, 1, 0)
ON CONFLICT(username) DO UPDATE SET role = 'admin', password_hash = excluded.password_hash,
  is_active = 1, is_blocked = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now');`

// El SQL va en un archivo temporal (lleva el hash) y se borra al terminar.
const dir = mkdtempSync(join(tmpdir(), 'alas-admin-'))
const sqlFile = join(dir, 'admin.sql')
writeFileSync(sqlFile, sql, { mode: 0o600 })
const wranglerBin = join(dirname(fileURLToPath(import.meta.url)), '..', 'node_modules', 'wrangler', 'bin', 'wrangler.js')
let res
try {
  res = spawnSync(process.execPath, [wranglerBin, 'd1', 'execute', 'alas-core', target, '--file', sqlFile, '--yes'],
    { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', cwd: join(dirname(fileURLToPath(import.meta.url)), '..') })
} finally {
  rmSync(dir, { recursive: true, force: true })
}
if (res.status !== 0) {
  console.error((res.stderr || res.stdout || '').replace(/pbkdf2_sha256\$[^'"\s]+/g, '[hash]'))
  process.exit(res.status || 1)
}
console.log(`Listo: "${username}" es administrador (${target === '--remote' ? 'Cloudflare' : 'base local'}).`)
