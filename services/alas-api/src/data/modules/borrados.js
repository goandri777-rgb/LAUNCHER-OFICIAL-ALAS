// Items Borrados + Productividad Picking (iframe picking/) · D1 alas-borrados
// Esquema: migrations-borrados/0001_schema.sql. Sin tabla usuarios: la sesión
// y los roles vienen del launcher ALAS.
// D1 y Postgres: listas/filas JSON con src/data/sql-json.js; el id de texto de
// items_borrados se genera con newId() (no depende del DEFAULT de cada motor).
import { HttpError } from '../../lib/http.js'
import { isPostgres, newId } from '../../lib/db/dialect.js'
import { jsonListSql, jsonRowsSql } from '../sql-json.js'

// Roles del launcher que importan / editan (la app muestra "Importar" a estos).
const EDITORES = ['admin', 'supervisor', 'operador']
const GESTORES = ['admin', 'supervisor', 'operador', 'registro', 'calendario', 'acuses']
const MAX_JSON_PARAM = 900_000 // bytes por parámetro JSON (D1: 2 MB por valor)
const MAX_IMPORT_ROWS = 1000
const MAX_STOCK_ROWS = 50_000
const PY_OFFSET_H = -3 // Paraguay: UTC-3 todo el año

const ESTADOS = ['pendiente', 'recuperado', 'no_recuperado', 'contabilizado', 'facturado', 'items_borrado', 'sin_stock']
const GESTIONADOS = ['recuperado', 'contabilizado', 'facturado']

// Columnas que acepta la importación, por tipo.
const ITEM_TEXT = ['vendedor_externo', 'vendedor_interno', 'solic', 'nombre', 'doc_vtas', 'material', 'denominacion',
  'status', 'motiv_rech', 'descr_mot_rech', 'almacen', 'cond_exp', 'presentacion', 'recuperado_por', 'incidencia',
  'motivo_rechazo', 'factura', 'obs_gestion']
const ITEM_NUM = ['cantidad_recibida', 'cantidad_pedido', 'cant_fact', 'total_importe']
const ITEM_TS = ['fecha_carga', 'fecha_recibido', 'fecha_gestion', 'fecha_fact']
const ITEM_COLS = [...ITEM_TS, ...ITEM_TEXT, ...ITEM_NUM, 'estado']

/* ── helpers ─────────────────────────────────────────────────────── */
function puedeEditar(user) {
  if (!EDITORES.includes(user?.role)) throw new HttpError(403, 'Tu rol no puede importar datos', { code: '42501' })
}

const txt = (v, max = 2000) => (v === null || v === undefined || v === '' ? null : String(v).slice(0, max))
const num = (v) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
// Fechas a ISO UTC, igual que el codec "ts" de /data.
const iso = (v) => {
  if (v === null || v === undefined || v === '') return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}
const ymd = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
// Clave de duplicado de la app: doc_vtas|material|solic.
const part = (v) => (v === null || v === undefined || v === '' ? '' : String(v))
const clave = (r) => `${part(r.doc_vtas)}|${part(r.material)}|${part(r.solic)}`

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

// INSERT … SELECT de filas posicionales en tramos de JSON → [sentencias].
function insertRows(db, table, cols, rows) {
  const t = jsonRowsSql(db, table, cols)
  return jsonChunks(rows.map(t.shape)).map(chunk => db.prepare(
    `INSERT INTO ${table} (${cols.join(', ')}) SELECT ${t.exprs.join(', ')} FROM ${t.from}`,
  ).bind(chunk))
}

function hoyParaguay() {
  return new Date(Date.now() + PY_OFFSET_H * 3600_000).toISOString().slice(0, 10)
}

/* ── definición ──────────────────────────────────────────────────── */
export default {
  binding: 'DB_BORRADOS',
  tables: {
    // Gestionan ítems (recuperado / no recuperado / sin stock) todos los roles
    // menos invitado, que solo mira. recuperado_por se escribe con update: no va en "force".
    items_borrados: { ts: [...ITEM_TS, 'created_at'], writeRoles: GESTORES },
    stock: { ts: ['created_at'], writeRoles: EDITORES },
    catalogo_materiales: { pk: 'material', writeRoles: ['admin'] },
    // Picking
    preparadores: { bool: ['activo'], pk: 'codigo', ts: ['created_at'], writeRoles: EDITORES },
    importaciones: { ts: ['fecha_carga'], writeRoles: EDITORES },
    productividad: { ts: ['created_at'], writeRoles: EDITORES },
    // Abierta: la vista del ranking fija al 1º en llegar al 100% aunque mire un invitado.
    premios_primero: { ts: ['created_at'] },
  },
  rpc: {
    // Tablero: conteos y montos por estado + movimiento de hoy, en una consulta.
    // args: { p_vendedor?, p_desde?, p_hasta? (YYYY-MM-DD sobre fecha_carga),
    //         p_almacen? ("__SIN__" = sin almacén), p_hoy? (YYYY-MM-DD local) }
    // "Hoy": fecha_gestion en hora de Paraguay; fecha_fact (fecha del Excel) tal cual.
    async get_dashboard_stats({ db, args }) {
      const where = []
      const binds = [ymd(args.p_hoy) || hoyParaguay()]
      if (args.p_vendedor) { where.push('vendedor_externo = ?'); binds.push(String(args.p_vendedor)) }
      if (args.p_almacen === '__SIN__') where.push("(almacen IS NULL OR almacen = '')")
      else if (args.p_almacen) { where.push('almacen = ?'); binds.push(String(args.p_almacen)) }
      const desde = ymd(args.p_desde)
      const hasta = ymd(args.p_hasta)
      if (desde) { where.push('fecha_carga >= ?'); binds.push(`${desde}T00:00:00.000Z`) }
      if (hasta) { where.push('fecha_carga <= ?'); binds.push(`${hasta}T23:59:59.000Z`) }

      const cuenta = (e) => `SUM(CASE WHEN estado = '${e}' THEN 1 ELSE 0 END)`
      const monto = (e) => `SUM(CASE WHEN estado = '${e}' THEN total_importe ELSE 0 END)`
      // fecha_gestion es ISO UTC ('…T…Z'); se pasa a fecha de Paraguay. fecha_fact se
      // toma tal cual (fecha UTC: sus 10 primeros caracteres).
      // Postgres: la columna puede ser text ISO o timestamptz; CAST(… AS timestamptz) sirve
      // para las dos y el CASE evita el error con textos que no son fecha (SQLite daba NULL).
      const pg = isPostgres(db)
      const ymdPg = (col, offsetH = 0) => `(CASE WHEN CAST(${col} AS text) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
          THEN to_char((CAST(${col} AS timestamptz) AT TIME ZONE 'UTC') + interval '${offsetH} hours', 'YYYY-MM-DD') END)`
      const hoyG = pg ? `${ymdPg('fecha_gestion', PY_OFFSET_H)} = p.hoy` : `date(fecha_gestion, '${PY_OFFSET_H} hours') = p.hoy`
      const hoyF = pg ? `${ymdPg('fecha_fact')} = p.hoy` : 'substr(fecha_fact, 1, 10) = p.hoy'
      const hoyCuenta = (e, cond) => `SUM(CASE WHEN estado = '${e}' AND ${cond} THEN 1 ELSE 0 END)`
      const hoyMonto = (e, cond) => `SUM(CASE WHEN estado = '${e}' AND ${cond} THEN total_importe ELSE 0 END)`

      // hoy: texto 'YYYY-MM-DD'. En Postgres con tipo explícito (un SELECT ? suelto no lo tiene).
      // Alias camelCase entre comillas: Postgres pasa a minúsculas los que no las tienen.
      const sql = `WITH p(hoy) AS (SELECT ${pg ? 'CAST(? AS text)' : '?'})
        SELECT COUNT(*) AS total,
          ${cuenta('pendiente')} AS pendiente, ${cuenta('recuperado')} AS recuperado,
          ${cuenta('no_recuperado')} AS no_recuperado, ${cuenta('contabilizado')} AS contabilizado,
          ${cuenta('facturado')} AS facturado, ${cuenta('items_borrado')} AS "itemsBorrado",
          ${cuenta('sin_stock')} AS "sinStock",
          SUM(total_importe) AS "montoTotal",
          ${monto('recuperado')} AS "montoRecuperado", ${monto('no_recuperado')} AS "montoNoRecuperado",
          ${monto('contabilizado')} AS "montoContabilizado", ${monto('facturado')} AS "montoFacturado",
          ${monto('items_borrado')} AS "montoItemsBorrado", ${monto('sin_stock')} AS "montoSinStock",
          ${hoyCuenta('recuperado', hoyG)} AS "hoyRecuperado", ${hoyMonto('recuperado', hoyG)} AS "hoyMontoRecuperado",
          ${hoyCuenta('no_recuperado', hoyG)} AS "hoyNoRecuperado", ${hoyMonto('no_recuperado', hoyG)} AS "hoyMontoNoRecuperado",
          ${hoyCuenta('contabilizado', hoyG)} AS "hoyContabilizado", ${hoyMonto('contabilizado', hoyG)} AS "hoyMontoContabilizado",
          ${hoyCuenta('facturado', hoyF)} AS "hoyFacturado", ${hoyMonto('facturado', hoyF)} AS "hoyMontoFacturado",
          ${hoyCuenta('items_borrado', hoyG)} AS "hoyItemsBorrado", ${hoyMonto('items_borrado', hoyG)} AS "hoyMontoItemsBorrado",
          ${hoyCuenta('sin_stock', hoyG)} AS "hoySinStock", ${hoyMonto('sin_stock', hoyG)} AS "hoyMontoSinStock"
        FROM items_borrados, p${where.length ? ' WHERE ' + where.join(' AND ') : ''}`
      const row = (await db.prepare(sql).bind(...binds).first()) || {}
      const out = {}
      for (const [k, v] of Object.entries(row)) out[k] = Number(v) || 0
      return out
    },

    // Importación de un lote del Excel (≤1000 filas), misma lógica que hacía la app:
    //  - ya existe pendiente o sin_stock con la misma clave → no se duplica (cuenta como actualizado)
    //  - si no, se inserta; y si la clave ya estaba gestionada (recuperado/contabilizado/
    //    facturado), esos registros pasan a items_borrado con borrado_num = máximo + 1.
    // args: { items: [...] } → { inserted, updated }
    async importar_items({ db, args, user }) {
      puedeEditar(user)
      const items = Array.isArray(args.items) ? args.items : []
      if (items.length > MAX_IMPORT_ROWS) throw new HttpError(400, `Máximo ${MAX_IMPORT_ROWS} filas por envío`)
      const result = { inserted: 0, updated: 0 }
      const docs = [...new Set(items.map(x => x && x.doc_vtas).filter(Boolean).map(String))]
      if (!docs.length) return result

      const existentes = []
      for (const chunk of jsonChunks(docs)) {
        const { results } = await db.prepare(
          `SELECT id, doc_vtas, material, solic, estado, borrado_num FROM items_borrados
            WHERE doc_vtas IN ${jsonListSql(db, 'text')}`,
        ).bind(chunk).all()
        existentes.push(...results)
      }
      const pendientes = new Set()
      const sinStock = new Set()
      const gestionados = new Map() // clave → ids
      const maxBorrado = new Map()  // clave → último borrado_num
      for (const r of existentes) {
        const k = clave(r)
        if (r.estado === 'pendiente') pendientes.add(k)
        else if (r.estado === 'sin_stock') sinStock.add(k)
        else if (GESTIONADOS.includes(r.estado)) {
          if (!gestionados.has(k)) gestionados.set(k, [])
          gestionados.get(k).push(r.id)
        } else if (r.estado === 'items_borrado') {
          maxBorrado.set(k, Math.max(maxBorrado.get(k) || 0, Number(r.borrado_num) || 1))
        }
      }

      const filas = []
      const marcar = new Map() // clave → { ids:Set, num }
      for (const x of items) {
        if (!x || typeof x !== 'object' || !x.doc_vtas) continue
        const k = clave(x)
        if (pendientes.has(k) || sinStock.has(k)) { result.updated++; continue }
        filas.push(ITEM_COLS.map(c => {
          if (ITEM_TS.includes(c)) return iso(x[c])
          if (ITEM_NUM.includes(c)) return num(x[c])
          if (c === 'estado') return ESTADOS.includes(x.estado) ? x.estado : 'pendiente'
          return txt(x[c])
        }))
        const ids = gestionados.get(k)
        if (ids) {
          if (!marcar.has(k)) marcar.set(k, { ids: new Set(), num: (maxBorrado.get(k) || 0) + 1 })
          ids.forEach(id => marcar.get(k).ids.add(id))
          result.updated += ids.length
        }
      }

      const stmts = []
      const porNum = new Map()
      for (const { ids, num: n } of marcar.values()) {
        if (!porNum.has(n)) porNum.set(n, [])
        porNum.get(n).push(...ids)
      }
      for (const [n, ids] of porNum) {
        for (const chunk of jsonChunks(ids)) {
          stmts.push(db.prepare(
            `UPDATE items_borrados SET estado = 'items_borrado', borrado_num = ?
              WHERE id IN ${jsonListSql(db, 'text')}`,
          ).bind(n, chunk))
        }
      }
      stmts.push(...insertRows(db, 'items_borrados', ['id', ...ITEM_COLS], filas.map(f => [newId(), ...f])))
      if (stmts.length) await db.batch(stmts)
      result.inserted = filas.length
      return result
    },

    // Reemplaza todo el stock (hoja "stock" del Excel) en una transacción.
    // Une duplicados material+almacén sumando cantidades.
    // args: { rows: [{ material, descripcion, almacen, cantidad }] } → { inserted, merged }
    async reemplazar_stock({ db, args, user }) {
      puedeEditar(user)
      const rows = Array.isArray(args.rows) ? args.rows : []
      if (rows.length > MAX_STOCK_ROWS) throw new HttpError(400, `Máximo ${MAX_STOCK_ROWS} filas de stock`)
      const map = new Map()
      let merged = 0
      for (const r of rows) {
        const material = String(r?.material ?? '').trim().slice(0, 100)
        if (!material) continue
        const almacen = String(r.almacen ?? 'VAR').trim().slice(0, 40) || 'VAR'
        const cantidad = num(r.cantidad) || 0
        const k = `${material}|${almacen}`
        const cur = map.get(k)
        if (!cur) map.set(k, [material, txt(r.descripcion, 500), almacen, cantidad])
        else { cur[3] += cantidad; if (!cur[1] && r.descripcion) cur[1] = txt(r.descripcion, 500); merged++ }
      }
      const stmts = [
        db.prepare('DELETE FROM stock'),
        ...insertRows(db, 'stock', ['material', 'descripcion', 'almacen', 'cantidad'], [...map.values()]),
      ]
      await db.batch(stmts)
      return { inserted: map.size, merged }
    },
  },
}
