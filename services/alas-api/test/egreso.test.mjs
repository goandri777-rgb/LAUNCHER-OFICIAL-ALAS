// Egreso de la base: caché de autenticación por instancia (src/lib/auth-cache.js)
// y aviso de pestaña activa en el cliente (src/client/alas-client.js).
//
// Las pruebas de punta a punta corren contra la API levantada (una sola instancia:
// wrangler dev o el servidor Node), así que la invalidación tiene que ser inmediata.
//   BASE_URL=... ADMIN_USER=... ADMIN_PASSWORD=... node --test test/egreso.test.mjs
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { TtlCache, AUTH_CACHE_TTL_MS, cachedSession, cachedUser, cachedGrants, invalidateUser, invalidateSession, clearAuthCache } from '../src/lib/auth-cache.js'
import { buildClientText, CLIENT_SOURCE, CLIENT_TEXT_MODULE } from '../scripts/build-client-text.mjs'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
const ORIGIN = 'http://localhost:5173'
const MODULE_ORIGIN = 'https://flete-egreso.example'
const run = Date.now().toString(36)

async function api(method, path, { token, body, origin = ORIGIN, headers: extra = {} } = {}) {
  const headers = { Origin: origin, ...extra }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  let data = null
  const text = await res.text()
  try { data = JSON.parse(text) } catch { data = text }
  return { status: res.status, data, headers: res.headers }
}
const login = (username, password) => api('POST', '/auth/login', { body: { username, password } })
// Varias lecturas seguidas: la sesión queda en caché (si la hay).
async function warm(token, times = 3) {
  for (let i = 0; i < times; i++) assert.equal((await api('GET', '/auth/me', { token })).status, 200)
}

// ---------- Unidad: caché ----------

test('caché: TTL de 30 s y tamaño acotado', () => {
  assert.equal(AUTH_CACHE_TTL_MS, 30000)
  let t = 1000
  const c = new TtlCache({ max: 2, ttlMs: 30000, now: () => t })
  c.set('a', 1); c.set('b', 2)
  assert.equal(c.get('a'), 1)
  c.set('c', 3) // descarta el más viejo ('a')
  assert.equal(c.size, 2)
  assert.equal(c.get('a'), undefined)
  t += 29999
  assert.equal(c.get('b'), 2)
  t += 1
  assert.equal(c.get('b'), undefined, 'vence justo al cumplir el TTL')
  assert.equal(c.size, 1)
})

test('caché: invalidar a un usuario borra sus sesiones, su fila y sus permisos', async () => {
  clearAuthCache()
  let reads = 0
  const load = (row) => async () => { reads++; return row }
  await cachedSession('s1', load({ id: 'u1', sid: 's1' }))
  await cachedSession('s2', load({ id: 'u1', sid: 's2' }))
  await cachedSession('s3', load({ id: 'u2', sid: 's3' }))
  await cachedUser('u1', load({ id: 'u1' }))
  await cachedGrants('u1', load(['m1']))
  assert.equal(reads, 5)

  // Con caché: no relee.
  await cachedSession('s1', load(null)); await cachedUser('u1', load(null)); await cachedGrants('u1', load([]))
  assert.equal(reads, 5)

  invalidateUser('u1')
  assert.equal(await cachedSession('s1', load(null)), null, 'la sesión revocada se relee (y ya no está)')
  assert.equal(await cachedSession('s2', load(null)), null)
  assert.deepEqual(await cachedSession('s3', load(null)), { id: 'u2', sid: 's3' }, 'otro usuario sigue en caché')
  assert.equal(await cachedUser('u1', load(null)), null)
  assert.deepEqual([...await cachedGrants('u1', load([]))], [])

  invalidateSession('s3')
  assert.equal(await cachedSession('s3', load(null)), null)
  // Las copias devueltas no modifican lo guardado.
  const a = await cachedUser('u9', load({ id: 'u9', role: 'operador' }))
  a.role = 'admin'
  assert.equal((await cachedUser('u9', load(null))).role, 'operador')
  clearAuthCache()
})

// ---------- Cliente generado ----------

test('cliente: texto generado al día y con el aviso de pestaña activa', async () => {
  assert.equal(buildClientText({ check: true }).changed, false, 'correr node scripts/build-client-text.mjs')
  const src = readFileSync(CLIENT_SOURCE, 'utf8')
  for (const s of ["'alas-launcher:active'", 'isActive: isActive', 'onActiveChange: onActiveChange', "'alas:active'"]) {
    assert.ok(src.includes(s), `falta ${s} en alas-client.js`)
  }
  assert.ok(readFileSync(CLIENT_TEXT_MODULE, 'utf8').includes('alas-launcher:active'))
})

// ---------- Punta a punta (API corriendo) ----------

let admin
let apiUp = false
before(async () => {
  if (!ADMIN_PASSWORD) return
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/health')).ok) { apiUp = true; break } } catch {}
    await new Promise(r => setTimeout(r, 1000))
  }
  if (!apiUp) return
  const r = await login(ADMIN_USER, ADMIN_PASSWORD)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  admin = r.data.token
})
const e2e = (name, fn) => test(name, async (t) => {
  if (!ADMIN_PASSWORD || !apiUp) { t.skip('sin API o sin ADMIN_PASSWORD'); return }
  await fn(t)
})

e2e('cliente: la API sirve el mismo texto que src/client/alas-client.js', async () => {
  const r = await api('GET', '/client/alas-client.js')
  assert.equal(r.status, 200)
  assert.equal(r.data, readFileSync(CLIENT_SOURCE, 'utf8'))
})

async function newUser(prefix, role = 'operador') {
  const username = `${prefix}-${run}`
  const password = 'clave-egreso-1'
  const c = await api('POST', '/admin/users', { token: admin, body: { username, password, role } })
  assert.equal(c.status, 201, JSON.stringify(c.data))
  return { id: c.data.id, username, password }
}

e2e('caché de sesión: el logout corta al instante (misma instancia)', async () => {
  const u = await newUser('eg-out')
  try {
    const s1 = (await login(u.username, u.password)).data.token
    const s2 = (await login(u.username, u.password)).data.token
    await warm(s1); await warm(s2)
    assert.equal((await api('POST', '/auth/logout', { token: s1 })).status, 200)
    assert.equal((await api('GET', '/auth/me', { token: s1 })).status, 401, 'sesión cerrada, aunque estaba en caché')
    assert.equal((await api('GET', '/modules', { token: s1 })).status, 401)
    assert.equal((await api('GET', '/auth/me', { token: s2 })).status, 200, 'la otra sesión sigue')
  } finally {
    await api('DELETE', `/admin/users/${u.id}`, { token: admin })
  }
})

e2e('caché de sesión: cambio de clave propio y reset del admin cortan al instante', async () => {
  const u = await newUser('eg-pw')
  try {
    const a = (await login(u.username, u.password)).data.token
    const b = (await login(u.username, u.password)).data.token
    await warm(a); await warm(b)
    const ok = await api('POST', '/auth/password', { token: a, body: { current_password: u.password, new_password: 'nueva-egreso-22' } })
    assert.equal(ok.status, 200, JSON.stringify(ok.data))
    assert.equal((await api('GET', '/auth/me', { token: b })).status, 401, 'las otras sesiones quedan afuera aunque estaban en caché')
    const me = await api('GET', '/auth/me', { token: a })
    assert.equal(me.status, 200, 'la sesión que cambió la clave sigue')
    assert.equal(me.data.profile.must_change_password, false, 'y no queda con datos viejos de la caché')
    assert.equal((await login(u.username, u.password)).status, 401)

    // Reset por admin: revoca todas, incluida la que estaba en caché.
    await warm(a)
    assert.equal((await api('POST', `/admin/users/${u.id}/password`, { token: admin, body: { password: 'reset-egreso-33' } })).status, 200)
    assert.equal((await api('GET', '/auth/me', { token: a })).status, 401)
  } finally {
    await api('DELETE', `/admin/users/${u.id}`, { token: admin })
  }
})

e2e('caché de módulos: permisos, bloqueo, rol y URL (CORS) se ven al instante', async () => {
  const mods = (await api('GET', '/admin/modules', { token: admin })).data.data
  const flete = mods.find(m => m.key === 'flete')
  assert.ok(flete, 'falta el módulo flete')
  const prev = { url: flete.url || '', is_active: flete.is_active }
  const u = await newUser('eg-mod')
  try {
    assert.equal((await api('PATCH', `/admin/modules/${flete.id}`, { token: admin, body: { url: MODULE_ORIGIN + '/', is_active: true } })).status, 200)
    // CORS del módulo desde el catálogo en caché: la URL nueva vale enseguida.
    const pre = await api('OPTIONS', '/data/flete/transportistas', { origin: MODULE_ORIGIN, headers: { 'Access-Control-Request-Method': 'POST' } })
    assert.equal(pre.headers.get('access-control-allow-origin'), MODULE_ORIGIN)

    assert.equal((await api('PUT', `/admin/users/${u.id}/permissions/${flete.id}`, { token: admin })).status, 200)
    const s = (await login(u.username, u.password)).data.token
    const opened = await api('POST', '/modules/open', { token: s, body: { moduleKey: 'flete' } })
    assert.equal(opened.status, 200, JSON.stringify(opened.data))
    const mt = opened.data.token
    const verify = () => api('POST', '/sso/verify', { body: { token: mt }, origin: MODULE_ORIGIN })
    for (let i = 0; i < 3; i++) assert.deepEqual((await verify()).data.payload.permissions, ['flete'])

    // Rol: editar el usuario se refleja en el token de módulo.
    assert.equal((await api('PATCH', `/admin/users/${u.id}`, { token: admin, body: { role: 'supervisor' } })).status, 200)
    assert.equal((await verify()).data.payload.role, 'supervisor')

    // Quitar el permiso.
    assert.equal((await api('DELETE', `/admin/users/${u.id}/permissions/${flete.id}`, { token: admin })).status, 200)
    assert.deepEqual((await verify()).data.payload.permissions, [])
    assert.equal((await api('POST', '/data/flete/transportistas', { token: mt, origin: MODULE_ORIGIN, body: { op: 'select', limit: 1 } })).status, 403)

    // Bloquear: corta token de módulo y sesión.
    await api('PUT', `/admin/users/${u.id}/permissions/${flete.id}`, { token: admin })
    assert.deepEqual((await verify()).data.payload.permissions, ['flete'])
    assert.equal((await api('POST', `/admin/users/${u.id}/blocked`, { token: admin, body: { value: true } })).status, 200)
    assert.equal((await verify()).data.valid, false)
    assert.equal((await api('GET', '/auth/me', { token: s })).status, 401)

    // Módulo apagado por el admin: deja de abrirse al instante.
    await api('POST', `/admin/users/${u.id}/blocked`, { token: admin, body: { value: false } })
    const s2 = (await login(u.username, u.password)).data.token
    assert.equal((await api('POST', '/modules/open', { token: s2, body: { moduleKey: 'flete' } })).status, 200)
    assert.equal((await api('PATCH', `/admin/modules/${flete.id}`, { token: admin, body: { is_active: false } })).status, 200)
    assert.equal((await api('POST', '/modules/open', { token: s2, body: { moduleKey: 'flete' } })).status, 403)
  } finally {
    await api('DELETE', `/admin/users/${u.id}`, { token: admin })
    await api('PATCH', `/admin/modules/${flete.id}`, { token: admin, body: prev })
  }
})
