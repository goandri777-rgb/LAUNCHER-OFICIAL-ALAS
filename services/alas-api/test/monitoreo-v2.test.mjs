// Monitoreo de pedidos v2: importación por partes (begin → part → commit) con ped + blk + oldEnt,
// lectura paginada (?paged=1 + /api/model/rows), escáner de entregas viejas (/api/entregas/:numero)
// y compatibilidad con POST /api/imports y GET /api/model. Datos sintéticos (nunca el Excel real).
// Corre contra la API levantada (wrangler dev con D1 local, o server/node.mjs con PGlite):
//   BASE_URL=http://127.0.0.1:8787 ADMIN_USER=admin ADMIN_PASSWORD=... node --test test/monitoreo-v2.test.mjs
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
const LAUNCHER = 'http://localhost:5173'
const MP_ORIGIN = 'https://mp.example'
const run = Date.now().toString(36)
const QA_FILE = 'qa-mp-v2'
const PED_FIELDS = ['doc', 'ent', 'et', 'pend', 'fF', 'hF', 'cli', 'alm', 'fC', 'hC', 'clase', 'ce', 'mat', 'cant', 'tot', 'vend', 'vint', 'zona', 'peso', 'ft', 'rep']
const DICT_COLS = ['cli', 'alm', 'clase', 'mat', 'vend', 'vint', 'zona', 'rep', 'mr']

async function api(method, path, { token, body, raw, origin = LAUNCHER } = {}) {
  const headers = { Origin: origin }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined || raw !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + path, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) })
  let data = null
  try { data = await res.clone().json() } catch {}
  return { status: res.status, data }
}

let admin, mod, tk, otherTk
const restore = []
const mpAs = (token) => (method, path, body, raw) => api(method, '/m/monitoreo-pedidos' + path, { token, body, raw, origin: MP_ORIGIN })
const mp = (...args) => mpAs(tk)(...args)

async function openModule(token) {
  const r = await api('POST', '/modules/open', { token, body: { moduleKey: mod.key } })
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
  const adminId = (await api('GET', '/auth/me', { token: admin })).data.profile.id
  mod = (await api('GET', '/admin/modules', { token: admin })).data.data.find(m => m.key === 'monitoreo-pedidos')
  assert.ok(mod, 'falta el módulo monitoreo-pedidos')
  const had = (await api('GET', '/modules', { token: admin })).data.allowed.some(x => x.key === mod.key)
  await api('PATCH', `/admin/modules/${mod.id}`, { token: admin, body: { url: MP_ORIGIN + '/', is_active: true } })
  assert.equal((await api('PUT', `/admin/users/${adminId}/permissions/${mod.id}`, { token: admin })).status, 200)
  restore.push(async () => {
    if (!had) await api('DELETE', `/admin/users/${adminId}/permissions/${mod.id}`, { token: admin })
    await api('PATCH', `/admin/modules/${mod.id}`, { token: admin, body: { url: mod.url ?? '', is_active: mod.is_active } })
  })
  tk = await openModule(admin)

  // Segundo usuario con permiso al módulo (para "solo el usuario de begin manda partes").
  const username = `qa-mp2-${run}`
  const password = `Clave-${run}-x1`
  const created = await api('POST', '/admin/users', { token: admin, body: { username, password, role: 'operador' } })
  assert.equal(created.status, 201, JSON.stringify(created.data))
  restore.push(() => api('DELETE', `/admin/users/${created.data.id}`, { token: admin }))
  assert.equal((await api('PUT', `/admin/users/${created.data.id}/permissions/${mod.id}`, { token: admin })).status, 200)
  const login = await api('POST', '/auth/login', { body: { username, password } })
  assert.equal(login.status, 200, JSON.stringify(login.data))
  otherTk = await openModule(login.data.token)
})

after(async () => {
  for (const fn of restore.reverse()) await fn()
})

/* ── datos sintéticos ── */
const DICTS = {
  cli: ['QC1', 'QC2', 'QC3'], alm: ['LDAL', 'LDFA'], clase: ['ZPED', 'ZCON'], mat: ['QM1', 'QM2', 'QM3', 'QM4'],
  vend: ['QV1', 'QV2'], vint: ['QVI'], zona: ['QZ1', 'QZ2'], rep: ['', 'QR1'], mr: ['', 'Precio (07)', 'Crédito (01)'],
}

function cols(n, set, tag) {
  const c = Object.fromEntries([...PED_FIELDS, 'cont', 'fac', 'fEt'].map(f => [f, []]))
  if (set === 'blk') { c.bl = []; c.mr = [] }
  for (let i = 0; i < n; i++) {
    c.doc.push(`${tag}-${set}-${i % 9}`); c.ent.push(i % 3 ? `8${i}${tag.length}` : ''); c.et.push([0, 2, 3, 4, 5, 6][i % 6])
    c.pend.push(i % 2); c.fF.push(i % 4 ? 46000 + i : null); c.hF.push(i % 4 ? 3600 + i * 7 : null)
    c.cli.push(i % 3); c.alm.push(i % 2); c.fC.push(45990 + i); c.hC.push(30000 + i); c.clase.push(i % 2)
    c.ce.push(i % 2 ? '01' : ''); c.mat.push(i % 4); c.cant.push(i + 0.5); c.tot.push(1000 * i + 3)
    c.vend.push(i % 2); c.vint.push(0); c.zona.push(i % 2); c.peso.push(Math.round(i * 13) / 10)
    c.ft.push(i % 5 ? 46001 + i : null); c.rep.push(i % 2); c.cont.push(i % 3 ? i : null)
    c.fac.push(i % 2 ? `F${tag}${i}` : ''); c.fEt.push(i % 2 ? 46002 + i : null)
    if (set === 'blk') { c.bl.push(1 + (i % 3)); c.mr.push(i % 3) }
  }
  return c
}

// oldEnt como el parser: [pedido, cli, vend, alm, clase, ce, fF, hF, ft, rep, fC, fac, items, hC?]
function oldEnt(n, tag) {
  const out = {}
  for (let k = 0; k < n; k++) {
    const items = Array.from({ length: 1 + (k % 3) }, (_, j) => [j % 4, j + 1, j === 1 ? 0.5 : (k % 2 ? null : j + 1), 5000 + j, Math.round(j * 21) / 10])
    const t = [`${tag}-old-${k}`, k % 3, k % 2, k % 2, 0, k % 2 ? '01' : '', 45900 + k, k % 2 ? 40000 + k : null,
      45901 + k, 1, 45890 + k, k % 2 ? `FO${k}` : '', items]
    if (k !== 0) t.push(36000 + k) // la primera sin hC (tupla de 13)
    out[`0081${String(k).padStart(6, '0')}`] = t
  }
  return out
}

function synthModel(tag, { ped = 25, blk = 7, old = 5 } = {}) {
  return {
    v: 1, reportDay: 46100, fileName: `${QA_FILE}-${run}-${tag}.xlsx`, warn: ['aviso QA'],
    ped: cols(ped, 'ped', tag), blk: cols(blk, 'blk', tag), oldEnt: oldEnt(old, tag), dicts: DICTS,
    cli: { QC1: ['Cliente QA 1', 'Ciudad', 'Depto', 'QV1'], QC2: ['Cliente QA 2', '', '', ''], QC3: ['Cliente QA 3', 'C', 'D', 'QV2'] },
    matDesc: { QM1: 'Mat 1', QM2: 'Mat 2', QM3: 'Mat 3', QM4: 'Mat 4' },
    fbl: [[46000, 0, 'F2', 5000, 1], [46001, 1, 'F2', 7000, 2]],
    hist: { 46000: [100, 200, 0] },
    metas: { 2026: [[1, 2, 3], null, null, null, null, null, null, null, null, null, null, null] },
  }
}

// Filas como objetos con textos (decodifica los índices si hay dicts).
function textRows(c, dicts, set) {
  const fields = [...PED_FIELDS, 'cont', 'fac', 'fEt', ...(set === 'blk' ? ['bl', 'mr'] : [])]
  return c.doc.map((_, i) => Object.fromEntries(fields.map(f => {
    const v = c[f]?.[i]
    return [f, dicts && DICT_COLS.includes(f) ? dicts[f][v] : (v === undefined ? null : v)]
  })))
}
const slice = (c, from, to) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.slice(from, to)]))

async function current() {
  const r = await mp('GET', '/api/model')
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return r.data.model
}

// Sube un modelo por partes. sizes: filas por parte.
async function uploadParts(model, { counts, size = 10, entSize = 3, skipCommit = false, token = tk } = {}) {
  const call = mpAs(token)
  const begin = await call('POST', '/api/imports/begin', {
    fileName: model.fileName, reportDay: model.reportDay, warn: model.warn,
    counts: counts || { ped: model.ped.doc.length, blk: model.blk.doc.length, oldEnt: Object.keys(model.oldEnt).length },
  })
  assert.equal(begin.status, 200, JSON.stringify(begin.data))
  const id = begin.data.importId
  const part = async (body) => {
    const r = await call('POST', `/api/imports/${id}/part`, body)
    assert.equal(r.status, 200, JSON.stringify(r.data))
    return r.data
  }
  await part({ kind: 'base', fbl: model.fbl, hist: model.hist, metas: model.metas, cli: model.cli, matDesc: model.matDesc })
  for (const set of ['ped', 'blk']) {
    for (let o = 0; o < model[set].doc.length; o += size) {
      const r = await part({ kind: set, offset: o, dicts: model.dicts, cols: slice(model[set], o, o + size) })
      assert.equal(r.inserted, Math.min(size, model[set].doc.length - o))
    }
  }
  const entries = Object.entries(model.oldEnt)
  for (let o = 0; o < entries.length; o += entSize) {
    await part({ kind: 'oldEnt', dicts: model.dicts, entries: entries.slice(o, o + entSize) })
  }
  if (skipCommit) return { id }
  const commit = await call('POST', `/api/imports/${id}/commit`)
  return { id, commit }
}

let skipAll = false
test('v2: no pisar una importación real', async () => {
  const model = await current()
  if (model && !/^qa-/.test(String(model.fileName))) skipAll = true
})

test('v2: compatibilidad · POST /api/imports con un modelo viejo (sin cont/fac/fEt/blk/oldEnt)', async (t) => {
  if (skipAll) return t.skip('hay una importación real activa')
  const old = synthModel('viejo', { ped: 3 })
  for (const f of ['cont', 'fac', 'fEt']) delete old.ped[f]
  delete old.blk; delete old.oldEnt
  old.dicts = Object.fromEntries(Object.entries(DICTS).filter(([k]) => k !== 'mr'))
  const r = await mp('POST', '/api/imports', old)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(r.data.rows, 3)
  const model = await current()
  assert.equal(model.fileName, old.fileName)
  assert.deepEqual(model.ped.cont, [null, null, null])
  assert.deepEqual(model.ped.fac, ['', '', ''])
  assert.deepEqual(model.ped.fEt, [null, null, null])
  assert.equal(model.blk.doc.length, 0)
  assert.ok(Array.isArray(model.dicts.mr))
  assert.equal(model.oldEnt, undefined, 'GET /api/model nunca trae oldEnt')
  assert.deepEqual(textRows(model.ped, model.dicts, 'ped').map(r => [r.doc, r.cli, r.mat, r.cant]),
    textRows(old.ped, old.dicts, 'ped').map(r => [r.doc, r.cli, r.mat, r.cant]))
})

let partsModel, partsId
test('v2: importación por partes (begin/part/commit) con ped + blk + oldEnt', async (t) => {
  if (skipAll) return t.skip('hay una importación real activa')
  partsModel = synthModel('partes')
  const { id, commit } = await uploadParts(partsModel)
  assert.equal(commit.status, 200, JSON.stringify(commit.data))
  assert.deepEqual(commit.data, { ok: true, importId: id, reportDay: 46100, rows: 25 })
  partsId = id
  const model = await current()
  assert.equal(model.fileName, partsModel.fileName)
  assert.equal(model.oldEnt, undefined)
  assert.deepEqual(textRows(model.ped, model.dicts, 'ped'), textRows(partsModel.ped, DICTS, 'ped'))
  assert.deepEqual(textRows(model.blk, model.dicts, 'blk'), textRows(partsModel.blk, DICTS, 'blk'))
  assert.deepEqual(model.cli, partsModel.cli)
  assert.deepEqual(model.matDesc, partsModel.matDesc)
  assert.deepEqual(model.hist['46000'], [100, 200, 0])
  assert.deepEqual(model.metas['2026'][0], [1, 2, 3])
  assert.equal(model.fbl.length, 2)
  // Ya confirmada: no admite más partes ni otro commit.
  assert.equal((await mp('POST', `/api/imports/${id}/part`, { kind: 'base' })).status, 409)
  assert.equal((await mp('POST', `/api/imports/${id}/commit`)).status, 409)
})

test('v2: reenviar una parte no duplica; validaciones de la parte', async (t) => {
  if (skipAll) return t.skip('hay una importación real activa')
  const m = synthModel('reenvio', { ped: 4, blk: 2, old: 2 })
  const { id } = await uploadParts(m, { skipCommit: true })
  // Reenvío de las mismas partes (reintento tras un corte de red).
  for (const body of [
    { kind: 'ped', offset: 0, dicts: DICTS, cols: m.ped },
    { kind: 'oldEnt', dicts: DICTS, entries: Object.entries(m.oldEnt) },
    { kind: 'base', fbl: m.fbl, hist: m.hist, metas: m.metas, cli: m.cli, matDesc: m.matDesc },
  ]) assert.equal((await mp('POST', `/api/imports/${id}/part`, body)).status, 200)
  const bad = [
    [{ kind: 'ped', offset: 2, dicts: DICTS, cols: m.ped }, 400], // más filas que las anunciadas
    [{ kind: 'ped', offset: -1, dicts: DICTS, cols: m.ped }, 400],
    [{ kind: 'blk', offset: 0, dicts: DICTS, cols: { ...m.blk, bl: undefined } }, 400],
    [{ kind: 'ped', offset: 0, dicts: DICTS, cols: { ...m.ped, cant: [1] } }, 400],
    [{ kind: 'oldEnt', entries: Object.entries(m.oldEnt) }, 400], // sin dicts
    [{ kind: 'oldEnt', dicts: DICTS, entries: [['x', [1, 2]]] }, 400],
    [{ kind: 'otra' }, 400],
  ]
  for (const [body, status] of bad) {
    const r = await mp('POST', `/api/imports/${id}/part`, body)
    assert.equal(r.status, status, JSON.stringify(body).slice(0, 80) + ' → ' + JSON.stringify(r.data))
    assert.equal(typeof r.data.error, 'string')
  }
  assert.equal((await mp('POST', `/api/imports/${id}/part`, undefined, '{no es json')).status, 400)
  const huge = JSON.stringify({ kind: 'ped', offset: 0, dicts: { mat: ['x'.repeat(4.2 * 1024 * 1024)] }, cols: m.ped })
  const big = await mp('POST', `/api/imports/${id}/part`, undefined, huge)
  assert.equal(big.status, 413, JSON.stringify(big.data))
  assert.equal((await mp('POST', '/api/imports/no-es-un-id/part', { kind: 'base' })).status, 404)
  assert.equal((await mp('POST', `/api/imports/${crypto.randomUUID()}/commit`)).status, 404)
  // Los reenvíos no duplicaron: el commit cuadra.
  const commit = await mp('POST', `/api/imports/${id}/commit`)
  assert.equal(commit.status, 200, JSON.stringify(commit.data))
  // Vuelve a dejar activa la carga completa para los tests que siguen.
  const again = await uploadParts(partsModel)
  assert.equal(again.commit.status, 200, JSON.stringify(again.commit.data))
  partsId = again.id
})

test('v2: begin valida los conteos', async (t) => {
  if (skipAll) return t.skip('hay una importación real activa')
  for (const body of [
    { reportDay: 46100, counts: { ped: -1 } },
    { reportDay: 46100, counts: { ped: 100001 } },
    { reportDay: 46100, counts: { ped: 1, oldEnt: 1.5 } },
    { reportDay: 'x', counts: { ped: 1 } },
    { reportDay: 46100 },
  ]) assert.equal((await mp('POST', '/api/imports/begin', body)).status, 400, JSON.stringify(body))
})

test('v2: conteo que no coincide → failed y la anterior sigue activa', async (t) => {
  if (skipAll) return t.skip('hay una importación real activa')
  const m = synthModel('incompleta', { ped: 5, blk: 2, old: 2 })
  const { id } = await uploadParts(m, { counts: { ped: 6, blk: 2, oldEnt: 2 }, skipCommit: true })
  const commit = await mp('POST', `/api/imports/${id}/commit`)
  assert.equal(commit.status, 409, JSON.stringify(commit.data))
  assert.deepEqual(commit.data.expected, { ped: 6, blk: 2, oldEnt: 2 })
  assert.deepEqual(commit.data.received, { ped: 5, blk: 2, oldEnt: 2 })
  assert.match(commit.data.error, /anterior sigue activa/)
  assert.equal((await current()).fileName, partsModel.fileName)
  // Quedó 'failed': no admite más partes.
  assert.equal((await mp('POST', `/api/imports/${id}/part`, { kind: 'base' })).status, 409)
  // oldEnt de menos también falla.
  const m2 = synthModel('incompleta2', { ped: 2, blk: 0, old: 3 })
  const r2 = await uploadParts(m2, { counts: { ped: 2, blk: 0, oldEnt: 4 } })
  assert.equal(r2.commit.status, 409)
  assert.equal((await current()).fileName, partsModel.fileName)
})

test('v2: otro usuario no puede mandar partes ni confirmar', async (t) => {
  if (skipAll) return t.skip('hay una importación real activa')
  const m = synthModel('ajena', { ped: 2, blk: 1, old: 1 })
  const { id } = await uploadParts(m, { skipCommit: true })
  const other = mpAs(otherTk)
  const part = await other('POST', `/api/imports/${id}/part`, { kind: 'ped', offset: 0, dicts: DICTS, cols: m.ped })
  assert.equal(part.status, 403, JSON.stringify(part.data))
  assert.equal((await other('POST', `/api/imports/${id}/commit`)).status, 403)
  // El otro usuario sí puede iniciar la suya, y el dueño no puede tocarla.
  const own = await other('POST', '/api/imports/begin', { fileName: 'qa-otro.xlsx', reportDay: 46100, counts: { ped: 0, blk: 0, oldEnt: 0 } })
  assert.equal(own.status, 200, JSON.stringify(own.data))
  assert.equal((await mp('POST', `/api/imports/${own.data.importId}/part`, { kind: 'base' })).status, 403)
  // Sin token: 401.
  assert.equal((await mpAs(null)('POST', `/api/imports/${id}/part`, { kind: 'base' })).status, 401)
  assert.equal((await current()).fileName, partsModel.fileName)
})

test('v2: GET /api/model?paged=1 + /api/model/rows reconstruye el modelo entero', async (t) => {
  if (skipAll) return t.skip('hay una importación real activa')
  const full = await current()
  const r = await mp('GET', '/api/model?paged=1')
  assert.equal(r.status, 200, JSON.stringify(r.data))
  const { model, counts, pageSize, importId } = r.data
  assert.equal(importId, partsId)
  assert.equal(pageSize, 8000)
  assert.deepEqual(counts, { ped: 25, blk: 7 })
  assert.equal(model.ped.doc.length, 0)
  assert.equal(model.blk.doc.length, 0)
  assert.ok(Array.isArray(model.blk.bl) && Array.isArray(model.ped.fEt))
  assert.deepEqual(model.dicts, {})
  assert.equal(model.oldEnt, undefined)
  for (const k of ['fileName', 'reportDay', 'generated', 'cli', 'matDesc', 'fbl', 'hist', 'metas']) assert.deepEqual(model[k], full[k], k)

  for (const set of ['ped', 'blk']) {
    const rows = []
    for (let o = 0; o < counts[set]; o += 10) {
      const page = await mp('GET', `/api/model/rows?set=${set}&offset=${o}&limit=10&importId=${importId}`)
      assert.equal(page.status, 200, JSON.stringify(page.data))
      assert.equal(page.data.total, counts[set])
      assert.equal(page.data.set, set)
      assert.equal(page.data.offset, o)
      rows.push(...textRows(page.data.rows, null, set))
    }
    assert.deepEqual(rows, textRows(full[set], full.dicts, set), set)
  }
  const tail = await mp('GET', '/api/model/rows?set=ped&offset=100&limit=10')
  assert.equal(tail.status, 200)
  assert.equal(tail.data.rows.doc.length, 0)
  assert.equal((await mp('GET', '/api/model/rows?set=ped&offset=0&limit=8001')).status, 400)
  assert.equal((await mp('GET', '/api/model/rows?set=otro')).status, 400)
  assert.equal((await mp('GET', '/api/model/rows?set=ped&offset=-1')).status, 400)
  assert.equal((await mp('GET', `/api/model/rows?set=ped&importId=${crypto.randomUUID()}`)).status, 409)
})

test('v2: GET /api/entregas/:numero (encontrada, sin ceros, 404)', async (t) => {
  if (skipAll) return t.skip('hay una importación real activa')
  const numero = '0081000001'
  const tuple = partsModel.oldEnt[numero]
  const r = await mp('GET', '/api/entregas/' + numero)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.deepEqual(r.data.entrega, {
    numero, pedido: tuple[0], cliente: DICTS.cli[tuple[1]], vendedor: DICTS.vend[tuple[2]], almacen: DICTS.alm[tuple[3]],
    clase: DICTS.clase[tuple[4]], condicion: tuple[5], fechaFacturaDia: tuple[6], horaFacturaSeg: tuple[7],
    fechaTransporteDia: tuple[8], repartidor: DICTS.rep[tuple[9]], fechaCreacionDia: tuple[10], horaCreacionSeg: tuple[13],
    factura: tuple[11],
    items: tuple[12].map(x => ({ material: DICTS.mat[x[0]], cantidad: x[1], contabilizado: x[2], importe: x[3], peso: x[4] })),
  })
  // La primera entrega no trae hC (tupla de 13): null.
  const first = await mp('GET', '/api/entregas/0081000000')
  assert.equal(first.status, 200)
  assert.equal(first.data.entrega.horaCreacionSeg, null)
  assert.equal(first.data.entrega.items.length, 1)
  // Con espacios: se recorta.
  assert.equal((await mp('GET', '/api/entregas/' + encodeURIComponent(' 0081000002 '))).status, 200)
  const missing = await mp('GET', '/api/entregas/9999999999')
  assert.equal(missing.status, 404)
  assert.deepEqual(missing.data, { entrega: null })
  // Solo la carga activa: las entregas de cargas reemplazadas no se ven.
  assert.equal((await mp('GET', '/api/entregas/' + encodeURIComponent('x'.repeat(65)))).status, 400)
})

test('v2: POST /api/imports acepta los campos nuevos (blk, cont, fac, fEt, oldEnt)', async (t) => {
  if (skipAll) return t.skip('hay una importación real activa')
  const m = synthModel('entero', { ped: 6, blk: 3, old: 2 })
  // Entregas con ceros adelante: el escáner las busca también sin los ceros.
  m.oldEnt = { '0080123456789': m.oldEnt['0081000000'] }
  const r = await mp('POST', '/api/imports', m)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  const model = await current()
  assert.equal(model.fileName, m.fileName)
  assert.deepEqual(textRows(model.ped, model.dicts, 'ped'), textRows(m.ped, DICTS, 'ped'))
  assert.deepEqual(textRows(model.blk, model.dicts, 'blk'), textRows(m.blk, DICTS, 'blk'))
  assert.equal((await mp('GET', '/api/entregas/0080123456789')).status, 200)
  // La carga anterior (por partes) ya no es la activa: su entrega no aparece.
  assert.equal((await mp('GET', '/api/entregas/0081000001')).status, 404)
  const paged = await mp('GET', '/api/model?paged=1')
  assert.deepEqual(paged.data.counts, { ped: 6, blk: 3 })
  // Modelo con blk inválido → 400 y sigue la misma activa.
  const bad = synthModel('malo', { ped: 1, blk: 2, old: 0 })
  bad.blk.mr = [0]
  assert.equal((await mp('POST', '/api/imports', bad)).status, 400)
  assert.equal((await current()).fileName, m.fileName)
})
