/* Montacargas de un sector (23 dic 2026): pasa un pallet de una ubicación vacía del frente a otra, y lo vuelve a traer.
 * Sale marcha atrás doblando, avanza por el pasillo y entra derecho a la estantería: sin giros en el lugar ni pallets que
 * aparecen de la nada. Cálculo puro. Movimiento ILUSTRATIVO (DEMO): no representa ni cambia stock. */
import type { ZoneLayout } from '../domain/types';
import { locationSlot, type Slot } from './layout';
import { plan as maneuver, type Pose, type Step } from './maneuver';

const REACH = 1.75, R = 1.15;
/** Dos ubicaciones vacías de la fila que da al pasillo: una abajo y otra arriba (si el sector tiene niveles). */
export function zoneSpots(z: ZoneLayout, busy: Set<string>, idx: number): [Slot, Slot] | null {
  const free: { p: number; l: number }[] = [];
  for (let l = 1; l <= Math.min(2, z.levels); l++) for (let p = 1; p <= z.positions; p++) { const code = [z.id.split('-').pop(), String(z.racks).padStart(2, '0'), String(p).padStart(2, '0'), l].join('-'); if (!busy.has(`${z.warehouseId}:${code}`)) free.push({ p, l }); }
  let best: [{ p: number; l: number }, { p: number; l: number }] | null = null, bd = -1;
  for (const a of free) for (const b of free) { const d = Math.abs(a.p - b.p); if (d < 2 || a.l > b.l) continue; const c = (b.l > a.l ? 10 : 0) - Math.abs(d - 4 + (idx % 2)); if (c > bd) { bd = c; best = [a, b]; } }
  if (!best) return null; const at = (q: { p: number; l: number }) => locationSlot(z, { rack: z.racks, position: q.p, level: q.l } as Parameters<typeof locationSlot>[1]); return [at(best[0]), at(best[1])];
}
export function zonePlan(A: Slot, B: Slot, front: number) {
  const zi = A.z + REACH, zc = Math.max(front + 0.35, A.z + REACH + 1.35), zl = zc + R; // adentro, afuera derecho, pasillo
  const st: Step[] = [], home: Pose = { x: A.x, z: zc, h: Math.PI };
  const trip = (F: Slot, T: Slot, k: number) => {
    const d = Math.sign(T.x - F.x) || 1, h = (d * Math.PI) / 2;
    st.push({ k: 'lift', y: F.y - 0.05 }, { k: 'leg', to: { x: F.x, z: zi, h: Math.PI }, v: 0.9 }, { k: 'lift', y: F.y + 0.12 }, { k: 'mark', ev: 'p' + k },
      { k: 'leg', rev: true, v: 1.3, to: [{ x: F.x, z: zc, h: Math.PI }, { x: F.x - d * R, z: zl, h }], y: 0.45, lag: 1.9 },
      { k: 'leg', v: 2, to: [{ x: T.x - d * R, z: zl, h }, { x: T.x, z: zc, h: Math.PI }], y: T.y > 1 ? T.y * 0.6 : 0.45, up: 'fin' },
      { k: 'lift', y: T.y + 0.12 }, { k: 'leg', to: { x: T.x, z: zi, h: Math.PI }, v: 0.8 }, { k: 'lift', y: T.y - 0.05 }, { k: 'mark', ev: 'd' + k },
      { k: 'leg', rev: true, v: 1.1, to: { x: T.x, z: zc, h: Math.PI } }, { k: 'wait', T: 2.5 });
  };
  trip(A, B, 0); trip(B, A, 1);
  st.push({ k: 'lift', y: A.y - 0.05 }); const fl = maneuver(home, A.y - 0.05, st); const [p0, d0, p1, d1] = ['p0', 'd0', 'p1', 'd1'].map(fl.when);
  const rest = (s: Slot) => ({ x: s.x, y: s.y, z: s.z, h: Math.PI });
  return { T: fl.T, at: (now: number) => { const t = ((now % fl.T) + fl.T) % fl.T, f = fl.at(t); const on = (t >= p0 && t < d0) || (t >= p1 && t < d1);
    return { fork: f, pallet: on ? { x: f.x + Math.sin(f.h) * REACH, y: f.fork, z: f.z + Math.cos(f.h) * REACH, h: f.h } : rest(t >= d0 && t < p1 ? B : A) }; } };
}
