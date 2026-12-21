-- Conexiones del launcher (panel admin → Conexiones), ver src/lib/presence.js.
-- client_presence: último aviso de cada sesión abierta y la versión que tiene cargada.
-- reload_requests: pedido del admin para que el launcher se actualice (target = id de usuario, o '*' = todos).
CREATE TABLE IF NOT EXISTS client_presence (
  session_id   TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_seen_at TEXT NOT NULL,
  client_build TEXT,
  user_agent   TEXT
);
CREATE INDEX IF NOT EXISTS client_presence_user_idx ON client_presence(user_id);

CREATE TABLE IF NOT EXISTS reload_requests (
  target       TEXT PRIMARY KEY,
  requested_at TEXT NOT NULL,
  requested_by TEXT
);
