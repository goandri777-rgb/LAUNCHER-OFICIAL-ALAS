-- Turnos y tarifas iniciales (las del reclamo Nov–Dic 2026) y % de la jornada parcial.
-- Se editan desde Estibadores BG → Configuración. No se cargan personas.
INSERT INTO bg_turno (key, nombre, ingreso, salida, tarifa, orden) VALUES
  ('diurno-1', 'Diurno 1', '07:15', '17:00', 190000, 1),
  ('diurno-2', 'Diurno 2', '09:15', '19:00', 190000, 2),
  ('nocturno', 'Nocturno', '19:00', '04:00', 230000, 3),
  ('sabado',   'Sábado',   NULL,    NULL,    190000, 4),
  ('apoyo',    'Apoyo',    NULL,    NULL,    190000, 5)
ON CONFLICT (key) DO NOTHING;

INSERT INTO bg_param (clave, valor) VALUES ('parcial_pct', '50') ON CONFLICT (clave) DO NOTHING;
