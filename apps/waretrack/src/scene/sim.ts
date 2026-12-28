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
 * Con el registro de camiones (ds.visits) no se simula nada: la agenda sale de lo registrado (live.ts). En modo REAL sin
 * registro, el camión se muestra quieto en su muelle. */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { freeze, frozen, onFreeze } from './freeze';
import { TRANSIT } from '../domain/calc';
import { cycleOf, doneAt as doneOf, PALLETS, type DockCycle } from './dockops';
import type { Dataset, Transfer, Truck, Warehouse } from '../domain/types';
import { liveClock, livePlans, type LiveInfo } from './live';
import { K, dockRoute, passRoute, planOf, polyHit, poseOn, runAt, siteGeo, toWorld, truckCorners, turnAhead, yardFront, type DockRoute, type PassRoute, type Path, type Pose, type Run, type XZ } from './yard';

export const SIM = { pallets: PALLETS, gateCheck: 1, horizon: 7200 };
export type Phase = 'llegando' | 'porton' | 'ingresando' | 'atracando' | 'operando' | 'listo' | 'saliendo' | 'fuera';
export interface Seg { ph: Phase; t0: number; t1: number; /** pasa el portón sin parar (patio libre) */ roll?: boolean }
export interface Plan {
  kind: 'dock' | 'transit'; segs: Seg[]; route: DockRoute | null; /** traslados: pasada por la principal */ pass: PassRoute | null; op: 'carga' | 'descarga'; n: number;
  /** depósito del muelle (o de origen, en traslados) */ wh: string; /** destino (traslados) */ dest: string | null; /** operación en el muelle (montacargas + pallets + puertas) */ cyc?: DockCycle; /** camión registrado de verdad */ live?: LiveInfo;
}
export interface TruckSim {
  phase: Phase; /** 0..1 dentro de la fase */ k: number; /** segundos dentro de la fase */ t: number;
  done: number | null; total: number | null; /** segundos para terminar la operación */ left: number | null;
  op: 'carga' | 'descarga'; plan: Plan | null; seg: Seg | null; now: number;
}

/* ───────── Reloj global de la simulación (F1, 10 dic 2026) ─────────
 * Todo lo que se mueve en DEMO (camiones, autoelevadores, portones, fábrica, paneles) lee simNow(): un solo reloj.
 * Controles: iniciar / pausar / reiniciar y velocidad ×0,5 / ×1 / ×2. En pausa la escena deja de redibujarse.
 * Pestaña oculta: se pausa sola y, al volver, sigue donde estaba (si el usuario la había pausado, queda en pausa).
 * prefers-reduced-motion: arranca en pausa (el usuario la inicia si quiere).
 * simNow = acc + (ahora − anchor) · speed; al pausar o cambiar la velocidad se "cierra" el tramo en acc. */
const SPEED_KEY = 'waretrack-alas:velocidad';
export const SPEEDS = [0.5, 1, 2] as const;
export type Speed = (typeof SPEEDS)[number];
const rt = () => (typeof performance !== 'undefined' ? performance.now() : 0);
/** Hora del cuadro (23 dic 2026, microtirones): cada vehículo leía performance.now() al momento de moverse, así que en un
 *  mismo cuadro cada uno estaba en una hora distinta y el paso entre cuadros variaba varios ms según la carga. Ahora todos
 *  usan la hora con que la pantalla pidió el cuadro, pareja con el refresco. Sin cuadros recientes, la hora real. */
let frameAt = -1e9;
export function simFrame(ts: number) { if (ts > frameAt) frameAt = ts; }
const clock = () => { const n = rt(); return n - frameAt < 60 ? Math.min(n, frameAt) : n; };
const ls = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const C = {
  acc: 0, anchor: rt(), playing: !reducedMotion(), auto: false, ver: 0,
  /** ×1 fijo: los controles de la simulación se quitaron (pedido del usuario, 10 dic 2026); no se lee la velocidad guardada */
  speed: 1 as Speed,
};
const subs = new Set<() => void>();
const emit = () => { C.ver++; subs.forEach(f => f()); };
const fold = () => { const n = Math.max(C.anchor, clock()); if (C.playing) C.acc += (n - C.anchor) * C.speed; C.anchor = n; };
export const simNow = () => (C.playing ? C.acc + Math.max(0, clock() - C.anchor) * C.speed : C.acc) / 1000;
export const simPlaying = () => C.playing;
export const simSpeed = () => C.speed;
export function simPlay() { C.auto = false; if (!C.playing) { C.anchor = clock(); C.playing = true; emit(); } }
export function simPause() { C.auto = false; if (C.playing) { fold(); C.playing = false; emit(); } }
/** Vuelve el ciclo al inicio (los camiones arrancan otra vez desde su punto de partida). */
export function simRestart() { C.acc = 0; C.anchor = rt(); emit(); }
export function simSetSpeed(v: Speed) { if (v === C.speed) return; fold(); C.speed = v; ls()?.setItem(SPEED_KEY, String(v)); emit(); }
/** Pausa automática con la pestaña oculta (no cuenta como pausa del usuario). */
export function simHidden(hidden: boolean) { simHold('hidden', hidden); }
/** Pausas automáticas con nombre (pestaña oculta, escena tapada por una tabla): mientras haya alguna el reloj queda quieto
 *  y al soltar la última sigue donde estaba. No pisan la pausa del usuario. */
const holds = new Set<string>();
export function simHold(key: string, on: boolean) {
  const had = holds.size > 0; if (on) holds.add(key); else holds.delete(key); const has = holds.size > 0;
  if (has && !had && C.playing) { fold(); C.playing = false; C.auto = true; emit(); }
  else if (!has && had && C.auto) { C.auto = false; C.anchor = clock(); C.playing = true; emit(); }
}
/** Tabla a pantalla casi completa sobre el mapa (12 dic 2026, pedido "60 FPS estables en todos los apartados"): con la
 *  escena tapada no tiene sentido dibujarla. Cuando la tabla empieza a entrar (sheetIn → freeze; a más tardar a los `after` ms) el
 *  lienzo queda como imagen fija detrás del velo y el reloj de la simulación se detiene: al volver, nada salta de lugar. La función devuelta la suelta (llamarla cuando la tabla ya se fue: el 3D arranca con la pantalla libre); al desmontar se suelta sola.
 *  Medido en una GT 710: con la tabla de Central abierta, 20-44 FPS → 60. */
let coverN = 0;
export function useSceneCover(after = 1300) {
  const key = useMemo(() => 'cover' + ++coverN, []); const done = useRef(false);
  useEffect(() => { const hold = () => { if (!done.current && frozen()) simHold(key, true); }; const off = onFreeze(hold), t = setTimeout(() => { if (!done.current) freeze(true); }, after); hold(); return () => { off(); clearTimeout(t); simHold(key, false); freeze(false); }; }, [key, after]);
  return useCallback(() => { done.current = true; simHold(key, false); freeze(false); }, [key]);
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => simHidden(document.hidden));
/* ───────── Noche: los depósitos descansan (pedido del usuario, 9 dic 2026) ─────────
 * De noche no hay movimiento en los depósitos: los camiones quedan atracados y quietos, los montacargas estacionados.
 * Solo la fábrica sigue trabajando (usa simNow). Los depósitos usan depotNow: de día es el reloj de la simulación y de
 * noche el instante REST (todos los camiones de muelle atracados, ningún traslado en la calle).
 * nightMix (0 día → 1 noche) lo mueve DayNight con la misma transición suave de la luz: en la mitad se cambia de estado
 * y, para que nada salte, lo que cambia de lugar se achica hasta la mitad y crece después (depotFade); los montacargas
 * se deslizan a su lugar de descanso (restW). */
export const REST = 1;
export const nightMix = { v: 0 };
/** Con camiones registrados el depósito muestra lo que pasa de verdad, también de noche: no descansa. */
let liveMap = false; export const setLiveMap = (on: boolean) => { liveMap = on; };
const nightV = () => (liveMap ? 0 : nightMix.v);
export const isRest = () => nightV() >= 0.5;
export const depotNow = () => (nightV() >= 0.5 ? REST : simNow());
/** ¿Está cruzando entre el día y la noche? */
export const restBlending = () => nightV() > 0 && nightV() < 1;
/** Escala para lo que cambia de lugar entre el día y la noche: 1 → 0 en la mitad → 1. */
export const depotFade = () => (restBlending() ? Math.min(1, Math.abs(nightV() - 0.5) * 2) : 1);
/** Peso del descanso para deslizar (0 día → 1 noche, con arranque y frenado suaves). */
export const restW = () => { const v = nightV(); return v * v * (3 - 2 * v); };
export function useSimPlaying() { return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, simPlaying); }
export function useSimVersion() { return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => C.ver); }
export function useSimSpeed() { return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, simSpeed); }

export const opOf = (t: Truck): 'carga' | 'descarga' => (/descarga|recep/i.test(t.operation) ? 'descarga' : 'carga');
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; };
/** Camiones atracados que simula cada depósito. */
export const dockedOf = (ds: Dataset, wh: string) => ds.trucks.filter(t => t.warehouseId === wh && t.status === 'en_muelle' && t.dock).sort((a, b) => a.dock! - b.dock!);
/** ¿Los muelles se mueven? Con la demostración o con camiones registrados. */
export const isDemo = (ds: Dataset) => ds.mode === 'demo' && !ds.visits;
/** Traslados que se ven en la calle. */
export const transitsOf = (ds: Dataset) => ds.transfers.filter(t => TRANSIT.includes(t.status) && t.origin !== t.dest);

/* ───────── Planificador (eventos discretos, todos los depósitos juntos) ─────────
 * Cada depósito tiene tres recursos que se reservan hacia adelante en el tiempo:
 *   yard  = patio (un camión maniobrando), gate = barrera de entrada, mouth = boca del portón (salida a la calle).
 * Los traslados no entran a los patios: pasan por la calle principal con su propio turno (scheduleTransits). */
function planAll(ds: Dataset): Map<string, Plan> {
  const out = new Map<string, Plan>(); const plan = planOf(ds); const geo = siteGeo(ds, plan);
  const n = SIM.pallets, MARGIN = 12; // el que llega pasa por donde el que sale abre la curva: espera a que termine de doblar
  /** en la punta de una transversal el siguiente llega por la misma recta, detrás del que pasa la barrera: más separación */
  const HEAD = (id: string) => (geo[id]?.head ? 6 * K : 0);
  const yard: Record<string, number> = {}, gate: Record<string, number> = {}, mouth: Record<string, number> = {};
  /** depósito en la punta de una transversal: la calle es una sola recta de ida y vuelta y, con camiones de maqueta
   *  grandes, no se cruzan en ella. Turno: el que llega recién arranca cuando el que sale ya dejó la calle. */
  const street: Record<string, number> = {};
  type Actor = { id: string; p: Plan; k: number; W: Warehouse; D: Warehouse | null };
  type Ev = { at: number; kind: 'out' | 'in'; a: Actor };
  const evs: Ev[] = [];
  for (const W of ds.warehouses) {
    yard[W.id] = gate[W.id] = mouth[W.id] = street[W.id] = -1e9;
    dockedOf(ds, W.id).forEach((t, i) => {
      const route = dockRoute(W, (t.dock! - 1) % W.layout.docks, geo[W.id]);
      // arranca como el dato registrado: en el muelle, en plena operación (desfasados entre sí)
      const cyc = cycleOf(W, opOf(t)), svc = cyc.T; const doneAt = svc * (0.8 - 0.3 * (i % 3));
      const p: Plan = { kind: 'dock', segs: [{ ph: 'operando', t0: doneAt - svc, t1: doneAt }], route, pass: null, op: opOf(t), n, wh: W.id, dest: null, cyc };
      out.set(t.id, p); evs.push({ at: doneAt, kind: 'out', a: { id: t.id, p, k: 0, W, D: null } });
    });
  }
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
      // sin barrera (pedido del usuario, 6 dic 2026): si el patio ya está libre pasa el portón rodando, sin frenar
      // (10 dic 2026: "frenan cada rato"); si no, espera en la entrada hasta que se libere
      const roll = yard[w] <= atGate;
      const leave = atGate - (roll ? R.rInRoll.T : R.rIn.T); if (last.ph === 'fuera') last.t1 = leave;
      segs.push({ ph: 'llegando', t0: leave, t1: atGate, roll });
      const enter = roll ? atGate : Math.max(atGate + SIM.gateCheck, yard[w]);
      if (!roll) segs.push({ ph: 'porton', t0: atGate, t1: enter });
      const atP = enter + (roll ? R.rEnterRoll.T : R.rEnter.T), docked = atP + R.rBack.T;
      segs.push({ ph: 'ingresando', t0: enter, t1: atP, roll }, { ph: 'atracando', t0: atP, t1: docked }, { ph: 'operando', t0: docked, t1: docked + p.cyc!.T });
      yard[w] = docked; gate[w] = enter + (roll ? R.tGateRoll : R.tGate) + HEAD(w);
      evs.push({ at: docked + p.cyc!.T, kind: 'out', a: e.a });
    }
  }
  scheduleTransits(ds, out, geo, plan, n);
  return out;
}

/** Traslados (DEMO): un camión que recorre la calle principal de punta a punta, del lado del origen hacia el del
 *  destino. Aparece y desaparece solo en las puntas (pedido del usuario, 9 dic 2026: nunca adentro de un patio ni en el
 *  portón de la Central). Cada pasada sale recién cuando todo su recorrido queda libre de los camiones de los muelles y
 *  de las otras pasadas (cajas de los camiones, cada 0,25 s). */
function scheduleTransits(ds: Dataset, out: Map<string, Plan>, geo: ReturnType<typeof siteGeo>, plan: ReturnType<typeof planOf>, n: number) {
  const H = SIM.horizon, step = 0.25, M = 0.7; const docks = [...out.values()]; const cache = new Map<number, XZ[][]>();
  const busy = (k: number) => { let b = cache.get(k); if (!b) { b = [];
    for (const q of docks) { const sm = sample(q, q.op, k * step); const d = truckDrive(sm); if (d && sm.phase !== 'fuera' && d.fade > 0.05) b.push(truckCorners(toWorld(geo[q.wh], d), M)); }
    cache.set(k, b); } return b; };
  const trips: { S: number; R: PassRoute }[] = [];
  const poseAt = (tp: { S: number; R: PassRoute }, t: number) => { const u = t - tp.S; if (u < 0 || u > tp.R.run.T) return null; const sv = runAt(tp.R.run, u).s;
    return Math.min(sv, tp.R.path.len - sv) / tp.R.fade < 0.05 ? null : poseOn(tp.R.path, sv); };
  const clear = (R: PassRoute, S: number) => {
    for (let u = 0; u <= R.run.T; u += step) { const me = poseAt({ S, R }, S + u); if (!me) continue; const A = truckCorners(me, M);
      for (const b of busy(Math.round((S + u) / step))) if (polyHit(A, b)) return false;
      for (const o of trips) { const q = poseAt(o, S + u); if (q && polyHit(A, truckCorners(q, M))) return false; } }
    return true; };
  const whs = new Map(ds.warehouses.map(w => [w.id as string, w]));
  transitsOf(ds).forEach((t, i) => {
    const O = whs.get(t.origin), D = whs.get(t.dest); if (!O || !D) return;
    const R = passRoute(plan, (Math.sign(geo[D.id].gate.x - geo[O.id].gate.x) || 1) as 1 | -1);
    const segs: Seg[] = [{ ph: 'fuera', t0: -60, t1: 0 }]; let at = 4 + i * 13;
    while (at < H) {
      let S = at; for (let k = 0; k < 600 && !clear(R, S); k++) S += 1;
      segs[segs.length - 1].t1 = S; segs.push({ ph: 'llegando', t0: S, t1: S + R.run.T }); trips.push({ S, R });
      const stay = 20 + 30 * hash(t.id + ':' + segs.length); segs.push({ ph: 'fuera', t0: S + R.run.T, t1: S + R.run.T + stay }); at = S + R.run.T + stay;
    }
    segs[segs.length - 1].t1 = H + 60;
    out.set('trf:' + t.id, { kind: 'transit', segs, route: null, pass: R, op: 'carga', n, wh: O.id, dest: D.id });
  });
}

let memo: { trucks: Dataset['trucks']; trf: Dataset['transfers']; wh: Dataset['warehouses']; plan: Dataset['plan']; mode: string; rev?: number; plans: Map<string, Plan> } | null = null;
function plansOf(ds: Dataset) {
  if (memo && memo.trucks === ds.trucks && memo.trf === ds.transfers && memo.wh === ds.warehouses && memo.plan === ds.plan && memo.mode === ds.mode && memo.rev === ds.yardRev) return memo.plans;
  const plans = ds.visits ? livePlans(ds, simNow(), { still: !C.playing && !C.auto, hidden: C.auto }) : ds.mode === 'demo' ? planAll(ds) : new Map<string, Plan>();
  memo = { trucks: ds.trucks, trf: ds.transfers, wh: ds.warehouses, plan: ds.plan, mode: ds.mode, rev: ds.yardRev, plans }; return plans;
}

function sample(plan: Plan | null, op: 'carga' | 'descarga', now: number): TruckSim {
  if (!plan) return { phase: 'operando', k: 0, t: 0, done: null, total: null, left: null, op, plan: null, seg: null, now };
  const H = SIM.horizon; const x = plan.live ? now : now >= 0 ? now % H : ((now % H) + H) % H;
  const segs = plan.segs; let lo = 0, hi = segs.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (segs[m].t0 <= x) lo = m; else hi = m - 1; }
  const seg = segs[lo]; const t2 = Math.max(0, x - seg.t0); const dur = Math.max(1e-3, seg.t1 - seg.t0);
  const n = plan.n; const ph = seg.ph; if (plan.live) return { phase: ph, k: Math.min(1, t2 / dur), t: t2, done: null, total: null, left: null, op, plan, seg, now: x };
  const done = ph === 'operando' ? plan.cyc ? doneOf(plan.cyc, t2) : 0 : ARRIVING.includes(ph) ? 0 : n;
  let left: number | null = null;
  if (ph === 'operando') left = seg.t1 - x;
  else if (ARRIVING.includes(ph)) { const o = segs.slice(lo).find(s => s.ph === 'operando'); if (o) left = o.t1 - x; }
  return { phase: ph, k: Math.min(1, t2 / dur), t: t2, done, total: n, left, op, plan, seg, now: x };
}
/** Reloj de la operación en el muelle: segundos desde que el camión apoyó (sigue contando cuando ya se fue, así el
 *  montacargas termina de volver a su lugar). Negativo: todavía no llegó; `rest` = 0..1 de la pausa entre camiones. */
export function dockClock(s: TruckSim): { cyc: DockCycle; t: number; next: boolean; rest: number; hold?: number } | null {
  const p = s.plan; if (!p?.cyc || !s.seg) return null; if (p.live) { const c = liveClock(p, s.now); return c && { cyc: p.cyc, ...c }; } if (s.phase === 'operando') return { cyc: p.cyc, t: s.t, next: false, rest: 0 };
  const i = p.segs.indexOf(s.seg); let j = i; while (j >= 0 && p.segs[j].ph !== 'operando') j--;
  const coming = ARRIVING.includes(s.phase); return { cyc: p.cyc, t: j >= 0 ? s.now - p.segs[j].t0 : 1e6, next: coming, rest: s.phase === 'fuera' ? s.k : coming ? 1 : 0 };
}
/** Estado del camión en este momento según el plan. */
export function truckSim(t: Truck, ds: Dataset, now = depotNow()): TruckSim { return sample(plansOf(ds).get(t.id) ?? null, opOf(t), now); }
/** Estado de un traslado en la calle (coordenadas del mundo). 'fuera' = adentro de un depósito, no se ve. */
export function transitSim(tr: Transfer, ds: Dataset, now = depotNow()): TruckSim { return sample(plansOf(ds).get('trf:' + tr.id) ?? null, 'carga', now); }

/** Dónde está el camión y qué hace al volante: velocidad, marcha atrás, frenando, giro próximo.
 *  fade 0..1 = tamaño al entrar o salir del mapa / del portón (aparece y desaparece suave, sin saltos). */
export interface Drive extends Pose { v: number; rev: boolean; brake: boolean; turn: number; fade: number }
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export function truckDrive(s: TruckSim): Drive | null {
  const p = s.plan; if (!p) return null;
  const at = (run: Run, t: number) => { const a = runAt(run, t), b = runAt(run, t + 0.15); return { s: a.s, v: a.v, slowing: b.v < a.v - 0.01 }; };
  if (p.kind === 'transit') {
    const T = p.pass!;
    if (s.phase === 'llegando') { const r = at(T.run, s.t); return { ...poseOn(T.path, r.s), v: r.v, rev: false, brake: r.slowing, turn: turnAhead(T.path, r.s, 12), fade: clamp01(Math.min(r.s, T.path.len - r.s) / T.fade) }; }
    return { ...poseOn(T.path, T.path.len), v: 0, rev: false, brake: false, turn: 0, fade: 0 };
  }
  const R = p.route!;
  switch (s.phase) {
    case 'llegando': { const r = at(s.seg?.roll ? R.rInRoll : R.rIn, s.t); return { ...poseOn(R.arrive, r.s), v: r.v, rev: false, brake: r.slowing, turn: turnAhead(R.arrive, r.s, 12), fade: clamp01(r.s / R.fade) }; }
    case 'porton': return { ...poseOn(R.arrive, R.sGate), v: 0, rev: false, brake: true, turn: turnAhead(R.arrive, R.sGate, 12), fade: 1 };
    case 'ingresando': { const r = at(s.seg?.roll ? R.rEnterRoll : R.rEnter, s.t); const d = R.sGate + r.s; return { ...poseOn(R.arrive, d), v: r.v, rev: false, brake: r.slowing || r.v < 0.05, turn: turnAhead(R.arrive, d), fade: 1 }; }
    case 'atracando': { const r = at(R.rBack, s.t); return { ...poseOn(R.back, r.s, true), v: r.v, rev: true, brake: r.slowing, turn: 0, fade: 1 }; }
    case 'saliendo': { const r = at(R.rOut, s.t); return { ...poseOn(R.depart, r.s), v: r.v, rev: false, brake: r.slowing || r.v < 0.05, turn: turnAhead(R.depart, r.s), fade: clamp01((R.depart.len - r.s) / R.fade) }; }
    case 'fuera': return { ...poseOn(R.depart, R.depart.len), v: 0, rev: false, brake: false, turn: 0, fade: 0 };
    default: return { ...poseOn(R.back, R.back.len, true), v: 0, rev: false, brake: false, turn: 0, fade: 1 };
  }
}

/** Lo que al camión le falta recorrer en su maniobra actual, por tramos (coordenadas del depósito; distancias sobre cada
 *  recorrido, medidas en el eje trasero). Vacío si está quieto en el muelle o fuera del mapa. */
export interface Leg { path: Path; from: number; to: number }
export function routeAhead(s: TruckSim): Leg[] {
  const R = s.plan?.kind === 'dock' ? s.plan.route : null; if (!R) return [];
  const leg = (path: Path, from: number): Leg => ({ path, from: Math.min(path.len, from), to: path.len }); const back = leg(R.back, 0);
  switch (s.phase) {
    case 'llegando': return [leg(R.arrive, runAt(s.seg?.roll ? R.rInRoll : R.rIn, s.t).s), back];
    case 'porton': return [leg(R.arrive, R.sGate), back];
    case 'ingresando': return [leg(R.arrive, R.sGate + runAt(s.seg?.roll ? R.rEnterRoll : R.rEnter, s.t).s), back];
    case 'atracando': return [leg(R.back, runAt(R.rBack, s.t).s)];
    case 'listo': return [leg(R.depart, 0)];
    case 'saliendo': return [leg(R.depart, runAt(R.rOut, s.t).s)];
    default: return [];
  }
}

/** ¿Hay que levantar la barrera del portón? Sí si un camión de muelle está por pasar o pasando. */
export function gateShouldOpen(W: Warehouse, ds: Dataset, now = depotNow()) {
  const g = siteGeo(ds)[W.id]; const gx = g.gx, yf = yardFront(W);
  for (const p of plansOf(ds).values()) {
    if (p.kind === 'transit' || p.wh !== W.id) continue; // los traslados pasan por la calle: no usan portones
    const s = sample(p, p.op, now); if (!s.seg) continue;
    if (s.phase === 'porton') { if (s.seg.t1 - s.now < 1.4) return true; continue; }
    if (s.phase !== 'ingresando' && s.phase !== 'saliendo') continue;
    const d = truckDrive(s)!; const fx = Math.sin(d.h), fz = Math.cos(d.h);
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
export function simStats(ds: Dataset, scope: string, now = depotNow()) {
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
  if (ds.visits) return new Map(ds.trucks.map(t => [t.id, 'live:' + t.id])); // ilustrativo: uno por camión en muelle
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
