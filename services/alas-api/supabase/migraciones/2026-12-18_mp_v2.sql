-- =====================================================================
-- ALAS · mp · Monitoreo de pedidos v2 → aplicar en el Supabase YA creado.
-- Equivale a migrations-mp/0002_mp_v2.sql (D1). Re-ejecutable (IF NOT EXISTS).
-- El esquema completo (base nueva) ya lo trae supabase/schema/02_mp.sql.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migraciones/2026-12-18_mp_v2.sql
-- =====================================================================

BEGIN;

ALTER TABLE mp.mp_importaciones
  ADD COLUMN IF NOT EXISTS blk_row_count  bigint NOT NULL DEFAULT 0 CHECK (blk_row_count >= 0),
  ADD COLUMN IF NOT EXISTS entregas_count bigint NOT NULL DEFAULT 0 CHECK (entregas_count >= 0);

ALTER TABLE mp.mp_pedido_items
  ADD COLUMN IF NOT EXISTS cantidad_contabilizada double precision,
  ADD COLUMN IF NOT EXISTS factura        text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS conjunto       text NOT NULL DEFAULT 'ped' CHECK (conjunto IN ('ped', 'blk')),
  ADD COLUMN IF NOT EXISTS bloqueo        bigint NOT NULL DEFAULT 0 CHECK (bloqueo BETWEEN 0 AND 3),
  ADD COLUMN IF NOT EXISTS motivo_rechazo text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS fecha_etapa_dia bigint;

CREATE INDEX IF NOT EXISTS mp_pedido_items_import_conjunto
  ON mp.mp_pedido_items (import_id, conjunto, source_row);

CREATE TABLE IF NOT EXISTS mp.mp_entregas_historicas (
  import_id             text NOT NULL REFERENCES mp.mp_importaciones(id) ON DELETE CASCADE,
  entrega               text NOT NULL,
  pedido                text NOT NULL DEFAULT '',
  cliente_codigo        text NOT NULL DEFAULT '',
  vendedor_externo      text NOT NULL DEFAULT '',
  almacen               text NOT NULL DEFAULT '',
  clase_documento       text NOT NULL DEFAULT '',
  condicion_expedicion  text NOT NULL DEFAULT '',
  fecha_factura_dia     bigint,
  hora_factura_seg      bigint,
  fecha_transporte_dia  bigint,
  repartidor            text NOT NULL DEFAULT '',
  fecha_creacion_dia    bigint,
  hora_creacion_seg     bigint,
  factura               text NOT NULL DEFAULT '',
  PRIMARY KEY (import_id, entrega)
);

CREATE TABLE IF NOT EXISTS mp.mp_entregas_historicas_items (
  import_id              text NOT NULL,
  entrega                text NOT NULL,
  linea                  bigint NOT NULL CHECK (linea > 0),
  material               text NOT NULL DEFAULT '',
  cantidad               double precision NOT NULL DEFAULT 0,
  cantidad_contabilizada double precision,
  importe_pyg            bigint NOT NULL DEFAULT 0,
  peso                   double precision NOT NULL DEFAULT 0,
  PRIMARY KEY (import_id, entrega, linea),
  FOREIGN KEY (import_id, entrega) REFERENCES mp.mp_entregas_historicas (import_id, entrega) ON DELETE CASCADE
);

-- Seguridad Supabase (igual que supabase/schema/02_mp.sql): RLS sin políticas y sin acceso
-- para anon/authenticated. La API entra como postgres (dueño de las tablas).
ALTER TABLE mp.mp_entregas_historicas       ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp.mp_entregas_historicas_items ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON mp.mp_entregas_historicas FROM %I', r);
      EXECUTE format('REVOKE ALL ON mp.mp_entregas_historicas_items FROM %I', r);
    END IF;
  END LOOP;
END $$;

COMMIT;
