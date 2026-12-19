// Monitoreo de pedidos y núcleo: rutas reescritas para correr en D1 y Postgres
// (upserts con upsertSql, fechas calculadas en JS, "key" entre comillas, ON CONFLICT DO NOTHING).
//   ADMIN_PASSWORD=... node --test test/monitoreo-core-dialecto.test.mjs
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
const LAUNCHER = 'http://localhost:5173'
const MP_ORIGIN = 'https://mp.example'
const run = Date.now().toString(36)
const QA_FILE = 'qa-dialecto'

async function api(method, path, { token, body, origin = LAUNCHER } = {}) {
  const headers = { Origin: origin }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  let data = null
  try { data = await res.clone().json() } catch {}
  return { status: res.status, data }
}

let admin, adminId, mod, tk
const restore = []
const mp = (method, path, body) => api(method, '/m/monitoreo-pedidos' + path, { token: tk, body, origin: MP_ORIGIN })
const state = async () => {
  const r = await mp('GET', '/api/state')
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return r.data
}
const recent = (t) => Math.abs(Date.now() - t) < 5 * 60 * 1000

before(async () => {
  assert.ok(ADMIN_PASSWORD, 'Definí ADMIN_PASSWORD')
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/health')).ok) break } catch {}
    await new Promise(r => setTimeout(r, 1000))
  }
  admin = (await api('POST', '/auth/login', { body: { username: ADMIN_USER, password: ADMIN_PASSWORD } })).data.token
  adminId = (await api('GET', '/auth/me', { token: admin })).data.profile.id
  const mods = (await api('GET', '/admin/modules', { token: admin })).data.data
  mod = mods.find(m => m.key === 'monitoreo-pedidos')
  assert.ok(mod, 'falta el módulo monitoreo-pedidos')
  const had = (await api('GET', '/modules', { token: admin })).data.allowed.some(x => x.key === mod.key)
  await api('PATCH', `/admin/modules/${mod.id}`, { token: admin, body: { url: MP_ORIGIN + '/', is_active: true } })
  // Dos veces: el segundo INSERT … ON CONFLICT DO NOTHING no debe fallar.
  for (let i = 0; i < 2; i++) {
    const g = await api('PUT', `/admin/users/${adminId}/permissions/${mod.id}`, { token: admin })
    assert.equal(g.status, 200, JSON.stringify(g.data))
  }
  restore.push(async () => {
    if (!had) await api('DELETE', `/admin/users/${adminId}/permissions/${mod.id}`, { token: admin })
    await api('PATCH', `/admin/modules/${mod.id}`, { token: admin, body: { url: mod.url ?? '', is_active: mod.is_active } })
  })
  const r = await api('POST', '/modules/open', { token: admin, body: { moduleKey: mod.key } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  tk = r.data.token
})

after(async () => {
  for (const fn of restore.reverse()) await fn()
})

test('núcleo: módulos con `key`, PATCH sin cambios reales y logs con LIMIT', async () => {
  // Mismos valores que ya tiene: no debe dar 404 (las filas sin cambios también cuentan).
  const same = await api('PATCH', `/admin/modules/${mod.id}`, { token: admin, body: { url: MP_ORIGIN + '/', is_active: true } })
  assert.equal(same.status, 200, JSON.stringify(same.data))
  assert.equal(same.data.data[0].key, 'monitoreo-pedidos')
  assert.equal(same.data.data[0].is_active, true)
  assert.equal((await api('PATCH', '/admin/modules/no-existe', { token: admin, body: { name: 'x' } })).status, 404)
  const list = await api('GET', '/modules', { token: admin })
  assert.ok(list.data.catalog.some(m => m.key === 'monitoreo-pedidos'))
  const logs = await api('GET', '/admin/logs?limit=3', { token: admin })
  assert.equal(logs.status, 200, JSON.stringify(logs.data))
  assert.ok(logs.data.data.length <= 3 && logs.data.data.length > 0)
  assert.ok(logs.data.data.every(l => !Number.isNaN(Date.parse(l.created_at))))
})

// El límite de intentos de login ya lo cubre api.test.mjs (no se repite: suma intentos por IP).
test('núcleo: usuario duplicado → 409 (isUniqueViolation)', async () => {
  const username = `qa-dial-${run}`
  const created = await api('POST', '/admin/users', { token: admin, body: { username, password: 'Clave-segura-1', role: 'operador' } })
  assert.equal(created.status, 201, JSON.stringify(created.data))
  restore.push(() => api('DELETE', `/admin/users/${created.data.id}`, { token: admin }))
  const dup = await api('POST', '/admin/users', { token: admin, body: { username, password: 'Clave-segura-1', role: 'operador' } })
  assert.equal(dup.status, 409, JSON.stringify(dup.data))
  // Mismo usuario en mayúsculas: se normaliza y también choca.
  const upper = await api('POST', '/admin/users', { token: admin, body: { username: username.toUpperCase(), password: 'Clave-segura-1', role: 'operador' } })
  assert.equal(upper.status, 409, JSON.stringify(upper.data))
})

test('monitoreo: decisión con upsert (alta, cambio y baja)', async () => {
  const key = `QA${run}|20000`
  const bucketKey = `QA${run}|SIN_FECHA`
  assert.equal((await mp('PUT', '/api/decisions', { key, decision: 'cons' })).status, 200)
  const put = await mp('PUT', '/api/decisions', { key, decision: 'par' })
  assert.equal(put.status, 200, JSON.stringify(put.data))
  assert.equal((await mp('PUT', '/api/decisions', { key: bucketKey, decision: 'esp' })).status, 200)
  let s = await state()
  assert.equal(s.decisions[key], 'par')
  assert.equal(s.decisions[bucketKey], 'esp')
  assert.equal((await mp('PUT', '/api/decisions', { key, decision: 'xx' })).status, 400)
  assert.equal((await mp('DELETE', '/api/decisions/' + encodeURIComponent(key))).status, 200)
  assert.equal((await mp('DELETE', '/api/decisions/' + encodeURIComponent(bucketKey))).status, 200)
  s = await state()
  assert.equal(s.decisions[key], undefined)
  assert.equal(s.decisions[bucketKey], undefined)
})

test('monitoreo: programación de fábrica con upsert y actualizado_en en ISO', async () => {
  const key = `QA${run}|MAT-1`
  assert.equal((await mp('PUT', '/api/production', { key, day: 46001 })).status, 200)
  const put = await mp('PUT', '/api/production', { key, day: 46005 })
  assert.equal(put.status, 200, JSON.stringify(put.data))
  let s = await state()
  assert.equal(s.production[key].d, 46005)
  assert.ok(recent(s.production[key].t), 'actualizado_en debe ser una fecha ISO reciente')
  assert.equal((await mp('DELETE', '/api/production/' + encodeURIComponent(key))).status, 200)
  s = await state()
  assert.equal(s.production[key], undefined)
})

test('monitoreo: cambios en lote (upserts repetidos y bajas)', async () => {
  const dKey = `QA${run}L|SIN_FECHA`
  const pKey = `QA${run}L|MAT-2`
  const first = await mp('POST', '/api/state/changes', {
    upsertDecisions: [{ key: dKey, value: 'cons' }, { key: dKey, value: 'comp' }],
    upsertProduction: [{ key: pKey, value: { d: 46010 } }, { key: pKey, value: { d: 46011 } }],
  })
  assert.equal(first.status, 200, JSON.stringify(first.data))
  let s = await state()
  assert.equal(s.decisions[dKey], 'comp')
  assert.equal(s.production[pKey].d, 46011)
  const bad = await mp('POST', '/api/state/changes', { upsertDecisions: [{ key: dKey, value: 'nope' }] })
  assert.equal(bad.status, 400)
  const del = await mp('POST', '/api/state/changes', { deleteDecisions: [dKey], deleteProduction: [pKey] })
  assert.equal(del.status, 200, JSON.stringify(del.data))
  s = await state()
  assert.equal(s.decisions[dKey], undefined)
  assert.equal(s.production[pKey], undefined)
})

test('monitoreo: feriado con upsert', async () => {
  const day = '2199-12-' + String(1 + (parseInt(run.slice(-3), 36) % 28)).padStart(2, '0')
  assert.equal((await mp('PUT', '/api/holidays', { day, description: 'QA uno' })).status, 200)
  const put = await mp('PUT', '/api/holidays', { day, description: 'QA dos' })
  assert.equal(put.status, 200, JSON.stringify(put.data))
  let s = await state()
  assert.deepEqual(s.holidays.filter(h => h[0] === day), [[day, 'QA dos']])
  assert.equal((await mp('PUT', '/api/holidays', { day: '2199-02-30' })).status, 400)
  assert.equal((await mp('DELETE', '/api/holidays/' + day)).status, 200)
  s = await state()
  assert.equal(s.holidays.some(h => h[0] === day), false)
})

function qaModel(n) {
  return {
    v: 1, reportDay: 46000 + n, fileName: `${QA_FILE}-${run}-${n}.xlsx`, warn: [],
    ped: {
      doc: ['QA1'], ent: [''], et: [0], pend: [1], fF: [''], hF: [null], cli: [0], alm: [0],
      fC: [46000], hC: [3600], clase: [0], ce: [''], mat: [0], cant: [2], tot: [1000],
      vend: [0], vint: [0], zona: [0], peso: [1.5], ft: [''], rep: [0],
    },
    dicts: { cli: ['C1'], alm: ['A1'], clase: ['ZPED'], mat: ['M1'], vend: ['V'], vint: ['VI'], zona: ['Z'], rep: ['R'] },
    cli: { C1: ['Cliente QA', 'Ciudad', 'Depto', 'V'] },
    matDesc: { M1: 'Material QA' },
    fbl: [[46000, 0, 'F2', 5000, 1]],
    hist: { 46000: [100, 200, 0] },
    metas: { 2026: [[1, 2, 3], null, null, null, null, null, null, null, null, null, null, null] },
  }
}

test('monitoreo: importación (activa la nueva y purga las viejas)', async (t) => {
  const current = await mp('GET', '/api/model')
  assert.equal(current.status, 200, JSON.stringify(current.data))
  const active = current.data.model?.fileName
  // No pisar una importación real si la base tiene datos.
  if (active && !/^qa-/.test(String(active))) return t.skip('hay una importación real activa') // qa-* = de los tests
  for (let n = 1; n <= 3; n++) {
    const r = await mp('POST', '/api/imports', qaModel(n))
    assert.equal(r.status, 200, JSON.stringify(r.data))
  }
  const { model } = (await mp('GET', '/api/model')).data
  assert.equal(model.fileName, `${QA_FILE}-${run}-3.xlsx`)
  assert.equal(model.reportDay, 46003)
  assert.equal(model.ped.doc[0], 'QA1')
  assert.equal(model.ped.fF[0], null, "'' en un día se guarda como null")
  assert.equal(model.ped.ft[0], null)
  assert.equal(model.ped.fC[0], 46000)
  assert.equal(model.ped.peso[0], 1.5)
  assert.deepEqual(model.cli.C1, ['Cliente QA', 'Ciudad', 'Depto', 'V'])
  assert.deepEqual(model.hist['46000'], [100, 200, 0])
  assert.deepEqual(model.metas['2026'][0], [1, 2, 3])
  assert.ok(recent(model.generated), 'created_at debe ser una fecha ISO reciente')
})
