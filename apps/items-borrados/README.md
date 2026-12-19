# Items Borrados (+ Productividad Picking)

App estática (Vercel, sin build). Módulo del launcher: `borrados`.

- **Sesión**: `alas-client.js` de alas-api (`data-module="borrados"`), cargado en el `<head>` de
  `index.html` y de `picking/index.html` (el iframe comparte el token guardado). Sin login local:
  usuarios y roles se gestionan en el launcher ALAS. `alas-bypass.js` arranca la app con ese usuario.
- **Datos**: `getSupabase()` (app.js) y `window.__pickingDB` (picking/db-config.js) devuelven
  `Alas.db` → alas-api, base D1 `alas-borrados`.
  - Esquema: `services/alas-api/migrations-borrados/0001_schema.sql`
  - Tablas y rpc: `services/alas-api/src/data/modules/borrados.js`
    (`get_dashboard_stats`, `importar_items`, `reemplazar_stock`)
- **Launcher**: el que abrió el módulo (`Alas.launcherUrl()` de alas-client.js, orígenes en `data-launcher`: `launcher-tawny` y `launcher-oficial-alas`). `alas-sso-config.js` queda como respaldo si alas-client.js no cargó.
- **Local**: `node server.js` (puerto 4000). Necesita una sesión válida del launcher.
