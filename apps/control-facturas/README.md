# Control de Facturas · Tablero de Facturación Diaria

App estática (Vercel, `outputDirectory: "."`). Clave del launcher: `control-facturas`.

## Sesión y datos
- Se entra **solo desde el launcher** (`https://launcher-tawny.vercel.app` o `https://launcher-oficial-alas.vercel.app`, ver `data-launcher` en `index.html`). No hay login propio.
- `alas-client.js` (servido por alas-api) toma el token, lo renueva y expone `window.Alas.db`
  (subconjunto de supabase-js) y `window.AlasAuthClient`.
- `db-api.js` arma `window.TableroDB` sobre `Alas.db`. Base: D1 `alas-facturas`
  (binding `DB_FACTURAS`). Esquema: `services/alas-api/migrations-facturas/`.
  Permisos y opciones: `services/alas-api/src/data/modules/facturas.js`.

## Tablas
- `tablero_snapshot` — snapshot procesado del Excel SAP, 1 fila por (anio, mes). Escriben admin/supervisor.
- `feriados` — feriados compartidos. Escriben admin/supervisor.
- `registro_entregas` — escaneo de entregas (UNIQUE por entrega → alerta de duplicado).
  Cualquier usuario del módulo registra; el servidor completa quién lo hizo.
- RPC `month_totals` — totales por mes de cada snapshot sin bajar el JSON entero.

## Roles
- `admin` / `supervisor`: cargan la base (Actualizar datos) y feriados.
- `registro`: solo ve "Control de facturas".
- Resto: solo lectura del tablero + registro de entregas.

Los registros de otros usuarios aparecen solos (consulta cada ~8 s con la pestaña visible).

`alas_reporte_mensual_9.html` y `presentacion.html` son páginas sueltas, sin backend.
