# Pedidos en tiempo y forma (OTIF) — ALAS

Módulo del Launcher **"Reporte de pedidos en tiempo y forma"**. Mide el cumplimiento OTIF
(*On Time In Full*) **por pedido**, a partir del export de pedidos/entregas de SAP.

> Este repo antes contenía **Productividad Picking**. Ese módulo ahora vive dentro de
> Items Borrados (`itemsborrados/picking/`). El código viejo quedó en la etiqueta
> `archive/picking-standalone`.

## Cómo se calcula
- **Completo**: todas las líneas del pedido entregadas y facturadas (`Cant.Fact. >= Ctd.ped.`).
- **A tiempo**: horas hábiles desde la carga del pedido hasta la **última** entrega ≤ plazo (SLA).
  El plazo se busca por condición de envío → departamento → zona → valor por defecto.
- **Entregado** = etapa 5 (culminado y entregado). Etapa 06 (no entregado) cuenta como **fuera de plazo**.
- Pedidos con entregas en etapa 04 (chofer) u otras sin cerrar **no se evalúan**: van a la lista
  *Entregas sin cerrar* para que logística las cierre en SAP.
- Calendario laboral, feriados, plazos y meta: tabla `otif_config`.

## Archivos
| Archivo | Qué hace |
|---|---|
| `index.html`, `style.css`, `app.js` | Pantalla (shell del ecosistema + Resumen + animaciones GSAP) |
| `otif-calc.js` | Motor OTIF (horas hábiles en hora de Paraguay, SLA, agrupaciones) |
| `otif-import.js` | Lee el Excel de SAP tal cual sale y lo guarda (upsert, no duplica) |
| `otif-worker.js` | Lee el Excel en segundo plano para que la carga sea fluida |
| `analisis/` | Scripts del informe "por qué no llegamos al 85 %" (`bajar.js` pendiente de portar) |

## Cómo se conecta
- **Sesión y datos**: `index.html` carga `alas-client.js` desde alas-api
  (`data-module="productividad-picking"`). Expone `window.Alas.db` (mismo API que supabase-js)
  y `AlasAuthClient`; sin sesión muestra el aviso y vuelve al Launcher
  (el que lo abrió: `launcher-tawny` o `launcher-oficial-alas`, ver `data-launcher`). `app.js` usa `Alas.db` como `DB`.
- **Base**: Cloudflare D1 `alas-otif` (binding `DB_OTIF`). Tablas y vista `otif_v_pedidos` en
  `services/alas-api/migrations-otif/` (`0001_schema.sql`, `0002_seed.sql` con config y 190 regiones).
- **Permisos** (`services/alas-api/src/data/modules/otif.js`): todos los que tienen el módulo leen;
  solo **admin** y **supervisor** escriben (subir el Excel y editar parámetros), controlado en el servidor.
- Fechas-hora: se guardan en ISO UTC (`...Z`); el motor las pasa a hora de Paraguay.

Los Excel no se suben al repo (`.gitignore`).
