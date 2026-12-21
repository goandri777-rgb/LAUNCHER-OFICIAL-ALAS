// Casos de las RPC reescritas para correr en D1 y Postgres (sin changes(),
// last_insert_rowid() ni triggers): Estibadores BG (/m/personal/bg) y calendario-rpc.
//   BASE_URL=... ADMIN_USER=... ADMIN_PASSWORD=... node --test test/rpc-calendario-personal.test.mjs
// Escribe en la base LOCAL: personas/jornadas en un día de 1950–1999 (el período que cierra
// lo anula al final), incidencias (quedan anuladas), una tarea y un acuse (se borran).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
const LAUNCHER = 'http://localhost:5173'
const run = Date.now().toString(36)
// Un día de 1950–1999 (personal.test.mjs usa 2001): poco probable que choque con otra corrida.
const DIA = `${1950 + (Date.now() % 50)}-${String(1 + (Math.floor(Date.now() / 50) % 12)).padStart(2, '0')}-${String(1 + (Math.floor(Date.now() / 600) % 28)).padStart(2, '0')}`
const origin = (key) => `https://${key}.example`

async function api(method, path, { token, body, origin: o = LAUNCHER } = {}) {
  const headers = { Origin: o }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  let data = null
  try { data = await res.clone().json() } catch {}
  return { status: res.status, data }
}

let admin, adminId, mods
const tokens = {}
const restore = []
let bgUser, bgTok, periodoId
const incidentes = []

async function enable(key) {
  const m = mods.find(x => x.key === key)
  assert.ok(m, `falta el módulo ${key}`)
  const prev = { url: m.url || '', is_active: !!m.is_active }
  await api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: { url: origin(key) + '/', is_active: true } })
  const had = (await api('GET', '/modules', { token: admin })).data.allowed.some(x => x.key === key)
  await api('PUT', `/admin/users/${adminId}/permissions/${m.id}`, { token: admin })
  restore.push(async () => {
    if (!had) await api('DELETE', `/admin/users/${adminId}/permissions/${m.id}`, { token: admin })
    await api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: prev })
  })
  const r = await api('POST', '/modules/open', { token: admin, body: { moduleKey: key } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  tokens[key] = r.data.token
}

const bg = (op, args, token) => api('POST', '/m/personal/bg', { token, body: { op, args }, origin: origin('personal') })
const rpc = (fn, args = {}) => api('POST', `/rpc/inventario/${fn}`, { token: tokens.inventario, body: { args }, origin: origin('inventario') })
const data = (table, body) => api('POST', `/data/inventario/${table}`, { token: tokens.inventario, body, origin: origin('inventario') })
const eq = (col, value) => ({ col, op: 'eq', value })

before(async () => {
  assert.ok(ADMIN_PASSWORD, 'Definí ADMIN_PASSWORD')
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/health')).ok) break } catch {}
    await new Promise(r => setTimeout(r, 1000))
  }
  const login = await api('POST', '/auth/login', { body: { username: ADMIN_USER, password: ADMIN_PASSWORD } })
  assert.equal(login.status, 200, JSON.stringify(login.data))
  admin = login.data.token
  mods = (await api('GET', '/admin/modules', { token: admin })).data.data
  adminId = (await api('GET', '/auth/me', { token: admin })).data.profile.id
  for (const key of ['personal', 'inventario']) await enable(key)

  // Usuario de BG (parte bg) con el módulo estibadores-bg.
  const m = mods.find(x => x.key === 'estibadores-bg')
  const prev = { url: m.url || '', is_active: !!m.is_active }
  await api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: { url: origin('personal') + '/', is_active: true } })
  restore.push(() => api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: prev }))
  const username = 'bgrpc-' + run
  const c = await api('POST', '/admin/users', { token: admin, body: { username, password: 'clave-segura-1', role: 'proveedor-bg', full_name: 'Prueba BG RPC' } })
  assert.ok(c.status < 300, JSON.stringify(c.data))
  bgUser = c.data.id
  await api('PUT', `/admin/users/${bgUser}/permissions/${m.id}`, { token: admin })
  const t = (await api('POST', '/auth/login', { body: { username, password: 'clave-segura-1' } })).data.token
  const o = await api('POST', '/modules/open', { token: t, body: { moduleKey: 'estibadores-bg' } })
  assert.equal(o.status, 200, JSON.stringify(o.data))
  bgTok = o.data.token
})

after(async () => {
  if (periodoId) await bg('periodo_anular', { id: periodoId, motivo: 'Fin de la prueba' }, tokens.personal)
  for (const id of incidentes) await rpc('anular_incident', { p_incident: id, p_reason: 'fin de la prueba' })
  if (bgUser) await api('DELETE', `/admin/users/${bgUser}`, { token: admin })
  for (const fn of restore.reverse()) await fn()
})

/* ── Estibadores BG ─────────────────────────────────────────────────────── */

test('BG: persona (alta y edición sin RETURNING), C.I. duplicada', async () => {
  const alas = tokens.personal
  const ci = String(1000000 + (Date.now() % 8999999))
  const p = await bg('persona_guardar', { nombre: 'Persona ' + run, cedula: ci }, bgTok)
  assert.equal(p.status, 200, JSON.stringify(p.data))
  assert.equal(p.data.data.nombre, 'Persona ' + run)
  assert.equal(p.data.data.activo, true)
  const ed = await bg('persona_guardar', { id: p.data.data.id, nombre: 'Persona editada ' + run, cedula: ci, activo: false }, alas)
  assert.equal(ed.status, 200, JSON.stringify(ed.data))
  assert.deepEqual([ed.data.data.id, ed.data.data.nombre, ed.data.data.activo], [p.data.data.id, 'Persona editada ' + run, false])
  const dup = await bg('persona_guardar', { nombre: 'Otra ' + run, cedula: ci }, bgTok)
  assert.equal(dup.status, 400)
  assert.match(dup.data.error, /C\.I\./)
  assert.equal((await bg('persona_guardar', { id: 'no-existe', nombre: 'Nadie ' + run }, bgTok)).status, 400)
  const ev = (await bg('eventos', {}, alas)).data.data
  assert.ok(ev.some(e => e.accion === 'persona' && e.detalle?.nombre === 'Persona editada ' + run && e.detalle.activo === false && e.detalle.nueva === false))
})

test('BG: enviar (repetidas no cuentan), quitar, control, observación, respuesta y reset de conformidad', async () => {
  const alas = tokens.personal
  const ini = (await bg('inicio', {}, bgTok)).data.data
  const turno = ini.turnos.find(t => t.activo)
  assert.ok(turno, 'hay turnos activos (seed)')
  const a = (await bg('persona_guardar', { nombre: 'Jornada A ' + run }, bgTok)).data.data
  const b = (await bg('persona_guardar', { nombre: 'Jornada B ' + run }, bgTok)).data.data

  const env1 = await bg('enviar', { fecha: DIA, turno: turno.key, personas: [a.id, b.id] }, bgTok)
  assert.equal(env1.status, 200, JSON.stringify(env1.data))
  assert.equal(env1.data.data.agregadas, 2)
  assert.equal((await bg('enviar', { fecha: DIA, turno: turno.key, personas: [a.id, b.id] }, bgTok)).data.data.agregadas, 0, 'repetidas: DO NOTHING')
  const evEnv = (await bg('dia', { fecha: DIA }, alas)).data.data.eventos.filter(e => e.accion === 'enviar' && e.detalle?.nombres?.includes('Jornada A ' + run))
  assert.deepEqual(evEnv.map(e => e.detalle.n).sort(), [0, 2], 'n del evento = filas agregadas por ese envío')

  let dia = (await bg('dia', { fecha: DIA }, alas)).data.data
  const ja = dia.jornadas.find(j => j.persona_id === a.id)
  const jb = dia.jornadas.find(j => j.persona_id === b.id)
  assert.equal((await bg('quitar', { id: jb.id }, alas)).status, 400, 'solo la quita quien la cargó')
  assert.equal((await bg('quitar', { id: jb.id }, bgTok)).status, 200)
  assert.equal((await bg('quitar', { id: jb.id }, bgTok)).status, 400, 'ya no existe')

  const ctl = await bg('controlar', { ids: [ja.id], estado: 'parcial', ingreso: '07:00', salida: '12:00' }, alas)
  assert.equal(ctl.status, 200, JSON.stringify(ctl.data))
  assert.equal((await bg('conformidad', { ids: [ja.id], valor: 'observado', obs: 'no vino a las 7' }, bgTok)).status, 200)
  const resp = await bg('responder', { id: ja.id, respuesta: 'Firmó a las 7' }, alas)
  assert.equal(resp.status, 200, JSON.stringify(resp.data))
  assert.equal((await bg('responder', { id: ja.id, respuesta: 'otra vez' }, alas)).status, 400, 'ya respondida')
  dia = (await bg('dia', { fecha: DIA }, alas)).data.data
  let j = dia.jornadas.find(x => x.id === ja.id)
  assert.deepEqual([j.estado, j.ingreso, j.salida, j.conformidad, j.respuesta], ['parcial', '07:00', '12:00', 'respondido', 'Firmó a las 7'])

  // Mismo estado y horarios: la conformidad se conserva.
  assert.equal((await bg('conformidad', { ids: [ja.id], valor: 'conforme' }, bgTok)).status, 200)
  assert.equal((await bg('controlar', { ids: [ja.id], estado: 'parcial', salida: '12:00', obs: 'sin cambios' }, alas)).status, 200)
  j = (await bg('dia', { fecha: DIA }, alas)).data.data.jornadas.find(x => x.id === ja.id)
  assert.deepEqual([j.estado, j.ingreso, j.salida, j.obs, j.conformidad], ['parcial', '07:00', '12:00', 'sin cambios', 'conforme'])

  // Cambia el estado: la conformidad anterior ya no vale (el reset usa los valores ANTERIORES).
  assert.equal((await bg('controlar', { ids: [ja.id], estado: 'completo' }, alas)).status, 200)
  j = (await bg('dia', { fecha: DIA }, alas)).data.data.jornadas.find(x => x.id === ja.id)
  assert.deepEqual([j.estado, j.ingreso, j.salida, j.conformidad, j.conf_por, j.respuesta], ['completo', '07:00', '12:00', null, null, null])
  assert.equal((await bg('conformidad', { ids: [ja.id], valor: 'conforme' }, bgTok)).status, 200)

  // Ausente borra horarios.
  assert.equal((await bg('controlar', { ids: [ja.id, 999999999], estado: 'ausente' }, alas)).status, 400, 'id inexistente')

  // Cierre del período (sin RETURNING ni last_insert_rowid), aceptación y anulación.
  const cerr = await bg('periodo_cerrar', { desde: DIA, hasta: DIA }, alas)
  assert.equal(cerr.status, 200, JSON.stringify(cerr.data))
  periodoId = cerr.data.data.id
  assert.ok(Number.isInteger(periodoId))
  assert.deepEqual([cerr.data.data.desde, cerr.data.data.hasta, cerr.data.data.estado], [DIA, DIA, 'cerrado'])
  assert.equal(cerr.data.data.liquidacion, undefined)
  const per = (await bg('periodo', { id: periodoId }, alas)).data.data
  assert.equal(per.liquidacion.total.completas >= 1, true)
  const evc = (await bg('eventos', {}, alas)).data.data.find(e => e.accion === 'periodo_cerrar' && e.detalle?.id === periodoId)
  assert.ok(evc, 'el evento apunta al período nuevo')
  assert.equal((await bg('enviar', { fecha: DIA, turno: turno.key, personas: [a.id] }, bgTok)).status, 400, 'día cerrado')
  assert.equal((await bg('controlar', { ids: [ja.id], estado: 'ausente' }, alas)).status, 400, 'día cerrado')

  const acc = await bg('periodo_aceptar', { id: periodoId }, bgTok)
  assert.equal(acc.status, 200, JSON.stringify(acc.data))
  assert.deepEqual([acc.data.data.id, acc.data.data.aceptado_por], [periodoId, 'Prueba BG RPC'])
  assert.equal((await bg('periodo_aceptar', { id: periodoId }, bgTok)).status, 400, 'ya aceptado')
  const anu = await bg('periodo_anular', { id: periodoId, motivo: 'prueba rpc' }, alas)
  assert.equal(anu.status, 200, JSON.stringify(anu.data))
  assert.deepEqual([anu.data.data.estado, anu.data.data.anulado_motivo], ['anulado', 'prueba rpc'])
  assert.equal((await bg('periodo_anular', { id: periodoId, motivo: 'otra vez' }, alas)).status, 400)
  periodoId = null
  assert.equal((await bg('controlar', { ids: [ja.id], estado: 'ausente' }, alas)).status, 200, 'reabierto')
  j = (await bg('dia', { fecha: DIA }, alas)).data.data.jornadas.find(x => x.id === ja.id)
  assert.deepEqual([j.estado, j.ingreso, j.salida], ['ausente', null, null])
})

test('BG: % propio de un parcial (permiso pagado entero), motivo obligatorio y liquidación', async () => {
  const alas = tokens.personal
  const ini = (await bg('inicio', {}, alas)).data.data
  const turno = ini.turnos.find(t => t.activo)
  const tarifa = Number(turno.tarifa), pct = Number(ini.params.parcial_pct)
  const p = (await bg('persona_guardar', { nombre: 'Permiso ' + run }, bgTok)).data.data
  assert.equal((await bg('enviar', { fecha: DIA, turno: turno.key, personas: [p.id] }, bgTok)).status, 200)
  const jor = async () => (await bg('dia', { fecha: DIA }, alas)).data.data.jornadas.find(x => x.persona_id === p.id)
  const liq = async () => (await bg('liquidacion', { desde: DIA, hasta: DIA }, alas)).data.data
  const paga = async () => (await liq()).personas.find(x => x.id === p.id).corresponde
  const id = (await jor()).id
  const ctl = (args) => bg('controlar', { ids: [id], estado: 'parcial', salida: '16:30', ...args }, alas)

  // Un % distinto del general pide el motivo; fuera de 0–100 o con decimales no va.
  let r = await ctl({ pago_pct: 100 })
  assert.equal(r.status, 400)
  assert.match(r.data.error, /observación/)
  assert.equal((await ctl({ pago_pct: 101, obs: 'permiso' })).status, 400)
  assert.equal((await ctl({ pago_pct: 50.5, obs: 'permiso' })).status, 400)
  assert.equal((await bg('controlar', { ids: [id], estado: 'parcial', salida: '16:30', pago_pct: 100, obs: 'x' }, bgTok)).status, 400)

  // 100 %: se paga entero y queda en el historial.
  r = await ctl({ pago_pct: 100, obs: 'Permiso de salida' })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal(Number((await jor()).pago_pct), 100)
  assert.equal(await paga(), tarifa)
  assert.ok((await liq()).total.parciales_propias >= 1)
  const ev = (await bg('dia', { fecha: DIA }, alas)).data.data.eventos.find(e => e.accion === 'controlar' && e.detalle?.nombre === 'Permiso ' + run)
  assert.equal(Number(ev?.detalle?.pct), 100)

  // Cambiar el % pide de nuevo la conformidad de BG.
  assert.equal((await bg('conformidad', { ids: [id], valor: 'conforme' }, bgTok)).status, 200)
  assert.equal((await ctl({ pago_pct: 100, obs: 'Permiso de salida' })).status, 200)
  assert.equal((await jor()).conformidad, 'conforme', 'mismo % → se conserva')
  assert.equal((await ctl({ pago_pct: 75, obs: 'Permiso parcial' })).status, 200)
  let j = await jor()
  assert.deepEqual([Number(j.pago_pct), j.conformidad], [75, null])
  assert.equal(await paga(), Math.round(tarifa * 75 / 100))

  // El % general (o sin dato) vuelve a NULL: sigue al parámetro, sin pedir motivo.
  assert.equal((await ctl({ pago_pct: pct, obs: '' })).status, 200)
  j = await jor()
  assert.equal(j.pago_pct, null)
  assert.equal(await paga(), Math.round(tarifa * pct / 100))

  // Otro estado borra el % propio.
  assert.equal((await ctl({ pago_pct: 100, obs: 'Permiso' })).status, 200)
  assert.equal((await bg('controlar', { ids: [id], estado: 'completo' }, alas)).status, 200)
  assert.equal((await jor()).pago_pct, null)
})

test('BG: turno y parámetro con upsert (se re-graban con sus mismos valores)', async () => {
  const alas = tokens.personal
  const ini = (await bg('inicio', {}, alas)).data.data
  const t = ini.turnos[0]
  const r = await bg('turno_guardar', { key: t.key, nombre: t.nombre, ingreso: t.ingreso, salida: t.salida, tarifa: t.tarifa, orden: t.orden, activo: t.activo }, alas)
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.deepEqual(r.data.data, t)
  assert.equal((await bg('turno_guardar', { key: t.key, nombre: t.nombre, tarifa: 1 }, bgTok)).status, 400, 'solo ALAS')
  const pct = ini.params.parcial_pct
  assert.equal((await bg('param_guardar', { parcial_pct: pct }, alas)).status, 200)
  assert.equal((await bg('inicio', {}, alas)).data.data.params.parcial_pct, pct)
})

/* ── calendario-rpc ─────────────────────────────────────────────────────── */

test('calendario: ensure_user (upsert), correlativo de incidencias y updated_at sin trigger', async () => {
  for (let i = 0; i < 2; i++) assert.equal((await rpc('ensure_user')).status, 200)
  const mk = () => rpc('create_incident', { p_payload: { reason: 'FALTANTE', description: 'rpc ' + run } })
  const i1 = await mk(), i2 = await mk()
  assert.equal(i1.status, 200, JSON.stringify(i1.data))
  incidentes.push(i1.data.data.id, i2.data.data.id)
  const num = (r) => Number(r.data.data.incident_number.split('-')[2])
  assert.match(i1.data.data.incident_number, new RegExp(`^INC-${new Date().getUTCFullYear()}-\\d{6,}$`))
  assert.ok(num(i2) > num(i1), 'correlativo creciente')
  const audit = await data('audit_logs', { op: 'select', columns: 'action,record,new_value', filters: [eq('incident_id', i1.data.data.id), eq('action', 'CREATE')] })
  assert.equal(audit.status, 200, JSON.stringify(audit.data))
  const nv = audit.data.data[0].new_value
  assert.equal((typeof nv === 'string' ? JSON.parse(nv) : nv).incident_number, i1.data.data.incident_number)

  const before = i1.data.data.updated_at
  await new Promise(r => setTimeout(r, 5))
  const closed = await rpc('close_incident', { p_incident: i1.data.data.id, p_comment: 'listo' })
  assert.equal(closed.status, 200, JSON.stringify(closed.data))
  assert.equal(closed.data.data.status, 'TERMINADO')
  assert.ok(closed.data.data.closed_at)
  assert.ok(closed.data.data.updated_at > before, 'updated_at se actualiza')
})

test('calendario: reorder_tareas actualiza orden y updated_at', async () => {
  const t = await data('tareas', { op: 'insert', values: { titulo: 'Orden ' + run, fecha: '2099-01-02' }, returning: true })
  assert.equal(t.status, 200, JSON.stringify(t.data))
  const row = t.data.data[0]
  try {
    await new Promise(r => setTimeout(r, 5))
    assert.equal((await rpc('reorder_tareas', { p_ids: [row.id], p_ordenes: [7] })).status, 200)
    const got = (await data('tareas', { op: 'select', columns: 'orden,updated_at', filters: [eq('id', row.id)] })).data.data[0]
    assert.equal(got.orden, 7)
    assert.ok(got.updated_at > row.updated_at, 'updated_at se actualiza')
  } finally {
    await data('tareas', { op: 'delete', filters: [eq('id', row.id)] })
  }
})

test('calendario: acuse nuevo (nro AC-NNNN sin trigger) y edición', async () => {
  const cli = 'ZR' + run.toUpperCase()
  assert.equal((await rpc('crear_cliente_acuse', { p_cod_cliente: cli, p_nombre: 'Cliente rpc' })).status, 200)
  assert.equal((await rpc('crear_articulo_acuse', { p_material: 'M' + cli, p_descripcion: 'Material rpc' })).status, 200)
  const base = { p_cod_cliente: cli, p_fecha_emision: '2099-01-01', p_detalles: [{ cod_mercaderia: 'M' + cli, cantidad: 2 }] }
  const ac = await rpc('guardar_acuse_atomico', { ...base, p_acuse_id: null, p_estado: 'Pendiente', p_repartidor_id: 'x' })
  assert.equal(ac.status, 400, 'repartidor inválido → 400, no 500')
  const ok = await rpc('guardar_acuse_atomico', { ...base, p_acuse_id: null, p_estado: 'Pendiente' })
  assert.equal(ok.status, 200, JSON.stringify(ok.data))
  const { id, nro_acuse } = ok.data.data[0]
  try {
    assert.equal(nro_acuse, 'AC-' + String(id).padStart(4, '0'))
    const ed = await rpc('guardar_acuse_atomico', { ...base, p_acuse_id: id, p_estado: 'En Reparto', p_detalles: [{ cod_mercaderia: 'M' + cli, cantidad: 5 }] })
    assert.equal(ed.status, 200, JSON.stringify(ed.data))
    assert.deepEqual(ed.data.data[0], { id, nro_acuse })
    const det = await data('acuses', { op: 'select', columns: 'id,estado,acuse_detalle(cantidad)', filters: [eq('id', id)] })
    assert.equal(det.status, 200, JSON.stringify(det.data))
    assert.equal(det.data.data[0].estado, 'En Reparto')
    assert.deepEqual(det.data.data[0].acuse_detalle.map(d => d.cantidad), [5])
    const hist = await data('acuse_historial', { op: 'select', columns: 'estado', filters: [eq('acuse_id', id)] })
    assert.deepEqual(hist.data.data.map(h => h.estado).sort(), ['En Reparto', 'Pendiente'])
  } finally {
    await data('acuses', { op: 'delete', filters: [eq('id', id)] })
  }
})
