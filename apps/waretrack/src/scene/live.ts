/* Patio en vivo (23 dic 2026): los camiones registrados (visits) usan las mismas maniobras que la demostración, pero la
 * agenda no se inventa: cada paso registrado dispara la suya en el momento en que se ve. "En muelle" = entra, retrocede y
 * atraca; "Salió" = termina la vuelta del montacargas, se cierran las puertas y se va. Se mantienen las reservas del
 * patio y del portón, así dos camiones registrados a la vez nunca se cruzan.
 * Lo real: qué camión está en qué muelle, si carga o descarga y desde cuándo. El ir y venir del montacargas es
 * ilustrativo (nadie informa los pallets): por eso no se muestra avance.
 * La agenda crece con los cambios (no se recalcula entera): lo que ya está en marcha no salta. */
import type { Dataset, Truck, Visit } from '../domain/types';
import { cycleOf, PALLETS } from './dockops';
import type { Plan, Seg } from './sim';
import { dockRoute, K, planOf, siteGeo } from './yard';

/** segundos de descanso entre vueltas del montacargas, y para cerrar puertas y portón antes de salir */
export const PAUSE = 35, CLOSE = 3.8, HURRY = 2.5, /** ms: recién registrado; al abrir el mapa todavía se lo ve entrar */ RECENT = 60000; const MARGIN = 12, CONTROL = 1, FAR = 45;
export interface LiveInfo { /** duración de una vuelta con su descanso */ P: number; /** creado */ born: number; /** entre cuándo es suyo el montacargas del muelle */ from: number; to: number; /** arranque de la última vuelta (ya se registró la salida) */ last?: number; /** desde cuándo y cuánto se apura el montacargas para no demorar la salida */ cut?: number; rate?: number }
export const liveKey = (v: Visit) => `${v.id}#${v.dock}`;
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; };
type Res = Record<string, number>;
let S: { wh: Dataset['warehouses']; plan: Dataset['plan']; rev: number; plans: Map<string, Plan>; yard: Res; gate: Res; mouth: Res; street: Res } | null = null;
export const liveReset = () => { S = null; };

const trucks = new Map<string, Truck>();
const truckOf = (v: Visit): Truck => { const id = liveKey(v); let t = trucks.get(id);
  if (!t || t.plate !== v.plate || t.carrier !== v.carrier) trucks.set(id, (t = { id, plate: v.plate, carrier: v.carrier, driver: '', status: 'en_muelle', warehouseId: v.wh, dock: v.dock, operation: v.op })); return t; };
const gone = (p: Plan, now: number) => { const s = p.segs[p.segs.length - 1]; return s.ph === 'fuera' && s.t0 + PAUSE < now; };
/** Camiones para el mapa: los que están en un muelle y los que se están yendo. */
export function liveTrucks(visits: Visit[], now: number): Truck[] {
  return visits.filter(v => v.docked && (!v.left || (!!S?.plans.has(liveKey(v)) && !gone(S.plans.get(liveKey(v))!, now)))).map(truckOf);
}

export function livePlans(ds: Dataset, now: number, o: { /** sin animación (en pausa o "reducir movimiento"): todo directo a su lugar */ still?: boolean; /** nadie está mirando el mapa */ hidden?: boolean } = {}): Map<string, Plan> {
  const rev = ds.yardRev ?? 0, visits = ds.visits ?? []; const fresh = !S || S.wh !== ds.warehouses || S.plan !== ds.plan;
  if (!fresh && rev <= S!.rev) return S!.plans;
  const site = planOf(ds), geo = siteGeo(ds, site); const whs = new Map(ds.warehouses.map(w => [w.id as string, w]));
  const zero = (): Res => Object.fromEntries(ds.warehouses.map(w => [w.id, -1e9]));
  const st = (S = fresh ? { wh: ds.warehouses, plan: ds.plan, rev, plans: new Map(), yard: zero(), gate: zero(), mouth: zero(), street: zero() } : S!); st.rev = rev;
  const { plans, yard, gate, mouth, street } = st;
  const make = (v: Visit, segs: Seg[], from: number): Plan => { const W = whs.get(v.wh)!, cyc = cycleOf(W, v.op);
    return { kind: 'dock', segs, route: dockRoute(W, (v.dock! - 1) % W.layout.docks, geo[v.wh]), pass: null, op: v.op, n: PALLETS, wh: v.wh, dest: null, cyc, live: { P: cyc.T + PAUSE, born: now, from, to: Infinity } }; };
  const parked = (v: Visit) => { const p = make(v, [], now); p.segs.push({ ph: 'operando', t0: now - hash(v.id) * p.live!.P, t1: Infinity }); return p; };
  const vanish = (p: Plan) => { p.segs = [{ ph: 'fuera', t0: -1e9, t1: Infinity }]; p.live!.to = now; };
  const want = new Map(visits.filter(v => v.docked).map(v => [liveKey(v), v]));
  for (const [k, p] of plans) { const v = want.get(k); if (!v || (v.left && gone(p, now))) plans.delete(k); } // deshecho o ya se fue

  // 1) salidas, por orden de registro: liberan muelle y patio antes de que entre el siguiente
  for (const v of visits.filter(v => v.docked && v.left).sort((a, b) => Date.parse(a.left!) - Date.parse(b.left!))) {
    const p = plans.get(liveKey(v)); if (!p || p.live!.last !== undefined || p.segs[p.segs.length - 1].ph === 'fuera') continue; const w = v.wh, R = p.route!, L = p.live!, T = p.cyc!.T;
    const op = p.segs[p.segs.length - 1]; if (o.still || p.segs[0].t0 >= now) { vanish(p); continue; } // nunca se llegó a ver
    const el = now - op.t0, u = el < 0 ? 0 : el % L.P; L.last = el < 0 ? op.t0 : now - u;
    L.cut = Math.max(now, op.t0); L.rate = Math.max(1, Math.min(HURRY, (T - u) / 20)); op.t1 = u < T ? L.cut + (T - u) / L.rate : now + CLOSE; const start = Math.max(op.t1, yard[w]); if (start > op.t1) p.segs.push({ ph: 'listo', t0: op.t1, t1: start });
    p.segs.push({ ph: 'saliendo', t0: start, t1: start + R.rOut.T }, { ph: 'fuera', t0: start + R.rOut.T, t1: Infinity }); L.to = start;
    yard[w] = start + R.tClear; mouth[w] = Math.max(mouth[w], start + R.tAway); if (geo[w].head) street[w] = Math.max(street[w], start + R.rOut.T);
  }
  // 2) en el muelle: los que ya estaban al abrir aparecen atracados; los nuevos entran manejando
  for (const v of visits.filter(v => v.docked && !v.left).sort((a, b) => Date.parse(a.docked!) - Date.parse(b.docked!))) {
    const k = liveKey(v), old = plans.get(k); if (old && old.live!.last === undefined && (old.segs.length > 1 || old.segs[0].ph !== 'fuera') && old.op === v.op) continue;
    const ago = Date.now() - Date.parse(v.docked!), just = ago >= 0 && ago < RECENT;
    if ((fresh && !just) || o.still || old) { plans.set(k, parked(v)); continue; } // `old`: se deshizo la salida, vuelve a su lugar
    const w = v.wh, p = make(v, [], now), R = p.route!;
    const prev = [...plans].filter(([q, x]) => q !== k && x.wh === w && q.endsWith('#' + v.dock) && x.live!.to > now && x.live!.to < Infinity).map(([, x]) => x.live!.to); p.live!.from = Math.max(now, ...prev);
    // mismas esperas que la demostración: barrera libre, el que sale ya dobló a la calle y patio despejado
    const atGate = Math.max(now + R.rInRoll.T, gate[w] + 1, mouth[w] + MARGIN, yard[w] - CONTROL, street[w] + R.rIn.T), roll = yard[w] <= atGate;
    const leave = Math.max(now, atGate - (roll ? R.rInRoll.T : R.rIn.T)), g = leave + (roll ? R.rInRoll.T : R.rIn.T);
    if (o.hidden && leave - now > FAR && !prev.length) { plans.set(k, parked(v)); continue; } // se registraron muchos sin mirar el mapa: no se arma una fila larga
    const enter = roll ? g : Math.max(g + CONTROL, yard[w]), atP = enter + (roll ? R.rEnterRoll.T : R.rEnter.T), docked = atP + R.rBack.T;
    if (leave > now) p.segs.push({ ph: 'fuera', t0: now, t1: leave });
    p.segs.push({ ph: 'llegando', t0: leave, t1: g, roll }); if (!roll) p.segs.push({ ph: 'porton', t0: g, t1: enter });
    p.segs.push({ ph: 'ingresando', t0: enter, t1: atP, roll }, { ph: 'atracando', t0: atP, t1: docked }, { ph: 'operando', t0: docked, t1: Infinity });
    yard[w] = docked; gate[w] = enter + (roll ? R.tGateRoll : R.tGate) + (geo[w].head ? 6 * K : 0); plans.set(k, p);
  }
  // un camión que el mapa todavía dibuja siempre tiene agenda (si no, se vería quieto en el muelle)
  for (const t of ds.trucks) if (!plans.has(t.id)) { const v = want.get(t.id); if (v) { const p = make(v, [], now); vanish(p); plans.set(t.id, p); } }
  return plans;
}

const c01 = (v: number) => Math.max(0, Math.min(1, v));
export interface LiveClock { /** segundos de la vuelta actual */ t: number; next: boolean; rest: number; /** sigue abierto entre vueltas: segundos desde que atracó */ hold?: number }
/** En qué va el montacargas del muelle. Mientras el camión sigue ahí, las vueltas se repiten con un descanso. */
export function liveClock(p: Plan, now: number): LiveClock | null {
  const L = p.live!, op = p.segs.find(s => s.ph === 'operando'); if (!op) return null; const t = now - op.t0, T = p.cyc!.T;
  if (t < 0) return { t: 1e6, next: true, rest: p.op === 'carga' ? c01((now - L.from - 4) / 10) : 1 };
  const end = L.last !== undefined && now >= L.last, u = end ? (L.cut !== undefined && now > L.cut ? L.cut - L.last! + (now - L.cut) * L.rate! : now - L.last!) : t % L.P; return { t: u, next: false, rest: c01((u - T) / PAUSE), ...(L.last === undefined || now < L.last ? { hold: t } : {}) };
}
/** ¿Es de este camión el montacargas del muelle? 0..1 (aparece suave si el muelle estaba vacío). */
export const liveCrew = (p: Plan, now: number) => (now < p.live!.from || now >= p.live!.to ? 0 : c01((now - p.live!.from) / 0.8));
