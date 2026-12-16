# Monitoreo de pedidos

El repositorio `ITEMSBORRADOS` publica el sitio desde la raíz. Esta carpeta queda disponible en:

```text
https://itemsborrados.vercel.app/monitoreo-pedidos/
```

El tablero está en `index.html`; `worker-client.js` y `worker-config.js` lo conectan con la API de D1. No contiene el modelo incrustado de clientes. La copia local de ese modelo se puede cargar desde **Actualizar** como JSON o usando el Excel.

## Infraestructura

- API Worker: `https://alas-monitoreo-pedidos-api.alasmp2026.workers.dev`
- D1: `alas-monitoreo-pedidos` (`dacf5caa-a7cd-4ead-9ab7-c6add314a745`)
- `worker/`: código del Worker, Wrangler y migración de D1.
- `20261216_add_monitoreo_pedidos_module.sql`: SQL para registrar el acceso en Supabase del Launcher. Ejecútalo allí; no en la consola D1.

El Worker valida identidad y permisos con el SSO existente de ALAS. Los pedidos, decisiones, programaciones y feriados del módulo se guardan en D1.

## Activar en ALAS

Después de que Vercel publique esta carpeta:

1. Ejecuta `20261216_add_monitoreo_pedidos_module.sql` en el SQL Editor de Supabase del Launcher.
2. Actualiza `public.modules.url` a `https://itemsborrados.vercel.app/monitoreo-pedidos/` y activa el módulo.
3. Asigna el permiso `monitoreo-pedidos` a los usuarios en ALAS.
4. Abre el módulo desde el Launcher y carga el Excel o `Monitoreo-pedidos-modelo-local.json`.

Para publicar cambios del Worker, desde `monitoreo-pedidos/worker` ejecuta `npx wrangler deploy`. El origen CORS autorizado está configurado como `https://itemsborrados.vercel.app`.
