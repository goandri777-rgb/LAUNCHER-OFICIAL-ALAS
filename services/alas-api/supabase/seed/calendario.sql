-- =====================================================================
-- ALAS · calendario · datos de partida → Postgres (Supabase) · schema calendario
-- Traducción de migrations-calendario/0002_seed.sql (INSERT OR IGNORE → ON CONFLICT DO NOTHING).
-- Re-ejecutable. Ejecutar DESPUÉS de supabase/schema/07_calendario.sql.
-- Si se copian los datos de D1 (scripts/copiar-d1-a-supabase.mjs) no hace falta:
-- la copia reemplaza el contenido de las tablas.
-- =====================================================================

-- =====================================================================
-- ALAS · alas-calendario — catálogos y configuración (sin datos de personas)
-- Motivos, estados, roles, permisos, matriz rol→permiso (espejo de
-- apps/inventario/src/config/constants.ts), depósitos y casos CECO.
-- =====================================================================

INSERT INTO calendario.incident_reasons (code, label, color, sort) VALUES
  ('SOBRANTE',                 'Sobrante',                 '#2563eb', 1),
  ('FALTANTE',                 'Faltante',                 '#dc2626', 2),
  ('AVERIADO',                 'Averiado',                 '#ea580c', 3),
  ('PRODUCTO_INCORRECTO',      'Producto incorrecto',      NULL, 10),
  ('EMBALAJE_DANADO',          'Embalaje dañado',          NULL, 11),
  ('LOTE_INCORRECTO',          'Lote incorrecto',          NULL, 12),
  ('VENCIMIENTO',              'Vencimiento',              NULL, 13),
  ('DOCUMENTACION_INCORRECTA', 'Documentación incorrecta', NULL, 14),
  ('DIFERENCIA_PRECIO',        'Diferencia de precio',     NULL, 15),
  ('ERROR_PROVEEDOR',          'Error de proveedor',       NULL, 16),
  ('MERCADERIA_RECHAZADA',     'Mercadería rechazada',     NULL, 17),
  ('SIN_FACTURA',              'Sin factura',              NULL, 18),
  ('OTRO',                     'Otro',                     NULL, 99)
ON CONFLICT DO NOTHING;

INSERT INTO calendario.incident_statuses (code, label, sort) VALUES
  ('BORRADOR','Borrador',1), ('PENDIENTE','Pendiente',2), ('EN_REVISION','En revisión',3),
  ('VERIFICADO','Verificado',4), ('EN_RESOLUCION','En resolución',5), ('TERMINADO','Terminado',6),
  ('RECHAZADO','Rechazado',7), ('ANULADO','Anulado',8), ('BLOQUEADO','Bloqueado',9)
ON CONFLICT DO NOTHING;

INSERT INTO calendario.roles (code, label) VALUES
  ('ADMIN','Administrador'),
  ('JEFE_LOGISTICA','Jefe de Logística'),
  ('SUPERVISOR_RECEPCION','Supervisor de Recepción'),
  ('OPERADOR_RECEPCION','Operador de Recepción'),
  ('COMPRAS','Compras'),
  ('AUDITOR','Auditor'),
  ('CALENDARIO','Calendario tareas'),
  ('ACUSES','Acuses')
ON CONFLICT DO NOTHING;

INSERT INTO calendario.permissions (code) VALUES
  ('incident.create'),('incident.read'),('incident.update'),('incident.delete'),
  ('incident.verify'),('incident.resolve'),('incident.close'),('incident.reopen'),
  ('incident.assign'),('incident.comment'),('evidence.upload'),('evidence.delete'),
  ('report.view'),('report.export'),('audit.view'),('configuration.manage')
ON CONFLICT DO NOTHING;

-- ADMIN: todos los permisos
INSERT INTO calendario.role_permissions (role_code, permission_code)
  SELECT 'ADMIN', code FROM calendario.permissions
ON CONFLICT DO NOTHING;

INSERT INTO calendario.role_permissions (role_code, permission_code) VALUES
  ('JEFE_LOGISTICA','incident.read'),('JEFE_LOGISTICA','incident.update'),
  ('JEFE_LOGISTICA','incident.verify'),('JEFE_LOGISTICA','incident.resolve'),
  ('JEFE_LOGISTICA','incident.close'),('JEFE_LOGISTICA','incident.reopen'),
  ('JEFE_LOGISTICA','incident.assign'),('JEFE_LOGISTICA','incident.comment'),
  ('JEFE_LOGISTICA','evidence.upload'),('JEFE_LOGISTICA','report.view'),
  ('JEFE_LOGISTICA','report.export'),('JEFE_LOGISTICA','audit.view'),

  ('SUPERVISOR_RECEPCION','incident.create'),('SUPERVISOR_RECEPCION','incident.read'),
  ('SUPERVISOR_RECEPCION','incident.update'),('SUPERVISOR_RECEPCION','incident.verify'),
  ('SUPERVISOR_RECEPCION','incident.assign'),('SUPERVISOR_RECEPCION','incident.comment'),
  ('SUPERVISOR_RECEPCION','evidence.upload'),('SUPERVISOR_RECEPCION','report.view'),

  ('OPERADOR_RECEPCION','incident.create'),('OPERADOR_RECEPCION','incident.read'),
  ('OPERADOR_RECEPCION','incident.comment'),('OPERADOR_RECEPCION','evidence.upload'),

  ('COMPRAS','incident.read'),('COMPRAS','incident.comment'),('COMPRAS','report.view'),

  ('AUDITOR','incident.read'),('AUDITOR','report.view'),
  ('AUDITOR','report.export'),('AUDITOR','audit.view')
ON CONFLICT DO NOTHING;
-- CALENDARIO y ACUSES: sin permisos de incidencias.

-- Depósitos reales (ids fijos para que el seed sea idempotente)
INSERT INTO calendario.warehouses (id, nombre, codigo, activo) VALUES
  ('wh-fab',     'Fábrica',               'FAB',     1),
  ('wh-dep-cen', 'Depósito Central',      'DEP-CEN', 1),
  ('wh-dep-luq', 'Depósito Luque Sanber', 'DEP-LUQ', 1)
ON CONFLICT DO NOTHING;

-- Casos CECO (inventario · usos internos)
INSERT INTO calendario.casos_ceco (id, forma_carga, cuenta_mayor, ceco, orden, detalle) VALUES
 (1, 'MANT.LOCALES E INST.','61234006','DAL2000000','1012752','MAT. REPARACIONES ELECTRICAS'),
 (2, 'MANT.LOCALES E INST.','61234006','EAD8400000','1012752','MATERIALES Y REPARACIONES ELECTRICAS'),
 (3, 'GASTOS EMB/ FERRETERIA','61238004','DAL2000000','1012787','FLEJES Y SELLOS METALICOS'),
 (4, 'GASTOS EMB/ FERRETERIA','61238004','DAL4000000','1012787','FLEJES Y SELLOS METALICOS'),
 (5, 'ARTICULOS DE LIMPIEZA','61238018','DAL2000000','1012801','ARTÍCULOS DE LIMPIEZA'),
 (6, 'IMPUESTOS Y TASAS','61281101','ECO7000000','1012973','INFORME BIMESTRAL VUE'),
 (7, 'MANTENIMIENTO P/ MAQ/EQUIPOS','61234007','FSI57HI000','1013080','REPARACION DEL SOLDADOR'),
 (8, 'MANTENIMIENTO P/ MAQ/EQUIPOS','61234007','DAL2000000','1013121','MTTO MONTACARGAS'),
 (9, 'MANTENIMIENTO P/ MAQ/EQUIPOS','61234007','DAL4000000','1013121','MTTO MONTACARGAS'),
 (10,'MANTENIMIENTO P/ MAQ/EQUIPOS','61234007','DAL2000000','1013122','REPARACION MANT/ MAQUINARIAS'),
 (11,'MANT MUEBLES Y UTILES','61234005','DAL2000000','1013228','PINTURAS PAREDES Y PISOS'),
 (12,'INSUMOS TALLER','61213405','FSI57HI000','1013839','INSUMOS TALLER'),
 (13,'EPP (PROTECCION PERS) / UNIFORMES','61212411','DAL2000000','1014452','EQUIPO SEGURIDAD'),
 (14,'EPP (PROTECCION PERS) / UNIFORMES','61212411','DAL4000000','1014452','EQUIPOS DE SEGURIDAD Y/O PREVENCION'),
 (15,'EPP (PROTECCION PERS) / UNIFORMES','61212411','FSI53HI000','1014452','EQUIPO SEGURIDAD'),
 (16,'GTOS DE EMB Y FERRET','61238004','DAL2000000','1015444','FAJAS PARA IZAJE DE MATERIALES'),
 (17,'GTOS DE EMB Y FERRET','61238004','FSI51HI000','1015444','FAJAS PARA IZAJE DE MATERIALES'),
 (18,'GTOS DE EMB Y FERRET','61238004','DAL2000000','1015444','INSUMOS MAT. PRODUCCION'),
 (19,'GASTOS EMB/ FERRETERIA','61238004','DAL2000000','1015492','PALLETS PARA ALMACENAMIENTO'),
 (20,'OTROS GASTOS RODADOS','61232005','DAL4000000','1017195','CELSO'),
 (21,'OTROS GASTOS RODADOS','61232005','DAL4000000','1015718','JULIO'),
 (22,'SERVICIOS DE FLETES P/ABASTECIMIENTO EN ALMACENES','61213502','DAL2000000','1018360','ALQUILER DE MAQUINARIAS'),
 (23,'PINTURAS','61238004','DAL2000000','1020520','MATERIALES SEÑALIZACION PRODUCTOS'),
 (24,'(N.C) DEBITO A REGULACION','11321008',NULL,NULL,NULL)
ON CONFLICT DO NOTHING;


-- Ids explícitos en columnas IDENTITY: la secuencia sigue desde el máximo.
SELECT setval(pg_get_serial_sequence('calendario.casos_ceco', 'id'), COALESCE((SELECT max(id) FROM calendario.casos_ceco), 0) + 1, false);
