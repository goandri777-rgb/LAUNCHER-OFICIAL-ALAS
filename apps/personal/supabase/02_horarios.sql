-- ============================================================================
--  ALAS · Módulo Personal — habilita la app "horarios" (solo rol admin).
--  Proyecto: fdcumrdbnrjpbfbrxqiw → SQL Editor → Run. Idempotente.
--  La restricción por rol la aplica la Edge Function `modulos-datos`.
-- ============================================================================

begin;

alter table modulo_estado drop constraint if exists modulo_estado_app_check;
alter table modulo_estado add constraint modulo_estado_app_check
  check (app in ('fox', 'vacaciones', 'horarios'));

commit;

-- Control: debe mostrar las tres apps.
select pg_get_constraintdef(oid) from pg_constraint where conname = 'modulo_estado_app_check';
