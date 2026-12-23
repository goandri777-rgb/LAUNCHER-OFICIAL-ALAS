/* Geometría de las sombras pre-calculadas (sin three ni DOM: se prueba sola). */
export type Pt = [number, number];
/** Volumen que da sombra: huella en el mundo (convexa) y altura. */
export interface Caster { foot: Pt[]; h: number }

/** Envolvente convexa. */
export function hull(pts: Pt[]) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [], up: Pt[] = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}
/** Huella de una caja (x, z = centro). */
export const footOf = (b: { x: number; z: number; w: number; d: number }): Pt[] => [[b.x - b.w / 2, b.z - b.d / 2], [b.x + b.w / 2, b.z - b.d / 2], [b.x + b.w / 2, b.z + b.d / 2], [b.x - b.w / 2, b.z + b.d / 2]];
/** Huella más su proyección en el piso con el sol en `sun`. */
export const castOf = (c: Caster, sun: readonly [number, number, number]) => hull([...c.foot, ...c.foot.map(([x, z]) => [x - (sun[0] / sun[1]) * c.h, z - (sun[2] / sun[1]) * c.h] as Pt)]);
