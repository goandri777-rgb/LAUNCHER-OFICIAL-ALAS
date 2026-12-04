# WARETRACK ALAS

Plataforma de gestión e inteligencia logística para **Depósito Central** y **Depósito Luque-Sanber**. Incluye:

- escena 3D isométrica de los depósitos;
- inventario independiente por depósito y consolidado;
- valorización, ventas, rotación, cobertura y sobrestock;
- sugerencias de traslado, que nunca se ejecutan solas;
- traslados con estados y tránsito separado;
- trabajos, personal y equipos;
- reportes en Excel y PDF.

## Uso

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests unitarios de cálculos
npm run build      # typecheck + build de producción en dist/
```

Al abrir por primera vez arranca en **MODO DEMO**: datos de ejemplo marcados, en un espacio separado. Con el botón **MODO DEMO / DATOS REALES** se cambia al espacio real. Ese espacio empieza vacío y se carga desde **Inventario → Importar** con archivos Excel/CSV.

### Mapa 3D

- Zoom, rotación, desplazamiento y botón de centrar. Tocá un depósito para entrar y el botón de inicio para volver.
- Tocá un camión, autoelevador, muelle o pallet para seleccionarlo: se marca con esquineros azules, la cámara se acerca y el panel derecho muestra su detalle.
- Abajo: **Seguimiento de traslado**, que sigue al camión elegido, y **Mesa de operaciones** (muelles, autoelevadores, camiones), donde cada fila selecciona el objeto en el mapa.
- Tecla **/** abre el buscador global (depósitos, camiones, autoelevadores, productos).
- En DEMO los camiones hacen el ciclo completo de muelle y los autoelevadores guardan pallets. Es solo visual y no toca datos. Se controla con **Iniciar / Pausar / Reiniciar**.
- Al elegir un camión en tránsito o un traslado, el mapa muestra la ruta con **Origen** y **Destino**.
- La calidad gráfica se ajusta sola al equipo. Para medir el rendimiento: `?perf=1` o **Ctrl+Shift+P** (solo en desarrollo). Detalle en `docs/ASSETS_3D.md`.

## Estructura

```
src/domain/    tipos, cálculos puros (calc.ts), operaciones atómicas (ops.ts), datos demo (seed.ts)
src/data/      store (zustand + IndexedDB), importadores Excel/CSV, hooks, cliente Supabase opcional
src/scene/     escena 3D (React Three Fiber): layout, texturas, modelos
src/pages/     las 11 secciones del menú + ficha de producto
src/ui/        componentes, formato y animaciones (motion.tsx, GSAP)
supabase/      esquema SQL con RLS y RPC de traslados
docs/          FORMULAS.md · SUPABASE.md · ASSETS_3D.md
```

## Reglas

- No se inventan ventas, costos ni stock. Lo que falta se muestra como **SIN DATOS**, **SIN VENTAS** o **NO VALORIZADO**.
- Las sugerencias son recomendaciones. La decisión es de la persona usuaria.
- Ninguna credencial va en el código. Ver `.env.example` y `docs/SUPABASE.md`.
