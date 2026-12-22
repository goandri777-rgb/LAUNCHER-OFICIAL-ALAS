-- Grupos con título de "Carga de facturas" (los arma un administrador en la app).
-- claves: JSON con las claves de fila (cuenta|ceco|oi|desc IO); sobreviven a reimportar.
CREATE TABLE IF NOT EXISTS cuentas_grupos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT NOT NULL,
  orden      INTEGER NOT NULL DEFAULT 0,
  claves     TEXT NOT NULL DEFAULT '[]',
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
