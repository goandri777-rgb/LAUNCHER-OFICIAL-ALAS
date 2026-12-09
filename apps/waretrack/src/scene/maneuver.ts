/* Maniobras de vehículos (pedido del usuario, 9 dic 2026: "que un agente controle el movimiento, realista").
 * Un vehículo sigue una lista de pasos: avanzar o retroceder por una curva suave (Bézier tangente al rumbo de salida y al
 * de llegada, como lo haría un chofer), girar sobre su eje (autoelevador: radio de giro casi nulo), mover la horquilla o
 * esperar. Cada movimiento acelera y frena (smootherstep), y el rumbo sale de la tangente de la curva: el vehículo
 * siempre mira hacia donde va (o al revés, si va marcha atrás). Las marcas ("mark") dejan registrado el momento de un
 * evento (toma la carga, la deja) para que la escena muestre u oculte lo que corresponde. */

/** Pose en el plano: rumbo h con el frente hacia (sin h, cos h), como rotation.y de three. */
export interface Pose { x: number; z: number; h: number }
export type Step =
  | { k: 'move'; T: number; to: Pose; rev?: boolean; bend?: number }
  | { k: 'turn'; T: number; h: number }
  | { k: 'fork'; T: number; y: number }
  | { k: 'wait'; T: number }
  | { k: 'mark'; ev: string };
export interface Frame extends Pose { fork: number; rev: boolean; moving: boolean }

const ease = (u: number) => u * u * u * (u * (u * 6 - 15) + 10); // smootherstep: arranca y frena sin tirones
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Seg { t0: number; T: number; s: Step; p0: Pose; f0: number }
export interface Plan { T: number; at: (t: number) => Frame; when: (ev: string) => number }

export function plan(start: Pose, fork0: number, steps: Step[]): Plan {
  const segs: Seg[] = []; const marks = new Map<string, number>();
  let t = 0, p = { ...start }, f = fork0;
  for (const s of steps) {
    if (s.k === 'mark') { marks.set(s.ev, t); continue; }
    segs.push({ t0: t, T: s.T, s, p0: { ...p }, f0: f }); t += s.T;
    if (s.k === 'move') p = { ...s.to }; else if (s.k === 'turn') p = { ...p, h: s.h }; else if (s.k === 'fork') f = s.y;
  }
  const end: Frame = { ...p, fork: f, rev: false, moving: false };
  const at = (tt: number): Frame => {
    const g = segs.find(x => tt >= x.t0 && tt < x.t0 + x.T); if (!g) return tt <= 0 && segs[0] ? { ...segs[0].p0, fork: segs[0].f0, rev: false, moving: false } : end;
    const u = ease((tt - g.t0) / g.T), s = g.s, p0 = g.p0;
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
