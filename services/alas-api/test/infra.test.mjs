// Infraestructura compartida de módulos: filtros grandes, count/head, version,
// rpc, APIs propias (/m/...) y archivos (/files/...).
//   ADMIN_PASSWORD=... npm test   (bases locales migradas: npm run db:migrate:all:local)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
const LAUNCHER = 'http://localhost:5173'
const ORIGINS = {
  flete: 'https://flete.example',
  'monitoreo-pedidos': 'https://mp.example',
  calendario: 'https://calendario.example',
}

async function api(method, path, { token, body, origin = LAUNCHER, raw, headers: extra } = {}) {
  const headers = { Origin: origin, ...extra }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined && !raw) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + path, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) })
  let data = null
  try { data = await res.clone().json() } catch {}
  return { status: res.status, data, headers: res.headers, res }
}

let admin, adminId, mods
const restore = []
const tokens = {}

async function openModule(key) {
  const m = mods.find(x => x.key === key)
  assert.ok(m, `falta el módulo ${key}`)
  await api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: { url: ORIGINS[key] + '/', is_active: true } })
  const had = (await api('GET', '/modules', { token: admin })).data.allowed.some(x => x.key === key)
  await api('PUT', `/admin/users/${adminId}/permissions/${m.id}`, { token: admin })
  restore.push(async () => {
    if (!had) await api('DELETE', `/admin/users/${adminId}/permissions/${m.id}`, { token: admin })
    await api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: { url: '', is_active: false } })
  })
  const r = await api('POST', '/modules/open', { token: admin, body: { moduleKey: key } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return r.data.token
}

before(async () => {
  assert.ok(ADMIN_PASSWORD, 'Definí ADMIN_PASSWORD')
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/health')).ok) break } catch {}
    await new Promise(r => setTimeout(r, 1000))
  }
  admin = (await api('POST', '/auth/login', { body: { username: ADMIN_USER, password: ADMIN_PASSWORD } })).data.token
  mods = (await api('GET', '/admin/modules', { token: admin })).data.data
  adminId = (await api('GET', '/auth/me', { token: admin })).data.profile.id
  for (const key of Object.keys(ORIGINS)) tokens[key] = await openModule(key)
})

after(async () => {
  for (const fn of restore.reverse()) await fn()
})

const db = (table, body) => api('POST', `/data/flete/${table}`, { token: tokens.flete, body, origin: ORIGINS.flete })

test('in() con más de 100 valores y not_in', async () => {
  const all = await db('camiones', { op: 'select', columns: 'id', order: [{ col: 'id' }] })
  assert.equal(all.status, 200, JSON.stringify(all.data))
  const ids = all.data.data.map(r => r.id)
  assert.ok(ids.length >= 80)
  // 150 valores: supera el tope de 100 parámetros de D1 si no se usa json_each.
  const many = [...ids, ...Array.from({ length: 150 - ids.length }, (_, i) => -1 - i)]
  const inn = await db('camiones', { op: 'select', columns: 'id', filters: [{ col: 'id', op: 'in', value: many }] })
  assert.equal(inn.status, 200, JSON.stringify(inn.data))
  assert.equal(inn.data.data.length, ids.length)
  const notIn = await db('camiones', { op: 'select', columns: 'id', filters: [{ col: 'id', op: 'not_in', value: ids.slice(1) }] })
  assert.deepEqual(notIn.data.data.map(r => r.id), [ids[0]])
  const textIn = await api('POST', '/data/flete/transportistas', {
    token: tokens.flete, origin: ORIGINS.flete,
    body: { op: 'select', columns: 'nombre', filters: [{ col: 'nombre', op: 'in', value: Array.from({ length: 120 }, (_, i) => 'x' + i) }] },
  })
  assert.deepEqual(textIn.data.data, [])
})

test('count exact y head', async () => {
  const total = await db('camiones', { op: 'select', columns: 'id', count: 'exact', limit: 3 })
  assert.equal(total.data.data.length, 3)
  assert.ok(total.data.count >= 80)
  const head = await db('camiones', { op: 'select', count: 'exact', head: true })
  assert.equal(head.data.data, null)
  assert.equal(head.data.count, total.data.count)
})

test('version: número por tabla', async () => {
  const v = await db('transportistas', { op: 'version' })
  assert.equal(v.status, 200)
  assert.equal(typeof v.data.data.version, 'number')
})

test('rpc desconocida → 404 PGRST202', async () => {
  const r = await api('POST', '/rpc/flete/no_existe', { token: tokens.flete, body: {}, origin: ORIGINS.flete })
  assert.equal(r.status, 404)
  assert.equal(r.data.code, 'PGRST202')
})

test('/m/monitoreo-pedidos: token, permiso y CORS', async () => {
  const path = '/m/monitoreo-pedidos/api/model'
  assert.equal((await api('GET', path, { origin: ORIGINS['monitoreo-pedidos'] })).status, 401)
  assert.equal((await api('GET', path, { token: tokens.flete, origin: ORIGINS['monitoreo-pedidos'] })).status, 403, 'token de otro módulo')
  const ok = await api('GET', path, { token: tokens['monitoreo-pedidos'], origin: ORIGINS['monitoreo-pedidos'] })
  assert.ok([200, 404].includes(ok.status), `estado ${ok.status}: ${JSON.stringify(ok.data)}`)
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGINS['monitoreo-pedidos'])
  const st = await api('GET', '/m/monitoreo-pedidos/api/state', { token: tokens['monitoreo-pedidos'], origin: ORIGINS['monitoreo-pedidos'] })
  assert.equal(st.status, 200, JSON.stringify(st.data))
  assert.equal((await api('GET', '/m/nada/x', { token: tokens.flete })).status, 404)
})

test('archivos: subir, ver, duplicado, tipo, borrar', async (t) => {
  const tk = tokens.calendario
  const o = ORIGINS.calendario
  const name = `prueba/${Date.now().toString(36)}.png`
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])
  const up = await api('POST', `/files/calendario/evidencias/${name}`, { token: tk, origin: o, raw: png, headers: { 'Content-Type': 'image/png' } })
  if (up.status === 404) return t.skip('el registro de calendario todavía no declara el bucket evidencias')
  assert.equal(up.status, 200, JSON.stringify(up.data))
  assert.equal(up.data.data.path, name)

  const get = await fetch(`${BASE}/files/calendario/evidencias/${name}`)
  assert.equal(get.status, 200)
  assert.equal(get.headers.get('content-type'), 'image/png')
  assert.deepEqual(new Uint8Array(await get.arrayBuffer()), png)
  // Mismo archivo visto desde la otra clave del grupo (inventario).
  assert.equal((await fetch(`${BASE}/files/inventario/evidencias/${name}`)).status, 200)

  assert.equal((await api('POST', `/files/calendario/evidencias/${name}`, { token: tk, origin: o, raw: png, headers: { 'Content-Type': 'image/png' } })).status, 409)
  assert.equal((await api('POST', `/files/calendario/evidencias/${name}`, { token: tk, origin: o, raw: png, headers: { 'Content-Type': 'image/png', 'x-upsert': 'true' } })).status, 200)
  assert.equal((await api('POST', `/files/calendario/evidencias/x.html`, { token: tk, origin: o, raw: '<script>1</script>', headers: { 'Content-Type': 'text/html' } })).status, 415)
  assert.equal((await api('POST', `/files/calendario/evidencias/mal%20nombre.png`, { token: tk, origin: o, raw: png, headers: { 'Content-Type': 'image/png' } })).status, 400)
  assert.equal((await api('POST', `/files/calendario/evidencias/y.png`, { origin: o, raw: png, headers: { 'Content-Type': 'image/png' } })).status, 401)

  assert.equal((await api('DELETE', `/files/calendario/evidencias/${name}`, { token: tk, origin: o })).status, 200)
  assert.equal((await fetch(`${BASE}/files/calendario/evidencias/${name}`)).status, 404)
})

test('ilike sin distinguir mayúsculas acentuadas ni Ñ', async () => {
  const nombre = 'ÑANDÚ ÁRBOL ' + Date.now().toString(36)
  const ins = await db('repartidores', { op: 'insert', values: { nombre, activo: true }, returning: true })
  assert.equal(ins.status, 200, JSON.stringify(ins.data))
  const id = ins.data.data[0].id
  for (const pat of ['%ñandú%', '%ÑANDÚ%', '%árbol%']) {
    const r = await db('repartidores', { op: 'select', columns: 'id', filters: [{ col: 'nombre', op: 'ilike', value: pat }] })
    assert.ok(r.data.data.some(x => x.id === id), `ilike ${pat}`)
  }
  await db('repartidores', { op: 'delete', filters: [{ col: 'id', op: 'eq', value: id }] })
})
