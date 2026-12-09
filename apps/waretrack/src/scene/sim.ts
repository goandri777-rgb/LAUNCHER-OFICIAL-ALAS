/* Simulación operativa de muelles — SOLO en modo DEMO. No modifica el inventario ni ningún dato.
 *
 * Un único reloj (simNow) gobierna la escena 3D y los paneles, así ambos muestran lo mismo.
 * El ciclo de cada camión sigue reglas de un patio real, con UN planificador para todo el mapa:
 *   llegando (extremo de la calle → portón) → porton (control en la barrera) → ingresando (portón → punto de
 *   maniobra) → atracando (marcha atrás al muelle) → operando (pallet a pallet con autoelevador)
 *   → listo (espera patio libre para salir) → saliendo (patio → extremo de la calle) → fuera (en ruta) → vuelve.
 * Los traslados entre depósitos salen por el portón de origen y entran por el de destino.
 * Reglas (por depósito):
 *   - El patio es de un solo carril de maniobra: nunca maniobran dos camiones a la vez (ni se cruzan).
 *   - En la barrera espera de a uno; el siguiente se demora en la ruta hasta que la barrera se libera.
 *   - La boca del portón no se comparte: el que llega espera en la ruta hasta que el que sale ya dobló a la calle.
 *   - Si al terminar la operación el patio está ocupado, el camión queda "Listo" en su muelle.
 *   - Cada depósito recibe y despacha por SU extremo de la calle: nadie desaparece a mitad de calle.
 *   - Depósito en la punta de una transversal: la calle se usa por turno (no se cruzan el que sale y el que llega).
 *   - Las duraciones salen del largo de cada recorrido y de velocidades reales (ver yard.ts).
 * El plan se calcula una sola vez (eventos discretos, determinístico): pausar, reanudar y reiniciar
 * siempre muestran exactamente lo mismo en el 3D y en los paneles.
 * En modo REAL no se simula nada: el camión se muestra quieto en el muelle registrado. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { TRANSIT } from '../domain/calc';
import type { Dataset, Transfer, Truck, Warehouse } from '../domain/types';
import { K, dockRoute, planOf, poseOn, runAt, siteGeo, toLocal, transitRoute, turnAhead, yardFront, type DockRoute, type Pose, type Run, type TransitRoute } from './yard';

export const SIM = { perPallet: 9, pallets: 6, gateCheck: 1, horizon: 7200 };
export type Phase = 'llegando' | 'porton' | 'ingresando' | 'atracando' | 'operando' | 'listo' | 'saliendo' | 'fuera';
interface Seg { ph: Phase; t0: number; t1: number }
interface Plan {
  kind: 'dock' | 'transit'; segs: Seg[]; route: DockRoute | null; tr: TransitRoute | null; op: 'carga' | 'descarga'; n: number;
  /** depósito del muelle (o de origen, en traslados) */ wh: string; /** destino (traslados) */ dest: string | null;
}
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
/** Camiones atracados que simula cada depósito. */
export const dockedOf = (ds: Dataset, wh: string) => ds.trucks.filter(t => t.warehouseId === wh && t.status === 'en_muelle' && t.dock).sort((a, b) => a.dock! - b.dock!);
/** Traslados que se ven en la calle. */
export const transitsOf = (ds: Dataset) => ds.transfers.filter(t => TRANSIT.includes(t.status) && t.origin !== t.dest);

/* ───────── Planificador (eventos discretos, todos los depósitos juntos) ─────────
 * Cada depósito tiene tres recursos que se reservan hacia adelante en el tiempo:
 *   yard  = patio (un camión maniobrando), gate = barrera de entrada, mouth = boca del portón (salida a la calle).
 * Un traslado reserva el patio y la boca de su origen al salir y, desde ese momento, la barrera y el patio del destino
 * para cuando llegue: así nunca encuentra la entrada ocupada. */
function planAll(ds: Dataset): Map<string, Plan> {
  const out = new Map<string, Plan>(); const plan = planOf(ds); const geo = siteGeo(ds, plan);
  const n = SIM.pallets, svc = n * SIM.perPallet, MARGIN = 4;
  /** el traslado entra cruzando el carril contrario: la barrera queda reservada un poco más (nadie se le acerca por el otro carril) */
  const CROSS = 4 * K;
  /** en la punta de una transversal el siguiente llega por la misma recta, detrás del que pasa la barrera: más separación */
  const HEAD = (id: string) => (geo[id]?.head ? 6 * K : 0);
  const yard: Record<string, number> = {}, gate: Record<string, number> = {}, mouth: Record<string, number> = {};
  /** depósito en la punta de una transversal: la calle es una sola recta de ida y vuelta y, con camiones de maqueta
   *  grandes, no se cruzan en ella. Turno: el que llega recién arranca cuando el que sale ya dejó la calle. */
  const street: Record<string, number> = {};
  type Actor = { id: string; p: Plan; k: number; W: Warehouse; D: Warehouse | null };
  type Ev = { at: number; kind: 'out' | 'in' | 'tout'; a: Actor };
  const evs: Ev[] = [];
  for (const W of ds.warehouses) {
    yard[W.id] = gate[W.id] = mouth[W.id] = street[W.id] = -1e9;
    dockedOf(ds, W.id).forEach((t, i) => {
      const route = dockRoute(W, (t.dock! - 1) % W.layout.docks, geo[W.id]);
      // arranca como el dato registrado: en el muelle, en plena operación (desfasados entre sí)
      const doneAt = svc - (((i * 2 + 1) % n) * SIM.perPallet + 2);
      const p: Plan = { kind: 'dock', segs: [{ ph: 'operando', t0: doneAt - svc, t1: doneAt }], route, tr: null, op: opOf(t), n, wh: W.id, dest: null };
      out.set(t.id, p); evs.push({ at: doneAt, kind: 'out', a: { id: t.id, p, k: 0, W, D: null } });
    });
  }
  const whs = new Map(ds.warehouses.map(w => [w.id as string, w]));
  transitsOf(ds).forEach((t, i) => {
    const O = whs.get(t.origin), D = whs.get(t.dest); if (!O || !D) return;
    const tr = transitRoute(O, geo[O.id], D, geo[D.id], plan);
    const first = 4 + i * 13; // arranca adentro del depósito de origen, terminando de cargar
    const p: Plan = { kind: 'transit', segs: [{ ph: 'fuera', t0: -60, t1: first }], route: null, tr, op: 'carga', n, wh: O.id, dest: D.id };
    out.set('trf:' + t.id, p); evs.push({ at: first, kind: 'tout', a: { id: t.id, p, k: 0, W: O, D } });
  });

  while (evs.length) {
    evs.sort((a, b) => a.at - b.at || (a.kind === 'in' ? 1 : -1)); // a igual hora, primero sale (libera muelle y patio)
    const e = evs.shift()!; if (e.at > SIM.horizon) continue;
    const { p, W } = e.a; const segs = p.segs; const w = W.id; const last = segs[segs.length - 1];
    if (e.kind === 'out') {
      const R = p.route!; const start = Math.max(e.at, yard[w]);
      if (start > e.at) segs.push({ ph: 'listo', t0: e.at, t1: start });
      segs.push({ ph: 'saliendo', t0: start, t1: start + R.rOut.T });
      yard[w] = start + R.tClear; mouth[w] = Math.max(mouth[w], start + R.tAway); // el siguiente entra cuando el que salió ya se alejó del portón
      if (geo[w]?.head) street[w] = Math.max(street[w], start + R.rOut.T);
      const away = 14 + 26 * hash(e.a.id + ':' + e.a.k++); const back = start + R.rOut.T;
      segs.push({ ph: 'fuera', t0: back, t1: back + away });
      evs.push({ at: back + away + R.rIn.T, kind: 'in', a: e.a }); // hora estimada en la barrera
    } else if (e.kind === 'in') {
      const R = p.route!;
      // llega a la barrera cuando: la barrera está libre, el último que salió ya dobló a la calle
      // y el patio queda libre durante el control (no espera con la cola atravesada en la calle)
      const atGate = Math.max(e.at, gate[w] + 1, mouth[w] + MARGIN, yard[w] - SIM.gateCheck, street[w] + R.rIn.T);
      const leave = atGate - R.rIn.T; if (last.ph === 'fuera') last.t1 = leave;
      segs.push({ ph: 'llegando', t0: leave, t1: atGate });
      const enter = Math.max(atGate + SIM.gateCheck, yard[w]);
      segs.push({ ph: 'porton', t0: atGate, t1: enter });
      const atP = enter + R.rEnter.T, docked = atP + R.rBack.T;
      segs.push({ ph: 'ingresando', t0: enter, t1: atP }, { ph: 'atracando', t0: atP, t1: docked }, { ph: 'operando', t0: docked, t1: docked + svc });
      yard[w] = docked; gate[w] = enter + R.tGate + HEAD(w);
      evs.push({ at: docked + svc, kind: 'out', a: e.a });
    } else {
      const T = p.tr!; const d = e.a.D!.id; const drive = T.rDrive.T;
      // sale cuando su patio, su barrera y la boca de su portón están libres, y a tiempo para encontrar libres
      // la barrera, la boca y el patio del destino
      const start = Math.max(e.at, yard[w], gate[w], mouth[w], gate[d] + CROSS - drive, mouth[d] + MARGIN - drive, yard[d] - SIM.gateCheck - drive, street[d]);
      if (last.ph === 'fuera') last.t1 = start;
      const atGate = start + drive, enter = atGate + SIM.gateCheck, gone = enter + T.rEnter.T;
      segs.push({ ph: 'llegando', t0: start, t1: atGate }, { ph: 'porton', t0: atGate, t1: enter }, { ph: 'ingresando', t0: enter, t1: gone });
      yard[w] = Math.max(yard[w], start + T.tClear); mouth[w] = Math.max(mouth[w], start + T.tAway);
      if (geo[w]?.head) street[w] = Math.max(street[w], start + drive); // sale por la recta de la punta: nadie entra por ahí mientras tanto
      gate[d] = Math.max(gate[d], enter + T.tGate + CROSS + HEAD(d)); yard[d] = Math.max(yard[d], gone);
      const stay = 12 + 18 * hash(e.a.id + ':' + e.a.k++); // adentro del destino: descarga y vuelve (fuera de cuadro)
      segs.push({ ph: 'fuera', t0: gone, t1: gone + stay });
      evs.push({ at: gone + stay, kind: 'tout', a: e.a });
    }
  }
  return out;
}

let memo: { trucks: Dataset['trucks']; trf: Dataset['transfers']; wh: Dataset['warehouses']; plan: Dataset['plan']; mode: string; plans: Map<string, Plan> } | null = null;
function plansOf(ds: Dataset) {
  if (memo && memo.trucks === ds.trucks && memo.trf === ds.transfers && memo.wh === ds.warehouses && memo.plan === ds.plan && memo.mode === ds.mode) return memo.plans;
  const plans = ds.mode === 'demo' ? planAll(ds) : new Map<string, Plan>();
  memo = { trucks: ds.trucks, trf: ds.transfers, wh: ds.warehouses, plan: ds.plan, mode: ds.mode, plans }; return plans;
}

function sample(plan: Plan | null, op: 'carga' | 'descarga', now: number): TruckSim {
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
/** Estado del camión en este momento según el plan. */
export function truckSim(t: Truck, ds: Dataset, now = simNow()): TruckSim { return sample(plansOf(ds).get(t.id) ?? null, opOf(t), now); }
/** Estado de un traslado en la calle (coordenadas del mundo). 'fuera' = adentro de un depósito, no se ve. */
export function transitSim(tr: Transfer, ds: Dataset, now = simNow()): TruckSim { return sample(plansOf(ds).get('trf:' + tr.id) ?? null, 'carga', now); }

/** Dónde está el camión y qué hace al volante: velocidad, marcha atrás, frenando, giro próximo.
 *  fade 0..1 = tamaño al entrar o salir del mapa / del portón (aparece y desaparece suave, sin saltos). */
export interface Drive extends Pose { v: number; rev: boolean; brake: boolean; turn: number; fade: number }
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export function truckDrive(s: TruckSim): Drive | null {
  const p = s.plan; if (!p) return null;
  const at = (run: Run, t: number) => { const a = runAt(run, t), b = runAt(run, t + 0.15); return { s: a.s, v: a.v, slowing: b.v < a.v - 0.01 }; };
  if (p.kind === 'transit') {
    const T = p.tr!;
    switch (s.phase) {
      case 'llegando': { const r = at(T.rDrive, s.t); return { ...poseOn(T.path, r.s), v: r.v, rev: false, brake: r.slowing, turn: turnAhead(T.path, r.s, 12), fade: clamp01(s.t / 0.9) }; }
      case 'porton': return { ...poseOn(T.path, T.sGate), v: 0, rev: false, brake: true, turn: 0, fade: 1 };
      case 'ingresando': { const r = at(T.rEnter, s.t); return { ...poseOn(T.path, T.sGate + r.s), v: r.v, rev: false, brake: false, turn: 0, fade: clamp01((T.rEnter.T - s.t) / 0.9) }; }
      default: return { ...poseOn(T.path, T.path.len), v: 0, rev: false, brake: false, turn: 0, fade: 0 };
    }
  }
  const R = p.route!;
  switch (s.phase) {
    case 'llegando': { const r = at(R.rIn, s.t); return { ...poseOn(R.arrive, r.s), v: r.v, rev: false, brake: r.slowing, turn: turnAhead(R.arrive, r.s, 12), fade: clamp01(r.s / R.fade) }; }
    case 'porton': return { ...poseOn(R.arrive, R.sGate), v: 0, rev: false, brake: true, turn: turnAhead(R.arrive, R.sGate, 12), fade: 1 };
    case 'ingresando': { const r = at(R.rEnter, s.t); const d = R.sGate + r.s; return { ...poseOn(R.arrive, d), v: r.v, rev: false, brake: r.slowing || r.v < 0.05, turn: turnAhead(R.arrive, d), fade: 1 }; }
    case 'atracando': { const r = at(R.rBack, s.t); return { ...poseOn(R.back, r.s, true), v: r.v, rev: true, brake: r.slowing, turn: 0, fade: 1 }; }
    case 'saliendo': { const r = at(R.rOut, s.t); return { ...poseOn(R.depart, r.s), v: r.v, rev: false, brake: r.slowing || r.v < 0.05, turn: turnAhead(R.depart, r.s), fade: clamp01((R.depart.len - r.s) / R.fade) }; }
    case 'fuera': return { ...poseOn(R.depart, R.depart.len), v: 0, rev: false, brake: false, turn: 0, fade: 0 };
    default: return { ...poseOn(R.back, R.back.len, true), v: 0, rev: false, brake: false, turn: 0, fade: 1 };
  }
}

/** ¿Hay que levantar la barrera del portón? Sí si un vehículo está por pasar o pasando (muelles y traslados). */
export function gateShouldOpen(W: Warehouse, ds: Dataset, now = simNow()) {
  const g = siteGeo(ds)[W.id]; const gx = g.gx, yf = yardFront(W);
  for (const p of plansOf(ds).values()) {
    if (p.wh !== W.id && p.dest !== W.id) continue;
    const s = sample(p, p.op, now); if (!s.seg) continue;
    if (p.kind === 'transit' && (s.phase === 'llegando' ? p.wh : p.dest) !== W.id) continue; // solo el portón que está usando
    if (s.phase === 'porton') { if (s.seg.t1 - s.now < 1.4) return true; continue; }
    if (s.phase !== 'ingresando' && s.phase !== 'saliendo' && !(p.kind === 'transit' && s.phase === 'llegando')) continue;
    const d0 = truckDrive(s)!; const d = p.kind === 'transit' ? toLocal(g, d0) : d0; const fx = Math.sin(d.h), fz = Math.cos(d.h);
    for (const k of [0, 0.5, 1]) { const L = k * 11; const x = d.x + fx * L, z = d.z + fz * L; if (Math.abs(x - gx) < 6 && Math.abs(z - yf) < 3.2) return true; }
  }
  return false;
}


/** Estado de un muelle para su luz: libre (verde), maniobra (ámbar: un camión entra, atraca o sale) u ocupado (rojo). */
export type DockState = 'libre' | 'maniobra' | 'ocupado';
export const dockStateOf = (s: TruckSim | null): DockState =>
  !s ? 'libre' : s.phase === 'operando' || s.phase === 'listo' ? 'ocupado' : s.phase === 'ingresando' || s.phase === 'atracando' || s.phase === 'saliendo' ? 'maniobra' : 'libre';

/** Contadores de la operación en este momento, con el mismo reloj que la escena (los paneles y el 3D muestran lo mismo):
 *  muelles ocupados y, en DEMO, pallets movidos y operaciones terminadas en el ciclo simulado. */
export function simStats(ds: Dataset, scope: string, now = simNow()) {
  let busy = 0, pallets = 0, desp = 0, recep = 0;
  for (const t of ds.trucks) {
    if (t.status !== 'en_muelle' || !t.dock || (scope !== 'ALL' && t.warehouseId !== scope)) continue;
    const s = truckSim(t, ds, now); if (dockStateOf(s) === 'ocupado') busy++;
    const p = s.plan; if (!p) continue;
    for (const g of p.segs) {
      if (g.ph !== 'operando' || g.t0 > s.now) continue;
      if (g.t1 <= s.now) { pallets += p.n; if (p.op === 'carga') desp++; else recep++; } else pallets += s.done ?? 0;
    }
  }
  const docks = ds.warehouses.filter(w => scope === 'ALL' || w.id === scope).reduce((a, w) => a + w.layout.docks, 0);
  return { busy, docks, pallets, desp, recep };
}

/** Fases en que el camión viene entrando (para contar "llegando" en los paneles). */
export const ARRIVING: Phase[] = ['llegando', 'porton', 'ingresando', 'atracando'];

export const PHASE_LABEL = (s: TruckSim) =>
  s.phase === 'llegando' ? (s.k < 0.6 ? 'En camino' : 'Llegando al portón')
    : s.phase === 'porton' ? 'En la entrada'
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
