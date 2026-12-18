// Monitoreo de pedidos · API propia del módulo dentro de alas-api.
// Portado de apps/monitoreo-pedidos/worker (misma lógica y mismas rutas /api/*).
// La sesión y el permiso los valida alas-api antes de llegar acá; la base es DB_MP.
// Corre sobre D1 o Postgres (ver ../lib/db/dialect.js): fechas en JS, upserts con upsertSql.
import { isPostgres, nowIso, upsertSql } from '../lib/db/dialect.js';

const IMPORT_CHUNK_SIZE = 1000;
// Postgres: filas por INSERT masivo (jsonb_populate_recordset) al importar el Excel.
// Fila a fila serían hasta 100.000 idas y vueltas a la base.
const PG_BULK_ROWS = 2000;
const GROUPS = ['ferreteria', 'hierros', 'otros'];
const TARGET_GROUPS = ['ferreteria', 'hierros', 'total'];

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
});

function readResult(result) {
  return result?.results || [];
}

async function runBatches(db, statements) {
  for (let offset = 0; offset < statements.length; offset += IMPORT_CHUNK_SIZE) {
    await db.batch(statements.slice(offset, offset + IMPORT_CHUNK_SIZE));
  }
}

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

function dictValue(model, key, index) {
  const value = model.dicts?.[key]?.[index];
  return value == null ? '' : String(value);
}

// Columnas de cada tabla de la importación (mismo orden que los valores de modelRows).
const IMPORT_COLUMNS = {
  mp_pedido_items: ['import_id', 'source_row', 'pedido', 'entrega', 'etapa', 'pendiente', 'fecha_factura_dia',
    'hora_factura_seg', 'cliente_codigo', 'almacen', 'fecha_creacion_dia', 'hora_creacion_seg',
    'clase_documento', 'condicion_expedicion', 'material', 'cantidad', 'importe_pyg',
    'vendedor_externo', 'vendedor_interno', 'zona', 'peso', 'fecha_transporte_dia', 'repartidor'],
  mp_clientes_snapshot: ['import_id', 'codigo', 'nombre', 'ciudad', 'departamento', 'vendedor_asignado'],
  mp_materiales_snapshot: ['import_id', 'codigo', 'descripcion'],
  mp_facturacion_diaria: ['import_id', 'dia', 'grupo_almacen', 'clase_factura', 'importe_pyg', 'cantidad_docs'],
  mp_ventas_diarias: ['import_id', 'dia', 'grupo_almacen', 'importe_pyg'],
  mp_metas_mensuales: ['import_id', 'anio', 'mes', 'grupo_almacen', 'importe_pyg'],
};

// Filas (arrays de valores) de cada tabla, en el orden de IMPORT_COLUMNS.
function modelRows(model, importId) {
  const out = Object.fromEntries(Object.keys(IMPORT_COLUMNS).map((table) => [table, []]));
  const ped = model.ped || {};
  const count = ped.doc.length;

  for (let i = 0; i < count; i++) {
    out.mp_pedido_items.push([
      importId, i + 1, String(ped.doc[i] || ''), String(ped.ent[i] || ''), int(ped.et[i]),
      int(ped.pend[i]), intOrNull(ped.fF[i]), intOrNull(ped.hF[i]),
      dictValue(model, 'cli', ped.cli[i]), dictValue(model, 'alm', ped.alm[i]),
      intOrNull(ped.fC[i]), intOrNull(ped.hC[i]), dictValue(model, 'clase', ped.clase[i]),
      String(ped.ce[i] || ''), dictValue(model, 'mat', ped.mat[i]), real(ped.cant[i]),
      int(ped.tot[i]), dictValue(model, 'vend', ped.vend[i]),
      dictValue(model, 'vint', ped.vint[i]), dictValue(model, 'zona', ped.zona[i]),
      real(ped.peso[i]), intOrNull(ped.ft[i]), dictValue(model, 'rep', ped.rep[i]),
    ]);
  }
  for (const [code, data] of Object.entries(model.cli || {})) {
    out.mp_clientes_snapshot.push([importId, code, data?.[0] || '', data?.[1] || '', data?.[2] || '', data?.[3] || '']);
  }
  for (const [code, description] of Object.entries(model.matDesc || {})) {
    out.mp_materiales_snapshot.push([importId, code, description || '']);
  }
  for (const row of model.fbl || []) {
    const group = GROUPS[Number(row[1])];
    if (!group) continue;
    out.mp_facturacion_diaria.push([importId, int(row[0]), group, String(row[2] || ''), int(row[3]), int(row[4])]);
  }
  for (const [day, values] of Object.entries(model.hist || {})) {
    for (let group = 0; group < GROUPS.length; group++) {
      if (!values?.[group]) continue;
      out.mp_ventas_diarias.push([importId, int(day), GROUPS[group], int(values[group])]);
    }
  }
  for (const [year, months] of Object.entries(model.metas || {})) {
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

// Sentencias de la importación. D1: un INSERT por fila (máx. 100 parámetros por sentencia).
// Postgres: un INSERT por bloque de filas, leídas de un JSON con el tipo de fila de la tabla.
function importStatements(db, tables) {
  const statements = [];
  for (const [table, rows] of Object.entries(tables)) {
    const cols = IMPORT_COLUMNS[table];
    const list = cols.join(', ');
    if (isPostgres(db)) {
      const sql = `INSERT INTO ${table} (${list}) SELECT ${list} FROM jsonb_populate_recordset(CAST(NULL AS ${table}), CAST(? AS jsonb))`;
      for (let i = 0; i < rows.length; i += PG_BULK_ROWS) {
        const chunk = rows.slice(i, i + PG_BULK_ROWS).map((r) => Object.fromEntries(cols.map((c, k) => [c, r[k]])));
        statements.push(db.prepare(sql).bind(JSON.stringify(chunk)));
      }
    } else {
      const sql = `INSERT INTO ${table} (${list}) VALUES (${cols.map(() => '?').join(', ')})`;
      for (const r of rows) statements.push(db.prepare(sql).bind(...r));
    }
  }
  return statements;
}

function validateModel(model) {
  if (!model || typeof model !== 'object' || Number(model.v) !== 1 || !Number.isInteger(Number(model.reportDay))) return 'El modelo del Excel no tiene un formato válido.';
  const ped = model.ped;
  const fields = ['doc', 'ent', 'et', 'pend', 'fF', 'hF', 'cli', 'alm', 'fC', 'hC', 'clase', 'ce', 'mat', 'cant', 'tot', 'vend', 'vint', 'zona', 'peso', 'ft', 'rep'];
  if (!ped || !Array.isArray(ped.doc) || ped.doc.length > 100000) return 'La cantidad de filas del Excel no es válida.';
  if (fields.some((field) => !Array.isArray(ped[field]) || ped[field].length !== ped.doc.length)) return 'Las columnas del Excel no tienen la misma cantidad de filas.';
  if (!model.dicts || typeof model.dicts !== 'object') return 'Faltan los catálogos del modelo.';
  return null;
}

async function importModel(request, env, session) {
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > 20 * 1024 * 1024) return json({ error: 'El archivo procesado supera el tamaño permitido.' }, 413);
  let model;
  try { model = await request.json(); } catch { return json({ error: 'El cuerpo de la solicitud no es JSON válido.' }, 400); }
  const validationError = validateModel(model);
  if (validationError) return json({ error: validationError }, 400);

  const importId = crypto.randomUUID();
  const warnings = Array.isArray(model.warn) ? model.warn : [];
  await env.DB.prepare(`INSERT INTO mp_importaciones
    (id, file_name, source_sha256, report_day, source_model_version, status, uploaded_by, source_row_count, warning_count, created_at)
    VALUES (?, ?, ?, ?, 1, 'staging', ?, ?, ?, ?)`)
    .bind(importId, String(model.fileName || '').slice(0, 240), model.source_sha256 || null,
      Number(model.reportDay), session.userId, model.ped.doc.length, warnings.length, nowIso()).run();

  try {
    await runBatches(env.DB, importStatements(env.DB, modelRows(model, importId)));
    await env.DB.batch([
      env.DB.prepare(`UPDATE mp_importaciones SET status = 'superseded' WHERE status = 'active'`),
      env.DB.prepare(`UPDATE mp_importaciones SET status = 'active', activated_at = ? WHERE id = ? AND status = 'staging'`).bind(nowIso(), importId),
      // Se conserva la última reemplazada. `activated_at IS NULL` primero: Postgres ordena
      // los NULL arriba en DESC (SQLite, abajo).
      env.DB.prepare(`DELETE FROM mp_importaciones
        WHERE status = 'failed'
        OR (status = 'superseded' AND id NOT IN (
          SELECT id FROM (
            SELECT id FROM mp_importaciones WHERE status = 'superseded'
            ORDER BY activated_at IS NULL, activated_at DESC LIMIT 1
          ) AS keep_last
        ))`),
    ]);
  } catch (error) {
    await env.DB.prepare(`UPDATE mp_importaciones SET status = 'failed' WHERE id = ? AND status = 'staging'`).bind(importId).run();
    console.error('Falló la importación a la base:', error?.message || 'error desconocido');
    return json({ error: 'No se pudo completar la importación. La versión anterior sigue activa.' }, 500);
  }

  return json({ ok: true, importId, reportDay: Number(model.reportDay), rows: model.ped.doc.length });
}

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

async function activeModel(db) {
  const active = await db.prepare(`SELECT id, file_name, report_day, created_at
    FROM mp_importaciones WHERE status = 'active' LIMIT 1`).first();
  if (!active) return { model: null };

  const [orders, customers, materials, invoices, sales, targets] = await Promise.all([
    db.prepare(`SELECT * FROM mp_pedido_items WHERE import_id = ? ORDER BY source_row`).bind(active.id).all(),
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
    ped: { doc: [], ent: [], et: [], pend: [], fF: [], hF: [], cli: [], alm: [], fC: [], hC: [], clase: [], ce: [], mat: [], cant: [], tot: [], vend: [], vint: [], zona: [], peso: [], ft: [], rep: [] },
    dicts: { cli: [], alm: [], clase: [], mat: [], vend: [], vint: [], zona: [], rep: [] },
    matDesc: {}, cli: {}, warn: [],
  };
  const dicts = Object.fromEntries(Object.keys(model.dicts).map((key) => [key, dictionary()]));
  const groupIndex = Object.fromEntries(GROUPS.map((group, index) => [group, index]));
  for (const row of readResult(orders)) {
    const p = model.ped;
    p.doc.push(row.pedido); p.ent.push(row.entrega); p.et.push(row.etapa); p.pend.push(row.pendiente);
    p.fF.push(row.fecha_factura_dia); p.hF.push(row.hora_factura_seg); p.cli.push(dicts.cli.index(row.cliente_codigo));
    p.alm.push(dicts.alm.index(row.almacen)); p.fC.push(row.fecha_creacion_dia); p.hC.push(row.hora_creacion_seg);
    p.clase.push(dicts.clase.index(row.clase_documento)); p.ce.push(row.condicion_expedicion);
    p.mat.push(dicts.mat.index(row.material)); p.cant.push(row.cantidad); p.tot.push(row.importe_pyg);
    p.vend.push(dicts.vend.index(row.vendedor_externo)); p.vint.push(dicts.vint.index(row.vendedor_interno));
    p.zona.push(dicts.zona.index(row.zona)); p.peso.push(row.peso); p.ft.push(row.fecha_transporte_dia);
    p.rep.push(dicts.rep.index(row.repartidor));
  }
  for (const key of Object.keys(model.dicts)) model.dicts[key] = dicts[key].values;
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
  return { model };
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
  if (pathname === '/api/model' && request.method === 'GET') return json(await activeModel(env.DB));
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
    console.error('[monitoreo-pedidos] error de base de datos:', error?.message || 'error desconocido');
    return json({ error: 'No se pudo completar la operación en la base de datos.' }, 500);
  }
}
