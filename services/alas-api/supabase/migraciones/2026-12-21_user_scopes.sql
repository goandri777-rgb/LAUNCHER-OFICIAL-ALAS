-- =====================================================================
-- ALAS · core · alcances por usuario (almacenes del Calendario de tareas)
-- → aplicar en el Supabase YA creado. Equivale a migrations/0005_user_scopes.sql (D1).
-- Re-ejecutable (IF NOT EXISTS). Solo agrega una tabla vacía: no toca datos.
-- El esquema completo (base nueva) ya lo trae supabase/schema/00_core.sql.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migraciones/2026-12-21_user_scopes.sql
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS core.user_scopes (
  user_id    text NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
  scope      text NOT NULL,
  value      text NOT NULL,
  updated_at text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  PRIMARY KEY (user_id, scope)
);

-- Igual que el resto de core: RLS activo sin políticas (la API entra como dueña).
ALTER TABLE core.user_scopes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON core.user_scopes FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON core.user_scopes FROM %I', r);
    END IF;
  END LOOP;
END $$;

COMMIT;
