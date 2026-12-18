# alas-api en Vercel + Supabase

La API (el mismo `src/index.js` que corría como Worker de Cloudflare) corre como
**una sola función de Vercel** (Node.js, Fluid compute) en un **proyecto de Vercel
aparte** del launcher. Base: **Supabase Postgres**. Archivos: **Supabase Storage**.

```
navegador ─► https://<api>.vercel.app/<ruta>
               │  vercel.json: todas las rutas → /api (api/index.mjs)
               ▼
             api/index.mjs ── server/runtime.mjs (env, IP real, waitUntil)
               │                └─ server/files-supabase.mjs (env.FILES → Storage REST)
               ▼
             src/index.js (fetch del Worker) ── src/lib/db (DB_ENGINE=postgres → DATABASE_URL)
```

| Archivo | Para qué |
|---|---|
| `api/index.mjs` | Función de Vercel: `export default { fetch(request) }` (firma web estándar de Vercel para Node). |
| `vercel.json` | Sin framework, salida estática `public/` (solo `robots.txt`), rewrite de todo a la función, `maxDuration` 60 s. |
| `server/runtime.mjs` | Lógica común Vercel / servidor Node: arma `env`, valida secretos, IP real, `ctx.waitUntil`. |
| `server/files-supabase.mjs` | `env.FILES` (API de KV) sobre Supabase Storage, con `fetch` (sin SDK). |
| `server/node.mjs` | Servidor Node para desarrollo local (y opción de servidor propio). |
| `scripts/build-client-text.mjs` | Genera `src/generated/alas-client-text.js` (texto de `src/client/alas-client.js`). |
| `.vercelignore` | Que `vercel deploy` desde la CLI no suba `.env`, `.dev.vars` ni datos locales. |

## 1. Supabase

1. **Esquema**: aplicar el SQL de `supabase/` en el proyecto (ver esos archivos).
2. **Bucket privado** para los archivos de los módulos: Dashboard → *Storage* → *New
   bucket* → nombre `alas-files`, **Public bucket: desactivado** (opcional: límite de
   tamaño por archivo de 10 MB). La API entra con la service role key, así que no hacen
   falta políticas sobre `storage.objects`. El bucket privado impide el acceso directo
   desde afuera, y los archivos se sirven por `GET /files/...` de la API.
3. **Cadena de conexión** (`DATABASE_URL`): Dashboard → botón *Connect* → **Transaction
   pooler** (Supavisor en modo transacción, **puerto 6543**). Copiá el host y el usuario
   que te da Supabase, no los escribas a mano:
   `postgresql://postgres.<ref>:<CONTRASEÑA>@<host-del-pooler>:6543/postgres`

   **Por qué el modo transacción (6543) en Vercel:**
   - En el plan gratis, el pooler en **modo sesión** (5432) acepta pocos clientes a la vez
     (unos 15). La API usa un schema por módulo (9 bindings) y cada uno tiene su pool por
     instancia de la función. Con un par de instancias de Vercel ya se agotan
     (*"max clients reached in session mode"*).
   - En modo transacción, las conexiones reales se comparten entre transacciones y la
     escala es mucho mejor. El adaptador lo detecta por el puerto 6543 (o
     `DATABASE_POOL_MODE=transaction`). En ese modo, cada sentencia va envuelta en
     `BEGIN; SET LOCAL search_path …; COMMIT`, porque el `SET` de sesión no se mantiene ni
     se pueden usar sentencias preparadas. Cuesta algunas idas y vueltas más por consulta.
     Por eso importa la región (ver abajo).
   - **No usar la conexión directa** (`db.<ref>.supabase.co`): es solo IPv6 y Vercel no la
     alcanza. Si `DATABASE_URL` apunta ahí o al pooler en 5432, el log de Vercel muestra un
     aviso (sin la URL).
4. **Service role key** (`SUPABASE_SERVICE_ROLE_KEY`): Dashboard → *Project Settings →
   API Keys* → la clave **secreta** (`service_role` o `sb_secret_…`). Además,
   `SUPABASE_URL` = `https://<ref>.supabase.co`.

> **La service role key y la contraseña de la base son secretos de servidor.**
> Van SOLO en las variables de entorno del proyecto de Vercel de la API, marcadas como
> *Sensitive*. NUNCA en el frontend (ninguna variable `VITE_*`), en el repo, en un `.env`
> versionado ni en capturas de pantalla. Si alguna se filtra, rotala en Supabase en el
> momento y actualizá Vercel.

## 2. Proyecto de Vercel (aparte del launcher)

Dashboard → *Add New… → Project* → importar el repositorio y configurar:

- **Root Directory**: `services/alas-api`
- **Framework Preset**: *Other* (lo fija `vercel.json`: `"framework": null`).
- Build y Output: los define `vercel.json` (`node scripts/build-client-text.mjs --public public`,
  salida `public/`). No los cambies en el panel. Sin `public/`, Vercel publicaría la carpeta
  raíz como archivos estáticos, es decir el código fuente.
- **Fluid compute**: tiene que estar activado. Es el valor por defecto en proyectos nuevos;
  revisalo en *Settings → Functions*.
- **Región de la función**: en *Settings → Functions → Function Region*, elegí la región
  de Vercel **más cercana a la región del proyecto de Supabase** (la ves en Supabase, en
  *Project Settings → General*). Cada consulta va y vuelve a la base, así que esto define
  la latencia. También se puede fijar en `vercel.json` agregando
  `"regions": ["<id-de-región>"]` (lista en https://vercel.com/docs/regions). En el plan
  Hobby se elige una sola región.

Con la CLI (alternativa):

```bash
cd services/alas-api
npx vercel link                              # crear/vincular el proyecto (Root Directory = esta carpeta)
npx vercel env add AUTH_SECRET production    # repetir por cada variable (pide el valor sin mostrarlo)
npx vercel deploy --prod
```

### Variables de entorno (Settings → Environment Variables)

| Variable | Valor | Secreta |
|---|---|---|
| `DB_ENGINE` | `postgres` | no |
| `DATABASE_URL` | cadena del **Transaction pooler** (puerto 6543), ver arriba | **sí** |
| `AUTH_SECRET` | 32+ bytes aleatorios (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) | **sí** |
| `SSO_SECRET` | otros 32+ bytes aleatorios, **distinto** de `AUTH_SECRET` | **sí** |
| `ALLOWED_ORIGINS` | dominios del launcher separados por coma (admite `*`), p. ej. los de `wrangler.jsonc` | no |
| `MODULES_BASE_URL` | dominio donde Vercel publica los módulos (hoy `https://alas-modulos.vercel.app`) | no |
| `ALLOW_LOCAL_MODULES` | `false` | no |
| `SUPABASE_URL` | `https://<ref>.supabase.co` | no |
| `SUPABASE_SERVICE_ROLE_KEY` | clave secreta de Supabase | **sí** |
| `SUPABASE_BUCKET` | `alas-files` (opcional; es el valor por defecto) | no |
| `DATABASE_POOL_MAX` | opcional: conexiones por schema y por instancia (por defecto 3) | no |
| `DATABASE_CA_CERT` | opcional: PEM del certificado de Supabase para verificar TLS | no |

Notas:
- Para **conservar las sesiones** del Worker, copiá los mismos `AUTH_SECRET` y
  `SSO_SECRET`. Si generás nuevos, todos tienen que volver a iniciar sesión (no es grave).
- Si falta un secreto o `DATABASE_URL`, la función responde `503` y el log de Vercel dice
  qué variable falta (nunca muestra el valor).
- Si falta `SUPABASE_URL`, todo funciona salvo `/files/*` (responde 500) y queda un aviso
  en el log.
- En el entorno *Preview* conviene usar otra base y otro bucket, de prueba.

### Probar el deploy

```bash
curl https://<api>.vercel.app/health                       # {"ok":true,"service":"alas-api"}
curl -I https://<api>.vercel.app/client/alas-client.js     # 200, application/javascript
```

## 3. Apuntar el launcher y los módulos a la API nueva

1. En el proyecto de Vercel del **launcher**, poné
   `VITE_ALAS_API_URL=https://<api>.vercel.app` (o el dominio propio) y hacé un
   **redeploy**: las variables `VITE_*` se fijan al compilar.
2. Agregá el dominio del launcher a `ALLOWED_ORIGINS` de la API.
3. Los módulos cargan
   `<script src="https://alas-api.alas-api.workers.dev/client/alas-client.js">` con la URL
   **escrita en el HTML** (aparece en varios archivos de `apps/`). Cambiala al dominio nuevo.
   El Worker de Cloudflare puede seguir funcionando en paralelo hasta terminar el corte.

## Límites a tener en cuenta

- **Cuerpo del request y de la respuesta: 4,5 MB** por invocación en Vercel Functions.
  Una subida a `/files/*` más grande falla con 413, aunque el módulo permita 10 MB.
- `maxDuration`: 60 s (`vercel.json`). Las tareas de `ctx.waitUntil` comparten ese tiempo.
- Fluid compute reutiliza la instancia, así que los pools de Postgres se comparten entre
  requests. Se recomienda agregar la dependencia `@vercel/functions` y llamar a
  `attachDatabasePool(pool)` al crear cada `pg.Pool`: así se cierran las conexiones
  ociosas antes de que la instancia se suspenda. Si el paquete está instalado,
  `api/index.mjs` ya usa su `waitUntil`.

## Desarrollo local

```bash
cp server/.env.example .env      # completar AUTH_SECRET y SSO_SECRET
node server/node.mjs             # http://127.0.0.1:8787 con DB_ENGINE=pglite (Postgres en WASM, data/pglite)
```

- Sin `SUPABASE_URL`, los archivos se guardan en disco (`data/files`).
- Para probar contra Supabase desde la PC: `DB_ENGINE=postgres` + `DATABASE_URL`.
- `node --test test/node-server.test.mjs` prueba el runtime, Storage (con un `fetch`
  simulado) y la función de Vercel llamada con un `Request`.

## Texto del cliente (`/client/alas-client.js`)

`src/index.js` sirve el texto de `src/client/alas-client.js`. En Workers eso lo hacía una
regla `Text` de wrangler, que no existe en Node ni en Vercel. La solución es
`scripts/build-client-text.mjs`: genera `src/generated/alas-client-text.js`
(`export default "<texto>"`), que funciona igual en Workers, Node y Vercel. La carpeta
`generated/` no entra en el glob `**/client/*.js` de wrangler. El archivo generado se
versiona, Vercel lo regenera en cada build y `test/node-server.test.mjs` falla si quedó
desactualizado. **Cada vez que edites `src/client/alas-client.js`, corré
`node scripts/build-client-text.mjs`.**
