---
name: ALAS Launcher
description: Centro de control de los módulos de logística de ALAS
colors:
  alas-blue: "#0B5F8D"
  alas-blue-deep: "#08486A"
  alas-blue-bright: "#1478b8"
  alas-navy: "#0b3f6b"
  sky-signal: "#38bdf8"
  ink: "#0F172A"
  ink-body: "#334155"
  ink-muted: "#475569"
  ink-soft: "#64748b"
  ink-faint: "#94a3b8"
  greeting-ink: "#123b5a"
  slate-blocked: "#7b8ea0"
  surface: "#ffffff"
  canvas: "#EEF2F7"
  mist: "#eaf3fb"
  signal-green: "#10b981"
  alert-red: "#dc2626"
typography:
  display:
    fontFamily: "Sora, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 400
    letterSpacing: "-0.028em"
  headline:
    fontFamily: "Sora, system-ui, sans-serif"
    fontSize: "clamp(26px, 3.4vw, 36px)"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.035em"
  title:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "13.5px"
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 700
    letterSpacing: "-0.005em"
  caption:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
rounded:
  sm: "10px"
  md: "12px"
  lg: "14px"
  xl: "16px"
  panel: "28px"
  card: "30px"
  pill: "999px"
components:
  button-primary:
    backgroundColor: "{colors.alas-blue}"
    textColor: "{colors.surface}"
    typography: "{typography.title}"
    rounded: "{rounded.xl}"
    padding: "15px 0"
  button-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.alas-navy}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    height: "52px"
  button-panel-hover:
    textColor: "{colors.alas-blue}"
  tab-workspace:
    textColor: "{colors.alas-navy}"
    rounded: "{rounded.md}"
    height: "38px"
    padding: "0 16px"
  tab-workspace-active:
    backgroundColor: "{colors.alas-blue}"
    textColor: "{colors.surface}"
  chip-status:
    backgroundColor: "{colors.mist}"
    textColor: "{colors.alas-blue}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  card-auth:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
---

# Design System: ALAS Launcher

## Overview

**Creative North Star: "El Centro de Control"**

El launcher es la sala de mando de la logística de ALAS. La gente entra todos los días, varias veces, para llegar a un módulo y ponerse a trabajar. Por eso el diseño tiene que ser preciso, ordenado y sereno: todo a mano, nada que distraiga, y la marca presente sin gritar. La pieza central es la rueda de módulos: un tablero circular donde cada sector es un puesto de trabajo y el centro marca la identidad de "Gestión de logística".

La sensación buscada es **serena y precisa**. Las animaciones son cortas, salen rápido y frenan suave (expo-out). Sirven para orientar: qué se abrió, de dónde vino, a dónde fue. No se usan para lucirse. El movimiento se concentra en los momentos de cambio (entrar al sistema, abrir un módulo, salir) y el resto queda quieto.

Las superficies son **capas suaves**: tarjetas claras y vidrio esmerilado sobre la foto aérea del predio velada en blanco celeste, con sombras azuladas difusas. El fondo cuenta dónde estamos (el predio), las capas cuentan qué se puede tocar.

**Key Characteristics:**
- Azul ALAS institucional sobre blanco celeste; un solo color de marca con tonos.
- Rueda de módulos como firma visual; pestañas tipo navegador para los módulos abiertos.
- Sora para saludos y títulos, Inter para todo lo operativo.
- Movimiento corto, con propósito y siempre interrumpible.
- Foto del predio como fondo, siempre velada para no competir con el contenido.

## Colors

Una paleta de un solo azul con sus tonos, tinta azul pizarra para el texto y dos colores de señal (verde y rojo) que solo informan estado.

### Primary
- **Azul ALAS** (#0B5F8D): el color de la marca. Pestaña activa, botón principal, íconos de acciones, foco del teclado (`outline: 2px solid #0B5F8D`) y sectores activos de la rueda.
- **Azul ALAS profundo** (#08486A): final de los degradados del botón principal y sombras de marca.
- **Azul ALAS claro** (#1478b8): inicio de los degradados (`linear-gradient(135deg, #1478b8, #0B5F8D 50%, #08486A)`) y brillos superiores.
- **Azul marino de panel** (#0b3f6b): texto de los botones del panel lateral y de las pestañas en reposo.
- **Celeste señal** (#38bdf8): anillos de foco sobre fondos oscuros, el arco del loader y la rayita encendida de la rueda.

### Neutral
- **Tinta** (#0F172A): títulos del login.
- **Tinta de cuerpo** (#334155): texto base del documento.
- **Tinta media** (#475569) y **suave** (#64748b): textos secundarios y ayudas.
- **Tinta tenue** (#94a3b8): placeholders e íconos apagados. No usar para texto que haya que leer.
- **Tinta del saludo** (#123b5a): "Buenas tardes," del hub; el nombre va en #0a2c47.
- **Pizarra bloqueada** (#7b8ea0): íconos de módulos sin acceso o en desarrollo.
- **Blanco** (#ffffff), **lienzo** (#EEF2F7) y **niebla** (#eaf3fb): superficies, fondo general y rellenos de chips.

### Señales
- **Verde señal** (#10b981): solo el punto de estado activo (rol, conexión).
- **Rojo alerta** (#dc2626): errores y la acción de salir en el celular.

### Cómo se escriben
Los colores de la marca y de señal salen de los tokens de `src/index.css`, nunca escritos a mano: `var(--brand)` para el Azul ALAS sólido y `rgb(var(--alas-blue-rgb) / 0.16)` para sus transparencias. Hay tokens para blue, navy, sky, cyan, ink, rose, slate, red, green, amber y mist. En el Panel de administración, la paleta `C` (`AdminPanel.styles.js`) ya apunta a esos tokens.

Excepciones, porque ahí `var()` no funciona: los atributos de SVG (`stopColor`, `fill`, `stroke`) y los colores que anima framer-motion. Esos llevan el valor escrito.

### Named Rules
**La Regla del Azul Único.** Hay un solo color de marca. Cualquier énfasis nuevo se resuelve con un tono de Azul ALAS o con peso tipográfico, nunca sumando un segundo color de acento.

**La Regla de la Señal Muda.** El verde y el rojo comunican estado y nada más: no decoran botones, fondos ni títulos.

## Typography

**Display Font:** Sora (con system-ui de respaldo). Geométrica y amplia: da la voz de la marca en saludos y títulos.
**Body Font:** Inter (con system-ui de respaldo). Neutra y muy legible en tamaños chicos: es la letra del trabajo.

### Hierarchy
- **Display** (Sora 400, 40px, tracking -0.028em): el saludo del hub ("Buenas tardes,"), con el nombre en Sora 700. En el celular baja a 21px.
- **Headline** (Sora 800, clamp(26px, 3.4vw, 36px), interlineado 1.1, tracking -0.035em): títulos del login ("Iniciar sesión", "Selecciona tu cuenta").
- **Title** (Inter 700, 15px, tracking -0.01em): botón principal y títulos de tarjeta.
- **Body** (Inter, 13.5px, color #334155): textos de módulos, panel y avisos.
- **Label** (Inter 700, 13.5px, tracking -0.005em, sin mayúsculas): botones del panel lateral.
- **Caption** (Inter 600, 12px): ayudas, contadores y pies.

### Named Rules
**La Regla del Piso de 11.** Ningún texto que haya que leer baja de 11px, tampoco en el Panel de administración. La rueda se achica con la ventana, así que su letra se compensa (`--wheel-k`) para no quedar por debajo de unos 11px reales.

**La Regla de las Mayúsculas Contadas.** Las mayúsculas con tracking son para etiquetas cortas de estado o de rol, nunca para frases ni para todos los botones a la vez.

## Layout

- **Escritorio:** barra de pestañas arriba (pestañas de 38px de alto, separadas 4px, ancho `clamp(168px, 15vw, 224px)`); el saludo arriba a la izquierda, el logo arriba al centro, la rueda centrada y el panel lateral fijo a la derecha (356px de ancho, esquinas de 28px solo del lado izquierdo).
- **Ventanas angostas (hasta 1280px):** el panel lateral se angosta y la rueda le deja el lugar.
- **Celular (hasta 820px):** la rueda se reemplaza por una grilla de tarjetas de 2 columnas; el saludo y las acciones (admin, clave, salir) van arriba.
- **Otros cortes en uso:** 980px, 760px y 600px para ajustes del panel de administración y del login.
- **Ritmo:** grupos apretados (gap de 8px entre botones del panel) y separación generosa entre bloques (padding de panel de 20px y 18px).

## Elevation & Depth

Capas suaves: casi todo es claro sobre claro, y la profundidad la dan sombras azuladas difusas con desplazamiento vertical, más un brillo interno de 1px arriba.

**Shadow Vocabulary:**
- **Tarjeta en reposo** (`0 1px 4px rgba(15,23,42,0.06), 0 0 0 1px rgba(226,232,240,0.5)`): tarjetas y superficies de la grilla.
- **Tarjeta en hover** (`0 8px 24px rgba(11,95,141,0.12), 0 2px 6px rgba(15,23,42,0.06)`): elevación al pasar el mouse.
- **Botón del panel** (`0 6px 16px rgba(11,63,107,0.08), inset 0 -1px 0 rgba(11,95,141,0.06)`), y en hover `0 10px 22px rgba(11,63,107,0.14)`.
- **Panel lateral** (`-14px 18px 48px rgba(11,63,107,0.15)`) con vidrio `backdrop-filter: blur(18px) saturate(150%)`. El vidrio se apaga mientras el panel se mueve, para que no tironee.
- **Botón principal** (`0 14px 30px -10px rgba(11,95,141,0.7)`), y en hover `0 20px 38px -12px rgba(11,95,141,0.8)`.
- **Tarjeta del login** (`0 40px 90px -20px rgba(0,10,25,0.65)`): la única sombra fuerte, porque flota sobre la foto oscura.

### Named Rules
**La Regla de la Sombra Azul.** Las sombras se tiñen del azul de la marca (rgba de #0B5F8D o #0b3f6b), nunca negro puro, salvo sobre la foto oscura del login.

**La Regla del Vidrio Quieto.** El desenfoque de fondo se usa en superficies grandes y quietas (panel lateral, barra de pestañas). Mientras algo se mueve, se reemplaza por un fondo opaco.

## Shapes

- Esquinas suaves en escalones: 10px (botones de ícono, campos del panel y resultados de la búsqueda rápida), 12px (pestañas e indicador), 14px (botones del panel y campos del login), 16px (botón principal), 28px (panel lateral y hojas), 30px (tarjeta del login) y 999px (pastillas de estado).
- Círculos (50%) para avatares, puntos de estado, el centro de la rueda y el loader.
- Bordes de 1px blancos casi opacos (`rgba(255,255,255,0.85–0.95)`) para separar capas claras sobre la foto.
- La rueda es la forma de firma: sectores de anillo con separación fija y un centro circular blanco.

## Components

### Botón principal
Una sola acción por pantalla, con todo el peso de la marca.
- Degradado `135deg` de #1478b8 a #0B5F8D y a #08486A, texto blanco Inter 700 15px, esquinas de 16px y padding de 15px vertical a lo ancho.
- **Hover:** sube 2px y la sombra crece; la flecha se corre 4px.
- **Active:** vuelve a 0 con `scale(0.98)`.
- **Focus:** `outline: 3px solid rgba(56,189,248,0.6)`, offset 3px.
- **Disabled:** opacidad 0.55, sin sombra ni movimiento.

### Botones del panel lateral
Controles de cuenta y orden, tranquilos y uniformes.
- Fondo blanco con degradado a #eef6fc, borde blanco, esquinas de 14px y 52px de alto mínimo.
- Ícono de 19px en Azul ALAS; texto Label en #0b3f6b.
- **Hover:** el texto pasa a Azul ALAS, sube 1px y la sombra crece.
- **Active:** `scale(0.98)`.
- **Focus:** `outline: 2px solid #0B5F8D`, offset 2px.

### Pestañas de módulos
Como las de un navegador: Inicio fija y una pestaña por módulo abierto.
- 38px de alto, esquinas de 12px y texto #0d3a52.
- La activa lleva un indicador azul degradado (`#1272a8 → #0B5F8D`) que se desliza entre pestañas con un resorte (rigidez 300, amortiguación crítica).
- Al cerrar una pestaña, se angosta a 0 en 360ms y las vecinas se corren en el mismo movimiento.
- El clic con la rueda del mouse la cierra.

### Rueda de módulos (firma)
El tablero del centro de control.
- **Sector activo:** relleno Azul ALAS con ícono y nombre en blanco. Debajo del nombre, una rayita de 24px que se enciende y se alarga al pasar el mouse o con el foco del teclado (el foco se marca en el sector, no con un contorno).
- **Sector en desarrollo o sin acceso:** relleno blanco translúcido, borde fino y sólido, ícono #7b8ea0 y una pastilla de estado. Nunca borde punteado: el punteado es solo del modo Ordenar.
- **Centro:** círculo blanco con el texto "Gestión de logística" y un brillo que pasa cada 6s solo mientras Inicio está a la vista.
- **Ventanas chicas:** si la rueda tendría que achicarse por debajo del 75% (notebooks de 1024px, ventanas bajas), en su lugar van las tarjetas del celular, de 2 a 5 columnas, entre el saludo y el panel. "Ordenar hub" usa siempre la rueda, porque se ordena arrastrando.

### Pastillas de estado
- Fondo `rgba(11,95,141,0.07)`, borde `rgba(11,95,141,0.16)`, texto Azul ALAS y forma de pastilla.
- En la rueda y en la grilla del celular van en tipo oración ("En desarrollo"); las de estado de proyecto del panel ("TRABAJANDO") son etiquetas cortas y van en mayúsculas.

### Loader de módulo
El relevo entre el launcher y cada módulo.
- Anillo con el logo de ALAS en el centro y un arco celeste que gira, sincronizado con el reloj para que el loader del módulo continúe sin corte.
- **Error:** el logo se cambia por un ícono de alerta y aparece "Reintentar".
- **Demora:** a los 15s (o 45s sin avance del módulo) dice "Está tardando más de lo normal" y ofrece "Reintentar".

### Campos del login
- Ícono de 17px a la izquierda (#94a3b8, pasa a Azul ALAS con el foco), fondo #f8fafc, borde `rgba(226,232,240,0.9)`, esquinas de 14px, padding `14px 14px 14px 44px` e Inter 15px.
- **Focus:** fondo blanco, borde `rgba(11,95,141,0.40)` y halo `0 0 0 4px rgba(20,120,184,0.12)`, en 150ms.

## Do's and Don'ts

### Do:
- **Do** usar los tokens de movimiento de `alas-motion.css`: `--alas-ease` (`cubic-bezier(0.16, 1, 0.3, 1)`) para casi todo; 150ms para hover y tap, 280ms para componentes, 420ms para secciones y 680ms para el pase entre módulos.
- **Do** teñir sombras y bordes con el azul de la marca (#0B5F8D / #0b3f6b) y mantener el desplazamiento vertical.
- **Do** dar a cada control su estado de foco visible: `outline: 2px solid #0B5F8D` sobre claro y `rgba(56,189,248,0.6)` sobre oscuro.
- **Do** respetar "reducir movimiento" con fundidos cortos en lugar de desplazamientos, sin borrar la respuesta de los botones.
- **Do** mostrar siempre una salida cuando algo falla o demora: mensaje claro en el idioma del equipo ("Revisá la conexión") y el botón "Reintentar".
- **Do** dejar la foto del predio velada (opacidad baja, blanco celeste encima) detrás del contenido.

### Don't:
- **Don't** agregar un segundo color de acento: violetas, naranjas o verdes decorativos rompen la Regla del Azul Único.
- **Don't** bajar ningún texto legible de 11px.
- **Don't** poner en mayúsculas con tracking más que etiquetas cortas de estado o de rol.
- **Don't** sumar texto con degradado. El acento del título del login ("sesión", "tu cuenta") va en Azul ALAS sólido.
- **Don't** dejar animaciones decorativas corriendo sin fin en pantallas que se miran todo el día; si hay una, se apaga cuando la pantalla no está a la vista.
- **Don't** animar ancho, alto o márgenes cuando alcanza con transform u opacidad (la excepción es el cierre de pestañas, que necesita correr a las vecinas).
- **Don't** usar sombras negras puras ni contornos de colores sin desplazamiento como decoración.
- **Don't** sumar más logos de ALAS por pantalla. En Inicio hay dos a propósito: el de arriba y la marca de agua del centro de la rueda, que pidió el equipo. No agregar un tercero.
- **Don't** marcar rol o estado con una barra de color a un costado de una tarjeta: para eso están la pastilla, el fondo o un borde completo.
- **Don't** usar letra monoespaciada como adorno: solo para datos que se copian, como usuarios o códigos.
