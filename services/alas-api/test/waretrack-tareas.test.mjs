// Waretrack usa las tareas del Calendario de tareas con su propio token
// (MODULE_SHARES en lib/sso.js): leer, cargar, editar y borrar tareas, y
// mis_almacenes; nada más del Calendario. Solo con permiso sobre los dos
// módulos y respetando los almacenes habilitados.
//   BASE_URL=... ADMIN_USER=... ADMIN_PASSWORD=... node --test test/waretrack-tareas.test.mjs
// Escribe en la base LOCAL: un usuario de prueba y tareas en un día de 1900–1949 (se borran al final).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
const LAUNCHER = 'http://localhost:5173'
const run = Date.now().toString(36)
const DIA = `${1900 + (Date.now() % 50)}-04-${String(1 + (Math.floor(Date.now() / 600) % 28)).padStart(2, '0')}`
const ORIGIN = 'https://modulos.example'
const SCOPE = 'calendario-almacenes'

async function api(method, path, { token, body, origin = LAUNCHER } = {}) {
  const headers = { Origin: origin }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  let data = null
  try { data = await res.clone().json() } catch {}
  return { status: res.status, data, headers: res.headers }
}

let admin, adminId, cal, wt, prev = {}, hadPerm = {}, userId, userLogin, calTok
const eq = (col, value) => ({ col, op: 'eq', value })
const tareas = (tok, body) => api('POST', '/data/calendario/tareas', { token: tok, body, origin: ORIGIN })
const rpc = (tok, fn, args = {}) => api('POST', `/rpc/calendario/${fn}`, { token: tok, body: { args }, origin: ORIGIN })
const grant = (uid, m) => api('PUT', `/admin/users/${uid}/permissions/${m.id}`, { token: admin })
const revoke = (uid, m) => api('DELETE', `/admin/users/${uid}/permissions/${m.id}`, { token: admin })
const open = async (tok, moduleKey) => api('POST', '/modules/open', { token: tok, body: { moduleKey } })
const openOk = async (tok, moduleKey) => {
  const r = await open(tok, moduleKey)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return r.data.token
}
const dias = async (tok) => (await tareas(tok, { op: 'select', columns: 'id,deposito', filters: [eq('fecha', DIA)], order: [{ col: 'id' }] }))

before(async () => {
  assert.ok(ADMIN_PASSWORD, 'Definí ADMIN_PASSWORD')
  const login = await api('POST', '/auth/login', { body: { username: ADMIN_USER, password: ADMIN_PASSWORD } })
  assert.equal(login.status, 200, JSON.stringify(login.data))
  admin = login.data.token
  adminId = (await api('GET', '/auth/me', { token: admin })).data.profile.id
  const mods = (await api('GET', '/admin/modules', { token: admin })).data.data
  cal = mods.find(m => m.key === 'calendario')
  wt = mods.find(m => m.key === 'waretrack')
  assert.ok(cal && wt, 'faltan los módulos calendario y waretrack en la base local')
  const allowed = (await api('GET', '/modules', { token: admin })).data.allowed
  for (const m of [cal, wt]) {
    prev[m.key] = { url: m.url || '', is_active: !!m.is_active }
    hadPerm[m.key] = allowed.some(x => x.key === m.key)
    await api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: { url: `${ORIGIN}/modulos/${m.key}/`, is_active: true } })
    await grant(adminId, m)
  }
  calTok = await openOk(admin, 'calendario')
  for (const [k, dep] of [['central', 'Depósito Central'], ['fabrica', 'Fábrica'], ['luque', 'Depósito Luque Sanber']]) {
    const r = await tareas(calTok, { op: 'insert', values: { titulo: `WT ${k} ${run}`, fecha: DIA, deposito: dep, orden: 1 }, returning: true })
    assert.equal(r.status, 200, JSON.stringify(r.data))
  }

  const username = 'wt-' + run
  const c = await api('POST', '/admin/users', { token: admin, body: { username, password: 'clave-segura-1', role: 'operador', full_name: 'Prueba Waretrack' } })
  assert.ok(c.status < 300, JSON.stringify(c.data))
  userId = c.data.id
  userLogin = (await api('POST', '/auth/login', { body: { username, password: 'clave-segura-1' } })).data.token
})

after(async () => {
  if (calTok) await tareas(calTok, { op: 'delete', filters: [eq('fecha', DIA)] })
  if (userId) await api('DELETE', `/admin/users/${userId}`, { token: admin })
  for (const m of [cal, wt]) {
    if (!m) continue
    if (!hadPerm[m.key]) await revoke(adminId, m)
    await api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: prev[m.key] })
  }
})

test('con los dos permisos: Waretrack lee las tareas y sus almacenes', async () => {
  await grant(userId, cal); await grant(userId, wt)
  const tok = await openOk(userLogin, 'waretrack')
  const r = await dias(tok)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.deepEqual(r.data.data.map(t => t.deposito).sort(), ['Depósito Central', 'Depósito Luque Sanber', 'Fábrica'])
  assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN, 'CORS para el origen de Waretrack')
  const v = await tareas(tok, { op: 'version' })
  assert.equal(v.status, 200); assert.equal(typeof v.data.data.version, 'number')
  const m = await rpc(tok, 'mis_almacenes')
  assert.equal(m.status, 200); assert.equal(m.data.data.permitidos.length, 3)
})

test('desde Waretrack se cargan, editan y borran tareas', async () => {
  const tok = await openOk(userLogin, 'waretrack')
  const c = await tareas(tok, { op: 'insert', values: { titulo: 'WT nueva ' + run, fecha: DIA, deposito: 'Fábrica', sector: 'Metalúrgica', usuario: 'Otro' }, columns: 'id,usuario,estado', returning: true })
  assert.equal(c.status, 200, JSON.stringify(c.data))
  const nueva = c.data.data[0]
  assert.equal(nueva.usuario, 'Prueba Waretrack', 'el servidor pone quién la cargó')
  const u = await tareas(tok, { op: 'update', values: { estado: 'Hecho', usuario: 'Otro' }, filters: [eq('id', nueva.id)], columns: 'id,estado,usuario', returning: true })
  assert.equal(u.status, 200, JSON.stringify(u.data))
  assert.deepEqual(u.data.data, [{ id: nueva.id, estado: 'Hecho', usuario: 'Prueba Waretrack' }])
  const d = await tareas(tok, { op: 'delete', filters: [eq('id', nueva.id)], columns: 'id', returning: true })
  assert.equal(d.status, 200, JSON.stringify(d.data))
  assert.deepEqual(d.data.data, [{ id: nueva.id }])
  assert.equal((await dias(calTok)).data.data.length, 3, 'quedan solo las tareas de antes')
})

test('desde Waretrack no se toca otra cosa del Calendario', async () => {
  const tok = await openOk(userLogin, 'waretrack')
  const id = (await dias(tok)).data.data[0].id
  assert.equal((await tareas(tok, { op: 'upsert', values: { id, titulo: 'No ' + run, fecha: DIA, deposito: 'Fábrica' } })).status, 403)
  assert.equal((await rpc(tok, 'reorder_tareas', { p_ids: [id], p_ordenes: [5] })).status, 403)
  assert.equal((await rpc(tok, 'ensure_user')).status, 403)
  assert.equal((await api('POST', '/data/calendario/incidents', { token: tok, body: { op: 'select' }, origin: ORIGIN })).status, 403)
  assert.equal((await api('POST', '/data/calendario/acuses', { token: tok, body: { op: 'insert', values: { numero: 'x' } }, origin: ORIGIN })).status, 403)
  assert.equal((await api('POST', '/data/inventario/tareas', { token: tok, body: { op: 'select' }, origin: ORIGIN })).status, 403)
  assert.equal((await dias(calTok)).data.data.length, 3, 'las tareas siguen intactas')
})

test('respeta los almacenes habilitados del usuario', async () => {
  const s = await api('PUT', `/admin/users/${userId}/scopes/${SCOPE}`, { token: admin, body: { value: ['Fábrica'] } })
  assert.equal(s.status, 200, JSON.stringify(s.data))
  const tok = await openOk(userLogin, 'waretrack')
  assert.deepEqual((await dias(tok)).data.data.map(t => t.deposito), ['Fábrica'])
  assert.deepEqual((await rpc(tok, 'mis_almacenes')).data.data.permitidos, ['Fábrica'])
  // escribir: solo en Fábrica; las tareas de otro almacén no se ven ni se tocan
  assert.equal((await tareas(tok, { op: 'insert', values: { titulo: 'No ' + run, fecha: DIA, deposito: 'Depósito Central' } })).status, 403)
  const central = (await dias(calTok)).data.data.find(t => t.deposito === 'Depósito Central').id
  const u = await tareas(tok, { op: 'update', values: { estado: 'Hecho' }, filters: [eq('id', central)], columns: 'id', returning: true })
  assert.equal(u.status, 200); assert.deepEqual(u.data.data, [])
  const d = await tareas(tok, { op: 'delete', filters: [eq('id', central)], columns: 'id', returning: true })
  assert.equal(d.status, 200); assert.deepEqual(d.data.data, [])
  const fab = (await dias(tok)).data.data[0].id
  assert.equal((await tareas(tok, { op: 'update', values: { deposito: 'Depósito Central' }, filters: [eq('id', fab)] })).status, 403, 'no se pasa a otro almacén')
  assert.equal((await dias(calTok)).data.data.length, 3)
  await api('PUT', `/admin/users/${userId}/scopes/${SCOPE}`, { token: admin, body: { value: null } })
})

test('sin permiso de Calendario, Waretrack no ve tareas', async () => {
  await revoke(userId, cal)
  const tok = await openOk(userLogin, 'waretrack')
  assert.equal((await dias(tok)).status, 403)
  assert.equal((await rpc(tok, 'mis_almacenes')).status, 403)
})

test('sin permiso de Waretrack, su token viejo deja de servir para las tareas', async () => {
  await grant(userId, cal)
  const tok = await openOk(userLogin, 'waretrack')
  const antes = await dias(tok)
  assert.equal(antes.status, 200, JSON.stringify(antes.data))
  await revoke(userId, wt)
  // La caché de permisos se invalida al cambiarlos desde el admin (misma instancia).
  assert.equal((await dias(tok)).status, 403)
  assert.equal((await open(userLogin, 'waretrack')).status, 403)
})

test('el Calendario abre en el mapa con su propio permiso (sin el de Waretrack)', async () => {
  await grant(userId, cal); await revoke(userId, wt)
  const r = await open(userLogin, 'calendario')
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.ok(!r.data.url.includes('/modulos/waretrack/'), 'sin vista: el calendario de siempre')
  const m = await api('POST', '/modules/open', { token: userLogin, body: { moduleKey: 'calendario', vista: 'mapa' } })
  assert.equal(m.status, 200, JSON.stringify(m.data))
  assert.ok(m.data.url.includes('/modulos/waretrack/'), 'vista mapa: la app del mapa 3D')
  // el token es del Calendario: lee y escribe sus tareas desde el mapa, con CORS para ese origen
  const lista = await tareas(m.data.token, { op: 'select', columns: 'id,deposito', filters: [eq('fecha', DIA)] })
  assert.equal(lista.status, 200, JSON.stringify(lista.data))
  assert.equal(lista.headers.get('access-control-allow-origin'), ORIGIN)
  const x = await api('POST', '/modules/open', { token: userLogin, body: { moduleKey: 'calendario', vista: 'otra' } })
  assert.equal(x.status, 200); assert.equal(x.data.url, r.data.url, 'vista desconocida: la de siempre')
  const w = await api('POST', '/modules/open', { token: userLogin, body: { moduleKey: 'waretrack', vista: 'mapa' } })
  assert.equal(w.status, 403, 'la vista no da permiso sobre Waretrack')
  await revoke(userId, cal)
  assert.equal((await api('POST', '/modules/open', { token: userLogin, body: { moduleKey: 'calendario', vista: 'mapa' } })).status, 403)
})
