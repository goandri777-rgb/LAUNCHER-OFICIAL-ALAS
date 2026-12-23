-- =====================================================================
-- ALAS · core · datos de partida → Postgres (Supabase) · schema core
-- Catálogo de módulos que insertaban migrations/0001_core.sql y
-- 0002_modules_data.sql, con el nombre final de 0004_calendario_tareas.sql
-- ('Calendario de tareas'). URLs vacías y desactivados: se cargan desde el
-- Panel Admin. Re-ejecutable (key es UNIQUE → ON CONFLICT DO NOTHING).
-- No incluye usuarios. Si se copian los datos de D1 no hace falta.
-- Ejecutar DESPUÉS de supabase/schema/00_core.sql.
-- =====================================================================

INSERT INTO core.modules (id, key, name, url, is_active, sort_order) VALUES
  (replace(gen_random_uuid()::text, '-', ''), 'calendario',            'Calendario de tareas',                '', 0, 1),
  (replace(gen_random_uuid()::text, '-', ''), 'estibadores-bg',        'Control de Estibadores BG',           '', 0, 2),
  (replace(gen_random_uuid()::text, '-', ''), 'pedidos',               'Pedidos Caja Venta',                  '', 0, 3),
  (replace(gen_random_uuid()::text, '-', ''), 'borrados',              'Items Borrados',                      '', 0, 4),
  (replace(gen_random_uuid()::text, '-', ''), 'personal',              'Personal · Vacaciones · Estibadores', '', 0, 5),
  (replace(gen_random_uuid()::text, '-', ''), 'inventario',            'Inventario',                          '', 0, 6),
  (replace(gen_random_uuid()::text, '-', ''), 'control-facturas',      'Control de Facturas',                 '', 0, 7),
  (replace(gen_random_uuid()::text, '-', ''), 'flete',                 'Calculadora de Flete',                '', 0, 10),
  (replace(gen_random_uuid()::text, '-', ''), 'productividad-picking', 'Productividad Picking',               '', 0, 11),
  (replace(gen_random_uuid()::text, '-', ''), 'monitoreo-pedidos',     'Monitoreo de pedidos',                '', 0, 12),
  (replace(gen_random_uuid()::text, '-', ''), 'waretrack',             'Waretrack',                           '', 0, 13)
ON CONFLICT DO NOTHING;
