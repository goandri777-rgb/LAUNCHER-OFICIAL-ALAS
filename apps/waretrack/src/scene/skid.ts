/* Marcas de neumáticos (23 dic 2026, elegido por el usuario): quedan donde un camión dobla, se notan más cuanto más cerrada
 * es la curva y se borran solas. Cálculo puro; el dibujo está en floorfx.tsx. */
export interface Trail { x: number; z: number; h: number; s: number; ok: boolean }
/** Tramo nuevo de huella (del eje trasero): puntas, rumbo del recorrido y fuerza (0..1) en cada punta. */
export interface Mark { x0: number; z0: number; h0: number; s0: number; x1: number; z1: number; h1: number; s1: number }
export const STEP = 0.9, SKIP = 4;
export const trail = (x: number, z: number, h: number): Trail => ({ x, z, h, s: 0, ok: false });
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), c01 = (v: number) => Math.min(1, Math.max(0, v));
/** Curva suave (radio de más de 45 m): sin marca. Radio de 15 m o menos: marca plena. */
export const grip = (curv: number) => { const k = c01((Math.abs(curv) - 1 / 45) / (1 / 15 - 1 / 45)); return k * k * (3 - 2 * k); };
/** El eje trasero está en (x, z) con el camión mirando a h. Devuelve un tramo cada STEP metros, si hay algo que marcar. */
export function lay(t: Trail, x: number, z: number, h: number): Mark | null {
  const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz); if (d > SKIP) { t.x = x; t.z = z; t.h = h; t.s = 0; t.ok = false; return null; }
  if (d < STEP) return null;
  const h0 = t.h, s0 = t.s, h1 = h, s1 = grip(wrap(h - t.h) / d); const m = t.ok && s0 + s1 > 0.02 ? { x0: t.x, z0: t.z, h0, s0, x1: x, z1: z, h1, s1 } : null;
  t.x = x; t.z = z; t.h = h; t.s = s1; t.ok = true; return m;
}
