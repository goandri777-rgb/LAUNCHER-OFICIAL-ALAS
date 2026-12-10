/* Playas de pallets ilustrativas del patio de cada depósito (no representan stock: no se pueden tocar ni tienen etiqueta).
 * Cálculo puro (sin React) para poder probar que ningún camión las pisa (apron.test.ts). Coordenadas del predio. */
import type { Warehouse } from '../domain/types';
import { dockX, floorLift } from './layout';
import { PALLET } from './pallet';
import { TP } from './toyTheme';
import { TOY } from './yard';

export interface IBox { x: number; y: number; z: number; sx: number; sy: number; sz: number; color: string; ry?: number }
const hash = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function apronLayout(W: Warehouse, toy: boolean) {
  const L = W.layout, b = L.building; const wood: IBox[] = [], cartons: IBox[] = [], blobs: [number, number][] = [], spots: { x: number; z: number; hx: number; hz: number }[] = [];
  // toy: pallets un 15 % más grandes. Siempre paletizadas y de cartón: 3 × 2 cajas por capa, como un pallet de verdad
  // (pedido del usuario, 10 dic 2026: nada de cajas sueltas ni azules)
  const S = toy ? TOY * 1.15 : TOY, P = 1.32 * S, Q = 1.12 * S;
  let i = 0;
  const pallet = (x: number, z: number, maxL = 2.6) => {
    const j = i++; spots.push({ x, z, hx: 0.6 * S, hz: 0.5 * S }); wood.push({ x, y: PALLET.h * S / 2, z, sx: PALLET.w * S, sy: PALLET.h * S, sz: PALLET.d * S, color: TP.wood });
    const layers = 1 + Math.floor(hash(j * 7 + 3) * maxL), bh = 0.38 * S; if (toy) blobs.push([x, z]);
    for (let l = 0; l < layers; l++) for (const a2 of [-1, 0, 1]) for (const c2 of [-1, 1])
      cartons.push({ x: x + a2 * 0.4 * S, y: (PALLET.h + 0.004) * S + bh / 2 + l * (bh + 0.004 * S), z: z + c2 * 0.25 * S, sx: 0.395 * S, sy: bh, sz: 0.495 * S, color: TP.carton[Math.floor(hash(j * 13 + l * 3 + a2 + c2 * 2 + 9) * TP.carton.length)] });
  };
  /** playa demarcada en amarillo: columnas desde xFar hacia xNear, filas desde z0 */
  const areas: { x0: number; x1: number; z0: number; z1: number }[] = [];
  const apron = (xFar: number, xNear: number, z0: number, rows: number) => {
    const dir = Math.sign(xNear - xFar); const cols = Math.max(1, Math.floor(Math.abs(xNear - xFar) / P) + 1);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { if (hash(i * 5 + 1) < 0.1) { i++; continue; } pallet(xFar + dir * c * P, z0 + r * Q); }
    const xs = [xFar, xFar + dir * (cols - 1) * P].sort((a, c) => a - c);
    areas.push({ x0: xs[0] - P / 2 - 0.45, x1: xs[1] + P / 2 + 0.45, z0: z0 - Q / 2 - 0.45, z1: z0 + (rows - 1) * Q + Q / 2 + 0.45 });
  };
  // derecha: entre el último muelle y la esquina del galpón (como siempre)
  apron(b.w / 2 - 1 - P / 2, dockX(L, L.docks - 1) + 3.5 + P / 2, b.d / 2 + 6.8 + Q / 2, toy ? 3 : 4);
  if (toy && !floorLift(L)) { // con andenes (Central) no entran entre muelles, y a la izquierda trabaja la recepción con carpa
    // izquierda: espejo, más corta (detrás queda la playa de recepción de los datos)
    apron(-b.w / 2 + 1 + P / 2, dockX(L, 0) - 3.5 - P / 2, b.d / 2 + 4.5 + Q / 2, 2);
    // entre muelles, contra la fachada (fuera de los carriles demarcados)
    for (let k = 0; k < L.docks - 1; k++) pallet((dockX(L, k) + dockX(L, k + 1)) / 2, b.d / 2 + 1.6 + Q / 2, 1.6);
  }
  return { wood, cartons, areas, blobs, spots };
}
