/* Despacho del camión de fábrica (pedido del usuario, 9 dic 2026: "que no choquen entre ellos ni se traspasen").
 * La simulación del patio es determinista: se sabe dónde está cada camión en cualquier momento. El camión de fábrica
 * no tiene lugar fijo en ese horario, así que se le busca turno: entra recién cuando todo su recorrido de llegada queda
 * libre de los demás camiones y, terminada la carga, espera en el muelle hasta que la salida también esté libre. */
import type { Dataset } from '../domain/types';
import type { Plan, Pose } from './maneuver';
import { dockedOf, transitSim, transitsOf, truckDrive, truckSim } from './sim';
import { toWorld, truckCorners, type SiteGeo, type XZ } from './yard';

/** Camiones de la simulación (cola + rumbo, mundo) que están en la calle o en un patio en el instante t. */
export function simTrucks(ds: Dataset, geo: Record<string, SiteGeo>, t: number): Pose[] {
  const out: Pose[] = [];
  for (const W of ds.warehouses) for (const k of dockedOf(ds, W.id)) { const s = truckSim(k, ds, t); const d = truckDrive(s); if (d && s.phase !== 'fuera' && d.fade > 0.05) out.push(toWorld(geo[W.id], d)); }
  for (const k of transitsOf(ds)) { const s = transitSim(k, ds, t); const d = truckDrive(s); if (d && s.phase !== 'fuera' && d.fade > 0.05) out.push(d); }
  return out;
}
/** ¿Se tocan dos polígonos convexos? (ejes separadores) */
export function polyHit(A: XZ[], B: XZ[]) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length]; const nx = -(b.z - a.z), nz = b.x - a.x;
    const pa = A.map(q => q.x * nx + q.z * nz), pb = B.map(q => q.x * nx + q.z * nz);
    if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
  }
  return true;
}
export interface Slot { A: number; D: number; end: number }
export interface Dispatcher { at: (t: number) => Slot | null; slots: Slot[] }
/** arrive / depart: maniobras del camión (pose del eje trasero, coordenadas propias); place: esa pose → cola en el
 *  mundo; work: lo que dura la carga desde que empieza a llegar; others(t): los demás camiones. */
export function dispatcher(o: { arrive: Plan; depart: Plan; work: number; place: (p: Pose) => Pose; others: (t: number) => Pose[]; gap?: number; first?: number; margin?: number }): Dispatcher {
  const step = 0.2, m = o.margin ?? 0.7; const cache = new Map<number, XZ[][]>();
  const boxes = (k: number) => { let b = cache.get(k); if (!b) { if (cache.size > 8000) cache.clear(); b = o.others(k * step).map(q => truckCorners(q, m)); cache.set(k, b); } return b; };
  const clear = (M: Plan, t0: number) => {
    for (let tau = 0; tau <= M.T + 1e-6; tau += step) { const me = truckCorners(o.place(M.at(tau)), m); for (const b of boxes(Math.round((t0 + tau) / step))) if (polyHit(me, b)) return false; }
    return true;
  };
  const slots: Slot[] = [];
  const next = () => {
    const prev = slots[slots.length - 1]; let A = prev ? Math.ceil(prev.end + (o.gap ?? 20)) : (o.first ?? 2);
    for (let i = 0; i < 1200 && !clear(o.arrive, A); i++) A += 1;
    let D = Math.ceil(A + o.work); for (let i = 0; i < 1200 && !clear(o.depart, D); i++) D += 1;
    slots.push({ A, D, end: D + o.depart.T });
  };
  return { slots, at: t => {
    if (t < 0) return null; while (!slots.length || slots[slots.length - 1].end < t) next();
    for (let i = slots.length - 1; i >= 0; i--) { const s = slots[i]; if (t >= s.A && t <= s.end) return s; if (s.end < t) break; }
    return null;
  } };
}
