// Módulos migrados: un recorrido por módulo contra la base local.
//   ADMIN_PASSWORD=... npm test   (bases locales migradas: npm run db:migrate:all:local)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787'
const ADMIN_USER = process.env.ADMIN_USER || 'admin'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
const LAUNCHER = 'http://localhost:5173'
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

let admin, adminId, adminName, mods, opUser, opToken
const restore = []
const tokens = {}
const opTokens = {}
const origin = (key) => `https://${key}.example`

async function enable(key) {
  const m = mods.find(x => x.key === key)
  assert.ok(m, `falta el módulo ${key}`)
  await api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: { url: origin(key) + '/', is_active: true } })
  const had = (await api('GET', '/modules', { token: admin })).data.allowed.some(x => x.key === key)
  await api('PUT', `/admin/users/${adminId}/permissions/${m.id}`, { token: admin })
  await api('PUT', `/admin/users/${opUser}/permissions/${m.id}`, { token: admin })
  restore.push(async () => {
    if (!had) await api('DELETE', `/admin/users/${adminId}/permissions/${m.id}`, { token: admin })
    await api('PATCH', `/admin/modules/${m.id}`, { token: admin, body: { url: '', is_active: false } })
  })
  const r = await api('POST', '/modules/open', { token: admin, body: { moduleKey: key } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  tokens[key] = r.data.token
  const o = await api('POST', '/modules/open', { token: opToken, body: { moduleKey: key } })
  assert.equal(o.status, 200, JSON.stringify(o.data))
  opTokens[key] = o.data.token
}

// Atajos tipo supabase-js sobre /data y /rpc.
const data = (key, table, body, tk = tokens[key]) => api('POST', `/data/${key}/${table}`, { token: tk, body, origin: origin(key) })
const rpc = (key, fn, args = {}, tk = tokens[key]) => api('POST', `/rpc/${key}/${fn}`, { token: tk, body: { args }, origin: origin(key) })
const eq = (col, value) => ({ col, op: 'eq', value })

before(async () => {
  assert.ok(ADMIN_PASSWORD, 'Definí ADMIN_PASSWORD')
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/health')).ok) break } catch {}
    await new Promise(r => setTimeout(r, 1000))
  }
  admin = (await api('POST', '/auth/login', { body: { username: ADMIN_USER, password: ADMIN_PASSWORD } })).data.token
  mods = (await api('GET', '/admin/modules', { token: admin })).data.data
  const me = (await api('GET', '/auth/me', { token: admin })).data.profile
  adminId = me.id
  adminName = me.full_name || me.username
  const username = 'mod-' + run
  opUser = (await api('POST', '/admin/users', { token: admin, body: { username, password: 'clave-segura-1', role: 'operador' } })).data.id
  opToken = (await api('POST', '/auth/login', { body: { username, password: 'clave-segura-1' } })).data.token
  for (const key of ['control-facturas', 'productividad-picking', 'borrados', 'pedidos', 'inventario', 'calendario']) await enable(key)
})

after(async () => {
  for (const fn of restore.reverse()) await fn()
  if (opUser) await api('DELETE', `/admin/users/${opUser}`, { token: admin })
})

test('control-facturas: snapshot, totales, feriados y registro de entregas', async () => {
  const K = 'control-facturas'
  const anio = 2090 + Math.floor(Math.random() * 9)
  const snap = { anio, mes: 3, snapshot: { v2026: [1, 2, 3], v2026_fer: [4], hoy: 'x' }, updated_by: 'alguien-falso' }
  const up = await data(K, 'tablero_snapshot', { op: 'upsert', values: snap, onConflict: 'anio,mes', returning: true })
  assert.equal(up.status, 200, JSON.stringify(up.data))
  assert.equal(up.data.data[0].updated_by, adminName, 'quién publicó lo pone el servidor')
  assert.equal((await data(K, 'tablero_snapshot', { op: 'upsert', values: snap, onConflict: 'anio,mes' }, opTokens[K])).status, 403, 'operador no publica')

  const tot = await rpc(K, 'month_totals')
  assert.equal(tot.status, 200, JSON.stringify(tot.data))
  const mine = tot.data.data.find(r => r.anio === anio && r.mes === 3)
  assert.deepEqual(mine, { anio, mes: 3, t: [1, 2, 3], f: [4], h: [] })

  const fecha = `${anio}-12-25`
  assert.equal((await data(K, 'feriados', { op: 'insert', values: { fecha, descripcion: 'Prueba' } }, opTokens[K])).status, 403)
  assert.equal((await data(K, 'feriados', { op: 'upsert', values: { fecha, descripcion: 'Prueba' }, onConflict: 'fecha' })).status, 200)

  const v0 = (await data(K, 'registro_entregas', { op: 'version' })).data.data.version
  const entrega = 'T' + run.toUpperCase()
  const reg = await data(K, 'registro_entregas', { op: 'insert', values: { entrega, registrado_por: 'otro', registrado_por_id: 'x' }, returning: true }, opTokens[K])
  assert.equal(reg.status, 200, JSON.stringify(reg.data))
  assert.equal(reg.data.data[0].registrado_por, 'mod-' + run, 'registrado_por sale del token')
  assert.notEqual(reg.data.data[0].registrado_por_id, 'x')
  const dup = await data(K, 'registro_entregas', { op: 'insert', values: { entrega } }, opTokens[K])
  assert.equal(dup.status, 409)
  assert.equal(dup.data.code, '23505')
  const v1 = (await data(K, 'registro_entregas', { op: 'version' })).data.data.version
  assert.ok(v1 > v0, 'live: la escritura sube la versión')
  const upd = await data(K, 'registro_entregas', { op: 'update', values: { registrado_por: 'pisado', estado: 'OK' }, filters: [eq('entrega', entrega)], returning: true }, opTokens[K])
  assert.equal(upd.data.data[0].registrado_por, 'mod-' + run, 'update no pisa columnas force')
  assert.equal(upd.data.data[0].estado, 'OK')

  await data(K, 'registro_entregas', { op: 'delete', filters: [eq('entrega', entrega)] })
  await data(K, 'feriados', { op: 'delete', filters: [eq('fecha', fecha)] })
  await data(K, 'tablero_snapshot', { op: 'delete', filters: [eq('anio', anio)] })
})

test('productividad-picking: importación, vista y cascada', async () => {
  const K = 'productividad-picking'
  const cfg = await data(K, 'otif_config', { op: 'select', filters: [eq('id', 1)] })
  assert.equal(cfg.status, 200, JSON.stringify(cfg.data))
  assert.equal(typeof cfg.data.data[0].data, 'object', 'config vuelve como objeto')
  const reg = await data(K, 'otif_regiones', { op: 'select', count: 'exact', head: true })
  assert.equal(reg.data.count, 190)

  const imp = await data(K, 'otif_importaciones', { op: 'insert', values: { archivo: 'prueba.xlsx', cargado_por: 'falso', filas: 2 }, returning: true })
  assert.equal(imp.status, 200, JSON.stringify(imp.data))
  assert.equal(imp.data.data[0].cargado_por, adminName)
  const importacion_id = imp.data.data[0].id
  assert.equal((await data(K, 'otif_importaciones', { op: 'insert', values: { archivo: 'x' } }, opTokens[K])).status, 403)

  const doc = 'P' + run
  const pedido = { doc_vtas: doc, fecha_carga: '2099-01-10T08:00:00-03:00', importacion_id }
  assert.equal((await data(K, 'otif_pedidos', { op: 'upsert', values: [pedido], onConflict: 'doc_vtas' })).status, 200)
  const ent = { entrega: 'E' + run, doc_vtas: doc, ts_entrega: '2099-01-11T10:00:00-03:00', ult_etapa: 5, importacion_id }
  const e = await data(K, 'otif_entregas', { op: 'upsert', values: [ent], onConflict: 'entrega' })
  assert.equal(e.status, 200, JSON.stringify(e.data))
  const lineas = [
    { doc_vtas: doc, pos: 10, entrega: ent.entrega, material: 'LA123FA', cant_pedida: 2, cant_entregada: 2, precio: 1000, desc_pct: 10 },
    { doc_vtas: doc, pos: 20, entrega: null, material: 'XX1', cant_pedida: 1, cant_entregada: 0, precio: 500, desc_pct: 0 },
  ]
  const l = await data(K, 'otif_lineas', { op: 'upsert', values: lineas, onConflict: 'doc_vtas,pos', ignoreDuplicates: true })
  assert.equal(l.status, 200, JSON.stringify(l.data))

  const v = await data(K, 'otif_v_pedidos', {
    op: 'select',
    filters: [{ col: 'fecha_carga', op: 'gte', value: '2099-01-10T00:00:00Z' }, { col: 'fecha_carga', op: 'lt', value: '2099-01-11T00:00:00Z' }, eq('doc_vtas', doc)],
  })
  assert.equal(v.status, 200, JSON.stringify(v.data))
  const row = v.data.data[0]
  assert.equal(row.fecha_carga, '2099-01-10T11:00:00.000Z', '-03:00 se guarda como UTC')
  assert.equal(row.n_lineas, 2)
  assert.equal(row.n_sin_entrega, 1)
  assert.equal(row.n_prod, 1)
  assert.equal(row.monto_pedido, 2300)
  assert.equal(row.n_entregas, 1)
  assert.equal(row.ts_entrega, '2099-01-11T13:00:00.000Z')
  assert.equal((await data(K, 'otif_v_pedidos', { op: 'insert', values: { doc_vtas: 'x' } })).status, 403, 'la vista es de solo lectura')
  const sinEnt = await data(K, 'otif_lineas', { op: 'select', columns: 'pos', filters: [eq('doc_vtas', doc), { col: 'entrega', op: 'is', value: null }] })
  assert.deepEqual(sinEnt.data.data, [{ pos: 20 }])

  assert.equal((await data(K, 'otif_pedidos', { op: 'delete', filters: [eq('doc_vtas', doc)] })).status, 200)
  const left = await data(K, 'otif_lineas', { op: 'select', count: 'exact', head: true, filters: [eq('doc_vtas', doc)] })
  assert.equal(left.data.count, 0, 'borrar el pedido borra sus líneas')
  await data(K, 'otif_importaciones', { op: 'delete', filters: [eq('id', importacion_id)] })
})

test('borrados: importación sin duplicados, tablero, stock y picking', async () => {
  const K = 'borrados'
  const doc = 'D' + run
  const item = { doc_vtas: doc, material: 'M1', solic: 'S1', total_importe: 1000, almacen: 'LDAL', fecha_carga: '2099-02-01T10:00:00-03:00' }
  const imp = await rpc(K, 'importar_items', { items: [item, { ...item, material: 'M2', total_importe: 500 }] })
  assert.equal(imp.status, 200, JSON.stringify(imp.data))
  assert.deepEqual(imp.data.data, { inserted: 2, updated: 0 })
  const again = await rpc(K, 'importar_items', { items: [item] })
  assert.deepEqual(again.data.data, { inserted: 0, updated: 1 }, 'pendiente existente no se duplica')

  const rows = (await data(K, 'items_borrados', { op: 'select', filters: [eq('doc_vtas', doc)], order: [{ col: 'material' }] })).data.data
  assert.equal(rows.length, 2)
  const hoy = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
  const up = await data(K, 'items_borrados', { op: 'update', values: { estado: 'recuperado', recuperado_por: 'x', fecha_gestion: new Date().toISOString() }, filters: [eq('id', rows[0].id)] }, opTokens[K])
  assert.equal(up.status, 200, JSON.stringify(up.data))

  const st = await rpc(K, 'get_dashboard_stats', { p_desde: '2099-02-01', p_hasta: '2099-02-01', p_hoy: hoy })
  assert.equal(st.status, 200, JSON.stringify(st.data))
  assert.equal(st.data.data.total, 2)
  assert.equal(st.data.data.recuperado, 1)
  assert.equal(st.data.data.hoyRecuperado, 1)
  assert.equal(st.data.data.montoRecuperado, 1000)
  assert.equal((await rpc(K, 'get_dashboard_stats', { p_desde: '2099-02-01', p_hasta: '2099-02-01', p_almacen: '__SIN__' })).data.data.total, 0)

  // Reimportar un ítem ya gestionado: el viejo pasa a items_borrado nº 1.
  const re = await rpc(K, 'importar_items', { items: [item] })
  assert.deepEqual(re.data.data, { inserted: 1, updated: 1 })
  const old = (await data(K, 'items_borrados', { op: 'select', filters: [eq('id', rows[0].id)] })).data.data[0]
  assert.equal(old.estado, 'items_borrado')
  assert.equal(old.borrado_num, 1)

  // Invitado no importa ni toca stock.
  const inv = await api('POST', '/admin/users', { token: admin, body: { username: 'inv-' + run, password: 'clave-segura-1', role: 'invitado' } })
  const m = mods.find(x => x.key === K)
  await api('PUT', `/admin/users/${inv.data.id}/permissions/${m.id}`, { token: admin })
  const it = (await api('POST', '/auth/login', { body: { username: 'inv-' + run, password: 'clave-segura-1' } })).data.token
  const itk = (await api('POST', '/modules/open', { token: it, body: { moduleKey: K } })).data.token
  assert.equal((await rpc(K, 'importar_items', { items: [item] }, itk)).status, 403)
  assert.equal((await data(K, 'stock', { op: 'insert', values: { material: 'X', almacen: 'Y' } }, itk)).status, 403)
  assert.equal((await data(K, 'items_borrados', { op: 'update', values: { estado: 'no_recuperado' }, filters: [eq('doc_vtas', doc)] }, itk)).status, 403, 'invitado solo mira')
  assert.equal((await data(K, 'items_borrados', { op: 'select', filters: [eq('doc_vtas', doc)] }, itk)).status, 200)
  await api('DELETE', `/admin/users/${inv.data.id}`, { token: admin })

  const stock = await rpc(K, 'reemplazar_stock', { rows: [{ material: 'M1', almacen: 'LDAL', cantidad: 2 }, { material: 'M1', almacen: 'LDAL', cantidad: 3 }, { material: 'M2', almacen: 'LDFA', cantidad: 1 }] })
  assert.deepEqual(stock.data.data, { inserted: 2, merged: 1 })
  const m1 = (await data(K, 'stock', { op: 'select', filters: [eq('material', 'M1')] })).data.data
  assert.equal(m1[0].cantidad, 5)

  const prep = await data(K, 'preparadores', { op: 'upsert', values: { codigo: 'P' + run, nombre: 'Prueba', activo: true }, onConflict: 'codigo', returning: true }, opTokens[K])
  assert.equal(prep.status, 200, JSON.stringify(prep.data))
  assert.equal(prep.data.data[0].activo, true)
  const imp2 = await data(K, 'importaciones', { op: 'insert', values: { periodo: '2099-02', nombre_archivo: 'x.xlsx' }, returning: true })
  assert.equal(imp2.status, 200, JSON.stringify(imp2.data))
  const iid = imp2.data.data[0].id
  assert.equal((await data(K, 'productividad', { op: 'insert', values: { importacion_id: iid, periodo: '2099-02', preparador_codigo: 'P' + run, monto: 10 } })).status, 200)
  assert.equal((await data(K, 'productividad', { op: 'insert', values: { importacion_id: 999999999, periodo: '2099-02', preparador_codigo: 'X' } })).data.code, '23503')
  await data(K, 'importaciones', { op: 'delete', filters: [eq('id', iid)] })
  const prod = await data(K, 'productividad', { op: 'select', count: 'exact', head: true, filters: [eq('importacion_id', iid)] })
  assert.equal(prod.data.count, 0, 'cascada importaciones → productividad')

  await data(K, 'preparadores', { op: 'delete', filters: [eq('codigo', 'P' + run)] })
  await rpc(K, 'reemplazar_stock', { rows: [] })
  await data(K, 'items_borrados', { op: 'delete', filters: [eq('doc_vtas', doc)] })
})

test('pedidos (caja venta): importación, estados, traspaso y borrado', async () => {
  const K = 'pedidos'
  const e1 = 'E1' + run, e2 = 'E2' + run
  const p = (entrega, extra = {}) => ({ entrega, pedido: 'P' + entrega, cliente: 'Cliente prueba', vendedor: 'V1', fecha: '2099-03-05 10:30', almacen: 'FABRICA', items: [{ material: 'M1', cantidad: 2 }], ...extra })
  const imp = await rpc(K, 'importar_pedidos', { pedidos: [p(e1), p(e2)] }, opTokens[K])
  assert.equal(imp.status, 200, JSON.stringify(imp.data))
  assert.deepEqual(imp.data.data, { importados: 2, actualizados: 0, total: 2 })
  const row = (await data(K, 'pedidos', { op: 'select', filters: [eq('entrega', e1)] })).data.data[0]
  assert.equal(row.fecha, '2099-03-05', 'fecha normalizada a día')
  assert.equal(row.estado, 'pendiente')
  assert.equal((await data(K, 'pedidos', { op: 'update', values: { estado: 'anulado' }, filters: [eq('entrega', e1)] })).status, 403, 'escrituras solo por rpc')

  const ce = await rpc(K, 'cambiar_estado', { entrega: e1, estado: 'facturado' }, opTokens[K])
  assert.equal(ce.status, 200, JSON.stringify(ce.data))
  const hist = (await data(K, 'pedidos_historial', { op: 'select', filters: [eq('entrega', e1)] })).data.data
  assert.equal(hist.at(-1).usuario, 'mod-' + run, 'el historial lleva el usuario real')

  assert.equal((await rpc(K, 'traspasar', { entrega: e2 }, opTokens[K])).status, 200)
  const re = await rpc(K, 'importar_pedidos', { pedidos: [p(e1, { items: [{ material: 'M9', cantidad: 1 }] }), p(e2)] }, opTokens[K])
  assert.deepEqual(re.data.data, { importados: 0, actualizados: 2, total: 2 })
  const after = (await data(K, 'pedidos', { op: 'select', filters: [{ col: 'entrega', op: 'in', value: [e1, e2] }], order: [{ col: 'entrega' }] })).data.data
  assert.equal(after[0].estado, 'facturado', 'reimportar respeta el estado')
  assert.equal(after[1].almacen, 'DEPOSITO', 'reimportar respeta el traspaso manual')
  const items = (await data(K, 'pedido_items', { op: 'select', filters: [eq('pedido_entrega', e1)] })).data.data
  assert.deepEqual(items.map(i => i.material), ['M9'], 'ítems reemplazados')

  const res = await rpc(K, 'resumen')
  assert.equal(res.status, 200)
  assert.ok(res.data.data.total >= 2)
  assert.ok((await rpc(K, 'valores_unicos', { columna: 'vendedor' })).data.data.includes('V1'))

  assert.equal((await rpc(K, 'borrar', { entregas: [e1, e2] }, opTokens[K])).status, 403, 'solo admin borra')
  const del = await rpc(K, 'borrar', { entregas: [e1, e2] })
  assert.equal(del.status, 200, JSON.stringify(del.data))
  assert.equal(del.data.data.borrados, 2)
  assert.equal((await data(K, 'pedido_items', { op: 'select', count: 'exact', head: true, filters: [{ col: 'pedido_entrega', op: 'in', value: [e1, e2] }] })).data.count, 0)
  await data(K, 'auditoria', { op: 'select', limit: 1 })
})

test('inventario/calendario: incidencias, tablero, acuses, tareas compartidas', async () => {
  const K = 'inventario'
  const me = await rpc(K, 'ensure_user', { p_rol: 'OPERADOR_RECEPCION' })
  assert.equal(me.status, 200, JSON.stringify(me.data))
  assert.equal(me.data.data.id, adminId, 'users.id = id del launcher')
  assert.equal(me.data.data.rol, 'ADMIN', 'el rol lo calcula el servidor')

  // Depósito que exista (la semilla o los importados del sistema viejo).
  const wh = (await data(K, 'warehouses', { op: 'select', columns: 'id', limit: 1 })).data.data[0].id
  const inc = await rpc(K, 'create_incident', { p_actor: 'otro', p_payload: { reason: 'FALTANTE', warehouse_id: wh, description: 'prueba ' + run, items: [{ codigo: 'A1', descripcion: 'Art 1', affected_qty: 3 }] } })
  assert.equal(inc.status, 200, JSON.stringify(inc.data))
  const id = inc.data.data.id
  assert.match(inc.data.data.incident_number, /^INC-\d{4}-\d{6}$/)
  assert.equal(inc.data.data.created_by, adminId)

  const board = await data(K, 'incidents_board', { op: 'select', filters: [eq('id', id)] })
  assert.equal(board.status, 200, JSON.stringify(board.data))
  assert.equal(board.data.data[0].items_count, 1)
  assert.equal(board.data.data[0].affected_units, 3)
  const emb = await data(K, 'incidents', { op: 'select', columns: 'id,supplier:suppliers(nombre),creador:users!incidents_created_by_fkey(nombre)', filters: [eq('id', id)] })
  assert.equal(emb.status, 200, JSON.stringify(emb.data))
  assert.ok(emb.data.data[0].creador && 'nombre' in emb.data.data[0].creador)
  const items = await data(K, 'incident_items', { op: 'select', columns: 'codigo', filters: [eq('incident_id', id)] })
  assert.deepEqual(items.data.data.map(i => i.codigo), ['A1'])
  assert.equal((await data(K, 'incidents', { op: 'update', values: { description: 'x' }, filters: [eq('id', id)] })).status, 403, 'incidencias solo por rpc')
  const op = await rpc(K, 'create_incident', { p_payload: { reason: 'SOBRANTE' } }, opTokens[K])
  assert.equal(op.status, 200, 'operador → OPERADOR_RECEPCION puede crear: ' + JSON.stringify(op.data))
  assert.equal((await rpc(K, 'anular_incident', { p_incident: op.data.data.id, p_reason: 'prueba' }, opTokens[K])).data.code, '42501')
  assert.equal((await rpc(K, 'anular_incident', { p_incident: op.data.data.id, p_reason: 'prueba' })).status, 200)
  assert.equal((await rpc(K, 'add_comment', { p_incident: id, p_body: 'hola' })).status, 200)
  assert.equal((await rpc(K, 'anular_incident', { p_incident: id, p_reason: 'prueba' })).status, 200)

  // Tareas: lo que escribe inventario lo ve calendario (mismo contador).
  const v0 = (await data('calendario', 'tareas', { op: 'version' })).data.data.version
  const t = await data(K, 'tareas', { op: 'insert', values: { titulo: 'Tarea ' + run, fecha: '2099-01-01', usuario: 'falso' }, returning: true })
  assert.equal(t.status, 200, JSON.stringify(t.data))
  assert.equal(t.data.data[0].usuario, adminName)
  const v1 = (await data('calendario', 'tareas', { op: 'version' })).data.data.version
  assert.ok(v1 > v0, 'el cambio se ve desde la otra clave')
  await data('calendario', 'tareas', { op: 'delete', filters: [eq('id', t.data.data[0].id)] })

  // Acuses
  const cli = 'ZZ' + run.toUpperCase()
  assert.equal((await rpc(K, 'crear_cliente_acuse', { p_cod_cliente: cli, p_nombre: 'Cliente prueba' })).status, 200)
  assert.equal((await rpc(K, 'crear_articulo_acuse', { p_material: 'M' + cli, p_descripcion: 'Material prueba' })).status, 200)
  const ac = await rpc(K, 'guardar_acuse_atomico', { p_acuse_id: null, p_cod_cliente: cli, p_estado: 'Pendiente', p_fecha_emision: '2099-01-01', p_detalles: [{ cod_mercaderia: 'M' + cli, cantidad: 2 }] })
  assert.equal(ac.status, 200, JSON.stringify(ac.data))
  const acId = ac.data.data[0].id
  assert.match(ac.data.data[0].nro_acuse, /^AC-\d{4,}$/)
  const det = await data(K, 'acuses', { op: 'select', columns: 'id,usuario,acuse_detalle(cantidad)', filters: [eq('id', acId)] })
  assert.equal(det.data.data[0].acuse_detalle[0].cantidad, 2)
  assert.equal(det.data.data[0].usuario, adminName)
  await data(K, 'acuses', { op: 'delete', filters: [eq('id', acId)] })
})
