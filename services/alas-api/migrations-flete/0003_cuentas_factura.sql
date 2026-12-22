-- Cuentas para cargar facturas (vista "Cuentas" de la Calculadora). Solo lectura
-- desde la app; se importa con scripts/importar-cuentas-factura.mjs.
CREATE TABLE IF NOT EXISTS cuentas_factura (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  orden        INTEGER NOT NULL DEFAULT 0,
  cuenta_mayor TEXT,
  cuenta_desc  TEXT,
  ceco         TEXT,
  oi           TEXT,
  oi_desc      TEXT,
  obs          TEXT,
  created_at   TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_cuentas_factura_orden ON cuentas_factura(orden);
