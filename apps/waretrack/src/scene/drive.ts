/* Física de manejo (23 dic 2026, pedido del usuario: "calculá cómo se moverían los camiones y montacargas, que se vea real").
 * Cálculo puro, sin dibujo. Tres piezas:
 *  - Track: recorrido con curvatura continua. Un vehículo no cambia el ángulo de las ruedas de golpe: cada curva entra y
 *    sale de a poco (promedio móvil sobre el largo del recorrido, equivalente a una clotoide).
 *  - drive(): cuánto tarda y a qué velocidad pasa por cada punto. Frena ANTES de la curva según su radio (aceleración
 *    lateral limitada) y arranca y para en forma progresiva (sin tirones).
 *  - dubins(): el camino más corto entre dos poses respetando el radio mínimo de giro. */
import * as THREE from 'three';

export interface P2 { x: number; z: number }
export interface PoseH extends P2 { h: number }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Remuestrea una poligonal cada ~ds (extremos exactos). */
function resample(p: P2[], ds: number): P2[] {
  const acc = [0]; for (let i = 1; i < p.length; i++) acc.push(acc[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
  const L = acc[acc.length - 1], n = Math.max(2, Math.round(L / ds)); const out: P2[] = []; let j = 0;
  for (let i = 0; i <= n; i++) { const s = (L * i) / n; while (j < p.length - 2 && acc[j + 1] < s) j++; const d = acc[j + 1] - acc[j] || 1, u = clamp((s - acc[j]) / d, 0, 1);
    out.push({ x: p[j].x + (p[j + 1].x - p[j].x) * u, z: p[j].z + (p[j + 1].z - p[j].z) * u }); }
  return out;
}
/** Promedio móvil de ±w metros; en las puntas la ventana se achica, así el recorrido empieza y termina donde debe. */
function soften(p: P2[], ds: number, w: number): P2[] {
  const n = p.length, X = new Float64Array(n + 1), Z = new Float64Array(n + 1); for (let i = 0; i < n; i++) { X[i + 1] = X[i] + p[i].x; Z[i + 1] = Z[i] + p[i].z; }
  const W = Math.round(w / ds); return p.map((_, i) => { const k = Math.min(W, i, n - 1 - i), a = i - k, b = i + k + 1, m = b - a; return { x: (X[b] - X[a]) / m, z: (Z[b] - Z[a]) / m }; });
}

/** Recorrido muestreado, parametrizado por distancia. Reemplaza a la Catmull-Rom (que dejaba quiebres en las uniones). */
export class Track extends THREE.Curve<THREE.Vector3> {
  readonly len: number; private xs: Float64Array; private zs: Float64Array; private hs: Float64Array; private ks: Float64Array; private n: number;
  /** soft: metros en los que se reparte cada cambio de curvatura · ends: rumbo exacto en las puntas */
  constructor(pts: P2[], soft: number, ends?: { h0?: number; h1?: number }, /** paso del muestreo: más grueso = más rápido, para tantear */ step = 0.25) {
    super(); const ds = Math.min(step, Math.max(0.04, soft / (step > 0.25 ? 6 : 12))); let q = resample(pts, ds); q = soften(soften(q, ds, soft * 0.6), ds, soft * 0.4); q = resample(q, ds);
    const n = (this.n = q.length - 1); let L = 0; for (let i = 1; i <= n; i++) L += Math.hypot(q[i].x - q[i - 1].x, q[i].z - q[i - 1].z); this.len = L;
    this.xs = Float64Array.from(q, p => p.x); this.zs = Float64Array.from(q, p => p.z); const hs = (this.hs = new Float64Array(n + 1)), ks = (this.ks = new Float64Array(n + 1));
    const near = (a: number, r: number) => r + Math.atan2(Math.sin(a - r), Math.cos(a - r));
    for (let i = 0; i <= n; i++) { const a = q[Math.max(0, i - 1)], b = q[Math.min(n, i + 1)], h = Math.atan2(b.x - a.x, b.z - a.z); hs[i] = i ? near(h, hs[i - 1]) : h; }
    if (ends?.h0 !== undefined) hs[0] = near(ends.h0, hs[1]); if (ends?.h1 !== undefined) hs[n] = near(ends.h1, hs[n - 1]);
    const e = L / n; for (let i = 0; i <= n; i++) { const a = Math.max(0, i - 1), b = Math.min(n, i + 1); ks[i] = (hs[b] - hs[a]) / ((b - a) * e); }
  }
  private lerp(a: Float64Array, u: number) { const x = clamp(u, 0, 1) * this.n, i = Math.min(this.n - 1, Math.floor(x)); return a[i] + (a[i + 1] - a[i]) * (x - i); }
  heading(u: number) { return this.lerp(this.hs, u); }
  /** curvatura (1/radio) a la distancia s */
  curv(s: number) { return this.lerp(this.ks, s / this.len); }
  getPoint(u: number, o = new THREE.Vector3()) { return o.set(this.lerp(this.xs, u), 0, this.lerp(this.zs, u)); }
  getTangent(u: number, o = new THREE.Vector3()) { const h = this.heading(u); return o.set(Math.sin(h), 0, Math.cos(h)); }
  getPointAt(u: number, o?: THREE.Vector3) { return this.getPoint(u, o); }
  getTangentAt(u: number, o?: THREE.Vector3) { return this.getTangent(u, o); }
  getLength() { return this.len; }
}

/** Avance en el tiempo: distancia y velocidad a los t segundos. */
export interface Run { T: number; len: number; at: (t: number) => { s: number; v: number } }
export interface DriveOpts { from?: number; to?: number; v0?: number; v1?: number; /** velocidad máxima en cada punto (distancia sobre el recorrido) */ cap: (s: number) => number; /** aceleración y frenado */ acc?: number; brake?: number; /** aceleración lateral cómoda: fija la velocidad en las curvas */ lat?: number; /** segundos en que se reparte cada cambio de aceleración */ soft?: number }
export function drive(path: Track, o: DriveOpts): Run {
  const a0 = o.from ?? 0, L = Math.max(1e-3, (o.to ?? path.len) - a0), acc = o.acc ?? 1.4, brk = o.brake ?? acc, lat = o.lat ?? 2, tw = o.soft ?? 0.8;
  const n = Math.max(8, Math.ceil(L / 0.2)), ds = L / n, v = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) v[i] = Math.max(0.12, Math.min(o.cap(a0 + i * ds), Math.sqrt(lat / Math.max(1e-4, Math.abs(path.curv(a0 + i * ds))))));
  v[0] = Math.min(v[0], o.v0 ?? 0); v[n] = Math.min(v[n], o.v1 ?? 0);
  for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * acc * ds));
  for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brk * ds));
  const tt = new Float64Array(n + 1); for (let i = 1; i <= n; i++) tt[i] = tt[i - 1] + (2 * ds) / Math.max(1e-4, v[i] + v[i - 1]);
  // velocidad en función del tiempo, repartida en una ventana tw: la aceleración crece y baja de a poco
  const dt = 0.05, T0 = tt[n], w = Math.max(1, Math.round(tw / dt / 2)), m = Math.ceil(T0 / dt) + 2 * w; const raw = new Float64Array(m + 2 * w + 2); let j = 0;
  for (let i = 0; i < raw.length; i++) { const t = (i - 2 * w) * dt; if (t <= 0) raw[i] = v[0]; else if (t >= T0) raw[i] = v[n]; else { while (j < n - 1 && tt[j + 1] < t) j++; raw[i] = v[j] + ((v[j + 1] - v[j]) * (t - tt[j])) / Math.max(1e-6, tt[j + 1] - tt[j]); } }
  const vs = new Float64Array(m + 1), ss = new Float64Array(m + 1); let sum = 0; for (let i = 0; i <= 2 * w; i++) sum += raw[i];
  for (let i = 0; i <= m; i++) { vs[i] = sum / (2 * w + 1); sum += (raw[i + 2 * w + 1] ?? v[n]) - raw[i]; }
  for (let i = 1; i <= m; i++) ss[i] = ss[i - 1] + ((vs[i] + vs[i - 1]) / 2) * dt;
  const k = L / ss[m]; const T = m * dt;
  return { T, len: L, at: t => { if (t <= 0) return { s: 0, v: vs[0] }; if (t >= T) return { s: L, v: vs[m] }; const x = t / dt, i = Math.min(m - 1, Math.floor(x)), u = x - i;
    return { s: Math.min(L, k * (ss[i] + (vs[i] * u + ((vs[i + 1] - vs[i]) * u * u) / 2) * dt)), v: vs[i] + (vs[i + 1] - vs[i]) * u }; } };
}
/** Un tramo de otro avance, contado desde cero. */
export const slice = (r: Run, t0: number, t1 = r.T): Run => { const s0 = r.at(t0).s; return { T: t1 - t0, len: r.at(t1).s - s0, at: t => { const q = r.at(t0 + clamp(t, 0, t1 - t0)); return { s: q.s - s0, v: q.v }; } }; };
/** Uno detrás del otro. */
export const join = (a: Run, b: Run): Run => ({ T: a.T + b.T, len: a.len + b.len, at: t => { if (t < a.T) return a.at(t); const q = b.at(t - a.T); return { s: a.len + q.s, v: q.v }; } });
/** Espera quieto antes de arrancar (cambio de marcha). */
export const hold = (r: Run, wait: number): Run => ({ T: r.T + wait, len: r.len, at: t => (t < wait ? { s: 0, v: 0 } : r.at(t - wait)) });

/** Caminos de Dubins (avanzando, radio R): todas las combinaciones posibles, del más corto al más largo. */
export function dubins(a: PoseH, b: PoseH, R: number, step = 0.5): { len: number; pts: () => P2[] }[] {
  const M = (x: number) => { const y = x % (2 * Math.PI); return y < 0 ? y + 2 * Math.PI : y; };
  const dx = b.x - a.x, dy = b.z - a.z, D = Math.hypot(dx, dy) / R, ta = Math.PI / 2 - a.h, tb = Math.PI / 2 - b.h, th = Math.atan2(dy, dx), al = M(ta - th), be = M(tb - th);
  const sa = Math.sin(al), sb = Math.sin(be), ca = Math.cos(al), cb = Math.cos(be), c = Math.cos(al - be); const W: [string, number, number, number][] = [];
  { const p = 2 + D * D - 2 * c + 2 * D * (sa - sb); if (p >= 0) { const t = Math.atan2(cb - ca, D + sa - sb); W.push(['LSL', M(t - al), Math.sqrt(p), M(be - t)]); } }
  { const p = 2 + D * D - 2 * c + 2 * D * (sb - sa); if (p >= 0) { const t = Math.atan2(ca - cb, D - sa + sb); W.push(['RSR', M(al - t), Math.sqrt(p), M(t - be)]); } }
  { const p = -2 + D * D + 2 * c + 2 * D * (sa + sb); if (p >= 0) { const q = Math.sqrt(p), t = Math.atan2(-ca - cb, D + sa + sb) - Math.atan2(-2, q); W.push(['LSR', M(t - al), q, M(t - M(be))]); } }
  { const p = D * D - 2 + 2 * c - 2 * D * (sa + sb); if (p >= 0) { const q = Math.sqrt(p), t = Math.atan2(ca + cb, D - sa - sb) - Math.atan2(2, q); W.push(['RSL', M(al - t), q, M(be - t)]); } }
  return W.map(([w, t, p, q]) => ({ len: (t + p + q) * R, pts: () => { let x = a.x, z = a.z, o = ta; const pts: P2[] = [{ x, z }];
    [t, p, q].forEach((l, i) => { const k = w[i], n = Math.max(1, Math.ceil((l * R) / step)), d = l / n; for (let j = 0; j < n; j++) {
      if (k === 'S') { x += Math.cos(o) * d * R; z += Math.sin(o) * d * R; } else { const s = k === 'L' ? 1 : -1; x += s * R * (Math.sin(o + s * d) - Math.sin(o)); z -= s * R * (Math.cos(o + s * d) - Math.cos(o)); o += s * d; } if (l > 1e-6) pts.push({ x, z }); } });
    return pts; } })).sort((p, q) => p.len - q.len);
}
