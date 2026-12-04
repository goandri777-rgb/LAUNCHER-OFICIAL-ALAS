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

## Estructura

```
src/domain/    tipos, cálculos puros (calc.ts), operaciones atómicas (ops.ts), datos demo (seed.ts)
src/data/      store (zustand + IndexedDB), importadores Excel/CSV, hooks, cliente Supabase opcional
src/scene/     escena 3D (React Three Fiber): layout, texturas, modelos
src/pages/     las 11 secciones del menú + ficha de producto
src/ui/        componentes y formato
supabase/      esquema SQL con RLS y RPC de traslados
docs/          FORMULAS.md · SUPABASE.md · ASSETS_3D.md
```

## Reglas

- No se inventan ventas, costos ni stock. Lo que falta se muestra como **SIN DATOS**, **SIN VENTAS** o **NO VALORIZADO**.
- Las sugerencias son recomendaciones. La decisión es de la persona usuaria.
- Ninguna credencial va en el código. Ver `.env.example` y `docs/SUPABASE.md`.
