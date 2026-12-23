-- =====================================================================
-- ALAS · otif · Histórico de meses cerrados (23 dic 2026)
-- → aplicar en el Supabase YA creado. El esquema completo (base nueva) ya lo
--   trae supabase/schema/03_otif.sql (este archivo es su parte final, igual).
-- Re-ejecutable (IF NOT EXISTS / DROP VIEW IF EXISTS). No borra ni cambia datos:
--   crea las tablas del histórico (vacías) y rehace las vistas:
--   otif_v_pedidos_vivos = la vista de siempre; otif_v_pedidos = vivos + histórico;
--   otif_v_entregas y otif_v_faltantes (lo vivo + el histórico).
-- Las tablas se llenan con: node scripts/otif-anual.mjs cerrar / historico.
-- =====================================================================

BEGIN;

-- ── 8. HISTÓRICO (meses cerrados con scripts/otif-anual.mjs) ──────────
-- Un mes cerrado deja de tener líneas y entregas completas: queda un resumen
-- por pedido (lo mismo que da la vista para ese pedido al cerrar), las líneas
-- sin entrega (motivos de faltante) y las entregas reducidas (repartidores).
-- El detalle completo queda en el respaldo (archivos fuera del repo).
-- Fechas-hora en timestamptz (8 bytes) y conteos en integer: la mitad de
-- espacio que el texto ISO; las vistas las devuelven como texto ISO UTC igual
-- que las tablas vivas. fecha_carga queda en texto para filtrar por índice.
CREATE TABLE IF NOT EXISTS otif.otif_hist_pedidos (
  doc_vtas           text PRIMARY KEY,
  fecha_carga        text NOT NULL,     -- ISO UTC, igual que otif_pedidos
  clase_doc          text,
  cond_exp           text,
  region_cod         text,
  cliente_cod        text,
  cliente_nombre     text,
  grupo_cliente      text,
  vendedor_cod       text,
  vendedor_nombre    text,
  estado             text,
  n_lineas           integer NOT NULL DEFAULT 0,
  n_completas        integer NOT NULL DEFAULT 0,
  n_sin_entrega      integer NOT NULL DEFAULT 0,
  monto_pedido       bigint,
  n_prod             integer NOT NULL DEFAULT 0,
  n_entregas         integer NOT NULL DEFAULT 0,
  n_entregadas       integer NOT NULL DEFAULT 0,
  n_no_entregado     integer NOT NULL DEFAULT 0,
  almacen            text,
  ts_factura         timestamptz,
  ts_creacion        timestamptz,
  ts_control         timestamptz,
  ts_empaque         timestamptz,
  ts_transporte      timestamptz,
  ts_entrega         timestamptz,
  ult_etapa          smallint,
  ts_entrega_primera timestamptz,
  cerrado_en         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_otif_hist_pedidos_carga ON otif.otif_hist_pedidos (fecha_carga);

-- Líneas sin entrega (tarjeta de motivos del Resumen).
CREATE TABLE IF NOT EXISTS otif.otif_hist_faltantes (
  doc_vtas       text NOT NULL REFERENCES otif.otif_hist_pedidos(doc_vtas) ON DELETE CASCADE,
  pos            bigint NOT NULL,
  motivo_rechazo text,
  cant_pedida    double precision NOT NULL DEFAULT 0,
  precio         double precision NOT NULL DEFAULT 0,
  desc_pct       double precision NOT NULL DEFAULT 0,
  PRIMARY KEY (doc_vtas, pos)
);

-- Entregas reducidas (pestaña Repartidores).
CREATE TABLE IF NOT EXISTS otif.otif_hist_entregas (
  entrega        text PRIMARY KEY,
  doc_vtas       text NOT NULL REFERENCES otif.otif_hist_pedidos(doc_vtas) ON DELETE CASCADE,
  usuario_transp text,
  ts_transporte  timestamptz,
  ts_entrega     timestamptz,
  ult_etapa      smallint
);
CREATE INDEX IF NOT EXISTS idx_otif_hist_entregas_pedido ON otif.otif_hist_entregas (doc_vtas);

-- ── VISTA otif_v_pedidos_vivos (una fila por pedido vivo) ─────────────
-- Traducción literal de la vista SQLite (subconsultas correlacionadas por
-- doc_vtas, así el filtro por fecha_carga usa idx_otif_pedidos_carga):
--  · n_prod: SQLite LIKE no distingue mayúsculas → ILIKE.
--  · monto_pedido: SQLite round() redondea .5 alejándose de 0 → round(numeric).
--  · almacen: el más frecuente; empate → el menor en orden binario (COLLATE "C").
--  · security_invoker: la vista respeta los permisos/RLS de quien consulta.
DROP VIEW IF EXISTS otif.otif_v_pedidos, otif.otif_v_entregas, otif.otif_v_faltantes;
DROP VIEW IF EXISTS otif.otif_v_pedidos_vivos;
CREATE VIEW otif.otif_v_pedidos_vivos WITH (security_invoker = true) AS
SELECT
  p.doc_vtas,
  p.fecha_carga,
  p.clase_doc,
  p.cond_exp,
  p.region_cod,
  r.nombre                                     AS region_nombre,
  coalesce(r.departamento, 'Sin departamento') AS departamento,
  coalesce(r.zona, 'Sin zona')                 AS zona,
  p.cliente_cod,
  p.cliente_nombre,
  p.grupo_cliente,
  p.vendedor_cod,
  p.vendedor_nombre,
  p.estado,
  -- líneas
  (SELECT count(*) FROM otif.otif_lineas x WHERE x.doc_vtas = p.doc_vtas) AS n_lineas,
  (SELECT count(*) FROM otif.otif_lineas x WHERE x.doc_vtas = p.doc_vtas
      AND x.entrega IS NOT NULL AND x.cant_facturada >= x.cant_pedida) AS n_completas,
  (SELECT count(*) FROM otif.otif_lineas x WHERE x.doc_vtas = p.doc_vtas AND x.entrega IS NULL) AS n_sin_entrega,
  (SELECT round((sum(x.cant_pedida * x.precio * (1 - x.desc_pct / 100.0)))::numeric)::bigint
     FROM otif.otif_lineas x WHERE x.doc_vtas = p.doc_vtas) AS monto_pedido,
  (SELECT count(*) FROM otif.otif_lineas x WHERE x.doc_vtas = p.doc_vtas
      AND (x.material ILIKE 'LA%FA' OR x.material ILIKE 'LA%FAA')) AS n_prod,
  -- entregas
  (SELECT count(*) FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS n_entregas,
  (SELECT count(y.ts_entrega) FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS n_entregadas,
  (SELECT count(*) FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas AND y.ult_etapa = 6) AS n_no_entregado,
  (SELECT y.almacen FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas AND y.almacen IS NOT NULL
     GROUP BY y.almacen ORDER BY count(*) DESC, y.almacen COLLATE "C" LIMIT 1) AS almacen,
  (SELECT min(y.ts_factura)    FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_factura,
  (SELECT min(y.ts_creacion)   FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_creacion,
  (SELECT min(y.ts_control)    FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_control,
  (SELECT min(y.ts_empaque)    FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_empaque,
  (SELECT min(y.ts_transporte) FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_transporte,
  (SELECT max(y.ts_entrega)    FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_entrega,
  (SELECT min(y.ult_etapa)     FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ult_etapa,
  (SELECT min(y.ts_entrega)    FROM otif.otif_entregas y WHERE y.doc_vtas = p.doc_vtas) AS ts_entrega_primera
FROM otif.otif_pedidos p
LEFT JOIN otif.otif_regiones r ON r.region_cod = p.region_cod;

-- ── VISTAS que lee la pantalla: lo vivo + el histórico ──────────────────
-- Un pedido que vuelve a subirse en un Excel (está vivo) tapa su resumen
-- histórico (NOT EXISTS), así nunca aparece dos veces.
CREATE VIEW otif.otif_v_pedidos WITH (security_invoker = true) AS
SELECT * FROM otif.otif_v_pedidos_vivos
UNION ALL
SELECT
  h.doc_vtas,
  h.fecha_carga,
  h.clase_doc,
  h.cond_exp,
  h.region_cod,
  r.nombre                                     AS region_nombre,
  coalesce(r.departamento, 'Sin departamento') AS departamento,
  coalesce(r.zona, 'Sin zona')                 AS zona,
  h.cliente_cod,
  h.cliente_nombre,
  h.grupo_cliente,
  h.vendedor_cod,
  h.vendedor_nombre,
  h.estado,
  h.n_lineas::bigint,
  h.n_completas::bigint,
  h.n_sin_entrega::bigint,
  h.monto_pedido,
  h.n_prod::bigint,
  h.n_entregas::bigint,
  h.n_entregadas::bigint,
  h.n_no_entregado::bigint,
  h.almacen,
  to_char(h.ts_factura AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  to_char(h.ts_creacion AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  to_char(h.ts_control AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  to_char(h.ts_empaque AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  to_char(h.ts_transporte AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  to_char(h.ts_entrega AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  h.ult_etapa::bigint,
  to_char(h.ts_entrega_primera AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM otif.otif_hist_pedidos h
LEFT JOIN otif.otif_regiones r ON r.region_cod = h.region_cod
WHERE NOT EXISTS (SELECT 1 FROM otif.otif_pedidos x WHERE x.doc_vtas = h.doc_vtas);

-- Entregas (Repartidores y entregas pendientes). Del histórico solo quedan
-- chofer, salida, llegada y etapa; el resto viene vacío.
CREATE VIEW otif.otif_v_entregas WITH (security_invoker = true) AS
SELECT e.entrega, e.doc_vtas, e.almacen, e.ult_etapa, e.etapa_desc, e.ts_transporte,
       e.transporte, e.usuario_transp, e.nro_manifiesto, e.ts_entrega
FROM otif.otif_entregas e
UNION ALL
SELECT h.entrega, h.doc_vtas, NULL::text, h.ult_etapa::bigint, NULL::text, to_char(h.ts_transporte AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       NULL::text, h.usuario_transp, NULL::text, to_char(h.ts_entrega AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM otif.otif_hist_entregas h
WHERE NOT EXISTS (SELECT 1 FROM otif.otif_pedidos x WHERE x.doc_vtas = h.doc_vtas);

-- Líneas sin entrega (motivos de faltante del Resumen).
CREATE VIEW otif.otif_v_faltantes WITH (security_invoker = true) AS
SELECT l.doc_vtas, l.pos, l.motivo_rechazo, l.cant_pedida, l.precio, l.desc_pct
FROM otif.otif_lineas l
WHERE l.entrega IS NULL
UNION ALL
SELECT h.doc_vtas, h.pos, h.motivo_rechazo, h.cant_pedida, h.precio, h.desc_pct
FROM otif.otif_hist_faltantes h
WHERE NOT EXISTS (SELECT 1 FROM otif.otif_pedidos x WHERE x.doc_vtas = h.doc_vtas);

-- ── Seguridad Supabase (ver 00_core.sql) ──────────────────────────────
ALTER TABLE otif.otif_importaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_regiones      ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_pedidos       ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_entregas      ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_materiales    ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_lineas        ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_config        ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_hist_pedidos   ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_hist_faltantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif.otif_hist_entregas  ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA otif FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA otif FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA otif FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA otif FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA otif REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA otif REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA otif REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END $$;

COMMIT;
