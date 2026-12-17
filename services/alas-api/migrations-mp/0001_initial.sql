CREATE TABLE IF NOT EXISTS mp_importaciones (
  id                  TEXT PRIMARY KEY,
  file_name           TEXT NOT NULL,
  source_sha256       TEXT,
  report_day          INTEGER NOT NULL,
  source_model_version INTEGER NOT NULL DEFAULT 1,
  status              TEXT NOT NULL DEFAULT 'staging'
                      CHECK (status IN ('staging', 'active', 'superseded', 'failed')),
  uploaded_by         TEXT,
  source_row_count    INTEGER NOT NULL DEFAULT 0 CHECK (source_row_count >= 0),
  warning_count       INTEGER NOT NULL DEFAULT 0 CHECK (warning_count >= 0),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  activated_at        TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS mp_one_active_import
  ON mp_importaciones(status)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS mp_importaciones_report_day
  ON mp_importaciones(report_day DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS mp_pedido_items (
  import_id             TEXT NOT NULL REFERENCES mp_importaciones(id) ON DELETE CASCADE,
  source_row            INTEGER NOT NULL CHECK (source_row > 0),
  pedido                TEXT NOT NULL,
  entrega               TEXT NOT NULL DEFAULT '',
  etapa                 INTEGER NOT NULL DEFAULT 0,
  pendiente             INTEGER NOT NULL CHECK (pendiente IN (0, 1)),
  fecha_factura_dia     INTEGER,
  hora_factura_seg      INTEGER,
  cliente_codigo        TEXT NOT NULL,
  almacen               TEXT NOT NULL DEFAULT '',
  fecha_creacion_dia    INTEGER,
  hora_creacion_seg     INTEGER,
  clase_documento       TEXT NOT NULL DEFAULT '',
  condicion_expedicion  TEXT NOT NULL DEFAULT '',
  material              TEXT NOT NULL DEFAULT '',
  cantidad              REAL NOT NULL DEFAULT 0,
  importe_pyg           INTEGER NOT NULL DEFAULT 0,
  vendedor_externo      TEXT NOT NULL DEFAULT '',
  vendedor_interno      TEXT NOT NULL DEFAULT '',
  zona                  TEXT NOT NULL DEFAULT '',
  peso                  REAL NOT NULL DEFAULT 0,
  fecha_transporte_dia  INTEGER,
  repartidor            TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (import_id, source_row)
);

CREATE INDEX IF NOT EXISTS mp_pedido_items_import_pedido
  ON mp_pedido_items(import_id, pedido);
CREATE INDEX IF NOT EXISTS mp_pedido_items_import_cliente
  ON mp_pedido_items(import_id, cliente_codigo);
CREATE INDEX IF NOT EXISTS mp_pedido_items_import_pendiente
  ON mp_pedido_items(import_id, pendiente, almacen);
CREATE INDEX IF NOT EXISTS mp_pedido_items_import_transporte
  ON mp_pedido_items(import_id, fecha_transporte_dia, repartidor);

CREATE TABLE IF NOT EXISTS mp_clientes_snapshot (
  import_id          TEXT NOT NULL REFERENCES mp_importaciones(id) ON DELETE CASCADE,
  codigo             TEXT NOT NULL,
  nombre             TEXT NOT NULL DEFAULT '',
  ciudad             TEXT NOT NULL DEFAULT '',
  departamento       TEXT NOT NULL DEFAULT '',
  vendedor_asignado  TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (import_id, codigo)
);

CREATE TABLE IF NOT EXISTS mp_materiales_snapshot (
  import_id    TEXT NOT NULL REFERENCES mp_importaciones(id) ON DELETE CASCADE,
  codigo       TEXT NOT NULL,
  descripcion  TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (import_id, codigo)
);

CREATE TABLE IF NOT EXISTS mp_facturacion_diaria (
  import_id       TEXT NOT NULL REFERENCES mp_importaciones(id) ON DELETE CASCADE,
  dia             INTEGER NOT NULL,
  grupo_almacen   TEXT NOT NULL CHECK (grupo_almacen IN ('ferreteria', 'hierros', 'otros')),
  clase_factura   TEXT NOT NULL DEFAULT '',
  importe_pyg     INTEGER NOT NULL DEFAULT 0,
  cantidad_docs   INTEGER NOT NULL DEFAULT 0 CHECK (cantidad_docs >= 0),
  PRIMARY KEY (import_id, dia, grupo_almacen, clase_factura)
);

CREATE TABLE IF NOT EXISTS mp_ventas_diarias (
  import_id       TEXT NOT NULL REFERENCES mp_importaciones(id) ON DELETE CASCADE,
  dia             INTEGER NOT NULL,
  grupo_almacen   TEXT NOT NULL CHECK (grupo_almacen IN ('ferreteria', 'hierros', 'otros')),
  importe_pyg     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (import_id, dia, grupo_almacen)
);

CREATE TABLE IF NOT EXISTS mp_metas_mensuales (
  import_id       TEXT NOT NULL REFERENCES mp_importaciones(id) ON DELETE CASCADE,
  anio            INTEGER NOT NULL CHECK (anio BETWEEN 2000 AND 2200),
  mes             INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  grupo_almacen   TEXT NOT NULL CHECK (grupo_almacen IN ('ferreteria', 'hierros', 'total')),
  importe_pyg     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (import_id, anio, mes, grupo_almacen)
);

CREATE TABLE IF NOT EXISTS mp_decisiones_envio (
  decision_key  TEXT PRIMARY KEY,
  cliente_codigo TEXT NOT NULL,
  fecha_carga_dia INTEGER,
  carga_bucket  TEXT,
  decision      TEXT NOT NULL CHECK (decision IN ('cons', 'par', 'esp', 'comp')),
  actualizado_por TEXT,
  actualizado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (fecha_carga_dia IS NOT NULL OR carga_bucket IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS mp_decisiones_cliente
  ON mp_decisiones_envio(cliente_codigo, fecha_carga_dia);

CREATE TABLE IF NOT EXISTS mp_programacion_fabrica (
  pedido          TEXT NOT NULL,
  material        TEXT NOT NULL,
  fecha_compromiso_dia INTEGER NOT NULL,
  actualizado_por TEXT,
  actualizado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (pedido, material)
);

CREATE INDEX IF NOT EXISTS mp_programacion_fabrica_fecha
  ON mp_programacion_fabrica(fecha_compromiso_dia);

CREATE TABLE IF NOT EXISTS mp_feriados (
  dia             TEXT PRIMARY KEY CHECK (length(dia) = 10),
  descripcion     TEXT NOT NULL DEFAULT '',
  actualizado_por TEXT,
  actualizado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
