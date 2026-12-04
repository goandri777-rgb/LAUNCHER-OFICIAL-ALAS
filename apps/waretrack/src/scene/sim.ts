/* Simulación operativa de muelles — SOLO en modo DEMO. No modifica el inventario ni ningún dato.
 *
 * Un único reloj (simNow) gobierna la escena 3D y los paneles, así ambos muestran lo mismo.
 * El ciclo de cada camión sigue reglas de un patio real, con un PLANIFICADOR por depósito:
 *   llegando (calle → portón) → porton (control en la barrera) → ingresando (portón → punto de maniobra)
 *   → atracando (marcha atrás al muelle) → operando (pallet a pallet con autoelevador)
 *   → listo (espera patio libre para salir) → saliendo (patio → calle) → fuera (en ruta) → vuelve.
 * Reglas:
 *   - El patio es de un solo carril de maniobra: nunca maniobran dos camiones a la vez (ni se cruzan).
 *   - En la barrera espera de a uno; el siguiente se demora en la ruta hasta que la barrera se libera.
 *   - Si al terminar la operación el patio está ocupado, el camión queda "Listo" en su muelle.
 *   - Las duraciones salen del largo de cada recorrido y de velocidades reales (ver yard.ts).
 * El plan se calcula una sola vez (eventos discretos, determinístico): pausar, reanudar y reiniciar
 * siempre muestran exactamente lo mismo en el 3D y en los paneles.
 * En modo REAL no se simula nada: el camión se muestra quieto en el muelle registrado. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Dataset, Truck, Warehouse } from '../domain/types';
import { dockRoute, poseOn, runAt, turnAhead, yardFront, gateX, type DockRoute, type Pose } from './yard';

export const SIM = { perPallet: 9, pallets: 6, gateCheck: 2.5, horizon: 7200 };
export type Phase = 'llegando' | 'porton' | 'ingresando' | 'atracando' | 'operando' | 'listo' | 'saliendo' | 'fuera';
interface Seg { ph: Phase; t0: number; t1: number }
interface Plan { segs: Seg[]; route: DockRoute; op: 'carga' | 'descarga'; n: number }
export interface TruckSim {
  phase: Phase; /** 0..1 dentro de la fase */ k: number; /** segundos dentro de la fase */ t: number;
  done: number | null; total: number | null; /** segundos para terminar la operación */ left: number | null;
  op: 'carga' | 'descarga'; plan: Plan | null; seg: Seg | null; now: number;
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
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; };

/* ───────── Planificador por depósito (eventos discretos) ───────── */
function planDepot(W: Warehouse, trucks: Truck[], out: Map<string, Plan>) {
  const n = SIM.pallets, svc = n * SIM.perPallet;
  const list = trucks.map((t, i) => {
    const route = dockRoute(W, (t.dock! - 1) % W.layout.docks); const segs: Seg[] = [];
    // arranca como el dato registrado: en el muelle, en plena operación (desfasados entre sí)
    const doneAt = svc - (((i * 2 + 1) % n) * SIM.perPallet + 2);
    segs.push({ ph: 'operando', t0: doneAt - svc, t1: doneAt });
    const p: Plan = { segs, route, op: opOf(t), n }; out.set(t.id, p);
    return { t, p, k: 0 };
  });
  type Ev = { at: number; kind: 'out' | 'in'; x: (typeof list)[number] };
  const evs: Ev[] = list.map(x => ({ at: x.p.segs[0].t1, kind: 'out', x }));
  let yardFree = -1e9, gateFree = -1e9;
  while (evs.length) {
    evs.sort((a, b) => a.at - b.at || (a.kind === 'out' ? -1 : 1)); // a igual hora, primero sale (libera muelle y patio)
    const e = evs.shift()!; if (e.at > SIM.horizon) continue;
    const { p, t } = e.x; const R = p.route; const segs = p.segs;
    if (e.kind === 'out') {
      const start = Math.max(e.at, yardFree);
      if (start > e.at + 0.05) segs.push({ ph: 'listo', t0: e.at, t1: start });
      segs.push({ ph: 'saliendo', t0: start, t1: start + R.rOut.T });
      yardFree = start + R.tClear; // el patio se libera cuando la cola pasó el portón
      const away = 14 + 26 * hash(t.id + ':' + e.x.k++); const back = start + R.rOut.T;
      segs.push({ ph: 'fuera', t0: back, t1: back + away });
      evs.push({ at: back + away + R.rIn.T, kind: 'in', x: e.x }); // hora estimada en la barrera
    } else {
      const atGate = Math.max(e.at, gateFree + 1); const leave = atGate - R.rIn.T; // si la barrera está ocupada, sale más tarde
      const last = segs[segs.length - 1]; if (last.ph === 'fuera') last.t1 = leave;
      segs.push({ ph: 'llegando', t0: leave, t1: atGate });
      const enter = Math.max(atGate + SIM.gateCheck, yardFree);
      segs.push({ ph: 'porton', t0: atGate, t1: enter });
      const atP = enter + R.rEnter.T, docked = atP + R.rBack.T;
      segs.push({ ph: 'ingresando', t0: enter, t1: atP }, { ph: 'atracando', t0: atP, t1: docked }, { ph: 'operando', t0: docked, t1: docked + svc });
      yardFree = docked; gateFree = enter + 2.5;
      evs.push({ at: docked + svc, kind: 'out', x: e.x });
    }
  }
}

let memo: { trucks: Dataset['trucks']; wh: Dataset['warehouses']; mode: string; plans: Map<string, Plan> } | null = null;
function plansOf(ds: Dataset) {
  if (memo && memo.trucks === ds.trucks && memo.wh === ds.warehouses && memo.mode === ds.mode) return memo.plans;
  const plans = new Map<string, Plan>();
  if (ds.mode === 'demo') for (const W of ds.warehouses) {
    const docked = ds.trucks.filter(t => t.warehouseId === W.id && t.status === 'en_muelle' && t.dock).sort((a, b) => a.dock! - b.dock!);
    if (docked.length) planDepot(W, docked, plans);
  }
  memo = { trucks: ds.trucks, wh: ds.warehouses, mode: ds.mode, plans }; return plans;
}

/** Estado del camión en este momento según el plan de su depósito. */
export function truckSim(t: Truck, ds: Dataset, now = simNow()): TruckSim {
  const op = opOf(t); const plan = plansOf(ds).get(t.id) ?? null;
  if (!plan) return { phase: 'operando', k: 0, t: 0, done: null, total: null, left: null, op, plan: null, seg: null, now };
  const H = SIM.horizon; const x = now >= 0 ? now % H : ((now % H) + H) % H;
  const segs = plan.segs; let lo = 0, hi = segs.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (segs[m].t0 <= x) lo = m; else hi = m - 1; }
  const seg = segs[lo]; const t2 = Math.max(0, x - seg.t0); const dur = Math.max(1e-3, seg.t1 - seg.t0);
  const n = plan.n; const ph = seg.ph;
  const done = ph === 'operando' ? Math.min(n, Math.floor(t2 / SIM.perPallet)) : ARRIVING.includes(ph) ? 0 : n;
  let left: number | null = null;
  if (ph === 'operando') left = seg.t1 - x;
  else if (ARRIVING.includes(ph)) { const o = segs.slice(lo).find(s => s.ph === 'operando'); if (o) left = o.t1 - x; }
  return { phase: ph, k: Math.min(1, t2 / dur), t: t2, done, total: n, left, op, plan, seg, now: x };
}

/** Dónde está el camión y qué hace al volante: velocidad, marcha atrás, frenando, giro próximo. */
export interface Drive extends Pose { v: number; rev: boolean; brake: boolean; turn: number }
export function truckDrive(s: TruckSim): Drive | null {
  const p = s.plan; if (!p) return null; const R = p.route;
  const at = (run: typeof R.rIn, t: number) => { const a = runAt(run, t), b = runAt(run, t + 0.15); return { s: a.s, v: a.v, slowing: b.v < a.v - 0.01 }; };
  switch (s.phase) {
    case 'llegando': { const r = at(R.rIn, s.t); return { ...poseOn(R.arrive, r.s), v: r.v, rev: false, brake: r.slowing, turn: turnAhead(R.arrive, r.s, 12) }; }
    case 'porton': return { ...poseOn(R.arrive, R.sGate), v: 0, rev: false, brake: true, turn: turnAhead(R.arrive, R.sGate, 12) };
    case 'ingresando': { const r = at(R.rEnter, s.t); const d = R.sGate + r.s; return { ...poseOn(R.arrive, d), v: r.v, rev: false, brake: r.slowing || r.v < 0.05, turn: turnAhead(R.arrive, d) }; }
    case 'atracando': { const r = at(R.rBack, s.t); return { ...poseOn(R.back, r.s, true), v: r.v, rev: true, brake: r.slowing, turn: 0 }; }
    case 'saliendo': { const r = at(R.rOut, s.t); return { ...poseOn(R.depart, r.s), v: r.v, rev: false, brake: r.slowing || r.v < 0.05, turn: turnAhead(R.depart, r.s) }; }
    default: return { ...poseOn(R.back, R.back.len, true), v: 0, rev: false, brake: false, turn: 0 };
  }
}

/** ¿Hay que levantar la barrera del portón? Sí si un camión está por pasar o pasando. */
export function gateShouldOpen(W: Warehouse, trucks: Truck[], ds: Dataset, now = simNow()) {
  const gx = gateX(W), yf = yardFront(W);
  for (const t of trucks) {
    const s = truckSim(t, ds, now); if (!s.plan || !s.seg) continue;
    if (s.phase === 'porton') { if (s.seg.t1 - s.now < 1.4) return true; continue; }
    if (s.phase !== 'ingresando' && s.phase !== 'saliendo') continue;
    const d = truckDrive(s)!; const fx = Math.sin(d.h), fz = Math.cos(d.h);
    for (const k of [0, 0.5, 1]) { const L = k * 11; const x = d.x + fx * L, z = d.z + fz * L; if (Math.abs(x - gx) < 6 && Math.abs(z - yf) < 3.2) return true; }
  }
  return false;
}

/** Fases en que el camión viene entrando (para contar "llegando" en los paneles). */
export const ARRIVING: Phase[] = ['llegando', 'porton', 'ingresando', 'atracando'];

export const PHASE_LABEL = (s: TruckSim) =>
  s.phase === 'llegando' ? (s.k < 0.6 ? 'En camino' : 'Llegando al portón')
    : s.phase === 'porton' ? 'En portón · control'
      : s.phase === 'ingresando' ? 'Ingresando al patio'
        : s.phase === 'atracando' ? 'Atracando'
          : s.phase === 'operando' ? `${s.op === 'carga' ? 'Cargando' : 'Descargando'}${s.done !== null ? ` ${s.done}/${s.total}` : ''}`
            : s.phase === 'listo' ? 'Listo · espera patio libre'
              : s.phase === 'saliendo' ? 'Saliendo' : 'En ruta';

export const PHASE_TONE = (s: TruckSim): 'green' | 'amber' | 'brand' | 'slate' =>
  s.phase === 'operando' ? (s.op === 'carga' ? 'green' : 'amber') : s.phase === 'listo' ? 'amber' : ARRIVING.includes(s.phase) ? 'brand' : 'slate';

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
