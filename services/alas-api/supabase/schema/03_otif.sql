-- =====================================================================
-- ALAS · otif (Reporte OTIF, módulo "productividad-picking")
-- → Postgres (Supabase) · schema otif
-- Esquema final de migrations-otif/0001_schema.sql (D1/SQLite), con la
-- vista otif_v_pedidos. Fechas-hora: text ISO UTC; JSON: text.
-- =====================================================================

CREATE SCHEMA IF NOT EXISTS otif;

-- json_valid() de SQLite: true si el texto es JSON válido (NULL → NULL).
CREATE OR REPLACE FUNCTION otif.json_valid(t text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path = '' AS $$
BEGIN
  PERFORM t::json;
  RETURN true;
EXCEPTION WHEN others THEN
  RETURN false;
END $$;

-- ── 1. IMPORTACIONES (cada Excel subido) ─────────────────────────────
CREATE TABLE IF NOT EXISTS otif.otif_importaciones (
  id             text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  archivo        text,
  cargado_en     text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  cargado_por    text,
  filas          bigint NOT NULL DEFAULT 0,
  pedidos        bigint NOT NULL DEFAULT 0,
  entregas       bigint NOT NULL DEFAULT 0,
  pedidos_nuevos bigint NOT NULL DEFAULT 0,
  carga_desde    text,               -- 'YYYY-MM-DD'
  carga_hasta    text
);
CREATE INDEX IF NOT EXISTS idx_otif_importaciones_cargado ON otif.otif_importaciones (cargado_en);

-- ── 2. REGIONES (Region SAP → departamento → zona) ───────────────────
CREATE TABLE IF NOT EXISTS otif.otif_regiones (
  region_cod   text PRIMARY KEY,     -- 'S11'
  nombre       text NOT NULL,        -- 'LUQUE'
  departamento text NOT NULL,
  zona         text NOT NULL         -- 'Capital' | 'Interior'
);

-- ── 3. PEDIDOS ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS otif.otif_pedidos (
  doc_vtas        text PRIMARY KEY,
  fecha_carga     text NOT NULL,     -- inicio del reloj (ISO UTC)
  clase_doc       text,
  cond_exp        text,
  cond_pago       text,
  region_cod      text,
  cliente_cod     text,
  cliente_nombre  text,
  grupo_cliente   text,
  vendedor_cod    text,
  vendedor_nombre text,
  grupo_vendedor  text,
  oficina_venta   text,
  sector          text,
  creado_por      text,
  motivo_pedido   text,
  ped_cliente     text,
  estado          text,
  importacion_id  text REFERENCES otif.otif_importaciones(id) ON DELETE SET NULL,
  actualizado_en  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_otif_pedidos_carga  ON otif.otif_pedidos (fecha_carga);
CREATE INDEX IF NOT EXISTS idx_otif_pedidos_region ON otif.otif_pedidos (region_cod);
CREATE INDEX IF NOT EXISTS idx_otif_pedidos_import ON otif.otif_pedidos (importacion_id);

-- ── 4. ENTREGAS (una por despacho; acá viven las etapas) ─────────────
CREATE TABLE IF NOT EXISTS otif.otif_entregas (
  entrega          text PRIMARY KEY,
  doc_vtas         text NOT NULL REFERENCES otif.otif_pedidos(doc_vtas) ON DELETE CASCADE,
  almacen          text,
  puesto_exped     text,
  cond_real        text,
  ts_creacion      text,
  ts_preparacion   text,
  ts_control       text,
  ts_empaque       text,
  ts_factura       text,
  nro_factura      text,
  ts_transporte    text,
  ts_manifiesto    text,
  nro_manifiesto   text,
  transporte       text,
  ts_entrega       text,
  ts_ult_etapa     text,
  ult_etapa        bigint,           -- 2 control, 3 empaque, 4 chofer, 5 registrada, 6 no entregado
  etapa_desc       text,
  motivo_etapa     text,
  usuario_control  text,
  usuario_empaque  text,
  usuario_transp   text,
  usuario_entrega  text,
  bultos           bigint,
  importacion_id   text REFERENCES otif.otif_importaciones(id) ON DELETE SET NULL,
  actualizado_en   text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_otif_entregas_pedido  ON otif.otif_entregas (doc_vtas);
CREATE INDEX IF NOT EXISTS idx_otif_entregas_entrega ON otif.otif_entregas (ts_entrega);
CREATE INDEX IF NOT EXISTS idx_otif_entregas_import  ON otif.otif_entregas (importacion_id);

-- ── 5. MATERIALES (catálogo) ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS otif.otif_materiales (
  material    text PRIMARY KEY,
  descripcion text,
  jerarquia   text
);

-- ── 6. LÍNEAS (pedido + posición; base del "completo") ───────────────
-- entrega NULL = la línea nunca se entregó.
CREATE TABLE IF NOT EXISTS otif.otif_lineas (
  doc_vtas        text NOT NULL REFERENCES otif.otif_pedidos(doc_vtas) ON DELETE CASCADE,
  pos             bigint NOT NULL,
  entrega         text,
  material        text,
  unidad          text,
  cant_pedida     double precision NOT NULL DEFAULT 0,
  cant_entregada  double precision NOT NULL DEFAULT 0,
  cant_facturada  double precision NOT NULL DEFAULT 0,
  precio          double precision NOT NULL DEFAULT 0,
  desc_pct        double precision NOT NULL DEFAULT 0,
  motivo_rechazo  text,
  importacion_id  text REFERENCES otif.otif_importaciones(id) ON DELETE SET NULL,
  PRIMARY KEY (doc_vtas, pos)
);
CREATE INDEX IF NOT EXISTS idx_otif_lineas_entrega ON otif.otif_lineas (entrega);
CREATE INDEX IF NOT EXISTS idx_otif_lineas_import  ON otif.otif_lineas (importacion_id);

-- ── 7. CONFIGURACIÓN (una sola fila, editable desde Parámetros) ──────
CREATE TABLE IF NOT EXISTS otif.otif_config (
  id              bigint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  data            text NOT NULL CHECK (otif.json_valid(data)),
  actualizado_en  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  actualizado_por text
);

-- ── VISTA otif_v_pedidos (una fila por pedido; lo que lee la pantalla) ─
-- Traducción literal de la vista SQLite (subconsultas correlacionadas por
-- doc_vtas, así el filtro por fecha_carga usa idx_otif_pedidos_carga):
--  · n_prod: SQLite LIKE no distingue mayúsculas → ILIKE.
--  · monto_pedido: SQLite round() redondea .5 alejándose de 0 → round(numeric).
--  · almacen: el más frecuente; empate → el menor en orden binario (COLLATE "C").
--  · security_invoker: la vista respeta los permisos/RLS de quien consulta.
DROP VIEW IF EXISTS otif.otif_v_pedidos;
CREATE VIEW otif.otif_v_pedidos WITH (security_invoker = true) AS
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
  (SELECT count(*) FROM otif.otif_lineas x WHERE x.doc_vtas = p.doc_vtas) AS n_lineas,
  (SELECT count(*) FROM otif.otif_lineas x WHERE x.doc_vtas = p.doc_vtas
      AND x.entrega IS NOT NULL AND x.cant_facturada >= x.cant_pedida) AS n_completas,
  (SELECT count(*) FROM otif.otif_lineas x WHERE x.doc_vtas = p.doc_vtas AND x.entrega IS NULL) AS n_sin_entrega,
  (SELECT round((sum(x.cant_pedida * x.precio * (1 - x.desc_pct / 100.0)))::numeric)::bigint
     FROM otif.otif_lineas x WHERE x.doc_vtas = p.doc_vtas) AS monto_pedido,
  (SELECT count(*) FROM otif.otif_lineas x WHERE x.doc_vtas = p.doc_vtas
      AND (x.material ILIKE 'LA%FA' OR x.material ILIKE 'LA%FAA')) AS n_prod,
  -- entregas
  (SELECT count(*) FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS n_entregas,
  (SELECT count(y.ts_entrega) FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS n_entregadas,
  (SELECT count(*) FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas AND y.ult_etapa = 6) AS n_no_entregado,
  (SELECT y.almacen FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas AND y.almacen IS NOT NULL
     GROUP BY y.almacen ORDER BY count(*) DESC, y.almacen COLLATE "C" LIMIT 1) AS almacen,
  (SELECT min(y.ts_factura)    FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_factura,
  (SELECT min(y.ts_creacion)   FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_creacion,
  (SELECT min(y.ts_control)    FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_control,
  (SELECT min(y.ts_empaque)    FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_empaque,
  (SELECT min(y.ts_transporte) FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_transporte,
  (SELECT max(y.ts_entrega)    FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_entrega,
  (SELECT min(y.ult_etapa)     FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ult_etapa,
  (SELECT min(y.ts_entrega)    FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_entrega_primera
FROM otif.otif_pedidos p
LEFT JOIN otif.otif_regiones r ON r.region_cod = p.region_cod;

-- ── Seguridad Supabase (ver 00_core.sql) ──────────────────────────────
ALTER TABLE otif.otif_importaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_regiones      ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_pedidos       ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_entregas      ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_materiales    ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_lineas        ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_config        ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA otif FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA otif FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA otif FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA otif FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA otif REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA otif REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA otif REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END $$;
