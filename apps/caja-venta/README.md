# Caja Ventas (Pedidos Caja Venta)

App web para importar pedidos desde Excel, ver el dashboard operativo y administrar los estados de los pedidos. Se abre desde el launcher ALAS (clave de módulo `pedidos`).

## Arquitectura

- Frontend estático: `index.html`, `views/`, `js/`, `css/`, `assets/` y `vendor/` (deploy en Vercel).
- Sesión y datos: `alas-client.js`, servido por alas-api (Cloudflare Worker), se carga en cada vista antes del código de la app:
  ```html
  <script src="https://alas-api.alas-api.workers.dev/client/alas-client.js" data-module="pedidos" data-launcher="https://launcher-tawny.vercel.app,https://launcher-oficial-alas.vercel.app"></script>
  ```
  Toma el token del launcher, lo renueva y expone `window.Alas` y `window.AlasAuthClient`.
- Base de datos: Cloudflare D1 `alas-caja` (binding `DB_CAJA`).
  - Esquema: `services/alas-api/migrations-caja/` del monorepo.
  - Tablas, permisos y funciones del servidor: `services/alas-api/src/data/modules/caja.js`.
- `js/supabase.js` (nombre heredado) es la capa de datos: lee con `Alas.db` y escribe con las rpc del módulo (`importar_pedidos`, `cambiar_estado`, `anular`, `traspasar`, `borrar`, `crear_pedido`, `actualizar_pedido`, `registrar_auditoria`, `crear_repartidor`, `resumen`, `valores_unicos`). También resuelve en el navegador las rutas `/api/...` que usa la UI (`js/api.js`).
- El usuario de historial y auditoría lo pone el servidor a partir del token. El borrado definitivo de pedidos solo lo puede hacer el rol `admin`.
- Notificaciones del dashboard: consulta la auditoría cada 10 s.
- `server.js` es solo un servidor local de archivos estáticos.

## Ejecutar local

```powershell
npm start
```

- Dashboard: `http://localhost:3000/views/dashboard-Cajaventa.html`
- Pedidos: `http://localhost:3000/views/pedidos.html`

Para que funcione la sesión hay que abrir el módulo desde el launcher (o pasar `?alas_token=`) y el origen tiene que estar permitido en alas-api.

## Base de datos

Desde `services/alas-api`:

```powershell
npm run db:migrate:caja:local    # base local de prueba
npm run db:migrate:caja:remote   # producción
```

## Verificación

```powershell
npm run check
```

Revisa la sintaxis de todos los `.js`.

## Antes de desplegar

- No incluir `.env` ni `node_modules`.
- Verificar `npm run check`.
- No agregar claves ni URLs de bases de datos al frontend: todo pasa por alas-api.
