-- Estibadores BG: % a pagar elegido por ALAS para un "se retiró antes" (p. ej. un permiso
-- de salida que se paga entero). NULL = el parcial_pct general.
ALTER TABLE bg_jornada ADD COLUMN pago_pct INTEGER CHECK (pago_pct IS NULL OR (pago_pct >= 0 AND pago_pct <= 100));
