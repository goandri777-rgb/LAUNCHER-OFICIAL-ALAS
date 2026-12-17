-- ============================================================================
--  alas-personal · Módulo Personal (Vacaciones, Estibadores FOX, Horarios Fábrica
--  y Estibadores BG). Portado de apps/personal/supabase/0[1-3]_*.sql (Postgres).
--  Solo entra alas-api (/m/personal/*): reglas y permisos viven en
--  src/modules/personal.js.
--  Fechas 'YYYY-MM-DD', horas 'HH:MM', marcas de tiempo ISO UTC (texto).
-- ============================================================================

-- ── Apps "blob": el JSON entero que la app guarda en localStorage ─────────────
CREATE TABLE modulo_estado (
  app         TEXT PRIMARY KEY CHECK (app IN ('fox', 'vacaciones', 'horarios')),
  data        TEXT NOT NULL CHECK (json_valid(data)),
  version     INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by  TEXT
);

-- Copias anteriores: una por guardado; se conservan las últimas 200 por app.
CREATE TABLE modulo_estado_historial (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  app       TEXT NOT NULL,
  version   INTEGER NOT NULL,
  data      TEXT NOT NULL,
  saved_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  saved_by  TEXT
);
CREATE INDEX modulo_estado_historial_app ON modulo_estado_historial (app, id DESC);

-- ── Estibadores BG ───────────────────────────────────────────────────────────
CREATE TABLE bg_turno (
  key      TEXT PRIMARY KEY CHECK (length(key) BETWEEN 1 AND 30 AND key NOT GLOB '*[^a-z0-9-]*'),
  nombre   TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 2 AND 40),
  ingreso  TEXT CHECK (ingreso IS NULL OR (length(ingreso) = 5 AND ingreso GLOB '[0-2][0-9]:[0-5][0-9]')),
  salida   TEXT CHECK (salida IS NULL OR (length(salida) = 5 AND salida GLOB '[0-2][0-9]:[0-5][0-9]')),
  tarifa   INTEGER NOT NULL CHECK (tarifa >= 0),
  orden    INTEGER NOT NULL DEFAULT 0,
  activo   INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1))
);

CREATE TABLE bg_param (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL CHECK (json_valid(valor))
);

CREATE TABLE bg_persona (
  id         TEXT PRIMARY KEY,
  nombre     TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 3 AND 120),
  cedula     TEXT UNIQUE CHECK (cedula IS NULL OR (length(cedula) BETWEEN 4 AND 12 AND cedula NOT GLOB '*[^0-9]*')),
  turno      TEXT REFERENCES bg_turno(key) ON UPDATE CASCADE,
  activo     INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  creado_por TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Una jornada = una persona, un turno, un día.
-- estado: enviado (BG la cargó) → completo | parcial | ausente (ALAS la controló).
-- conformidad (BG): conforme | observado; respondido = ALAS contestó la observación.
CREATE TABLE bg_jornada (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha          TEXT NOT NULL CHECK (date(fecha) IS fecha),
  turno          TEXT NOT NULL REFERENCES bg_turno(key) ON UPDATE CASCADE,
  persona_id     TEXT NOT NULL REFERENCES bg_persona(id),
  enviado_por    TEXT,
  enviado_parte  TEXT NOT NULL CHECK (enviado_parte IN ('alas', 'bg')),
  enviado_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  estado         TEXT NOT NULL DEFAULT 'enviado' CHECK (estado IN ('enviado', 'completo', 'parcial', 'ausente')),
  ingreso        TEXT,
  salida         TEXT,
  obs            TEXT,
  controlado_por TEXT,
  controlado_at  TEXT,
  conformidad    TEXT CHECK (conformidad IS NULL OR conformidad IN ('conforme', 'observado', 'respondido')),
  conf_obs       TEXT,
  conf_por       TEXT,
  conf_at        TEXT,
  respuesta      TEXT,
  resp_por       TEXT,
  resp_at        TEXT,
  UNIQUE (fecha, turno, persona_id)
);
CREATE INDEX bg_jornada_fecha ON bg_jornada (fecha);
CREATE INDEX bg_jornada_persona ON bg_jornada (persona_id);
CREATE INDEX bg_jornada_estado ON bg_jornada (estado, fecha);
CREATE INDEX bg_jornada_conformidad ON bg_jornada (conformidad, fecha);

-- Períodos cerrados por ALAS: la liquidación queda congelada (JSON).
CREATE TABLE bg_periodo (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  desde          TEXT NOT NULL CHECK (date(desde) IS desde),
  hasta          TEXT NOT NULL CHECK (date(hasta) IS hasta AND hasta >= desde),
  estado         TEXT NOT NULL DEFAULT 'cerrado' CHECK (estado IN ('cerrado', 'anulado')),
  liquidacion    TEXT NOT NULL CHECK (json_valid(liquidacion)),
  cerrado_por    TEXT,
  cerrado_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  aceptado_por   TEXT,
  aceptado_at    TEXT,
  anulado_por    TEXT,
  anulado_at     TEXT,
  anulado_motivo TEXT
);
CREATE INDEX bg_periodo_rango ON bg_periodo (estado, desde, hasta);

-- Auditoría: quién hizo qué y cuándo (no se borra).
CREATE TABLE bg_evento (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  por     TEXT,
  parte   TEXT,
  accion  TEXT NOT NULL,
  fecha   TEXT,
  detalle TEXT CHECK (detalle IS NULL OR json_valid(detalle))
);
CREATE INDEX bg_evento_fecha ON bg_evento (fecha, id DESC);
