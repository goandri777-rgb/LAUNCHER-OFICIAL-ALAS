/* Geometría de escena derivada de la configuración (sectores y ubicaciones registradas).
 * Las posiciones de pallets salen SIEMPRE de una ubicación registrada; lo que no tiene ubicación
 * se muestra en el área de recepción como "pendiente de ubicación". */
import type { Location, ZoneLayout, Warehouse } from '../domain/types';

export const LEVEL_H = 1.7;
/** Cama de la caja del camión (modelo 1.2 × TOY 2.0) y espesor de la losa del piso del depósito. */
const BED_Y = 2.4, SLAB = 0.24;
/** Cuánto se eleva el edificio cuando su piso está a nivel de andén (la losa queda a la altura de la caja del camión). */
/** Rampa de acceso de la Central (piso a nivel de andén): ancho, largo y centro x respecto de la puerta de personal. */
export const RAMP_W = 3.6, RAMP_L = 9, rampX = (w: number) => -w / 2 + 2.9;
export const floorLift = (l: { dockLevel?: boolean }) => (l.dockLevel ? BED_Y - SLAB : 0);
export interface Slot { x: number; y: number; z: number; w: number; d: number }

export function zoneCell(z: ZoneLayout) {
  const cw = z.w / z.positions, cd = z.d / z.racks;
  return { cw, cd, pw: Math.min(cw * 0.78, 1.8), pd: Math.min(cd * (z.kind === 'rack' ? 0.42 : 0.7), 1.6) };
}
/** Centro (relativo al edificio) del pallet de una ubicación. */
export function locationSlot(z: ZoneLayout, l: Location): Slot {
  const { cw, cd, pw, pd } = zoneCell(z);
  return { x: z.x - z.w / 2 + (l.position - 0.5) * cw, z: z.z - z.d / 2 + (l.rack - 0.5) * cd, y: 0.25 + (l.level - 1) * LEVEL_H, w: pw, d: pd };
}
/** Celdas del área de recepción para mostrar mercadería pendiente de ubicación o por recibir. */
export function stagingSlots(z: ZoneLayout | undefined, n: number, b: Warehouse['layout']['building']): Slot[] {
  const out: Slot[] = [];
  const zx = z ? z.x : 0, zz = z ? z.z : b.d / 2 - 5, zw = z ? z.w : b.w * 0.6, zd = z ? z.d : 6;
  const cols = Math.max(1, Math.floor(zw / 2.2)), rows = Math.max(1, Math.floor(zd / 2.2));
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols) % rows, stack = Math.floor(i / (cols * rows));
    out.push({ x: zx - zw / 2 + 1.1 + c * 2.2, z: zz - zd / 2 + 1.1 + r * 2.2, y: 0.25 + stack * 1.3, w: 1.6, d: 1.4 });
  }
  return out;
}
export function dockX(b: Warehouse['layout'], i: number) { const span = b.dockSpan ?? b.building.w * 0.84; return -span / 2 + (i + 0.5) * (span / b.docks); }
