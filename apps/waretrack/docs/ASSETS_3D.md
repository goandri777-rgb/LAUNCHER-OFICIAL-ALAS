# Registro de assets 3D

El proyecto todavía no cuenta con modelos GLB de ALAS. Toda la escena usa **modelos propios hechos con geometría de Three.js** (cajas redondeadas, cilindros, instancias) y **texturas procedurales** dibujadas en canvas (`src/scene/textures.ts`). No hay descargas externas.

La referencia visual está en `docs/referencias/waretrack.jpg`. Se tomó como guía de estilo, no se copiaron marcas ni nombres de la referencia: todo lleva la identidad de ALAS.

| Elemento | Archivo | Estado actual | Pendiente para la versión final |
|---|---|---|---|
| Camión de caja | `models.tsx` → `TruckModel` | Estilizado: cabina adelantada (azul en flota propia, blanca en terceros), parabrisas mate, faros, espejos simples, ruedas duales traseras, puertas que se abren al operar. Caja blanca con **logo oficial ALAS** (`public/logo-alas.png`) o con el nombre del transportista | GLB con medidas reales de la flota |
| Autoelevador | `models.tsx` → `ForkliftModel` | Estilizado: cuerpo amarillo, mástil y contrapeso gris azulado, techo de protección redondeado, horquillas animadas. **Sin luces ni baliza** (pedido del usuario). Lleva **operario con casco** | GLB de la marca usada |
| Pallet + carga | `models.tsx` → `PalletModel`, `Scene.tsx` → `Pallets` | Base de madera maciza (un bloque, sin tablas sueltas) y cajas de cartón 2×2 o cajones de madera (ubicaciones de piso). La altura sigue la cantidad real de la ubicación | Variantes por tipo de carga |
| Edificio | `Scene.tsx` → `Building`, `architecture.tsx` | Dirección de arte "maqueta" (5 dic): muros laterales y techo de **chapa azul** con nervios suaves, fachada de muelles blanca, remates y canaletas blancos, techo limpio a dos aguas, marquesina corrida sobre los muelles, puertas cortafuego rojas. Los dos depósitos usan el mismo lenguaje (`layout.style` ya no cambia el aspecto). **Tanque de agua** en la esquina de Central con "ALAS" en vertical y el triángulo del logo (`layout.tower`). Muelles con marco azul, sello, nivelador, topes amarillos y número; portón que sube cuando el camión opera | Dimensiones reales de cada depósito (hoy son **medidas de escena** en `src/domain/seed.ts`) |
| Racks | `Scene.tsx` → `Racks` | Instanciados: parantes azules, largueros naranjas y bandejas | — |
| Entorno | `models.tsx`, `Scene.tsx` → `Site`, `DecorPallets` | Playa de camiones estacionados, columnas de luz, franja peatonal amarilla frente a los muelles, flechas y línea de pare, calles con veredas. **Pallets decorativos** en bloques compactos junto al patio (no se pueden tocar, no son stock y esquivan calles, tanque y otros depósitos). **Playa de recepción** con lo pendiente de ubicación y pines de traslados entrantes y de mantenimiento (datos reales, sin inventar) | — |
| Selección | `models.tsx` → `SelectBox`, `Pin` | Esquineros azules, base que pulsa, etiqueta flotante; etiqueta azul sobre cada depósito (nombre, unidades y alertas) | — |

## Simulación de muelles (solo DEMO)

`src/scene/sim.ts` mueve los camiones demo en un ciclo: llega por la calle → espera en la barrera (control) → entra al patio → atraca de reversa → se carga o descarga pallet a pallet con un autoelevador → sale → anda en ruta → vuelve. Un único reloj gobierna la escena y los paneles (Inspector, Seguimiento, Mesa de operaciones), así muestran lo mismo.

**Reglas de patio** (un planificador para todo el mapa, `planAll`; cada depósito tiene tres recursos: patio, barrera y boca del portón):
- El patio es de **un solo carril**: maniobra un camión por vez. Si uno terminó de cargar y el patio está ocupado, queda en **Listo · espera patio libre**.
- La entrada atiende **de a un camión**: frena un segundo y entra cuando el patio está libre. Desde el 6 dic 2026 los depósitos **no tienen portería ni brazo de barrera** (pedido del usuario); "barrera" queda como nombre interno del recurso de entrada en el planificador.
- La **boca del portón** no se comparte: el que llega se demora en la ruta hasta que el que sale ya dobló a la calle, y no se queda esperando en la barrera con la cola atravesada en la calle.
- **Cada depósito recibe y despacha por su extremo de la calle** (Central por la izquierda, Luque-Sanber por la derecha). Los camiones entran y salen del mapa en el fin de la calle, achicándose suave; nunca aparecen ni desaparecen a mitad de calle ni pasan por delante del otro depósito.
- Los **traslados** salen por el portón de origen y entran por el de destino. Al salir reservan el patio y la boca de su depósito; desde ese momento también reservan la barrera y el patio del destino para cuando lleguen. Se pierden de vista recién al pasar la barrera del destino (están adentro, descargando).
- El tiempo en ruta varía por camión (entre un cuarto de minuto y unos 40 s de escena), así no llegan todos juntos.
- Todo es determinista: el mismo reloj da siempre la misma escena, y pausar o reiniciar no la desordena.

**Manejo** (`src/scene/yard.ts`):
- Recorridos con curvas suaves: la calle, el giro al portón, el paso por delante de los muelles y la **reversa en arco** hasta el muelle.
- El camión gira sobre el **eje trasero**, como uno real: la cola sigue la curva y la trompa abre el giro, sin derrapes.
- Velocidades con aceleración y frenado (perfil trapezoidal): calle, giro, patio y reversa lenta. Nunca hay saltos de posición.
- **Luces**: freno al desacelerar, luz blanca de reversa al atracar y giro intermitente al doblar (`TruckLights` en `models.tsx`).
- Los traslados doblan para salir del portón, van por su carril (mano derecha), doblan para entrar al destino y esperan el control en la barrera como cualquier camión.
- Al elegir un camión o un autoelevador, la cámara vuela hasta él y **lo sigue** mientras se mueve. Deja de seguirlo si el usuario mueve la cámara o el vehículo sale del depósito.

`src/scene/sim.test.ts` verifica estas reglas sobre los datos de ejemplo: nunca dos camiones maniobrando a la vez, un camión por vez en cada barrera, **dos camiones nunca se pisan** (calle, portón y patio), **ningún camión aparece ni desaparece a mitad de calle**, fases continuas y en orden, velocidades dentro de los límites y movimiento sin saltos.

- No modifica el inventario ni ningún dato; los paneles lo indican con la etiqueta **DEMO**.
- En **DATOS REALES** no se simula: el camión se ve quieto en el muelle registrado y no se muestra avance de pallets.
- No se muestran campos sin dato de origen (batería, hora estimada de llegada, modelo, horas de uso, % a tiempo).

## Controles de la simulación

Arriba del mapa, en DEMO: **Iniciar**, **Pausar** y **Reiniciar el ciclo**. En pausa la escena deja de redibujarse.

Además de los camiones, un autoelevador por sector hace en DEMO un ciclo de guardado: toma el pallet, va por el pasillo, lo sube a la altura del nivel, lo deja y vuelve. En DATOS REALES los autoelevadores quedan quietos.

## Vista y escala

- **Vista isométrica y manejo de juego de estrategia** (23 dic 2026, pedido del usuario): ver la sección al final; reemplaza a la vista de abajo como inicio, que sigue disponible como "frontal".
- **Cámara de juego** (6 dic): perspectiva de 30° (`FOV` en `Scene.tsx`). La vista de depósito encuadra el frente de muelles de cerca; al elegir un camión o autoelevador la cámara baja a un primer plano (`closeFor`, unos 34° de altura) y lo sigue. Si el vehículo se va del predio, vuelve suave a la vista del depósito. (Antes: 14°, casi isométrica; se veía "a escala", como un plano.) Los encuadres se siguen expresando como "zoom" (píxeles por metro) y se convierten a distancia. Los planos de recorte y la niebla se ajustan a la distancia, así el horizonte se funde con el fondo.
- **Vista estándar frontal** (9 dic): la cámara mira desde la avenida (calle horizontal abajo, unos 38° de altura, `HOME_DIR` + `FOV` 38). El encuadre es exacto con la perspectiva real (`fitFrame`): entran terrenos, elementos del predio, carteles y la avenida, sin quedar debajo de los paneles. Pisos alrededor de los depósitos en gris; acabado satinado; sombras suaves (en calidad media no se usa desenfoque de movimiento: dejaba la vista en blanco). El tanque de agua gira su frente (logo ALAS) hacia la cámara.
- **Escala de maqueta 2.0** (`TOY = 2.0`, `K = TOY/1.2` en `yard.ts`): camiones, autoelevadores de muelle y pallets del patio son protagonistas. Para que no se pisen, todo lo que maniobra afuera escala con `K`: fondo del patio (`yardD`), separación de muelles (`DOCK_GAP`, ancho de muelle 3.7·K), curvas de atraque, `AWAY`, márgenes `CROSS`/`HEAD` del planificador. Avenida y calles NO escalan, así el plano guardado sigue valiendo.
- **Regla de calle**: un depósito en la punta de una calle la usa por turnos (recurso `street` del planificador): no entra un camión mientras otro sale por esa calle.
- La playa de recepción va entre el cerco y el carril del muelle 1. Los camiones de ese muelle maniobran hacia la derecha, así que no la pisan.
- Sin árboles, sin pasto verde y sin edificios vecinos (pedido del usuario, ratificado el 4 dic). Sin logos en los galpones; el tanque de Central sí lleva la marca, como el real (foto del usuario, 4 dic). Sin contenedores en el piso. Los pallets decorativos sí se pidieron (5 dic), aceptando que se pueden confundir con stock.
- Nada flota con `backdrop-blur` sobre el 3D: cada desenfoque sobre un canvas que se redibuja cada cuadro bajó la vista de Central de 60 a 41 FPS en la GT 710.

## Dirección de arte (5 dic 2026)

Maqueta digital estilizada, guiada por `docs/referencias/waretrack.jpg`:

- **Paleta**: chapa azul `#4174E4` / techo `#5585EE`, fachada blanca `#FAFBFD`, pavimento gris muy claro (`#E4E8EF` patio, `#EEF1F6` suelo), calle lavanda clara `#CDD2EC`, autoelevadores amarillos `#F7C21B`, madera `#D7A86E`, cartón `#F2E2C6`. Las texturas del piso y la calle son blancas y el color lo pone el material, así la calle y la rotonda tienen el mismo tono.
- **Materiales**: todos mate o satinados. `stdMat` (`batch.tsx`) impone rugosidad mínima 0,66 y metalicidad máxima 0,04 (`TOY_ROUGH` / `TOY_METAL`); sin reflejos metálicos ni texturas fotográficas.
- **Luz de animación** (`src/scene/softLight.ts`): sombreado envolvente (wrap 0,55) en lugar del Lambert físico, con mucha luz ambiente (hemisférica 2,1) y sol más bajo (1,15). Las caras de costado no quedan oscuras y el paso de luz a sombra es gradual, como en la referencia. Sombras de contacto suaves (`shadow-radius` 7, intensidad 0,62) en *medio*; en *bajo*, sombras precalculadas en 4 capas difusas.
- **Volumen de maqueta**: remates gruesos y redondeados (`Round` en `models.tsx`, radio real) en canaletas, hastiales, cumbrera, marquesina y esquinas; el patio se limita con un cordón bajo blanco. Sin columnas de luz, cerco translúcido, tensores ni pilastras finas.
- **Suavizado de bordes y desenfoque**: todos los niveles pasan por posproceso. *Bajo*: FXAA + desenfoque de movimiento de cámara. *Medio/alto*: SMAA + desenfoque de movimiento + desenfoque de profundidad tipo miniatura (tilt-shift). El desenfoque de movimiento (`motionBlur.tsx`) reconstruye cada píxel con la profundidad y lo proyecta con la cámara del cuadro anterior; solo actúa mientras la cámara se mueve. OJO: MSAA dentro del posproceso en la GT 710 baja a 7–22 FPS; FXAA queda en 60.
- **Camión y autoelevador de juego**: caja alta y redondeada con banda de color en diagonal, cabina gordita con parabrisas oscuro grande, parrilla con listones, paragolpes redondeado, ruedas grandes con masa blanca. Autoelevador con postes, techo y mástil gruesos y redondeados.
- **Luces de muelle** (`DockLed`): verde libre, ámbar maniobra (ingresando/atracando/saliendo), roja ocupado (operando/listo). Salen de `dockStateOf` en `sim.ts`, el mismo reloj que los paneles (`simStats`: muelles ocupados, pallets movidos, despachos y recepciones terminados; pallets solo en DEMO).
- **Modelos**: se sacó detalle que ensuciaba sin sumar (barras, cadenas, rejillas, guardabarros, lucernarios, equipos de techo, ladrillo). Camiones, autoelevadores, pallets y cajas comparten bordes redondeados y la misma paleta.
- **Animación**: la cámara y los paneles usan GSAP con curvas suaves (ver *Animaciones*).

## Rendimiento

Medido en la PC de referencia (NVIDIA GT 710, 1920×1080), en las mismas 4 vistas:

| Vista | Antes | Después |
|---|---|---|
| General (2 depósitos) | 7 FPS | 60 FPS · 172 llamadas de dibujo |
| Depósito Central | 6 FPS · 1.314 llamadas de dibujo · 672 mil triángulos | 60 FPS · 146 llamadas de dibujo · 83 mil triángulos |
| Camión seleccionado | 6 FPS | 60 FPS |
| Mapa de inteligencia | 7 FPS | 60 FPS |

"Después" es a resolución completa, con el estilo maqueta (5 dic) y con la calidad ya estabilizada (unos 30 s después de abrir) (antes de la corrección de nitidez la calidad baja dibujaba al 80 % y se veía borroso).

Qué se hizo:

- **Unión de geometría** (`src/scene/batch.tsx` → `Batch`): las piezas fijas de cada modelo se unen en una sola malla por tipo de material, con el color en los vértices. Las piezas originales quedan ocultas, pero siguen respondiendo al clic. Lo que se mueve (portones, horquillas, carga) se marca con `userData.noMerge`.
- **Materiales y geometrías compartidos**: una caché por color y una geometría unitaria escalada, en lugar de crear una por pieza.
- **Instancias** para racks, pallets y cajas. La carga usa cajas simples, no redondeadas.
- **Niveles de calidad** (`TIERS` en `Scene.tsx`):
  - *bajo*: resolución completa (nunca menos: se ve borroso), sin pase de posproceso, material mate (Lambert) en las mallas fusionadas, sin sombras en tiempo real (usa sombras precalculadas según la posición del sol) y sin mapa de entorno.
  - *medio*: sombras y suavizado de bordes.
  - *alto*: mapa de entorno, sombras suaves y oclusión ambiental.

  La escena arranca en *bajo* y sube sola si la PC lo permite. Si una ventana de 2 s promedia más de 24 ms, o dos seguidas más de 18,5 ms, baja de nivel y recuerda ese límite en esa PC. En la GT 710 el nivel *alto* da unos 19 FPS, por eso la escena se queda en *bajo* o *medio*. Se puede forzar con `?q=bajo|medio|alto`.
- **Sin redibujar en reposo**: la escena solo se redibuja continuamente mientras la simulación DEMO corre. Si no, únicamente al mover la cámara o cuando algo cambia.
- **Sin estado de React por cuadro**: las animaciones mueven los objetos por referencia.

**Texturas**: se dibujan en canvas a 512 px o más (los carteles y los remolques a 2048 px), con mipmaps y filtrado anisotrópico. Estilizadas, de colores planos: chapa en dos tonos con un filo claro, portones de paneles con franja de ventanas, madera en 4 tablas, cajas con cinta y etiqueta blanca, piso con juntas apenas marcadas. Sin ruido ni granulado.

## Animaciones (GSAP)

Todo el movimiento de la interfaz usa GSAP (`src/ui/motion.tsx`):

- **Cambio de sección**: las tarjetas, los KPI y las primeras filas de las tablas entran escalonados.
- **Indicador del menú y controles segmentados**: una píldora se desliza hasta la opción elegida.
- **Contadores**: los números de los KPI cuentan hasta su valor. Escriben directo en el DOM, sin estados de React por cuadro.
- **Movimiento de paneles**: los menús desplegables, los diálogos y la ficha de producto entran con movimiento; el panel del mapa entra desde la derecha al cambiar la selección.
- **Seguimiento de traslado**: el paso actual hace un pequeño salto al avanzar y las barras de avance crecen con `scaleX`.
- **Mapa 3D**:
  - La cámara vuela con GSAP, con zoom en escala logarítmica, y el vuelo se cancela si el usuario toma la cámara.
  - Los portones suben y bajan con tweens.
  - Los corchetes de selección se cierran sobre el objeto y las etiquetas aparecen con un leve escalado.
- **Curvas de los vehículos**: los autoelevadores usan eases de GSAP (`gsap.parseEase`). Los camiones usan perfiles de velocidad con aceleración y frenado (ver *Simulación de muelles*). El tiempo lo da el reloj de la simulación, que se puede pausar y reiniciar.

Reglas:
- Solo se animan `transform` y `opacity`.
- Al terminar se limpian solo esas propiedades (nunca `clearProps: 'all'`).
- Todo va dentro de `useGSAP`, que limpia solo.
- Si el sistema pide "reducir movimiento", se muestra el estado final sin animar.

Medición (solo en desarrollo, sin nada en pantalla): `PerfProbe` deja FPS, tiempo de cuadro, llamadas de dibujo, triángulos, geometrías, texturas, programas, memoria y nivel de calidad en `window.__wtPerf`, para los scripts de prueba.

## Reemplazar por GLB

Cargar el modelo con `useGLTF` de drei dentro del mismo componente (`TruckModel`, `ForkliftModel`, `PalletModel`) y respetar su origen local: el camión tiene el origen en las puertas traseras y se extiende hacia +z.

Los archivos van en `public/models/`, sin descargas remotas, comprimidos con Draco (geometría) y KTX2 (texturas); drei trae los decodificadores. Hoy no se usan porque no hay modelos GLB de ALAS.

## Edificios del predio (6 dic 2026)

`src/scene/props.tsx`, a pedido del usuario: su edificio corporativo, su fábrica y la muralla de ladrillo visto con el portón. Procedurales, mismo lenguaje maqueta que los depósitos y fusionados con `<Batch>`.

- **Corporativo**: 3 pisos con losas blancas redondeadas, bandas de vidrio azul claro, parteluces, núcleo de escalera en la terraza y marquesina de acceso hacia +z.
- **Almacén de fábrica** (rehecho 9 dic 2026): desde 40 de ancho, dos galpones gemelos separados por un pasillo central de 4,5 (calzada con línea amarilla y puertas de personal); cada galpón con techo a dos aguas, chapa azul, fachada blanca con muelles y marquesina; delante su patio (factoryApron): camión ALAS en un muelle, playo con atados de caños en otro, montacargas con un atado de caños y otro con chapas por el carril del frente, uno estacionado; acopio de una sola columna por lado (caños a la izquierda, chapas a la derecha). Frente automático hacia la calle más cercana (propFlip) salvo que el usuario lo elija.
- **Bobinas de chapa**: bobinas galvanizadas acostadas en filas sobre cunas de madera, algunas montadas en la fila del medio; pueden ir sobre el pasto.
- **Muralla**: textura `brickTex` (hiladas en traba, terracota plano, juntas claras), coronamiento, pilares cada ~12 y, en cada cruce con una calle (`wallGaps`), pilares más altos y un portón corredizo abierto detrás del muro.
- **Muralla gris**: misma forma, revoque gris plano (`finish: 'gris'`), coronamiento claro.
- **Pasto**: cantero plano (cordón blanco + césped #8CCB7E), se dibuja primero para quedar debajo de lo demás. Sin árboles.

## Estilo diorama animado (9 dic 2026, pedido del usuario)
- Materiales completamente mate: `TOY_ROUGH = 0.9`, `TOY_METAL = 0` (batch.tsx, vale para toda la escena).
- Paleta: azules satinados algo más suaves (muros `#5B8CF2`, techo `#6E9CF5`), fachadas blanco cálido (`#FDFBF7`), terrenos neutros claros.
- Estudio: ver "Atmósfera" (22 dic 2026). El piso ya no tiene textura.
- Luz: hemisférica cálida + `ambientLight` 0,28 + sol con sombras muy suaves (`shadow-intensity` 0,15, `shadow-radius` 10). Se mantiene el filtro PCF con radio porque en three r169 el PCFSoftShadowMap ignora el radio y queda más duro.
- No se tocaron: TOY = 1,2 (los recorridos de la simulación dependen de él), árboles (prohibidos por el usuario), datos, tarjetas, carteles ni controles.

## Modo noche y luminarias (9 dic 2026)
- Selector Día / Noche / Auto abajo al centro (se guarda en `waretrack-alas:noche`). Auto: noche de 19 a 6 h según la hora de la computadora (`NIGHT_FROM`/`NIGHT_TO` en `night.tsx`; fijo, no sigue la estación).
- Transición suave (~1,5 s) de fondo, niebla, cielo, sol/luna, rellenos y mapa de entorno (`DayNight`). De noche los materiales con emisión (faros, luces traseras) brillan más (`setEmissiveScale` en `batch.tsx`).
- Luminarias sin exagerar: faroles de luz cálida solo en cada esquina de cruce, a la salida de rotondas y donde termina cada calle; LED blancos sobre las cuatro paredes de cada depósito (cada ~12 m). No se ubican sobre portones, predios ni elementos del plano.
- La luz en el piso son "charcos" aditivos instanciados (sin luces puntuales reales, para no cargar la placa): 6 llamadas de dibujo en total.
- Ocupación de muelles: la barra, el panel del depósito y las luces de muelle usan el mismo criterio (`simStats` / `dockStateOf`).
- Faroles: tampoco van pasando el portón de una muralla (si hay una muralla entre el farol y su calle) ni al fondo de una calle que termina en un depósito.

## Luz y sombras suaves y reales (9 dic 2026)
- Sombras PCSS (`SoftShadows` de drei) en calidad media y alta: nítidas donde el objeto toca el piso y más difusas a medida que se alejan. Calidad baja sigue con las sombras pre-calculadas (un poco más marcadas).
- Más sol y menos relleno: antes la sombra quedaba al ~82 % del piso iluminado y casi no se leía; ahora ~45 % (medido en píxeles). Sol apenas cálido (`#FFF8F0`), cielo apenas frío, rebote tibio del piso.
- Luz envolvente (`WRAP` en `softLight.ts`) de 0,55 a 0,35: más volumen en las caras, sin el contraste duro del Lambert físico.
- Costo: PCSS resta ~15 % de cuadros por segundo en calidad media; si la PC no da, el regulador automático baja a calidad baja.

## Depósitos más anchos, sin costados grises, pallets en el patio y showroom (9 dic 2026)
- Galpones 10 m más anchos (Central 74 m, Luque-Sanber 58 m). Los muelles quedan donde estaban (`dockSpan`), y el portón también (`gateMax` ahora a 14 m del borde): la simulación no cambia.
- Sin los costados grises con cajas sueltas: el terreno es solo un borde (`SITE_PAD` 3 m), más ancho donde va el tanque o el showroom (`lotSides`).
- Las cajas van paletizadas dentro del patio, en el costado libre del frente entre el último muelle y la esquina, demarcadas en amarillo (`StockApron`). Ilustrativas: no son stock.
- Camiones estacionados (disponibles / mantenimiento) en fila detrás del edificio; el volquete también.
- Showroom de Central (`showroom.tsx`, `layout.showroom`): frente vidriado, faja azul con el logo ALAS, alero, puerta automática corrediza que se abre cuando se acerca alguien, camino peatonal desde el frente del predio y personas ilustrativas que entran y salen.

## Niveles del terreno, estibas más grandes y carteles nítidos (9 dic 2026)
- Central a nivel de andén (`layout.dockLevel`, `floorLift` en `layout.ts`): todo el galpón (piso, muros, muelles, techo, interior y montacargas) va sobre una base de hormigón y su piso queda a la altura de la caja del camión (2,4 m con la escala TOY). Los niveladores quedan a ras del piso con los topes debajo; escalera de personal con baranda junto a la puerta. El patio, los camiones, el tanque y el showroom siguen a nivel de la calle. Luque-Sanber queda a nivel del piso (sin `dockLevel`).
- Almacén de fábrica (corregido con el usuario): la Fábrica 1 (galpón de x < 0) va sobre hormigón con el piso a la altura de la caja del camión, como la Central, y su patio a nivel de la calle. La Fábrica 2 (galpón de x > 0, el del camión ALAS) está en una subida: su piso queda a `FACTORY_LEVEL` 5 m (o `level` del elemento); su patio es una loma de 2,6 m con muro de contención y parapeto, y se sube por una rampa maciza gris lisa (sin líneas) al lado del pasillo. El camión de la Fábrica 2 usa su segundo muelle.
- Base de hormigón de la Central más oscura (#7C8591), saliente 60 cm, con coronamiento claro y juntas: antes se confundía con el patio.
- Estibas de caños y chapas y bobinas 1,35 veces más grandes (`IND`, `COIL_*` en `props.tsx`); los acopios se recalculan con la medida nueva.
- Carteles del mapa nítidos (`crisp.tsx`): drei `<Html>` ubicaba cada cartel en medios píxeles (translate3d fraccionario + centrado con -50 %) y el texto se re-muestreaba. Ahora la posición se redondea al píxel, el centrado usa píxeles enteros, la entrada es sin escalado (`Pop crisp`) y el imán del hover se mueve de a píxel entero y sin capa 3D.

## Rampas, portones, showroom integrado y cámara guardada (9 dic 2026)
- Fábrica 2 solo almacena (bobinas y chapas adentro): sin muelles ni camiones; el galpón está al ras de la cima de la loma (5 m). Se entra únicamente por la rampa maciza gris clara (9 m de ancho) al lado del pasillo, que termina en un descanso frente a un portón grande (7 × 6 m).
- Muelles de la Fábrica 1 con portones como los de la Central (marco azul, sello, portón seccional, nivelador y topes); abiertos donde hay un camión atracado. Camiones a la misma distancia de atraque que en la Central (`DOCK_GAP`).
- Central: rampa gris clara de 5 m desde el patio hasta un portón abierto de 4 m (antes puerta de personal); la escalera queda al costado. Montacargas ILUSTRATIVO (solo DEMO, no es un equipo del sistema) que entra los pallets de recepción por la rampa. Los montacargas estacionados de la Central pasan detrás del galpón (lejos del showroom).
- Luque-Sanber a nivel del piso: muelles sin bloque de andén (chapa al ras y topes en la pared).
- Showroom unido a la Central de punta a punta y a la altura de su alero: adelante la sala vidriada con la faja "ALAS | SHOWROOM", atrás el bloque en chapa azul como el galpón. Sin personas.
- Botón "Guardar esta vista como inicio" repuesto en los controles de cámara (`camView.ts`, una vista por alcance) y "Volver al inicio original".
- El layout de los depósitos sale siempre del código, también en datos ya guardados en el navegador (`withLayout` en `store.ts`).

## Fábrica 2 unida, Fábrica 1 con 4 portones, showroom minimalista, cabecera nueva y calle movible (9 dic 2026)

- **Fábrica 2**: un solo galpón que ocupa toda la loma hasta la calle, con un solo techo (`SplitRoof` en `props.tsx`: misma cumbrera y faldón de atrás; el de adelante no cubre la rampa). La rampa es más ancha (12) y el portón más grande (9,5 × hasta 7,2); la rampa queda a cielo abierto.
- **Fábrica 1**: 4 portones; todo el acopio (caños afuera, chapas adentro, con pasillo) va en su patio, con el recuadro hasta el frente; dos filas por columna, sin exagerar las estibas.
- **Showroom**: un solo volumen cerrado con el muro azul del galpón, frente blanco con la faja y el cartel, y una entrada de dos hojas de vidrio corredizas que se abren solas (ciclo de 9 s, quietas en calidad baja). Sin vidrieras ni interior.
- **Mapa**: sin la barra de KPIs de arriba. Cabecera: una barra ancha de lado a lado (marca · secciones · modo y cuenta) y, debajo, el filtro de almacenes centrado en una sola pieza con las unidades de cada uno.
- **Plano del predio**: la calle principal se arrastra (o flechas / botones en su panel). Como depósitos y transversales cuelgan de ella, se corre el resto del predio al revés; en pantalla la calle sigue al mouse y lo demás queda quieto.

## Atmósfera (22 dic 2026)
- `src/scene/atmosphere.ts`: oclusión al pie de los muros y luz de contorno, agregadas una sola vez a los shaders de three (valen para todos los materiales); `GradeEffect` reúne contraste, saturación, tono, viñeta y tramado contra bandas en el mismo pase del suavizado.
- Piso: es el color de fondo, liso y sin borde. El plano `floorMat` solo recibe sombras reales (calidad media y alta).
- Momentos: Día / Atardecer / Noche / Auto (`waretrack-alas:noche` = `dia`, `atardecer`, `noche` o `auto`). Auto: hora dorada de 6 a 7 y de 17:30 a 19, noche de 19 a 6 (`skyAt` en `night.tsx`). El sol se mueve entre `SUN_DAY` y `SUN_GOLD`.
- De noche se encienden las ventanas: propiedad `glow` de `stdMat` (`batch.tsx`), y los faroles tienen haz. El resplandor (Bloom, calidad alta) actúa solo de noche.
- Sombras en calidad baja (`shadows.tsx`, `shadowGeo.ts`): una sola textura para todo el predio, unida y difuminada, una llamada de dibujo.
- Carteles: `CrispHtml foot` los apoya en un tallo sobre el techo; si chocan, el tallo se estira.
- Encuadre: `HOME_SHIFT.x` se aplica solo si la columna izquierda tiene contenido.
- Medición: `?debug` habilita `__wtBench(n)` (ms por cuadro). GT 710, 1600×900, calidad baja: 17,8 ms de día antes y 18,3 después.

## Juego de estrategia y fluidez (23 dic 2026)

Pedido del usuario: animación isométrica interactiva con estética de juego de estrategia en tiempo real, y fluidez "pro".

**Vista y manejo** (`rts.ts`, `CameraRig` en `Scene.tsx`)
- Vista general isométrica: lente de 24°, 36° de altura, mismo giro que las vistas de depósito (al entrar la cámara solo se acerca). El botón del cubo alterna con la vista frontal de 38° encuadrada a mano el 9 dic; se recuerda en el navegador. Una vista guardada con el botón de la cámara sigue mandando.
- Arrastrar mueve el terreno (el punto agarrado queda bajo el cursor), la rueda hace zoom hacia el cursor, el botón derecho gira. WASD o flechas mueven (Shift, más rápido), Q/E giran, +/− zoom, Inicio vuelve, Esc suelta la selección. El teclado no actúa con una tabla abierta ni escribiendo.
- Todo se acerca a su meta de forma exponencial (`damp`): igual de suave a cualquier cantidad de cuadros. No hay deriva en reposo ni desplazamiento al tocar los bordes.

**Unidades** (`units.tsx`)
- Los **camiones con ficha** vuelven a responder al clic (el 11 dic se había quitado la interacción de vehículos; muelles, pallets y montacargas siguen sin ella). Un clic los elige sin mover la cámara; doble clic, los sigue.
- Contorno en el piso, recorrido por delante con flechas que avanzan (`routeAhead` en `sim.ts`), barra de carga por pallet (verde carga, ámbar descarga) y polvo al andar. Todo sale de la misma simulación DEMO: no agrega estados ni datos.
- La carrocería se inclina en las curvas, además del cabeceo al frenar.
- Minimapa (`minimap.tsx`): camiones, área visible y salto de cámara; se puede ocultar.

**Fluidez**
- *Suavizado incremental* (`aa.tsx`): con la cámara quieta, el SMAA se recalcula solo alrededor de lo que se mueve más una franja por cuadro. Todo lo que se mueva por su cuenta debería avisar con `moved()` (`movers.ts`); lo que no avisa se corrige con las franjas en menos de 0,2 s.
- *Un reloj por cuadro* (`simFrame` en `sim.ts`): antes cada vehículo leía la hora por separado y había microtirones.
- *Desenfoque de movimiento*: solo se dibuja si el movimiento supera un píxel. Se corrigió su color: oscurecía los azules cada vez que se movía la cámara.
- *Resolución en movimiento* según la pantalla (`moveDpr`), también al pasear a mano. Si en un movimiento se pierde más del 8 % de los cuadros, el siguiente se dibuja con menos píxeles (`motionEnd` en `rts.ts`).

GT 710, calidad baja, con el plano del usuario, dos cargas alternadas de cada versión (22 dic → 23 dic). El segundo valor es
con la placa ya caliente, que baja su velocidad:

| | 22 dic | 23 dic |
|---|---|---|
| 1600×900 de día, quieta | 59 / 59 FPS (19–21 ms) | 60 / 60 FPS (13–15 ms) |
| 1920×1080 de día, quieta | 45 / 33 FPS (24–31 ms) | 60 / 52 FPS (15–21 ms) |
| 1920×1080 de noche, quieta | 47 / 30 FPS (23–35 ms) | 60 / 53 FPS (15–20 ms) |
| 1920×1080, paseando y girando | no existía | 58–60 FPS |
| 1920×1080, entrar a un depósito | 43–52 FPS | 46–56 FPS |

Pendiente: al terminar de entrar a un depósito quedan unos cuadros perdidos (cambio de nivel de detalle y apertura de la tabla).

## Aspecto de la imagen de referencia, nitidez y clics (23 dic 2026, segunda entrega)

Pedidos del usuario: "por qué se ve todo borroso", "así quiero" (mapa de WareTrack / TopologyAI, solo el 3D) y "la única interacción que
debemos tener es con los almacenes, el resto es solo visual".

**Qué reemplaza de reglas anteriores:** pisos grises → lavanda claro; azul ALAS en la escena → azul más vivo (los paneles conservan
el de la marca); muros azules → chapa clara con marcos azules; "cajas azules no" → solo el pallet del traslado en preparación;
clic en camiones → quitado.

- **Nitidez** (`rts.ts`): un píxel del lienzo por píxel de pantalla, también con zoom del navegador (`sharpDpr`). Al mover el mapa ya no
  baja la resolución ni hay desenfoque; en los vuelos largos, nunca menos del 85 %.
- **Vista de patio** (`camView.ts`, `yardFrame`), **estanterías** (botón, `Racks` con `slots`) y **clics** (`covered` en `traffic.ts`: un camión delante de
  un galpón lo tapa).
- **Muelles sin camión** (`bays.ts`, `yardops.tsx`): montacargas del patio en ciclo continuo, pallets en las bocas y pallets en espera, sin globos encima
  (azul = traslado en preparación, kraft = mercadería sin ubicación). `bays.test.ts` comprueba que ningún camión los pise.
- **Rendimiento** (GT 710, 1920×950, resolución completa, medido con el cronómetro de la placa): los pisos se dibujan al final y de arriba
  hacia abajo (`groundOrder`); lo que está fuera de la vista no pide suavizado (un camión detrás de la cámara hacía rehacer toda la
  pantalla); lecturas directas en el SMAA (pesos en movimiento: 4,9 → 2,3 ms).
- **Cartel del almacén** (`crisp.tsx`, `under`): de cerca baja lo justo para no quedar detrás del menú.

Con la placa caliente se midieron caídas puntuales (49 al pasear, 57 al girar) en una de las rondas intermedias.

| compilado, 2 rondas | entrega anterior | esta |
|---|---|---|
| quieta | 60 / 60 | 60 / 60 |
| pasear | 60 / 59 (a 1310 px) | 60 / 60 (a 1920 px) |
| girar | 60 / 60 (a 1310 px) | 60 / 60 (a 1920 px) |
| entrar a un almacén | 59 / 58 (a 1310 px) | 58 / 60 (a 1632 px) |

## Camiones registrados, humo y maniobras con el patio lleno (23 dic 2026, cuarta entrega)

> La sección Camiones y el mapa en vivo se quitaron después (pedido del usuario). El código queda apagado desde `ROUTES_ON`; las maniobras y el humo siguen.

- **Mapa en vivo** (`live.ts`): con el registro de camiones encendido, los muelles muestran lo registrado en lugar de la demostración. "En muelle" = entra desde la calle,
  retrocede y atraca; "Salió" = el montacargas termina (se apura hasta 2,5 veces), se cierran las puertas y se va: como mucho unos 45 segundos. Los que ya estaban al abrir
  aparecen atracados. Si el mapa no está a la vista, el reloj espera y las maniobras se ven al volver. La agenda crece con cada cambio, lo que está en marcha no salta.
- Los camiones **en espera** no se dibujan (taparían el portón): se cuentan en la cabecera y en el cartel del almacén.
- Es real qué camión está en qué muelle, la operación y desde cuándo. El ir y venir del montacargas es ilustrativo: no se muestra avance de pallets.
- **Maniobras** (`yardIn` en `yard.ts`): la prueba con todos los muelles ocupados mostró roces entre vecinos que la demostración nunca juntaba. Ahora el giro del portón es parte
  de la búsqueda (entra en un solo arco desde la calle), los vecinos se miden con su forma exacta y se juzga el recorrido ya suavizado. Entrada: 51° de ruedas como máximo.
- **Humo** (`engine.ts` + `exhaust.tsx`): bocanada oscura al arrancar, estela clara en marcha, regula mientras espera en una maniobra y se apaga a los 5 segundos de quedar
  quieto; aire de los frenos al detenerse. Sale del movimiento, no inventa estados. Una llamada de dibujo, hasta 320 bocanadas. Caño bajo el chasis que asoma atrás, debajo del
  paragolpes (`ChassisKit`): el humo sale hacia atrás y después sube (pedido del usuario).
- Medido en una GT 710 a 1920×1080: 60 cuadros por segundo con diez camiones entrando o saliendo.

### Marcas de neumáticos (elegidas por el usuario; quedaron descartados la lluvia, el sonido y las luces del montacargas)

- **Marcas de neumáticos** (`skid.ts` + `floorfx.tsx`): solo en curvas de menos de 45 m de radio, más fuertes cuanto más cerradas; se borran en 60 segundos. Una llamada de dibujo.

- **Corregido:** el mapa se caía (pantalla vacía) cuando la calidad gráfica se ajustaba sola, a los pocos segundos de abrir. Tres efectos llevaban `dispose={null}`, que en un
  `<primitive>` pisa su función de limpieza. Lo vigila `cleanup.test.ts`. Probar siempre también **sin** `?q=`, con la calidad automática.

### Carteles y tooltips (23 dic 2026, pedido del usuario)

- **Cartel de cada almacén** (`tag.tsx`): tarjeta blanca de tamaño fijo con el ícono en un bloque azul ALAS, nombre, DEMO si corresponde y la cifra en trazo fino. Con la planilla
  cargada lleva una franja con rotan, sin stock y sobrestock. **No se despliega** (pedido del usuario); con el mouse en el cartel o el techo (`hotTag`) sube 2 px y se aclara el ícono.
- **Tooltips** (`ui/Tooltips.tsx`), minimalistas: etiqueta azul oscura, sin íconos. Uno solo para toda la app, sale del `title` (primera línea = título, el resto = detalle);
  `data-key` muestra la tecla (solo teclas que existen en `rts.ts`). Camiones, montacargas y pallets no tienen.
- **Sin globos flotantes** en ningún lado (pedido del usuario): ni sobre pallets, ni sobre montacargas en mantenimiento, ni en los sectores.

## Motor de movimiento (23 dic 2026, tercera entrega)

Pedido del usuario: que camiones, montacargas y fábrica se muevan de forma real, sincronizados y optimizados. Es una demostración: no toca datos.

- **Recorridos** (`drive.ts`): curvatura continua y velocidad según la curva, con arranque y frenada progresivos. Camiones en `yard.ts` (`SPEED`), montacargas en
  `maneuver.ts` (las uñas suben mientras anda, giros en tres puntos en lugar de girar en el lugar).
- **Un solo reloj por muelle** (`dockops.ts`): portón, montacargas, 4 pallets, puertas del camión y partida salen de la misma cuenta (`cycleOf`).
- **Sectores internos** (`zoneops.ts`), **patio** (`bays.ts`), **recepción** (`reception.tsx`) y **fábrica** (`factoryOps` en `props.tsx`) usan el mismo motor.
- `motion.test.ts` lo vigila: ruedas, giro, aceleración, patinaje, saltos de pallets y choques. Con `VITE_MOV=1` muestra las medidas.

| medida | antes | ahora |
|---|---|---|
| camiones: giro máximo de ruedas | 70–83° | 54° |
| camiones: velocidad de giro máxima | 143 °/s | 29 °/s |
| camión de recepción: salto de rumbo | 1.014 °/s | no hay |
| montacargas del patio: tiempo girando en el lugar | 21 % | 0 |
| montacargas de recepción: ciclo | 370 s | 185 s |
| montacargas de fábrica: tiempo girando en el lugar | 39 s | 0 |
