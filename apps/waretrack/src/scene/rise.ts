/* Entrada del mapa (28 dic 2026): al irse la pantalla de carga el predio se levanta del suelo, de izquierda a derecha, mientras
 * la cámara se acerca. Es una escala de altura en el vértice (RISE, en atmosphere.ts): no mueve piezas, así la fusión de mallas,
 * los clics y las matrices quedan igual, y al terminar no cuesta nada.
 * Tiene que terminar ANTES de que la cámara se detenga: con la cámara quieta still.tsx guarda la imagen de lo fijo. */
import { gsap, reduced } from '../ui/motion';
import { RISE } from './atmosphere';

let tw: gsap.core.Tween | null = null;
/** 0 (en el suelo) a 1 (en pie). Las sombras aparecen con él. */
export const riseNow = () => { const k = RISE[0]; return k >= 1 ? 1 : k * k; };
/** Deja todo en el suelo, listo para levantarse. x0–x1: de dónde a dónde barre. */
export function riseHold(x0: number, x1: number) { if (reduced()) return; tw?.kill(); tw = null; RISE[1] = x0; RISE[2] = Math.max(x0 + 1, x1); RISE[0] = 0; }
export function riseUp(dur: number, tick: () => void) {
  if (RISE[0] >= 1) return; const st = { k: RISE[0] as number };
  tw = gsap.to(st, { k: 1, duration: dur, ease: 'sine.inOut', onUpdate: () => { RISE[0] = st.k; tick(); }, onComplete: () => { RISE[0] = 1; tw = null; } });
}
/** La persona tomó el control (o se cortó el vuelo): todo en pie de inmediato. */
export function riseSkip() { tw?.kill(); tw = null; RISE[0] = 1; }
