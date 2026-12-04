# Registro de assets 3D

El proyecto todavía no cuenta con modelos GLB de ALAS. Toda la escena usa **modelos propios hechos con geometría de Three.js** (cajas redondeadas, cilindros, instancias) y **texturas procedurales** dibujadas en canvas (`src/scene/textures.ts`). No hay descargas externas.

La referencia visual está en `docs/referencias/waretrack.jpg`. Se tomó como guía de estilo, no se copiaron marcas ni nombres de la referencia: todo lleva la identidad de ALAS.

| Elemento | Archivo | Estado actual | Pendiente para la versión final |
|---|---|---|---|
| Camión de caja | `models.tsx` → `TruckModel` | Cabina adelantada (azul en flota propia, blanca en terceros), parabrisas, parrilla, faros, espejos, ruedas duales traseras, puertas que se abren al operar. Caja con **logo oficial ALAS** (`public/logo-alas.png`) o con el nombre del transportista | GLB con medidas reales de la flota |
| Autoelevador | `models.tsx` → `ForkliftModel` | Amarillo, contrapeso, tanque de gas, techo de protección, mástil con cadenas y cilindros, horquillas animadas, baliza y luz azul de seguridad en el piso. Lleva **operario con chaleco y casco** | GLB de la marca usada |
| Pallet + carga | `models.tsx` → `PalletModel`, `Scene.tsx` → `Pallets` | Pallet con estructura real (tablas, tacos y largueros); carga en cajas de cartón apiladas 2×2 o cajones de madera (ubicaciones de piso). La altura sigue la cantidad real de la ubicación | Variantes por tipo de carga |
| Edificio | `Scene.tsx` → `Building` | Laterales y fondo de chapa azul, frente blanco con faja azul, techo por naves con lucernarios, muelles con marco azul, sello, nivelador, topes y número; techo con ventilaciones, equipos de aire y parapetos; cartel ALAS en el frente, aleros y luz en cada muelle, puerta de personal con salida de emergencia, bolardos; portón que sube cuando el camión opera; oficina anexa | Dimensiones reales de cada depósito (hoy son **medidas de escena** en `src/domain/seed.ts`) |
| Racks | `Scene.tsx` → `Racks` | Instanciados: parantes azules, largueros naranjas y bandejas | — |
| Entorno | `models.tsx`, `Scene.tsx` → `Site` | Contenedores, playa de camiones estacionados, columnas de luz, contenedor de residuos, franja peatonal amarilla frente a los muelles, flechas y línea de pare, calles con veredas | — |
| Selección | `models.tsx` → `SelectBox`, `Pin` | Esquineros azules, base que pulsa, etiqueta flotante; pin azul sobre cada depósito | — |

## Simulación de muelles (solo DEMO)

`src/scene/sim.ts` mueve los camiones demo en un ciclo: llega por la calle → entra por el portón → atraca de reversa → se carga o descarga pallet a pallet con un autoelevador → sale. Un único reloj gobierna la escena y los paneles (Inspector, Seguimiento, Mesa de operaciones), así muestran lo mismo.

- No modifica el inventario ni ningún dato; los paneles lo indican con la etiqueta **DEMO**.
- En **DATOS REALES** no se simula: el camión se ve quieto en el muelle registrado y no se muestra avance de pallets.
- No se muestran campos sin dato de origen (batería, hora estimada de llegada, modelo, horas de uso, % a tiempo).

## Controles de la simulación

Arriba del mapa, en DEMO: **Iniciar**, **Pausar** y **Reiniciar el ciclo**. En pausa la escena deja de redibujarse.

Además de los camiones, un autoelevador por sector hace en DEMO un ciclo de guardado: toma el pallet, va por el pasillo, lo sube a la altura del nivel, lo deja y vuelve. En DATOS REALES los autoelevadores quedan quietos.

## Rendimiento

Medido en la PC de referencia (NVIDIA GT 710, 1920×1080), en las mismas 4 vistas:

| Vista | Antes | Después |
|---|---|---|
| General (2 depósitos) | 7 FPS | 60 FPS · 295 llamadas de dibujo |
| Depósito Central | 6 FPS · 1.314 llamadas de dibujo · 672 mil triángulos | 55 FPS · 215 llamadas de dibujo · 75 mil triángulos |
| Camión seleccionado | 6 FPS | 53 FPS |
| Mapa de inteligencia | 7 FPS | 58 FPS |

Qué se hizo:

- **Unión de geometría** (`src/scene/batch.tsx` → `Batch`): las piezas fijas de cada modelo se unen en una sola malla por tipo de material, con el color en los vértices. Las piezas originales quedan ocultas, pero siguen respondiendo al clic. Lo que se mueve (portones, horquillas, carga) se marca con `userData.noMerge`.
- **Materiales y geometrías compartidos**: una caché por color y una geometría unitaria escalada, en lugar de crear una por pieza.
- **Instancias** para racks, pallets y cajas. La carga usa cajas simples, no redondeadas.
- **Niveles de calidad** (`TIERS` en `Scene.tsx`):
  - *bajo*: sin sombras en tiempo real (usa sombras precalculadas según la posición del sol) y sin mapa de entorno.
  - *medio*: sombras y suavizado de bordes.
  - *alto*: mapa de entorno, sombras suaves y oclusión ambiental.

  La escena arranca en *bajo* y sube sola si la PC lo permite. Si una ventana de 2 s promedia más de 24 ms, baja de nivel y recuerda ese límite en esa PC. Se puede forzar con `?q=bajo|medio|alto`.
- **Sin redibujar en reposo**: la escena solo se redibuja continuamente mientras la simulación DEMO corre. Si no, únicamente al mover la cámara o cuando algo cambia.
- **Sin estado de React por cuadro**: las animaciones mueven los objetos por referencia.

Medidor (solo en desarrollo): `?perf=1` o **Ctrl+Shift+P** muestra FPS, tiempo de cuadro, llamadas de dibujo, triángulos, geometrías, texturas, programas, memoria y nivel de calidad.

## Reemplazar por GLB

Cargar el modelo con `useGLTF` de drei dentro del mismo componente (`TruckModel`, `ForkliftModel`, `PalletModel`) y respetar su origen local: el camión tiene el origen en las puertas traseras y se extiende hacia +z.

Los archivos van en `public/models/`, sin descargas remotas, comprimidos con Draco (geometría) y KTX2 (texturas); drei trae los decodificadores. Hoy no se usan porque no hay modelos GLB de ALAS.
