-- =====================================================================
-- ALAS · alas-core (Cloudflare D1 / SQLite)
-- Reemplaza: auth.users + profiles, modules, permissions, access_logs y
-- sidebar_projects del Supabase del launcher.
-- La seguridad (lo que antes hacía RLS) vive en el Worker alas-api.
-- =====================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,                       -- uuid
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,    -- login (3-32: a-z 0-9 . _ -)
  full_name     TEXT,
  role          TEXT NOT NULL DEFAULT 'invitado'
                CHECK (role IN ('admin','supervisor','operador','invitado',
                                'registro','calendario','acuses','proveedor-bg')),
  password_hash TEXT NOT NULL,                          -- pbkdf2_sha256$iter$salt$hash
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  is_blocked    INTEGER NOT NULL DEFAULT 0 CHECK (is_blocked IN (0,1)),
  last_login    TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Sesiones del launcher: permiten cerrar sesión y revocar tokens antes de que venzan.
CREATE TABLE IF NOT EXISTS sessions (
  id          TEXT PRIMARY KEY,                         -- sid dentro del token
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at  TEXT NOT NULL,
  revoked_at  TEXT,
  ip          TEXT,
  user_agent  TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

-- Catálogo de módulos (programas publicados en Vercel).
CREATE TABLE IF NOT EXISTS modules (
  id          TEXT PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  url         TEXT NOT NULL DEFAULT '',
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  is_blocked  INTEGER NOT NULL DEFAULT 0 CHECK (is_blocked IN (0,1)),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS permissions (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module_id  TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  granted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, module_id)
);

CREATE TABLE IF NOT EXISTS access_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  module_id  TEXT REFERENCES modules(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  ip         TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS access_logs_created_idx ON access_logs(created_at DESC);

-- Intentos de login fallidos (límite contra fuerza bruta).
CREATE TABLE IF NOT EXISTS login_attempts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  username   TEXT NOT NULL COLLATE NOCASE,
  ip         TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS login_attempts_lookup_idx ON login_attempts(username, created_at);

CREATE TABLE IF NOT EXISTS sidebar_projects (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'trabajando',
  position   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS sidebar_projects_position_idx ON sidebar_projects(position);

-- Módulos del sistema. URLs vacías y desactivados hasta que cada uno se
-- despliegue en la plataforma nueva (se cargan desde el Panel Admin).
INSERT OR IGNORE INTO modules (id, key, name, url, is_active, sort_order) VALUES
  (lower(hex(randomblob(16))), 'calendario',            'Calendario · Incidencias · Acuses', '', 0, 1),
  (lower(hex(randomblob(16))), 'estibadores-bg',        'Control de Estibadores BG',         '', 0, 2),
  (lower(hex(randomblob(16))), 'pedidos',               'Pedidos Caja Venta',                '', 0, 3),
  (lower(hex(randomblob(16))), 'borrados',              'Items Borrados',                    '', 0, 4),
  (lower(hex(randomblob(16))), 'inventario',            'Inventario',                        '', 0, 6),
  (lower(hex(randomblob(16))), 'control-facturas',      'Control de Facturas',               '', 0, 7),
  (lower(hex(randomblob(16))), 'flete',                 'Calculadora de Flete',              '', 0, 10),
  (lower(hex(randomblob(16))), 'productividad-picking', 'Productividad Picking',             '', 0, 11),
  (lower(hex(randomblob(16))), 'monitoreo-pedidos',     'Monitoreo de pedidos',              '', 0, 12);
