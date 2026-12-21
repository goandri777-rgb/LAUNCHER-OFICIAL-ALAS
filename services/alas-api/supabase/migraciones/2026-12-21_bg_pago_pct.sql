-- =====================================================================
-- ALAS · personal · Estibadores BG: % a pagar por jornada parcial
-- → aplicar en el Supabase YA creado. Equivale a migrations-personal/0003_bg_pago_pct.sql (D1).
-- Re-ejecutable (IF NOT EXISTS). Agrega una columna vacía (NULL): no cambia ningún dato
-- ni ningún pago existente (NULL = sigue usando el % general).
-- El esquema completo (base nueva) ya lo trae supabase/schema/08_personal.sql.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migraciones/2026-12-21_bg_pago_pct.sql
-- =====================================================================

BEGIN;

ALTER TABLE personal.bg_jornada
  ADD COLUMN IF NOT EXISTS pago_pct bigint CHECK (pago_pct IS NULL OR (pago_pct >= 0 AND pago_pct <= 100));

COMMIT;
