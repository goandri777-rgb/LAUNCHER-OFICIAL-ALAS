// Contraseñas del launcher viejo (bcrypt de Supabase Auth): verifyPassword las acepta,
// scripts/importar-claves-bcrypt.mjs las carga en core.users y el login las pasa a
// PBKDF2 en el primer ingreso. Datos sintéticos; autónomo (PGlite y SQLite con API de
// D1 en carpetas temporales, servidor Node en un puerto libre).
//   node --test test/claves-bcrypt.test.mjs
import { test, before, after, describe } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { randomBytes, randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import { verifyPassword, hashPassword, isBcryptHash, DUMMY_HASH } from '../src/lib/crypto.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TMP = mkdtempSync(path.join(tmpdir(), 'alas-bcrypt-test-'))
after(() => rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))

const ORIGIN = 'http://localhost:5173'
const PBKDF2_RX = /^pbkdf2_sha256\$\d+\$[\w-]+\$[\w-]+$/

describe('verifyPassword con bcrypt', () => {
  const password = 'Clave-Vieja-' + randomBytes(4).toString('hex')
  const hash = bcrypt.hashSync(password, 10) // $2b$, como Supabase Auth (costo 10)

  test('correcta, incorrecta y variantes $2a$ / $2y$', async () => {
    assert.ok(isBcryptHash(hash))
    assert.equal(await verifyPassword(password, hash), true)
    assert.equal(await verifyPassword(password + 'x', hash), false)
    assert.equal(await verifyPassword('', hash), false)
    assert.equal(await verifyPassword(password, hash.replace(/^\$2b\$/, '$2a$')), true)
    assert.equal(await verifyPassword(password, hash.replace(/^\$2b\$/, '$2y$')), true)
    assert.equal(await verifyPassword(password, bcrypt.hashSync(password, 4)), true)
  })

  test('malformados: siempre false, sin excepción', async () => {
    const bad = [
      hash.slice(0, 59), hash + 'A', hash.replace(/^\$2b\$/, '$2x$'), hash.replace(/^\$2b\$/, '$2$'),
      hash.replace(/^\$2b\$10\$/, '$2b$31$'), hash.replace(/^\$2b\$10\$/, '$2b$03$'), hash.replace(/^\$2b\$10\$/, '$2b$1$0'),
      hash.slice(0, 40) + '*' + hash.slice(41), '$2b$', '$2', '', null, undefined,
    ]
    for (const h of bad) {
      assert.equal(isBcryptHash(h), false, `isBcryptHash(${JSON.stringify(h)})`)
      assert.equal(await verifyPassword(password, h), false, `verifyPassword(${JSON.stringify(h)})`)
    }
  })

  test('PBKDF2 sigue igual', async () => {
    const own = await hashPassword(password)
    assert.match(own, PBKDF2_RX)
    assert.equal(await verifyPassword(password, own), true)
    assert.equal(await verifyPassword(password + 'x', own), false)
    assert.equal(await verifyPassword(password, DUMMY_HASH), false)
  })
})

// ── servidor Node (server/node.mjs) con el motor indicado ──
async function startServer(extra) {
  const env = { ...process.env }
  for (const k of Object.keys(env)) if (/^(DB_ENGINE|DATABASE_|PGLITE_|SQLITE_|SUPABASE_|FILES_DIR|HOST|PORT|TRUST_PROXY|AUTH_SECRET|SSO_SECRET)/.test(k)) delete env[k]
  Object.assign(env, {
    ENV_FILE: path.join(TMP, 'no-existe.env'), // no cargar el .env real del servicio
    FILES_DIR: path.join(TMP, 'files'), HOST: '127.0.0.1', PORT: '0', ALLOWED_ORIGINS: ORIGIN,
    AUTH_SECRET: randomBytes(32).toString('hex'), SSO_SECRET: randomBytes(32).toString('hex'),
    ...extra,
  })
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', './server/register.mjs', 'server/node.mjs'],
    { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
  // Matado por señal, exitCode queda en null: se usa este aviso para saber si terminó.
  const exited = new Promise(resolve => child.once('exit', resolve))
  let output = ''
  child.stdout.on('data', d => { output += d })
  child.stderr.on('data', d => { output += d })
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('el servidor no arrancó:\n' + output)), 60000)
    child.stdout.on('data', () => {
      const m = /escuchando en (http:\/\/[^\s]+)/.exec(output)
      if (m) { clearTimeout(timer); resolve(m[1]) }
    })
    child.on('exit', code => { clearTimeout(timer); reject(new Error(`el servidor terminó (${code}):\n${output}`)) })
  })
  return {
    base,
    output: () => output,
    async stop() {
      if (child.exitCode === null && child.signalCode === null) child.kill()
      await exited
    },
  }
}

async function login(base, username, password) {
  const res = await fetch(base + '/auth/login', {
    method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }),
  })
  let data = null
  try { data = await res.json() } catch {}
  return { status: res.status, data }
}

describe('script + login en Postgres (PGlite)', () => {
  const dataDir = path.join(TMP, 'pglite')
  const oldPassword = 'Vieja-' + randomBytes(6).toString('hex')
  const bcryptHash = bcrypt.hashSync(oldPassword, 10)
  const ownPassword = 'Propia-' + randomBytes(6).toString('hex')
  let provisional, own, server

  // Usuarios como los deja scripts/importar-usuarios.mjs (clave provisoria, must_change=1)
  // y uno que ya eligió su clave en el launcher nuevo.
  before(async () => {
    const { openPglite } = await import('../src/lib/db/pglite.js')
    const h = await openPglite({ dataDir })
    provisional = await hashPassword('Provisoria-' + randomBytes(6).toString('hex'))
    own = await hashPassword(ownPassword)
    const ins = 'INSERT INTO core.users (id, username, full_name, role, password_hash, must_change_password) VALUES ($1, $2, $3, $4, $5, $6)'
    await h.db.query(ins, [randomUUID(), 'migrado.uno', 'Migrado Uno', 'operador', provisional, 1])
    await h.db.query(ins, [randomUUID(), 'migrado.dos', 'Migrado Dos', 'operador', provisional, 1])
    await h.db.query(ins, [randomUUID(), 'ya.propio', 'Ya Propio', 'operador', own, 0])
    await h.close()
  })
  after(async () => { await server?.stop() })

  async function readUser(username) {
    const { openPglite } = await import('../src/lib/db/pglite.js')
    const h = await openPglite({ dataDir })
    try {
      return (await h.db.query('SELECT password_hash, must_change_password FROM core.users WHERE username = $1', [username])).rows[0]
    } finally { await h.close() }
  }

  function runScript(file, ...flags) {
    return execFileSync(process.execPath, ['scripts/importar-claves-bcrypt.mjs', file, '--pglite', dataDir, ...flags],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  }

  test('script: dry-run, carga, case-insensitive, no encontrados, inválidos y sin imprimir hashes', async () => {
    const file = path.join(TMP, 'claves.csv')
    const otro = bcrypt.hashSync('otra-clave-1', 4)
    writeFileSync(file, '\uFEFFusername,encrypted_password\r\n' + [
      `MIGRADO.UNO,${bcryptHash}`,       // mayúsculas: igual que el login
      `migrado.dos,"${bcryptHash.replace(/^\$2b\$/, '$2a$')}"`,
      `ya.propio,${otro}`,               // ya cambió su clave en el launcher nuevo
      `no.existe,${otro}`,
      'sin.formato,pbkdf2_sha256$1$a$b',
      `cortado,${otro.slice(0, 50)}`,
    ].join('\r\n'))

    const dry = runScript(file, '--dry-run')
    assert.match(dry, /Simulación/)
    assert.match(dry, /Se actualizarían: 2/)
    assert.match(dry, /No encontrados en el launcher nuevo: 1 → no\.existe/)
    assert.match(dry, /Formato inválido \(sin cargar\): 2/)
    assert.match(dry, /Ya eligieron su clave.*: 1 → ya\.propio/)
    assert.match(dry, /borrá el archivo de entrada/)
    assert.equal((await readUser('migrado.uno')).password_hash, provisional, 'dry-run no escribe')

    const out = runScript(file)
    assert.match(out, /Actualizados: 2/)
    assert.doesNotMatch(out, /\$2[aby]\$|pbkdf2_sha256/, 'nunca imprime hashes')
    const uno = await readUser('migrado.uno')
    assert.equal(uno.password_hash, bcryptHash)
    assert.equal(uno.must_change_password, 0)
    assert.ok(isBcryptHash((await readUser('migrado.dos')).password_hash))
    assert.deepEqual(await readUser('ya.propio'), { password_hash: own, must_change_password: 0 }, 'no revierte una clave ya elegida')

    // JSON del SQL Editor; usuario inexistente: no se crea.
    const json = path.join(TMP, 'claves.json')
    writeFileSync(json, JSON.stringify([{ username: 'nuevo.x', encrypted_password: otro }]))
    assert.match(runScript(json), /Actualizados: 0[\s\S]*No encontrados en el launcher nuevo: 1 → nuevo\.x/)
    assert.equal(await readUser('nuevo.x'), undefined)
  })

  test('login con la contraseña vieja: 200, pasa a PBKDF2, must_change=0 y el segundo login sigue andando', async () => {
    server = await startServer({ DB_ENGINE: 'pglite', PGLITE_DIR: dataDir })
    assert.equal((await login(server.base, 'migrado.uno', 'Provisoria-mal')).status, 401)
    assert.equal((await login(server.base, 'migrado.uno', oldPassword + 'x')).status, 401)

    const first = await login(server.base, 'migrado.uno', oldPassword)
    assert.equal(first.status, 200, JSON.stringify(first.data))
    assert.equal(first.data.profile.must_change_password, false)
    assert.equal(first.data.profile.password_hash, undefined)
    const again = await login(server.base, 'Migrado.Uno', oldPassword)
    assert.equal(again.status, 200, 'segundo login, ya con PBKDF2')
    assert.equal(again.data.profile.must_change_password, false)
    assert.equal((await login(server.base, 'migrado.uno', oldPassword + 'x')).status, 401)
    assert.equal((await login(server.base, 'migrado.dos', oldPassword)).status, 200, 'variante $2a$')
    assert.doesNotMatch(server.output(), /\$2[aby]\$/, 'el log no muestra hashes')
    await server.stop()

    const uno = await readUser('migrado.uno')
    assert.match(uno.password_hash, PBKDF2_RX)
    assert.equal(await verifyPassword(oldPassword, uno.password_hash), true)
    assert.equal(uno.must_change_password, 0)
  })
})

describe('login con bcrypt en SQLite con API de D1', () => {
  const sqliteDir = path.join(TMP, 'sqlite')
  const password = 'Vieja-' + randomBytes(6).toString('hex')
  let server, dbs

  before(async () => {
    const { openSqliteDatabases } = await import('../server/sqlite-d1.mjs')
    const { DB_BINDINGS } = await import('../src/lib/db/index.js')
    dbs = openSqliteDatabases(ROOT, sqliteDir, DB_BINDINGS)
    await dbs.DB.prepare("INSERT INTO users (id, username, full_name, role, password_hash, is_active, is_blocked, must_change_password) VALUES (?, 'migrado.d1', 'Migrado D1', 'operador', ?, 1, 0, 1)")
      .bind(randomUUID(), bcrypt.hashSync(password, 10)).run()
    for (const db of Object.values(dbs)) await db.close()
    server = await startServer({ DB_ENGINE: 'sqlite', SQLITE_DIR: sqliteDir })
  })
  after(async () => { await server?.stop() })

  test('200, rehash a PBKDF2, must_change=0; contraseña equivocada 401', async () => {
    assert.equal((await login(server.base, 'migrado.d1', password + 'x')).status, 401)
    const first = await login(server.base, 'migrado.d1', password)
    assert.equal(first.status, 200, JSON.stringify(first.data))
    assert.equal(first.data.profile.must_change_password, false, 'entró con su clave de siempre: no hace falta cambiarla')
    assert.equal((await login(server.base, 'migrado.d1', password)).status, 200)
    await server.stop()

    const { openSqliteDatabases } = await import('../server/sqlite-d1.mjs')
    const { DB_BINDINGS } = await import('../src/lib/db/index.js')
    dbs = openSqliteDatabases(ROOT, sqliteDir, DB_BINDINGS)
    const row = await dbs.DB.prepare("SELECT password_hash, must_change_password FROM users WHERE username = 'migrado.d1'").first()
    for (const db of Object.values(dbs)) await db.close()
    assert.match(row.password_hash, PBKDF2_RX)
    assert.equal(row.must_change_password, 0)
  })
})
