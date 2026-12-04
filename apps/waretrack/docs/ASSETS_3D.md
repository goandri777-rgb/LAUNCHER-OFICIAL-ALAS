# Registro de assets 3D

El proyecto todavía no cuenta con modelos GLB de ALAS. Toda la escena usa **modelos propios hechos con geometría de Three.js** (cajas redondeadas, cilindros, instancias) y **texturas procedurales** dibujadas en canvas (`src/scene/textures.ts`). No hay descargas externas.

La referencia visual está en `docs/referencias/waretrack.jpg`. Se tomó como guía de estilo, no se copiaron marcas ni nombres de la referencia: todo lleva la identidad de ALAS.

| Elemento | Archivo | Estado actual | Pendiente para la versión final |
|---|---|---|---|
| Camión de caja | `models.tsx` → `TruckModel` | Cabina adelantada (azul en flota propia, blanca en terceros), parabrisas, parrilla, faros, espejos, ruedas duales traseras, puertas que se abren al operar. Caja con **logo oficial ALAS** (`public/logo-alas.png`) o con el nombre del transportista | GLB con medidas reales de la flota |
| Autoelevador | `models.tsx` → `ForkliftModel` | Amarillo, contrapeso, techo de protección, mástil, horquillas animadas, baliza. Lleva **operario con chaleco y casco** | GLB de la marca usada |
| Pallet + carga | `models.tsx` → `PalletModel`, `Scene.tsx` → `Pallets` | Base de madera; carga en cajas de cartón apiladas 2×2 o cajones de madera (ubicaciones de piso). La altura sigue la cantidad real de la ubicación | Variantes por tipo de carga |
| Edificio | `Scene.tsx` → `Building` | Laterales y fondo de chapa azul, frente blanco con faja azul, techo por naves con lucernarios, muelles con marco azul, sello, nivelador, topes y número; portón que sube cuando el camión opera; oficina anexa | Dimensiones reales de cada depósito (hoy son **medidas de escena** en `src/domain/seed.ts`) |
| Racks | `Scene.tsx` → `Racks` | Instanciados: parantes azules, largueros naranjas y bandejas | — |
| Entorno | `models.tsx` | Árboles low-poly instanciados, contenedores, autos del personal, columnas de luz, edificios vecinos, calles con veredas y senda peatonal | — |
| Selección | `models.tsx` → `SelectBox`, `Pin` | Esquineros azules, base que pulsa, etiqueta flotante; pin azul sobre cada depósito | — |

## Simulación de muelles (solo DEMO)

`src/scene/sim.ts` mueve los camiones demo en un ciclo: llega por la calle → entra por el portón → atraca de reversa → se carga o descarga pallet a pallet con un autoelevador → sale. Un único reloj gobierna la escena y los paneles (Inspector, Seguimiento, Mesa de operaciones), así muestran lo mismo.

- No modifica el inventario ni ningún dato; los paneles lo indican con la etiqueta **DEMO**.
- En **DATOS REALES** no se simula: el camión se ve quieto en el muelle registrado y no se muestra avance de pallets.
- No se muestran campos sin dato de origen (batería, hora estimada de llegada, modelo, horas de uso, % a tiempo).

## Reemplazar por GLB

Cargar el modelo con `useGLTF` de drei dentro del mismo componente (`TruckModel`, `ForkliftModel`, `PalletModel`) y respetar su origen local: el camión tiene el origen en las puertas traseras y se extiende hacia +z.
