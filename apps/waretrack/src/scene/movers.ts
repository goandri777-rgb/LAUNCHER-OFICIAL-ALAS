/* Zonas de pantalla que cambiaron en el cuadro: las anotan los vehículos y las usa el suavizado (aa.tsx). Sin dependencias
 * de dibujo, para poder probarlo. */
/** Rectángulo de pantalla en 0..1, origen abajo a la izquierda. */
export interface Rect { x0: number; y0: number; x1: number; y1: number }
/** Lo que se movió en este cuadro: centro en el mundo y radio que ocupa (metros). */
export const movers: { x: number; y: number; z: number; r: number }[] = [];
export function moved(x: number, y: number, z: number, r: number) { if (movers.length < 64) movers.push({ x, y, z, r }); }

export const area = (r: Rect) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
const join = (a: Rect, b: Rect): Rect => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
/** Junta rectángulos hasta que queden pocos, eligiendo siempre la unión que menos superficie agrega. */
export function mergeRects(list: Rect[], max: number): Rect[] {
  const out = list.slice();
  for (;;) {
    let best = Infinity, bi = -1, bj = -1;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) { const c = area(join(out[i], out[j])) - area(out[i]) - area(out[j]); if (c < best) { best = c; bi = i; bj = j; } }
    if (bi < 0 || (out.length <= max && best > 0)) return out;
    out[bi] = join(out[bi], out[bj]); out.splice(bj, 1);
  }
}
