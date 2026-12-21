// Estibadores BG · reglas del control compartido ALAS ↔ BG sobre D1 (alas-personal).
// Portado de bg_api() / bg_liquidacion() / bg_bloqueada() (apps/personal/supabase/03_estibadores_bg.sql).
//
// Flujo de cada jornada (una persona, un turno, un día):
//   1. BG la ENVÍA (estado = enviado). ALAS también puede sumar a alguien.
//   2. ALAS la CONTROLA: completo | parcial (con hora de salida) | ausente.
//   3. BG da CONFORMIDAD (conforme) u OBSERVA (con motivo); ALAS responde o corrige
//      (al corregir estado u horarios, BG vuelve a confirmar).
// Liquidación por período libre; ALAS lo CIERRA (queda congelado) y BG lo ACEPTA.
//
// Cada operación que escribe va en un solo db.batch (una transacción). Las validaciones
// se leen antes y se vuelven a exigir dentro del batch con check(): si algo cambió en el
// medio, el batch falla entero (ver CAMBIO) y no queda nada a medias.
//
// Corre igual sobre D1 (SQLite) y Postgres (ver lib/db/dialect.js), sin changes() ni
// last_insert_rowid() en SQL. Para saber DENTRO del batch si una escritura tocó las filas
// esperadas, cada operación graba su marca (at + usuario) y un check() posterior cuenta
// las filas que la tienen (en Postgres esas filas quedan bloqueadas hasta el COMMIT).
import { isPostgres, jsonEachSql, nowIso, upsertSql } from '../../lib/db/dialect.js'

// Error para el usuario: se responde 400 { error }.
export class Falla extends Error {
  constructor(message, status = 400) { super(message); this.status = status }
}
const falla = (msg) => { throw new Falla(msg) }

// Marca de json() inválido que usa check() para abortar el batch.
const CAMBIO = 'cambio-concurrente'

const MAX_IDS = 300
const PARTES = ['alas', 'bg']

/* ── Utilidades ───────────────────────────────────────────────────────────── */
// "Hoy" en Paraguay (America/Asuncion, UTC-3 fijo).
const hoyPY = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
const addDays = (ymd, n) => { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const diffDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400e3)
const txt = (v) => (v == null ? null : typeof v === 'object' ? JSON.stringify(v) : String(v))
const trimOrNull = (v) => { const s = txt(v); const t = s == null ? '' : s.trim(); return t === '' ? null : t }
const porNombre = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'es')
// Columna JSON guardada como texto (si algún motor la devolviera ya parseada, se usa tal cual).
const parseJson = (v) => (typeof v === 'string' ? JSON.parse(v) : v)

// Fecha 'YYYY-MM-DD' o null si falta. Formato inválido → "Dato inválido" (como el cast ::date).
function fecha(v) {
  if (v == null || v === '') return null
  const s = String(v)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) falla('Dato inválido')
  const d = new Date(s + 'T00:00:00Z')
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) falla('Dato inválido')
  return s
}
// Hora → 'HH:MM' o null si falta.
function hora(v) {
  if (v == null || v === '') return null
  const m = String(v).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/)
  if (!m || +m[1] > 23 || +m[2] > 59) falla('Dato inválido')
  return m[1].padStart(2, '0') + ':' + m[2]
}
// Id numérico (jornada / período) o null si falta.
function idNum(v) {
  if (v == null || v === '') return null
  const n = Number(v)
  if (!Number.isSafeInteger(n) || n <= 0) falla('Dato inválido')
  return n
}
function ids(v) {
  if (v == null) return []
  if (!Array.isArray(v)) falla('Dato inválido')
  const out = [...new Set(v.map(idNum).filter(n => n != null))]
  if (out.length > MAX_IDS) falla(`Se pueden procesar hasta ${MAX_IDS} jornadas por vez`)
  return out
}
function bool(v, def) {
  if (v == null || v === '') return def
  if (typeof v === 'boolean') return v
  const s = String(v).trim().toLowerCase()
  if (['true', 't', '1', 'yes', 'y', 'on', 'si', 'sí'].includes(s)) return true
  if (['false', 'f', '0', 'no', 'n', 'off'].includes(s)) return false
  falla('Dato inválido')
}
function num(v) {
  if (v == null || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n)) falla('Dato inválido')
  return n
}

// Día dentro de un período cerrado (expr = columna o parámetro con la fecha).
const BLOQ = (expr) => `EXISTS (SELECT 1 FROM bg_periodo p WHERE p.estado = 'cerrado' AND ${expr} BETWEEN p.desde AND p.hasta)`

/* ── SQL para los dos motores ─────────────────────────────────────────────── */
// Texto JSON → valor JSON (para anidarlo en jsonObj).
const jsonVal = (db, expr) => (isPostgres(db) ? `CAST(${expr} AS jsonb)` : `json(${expr})`)
// Objeto JSON como TEXT a partir de pares [clave, expresión SQL]. Un ? suelto como valor
// necesita tipo (T / N): Postgres no puede deducirlo dentro de json_build_object.
const jsonObj = (db, pares) => {
  const args = pares.map(([k, v]) => `'${k}', ${v}`).join(', ')
  return isPostgres(db) ? `json_build_object(${args})::text` : `json_object(${args})`
}
const T = 'CAST(? AS TEXT)', N = 'CAST(? AS NUMERIC)'
// Valores de un array JSON (texto bindeado) como subconsulta: `col IN (${valores(db, NUM)})`.
// (D1 admite hasta 100 parámetros por sentencia: por eso se pasa la lista como un JSON.)
// En Postgres los elementos salen como texto: los ids numéricos se castean a bigint.
const NUM = 'num', TXT = 'txt'
const valores = (db, tipo) => (isPostgres(db) && tipo === NUM
  ? `SELECT CAST(j.value AS bigint) FROM ${jsonEachSql(db)}`
  : `SELECT j.value FROM ${jsonEachSql(db)}`)
// a "es distinto de" b, con NULL como un valor más (IS NOT de SQLite).
const distinto = (db, a, b) => (isPostgres(db) ? `${a} IS DISTINCT FROM ${b}` : `${a} IS NOT ${b}`)

// Sentencia que hace fallar el batch (rollback) si la condición no se cumple: el JSON
// inválido da error en los dos motores ("malformed JSON" / "invalid input syntax for type json").
const check = (db, cond, ...binds) =>
  db.prepare(`SELECT ${jsonVal(db, `CASE WHEN (${cond}) THEN '1' ELSE '${CAMBIO}' END`)} AS ok`).bind(...binds)
// …y su caso más común (reemplaza a changes() = n): la escritura anterior dejó su marca
// (colAt = at, colPor = por) en exactamente n filas de las que cumplen `where`.
const marcadas = (db, tabla, colAt, colPor, at, por, n, where, ...binds) =>
  check(db, `(SELECT count(*) FROM ${tabla} WHERE ${colAt} = ? AND ${colPor} = ? AND ${where}) = ?`, at, por, ...binds, n)

const evento = (db, at, por, parte, accion, f, detalle) =>
  db.prepare('INSERT INTO bg_evento (at, por, parte, accion, fecha, detalle) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(at, por, parte, accion, f, detalle == null ? null : JSON.stringify(detalle))

/* ── Salidas (mismas formas que devolvía Postgres) ────────────────────────── */
const turnoOut = (r) => r && { ...r, activo: !!r.activo }
const personaOut = (r) => r && { ...r, activo: !!r.activo }
const eventoOut = (r) => ({ ...r, detalle: r.detalle == null ? null : parseJson(r.detalle) })
function periodoOut(r, conLiq) {
  if (!r) return r
  const { liquidacion, ...rest } = r
  return conLiq ? { ...rest, liquidacion: parseJson(liquidacion) } : rest
}

async function parcialPct(db) {
  const r = await db.prepare("SELECT valor FROM bg_param WHERE clave = 'parcial_pct'").first()
  let n = null
  try { n = r ? Number(parseJson(r.valor)) : null } catch {}
  return n == null || !Number.isFinite(n) ? 50 : n
}
async function bloqueada(db, f) {
  const r = await db.prepare(`SELECT ${BLOQ('?')} AS b`).bind(f).first()
  return !!r?.b
}
// round() de Postgres (mitades hacia arriba en positivos), sin errores de coma flotante.
const redondear = (x) => Math.round(Number(x.toFixed(6)))

/* ── Liquidación de un rango ──────────────────────────────────────────────
   Paga: completo = tarifa; parcial = tarifa × % / 100 (redondeado); ausente = 0.
   El % de un parcial es el que eligió ALAS para esa jornada (pago_pct, p. ej. un permiso
   de salida que se paga entero) o, si no eligió, el parcial_pct general.
   "enviado" = todas las jornadas que mandó BG × tarifa (lo que factura por dotación completa). */
export async function liquidacion(db, d1, d2) {
  const pct = await parcialPct(db)
  const { results } = await db.prepare(
    `SELECT j.fecha, j.turno, j.estado, j.conformidad, j.persona_id, j.pago_pct,
            t.nombre AS tnombre, t.tarifa, t.orden, pe.nombre AS pnombre, pe.cedula
       FROM bg_jornada j
       JOIN bg_turno t    ON t."key" = j.turno
       JOIN bg_persona pe ON pe.id = j.persona_id
      WHERE j.fecha BETWEEN ? AND ?`).bind(d1, d2).all()

  const x = results.map(r => {
    const tarifa = Number(r.tarifa) || 0
    const mitad = redondear(tarifa * pct / 100)
    const propio = r.estado === 'parcial' && r.pago_pct != null
    const paga = r.estado === 'completo' ? tarifa : r.estado === 'parcial' ? (propio ? redondear(tarifa * Number(r.pago_pct) / 100) : mitad) : 0
    return { ...r, tarifa, mitad, paga, propio }
  })
  const cnt = (arr, est) => arr.filter(r => r.estado === est).length
  const sum = (arr, f, pred = () => true) => arr.filter(pred).reduce((s, r) => s + f(r), 0)
  const groupBy = (keyOf) => {
    const m = new Map()
    for (const r of x) { const k = keyOf(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r) }
    return [...m.values()]
  }

  const areas = groupBy(r => JSON.stringify([r.turno, r.tnombre, r.tarifa, r.mitad])).map(g => ({
    key: g[0].turno, nombre: g[0].tnombre, tarifa: g[0].tarifa, mitad: g[0].mitad,
    _orden: Math.min(...g.map(r => Number(r.orden) || 0)),
    enviadas: g.length,
    completas: cnt(g, 'completo'), parciales: cnt(g, 'parcial'), ausencias: cnt(g, 'ausente'), sin_control: cnt(g, 'enviado'),
    completas_gs: sum(g, r => r.paga, r => r.estado === 'completo'),
    parciales_gs: sum(g, r => r.paga, r => r.estado === 'parcial'),
    ausencias_gs: sum(g, r => r.tarifa, r => r.estado === 'ausente'),
    enviado: sum(g, r => r.tarifa),
    corresponde: sum(g, r => r.paga),
    descuento: sum(g, r => r.tarifa - r.paga, r => r.estado !== 'enviado'),
  })).sort((a, b) => a._orden - b._orden || porNombre(a.nombre, b.nombre))
    .map(({ _orden, ...a }) => a)

  const personas = groupBy(r => JSON.stringify([r.persona_id, r.pnombre, r.cedula])).map(g => ({
    id: g[0].persona_id, nombre: g[0].pnombre, cedula: g[0].cedula,
    enviadas: g.length,
    completas: cnt(g, 'completo'), parciales: cnt(g, 'parcial'), ausencias: cnt(g, 'ausente'), sin_control: cnt(g, 'enviado'),
    corresponde: sum(g, r => r.paga),
  })).sort((a, b) => porNombre(a.nombre, b.nombre))

  const dias = groupBy(r => r.fecha).map(g => ({
    fecha: g[0].fecha,
    enviadas: g.length,
    completas: cnt(g, 'completo'), parciales: cnt(g, 'parcial'), ausencias: cnt(g, 'ausente'), sin_control: cnt(g, 'enviado'),
    enviado: sum(g, r => r.tarifa), corresponde: sum(g, r => r.paga),
  })).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0))

  return {
    desde: d1, hasta: d2, parcial_pct: pct,
    areas, personas, dias,
    total: {
      enviadas: x.length,
      completas: cnt(x, 'completo'),
      parciales: cnt(x, 'parcial'),
      ausencias: cnt(x, 'ausente'),
      sin_control: cnt(x, 'enviado'),
      parciales_propias: x.filter(r => r.propio).length,
      observadas: x.filter(r => r.conformidad === 'observado').length,
      sin_conformidad: x.filter(r => r.estado !== 'enviado' && r.conformidad == null).length,
      enviado: sum(x, r => r.tarifa),
      corresponde: sum(x, r => r.paga),
      descuento: sum(x, r => r.tarifa - r.paga, r => r.estado !== 'enviado'),
      sin_control_gs: sum(x, r => r.tarifa, r => r.estado === 'enviado'),
    },
  }
}

function rango(a) {
  const d1 = fecha(a.desde), d2 = fecha(a.hasta)
  if (!d1 || !d2 || d2 < d1) falla('Elegí un período válido (desde / hasta)')
  return [d1, d2]
}

// Jornadas por id con el nombre de la persona y si su día está cerrado.
async function jornadas(db, lista) {
  const { results } = await db.prepare(
    `SELECT j.*, pe.nombre, ${BLOQ('j.fecha')} AS bloq
       FROM bg_jornada j JOIN bg_persona pe ON pe.id = j.persona_id
      WHERE j.id IN (${valores(db, NUM)})`).bind(JSON.stringify(lista)).all()
  return results
}

/* ── Operaciones ──────────────────────────────────────────────────────────── */
const OPS = {
  // ── Lecturas ──
  async inicio(db, ctx) {
    const [t, p, pr] = await db.batch([
      db.prepare('SELECT * FROM bg_turno ORDER BY orden, nombre'),
      db.prepare('SELECT id, nombre, cedula, turno, activo FROM bg_persona'),
      db.prepare('SELECT * FROM bg_periodo ORDER BY desde DESC, id DESC'),
    ])
    return {
      parte: ctx.parte,
      turnos: t.results.map(turnoOut),
      params: { parcial_pct: await parcialPct(db) },
      personas: p.results.map(personaOut).sort((a, b) => porNombre(a.nombre, b.nombre)),
      periodos: pr.results.map(r => {
        let total = null
        try { total = parseJson(r.liquidacion).total ?? null } catch {}
        return { ...periodoOut(r, false), total }
      }),
    }
  },

  async dia(db, ctx, a) {
    const f = fecha(a.fecha)
    if (!f) falla('Falta la fecha')
    const [b, j, e] = await db.batch([
      db.prepare(`SELECT ${BLOQ('?')} AS b`).bind(f),
      db.prepare(
        `SELECT j.*, pe.nombre, pe.cedula, t.orden AS _orden
           FROM bg_jornada j JOIN bg_persona pe ON pe.id = j.persona_id JOIN bg_turno t ON t."key" = j.turno
          WHERE j.fecha = ?`).bind(f),
      db.prepare('SELECT * FROM bg_evento WHERE fecha = ? ORDER BY id DESC LIMIT 100').bind(f),
    ])
    return {
      fecha: f,
      bloqueada: !!b.results[0]?.b,
      jornadas: j.results
        .sort((x, y) => (x._orden - y._orden) || porNombre(x.nombre, y.nombre))
        .map(({ _orden, ...r }) => r),
      eventos: e.results.map(eventoOut),
    }
  },

  async pendientes(db) {
    // Lo que espera acción de cada parte, por día (solo días no cerrados).
    const q = (cond) => db.prepare(
      `SELECT fecha, count(*) AS n FROM bg_jornada j
        WHERE ${cond} AND NOT ${BLOQ('j.fecha')}
        GROUP BY fecha ORDER BY fecha DESC`)
    const [a, b, c, d] = await db.batch([
      q("estado = 'enviado'"),
      q("conformidad = 'observado'"),
      q("estado <> 'enviado' AND conformidad IS NULL"),
      q("conformidad = 'respondido'"),
    ])
    return { sin_control: a.results, observadas: b.results, sin_conformidad: c.results, respondidas: d.results }
  },

  async liquidacion(db, ctx, a) {
    const [d1, d2] = rango(a)
    if (diffDays(d1, d2) > 400) falla('El período no puede pasar de 400 días')
    return liquidacion(db, d1, d2)
  },

  async periodo(db, ctx, a) {
    const id = idNum(a.id)
    const r = id && await db.prepare('SELECT * FROM bg_periodo WHERE id = ?').bind(id).first()
    if (!r) falla('Período inexistente')
    return periodoOut(r, true)
  },

  async eventos(db) {
    const { results } = await db.prepare('SELECT * FROM bg_evento ORDER BY id DESC LIMIT 200').all()
    return results.map(eventoOut)
  },

  // ── Envío del personal (lo carga BG; ALAS puede sumar a alguien que vino sin estar en la lista) ──
  async enviar(db, ctx, a) {
    const f = fecha(a.fecha)
    if (!f) falla('Falta la fecha')
    if (f > addDays(hoyPY(), 14)) falla('Solo se puede cargar hasta 14 días adelante')
    if (await bloqueada(db, f)) falla('Ese día pertenece a un período cerrado')
    const tk = a.turno == null ? '' : String(a.turno)
    const t = await db.prepare('SELECT "key" FROM bg_turno WHERE "key" = ? AND activo = 1').bind(tk).first()
    if (!t) falla('Turno inválido')
    if (!Array.isArray(a.personas) || !a.personas.length) falla('Elegí al menos una persona')
    const pids = [...new Set(a.personas.map(txt))]
    if (pids.length > MAX_IDS) falla(`Se pueden enviar hasta ${MAX_IDS} personas por vez`)
    const lista = JSON.stringify(pids)
    const { results: ok } = await db.prepare(
      `SELECT id, nombre FROM bg_persona WHERE activo = 1 AND id IN (${valores(db, TXT)})`).bind(lista).all()
    if (ok.length !== pids.length) falla('Hay personas inexistentes o dadas de baja')
    const nombres = ok.map(p => p.nombre).sort(porNombre)
    const at = nowIso()
    // Las repetidas (misma persona, turno y día) se saltean sin error.
    // (WHERE true: sin él SQLite confunde el ON CONFLICT con un JOIN … ON.)
    const insertar = `INSERT INTO bg_jornada (fecha, turno, persona_id, enviado_por, enviado_parte, enviado_at)
         SELECT ?, ?, j.value, ?, ?, ? FROM ${jsonEachSql(db)} WHERE true
         ON CONFLICT (fecha, turno, persona_id) DO NOTHING`
    // Filas que agregó ESTE envío (llevan su marca enviado_at/por); reemplaza a changes().
    const nuevas = 'SELECT count(*) FROM bg_jornada WHERE fecha = ? AND turno = ? AND enviado_at = ? AND enviado_por = ? AND enviado_parte = ?'
    const marca = [f, tk, at, ctx.usuario, ctx.parte]
    const res = await db.batch([
      check(db, `NOT ${BLOQ('?')} AND EXISTS (SELECT 1 FROM bg_turno WHERE "key" = ? AND activo = 1)
                 AND (SELECT count(*) FROM bg_persona WHERE activo = 1 AND id IN (${valores(db, TXT)})) = ?`,
        f, tk, lista, pids.length),
      db.prepare(insertar).bind(f, tk, ctx.usuario, ctx.parte, at, lista),
      db.prepare(
        `INSERT INTO bg_evento (at, por, parte, accion, fecha, detalle)
         VALUES (?, ?, ?, 'enviar', ?, ${jsonObj(db, [['turno', T], ['n', `(${nuevas})`], ['nombres', jsonVal(db, '?')]])})`)
        .bind(at, ctx.usuario, ctx.parte, f, tk, ...marca, JSON.stringify(nombres)),
      db.prepare(`${nuevas.replace('count(*)', 'count(*) AS n')}`).bind(...marca),
    ])
    return { agregadas: Number(res[3].results[0]?.n ?? 0) }
  },

  async quitar(db, ctx, a) {
    const id = idNum(a.id)
    const [r] = id ? await jornadas(db, [id]) : []
    if (!r) falla('Jornada inexistente')
    if (r.bloq) falla('Ese día pertenece a un período cerrado')
    if (r.estado !== 'enviado') falla('Ya fue controlada: no se puede quitar')
    if (r.enviado_parte !== ctx.parte) falla('Solo la puede quitar quien la cargó')
    const cond = `id = ? AND estado = 'enviado' AND enviado_parte = ? AND NOT ${BLOQ('fecha')}`
    // Antes: la fila sigue en condiciones; después: ya no está (= changes() = 1).
    await db.batch([
      check(db, `EXISTS (SELECT 1 FROM bg_jornada WHERE ${cond})`, id, ctx.parte),
      db.prepare(`DELETE FROM bg_jornada WHERE ${cond}`).bind(id, ctx.parte),
      check(db, 'NOT EXISTS (SELECT 1 FROM bg_jornada WHERE id = ?)', id),
      evento(db, nowIso(), ctx.usuario, ctx.parte, 'quitar', r.fecha, { turno: r.turno, nombre: r.nombre }),
    ])
    return { ok: true }
  },

  // ── Control (solo ALAS) ──
  async controlar(db, ctx, a) {
    if (ctx.parte !== 'alas') falla('El control lo hace ALAS')
    const est = a.estado
    if (!['completo', 'parcial', 'ausente'].includes(est)) falla('Estado inválido')
    const lista = ids(a.ids)
    if (!lista.length) falla('No hay jornadas para controlar')
    if (est === 'parcial' && (a.salida == null || a.salida === '')) falla('Indicá a qué hora se retiró')
    const hasIng = Object.prototype.hasOwnProperty.call(a, 'ingreso')
    const hasSal = Object.prototype.hasOwnProperty.call(a, 'salida')
    const hasObs = Object.prototype.hasOwnProperty.call(a, 'obs')
    const ing = hasIng ? hora(a.ingreso) : null
    const sal = hasSal ? hora(a.salida) : null
    const obs = hasObs ? trimOrNull(a.obs) : null
    // % a pagar de un parcial (0–100). Igual al general o sin dato → NULL (sigue al general).
    // Distinto del general → hace falta el motivo en la observación.
    const hasPct = est === 'parcial' && Object.prototype.hasOwnProperty.call(a, 'pago_pct')
    let pp = null
    if (hasPct) {
      const n = num(a.pago_pct)
      if (n != null && (!Number.isInteger(n) || n < 0 || n > 100)) falla('El porcentaje a pagar va de 0 a 100')
      pp = n != null && n !== await parcialPct(db) ? n : null
      if (pp != null && (!obs || obs.length < 3)) falla('Escribí en la observación por qué se paga distinto (ej.: permiso de salida)')
    }
    const rows = await jornadas(db, lista)
    if (rows.length !== lista.length) falla('Jornada inexistente')
    if (rows.some(r => r.bloq)) falla('Ese día pertenece a un período cerrado')

    // Nuevos horarios: ausente → sin horarios; si vino el dato, el dato; si no, el actual.
    const NI = est === 'ausente' ? ['NULL'] : hasIng ? ['?', ing] : null
    const NS = est === 'ausente' ? ['NULL'] : hasSal ? ['?', sal] : null
    // Si cambió el estado o los horarios, la conformidad anterior ya no vale y BG vuelve a
    // confirmar. CH compara con los valores ANTERIORES de la fila (SQLite y Postgres los
    // usan en todo el SET).
    const ch = [[distinto(db, 'estado', '?'), est]]
    if (NI) ch.push([distinto(db, 'ingreso', NI[0]), ...NI.slice(1)])
    if (NS) ch.push([distinto(db, 'salida', NS[0]), ...NS.slice(1)])
    // % propio: solo lo tiene un parcial; cambiarlo también pide nueva conformidad.
    const NP = est !== 'parcial' ? ['NULL'] : hasPct ? ['?', pp] : null
    if (NP) ch.push([distinto(db, 'pago_pct', NP[0]), ...NP.slice(1)])
    const CH = `(${ch.map(c => c[0]).join(' OR ')})`
    const chBinds = ch.flatMap(c => c.slice(1))
    const set = [], binds = []
    const asignar = (sql, ...b) => { set.push(sql); binds.push(...b) }
    for (const c of ['conformidad', 'conf_obs', 'conf_por', 'conf_at', 'respuesta', 'resp_por', 'resp_at']) {
      asignar(`${c} = CASE WHEN ${CH} THEN NULL ELSE ${c} END`, ...chBinds)
    }
    asignar('estado = ?', est)
    if (NI) asignar(`ingreso = ${NI[0]}`, ...NI.slice(1))
    if (NS) asignar(`salida = ${NS[0]}`, ...NS.slice(1))
    if (NP) asignar(`pago_pct = ${NP[0]}`, ...NP.slice(1))
    if (hasObs) asignar('obs = ?', obs)
    const at = nowIso()
    asignar('controlado_por = ?', ctx.usuario)
    asignar('controlado_at = ?', at)
    const lj = JSON.stringify(lista)
    await db.batch([
      db.prepare(
        `UPDATE bg_jornada SET
           ${set.join(',\n           ')}
         WHERE id IN (${valores(db, NUM)}) AND NOT ${BLOQ('fecha')}`)
        .bind(...binds, lj),
      marcadas(db, 'bg_jornada', 'controlado_at', 'controlado_por', at, ctx.usuario, lista.length, `id IN (${valores(db, NUM)})`, lj),
      db.prepare(
        `INSERT INTO bg_evento (at, por, parte, accion, fecha, detalle)
         SELECT ?, ?, ?, 'controlar', j.fecha,
                ${jsonObj(db, [['turno', 'j.turno'], ['nombre', 'pe.nombre'], ['estado', T], ['salida', T], ['obs', T], ['pct', 'j.pago_pct']])}
           FROM bg_jornada j JOIN bg_persona pe ON pe.id = j.persona_id
          WHERE j.id IN (${valores(db, NUM)}) ORDER BY j.id`)
        .bind(at, ctx.usuario, ctx.parte, est, txt(a.salida), txt(a.obs), lj),
    ])
    return { controladas: lista.length }
  },

  async responder(db, ctx, a) {
    if (ctx.parte !== 'alas') falla('Responde ALAS')
    const resp = trimOrNull(a.respuesta)
    if (!resp || resp.length < 3) falla('Escribí la respuesta')
    const id = idNum(a.id)
    const [r] = id ? await jornadas(db, [id]) : []
    if (!r) falla('Jornada inexistente')
    if (r.bloq) falla('Ese día pertenece a un período cerrado')
    if (r.conformidad !== 'observado') falla('Esa jornada no tiene una observación pendiente')
    const at = nowIso()
    await db.batch([
      db.prepare(
        `UPDATE bg_jornada SET conformidad = 'respondido', respuesta = ?, resp_por = ?, resp_at = ?
          WHERE id = ? AND conformidad = 'observado' AND NOT ${BLOQ('fecha')}`).bind(resp, ctx.usuario, at, id),
      marcadas(db, 'bg_jornada', 'resp_at', 'resp_por', at, ctx.usuario, 1, "id = ? AND conformidad = 'respondido'", id),
      evento(db, at, ctx.usuario, ctx.parte, 'responder', r.fecha, { turno: r.turno, nombre: r.nombre, respuesta: resp }),
    ])
    return { ok: true }
  },

  // ── Conformidad (solo BG) ──
  async conformidad(db, ctx, a) {
    if (ctx.parte !== 'bg') falla('La conformidad la da BG')
    const v = a.valor
    if (!['conforme', 'observado'].includes(v)) falla('Valor inválido')
    const obs = trimOrNull(a.obs)
    if (v === 'observado' && (!obs || obs.length < 3)) falla('Escribí el motivo de la observación')
    const lista = ids(a.ids)
    if (!lista.length) falla('No hay jornadas')
    const rows = await jornadas(db, lista)
    if (rows.length !== lista.length) falla('Jornada inexistente')
    if (rows.some(r => r.bloq)) falla('Ese día pertenece a un período cerrado')
    if (rows.some(r => r.estado === 'enviado')) falla('Hay jornadas que ALAS todavía no controló')
    const at = nowIso()
    const lj = JSON.stringify(lista)
    await db.batch([
      db.prepare(
        `UPDATE bg_jornada SET conformidad = ?, conf_obs = ?, conf_por = ?, conf_at = ?
          WHERE id IN (${valores(db, NUM)}) AND estado <> 'enviado' AND NOT ${BLOQ('fecha')}`)
        .bind(v, v === 'observado' ? obs : null, ctx.usuario, at, lj),
      marcadas(db, 'bg_jornada', 'conf_at', 'conf_por', at, ctx.usuario, lista.length, `id IN (${valores(db, NUM)})`, lj),
      db.prepare(
        `INSERT INTO bg_evento (at, por, parte, accion, fecha, detalle)
         SELECT ?, ?, ?, ?, j.fecha, ${jsonObj(db, [['turno', 'j.turno'], ['nombre', 'pe.nombre'], ['obs', T]])}
           FROM bg_jornada j JOIN bg_persona pe ON pe.id = j.persona_id
          WHERE j.id IN (${valores(db, NUM)}) ORDER BY j.id`)
        .bind(at, ctx.usuario, ctx.parte, v, obs, lj),
    ])
    return { ok: true, n: lista.length }
  },

  // ── Nómina (las dos partes) ──
  async persona_guardar(db, ctx, a) {
    const ci = (txt(a.cedula) ?? '').replace(/\D/g, '')
    const nombre = (txt(a.nombre) ?? '').trim()
    if (nombre.length < 3) falla('Escribí nombre y apellido')
    if (nombre.length > 120) falla('El nombre es demasiado largo')
    if (ci !== '' && !/^[0-9]{4,12}$/.test(ci)) falla('C.I. inválida')
    const tk = trimOrNull(a.turno)
    if (tk && !(await db.prepare('SELECT 1 AS x FROM bg_turno WHERE "key" = ?').bind(tk).first())) falla('Turno inválido')
    const id = trimOrNull(a.id)
    if (ci && await db.prepare(`SELECT 1 AS x FROM bg_persona WHERE cedula = ? AND ${distinto(db, 'id', '?')}`).bind(ci, id).first()) {
      falla('Ya existe una persona con esa C.I.')
    }
    const at = nowIso()
    const activo = bool(a.activo, null)
    // La fila guardada se lee al final del mismo batch (en lugar de RETURNING *).
    const leer = (pid) => db.prepare('SELECT * FROM bg_persona WHERE id = ?').bind(pid)
    let res
    if (!id) {
      const nid = crypto.randomUUID()
      res = await db.batch([
        db.prepare(
          `INSERT INTO bg_persona (id, nombre, cedula, turno, activo, creado_por, created_at, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(nid, nombre, ci || null, tk, activo === false ? 0 : 1, ctx.usuario, at, ctx.usuario, at),
        evento(db, at, ctx.usuario, ctx.parte, 'persona', null, { nombre, activo: activo !== false, nueva: true }),
        leer(nid),
      ])
    } else {
      if (!(await db.prepare('SELECT 1 AS x FROM bg_persona WHERE id = ?').bind(id).first())) falla('Persona inexistente')
      res = await db.batch([
        db.prepare(
          `UPDATE bg_persona SET nombre = ?, cedula = ?, turno = ?, activo = COALESCE(?, activo), updated_by = ?, updated_at = ?
            WHERE id = ?`)
          .bind(nombre, ci || null, tk, activo == null ? null : activo ? 1 : 0, ctx.usuario, at, id),
        marcadas(db, 'bg_persona', 'updated_at', 'updated_by', at, ctx.usuario, 1, 'id = ?', id),
        db.prepare(
          `INSERT INTO bg_evento (at, por, parte, accion, fecha, detalle)
           SELECT ?, ?, ?, 'persona', NULL,
                  ${jsonObj(db, [['nombre', 'nombre'], ['activo', jsonVal(db, "CASE WHEN activo <> 0 THEN 'true' ELSE 'false' END")], ['nueva', jsonVal(db, "'false'")]])}
             FROM bg_persona WHERE id = ?`).bind(at, ctx.usuario, ctx.parte, id),
        leer(id),
      ])
    }
    return personaOut(res.at(-1).results[0])
  },

  // ── Configuración (solo ALAS) ──
  async turno_guardar(db, ctx, a) {
    if (ctx.parte !== 'alas') falla('La configuración la cambia ALAS')
    const key = txt(a.key) ?? ''
    if (!/^[a-z0-9-]{1,30}$/.test(key)) falla('Código de turno inválido')
    const nombre = (txt(a.nombre) ?? '').trim()
    if (nombre.length < 2) falla('Escribí el nombre del turno')
    if (nombre.length > 40) falla('El nombre del turno es demasiado largo')
    const tarifaN = num(a.tarifa)
    if (tarifaN == null || tarifaN < 0) falla('Tarifa inválida')
    const tarifa = Math.round(tarifaN)
    if (tarifa > 2147483647) falla('Tarifa inválida')
    const ordenN = num(a.orden)
    if (ordenN != null && !Number.isInteger(ordenN)) falla('Dato inválido')
    const orden = ordenN ?? 99
    const activo = bool(a.activo, true)
    const ing = hora(a.ingreso), sal = hora(a.salida)
    const prev = await db.prepare('SELECT tarifa FROM bg_turno WHERE "key" = ?').bind(key).first()
    const res = await db.batch([
      db.prepare(upsertSql(db, 'bg_turno', ['key', 'nombre', 'ingreso', 'salida', 'tarifa', 'orden', 'activo'], ['key']))
        .bind(key, nombre, ing, sal, tarifa, orden, activo ? 1 : 0),
      evento(db, nowIso(), ctx.usuario, ctx.parte, 'turno', null,
        { turno: nombre, tarifa, tarifa_anterior: prev ? Number(prev.tarifa) : null }),
      db.prepare('SELECT * FROM bg_turno WHERE "key" = ?').bind(key),
    ])
    return turnoOut(res[2].results[0])
  },

  async param_guardar(db, ctx, a) {
    if (ctx.parte !== 'alas') falla('La configuración la cambia ALAS')
    let pct = null
    try { pct = num(a.parcial_pct) } catch { pct = null }
    if (pct == null || pct < 0 || pct > 100) falla('Porcentaje inválido')
    await db.batch([
      db.prepare(upsertSql(db, 'bg_param', ['clave', 'valor'], ['clave'])).bind('parcial_pct', JSON.stringify(pct)),
      evento(db, nowIso(), ctx.usuario, ctx.parte, 'parcial_pct', null, { pct }),
    ])
    return { ok: true }
  },

  // ── Períodos ──
  async periodo_cerrar(db, ctx, a) {
    if (ctx.parte !== 'alas') falla('El período lo cierra ALAS')
    const [d1, d2] = rango(a)
    if (diffDays(d1, d2) > 400) falla('El período no puede pasar de 400 días')
    const sup = await db.prepare("SELECT 1 AS x FROM bg_periodo WHERE estado = 'cerrado' AND desde <= ? AND hasta >= ?").bind(d2, d1).first()
    if (sup) falla('Se superpone con un período ya cerrado')
    const c = await db.prepare(
      `SELECT count(*) AS n, sum(CASE WHEN estado = 'enviado' THEN 1 ELSE 0 END) AS sc,
              sum(CASE WHEN conformidad = 'observado' THEN 1 ELSE 0 END) AS obs
         FROM bg_jornada WHERE fecha BETWEEN ? AND ?`).bind(d1, d2).first()
    const n = Number(c?.n || 0), sc = Number(c?.sc || 0), obs = Number(c?.obs || 0)
    if (!n) falla('No hay jornadas en ese período')
    if (sc > 0) falla(`Faltan controlar ${sc} jornada${sc === 1 ? '' : 's'}`)
    if (obs > 0) falla(`Hay ${obs} observación${obs === 1 ? '' : 'es'} de BG sin responder`)
    const leido = nowIso()
    const liq = await liquidacion(db, d1, d2)
    const at = nowIso()
    // El período nuevo se identifica por su rango y su marca (en lugar de last_insert_rowid()):
    // el check garantiza que no hay otro cerrado que se superponga.
    const nuevo = "FROM bg_periodo p WHERE p.estado = 'cerrado' AND p.desde = ? AND p.hasta = ? AND p.cerrado_at = ? AND p.cerrado_por = ?"
    const marca = [d1, d2, at, ctx.usuario]
    // El cierre se graba solo si nada cambió desde que se calculó la liquidación.
    const res = await db.batch([
      check(db,
        `NOT EXISTS (SELECT 1 FROM bg_periodo WHERE estado = 'cerrado' AND desde <= ? AND hasta >= ?)
         AND (SELECT count(*) FROM bg_jornada WHERE fecha BETWEEN ? AND ?) = ?
         AND NOT EXISTS (SELECT 1 FROM bg_jornada WHERE fecha BETWEEN ? AND ?
                          AND (estado = 'enviado' OR conformidad = 'observado' OR controlado_at >= ? OR enviado_at >= ?))`,
        d2, d1, d1, d2, n, d1, d2, leido, leido),
      db.prepare(
        'INSERT INTO bg_periodo (desde, hasta, liquidacion, cerrado_por, cerrado_at) VALUES (?, ?, ?, ?, ?)')
        .bind(d1, d2, JSON.stringify(liq), ctx.usuario, at),
      db.prepare(
        `INSERT INTO bg_evento (at, por, parte, accion, fecha, detalle)
         SELECT ?, ?, ?, 'periodo_cerrar', NULL, ${jsonObj(db, [['id', 'p.id'], ['desde', T], ['hasta', T], ['corresponde', N]])}
         ${nuevo}`)
        .bind(at, ctx.usuario, ctx.parte, d1, d2, liq.total.corresponde, ...marca),
      check(db, `(SELECT count(*) ${nuevo}) = 1`, ...marca),
      db.prepare(`SELECT p.* ${nuevo}`).bind(...marca),
    ])
    return periodoOut(res[4].results[0], false)
  },

  async periodo_aceptar(db, ctx, a) {
    if (ctx.parte !== 'bg') falla('La liquidación la acepta BG')
    const id = idNum(a.id)
    const p = id && await db.prepare("SELECT * FROM bg_periodo WHERE id = ? AND estado = 'cerrado' AND aceptado_at IS NULL").bind(id).first()
    if (!p) falla('Ese período no está pendiente de aceptación')
    const at = nowIso()
    const res = await db.batch([
      db.prepare(
        `UPDATE bg_periodo SET aceptado_por = ?, aceptado_at = ?
          WHERE id = ? AND estado = 'cerrado' AND aceptado_at IS NULL`).bind(ctx.usuario, at, id),
      marcadas(db, 'bg_periodo', 'aceptado_at', 'aceptado_por', at, ctx.usuario, 1, "id = ? AND estado = 'cerrado'", id),
      evento(db, at, ctx.usuario, ctx.parte, 'periodo_aceptar', null, { id, desde: p.desde, hasta: p.hasta }),
      db.prepare('SELECT * FROM bg_periodo WHERE id = ?').bind(id),
    ])
    return periodoOut(res[3].results[0], false)
  },

  async periodo_anular(db, ctx, a) {
    if (ctx.parte !== 'alas') falla('El período lo reabre ALAS')
    const motivo = trimOrNull(a.motivo)
    if (!motivo || motivo.length < 3) falla('Escribí el motivo')
    const id = idNum(a.id)
    const p = id && await db.prepare("SELECT * FROM bg_periodo WHERE id = ? AND estado = 'cerrado'").bind(id).first()
    if (!p) falla('Ese período no está cerrado')
    const at = nowIso()
    const res = await db.batch([
      db.prepare(
        `UPDATE bg_periodo SET estado = 'anulado', anulado_por = ?, anulado_at = ?, anulado_motivo = ?
          WHERE id = ? AND estado = 'cerrado'`).bind(ctx.usuario, at, motivo, id),
      marcadas(db, 'bg_periodo', 'anulado_at', 'anulado_por', at, ctx.usuario, 1, "id = ? AND estado = 'anulado'", id),
      evento(db, at, ctx.usuario, ctx.parte, 'periodo_anular', null, { id, desde: p.desde, hasta: p.hasta, motivo }),
      db.prepare('SELECT * FROM bg_periodo WHERE id = ?').bind(id),
    ])
    return periodoOut(res[3].results[0], false)
  },
}

// Puerta única de Estibadores BG. parte y usuario los pone el servidor (nunca el navegador).
export async function bgApi(db, { parte, usuario }, op, args) {
  if (!PARTES.includes(parte)) falla('Parte inválida')
  const ctx = { parte, usuario: String(usuario ?? '').trim() || 'Usuario' }
  const fn = Object.prototype.hasOwnProperty.call(OPS, op) ? OPS[op] : null
  if (!fn) falla('Operación desconocida: ' + String(op ?? '').slice(0, 40))
  return fn(db, ctx, args || {})
}
