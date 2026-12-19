// Monitoreo de pedidos · API propia del módulo dentro de alas-api.
// Portado de apps/monitoreo-pedidos/worker (misma lógica y mismas rutas /api/*).
// La sesión y el permiso los valida alas-api antes de llegar acá; la base es DB_MP.
// Corre sobre D1 o Postgres (ver ../lib/db/dialect.js): fechas en JS, upserts con upsertSql.
//
// v2: además de ped, el modelo trae cont/fac/fEt (cantidad contabilizada, factura y fecha de etapa), blk (pedidos
// pendientes de autorizar: bloqueo crédito/descuento y motivo de rechazo) y oldEnt (entregas ya
// entregadas hace más de 7 días, solo para el escáner; se guardan decodificadas y se leen de a
// una con GET /api/entregas/:numero). Para no pasar el límite de 4,5 MB de Vercel, la carga va
// por partes (begin → part… → commit) y la lectura paginada (?paged=1 + /api/model/rows).
import { isPostgres, nowIso, upsertSql } from '../lib/db/dialect.js';

const IMPORT_CHUNK_SIZE = 1000;
// Postgres: filas por INSERT masivo (jsonb_populate_recordset) al importar el Excel.
// Fila a fila serían hasta 100.000 idas y vueltas a la base.
const PG_BULK_ROWS = 2000;
const GROUPS = ['ferreteria', 'hierros', 'otros'];
const TARGET_GROUPS = ['ferreteria', 'hierros', 'total'];

const MAX_ROWS = 100000;            // filas de ped y de blk por carga
const MAX_OLD_ENT = 200000;         // entregas viejas por carga
const MAX_OLD_ENT_ITEMS = 500;      // ítems por entrega vieja
const MAX_PART_ROWS = 20000;        // filas de ped/blk por parte
const MAX_PART_BYTES = 4 * 1024 * 1024;  // el cliente parte en ≤ 3,5 MB (Vercel corta en 4,5 MB)
const MAX_WHOLE_BYTES = 20 * 1024 * 1024; // POST /api/imports (modelo entero, compatibilidad)
const PAGE_SIZE = 8000;
const STAGING_TTL_MS = 2 * 60 * 60 * 1000;
// Las filas blk comparten la PK (import_id, source_row) con ped: van a partir de acá.
const BLK_ROW_BASE = 1000000;
const SETS = ['ped', 'blk'];
const PED_FIELDS = ['doc', 'ent', 'et', 'pend', 'fF', 'hF', 'cli', 'alm', 'fC', 'hC', 'clase', 'ce', 'mat', 'cant', 'tot', 'vend', 'vint', 'zona', 'peso', 'ft', 'rep'];
const DICT_KEYS = ['cli', 'alm', 'clase', 'mat', 'vend', 'vint', 'zona', 'rep', 'mr'];
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
});

class ImportError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

function readResult(result) {
  return result?.results || [];
}

async function runBatches(db, statements) {
  for (let offset = 0; offset < statements.length; offset += IMPORT_CHUNK_SIZE) {
    await db.batch(statements.slice(offset, offset + IMPORT_CHUNK_SIZE));
  }
}

const isObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value);

// Columnas INTEGER: entero (redondeado) o 0. Postgres rechaza '' y decimales en una
// columna entera (los segundos que vienen del Excel pueden traer 36000.0000001).
function int(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? Math.round(n) : 0;
}
// Día/segundos opcionales: '' o basura → null; si no, entero.
function intOrNull(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}
// Columnas REAL: número o 0 (nunca NaN).
function real(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}
// REAL opcional (cantidad contabilizada): null si no hay.
function realOrNull(value) {
  if (value == null || value === '' || typeof value === 'object') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
const text = (value) => (value == null || typeof value === 'object' ? '' : String(value));

// Texto de un índice de diccionario ('' si no existe).
function dictText(dicts, key, index) {
  const list = dicts?.[key];
  if (!Array.isArray(list)) return '';
  const value = list[index];
  return value == null || typeof value === 'object' ? '' : String(value);
}

// Columnas de cada tabla de la importación (mismo orden que los valores de *Rows).
const IMPORT_COLUMNS = {
  mp_pedido_items: ['import_id', 'source_row', 'pedido', 'entrega', 'etapa', 'pendiente', 'fecha_factura_dia',
    'hora_factura_seg', 'cliente_codigo', 'almacen', 'fecha_creacion_dia', 'hora_creacion_seg',
    'clase_documento', 'condicion_expedicion', 'material', 'cantidad', 'importe_pyg',
    'vendedor_externo', 'vendedor_interno', 'zona', 'peso', 'fecha_transporte_dia', 'repartidor',
    'cantidad_contabilizada', 'factura', 'conjunto', 'bloqueo', 'motivo_rechazo', 'fecha_etapa_dia'],
  mp_clientes_snapshot: ['import_id', 'codigo', 'nombre', 'ciudad', 'departamento', 'vendedor_asignado'],
  mp_materiales_snapshot: ['import_id', 'codigo', 'descripcion'],
  mp_facturacion_diaria: ['import_id', 'dia', 'grupo_almacen', 'clase_factura', 'importe_pyg', 'cantidad_docs'],
  mp_ventas_diarias: ['import_id', 'dia', 'grupo_almacen', 'importe_pyg'],
  mp_metas_mensuales: ['import_id', 'anio', 'mes', 'grupo_almacen', 'importe_pyg'],
  mp_entregas_historicas: ['import_id', 'entrega', 'pedido', 'cliente_codigo', 'vendedor_externo', 'almacen',
    'clase_documento', 'condicion_expedicion', 'fecha_factura_dia', 'hora_factura_seg', 'fecha_transporte_dia',
    'repartidor', 'fecha_creacion_dia', 'hora_creacion_seg', 'factura'],
  mp_entregas_historicas_items: ['import_id', 'entrega', 'linea', 'material', 'cantidad', 'cantidad_contabilizada',
    'importe_pyg', 'peso'],
};
// Tablas hijas de mp_importaciones, en orden de borrado (hijas de hijas primero).
const CHILD_TABLES = ['mp_entregas_historicas_items', 'mp_entregas_historicas', 'mp_pedido_items',
  'mp_clientes_snapshot', 'mp_materiales_snapshot', 'mp_facturacion_diaria', 'mp_ventas_diarias', 'mp_metas_mensuales'];

const emptyTables = () => Object.fromEntries(Object.keys(IMPORT_COLUMNS).map((table) => [table, []]));

// Filas de mp_pedido_items de un conjunto (ped | blk) en columnas, desde la fila `offset`.
function itemRows(cols, dicts, importId, set, offset = 0) {
  const rows = [];
  const base = (set === 'blk' ? BLK_ROW_BASE : 0) + offset;
  const d = (key, i) => dictText(dicts, key, cols[key][i]);
  for (let i = 0; i < cols.doc.length; i++) {
    rows.push([
      importId, base + i + 1, String(cols.doc[i] || ''), String(cols.ent[i] || ''), int(cols.et[i]),
      int(cols.pend[i]) ? 1 : 0, intOrNull(cols.fF[i]), intOrNull(cols.hF[i]),
      d('cli', i), d('alm', i), intOrNull(cols.fC[i]), intOrNull(cols.hC[i]), d('clase', i),
      String(cols.ce[i] || ''), d('mat', i), real(cols.cant[i]), int(cols.tot[i]), d('vend', i),
      d('vint', i), d('zona', i), real(cols.peso[i]), intOrNull(cols.ft[i]), d('rep', i),
      realOrNull(cols.cont?.[i]), text(cols.fac?.[i]), set,
      set === 'blk' ? Math.min(3, Math.max(0, int(cols.bl[i]))) : 0,
      set === 'blk' ? d('mr', i) : '',
      intOrNull(cols.fEt?.[i]),
    ]);
  }
  return rows;
}

// Tablas de la parte "base" (fbl, hist, metas, cli, matDesc).
function baseRows(part, importId, out = emptyTables()) {
  for (const [code, data] of Object.entries(isObject(part.cli) ? part.cli : {})) {
    out.mp_clientes_snapshot.push([importId, code, text(data?.[0]), text(data?.[1]), text(data?.[2]), text(data?.[3])]);
  }
  for (const [code, description] of Object.entries(isObject(part.matDesc) ? part.matDesc : {})) {
    out.mp_materiales_snapshot.push([importId, code, text(description)]);
  }
  for (const row of Array.isArray(part.fbl) ? part.fbl : []) {
    const group = Array.isArray(row) ? GROUPS[Number(row[1])] : null;
    if (!group) continue;
    out.mp_facturacion_diaria.push([importId, int(row[0]), group, text(row[2]), int(row[3]), int(row[4])]);
  }
  for (const [day, values] of Object.entries(isObject(part.hist) ? part.hist : {})) {
    for (let group = 0; group < GROUPS.length; group++) {
      if (!values?.[group]) continue;
      out.mp_ventas_diarias.push([importId, int(day), GROUPS[group], int(values[group])]);
    }
  }
  for (const [year, months] of Object.entries(isObject(part.metas) ? part.metas : {})) {
    for (let month = 0; month < 12; month++) {
      const values = months?.[month];
      if (!values) continue;
      for (let group = 0; group < TARGET_GROUPS.length; group++) {
        out.mp_metas_mensuales.push([importId, int(year), month + 1, TARGET_GROUPS[group], int(values[group])]);
      }
    }
  }
  return out;
}

// Número de entrega como lo guarda el parser (texto sin espacios).
const entregaKey = (value) => text(value).trim();

// Entregas viejas: tupla del parser (new_script3.js), decodificada con los diccionarios.
// [pedido, cli, vend, alm, clase, ce, fF, hF, ft, rep, fC, fac, items, hC?]
// items: [[mat, cant, cont|null, importe, peso], …]
function oldEntRows(entries, dicts, importId, out = emptyTables()) {
  for (const [numero, t] of entries) {
    const entrega = entregaKey(numero);
    out.mp_entregas_historicas.push([
      importId, entrega, text(t[0]).trim(), dictText(dicts, 'cli', t[1]), dictText(dicts, 'vend', t[2]),
      dictText(dicts, 'alm', t[3]), dictText(dicts, 'clase', t[4]), text(t[5]), intOrNull(t[6]), intOrNull(t[7]),
      intOrNull(t[8]), dictText(dicts, 'rep', t[9]), intOrNull(t[10]), intOrNull(t[13]), text(t[11]),
    ]);
    t[12].forEach((item, k) => {
      out.mp_entregas_historicas_items.push([importId, entrega, k + 1, dictText(dicts, 'mat', item?.[0]),
        real(item?.[1]), realOrNull(item?.[2]), int(item?.[3]), real(item?.[4])]);
    });
  }
  return out;
}

// Filas (arrays de valores) de cada tabla para el modelo entero (POST /api/imports).
function modelRows(model, importId) {
  const out = baseRows(model, importId);
  out.mp_pedido_items.push(...itemRows(model.ped, model.dicts, importId, 'ped'));
  if (model.blk) out.mp_pedido_items.push(...itemRows(model.blk, model.dicts, importId, 'blk'));
  if (model.oldEnt) oldEntRows(Object.entries(model.oldEnt), model.dicts, importId, out);
  return out;
}

// Sentencias de la importación. D1: un INSERT por fila (máx. 100 parámetros por sentencia).
// Postgres: un INSERT por bloque de filas, leídas de un JSON con el tipo de fila de la tabla.
// ignoreConflicts: reenviar la misma parte no duplica ni falla (ON CONFLICT DO NOTHING).
function importStatements(db, tables, { ignoreConflicts = false } = {}) {
  const statements = [];
  const tail = ignoreConflicts ? ' ON CONFLICT DO NOTHING' : '';
  for (const [table, rows] of Object.entries(tables)) {
    if (!rows.length) continue;
    const cols = IMPORT_COLUMNS[table];
    const list = cols.join(', ');
    if (isPostgres(db)) {
      const sql = `INSERT INTO ${table} (${list}) SELECT ${list} FROM jsonb_populate_recordset(CAST(NULL AS ${table}), CAST(? AS jsonb))${tail}`;
      for (let i = 0; i < rows.length; i += PG_BULK_ROWS) {
        const chunk = rows.slice(i, i + PG_BULK_ROWS).map((r) => Object.fromEntries(cols.map((c, k) => [c, r[k]])));
        statements.push(db.prepare(sql).bind(JSON.stringify(chunk)));
      }
    } else {
      const sql = `INSERT INTO ${table} (${list}) VALUES (${cols.map(() => '?').join(', ')})${tail}`;
      for (const r of rows) statements.push(db.prepare(sql).bind(...r));
    }
  }
  return statements;
}

// ── Validación ─────────────────────────────────────────────────────────────

// Columnas de ped / blk: todas arrays del mismo largo; cont/fac opcionales (modelos viejos).
function colsError(cols, set, maxRows) {
  if (!isObject(cols) || !Array.isArray(cols.doc) || cols.doc.length > maxRows) return 'La cantidad de filas del Excel no es válida.';
  const n = cols.doc.length;
  const required = set === 'blk' ? [...PED_FIELDS, 'bl', 'mr'] : PED_FIELDS;
  if (required.some((field) => !Array.isArray(cols[field]) || cols[field].length !== n)) return 'Las columnas del Excel no tienen la misma cantidad de filas.';
  if (['cont', 'fac', 'fEt'].some((field) => cols[field] != null && (!Array.isArray(cols[field]) || cols[field].length !== n))) return 'Las columnas del Excel no tienen la misma cantidad de filas.';
  return null;
}

function dictsError(dicts) {
  if (!isObject(dicts)) return 'Faltan los catálogos del modelo.';
  for (const key of DICT_KEYS) {
    if (dicts[key] != null && (!Array.isArray(dicts[key]) || dicts[key].length > 500000)) return 'Los catálogos del modelo no tienen un formato válido.';
  }
  return null;
}

// Entregas viejas: [[entrega, tupla], …] sin repetidas.
function oldEntError(entries, max) {
  if (!Array.isArray(entries) || entries.length > max) return 'La cantidad de entregas no es válida.';
  const seen = new Set();
  for (const entry of entries) {
    if (!Array.isArray(entry) || entry.length !== 2) return 'Las entregas no tienen un formato válido.';
    const [numero, tuple] = entry;
    const key = entregaKey(numero);
    if (!key || key.length > 64 || typeof numero === 'object') return 'Hay entregas con un número inválido.';
    if (seen.has(key)) return 'Hay entregas repetidas.';
    seen.add(key);
    if (!Array.isArray(tuple) || tuple.length < 13 || !Array.isArray(tuple[12]) || tuple[12].length > MAX_OLD_ENT_ITEMS) return 'Las entregas no tienen un formato válido.';
    if (tuple[12].some((item) => !Array.isArray(item))) return 'Los ítems de las entregas no tienen un formato válido.';
  }
  return null;
}

function validateModel(model) {
  if (!isObject(model) || Number(model.v) !== 1 || !Number.isInteger(Number(model.reportDay))) return 'El modelo del Excel no tiene un formato válido.';
  const pedError = colsError(model.ped, 'ped', MAX_ROWS);
  if (pedError) return pedError;
  if (model.blk != null) {
    const blkError = colsError(model.blk, 'blk', MAX_ROWS);
    if (blkError) return blkError;
  }
  const dictError = dictsError(model.dicts);
  if (dictError) return dictError;
  if (model.oldEnt != null) {
    if (!isObject(model.oldEnt)) return 'Las entregas no tienen un formato válido.';
    const entError = oldEntError(Object.entries(model.oldEnt), MAX_OLD_ENT);
    if (entError) return entError;
  }
  return null;
}

// Lee el cuerpo JSON con tope de tamaño (Content-Length puede faltar: se mide lo leído).
async function readJsonBody(request, maxBytes) {
  const declared = Number(request.headers.get('Content-Length') || 0);
  const tooBig = () => new ImportError(`El cuerpo de la solicitud supera el tamaño permitido (${Math.round(maxBytes / 1048576)} MB).`, 413);
  if (declared > maxBytes) throw tooBig();
  let buffer;
  try { buffer = await request.arrayBuffer(); } catch { throw new ImportError('No se pudo leer el cuerpo de la solicitud.'); }
  if (buffer.byteLength > maxBytes) throw tooBig();
  try { return JSON.parse(new TextDecoder().decode(buffer)); } catch { throw new ImportError('El cuerpo de la solicitud no es JSON válido.'); }
}

// ── Activación y limpieza ──────────────────────────────────────────────────

// Activa una carga en 'staging' (la activa pasa a 'superseded'), en una transacción.
// La anterior solo se reemplaza si la nueva sigue en staging. true si quedó activa.
async function activateImport(db, importId) {
  await db.batch([
    db.prepare(`UPDATE mp_importaciones SET status = 'superseded'
      WHERE status = 'active' AND EXISTS (SELECT 1 FROM mp_importaciones WHERE id = ? AND status = 'staging')`).bind(importId),
    db.prepare(`UPDATE mp_importaciones SET status = 'active', activated_at = ? WHERE id = ? AND status = 'staging'`).bind(nowIso(), importId),
  ]);
  const row = await db.prepare(`SELECT status FROM mp_importaciones WHERE id = ?`).bind(importId).first();
  return row?.status === 'active';
}

// Borra las cargas fallidas, las reemplazadas salvo la última y las que quedaron en staging
// más de 2 horas. Borra las tablas hijas a mano (en D1 las FK pueden no estar activas) y
// nunca toca la activa (se vuelve a chequear el estado dentro de la misma transacción).
async function purgeImports(db) {
  const staleBefore = new Date(Date.now() - STAGING_TTL_MS).toISOString();
  // `activated_at IS NULL` primero: Postgres ordena los NULL arriba en DESC (SQLite, abajo).
  const keep = await db.prepare(`SELECT id FROM mp_importaciones WHERE status = 'superseded'
    ORDER BY activated_at IS NULL, activated_at DESC LIMIT 1`).first();
  const doomed = readResult(await db.prepare(`SELECT id FROM mp_importaciones
    WHERE status IN ('failed', 'superseded') OR (status = 'staging' AND created_at < ?)`).bind(staleBefore).all())
    .map((row) => row.id).filter((id) => id !== keep?.id);
  for (const id of doomed) {
    const guard = `import_id IN (SELECT id FROM mp_importaciones WHERE id = ? AND status <> 'active')`;
    await db.batch([
      ...CHILD_TABLES.map((table) => db.prepare(`DELETE FROM ${table} WHERE ${guard}`).bind(id)),
      db.prepare(`DELETE FROM mp_importaciones WHERE id = ? AND status <> 'active'`).bind(id),
    ]);
  }
  return doomed.length;
}

async function purgeQuietly(db) {
  try { await purgeImports(db); } catch (error) {
    console.error('[monitoreo-pedidos] no se pudieron borrar cargas viejas:', error?.message || 'error desconocido');
  }
}

// ── POST /api/imports (modelo entero en un body; compatibilidad) ───────────

async function importModel(request, env, session) {
  const model = await readJsonBody(request, MAX_WHOLE_BYTES);
  const validationError = validateModel(model);
  if (validationError) return json({ error: validationError }, 400);

  const importId = crypto.randomUUID();
  const warnings = Array.isArray(model.warn) ? model.warn : [];
  const blkCount = model.blk ? model.blk.doc.length : 0;
  const oldCount = model.oldEnt ? Object.keys(model.oldEnt).length : 0;
  await env.DB.prepare(`INSERT INTO mp_importaciones
    (id, file_name, source_sha256, report_day, source_model_version, status, uploaded_by, source_row_count,
     warning_count, created_at, blk_row_count, entregas_count)
    VALUES (?, ?, ?, ?, 1, 'staging', ?, ?, ?, ?, ?, ?)`)
    .bind(importId, text(model.fileName).slice(0, 240), sha(model.source_sha256),
      Number(model.reportDay), session.userId, model.ped.doc.length, warnings.length, nowIso(), blkCount, oldCount).run();

  try {
    await runBatches(env.DB, importStatements(env.DB, modelRows(model, importId)));
    if (!await activateImport(env.DB, importId)) throw new Error('la carga dejó de estar en staging');
  } catch (error) {
    await env.DB.prepare(`UPDATE mp_importaciones SET status = 'failed' WHERE id = ? AND status = 'staging'`).bind(importId).run();
    console.error('Falló la importación a la base:', error?.message || 'error desconocido');
    return json({ error: 'No se pudo completar la importación. La versión anterior sigue activa.' }, 500);
  }
  await purgeQuietly(env.DB);
  return json({ ok: true, importId, reportDay: Number(model.reportDay), rows: model.ped.doc.length });
}

const sha = (value) => (typeof value === 'string' && /^[0-9a-f]{16,128}$/i.test(value) ? value.toLowerCase() : null);

// ── Importación por partes: begin → part… → commit ─────────────────────────

function countOf(counts, key, max) {
  const n = Number(counts?.[key] ?? 0);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new ImportError('Los conteos de la carga no son válidos.');
  return n;
}

async function beginImport(request, env, session) {
  const body = await readJsonBody(request, 1024 * 1024);
  if (!isObject(body) || !Number.isInteger(Number(body.reportDay)) || body.reportDay === '' || body.reportDay == null) {
    return json({ error: 'Los datos de la carga no tienen un formato válido.' }, 400);
  }
  if (!isObject(body.counts)) return json({ error: 'Faltan los conteos de la carga.' }, 400);
  if (body.warn != null && !Array.isArray(body.warn)) return json({ error: 'Las advertencias no tienen un formato válido.' }, 400);
  const counts = { ped: countOf(body.counts, 'ped', MAX_ROWS), blk: countOf(body.counts, 'blk', MAX_ROWS), oldEnt: countOf(body.counts, 'oldEnt', MAX_OLD_ENT) };

  await purgeQuietly(env.DB);
  const importId = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO mp_importaciones
    (id, file_name, source_sha256, report_day, source_model_version, status, uploaded_by, source_row_count,
     warning_count, created_at, blk_row_count, entregas_count)
    VALUES (?, ?, ?, ?, 1, 'staging', ?, ?, ?, ?, ?, ?)`)
    .bind(importId, text(body.fileName).slice(0, 240), sha(body.source_sha256), Number(body.reportDay),
      session.userId, counts.ped, (body.warn || []).length, nowIso(), counts.blk, counts.oldEnt).run();
  return json({ importId });
}

// Carga en staging del mismo usuario, o error.
async function stagingImport(db, importId, session) {
  if (!ID_RE.test(importId)) throw new ImportError('La carga no existe.', 404);
  const row = await db.prepare(`SELECT id, status, uploaded_by, source_row_count, blk_row_count, entregas_count, report_day
    FROM mp_importaciones WHERE id = ?`).bind(importId).first();
  if (!row) throw new ImportError('La carga no existe o ya venció. Volvé a importar el Excel.', 404);
  if (String(row.uploaded_by) !== String(session.userId)) throw new ImportError('Esta carga la inició otro usuario.', 403);
  if (row.status !== 'staging') throw new ImportError('La carga ya no admite cambios. Volvé a importar el Excel.', 409);
  return row;
}

async function importPart(request, env, session, importId) {
  const db = env.DB;
  await stagingImport(db, importId, session);
  const part = await readJsonBody(request, MAX_PART_BYTES);
  if (!isObject(part)) return json({ error: 'La parte no tiene un formato válido.' }, 400);
  // Se vuelve a leer después del body (pudo vencer o confirmarse mientras subía).
  const imp = await stagingImport(db, importId, session);

  let tables;
  let inserted;
  if (part.kind === 'base') {
    for (const [field, isValid] of [['fbl', Array.isArray], ['hist', isObject], ['metas', isObject], ['cli', isObject], ['matDesc', isObject]]) {
      if (part[field] != null && !isValid(part[field])) return json({ error: 'La parte base no tiene un formato válido.' }, 400);
    }
    tables = baseRows(part, importId);
    inserted = Object.values(tables).reduce((sum, rows) => sum + rows.length, 0);
  } else if (SETS.includes(part.kind)) {
    const offset = Number(part.offset);
    if (!Number.isInteger(offset) || offset < 0) return json({ error: 'La posición de la parte no es válida.' }, 400);
    const colError = colsError(part.cols, part.kind, MAX_PART_ROWS) || dictsError(part.dicts);
    if (colError) return json({ error: colError }, 400);
    const expected = part.kind === 'ped' ? Number(imp.source_row_count) : Number(imp.blk_row_count);
    if (offset + part.cols.doc.length > expected) return json({ error: 'La parte tiene más filas que las anunciadas al iniciar la carga.' }, 400);
    tables = { mp_pedido_items: itemRows(part.cols, part.dicts, importId, part.kind, offset) };
    inserted = part.cols.doc.length;
  } else if (part.kind === 'oldEnt') {
    const entError = oldEntError(part.entries, MAX_OLD_ENT) || dictsError(part.dicts);
    if (entError) return json({ error: entError }, 400);
    tables = oldEntRows(part.entries, part.dicts, importId);
    inserted = part.entries.length;
  } else {
    return json({ error: 'Tipo de parte desconocido.' }, 400);
  }
  await runBatches(db, importStatements(db, tables, { ignoreConflicts: true }));
  return json({ ok: true, inserted });
}

async function commitImport(env, session, importId) {
  const db = env.DB;
  const imp = await stagingImport(db, importId, session);
  const got = await db.prepare(`SELECT
      (SELECT COUNT(*) FROM mp_pedido_items WHERE import_id = ? AND conjunto = 'ped') AS ped,
      (SELECT COUNT(*) FROM mp_pedido_items WHERE import_id = ? AND conjunto = 'blk') AS blk,
      (SELECT COUNT(*) FROM mp_entregas_historicas WHERE import_id = ?) AS old_ent`)
    .bind(importId, importId, importId).first();
  const expected = { ped: Number(imp.source_row_count), blk: Number(imp.blk_row_count), oldEnt: Number(imp.entregas_count) };
  const received = { ped: Number(got?.ped || 0), blk: Number(got?.blk || 0), oldEnt: Number(got?.old_ent || 0) };
  const fail = async () => db.prepare(`UPDATE mp_importaciones SET status = 'failed' WHERE id = ? AND status = 'staging'`).bind(importId).run();
  if (expected.ped !== received.ped || expected.blk !== received.blk || expected.oldEnt !== received.oldEnt) {
    await fail();
    return json({ error: 'La carga llegó incompleta: no coinciden las filas recibidas con las anunciadas. La versión anterior sigue activa.', expected, received }, 409);
  }
  try {
    if (!await activateImport(db, importId)) throw new Error('la carga dejó de estar en staging');
  } catch (error) {
    await fail();
    console.error('[monitoreo-pedidos] no se pudo activar la carga:', error?.message || 'error desconocido');
    return json({ error: 'No se pudo activar la carga. La versión anterior sigue activa.' }, 500);
  }
  await purgeQuietly(db);
  return json({ ok: true, importId, reportDay: Number(imp.report_day), rows: received.ped });
}

// ── Lectura ────────────────────────────────────────────────────────────────

function dictionary() {
  const values = [];
  const indexes = new Map();
  return {
    values,
    index(value) {
      const text = value == null ? '' : String(value);
      if (!indexes.has(text)) { indexes.set(text, values.length); values.push(text); }
      return indexes.get(text);
    },
  };
}

const ITEM_SELECT = `source_row, pedido, entrega, etapa, pendiente, fecha_factura_dia, hora_factura_seg,
  cliente_codigo, almacen, fecha_creacion_dia, hora_creacion_seg, clase_documento, condicion_expedicion,
  material, cantidad, importe_pyg, vendedor_externo, vendedor_interno, zona, peso, fecha_transporte_dia,
  repartidor, cantidad_contabilizada, factura, bloqueo, motivo_rechazo, fecha_etapa_dia`;

const emptyCols = (set) => {
  const cols = Object.fromEntries([...PED_FIELDS, 'cont', 'fac', 'fEt'].map((field) => [field, []]));
  if (set === 'blk') { cols.bl = []; cols.mr = []; }
  return cols;
};

// Agrega una fila de mp_pedido_items a las columnas. enc(clave, texto) → índice o texto.
function pushItem(c, row, enc) {
  c.doc.push(row.pedido); c.ent.push(row.entrega); c.et.push(row.etapa); c.pend.push(row.pendiente);
  c.fF.push(row.fecha_factura_dia); c.hF.push(row.hora_factura_seg); c.cli.push(enc('cli', row.cliente_codigo));
  c.alm.push(enc('alm', row.almacen)); c.fC.push(row.fecha_creacion_dia); c.hC.push(row.hora_creacion_seg);
  c.clase.push(enc('clase', row.clase_documento)); c.ce.push(row.condicion_expedicion);
  c.mat.push(enc('mat', row.material)); c.cant.push(row.cantidad); c.tot.push(row.importe_pyg);
  c.vend.push(enc('vend', row.vendedor_externo)); c.vint.push(enc('vint', row.vendedor_interno));
  c.zona.push(enc('zona', row.zona)); c.peso.push(row.peso); c.ft.push(row.fecha_transporte_dia);
  c.rep.push(enc('rep', row.repartidor));
  c.cont.push(row.cantidad_contabilizada ?? null); c.fac.push(row.factura ?? ''); c.fEt.push(row.fecha_etapa_dia ?? null);
  if (c.bl) { c.bl.push(row.bloqueo ?? 0); c.mr.push(enc('mr', row.motivo_rechazo ?? '')); }
}

async function activeImport(db) {
  return db.prepare(`SELECT id, file_name, report_day, created_at, source_row_count, blk_row_count
    FROM mp_importaciones WHERE status = 'active' LIMIT 1`).first();
}

// Modelo de la carga activa SIN filas de ped/blk (catálogos, facturación, ventas y metas).
async function modelHeader(db, active) {
  const [customers, materials, invoices, sales, targets] = await Promise.all([
    db.prepare(`SELECT * FROM mp_clientes_snapshot WHERE import_id = ? ORDER BY codigo`).bind(active.id).all(),
    db.prepare(`SELECT * FROM mp_materiales_snapshot WHERE import_id = ? ORDER BY codigo`).bind(active.id).all(),
    db.prepare(`SELECT dia, grupo_almacen, clase_factura, importe_pyg, cantidad_docs FROM mp_facturacion_diaria WHERE import_id = ? ORDER BY dia, grupo_almacen, clase_factura`).bind(active.id).all(),
    db.prepare(`SELECT dia, grupo_almacen, importe_pyg FROM mp_ventas_diarias WHERE import_id = ? ORDER BY dia`).bind(active.id).all(),
    db.prepare(`SELECT anio, mes, grupo_almacen, importe_pyg FROM mp_metas_mensuales WHERE import_id = ? ORDER BY anio, mes`).bind(active.id).all(),
  ]);
  const model = {
    v: 1,
    generated: Date.parse(active.created_at) || Date.now(),
    fileName: active.file_name,
    reportDay: active.report_day,
    fbl: [], hist: {}, metas: {},
    ped: emptyCols('ped'),
    blk: emptyCols('blk'),
    dicts: {},
    matDesc: {}, cli: {}, warn: [],
  };
  const groupIndex = Object.fromEntries(GROUPS.map((group, index) => [group, index]));
  for (const row of readResult(customers)) model.cli[row.codigo] = [row.nombre, row.ciudad, row.departamento, row.vendedor_asignado];
  for (const row of readResult(materials)) model.matDesc[row.codigo] = row.descripcion;
  for (const row of readResult(invoices)) model.fbl.push([row.dia, groupIndex[row.grupo_almacen], row.clase_factura, row.importe_pyg, row.cantidad_docs]);
  for (const row of readResult(sales)) {
    const day = String(row.dia);
    const values = model.hist[day] || (model.hist[day] = [0, 0, 0]);
    if (groupIndex[row.grupo_almacen] != null) values[groupIndex[row.grupo_almacen]] = row.importe_pyg;
  }
  for (const row of readResult(targets)) {
    const year = String(row.anio);
    const months = model.metas[year] || (model.metas[year] = Array(12).fill(null));
    const values = months[row.mes - 1] || (months[row.mes - 1] = [0, 0, 0]);
    const group = TARGET_GROUPS.indexOf(row.grupo_almacen);
    if (group >= 0) values[group] = row.importe_pyg;
  }
  return model;
}

// GET /api/model: modelo entero (ped + blk con diccionarios). Nunca oldEnt.
async function activeModel(db) {
  const active = await activeImport(db);
  if (!active) return { model: null };
  const [model, items] = await Promise.all([
    modelHeader(db, active),
    db.prepare(`SELECT ${ITEM_SELECT}, conjunto FROM mp_pedido_items WHERE import_id = ? ORDER BY source_row`).bind(active.id).all(),
  ]);
  const dicts = Object.fromEntries(DICT_KEYS.map((key) => [key, dictionary()]));
  const enc = (key, value) => dicts[key].index(value);
  for (const row of readResult(items)) pushItem(row.conjunto === 'blk' ? model.blk : model.ped, row, enc);
  model.dicts = Object.fromEntries(DICT_KEYS.map((key) => [key, dicts[key].values]));
  return { model };
}

// GET /api/model?paged=1: el modelo sin filas + cuántas hay de cada conjunto.
async function pagedModel(db) {
  const active = await activeImport(db);
  if (!active) return { model: null };
  return {
    model: await modelHeader(db, active),
    importId: active.id,
    counts: { ped: Number(active.source_row_count || 0), blk: Number(active.blk_row_count || 0) },
    pageSize: PAGE_SIZE,
  };
}

// GET /api/model/rows?set=ped|blk&offset=O&limit=L[&importId=…]: filas con textos (sin índices).
async function modelRowsPage(db, url) {
  const params = url.searchParams;
  const set = params.get('set');
  const offset = Number(params.get('offset') ?? 0);
  const limit = Number(params.get('limit') ?? PAGE_SIZE);
  if (!SETS.includes(set)) return json({ error: 'El conjunto debe ser ped o blk.' }, 400);
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > PAGE_SIZE) {
    return json({ error: `offset y limit deben ser enteros (limit entre 1 y ${PAGE_SIZE}).` }, 400);
  }
  const active = await activeImport(db);
  if (!active) return json({ error: 'No hay una carga activa.' }, 404);
  const wanted = params.get('importId');
  if (wanted && wanted !== active.id) return json({ error: 'La carga activa cambió. Volvé a leer el modelo.' }, 409);
  const total = Number(set === 'ped' ? active.source_row_count : active.blk_row_count) || 0;
  const base = (set === 'blk' ? BLK_ROW_BASE : 0) + offset;
  const result = await db.prepare(`SELECT ${ITEM_SELECT} FROM mp_pedido_items
    WHERE import_id = ? AND conjunto = ? AND source_row > ? AND source_row <= ? ORDER BY source_row`)
    .bind(active.id, set, base, base + limit).all();
  const rows = emptyCols(set);
  for (const row of readResult(result)) pushItem(rows, row, (key, value) => (value == null ? '' : value));
  return json({ set, offset, total, importId: active.id, rows });
}

// GET /api/entregas/:numero: entrega vieja (ya entregada) de la carga activa.
async function findEntrega(db, raw) {
  let numero;
  try { numero = decodeURIComponent(raw).trim(); } catch { return json({ error: 'Número de entrega inválido.' }, 400); }
  if (!numero || numero.length > 64) return json({ error: 'Número de entrega inválido.' }, 400);
  // Como el escáner: se prueba tal cual y sin los ceros de adelante.
  const stripped = numero.replace(/^0+(?=\d{8})/, '');
  const active = await activeImport(db);
  if (!active) return json({ entrega: null }, 404);
  const head = await db.prepare(`SELECT * FROM mp_entregas_historicas WHERE import_id = ? AND entrega IN (?, ?)
    ORDER BY entrega = ? DESC LIMIT 1`).bind(active.id, numero, stripped, numero).first();
  if (!head) return json({ entrega: null }, 404);
  const items = await db.prepare(`SELECT material, cantidad, cantidad_contabilizada, importe_pyg, peso
    FROM mp_entregas_historicas_items WHERE import_id = ? AND entrega = ? ORDER BY linea`).bind(active.id, head.entrega).all();
  return json({
    entrega: {
      numero: head.entrega, pedido: head.pedido, cliente: head.cliente_codigo, vendedor: head.vendedor_externo,
      almacen: head.almacen, clase: head.clase_documento, condicion: head.condicion_expedicion,
      fechaFacturaDia: head.fecha_factura_dia, horaFacturaSeg: head.hora_factura_seg,
      fechaTransporteDia: head.fecha_transporte_dia, repartidor: head.repartidor,
      fechaCreacionDia: head.fecha_creacion_dia, horaCreacionSeg: head.hora_creacion_seg, factura: head.factura,
      items: readResult(items).map((row) => ({
        material: row.material, cantidad: row.cantidad, contabilizado: row.cantidad_contabilizada ?? null,
        importe: row.importe_pyg, peso: row.peso,
      })),
    },
  });
}

async function readState(db) {
  const [decisions, production, holidays] = await Promise.all([
    db.prepare(`SELECT decision_key, decision FROM mp_decisiones_envio`).all(),
    db.prepare(`SELECT pedido, material, fecha_compromiso_dia, actualizado_en FROM mp_programacion_fabrica`).all(),
    db.prepare(`SELECT dia, descripcion FROM mp_feriados ORDER BY dia`).all(),
  ]);
  const decisionMap = Object.fromEntries(readResult(decisions).map((row) => [row.decision_key, row.decision]));
  const productionMap = Object.fromEntries(readResult(production).map((row) => [
    `${row.pedido}|${row.material}`,
    { d: row.fecha_compromiso_dia, t: Date.parse(row.actualizado_en) || Date.now() },
  ]));
  return {
    decisions: decisionMap,
    production: productionMap,
    holidays: readResult(holidays).map((row) => [row.dia, row.descripcion]),
  };
}

const DECISION_COLS = ['decision_key', 'cliente_codigo', 'fecha_carga_dia', 'carga_bucket', 'decision', 'actualizado_por', 'actualizado_en'];
const PRODUCTION_COLS = ['pedido', 'material', 'fecha_compromiso_dia', 'actualizado_por', 'actualizado_en'];
const HOLIDAY_COLS = ['dia', 'descripcion', 'actualizado_por', 'actualizado_en'];

const decisionUpsert = (db) => db.prepare(upsertSql(db, 'mp_decisiones_envio', DECISION_COLS, ['decision_key']));
const productionUpsert = (db) => db.prepare(upsertSql(db, 'mp_programacion_fabrica', PRODUCTION_COLS, ['pedido', 'material']));

function decisionStatement(db, change, userId) {
  const composite = parseCompositeKey(change.key);
  const decision = String(change.value || '');
  if (!composite || !['cons', 'par', 'esp', 'comp'].includes(decision)) throw new Error('Decisión inválida.');
  const [client, load] = composite;
  const loadDay = /^\d+$/.test(load) ? Number(load) : null;
  const bucket = loadDay == null ? load : null;
  if (loadDay == null && !/^[A-Z_]{1,24}$/.test(bucket)) throw new Error('Identificador de carga inválido.');
  return decisionUpsert(db).bind(String(change.key), client, loadDay, bucket, decision, userId, nowIso());
}

function productionStatement(db, change, userId) {
  const composite = parseCompositeKey(change.key);
  const day = Number(change.value?.d);
  if (!composite || !Number.isInteger(day) || day < 1) throw new Error('Programación inválida.');
  return productionUpsert(db).bind(composite[0], composite[1], day, userId, nowIso());
}

function parseCompositeKey(key) {
  const split = String(key || '').indexOf('|');
  return split > 0 ? [String(key).slice(0, split), String(key).slice(split + 1)] : null;
}

async function handleApi(request, env, session, url) {
  const { pathname } = url;
  if (pathname === '/api/model' && request.method === 'GET') {
    return json(url.searchParams.get('paged') === '1' ? await pagedModel(env.DB) : await activeModel(env.DB));
  }
  if (pathname === '/api/model/rows' && request.method === 'GET') return modelRowsPage(env.DB, url);
  if (pathname.startsWith('/api/entregas/') && request.method === 'GET') return findEntrega(env.DB, pathname.slice('/api/entregas/'.length));
  if (pathname === '/api/state' && request.method === 'GET') return json(await readState(env.DB));
  if (pathname === '/api/state/changes' && request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Cambios inválidos.' }, 400);
    const changeFields = ['deleteDecisions', 'deleteProduction', 'upsertDecisions', 'upsertProduction'];
    if (changeFields.some((field) => body[field] !== undefined && !Array.isArray(body[field]))) return json({ error: 'Cambios inválidos.' }, 400);
    const changeCount = changeFields.reduce((count, field) => count + (body[field]?.length || 0), 0);
    if (changeCount > 30000) return json({ error: 'Hay demasiados cambios en una sola solicitud.' }, 413);
    const statements = [];
    try {
      for (const key of body.deleteDecisions || []) statements.push(env.DB.prepare(`DELETE FROM mp_decisiones_envio WHERE decision_key = ?`).bind(String(key)));
      for (const key of body.deleteProduction || []) {
        const composite = parseCompositeKey(key);
        if (!composite) throw new Error('Clave de programación inválida.');
        statements.push(env.DB.prepare(`DELETE FROM mp_programacion_fabrica WHERE pedido = ? AND material = ?`).bind(...composite));
      }
      for (const change of body.upsertDecisions || []) statements.push(decisionStatement(env.DB, change, session.userId));
      for (const change of body.upsertProduction || []) statements.push(productionStatement(env.DB, change, session.userId));
      await runBatches(env.DB, statements);
    } catch (error) {
      if (error?.message === 'Decisión inválida.' || error?.message === 'Identificador de carga inválido.' || error?.message === 'Programación inválida.' || error?.message === 'Clave de programación inválida.') {
        return json({ error: error.message }, 400);
      }
      throw error;
    }
    return json({ ok: true, changes: statements.length });
  }
  if (pathname === '/api/imports' && request.method === 'POST') return importModel(request, env, session);
  if (pathname === '/api/imports/begin' && request.method === 'POST') return beginImport(request, env, session);
  const importRoute = /^\/api\/imports\/([^/]+)\/(part|commit)$/.exec(pathname);
  if (importRoute && request.method === 'POST') {
    const importId = importRoute[1];
    return importRoute[2] === 'part' ? importPart(request, env, session, importId) : commitImport(env, session, importId);
  }

  if (pathname === '/api/decisions' && request.method === 'PUT') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
    const composite = parseCompositeKey(body.key);
    const decision = String(body.decision || '');
    if (!composite || !['cons', 'par', 'esp', 'comp'].includes(decision)) return json({ error: 'Decisión inválida.' }, 400);
    const [client, load] = composite;
    const loadDay = /^\d+$/.test(load) ? Number(load) : null;
    const bucket = loadDay == null ? load : null;
    if (loadDay == null && !/^[A-Z_]{1,24}$/.test(bucket)) return json({ error: 'Identificador de carga inválido.' }, 400);
    await decisionUpsert(env.DB).bind(String(body.key), client, loadDay, bucket, decision, session.userId, nowIso()).run();
    return json({ ok: true });
  }

  if (pathname.startsWith('/api/decisions/') && request.method === 'DELETE') {
    const key = decodeURIComponent(pathname.slice('/api/decisions/'.length));
    await env.DB.prepare(`DELETE FROM mp_decisiones_envio WHERE decision_key = ?`).bind(key).run();
    return json({ ok: true });
  }

  if (pathname === '/api/production' && request.method === 'PUT') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
    const composite = parseCompositeKey(body.key);
    const day = Number(body.day);
    if (!composite || !Number.isInteger(day) || day < 1) return json({ error: 'Programación inválida.' }, 400);
    const [order, material] = composite;
    await productionUpsert(env.DB).bind(order, material, day, session.userId, nowIso()).run();
    return json({ ok: true });
  }

  if (pathname.startsWith('/api/production/') && request.method === 'DELETE') {
    const composite = parseCompositeKey(decodeURIComponent(pathname.slice('/api/production/'.length)));
    if (!composite) return json({ error: 'Clave de programación inválida.' }, 400);
    await env.DB.prepare(`DELETE FROM mp_programacion_fabrica WHERE pedido = ? AND material = ?`).bind(...composite).run();
    return json({ ok: true });
  }

  if (pathname === '/api/holidays' && request.method === 'PUT') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
    if (Array.isArray(body.holidays)) {
      const statements = [env.DB.prepare(`DELETE FROM mp_feriados`)];
      const at = nowIso();
      for (const holiday of body.holidays) {
        const day = String(holiday?.[0] || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) return json({ error: 'Fecha inválida.' }, 400);
        statements.push(env.DB.prepare(`INSERT INTO mp_feriados (dia, descripcion, actualizado_por, actualizado_en)
          VALUES (?, ?, ?, ?)`)
          .bind(day, String(holiday?.[1] || '').slice(0, 240), session.userId, at));
      }
      await runBatches(env.DB, statements);
      return json({ ok: true, holidays: body.holidays.length });
    }
    const day = String(body.day || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) return json({ error: 'Fecha inválida.' }, 400);
    await env.DB.prepare(upsertSql(env.DB, 'mp_feriados', HOLIDAY_COLS, ['dia']))
      .bind(day, String(body.description || '').slice(0, 240), session.userId, nowIso()).run();
    return json({ ok: true });
  }

  if (pathname.startsWith('/api/holidays/') && request.method === 'DELETE') {
    const day = decodeURIComponent(pathname.slice('/api/holidays/'.length));
    await env.DB.prepare(`DELETE FROM mp_feriados WHERE dia = ?`).bind(day).run();
    return json({ ok: true });
  }
  return json({ error: 'Ruta no encontrada.' }, 404);
}


// alas-api llama a esto con la ruta ya sin el prefijo /m/monitoreo-pedidos.
export async function handle(request, env, access, subpath) {
  if (!env.DB_MP) return json({ error: 'Falta el binding DB_MP.' }, 500);
  const session = { userId: String(access.user.id), name: String(access.user.full_name || access.user.username).slice(0, 160) };
  const url = new URL(request.url);
  url.pathname = subpath;
  try {
    return await handleApi(request, { DB: env.DB_MP }, session, url);
  } catch (error) {
    if (error instanceof ImportError) return json({ error: error.message }, error.status);
    console.error('[monitoreo-pedidos] error de base de datos:', error?.message || 'error desconocido');
    return json({ error: 'No se pudo completar la operación en la base de datos.' }, 500);
  }
}
