/* Operación en el muelle (23 dic 2026, pedido del usuario: "que se vea bien sincronizado"). Cálculo puro, sin dibujo.
 * Un solo reloj manda sobre todo lo que pasa en la boca: sube el portón y se abre el camión → el montacargas lleva los
 * pallets de a uno por el pasillo del medio, con los lugares a los dos costados → sale, baja el portón y recién ahí el
 * camión se va. El pallet cambia de dueño (piso, horquilla, camión) en el instante exacto en que la horquilla lo apoya
 * o lo levanta; adentro de la caja lo corre un transpaleta hasta su lugar. Movimiento ILUSTRATIVO, solo en DEMO.
 * Coordenadas: x desde el eje del muelle, z desde el frente del depósito (+z = patio), y desde el piso del galpón. */
import type { Warehouse } from '../domain/types';
import { floorLift } from './layout';
import { plan as maneuver, type Frame, type Plan, type Pose, type Step } from './maneuver';
import { DOCK_GAP, TOY } from './yard';

export const PALLETS = 4;
const REACH = 1.75 * TOY, FLOOR = 0.26, BED = 1.18 * TOY, SLIDE = 2.8, H = Math.PI / 2;
/** lugares en el piso: 3 filas a cada costado del pasillo */
const SIDE = 5.2, ROWS = [-6.4, -9.1, -11.8];
export const stageSpot = (i: number) => ({ s: i % 2 ? 1 : -1, x: (i % 2 ? 1 : -1) * SIDE, z: ROWS[Math.floor(i / 2)] });
/** lugar definitivo dentro de la caja (el mismo que dibuja TruckModel: de la cabina hacia la puerta) */
const bedSpot = (k: number) => ({ x: (k % 2 ? 0.58 : -0.58) * TOY, z: DOCK_GAP + (5.4 - Math.floor(k / 2) * 1.25) * TOY });

export interface PalletAt { x: number; y: number; z: number; h: number }
export interface DockCycle { op: 'carga' | 'descarga'; T: number; /** el montacargas ya salió del camión y del portón */ out: number; fork: Plan; pick: number[]; drop: number[] }
export function dockCycle(W: Warehouse, op: 'carga' | 'descarga'): DockCycle {
  const lift = floorLift(W.layout), bed = BED - lift; const zT = lift > 0 ? 3 : 0.9; // a nivel del andén entra a la caja; desde el piso, apoya en el borde
  const st: Step[] = []; const n = PALLETS; const mark = (ev: string) => st.push({ k: 'mark', ev });
  const V = 4, face = (i: number): Pose => { const q = stageSpot(i); return { x: -q.s * 1.4, z: q.z, h: q.s * H }; }; // de frente al lugar, desde el pasillo
  const at = (i: number): Pose => { const q = stageSpot(i); return { x: q.s * (SIDE - REACH), z: q.z, h: q.s * H }; };
  const lane = (i: number): Pose => { const q = stageSpot(i); return { x: -q.s * 2.2, z: q.z - 1.6, h: 0 }; }; // sale del lugar hacia atrás y queda mirando al camión
  const px = (i: number) => -stageSpot(i).s * 0.6, pb = (i: number) => stageSpot(i).s * 0.6;
  const toDoor = (i: number, x: number): Pose[] => [{ x, z: Math.max(-4, lane(i).z + 4), h: 0 }];
  const leave = (i: number): Step => { const q = stageSpot(i); return { k: 'leg', rev: true, v: 3, y: 0.6, lag: 0, to: [{ x: -q.s * 0.6, z: q.z, h: q.s * H }, lane(i)] }; };
  /** del camión al frente del lugar i: marcha atrás derecho hasta estar adentro y curva */
  const back = (i: number, x: number, y: number): Step => { const f = face(i); return { k: 'leg', rev: true, v: V, y, lag: 1.5, to: [{ x, z: -1.5, h: 0 }, { x: pb(i), z: f.z + 2, h: 0 }, f] }; };
  let home: Pose;
  if (op === 'carga') {
    home = face(0); st.push({ k: 'wait', T: 0.8 });
    for (let i = 0; i < n; i++) {
      st.push({ k: 'leg', to: at(i), v: 2.2, y: FLOOR - 0.07 }, { k: 'lift', y: FLOOR }); mark('p' + i);
      st.push(leave(i), { k: 'leg', v: V, to: [...toDoor(i, px(i)), { x: px(i), z: zT, h: 0 }], y: bed + 0.22, up: 'fin' }, { k: 'lift', y: bed }); mark('d' + i);
      st.push({ k: 'lift', y: bed - 0.07 }, back((i + 1) % n, px(i), FLOOR - 0.07));
    }
  } else {
    home = lane(n - 1); st.push({ k: 'wait', T: 2.6 });
    for (let i = 0; i < n; i++) {
      const x = pb(i);
      st.push({ k: 'leg', v: V, to: [...toDoor((i + n - 1) % n, x), { x, z: zT, h: 0 }], y: bed - 0.07, up: 'fin' }, { k: 'lift', y: bed }); mark('p' + i);
      st.push({ k: 'lift', y: bed + 0.2 }, back(i, x, FLOOR + 0.35), { k: 'leg', to: at(i), v: 2.2 }, { k: 'lift', y: FLOOR }); mark('d' + i);
      st.push({ k: 'lift', y: FLOOR - 0.07 }, { ...leave(i), y: FLOOR - 0.07 } as Step);
    }
  }
  for (const s of st) if (s.k === 'leg') { s.acc = 2.6; s.lat = 2.6; }
  const fork = maneuver(home, FLOOR - 0.07, st); let out = fork.T; while (out > 0 && fork.at(out).z < -4) out -= 0.05;
  const ids = Array.from({ length: n }, (_, i) => i); return { op, fork, out, T: out + 3.8, pick: ids.map(i => fork.when('p' + i)), drop: ids.map(i => fork.when('d' + i)) };
}
const memo = new WeakMap<Warehouse['layout'], Partial<Record<'carga' | 'descarga', DockCycle>>>();
export function cycleOf(W: Warehouse, op: 'carga' | 'descarga') { let m = memo.get(W.layout); if (!m) memo.set(W.layout, (m = {})); return (m[op] ??= dockCycle(W, op)); }

const ss = (v: number) => { const u = Math.max(0, Math.min(1, v)); return u * u * (3 - 2 * u); };
/** inicio del arrastre dentro de la caja del pallet i (descarga: llega a la puerta justo antes que el montacargas) */
const slideAt = (c: DockCycle, i: number) => (c.op === 'carga' ? c.drop[i] + 0.4 : Math.max(i ? c.pick[i - 1] + 0.3 : 0.6, c.pick[i] - SLIDE - 1));
/** Pallets terminados, avance continuo (para la barra) y pallets quietos en la caja a los t segundos. */
export const doneAt = (c: DockCycle, t: number) => c.drop.filter(d => t >= d).length;
export function progAt(c: DockCycle, t: number) { const k = doneAt(c, t); if (k >= PALLETS) return PALLETS; const a = k ? c.drop[k - 1] : 0; return k + Math.max(0, Math.min(1, (t - a) / (c.drop[k] - a))); }
export const cargoAt = (c: DockCycle, t: number) => (c.op === 'carga' ? c.drop.filter((_, i) => t >= slideAt(c, i) + SLIDE).length : PALLETS - c.pick.filter((_, i) => t >= slideAt(c, i)).length);
/** hold: camión registrado que sigue en el muelle; entre vueltas queda todo abierto (segundos desde que atracó) */
export const dockDoorOpen = (c: DockCycle, t: number, hold?: number) => (hold !== undefined ? hold > 0.2 : t > 0.2 && t < c.out + 0.7);
export const truckDoorOpen = (c: DockCycle, t: number, hold?: number) => (hold !== undefined ? hold > 1 : t > 1 && t < c.out + 2.2);
/** Montacargas y pallets sueltos (null = quieto en la caja: lo dibuja el camión). */
export function dockAt(c: DockCycle, t: number): { fork: Frame; pallets: (PalletAt | null)[] } {
  const F = c.fork.at(t); const pallets = c.pick.map((p, i): PalletAt | null => {
    const d = c.drop[i], sp = stageSpot(i), floor: PalletAt = { x: sp.x, y: FLOOR, z: sp.z, h: sp.s * H };
    const g = (u: number, f: Frame): PalletAt => { void u; return { x: f.x + Math.sin(f.h) * REACH, y: f.fork, z: f.z + Math.cos(f.h) * REACH, h: f.h }; };
    if (t >= p && t < d) return g(t, F); const s0 = slideAt(c, i);
    if (c.op === 'carga') { if (t < p) return floor; const k = ss((t - s0) / SLIDE); if (k >= 1) return null; const a = g(d, c.fork.at(d)), b = bedSpot(i); return { x: a.x + (b.x - a.x) * k, y: a.y, z: a.z + (b.z - a.z) * k, h: 0 }; }
    if (t >= d) return floor; if (t < s0) return null; const k = ss((t - s0) / SLIDE), a = bedSpot(PALLETS - 1 - i), b = g(p, c.fork.at(p)); return { x: a.x + (b.x - a.x) * k, y: b.y, z: a.z + (b.z - a.z) * k, h: 0 };
  });
  return { fork: F, pallets };
}
