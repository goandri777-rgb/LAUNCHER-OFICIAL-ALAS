// Rutas de módulo: /data/:module/:table, /sso/refresh y /client/alas-client.js.
//   ADMIN_PASSWORD=... npm test   (necesita la base local alas-flete migrada)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
const LAUNCHER = 'http://localhost:5173'
const MODULE_ORIGIN = 'https://flete.example'
const run = Date.now().toString(36)

async function api(method, path, { token, body, origin = LAUNCHER } = {}) {
  const headers = { Origin: origin }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  let data = null
  try { data = await res.clone().json() } catch {}
  return { status: res.status, data, headers: res.headers, res }
}
const db = (table, body, token) => api('POST', `/data/flete/${table}`, { token, body, origin: MODULE_ORIGIN })

let admin, adminId, fleteId, modToken, opUser, hadPermission
before(async () => {
  assert.ok(ADMIN_PASSWORD, 'Definí ADMIN_PASSWORD')
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/health')).ok) break } catch {}
    await new Promise(r => setTimeout(r, 1000))
  }
  admin = (await api('POST', '/auth/login', { body: { username: ADMIN_USER, password: ADMIN_PASSWORD } })).data.token
  const mods = await api('GET', '/admin/modules', { token: admin })
  fleteId = mods.data.data.find(m => m.key === 'flete').id
  await api('PATCH', `/admin/modules/${fleteId}`, { token: admin, body: { url: MODULE_ORIGIN + '/', is_active: true } })
  adminId = (await api('GET', '/auth/me', { token: admin })).data.profile.id
  hadPermission = (await api('GET', '/modules', { token: admin })).data.allowed.some(m => m.key === 'flete')
  await api('PUT', `/admin/users/${adminId}/permissions/${fleteId}`, { token: admin })
  const opened = await api('POST', '/modules/open', { token: admin, body: { moduleKey: 'flete' } })
  assert.equal(opened.status, 200, JSON.stringify(opened.data))
  modToken = opened.data.token
})

after(async () => {
  if (opUser) await api('DELETE', `/admin/users/${opUser}`, { token: admin })
  if (!hadPermission) await api('DELETE', `/admin/users/${adminId}/permissions/${fleteId}`, { token: admin })
  await api('PATCH', `/admin/modules/${fleteId}`, { token: admin, body: { url: '', is_active: false } })
})

test('cliente JS servido con CORS abierto', async () => {
  const r = await api('GET', '/client/alas-client.js', { origin: 'https://otro.example' })
  assert.equal(r.status, 200)
  assert.match(r.headers.get('content-type'), /javascript/)
  const text = await r.res.text()
  assert.ok(text.includes('window.Alas'), 'el archivo es el cliente')
})

test('data: sin token, con token de launcher o falso → 401', async () => {
  assert.equal((await db('transportistas', { op: 'select' })).status, 401)
  assert.equal((await db('transportistas', { op: 'select' }, admin)).status, 401, 'el token de sesión del launcher no sirve para datos')
  assert.equal((await db('transportistas', { op: 'select' }, 'abc.def')).status, 401)
})

test('data: CORS solo para el dominio del módulo', async () => {
  const ok = await db('transportistas', { op: 'select', limit: 1 }, modToken)
  assert.equal(ok.headers.get('access-control-allow-origin'), MODULE_ORIGIN)
  const bad = await api('POST', '/data/flete/transportistas', { token: modToken, body: { op: 'select' }, origin: 'https://malicioso.example' })
  assert.equal(bad.headers.get('access-control-allow-origin'), null)
  const pre = await fetch(BASE + '/data/flete/transportistas', { method: 'OPTIONS', headers: { Origin: MODULE_ORIGIN, 'Access-Control-Request-Method': 'POST' } })
  assert.equal(pre.status, 204)
  assert.equal(pre.headers.get('access-control-allow-origin'), MODULE_ORIGIN)
})

test('data: select con filtros, orden, booleanos y límites', async () => {
  const all = await db('transportistas', { op: 'select', columns: 'id,nombre,activo', order: [{ col: 'id' }] }, modToken)
  assert.equal(all.status, 200, JSON.stringify(all.data))
  assert.ok(all.data.data.length >= 37)
  assert.equal(typeof all.data.data[0].activo, 'boolean')
  const first = all.data.data[0]

  const one = await db('transportistas', { op: 'select', filters: [{ col: 'id', op: 'eq', value: first.id }] }, modToken)
  assert.equal(one.data.data.length, 1)
  assert.equal(one.data.data[0].nombre, first.nombre)

  const like = await db('transportistas', { op: 'select', columns: 'nombre', filters: [{ col: 'nombre', op: 'ilike', value: '%' + first.nombre.slice(0, 3).toLowerCase() + '%' }] }, modToken)
  assert.ok(like.data.data.some(r => r.nombre === first.nombre), 'ilike sin distinguir mayúsculas')

  const cams = await db('camiones', { op: 'select', columns: 'transportista_id,id', order: [{ col: 'transportista_id' }, { col: 'id' }], limit: 5, offset: 2 }, modToken)
  assert.equal(cams.data.data.length, 5)

  const desc = await db('transportistas', { op: 'select', columns: 'id', order: [{ col: 'id', ascending: false }], limit: 1 }, modToken)
  assert.equal(desc.data.data[0].id, all.data.data.at(-1).id)

  const inn = await db('transportistas', { op: 'select', columns: 'id', filters: [{ col: 'id', op: 'in', value: [first.id, all.data.data[1].id] }] }, modToken)
  assert.equal(inn.data.data.length, 2)
  const empty = await db('transportistas', { op: 'select', filters: [{ col: 'id', op: 'in', value: [] }] }, modToken)
  assert.deepEqual(empty.data.data, [])
})

test('data: validación de tablas, columnas y operaciones', async () => {
  assert.equal((await db('users', { op: 'select' }, modToken)).status, 404, 'tablas fuera del registro no existen')
  assert.equal((await api('POST', '/data/nada/x', { token: modToken, body: { op: 'select' }, origin: MODULE_ORIGIN })).status, 403, 'módulo ajeno: primero se valida el permiso')
  assert.equal((await db('transportistas', { op: 'select', columns: 'id,password_hash' }, modToken)).status, 400)
  assert.equal((await db('transportistas', { op: 'select', columns: 'id; drop table camiones' }, modToken)).status, 400)
  assert.equal((await db('transportistas', { op: 'select', filters: [{ col: 'nombre"--', op: 'eq', value: 1 }] }, modToken)).status, 400)
  assert.equal((await db('transportistas', { op: 'select', filters: [{ col: 'id', op: 'regex', value: 1 }] }, modToken)).status, 400)
  assert.equal((await db('transportistas', { op: 'drop' }, modToken)).status, 400)
  assert.equal((await db('transportistas', { op: 'delete' }, modToken)).status, 400, 'delete sin filtro')
  assert.equal((await db('transportistas', { op: 'update', values: { activo: false } }, modToken)).status, 400, 'update sin filtro')
  assert.equal((await db('clientes', { op: 'insert', values: { cod_cliente: 'X', nom_cliente: 'Y' } }, modToken)).status, 403, 'clientes es solo lectura')
  assert.equal((await db('clientes', { op: 'select', limit: 1 }, modToken)).status, 200)
})

test('data: ciclo insert → update → upsert → delete con JSON', async () => {
  const nombre = 'Repartidor prueba ' + run
  const ins = await db('repartidores', { op: 'insert', values: { nombre, activo: true }, returning: true }, modToken)
  assert.equal(ins.status, 200, JSON.stringify(ins.data))
  const id = ins.data.data[0].id
  assert.equal(ins.data.data[0].activo, true)
  assert.equal((await db('repartidores', { op: 'insert', values: { nombre } }, modToken)).status, 409, 'nombre único')

  const up = await db('repartidores', { op: 'update', values: { activo: false }, filters: [{ col: 'id', op: 'eq', value: id }], returning: true }, modToken)
  assert.equal(up.data.data[0].activo, false)

  const mes = '2099-' + String(Math.floor(Math.random() * 12) + 1).padStart(2, '0') + '-' + run
  const rep = { mes, data: { total: 10, filas: [{ a: 1 }] } }
  assert.equal((await db('fact_reporte', { op: 'upsert', values: rep, onConflict: 'mes' }, modToken)).status, 200)
  rep.data.total = 20
  assert.equal((await db('fact_reporte', { op: 'upsert', values: rep, onConflict: 'mes' }, modToken)).status, 200)
  const got = await db('fact_reporte', { op: 'select', filters: [{ col: 'mes', op: 'eq', value: mes }] }, modToken)
  assert.equal(got.data.data.length, 1)
  assert.deepEqual(got.data.data[0].data, { total: 20, filas: [{ a: 1 }] }, 'JSON vuelve como objeto')

  const or = await db('repartidores', { op: 'select', filters: [{ or: [{ col: 'id', op: 'eq', value: id }, { col: 'nombre', op: 'eq', value: '___' }] }] }, modToken)
  assert.equal(or.data.data.length, 1)

  const del = await db('repartidores', { op: 'delete', filters: [{ col: 'id', op: 'eq', value: id }], returning: true }, modToken)
  assert.equal(del.data.data.length, 1)
  await db('fact_reporte', { op: 'delete', filters: [{ col: 'mes', op: 'eq', value: mes }] }, modToken)
  const gone = await db('repartidores', { op: 'select', filters: [{ col: 'id', op: 'eq', value: id }] }, modToken)
  assert.deepEqual(gone.data.data, [])
})

test('sso/refresh: renueva un token vigente, rechaza uno falso', async () => {
  const r = await api('POST', '/sso/refresh', { body: { token: modToken }, origin: MODULE_ORIGIN })
  assert.equal(r.data.valid, true)
  assert.ok(r.data.token && r.data.token !== modToken)
  assert.ok(r.data.payload.exp > Date.now())
  assert.equal((await db('transportistas', { op: 'select', limit: 1 }, r.data.token)).status, 200)
  assert.equal((await api('POST', '/sso/refresh', { body: { token: 'x.y' } })).data.valid, false)
})

test('data: usuario sin permiso del módulo → 403; bloqueado → 401', async () => {
  const username = 'df-' + run
  const c = await api('POST', '/admin/users', { token: admin, body: { username, password: 'clave-segura-1', role: 'operador' } })
  opUser = c.data.id
  await api('PUT', `/admin/users/${opUser}/permissions/${fleteId}`, { token: admin })
  const t = (await api('POST', '/auth/login', { body: { username, password: 'clave-segura-1' } })).data.token
  const mt = (await api('POST', '/modules/open', { token: t, body: { moduleKey: 'flete' } })).data.token
  assert.equal((await db('transportistas', { op: 'select', limit: 1 }, mt)).status, 200)

  await api('DELETE', `/admin/users/${opUser}/permissions/${fleteId}`, { token: admin })
  assert.equal((await db('transportistas', { op: 'select', limit: 1 }, mt)).status, 403, 'quitar el permiso corta el acceso al instante')

  await api('PUT', `/admin/users/${opUser}/permissions/${fleteId}`, { token: admin })
  await api('POST', `/admin/users/${opUser}/blocked`, { token: admin, body: { value: true } })
  assert.equal((await db('transportistas', { op: 'select', limit: 1 }, mt)).status, 401)
})
