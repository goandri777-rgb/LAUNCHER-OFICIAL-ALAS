/* Registro de camiones (23 dic 2026): una visita por camión, con la hora de cada paso. Funciones puras: devuelven una
 * lista nueva o lanzan un error sin tocar nada. No guarda el nombre del chofer (no hace falta para operar el patio). */
import type { Visit, Warehouse, WarehouseId } from './types';
import { uid } from './ops';

export type VisitState = 'espera' | 'muelle' | 'salio';
export const stateOf = (v: Visit): VisitState => (v.left ? 'salio' : v.docked ? 'muelle' : 'espera');
export const plateKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
const find = (l: Visit[], id: string) => { const v = l.find(x => x.id === id); if (!v) throw new Error('Ese camión ya no está en el registro.'); return v; };
const put = (l: Visit[], v: Visit) => l.map(x => (x.id === v.id ? v : x));

/** Camión que ocupa cada muelle ahora. */
export const dockMap = (l: Visit[], wh: WarehouseId) => new Map(l.filter(v => v.wh === wh && stateOf(v) === 'muelle').map(v => [v.dock!, v]));
export const freeDocks = (l: Visit[], W: Warehouse) => { const m = dockMap(l, W.id); return Array.from({ length: W.layout.docks }, (_, i) => i + 1).filter(n => !m.has(n)); };
function checkDock(l: Visit[], W: Warehouse, dock: number) {
  if (!Number.isInteger(dock) || dock < 1 || dock > W.layout.docks) throw new Error(`${W.short} no tiene muelle ${dock}.`);
  const o = dockMap(l, W.id).get(dock); if (o) throw new Error(`El muelle ${dock} de ${W.short} está ocupado por ${o.plate}.`);
}

export interface NewVisit { plate: string; carrier: string; op: Visit['op']; /** directo al muelle; null = queda en espera */ dock: number | null }
export function arrive(l: Visit[], W: Warehouse, n: NewVisit, now = new Date().toISOString()): Visit[] {
  const plate = clean(n.plate).toUpperCase(); if (plateKey(plate).length < 3) throw new Error('Escribí la patente del camión.');
  const twin = l.find(v => stateOf(v) !== 'salio' && plateKey(v.plate) === plateKey(plate)); if (twin) throw new Error(`${twin.plate} ya está registrado y todavía no salió.`);
  if (n.dock !== null) checkDock(l, W, n.dock);
  return [{ id: uid('vis'), plate, carrier: clean(n.carrier), wh: W.id, op: n.op, dock: n.dock, arrived: now, docked: n.dock !== null ? now : null, left: null }, ...l];
}
export function dock(l: Visit[], W: Warehouse, id: string, n: number, now = new Date().toISOString()): Visit[] {
  const v = find(l, id); if (stateOf(v) !== 'espera') throw new Error(`${v.plate} no está en espera.`);
  if (v.wh !== W.id) throw new Error(`${v.plate} está registrado en otro almacén.`); checkDock(l, W, n);
  return put(l, { ...v, dock: n, docked: now });
}
export function leave(l: Visit[], id: string, now = new Date().toISOString()): Visit[] {
  const v = find(l, id); if (v.left) throw new Error(`${v.plate} ya salió.`); return put(l, { ...v, left: now });
}
/** Deshace el último paso: la salida, el muelle o la llegada (en ese caso se borra). */
export function undo(l: Visit[], W: Warehouse, id: string): Visit[] {
  const v = find(l, id);
  if (v.left) { const twin = l.find(x => x.id !== id && !x.left && plateKey(x.plate) === plateKey(v.plate)); if (twin) throw new Error(`${v.plate} ya volvió a entrar: no se puede deshacer la salida anterior.`);
    if (v.docked) checkDock(l, W, v.dock!); return put(l, { ...v, left: null }); }
  if (v.docked && v.docked !== v.arrived) return put(l, { ...v, docked: null, dock: null });
  return l.filter(x => x.id !== id);
}

const ms = (a: string, b: string | number) => Math.max(0, (typeof b === 'number' ? b : Date.parse(b)) - Date.parse(a));
/** Espera desde que llegó hasta el muelle (o hasta ahora / hasta que se fue). */
export const waitMs = (v: Visit, now = Date.now()) => ms(v.arrived, v.docked ?? v.left ?? now);
export const dockMs = (v: Visit, now = Date.now()) => (v.docked ? ms(v.docked, v.left ?? now) : 0);
export const dayKey = (d: string | number | Date) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
/** Indicadores: promedios de los camiones que llegaron desde `from`; sin datos = null (no se inventa un cero). */
export function visitStats(l: Visit[], from: number) {
  const n = { espera: 0, muelle: 0, salio: 0 }; for (const v of l) { const s = stateOf(v); if (s !== 'salio' || Date.parse(v.left!) >= from) n[s]++; }
  const day = l.filter(v => Date.parse(v.arrived) >= from);
  return { ...n, wait: avg(day.filter(v => v.docked).map(v => waitMs(v))), serv: avg(day.filter(v => v.docked && v.left).map(v => dockMs(v))) };
}
/** Duración en palabras (preferencia del usuario). */
export function durWords(t: number | null) {
  if (t === null) return 'Sin datos'; const m = Math.floor(t / 60000); if (m < 1) return 'menos de un minuto';
  const p = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`); const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), r = m % 60;
  const out = d ? [p(d, 'un día', 'días'), h ? p(h, 'una hora', 'horas') : ''] : [h ? p(h, 'una hora', 'horas') : '', r ? p(r, 'un minuto', 'minutos') : '']; return out.filter(Boolean).join(' y ');
}
/** Lo guardado puede venir de otra versión: se descarta lo que no sirve en lugar de romper la página. */
export function readVisits(x: unknown): Visit[] {
  const iso = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
  return Array.isArray(x) ? (x as Visit[]).filter(v => v && typeof v.id === 'string' && typeof v.plate === 'string' && typeof v.carrier === 'string' && (v.wh === 'CEN' || v.wh === 'LSB') && (v.op === 'carga' || v.op === 'descarga') && iso(v.arrived) && (v.docked === null || (iso(v.docked) && Number.isInteger(v.dock))) && (v.left === null || iso(v.left))) : [];
}
