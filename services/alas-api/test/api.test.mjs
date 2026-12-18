// Prueba de punta a punta contra la API corriendo (por defecto `npm run dev`).
//   ADMIN_PASSWORD=... npm test            (BASE_URL opcional, default http://127.0.0.1:8787)
// Usa una base LOCAL: crea usuarios y cambia módulos de prueba.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
const ORIGIN = 'http://localhost:5173'
const run = Date.now().toString(36)

async function api(method, path, { token, body, origin = ORIGIN } = {}) {
  const headers = { Origin: origin }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  let data = null
  try { data = await res.json() } catch {}
  return { status: res.status, data, headers: res.headers }
}

let admin
before(async () => {
  assert.ok(ADMIN_PASSWORD, 'Definí ADMIN_PASSWORD')
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/health')).ok) break } catch {}
    await new Promise(r => setTimeout(r, 1000))
  }
  const r = await api('POST', '/auth/login', { body: { username: ADMIN_USER, password: ADMIN_PASSWORD } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  admin = r.data.token
})

test('health y rutas desconocidas', async () => {
  assert.equal((await api('GET', '/health')).status, 200)
  assert.equal((await api('GET', '/nada')).status, 404)
  assert.equal((await api('DELETE', '/auth/login')).status, 405)
})

test('CORS: origen permitido sí, desconocido no; verify abierto', async () => {
  const ok = await api('GET', '/health')
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN)
  const bad = await api('GET', '/health', { origin: 'https://malicioso.example' })
  assert.equal(bad.headers.get('access-control-allow-origin'), null)
  const verify = await api('POST', '/sso/verify', { body: { token: 'x' }, origin: 'https://cualquier-modulo.example' })
  assert.equal(verify.headers.get('access-control-allow-origin'), 'https://cualquier-modulo.example')
  assert.equal(verify.data.valid, false)
})

test('login: credenciales malas, sin sesión, token falso', async () => {
  const bad = await api('POST', '/auth/login', { body: { username: 'no-existe-' + run, password: 'xxxxxxxx' } })
  assert.equal(bad.status, 401)
  assert.equal((await api('GET', '/auth/me')).status, 401)
  assert.equal((await api('GET', '/auth/me', { token: 'abc.def' })).status, 401)
  const me = await api('GET', '/auth/me', { token: admin })
  assert.equal(me.status, 200)
  assert.equal(me.data.profile.role, 'admin')
  assert.equal(me.data.profile.password_hash, undefined, 'nunca exponer el hash')
})

test('flujo completo: crear usuario, permiso, abrir módulo, SSO, bloqueo', async () => {
  const username = 'op-' + run
  const password = 'clave-segura-1'

  const created = await api('POST', '/admin/users', { token: admin, body: { username, password, fullName: 'Operador Prueba', role: 'operador' } })
  assert.equal(created.status, 201, JSON.stringify(created.data))
  const userId = created.data.id
  assert.equal((await api('POST', '/admin/users', { token: admin, body: { username, password, role: 'operador' } })).status, 409)
  assert.equal((await api('POST', '/admin/users', { token: admin, body: { username: 'A B', password, role: 'operador' } })).status, 400)
  assert.equal((await api('POST', '/admin/users', { token: admin, body: { username: 'x-' + run, password: 'corta', role: 'operador' } })).status, 400)

  const mods = await api('GET', '/admin/modules', { token: admin })
  const flete = mods.data.data.find(m => m.key === 'flete')
  assert.ok(flete)
  assert.equal((await api('PATCH', `/admin/modules/${flete.id}`, { token: admin, body: { url: 'ftp://x' } })).status, 400)
  const upd = await api('PATCH', `/admin/modules/${flete.id}`, { token: admin, body: { url: 'https://flete.example', is_active: true } })
  assert.equal(upd.status, 200)

  const login = await api('POST', '/auth/login', { body: { username: username.toUpperCase(), password } })
  assert.equal(login.status, 200, 'username sin distinguir mayúsculas')
  const op = login.data.token

  // Un operador no entra al panel admin.
  assert.equal((await api('GET', '/admin/users', { token: op })).status, 403)
  assert.equal((await api('POST', '/sidebar-projects', { token: op, body: { name: 'x' } })).status, 403)

  // Sin permiso: lo ve en el catálogo pero no lo puede abrir.
  let list = await api('GET', '/modules', { token: op })
  assert.ok(list.data.catalog.some(m => m.key === 'flete'))
  assert.ok(!list.data.allowed.some(m => m.key === 'flete'))
  assert.ok(!list.data.catalog.some(m => m.key === 'estibadores-bg'), 'BG solo para proveedor-bg')
  assert.equal((await api('POST', '/modules/open', { token: op, body: { moduleKey: 'flete' } })).status, 403)

  // Con permiso.
  assert.equal((await api('PUT', `/admin/users/${userId}/permissions/${flete.id}`, { token: admin })).status, 200)
  list = await api('GET', '/modules', { token: op })
  assert.ok(list.data.allowed.some(m => m.key === 'flete'))
  assert.ok(!JSON.stringify(list.data).includes('flete.example'), 'el catálogo no expone URLs')
  const opened = await api('POST', '/modules/open', { token: op, body: { moduleKey: 'flete' } })
  assert.equal(opened.status, 200, JSON.stringify(opened.data))
  assert.equal(opened.data.url, 'https://flete.example')

  // El módulo verifica el token.
  let v = await api('POST', '/sso/verify', { body: { token: opened.data.token }, origin: 'https://flete.example' })
  assert.equal(v.data.valid, true)
  assert.equal(v.data.payload.role, 'operador')
  assert.deepEqual(v.data.payload.permissions, ['flete'])
  const tampered = opened.data.token.slice(0, -2) + (opened.data.token.endsWith('AA') ? 'BB' : 'AA')
  assert.equal((await api('POST', '/sso/verify', { body: { token: tampered } })).data.valid, false)

  // Revocar el permiso se nota al instante en la verificación.
  assert.equal((await api('DELETE', `/admin/users/${userId}/permissions/${flete.id}`, { token: admin })).status, 200)
  v = await api('POST', '/sso/verify', { body: { token: opened.data.token } })
  assert.deepEqual(v.data.payload.permissions, [])

  // Bloquear: corta la sesión y el SSO.
  assert.equal((await api('POST', `/admin/users/${userId}/blocked`, { token: admin, body: { value: true } })).status, 200)
  assert.equal((await api('GET', '/auth/me', { token: op })).status, 401)
  assert.equal((await api('POST', '/sso/verify', { body: { token: opened.data.token } })).data.valid, false)
  assert.equal((await api('POST', '/auth/login', { body: { username, password } })).status, 403)
  await api('POST', `/admin/users/${userId}/blocked`, { token: admin, body: { value: false } })

  // Cambio de contraseña por admin.
  assert.equal((await api('POST', `/admin/users/${userId}/password`, { token: admin, body: { password: 'otra-clave-22' } })).status, 200)
  assert.equal((await api('POST', '/auth/login', { body: { username, password } })).status, 401)
  const relog = await api('POST', '/auth/login', { body: { username, password: 'otra-clave-22' } })
  assert.equal(relog.status, 200)

  // Logout invalida el token.
  assert.equal((await api('POST', '/auth/logout', { token: relog.data.token })).status, 200)
  assert.equal((await api('GET', '/auth/me', { token: relog.data.token })).status, 401)

  // Admin no puede autodeshabilitarse ni borrar a otro admin; sí borrar al operador.
  const meAdmin = (await api('GET', '/auth/me', { token: admin })).data.profile
  assert.equal((await api('POST', `/admin/users/${meAdmin.id}/active`, { token: admin, body: { value: false } })).status, 400)
  assert.equal((await api('PATCH', `/admin/users/${meAdmin.id}`, { token: admin, body: { role: 'operador' } })).status, 400)
  assert.equal((await api('DELETE', `/admin/users/${userId}`, { token: admin })).status, 200)

  const logs = await api('GET', '/admin/logs?limit=20', { token: admin })
  assert.ok(logs.data.data.some(l => l.action === 'open_module'))
  await api('PATCH', `/admin/modules/${flete.id}`, { token: admin, body: { url: '', is_active: false } })
})

test('rol exclusivo proveedor-bg solo ve Estibadores BG', async () => {
  const username = 'bg-' + run
  const c = await api('POST', '/admin/users', { token: admin, body: { username, password: 'clave-segura-1', role: 'proveedor-bg' } })
  const t = (await api('POST', '/auth/login', { body: { username, password: 'clave-segura-1' } })).data.token
  const list = await api('GET', '/modules', { token: t })
  assert.deepEqual(list.data.catalog.map(m => m.key), ['estibadores-bg'])
  await api('DELETE', `/admin/users/${c.data.id}`, { token: admin })
})

test('sidebar: admin crea, reordena y borra', async () => {
  const a = await api('POST', '/sidebar-projects', { token: admin, body: { name: 'Proyecto ' + run } })
  const b = await api('POST', '/sidebar-projects', { token: admin, body: { name: 'Otro ' + run, status: 'pausado' } })
  assert.equal(a.status, 201)
  const ids = [b.data.data[0].id, a.data.data[0].id]
  assert.equal((await api('POST', '/sidebar-projects/reorder', { token: admin, body: { ids } })).status, 200)
  const list = await api('GET', '/sidebar-projects', { token: admin })
  const mine = list.data.data.filter(p => ids.includes(p.id)).map(p => p.id)
  assert.deepEqual(mine, ids)
  for (const id of ids) assert.equal((await api('DELETE', `/sidebar-projects/${id}`, { token: admin })).status, 200)
})

test('fuerza bruta: 5 intentos fallidos bloquean 15 min', async () => {
  const username = 'fb-' + run
  await api('POST', '/admin/users', { token: admin, body: { username, password: 'clave-segura-1', role: 'invitado' } })
  for (let i = 0; i < 5; i++) {
    assert.equal((await api('POST', '/auth/login', { body: { username, password: 'mala-' + i } })).status, 401)
  }
  const blocked = await api('POST', '/auth/login', { body: { username, password: 'clave-segura-1' } })
  assert.equal(blocked.status, 429, 'ni con la clave correcta mientras dura el bloqueo')
  const users = (await api('GET', '/admin/users', { token: admin })).data.data
  await api('DELETE', `/admin/users/${users.find(u => u.username === username).id}`, { token: admin })
})

test('cambio de contraseña por el propio usuario', async () => {
  const username = 'clave-' + run
  const temp = 'provisoria-123'
  const created = await api('POST', '/admin/users', { token: admin, body: { username, password: temp, role: 'operador' } })
  assert.equal(created.status, 201, JSON.stringify(created.data))

  const s1 = await api('POST', '/auth/login', { body: { username, password: temp } })
  assert.equal(s1.status, 200)
  assert.equal(s1.data.profile.must_change_password, true, 'clave creada por admin = provisoria')
  const s2 = await api('POST', '/auth/login', { body: { username, password: temp } })
  const t1 = s1.data.token

  assert.equal((await api('POST', '/auth/password', { body: { current_password: temp, new_password: 'nueva-clave-99' } })).status, 401)
  const wrong = await api('POST', '/auth/password', { token: t1, body: { current_password: 'otra-cosa-1', new_password: 'nueva-clave-99' } })
  assert.equal(wrong.status, 400)
  assert.match(wrong.data.reason, /actual/)
  assert.equal((await api('POST', '/auth/password', { token: t1, body: { current_password: temp, new_password: 'corta' } })).status, 400)
  assert.equal((await api('POST', '/auth/password', { token: t1, body: { current_password: temp, new_password: temp } })).status, 400)
  assert.equal((await api('POST', '/auth/password', { token: t1, body: { current_password: temp, new_password: `x-${username}-1` } })).status, 400)

  const ok = await api('POST', '/auth/password', { token: t1, body: { current_password: temp, new_password: 'nueva-clave-99' } })
  assert.equal(ok.status, 200, JSON.stringify(ok.data))
  assert.equal(ok.data.profile.must_change_password, false)
  assert.equal((await api('GET', '/auth/me', { token: t1 })).data.profile.must_change_password, false, 'la sesión actual sigue')
  assert.equal((await api('GET', '/auth/me', { token: s2.data.token })).status, 401, 'las otras sesiones se cierran')
  assert.equal((await api('POST', '/auth/login', { body: { username, password: temp } })).status, 401, 'la provisoria ya no sirve')
  const again = await api('POST', '/auth/login', { body: { username, password: 'nueva-clave-99' } })
  assert.equal(again.status, 200)
  assert.equal(again.data.profile.must_change_password, false)

  // Un reset del admin la vuelve provisoria.
  assert.equal((await api('POST', `/admin/users/${created.data.id}/password`, { token: admin, body: { password: 'reseteada-77' } })).status, 200)
  const reset = await api('POST', '/auth/login', { body: { username, password: 'reseteada-77' } })
  assert.equal(reset.data.profile.must_change_password, true)
  await api('DELETE', `/admin/users/${created.data.id}`, { token: admin })
})

test('calendario abre la app de inventario en modo solo calendario', async () => {
  // Con la dirección vacía se usa la entrada por defecto (MODULES_BASE_URL/modulos/...).
  const mods = (await api('GET', '/admin/modules', { token: admin })).data.data
  // El admin de la prueba puede no tener permiso sobre estos módulos (base nueva):
  // se le da y al final se deja como estaba.
  const me = (await api('GET', '/auth/me', { token: admin })).data.profile
  const tenia = new Set((await api('GET', `/admin/users/${me.id}/permissions`, { token: admin })).data.data.map(p => p.module_id))
  const prev = {}
  for (const key of ['calendario', 'inventario']) {
    const m = mods.find(x => x.key === key)
    prev[key] = m
    await api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: { url: '', is_active: true } })
    if (!tenia.has(m.id)) await api('PUT', `/admin/users/${me.id}/permissions/${m.id}`, { token: admin })
  }
  try {
    const cal = await api('POST', '/modules/open', { token: admin, body: { moduleKey: 'calendario' } })
    assert.equal(cal.status, 200, JSON.stringify(cal.data))
    assert.match(cal.data.url, /\/modulos\/inventario\/calendario\?vista=calendario$/)
    const inv = await api('POST', '/modules/open', { token: admin, body: { moduleKey: 'inventario' } })
    assert.equal(inv.status, 200, JSON.stringify(inv.data))
    assert.match(inv.data.url, /\/modulos\/inventario\/$/)
  } finally {
    for (const m of Object.values(prev)) {
      await api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: { url: m.url || '', is_active: m.is_active } })
      if (!tenia.has(m.id)) await api('DELETE', `/admin/users/${me.id}/permissions/${m.id}`, { token: admin })
    }
  }
})
