/* ============================================================
   ALAS · SISTEMA DE MOVIMIENTO CANÓNICO (JS)  v2.0
   Espejo EXACTO de alas-motion.css — para logistic-launcher (React + GSAP + Framer Motion).

   Importar: import { MO, fm, gsapInit, MAGIC_MOVE } from './alasMotion'
   Regla: nunca tipear duraciones/curvas a mano en los componentes.
   ============================================================ */

/* ── Tokens base — mismos valores que alas-motion.css (duraciones en segundos para GSAP/fm) ── */
export const MO = {
  ease:       [0.16, 1, 0.3, 1],        // --alas-ease        · expo.out, estándar
  easeIn:     [0.4, 0, 1, 1],           // --alas-ease-in     · salidas
  easeInOut:  [0.65, 0.05, 0.36, 1],    // --alas-ease-inout  · loops
  easeSpring: [0.34, 1.15, 0.64, 1],    // --alas-ease-spring · SOLO micro-interacciones

  dur: {
    fast:   0.15,   // --alas-dur-fast   · hover, tap, focus
    normal: 0.28,   // --alas-dur-normal · dropdowns, toasts, tabs
    page:   0.42,   // --alas-dur-page   · secciones internas
    module: 0.68,   // --alas-dur-module · ALASTransition entre módulos
  },

  stagger: 0.04,  // --alas-stagger · retardo entre hijos en stagger
  rise:    10,    // --alas-rise    · px de desplazamiento vertical al entrar
};

/* ============================================================
   FRAMER MOTION — variants y transiciones predeterminadas
   ============================================================ */
export const fm = {
  /* Transición global del ecosistema.
     Usar: <MotionConfig transition={fm.transition}> en App.jsx */
  transition: { duration: MO.dur.normal, ease: MO.ease },

  /* Transición de SECCIÓN INTERNA (dentro de un módulo) */
  page: {
    initial: { opacity: 0, y: MO.rise, scale: 0.99 },
    animate: { opacity: 1, y: 0, scale: 1,
               transition: { duration: MO.dur.page, ease: MO.ease } },
    exit:    { opacity: 0, y: -8, scale: 0.99,
               transition: { duration: MO.dur.page, ease: MO.easeIn } },
  },

  /* Contenedor con escalonado.
     Usar: <motion.div variants={fm.stagger} initial="hidden" animate="show"> */
  stagger: {
    hidden: {},
    show: { transition: { staggerChildren: MO.stagger, delayChildren: 0.04 } },
  },
  /* Hijo del stagger */
  item: {
    hidden: { opacity: 0, y: MO.rise },
    show:   { opacity: 1, y: 0, transition: { duration: MO.dur.normal, ease: MO.ease } },
  },

  /* Hover y tap canónicos para tarjetas/botones */
  hover: { y: -3, transition: { duration: MO.dur.normal, ease: MO.ease } },
  tap:   { scale: 0.97, transition: { duration: MO.dur.fast, ease: MO.ease } },
};

/* ============================================================
   MAGIC-MOVE (shared element) — transición clave del "una sola página"
   Usar layoutId de Framer Motion. No FLIP manual.

   1) Tarjeta del módulo en el hub:
        <motion.div layoutId={`mod-${key}`} ...>

   2) Pantalla destino del módulo, MISMO layoutId:
        <motion.div layoutId={`mod-${key}`} layout transition={MAGIC_MOVE} ...>

   3) Ambas dentro de:
        <AnimatePresence mode="popLayout"> ... </AnimatePresence>
   ============================================================ */
export const MAGIC_MOVE = { type: 'tween', duration: MO.dur.module, ease: MO.ease };

/* ============================================================
   GSAP — defaults para que GSAP use exactamente las mismas curvas.
   Llamar UNA SOLA VEZ al arrancar la app (en main.jsx o App.jsx).
   ============================================================ */
export function gsapInit(gsap, CustomEase) {
  if (CustomEase) {
    gsap.registerPlugin(CustomEase);
    CustomEase.create('alasEase',       '0.16,1,0.3,1');
    CustomEase.create('alasEaseIn',     '0.4,0,1,1');
    CustomEase.create('alasEaseInOut',  '0.65,0.05,0.36,1');
    CustomEase.create('alasEaseSpring', '0.34,1.15,0.64,1');
    gsap.defaults({ ease: 'alasEase', duration: MO.dur.normal });
  } else {
    gsap.defaults({ ease: 'power3.out', duration: MO.dur.normal });
  }
}

/* Nombres de ease GSAP para usarlos inline en tweens */
export const GS = {
  ease:       'alasEase',        // o 'power3.out'
  easeIn:     'alasEaseIn',      // o 'power2.in'
  easeInOut:  'alasEaseInOut',   // o 'power3.inOut'
  easeSpring: 'alasEaseSpring',  // o 'back.out(1.2)'
};
