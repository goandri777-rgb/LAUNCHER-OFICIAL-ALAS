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
export const motion = { px: 1.3e6, n: 0, bad: 0 };
export const moveDpr = (w: number, h: number) => Math.max(0.85, Math.min(1, Math.sqrt(motion.px / Math.max(1, w * h))));
/** un cuadro en movimiento (dt en segundos); los primeros no cuentan: ahí se rearman los búferes */
export function motionFrame(dt: number) { if (++motion.n > 4 && dt > 0.021) motion.bad++; }
export function motionEnd() { const n = motion.n - 4; if (n >= 24 && motion.bad / n > 0.08) motion.px = Math.max(0.9e6, motion.px * 0.85); motion.n = motion.bad = 0; }
export function backInside(t: { x: number; z: number }, b: { x0: number; x1: number; z0: number; z1: number }) {
  return { x: t.x < b.x0 ? b.x0 - t.x : t.x > b.x1 ? b.x1 - t.x : 0, z: t.z < b.z0 ? b.z0 - t.z : t.z > b.z1 ? b.z1 - t.z : 0 };
}

const KEYS: Record<string, string> = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyQ: 'ccw', KeyE: 'cw', Equal: 'in', NumpadAdd: 'in', BracketRight: 'in', Minus: 'out', NumpadSubtract: 'out', Home: 'home', Escape: 'esc', ShiftLeft: 'fast', ShiftRight: 'fast' };
/** Tecla del mapa, o null si no corresponde (escribiendo en un campo, atajo del navegador, tabla abierta). */
export function mapKey(e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>): string | null {
  if (!rts.keys || e.ctrlKey || e.metaKey || e.altKey) return null;
  const el = e.target as HTMLElement | null; if (el?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return null;
  return KEYS[e.code] ?? null;
}

