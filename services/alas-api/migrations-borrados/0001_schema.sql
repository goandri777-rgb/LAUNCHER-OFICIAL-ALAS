-- =====================================================================
-- ALAS · alas-borrados (Cloudflare D1 / SQLite) — Items Borrados + Picking
-- Port del esquema de Supabase (proyecto zglcxunmohgtnwhwuhoq), inferido del
-- código de la app + crear_tabla_stock.sql + update_rpc_almacen.sql.
-- uuid → TEXT hex; timestamptz → TEXT ISO UTC; boolean → INTEGER 0/1;
-- numeric → REAL. La API (src/data/modules/borrados.js) hace las conversiones.
-- Sin tabla usuarios: la sesión y los roles vienen del launcher ALAS.
-- =====================================================================

PRAGMA foreign_keys = ON;

-- ── Items borrados (pedidos con ítems eliminados a recuperar) ────────
CREATE TABLE IF NOT EXISTS items_borrados (
  id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  fecha_carga       TEXT,                 -- ISO UTC
  vendedor_externo  TEXT,
  vendedor_interno  TEXT,
  solic             TEXT,
  nombre            TEXT,                 -- cliente
  doc_vtas          TEXT,
  material          TEXT,
  denominacion      TEXT,
  status            TEXT,
  motiv_rech        TEXT,
  descr_mot_rech    TEXT,
  almacen           TEXT,
  fecha_recibido    TEXT,                 -- ISO UTC
  cond_exp          TEXT,
  presentacion      TEXT,
  cantidad_recibida REAL,
  cantidad_pedido   REAL,
  cant_fact         REAL,
  total_importe     REAL,
  estado            TEXT NOT NULL DEFAULT 'pendiente'
                    CHECK (estado IN ('pendiente','recuperado','no_recuperado','contabilizado','facturado','items_borrado','sin_stock')),
  recuperado_por    TEXT,
  incidencia        TEXT,
  motivo_rechazo    TEXT,
  factura           TEXT,
  obs_gestion       TEXT,
  fecha_gestion     TEXT,                 -- ISO UTC (fecha-hora real de la gestión)
  fecha_fact        TEXT,                 -- ISO UTC (fecha de factura del Excel)
  borrado_num       INTEGER,
  -- Columnas heredadas (stock por almacén); la app las lee como respaldo.
  stock_ldal        REAL,
  stock_ldfa        REAL,
  stock_ldlq        REAL,
  stock_lftd        REAL,
  stock_total       REAL,
  created_at        TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_ib_estado          ON items_borrados(estado);
CREATE INDEX IF NOT EXISTS idx_ib_doc_vtas        ON items_borrados(doc_vtas);
CREATE INDEX IF NOT EXISTS idx_ib_fecha_carga     ON items_borrados(fecha_carga);
CREATE INDEX IF NOT EXISTS idx_ib_estado_gestion  ON items_borrados(estado, fecha_gestion);
CREATE INDEX IF NOT EXISTS idx_ib_estado_fact     ON items_borrados(estado, fecha_fact);
CREATE INDEX IF NOT EXISTS idx_ib_fecha_gestion   ON items_borrados(fecha_gestion);
CREATE INDEX IF NOT EXISTS idx_ib_vendedor        ON items_borrados(vendedor_externo);
CREATE INDEX IF NOT EXISTS idx_ib_almacen         ON items_borrados(almacen);
CREATE INDEX IF NOT EXISTS idx_ib_recuperado_por  ON items_borrados(recuperado_por);

-- ── Stock por material y almacén (se reemplaza completo en cada import) ──
CREATE TABLE IF NOT EXISTS stock (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  material    TEXT NOT NULL,
  descripcion TEXT,
  almacen     TEXT NOT NULL,
  cantidad    REAL DEFAULT 0,
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (material, almacen)
);
CREATE INDEX IF NOT EXISTS idx_stock_material ON stock(material);

-- ── Catálogo de materiales (marca / grupo / familia) ─────────────────
CREATE TABLE IF NOT EXISTS catalogo_materiales (
  material TEXT PRIMARY KEY,
  marca    TEXT,
  grupo    TEXT,
  familia  TEXT
);

-- =====================================================================
-- Productividad Picking (sub-módulo embebido en picking/)
-- =====================================================================
CREATE TABLE IF NOT EXISTS preparadores (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo         TEXT NOT NULL UNIQUE,
  nombre         TEXT,
  avatar_type    TEXT DEFAULT 'preset',
  avatar_value   TEXT DEFAULT 'avatar1',   -- preset o data URL base64 (~30 KB)
  meta_monto_mes REAL DEFAULT 18000000,
  meta_items_mes REAL DEFAULT 1600,
  categoria      TEXT DEFAULT 'JUNIOR',
  activo         INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  created_at     TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_preparadores_activo ON preparadores(activo, nombre);

CREATE TABLE IF NOT EXISTS importaciones (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  periodo            TEXT NOT NULL,         -- 'YYYY-MM'
  nombre_archivo     TEXT,
  total_monto        REAL DEFAULT 0,
  total_items        REAL DEFAULT 0,
  total_lineas       REAL DEFAULT 0,
  total_pedidos      REAL DEFAULT 0,
  total_preparadores INTEGER DEFAULT 0,
  fecha_carga        TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_importaciones_periodo ON importaciones(periodo);
CREATE INDEX IF NOT EXISTS idx_importaciones_fecha   ON importaciones(fecha_carga);

CREATE TABLE IF NOT EXISTS productividad (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  importacion_id    INTEGER NOT NULL REFERENCES importaciones(id) ON DELETE CASCADE,
  periodo           TEXT NOT NULL,
  preparador_codigo TEXT,
  preparador_nombre TEXT,
  lineas            REAL DEFAULT 0,
  items             REAL DEFAULT 0,
  monto             REAL DEFAULT 0,
  pedidos           REAL DEFAULT 0,
  ticket_promedio   REAL DEFAULT 0,
  items_por_pedido  REAL DEFAULT 0,
  created_at        TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_productividad_imp     ON productividad(importacion_id);
CREATE INDEX IF NOT EXISTS idx_productividad_periodo ON productividad(periodo);

-- 1º en llegar al 100% de la meta, por período y categoría (se fija una vez).
CREATE TABLE IF NOT EXISTS premios_primero (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  periodo           TEXT NOT NULL,
  categoria         TEXT NOT NULL,
  preparador_codigo TEXT,
  preparador_nombre TEXT,
  meta_pct          REAL DEFAULT 0,
  created_at        TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (periodo, categoria)
);
