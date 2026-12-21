// Almacenes habilitados por usuario en el Calendario de tareas (lib/scopes.js):
// el panel admin los fija y el servidor los hace cumplir en /data y en las rpc.
//   BASE_URL=... ADMIN_USER=... ADMIN_PASSWORD=... node --test test/almacenes-calendario.test.mjs
// Escribe en la base LOCAL: un usuario de prueba y tareas en un día de 1900–1949 (se borran al final).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
const LAUNCHER = 'http://localhost:5173'
const run = Date.now().toString(36)
const DIA = `${1900 + (Date.now() % 50)}-03-${String(1 + (Math.floor(Date.now() / 600) % 28)).padStart(2, '0')}`
const ORIGIN = 'https://calendario.example'
const SCOPE = 'calendario-almacenes'

async function api(method, path, { token, body, origin = LAUNCHER } = {}) {
  const headers = { Origin: origin }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  let data = null
  try { data = await res.clone().json() } catch {}
  return { status: res.status, data }
}

let admin, adminId, mod, prevMod, hadPerm, userId, adminTok, userTok
const ids = {}
const eq = (col, value) => ({ col, op: 'eq', value })
const data = (tok, body) => api('POST', '/data/calendario/tareas', { token: tok, body, origin: ORIGIN })
const rpc = (tok, fn, args = {}) => api('POST', `/rpc/calendario/${fn}`, { token: tok, body: { args }, origin: ORIGIN })
const setScope = (value) => api('PUT', `/admin/users/${userId}/scopes/${SCOPE}`, { token: admin, body: { value } })
const openAs = async (tok) => {
  const r = await api('POST', '/modules/open', { token: tok, body: { moduleKey: 'calendario' } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return r.data.token
}

before(async () => {
  assert.ok(ADMIN_PASSWORD, 'Definí ADMIN_PASSWORD')
  const login = await api('POST', '/auth/login', { body: { username: ADMIN_USER, password: ADMIN_PASSWORD } })
  assert.equal(login.status, 200, JSON.stringify(login.data))
  admin = login.data.token
  adminId = (await api('GET', '/auth/me', { token: admin })).data.profile.id
  mod = (await api('GET', '/admin/modules', { token: admin })).data.data.find(m => m.key === 'calendario')
  assert.ok(mod, 'falta el módulo calendario')
  prevMod = { url: mod.url || '', is_active: !!mod.is_active }
  await api('PATCH', `/admin/modules/${mod.id}`, { token: admin, body: { url: ORIGIN + '/', is_active: true } })
  hadPerm = (await api('GET', '/modules', { token: admin })).data.allowed.some(x => x.key === 'calendario')
  await api('PUT', `/admin/users/${adminId}/permissions/${mod.id}`, { token: admin })
  adminTok = await openAs(admin)

  const username = 'alm-' + run
  const c = await api('POST', '/admin/users', { token: admin, body: { username, password: 'clave-segura-1', role: 'operador', full_name: 'Prueba almacenes' } })
  assert.ok(c.status < 300, JSON.stringify(c.data))
  userId = c.data.id
  await api('PUT', `/admin/users/${userId}/permissions/${mod.id}`, { token: admin })
  userTok = await openAs((await api('POST', '/auth/login', { body: { username, password: 'clave-segura-1' } })).data.token)

  // Una tarea en cada almacén (cargadas por el admin, sin restricción).
  for (const [k, dep] of [['central', 'Depósito Central'], ['fabrica', 'Fábrica'], ['luque', 'Depósito Luque Sanber']]) {
    const r = await data(adminTok, { op: 'insert', values: { titulo: `Alm ${k} ${run}`, fecha: DIA, deposito: dep, orden: 1 }, returning: true })
    assert.equal(r.status, 200, JSON.stringify(r.data))
    ids[k] = r.data.data[0].id
  }
})

after(async () => {
  if (adminTok) await data(adminTok, { op: 'delete', filters: [eq('fecha', DIA)] })
  if (userId) await api('DELETE', `/admin/users/${userId}`, { token: admin })
  if (mod) {
    if (!hadPerm) await api('DELETE', `/admin/users/${adminId}/permissions/${mod.id}`, { token: admin })
    await api('PATCH', `/admin/modules/${mod.id}`, { token: admin, body: prevMod })
  }
})

const visibles = async (tok) => (await data(tok, { op: 'select', columns: 'id,deposito', filters: [eq('fecha', DIA)], order: [{ col: 'id' }] })).data.data.map(t => t.deposito).sort()

test('catálogo y validación del panel admin', async () => {
  const cat = await api('GET', '/admin/scopes', { token: admin })
  assert.equal(cat.status, 200)
  assert.deepEqual(cat.data.data.find(s => s.scope === SCOPE).values, ['Depósito Central', 'Fábrica', 'Depósito Luque Sanber'])
  assert.equal((await setScope([])).status, 400, 'lista vacía')
  assert.equal((await setScope(['Depósito Inventado'])).status, 400, 'valor desconocido')
  assert.equal((await api('PUT', `/admin/users/${userId}/scopes/otra-cosa`, { token: admin, body: { value: ['x'] } })).status, 400, 'alcance desconocido')
  assert.equal((await api('PUT', `/admin/users/${userId}/scopes/${SCOPE}`, { token: userTok, body: { value: ['Fábrica'] } })).status, 401, 'token de módulo no sirve')
})

test('sin restricción ve los tres almacenes', async () => {
  const r = await rpc(userTok, 'mis_almacenes')
  assert.equal(r.status, 200)
  assert.equal(r.data.data.restringido, false)
  assert.equal(r.data.data.permitidos.length, 3)
  assert.deepEqual(await visibles(userTok), ['Depósito Central', 'Depósito Luque Sanber', 'Fábrica'])
})

test('con solo Fábrica: lee, crea, edita, borra y reordena solo en Fábrica', async () => {
  const s = await setScope(['Fábrica'])
  assert.equal(s.status, 200, JSON.stringify(s.data))
  assert.deepEqual((await api('GET', `/admin/users/${userId}/scopes`, { token: admin })).data.data, { [SCOPE]: ['Fábrica'] })

  const mine = (await rpc(userTok, 'mis_almacenes')).data.data
  assert.deepEqual(mine.permitidos, ['Fábrica'])
  assert.equal(mine.restringido, true)
  assert.deepEqual(await visibles(userTok), ['Fábrica'])

  // Crear: en otro almacén no; en Fábrica sí.
  assert.equal((await data(userTok, { op: 'insert', values: { titulo: 'No ' + run, fecha: DIA, deposito: 'Depósito Central' } })).status, 403)
  assert.equal((await data(userTok, { op: 'insert', values: { titulo: 'Sin almacén ' + run, fecha: DIA } })).status, 403)
  assert.equal((await data(userTok, { op: 'insert', values: { titulo: 'Sí ' + run, fecha: DIA, deposito: 'Fábrica' } })).status, 200)
  assert.equal((await data(userTok, { op: 'upsert', values: { id: ids.central, titulo: 'Pisar', fecha: DIA, deposito: 'Fábrica' } })).status, 403)

  // Editar / borrar una tarea de Central: no la encuentra (0 filas) y sigue intacta.
  const up = await data(userTok, { op: 'update', values: { titulo: 'Cambiada' }, filters: [eq('id', ids.central)], returning: true })
  assert.equal(up.status, 200); assert.equal(up.data.data.length, 0)
  const del = await data(userTok, { op: 'delete', filters: [eq('id', ids.central)], returning: true })
  assert.equal(del.status, 200); assert.equal(del.data.data.length, 0)
  const central = (await data(adminTok, { op: 'select', columns: 'titulo', filters: [eq('id', ids.central)] })).data.data[0]
  assert.equal(central.titulo, `Alm central ${run}`)

  // Mover una tarea de Fábrica a otro almacén: no.
  assert.equal((await data(userTok, { op: 'update', values: { deposito: 'Depósito Central' }, filters: [eq('id', ids.fabrica)] })).status, 403)
  assert.equal((await data(userTok, { op: 'update', values: { estado: 'En curso' }, filters: [eq('id', ids.fabrica)] })).status, 200)

  // Reordenar: la de Central no cambia; la de Fábrica sí.
  assert.equal((await rpc(userTok, 'reorder_tareas', { p_ids: [ids.central, ids.fabrica], p_ordenes: [9, 8] })).status, 200)
  const ord = Object.fromEntries((await data(adminTok, { op: 'select', columns: 'id,orden', filters: [eq('fecha', DIA)] })).data.data.map(t => [t.id, t.orden]))
  assert.equal(ord[ids.central], 1)
  assert.equal(ord[ids.fabrica], 8)

  // El admin (sin restricción propia) sigue viendo todo.
  assert.equal((await visibles(adminTok)).length, 4)
})

test('marcar todos los almacenes quita la restricción', async () => {
  const s = await setScope(['Depósito Central', 'Fábrica', 'Depósito Luque Sanber'])
  assert.equal(s.status, 200)
  assert.deepEqual((await api('GET', `/admin/users/${userId}/scopes`, { token: admin })).data.data, {})
  assert.equal((await rpc(userTok, 'mis_almacenes')).data.data.restringido, false)
  assert.equal((await visibles(userTok)).length, 4)
})
