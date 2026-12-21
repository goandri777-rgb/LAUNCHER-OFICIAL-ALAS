-- =====================================================================
-- ALAS · core · Conexiones del launcher (panel admin → Conexiones)
-- → aplicar en el Supabase YA creado. Equivale a migrations/0006_conexiones.sql (D1).
-- Re-ejecutable (IF NOT EXISTS). Solo agrega dos tablas vacías: no toca datos.
-- El esquema completo (base nueva) ya lo trae supabase/schema/00_core.sql.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migraciones/2026-12-21_conexiones.sql
-- =====================================================================

BEGIN;

-- Último aviso de cada sesión abierta del launcher y la versión que tiene cargada.
CREATE TABLE IF NOT EXISTS core.client_presence (
  session_id   text PRIMARY KEY REFERENCES core.sessions(id) ON DELETE CASCADE,
  user_id      text NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
  last_seen_at text NOT NULL,
  client_build text,
  user_agent   text
);
CREATE INDEX IF NOT EXISTS client_presence_user_idx ON core.client_presence (user_id);

-- Pedidos del admin para que el launcher se actualice: target = id de usuario, o '*' = todos.
CREATE TABLE IF NOT EXISTS core.reload_requests (
  target       text PRIMARY KEY,
  requested_at text NOT NULL,
  requested_by text
);

-- Igual que el resto de core: RLS activo sin políticas (la API entra como dueña).
ALTER TABLE core.client_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.reload_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON core.client_presence FROM PUBLIC;
REVOKE ALL ON core.reload_requests FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON core.client_presence FROM %I', r);
      EXECUTE format('REVOKE ALL ON core.reload_requests FROM %I', r);
    END IF;
  END LOOP;
END $$;

COMMIT;
