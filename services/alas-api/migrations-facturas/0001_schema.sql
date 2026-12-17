-- =====================================================================
-- ALAS · alas-facturas (Cloudflare D1 / SQLite) — Control de Facturas
-- Port de schema.sql + sql_registro_entregas.sql (Supabase). Las tablas
-- viejas fact_* (drop-old.sql) no se migran: el módulo viejo no se usa.
-- jsonb → TEXT con JSON · timestamptz → TEXT ISO UTC · date → 'YYYY-MM-DD'.
-- Los permisos (antes RLS anon) los pone el registro de alas-api.
-- =====================================================================

-- Snapshot ya procesado del Excel SAP: 1 fila por (anio, mes).
CREATE TABLE IF NOT EXISTS tablero_snapshot (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  anio       INTEGER NOT NULL,
  mes        INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  snapshot   TEXT NOT NULL CHECK (json_valid(snapshot)),   -- JSON (~400 KB)
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (anio, mes)
);
CREATE INDEX IF NOT EXISTS idx_tablero_snapshot_updated ON tablero_snapshot(updated_at DESC);

-- Feriados compartidos por todo el equipo.
CREATE TABLE IF NOT EXISTS feriados (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha       TEXT NOT NULL UNIQUE,                         -- YYYY-MM-DD
  descripcion TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Registro de entregas (pickeo): la entrega es ÚNICA para siempre. El UNIQUE
-- es la garantía real ante dos usuarios escaneando a la vez (→ 23505).
CREATE TABLE IF NOT EXISTS registro_entregas (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  entrega           TEXT NOT NULL UNIQUE,                   -- TRIM + MAYÚSCULAS
  estado            TEXT NOT NULL DEFAULT 'REGISTRADO',
  registrado_por    TEXT,
  registrado_por_id TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_registro_entregas_created ON registro_entregas(created_at DESC);
