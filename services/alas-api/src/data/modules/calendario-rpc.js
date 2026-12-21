// RPC de la app unificada Incidencias · Acuses · Calendario · Inventario.
// Port de las funciones SECURITY DEFINER de Supabase (apps/inventario/db).
// El actor es SIEMPRE el usuario del token (user.id): se ignoran p_actor,
// p_rol, p_usuario y p_perm que mande el cliente.
//
// Corre sobre D1 (SQLite) y Postgres (ver lib/db/dialect.js). Los triggers de SQLite
// (updated_at de incidents/tareas/inventarios y nro_acuse de acuses) no se portan a
// Postgres: acá se setean explícitamente en cada UPDATE / INSERT.
import { HttpError } from '../../lib/http.js'
import { isPostgres, jsonEachSql, newId, nowIso as now, upsertSql } from '../../lib/db/dialect.js'
import { allowedFor, SCOPES } from '../../lib/scopes.js'

// prefix || número con ceros a la izquierda (printf('%0Nd') de SQLite). lpad de Postgres
// recorta si el número es más largo que el ancho: por eso el GREATEST.
const padSql = (db, prefix, expr, width) => isPostgres(db)
  ? `(${prefix} || lpad((${expr})::text, GREATEST(${width}, length((${expr})::text)), '0'))`
  : `(${prefix} || printf('%0${width}d', ${expr}))`
// Valores (texto) de un array JSON bindeado, como subconsulta: `col IN (${jsonValues(db)})`.
const jsonValues = (db) => `SELECT j.value FROM ${jsonEachSql(db)}`
const actorName = (user) => String(user?.full_name || user?.username || 'Usuario ALAS').trim()
const str = (v) => (v === null || v === undefined ? '' : String(v)).trim()
const orNull = (v) => { const s = str(v); return s ? s : null }
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const bad = (msg, code = '22023') => new HttpError(400, msg, { code })

/* ── Usuarios y permisos ─────────────────────────────────────────── */

// Rol del launcher → rol interno del módulo (mismo criterio que mapSsoRole en
// apps/inventario/src/lib/alasSso.ts). Se calcula acá: el cliente no lo elige.
export function appRole(launcherRole) {
  const r = str(launcherRole).toLowerCase()
  if (r === 'admin' || r === 'administrador') return 'ADMIN'
  if (r === 'calendario') return 'CALENDARIO'
  if (r === 'acuses') return 'ACUSES'
  if (r === 'supervisor' || r === 'jefe_logistica') return 'SUPERVISOR_RECEPCION'
  if (r === 'compras') return 'COMPRAS'
  if (r === 'auditor' || r === 'invitado') return 'AUDITOR'
  return 'OPERADOR_RECEPCION'
}

function upsertUserStmt(db, user) {
  // auth_uid (UNIQUE) = id: el conflicto se resuelve por la PK.
  return db.prepare(
    upsertSql(db, 'users', ['id', 'auth_uid', 'nombre', 'rol', 'activo'], ['id'], ['nombre', 'rol', 'activo']),
  ).bind(String(user.id), String(user.id), actorName(user), appRole(user.role), 1)
}

// Garantiza la fila del actor (id = id del launcher) y devuelve su id.
async function ensureActor(db, user) {
  if (!user?.id) throw new HttpError(401, 'Sesión inválida')
  await upsertUserStmt(db, user).run()
  return String(user.id)
}

async function requirePerm(db, user, perm) {
  const actor = await ensureActor(db, user)
  const ok = await db.prepare(
    `SELECT 1 AS ok FROM users u JOIN role_permissions rp ON rp.role_code = u.rol
      WHERE u.id = ? AND u.activo = 1 AND rp.permission_code = ?`,
  ).bind(actor, perm).first()
  if (!ok) throw new HttpError(403, `Sin permiso (${perm}) para esta acción`, { code: '42501' })
  return actor
}

/* ── Auditoría ───────────────────────────────────────────────────── */

const json = (v) => (v === null || v === undefined ? null : JSON.stringify(v))

function auditStmt(db, { actor, action, incident, oldValue = null, newValue = null, meta = null }) {
  return db.prepare(
    `INSERT INTO audit_logs (audit_id, created_at, user_id, user_nombre, rol, action, module, incident_id, record, old_value, new_value, metadata)
     VALUES (?, ?, ?, (SELECT nombre FROM users WHERE id = ?), (SELECT rol FROM users WHERE id = ?), ?, 'incidents', ?,
             (SELECT incident_number FROM incidents WHERE id = ?), ?, ?, ?)`,
  ).bind(newId(), now(), actor, actor, actor, action, incident, incident, json(oldValue), json(newValue), json(meta))
}

function historyStmt(db, { incident, to, actor, comment }) {
  // from_status se lee dentro de la misma transacción, antes del UPDATE.
  return db.prepare(
    `INSERT INTO incident_status_history (id, incident_id, from_status, to_status, user_id, comment, created_at)
     VALUES (?, ?, (SELECT status FROM incidents WHERE id = ?), ?, ?, ?, ?)`,
  ).bind(newId(), incident, incident, to, actor, orNull(comment), now())
}

async function getIncidentRow(db, id) {
  return db.prepare('SELECT * FROM incidents WHERE id = ?').bind(String(id ?? '')).first()
}

async function requireIncident(db, id) {
  const row = await getIncidentRow(db, id)
  if (!row) throw new HttpError(404, 'Incidencia no encontrada', { code: 'P0002' })
  return row
}

async function requireStatus(db, code) {
  const row = await db.prepare('SELECT code FROM incident_statuses WHERE code = ?').bind(str(code)).first()
  if (!row) throw bad('Estado de incidencia inválido')
  return row.code
}

// Cambio de estado genérico: historial + auditoría + UPDATE en una transacción.
async function changeStatus(db, user, { incident, to, comment, perm, extra = () => [] }) {
  const actor = await requirePerm(db, user, perm)
  const inc = await requireIncident(db, incident)
  const target = await requireStatus(db, to)
  const ts = now()
  await db.batch([
    auditStmt(db, {
      actor, action: 'STATUS_CHANGE', incident: inc.id,
      oldValue: { status: inc.status }, newValue: { status: target }, meta: { comment: orNull(comment) },
    }),
    historyStmt(db, { incident: inc.id, to: target, actor, comment }),
    db.prepare(
      `UPDATE incidents SET status = ?${
        target === 'VERIFICADO' ? ', verified_at = ?' : target === 'EN_RESOLUCION' ? ', resolved_at = COALESCE(resolved_at, ?)' : target === 'TERMINADO' ? ', closed_at = ?' : ''
      }, updated_at = ? WHERE id = ?`,
    ).bind(...(['VERIFICADO', 'EN_RESOLUCION', 'TERMINADO'].includes(target) ? [target, ts] : [target]), ts, inc.id),
    ...extra(actor, inc),
  ])
  return getIncidentRow(db, inc.id)
}

/* ── Incidencias ─────────────────────────────────────────────────── */

const PRIORITIES = new Set(['BAJA', 'NORMAL', 'ALTA', 'CRITICA'])
const MAX_ITEMS = 500

async function createIncident({ db, user, args }) {
  const actor = await requirePerm(db, user, 'incident.create')
  const p = args.p_payload && typeof args.p_payload === 'object' ? args.p_payload : {}
  const reason = str(p.reason)
  if (!reason) throw bad('El motivo es obligatorio')
  const status = str(p.status) || 'PENDIENTE'
  if (status !== 'PENDIENTE' && status !== 'BORRADOR') throw bad('Estado inicial inválido')
  const priority = str(p.priority) || 'NORMAL'
  if (!PRIORITIES.has(priority)) throw bad('Prioridad inválida')
  const description = orNull(p.description)
  if (description && description.length > 2000) throw bad('La descripción supera 2000 caracteres')
  const items = Array.isArray(p.items) ? p.items : []
  if (items.length > MAX_ITEMS) throw bad(`Máximo ${MAX_ITEMS} ítems por incidencia`)
  for (const it of items) {
    if (!str(it?.codigo) || !str(it?.descripcion)) throw bad('Cada ítem necesita código y descripción')
  }
  let emission = now()
  if (str(p.emission_date)) {
    const d = new Date(p.emission_date)
    if (Number.isNaN(d.getTime())) throw bad('Fecha de emisión inválida')
    emission = d.toISOString()
  }

  const id = newId()
  const ts = now()
  const year = new Date().getUTCFullYear()
  const row = {
    id, document_number: orNull(p.document_number), invoice_number: orNull(p.invoice_number),
    supplier_id: orNull(p.supplier_id), warehouse_id: orNull(p.warehouse_id), reason, status, priority,
    description, created_by: actor, emission_date: emission, created_at: ts, updated_at: ts,
  }

  await db.batch([
    // Correlativo por año (dentro de la misma transacción que la incidencia). En Postgres la
    // fila del contador queda bloqueada hasta el COMMIT: dos altas simultáneas se serializan
    // y el SELECT siguiente ve el valor que dejó esta misma transacción. La columna del SET
    // va calificada: sin tabla, Postgres la considera ambigua (tabla / excluded).
    db.prepare(
      `INSERT INTO incident_counters ("year", last_number) VALUES (?, 1)
       ON CONFLICT ("year") DO UPDATE SET last_number = incident_counters.last_number + 1`,
    ).bind(year),
    db.prepare(
      `INSERT INTO incidents (id, incident_number, document_number, invoice_number, supplier_id, warehouse_id,
         reason, status, priority, description, created_by, emission_date, created_at, updated_at)
       VALUES (?, (SELECT ${padSql(db, 'CAST(? AS TEXT)', 'last_number', 6)} FROM incident_counters WHERE "year" = ?),
         ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, `INC-${year}-`, year, row.document_number, row.invoice_number, row.supplier_id, row.warehouse_id,
      reason, status, priority, description, actor, emission, ts, ts),
    ...items.map(it => db.prepare(
      `INSERT INTO incident_items (id, incident_id, product_id, codigo, descripcion, expected_qty, received_qty,
         affected_qty, difference_qty, unit, lot, observation, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(newId(), id, orNull(it.product_id), str(it.codigo), str(it.descripcion), num(it.expected_qty),
      num(it.received_qty), num(it.affected_qty), num(it.difference_qty), str(it.unit) || 'UN',
      orNull(it.lot), orNull(it.observation), ts)),
    db.prepare(
      `INSERT INTO incident_status_history (id, incident_id, from_status, to_status, user_id, comment, created_at)
       VALUES (?, ?, NULL, ?, ?, 'Incidencia creada', ?)`,
    ).bind(newId(), id, status, actor, ts),
    db.prepare(
      `INSERT INTO audit_logs (audit_id, created_at, user_id, user_nombre, rol, action, module, incident_id, record, new_value)
       SELECT ?, ?, u.id, u.nombre, u.rol, 'CREATE', 'incidents', i.id, i.incident_number,
              ${isPostgres(db)
                ? "(jsonb_set((?)::jsonb, '{incident_number}', to_jsonb(i.incident_number)))::text"
                : "json_set(?, '$.incident_number', i.incident_number)"}
         FROM incidents i JOIN users u ON u.id = ? WHERE i.id = ?`,
    ).bind(newId(), ts, JSON.stringify(row), actor, id),
  ])
  return getIncidentRow(db, id)
}

async function anularIncident({ db, user, args }) {
  const actor = await requirePerm(db, user, 'incident.delete')
  const inc = await requireIncident(db, args.p_incident)
  const reason = orNull(args.p_reason)
  const ts = now()
  await db.batch([
    historyStmt(db, { incident: inc.id, to: 'ANULADO', actor, comment: reason }),
    db.prepare(
      `UPDATE incidents SET status = 'ANULADO', deleted_at = ?, deleted_by = ?, delete_reason = ?, updated_at = ? WHERE id = ?`,
    ).bind(ts, actor, reason, ts, inc.id),
    auditStmt(db, { actor, action: 'DELETE', incident: inc.id, newValue: { reason } }),
  ])
  return getIncidentRow(db, inc.id)
}

async function assignIncident({ db, user, args }) {
  const actor = await requirePerm(db, user, 'incident.assign')
  const inc = await requireIncident(db, args.p_incident)
  const assignee = str(args.p_assignee)
  const target = await db.prepare('SELECT id FROM users WHERE id = ?').bind(assignee).first()
  if (!target) throw new HttpError(400, 'El responsable no existe', { code: '23503' })
  const ts = now()
  await db.batch([
    db.prepare('UPDATE incidents SET assigned_to = ?, updated_at = ? WHERE id = ?').bind(assignee, ts, inc.id),
    db.prepare(
      'INSERT INTO incident_assignments (id, incident_id, assigned_by, assigned_to, created_at) VALUES (?, ?, ?, ?, ?)',
    ).bind(newId(), inc.id, actor, assignee, ts),
    auditStmt(db, { actor, action: 'ASSIGN', incident: inc.id, newValue: { assigned_to: assignee } }),
  ])
  return getIncidentRow(db, inc.id)
}

async function addComment({ db, user, args }) {
  const actor = await requirePerm(db, user, 'incident.comment')
  const inc = await requireIncident(db, args.p_incident)
  const body = str(args.p_body)
  if (!body) throw bad('El comentario está vacío')
  if (body.length > 4000) throw bad('El comentario supera 4000 caracteres')
  const id = newId()
  await db.batch([
    db.prepare('INSERT INTO incident_comments (id, incident_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, inc.id, actor, body, now()),
    auditStmt(db, { actor, action: 'COMMENT', incident: inc.id, newValue: { body } }),
  ])
  return db.prepare('SELECT * FROM incident_comments WHERE id = ?').bind(id).first()
}

// Solo URLs de archivos de este módulo (…/files/<clave>/evidencias/<ruta>).
const EVIDENCE_URL = /^https?:\/\/[^/]+\/files\/(?:inventario|calendario)\/evidencias\/([^?#]+)$/

async function addEvidence({ db, user, args }) {
  const actor = await requirePerm(db, user, 'evidence.upload')
  const inc = await requireIncident(db, args.p_incident)
  const fileUrl = str(args.p_file_url)
  if (!EVIDENCE_URL.test(fileUrl)) throw bad('URL de evidencia inválida')
  const fileType = str(args.p_file_type).toLowerCase() || 'application/octet-stream'
  if (fileType.length > 120) throw bad('Tipo de archivo inválido')
  const id = newId()
  await db.batch([
    db.prepare(
      'INSERT INTO incident_evidences (id, incident_id, file_url, file_type, uploaded_by, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).bind(id, inc.id, fileUrl, fileType, actor, orNull(args.p_comment), now()),
    auditStmt(db, { actor, action: 'UPLOAD', incident: inc.id, newValue: { file_url: fileUrl, file_type: fileType } }),
  ])
  return db.prepare('SELECT * FROM incident_evidences WHERE id = ?').bind(id).first()
}

async function deleteEvidence({ db, env, user, args }) {
  const actor = await requirePerm(db, user, 'evidence.delete')
  const ev = await db.prepare('SELECT * FROM incident_evidences WHERE id = ?').bind(str(args.p_evidence)).first()
  if (!ev) return null
  await db.batch([
    auditStmt(db, { actor, action: 'DELETE', incident: ev.incident_id, oldValue: ev }),
    db.prepare('DELETE FROM incident_evidences WHERE id = ?').bind(ev.id),
  ])
  // Borra también el archivo (KV "calendario/evidencias/<ruta>"); el cliente lo intenta igual.
  const m = String(ev.file_url || '').match(EVIDENCE_URL)
  if (m && env?.FILES) {
    try {
      const path = m[1].split('/').map(decodeURIComponent).join('/')
      if (!path.includes('..')) await env.FILES.delete(`calendario/evidencias/${path}`)
    } catch (e) {
      console.error('[calendario] delete_evidence archivo', e?.message || e)
    }
  }
  return null
}

/* ── Acuses ──────────────────────────────────────────────────────── */

function normEstadoAcuse(v) {
  const n = str(v).toLowerCase()
  if (n === 'entregado') return 'Entregado'
  if (n === 'en reparto' || n === 'en transito' || n === 'en tránsito') return 'En Reparto'
  if (n === 'anulado') return 'Anulado'
  return 'Pendiente'
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
function dateArg(v, label, required) {
  const s = str(v).slice(0, 10)
  if (!s) { if (required) throw bad(`La ${label} es obligatoria.`); return null }
  if (!DATE.test(s) || Number.isNaN(new Date(s + 'T00:00:00Z').getTime())) throw bad(`La ${label} no es válida.`)
  return s
}

const MAX_DETALLES = 500

async function guardarAcuseAtomico({ db, user, args }) {
  const usuario = actorName(user)
  const codCliente = str(args.p_cod_cliente)
  if (!codCliente) throw bad('El cliente es obligatorio.')
  const fechaEmision = dateArg(args.p_fecha_emision, 'fecha de emisión', true)
  const fechaEntrega = dateArg(args.p_fecha_entrega, 'fecha de entrega', false)
  const detalles = args.p_detalles
  if (!Array.isArray(detalles) || !detalles.length) throw bad('El acuse debe incluir al menos una mercadería.')
  if (detalles.length > MAX_DETALLES) throw bad(`Máximo ${MAX_DETALLES} mercaderías por acuse.`)

  const cliente = await db.prepare('SELECT * FROM clientes WHERE cod_cliente = ?').bind(codCliente).first()
  if (!cliente) throw new HttpError(400, `El cliente ${codCliente} no existe en el catálogo.`, { code: '23503' })

  let rep = null
  if (args.p_repartidor_id !== null && args.p_repartidor_id !== undefined && args.p_repartidor_id !== '') {
    const repId = Number(args.p_repartidor_id)
    rep = Number.isSafeInteger(repId)
      ? await db.prepare('SELECT * FROM repartidores WHERE id = ? AND activo = 1').bind(repId).first()
      : null
    if (!rep) throw new HttpError(400, 'El repartidor seleccionado no existe o está inactivo.', { code: '23503' })
  }

  // Detalle: código existente y cantidad > 0.
  const lines = detalles.map((d) => {
    const codigo = str(d?.cod_mercaderia)
    if (!codigo) throw bad('Hay una mercadería sin código.')
    const raw = str(d?.cantidad)
    const cantidad = Number(raw)
    if (raw === '' || !Number.isFinite(cantidad)) throw bad(`La cantidad de la mercadería ${codigo} no es válida.`)
    if (cantidad <= 0) throw bad(`La cantidad de la mercadería ${codigo} debe ser mayor que cero.`)
    return { codigo, cantidad, um: orNull(d?.um), nota: orNull(d?.nota) }
  })
  const codes = [...new Set(lines.map(l => l.codigo))]
  const { results: found } = await db.prepare(
    `SELECT material FROM articulos WHERE material IN (${jsonValues(db)})`,
  ).bind(JSON.stringify(codes)).all()
  const known = new Set(found.map(r => r.material))
  const missing = codes.find(c => !known.has(c))
  if (missing) throw new HttpError(400, `La mercadería ${missing} no existe en el catálogo.`, { code: '23503' })

  const estado = normEstadoAcuse(args.p_estado)
  const observacion = orNull(args.p_observacion)
  const editId = args.p_acuse_id === null || args.p_acuse_id === undefined || args.p_acuse_id === '' ? null : Number(args.p_acuse_id)
  if (editId !== null && !Number.isInteger(editId)) throw bad('Acuse inválido.')

  // Acuse nuevo: se inserta con un nro_acuse provisorio y único; dentro del mismo batch
  // las demás filas encuentran su id por ese nro, y al final se le pone el definitivo
  // AC-0001 (lo que hacía el trigger de SQLite; en Postgres no está). El provisorio no se
  // ve desde afuera: el batch es una sola transacción en los dos motores.
  const tmpNro = editId === null ? `TMP-${newId()}` : null
  const acuseIdSql = editId === null ? '(SELECT id FROM acuses WHERE nro_acuse = ?)' : '?'
  const acuseIdArgs = editId === null ? [tmpNro] : [editId]
  const detalleStmts = lines.map(l => db.prepare(
    `INSERT INTO acuse_detalle (acuse_id, cod_mercaderia, descripcion, cantidad, um, nota)
     SELECT ${acuseIdSql}, a.material, a.descripcion, CAST(? AS DOUBLE PRECISION), COALESCE(CAST(? AS TEXT), a.um), CAST(? AS TEXT)
       FROM articulos a WHERE a.material = ?`,
  ).bind(...acuseIdArgs, l.cantidad, l.um, l.nota, l.codigo))

  const snap = [cliente.cod_cliente, cliente.nombre, cliente.ruc, cliente.direccion, cliente.ciudad, cliente.telefono, cliente.zona]
  let id
  if (editId === null) {
    const res = await db.batch([
      db.prepare(
        `INSERT INTO acuses (nro_acuse, cod_cliente, cliente_nombre, cliente_ruc, cliente_direccion, cliente_ciudad, cliente_telefono, zona,
           estado, fecha_emision, fecha_entrega, repartidor_id, repartidor_nombre, repartidor_codigo, observacion, usuario, activo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      ).bind(tmpNro, ...snap, estado, fechaEmision, fechaEntrega, rep?.id ?? null, rep?.nombre ?? null, rep?.codigo ?? null, observacion, usuario),
      ...detalleStmts,
      db.prepare(
        `INSERT INTO acuse_historial (acuse_id, estado, usuario, observacion) VALUES (${acuseIdSql}, ?, ?, 'Creación del acuse')`,
      ).bind(tmpNro, estado, usuario),
      db.prepare(
        `INSERT INTO acuse_log (acuse_id, accion, usuario, observacion) VALUES (${acuseIdSql}, 'CREAR', ?, 'Acuse creado desde módulo web')`,
      ).bind(tmpNro, usuario),
      db.prepare(`SELECT id FROM acuses WHERE nro_acuse = ?`).bind(tmpNro),
      db.prepare(`UPDATE acuses SET nro_acuse = ${padSql(db, "'AC-'", 'id', 4)} WHERE nro_acuse = ?`).bind(tmpNro),
    ])
    id = res.at(-2)?.results?.[0]?.id ?? res[0]?.meta?.last_row_id
  } else {
    if (!Number.isInteger(editId)) throw bad('Acuse inválido.')
    const cur = await db.prepare('SELECT * FROM acuses WHERE id = ? AND activo = 1').bind(editId).first()
    if (!cur) throw new HttpError(404, `El acuse ${editId} no existe o está anulado.`, { code: 'P0002' })
    if (cur.estado === 'Entregado') throw bad('Un acuse entregado no puede editarse.')
    const stmts = [
      db.prepare(
        `UPDATE acuses SET cod_cliente = ?, cliente_nombre = ?, cliente_ruc = ?, cliente_direccion = ?, cliente_ciudad = ?,
           cliente_telefono = ?, zona = ?, estado = ?, fecha_emision = ?, fecha_entrega = ?, repartidor_id = ?,
           repartidor_nombre = ?, repartidor_codigo = ?, observacion = ?
         WHERE id = ?`,
      ).bind(...snap, estado, fechaEmision, fechaEntrega, rep?.id ?? null, rep?.nombre ?? null, rep?.codigo ?? null, observacion, editId),
      db.prepare('DELETE FROM acuse_detalle WHERE acuse_id = ?').bind(editId),
      ...detalleStmts,
    ]
    if (cur.estado !== estado) {
      stmts.push(db.prepare(
        `INSERT INTO acuse_historial (acuse_id, estado, usuario, observacion) VALUES (?, ?, ?, 'Cambio de estado desde edición')`,
      ).bind(editId, estado, usuario))
    }
    stmts.push(db.prepare(
      `INSERT INTO acuse_log (acuse_id, accion, usuario, observacion) VALUES (?, 'EDITAR', ?, 'Acuse actualizado desde módulo web')`,
    ).bind(editId, usuario))
    await db.batch(stmts)
    id = editId
  }
  const saved = await db.prepare('SELECT id, nro_acuse FROM acuses WHERE id = ?').bind(id).first()
  if (!saved) throw new HttpError(500, 'No se pudo leer el acuse guardado')
  // Igual que la función de Postgres (returns table): una lista de una fila.
  return [{ id: saved.id, nro_acuse: saved.nro_acuse }]
}

async function crearClienteAcuse({ db, args }) {
  const codigo = str(args.p_cod_cliente).toUpperCase()
  if (!codigo) throw bad('El código del cliente es obligatorio.')
  const nombre = str(args.p_nombre)
  if (!nombre) throw bad('El nombre del cliente es obligatorio.')
  const dup = await db.prepare('SELECT 1 AS x FROM clientes WHERE lower(cod_cliente) = lower(?)').bind(codigo).first()
  if (dup) throw new HttpError(409, `Ya existe un cliente con el código ${codigo}.`, { code: '23505' })
  await db.prepare(
    'INSERT INTO clientes (cod_cliente, nombre, ruc, direccion, ciudad, zona, telefono) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).bind(codigo, nombre, orNull(args.p_ruc), orNull(args.p_direccion), orNull(args.p_ciudad), orNull(args.p_zona), orNull(args.p_telefono)).run()
  const row = await db.prepare(
    'SELECT cod_cliente, nombre, ruc, direccion, ciudad, zona, telefono FROM clientes WHERE cod_cliente = ?',
  ).bind(codigo).first()
  return row ? [row] : []
}

async function crearArticuloAcuse({ db, args }) {
  const material = str(args.p_material).toUpperCase()
  if (!material) throw bad('El código de la mercadería es obligatorio.')
  const descripcion = str(args.p_descripcion)
  if (!descripcion) throw bad('La descripción de la mercadería es obligatoria.')
  const dup = await db.prepare('SELECT 1 AS x FROM articulos WHERE lower(material) = lower(?)').bind(material).first()
  if (dup) throw new HttpError(409, `Ya existe una mercadería con el código ${material}.`, { code: '23505' })
  await db.prepare("INSERT INTO articulos (material, descripcion, um, status) VALUES (?, ?, ?, 'Activo')")
    .bind(material, descripcion, str(args.p_um).toUpperCase() || 'UN').run()
  const row = await db.prepare('SELECT material, descripcion, um, status FROM articulos WHERE material = ?').bind(material).first()
  return row ? [row] : []
}

/* ── Calendario de tareas ────────────────────────────────────────── */

async function reorderTareas({ db, env, access, args, bump }) {
  const ids = args.p_ids
  const ordenes = args.p_ordenes
  if (!Array.isArray(ids) || !Array.isArray(ordenes)) throw new HttpError(400, 'reorder_tareas: parámetros nulos', { code: '22004' })
  if (ids.length !== ordenes.length) throw bad('reorder_tareas: los arrays deben tener el mismo largo')
  if (ids.length > 1000) throw bad('reorder_tareas: demasiadas tareas')
  if (!ids.length) return null
  const allowed = await allowedFor(env, access, 'calendario-almacenes')
  const ts = now()
  const stmts = ids.map((id, i) => {
    const tid = Number(id), ord = Number(ordenes[i])
    if (!Number.isInteger(tid) || !Number.isInteger(ord)) throw bad('reorder_tareas: valores inválidos')
    // updated_at explícito: el trigger que lo tocaba solo existe en SQLite.
    // Con almacenes restringidos solo reordena tareas de esos almacenes.
    if (allowed) return db.prepare(`UPDATE tareas SET orden = ?, updated_at = ? WHERE id = ? AND deposito IN (${allowed.map(() => '?').join(', ')})`).bind(ord, ts, tid, ...allowed)
    return db.prepare('UPDATE tareas SET orden = ?, updated_at = ? WHERE id = ?').bind(ord, ts, tid)
  })
  await db.batch(stmts)
  await bump('tareas')
  return null
}

/* ── Registro ────────────────────────────────────────────────────── */

export const rpc = {
  // El rol interno sale del rol del launcher (no de p_rol): se ignoran los argumentos.
  ensure_user: async ({ db, user }) => {
    const id = await ensureActor(db, user)
    return db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first()
  },
  create_incident: createIncident,
  incident_change_status: ({ db, user, args }) =>
    changeStatus(db, user, { incident: args.p_incident, to: args.p_to, comment: args.p_comment, perm: 'incident.update' }),
  verify_incident: ({ db, user, args }) =>
    changeStatus(db, user, {
      incident: args.p_incident, to: 'VERIFICADO', comment: args.p_comment, perm: 'incident.verify',
      extra: (actor, inc) => [auditStmt(db, {
        actor, action: 'VERIFY', incident: inc.id, newValue: { result: orNull(args.p_result), comment: orNull(args.p_comment) },
      })],
    }),
  resolve_incident: ({ db, user, args }) =>
    changeStatus(db, user, {
      incident: args.p_incident, to: 'EN_RESOLUCION', comment: args.p_observation, perm: 'incident.resolve',
      extra: (actor, inc) => {
        const type = str(args.p_type)
        if (!type) throw bad('El tipo de resolución es obligatorio')
        return [db.prepare(
          'INSERT INTO incident_resolutions (id, incident_id, resolution_type, observation, responsible, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        ).bind(newId(), inc.id, type, orNull(args.p_observation), actor, now())]
      },
    }),
  close_incident: ({ db, user, args }) =>
    changeStatus(db, user, { incident: args.p_incident, to: 'TERMINADO', comment: args.p_comment, perm: 'incident.close' }),
  reopen_incident: ({ db, user, args }) =>
    changeStatus(db, user, { incident: args.p_incident, to: 'PENDIENTE', comment: args.p_comment, perm: 'incident.reopen' }),
  anular_incident: anularIncident,
  assign_incident: assignIncident,
  add_comment: addComment,
  add_evidence: addEvidence,
  delete_evidence: deleteEvidence,
  reorder_tareas: reorderTareas,
  // Almacenes del Calendario de tareas que puede usar el usuario (los fija el panel admin).
  mis_almacenes: async ({ env, access }) => {
    const todos = SCOPES['calendario-almacenes'].values
    const allowed = await allowedFor(env, access, 'calendario-almacenes')
    return { todos, permitidos: allowed || todos, restringido: !!allowed }
  },
  guardar_acuse_atomico: guardarAcuseAtomico,
  crear_cliente_acuse: crearClienteAcuse,
  crear_articulo_acuse: crearArticuloAcuse,
}
