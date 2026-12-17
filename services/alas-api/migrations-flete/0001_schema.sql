-- =====================================================================
-- ALAS · alas-flete (Cloudflare D1 / SQLite) — Calculadora de flete
-- Port de schema.sql + camiones-segmento.sql + repartidores.sql +
-- unificacion.sql + facturas-semana.sql + facturas-motivo.sql (Supabase).
-- Columnas jsonb → TEXT con JSON; boolean → INTEGER 0/1. La API convierte.
-- =====================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS transportistas (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT NOT NULL,
  activo     INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS camiones (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  transportista_id INTEGER REFERENCES transportistas(id) ON DELETE CASCADE,
  descripcion      TEXT NOT NULL,
  tipo             TEXT NOT NULL DEFAULT 'km',
  precio           REAL NOT NULL DEFAULT 0,
  last_km          REAL NOT NULL DEFAULT 0,
  segmento         TEXT NOT NULL DEFAULT 'local' CHECK (segmento IN ('local','interior','servicios')),
  created_at       TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_camiones_ts ON camiones(transportista_id);

CREATE TABLE IF NOT EXISTS repartos (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha                TEXT,                 -- YYYY-MM-DD
  semana_desde         TEXT,
  semana_hasta         TEXT,
  transportista_id     INTEGER,
  transportista_nombre TEXT,
  camion_id            INTEGER,
  camion_descripcion   TEXT,
  km                   REAL DEFAULT 0,
  precio               REAL DEFAULT 0,
  tipo                 TEXT,
  total_flete          REAL DEFAULT 0,
  total_monto          REAL DEFAULT 0,
  inc_total            REAL,
  gasto_permitido      REAL DEFAULT 0,
  diferencia           REAL DEFAULT 0,
  zona                 TEXT,
  clientes             TEXT DEFAULT '[]',    -- JSON
  estado               TEXT NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta','auditoria')),
  factura_id           INTEGER,
  created_at           TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_repartos_fecha ON repartos(fecha);
CREATE INDEX IF NOT EXISTS idx_repartos_semana ON repartos(semana_desde);

CREATE TABLE IF NOT EXISTS repartidores (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT NOT NULL UNIQUE,
  activo     INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS fact_facturas (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  nro                   TEXT,
  fecha                 TEXT,
  transportadora_id     INTEGER,
  transportadora_nombre TEXT,
  monto                 REAL DEFAULT 0,
  semana_desde          TEXT,
  semana_hasta          TEXT,
  planilla_id           INTEGER,             -- ref lógica → repartos.id
  motivo_cambio         TEXT,
  motivo_nota           TEXT,
  cambiada_at           TEXT,
  cambios               TEXT DEFAULT '[]',   -- JSON
  created_at            TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_fact_facturas_planilla ON fact_facturas(planilla_id);
CREATE INDEX IF NOT EXISTS idx_fact_facturas_semana ON fact_facturas(semana_desde);
CREATE INDEX IF NOT EXISTS idx_fact_facturas_motivo ON fact_facturas(motivo_cambio);

CREATE TABLE IF NOT EXISTS fact_audit (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ts          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  accion      TEXT NOT NULL,
  usuario     TEXT,
  detalle     TEXT,
  chips       TEXT DEFAULT '[]',             -- JSON (antes text[])
  planilla_id INTEGER,
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_fact_audit_ts ON fact_audit(ts DESC);
CREATE INDEX IF NOT EXISTS idx_fact_audit_planilla ON fact_audit(planilla_id);

CREATE TABLE IF NOT EXISTS fact_reporte (
  mes        TEXT PRIMARY KEY,                -- YYYY-MM
  data       TEXT NOT NULL DEFAULT '{}',      -- JSON
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS servicios_catalogo (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT NOT NULL,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Catálogo de clientes para el autocompletado (se importa, la app solo lee).
CREATE TABLE IF NOT EXISTS clientes (
  cod_cliente TEXT PRIMARY KEY,
  nom_cliente TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_clientes_nom ON clientes(nom_cliente);
