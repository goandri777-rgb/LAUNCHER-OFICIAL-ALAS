# Registro de assets 3D

El proyecto todavía no cuenta con modelos GLB de ALAS. Toda la escena usa **modelos propios hechos con primitivas de Three.js** y **texturas procedurales** dibujadas en canvas (`src/scene/textures.ts`). No hay descargas externas.

| Elemento | Estado actual | Pendiente para la versión final |
|---|---|---|
| Camión (tractor + semirremolque) | Modelo propio: cabina, parabrisas, espejos, faros, paragolpes, tanques, chasis, faldones, 10 ruedas con llanta, puertas traseras. Lona con **logo oficial ALAS** (`public/logo-alas.png`) en flota propia | GLB con medidas reales de la flota |
| Autoelevador | Modelo propio: chasis, contrapeso, techo de protección, mástil, carro con horquillas animadas, asiento, volante, baliza | GLB de la marca usada |
| Pallet + carga | Base de madera con textura y bulto de cartón texturizado | Variantes por tipo de carga |
| Edificio | Modular: techo a dos aguas por naves con chapa trapezoidal, lucernarios, columnas azules, muelles con marco, puerta seccional, nivelador y topes, oficinas y garita | Dimensiones reales de cada depósito (hoy son **medidas de escena** definidas en `src/domain/seed.ts`; los sectores sí se editan en Configuración) |
| Racks | Instanciados: parantes azules y largueros naranjas por nivel | — |
| Logo en techo | Disco con el triángulo del logo ALAS | — |

Para reemplazar un modelo por un GLB, cargarlo con `useGLTF` de drei dentro del mismo componente (`TruckModel`, `ForkliftModel`, `PalletModel`) y respetar su origen local (documentado en `Scene.tsx`).
