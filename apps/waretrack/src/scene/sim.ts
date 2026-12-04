/* Simulación operativa de muelles — SOLO en modo DEMO.
 * Un único reloj (simNow) gobierna la escena 3D y los paneles, así ambos muestran lo mismo:
 * el camión llega, atraca de reversa, se carga/descarga pallet a pallet con un autoelevador y sale.
 * No modifica el inventario ni ningún dato: es una representación visual del ciclo de un muelle.
 * En modo REAL no se simula nada: el camión se muestra quieto en el muelle registrado. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Truck } from '../domain/types';

export const SIM = { arrive: 18, reverse: 8, perPallet: 9, depart: 16, away: 14, pallets: 6 };
export type Phase = 'llegando' | 'atracando' | 'operando' | 'saliendo' | 'fuera';
export interface TruckSim {
  phase: Phase; /** 0..1 dentro de la fase */ k: number; /** segundos dentro de la fase */ t: number;
  done: number | null; total: number | null; /** segundos para terminar la operación */ left: number | null;
  op: 'carga' | 'descarga';
}

const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
/* Reloj de la simulación con controles (iniciar / pausar / reiniciar). En pausa la escena deja de redibujarse. */
let offset = 0; let pausedAt: number | null = null; const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
export const simNow = () => ((pausedAt ?? performance.now()) - t0 - offset) / 1000;
export const simPlaying = () => pausedAt === null;
export function simPlay() { if (pausedAt !== null) { offset += performance.now() - pausedAt; pausedAt = null; emit(); } }
export function simPause() { if (pausedAt === null) { pausedAt = performance.now(); emit(); } }
/** Vuelve el ciclo al inicio (los camiones arrancan otra vez desde su punto de partida). */
export function simRestart() { offset = (pausedAt ?? performance.now()) - t0; emit(); }
export function useSimPlaying() { return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, simPlaying); }
export function useSimVersion() { return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => offset + (pausedAt ?? 0)); }

export const opOf = (t: Truck): 'carga' | 'descarga' => (/descarga|recep/i.test(t.operation) ? 'descarga' : 'carga');

/** Estado del ciclo para el camión i-ésimo (desfasado para que no coincidan). Arranca en plena operación,
 *  igual que el dato registrado (camión en muelle). */
export function truckSim(t: Truck, i: number, demo: boolean, now = simNow()): TruckSim {
  const op = opOf(t);
  if (!demo) return { phase: 'operando', k: 0, t: 0, done: null, total: null, left: null, op };
  const n = SIM.pallets; const svc = n * SIM.perPallet;
  const L = [SIM.arrive, SIM.reverse, svc, SIM.depart, SIM.away]; const T = L.reduce((a, b) => a + b, 0);
  const start = SIM.arrive + SIM.reverse + ((i * 2 + 1) % n) * SIM.perPallet + 2;
  let x = (now + start) % T; let p = 0;
  while (x >= L[p]) { x -= L[p]; p++; }
  const phase = (['llegando', 'atracando', 'operando', 'saliendo', 'fuera'] as Phase[])[p];
  const done = phase === 'operando' ? Math.floor(x / SIM.perPallet) : phase === 'llegando' || phase === 'atracando' ? 0 : n;
  const left = phase === 'operando' ? svc - x : phase === 'atracando' ? svc + L[1] - x : phase === 'llegando' ? svc + L[1] + L[0] - x : null;
  return { phase, k: x / L[p], t: x, done, total: n, left, op };
}

export const PHASE_LABEL = (s: TruckSim) =>
  s.phase === 'llegando' ? (s.k < 0.55 ? 'En camino' : 'En portón')
    : s.phase === 'atracando' ? 'Atracando'
      : s.phase === 'operando' ? `${s.op === 'carga' ? 'Cargando' : 'Descargando'}${s.done !== null ? ` ${s.done}/${s.total}` : ''}`
        : s.phase === 'saliendo' ? 'Saliendo' : 'En ruta';

export const PHASE_TONE = (s: TruckSim): 'green' | 'amber' | 'brand' | 'slate' =>
  s.phase === 'operando' ? (s.op === 'carga' ? 'green' : 'amber') : s.phase === 'atracando' || s.phase === 'llegando' ? 'brand' : 'slate';

/** Re-render cada segundo para que los paneles sigan a la escena (solo si hay simulación). */
export function useSimTick(on: boolean) {
  const [, setN] = useState(0);
  useEffect(() => { if (!on) return; const id = setInterval(() => setN(n => n + 1), 1000); return () => clearInterval(id); }, [on]);
  return simNow();
}

/** Duración en palabras (preferencia del usuario: tiempos en palabras). */
export const inWords = (s: number | null) => {
  if (s === null) return '—'; if (s < 60) return 'menos de un minuto';
  const m = Math.round(s / 60); return m === 1 ? 'un minuto' : `${m} minutos`;
};

/** Qué autoelevador atiende cada camión en muelle (solo DEMO). Prioriza el que ya tiene esa tarea
 *  registrada (actividad con la patente, el traslado o el muelle) y después los libres. */
import type { Dataset } from '../domain/types';
export function opForklifts(ds: Dataset): Map<string, string> {
  const out = new Map<string, string>(); if (ds.mode !== 'demo') return out;
  for (const w of ds.warehouses) {
    const trucks = ds.trucks.filter(t => t.warehouseId === w.id && t.status === 'en_muelle' && t.dock).sort((a, b) => a.dock! - b.dock!);
    const pool = ds.forklifts.filter(f => f.warehouseId === w.id && f.status !== 'mantenimiento');
    const used = new Set<string>();
    const match = (t: Truck, f: typeof pool[number]) => { const a = f.activity.toLowerCase(); return a.includes(t.plate.toLowerCase()) || (t.operation && a.includes(t.operation.toLowerCase())) || a.includes(`muelle ${t.dock}`); };
    for (const t of trucks) { const f = pool.find(f => !used.has(f.id) && match(t, f)); if (f) { used.add(f.id); out.set(t.id, f.id); } }
    for (const t of trucks) { if (out.has(t.id)) continue; const f = pool.find(f => !used.has(f.id) && f.status === 'operativo') ?? pool.find(f => !used.has(f.id)); if (f) { used.add(f.id); out.set(t.id, f.id); } }
  }
  return out;
}
