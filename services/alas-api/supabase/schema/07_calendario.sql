-- =====================================================================
-- ALAS · calendario → Postgres (Supabase) · schema calendario
-- App unificada: Incidencias de Recepción · Acuses · Calendario de tareas ·
-- Inventario (usos internos + calendario de inventarios).
-- Esquema final de migrations-calendario/0001_schema.sql (D1/SQLite), con
-- la vista incidents_board y los 4 triggers traducidos a plpgsql.
-- uuid → text hex (32) · fechas-hora → text ISO UTC · date → 'YYYY-MM-DD' ·
-- booleanos → smallint 0/1 · JSON → text.
-- =====================================================================

CREATE SCHEMA IF NOT EXISTS calendario;

/* ─────────────────────────── INCIDENCIAS ─────────────────────────── */

-- Catálogos
CREATE TABLE IF NOT EXISTS calendario.incident_reasons (
  code   text PRIMARY KEY,
  label  text NOT NULL,
  color  text,
  active smallint NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  sort   bigint NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS calendario.incident_statuses (
  code  text PRIMARY KEY,
  label text NOT NULL,
  sort  bigint NOT NULL DEFAULT 100
);

-- RBAC interno del módulo (el rol se calcula en el servidor desde el rol del launcher)
CREATE TABLE IF NOT EXISTS calendario.roles (
  code  text PRIMARY KEY,
  label text NOT NULL
);

CREATE TABLE IF NOT EXISTS calendario.permissions (
  code text PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS calendario.role_permissions (
  role_code       text NOT NULL REFERENCES calendario.roles(code) ON DELETE CASCADE,
  permission_code text NOT NULL REFERENCES calendario.permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_code, permission_code)
);

-- Usuarios: id = id del usuario del launcher (lo aprovisiona la RPC ensure_user)
CREATE TABLE IF NOT EXISTS calendario.users (
  id         text PRIMARY KEY,
  auth_uid   text UNIQUE,
  nombre     text NOT NULL,
  rol        text NOT NULL REFERENCES calendario.roles(code),
  activo     smallint NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  avatar_url text,
  created_at text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);

CREATE TABLE IF NOT EXISTS calendario.suppliers (
  id         text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  nombre     text NOT NULL,
  ruc        text,
  activo     smallint NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  created_at text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_suppliers_nombre ON calendario.suppliers (nombre);

CREATE TABLE IF NOT EXISTS calendario.products (
  id          text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  codigo      text NOT NULL UNIQUE,
  descripcion text NOT NULL,
  ean         text,
  sku         text,
  um          text NOT NULL DEFAULT 'UN',
  activo      smallint NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  created_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_products_descripcion ON calendario.products (descripcion);

CREATE TABLE IF NOT EXISTS calendario.warehouses (
  id     text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  nombre text NOT NULL,
  codigo text,
  activo smallint NOT NULL DEFAULT 1 CHECK (activo IN (0,1))
);

-- Incidencias
CREATE TABLE IF NOT EXISTS calendario.incidents (
  id              text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  incident_number text NOT NULL UNIQUE,                 -- INC-2026-000196
  document_number text,
  invoice_number  text,
  supplier_id     text REFERENCES calendario.suppliers(id),
  warehouse_id    text REFERENCES calendario.warehouses(id),
  reason          text NOT NULL REFERENCES calendario.incident_reasons(code),
  status          text NOT NULL DEFAULT 'PENDIENTE' REFERENCES calendario.incident_statuses(code),
  priority        text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('BAJA','NORMAL','ALTA','CRITICA')),
  description     text CHECK (description IS NULL OR length(description) <= 2000),
  created_by      text NOT NULL REFERENCES calendario.users(id),
  assigned_to     text REFERENCES calendario.users(id),
  emission_date   text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  created_at      text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at      text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  verified_at     text,
  resolved_at     text,
  closed_at       text,
  deleted_at      text,                                 -- anulación (soft delete)
  deleted_by      text REFERENCES calendario.users(id),
  delete_reason   text
);
CREATE INDEX IF NOT EXISTS idx_incidents_status   ON calendario.incidents (status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_incidents_supplier ON calendario.incidents (supplier_id);
CREATE INDEX IF NOT EXISTS idx_incidents_reason   ON calendario.incidents (reason);
CREATE INDEX IF NOT EXISTS idx_incidents_created  ON calendario.incidents (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_invoice  ON calendario.incidents (invoice_number);
CREATE INDEX IF NOT EXISTS idx_incidents_assigned ON calendario.incidents (assigned_to);

-- updated_at se renueva en cada UPDATE que no lo cambie él mismo
-- (SQLite: AFTER UPDATE … WHEN NEW.updated_at = OLD.updated_at).
CREATE OR REPLACE FUNCTION calendario.trg_incidents_updated() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
    NEW.updated_at := to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER trg_incidents_updated
  BEFORE UPDATE ON calendario.incidents
  FOR EACH ROW EXECUTE FUNCTION calendario.trg_incidents_updated();

CREATE TABLE IF NOT EXISTS calendario.incident_items (
  id             text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  incident_id    text NOT NULL REFERENCES calendario.incidents(id) ON DELETE CASCADE,
  product_id     text REFERENCES calendario.products(id),
  codigo         text NOT NULL,
  descripcion    text NOT NULL,
  expected_qty   double precision NOT NULL DEFAULT 0,
  received_qty   double precision NOT NULL DEFAULT 0,
  affected_qty   double precision NOT NULL DEFAULT 0,
  difference_qty double precision NOT NULL DEFAULT 0,
  unit           text NOT NULL DEFAULT 'UN',
  lot            text,
  observation    text,
  created_at     text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_items_incident ON calendario.incident_items (incident_id);
CREATE INDEX IF NOT EXISTS idx_items_product  ON calendario.incident_items (product_id);

CREATE TABLE IF NOT EXISTS calendario.incident_status_history (
  id          text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  incident_id text NOT NULL REFERENCES calendario.incidents(id) ON DELETE CASCADE,
  from_status text,
  to_status   text NOT NULL,
  user_id     text NOT NULL REFERENCES calendario.users(id),
  comment     text,
  created_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_history_incident ON calendario.incident_status_history (incident_id, created_at);

CREATE TABLE IF NOT EXISTS calendario.incident_comments (
  id          text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  incident_id text NOT NULL REFERENCES calendario.incidents(id) ON DELETE CASCADE,
  user_id     text NOT NULL REFERENCES calendario.users(id),
  body        text NOT NULL,
  created_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_comments_incident ON calendario.incident_comments (incident_id, created_at);

CREATE TABLE IF NOT EXISTS calendario.incident_evidences (
  id          text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  incident_id text NOT NULL REFERENCES calendario.incidents(id) ON DELETE CASCADE,
  file_url    text NOT NULL,
  file_type   text NOT NULL,
  uploaded_by text NOT NULL REFERENCES calendario.users(id),
  comment     text,
  created_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_evidences_incident ON calendario.incident_evidences (incident_id, created_at);

CREATE TABLE IF NOT EXISTS calendario.incident_assignments (
  id          text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  incident_id text NOT NULL REFERENCES calendario.incidents(id) ON DELETE CASCADE,
  assigned_by text NOT NULL REFERENCES calendario.users(id),
  assigned_to text NOT NULL REFERENCES calendario.users(id),
  created_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_assignments_incident ON calendario.incident_assignments (incident_id);

CREATE TABLE IF NOT EXISTS calendario.incident_resolutions (
  id              text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  incident_id     text NOT NULL REFERENCES calendario.incidents(id) ON DELETE CASCADE,
  resolution_type text NOT NULL,
  observation     text,
  responsible     text REFERENCES calendario.users(id),
  documentation   text,
  created_at      text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_resolutions_incident ON calendario.incident_resolutions (incident_id);

-- Auditoría (solo la escriben las RPC)
CREATE TABLE IF NOT EXISTS calendario.audit_logs (
  audit_id    text PRIMARY KEY DEFAULT (replace(gen_random_uuid()::text, '-', '')),
  created_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  user_id     text REFERENCES calendario.users(id),
  user_nombre text,
  rol         text,
  action      text NOT NULL,
  module      text NOT NULL,
  incident_id text,
  record      text,
  old_value   text,   -- JSON
  new_value   text,   -- JSON
  ip          text,
  user_agent  text,
  metadata    text    -- JSON
);
CREATE INDEX IF NOT EXISTS idx_audit_created  ON calendario.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_incident ON calendario.audit_logs (incident_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_user     ON calendario.audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action   ON calendario.audit_logs (action, created_at DESC);

-- Correlativo INC-AAAA-NNNNNN
CREATE TABLE IF NOT EXISTS calendario.incident_counters (
  year        bigint PRIMARY KEY,
  last_number bigint NOT NULL DEFAULT 0
);

-- Vista del tablero y del listado: proveedor plano + agregados + miniatura.
-- Excluye las anuladas (deleted_at). SQLite LIKE no distingue mayúsculas → ILIKE.
DROP VIEW IF EXISTS calendario.incidents_board;
CREATE VIEW calendario.incidents_board WITH (security_invoker = true) AS
SELECT
  i.id, i.incident_number, i.document_number, i.invoice_number,
  i.supplier_id, i.warehouse_id, i.reason, i.status, i.priority, i.description,
  i.created_by, i.assigned_to, i.emission_date, i.created_at, i.updated_at,
  i.verified_at, i.resolved_at, i.closed_at, i.deleted_at,
  s.nombre  AS supplier_nombre,
  ua.nombre AS created_by_nombre,
  ub.nombre AS assigned_to_nombre,
  (SELECT COUNT(*) FROM calendario.incident_items ii WHERE ii.incident_id = i.id) AS items_count,
  COALESCE((SELECT SUM(ii.affected_qty) FROM calendario.incident_items ii WHERE ii.incident_id = i.id), 0) AS affected_units,
  (SELECT COUNT(*) FROM calendario.incident_evidences e WHERE e.incident_id = i.id) AS evidences_count,
  -- La primera foto (no PDF): la que sacó quien recibió la mercadería.
  (SELECT e2.file_url FROM calendario.incident_evidences e2
    WHERE e2.incident_id = i.id AND e2.file_type ILIKE 'image/%'
    ORDER BY e2.created_at ASC LIMIT 1) AS first_photo_url
FROM calendario.incidents i
LEFT JOIN calendario.suppliers s ON s.id = i.supplier_id
LEFT JOIN calendario.users    ua ON ua.id = i.created_by
LEFT JOIN calendario.users    ub ON ub.id = i.assigned_to
WHERE i.deleted_at IS NULL;

/* ───────────────────────────── ACUSES ───────────────────────────── */

CREATE TABLE IF NOT EXISTS calendario.clientes (
  cod_cliente text PRIMARY KEY,
  nombre      text,
  ruc         text,
  direccion   text,
  ciudad      text,
  zona        text,
  telefono    text,
  canal       text,
  cond_venta  text,
  vendedor    text
);
-- SQLite: (nombre COLLATE NOCASE) → índice de expresión sobre lower().
CREATE INDEX IF NOT EXISTS idx_clientes_nombre ON calendario.clientes (lower(nombre));

CREATE TABLE IF NOT EXISTS calendario.articulos (
  material    text PRIMARY KEY,   -- Material_SAP
  descripcion text,               -- Descr_SAP
  um          text,               -- UM_SAP
  status      text,               -- Status_SAP
  jerarquia   text                -- Jerarquia_SAP
);
CREATE INDEX IF NOT EXISTS idx_articulos_descr ON calendario.articulos (lower(descripcion));

CREATE TABLE IF NOT EXISTS calendario.repartidores (
  id     bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  codigo text,
  nombre text NOT NULL,
  activo smallint NOT NULL DEFAULT 1 CHECK (activo IN (0,1))
);

CREATE TABLE IF NOT EXISTS calendario.acuses (
  id                bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  nro_acuse         text UNIQUE,                    -- AC-0001 (lo pone el trigger)
  cod_cliente       text,
  cliente_nombre    text,                           -- snapshot para el listado
  cliente_ruc       text,
  cliente_direccion text,
  cliente_ciudad    text,
  cliente_telefono  text,
  zona              text,
  estado            text NOT NULL DEFAULT 'Pendiente',
  fecha_emision     text NOT NULL,                  -- YYYY-MM-DD
  fecha_entrega     text,                           -- YYYY-MM-DD
  repartidor_id     bigint REFERENCES calendario.repartidores(id),
  repartidor_nombre text,                           -- snapshot
  repartidor_codigo text,                           -- snapshot (lo lee acuse-api.js)
  observacion       text,
  usuario           text,
  activo            smallint NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  created_at        text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_acuses_created ON calendario.acuses (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_acuses_estado  ON calendario.acuses (estado);
CREATE INDEX IF NOT EXISTS idx_acuses_emision ON calendario.acuses (fecha_emision);
CREATE INDEX IF NOT EXISTS idx_acuses_cliente ON calendario.acuses (cod_cliente);
CREATE INDEX IF NOT EXISTS idx_acuses_repart  ON calendario.acuses (repartidor_id);

-- nro_acuse = 'AC-' || printf('%04d', id) si llega NULL o ''.
-- SQLite lo hacía AFTER INSERT con un UPDATE. Acá BEFORE INSERT: Postgres ya
-- calculó el DEFAULT de la identidad (NEW.id) antes de los triggers BEFORE, así
-- el valor sale en la misma fila (y en RETURNING). El COALESCE con nextval es
-- solo por si alguien inserta id NULL explícito. printf('%04d') es ancho MÍNIMO
-- (12345 → 'AC-12345'): lpad truncaría, por eso el greatest().
CREATE OR REPLACE FUNCTION calendario.trg_acuses_nro() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.nro_acuse IS NULL OR NEW.nro_acuse = '' THEN
    NEW.id := COALESCE(NEW.id, nextval(pg_catalog.pg_get_serial_sequence('calendario.acuses', 'id')));
    NEW.nro_acuse := 'AC-' || lpad(NEW.id::text, greatest(4, length(NEW.id::text)), '0');
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER trg_acuses_nro
  BEFORE INSERT ON calendario.acuses
  FOR EACH ROW EXECUTE FUNCTION calendario.trg_acuses_nro();

CREATE TABLE IF NOT EXISTS calendario.acuse_detalle (
  id             bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  acuse_id       bigint NOT NULL REFERENCES calendario.acuses(id) ON DELETE CASCADE,
  cod_mercaderia text NOT NULL,
  descripcion    text,
  cantidad       double precision NOT NULL DEFAULT 0,
  um             text,
  nota           text
);
CREATE INDEX IF NOT EXISTS idx_detalle_acuse ON calendario.acuse_detalle (acuse_id);

CREATE TABLE IF NOT EXISTS calendario.acuse_historial (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  acuse_id    bigint NOT NULL REFERENCES calendario.acuses(id) ON DELETE CASCADE,
  estado      text NOT NULL,
  usuario     text,
  observacion text,
  created_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_historial_acuse ON calendario.acuse_historial (acuse_id);

CREATE TABLE IF NOT EXISTS calendario.acuse_log (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  acuse_id    bigint REFERENCES calendario.acuses(id) ON DELETE SET NULL,
  accion      text NOT NULL,   -- CREAR · EDITAR · CAMBIO_ESTADO · ANULAR · IMPRIMIR
  usuario     text,
  observacion text,
  created_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_log_created ON calendario.acuse_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_log_acuse   ON calendario.acuse_log (acuse_id);

/* ──────────────────────── CALENDARIO DE TAREAS ──────────────────────── */

CREATE TABLE IF NOT EXISTS calendario.tareas (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  titulo      text NOT NULL,
  descripcion text,
  fecha       text NOT NULL,                     -- YYYY-MM-DD
  hora        text,                              -- HH:MM
  responsable text,
  deposito    text,                              -- Depósito Central · Fábrica · Depósito Luque Sanber
  prioridad   text NOT NULL DEFAULT 'NORMAL',    -- BAJA · NORMAL · ALTA
  estado      text NOT NULL DEFAULT 'Pendiente', -- Pendiente · En curso · Hecho
  usuario     text,                              -- quién la cargó
  orden       bigint,                            -- orden manual dentro de (deposito, fecha)
  created_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  sector      text                               -- solo Fábrica: Depósito · Fábrica · Metalúrgica · Reclamos · Trabajo nocturno · Notas
);
CREATE INDEX IF NOT EXISTS idx_tareas_dep_fecha_orden ON calendario.tareas (deposito, fecha, orden, hora, id);
CREATE INDEX IF NOT EXISTS idx_tareas_fecha  ON calendario.tareas (fecha);
CREATE INDEX IF NOT EXISTS idx_tareas_estado ON calendario.tareas (estado);

CREATE OR REPLACE FUNCTION calendario.trg_tareas_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
    NEW.updated_at := to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER trg_tareas_touch
  BEFORE UPDATE ON calendario.tareas
  FOR EACH ROW EXECUTE FUNCTION calendario.trg_tareas_touch();

/* ───────────────────── INVENTARIO · USOS INTERNOS ───────────────────── */

CREATE TABLE IF NOT EXISTS calendario.mercaderias (
  codigo      text PRIMARY KEY,
  descripcion text NOT NULL,
  um          text DEFAULT 'UN',
  activo      smallint DEFAULT 1 CHECK (activo IN (0,1)),
  created_at  text DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_mercaderias_descr ON calendario.mercaderias (descripcion);

CREATE TABLE IF NOT EXISTS calendario.casos_ceco (
  id           bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  forma_carga  text NOT NULL,
  cuenta_mayor text,
  ceco         text,
  orden        text,
  detalle      text,
  activo       smallint DEFAULT 1 CHECK (activo IN (0,1))
);

CREATE TABLE IF NOT EXISTS calendario.usos_internos (
  id             bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  nro            text UNIQUE,                       -- UI-0001 (lo pone la app tras insertar)
  fecha_emision  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD')),  -- SQLite date('now') (UTC)
  sector         text NOT NULL,                     -- ALMACENAMIENTO-DEPOSITO | -FABRICA | PRODUCCION | ADMINISTRACION
  solicitante    text,
  estado         text NOT NULL DEFAULT 'emitido',   -- emitido | autorizado | terminado | anulado
  created_by     text,
  created_at     text DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  autorizado_por text,
  autorizado_at  text
);
CREATE INDEX IF NOT EXISTS idx_usos_fecha  ON calendario.usos_internos (fecha_emision DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_usos_sector ON calendario.usos_internos (sector);

CREATE TABLE IF NOT EXISTS calendario.uso_items (
  id             bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  uso_id         bigint NOT NULL REFERENCES calendario.usos_internos(id) ON DELETE CASCADE,
  cod_mercaderia text,
  descripcion    text,
  cantidad       double precision NOT NULL DEFAULT 0,
  um             text DEFAULT 'UN',
  uso_texto      text,                              -- motivo / uso libre
  caso_id        bigint REFERENCES calendario.casos_ceco(id),
  cuenta_mayor   text,
  ceco           text,
  orden          text,
  n_reserva      text,
  sap_estado     text NOT NULL DEFAULT 'pendiente', -- pendiente | cargado | baja
  cargado_por    text,
  cargado_at     text,
  baja_por       text,
  baja_at        text,
  entregado      smallint DEFAULT 0 CHECK (entregado IN (0,1)),
  entregado_at   text,
  created_at     text DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_uso_items_uso    ON calendario.uso_items (uso_id);
CREATE INDEX IF NOT EXISTS idx_uso_items_estado ON calendario.uso_items (sap_estado);

CREATE TABLE IF NOT EXISTS calendario.uso_auditoria (
  id              bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  uso_id          bigint,
  item_id         bigint,
  accion          text NOT NULL,   -- crear | autorizar | cargar_sap | dar_baja | anular | editar
  estado_anterior text,
  estado_nuevo    text,
  usuario         text,
  detalle         text,
  created_at      text DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_auditoria_uso     ON calendario.uso_auditoria (uso_id);
CREATE INDEX IF NOT EXISTS idx_auditoria_created ON calendario.uso_auditoria (created_at DESC);

/* ─────────────────── INVENTARIO · CALENDARIO DE CONTEOS ─────────────────── */

CREATE TABLE IF NOT EXISTS calendario.inventarios (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  fecha       text NOT NULL,                  -- YYYY-MM-DD
  hora        text,                           -- HH:MM
  deposito    text,
  sector      text,
  marca       text,                           -- marca / familia elegida
  prioridad   text NOT NULL DEFAULT 'NORMAL',
  responsable text,
  ubicacion   text,
  estado      text NOT NULL DEFAULT 'programado',
  observacion text,
  orden       bigint,                         -- orden manual en la lista
  diffs       smallint NOT NULL DEFAULT 0 CHECK (diffs IN (0,1)),
  conteo_nro  bigint NOT NULL DEFAULT 1,      -- 1 = primer conteo, 2 = recuento
  usuario     text,
  created_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
  updated_at  text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_inv_fecha    ON calendario.inventarios (fecha);
CREATE INDEX IF NOT EXISTS idx_inv_deposito ON calendario.inventarios (deposito);
CREATE INDEX IF NOT EXISTS idx_inv_estado   ON calendario.inventarios (estado);

CREATE OR REPLACE FUNCTION calendario.trg_inventarios_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
    NEW.updated_at := to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER trg_inventarios_touch
  BEFORE UPDATE ON calendario.inventarios
  FOR EACH ROW EXECUTE FUNCTION calendario.trg_inventarios_touch();

CREATE TABLE IF NOT EXISTS calendario.inventario_items (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  inventario_id bigint NOT NULL REFERENCES calendario.inventarios(id) ON DELETE CASCADE,
  codigo        text NOT NULL,
  descripcion   text,
  um            text DEFAULT 'UN',
  sap           double precision,             -- cantidad en SAP ("Libre utilización")
  contado       double precision,             -- 1er conteo
  contado2      double precision,             -- 2do conteo (recuento), definitivo si existe
  diff          double precision,             -- diferencia definitiva vs SAP
  motivo        text,
  nota          text,
  valor         double precision,             -- valor SAP del stock
  centro        text,                         -- centro SAP
  almacen       text,                         -- almacén SAP
  created_at    text NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
);
CREATE INDEX IF NOT EXISTS idx_invitems_inv ON calendario.inventario_items (inventario_id);

-- ── Seguridad Supabase (ver 00_core.sql) ──────────────────────────────
ALTER TABLE calendario.incident_reasons        ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.incident_statuses       ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.roles                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.permissions             ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.role_permissions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.users                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.suppliers               ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.products                ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.warehouses              ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.incidents               ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.incident_items          ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.incident_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.incident_comments       ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.incident_evidences      ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.incident_assignments    ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.incident_resolutions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.audit_logs              ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.incident_counters       ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.clientes                ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.articulos               ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.repartidores            ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.acuses                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.acuse_detalle           ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.acuse_historial         ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.acuse_log               ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.tareas                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.mercaderias             ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.casos_ceco              ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.usos_internos           ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.uso_items               ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.uso_auditoria           ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.inventarios             ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendario.inventario_items        ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA calendario FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA calendario FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA calendario FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA calendario FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA calendario REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA calendario REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA calendario REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END $$;
