/* Muelles sin camión (23 dic 2026, imagen de referencia del usuario: montacargas y pallets a la vista, frente a los
 * muelles). Cálculo puro, sin React: qué bocas quedan libres, el ciclo del montacargas del patio y dónde van los pallets.
 * bays.test.ts comprueba que ningún camión pase por ahí. Movimiento ILUSTRATIVO, solo en modo DEMO. */
import type { Dataset, Warehouse } from '../domain/types';
import { dockX, floorLift } from './layout';
import { plan as maneuver, type Pose, type Step } from './maneuver';
import { receptionFits, receptionFor } from './reception';
import { dockedOf, isDemo } from './sim';
import { TOY, type SiteGeo } from './yard';

/** del centro del autoelevador al centro del pallet en la horquilla */ export const REACH = 1.75 * TOY;
const N = 2, SLIDE = 2.2, R = 2.1;
const sstep = (v: number) => { const u = Math.max(0, Math.min(1, v)); return u * u * (3 - 2 * u); };

export interface Bays { /** bocas sin camión asignado ni recepción */ free: number[]; /** donde trabaja el montacargas */ ops: number | null; /** donde esperan los pallets */ stage: number | null }
export function baysOf(W: Warehouse, g: SiteGeo, ds: Dataset): Bays {
  if (!isDemo(ds)) return { free: [], ops: null, stage: null };
  const n = W.layout.docks, used = new Set(dockedOf(ds, W.id).map(t => (t.dock! - 1) % n)); const top = Math.max(-1, ...used);
  if (receptionFits(W, g)) { const P = receptionFor(W, g, ds); used.add(P.dock); for (let i = 0; i < n; i++) if (Math.abs(g.gs * dockX(W.layout, i) - P.TX) < 4) used.add(i); }
  const free = Array.from({ length: n }, (_, i) => i).filter(i => !used.has(i)); const ops = free.includes(top + 1) ? top + 1 : null;
  return { free, ops, stage: free.find(i => i !== ops) ?? null };
}

export interface PalletPose { x: number; y: number; z: number; h: number }
/** Ciclo: lleva los pallets al muelle uno por uno y después los vuelve a sacar (continuo, sin apariciones).
 *  Maniobra de verdad (23 dic 2026): sale marcha atrás doblando, endereza hacia adelante y sube o baja la horquilla en
 *  movimiento; antes giraba en el lugar un quinto del tiempo y paraba 24 veces por vuelta. */
export function yardPlan(W: Warehouse, g: SiteGeo, dock: number) {
  const z0 = W.layout.building.d / 2, X = g.gs * dockX(W.layout, dock), Y = floorLift(W.layout) + 0.24, H = Math.PI / 2;
  const side = (i: number) => (i % 2 ? 1 : -1); // cada pallet maniobra para su costado: entra justo entre dos camiones
  const PZ = z0 + 1.75, DZ = PZ + REACH, ZA = DZ + 1.8, SZ = z0 + 17, spots = Array.from({ length: N }, (_, i) => ({ x: X + side(i) * 1.5, z: SZ, h: 0 }));
  const zs = SZ - REACH, home: Pose = { x: spots[0].x, z: zs - 1.4, h: 0 }; const st: Step[] = []; const mark = (ev: string) => st.push({ k: 'mark', ev });
  const spot = (i: number): Pose => ({ x: spots[i].x, z: zs, h: 0 }), dk = (z: number): Pose => ({ x: X, z, h: Math.PI });
  /** media vuelta en K: marcha atrás en curva hasta quedar cruzado (la carga gira para afuera, no contra el otro pallet) y
   *  adelante en curva. Todo entra en el ancho libre entre dos camiones atracados. */
  const z = (zs - 0.8 + ZA) / 2, zu = Math.max(zs - 0.8, z + R);
  const toDock = (i: number, y: number): Step[] => { const s = side(i), x = spots[i].x, h = s * H; return [
    { k: 'leg', rev: true, v: 1.9, y: 0.4, to: [{ x, z: zu, h: 0 }, { x, z: z + R, h: 0 }, { x: x - s * R, z, h }, { x: X - s * R, z, h }] }, { k: 'leg', v: 1.8, to: [{ x: X, z: z - R, h: Math.PI }, dk(ZA)], y, up: 'fin' }]; };
  const toSpot = (i: number, y: number, lag: number): Step[] => { const s = side(i), x = spots[i].x, h = s * H; return [
    { k: 'leg', rev: true, v: 1.7, y, lag, to: [dk(z - R), { x: X - s * R, z, h }] }, { k: 'leg', v: 1.9, to: [{ x: x - s * R, z, h }, { x, z: z + R, h: 0 }, spot(i)] }]; };
  st.push({ k: 'leg', to: spot(0), v: 1.2 });
  for (let i = 0; i < N; i++) {
    st.push({ k: 'lift', y: 0.05 }); mark(`a${i}`); st.push(...toDock(i, Y + 0.35), { k: 'leg', to: dk(DZ), v: 1.1 }, { k: 'lift', y: Y + 0.04 }); mark(`b${i}`);
    st.push({ k: 'lift', y: Y - 0.08 }); if (i < N - 1) st.push(...toSpot(i + 1, -0.02, 2.4));
  }
  st.push({ k: 'leg', rev: true, v: 1.2, to: dk(ZA) }, { k: 'wait', T: 2.6 }); // los de adentro terminan de guardar
  for (let i = N - 1; i >= 0; i--) {
    mark(`c${i}`); st.push({ k: 'wait', T: i === N - 1 ? 1 : 0.3 }, { k: 'leg', to: dk(DZ), v: 1 }, { k: 'lift', y: Y + 0.04 }); mark(`d${i}`);
    st.push({ k: 'lift', y: Y + 0.3 }, ...toSpot(i, 0.35, 2.6), { k: 'lift', y: 0.05 }); mark(`e${i}`); st.push({ k: 'lift', y: -0.02 });
    if (i) st.push(...toDock(i, Y - 0.08).map((q, k) => (k ? q : { ...q, y: 0.1 } as Step)));
  }
  st.push({ k: 'leg', rev: true, v: 1.2, to: home }, { k: 'wait', T: 2 }); const fl = maneuver(home, -0.02, st);
  const at = (now: number) => {
    const t = ((now % fl.T) + fl.T) % fl.T, F = fl.at(t); const onFork = (): PalletPose => ({ x: F.x + Math.sin(F.h) * REACH, y: F.fork, z: F.z + Math.cos(F.h) * REACH, h: F.h });
    const pallets = spots.map((s, i): PalletPose | null => { const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map(k => fl.when(k + i));
      if (t < a || t >= e) return { x: s.x, y: 0.05, z: s.z, h: s.h }; if (t < b || (t >= d && t < e)) return onFork();
      const k = t < c ? sstep((t - b - 1.6) / SLIDE) : 1 - sstep((t - c) / SLIDE); return k >= 1 ? null : { x: X, y: Y + 0.04, z: PZ - k * 5, h: Math.PI }; });
    return { fork: F, pallets, note: t < fl.when(`b${N - 1}`) + 1 ? `Llevando pallets al muelle ${dock + 1}` : `Trayendo pallets del muelle ${dock + 1}` };
  };
  return { X, C: { x: X, z: z0 + 9.3 }, spots, T: fl.T, at };
}
export type YardPlan = ReturnType<typeof yardPlan>;

/** Pallets que esperan frente al muelle: 2 columnas × 2 filas (coordenadas del predio). */
export function stageSpots(W: Warehouse, g: SiteGeo, dock: number) {
  const X = g.gs * dockX(W.layout, dock), z0 = W.layout.building.d / 2;
  return [...(floorLift(W.layout) ? [[-1, 11.6], [1, 11.6]] : []) /* Luque-Sanber: solo dos en espera (24 dic 2026) */, [-1, 8.4], [1, 8.4]].map(([s, z]) => ({ x: X + s * 1.55, z: z0 + z }));
}
/** Lugares de los montacargas estacionados: adelante, junto a la esquina del patio, a la vista. */
export const parkSpot = (W: Warehouse, i: number) => ({ x: W.layout.building.w / 2 - 4, z: W.layout.building.d / 2 + 17.9 + i * 3.1 });
