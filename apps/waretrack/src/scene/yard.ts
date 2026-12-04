/* Geometría del patio y física simple de manejo de los camiones (solo se usa en la simulación DEMO).
 *
 * Cómo se mueve un camión de verdad y cómo lo representamos:
 *  - El punto que sigue el recorrido es el EJE TRASERO (pivote real de un camión al girar): así la trompa abre
 *    la curva y la cola acompaña por dentro, sin "patinar" de costado.
 *  - La velocidad es física: acelera, va a velocidad de crucero y frena hasta detenerse (perfil trapezoidal).
 *    En la calle va más rápido, en la curva y el patio más despacio, y marcha atrás muy despacio.
 *  - La duración de cada tramo sale del largo del recorrido, no de un número fijo: todos los camiones
 *    se mueven a la misma velocidad, vayan al muelle 1 o al 6.
 * Coordenadas: las del depósito (origen = centro del edificio). La calle queda frente al portón. */
import * as THREE from 'three';
import type { Dataset, PlanSite, SitePlan, Warehouse } from '../domain/types';
import { dockX } from './layout';

export const ROAD_Z = 62; export const LANE = 2.6;
/** Escala de maqueta: vehículos y pallets del exterior un poco más grandes que el edificio (estilo diorama). */
export const TOY = 1.2;
export const gateX = (W: Warehouse) => W.layout.yard.w / 2 - 9;
/** Frente del patio (línea del cerco y del portón). */
export const yardFront = (W: Warehouse) => W.layout.building.d / 2 + W.layout.yard.d;
/** Centro de la calle en coordenadas del depósito (los depósitos se ubican con el portón a 8,5 de la calle). */
export const roadZ = (W: Warehouse) => yardFront(W) + 8.5;

/* ───────── Plano del predio (Configuración → Plano) ─────────
 * La calle principal corre en x a la altura ROAD_Z. Cada depósito se apoya arriba (z menor) o abajo (z mayor) de
 * ella, siempre con el portón hacia la calle: abajo es el mismo predio girado 180°. Todo lo del depósito (edificio,
 * patio, camiones en muelle) se calcula en sus coordenadas locales, donde la calle queda en +z. */
/** Los camiones terminan de aparecer / empiezan a desaparecer a esta distancia del extremo de la calle. */
export const END_IN = 8;
/** Terreno del predio a cada lado del edificio (estacionamiento, tanque, playa de camiones). */
export const SITE_PAD = 22;
/** Fondo del terreno detrás del edificio. */
export const SITE_BACK = 14;
/** Calle transversal: ancho de la calzada. */
export const CROSS_W = 9;

/** Ubicación estándar: los depósitos uno al lado del otro arriba de la calle, con una calle transversal entre ellos. */
export function defaultPlan(ds: Pick<Dataset, 'warehouses'>): SitePlan {
  const sites: Record<string, PlanSite> = {};
  ds.warehouses.forEach((w, i) => { const b = w.layout.building; sites[w.id] = { x: i === 0 ? -(b.w / 2 + 25) : b.w / 2 + 25 + (i - 1) * (b.w + 60), side: 'arriba', tower: w.id === 'CEN' ? 'izq' : null }; });
  return { road: { from: -280, to: 280 }, cross: [{ id: 'c1', x: 0, up: 175, down: 0 }], sites };
}
/** Plano vigente (el guardado o el estándar; un depósito sin ubicación guardada toma la estándar). */
export function planOf(ds: Pick<Dataset, 'warehouses' | 'plan'>): SitePlan {
  const def = defaultPlan(ds); const p = ds.plan; if (!p) return def;
  return { road: p.road, cross: p.cross, sites: Object.fromEntries(ds.warehouses.map(w => [w.id, p.sites[w.id] ?? def.sites[w.id]])) };
}
export type Side = 1 | -1;
export interface SiteGeo {
  /** centro del edificio en el mundo */ x: number; z: number;
  /** -1 = arriba de la calle (z menor), 1 = abajo */ n: Side; /** giro del predio */ rot: number;
  /** x (mundo) del portón */ gate: number;
  /** extremo de la calle por donde entran y salen sus camiones: x en el mundo y en coordenadas locales */ end: number; endL: number;
  tower: PlanSite['tower'];
}
/** Geometría de cada depósito según el plano. Extremo de calle de cada uno: el del portón más a la izquierda usa el
 *  extremo izquierdo y el del portón más a la derecha, el derecho (así los camiones de un depósito nunca pasan frente
 *  al portón del otro ni comparten carril de llegada). Con 3 o más, los del medio usan el más cercano. */
export function siteGeo(ds: Pick<Dataset, 'warehouses' | 'plan'>, plan = planOf(ds)): Record<string, SiteGeo> {
  const out: Record<string, SiteGeo> = {}; const a = plan.road.from + END_IN, b = plan.road.to - END_IN;
  const gateOf = (W: Warehouse) => plan.sites[W.id].x - (plan.sites[W.id].side === 'abajo' ? 1 : -1) * gateX(W);
  const order = [...ds.warehouses].sort((p, q) => gateOf(p) - gateOf(q)); const first = order.length > 1 ? order[0].id : null, last = order.length > 1 ? order[order.length - 1].id : null;
  for (const W of ds.warehouses) {
    const s = plan.sites[W.id]; const n: Side = s.side === 'abajo' ? 1 : -1;
    const gate = s.x - n * gateX(W); const end = W.id === first ? a : W.id === last ? b : Math.abs(gate - a) <= Math.abs(gate - b) ? a : b;
    out[W.id] = { x: s.x, z: ROAD_Z + n * roadZ(W), n, rot: n < 0 ? 0 : Math.PI, gate, end, endL: n < 0 ? end - s.x : s.x - end, tower: s.tower };
  }
  return out;
}
/** Centro de cada depósito en el mundo [x, z]. */
export function sitePositions(ds: Pick<Dataset, 'warehouses' | 'plan'>): Record<string, [number, number]> {
  const g = siteGeo(ds); return Object.fromEntries(Object.entries(g).map(([k, v]) => [k, [v.x, v.z]]));
}
/** Coordenadas locales de un depósito → mundo (y al revés). h = rumbo. */
export function toWorld<T extends { x: number; z: number; h: number }>(g: SiteGeo, p: T): T {
  return g.n < 0 ? { ...p, x: g.x + p.x, z: g.z + p.z } : { ...p, x: g.x - p.x, z: g.z - p.z, h: p.h + Math.PI };
}
export function toLocal<T extends { x: number; z: number; h: number }>(g: SiteGeo, p: T): T {
  return g.n < 0 ? { ...p, x: p.x - g.x, z: p.z - g.z } : { ...p, x: g.x - p.x, z: g.z - p.z, h: p.h - Math.PI };
}
/** Rectángulo que ocupa lo construido del predio en el mundo (edificio, estacionamientos, tanque; hasta la vereda de la calle).
 *  Es lo que no se puede pisar: el terreno de fondo (SITE_PAD) puede tocarse con el de al lado o con una vereda. */
export const SITE_KEEP = 18;
export function siteBox(W: Warehouse, g: SiteGeo) {
  const b = W.layout.building; const hw = b.w / 2 + SITE_KEEP; const back = b.d / 2 + SITE_BACK, front = roadZ(W) - 5.3;
  const z0 = g.n < 0 ? g.z - back : g.z - front, z1 = g.n < 0 ? g.z + front : g.z + back;
  return { x0: g.x - hw, x1: g.x + hw, z0, z1 };
}

/** Medidas del camión desde la cola: eje trasero (pivote) y frente del paragolpes, ya a escala de maqueta. */
export const AXLE = 2.15 * TOY, FRONT = 9.3 * TOY;
/** Velocidades en unidades de escena por segundo y aceleración (la misma para frenar). */
export const SPEED = { road: 11, turn: 3.0, yard: 3.2, reverse: 1.25, acc: 2.0 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/* ───────── Perfil de velocidad ───────── */
export interface Prof { T: number; len: number; s: (t: number) => number; v: (t: number) => number }
/** Recorre `len` saliendo a v0, con tope vm, y llegando a v1 (acelera / crucero / frena). */
export function prof(len: number, v0: number, vm: number, v1: number, a = SPEED.acc): Prof {
  len = Math.max(len, 1e-3);
  const vp = Math.min(vm, Math.sqrt(Math.max(0, (2 * a * len + v0 * v0 + v1 * v1) / 2)));
  if (vp < Math.max(v0, v1) - 1e-6) { // tramo corto: la velocidad pasa de v0 a v1 en forma pareja
    const T = (2 * len) / Math.max(1e-3, v0 + v1), acc = (v1 - v0) / T;
    return { T, len, s: t => { const x = clamp(t, 0, T); return v0 * x + (acc * x * x) / 2; }, v: t => v0 + acc * clamp(t, 0, T) };
  }
  const t1 = (vp - v0) / a, d1 = (vp * vp - v0 * v0) / (2 * a), t3 = (vp - v1) / a, d3 = (vp * vp - v1 * v1) / (2 * a);
  const d2 = Math.max(0, len - d1 - d3), t2 = d2 / vp, T = t1 + t2 + t3;
  return {
    T, len,
    s: t => { if (t <= 0) return 0; if (t >= T) return len; if (t < t1) return v0 * t + (a * t * t) / 2; if (t < t1 + t2) return d1 + vp * (t - t1); const u = t - t1 - t2; return Math.min(len, d1 + d2 + vp * u - (a * u * u) / 2); },
    v: t => (t <= 0 ? v0 : t >= T ? v1 : t < t1 ? v0 + a * t : t < t1 + t2 ? vp : vp - a * (t - t1 - t2)),
  };
}
/** Varios tramos seguidos (p. ej. calle rápida + curva lenta). */
export interface Run { T: number; len: number; parts: { p: Prof; s0: number; t0: number }[] }
export function chain(...ps: Prof[]): Run {
  let s0 = 0, t0 = 0; const parts = ps.map(p => { const r = { p, s0, t0 }; s0 += p.len; t0 += p.T; return r; });
  return { T: t0, len: s0, parts };
}
export function runAt(r: Run, t: number) {
  const last = r.parts[r.parts.length - 1];
  for (const x of r.parts) if (t < x.t0 + x.p.T || x === last) { const u = t - x.t0; return { s: x.s0 + x.p.s(u), v: x.p.v(u) }; }
  return { s: r.len, v: 0 };
}
/** Primer instante en que el recorrido alcanza la distancia s (búsqueda binaria). */
export function timeAt(r: Run, s: number) { let a = 0, b = r.T; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (runAt(r, m).s < s) a = m; else b = m; } return b; }

/* ───────── Recorridos de cada muelle ───────── */
export interface Path { c: THREE.Curve<THREE.Vector3>; len: number }
const mk = (c: THREE.Curve<THREE.Vector3>): Path => ({ c, len: c.getLength() });
export interface DockRoute {
  arrive: Path; back: Path; depart: Path;
  /** distancia (sobre `arrive`) donde el frente queda ante la barrera del portón */ sGate: number;
  /** llegada: calle + curva hasta la barrera */ rIn: Run;
  /** de la barrera al punto de maniobra */ rEnter: Run;
  /** marcha atrás hasta el muelle */ rBack: Run;
  /** salida: patio + calle */ rOut: Run;
  /** segundos de la salida en que la cola ya dejó el patio (el patio queda libre) */ tClear: number;
  /** segundos de la salida en que el camión entero ya dejó la boca del portón (ya va por la calle) */ tMouth: number;
  /** segundos del ingreso en que la cola ya pasó la barrera (la barrera queda libre) */ tGate: number;
  /** distancia (sobre `arrive`/`depart`) a la que el camión termina de entrar / empieza a salir del mapa */ fade: number;
}
const V = (x: number, z: number) => new THREE.Vector3(x, 0, z);
/** Primer punto del recorrido que cumple la condición (muestreo fino por distancia). */
function firstS(p: Path, ok: (pt: THREE.Vector3, tg: THREE.Vector3) => boolean, from = 0) {
  for (let i = 0; i <= 600; i++) { const s = from + ((p.len - from) * i) / 600; const u = s / p.len; if (ok(p.c.getPointAt(u), p.c.getTangentAt(u))) return s; }
  return p.len;
}

const cache = new WeakMap<Warehouse, Map<string, DockRoute>>();
/** Recorridos del muelle `dock` (0-based). endL = x local del extremo de calle que usa el depósito (ver siteGeo). Se calculan una vez.
 *  Mano derecha: el que viene hacia el portón usa el carril del lado del depósito si llega desde +x. */
export function dockRoute(W: Warehouse, dock: number, endL: number): DockRoute {
  let m = cache.get(W); if (!m) cache.set(W, (m = new Map()));
  const key = dock + ':' + endL; const hit = m.get(key); if (hit) return hit;
  const b = W.layout.building; const gx = gateX(W), yf = yardFront(W), rz = roadZ(W);
  const sg = Math.sign(endL) || 1, far = endL; // extremo de la calle de este depósito, en coordenadas locales
  const laneIn = rz - sg * LANE, laneOut = rz + sg * LANE;
  const dx = dockX(W.layout, dock); const s = Math.sign(gx - dx) || 1;
  // eje trasero con la cola apoyada en el muelle / en el punto de maniobra
  const D = V(dx, b.d / 2 + 1.95 + AXLE), P = V(dx + s * 1.2, b.d / 2 + 18 + AXLE);
  const arrive = mk(new THREE.CatmullRomCurve3([V(far, laneIn), V(gx + sg * 16, laneIn), V(gx + sg * 3.2, rz - 4.7), V(gx, rz - 9), V(gx - 0.5, yf - 3), V(dx + s * 8, b.d / 2 + 15), P], false, 'centripetal', 0.5));
  // marcha atrás: sale en la dirección contraria a la que llegó y termina derecho contra el muelle
  const tP = arrive.c.getTangentAt(1); const back = mk(new THREE.CubicBezierCurve3(P.clone(), P.clone().addScaledVector(tP, -6), D.clone().add(V(0, 7)), D.clone()));
  const depart = mk(new THREE.CatmullRomCurve3([D.clone(), V(dx, b.d / 2 + 13), V(dx + s * 3, b.d / 2 + 19), V(gx - 2, yf - 3), V(gx, rz - 9), V(gx + sg * 4.5, laneOut > rz ? rz - 1 : rz - 3.6), V(gx + sg * 18, laneOut), V(far, laneOut)], false, 'centripetal', 0.5));

  const reach = FRONT - AXLE;
  const sTurn = firstS(arrive, pt => pt.x <= gx + 16);
  const sGate = firstS(arrive, (pt, tg) => pt.z + tg.z * reach <= yf + 0.9, sTurn); // frente frente a la barrera
  const rIn = chain(prof(sTurn, SPEED.road, SPEED.road, SPEED.turn), prof(sGate - sTurn, SPEED.turn, SPEED.turn, 0));
  const rEnter = chain(prof(arrive.len - sGate, 0, SPEED.yard, 0));
  const rBack = chain(prof(back.len, 0, SPEED.reverse, 0, 1.2));
  const sOut = firstS(depart, pt => pt.z >= rz - 9); // pasa el portón
  const rOut = chain(prof(sOut, 0, SPEED.yard, SPEED.turn), prof(depart.len - sOut, SPEED.turn, SPEED.road, SPEED.road));
  const sClear = firstS(depart, (pt, tg) => pt.z - tg.z * AXLE >= yf + 1.5, sOut * 0.5); // la cola salió del patio
  const sMouth = firstS(depart, (pt, tg) => { const h = Math.atan2(tg.x, tg.z); const tx = pt.x - Math.sin(h) * AXLE; return sg * (tx - gx) >= 7; }, sOut);
  const sGateIn = firstS(arrive, (pt, tg) => pt.z - tg.z * AXLE <= yf - 1, sGate); // la cola pasó la barrera
  const r: DockRoute = { arrive, back, depart, sGate, rIn, rEnter, rBack, rOut, tClear: timeAt(rOut, sClear), tMouth: timeAt(rOut, sMouth), tGate: timeAt(rEnter, sGateIn - sGate), fade: 14 };
  m.set(key, r); return r;
}

/* ───────── Pose del camión ───────── */
export interface Pose { x: number; z: number; h: number }
/** Ubica el camión con el eje trasero en la distancia s del recorrido. reverse = marcha atrás (mira al revés). */
export function poseOn(p: Path, s: number, reverse = false): Pose {
  const u = clamp(s / p.len, 0, 1); const pt = p.c.getPointAt(u), tg = p.c.getTangentAt(u);
  const h = reverse ? Math.atan2(-tg.x, -tg.z) : Math.atan2(tg.x, tg.z);
  return { x: pt.x - Math.sin(h) * AXLE, z: pt.z - Math.cos(h) * AXLE, h }; // el modelo tiene el origen en la cola
}
/** Hacia dónde dobla en los próximos metros: +1 / -1 (lado +x / -x del camión) o 0 si va derecho. */
export function turnAhead(p: Path, s: number, ahead = 9) {
  const h1 = poseOn(p, s).h, h2 = poseOn(p, Math.min(p.len, s + ahead)).h; const d = wrap(h2 - h1);
  return Math.abs(d) > 0.22 ? Math.sign(d) : 0;
}

/* ───────── Traslados entre depósitos (coordenadas del mundo) ───────── */
export interface TransitRoute {
  path: Path;
  /** de adentro del portón de origen hasta la barrera del destino */ rDrive: Run;
  /** de la barrera del destino hacia adentro (ahí se pierde de vista) */ rEnter: Run;
  sGate: number; /** salida: la cola dejó el patio de origen */ tClear: number; /** salida: ya está en la calle */ tMouth: number;
  /** ingreso: la cola pasó la barrera de destino */ tGate: number;
}
const tcache = new Map<string, TransitRoute>();
/** xO / xD = x del portón de origen y de destino en el mundo; nO / nD = lado de la calle de cada uno (-1 arriba, 1 abajo).
 *  Mano derecha según el sentido del viaje. */
export function transitRoute(xO: number, xD: number, nO: Side = -1, nD: Side = -1): TransitRoute {
  const key = `${xO}:${nO}>${xD}:${nD}`; const hit = tcache.get(key); if (hit) return hit;
  const dir = Math.sign(xD - xO) || 1, rz = ROAD_Z, lane = rz + dir * LANE;
  const yO = rz + nO * 8.5, yD = rz + nD * 8.5; // línea del portón de cada depósito
  const merge = Math.sign(lane - rz) === nO ? rz + nO * 3.6 : rz + nO * 1; // carril de su lado: entra directo; si no, cruza
  const path = mk(new THREE.CatmullRomCurve3([V(xO, yO + nO * 5), V(xO, rz + nO * 7), V(xO + dir * 4.5, merge), V(xO + dir * 18, lane),
    V(xD - dir * 16, lane), V(xD - dir * 3.2, rz + nD * 4.7), V(xD, rz + nD * 9), V(xD, yD + nD * 3), V(xD, yD + nD * 6)], false, 'centripetal', 0.5));
  const reach = FRONT - AXLE;
  const sRoad = firstS(path, pt => dir * (pt.x - xO) >= 18), sEnd = firstS(path, pt => dir * (pt.x - (xD - dir * 16)) >= 0, sRoad);
  const sGate = firstS(path, (pt, tg) => nD * tg.z > 0.5 && nD * (pt.z + tg.z * reach - yD) >= -0.9, sEnd);
  const rDrive = chain(prof(sRoad, 0, SPEED.turn, SPEED.turn), prof(sEnd - sRoad, SPEED.turn, SPEED.road, SPEED.turn), prof(sGate - sEnd, SPEED.turn, SPEED.turn, 0));
  const rEnter = chain(prof(path.len - sGate, 0, SPEED.yard, SPEED.yard * 0.7));
  const tail = (sv: number) => poseOn(path, sv);
  let sC = 0; for (; sC < sRoad; sC += 0.2) if (-nO * (tail(sC).z - yO) >= 1.5) break;
  let sM = sC; for (; sM < sEnd; sM += 0.2) if (dir * (tail(sM).x - xO) >= 7) break;
  let sG = sGate; for (; sG < path.len; sG += 0.2) if (nD * (tail(sG).z - yD) >= 1) break;
  const r: TransitRoute = { path, rDrive, rEnter, sGate, tClear: timeAt(rDrive, sC), tMouth: timeAt(rDrive, sM), tGate: timeAt(rEnter, Math.min(sG, path.len) - sGate) };
  tcache.set(key, r); return r;
}
/** Problemas de un plano antes de guardarlo. error = no se puede guardar; aviso = se puede, pero conviene saberlo. */
export interface PlanIssue { level: 'error' | 'aviso'; text: string }
export function planIssues(ds: Pick<Dataset, 'warehouses'>, plan: SitePlan): PlanIssue[] {
  const out: PlanIssue[] = []; const P = planOf({ warehouses: ds.warehouses, plan }); const geo = siteGeo(ds, P);
  const { from, to } = P.road;
  if (to - from < 160) out.push({ level: 'error', text: 'La calle principal es muy corta: tiene que medir al menos 160.' });
  const S = ds.warehouses.map(W => ({ W, g: geo[W.id], b: siteBox(W, geo[W.id]) }));
  const hit = (a: { x0: number; x1: number; z0: number; z1: number }, b: typeof a) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++)
    if (hit(S[i].b, S[j].b)) out.push({ level: 'error', text: `${S[i].W.name} y ${S[j].W.name} se superponen: separalos o ponelos en lados distintos de la calle.` });
  for (const { W, g, b } of S) {
    if (g.gate < from + 30 || g.gate > to - 30) out.push({ level: 'error', text: `El portón de ${W.name} queda fuera de la calle o pegado a un extremo: los camiones no tienen por dónde entrar.` });
    else if (b.x0 < from || b.x1 > to) out.push({ level: 'aviso', text: `El terreno de ${W.name} sobresale del extremo de la calle.` });
  }
  P.cross.forEach((c, i) => {
    if (c.x - CROSS_W / 2 < from + 10 || c.x + CROSS_W / 2 > to - 10) out.push({ level: 'error', text: `La calle transversal ${i + 1} quedó fuera de la calle principal.` });
    for (const [s, len] of [[-1, c.up], [1, c.down]] as const) {
      if (len <= 12) continue;
      const arm = { x0: c.x - CROSS_W / 2 - 2.4, x1: c.x + CROSS_W / 2 + 2.4, z0: s < 0 ? ROAD_Z - len : ROAD_Z + 5.3, z1: s < 0 ? ROAD_Z - 5.3 : ROAD_Z + len };
      for (const { W, b } of S) if (hit(arm, b)) out.push({ level: 'error', text: `La calle transversal ${i + 1} atraviesa ${W.name}.` });
    }
    P.cross.forEach((d, j) => { if (j > i && Math.abs(c.x - d.x) < CROSS_W + 6) out.push({ level: 'error', text: `Las calles transversales ${i + 1} y ${j + 1} se superponen.` }); });
  });
  const byEnd = new Map<number, string[]>(); for (const { W, g } of S) byEnd.set(g.end, [...(byEnd.get(g.end) ?? []), W.name]);
  for (const names of byEnd.values()) if (names.length > 1) out.push({ level: 'aviso', text: `${names.join(' y ')} usan el mismo extremo de la calle: en la simulación DEMO sus camiones pueden cruzarse en la calle.` });
  return out;
}
