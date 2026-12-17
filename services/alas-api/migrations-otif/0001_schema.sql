-- =====================================================================
-- ALAS · alas-otif (Cloudflare D1 / SQLite) — Reporte de pedidos en
-- tiempo y forma (OTIF), módulo del launcher "productividad-picking".
-- Port de apps/productividad-picking/otif_schema.sql + otif_views.sql.
--  · uuid → TEXT (hex aleatorio) · timestamptz → TEXT ISO UTC ('...Z')
--  · jsonb → TEXT con JSON · numeric → REAL · sin RLS: permisos en el registro
-- =====================================================================

PRAGMA foreign_keys = ON;

-- ── 1. IMPORTACIONES (cada Excel subido) ─────────────────────────────
CREATE TABLE IF NOT EXISTS otif_importaciones (
  id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  archivo        TEXT,
  cargado_en     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  cargado_por    TEXT,
  filas          INTEGER NOT NULL DEFAULT 0,
  pedidos        INTEGER NOT NULL DEFAULT 0,
  entregas       INTEGER NOT NULL DEFAULT 0,
  pedidos_nuevos INTEGER NOT NULL DEFAULT 0,
  carga_desde    TEXT,               -- 'YYYY-MM-DD' (rango de "Fecha Carga" del Excel)
  carga_hasta    TEXT
);
CREATE INDEX IF NOT EXISTS idx_otif_importaciones_cargado ON otif_importaciones (cargado_en);

-- ── 2. REGIONES (Region SAP → departamento → zona) ───────────────────
CREATE TABLE IF NOT EXISTS otif_regiones (
  region_cod   TEXT PRIMARY KEY,     -- 'S11'
  nombre       TEXT NOT NULL,        -- 'LUQUE'
  departamento TEXT NOT NULL,
  zona         TEXT NOT NULL         -- 'Capital' | 'Interior'
);

-- ── 3. PEDIDOS ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS otif_pedidos (
  doc_vtas        TEXT PRIMARY KEY,
  fecha_carga     TEXT NOT NULL,     -- inicio del reloj (ISO UTC)
  clase_doc       TEXT,
  cond_exp        TEXT,
  cond_pago       TEXT,
  region_cod      TEXT,
  cliente_cod     TEXT,
  cliente_nombre  TEXT,
  grupo_cliente   TEXT,
  vendedor_cod    TEXT,
  vendedor_nombre TEXT,
  grupo_vendedor  TEXT,
  oficina_venta   TEXT,
  sector          TEXT,
  creado_por      TEXT,
  motivo_pedido   TEXT,
  ped_cliente     TEXT,
  estado          TEXT,
  importacion_id  TEXT REFERENCES otif_importaciones(id) ON DELETE SET NULL,
  actualizado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_otif_pedidos_carga  ON otif_pedidos (fecha_carga);
CREATE INDEX IF NOT EXISTS idx_otif_pedidos_region ON otif_pedidos (region_cod);
CREATE INDEX IF NOT EXISTS idx_otif_pedidos_import ON otif_pedidos (importacion_id);

-- ── 4. ENTREGAS (una por despacho; acá viven las etapas) ─────────────
CREATE TABLE IF NOT EXISTS otif_entregas (
  entrega          TEXT PRIMARY KEY,
  doc_vtas         TEXT NOT NULL REFERENCES otif_pedidos(doc_vtas) ON DELETE CASCADE,
  almacen          TEXT,
  puesto_exped     TEXT,
  cond_real        TEXT,
  ts_creacion      TEXT,
  ts_preparacion   TEXT,
  ts_control       TEXT,
  ts_empaque       TEXT,
  ts_factura       TEXT,
  nro_factura      TEXT,
  ts_transporte    TEXT,
  ts_manifiesto    TEXT,
  nro_manifiesto   TEXT,
  transporte       TEXT,
  ts_entrega       TEXT,
  ts_ult_etapa     TEXT,
  ult_etapa        INTEGER,          -- 2 control, 3 empaque, 4 chofer, 5 registrada, 6 no entregado
  etapa_desc       TEXT,
  motivo_etapa     TEXT,
  usuario_control  TEXT,
  usuario_empaque  TEXT,
  usuario_transp   TEXT,
  usuario_entrega  TEXT,
  bultos           INTEGER,
  importacion_id   TEXT REFERENCES otif_importaciones(id) ON DELETE SET NULL,
  actualizado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_otif_entregas_pedido  ON otif_entregas (doc_vtas);
CREATE INDEX IF NOT EXISTS idx_otif_entregas_entrega ON otif_entregas (ts_entrega);
CREATE INDEX IF NOT EXISTS idx_otif_entregas_import  ON otif_entregas (importacion_id);

-- ── 5. MATERIALES (catálogo) ─────────────────────────────────────────
-- es_produccion (regex en Postgres) no se usaba: la vista calcula n_prod con LIKE.
CREATE TABLE IF NOT EXISTS otif_materiales (
  material    TEXT PRIMARY KEY,
  descripcion TEXT,
  jerarquia   TEXT
);

-- ── 6. LÍNEAS (pedido + posición; base del "completo") ───────────────
-- entrega NULL = la línea nunca se entregó.
CREATE TABLE IF NOT EXISTS otif_lineas (
  doc_vtas        TEXT NOT NULL REFERENCES otif_pedidos(doc_vtas) ON DELETE CASCADE,
  pos             INTEGER NOT NULL,
  entrega         TEXT,
  material        TEXT,
  unidad          TEXT,
  cant_pedida     REAL NOT NULL DEFAULT 0,
  cant_entregada  REAL NOT NULL DEFAULT 0,
  cant_facturada  REAL NOT NULL DEFAULT 0,
  precio          REAL NOT NULL DEFAULT 0,
  desc_pct        REAL NOT NULL DEFAULT 0,
  motivo_rechazo  TEXT,
  importacion_id  TEXT REFERENCES otif_importaciones(id) ON DELETE SET NULL,
  PRIMARY KEY (doc_vtas, pos)
);
CREATE INDEX IF NOT EXISTS idx_otif_lineas_entrega ON otif_lineas (entrega);
CREATE INDEX IF NOT EXISTS idx_otif_lineas_import  ON otif_lineas (importacion_id);

-- ── 7. CONFIGURACIÓN (una sola fila, editable desde Parámetros) ──────
CREATE TABLE IF NOT EXISTS otif_config (
  id              INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  data            TEXT NOT NULL CHECK (json_valid(data)),
  actualizado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  actualizado_por TEXT
);

-- ── VISTA otif_v_pedidos (una fila por pedido; lo que lee la pantalla) ─
-- En Postgres usaba LATERAL + mode() + regex. Acá: subconsultas correlacionadas
-- (cada una va por el índice de doc_vtas), así el filtro por fecha_carga usa
-- idx_otif_pedidos_carga y solo se agregan los pedidos del rango pedido.
--  · n_prod: material ~* '^LA.*FAA?$'  →  LIKE 'LA%FA' OR LIKE 'LA%FAA'
--    (LIKE ya no distingue mayúsculas en ASCII)
--  · almacen: el más frecuente; empate → el menor (igual que mode()).
DROP VIEW IF EXISTS otif_v_pedidos;
CREATE VIEW otif_v_pedidos AS
SELECT
  p.doc_vtas,
  p.fecha_carga,
  p.clase_doc,
  p.cond_exp,
  p.region_cod,
  r.nombre                                     AS region_nombre,
  coalesce(r.departamento, 'Sin departamento') AS departamento,
  coalesce(r.zona, 'Sin zona')                 AS zona,
  p.cliente_cod,
  p.cliente_nombre,
  p.grupo_cliente,
  p.vendedor_cod,
  p.vendedor_nombre,
  p.estado,
  -- líneas
  (SELECT count(*) FROM otif_lineas x WHERE x.doc_vtas = p.doc_vtas) AS n_lineas,
  (SELECT count(*) FROM otif_lineas x WHERE x.doc_vtas = p.doc_vtas
      AND x.entrega IS NOT NULL AND x.cant_facturada >= x.cant_pedida) AS n_completas,
  (SELECT count(*) FROM otif_lineas x WHERE x.doc_vtas = p.doc_vtas AND x.entrega IS NULL) AS n_sin_entrega,
  (SELECT CAST(round(sum(x.cant_pedida * x.precio * (1 - x.desc_pct / 100.0))) AS INTEGER)
     FROM otif_lineas x WHERE x.doc_vtas = p.doc_vtas) AS monto_pedido,
  (SELECT count(*) FROM otif_lineas x WHERE x.doc_vtas = p.doc_vtas
      AND (x.material LIKE 'LA%FA' OR x.material LIKE 'LA%FAA')) AS n_prod,
  -- entregas
  (SELECT count(*) FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS n_entregas,
  (SELECT count(y.ts_entrega) FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS n_entregadas,
  (SELECT count(*) FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas AND y.ult_etapa = 6) AS n_no_entregado,
  (SELECT y.almacen FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas AND y.almacen IS NOT NULL
     GROUP BY y.almacen ORDER BY count(*) DESC, y.almacen LIMIT 1) AS almacen,
  (SELECT min(y.ts_factura)    FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_factura,
  (SELECT min(y.ts_creacion)   FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_creacion,
  (SELECT min(y.ts_control)    FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_control,
  (SELECT min(y.ts_empaque)    FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_empaque,
  (SELECT min(y.ts_transporte) FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_transporte,
  (SELECT max(y.ts_entrega)    FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_entrega,
  (SELECT min(y.ult_etapa)     FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ult_etapa,
  (SELECT min(y.ts_entrega)    FROM otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_entrega_primera
FROM otif_pedidos p
LEFT JOIN otif_regiones r ON r.region_cod = p.region_cod;
