// Pedidos Caja Venta · D1 alas-caja (clave del launcher: pedidos)
//
// Las tablas se leen con Alas.db (select). Toda escritura pasa por las rpc de
// abajo: son atómicas (db.batch) y el usuario de historial/auditoría sale del
// token, no de lo que mande el navegador.
//
// OJO estados (heredado, no corregir): en la base 'facturado' se muestra como
// "Contabilizado" y 'contabilizado' como "Facturado".
//
// D1 y Postgres: el mismo SQL salvo listas/filas JSON (src/data/sql-json.js) y
// la búsqueda sin mayúsculas. Los UPDATE de pedidos ponen fecha_actualizacion
// explícitamente (el trigger del schema solo actúa si no cambió: mismo resultado),
// y los ids de texto (pedido_items, pedidos_historial, auditoria) se generan con
// newId() en lugar de depender del DEFAULT de cada motor.
import { HttpError } from '../../lib/http.js'
import { foldCase } from '../../lib/fold.js'
import { isPostgres, newId, likeCi } from '../../lib/db/dialect.js'
import { jsonListSql, jsonRowsSql } from '../sql-json.js'

const ESTADOS = ['pendiente', 'contabilizado', 'facturado', 'anulado']
const ETIQUETA = { pendiente: 'Pendiente', facturado: 'Contabilizado', contabilizado: 'Facturado', anulado: 'Anulado' }
const MAX_ENTREGAS = 2000          // por llamada a importar_pedidos
const MAX_JSON_PARAM = 900_000     // bytes por parámetro JSON (D1: 2 MB por valor)

const PEDIDO_TS = ['fecha_importacion', 'fecha_actualizacion', 'fecha_contabilizado', 'fecha_facturado', 'fecha_anulado']

/* ── helpers ─────────────────────────────────────────────────────── */
const nowIso = () => new Date().toISOString()
const usuarioDe = (user) => String(user?.full_name || user?.username || 'sistema').trim() || 'sistema'

function str(v, max = 500) {
  if (v === null || v === undefined) return ''
  return String(v).trim().slice(0, max)
}
function strOrNull(v, max = 500) {
  const s = str(v, max)
  return s ? s : null
}
function num(v) {
  const n = Number(typeof v === 'string' ? v.replace(',', '.') : v)
  return Number.isFinite(n) ? n : 0
}
function entregaDe(v) {
  const s = str(v, 64)
  if (!s) throw new HttpError(400, 'Falta el número de entrega')
  return s
}
function listaEntregas(args) {
  const raw = Array.isArray(args.entregas) ? args.entregas : (args.entrega !== undefined ? [args.entrega] : [])
  const list = [...new Set(raw.map(entregaDe))]
  if (!list.length) throw new HttpError(400, 'Falta el número de entrega')
  if (list.length > 1000) throw new HttpError(400, 'Demasiadas entregas en una sola operación')
  return list
}

// Fecha del pedido → 'YYYY-MM-DD'. La importación manda 'YYYY-MM-DD HH:MM'
// (Postgres truncaba a DATE); también acepta DD/MM/YYYY y DD.MM.YYYY.
function normFecha(v) {
  const s = str(v, 40)
  if (!s) return null
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  const n = Number(s)
  if (Number.isFinite(n) && n > 30000 && n < 100000) return new Date((n - 25569) * 86400000).toISOString().slice(0, 10)
  return null
}

// Parte filas en varios parámetros JSON de tamaño acotado.
function jsonChunks(rows) {
  const out = []
  let cur = []
  let size = 2
  for (const r of rows) {
    const len = JSON.stringify(r).length + 1
    if (cur.length && size + len > MAX_JSON_PARAM) { out.push(JSON.stringify(cur)); cur = []; size = 2 }
    cur.push(r)
    size += len
  }
  if (cur.length) out.push(JSON.stringify(cur))
  return out
}

function auditoria(db, { accion, usuario, cliente = null, entrega = null, detalle = '' }) {
  return db.prepare('INSERT INTO auditoria (id, accion, usuario, cliente, entrega, detalle) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(newId(), accion, usuario, cliente, entrega, detalle)
}

// "IN (lista JSON de entregas)" en los dos motores (entrega es texto).
const entregasIn = (db) => jsonListSql(db, 'text')

// INSERT … SELECT de filas posicionales (todas las columnas van en el JSON: en
// Postgres un parámetro suelto en la lista del SELECT no tiene tipo).
function insertRows(db, table, cols, rows, extraSql = '') {
  const t = jsonRowsSql(db, table, cols)
  return jsonChunks(rows.map(t.shape)).map(chunk => db.prepare(
    `INSERT INTO ${table} (${cols.join(', ')}) SELECT ${t.exprs.join(', ')} FROM ${t.from}${extraSql}`,
  ).bind(chunk))
}

// Historial de varias entregas → [sentencias] (una por tramo de JSON).
function insertHistorial(db, entregas, { estado, usuario, observacion, fecha }) {
  const rows = entregas.map(e => [newId(), e, estado, usuario, observacion, fecha])
  return insertRows(db, 'pedidos_historial', ['id', 'entrega', 'estado', 'usuario', 'observacion', 'fecha'], rows)
}

// Ítems como arrays compactos: [entrega, material, denominacion, cantidad, unidad, cont_entr, cont_art]
function itemRows(entrega, items) {
  if (!Array.isArray(items)) return []
  return items.map(it => [
    entrega,
    str(it?.material, 100),
    str(it?.denominacion, 500),
    num(it?.cantidad),
    str(it?.unidad, 30),
    num(it?.contEntr ?? it?.cont_entr),
    num(it?.contArt ?? it?.cont_art),
  ])
}
const ITEM_COLS = ['id', 'pedido_entrega', 'material', 'denominacion', 'cantidad', 'unidad', 'cont_entr', 'cont_art']
const insertItems = (db, rows) => insertRows(db, 'pedido_items', ITEM_COLS, rows.map(r => [newId(), ...r]))

// Upsert de cabeceras de importar_pedidos. Respeta el traspaso manual (almacen_origen)
// y el estado de las que ya existían; fecha_actualizacion la renueva el trigger.
// WHERE true: SQLite lo exige para no confundir ON CONFLICT con un JOIN del SELECT.
const PEDIDO_COLS = ['entrega', 'pedido', 'solicitud', 'cliente', 'vendedor', 'fecha', 'usuario_empaque', 'cond_exp', 'almacen', 'almacen_origen']
function upsertPedidos(db, rows) {
  const t = jsonRowsSql(db, 'pedidos', PEDIDO_COLS)
  return jsonChunks(rows.map(t.shape)).map(chunk => db.prepare(
    `INSERT INTO pedidos (${PEDIDO_COLS.join(', ')}, estado)
     SELECT ${t.exprs.join(', ')}, 'pendiente'
       FROM ${t.from} WHERE true
     ON CONFLICT (entrega) DO UPDATE SET
       pedido = excluded.pedido, solicitud = excluded.solicitud, cliente = excluded.cliente,
       vendedor = excluded.vendedor, fecha = excluded.fecha, usuario_empaque = excluded.usuario_empaque,
       cond_exp = excluded.cond_exp,
       almacen = CASE WHEN pedidos.almacen_origen IS NOT NULL THEN pedidos.almacen ELSE excluded.almacen END,
       almacen_origen = COALESCE(pedidos.almacen_origen, excluded.almacen_origen)`,
  ).bind(chunk))
}

async function existentes(db, entregas) {
  const found = new Set()
  for (const chunk of jsonChunks(entregas)) {
    const { results } = await db.prepare(`SELECT entrega FROM pedidos WHERE entrega IN ${entregasIn(db)}`).bind(chunk).all()
    for (const r of results) found.add(r.entrega)
  }
  return found
}

/* ── rpc ─────────────────────────────────────────────────────────── */
export default {
  binding: 'DB_CAJA',
  tables: {
    // touch: declarado por consistencia (la tabla es de solo lectura por /data;
    // las rpc de abajo ponen fecha_actualizacion en cada UPDATE).
    pedidos:           { readOnly: true, pk: 'entrega', ts: PEDIDO_TS, live: true, touch: 'fecha_actualizacion' },
    pedido_items:      { readOnly: true },
    pedidos_historial: { readOnly: true, ts: ['fecha'] },
    auditoria:         { readOnly: true, ts: ['fecha', 'created_at'], live: true },
    repartidores:      { readOnly: true },
    clientes:          { readOnly: true, pk: 'cod_cliente' },
    articulos:         { readOnly: true, pk: 'material_sap' },
  },
  rpc: {
    // Importación del Excel. args: { pedidos: [{ entrega, pedido, solicitud, cliente,
    //   vendedor, fecha, usuarioEmpaque, condExp, almacen, almacenOrigen, items: [...] }],
    //   final?: bool (default true: registra la auditoría), previo?: { importados, actualizados } }
    // Respeta estado y traspasos manuales de las entregas que ya existían.
    // → { importados, actualizados, total }
    async importar_pedidos({ db, args, user, bump }) {
      const lista = Array.isArray(args.pedidos) ? args.pedidos : []
      if (lista.length > MAX_ENTREGAS) throw new HttpError(400, `Máximo ${MAX_ENTREGAS} entregas por envío`)
      const porEntrega = new Map()
      for (const p of lista) {
        const entrega = str(p?.entrega, 64)
        if (!entrega) continue
        porEntrega.set(entrega, p)
      }
      const entregas = [...porEntrega.keys()]
      const previo = args.previo && typeof args.previo === 'object' ? args.previo : {}
      let importados = 0
      let actualizados = 0
      const stmts = []

      if (entregas.length) {
        const ya = await existentes(db, entregas)
        actualizados = entregas.filter(e => ya.has(e)).length
        importados = entregas.length - actualizados

        const pedidosRows = entregas.map(e => {
          const p = porEntrega.get(e)
          return [
            e,
            str(p.pedido, 64), str(p.solicitud, 64), str(p.cliente, 300), str(p.vendedor, 200),
            normFecha(p.fecha), str(p.usuarioEmpaque ?? p.usuario_empaque, 200),
            strOrNull(p.condExp ?? p.cond_exp, 20), str(p.almacen, 40), strOrNull(p.almacenOrigen ?? p.almacen_origen, 40),
          ]
        })
        stmts.push(...upsertPedidos(db, pedidosRows))
        for (const chunk of jsonChunks(entregas)) {
          stmts.push(db.prepare(`DELETE FROM pedido_items WHERE pedido_entrega IN ${entregasIn(db)}`).bind(chunk))
        }
        const items = entregas.flatMap(e => itemRows(e, porEntrega.get(e).items))
        stmts.push(...insertItems(db, items))
      }

      if (args.final !== false) {
        const totImp = importados + (Number(previo.importados) || 0)
        const totAct = actualizados + (Number(previo.actualizados) || 0)
        stmts.push(auditoria(db, {
          accion: 'importacion_excel',
          usuario: usuarioDe(user),
          detalle: `Importados ${totImp} nuevos, ${totAct} actualizados`,
        }))
      }
      if (stmts.length) await db.batch(stmts)
      await bump('pedidos', 'auditoria')
      return { importados, actualizados, total: entregas.length }
    },

    // args: { entrega | entregas[], estado, observacion? } → { actualizados }
    async cambiar_estado({ db, args, user, bump }) {
      const estado = str(args.estado, 20)
      if (!ESTADOS.includes(estado)) throw new HttpError(400, 'Estado no válido')
      const entregas = listaEntregas(args)
      const observacion = str(args.observacion, 2000)
      const usuario = usuarioDe(user)
      const ya = await existentes(db, entregas)
      if (!ya.size) throw new HttpError(404, 'Pedido no encontrado')
      const ids = JSON.stringify([...ya])
      const now = nowIso()

      const sets = ['estado = ?', 'fecha_actualizacion = ?']
      const vals = [estado, now]
      // DB 'facturado' = UI "Contabilizado" | DB 'contabilizado' = UI "Facturado"
      if (estado === 'facturado') { sets.push('fecha_contabilizado = ?'); vals.push(now) }
      else if (estado === 'contabilizado') { sets.push('fecha_facturado = ?'); vals.push(now) }
      else if (estado === 'anulado') {
        sets.push('fecha_anulado = ?'); vals.push(now)
        if (observacion) { sets.push('observacion = ?'); vals.push(observacion) }
      }
      const auditoriaRows = [...ya].map(e => [newId(), 'cambio_estado', usuario, e, 'Pasado a ' + ETIQUETA[estado], now, now])
      await db.batch([
        db.prepare(`UPDATE pedidos SET ${sets.join(', ')} WHERE entrega IN ${entregasIn(db)}`).bind(...vals, ids),
        ...insertHistorial(db, [...ya], { estado, usuario, observacion, fecha: now }),
        ...insertRows(db, 'auditoria', ['id', 'accion', 'usuario', 'entrega', 'detalle', 'fecha', 'created_at'], auditoriaRows),
      ])
      await bump('pedidos', 'auditoria')
      return { actualizados: ya.size }
    },

    // Anulación (borrado lógico). args: { entrega, observacion? } → true
    async anular({ db, args, user, bump }) {
      const entrega = entregaDe(args.entrega)
      const motivo = str(args.observacion, 2000) || 'Anulado del sistema'
      const usuario = usuarioDe(user)
      if (!(await existentes(db, [entrega])).size) throw new HttpError(404, 'Pedido no encontrado')
      const now = nowIso()
      await db.batch([
        ...insertHistorial(db, [entrega], { estado: 'anulado', usuario, observacion: motivo, fecha: now }),
        db.prepare("UPDATE pedidos SET estado = 'anulado', fecha_anulado = ?, observacion = ?, fecha_actualizacion = ? WHERE entrega = ?")
          .bind(now, motivo, now, entrega),
        auditoria(db, { accion: 'anulacion', usuario, entrega, detalle: motivo }),
      ])
      await bump('pedidos', 'auditoria')
      return true
    },

    // Traspaso FABRICA → DEPOSITO. args: { entrega } → true
    async traspasar({ db, args, user, bump }) {
      const entrega = entregaDe(args.entrega)
      const usuario = usuarioDe(user)
      if (!(await existentes(db, [entrega])).size) throw new HttpError(404, 'Pedido no encontrado')
      const now = nowIso()
      await db.batch([
        db.prepare("UPDATE pedidos SET almacen = 'DEPOSITO', almacen_origen = 'FABRICA', fecha_actualizacion = ? WHERE entrega = ?").bind(now, entrega),
        ...insertHistorial(db, [entrega], { estado: 'traspaso', usuario, observacion: 'Traspasado de Fábrica a Depósito', fecha: now }),
        auditoria(db, { accion: 'traspaso_almacen', usuario, entrega, detalle: 'Traspaso FABRICA → DEPOSITO' }),
      ])
      await bump('pedidos', 'auditoria')
      return true
    },

    // Borrado definitivo (ítems e historial caen por CASCADE). Solo admin.
    // args: { entrega | entregas[] } → { borrados }
    async borrar({ db, args, user, bump }) {
      if (user?.role !== 'admin') throw new HttpError(403, 'Solo administradores pueden eliminar pedidos', { code: '42501' })
      const lista = listaEntregas(args)
      const ids = JSON.stringify(lista)
      const usuario = usuarioDe(user)
      // Un id por entrega pedida; el JOIN deja solo las que existen.
      const cols = ['id', 'accion', 'usuario', 'entrega', 'detalle']
      const t = jsonRowsSql(db, 'auditoria', cols)
      const filas = lista.map(e => t.shape([newId(), 'eliminacion', usuario, e, 'Pedido eliminado permanentemente']))
      const registro = db.prepare(`INSERT INTO auditoria (${cols.join(', ')})
                    SELECT ${t.exprs[0]}, ${t.exprs[1]}, ${t.exprs[2]}, p.entrega, ${t.exprs[4]}
                      FROM ${t.from} JOIN pedidos p ON p.entrega = ${t.exprs[3]}`).bind(JSON.stringify(filas))
      const res = await db.batch([
        registro,
        db.prepare(`DELETE FROM pedidos WHERE entrega IN ${entregasIn(db)}`).bind(ids),
      ])
      await bump('pedidos', 'auditoria')
      // changes del DELETE incluye las filas en cascada: se cuenta por la auditoría.
      return { borrados: res[0]?.meta?.changes ?? 0 }
    },

    // Alta manual. args: { entrega?, pedido, solicitud, cliente, vendedor, fecha,
    //   usuarioEmpaque, items: [{ material, denominacion, cantidad, unidad, contEntr, contArt }] } → entrega
    async crear_pedido({ db, args, user, bump }) {
      const entrega = str(args.entrega, 64) || String(Date.now())
      const stmts = [
        db.prepare(`INSERT INTO pedidos (entrega, pedido, solicitud, cliente, vendedor, fecha, usuario_empaque, estado)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'pendiente')`)
          .bind(entrega, str(args.pedido, 64), str(args.solicitud, 64), str(args.cliente, 300), str(args.vendedor, 200),
            normFecha(args.fecha), str(args.usuarioEmpaque ?? args.usuario_empaque, 200)),
        ...insertItems(db, itemRows(entrega, args.items)),
        auditoria(db, { accion: 'creacion', usuario: usuarioDe(user), entrega, detalle: 'Pedido creado' }),
      ]
      await db.batch(stmts)
      await bump('pedidos', 'auditoria')
      return entrega
    },

    // Edición de cabecera, observación, monto y/o reemplazo de ítems.
    // args: { entrega, campos: { pedido, solicitud, cliente, vendedor, fecha, usuarioEmpaque, observacion, monto }, items? } → true
    async actualizar_pedido({ db, args, bump }) {
      const entrega = entregaDe(args.entrega)
      if (!(await existentes(db, [entrega])).size) throw new HttpError(404, 'Pedido no encontrado')
      const c = args.campos && typeof args.campos === 'object' ? args.campos : {}
      const map = {
        pedido: v => str(v, 64), solicitud: v => str(v, 64), cliente: v => str(v, 300), vendedor: v => str(v, 200),
        fecha: v => normFecha(v), usuarioEmpaque: v => str(v, 200), observacion: v => str(v, 2000), monto: v => num(v),
      }
      const col = { usuarioEmpaque: 'usuario_empaque' }
      const sets = []
      const vals = []
      for (const k of Object.keys(map)) {
        if (c[k] === undefined) continue
        sets.push(`${col[k] || k} = ?`)
        vals.push(map[k](c[k]))
      }
      const stmts = []
      if (sets.length) {
        sets.push('fecha_actualizacion = ?')
        vals.push(nowIso())
        stmts.push(db.prepare(`UPDATE pedidos SET ${sets.join(', ')} WHERE entrega = ?`).bind(...vals, entrega))
      }
      if (Array.isArray(args.items)) {
        stmts.push(db.prepare('DELETE FROM pedido_items WHERE pedido_entrega = ?').bind(entrega))
        stmts.push(...insertItems(db, itemRows(entrega, args.items)))
      }
      if (stmts.length) {
        await db.batch(stmts)
        await bump('pedidos')
      }
      return true
    },

    // Registro libre de auditoría (impresiones, acciones masivas...). El usuario sale del token.
    // args: { accion, cliente?, entrega?, detalle? } → true
    async registrar_auditoria({ db, args, user, bump }) {
      const accion = str(args.accion, 64)
      if (!accion) throw new HttpError(400, 'Falta la acción')
      await auditoria(db, {
        accion, usuario: usuarioDe(user),
        cliente: strOrNull(args.cliente, 300), entrega: strOrNull(args.entrega, 64), detalle: str(args.detalle, 2000),
      }).run()
      await bump('auditoria')
      return true
    },

    // args: { nombre, codigo? } → fila creada
    async crear_repartidor({ db, args, user, bump }) {
      const nombre = str(args.nombre, 200)
      if (!nombre) throw new HttpError(400, 'Falta el nombre del repartidor')
      const row = await db.prepare("INSERT INTO repartidores (nombre, codigo, estado) VALUES (?, ?, 'Activo') RETURNING *")
        .bind(nombre, strOrNull(args.codigo, 50)).first()
      await auditoria(db, { accion: 'creacion_repartidor', usuario: usuarioDe(user), detalle: 'Repartidor: ' + nombre }).run()
      await bump('auditoria')
      return row
    },

    // Conteo por estado (sin tope de filas). → { pendientes, contabilizados, facturados, anulados, total }
    async resumen({ db }) {
      const { results } = await db.prepare('SELECT estado, COUNT(*) AS n FROM pedidos GROUP BY estado').all()
      const r = { pendientes: 0, contabilizados: 0, facturados: 0, anulados: 0, total: 0 }
      const key = { pendiente: 'pendientes', contabilizado: 'contabilizados', facturado: 'facturados', anulado: 'anulados' }
      for (const row of results) {
        const n = Number(row.n) || 0 // COUNT(*) es bigint en Postgres
        r.total += n
        if (key[row.estado]) r[key[row.estado]] += n
      }
      return r
    },

    // Valores distintos de vendedor o cliente (autocompletar). args: { columna, q? } → [string]
    async valores_unicos({ db, args }) {
      const columna = args.columna === 'cliente' ? 'cliente' : args.columna === 'vendedor' ? 'vendedor' : null
      if (!columna) throw new HttpError(400, 'Columna no válida')
      const q = str(args.q, 100)
      let sql = `SELECT DISTINCT ${columna} AS v FROM pedidos WHERE ${columna} IS NOT NULL AND ${columna} <> ''`
      const binds = []
      if (q) {
        // Sin distinguir mayúsculas (SQLite: lower() + acentos en mayúscula; Postgres: ILIKE).
        sql += isPostgres(db) ? ` AND ${likeCi(db, columna)}` : ` AND ${foldCase(columna)} LIKE ?`
        binds.push('%' + q.toLowerCase() + '%')
      }
      // ORDER BY por el alias: con DISTINCT Postgres exige ordenar por lo seleccionado.
      sql += ' ORDER BY v LIMIT 5000'
      const { results } = await db.prepare(sql).bind(...binds).all()
      return results.map(r => r.v)
    },
  },
}
