-- =====================================================================
-- ALAS · calendario · Tareas: sector dentro del almacén Fábrica
-- → aplicar en el Supabase YA creado. Equivale a migrations-calendario/0003_tareas_sector.sql (D1).
-- Re-ejecutable (IF NOT EXISTS). Agrega una columna vacía (NULL): no cambia ninguna
-- tarea existente (NULL = "Sin sector").
-- El esquema completo (base nueva) ya lo trae supabase/schema/07_calendario.sql.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migraciones/2026-12-22_tareas_sector.sql
-- =====================================================================

BEGIN;

ALTER TABLE calendario.tareas
  ADD COLUMN IF NOT EXISTS sector text;

COMMIT;
