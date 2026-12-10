/* Maniobras de vehículos (pedido del usuario, 9 dic 2026: "que un agente controle el movimiento, realista").
 * Un vehículo sigue una lista de pasos: avanzar o retroceder por una curva suave (Bézier tangente al rumbo de salida y al
 * de llegada, como lo haría un chofer), girar sobre su eje (autoelevador: radio de giro casi nulo), mover la horquilla o
 * esperar. Cada movimiento acelera y frena (smootherstep), y el rumbo sale de la tangente de la curva: el vehículo
 * siempre mira hacia donde va (o al revés, si va marcha atrás). Las marcas ("mark") dejan registrado el momento de un
 * evento (toma la carga, la deja) para que la escena muestre u oculte lo que corresponde. */

/** Pose en el plano: rumbo h con el frente hacia (sin h, cos h), como rotation.y de three. */
import * as THREE from 'three';

export interface Pose { x: number; z: number; h: number }
export type Step =
  | { k: 'move'; T: number; to: Pose; rev?: boolean; bend?: number }
  | { k: 'turn'; T: number; h: number }
  | { k: 'fork'; T: number; y: number }
  | { k: 'wait'; T: number }
  | { k: 'mark'; ev: string }
  /** seguir un recorrido (calle, curvas) sin frenar en cada punto: acelera al salir y frena al llegar (T se calcula) */
  | { k: 'path'; pts: { x: number; z: number }[]; v: number; acc?: number };
export interface Frame extends Pose { fork: number; rev: boolean; moving: boolean }

const ease = (u: number) => u * u * u * (u * (u * 6 - 15) + 10); // smootherstep: arranca y frena sin tirones
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Seg { t0: number; T: number; s: Step; p0: Pose; f0: number; c?: { curve: THREE.CatmullRomCurve3; L: number; v: number; a: number } }
/** distancia recorrida a los t segundos de un tramo L con aceleración a y velocidad tope v (perfil trapecial) */
function trap(L: number, v: number, a: number) {
  const ta = v / a, da = (v * v) / (2 * a);
  if (2 * da >= L) { const tp = Math.sqrt(L / a); return { T: 2 * tp, s: (t: number) => (t < tp ? 0.5 * a * t * t : L - 0.5 * a * (2 * tp - t) ** 2) }; }
  const tc = (L - 2 * da) / v, T = 2 * ta + tc;
  return { T, s: (t: number) => (t < ta ? 0.5 * a * t * t : t < ta + tc ? da + v * (t - ta) : L - 0.5 * a * (T - t) ** 2) };
}
export interface Plan { T: number; at: (t: number) => Frame; when: (ev: string) => number }
/** Rectas largas partidas en tramos de ≤12 (alineados con sus vecinos): con un tramo de cientos de metros la curva mide
 *  mal el largo y el camión avanza a tirones (pedido del usuario, 10 dic 2026: "frenan cada rato"). */
function split(ps: { x: number; z: number }[]) {
  const dir = (a: { x: number; z: number }, b: { x: number; z: number }) => { const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.x - a.x) / l, z: (b.z - a.z) / l }; };
  const dot = (u: { x: number; z: number }, v: { x: number; z: number }) => u.x * v.x + u.z * v.z;
  const out: { x: number; z: number }[] = [];
  ps.forEach((q, i) => {
    if (i === 0) { out.push(q); return; } const p = ps[i - 1], L = Math.hypot(q.x - p.x, q.z - p.z), d = dir(p, q);
    if (L > 24 && (i < 2 || dot(dir(ps[i - 2], p), d) > 0.98) && (i + 1 >= ps.length || dot(dir(q, ps[i + 1]), d) > 0.98)) {
      const n = Math.ceil(L / 12); for (let k = 1; k < n; k++) out.push({ x: p.x + (q.x - p.x) * k / n, z: p.z + (q.z - p.z) * k / n }); }
    out.push(q);
  });
  return out;
}

export function plan(start: Pose, fork0: number, steps: Step[]): Plan {
  const segs: Seg[] = []; const marks = new Map<string, number>();
  let t = 0, p = { ...start }, f = fork0;
  for (const s of steps) {
    if (s.k === 'mark') { marks.set(s.ev, t); continue; }
    if (s.k === 'path') {
      const curve = new THREE.CatmullRomCurve3(split([{ x: p.x, z: p.z }, ...s.pts].filter((q, i, a) => i === 0 || Math.hypot(q.x - a[i - 1].x, q.z - a[i - 1].z) > 0.3)).map(q => new THREE.Vector3(q.x, 0, q.z)), false, 'centripetal', 0.5);
      curve.arcLengthDivisions = Math.max(200, Math.ceil(curve.getLength() / 0.2), (curve.points.length - 1) * 48); curve.updateArcLengths();
      const L = curve.getLength(), a = s.acc ?? 1.4, T = trap(L, s.v, a).T;
      segs.push({ t0: t, T, s, p0: { ...p }, f0: f, c: { curve, L, v: s.v, a } }); t += T;
      const e = curve.getPointAt(1), tg = curve.getTangentAt(1); p = { x: e.x, z: e.z, h: Math.atan2(tg.x, tg.z) }; continue;
    }
    segs.push({ t0: t, T: s.T, s, p0: { ...p }, f0: f }); t += s.T;
    if (s.k === 'move') p = { ...s.to }; else if (s.k === 'turn') p = { ...p, h: s.h }; else if (s.k === 'fork') f = s.y;
  }
  const end: Frame = { ...p, fork: f, rev: false, moving: false };
  const at = (tt: number): Frame => {
    const g = segs.find(x => tt >= x.t0 && tt < x.t0 + x.T); if (!g) return tt <= 0 && segs[0] ? { ...segs[0].p0, fork: segs[0].f0, rev: false, moving: false } : end;
    const u = ease((tt - g.t0) / g.T), s = g.s, p0 = g.p0;
    if (g.c) { const { curve, L, v, a } = g.c; const d = trap(L, v, a).s(tt - g.t0) / L, q = curve.getPointAt(Math.min(1, Math.max(0, d))), tg = curve.getTangentAt(Math.min(1, Math.max(0, d)));
      return { x: q.x, z: q.z, h: Math.atan2(tg.x, tg.z), fork: g.f0, rev: false, moving: true }; }
    if (s.k === 'move') {
      const sg = s.rev ? -1 : 1, q = s.to; const dist = Math.hypot(q.x - p0.x, q.z - p0.z); const k = dist * (s.bend ?? 0.42);
      const a = { x: p0.x + sg * Math.sin(p0.h) * k, z: p0.z + sg * Math.cos(p0.h) * k }, b = { x: q.x - sg * Math.sin(q.h) * k, z: q.z - sg * Math.cos(q.h) * k };
      const m = 1 - u; const x = m * m * m * p0.x + 3 * m * m * u * a.x + 3 * m * u * u * b.x + u * u * u * q.x, z = m * m * m * p0.z + 3 * m * m * u * a.z + 3 * m * u * u * b.z + u * u * u * q.z;
      const dx = 3 * m * m * (a.x - p0.x) + 6 * m * u * (b.x - a.x) + 3 * u * u * (q.x - b.x), dz = 3 * m * m * (a.z - p0.z) + 6 * m * u * (b.z - a.z) + 3 * u * u * (q.z - b.z);
      const h = Math.hypot(dx, dz) > 1e-6 ? Math.atan2(sg * dx, sg * dz) : p0.h;
      return { x, z, h, fork: g.f0, rev: !!s.rev, moving: true };
    }
    if (s.k === 'turn') return { ...p0, h: p0.h + wrap(s.h - p0.h) * u, fork: g.f0, rev: false, moving: true };
    if (s.k === 'fork') return { ...p0, fork: g.f0 + (s.y - g.f0) * u, rev: false, moving: false };
    return { ...p0, fork: g.f0, rev: false, moving: false };
  };
  return { T: t, at, when: ev => marks.get(ev) ?? Infinity };
}
