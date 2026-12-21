-- Alcances por usuario dentro de un módulo (src/lib/scopes.js).
-- Hoy: 'calendario-almacenes' = almacenes del Calendario de tareas que puede usar.
-- value: lista JSON de los habilitados. Sin fila = sin restricción (ve todo).
CREATE TABLE IF NOT EXISTS user_scopes (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope      TEXT NOT NULL,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, scope)
);
