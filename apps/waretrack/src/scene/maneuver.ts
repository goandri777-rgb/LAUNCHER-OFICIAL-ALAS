/* Maniobras de vehículos (pedido del usuario, 9 dic 2026: "que un agente controle el movimiento, realista").
 * Un vehículo sigue una lista de pasos: avanzar o retroceder por una curva suave (Bézier tangente al rumbo de salida y al
 * de llegada, como lo haría un chofer), girar sobre su eje (autoelevador: radio de giro casi nulo), mover la horquilla o
 * esperar. Cada movimiento acelera y frena (smootherstep), y el rumbo sale de la tangente de la curva: el vehículo
 * siempre mira hacia donde va (o al revés, si va marcha atrás). Las marcas ("mark") dejan registrado el momento de un
 * evento (toma la carga, la deja) para que la escena muestre u oculte lo que corresponde. */

/** Pose en el plano: rumbo h con el frente hacia (sin h, cos h), como rotation.y de three. */
import { Track, drive, type P2, type Run } from './drive';

export interface Pose { x: number; z: number; h: number }
export type Step =
  | { k: 'move'; T: number; to: Pose; rev?: boolean; bend?: number }
  | { k: 'turn'; T: number; h: number }
  | { k: 'fork'; T: number; y: number }
  /** tramo de montacargas: una curva continua por una o más poses, frenando según la curva; y = altura a la que lleva la
   *  horquilla MIENTRAS se mueve (up 'fin': llega arriba justo al final; 'ini': arranca después de `lag` segundos) */
  | { k: 'leg'; to: Pose | Pose[]; rev?: boolean; v?: number; acc?: number; /** aceleración lateral en las curvas */ lat?: number; y?: number; up?: 'ini' | 'fin'; lag?: number; bend?: number }
  /** horquilla a velocidad real (T sale de la altura) */
  | { k: 'lift'; y: number }
  | { k: 'wait'; T: number }
  | { k: 'mark'; ev: string }
  /** seguir un recorrido (calle, curvas) sin frenar en cada punto: acelera al salir y frena al llegar (T se calcula) */
  | { k: 'path'; pts: { x: number; z: number }[]; v: number; acc?: number };
/** Velocidad de la horquilla (unidades de escena por segundo; ~0,55 m/s reales a escala). */
export const LIFT_V = 1.15;
const liftT = (dy: number) => (Math.abs(dy) < 0.005 ? 0 : 0.3 + Math.abs(dy) / LIFT_V);
export interface Frame extends Pose { fork: number; rev: boolean; moving: boolean }

const ease = (u: number) => u * u * u * (u * (u * 6 - 15) + 10); // smootherstep: arranca y frena sin tirones
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Sube y baja parejo, con arranque y llegada suaves (un cilindro hidráulico, no un resorte). */
const soft = (x: number) => { const u = Math.max(0, Math.min(1, x)), e = 0.18; const g = (v: number) => (v < e ? (v * v) / (2 * e) : v - e / 2); return u <= 1 - e ? g(u) / (1 - e) : 1 - g(1 - u) / (1 - e); };

interface Seg { t0: number; T: number; s: Step; p0: Pose; f0: number; c?: { path: Track; run: Run; rev: boolean; /** horquilla: desde, dura, llega a */ f?: [number, number, number] } }
export interface Plan { T: number; at: (t: number) => Frame; when: (ev: string) => number }
/** Curva de un tramo: Bézier tangente a cada pose, unidas y con la curvatura repartida (sin quiebres). */
function curveOf(p0: Pose, to: Pose[], rev: boolean, bend: number): Track {
  const sg = rev ? -1 : 1, pts: P2[] = [{ x: p0.x, z: p0.z }]; let a = p0;
  for (const b of to) { if (Math.hypot(b.x - a.x, b.z - a.z) < 0.15) continue; // tramo nulo
    const k = Math.hypot(b.x - a.x, b.z - a.z) * bend; const A = { x: a.x + sg * Math.sin(a.h) * k, z: a.z + sg * Math.cos(a.h) * k }, B = { x: b.x - sg * Math.sin(b.h) * k, z: b.z - sg * Math.cos(b.h) * k };
    for (let i = 1; i <= 40; i++) { const u = i / 40, m = 1 - u; pts.push({ x: m * m * m * a.x + 3 * m * m * u * A.x + 3 * m * u * u * B.x + u * u * u * b.x, z: m * m * m * a.z + 3 * m * m * u * A.z + 3 * m * u * u * B.z + u * u * u * b.z }); } a = b; }
  const o = rev ? Math.PI : 0; return new Track(pts, 0.9, { h0: p0.h + o, h1: a.h + o });
}
export function plan(start: Pose, fork0: number, steps: Step[]): Plan {
  const segs: Seg[] = []; const marks = new Map<string, number>();
  let t = 0, p = { ...start }, f = fork0;
  for (const s of steps) {
    if (s.k === 'mark') { marks.set(s.ev, t); continue; }
    if (s.k === 'path') {
      const path = new Track([{ x: p.x, z: p.z }, ...s.pts], 5), run = drive(path, { cap: () => s.v, acc: s.acc ?? 1.4, lat: 2 });
      segs.push({ t0: t, T: run.T, s, p0: { ...p }, f0: f, c: { path, run, rev: false } }); t += run.T;
      const e = path.getPointAt(1); p = { x: e.x, z: e.z, h: path.heading(1) }; continue;
    }
    if (s.k === 'leg') {
      const to = Array.isArray(s.to) ? s.to : [s.to], rev = !!s.rev, path = curveOf(p, to, rev, s.bend ?? 0.39), run = drive(path, { cap: () => s.v ?? 3, acc: s.acc ?? 1.9, lat: s.lat ?? 1.9, soft: 0.5 });
      const y = s.y ?? f, tl = liftT(y - f), lag = s.up === 'fin' ? Math.max(0, run.T - tl) : s.lag ?? 0, T = Math.max(run.T, lag + tl);
      segs.push({ t0: t, T, s, p0: { ...p }, f0: f, c: { path, run, rev, f: [lag, tl, y] } }); t += T; { const e = path.getPointAt(1); p = { x: e.x, z: e.z, h: to[to.length - 1].h }; } f = y; continue;
    }
    if (s.k === 'lift') { const T = liftT(s.y - f); if (T) { segs.push({ t0: t, T, s: { k: 'fork', T, y: s.y }, p0: { ...p }, f0: f }); t += T; f = s.y; } continue;
    }
    segs.push({ t0: t, T: s.T, s, p0: { ...p }, f0: f }); t += s.T;
    if (s.k === 'move') p = { ...s.to }; else if (s.k === 'turn') p = { ...p, h: s.h }; else if (s.k === 'fork') f = s.y;
  }
  const end: Frame = { ...p, fork: f, rev: false, moving: false };
  const at = (tt: number): Frame => {
    const g = segs.find(x => tt >= x.t0 && tt < x.t0 + x.T); if (!g) return tt <= 0 && segs[0] ? { ...segs[0].p0, fork: segs[0].f0, rev: false, moving: false } : end;
    const u = ease((tt - g.t0) / g.T), s = g.s, p0 = g.p0;
    if (g.c) { const { path, run, rev, f: F } = g.c, x = tt - g.t0, d = run.at(x).s / path.len, q = path.getPointAt(d);
      return { x: q.x, z: q.z, h: path.heading(d) + (rev ? Math.PI : 0), fork: F && F[1] ? g.f0 + (F[2] - g.f0) * soft((x - F[0]) / F[1]) : g.f0, rev, moving: x < run.T }; }
    if (s.k === 'move') {
      const sg = s.rev ? -1 : 1, q = s.to; const dist = Math.hypot(q.x - p0.x, q.z - p0.z); const k = dist * (s.bend ?? 0.42);
      const a = { x: p0.x + sg * Math.sin(p0.h) * k, z: p0.z + sg * Math.cos(p0.h) * k }, b = { x: q.x - sg * Math.sin(q.h) * k, z: q.z - sg * Math.cos(q.h) * k };
      const m = 1 - u; const x = m * m * m * p0.x + 3 * m * m * u * a.x + 3 * m * u * u * b.x + u * u * u * q.x, z = m * m * m * p0.z + 3 * m * m * u * a.z + 3 * m * u * u * b.z + u * u * u * q.z;
      const dx = 3 * m * m * (a.x - p0.x) + 6 * m * u * (b.x - a.x) + 3 * u * u * (q.x - b.x), dz = 3 * m * m * (a.z - p0.z) + 6 * m * u * (b.z - a.z) + 3 * u * u * (q.z - b.z);
      const h = Math.hypot(dx, dz) > 1e-6 ? Math.atan2(sg * dx, sg * dz) : p0.h;
      return { x, z, h, fork: g.f0, rev: !!s.rev, moving: true };
    }
    if (s.k === 'turn') return { ...p0, h: p0.h + wrap(s.h - p0.h) * u, fork: g.f0, rev: false, moving: true };
    if (s.k === 'fork') return { ...p0, fork: g.f0 + (s.y - g.f0) * soft((tt - g.t0) / g.T), rev: false, moving: false };
    return { ...p0, fork: g.f0, rev: false, moving: false };
  };
  return { T: t, at, when: ev => marks.get(ev) ?? Infinity };
}
