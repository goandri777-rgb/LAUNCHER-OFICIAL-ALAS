-- Monitoreo de pedidos v2: cantidad contabilizada, factura, pedidos bloqueados (blk)
-- y entregas ya entregadas hace más de 7 días (escáner, solo la última carga).

-- Conteos esperados de la importación por partes (begin → commit).
ALTER TABLE mp_importaciones ADD COLUMN blk_row_count INTEGER NOT NULL DEFAULT 0 CHECK (blk_row_count >= 0);
ALTER TABLE mp_importaciones ADD COLUMN entregas_count INTEGER NOT NULL DEFAULT 0 CHECK (entregas_count >= 0);

-- conjunto 'blk' = pendiente de autorizar (bloqueo: 1 crédito, 2 descuento, 3 ambos).
-- Las filas blk usan source_row = 1.000.000 + posición (la PK sigue siendo import_id, source_row).
ALTER TABLE mp_pedido_items ADD COLUMN cantidad_contabilizada REAL;
ALTER TABLE mp_pedido_items ADD COLUMN factura TEXT NOT NULL DEFAULT '';
ALTER TABLE mp_pedido_items ADD COLUMN conjunto TEXT NOT NULL DEFAULT 'ped' CHECK (conjunto IN ('ped', 'blk'));
ALTER TABLE mp_pedido_items ADD COLUMN bloqueo INTEGER NOT NULL DEFAULT 0 CHECK (bloqueo BETWEEN 0 AND 3);
ALTER TABLE mp_pedido_items ADD COLUMN motivo_rechazo TEXT NOT NULL DEFAULT '';
-- Fecha de etapa (día, columna fEt del modelo): la calcula el parser del Excel.
ALTER TABLE mp_pedido_items ADD COLUMN fecha_etapa_dia INTEGER;

CREATE INDEX IF NOT EXISTS mp_pedido_items_import_conjunto
  ON mp_pedido_items(import_id, conjunto, source_row);

CREATE TABLE IF NOT EXISTS mp_entregas_historicas (
  import_id             TEXT NOT NULL REFERENCES mp_importaciones(id) ON DELETE CASCADE,
  entrega               TEXT NOT NULL,
  pedido                TEXT NOT NULL DEFAULT '',
  cliente_codigo        TEXT NOT NULL DEFAULT '',
  vendedor_externo      TEXT NOT NULL DEFAULT '',
  almacen               TEXT NOT NULL DEFAULT '',
  clase_documento       TEXT NOT NULL DEFAULT '',
  condicion_expedicion  TEXT NOT NULL DEFAULT '',
  fecha_factura_dia     INTEGER,
  hora_factura_seg      INTEGER,
  fecha_transporte_dia  INTEGER,
  repartidor            TEXT NOT NULL DEFAULT '',
  fecha_creacion_dia    INTEGER,
  hora_creacion_seg     INTEGER,
  factura               TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (import_id, entrega)
);

CREATE TABLE IF NOT EXISTS mp_entregas_historicas_items (
  import_id              TEXT NOT NULL,
  entrega                TEXT NOT NULL,
  linea                  INTEGER NOT NULL CHECK (linea > 0),
  material               TEXT NOT NULL DEFAULT '',
  cantidad               REAL NOT NULL DEFAULT 0,
  cantidad_contabilizada REAL,
  importe_pyg            INTEGER NOT NULL DEFAULT 0,
  peso                   REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (import_id, entrega, linea),
  FOREIGN KEY (import_id, entrega) REFERENCES mp_entregas_historicas(import_id, entrega) ON DELETE CASCADE
);
