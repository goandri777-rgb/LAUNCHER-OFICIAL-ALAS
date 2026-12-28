# WARETRACK ALAS

Plataforma de gestión e inteligencia logística para **Depósito Central** y **Depósito Luque-Sanber**. Incluye:

- escena 3D de los depósitos estilo maqueta digital: cámara isométrica de juego de estrategia, chapa azul, colores planos y materiales mate;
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

### Pantalla

- **Una sola vista a todo el ancho**, sin barra lateral. Arriba flota una cabecera de dos filas:
  - las secciones en pestañas, el modo, la hora, los avisos y el usuario;
  - el buscador y **los filtros**: depósito en segmentos (Total · Central · Luque-Sanber), período y categoría en selectores desplegables, producto, fecha de la última actualización y botón para recargar.
- Paleta del Tablero de Facturación Diaria (azul ALAS #0B4F8A). Tablas con encabezado azul, compactas, con chips; el detalle largo va en tooltips o en la ficha del producto.
- El **Mapa 3D** es la vista principal y ocupa toda la pantalla debajo de la cabecera. Las demás secciones la reemplazan a pantalla completa, con la misma cabecera.
- En DEMO, la cabecera muestra siempre la marca "DEMO · datos de ejemplo".

### Mapa 3D

- Zoom, rotación, desplazamiento y botón de centrar. Tocá un depósito para entrar y el botón de inicio para volver.
- **Mapa como juego de estrategia** (23 dic 2026): arrastrar mueve, la rueda hace zoom hacia el cursor, el botón derecho gira; WASD o flechas mueven (Shift, más rápido), Q/E giran, +/− zoom, Inicio vuelve a la vista general y Esc suelta la selección. El minimapa salta a cualquier punto y el botón del cubo alterna con la vista frontal.
- **Solo se tocan los almacenes** (23 dic 2026, pedido del usuario): Central, Luque-Sanber y la Fábrica (el cartel; en los dos depósitos, también el edificio). Camiones, montacargas, muelles, pallets y estanterías son solo visuales.
- **Vista de inicio: el patio de Central**, de cerca. El botón del cubo abre las demás vistas. **Estanterías** abre el techo y las muestra con el color del estado de su stock (rojo = crítico), con leyenda.
- Abajo: **Seguimiento de traslado**, que sigue al camión elegido, y **Mesa de operaciones** (muelles, autoelevadores, camiones), donde cada fila selecciona el objeto en el mapa.
- Tecla **/** abre el buscador global (depósitos, camiones, autoelevadores, productos).
- **Patio con datos vivos** (vista de un depósito):
  - la playa de recepción muestra un pallet por cada producto que llegó y todavía no tiene ubicación, con el total de unidades;

  Todo sale de los datos; tocar cualquiera de estos elementos lo selecciona.
- En DEMO los camiones hacen el ciclo completo de muelle con reglas de patio reales: entrada de a uno (sin portería ni barrera), un solo camión maniobrando, cada depósito recibe y despacha por su extremo de la calle, traslados que salen y entran por los portones, reversa en arco al muelle, luces de freno, reversa y giro. Portón, montacargas, pallets y puertas del camión siguen un solo reloj por muelle (motor de movimiento, 23 dic 2026). Es solo visual y no toca datos. Se controla con **Iniciar / Pausar / Reiniciar**. Las reglas están en [docs/ASSETS_3D.md](docs/ASSETS_3D.md).
- **Registro de camiones**: sección quitada el 23 dic 2026 (pedido del usuario). El mapa muestra siempre la demostración; el código queda apagado desde `ROUTES_ON` y lo que se haya registrado no se borra del navegador.
- **Ambiente** (23 dic 2026, elegido por el usuario): humo del escape y marcas de neumáticos que se borran solas. Sin sonido ni luces en los montacargas (quitados a pedido del usuario).
- **Secciones visibles** (9 dic 2026): Gestión de almacenes (el mapa 3D), Trabajos y Ajustes. Centro de control, Inventario, Inteligencia, Ventas, Sobrestock, Traslados, Personal y Reportes se quitaron del menú (las páginas siguen en `src/pages`; se rehabilitan en `MENU` de `Shell.tsx` y `ROUTES_ON` de `store.ts`). Sin buscadores en la cabecera.
- **Plano del predio** (Ajustes → Plano del predio): vista desde arriba donde se arrastran los depósitos a lo largo de la calle o al otro lado (quedan girados, con el portón hacia la calle), se mueven y estiran las calles transversales, se cambia el largo de la calle principal y se elige la esquina del tanque. Valida en vivo (depósitos superpuestos, portón fuera de la calle, calle que atraviesa un depósito) y no deja guardar con errores. Se guarda una sola vez para DEMO y REAL (`localStorage` `waretrack-alas:plano`) y queda en la auditoría. El depósito con el portón más a la izquierda usa el extremo izquierdo de la calle y el otro, el derecho. Las reglas del patio se prueban también con planos movidos (`src/scene/sim.test.ts`). Medidas de escena, no reales.
  - **Opciones de calles y depósitos**: la calle principal puede ser de 2 carriles o **avenida de 4** con cantero central (se abre frente a cada portón y en los cruces); cada cruce puede ser **simple o rotonda** (los camiones la rodean en sentido contrario al reloj y bajan la velocidad); un depósito puede **girarse 90°** apoyándolo en una transversal (arrastrándolo junto a ella o desde su panel): el portón mira a esa calle y sus camiones entran y salen por la punta de ese tramo. Los traslados siguen las calles, giran en los cruces y pasan las rotondas. La validación suma: portón pegado a un cruce o a una rotonda, rotonda que pisa un depósito, cruces demasiado juntos, depósito sobre la transversal que invade la principal.
  - **En la punta de una transversal** (6 dic 2026): el depósito queda más allá del final del tramo, con el portón de frente a la calle que llega (arrastrándolo pasando la punta o con "Ubicación sobre la transversal → En la punta"). Sus camiones entran por la principal, doblan en el cruce y suben derechos al portón; los carriles de ese tramo son algo más anchos porque el que dobla barre hacia el carril de enfrente. Error si el tramo es muy corto para llegar derecho. Arrastrando el depósito de costado (o con las flechas izquierda/derecha) se corre la calle entera con él.
  - **Portón a la izquierda o a la derecha** (6 dic 2026, panel del depósito): mirando el depósito desde su calle. Con el portón a la izquierda el predio queda en espejo: los muelles se numeran desde la derecha (el muelle 1 siempre lejos del portón, para que el camión tenga lugar para maniobrar). Sirve para los tres tipos de ubicación. El portón se puede correr a cualquier punto del frente (`gateX`), arrastrándolo. Con un depósito en la punta de una transversal, al mover la calle el depósito queda quieto y el portón la sigue por el frente; recién cuando llega a una punta del frente, el depósito acompaña a la calle. Si el portón queda frente a un muelle, el camión sigue de costado y entra de marcha atrás en L.
  - **Edificios del predio** (6 dic 2026): edificio corporativo, almacén de fábrica (dos galpones gemelos con pasillo central y muelles, con su cartel en la vista general; delante, camión ALAS, playo con caños, montacargas y un acopio chico de caños galvanizados y chapas; su frente mira solo a la calle más cercana o se elige: abajo, izquierda, arriba o derecha), bobinas de chapa (se pueden poner sobre el pasto) y muralla de ladrillo visto. Se agregan con sus botones, se arrastran, se cambia el tamaño con el círculo de la esquina y se giran 90° con el botón azul del plano, la tecla R o el panel; si al girar pisan una calle o un depósito, se corren solos al lugar libre más cercano. La muralla se abre sola con un portón donde la cruza una calle. Error si el corporativo o la fábrica pisan una calle o un depósito; aviso si la muralla atraviesa un depósito. Se guardan en `plan.props` y se dibujan en `src/scene/props.tsx`. La muralla puede ser de **ladrillo visto o gris** (botón "Muralla gris" o "Terminación" en su panel). **Pasto** (6 dic 2026, pedido): cantero verde rectangular con cordón blanco, sin árboles; puede ir al lado o debajo de otros edificios del predio, no sobre calles ni depósitos.
- Al elegir un camión en tránsito o un traslado, el mapa muestra la ruta con **Origen** y **Destino**.
- **Calidad gráfica**: siempre en Rendimiento, sin selector (pedido del usuario, 28 dic 2026). Detalle en `docs/DIGITAL_TWIN.md`.
- **Vistas del mapa**: el cubo de la barra abre la lista (patio de Central, todo el predio, frontal, desde arriba).

## Estructura

```
src/domain/    tipos, cálculos puros (calc.ts), operaciones atómicas (ops.ts), datos demo (seed.ts)
src/data/      store (zustand + IndexedDB), importadores Excel/CSV, hooks, cliente Supabase opcional
src/scene/     escena 3D (React Three Fiber): layout, texturas, modelos
src/pages/     las 11 secciones del menú + ficha de producto
src/ui/        componentes, formato y animaciones (motion.tsx, GSAP)
supabase/      esquema SQL con RLS y RPC de traslados
docs/          FORMULAS.md · SUPABASE.md · ASSETS_3D.md · PROMPT_INTEGRACION.md
```

## Reglas

- No se inventan ventas, costos ni stock. Lo que falta se muestra como **SIN DATOS**, **SIN VENTAS** o **NO VALORIZADO**.
- Las sugerencias son recomendaciones. La decisión es de la persona usuaria.
- Ninguna credencial va en el código. Ver `.env.example` y `docs/SUPABASE.md`.
