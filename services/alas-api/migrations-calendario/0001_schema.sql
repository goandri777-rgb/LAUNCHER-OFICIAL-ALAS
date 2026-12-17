-- =====================================================================
-- ALAS · alas-calendario (Cloudflare D1 / SQLite)
-- App unificada: Incidencias de Recepción · Acuses · Calendario de tareas ·
-- Inventario (usos internos + calendario de inventarios).
-- Claves del launcher: inventario y calendario (misma app, misma base).
--
-- Port de apps/inventario/db: schema.sql + incidents_board.sql +
-- rpc_evidences.sql + rpc_users_sync.sql + acuse_schema.sql +
-- acuse_repartidor_opcional_y_altas_catalogo.sql + calendario_setup_en_acuses.sql
-- + inventario/schema.sql + inventario/schema_calendario_inventarios.sql.
--
-- uuid → TEXT (hex aleatorio) · identity → INTEGER AUTOINCREMENT ·
-- timestamptz → TEXT ISO UTC · date → TEXT 'YYYY-MM-DD' · time → TEXT 'HH:MM' ·
-- boolean → INTEGER 0/1 · numeric → REAL · jsonb → TEXT JSON.
-- Las funciones (RPC) viven en src/data/modules/calendario-rpc.js.
-- =====================================================================

PRAGMA foreign_keys = ON;

/* ─────────────────────────── INCIDENCIAS ─────────────────────────── */

-- Catálogos
CREATE TABLE IF NOT EXISTS incident_reasons (
  code   TEXT PRIMARY KEY,
  label  TEXT NOT NULL,
  color  TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  sort   INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS incident_statuses (
  code  TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  sort  INTEGER NOT NULL DEFAULT 100
);

-- RBAC interno del módulo (el rol se calcula en el servidor desde el rol del launcher)
CREATE TABLE IF NOT EXISTS roles (
  code  TEXT PRIMARY KEY,
  label TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS permissions (
  code TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_code       TEXT NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
  permission_code TEXT NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_code, permission_code)
);

-- Usuarios: id = id del usuario del launcher (lo aprovisiona la RPC ensure_user)
CREATE TABLE IF NOT EXISTS users (
  id         TEXT PRIMARY KEY,
  auth_uid   TEXT UNIQUE,
  nombre     TEXT NOT NULL,
  rol        TEXT NOT NULL REFERENCES roles(code),
  activo     INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  avatar_url TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS suppliers (
  id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  nombre     TEXT NOT NULL,
  ruc        TEXT,
  activo     INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_suppliers_nombre ON suppliers (nombre);

CREATE TABLE IF NOT EXISTS products (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  codigo      TEXT NOT NULL UNIQUE,
  descripcion TEXT NOT NULL,
  ean         TEXT,
  sku         TEXT,
  um          TEXT NOT NULL DEFAULT 'UN',
  activo      INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_products_descripcion ON products (descripcion);

CREATE TABLE IF NOT EXISTS warehouses (
  id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  nombre TEXT NOT NULL,
  codigo TEXT,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1))
);

-- Incidencias
CREATE TABLE IF NOT EXISTS incidents (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  incident_number TEXT NOT NULL UNIQUE,                 -- INC-2026-000196
  document_number TEXT,
  invoice_number  TEXT,
  supplier_id     TEXT REFERENCES suppliers(id),
  warehouse_id    TEXT REFERENCES warehouses(id),
  reason          TEXT NOT NULL REFERENCES incident_reasons(code),
  status          TEXT NOT NULL DEFAULT 'PENDIENTE' REFERENCES incident_statuses(code),
  priority        TEXT NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('BAJA','NORMAL','ALTA','CRITICA')),
  description     TEXT CHECK (description IS NULL OR length(description) <= 2000),
  created_by      TEXT NOT NULL REFERENCES users(id),
  assigned_to     TEXT REFERENCES users(id),
  emission_date   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  verified_at     TEXT,
  resolved_at     TEXT,
  closed_at       TEXT,
  deleted_at      TEXT,                                 -- anulación (soft delete)
  deleted_by      TEXT REFERENCES users(id),
  delete_reason   TEXT
);
CREATE INDEX IF NOT EXISTS idx_incidents_status   ON incidents (status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_incidents_supplier ON incidents (supplier_id);
CREATE INDEX IF NOT EXISTS idx_incidents_reason   ON incidents (reason);
CREATE INDEX IF NOT EXISTS idx_incidents_created  ON incidents (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_invoice  ON incidents (invoice_number);
CREATE INDEX IF NOT EXISTS idx_incidents_assigned ON incidents (assigned_to);

CREATE TRIGGER IF NOT EXISTS trg_incidents_updated
AFTER UPDATE ON incidents FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE incidents SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = NEW.id;
END;

CREATE TABLE IF NOT EXISTS incident_items (
  id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  incident_id    TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  product_id     TEXT REFERENCES products(id),
  codigo         TEXT NOT NULL,
  descripcion    TEXT NOT NULL,
  expected_qty   REAL NOT NULL DEFAULT 0,
  received_qty   REAL NOT NULL DEFAULT 0,
  affected_qty   REAL NOT NULL DEFAULT 0,
  difference_qty REAL NOT NULL DEFAULT 0,
  unit           TEXT NOT NULL DEFAULT 'UN',
  lot            TEXT,
  observation    TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_items_incident ON incident_items (incident_id);
CREATE INDEX IF NOT EXISTS idx_items_product  ON incident_items (product_id);

CREATE TABLE IF NOT EXISTS incident_status_history (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status   TEXT NOT NULL,
  user_id     TEXT NOT NULL REFERENCES users(id),
  comment     TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_history_incident ON incident_status_history (incident_id, created_at);

CREATE TABLE IF NOT EXISTS incident_comments (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id),
  body        TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_comments_incident ON incident_comments (incident_id, created_at);

CREATE TABLE IF NOT EXISTS incident_evidences (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  file_url    TEXT NOT NULL,
  file_type   TEXT NOT NULL,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  comment     TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_evidences_incident ON incident_evidences (incident_id, created_at);

CREATE TABLE IF NOT EXISTS incident_assignments (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  assigned_by TEXT NOT NULL REFERENCES users(id),
  assigned_to TEXT NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_assignments_incident ON incident_assignments (incident_id);

CREATE TABLE IF NOT EXISTS incident_resolutions (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  incident_id     TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  resolution_type TEXT NOT NULL,
  observation     TEXT,
  responsible     TEXT REFERENCES users(id),
  documentation   TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_resolutions_incident ON incident_resolutions (incident_id);

-- Auditoría (solo la escriben las RPC)
CREATE TABLE IF NOT EXISTS audit_logs (
  audit_id    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  user_id     TEXT REFERENCES users(id),
  user_nombre TEXT,
  rol         TEXT,
  action      TEXT NOT NULL,
  module      TEXT NOT NULL,
  incident_id TEXT,
  record      TEXT,
  old_value   TEXT,   -- JSON
  new_value   TEXT,   -- JSON
  ip          TEXT,
  user_agent  TEXT,
  metadata    TEXT    -- JSON
);
CREATE INDEX IF NOT EXISTS idx_audit_created  ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_incident ON audit_logs (incident_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_user     ON audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action   ON audit_logs (action, created_at DESC);

-- Correlativo INC-AAAA-NNNNNN
CREATE TABLE IF NOT EXISTS incident_counters (
  year        INTEGER PRIMARY KEY,
  last_number INTEGER NOT NULL DEFAULT 0
);

-- Vista del tablero y del listado: proveedor plano + agregados + miniatura.
-- Excluye las anuladas (deleted_at).
DROP VIEW IF EXISTS incidents_board;
CREATE VIEW incidents_board AS
SELECT
  i.id, i.incident_number, i.document_number, i.invoice_number,
  i.supplier_id, i.warehouse_id, i.reason, i.status, i.priority, i.description,
  i.created_by, i.assigned_to, i.emission_date, i.created_at, i.updated_at,
  i.verified_at, i.resolved_at, i.closed_at, i.deleted_at,
  s.nombre  AS supplier_nombre,
  ua.nombre AS created_by_nombre,
  ub.nombre AS assigned_to_nombre,
  (SELECT COUNT(*) FROM incident_items ii WHERE ii.incident_id = i.id) AS items_count,
  COALESCE((SELECT SUM(ii.affected_qty) FROM incident_items ii WHERE ii.incident_id = i.id), 0) AS affected_units,
  (SELECT COUNT(*) FROM incident_evidences e WHERE e.incident_id = i.id) AS evidences_count,
  -- La primera foto (no PDF): la que sacó quien recibió la mercadería.
  (SELECT e2.file_url FROM incident_evidences e2
    WHERE e2.incident_id = i.id AND e2.file_type LIKE 'image/%'
    ORDER BY e2.created_at ASC LIMIT 1) AS first_photo_url
FROM incidents i
LEFT JOIN suppliers s ON s.id = i.supplier_id
LEFT JOIN users    ua ON ua.id = i.created_by
LEFT JOIN users    ub ON ub.id = i.assigned_to
WHERE i.deleted_at IS NULL;

/* ───────────────────────────── ACUSES ───────────────────────────── */

CREATE TABLE IF NOT EXISTS clientes (
  cod_cliente TEXT PRIMARY KEY,
  nombre      TEXT,
  ruc         TEXT,
  direccion   TEXT,
  ciudad      TEXT,
  zona        TEXT,
  telefono    TEXT,
  canal       TEXT,
  cond_venta  TEXT,
  vendedor    TEXT
);
CREATE INDEX IF NOT EXISTS idx_clientes_nombre ON clientes (nombre COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS articulos (
  material    TEXT PRIMARY KEY,   -- Material_SAP
  descripcion TEXT,               -- Descr_SAP
  um          TEXT,               -- UM_SAP
  status      TEXT,               -- Status_SAP
  jerarquia   TEXT                -- Jerarquia_SAP
);
CREATE INDEX IF NOT EXISTS idx_articulos_descr ON articulos (descripcion COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS repartidores (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo TEXT,
  nombre TEXT NOT NULL,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1))
);

CREATE TABLE IF NOT EXISTS acuses (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  nro_acuse         TEXT UNIQUE,                    -- AC-0001 (lo pone el trigger)
  cod_cliente       TEXT,
  cliente_nombre    TEXT,                           -- snapshot para el listado
  cliente_ruc       TEXT,
  cliente_direccion TEXT,
  cliente_ciudad    TEXT,
  cliente_telefono  TEXT,
  zona              TEXT,
  estado            TEXT NOT NULL DEFAULT 'Pendiente',
  fecha_emision     TEXT NOT NULL,                  -- YYYY-MM-DD
  fecha_entrega     TEXT,                           -- YYYY-MM-DD
  repartidor_id     INTEGER REFERENCES repartidores(id),
  repartidor_nombre TEXT,                           -- snapshot
  repartidor_codigo TEXT,                           -- snapshot (lo lee acuse-api.js)
  observacion       TEXT,
  usuario           TEXT,
  activo            INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_acuses_created ON acuses (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_acuses_estado  ON acuses (estado);
CREATE INDEX IF NOT EXISTS idx_acuses_emision ON acuses (fecha_emision);
CREATE INDEX IF NOT EXISTS idx_acuses_cliente ON acuses (cod_cliente);
CREATE INDEX IF NOT EXISTS idx_acuses_repart  ON acuses (repartidor_id);

CREATE TRIGGER IF NOT EXISTS trg_acuses_nro
AFTER INSERT ON acuses FOR EACH ROW WHEN NEW.nro_acuse IS NULL OR NEW.nro_acuse = ''
BEGIN
  UPDATE acuses SET nro_acuse = 'AC-' || printf('%04d', NEW.id) WHERE id = NEW.id;
END;

CREATE TABLE IF NOT EXISTS acuse_detalle (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  acuse_id       INTEGER NOT NULL REFERENCES acuses(id) ON DELETE CASCADE,
  cod_mercaderia TEXT NOT NULL,
  descripcion    TEXT,
  cantidad       REAL NOT NULL DEFAULT 0,
  um             TEXT,
  nota           TEXT
);
CREATE INDEX IF NOT EXISTS idx_detalle_acuse ON acuse_detalle (acuse_id);

CREATE TABLE IF NOT EXISTS acuse_historial (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  acuse_id    INTEGER NOT NULL REFERENCES acuses(id) ON DELETE CASCADE,
  estado      TEXT NOT NULL,
  usuario     TEXT,
  observacion TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_historial_acuse ON acuse_historial (acuse_id);

CREATE TABLE IF NOT EXISTS acuse_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  acuse_id    INTEGER REFERENCES acuses(id) ON DELETE SET NULL,
  accion      TEXT NOT NULL,   -- CREAR · EDITAR · CAMBIO_ESTADO · ANULAR · IMPRIMIR
  usuario     TEXT,
  observacion TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_log_created ON acuse_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_log_acuse   ON acuse_log (acuse_id);

/* ──────────────────────── CALENDARIO DE TAREAS ──────────────────────── */

CREATE TABLE IF NOT EXISTS tareas (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo      TEXT NOT NULL,
  descripcion TEXT,
  fecha       TEXT NOT NULL,                     -- YYYY-MM-DD
  hora        TEXT,                              -- HH:MM
  responsable TEXT,
  deposito    TEXT,                              -- Depósito Central · Fábrica · Depósito Luque Sanber
  prioridad   TEXT NOT NULL DEFAULT 'NORMAL',    -- BAJA · NORMAL · ALTA
  estado      TEXT NOT NULL DEFAULT 'Pendiente', -- Pendiente · En curso · Hecho
  usuario     TEXT,                              -- quién la cargó
  orden       INTEGER,                           -- orden manual dentro de (deposito, fecha)
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_tareas_dep_fecha_orden ON tareas (deposito, fecha, orden, hora, id);
CREATE INDEX IF NOT EXISTS idx_tareas_fecha  ON tareas (fecha);
CREATE INDEX IF NOT EXISTS idx_tareas_estado ON tareas (estado);

CREATE TRIGGER IF NOT EXISTS trg_tareas_touch
AFTER UPDATE ON tareas FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE tareas SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = NEW.id;
END;

/* ───────────────────── INVENTARIO · USOS INTERNOS ───────────────────── */

CREATE TABLE IF NOT EXISTS mercaderias (
  codigo      TEXT PRIMARY KEY,
  descripcion TEXT NOT NULL,
  um          TEXT DEFAULT 'UN',
  activo      INTEGER DEFAULT 1 CHECK (activo IN (0,1)),
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_mercaderias_descr ON mercaderias (descripcion);

CREATE TABLE IF NOT EXISTS casos_ceco (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  forma_carga  TEXT NOT NULL,
  cuenta_mayor TEXT,
  ceco         TEXT,
  orden        TEXT,
  detalle      TEXT,
  activo       INTEGER DEFAULT 1 CHECK (activo IN (0,1))
);

CREATE TABLE IF NOT EXISTS usos_internos (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  nro            TEXT UNIQUE,                       -- UI-0001 (lo pone la app tras insertar)
  fecha_emision  TEXT NOT NULL DEFAULT (date('now')),
  sector         TEXT NOT NULL,                     -- ALMACENAMIENTO-DEPOSITO | -FABRICA | PRODUCCION | ADMINISTRACION
  solicitante    TEXT,
  estado         TEXT NOT NULL DEFAULT 'emitido',   -- emitido | autorizado | terminado | anulado
  created_by     TEXT,
  created_at     TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  autorizado_por TEXT,
  autorizado_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_usos_fecha  ON usos_internos (fecha_emision DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_usos_sector ON usos_internos (sector);

CREATE TABLE IF NOT EXISTS uso_items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  uso_id         INTEGER NOT NULL REFERENCES usos_internos(id) ON DELETE CASCADE,
  cod_mercaderia TEXT,
  descripcion    TEXT,
  cantidad       REAL NOT NULL DEFAULT 0,
  um             TEXT DEFAULT 'UN',
  uso_texto      TEXT,                              -- motivo / uso libre
  caso_id        INTEGER REFERENCES casos_ceco(id),
  cuenta_mayor   TEXT,
  ceco           TEXT,
  orden          TEXT,
  n_reserva      TEXT,
  sap_estado     TEXT NOT NULL DEFAULT 'pendiente', -- pendiente | cargado | baja
  cargado_por    TEXT,
  cargado_at     TEXT,
  baja_por       TEXT,
  baja_at        TEXT,
  entregado      INTEGER DEFAULT 0 CHECK (entregado IN (0,1)),
  entregado_at   TEXT,
  created_at     TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_uso_items_uso    ON uso_items (uso_id);
CREATE INDEX IF NOT EXISTS idx_uso_items_estado ON uso_items (sap_estado);

CREATE TABLE IF NOT EXISTS uso_auditoria (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  uso_id          INTEGER,
  item_id         INTEGER,
  accion          TEXT NOT NULL,   -- crear | autorizar | cargar_sap | dar_baja | anular | editar
  estado_anterior TEXT,
  estado_nuevo    TEXT,
  usuario         TEXT,
  detalle         TEXT,
  created_at      TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_auditoria_uso     ON uso_auditoria (uso_id);
CREATE INDEX IF NOT EXISTS idx_auditoria_created ON uso_auditoria (created_at DESC);

/* ─────────────────── INVENTARIO · CALENDARIO DE CONTEOS ─────────────────── */

CREATE TABLE IF NOT EXISTS inventarios (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha       TEXT NOT NULL,                  -- YYYY-MM-DD
  hora        TEXT,                           -- HH:MM
  deposito    TEXT,
  sector      TEXT,
  marca       TEXT,                           -- marca / familia elegida
  prioridad   TEXT NOT NULL DEFAULT 'NORMAL',
  responsable TEXT,
  ubicacion   TEXT,
  estado      TEXT NOT NULL DEFAULT 'programado',
  observacion TEXT,
  orden       INTEGER,                        -- orden manual en la lista
  diffs       INTEGER NOT NULL DEFAULT 0 CHECK (diffs IN (0,1)),
  conteo_nro  INTEGER NOT NULL DEFAULT 1,     -- 1 = primer conteo, 2 = recuento
  usuario     TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_inv_fecha    ON inventarios (fecha);
CREATE INDEX IF NOT EXISTS idx_inv_deposito ON inventarios (deposito);
CREATE INDEX IF NOT EXISTS idx_inv_estado   ON inventarios (estado);

CREATE TRIGGER IF NOT EXISTS trg_inventarios_touch
AFTER UPDATE ON inventarios FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE inventarios SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = NEW.id;
END;

CREATE TABLE IF NOT EXISTS inventario_items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  inventario_id INTEGER NOT NULL REFERENCES inventarios(id) ON DELETE CASCADE,
  codigo        TEXT NOT NULL,
  descripcion   TEXT,
  um            TEXT DEFAULT 'UN',
  sap           REAL,             -- cantidad en SAP ("Libre utilización")
  contado       REAL,             -- 1er conteo
  contado2      REAL,             -- 2do conteo (recuento), definitivo si existe
  diff          REAL,             -- diferencia definitiva vs SAP
  motivo        TEXT,
  nota          TEXT,
  valor         REAL,             -- valor SAP del stock
  centro        TEXT,             -- centro SAP
  almacen       TEXT,             -- almacén SAP
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_invitems_inv ON inventario_items (inventario_id);
