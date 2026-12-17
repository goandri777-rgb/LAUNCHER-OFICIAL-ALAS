// Módulo Personal: /m/personal/* (me, load/save con versión, Estibadores BG).
//   ADMIN_PASSWORD=... npm test   (necesita la base local alas-personal migrada)
// Escribe en la base LOCAL: guarda versiones de "horarios" y crea personas/jornadas de prueba
// en un día del año 2001 (el período que cierra lo vuelve a abrir al final).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
const LAUNCHER = 'http://localhost:5173'
const MODULE_ORIGIN = 'https://personal.example'
const run = Date.now().toString(36)
const DIA = `2001-${String(1 + (Date.now() % 12)).padStart(2, '0')}-${String(1 + (Date.now() % 28)).padStart(2, '0')}`

async function api(method, path, { token, body, origin = LAUNCHER } = {}) {
  const headers = { Origin: origin }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  let data = null
  try { data = await res.clone().json() } catch {}
  return { status: res.status, data, headers: res.headers }
}
const m = (path, body, token) => api('POST', '/m/personal' + path, { token, body, origin: MODULE_ORIGIN })
const bg = (op, args, token) => m('/bg', { op, args }, token)

let admin, adminId, mods, prevMods = {}, adminTok, bgUser, bgTok, hadPermission, periodoId
before(async () => {
  assert.ok(ADMIN_PASSWORD, 'Definí ADMIN_PASSWORD')
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/health')).ok) break } catch {}
    await new Promise(r => setTimeout(r, 1000))
  }
  admin = (await api('POST', '/auth/login', { body: { username: ADMIN_USER, password: ADMIN_PASSWORD } })).data.token
  const list = (await api('GET', '/admin/modules', { token: admin })).data.data
  mods = Object.fromEntries(['personal', 'estibadores-bg'].map(k => [k, list.find(x => x.key === k)]))
  for (const [k, mod] of Object.entries(mods)) {
    prevMods[k] = { url: mod.url || '', is_active: !!mod.is_active }
    await api('PATCH', `/admin/modules/${mod.id}`, { token: admin, body: { url: MODULE_ORIGIN + '/', is_active: true } })
  }
  adminId = (await api('GET', '/auth/me', { token: admin })).data.profile.id
  hadPermission = (await api('GET', '/modules', { token: admin })).data.allowed.some(x => x.key === 'personal')
  await api('PUT', `/admin/users/${adminId}/permissions/${mods.personal.id}`, { token: admin })
  const opened = await api('POST', '/modules/open', { token: admin, body: { moduleKey: 'personal' } })
  assert.equal(opened.status, 200, JSON.stringify(opened.data))
  adminTok = opened.data.token

  // Usuario de BG: rol proveedor-bg con el módulo estibadores-bg.
  const username = 'bg-' + run
  const c = await api('POST', '/admin/users', { token: admin, body: { username, password: 'clave-segura-1', role: 'proveedor-bg', full_name: 'Prueba BG' } })
  assert.equal(c.status < 300, true, JSON.stringify(c.data))
  bgUser = c.data.id
  await api('PUT', `/admin/users/${bgUser}/permissions/${mods['estibadores-bg'].id}`, { token: admin })
  const t = (await api('POST', '/auth/login', { body: { username, password: 'clave-segura-1' } })).data.token
  const o = await api('POST', '/modules/open', { token: t, body: { moduleKey: 'estibadores-bg' } })
  assert.equal(o.status, 200, JSON.stringify(o.data))
  bgTok = o.data.token
})

after(async () => {
  if (periodoId) await bg('periodo_anular', { id: periodoId, motivo: 'Fin de la prueba' }, adminTok)
  if (bgUser) await api('DELETE', `/admin/users/${bgUser}`, { token: admin })
  if (!hadPermission && mods?.personal) await api('DELETE', `/admin/users/${adminId}/permissions/${mods.personal.id}`, { token: admin })
  for (const [k, prev] of Object.entries(prevMods)) await api('PATCH', `/admin/modules/${mods[k].id}`, { token: admin, body: prev })
})

test('sin token o con token de launcher → 401', async () => {
  assert.equal((await m('/me', {})).status, 401)
  assert.equal((await m('/me', {}, admin)).status, 401)
})

test('/me: apps y parte según rol', async () => {
  const a = await m('/me', {}, adminTok)
  assert.equal(a.status, 200)
  assert.deepEqual(a.data.apps, ['vacaciones', 'fox', 'bg', 'horarios'])
  assert.equal(a.data.parte, 'alas')
  const b = await m('/me', {}, bgTok)
  assert.deepEqual([b.data.apps, b.data.parte, b.data.user.name], [['bg'], 'bg', 'Prueba BG'])
  assert.equal((await m('/load', { app: 'fox' }, bgTok)).status, 403, 'BG no ve FOX')
})

test('load/save con control de versión (409 si otro guardó antes)', async () => {
  const cur = await m('/load', { app: 'horarios' }, adminTok)
  assert.equal(cur.status, 200)
  const v = cur.data.version
  const ok = await m('/save', { app: 'horarios', data: cur.data.data || { prueba: run }, version: v }, adminTok)
  assert.equal(ok.status, 200, JSON.stringify(ok.data))
  assert.equal(ok.data.version, v + 1)
  const stale = await m('/save', { app: 'horarios', data: { x: 1 }, version: v }, adminTok)
  assert.equal(stale.status, 409)
  assert.equal(stale.data.conflict, true)
  assert.equal(stale.data.version, v + 1)
  assert.equal((await m('/save', { app: 'otra', data: {}, version: 0 }, adminTok)).status, 400)
})

test('Estibadores BG: envío, control, conformidad, liquidación y cierre', async () => {
  const ini = await bg('inicio', {}, bgTok)
  assert.equal(ini.status, 200, JSON.stringify(ini.data))
  assert.equal(ini.data.data.parte, 'bg')
  const turno = ini.data.data.turnos.find(t => t.activo)
  assert.ok(turno, 'hay turnos activos (seed)')

  const p = (await bg('persona_guardar', { nombre: 'Prueba ' + run, cedula: '' }, bgTok)).data.data
  assert.ok(p.id)
  assert.equal((await bg('enviar', { fecha: DIA, turno: turno.key, personas: [p.id] }, bgTok)).data.data.agregadas, 1)
  const dia = (await bg('dia', { fecha: DIA }, adminTok)).data.data
  const j = dia.jornadas.find(x => x.persona_id === p.id)
  assert.equal(j.estado, 'enviado')

  const noBg = await bg('controlar', { ids: [j.id], estado: 'completo' }, bgTok)
  assert.equal(noBg.status, 400)
  assert.match(noBg.data.error, /ALAS/)
  assert.equal((await bg('controlar', { ids: [j.id], estado: 'parcial', salida: '12:00' }, adminTok)).status, 200)
  assert.equal((await bg('conformidad', { ids: [j.id], valor: 'conforme' }, bgTok)).status, 200)

  const liq = (await bg('liquidacion', { desde: DIA, hasta: DIA }, bgTok)).data.data
  assert.ok(liq.total.parciales >= 1)
  assert.ok(Array.isArray(liq.areas) && Array.isArray(liq.personas) && Array.isArray(liq.dias))

  const cerr = await bg('periodo_cerrar', { desde: DIA, hasta: DIA }, adminTok)
  if (cerr.status === 200) {
    periodoId = cerr.data.data.id
    assert.equal((await bg('enviar', { fecha: DIA, turno: turno.key, personas: [p.id] }, bgTok)).status, 400, 'día cerrado')
    assert.equal((await bg('periodo_aceptar', { id: periodoId }, bgTok)).status, 200)
  } else {
    // Otra corrida dejó jornadas sin controlar ese día: el cierre lo rechaza con un mensaje claro.
    assert.equal(cerr.status, 400, JSON.stringify(cerr.data))
  }
  const ev = (await bg('eventos', {}, adminTok)).data.data
  assert.ok(ev.some(e => e.accion === 'enviar' && e.por === 'Prueba BG' && e.parte === 'bg'))
})
