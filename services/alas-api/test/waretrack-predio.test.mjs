// Lo que ven todos al abrir el mapa 3D (src/modules/waretrack.js), en los dos motores y
// sin servidor HTTP: se llama al handler directo, como lo hace /m/waretrack/* (src/index.js).
//   node --test test/waretrack-predio.test.mjs
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { handle } from '../src/modules/waretrack.js'
import { DB_BINDINGS } from '../src/lib/db/index.js'
import { SqliteD1Database, migrationDirs } from '../server/sqlite-d1.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = mkdtempSync(path.join(os.tmpdir(), 'alas-predio-'))
const closers = []
after(async () => { for (const c of closers) { try { await c() } catch {} } try { rmSync(tmp, { recursive: true, force: true }) } catch {} })

const ADMIN = { user: { id: 'a1', role: 'admin', username: 'qa', full_name: 'QA Admin' } }
const VIEW = { t: [1, 0, 2], dir: [0.5, 0.6, 0.5], zoom: 4.2, aw: 1500, ah: 900, fov: 26 }
const PLAN = { road: { from: -100, to: 120 }, cross: [], sites: { CEN: { x: 0, side: 'arriba', tower: null } } }

const sqlite = () => ({ DB: new SqliteD1Database(path.join(tmp, 'DB.sqlite'), { migrationsDir: migrationDirs(ROOT, DB_BINDINGS).DB }) })
async function postgres() {
  let mod
  try { await import('@electric-sql/pglite'); mod = await import('../src/lib/db/pglite.js') } catch { return null }
  const h = await mod.openPglite({}); closers.push(() => h.close())
  return { DB: mod.createPgliteDatabase({ schema: 'core', handle: h }) }
}
const call = async (env, access, method, rest, body) => {
  const req = new Request('https://x/m/waretrack/' + rest, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  try { const r = await handle(req, env, access, rest); return { status: r.status, data: await r.json() } } catch (e) { if (!e.status) throw e; return { status: e.status, reason: e.reason } }
}

for (const [engine, make] of [['sqlite', sqlite], ['postgres', postgres]]) {
  test(`${engine}: guarda solo un administrador, todos leen, con historial y sin pisarse`, async (t) => {
    const env = await make(); if (!env) return t.skip('falta @electric-sql/pglite')
    // sin nada guardado
    let r = await call(env, ADMIN, 'GET', 'predio')
    assert.deepEqual([r.status, r.data.ready, r.data.canEdit, r.data.data], [200, true, true, null])
    // los demás perfiles leen y no guardan
    for (const role of ['supervisor', 'operador', 'invitado', 'calendario']) {
      const U = { user: { id: 'u', role, username: 'u' } }
      assert.equal((await call(env, U, 'PUT', 'predio', { base: 0, value: { plan: PLAN } })).status, 403, role)
      assert.equal((await call(env, U, 'GET', 'predio/versiones')).status, 403, role)
      r = await call(env, U, 'GET', 'predio'); assert.deepEqual([r.status, r.data.canEdit], [200, false])
    }
    // primer guardado y lectura
    r = await call(env, ADMIN, 'PUT', 'predio', { base: 0, value: { plan: PLAN, views: { ALL: VIEW, FAB: VIEW }, light: 'dia', extra: 1 } })
    assert.equal(r.status, 200, r.reason); assert.equal(r.data.data.version, 1)
    r = await call(env, { user: { id: 'u', role: 'operador' } }, 'GET', 'predio')
    assert.deepEqual(r.data.data.value, { plan: PLAN, views: { ALL: VIEW, FAB: VIEW }, light: 'dia' })
    assert.equal(r.data.data.updatedBy, 'QA Admin')
    // con una versión vieja no pisa
    assert.equal((await call(env, ADMIN, 'PUT', 'predio', { base: 0, value: {} })).status, 409)
    // quedan las últimas 20
    for (let v = 1; v < 24; v++) assert.equal((await call(env, ADMIN, 'PUT', 'predio', { base: v, value: { light: 'noche' } })).status, 200)
    r = await call(env, ADMIN, 'GET', 'predio/versiones')
    assert.equal(r.data.data.length, 20); assert.equal(r.data.data[0].version, 24)
    assert.equal((await call(env, ADMIN, 'GET', 'predio/versiones/10')).data.data.value.light, 'noche')
    assert.equal((await call(env, ADMIN, 'GET', 'predio/versiones/1')).status, 404)
  })
}

test('rechaza datos con mala forma', async () => {
  const env = { DB: { prepare() { throw new Error('no tenía que llegar a la base') } } }
  for (const value of [null, [], { plan: 'x' }, { plan: { road: { from: 5, to: 1 }, cross: [], sites: {} } }, { views: { OTRO: VIEW } }, { views: { ALL: { ...VIEW, zoom: 0 } } }, { views: { ALL: { ...VIEW, dir: [0, 0, 0] } } }, { views: { ALL: { ...VIEW, fov: 170 } } }, { light: 'roja' }])
    assert.equal((await call(env, ADMIN, 'PUT', 'predio', { base: 0, value })).status, 400, JSON.stringify(value))
})

test('sin la tabla: se lee lo estándar y guardar avisa', async () => {
  const no = () => { throw new Error('D1_ERROR: no such table: module_config: SQLITE_ERROR') }
  const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => no(), all: async () => no(), run: async () => no() }) }) } }
  const r = await call(env, ADMIN, 'GET', 'predio'); assert.deepEqual([r.status, r.data.ready, r.data.data], [200, false, null])
  assert.equal((await call(env, ADMIN, 'PUT', 'predio', { base: 0, value: {} })).status, 503)
  assert.equal((await call(env, { user: { role: 'operador' } }, 'PUT', 'predio', { base: 0, value: {} })).status, 403)
})
