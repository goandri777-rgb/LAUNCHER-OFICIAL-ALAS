-- =====================================================================
-- ALAS · core · configuración compartida de un módulo (mapa 3D de Waretrack)
-- → aplicar en el Supabase YA creado. Equivale a migrations/0007_module_config.sql (D1).
-- Re-ejecutable (IF NOT EXISTS). Solo agrega una tabla vacía: no toca datos.
-- El esquema completo (base nueva) ya lo trae supabase/schema/00_core.sql.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migraciones/2026-12-24_module_config.sql
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS core.module_config (
  module          text NOT NULL,
  key             text NOT NULL,
  version         integer NOT NULL,
  value           text NOT NULL,
  updated_at      text NOT NULL,
  updated_by      text,
  updated_by_name text,
  PRIMARY KEY (module, key, version)
);

-- Igual que el resto de core: RLS activo sin políticas (la API entra como dueña).
ALTER TABLE core.module_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON core.module_config FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON core.module_config FROM %I', r);
    END IF;
  END LOOP;
END $$;

COMMIT;
