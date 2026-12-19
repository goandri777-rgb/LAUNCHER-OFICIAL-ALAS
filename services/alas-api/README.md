# alas-api · Cloudflare Workers + D1

Backend propio de la plataforma ALAS. Reemplaza lo que el launcher usaba de
Supabase: **Auth**, tablas con **RLS**, las **RPC** y las Edge Functions
`issue-sso-token`, `verify-sso-token` y `admin-create-user`.

- Producción: `https://alas-api.alas-api.workers.dev`
- Base D1: `alas-core` (`ab6ec409-7a55-49bf-81eb-95cf10943955`)
- Cuenta Cloudflare: `fbddb6c3…` (no es la de picking)

## Cómo funciona la seguridad

| Antes (Supabase) | Ahora (alas-api) |
|---|---|
| Supabase Auth (email + contraseña) | Usuario + contraseña con hash PBKDF2-SHA256 (100k iteraciones) en D1 |
| JWT de Supabase | Token de sesión HMAC (12 h) + tabla `sessions`: el logout y el bloqueo cortan al instante |
| RLS + `is_admin()` | Cada ruta valida sesión y rol en el Worker (`requireUser` / `requireAdmin`) |
| `get_allowed_modules`, `open_module` | `GET /modules`, `POST /modules/open` (mismas reglas de roles exclusivos) |
| Edge Function `verify-sso-token` | `POST /sso/verify` — **mismo contrato** `{ valid, payload }` y mismo formato de token |
| — | Límite de intentos: 5 fallos por usuario (o 30 por IP) bloquean 15 min |

Los secretos `AUTH_SECRET` y `SSO_SECRET` viven solo en Cloudflare
(`wrangler secret put …`). Nunca en el código ni en variables `VITE_*`.

## Rutas

| Método | Ruta | Quién |
|---|---|---|
| GET | `/health` | público |
| POST | `/auth/login` `{username,password}` → `{token, expiresAt, profile}` | público |
| POST | `/auth/logout` · GET `/auth/me` | sesión |
| GET | `/modules` → `{catalog, allowed}` (sin URLs) | sesión |
| POST | `/modules/open` `{moduleKey}` → `{url, token}` | sesión + permiso |
| POST | `/sso/verify` `{token}` → `{valid, payload}` | público (lo llaman los módulos) |
| POST | `/sso/refresh` `{token}` → `{valid, token, payload}` (solo tokens vigentes) | público |
| GET | `/client/alas-client.js` — cliente para los módulos | público |
| POST | `/data/:module/:table` — consultas tipo supabase-js | token de módulo + permiso |
| GET/POST | `/admin/users` | admin |
| PATCH/DELETE | `/admin/users/:id` | admin |
| POST | `/admin/users/:id/active` · `/blocked` `{value}` · `/password` `{password}` | admin |
| GET | `/admin/users/:id/permissions` | admin |
| PUT/DELETE | `/admin/users/:id/permissions/:moduleId` | admin |
| GET · PATCH | `/admin/modules` · `/admin/modules/:id` | admin |
| GET | `/admin/logs?limit=100` | admin |
| GET | `/sidebar-projects` | sesión |
| POST/PATCH/DELETE | `/sidebar-projects[/:id]`, POST `/sidebar-projects/reorder` | admin |

## Módulos: datos sin Supabase

Cada módulo carga un solo script y usa `Alas.db` igual que antes usaba `sb` de supabase-js:

```html
<script src="https://alas-api.alas-api.workers.dev/client/alas-client.js"
        data-module="flete" data-launcher="https://launcher-tawny.vercel.app,https://launcher-oficial-alas.vercel.app"></script>
<script> const sb = Alas.db; /* sb.from(tabla).select().eq()... */ </script>
```

- **Sesión**: toma `?alas_token=` del launcher, lo verifica, lo renueva antes de que venza (`/sso/refresh`) y, si venció, se lo pide al launcher por `postMessage` (el launcher solo responde al iframe de ese módulo y a su dominio).
- **Launcher**: `data-launcher` admite varios orígenes (comas o espacios). Dentro del iframe solo se aceptan mensajes del padre si su origen está en la lista, y el pedido de token solo se entrega a esos orígenes. `Alas.launcherUrl()` da la dirección para volver: el launcher que abrió el módulo o, si no se sabe, el último usado en ese navegador, y si no `DEFAULT_LAUNCHER` de [src/client/alas-client.js](src/client/alas-client.js) (hoy `launcher-oficial-alas`, que funciona antes y después del corte de `launcher-tawny`).
- **Datos**: `POST /data/<módulo>/<tabla>` con el token del módulo. Solo tablas listadas en [src/data/registry.js](src/data/registry.js); columnas validadas contra el esquema real; valores siempre como parámetros. Quitar el permiso o bloquear al usuario corta el acceso al instante.
- **CORS**: las rutas `/data/<módulo>` aceptan el dominio cargado como URL del módulo en el panel admin.
- **Soportado**: `select/insert/update/upsert/delete`, `eq neq gt gte lt lte like ilike is in not(is null) or match`, `order`, `limit`, `range`, `single`, `maybeSingle`. No hay `rpc` ni tiempo real.
- **Bases por módulo**: Calculadora de flete → D1 `alas-flete` (binding `DB_FLETE`, migraciones en `migrations-flete/`, `npm run db:migrate:flete:local|remote`).

Para sumar un módulo: crear su D1, agregar el binding en `wrangler.jsonc`, sus migraciones y su entrada en `registry.js`.

## Uso

```bash
npm install

# Local (base D1 local en .wrangler/, no toca Cloudflare)
cp .dev.vars.example .dev.vars        # completar AUTH_SECRET y SSO_SECRET
npm run db:migrate:local
npm run create-admin -- --username admin --local
npm run dev                           # http://127.0.0.1:8787
ADMIN_PASSWORD=... npm test           # prueba de punta a punta (con npm run dev corriendo)

# Cloudflare
npm run db:migrate:remote
npm run create-admin -- --username admin --name "Administrador" --remote
npm run deploy
```

`create-admin` hashea la contraseña en tu PC y la guarda directo en D1; si el
usuario ya existe, lo vuelve admin y le cambia la contraseña.

## Orígenes permitidos (CORS)

`ALLOWED_ORIGINS` en `wrangler.jsonc` (en Vercel, la variable del proyecto). Tiene que
incluir los dos dominios del launcher: `launcher-tawny.vercel.app` y
`launcher-oficial-alas.vercel.app`. Al publicar cada módulo nuevo en Vercel,
agregar su dominio y volver a desplegar. `/sso/verify` acepta cualquier origen
porque solo confirma tokens firmados.
