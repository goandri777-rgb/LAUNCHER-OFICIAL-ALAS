// Runtime fuera de Cloudflare (server/ y api/): almacén de archivos en disco y en
// Supabase Storage (fetch simulado, sin red), lógica común (env, IP real, ruta original),
// adaptador SQLite con API de D1, servidor HTTP y la función de Vercel.
// Autónomo: no necesita la API corriendo ni una base real; todo va a una carpeta
// temporal que se borra al terminar.
//   node --test test/node-server.test.mjs
import { test, before, after, describe } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { randomBytes, randomUUID, pbkdf2Sync } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createFilesStore } from '../server/files-store.mjs'
import { createSupabaseFilesStore, StorageError } from '../server/files-supabase.mjs'
import { buildEnv, ConfigError, createContext, originalUrl, vercelClientIp, withClientIp, prepareVercelRequest } from '../server/runtime.mjs'
import { buildClientText } from '../scripts/build-client-text.mjs'
import { SqliteD1Database, openSqliteDatabases } from '../server/sqlite-d1.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TMP = mkdtempSync(path.join(tmpdir(), 'alas-node-test-'))
after(() => rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

describe('files-store (reemplazo de KV)', () => {
  const dir = path.join(TMP, 'files')
  const store = createFilesStore(dir)

  test('rechaza claves que podrían salir de FILES_DIR o pisar metadata', async () => {
    const bad = ['', '../x', 'a/../b', '/abs', 'a//b', 'a\\b', 'C:x', '.oculto', 'a/.b', 'con.txt', 'x/NUL', 'fin.',
      'a/x.meta.json', 'a b', 'ñ.png', 'a/' + 'x'.repeat(600)]
    for (const key of bad) {
      await assert.rejects(store.put(key, 'x'), /inválida|vacía|larga/, `debió rechazar ${JSON.stringify(key)}`)
      await assert.rejects(store.get(key), /inválida|vacía|larga/)
    }
  })

  test('put/get en todos los tipos, metadata y borrado', async () => {
    const key = 'calendario/evidencias/sub/foto-1.png'
    const bytes = Uint8Array.from([137, 80, 78, 71, 0, 255])
    await store.put(key, bytes.buffer, { metadata: { type: 'image/png', size: 6 } })
    assert.ok(existsSync(path.join(dir, 'calendario', 'evidencias', 'sub', 'foto-1.png')))
    assert.deepEqual(new Uint8Array(await store.get(key, { type: 'arrayBuffer' })), bytes)
    const { value, metadata } = await store.getWithMetadata(key, { type: 'arrayBuffer' })
    assert.deepEqual(new Uint8Array(value), bytes)
    assert.deepEqual(metadata, { type: 'image/png', size: 6 })
    const stream = await store.get(key, { type: 'stream' })
    assert.deepEqual(new Uint8Array(await new Response(stream).arrayBuffer()), bytes)
    const unread = await store.get(key, { type: 'stream' })
    await unread.cancel() // como routes/files.js al chequear duplicados

    await store.put(key, 'texto') // sin metadata: borra la anterior
    assert.equal(await store.get(key), 'texto')
    assert.equal((await store.getWithMetadata(key)).metadata, null)
    await store.put('a/b.json', new Response('{"x":1}').body)
    assert.deepEqual(await store.get('a/b.json', 'json'), { x: 1 })
    assert.deepEqual((await store.list({ prefix: 'calendario/' })).keys.map(k => k.name), [key])

    await store.delete(key)
    await store.delete(key) // idempotente
    assert.equal(await store.get(key), null)
    assert.deepEqual(await store.getWithMetadata(key), { value: null, metadata: null })
    assert.equal(await store.get('calendario/evidencias'), null, 'una carpeta no es un archivo')
  })
})

describe('sqlite-d1 (API de D1 sobre node:sqlite)', () => {
  let db
  before(() => {
    const mig = path.join(TMP, 'mig-prueba')
    mkdirSync(mig, { recursive: true })
    writeFileSync(path.join(mig, '0001_init.sql'), `
      CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT, txt TEXT, n INTEGER, f REAL, b BLOB);
      CREATE TABLE u (k TEXT PRIMARY KEY);`)
    db = new SqliteD1Database(path.join(TMP, 'prueba.sqlite'), { migrationsDir: mig })
  })
  after(() => db.close())

  test('bind, run, first, all y raw como D1', async () => {
    const r = await db.prepare('INSERT INTO t (txt, n, f, b) VALUES (?, ?, ?, ?)').bind(5, true, 1.5, new Uint8Array([1, 2])).run()
    assert.equal(r.success, true)
    assert.equal(r.meta.changes, 1)
    assert.equal(r.meta.last_row_id, 1)
    const row = await db.prepare('SELECT txt, n, f, b FROM t WHERE id = ?1 AND id = ?1').bind(1).first()
    assert.deepEqual(row, { txt: '5', n: 1, f: 1.5, b: [1, 2] }) // entero en TEXT → '5' (no '5.0')
    assert.equal(Object.getPrototypeOf(row), Object.prototype)
    assert.equal(await db.prepare('SELECT txt FROM t').first('txt'), '5')
    assert.equal(await db.prepare('SELECT txt FROM t WHERE 0').first('txt'), null)
    await assert.rejects(db.prepare('SELECT txt FROM t').first('nada'), /D1_COLUMN_NOTFOUND/)
    assert.throws(() => db.prepare('SELECT ?').bind(undefined), /D1_TYPE_ERROR/)
    assert.deepEqual(await db.prepare('SELECT 1 AS a, 2 AS b').raw({ columnNames: true }), [['a', 'b'], [1, 2]])
    const ret = await db.prepare('UPDATE t SET n = 2 RETURNING id').all()
    assert.deepEqual(ret.results, [{ id: 1 }])
    assert.equal(ret.meta.changes, 1)
    assert.equal((await db.prepare('SELECT * FROM t').all()).meta.changes, 0)
    await assert.rejects(db.prepare('SELECT * FROM no_existe').all(), /D1_ERROR/)
  })

  test('batch es todo o nada; exec corre varias sentencias', async () => {
    await assert.rejects(db.batch([
      db.prepare('INSERT INTO u (k) VALUES (?)').bind('a'),
      db.prepare('INSERT INTO u (k) VALUES (?)').bind('a'),
    ]), /UNIQUE constraint failed/)
    assert.equal(await db.prepare('SELECT count(*) AS c FROM u').first('c'), 0)
    const out = await db.batch([db.prepare('INSERT INTO u (k) VALUES (?)').bind('b'), db.prepare('SELECT k FROM u')])
    assert.deepEqual(out[1].results, [{ k: 'b' }])
    await db.exec('INSERT INTO u (k) VALUES (\'c\');\nINSERT INTO u (k) VALUES (\'d\');')
    assert.equal(await db.prepare('SELECT count(*) AS c FROM u').first('c'), 3)
  })
})

describe('servidor Node (server/node.mjs)', () => {
  const sqliteDir = path.join(TMP, 'srv-sqlite')
  const password = randomBytes(12).toString('hex')
  let child, base, output = ''

  function startServer(extra = {}) {
    const env = { ...process.env }
    for (const k of Object.keys(env)) if (/^(DB_ENGINE|DATABASE_|PGLITE_|SUPABASE_|FILES_DIR|HOST|PORT|TRUST_PROXY|AUTH_SECRET|SSO_SECRET)/.test(k)) delete env[k]
    Object.assign(env, {
      ENV_FILE: path.join(TMP, 'no-existe.env'), // no cargar el .env real del servicio
      DB_ENGINE: 'sqlite', SQLITE_DIR: sqliteDir, FILES_DIR: path.join(TMP, 'srv-files'),
      HOST: '127.0.0.1', PORT: '0', ALLOWED_ORIGINS: 'http://localhost:5173',
      AUTH_SECRET: randomBytes(32).toString('hex'), SSO_SECRET: randomBytes(32).toString('hex'),
      ...extra,
    })
    return spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', './server/register.mjs', 'server/node.mjs'],
      { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
  }

  before(async () => {
    // Bases migradas + admin de prueba, antes de levantar el servidor.
    const { DB_BINDINGS } = await import('../src/lib/db/index.js')
    const dbs = openSqliteDatabases(ROOT, sqliteDir, DB_BINDINGS)
    const b64 = (b) => b.toString('base64url')
    const salt = randomBytes(16)
    const hash = pbkdf2Sync(password, salt, 100000, 32, 'sha256')
    await dbs.DB.prepare("INSERT INTO users (id, username, full_name, role, password_hash, is_active, is_blocked) VALUES (?, 'admin-test', 'Admin', 'admin', ?, 1, 0)")
      .bind(randomUUID(), `pbkdf2_sha256$100000$${b64(salt)}$${b64(hash)}`).run()
    for (const db of Object.values(dbs)) await db.close()

    child = startServer({ TRUST_PROXY: '1', MAX_BODY_MB: '1' })
    child.stdout.on('data', d => { output += d })
    child.stderr.on('data', d => { output += d })
    base = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('el servidor no arrancó:\n' + output)), 20000)
      child.stdout.on('data', () => {
        const m = /escuchando en (http:\/\/[^\s]+)/.exec(output)
        if (m) { clearTimeout(timer); resolve(m[1]) }
      })
      child.on('exit', code => { clearTimeout(timer); reject(new Error(`el servidor terminó (${code}):\n${output}`)) })
    })
  })
  after(async () => {
    if (!child || child.exitCode !== null) return
    const exited = new Promise(resolve => child.once('exit', resolve))
    child.kill()
    await exited
  })

  test('health, cliente JS como texto y rutas', async () => {
    const h = await fetch(base + '/health', { headers: { Origin: 'http://localhost:5173' } })
    assert.equal(h.status, 200)
    assert.equal(h.headers.get('access-control-allow-origin'), 'http://localhost:5173')
    assert.deepEqual(await h.json(), { ok: true, service: 'alas-api' })
    const js = await fetch(base + '/client/alas-client.js')
    assert.equal(js.status, 200)
    assert.equal(await js.text(), readFileSync(path.join(ROOT, 'src', 'client', 'alas-client.js'), 'utf8'))
    assert.equal((await fetch(base + '//otro.example/health')).status, 404)
    const head = await fetch(base + '/health', { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(await head.text(), '')
  })

  test('CF-Connecting-IP lo pone el servidor (último salto de X-Forwarded-For)', async () => {
    const login = (headers) => fetch(base + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '6.6.6.6', ...headers },
      body: JSON.stringify({ username: 'admin-test', password }),
    })
    assert.equal((await login({ 'X-Forwarded-For': '9.9.9.9, 10.1.2.3:51234' })).status, 200)
    assert.equal((await login({})).status, 200)
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(path.join(sqliteDir, 'db.sqlite'), { readOnly: true })
    try {
      const ips = db.prepare('SELECT ip FROM sessions ORDER BY rowid').all().map(r => r.ip)
      assert.deepEqual(ips, ['10.1.2.3', '127.0.0.1'])
    } finally { db.close() }
  })

  test('límite de tamaño del body (413)', async () => {
    const big = new Uint8Array(1024 * 1024 + 10)
    const r1 = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: big })
    assert.equal(r1.status, 413)
    // Sin Content-Length (chunked): se corta al pasar el límite.
    const chunked = new ReadableStream({ start(c) { c.enqueue(big); c.close() } })
    const r2 = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: chunked, duplex: 'half' })
    assert.equal(r2.status, 413)
  })

  test('no arranca sin secretos', async () => {
    const bad = startServer({ AUTH_SECRET: '', SSO_SECRET: '' })
    let err = ''
    bad.stderr.on('data', d => { err += d })
    const code = await new Promise(resolve => bad.on('exit', resolve))
    assert.equal(code, 1)
    assert.match(err, /AUTH_SECRET/)
  })
})

// ── Supabase Storage con fetch simulado ────────────────────────────────────

// Servidor de Storage en memoria con el comportamiento de la API REST de Supabase.
function fakeSupabase({ key, notFoundAs400 = false } = {}) {
  const objects = new Map() // "bucket/ruta" → { bytes, contentType, metadata }
  const calls = []
  const notFound = () => notFoundAs400
    ? Response.json({ statusCode: '404', error: 'not_found', message: 'Object not found' }, { status: 400 })
    : Response.json({ statusCode: '404', error: 'not_found', message: 'Object not found' }, { status: 404 })
  async function fetch(input, init = {}) {
    const url = new URL(input)
    const headers = new Headers(init.headers)
    const method = init.method || 'GET'
    calls.push({ method, path: url.pathname, headers })
    if (headers.get('apikey') !== key || headers.get('authorization') !== `Bearer ${key}`) {
      return Response.json({ statusCode: '403', error: 'Unauthorized', message: 'Invalid key' }, { status: 403 })
    }
    assert.ok(init.signal instanceof AbortSignal, 'cada llamada lleva timeout')
    let m
    if ((m = /^\/storage\/v1\/object\/info\/(.+)$/.exec(url.pathname))) {
      const obj = objects.get(decodeURIComponent(m[1]))
      if (!obj) return notFound()
      return Response.json({ name: m[1], size: obj.bytes.length, content_type: obj.contentType, metadata: obj.metadata })
    }
    if (method === 'DELETE' && (m = /^\/storage\/v1\/object\/([^/]+)$/.exec(url.pathname))) {
      const { prefixes } = JSON.parse(init.body)
      const out = []
      for (const p of prefixes) if (objects.delete(`${m[1]}/${p}`)) out.push({ name: p })
      return Response.json(out)
    }
    if ((m = /^\/storage\/v1\/object\/(.+)$/.exec(url.pathname))) {
      const id = m[1].split('/').map(decodeURIComponent).join('/')
      if (method === 'POST') {
        if (objects.has(id) && headers.get('x-upsert') !== 'true') return Response.json({ statusCode: '409', error: 'Duplicate' }, { status: 400 })
        const bytes = new Uint8Array(await new Response(init.body).arrayBuffer())
        const xm = headers.get('x-metadata')
        objects.set(id, { bytes, contentType: headers.get('content-type'), metadata: xm ? JSON.parse(Buffer.from(xm, 'base64').toString('utf8')) : null })
        return Response.json({ Key: id })
      }
      if (method === 'GET') {
        const obj = objects.get(id)
        if (!obj) return notFound()
        return new Response(obj.bytes, { headers: { 'content-type': obj.contentType, 'content-length': String(obj.bytes.length) } })
      }
    }
    return Response.json({ error: 'ruta simulada desconocida' }, { status: 500 })
  }
  return { fetch, objects, calls }
}

describe('files-supabase (Supabase Storage, fetch simulado)', () => {
  const key = 'sb_secret_' + randomBytes(16).toString('hex')

  for (const notFoundAs400 of [false, true]) {
    test(`put/get/getWithMetadata/delete (no encontrado = ${notFoundAs400 ? '400 con statusCode 404' : '404'})`, async () => {
      const fake = fakeSupabase({ key, notFoundAs400 })
      const store = createSupabaseFilesStore({ url: 'https://demo.supabase.co', serviceKey: key, fetch: fake.fetch })
      const k = 'calendario/evidencias/sub/foto-1.png'
      const bytes = Uint8Array.from([137, 80, 78, 71, 0, 255])
      const meta = { type: 'image/png', size: 6, by: 'ana', at: '2026-12-18T00:00:00.000Z' }
      await store.put(k, bytes.buffer, { metadata: meta })
      const saved = fake.objects.get('alas-files/' + k)
      assert.equal(saved.contentType, 'image/png', 'el content-type va en el objeto')
      assert.deepEqual(saved.metadata, meta, 'la metadata va como metadata de usuario (x-metadata)')
      const post = fake.calls.find(c => c.method === 'POST')
      assert.equal(post.path, '/storage/v1/object/alas-files/calendario/evidencias/sub/foto-1.png')
      assert.equal(post.headers.get('x-upsert'), 'true')

      assert.deepEqual(new Uint8Array(await store.get(k, { type: 'arrayBuffer' })), bytes)
      const s = await store.get(k, { type: 'stream' })
      assert.deepEqual(new Uint8Array(await new Response(s).arrayBuffer()), bytes)
      const { value, metadata } = await store.getWithMetadata(k, { type: 'arrayBuffer' })
      assert.deepEqual(new Uint8Array(value), bytes)
      assert.deepEqual(metadata, meta)

      await store.put('a/b.json', '{"x":1}')
      assert.deepEqual(await store.get('a/b.json', 'json'), { x: 1 })
      assert.equal(await store.get('a/b.json'), '{"x":1}')

      assert.equal(await store.get('no/existe.png'), null)
      assert.deepEqual(await store.getWithMetadata('no/existe.png'), { value: null, metadata: null })
      await store.delete(k)
      await store.delete(k) // idempotente
      assert.equal(await store.get(k, { type: 'stream' }), null)
      const del = fake.calls.find(c => c.method === 'DELETE')
      assert.equal(del.path, '/storage/v1/object/alas-files')
    })
  }

  test('sin /info, la metadata sale de los headers de la descarga', async () => {
    const fake = fakeSupabase({ key })
    const store = createSupabaseFilesStore({
      url: 'https://demo.supabase.co', serviceKey: key, bucket: 'otro-bucket',
      fetch: (u, i) => (String(u).includes('/object/info/') ? Promise.resolve(new Response('x', { status: 500 })) : fake.fetch(u, i)),
    })
    await store.put('x/y.pdf', new Uint8Array([1, 2, 3]), { metadata: { type: 'application/pdf', size: 3 } })
    assert.ok(fake.objects.has('otro-bucket/x/y.pdf'))
    const { metadata } = await store.getWithMetadata('x/y.pdf', { type: 'arrayBuffer' })
    assert.deepEqual(metadata, { type: 'application/pdf', size: 3 })
  })

  test('claves inválidas se rechazan sin llamar a Supabase; errores sin la clave secreta', async () => {
    const fake = fakeSupabase({ key })
    const store = createSupabaseFilesStore({ url: 'https://demo.supabase.co', serviceKey: key, fetch: fake.fetch })
    for (const bad of ['', '../x', 'a/../b', '/abs', 'a//b', 'a\\b', 'C:x', '.oculto', 'a/x.meta.json', 'a b', 'a/%2e%2e']) {
      await assert.rejects(store.put(bad, 'x'), /inválida|vacía/, `debió rechazar ${JSON.stringify(bad)}`)
      await assert.rejects(store.get(bad), /inválida|vacía/)
      await assert.rejects(store.delete(bad), /inválida|vacía/)
    }
    assert.equal(fake.calls.length, 0)

    const wrong = createSupabaseFilesStore({ url: 'https://demo.supabase.co', serviceKey: key + 'x', fetch: fake.fetch })
    const err = await wrong.put('a/b.txt', 'x').catch(e => e)
    assert.ok(err instanceof StorageError)
    assert.equal(err.status, 403)
    assert.ok(!String(err.message).includes(key) && !String(err.stack).includes(key), 'el error no incluye la clave')

    const down = createSupabaseFilesStore({ url: 'https://demo.supabase.co', serviceKey: key, fetch: () => Promise.reject(new TypeError(`fetch failed ${key}`)) })
    const e2 = await down.get('a/b.txt').catch(e => e)
    assert.match(e2.message, /sin conexión/)
    assert.ok(!e2.message.includes(key))

    assert.throws(() => createSupabaseFilesStore({ url: 'http://demo.supabase.co', serviceKey: key }), /https/)
    assert.throws(() => createSupabaseFilesStore({ url: 'https://demo.supabase.co', serviceKey: '' }), /SUPABASE_SERVICE_ROLE_KEY/)
    assert.throws(() => createSupabaseFilesStore({ url: 'https://demo.supabase.co', serviceKey: key, bucket: '../x' }), /SUPABASE_BUCKET/)
  })
})

// ── lógica común (server/runtime.mjs) ──────────────────────────────────────

describe('runtime (env, IP real, ruta original, waitUntil)', () => {
  const secrets = () => ({ AUTH_SECRET: randomBytes(32).toString('hex'), SSO_SECRET: randomBytes(32).toString('hex'), ALLOWED_ORIGINS: 'http://localhost:5173' })

  test('buildEnv valida secretos, motor y base', () => {
    assert.throws(() => buildEnv({}, { platform: 'vercel' }), (e) => e instanceof ConfigError && /AUTH_SECRET/.test(e.message))
    const same = randomBytes(32).toString('hex')
    assert.throws(() => buildEnv({ AUTH_SECRET: same, SSO_SECRET: same }), /distintos/)
    assert.throws(() => buildEnv({ ...secrets() }, { platform: 'vercel' }), /DATABASE_URL/)
    assert.throws(() => buildEnv({ ...secrets(), DB_ENGINE: 'pglite' }, { platform: 'vercel' }), /no sirve en Vercel/)
    assert.throws(() => buildEnv({ ...secrets(), DB_ENGINE: 'mysql' }, { platform: 'node' }), /DB_ENGINE debe ser/)
    assert.throws(() => buildEnv({ ...secrets(), DB_ENGINE: 'postgres', DATABASE_URL: 'mysql://x@y/z' }, { platform: 'vercel' }), /postgresql:\/\//)

    const pw = randomBytes(8).toString('hex')
    const ok = buildEnv({ ...secrets(), DB_ENGINE: 'postgres', DATABASE_URL: `postgresql://postgres.ref:${pw}@aws-0-xx.pooler.supabase.com:6543/postgres` }, { platform: 'vercel' })
    assert.equal(ok.engine, 'postgres')
    assert.equal(ok.env.ALLOW_LOCAL_MODULES, 'false')
    assert.equal(ok.env.FILES, undefined)
    assert.deepEqual(ok.warnings.map(w => /SUPABASE_URL/.test(w)), [true], 'modo transacción (6543): sin aviso de base')
    const session = buildEnv({ ...secrets(), DATABASE_URL: `postgresql://postgres.ref:${pw}@aws-0-xx.pooler.supabase.com:5432/postgres` }, { platform: 'vercel' })
    assert.ok(session.warnings.some(w => /modo sesión/.test(w)))
    const direct = buildEnv({ ...secrets(), DATABASE_URL: `postgresql://postgres:${pw}@db.abcdefgh.supabase.co:5432/postgres` }, { platform: 'vercel' })
    assert.ok(direct.warnings.some(w => /IPv6/.test(w)))
    assert.ok(![...ok.warnings, ...session.warnings, ...direct.warnings].join(' ').includes(pw), 'los avisos no muestran la contraseña')

    const dev = buildEnv({ ...secrets(), FILES_DIR: path.join(TMP, 'rt-files') }, { platform: 'node' })
    assert.equal(dev.engine, 'pglite', 'pglite por defecto en desarrollo')
    assert.ok(dev.env.PGLITE_DIR)
    assert.equal(typeof dev.env.FILES.put, 'function')
  })

  test('buildEnv: Supabase Storage solo del lado servidor', () => {
    const k = 'sb_secret_' + randomBytes(8).toString('hex')
    assert.throws(() => buildEnv({ ...secrets(), DB_ENGINE: 'sqlite', SUPABASE_URL: 'https://demo.supabase.co' }), /SUPABASE_SERVICE_ROLE_KEY/)
    const { env } = buildEnv({ ...secrets(), DB_ENGINE: 'sqlite', SUPABASE_URL: 'https://demo.supabase.co', SUPABASE_SERVICE_ROLE_KEY: k })
    assert.equal(env.FILES.kind, 'supabase')
    assert.equal(env.FILES.bucket, 'alas-files')
    assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined, 'la clave no pasa al env del Worker')
    assert.ok(!JSON.stringify(env).includes(k))
  })

  test('ruta original detrás del rewrite de vercel.json', () => {
    assert.equal(originalUrl('https://api.x/auth/login?__alas_path=/auth/login'), 'https://api.x/auth/login')
    assert.equal(originalUrl('https://api.x/api?__alas_path=/files/m/b/a.png&x=1'), 'https://api.x/files/m/b/a.png?x=1')
    assert.equal(originalUrl('https://api.x/api?__alas_path=%2Fadmin%2Fusers'), 'https://api.x/admin/users')
    assert.equal(originalUrl('https://api.x/api?__alas_path=/'), 'https://api.x/')
    assert.equal(originalUrl('https://api.x/health'), 'https://api.x/health')
    assert.equal(originalUrl('https://api.x/health?__alas_path=/admin/users'), 'https://api.x/health', 'solo se usa si llegó la ruta de la función')
  })

  test('IP real: la de Vercel; el CF-Connecting-IP del cliente se descarta', async () => {
    const h = (o) => new Headers(o)
    assert.equal(vercelClientIp(h({ 'x-real-ip': '200.1.2.3', 'x-forwarded-for': '9.9.9.9' })), '200.1.2.3')
    assert.equal(vercelClientIp(h({ 'x-forwarded-for': '200.1.2.4, 10.0.0.1' })), '200.1.2.4')
    assert.equal(vercelClientIp(h({ 'x-vercel-forwarded-for': '2800:a4::1' })), '2800:a4::1')
    assert.equal(vercelClientIp(h({ 'x-real-ip': 'basura' })), null)

    const body = JSON.stringify({ a: 1 })
    const spoofed = new Request('https://api.x/api?__alas_path=/auth/login', {
      method: 'POST', body, headers: { 'CF-Connecting-IP': '6.6.6.6', 'x-real-ip': '200.1.2.3', 'Content-Type': 'application/json' },
    })
    const req = prepareVercelRequest(spoofed)
    assert.equal(req.url, 'https://api.x/auth/login')
    assert.equal(req.headers.get('cf-connecting-ip'), '200.1.2.3')
    assert.equal(req.headers.get('content-type'), 'application/json')
    assert.equal(await req.text(), body, 'el body pasa intacto')

    const noIp = withClientIp(new Request('https://api.x/health', { headers: { 'CF-Connecting-IP': '6.6.6.6' } }), null)
    assert.equal(noIp.headers.get('cf-connecting-ip'), null)
  })

  test('waitUntil: de la plataforma si existe; si no, se espera con settle()', async () => {
    const handed = []
    const a = createContext((p) => handed.push(p))
    a.ctx.waitUntil(Promise.resolve(1))
    assert.equal(handed.length, 1)
    assert.equal(a.pending.size, 0)

    let done = false
    const b = createContext(() => { throw new Error('sin contexto') }, { onError: () => {} })
    b.ctx.waitUntil(new Promise(r => setTimeout(() => { done = true; r() }, 20)))
    b.ctx.waitUntil(Promise.reject(new Error('falla en segundo plano')))
    await b.settle()
    assert.equal(done, true)
  })

  test('cliente JS generado (src/generated/alas-client-text.js) al día', async () => {
    assert.equal(buildClientText({ check: true }).changed, false, 'correr: node scripts/build-client-text.mjs')
    const mod = await import('../src/generated/alas-client-text.js')
    assert.equal(mod.default, readFileSync(path.join(ROOT, 'src', 'client', 'alas-client.js'), 'utf8'))
  })
})

// ── función de Vercel (api/index.mjs) ──────────────────────────────────────

describe('función de Vercel (api/index.mjs), simulada con Request', () => {
  // En un proceso aparte: api/index.mjs lee process.env al cargarse.
  const harness = path.join(TMP, 'vercel-harness.mjs')
  writeFileSync(harness, `
    const { default: fn } = await import(${JSON.stringify(new URL('../api/index.mjs', import.meta.url).href)})
    const out = {}
    const call = async (name, url, init) => {
      const res = await fn.fetch(new Request(url, init))
      out[name] = { status: res.status, cors: res.headers.get('access-control-allow-origin'), type: res.headers.get('content-type'), body: await res.text() }
    }
    const origin = { Origin: 'http://localhost:5173', 'x-real-ip': '200.1.2.3', 'CF-Connecting-IP': '6.6.6.6' }
    await call('health', 'https://alas-api.example/health?__alas_path=/health', { headers: origin })
    await call('healthDestino', 'https://alas-api.example/api?__alas_path=/health', { headers: origin })
    await call('cliente', 'https://alas-api.example/client/alas-client.js?__alas_path=/client/alas-client.js')
    await call('nada', 'https://alas-api.example/api?__alas_path=/nada', { headers: origin })
    await call('metodo', 'https://alas-api.example/api?__alas_path=/auth/login', { method: 'DELETE', headers: origin })
    await call('preflight', 'https://alas-api.example/api?__alas_path=/auth/login', { method: 'OPTIONS', headers: { ...origin, 'Access-Control-Request-Method': 'POST' } })
    process.stdout.write(JSON.stringify(out))
  `)

  function runHarness(extraEnv) {
    const env = { ...process.env }
    for (const k of Object.keys(env)) if (/^(DB_ENGINE|DATABASE_|PGLITE_|SUPABASE_|AUTH_SECRET|SSO_SECRET|ALLOWED_ORIGINS|VERCEL)/.test(k)) delete env[k]
    Object.assign(env, extraEnv)
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', harness], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
      let stdout = '', stderr = ''
      child.stdout.on('data', d => { stdout += d })
      child.stderr.on('data', d => { stderr += d })
      const timer = setTimeout(() => { child.kill(); reject(new Error('la función no respondió:\n' + stderr)) }, 30000)
      child.on('exit', code => {
        clearTimeout(timer)
        if (code !== 0) return reject(new Error(`harness terminó (${code}):\n${stderr}`))
        resolve({ out: JSON.parse(stdout), stderr })
      })
    })
  }

  test('rutas, CORS, cliente JS y ruta original', async () => {
    const pw = randomBytes(8).toString('hex')
    const { out, stderr } = await runHarness({
      AUTH_SECRET: randomBytes(32).toString('hex'), SSO_SECRET: randomBytes(32).toString('hex'),
      DB_ENGINE: 'postgres', DATABASE_URL: `postgresql://postgres:${pw}@127.0.0.1:9/postgres?sslmode=disable`,
      ALLOWED_ORIGINS: 'http://localhost:5173', VERCEL: '1', VERCEL_ENV: 'preview',
    })
    assert.equal(out.health.status, 200, out.health.body)
    assert.deepEqual(JSON.parse(out.health.body), { ok: true, service: 'alas-api' })
    assert.equal(out.health.cors, 'http://localhost:5173')
    assert.equal(out.healthDestino.status, 200, 'si Vercel entrega /api, se usa __alas_path')
    assert.equal(out.cliente.status, 200)
    assert.match(out.cliente.type, /javascript/)
    assert.equal(out.cliente.body, readFileSync(path.join(ROOT, 'src', 'client', 'alas-client.js'), 'utf8'))
    assert.equal(out.nada.status, 404)
    assert.equal(out.metodo.status, 405)
    assert.equal(out.preflight.status, 204)
    assert.equal(out.preflight.cors, 'http://localhost:5173')
    assert.ok(!stderr.includes(pw), 'los logs no muestran la contraseña de la base')
  })

  test('sin secretos responde 503 y lo loguea (sin valores)', async () => {
    const { out, stderr } = await runHarness({ VERCEL: '1' })
    assert.equal(out.health.status, 503)
    assert.match(stderr, /AUTH_SECRET/)
  })
})
