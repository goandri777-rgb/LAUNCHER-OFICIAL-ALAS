/* Despacho del camión de fábrica (pedido del usuario, 9 dic 2026: "que no choquen entre ellos ni se traspasen").
 * La simulación del patio es determinista: se sabe dónde está cada camión en cualquier momento. El camión de fábrica
 * no tiene lugar fijo en ese horario, así que se le busca turno: entra recién cuando todo su recorrido de llegada queda
 * libre de los demás camiones y, terminada la carga, espera en el muelle hasta que la salida también esté libre. */
import type { Dataset } from '../domain/types';
import type { Plan, Pose } from './maneuver';
import { dockedOf, transitSim, transitsOf, truckDrive, truckSim } from './sim';
import { polyHit, toWorld, truckCorners, type SiteGeo, type XZ } from './yard';
export { polyHit };

/** Camiones de la simulación (cola + rumbo, mundo) que están en la calle o en un patio en el instante t. */
export function simTrucks(ds: Dataset, geo: Record<string, SiteGeo>, t: number): Pose[] {
  const out: Pose[] = [];
  for (const W of ds.warehouses) for (const k of dockedOf(ds, W.id)) { const s = truckSim(k, ds, t); const d = truckDrive(s); if (d && s.phase !== 'fuera' && d.fade > 0.05) out.push(toWorld(geo[W.id], d)); }
  for (const k of transitsOf(ds)) { const s = transitSim(k, ds, t); const d = truckDrive(s); if (d && s.phase !== 'fuera' && d.fade > 0.05) out.push(d); }
  return out;
}
export interface Slot { A: number; D: number; end: number }
export interface Dispatcher { /** calcula a lo sumo un turno más si los calculados no llegan hasta t (para hacerlo en tiempo ocioso) */ ahead: (t: number) => void; at: (t: number) => Slot | null; /** último turno que ya empezó (o null) */ last: (t: number) => Slot | null; slots: Slot[] }
/** arrive / depart: maniobras del camión (pose del eje trasero, coordenadas propias); place: esa pose → cola en el
 *  mundo; work: lo que dura la carga desde que empieza a llegar; others(t): los demás camiones. */
export function dispatcher(o: { arrive: Plan; depart: Plan; work: number; place: (p: Pose) => Pose; others: (t: number) => Pose[]; gap?: number; first?: number; margin?: number; /** pose (cola, mundo) mientras espera estacionado entre la llegada y la salida */ hold?: Pose; /** margen para la pose estacionada (al lado de un muelle las maniobras pasan cerca, pero no la tocan) */ holdMargin?: number; /** inicio mínimo del turno siguiente */ next?: (prev: Slot) => number; /** el primer turno ya venía en curso: llegó `warm` segundos antes del inicio */ warm?: number }): Dispatcher {
  const step = 0.2, m = o.margin ?? 0.7; const cache = new Map<number, XZ[][]>();
  const boxes = (k: number) => { let b = cache.get(k); if (!b) { if (cache.size > 8000) cache.clear(); b = o.others(k * step).map(q => truckCorners(q, m)); cache.set(k, b); } return b; };
  // las cajas propias de cada maniobra son las mismas para cualquier horario: se calculan una sola vez
  const mine = new Map<Plan, XZ[][]>();
  const own = (M: Plan) => { let b = mine.get(M); if (!b) { b = []; for (let tau = 0; tau <= M.T + 1e-6; tau += step) b.push(truckCorners(o.place(M.at(tau)), m)); mine.set(M, b); } return b; };
  const clear = (M: Plan, t0: number) => {
    const me = own(M); const k0 = Math.round(t0 / step);
    for (let i = 0; i < me.length; i++) for (const b of boxes(k0 + i)) if (polyHit(me[i], b)) return false;
    return true;
  };
  const slots: Slot[] = [];
  const hm = o.holdMargin ?? m; const hb = (k: number) => (hm === m ? boxes(k) : o.others(k * step).map(q => truckCorners(q, hm)));
  const holdClear = (t0: number, t1: number) => { if (!o.hold) return true; const me = truckCorners(o.hold, hm);
    for (let t = t0; t <= t1; t += step * 2) for (const b of hb(Math.round(t / step))) if (polyHit(me, b)) return false; return true; };
  const next = () => {
    const prev = slots[slots.length - 1];
    if (!prev && o.warm) { // ya estacionado al empezar: solo hace falta que la salida quede libre
      const A = -o.warm; let D = Math.max(1, Math.ceil(A + o.work)); for (let i = 0; i < 1200 && !(clear(o.depart, D) && holdClear(0, D)); i++) D += 1;
      slots.push({ A, D, end: D + o.depart.T }); return;
    } let A = prev ? Math.ceil(Math.max(prev.end + (o.gap ?? 20), o.next ? o.next(prev) : 0)) : (o.first ?? 2);
    let D = A;
    for (let k = 0; k < 60; k++) {
      for (let i = 0; i < 1200 && !clear(o.arrive, A); i++) A += 1;
      D = Math.ceil(A + o.work); for (let i = 0; i < 1200 && !clear(o.depart, D); i++) D += 1;
      if (holdClear(A + o.arrive.T, D)) break; A += 5;
    }
    slots.push({ A, D, end: D + o.depart.T });
  };
  const upto = (t: number) => { while (!slots.length || slots[slots.length - 1].A <= t) next(); };
  return { slots, ahead: t => { if (!slots.length || slots[slots.length - 1].end < t) next(); }, last: t => { if (t < 0) return null; upto(t); for (let i = slots.length - 1; i >= 0; i--) if (slots[i].A <= t) return slots[i]; return null; }, at: t => {
    if (t < 0) return null; while (!slots.length || slots[slots.length - 1].end < t) next();
    for (let i = slots.length - 1; i >= 0; i--) { const s = slots[i]; if (t >= s.A && t <= s.end) return s; if (s.end < t) break; }
    return null;
  } };
}

/** Turnos por adelantado en tiempo ocioso (9 dic 2026): buscar un turno lleva unos 10-30 ms; hecho dentro de un
 *  cuadro se ve como un tirón. Cada segundo, si el navegador está libre, se calcula el próximo con varios minutos de
 *  anticipación. Devuelve la función para dejar de hacerlo. */
export function keepAhead(d: Dispatcher, now: () => number, lead = 600) {
  const ric: (cb: () => void) => number = typeof requestIdleCallback === 'function' ? cb => requestIdleCallback(cb, { timeout: 1000 }) : cb => window.setTimeout(cb, 30);
  const id = window.setInterval(() => ric(() => d.ahead(now() + lead)), 1000);
  return () => window.clearInterval(id);
}
