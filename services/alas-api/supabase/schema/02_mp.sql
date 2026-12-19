-- =====================================================================
-- ALAS · mp (Monitoreo de pedidos) → Postgres (Supabase) · schema mp
-- Esquema final de migrations-mp/0001_initial.sql + 0002_mp_v2.sql (D1/SQLite).
-- Base ya creada: aplicar supabase/migraciones/2026-12-18_mp_v2.sql (idempotente).
-- Días = número de día (bigint); importes PYG enteros (bigint).
-- =====================================================================

CREATE SCHEMA IF NOT EXISTS mp;

CREATE TABLE IF NOT EXISTS mp.mp_importaciones (
  id                   text PRIMARY KEY,
  file_name            text NOT NULL,
  source_sha256        text,
  report_day           bigint NOT NULL,
  source_model_version bigint NOT NULL DEFAULT 1,
  status               text NOT NULL DEFAULT 'staging'
                       CHECK (status IN ('staging', 'active', 'superseded', 'failed')),
  uploaded_by          text,
  source_row_count     bigint NOT NULL DEFAULT 0 CHECK (source_row_count >= 0),
  warning_count        bigint NOT NULL DEFAULT 0 CHECK (warning_count >= 0),
  created_at           text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  activated_at         text,
  -- v2 (migrations-mp/0002): conteos esperados de la importación por partes
  blk_row_count        bigint NOT NULL DEFAULT 0 CHECK (blk_row_count >= 0),
  entregas_count       bigint NOT NULL DEFAULT 0 CHECK (entregas_count >= 0)
);

-- Una sola importación activa (índice único parcial, igual que en SQLite).
CREATE UNIQUE INDEX IF NOT EXISTS mp_one_active_import
  ON mp.mp_importaciones (status)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS mp_importaciones_report_day
  ON mp.mp_importaciones (report_day DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS mp.mp_pedido_items (
  import_id             text NOT NULL REFERENCES mp.mp_importaciones(id) ON DELETE CASCADE,
  source_row            bigint NOT NULL CHECK (source_row > 0),
  pedido                text NOT NULL,
  entrega               text NOT NULL DEFAULT '',
  etapa                 bigint NOT NULL DEFAULT 0,
  pendiente             smallint NOT NULL CHECK (pendiente IN (0, 1)),
  fecha_factura_dia     bigint,
  hora_factura_seg      bigint,
  cliente_codigo        text NOT NULL,
  almacen               text NOT NULL DEFAULT '',
  fecha_creacion_dia    bigint,
  hora_creacion_seg     bigint,
  clase_documento       text NOT NULL DEFAULT '',
  condicion_expedicion  text NOT NULL DEFAULT '',
  material              text NOT NULL DEFAULT '',
  cantidad              double precision NOT NULL DEFAULT 0,
  importe_pyg           bigint NOT NULL DEFAULT 0,
  vendedor_externo      text NOT NULL DEFAULT '',
  vendedor_interno      text NOT NULL DEFAULT '',
  zona                  text NOT NULL DEFAULT '',
  peso                  double precision NOT NULL DEFAULT 0,
  fecha_transporte_dia  bigint,
  repartidor            text NOT NULL DEFAULT '',
  -- v2 (migrations-mp/0002). conjunto 'blk' = pendiente de autorizar
  -- (bloqueo: 1 crédito, 2 descuento, 3 ambos); sus filas usan source_row = 1.000.000 + posición.
  cantidad_contabilizada double precision,
  factura               text NOT NULL DEFAULT '',
  conjunto              text NOT NULL DEFAULT 'ped' CHECK (conjunto IN ('ped', 'blk')),
  bloqueo               bigint NOT NULL DEFAULT 0 CHECK (bloqueo BETWEEN 0 AND 3),
  motivo_rechazo        text NOT NULL DEFAULT '',
  -- fecha de etapa (día): et 4/5/6 transporte ?? empaque ?? factura; et 2/3 empaque ?? entrega ?? factura; resto entrega ?? creación
  fecha_etapa_dia       bigint,
  PRIMARY KEY (import_id, source_row)
);

CREATE INDEX IF NOT EXISTS mp_pedido_items_import_pedido
  ON mp.mp_pedido_items (import_id, pedido);
CREATE INDEX IF NOT EXISTS mp_pedido_items_import_cliente
  ON mp.mp_pedido_items (import_id, cliente_codigo);
CREATE INDEX IF NOT EXISTS mp_pedido_items_import_pendiente
  ON mp.mp_pedido_items (import_id, pendiente, almacen);
CREATE INDEX IF NOT EXISTS mp_pedido_items_import_transporte
  ON mp.mp_pedido_items (import_id, fecha_transporte_dia, repartidor);
CREATE INDEX IF NOT EXISTS mp_pedido_items_import_conjunto
  ON mp.mp_pedido_items (import_id, conjunto, source_row);

-- Entregas ya entregadas hace más de 7 días (escáner). Solo se leen las de la carga activa.
CREATE TABLE IF NOT EXISTS mp.mp_entregas_historicas (
  import_id             text NOT NULL REFERENCES mp.mp_importaciones(id) ON DELETE CASCADE,
  entrega               text NOT NULL,
  pedido                text NOT NULL DEFAULT '',
  cliente_codigo        text NOT NULL DEFAULT '',
  vendedor_externo      text NOT NULL DEFAULT '',
  almacen               text NOT NULL DEFAULT '',
  clase_documento       text NOT NULL DEFAULT '',
  condicion_expedicion  text NOT NULL DEFAULT '',
  fecha_factura_dia     bigint,
  hora_factura_seg      bigint,
  fecha_transporte_dia  bigint,
  repartidor            text NOT NULL DEFAULT '',
  fecha_creacion_dia    bigint,
  hora_creacion_seg     bigint,
  factura               text NOT NULL DEFAULT '',
  PRIMARY KEY (import_id, entrega)
);

CREATE TABLE IF NOT EXISTS mp.mp_entregas_historicas_items (
  import_id              text NOT NULL,
  entrega                text NOT NULL,
  linea                  bigint NOT NULL CHECK (linea > 0),
  material               text NOT NULL DEFAULT '',
  cantidad               double precision NOT NULL DEFAULT 0,
  cantidad_contabilizada double precision,
  importe_pyg            bigint NOT NULL DEFAULT 0,
  peso                   double precision NOT NULL DEFAULT 0,
  PRIMARY KEY (import_id, entrega, linea),
  FOREIGN KEY (import_id, entrega) REFERENCES mp.mp_entregas_historicas (import_id, entrega) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS mp.mp_clientes_snapshot (
  import_id          text NOT NULL REFERENCES mp.mp_importaciones(id) ON DELETE CASCADE,
  codigo             text NOT NULL,
  nombre             text NOT NULL DEFAULT '',
  ciudad             text NOT NULL DEFAULT '',
  departamento       text NOT NULL DEFAULT '',
  vendedor_asignado  text NOT NULL DEFAULT '',
  PRIMARY KEY (import_id, codigo)
);

CREATE TABLE IF NOT EXISTS mp.mp_materiales_snapshot (
  import_id    text NOT NULL REFERENCES mp.mp_importaciones(id) ON DELETE CASCADE,
  codigo       text NOT NULL,
  descripcion  text NOT NULL DEFAULT '',
  PRIMARY KEY (import_id, codigo)
);

CREATE TABLE IF NOT EXISTS mp.mp_facturacion_diaria (
  import_id       text NOT NULL REFERENCES mp.mp_importaciones(id) ON DELETE CASCADE,
  dia             bigint NOT NULL,
  grupo_almacen   text NOT NULL CHECK (grupo_almacen IN ('ferreteria', 'hierros', 'otros')),
  clase_factura   text NOT NULL DEFAULT '',
  importe_pyg     bigint NOT NULL DEFAULT 0,
  cantidad_docs   bigint NOT NULL DEFAULT 0 CHECK (cantidad_docs >= 0),
  PRIMARY KEY (import_id, dia, grupo_almacen, clase_factura)
);

CREATE TABLE IF NOT EXISTS mp.mp_ventas_diarias (
  import_id       text NOT NULL REFERENCES mp.mp_importaciones(id) ON DELETE CASCADE,
  dia             bigint NOT NULL,
  grupo_almacen   text NOT NULL CHECK (grupo_almacen IN ('ferreteria', 'hierros', 'otros')),
  importe_pyg     bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (import_id, dia, grupo_almacen)
);

CREATE TABLE IF NOT EXISTS mp.mp_metas_mensuales (
  import_id       text NOT NULL REFERENCES mp.mp_importaciones(id) ON DELETE CASCADE,
  anio            bigint NOT NULL CHECK (anio BETWEEN 2000 AND 2200),
  mes             bigint NOT NULL CHECK (mes BETWEEN 1 AND 12),
  grupo_almacen   text NOT NULL CHECK (grupo_almacen IN ('ferreteria', 'hierros', 'total')),
  importe_pyg     bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (import_id, anio, mes, grupo_almacen)
);

CREATE TABLE IF NOT EXISTS mp.mp_decisiones_envio (
  decision_key    text PRIMARY KEY,
  cliente_codigo  text NOT NULL,
  fecha_carga_dia bigint,
  carga_bucket    text,
  decision        text NOT NULL CHECK (decision IN ('cons', 'par', 'esp', 'comp')),
  actualizado_por text,
  actualizado_en  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  CHECK (fecha_carga_dia IS NOT NULL OR carga_bucket IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS mp_decisiones_cliente
  ON mp.mp_decisiones_envio (cliente_codigo, fecha_carga_dia);

CREATE TABLE IF NOT EXISTS mp.mp_programacion_fabrica (
  pedido               text NOT NULL,
  material             text NOT NULL,
  fecha_compromiso_dia bigint NOT NULL,
  actualizado_por      text,
  actualizado_en       text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  PRIMARY KEY (pedido, material)
);

CREATE INDEX IF NOT EXISTS mp_programacion_fabrica_fecha
  ON mp.mp_programacion_fabrica (fecha_compromiso_dia);

CREATE TABLE IF NOT EXISTS mp.mp_feriados (
  dia             text PRIMARY KEY CHECK (length(dia) = 10),
  descripcion     text NOT NULL DEFAULT '',
  actualizado_por text,
  actualizado_en  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

-- ── Seguridad Supabase (ver 00_core.sql) ──────────────────────────────
ALTER TABLE mp.mp_importaciones        ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_pedido_items         ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_clientes_snapshot    ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_materiales_snapshot  ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_facturacion_diaria   ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_ventas_diarias       ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_metas_mensuales      ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_decisiones_envio     ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_programacion_fabrica ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_feriados             ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_entregas_historicas       ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_entregas_historicas_items ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA mp FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA mp FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA mp FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA mp FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA mp REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA mp REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA mp REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END $$;
