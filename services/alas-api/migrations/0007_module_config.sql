-- Configuración compartida de un módulo, con historial (src/modules/waretrack.js).
-- Hoy: module 'waretrack', key 'predio' = plano del predio, vistas de cámara de inicio y luz
-- con que abre el mapa 3D para todos. Cada guardado es una fila nueva; se conservan las últimas 20.
CREATE TABLE IF NOT EXISTS module_config (
  module          TEXT NOT NULL,
  key             TEXT NOT NULL,
  version         INTEGER NOT NULL,
  value           TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  updated_by      TEXT,
  updated_by_name TEXT,
  PRIMARY KEY (module, key, version)
);
