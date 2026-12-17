-- Cambio de contraseña por el propio usuario.
-- must_change_password = 1 obliga a cambiarla al entrar (claves provisorias
-- creadas por un admin o por la importación de usuarios del launcher viejo).
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0
  CHECK (must_change_password IN (0,1));

-- Usuarios que todavía nunca entraron = tienen la clave provisoria.
UPDATE users SET must_change_password = 1 WHERE last_login IS NULL;
