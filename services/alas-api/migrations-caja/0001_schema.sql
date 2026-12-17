-- =====================================================================
-- ALAS · alas-caja (Cloudflare D1 / SQLite) — Pedidos Caja Venta
-- Port de sql/crear-tablas.sql (Supabase) + columnas que existían solo en
-- la base en vivo (almacen_origen, cond_exp, fecha_contabilizado,
-- fecha_facturado, fecha_anulado) y auditoria.created_at.
-- uuid → TEXT hex aleatorio · timestamptz → TEXT ISO UTC · date → TEXT
-- 'YYYY-MM-DD' · numeric → REAL. Sin RLS: el acceso lo controla alas-api.
--
-- OJO estados: en la base 'facturado' se muestra como "Contabilizado" y
-- 'contabilizado' como "Facturado" (comportamiento heredado, no corregir).
-- =====================================================================

PRAGMA foreign_keys = ON;

-- 1. PEDIDOS (una fila por entrega)
CREATE TABLE IF NOT EXISTS pedidos (
  entrega              TEXT PRIMARY KEY,
  pedido               TEXT,
  solicitud            TEXT,
  cliente              TEXT,
  vendedor             TEXT,
  fecha                TEXT,                 -- YYYY-MM-DD
  usuario_empaque      TEXT,
  almacen              TEXT,
  almacen_origen       TEXT,                 -- 'FABRICA' si se traspasó a DEPOSITO
  cond_exp             TEXT,
  observacion          TEXT,
  monto                REAL DEFAULT 0,
  estado               TEXT NOT NULL DEFAULT 'pendiente'
                       CHECK (estado IN ('pendiente','contabilizado','facturado','anulado')),
  fecha_importacion    TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  fecha_actualizacion  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  fecha_contabilizado  TEXT,
  fecha_facturado      TEXT,
  fecha_anulado        TEXT
);
CREATE INDEX IF NOT EXISTS idx_pedidos_estado  ON pedidos(estado);
CREATE INDEX IF NOT EXISTS idx_pedidos_fecha   ON pedidos(fecha);
CREATE INDEX IF NOT EXISTS idx_pedidos_cliente ON pedidos(cliente);
CREATE INDEX IF NOT EXISTS idx_pedidos_vendedor ON pedidos(vendedor);
CREATE INDEX IF NOT EXISTS idx_pedidos_importacion ON pedidos(fecha_importacion);

-- fecha_actualizacion se renueva en cada UPDATE (equivalente al trigger de
-- Postgres). El WHEN evita la recursión: solo actúa si el UPDATE no la tocó.
CREATE TRIGGER IF NOT EXISTS trg_pedidos_actualizacion
AFTER UPDATE ON pedidos
FOR EACH ROW
WHEN NEW.fecha_actualizacion IS OLD.fecha_actualizacion
BEGIN
  UPDATE pedidos
     SET fecha_actualizacion = strftime('%Y-%m-%dT%H:%M:%fZ','now')
   WHERE entrega = NEW.entrega;
END;

-- 2. ITEMS (líneas de cada entrega)
CREATE TABLE IF NOT EXISTS pedido_items (
  id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  pedido_entrega  TEXT NOT NULL REFERENCES pedidos(entrega) ON DELETE CASCADE,
  material        TEXT,
  denominacion    TEXT,
  cantidad        REAL DEFAULT 0,
  unidad          TEXT,
  cont_entr       REAL DEFAULT 0,
  cont_art        REAL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_pedido_items_entrega ON pedido_items(pedido_entrega);

-- 3. HISTORIAL de estados (también registra 'traspaso')
CREATE TABLE IF NOT EXISTS pedidos_historial (
  id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  entrega      TEXT NOT NULL REFERENCES pedidos(entrega) ON DELETE CASCADE,
  estado       TEXT NOT NULL,
  usuario      TEXT DEFAULT 'sistema',
  observacion  TEXT,
  fecha        TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_pedidos_historial_entrega ON pedidos_historial(entrega);

-- 4. REPARTIDORES
CREATE TABLE IF NOT EXISTS repartidores (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre  TEXT NOT NULL,
  codigo  TEXT,
  estado  TEXT DEFAULT 'Activo' CHECK (estado IN ('Activo','Inactivo'))
);

-- 5. CLIENTES (catálogo)
CREATE TABLE IF NOT EXISTS clientes (
  cod_cliente       TEXT PRIMARY KEY,
  nom_cliente       TEXT,
  ruc_cliente       TEXT,
  direc_cliente     TEXT,
  telefono_cliente  TEXT,
  ciudad_cliente    TEXT,
  zona_cliente      TEXT
);

-- 6. ARTICULOS (catálogo)
CREATE TABLE IF NOT EXISTS articulos (
  material_sap  TEXT PRIMARY KEY,
  descr_sap     TEXT,
  um_sap        TEXT
);

-- 7. AUDITORIA (sin FK: guarda también entregas ya borradas)
CREATE TABLE IF NOT EXISTS auditoria (
  id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  accion      TEXT NOT NULL,
  usuario     TEXT DEFAULT 'sistema',
  cliente     TEXT,
  entrega     TEXT,
  detalle     TEXT,
  fecha       TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_auditoria_fecha      ON auditoria(fecha);
CREATE INDEX IF NOT EXISTS idx_auditoria_created_at ON auditoria(created_at);
