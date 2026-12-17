# Monitoreo de pedidos

Este módulo se sirve desde `/monitoreo-pedidos/` en el proyecto Vercel conectado a este repositorio. El tablero usa la API Worker de Cloudflare para los datos de D1.

## Archivos

- `index.html`: tablero; el modelo de clientes no queda incrustado.
- `worker-client.js` y `worker-config.js`: sesión ALAS y conexión con el Worker.
- `worker/`: fuente del Worker, configuración Wrangler y migración D1.
- `20261216_add_monitoreo_pedidos_module.sql`: registro inactivo del módulo para el SQL Editor de Supabase del Launcher. No se ejecuta en D1.

## Publicación y acceso

La rama `main` del repositorio contiene el proyecto OTIF actual. Este módulo está en su propia carpeta y queda disponible en `/monitoreo-pedidos/` cuando Vercel publique el repositorio.

La API de D1 ya está desplegada en:

```text
https://alas-monitoreo-pedidos-api.alasmp2026.workers.dev
```

Al obtener la URL pública de Vercel:

1. En `worker/wrangler.jsonc`, cambia `ALLOWED_ORIGINS` de `http://localhost:8788` al origen Vercel exacto, sin barra final, y ejecuta `npx wrangler deploy` desde `monitoreo-pedidos/worker`.
2. Ejecuta `20261216_add_monitoreo_pedidos_module.sql` en el SQL Editor del Supabase del Launcher.
3. Actualiza `public.modules.url` a `https://TU-DOMINIO/monitoreo-pedidos/`, activa el módulo y asigna el permiso `monitoreo-pedidos` desde ALAS.
4. Abre el módulo desde ALAS y carga el Excel o el modelo JSON local para importar los datos a D1.

La validación de identidad y permisos sigue pasando por el SSO existente de ALAS. Las filas del tablero y los cambios compartidos se guardan en D1.
