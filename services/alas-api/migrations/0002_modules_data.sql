-- Versiones por tabla de datos de módulo: el cliente las consulta cada pocos
-- segundos para refrescar pantallas ("tiempo real" sin WebSockets).
CREATE TABLE IF NOT EXISTS data_versions (
  module     TEXT NOT NULL,
  tbl        TEXT NOT NULL,
  version    INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (module, tbl)
);

-- Módulo Personal (Vacaciones, Estibadores FOX, Horarios y Estibadores BG del
-- lado ALAS). Antes usaba la clave histórica 'calendario'.
INSERT OR IGNORE INTO modules (id, key, name, url, is_active, sort_order) VALUES
  (lower(hex(randomblob(16))), 'personal', 'Personal · Vacaciones · Estibadores', '', 0, 5);
