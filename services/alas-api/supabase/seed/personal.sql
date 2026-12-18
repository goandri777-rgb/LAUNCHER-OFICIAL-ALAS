-- =====================================================================
-- ALAS · personal · datos de partida → Postgres (Supabase) · schema personal
-- Traducción de migrations-personal/0002_seed.sql (ya usaba ON CONFLICT … DO NOTHING).
-- Re-ejecutable. Ejecutar DESPUÉS de supabase/schema/08_personal.sql.
-- Si se copian los datos de D1 (scripts/copiar-d1-a-supabase.mjs) no hace falta:
-- la copia reemplaza el contenido de las tablas.
-- =====================================================================

-- Turnos y tarifas iniciales (las del reclamo Nov–Dic 2026) y % de la jornada parcial.
-- Se editan desde Estibadores BG → Configuración. No se cargan personas.
INSERT INTO personal.bg_turno (key, nombre, ingreso, salida, tarifa, orden) VALUES
  ('diurno-1', 'Diurno 1', '07:15', '17:00', 190000, 1),
  ('diurno-2', 'Diurno 2', '09:15', '19:00', 190000, 2),
  ('nocturno', 'Nocturno', '19:00', '04:00', 230000, 3),
  ('sabado',   'Sábado',   NULL,    NULL,    190000, 4),
  ('apoyo',    'Apoyo',    NULL,    NULL,    190000, 5)
ON CONFLICT (key) DO NOTHING;

INSERT INTO personal.bg_param (clave, valor) VALUES ('parcial_pct', '50') ON CONFLICT (clave) DO NOTHING;
