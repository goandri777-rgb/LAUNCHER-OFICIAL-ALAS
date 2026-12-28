/* Manejo tipo juego de estrategia (23 dic 2026, pedido del usuario): estado compartido entre la cámara, las unidades y el
 * minimapa. Va fuera de React a propósito: cambia en cada cuadro y no debe volver a dibujar componentes.
 * Lo único que se puede tocar son los almacenes (pedido del usuario): camiones, montacargas, muelles, pallets y estanterías
 * son solo visuales.
 *
 * Controles: arrastrar = mover el terreno (el punto agarrado queda bajo el cursor) · rueda = zoom hacia el cursor ·
 * clic derecho = girar · WASD o flechas = mover · Q / E = girar · + / − = zoom · Inicio = vista de inicio ·
 * clic en un almacén = entrar. */
import * as THREE from 'three';

export const rts = {
  /** el teclado maneja el mapa (falso con una tabla abierta o en otra sección) */ keys: true,
  /** punto al que va la cámara (minimapa) */ goal: null as { x: number; z: number } | null,
};

/** Fracción que se acerca a su meta en dt segundos: igual de suave a 30, 60 o 144 cuadros. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Zoom hacia un punto fijo del piso: escala cámara y objetivo alrededor de A, así A no se mueve en pantalla. */
export function zoomAbout(cam: THREE.Vector3, target: THREE.Vector3, A: { x: number; z: number }, k: number) {
  cam.set(A.x + (cam.x - A.x) * k, target.y + (cam.y - target.y) * k, A.z + (cam.z - A.z) * k);
  target.set(A.x + (target.x - A.x) * k, target.y, A.z + (target.z - A.z) * k);
}

/** Cuánto hay que correr el objetivo para que vuelva al área permitida (0 si está adentro). */
/** Nitidez en reposo y al mover el mapa (23 dic 2026, pedido del usuario: "se ve todo borroso"): un píxel del lienzo por cada
 *  píxel real de la pantalla, también con el zoom del navegador en 110 % o 125 %, hasta 2,1 millones de píxeles. */
export const sharpDpr = (w: number, h: number, screen: number) => Math.max(1, Math.min(screen, 2, Math.sqrt(2.1e6 / Math.max(1, w * h))));
/** Resolución en los vuelos largos de cámara (entrar o salir de un almacén): nunca menos del 85 %. Si en un vuelo se pierde más del 8 % de los cuadros, el siguiente usa menos. */
export const motion = { px: 1.1e6, n: 0, bad: 0 };
export const moveDpr = (w: number, h: number) => Math.max(0.85, Math.min(1, Math.sqrt(motion.px / Math.max(1, w * h))));
/** un cuadro en movimiento (dt en segundos); los primeros no cuentan: ahí se rearman los búferes */
export function motionFrame(dt: number) { if (++motion.n > 4 && dt > 0.021) motion.bad++; }
export function motionEnd() { const n = motion.n - 4; if (n >= 24 && motion.bad / n > 0.08) motion.px = Math.max(0.9e6, motion.px * 0.85); motion.n = motion.bad = 0; }
export function backInside(t: { x: number; z: number }, b: { x0: number; x1: number; z0: number; z1: number }) {
  return { x: t.x < b.x0 ? b.x0 - t.x : t.x > b.x1 ? b.x1 - t.x : 0, z: t.z < b.z0 ? b.z0 - t.z : t.z > b.z1 ? b.z1 - t.z : 0 };
}

/* ── Vuelos de la cámara al entrar y salir de un almacén (24 dic 2026, pedido del usuario: "que sea pro, fluidamente") ── */
/** Avance de 0 a 1 sin tirones: arranca y frena de a poco (velocidad y aceleración nulas en las dos puntas) y en el medio va a
 *  la mitad de velocidad que la curva anterior, que concentraba todo el viaje en un instante. */
export const glide = (s: number) => (s <= 0 ? 0 : s >= 1 ? 1 : s * s * s * (s * (s * 6 - 15) + 10));
/** Cuánto se nota todavía la velocidad que traía la cámara cuando un vuelo corta a otro: sigue de largo y se funde. */
export const carry = (s: number) => (s >= 1 ? 0 : s * (1 - s) ** 3);
/** Avance del punto que se mira para que, con el zoom pasando de z0 a z1, la cámara viaje en línea recta. Con el mismo avance que
 *  el zoom, el destino entraba de costado a toda velocidad en el último tramo. */
export const along = (k: number, z0: number, z1: number) => { const r = z1 / z0; return Math.abs(Math.log(r)) < 0.02 ? k : (r ** -k - 1) / (1 / r - 1); };
/** Duración según el viaje: octavas de zoom, pantallas de paneo (medias alturas) y giro en radianes. */
export const flightDur = (z0: number, z1: number, pan: number, turn: number) => Math.min(1.75, Math.max(1.1, 1 + 0.2 * Math.hypot(Math.log2(z1 / z0), pan * 0.4, turn * 1.7)));

/** Avisos del vuelo: 'cerca' = ya casi no se mueve (se puede abrir la tabla encima) · 'llego' = terminó. */
type Hito = 'cerca' | 'llego';
const waits = new Set<{ h: Hito; f: () => void }>();
/** Corre `f` una vez en ese momento del vuelo que está por empezar; si no hubo vuelo, a los `max` ms. Devuelve cómo cancelarlo. */
export function onFlight(h: Hito, f: () => void, max = 2600) {
  const w = { h, f: () => { clearTimeout(t); waits.delete(w); f(); } }; const t = setTimeout(w.f, max); waits.add(w);
  return () => { clearTimeout(t); waits.delete(w); };
}
export function flightAt(h: Hito) { for (const w of [...waits]) if (h === 'llego' || w.h === h) w.f(); }

const KEYS: Record<string, string> = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyQ: 'ccw', KeyE: 'cw', Equal: 'in', NumpadAdd: 'in', BracketRight: 'in', Minus: 'out', NumpadSubtract: 'out', Home: 'home', Escape: 'esc', ShiftLeft: 'fast', ShiftRight: 'fast' };
/** Tecla del mapa, o null si no corresponde (escribiendo en un campo, atajo del navegador, tabla abierta). */
export function mapKey(e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>): string | null {
  if (!rts.keys || e.ctrlKey || e.metaKey || e.altKey) return null;
  const el = e.target as HTMLElement | null; if (el?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return null;
  return KEYS[e.code] ?? null;
}

