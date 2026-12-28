# Waretrack Digital Twin (28 dic 2026)

Proyecto nuevo que parte del código fuente de `WARETRACK-ALAS-PRO.html` (el HTML del escritorio es la versión compilada de ese código). No se
reconstruyó: se trabajó sobre la estructura existente. Inventario, stock, transferencias, recepción, permisos, base de datos e integración con el
launcher (`src/data`, `src/domain`, `alas-client.js`) son los mismos archivos, sin cambios. No se agregó ninguna dependencia.

## Diagnóstico de partida

| Problema | Causa |
|---|---|
| Al mover el mapa se perdían cuadros | Todo se redibujaba con cuatro pasadas de suavizado y el piso se pintaba antes que los edificios que lo tapan |
| Los niveles medio y alto se veían peor quietos que el bajo | No usaban el refinado en reposo de `still.tsx` |
| Nivel alto inusable (9 FPS en una GT 710) | PCSS, oclusión en vivo y desenfoques superpuestos |
| Tirón de ~460 ms al primer giro | La geometría que no estaba a la vista se subía a la placa recién ahí |
| Memoria que no se liberaba | `<Batch>` no limpiaba la geometría fusionada al desmontarse |
| El encuadre se perdía al cambiar el tamaño de la ventana | La cámara volvía siempre a Inicio |

## Perfiles gráficos

**Se usa siempre Rendimiento, sin selector** (pedido del usuario, 28 dic 2026): `LEVEL` en `src/scene/quality.ts`. Lo que haya quedado guardado de antes no
cuenta. Los otros niveles siguen en `TIERS` (`Scene.tsx`) solo para comparar en pruebas, con `?q=medio` o `?q=alto`. Lo que sí se adapta a cada equipo es la
resolución en movimiento.

| Selector | Nivel | Luz | Sombras del sol |
|---|---|---|---|
| Rendimiento | bajo | material liviano | pintadas en el piso |
| Equilibrado | medio | material liviano | reales, 2048 |
| Ultra | alto | material físico con reflejo de entorno, resplandor nocturno | reales, 4096 |

Los tres comparten el mismo camino: con la cámara quieta, lo fijo se guarda y se promedia en 24 muestras (bordes, oclusión, sombra de contacto); solo se
dibujan los vehículos. Las sombras del sol se calculan una vez, no en cada cuadro.

### Cómo se sostienen los 60 FPS

- **Movimiento liviano** (`still.tsx`, `LastPass` en `aa.tsx`): si a la placa no le sobra, el cuadro en movimiento usa 32 bits por píxel, suavizado de una
  pasada y sombra de 5 lecturas en vez de 17. Al frenar vuelve el camino completo.
- **Resolución en movimiento** (`moveDpr` y `moveScale` en `rts.ts`): completa al pasear, girar y acercar (pedido del usuario, 23 dic 2026). Si se pierden más del
  4 % de los cuadros baja, nunca de 85 % a 1080p. Los vuelos largos van al 85 % y no cuentan para juzgar a la placa: ahí se cruza la carga.
- **Orden de dibujo** (`byDepth` en `batch.tsx`): primero lo alto y lo cercano; el piso, al final.

## Entorno

`architecture.tsx`, `detail.tsx` y `props.tsx`: nervios y cumbreras en techos, desagües, ventanales de la Fábrica que se encienden de noche, sellos y niveladores
de muelle, cordones, sumideros y señales en las calles de afuera. La distribución no cambió. Todo se fusiona: son 4 llamadas de dibujo más.
`detail.test.ts` comprueba que ninguna señal ni cordón quede en el recorrido de un camión.

Se descartó a propósito: rayado y sendas en el patio (va gris y liso), velocidad máxima en las señales y número de muelle en la Fábrica (el sistema no tiene
esos datos).

## Cámara y animaciones

- **Entrada** (`rise.ts`): el predio se levanta del suelo de izquierda a derecha mientras la cámara se acerca. Es una escala en el vértice: no mueve piezas ni
  toca los clics. Se corta apenas la persona toca el mapa y no corre con movimiento reducido.
- **Vistas del mapa** (`ui/ViewPicker.tsx`): patio, todo el predio, frontal y desde arriba. No cambian la vista de inicio configurada.
- **Tamaño de la ventana**: si la persona ya movió el mapa, se conserva lo que estaba mirando.

## Entrar y salir de un almacén

Fundir una tabla a pantalla completa y dibujar el 3D a la vez no entra en 16 ms en una placa modesta. Ahora es una secuencia:

1. **Entrar**: la cámara viaja sola → aterriza → el mapa queda quieto (`freeze.ts`, `<Freeze>`) → la tabla se pinta casi transparente (`settled`) → recién con
   los cuadros parejos entra, de una sola pieza.
2. **Salir**: la tabla se va sobre el mapa quieto → tres cuadros de respiro (`salir` en `MapPage.tsx`) → la cámara se aleja → vuelven carteles y paneles.

- Con la tabla abierta el 3D no dibuja nada y el reloj de la simulación se detiene: al volver, ningún camión salta.
- El detalle interior (`LOD_IN`) ya no se arma en el mapa: la tabla lo tapaba siempre y trababa ~250 ms. En Ajustes sigue igual.
- `warmSheet` ensaya la mezcla durante la pantalla de carga. `still.calm` posterga el refinado 0,65 s al aterrizar.

| GT 710, 1920×950, Rendimiento | Original | Ahora |
|---|---|---|
| Entrar | 44–46 FPS, 23–24 % perdidos | 58–60 FPS, 0–4 % |
| Salir | 36–50 FPS, 19–38 % perdidos | 58–59 FPS, 1–3 % |

Medido con `trans.cjs`; vueltas sin otra aplicación usando la placa y sin contar la primera entrada. Con otra aplicación usándola baja a 42–54.

## Qué es dato real y qué es demostración

Es real lo que sale de la planilla de SAP, las tareas y el plano. El movimiento de camiones y montacargas y, sin planilla cargada, el color de los racks son
demostración. No hay GPS ni ocupación de muelles en vivo: no se muestran como si existieran.

## Medidas

GeForce GT 710 (1 GB), monitor de 60 Hz, 1920×950, Edge con la placa real, moviendo el mapa con el mouse. FPS y, entre paréntesis, cuadros perdidos.
Las dos versiones intercaladas; valor de la última ronda de cada una.

| | Arrastrar | Girar | Zoom | Vuelo a Inicio |
|---|---|---|---|---|
| Original (bajo) | 50 (20 %) | 51 (16 %) | 55 (9 %) | 60 (0 %) |
| Rendimiento, elegido por el modo automático (ya quitado) | 60 (0 %) | 60 (0 %) | 60 (0 %) | 60 (0 %) |
| Rendimiento | 60 (0,4 %) | 60 (0 %) | 60 (0 %) | 60 (0 %) |
| Equilibrado | 57 (5 %) | 60 (0,4 %) | 60 (0 %) | 57 (5 %) |
| Ultra | 41 (48 %) | 45 (34 %) | 50 (21 %) | 49 (22 %) |

- De noche, Automático: 60 al arrastrar y al girar (original: 53 y 53).
- 1920×1080 a pantalla completa, Automático: 57 en el primer arrastre, 60 al girar y en el zoom, 55 en el vuelo.
- Ultra a 1600×900: la original daba 9 FPS.

## Pendiente

- **Primera entrada de la sesión**: una pausa única de ~0,3 s con la cámara ya quieta, antes de que aparezca la tabla (la placa prepara letras y sombras).
- **Equilibrado**: ~50 FPS en los vuelos de entrada y salida en esta placa.
- 120, 144 y 180 Hz no se pudieron comprobar en un monitor de 60 Hz, ni otras placas que la GT 710.
- Sin probar: el launcher real (se comprobó que sus archivos no cambiaron), pantalla táctil y otros navegadores.
