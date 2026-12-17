# API D1 de Monitoreo de pedidos

Este Worker conecta la página con D1 y verifica los tokens con el verificador SSO que ya usa ALAS. Supabase queda únicamente para el acceso y los permisos del Launcher; los datos del módulo se guardan en D1.

## Despliegue

1. En `wrangler.jsonc`, cambia `ALLOWED_ORIGINS` por el origen exacto de la página publicada, por ejemplo `https://monitoreo-pedidos.pages.dev` (sin una barra final). Durante desarrollo, el valor local es `http://localhost:8788`.
2. Desde esta carpeta, inicia sesión y aplica la migración idempotente al D1 que ya creaste:

   ```powershell
   npx wrangler login
   npx wrangler d1 migrations apply alas-monitoreo-pedidos --remote
   npx wrangler deploy
   ```

   La migración usa `IF NOT EXISTS`, así que también puede registrar el esquema que ejecutaste desde el panel D1.
3. Copia la URL `workers.dev` que entrega el despliegue en `worker-config.js`, en `apiBaseUrl`.
4. Publica `Pendientes_de_Envio_Alas.html`, `worker-config.js` y `worker-client.js` en Cloudflare Pages. Luego agrega el dominio que Pages asignó a `ALLOWED_ORIGINS` en `wrangler.jsonc` y vuelve a ejecutar `npx wrangler deploy`.
5. Ejecuta una vez el SQL [20261216_add_monitoreo_pedidos_module.sql](../../logistic-launcher/supabase/migrations/20261216_add_monitoreo_pedidos_module.sql) en el SQL Editor del proyecto Supabase del Launcher. Cuando tengas la URL pública de Pages, activa el módulo con:

   ```sql
   UPDATE public.modules
   SET url = 'https://TU-PAGINA.pages.dev', is_active = true
   WHERE key = 'monitoreo-pedidos';
   ```

   Asigna el permiso `monitoreo-pedidos` a los usuarios desde el panel de administración de ALAS.

La importación se hace desde el botón **Actualizar** de la página. Acepta el Excel de origen y también el modelo JSON local guardado fuera de la carpeta publicable. El Worker prepara una importación en estado `staging` y solo la activa cuando termina de insertar todos los datos; si falla, la importación activa anterior sigue disponible.

## Configuración y permisos

- `DB` apunta al D1 `alas-monitoreo-pedidos` (`dacf5caa-a7cd-4ead-9ab7-c6add314a745`).
- `SSO_VERIFY_URL` apunta al verificador SSO existente en el proyecto del Launcher. No requiere copiar `SSO_SECRET` a Cloudflare.
- `ALLOWED_ORIGINS` debe contener el origen exacto publicado. Separa varios orígenes con comas.
- El Worker acepta operaciones solo si el verificador SSO confirma un token vigente que incluya el permiso `monitoreo-pedidos`.

No despliegues la página antes de completar `apiBaseUrl` y `ALLOWED_ORIGINS`.
