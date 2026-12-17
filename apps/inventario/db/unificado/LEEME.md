# App unificada — puesta en marcha

La app de los botones **Inventario** y **Calendario** del launcher tiene cuatro
apartados: Acuses, Incidencias de recepción, Inventario y Calendario de tareas.

## Datos: alas-api + D1 (sin Supabase)

| Qué | Dónde |
|---|---|
| Base | D1 `alas-calendario` (binding `DB_CALENDARIO`), todas las tablas juntas |
| Esquema y catálogos | `services/alas-api/migrations-calendario/0001_schema.sql`, `0002_seed.sql` |
| Tablas expuestas y RPC | `services/alas-api/src/data/modules/calendario.js` y `calendario-rpc.js` |
| Evidencias (fotos/PDF) | bucket `evidencias` de alas-api (KV, grupo `calendario`) |

Cada página (index.html, `public/acuse/views/*.html`, `public/inventario-app/index.html`)
carga `https://alas-api.alas-api.workers.dev/client/alas-client.js` con
`data-module="inventario,calendario"`. Ese script toma el token del launcher y expone
`window.Alas.db` (misma forma que supabase-js). No hay claves en el front.

Los archivos `db/*.sql` son el esquema Postgres anterior: quedan como referencia.

## Migraciones

```
cd services/alas-api
npx wrangler d1 migrations apply alas-calendario --local    # pruebas
npx wrangler d1 migrations apply alas-calendario --remote   # producción
```

La importación de datos del proyecto viejo se hace aparte.

## Desarrollo local

`npm run dev` usa la plataforma (hace falta entrar desde el launcher).
Con `VITE_REQUIRE_ALAS_SSO=false` (p. ej. `npm run dev:test`) Vite no inyecta
alas-client.js y la app React corre con datos de ejemplo.

## Launcher

- Los botones `inventario` y `calendario` apuntan a la misma URL de Vercel.
- Entrar por la raíz acepta cualquiera de los permisos `inventario`, `calendario` o `acuses`.
