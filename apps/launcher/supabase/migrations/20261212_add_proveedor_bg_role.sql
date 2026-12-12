-- ALAS Launcher - rol externo para el personal de la empresa BG (estibadores).
--
-- Correr ANTES de 20261212_estibadores_bg_module.sql (un valor nuevo de un enum
-- tiene que estar confirmado antes de usarse).
alter type public.user_role add value if not exists 'proveedor-bg';
