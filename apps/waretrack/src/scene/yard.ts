/* Geometría del patio y física simple de manejo de los camiones (solo se usa en la simulación DEMO).
 *
 * Cómo se mueve un camión de verdad y cómo lo representamos:
 *  - El punto que sigue el recorrido es el EJE TRASERO (pivote real de un camión al girar): así la trompa abre
 *    la curva y la cola acompaña por dentro, sin "patinar" de costado.
 *  - La velocidad es física: acelera, va a velocidad de crucero y frena hasta detenerse (perfil trapezoidal).
 *    En la calle va más rápido, en curvas, rotondas y patio más despacio, y marcha atrás muy despacio.
 *  - La duración de cada tramo sale del largo del recorrido, no de un número fijo: todos los camiones
 *    se mueven a la misma velocidad, vayan al muelle 1 o al 6.
 *  - Mano derecha. Las rotondas se recorren en sentido antihorario (visto desde arriba).
 * Coordenadas: las del depósito (origen = centro del edificio). La calle queda frente al portón, en +z. */
import * as THREE from 'three';
import type { Dataset, PlanCross, PlanSite, SitePlan, Warehouse, PlanProp } from '../domain/types';
import { dockX } from './layout';

export const ROAD_Z = 62; export const LANE = 3.0; // 9 dic 2026: calles más anchas (pedido del usuario), a escala de los camiones TOY
/** Escala de maqueta: vehículos y pallets del exterior un poco más grandes que el edificio (estilo diorama). */
export const TOY = 2.0;
/** Escala del exterior (profundidad del patio y maniobras) respecto del diseño original con TOY 1.2: con vehículos más
 *  grandes el patio crece en la misma proporción, así las reglas de maniobra siguen valiendo. Los edificios no cambian. */
export const K = TOY / 1.2;
/** Profundidad del patio (frente de muelles → cerco), escalada con los vehículos. */
/** Distancia de la cola del camión atracado al muro (topes + nivelador), escalada con los muelles. */
export const DOCK_GAP = 1.95 * K;
export const yardD = (W: Warehouse) => W.layout.yard.d * K;
/** x local del portón: a la derecha del frente (gs = 1, estándar) o a la izquierda (gs = -1), mirando desde la calle. */
export const gateX = (W: Warehouse, gs: 1 | -1 = 1) => gs * gateMax(W);
export const gateSign = (s: PlanSite | undefined): 1 | -1 => (s?.gateX !== undefined ? (s.gateX < 0 ? -1 : 1) : s?.gate === 'izq' ? -1 : 1);
/** Hasta dónde puede correrse el portón desde el centro del frente. */
/** 9 dic 2026: 14 m desde el borde (antes 9) porque el patio se ensanchó 10 m: el portón queda donde estaba. */
export const gateMax = (W: Warehouse) => W.layout.yard.w / 2 - 14;
/** x local del portón según el plano: libre a lo largo del frente (gateX) o en una de sus puntas (gate). */
export const gateLX = (W: Warehouse, s: PlanSite | undefined) => (s?.gateX !== undefined ? clamp(s.gateX, -gateMax(W), gateMax(W)) : gateSign(s) * gateMax(W));
/** Frente del patio (línea del cerco y del portón). */
export const yardFront = (W: Warehouse) => W.layout.building.d / 2 + yardD(W);

/* ───────── Calles ───────── */
/** Perfil de una calle: media calzada, eje del carril que usan los camiones (el de la derecha) y medio cantero central. */
export interface StreetProf { hw: number; lane: number; med: number }
/** Calle principal de 2 carriles. */
export const MAIN2: StreetProf = { hw: 6.2, lane: LANE, med: 0 };
/** Avenida de 4 carriles con cantero central: los camiones van por el carril de afuera. */
export const MAIN4: StreetProf = { hw: 9.6, lane: 7.4, med: 1.4 };
/** Calle transversal (2 carriles). */
export const CROSS: StreetProf = { hw: 5.2, lane: 2.8, med: 0 };
export const CROSS_W = CROSS.hw * 2;
/** carril de la transversal que lleva a un depósito en su punta: algo más abierto, el que dobla barre hacia el de enfrente */
export const HEAD_LANE = CROSS.lane + 0.5;
export const WALK = 2.4;
export const mainProf = (plan: Pick<SitePlan, 'road'>) => (plan.road.lanes === 4 ? MAIN4 : MAIN2);
/** Centro de la calle en coordenadas del depósito: el portón queda a 3,2 de la vereda (con la calle estándar, a 8,5 del eje). */
export const roadZ = (W: Warehouse, hw = MAIN2.hw) => yardFront(W) + hw + 3.2;
/** Rotonda: radio por donde circulan los camiones, del pavimento y de la isla central. */
export const roundR = (p: StreetProf) => p.lane + 6;
export const roundPave = (p: StreetProf) => roundR(p) + 3;
export const roundIsland = (p: StreetProf) => roundR(p) - 3.5;

/* ───────── Plano del predio (Configuración → Plano) ─────────
 * La calle principal corre en x a la altura ROAD_Z; las transversales, en z. Cada depósito se apoya en una calle con
 * el portón hacia ella: en la principal arriba (giro 0) o abajo (180°); en una transversal a su izquierda (90°) o a su
 * derecha (-90°). Todo lo del depósito (edificio, patio, camiones en muelle) se calcula en sus coordenadas locales,
 * donde su calle queda en +z y corre a lo largo de x. */
/** Los camiones terminan de aparecer / empiezan a desaparecer a esta distancia de la punta de la calle. */
export const END_IN = 8;
/** Terreno del predio a cada lado del edificio: solo un borde (9 dic 2026: se quitaron los costados grises con cajas;
 *  el galpón es más ancho y los pallets van dentro del patio). Más ancho donde va el tanque o el showroom: lotSides. */
export const SITE_PAD = 3;
/** Tanque de agua: al costado del frente del edificio. */
export const TOWER_DX = 4, TOWER_DZ = 4;
/** Ancho del terreno del lado del showroom. */
export const SHOW_PAD = 22;
/** Terreno a cada lado del edificio [izquierda, derecha]. */
export function lotSides(W: Warehouse, tower: PlanSite['tower']): [number, number] {
  const side = (s: 1 | -1) => (W.layout.showroom === s ? SHOW_PAD : tower && (tower === 'izq' ? -1 : 1) === s ? TOWER_DX + 3 : SITE_PAD);
  return [side(-1), side(1)];
}
/** Fondo del terreno detrás del edificio. */
export const SITE_BACK = 14;
/** Lo construido a cada lado del edificio (estacionamientos, tanque): lo que no se puede pisar. */
export const SITE_KEEP = 13; // con el galpón 10 m más ancho, la zona protegida queda igual que antes (18 + 5)

/** Ubicación estándar: los depósitos uno al lado del otro arriba de la calle, con una calle transversal entre ellos. */
export function defaultPlan(ds: Pick<Dataset, 'warehouses'>): SitePlan {
  const sites: Record<string, PlanSite> = {};
  ds.warehouses.forEach((w, i) => { const b = w.layout.building; sites[w.id] = { x: i === 0 ? -(b.w / 2 + 21) : b.w / 2 + 21 + (i - 1) * (b.w + 60), side: 'arriba', tower: w.id === 'CEN' ? 'izq' : null }; });
  return { road: { from: -280, to: 280 }, cross: [{ id: 'c1', x: 0, up: 175, down: 0 }], sites, props: [] };
}
/** Plano vigente (el guardado o el estándar). Un depósito sin ubicación guardada toma la estándar; uno apoyado en una
 *  transversal que ya no existe (o en un tramo sin largo) vuelve a la calle principal. */
export function planOf(ds: Pick<Dataset, 'warehouses' | 'plan'>): SitePlan {
  const def = defaultPlan(ds); const p = ds.plan; if (!p) return def;
  const fix = (s: PlanSite): PlanSite => {
    if (!s.street) return s; const c = p.cross.find(x => x.id === s.street); const at = s.at ?? 0;
    return c && (at < 0 ? c.up : c.down) > 0 ? s : { x: s.x, side: s.side, tower: s.tower };
  };
  return { road: p.road, cross: p.cross, sites: Object.fromEntries(ds.warehouses.map(w => [w.id, fix(p.sites[w.id] ?? def.sites[w.id])])), props: p.props ?? [], ...(p.lamps ? { lamps: p.lamps } : {}) };
}
export type Side = 1 | -1;
export interface XZ { x: number; z: number }
export interface SiteGeo {
  /** lado del portón: 1 derecha (estándar), -1 izquierda (muelles numerados en espejo) */ gs: 1 | -1;
  /** x local del portón */ gx: number;
  /** centro del edificio en el mundo */ x: number; z: number; /** giro del predio (rotation.y) */ rot: number;
  /** calle a la que da el portón: 'main' o id de la transversal */ street: string; prof: StreetProf;
  /** eje de su calle en coordenadas locales */ rz: number;
  /** principal: -1 arriba / 1 abajo; transversal: -1 izquierda / 1 derecha */ n: Side;
  /** portón (mundo, sobre la línea del cerco) */ gate: XZ;
  /** punta de calle por donde entran y salen sus camiones: en el mundo y su x local */ end: XZ; endL: number;
  /** rotondas que cruzan sus camiones entre la punta y el portón: x local del centro */ rounds: number[];
  tower: PlanSite['tower'];
  /** En la punta de una transversal: los camiones vienen por la principal, doblan en el cruce y suben de frente al
   *  portón. approach / leave = recorrido (local) desde la punta de la principal hasta antes del portón y de vuelta;
   *  slow = centros (local) de cruces y rotondas del camino, con su radio, para frenar. */
  head?: { approach: XZ[]; leave: XZ[]; slow: { c: XZ; r: number; v: number }[] };
}
/** Local → mundo con el giro del predio (rotation.y de three). */
const rotV = (x: number, z: number, a: number): XZ => ({ x: x * Math.cos(a) + z * Math.sin(a), z: -x * Math.sin(a) + z * Math.cos(a) });
export function toWorld<T extends { x: number; z: number; h: number }>(g: SiteGeo, p: T): T {
  const r = rotV(p.x, p.z, g.rot); return { ...p, x: g.x + r.x, z: g.z + r.z, h: p.h + g.rot };
}
export function toLocal<T extends { x: number; z: number; h: number }>(g: SiteGeo, p: T): T {
  const r = rotV(p.x - g.x, p.z - g.z, -g.rot); return { ...p, x: r.x, z: r.z, h: p.h - g.rot };
}
const ptW = (g: SiteGeo, x: number, z: number): XZ => { const r = rotV(x, z, g.rot); return { x: g.x + r.x, z: g.z + r.z }; };
const ptL = (g: SiteGeo, p: XZ): XZ => rotV(p.x - g.x, p.z - g.z, -g.rot);

/** Puntas de calle (mundo): extremos de la principal y puntas de las transversales. */
export function planEnds(plan: SitePlan): XZ[] {
  const out: XZ[] = [{ x: plan.road.from + END_IN, z: ROAD_Z }, { x: plan.road.to - END_IN, z: ROAD_Z }];
  for (const c of plan.cross) { if (c.up > 0) out.push({ x: c.x, z: ROAD_Z - c.up + END_IN }); if (c.down > 0) out.push({ x: c.x, z: ROAD_Z + c.down - END_IN }); }
  return out;
}

/** Geometría de cada depósito según el plano.
 *  Punta de calle de cada uno: los apoyados en una transversal usan la punta de su tramo. En la principal, el que tiene
 *  el acceso más a la izquierda usa el extremo izquierdo y el de más a la derecha, el derecho (el acceso de uno en una
 *  transversal es su cruce): así los camiones de un depósito nunca pasan por donde salen o entran los de otro. */
export function siteGeo(ds: Pick<Dataset, 'warehouses' | 'plan'>, plan = planOf(ds)): Record<string, SiteGeo> {
  const out: Record<string, SiteGeo> = {}; const MP = mainProf(plan); const a = plan.road.from + END_IN, b = plan.road.to - END_IN;
  const crossOf = (s: PlanSite) => (s.street ? plan.cross.find(c => c.id === s.street) : undefined);
  const base = (W: Warehouse) => {
    const s = plan.sites[W.id]; const c = crossOf(s); const gx = gateLX(W, s); const gs: 1 | -1 = gx < 0 ? -1 : 1;
    if (c && s.head) { // en la punta del tramo, mirando a la calle que llega (giro 0 arriba, 180° abajo)
      const sg: Side = (s.at ?? -1) < 0 ? -1 : 1; const tip = ROAD_Z + sg * (sg < 0 ? c.up : c.down); const rot = sg < 0 ? 0 : Math.PI;
      const o = rotV(gx, yardFront(W), rot); return { gs, gx, street: c.id, prof: CROSS, rz: yardFront(W) + CROSS.hw + WALK, n: sg, rot, x: c.x - o.x, z: tip - o.z, c, head: true as const };
    }
    if (c) { const n: Side = s.cside === 'der' ? 1 : -1; const rz = roadZ(W, CROSS.hw); return { gs, gx, street: c.id, prof: CROSS, rz, n, rot: n < 0 ? Math.PI / 2 : -Math.PI / 2, x: c.x + n * rz, z: ROAD_Z + (s.at ?? 0), c, head: false }; }
    const n: Side = s.side === 'abajo' ? 1 : -1; const rz = roadZ(W, MP.hw); return { gs, gx, street: 'main', prof: MP, rz, n, rot: n < 0 ? 0 : Math.PI, x: s.x, z: ROAD_Z + n * rz, c: undefined, head: false };
  };
  const B = new Map(ds.warehouses.map(W => [W.id, base(W)]));
  const gateOf = (W: Warehouse) => { const q = B.get(W.id)!; const r = rotV(q.gx, yardFront(W), q.rot); return { x: q.x + r.x, z: q.z + r.z }; };
  const access = (W: Warehouse) => { const q = B.get(W.id)!; return q.c ? q.c.x : gateOf(W).x; };
  const P = (p: XZ, d: XZ, l: number): XZ => ({ x: p.x + right(d).x * l, z: p.z + right(d).z * l });
  /** rotondas de la principal entre x0 y x1 (se pasan derecho), en orden de marcha */
  const roundsAlong = (x0: number, x1: number, skip: string) => { const d = { x: Math.sign(x1 - x0) || 1, z: 0 };
    return plan.cross.filter(k => k.id !== skip && k.round && (k.x - x0) * (k.x - x1) < 0).sort((p, q) => d.x * (p.x - q.x)); };
  const order = [...ds.warehouses].sort((p, q) => access(p) - access(q)); const first = order.length > 1 ? order[0].id : null, last = order.length > 1 ? order[order.length - 1].id : null;
  const R = roundR(MP);
  for (const W of ds.warehouses) {
    const q = B.get(W.id)!; const gate = gateOf(W); let end: XZ; let rounds: number[] = [];
    const g0 = { x: q.x, z: q.z, rot: q.rot } as SiteGeo;
    let head: SiteGeo['head'];
    if (q.c && q.head) {
      // como un depósito de la principal: el de acceso más a la izquierda usa el extremo izquierdo, etc.
      const c = q.c; const ex = W.id === first ? a : W.id === last ? b : Math.abs(c.x - a) <= Math.abs(c.x - b) ? a : b; end = { x: ex, z: ROAD_Z };
      const sg = q.n; const tip = gate.z; const dm = { x: Math.sign(c.x - ex) || 1, z: 0 }, back = { x: -dm.x, z: 0 }, dS = { x: 0, z: sg }, dD = { x: 0, z: -sg };
      const J = { x: c.x, z: ROAD_Z }; const rJ = c.round ? R : 0;
      const via = (x0: number, x1: number, d: XZ) => roundsAlong(x0, x1, c.id).flatMap(k => nodePts({ x: k.x, z: ROAD_Z }, d, MP.lane, d, MP.lane, R));
      // puntos de alineación en las rectas largas: la curva suavizada no se abomba hacia el carril de enfrente
      const onS = (k: number, d: XZ) => P({ x: c.x, z: k }, d, HEAD_LANE); const z1 = ROAD_Z + sg * ((rJ ? roundPave(MP) : MP.hw) + 24);
      const apW = [P(end, dm, MP.lane), ...via(ex, c.x, dm), ...nodePts(J, dm, MP.lane, dS, HEAD_LANE, rJ), onS(z1, dS), onS(tip - sg * 34, dS), onS(tip - sg * 16, dS)];
      const lvW = [onS(tip - sg * 18, dD), onS(tip - sg * 34, dD), onS(z1, dD), ...nodePts(J, dD, HEAD_LANE, back, MP.lane, rJ), ...via(c.x, ex, back), P(end, back, MP.lane)];
      const slowW = [{ c: J, r: rJ ? R + 5 : 14, v: rJ ? SPEED.round : SPEED.turn }, ...roundsAlong(ex, c.x, c.id).map(k => ({ c: { x: k.x, z: ROAD_Z }, r: R + 5, v: SPEED.round }))];
      head = { approach: apW.map(p => ptL(g0, p)), leave: lvW.map(p => ptL(g0, p)), slow: slowW.map(z => ({ ...z, c: ptL(g0, z.c) })) };
    } else if (q.c) { const at = plan.sites[W.id].at ?? 0; end = { x: q.c.x, z: at < 0 ? ROAD_Z - q.c.up + END_IN : ROAD_Z + q.c.down - END_IN }; }
    else {
      const ex = W.id === first ? a : W.id === last ? b : Math.abs(gate.x - a) <= Math.abs(gate.x - b) ? a : b; end = { x: ex, z: ROAD_Z };
      rounds = plan.cross.filter(c => c.round && (c.x - ex) * (c.x - gate.x) < 0 && Math.abs(c.x - gate.x) > R).map(c => ptL(g0, { x: c.x, z: ROAD_Z }).x);
    }
    out[W.id] = { gs: q.gs, gx: q.gx, x: q.x, z: q.z, rot: q.rot, street: q.street, prof: q.prof, rz: q.rz, n: q.n, gate, end, endL: ptL(g0, end).x, rounds, tower: plan.sites[W.id].tower, head };
  }
  return out;
}
/** Rectángulos (mundo) de lo construido de un predio: núcleo (edificio + estacionamientos + tanque) y frente (patio
 *  hasta la vereda de su calle). Es lo que no se puede pisar; el terreno de fondo puede tocarse con el de al lado. */
export interface Box { x0: number; x1: number; z0: number; z1: number }
export function siteBoxes(W: Warehouse, g: SiteGeo): Box[] {
  const b = W.layout.building, y = W.layout.yard; const hw = b.w / 2 + SITE_KEEP;
  const rect = (x0: number, x1: number, z0: number, z1: number): Box => {
    const ps = [ptW(g, x0, z0), ptW(g, x1, z0), ptW(g, x0, z1), ptW(g, x1, z1)];
    return { x0: Math.min(...ps.map(p => p.x)), x1: Math.max(...ps.map(p => p.x)), z0: Math.min(...ps.map(p => p.z)), z1: Math.max(...ps.map(p => p.z)) };
  };
  return [rect(-hw, hw, -b.d / 2 - SITE_BACK, b.d / 2 + 6), rect(-y.w / 2 - 0.5, y.w / 2 + 0.5, b.d / 2, g.rz - g.prof.hw - WALK)];
}

/** Medidas del camión desde la cola: eje trasero (pivote) y frente del paragolpes, ya a escala de maqueta. */
export const AXLE = 2.15 * TOY, FRONT = 9.3 * TOY;
/** Velocidades en unidades de escena por segundo y aceleración (la misma para frenar). */
/*  Pedido del usuario (10 dic 2026: "frenan cada rato"): menos diferencia entre calle y curvas, frenado más largo y
 *  suave, y sin pasar a paso de hombre antes del portón. */
export const SPEED = { road: 9, round: 6, turn: 4.6, yard: 3.4, reverse: 1.25, acc: 1.5 };
/** Velocidad con la que pasa la línea del portón cuando el patio está libre (no hay barrera: no para). */
export const ROLL = 2.4;
/** Distancia al portón (sobre la calle) a la que el que sale ya no estorba al que entra (su giro arranca a 16). */
const AWAY = 26 * K;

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
/** Recorrido de largo `len` con zonas de velocidad máxima (curvas, rotondas); fuera de ellas va a `vBase`.
 *  En cada borde de zona la velocidad es la menor de las dos: frena antes de entrar y acelera al salir. */
interface Zone { a: number; b: number; v: number }
function zoned(len: number, zones: Zone[], vBase: number, v0: number, v1: number): Run {
  const zs = zones.map(z => ({ a: clamp(z.a, 0, len), b: clamp(z.b, 0, len), v: z.v })).filter(z => z.b - z.a > 0.05).sort((p, q) => p.a - q.a);
  const segs: Zone[] = []; let x = 0;
  for (const z of zs) {
    const a = Math.max(z.a, x); if (a >= z.b) { const l = segs[segs.length - 1]; if (l) l.v = Math.min(l.v, z.v); continue; }
    if (a > x + 0.05) segs.push({ a: x, b: a, v: vBase }); else if (a > x && segs.length) segs[segs.length - 1].b = a; else if (a > x) segs.push({ a: x, b: a, v: vBase });
    segs.push({ a, b: z.b, v: z.v }); x = z.b;
  }
  if (len > x + 1e-6) segs.push({ a: x, b: len, v: vBase });
  const ps = segs.map((s, i) => {
    const vin = i === 0 ? Math.min(v0, s.v) : Math.min(s.v, segs[i - 1].v), vout = i === segs.length - 1 ? Math.min(v1, s.v) : Math.min(s.v, segs[i + 1].v);
    // tramo corto entre dos zonas lentas: si apenas llegaría a ganar velocidad, sigue parejo (sin acelerar y frenar)
    const L = s.b - s.a, top = Math.sqrt(Math.max(0, (2 * SPEED.acc * L + vin * vin + vout * vout) / 2));
    return prof(L, vin, Math.min(s.v, top) < Math.max(vin, vout) + 1.6 ? Math.max(vin, vout) : s.v, vout);
  });
  return chain(...ps);
}

/* ───────── Cruces y rotondas ───────── */
const right = (d: XZ): XZ => ({ x: -d.z, z: d.x }); // costado derecho de quien va en la dirección d (vista de arriba)
/** Radio de giro de los camiones en calles y portones: con ~11,5 m entre ejes (TOY), por debajo de ~14 m el volante
 *  queda a tope y el giro se ve duro (pedido del usuario, 9 dic 2026: giros suaves y precisos sobre la calle). */
export const TURN_R = 14;
/** Polilínea con las esquinas redondeadas por arcos de circunferencia (radio R o el que entre en los tramos):
 *  tramo recto → arco tangente → tramo recto, muestreado fino para que la curva Catmull-Rom lo siga sin deformarlo. */
export function rounded(P: XZ[], R = TURN_R): XZ[] {
  const n = P.length; if (n < 3) return P.slice();
  const len = (j: number) => Math.hypot(P[j + 1].x - P[j].x, P[j + 1].z - P[j].z);
  const ang = (i: number) => { const l1 = len(i - 1), l2 = len(i); if (l1 < 1e-3 || l2 < 1e-3) return 0;
    return Math.acos(clamp(((P[i].x - P[i - 1].x) * (P[i + 1].x - P[i].x) + (P[i].z - P[i - 1].z) * (P[i + 1].z - P[i].z)) / (l1 * l2), -1, 1)); };
  // largo de tangente que pide cada esquina; si dos esquinas no entran en el tramo que comparten, se achican en proporción
  const want = P.map((_, i) => (i === 0 || i === n - 1 ? 0 : R * Math.tan(ang(i) / 2))); const cap = want.slice();
  for (let j = 0; j < n - 1; j++) { const s = want[j] + want[j + 1], av = 0.95 * len(j); if (s > av) { const f = av / s; cap[j] = Math.min(cap[j], want[j] * f); cap[j + 1] = Math.min(cap[j + 1], want[j + 1] * f); } }
  const out: XZ[] = [P[0]];
  for (let i = 1; i < n - 1; i++) {
    const A = P[i - 1], B = P[i], C = P[i + 1];
    const l1 = len(i - 1), l2 = len(i); if (l1 < 1e-3 || l2 < 1e-3) { out.push(B); continue; }
    const u = { x: (B.x - A.x) / l1, z: (B.z - A.z) / l1 }, v = { x: (C.x - B.x) / l2, z: (C.z - B.z) / l2 };
    const th = ang(i); if (th < 0.04) { out.push(B); continue; }
    const tn = Math.tan(th / 2);
    const t = cap[i], r = t / tn;
    const T1 = { x: B.x - u.x * t, z: B.z - u.z * t }, T2 = { x: B.x + v.x * t, z: B.z + v.z * t };
    const side = Math.sign(u.x * v.z - u.z * v.x) || 1; const nx = -u.z * side, nz = u.x * side; // normal hacia adentro de la curva
    const O = { x: T1.x + nx * r, z: T1.z + nz * r };
    const a0 = Math.atan2(T1.z - O.z, T1.x - O.x); const k = Math.max(3, Math.ceil(th / 0.12));
    // un punto de apoyo en cada recta, pegado al arco: la Catmull-Rom entra y sale tangente sin abombarse
    const lead = Math.min(3, (l1 - t - cap[i - 1]) * 0.5); if (lead > 0.6) out.push({ x: T1.x - u.x * lead, z: T1.z - u.z * lead });
    for (let j = 0; j <= k; j++) { const a = a0 + side * th * (j / k); out.push({ x: O.x + Math.cos(a) * r, z: O.z + Math.sin(a) * r }); }
    const tail = Math.min(3, (l2 - t - cap[i + 1]) * 0.5); if (tail > 0.6) out.push({ x: T2.x + v.x * tail, z: T2.z + v.z * tail });
  }
  out.push(P[n - 1]); return out;
}
/** Puntos para pasar por un cruce: rotonda (sentido antihorario, del carril de entrada al de salida) o giro simple
 *  (cuarto de círculo de radio 11 entre los dos carriles). Seguir derecho por un cruce simple no agrega puntos. */
function nodePts(c: XZ, din: XZ, lin: number, dout: XZ, lout: number, R: number): XZ[] {
  const P = (x: number, z: number) => ({ x: c.x + x, z: c.z + z });
  if (R > 0) {
    const ein = { x: -din.x * R + right(din).x * lin, z: -din.z * R + right(din).z * lin }, eout = { x: dout.x * R + right(dout).x * lout, z: dout.z * R + right(dout).z * lout };
    const a0 = Math.atan2(ein.z, ein.x), a1 = Math.atan2(eout.z, eout.x); let d = a0 - a1; while (d <= 0.05) d += Math.PI * 2;
    const out = [P(-din.x * (R + 5) + right(din).x * lin, -din.z * (R + 5) + right(din).z * lin)];
    const n = Math.max(2, Math.ceil(d / 0.45)); for (let i = 0; i <= n; i++) { const a = a0 - (d * i) / n; out.push(P(Math.cos(a) * R, Math.sin(a) * R)); }
    out.push(P(dout.x * (R + 5) + right(dout).x * lout, dout.z * (R + 5) + right(dout).z * lout)); return out;
  }
  if (Math.abs(din.x * dout.x + din.z * dout.z) > 0.5) return []; // derecho
  // giro: esquina = cruce de los dos carriles, redondeada con un arco de radio TURN_R (tramos rectos antes y después)
  const C = { x: right(din).x * lin + right(dout).x * lout, z: right(din).z * lin + right(dout).z * lout }; const L = TURN_R + 4;
  return rounded([P(C.x - din.x * L, C.z - din.z * L), P(C.x, C.z), P(C.x + dout.x * L, C.z + dout.z * L)]);
}

/* ───────── Recorridos de cada muelle ───────── */
export interface Path { c: THREE.Curve<THREE.Vector3>; len: number }
/** La tabla de largo de la curva se arma cada ~0,2 (three usa 200 divisiones para toda la curva: en recorridos de
 *  cientos de metros el camión avanzaba a tirones aun a velocidad pareja — pedido del usuario, 10 dic 2026). */
const mk = (c: THREE.Curve<THREE.Vector3>): Path => { const n = c instanceof THREE.CatmullRomCurve3 ? c.points.length - 1 : 1;
  c.arcLengthDivisions = Math.max(200, Math.ceil(c.getLength() / 0.2), n * 48); c.updateArcLengths(); return { c, len: c.getLength() }; };
export interface DockRoute {
  arrive: Path; back: Path; depart: Path;
  /** distancia (sobre `arrive`) donde el frente queda ante la barrera del portón */ sGate: number;
  /** llegada: calle + curva hasta la barrera */ rIn: Run;
  /** de la barrera al punto de maniobra */ rEnter: Run;
  /** variantes sin parar en el portón (patio libre): llega a ROLL y sigue */ rInRoll: Run; rEnterRoll: Run; tGateRoll: number;
  /** marcha atrás hasta el muelle */ rBack: Run;
  /** salida: patio + calle */ rOut: Run;
  /** segundos de la salida en que la cola ya dejó el patio (el patio queda libre) */ tClear: number;
  /** segundos de la salida en que el camión entero ya dejó la boca del portón (ya va por la calle) */ tMouth: number;
  /** segundos del ingreso en que la cola ya pasó la barrera (la barrera queda libre) */ tGate: number;
  /** segundos de la salida en que la cola ya está lejos del portón: el que llega cruzando el carril contrario ya no lo encuentra */ tAway: number;
  /** distancia (sobre `arrive`/`depart`) a la que el camión termina de entrar / empieza a salir del mapa */ fade: number;
}
const V = (x: number, z: number) => new THREE.Vector3(x, 0, z);
const VV = (p: XZ) => V(p.x, p.z);
/** Primer punto del recorrido que cumple la condición (muestreo fino por distancia). */
function firstS(p: Path, ok: (pt: THREE.Vector3, tg: THREE.Vector3) => boolean, from = 0) {
  for (let i = 0; i <= 600; i++) { const s = Math.min(p.len, from + ((p.len - from) * i) / 600); const u = clamp(s / p.len, 0, 1); if (ok(p.c.getPointAt(u), p.c.getTangentAt(u))) return s; }
  return p.len;
}
/** Distancia sobre el recorrido del punto más cercano a P (desde `from`). */
function sNear(p: Path, P: XZ, from = 0) {
  let best = from, bd = Infinity;
  for (let i = 0; i <= 900; i++) { const s = Math.min(p.len, from + ((p.len - from) * i) / 900); const q = p.c.getPointAt(clamp(s / p.len, 0, 1)); const d = (q.x - P.x) ** 2 + (q.z - P.z) ** 2; if (d < bd) { bd = d; best = s; } }
  return best;
}
/** Zona del recorrido cerca de un punto (para frenar en una rotonda o una curva). */
function zoneNear(p: Path, c: XZ, rad: number, v: number, from = 0): Zone | null {
  const near = (pt: THREE.Vector3) => (pt.x - c.x) ** 2 + (pt.z - c.z) ** 2 <= rad * rad;
  const a = firstS(p, near, from); if (a >= p.len) return null; return { a, b: firstS(p, pt => !near(pt), a), v };
}
/** Saca puntos repetidos (la curva no admite dos puntos iguales seguidos). */
const dedupe = (ps: THREE.Vector3[]) => straights(ps.filter((q, i) => i === 0 || q.distanceTo(ps[i - 1]) > 0.4));
/** Rectas largas (calle) partidas en tramos de ≤12 m: la Catmull-Rom con un tramo de cientos de metros al lado de uno
 *  de pocos mide mal el largo y el camión avanza a tirones. Solo se parten tramos alineados con sus vecinos (la forma
 *  no cambia); las curvas y las esquinas del patio quedan como estaban. */
function straights(ps: THREE.Vector3[]) {
  const dir = (a: THREE.Vector3, b: THREE.Vector3) => b.clone().sub(a).normalize();
  const out: THREE.Vector3[] = [];
  ps.forEach((q, i) => {
    if (i === 0) { out.push(q); return; } const p = ps[i - 1]; const L = p.distanceTo(q); const d = dir(p, q);
    const okPrev = i < 2 || dir(ps[i - 2], p).dot(d) > 0.98, okNext = i + 1 >= ps.length || dir(q, ps[i + 1]).dot(d) > 0.98;
    if (L > 24 && okPrev && okNext) { const n = Math.ceil(L / 12); for (let k = 1; k < n; k++) out.push(p.clone().lerp(q, k / n)); }
    out.push(q);
  });
  return out;
}

const cache = new WeakMap<Warehouse, Map<string, DockRoute>>();
/** Recorridos del muelle `dock` (0-based) del depósito con geometría g (coordenadas locales). Se calculan una vez.
 *  Llega desde la punta de su calle por el carril derecho, pasa las rotondas que haya y dobla al portón. */
export function dockRoute(W: Warehouse, dock: number, g: Pick<SiteGeo, 'endL' | 'rz' | 'prof' | 'rounds' | 'head' | 'gs' | 'gx'>, at?: number): DockRoute {
  let m = cache.get(W); if (!m) cache.set(W, (m = new Map()));
  const key = [dock, at ?? '', g.gs, g.gx, g.endL, g.rz, g.prof.lane, g.prof.med, ...g.rounds, g.head ? JSON.stringify(g.head) : ''].join(':'); const hit = m.get(key); if (hit) return hit;
  if (g.head) { const r = headRoute(W, dock, g.head, g.gs, g.gx, at); m.set(key, r); return r; }
  const b = W.layout.building; const gs = g.gs, gx = g.gx, yf = yardFront(W), rz = g.rz, { lane, med } = g.prof;
  const sg = Math.sign(g.endL) || 1, far = g.endL; // punta de la calle de este depósito, en coordenadas locales
  const laneIn = rz - sg * lane, laneOut = rz + sg * lane; const R = roundR(g.prof);
  const dx = at ?? gs * dockX(W.layout, dock); const s0 = Math.sign(gx - dx) || 1; // portón a la izquierda: muelles numerados en espejo
  // muelle pegado al portón: el camión pasa de largo y maniobra del otro lado (si no, la curva se cierra en punta)
  const s = s0, edge = W.layout.yard.w / 2 - 2;
  // muelle frente al portón: sigue de costado (hacia donde haya lugar) y desde ahí da marcha atrás en L al muelle
  const near = Math.abs(gx - dx) < 12; const sN = Math.abs(dx + s0 * 13) <= edge ? s0 : -s0;
  // rotondas entre la punta y el portón, ordenadas desde la punta
  const rs = [...g.rounds].sort((p, q) => Math.abs(far - p) - Math.abs(far - q));
  const inPts = rs.flatMap(cx => nodePts({ x: cx, z: rz }, { x: -sg, z: 0 }, lane, { x: -sg, z: 0 }, lane, R)).map(VV);
  const outPts = [...rs].reverse().flatMap(cx => nodePts({ x: cx, z: rz }, { x: sg, z: 0 }, lane, { x: sg, z: 0 }, lane, R)).map(VV);
  // eje trasero con la cola apoyada en el muelle / en el punto de maniobra
  const D = V(dx, b.d / 2 + DOCK_GAP + AXLE), P = near ? V(clamp(dx + sN * 13, -edge, edge), b.d / 2 + 18 * K + AXLE) : V(dx + s * 1.2, b.d / 2 + 18 * K + AXLE);
  const tail = near ? [V(gx + sN * 5, yf - 5.5 * K), P] : [V(dx + s * 8, b.d / 2 + 15 * K), P];
  // entrada al portón: tramo por su carril y un arco de radio real hasta quedar derecho en el eje del portón. Si dobla
  // hacia su lado (giro cerrado), antes se abre hacia el centro de la calle como hace un camión de verdad
  const room = Math.max(10, sg * ((rs.length ? rs[rs.length - 1] : far) - gx) - (rs.length ? R + 6 : 2)); // recta libre antes del portón
  const swing = (zl: number, zEnd: number) => { const leg = Math.abs(zl - zEnd); if (leg >= TURN_R) return 0; // giro cerrado: cuánto se abre
    return Math.sign(rz - zl) * Math.max(0, Math.min(med ? lane - med / 2 - 2.6 : 0.4, TURN_R - leg)); };
  const yIn = yf - 4, sw = swing(laneIn, yIn), zA = laneIn + sw;
  const gateIn = rounded([{ x: gx + sg * Math.min(room, TURN_R + 24), z: laneIn }, ...(sw ? [{ x: gx + sg * Math.min(room * 0.75, TURN_R + 10), z: zA }] : []), { x: gx, z: zA }, { x: gx, z: yIn }, { x: tail[0].x, z: tail[0].z }]).map(VV);
  const arrive = mk(new THREE.CatmullRomCurve3(dedupe([V(far, laneIn), ...inPts, ...gateIn, ...tail.slice(1)]), false, 'centripetal', 0.5));
  // marcha atrás: sale en la dirección contraria a la que llegó y termina derecho contra el muelle
  const tP = arrive.c.getTangentAt(1); const back = mk(new THREE.CubicBezierCurve3(P.clone(), P.clone().addScaledVector(tP, -6 * K), D.clone().add(V(0, 7 * K)), D.clone()));
  // salida: del patio derecho por el eje del portón y arco de radio real hasta su carril (al de enfrente cruza por el corte del cantero)
  const roomOut = Math.max(10, sg * ((rs.length ? rs[rs.length - 1] : far) - gx) - (rs.length ? R + 6 : 2)); const zB = laneOut + swing(laneOut, yf - 6);
  const gateOut = rounded([{ x: dx + s0 * 3, z: b.d / 2 + 19 * K }, { x: gx, z: yf - 6 }, { x: gx, z: zB }, ...(zB !== laneOut ? [{ x: gx + sg * Math.min(roomOut * 0.75, TURN_R + 10), z: laneOut }] : []), { x: gx + sg * Math.min(roomOut, TURN_R + 24), z: laneOut }]).map(VV);
  const depart = mk(new THREE.CatmullRomCurve3(dedupe([D.clone(), V(dx, b.d / 2 + 13 * K), ...gateOut, ...outPts, V(far, laneOut)]), false, 'centripetal', 0.5));

  const reach = FRONT - AXLE;
  const sTurn = firstS(arrive, pt => sg * (pt.x - gx) <= TURN_R + 8);
  const sGate = firstS(arrive, (pt, tg) => pt.z + tg.z * reach <= yf + 0.9, sTurn); // frente frente a la barrera
  const zin = rs.map(cx => zoneNear(arrive, { x: cx, z: rz }, R + 5, SPEED.round)).filter((z): z is Zone => !!z);
  const rIn = zoned(sGate, [...zin, { a: sTurn, b: sGate, v: SPEED.turn }], SPEED.road, SPEED.road, 0);
  const rEnter = chain(prof(arrive.len - sGate, 0, SPEED.yard, 0));
  const rInRoll = zoned(sGate, [...zin, { a: sTurn, b: sGate, v: SPEED.turn }], SPEED.road, SPEED.road, ROLL), rEnterRoll = chain(prof(arrive.len - sGate, ROLL, SPEED.yard, 0));
  const rBack = chain(prof(back.len, 0, SPEED.reverse, 0, 1.2));
  const sOut = firstS(depart, pt => pt.z >= yf - 0.5); // pasa el portón
  const zout = rs.map(cx => zoneNear(depart, { x: cx, z: rz }, R + 5, SPEED.round, sOut)).filter((z): z is Zone => !!z);
  const rOut = zoned(depart.len, [{ a: 0, b: sOut, v: SPEED.yard }, ...zout], SPEED.road, 0, SPEED.road);
  const sClear = firstS(depart, (pt, tg) => pt.z - tg.z * AXLE >= yf + 1.5, sOut * 0.5); // la cola salió del patio
  const sMouth = firstS(depart, (pt, tg) => { const h = Math.atan2(tg.x, tg.z); const tx = pt.x - Math.sin(h) * AXLE; return sg * (tx - gx) >= 7; }, sOut);
  const sAway = firstS(depart, (pt, tg) => { const h = Math.atan2(tg.x, tg.z); const tx = pt.x - Math.sin(h) * AXLE; return sg * (tx - gx) >= AWAY; }, sMouth);
  const sGateIn = firstS(arrive, (pt, tg) => pt.z - tg.z * AXLE <= yf - 1, sGate); // la cola pasó la barrera
  const r: DockRoute = { arrive, back, depart, sGate, rIn, rEnter, rBack, rOut, tClear: timeAt(rOut, sClear), tMouth: timeAt(rOut, sMouth), tGate: timeAt(rEnter, sGateIn - sGate), tAway: timeAt(rOut, sAway), fade: 14, rInRoll, rEnterRoll, tGateRoll: timeAt(rEnterRoll, sGateIn - sGate) };
  m.set(key, r); return r;
}

/** Muelle de un depósito en la punta de una transversal: llega de frente por la calle (carril derecho), pasa la barrera
 *  derecho y hace la misma maniobra de patio; sale por el otro carril. Coordenadas locales (la calle llega por +z). */
function headRoute(W: Warehouse, dock: number, h: NonNullable<SiteGeo['head']>, gs: 1 | -1, gx: number, at?: number): DockRoute {
  const b = W.layout.building; const yf = yardFront(W);
  const dx = at ?? gs * dockX(W.layout, dock); const s0 = Math.sign(gx - dx) || 1; // portón a la izquierda: muelles numerados en espejo
  // muelle pegado al portón: el camión pasa de largo y maniobra del otro lado (si no, la curva se cierra en punta)
  const s = s0, edge = W.layout.yard.w / 2 - 2;
  // muelle frente al portón: sigue de costado (hacia donde haya lugar) y desde ahí da marcha atrás en L al muelle
  const near = Math.abs(gx - dx) < 12; const sN = Math.abs(dx + s0 * 13) <= edge ? s0 : -s0;
  const D = V(dx, b.d / 2 + DOCK_GAP + AXLE), P = near ? V(clamp(dx + sN * 13, -edge, edge), b.d / 2 + 18 * K + AXLE) : V(dx + s * 1.2, b.d / 2 + 18 * K + AXLE);
  const tail = near ? [V(gx + sN * 5, yf - 5.5 * K), P] : [V(dx + s * 8, b.d / 2 + 15 * K), P];
  const ap = h.approach.map(VV), lv = h.leave.map(VV); const a0 = ap[ap.length - 1];
  const arrive = mk(new THREE.CatmullRomCurve3(dedupe([...ap, V((a0.x + gx) / 2, yf + 5), V(gx, yf - 0.5), V(gx - gs * 0.5, yf - 3), ...tail]), false, 'centripetal', 0.5));
  const tP = arrive.c.getTangentAt(1); const back = mk(new THREE.CubicBezierCurve3(P.clone(), P.clone().addScaledVector(tP, -6 * K), D.clone().add(V(0, 7 * K)), D.clone()));
  const l0 = lv[0];
  const depart = mk(new THREE.CatmullRomCurve3(dedupe([D.clone(), V(dx, b.d / 2 + 13 * K), V(dx + s0 * 3, b.d / 2 + 19 * K), V(gx - gs * 2, yf - 3), V(gx, yf - 0.5), V((l0.x + gx) / 2, yf + 6), ...lv]), false, 'centripetal', 0.5));
  const reach = FRONT - AXLE; const G = { x: gx, z: yf };
  const sTurn = firstS(arrive, pt => Math.hypot(pt.x - gx, pt.z - yf) <= 12);
  const sGate = firstS(arrive, (pt, tg) => pt.z + tg.z * reach <= yf + 0.9, sTurn);
  const zin = h.slow.map(z => zoneNear(arrive, z.c, z.r, z.v)).filter((z): z is Zone => !!z);
  const rIn = zoned(sGate, [...zin, { a: sTurn, b: sGate, v: SPEED.turn }], SPEED.road, SPEED.road, 0);
  const rEnter = chain(prof(arrive.len - sGate, 0, SPEED.yard, 0));
  const rInRoll = zoned(sGate, [...zin, { a: sTurn, b: sGate, v: SPEED.turn }], SPEED.road, SPEED.road, ROLL), rEnterRoll = chain(prof(arrive.len - sGate, ROLL, SPEED.yard, 0));
  const rBack = chain(prof(back.len, 0, SPEED.reverse, 0, 1.2));
  const sOut = firstS(depart, pt => pt.z >= yf - 0.5);
  const zout = h.slow.map(z => zoneNear(depart, z.c, z.r, z.v, sOut)).filter((z): z is Zone => !!z);
  const rOut = zoned(depart.len, [{ a: 0, b: sOut, v: SPEED.yard }, ...zout], SPEED.road, 0, SPEED.road);
  const sClear = firstS(depart, (pt, tg) => pt.z - tg.z * AXLE >= yf + 1.5, sOut * 0.5);
  const tailOff = (pt: THREE.Vector3, tg: THREE.Vector3) => { const hh = Math.atan2(tg.x, tg.z); return Math.hypot(pt.x - Math.sin(hh) * AXLE - G.x, pt.z - Math.cos(hh) * AXLE - G.z); };
  const sMouth = firstS(depart, (pt, tg) => tailOff(pt, tg) >= 7 && pt.z > yf, sOut);
  const sAway = firstS(depart, (pt, tg) => tailOff(pt, tg) >= AWAY, sMouth);
  const sGateIn = firstS(arrive, (pt, tg) => pt.z - tg.z * AXLE <= yf - 1, sGate);
  return { arrive, back, depart, sGate, rIn, rEnter, rBack, rOut, tClear: timeAt(rOut, sClear), tMouth: timeAt(rOut, sMouth), tGate: timeAt(rEnter, sGateIn - sGate), tAway: timeAt(rOut, sAway), fade: 14, rInRoll, rEnterRoll, tGateRoll: timeAt(rEnterRoll, sGateIn - sGate) };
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
  /** ingreso: la cola pasó la barrera de destino */ tGate: number; /** salida: la cola ya está lejos del portón de origen */ tAway: number;
  /** tramo por la calle (para dibujar el recorrido): desde que dobla a la calle hasta que encara el portón de destino */ sRoad: number; sEnd: number;
}
const tcache = new Map<string, TransitRoute>();
/** Dirección (mundo) a lo largo de x local del predio. */
const axisX = (g: SiteGeo): XZ => rotV(1, 0, g.rot);
/** Recorrido de un traslado: sale por el portón de origen, sigue su calle (y la principal si hace falta), pasa los
 *  cruces y rotondas del camino y entra por el portón de destino. Mano derecha. */
export function transitRoute(Wo: Warehouse, go: SiteGeo, Wd: Warehouse, gd: SiteGeo, plan: SitePlan): TransitRoute {
  const key = JSON.stringify([go.street, go.gate, go.rot, go.rz, !!go.head, gd.street, gd.gate, gd.rot, gd.rz, !!gd.head, plan.road.lanes ?? 2, plan.cross.map(c => [c.x, c.round ? 1 : 0])]);
  const hit = tcache.get(key); if (hit) return hit;
  const MP = mainProf(plan); const R = roundR(MP); const cross = (id: string) => plan.cross.find(c => c.id === id)!;
  const laneOf = (st: string) => (st === 'main' ? MP.lane : CROSS.lane);
  const pts: XZ[] = []; const nodes: { c: XZ; R: number; turn: boolean }[] = [];
  /** cruces de la principal con rotonda entre x0 y x1 (se pasan derecho) */
  const along = (x0: number, x1: number) => { const d = Math.sign(x1 - x0);
    for (const c of plan.cross.filter(k => k.round && (k.x - x0) * (k.x - x1) < 0).sort((p, q) => d * (p.x - q.x))) {
      const n = { x: c.x, z: ROAD_Z }; nodes.push({ c: n, R, turn: false }); pts.push(...nodePts(n, { x: d, z: 0 }, MP.lane, { x: d, z: 0 }, MP.lane, R));
    } };
  const turnAt = (c: PlanCross, din: XZ, lin: number, dout: XZ, lout: number) => { const n = { x: c.x, z: ROAD_Z }; const r = c.round ? R : 0; nodes.push({ c: n, R: r, turn: true }); pts.push(...nodePts(n, din, lin, dout, lout, r)); };
  // dirección de viaje al salir (mundo) y al llegar
  let dOut: XZ, dIn: XZ;
  if (go.street === gd.street) {
    if (go.street === 'main') { const d = Math.sign(gd.gate.x - go.gate.x) || 1; dOut = dIn = { x: d, z: 0 }; along(go.gate.x, gd.gate.x); }
    else { const c = cross(go.street); const d = Math.sign(gd.gate.z - go.gate.z) || 1; dOut = dIn = { x: 0, z: d };
      if ((ROAD_Z - go.gate.z) * (ROAD_Z - gd.gate.z) < 0) { const n = { x: c.x, z: ROAD_Z }; const r = c.round ? R : 0; nodes.push({ c: n, R: r, turn: false }); pts.push(...nodePts(n, dOut, CROSS.lane, dOut, CROSS.lane, r)); } }
  } else {
    const xo = go.street === 'main' ? go.gate.x : cross(go.street).x, xd = gd.street === 'main' ? gd.gate.x : cross(gd.street).x;
    const dm = { x: Math.sign(xd - xo) || 1, z: 0 };
    if (go.street === 'main') dOut = dm; else { dOut = { x: 0, z: Math.sign(ROAD_Z - go.gate.z) }; turnAt(cross(go.street), dOut, go.head ? HEAD_LANE : CROSS.lane, dm, MP.lane); }
    along(xo, xd);
    if (gd.street === 'main') dIn = dm; else { dIn = { x: 0, z: Math.sign(gd.gate.z - ROAD_Z) }; turnAt(cross(gd.street), dm, MP.lane, dIn, gd.head ? HEAD_LANE : CROSS.lane); }
  }
  // salida y entrada en coordenadas locales de cada predio
  const yfO = yardFront(Wo), yfD = yardFront(Wd), gxO = go.gx, gxD = gd.gx;
  const dirO = Math.sign(axisX(go).x * dOut.x + axisX(go).z * dOut.z) || 1, dirD = Math.sign(axisX(gd).x * dIn.x + axisX(gd).z * dIn.z) || 1;
  const lo = go.head ? HEAD_LANE : laneOf(go.street), ld = gd.head ? HEAD_LANE : laneOf(gd.street);
  const laneO = go.rz + dirO * lo;
  const P18 = ptW(go, gxO + dirO * 18, laneO), P16 = ptW(gd, gxD - dirD * 16, gd.rz + dirD * ld);
  // en la punta de una transversal: sale y entra de frente por la calle (no a lo largo de x local)
  const lane = (p: XZ, d: XZ, k: number, l: number): XZ => ({ x: p.x + d.x * k + right(d).x * l, z: p.z + d.z * k + right(d).z * l });
  const P18h = go.head ? lane(go.gate, dOut, 18, lo) : P18, P16h = gd.head ? lane(gd.gate, dIn, -16, ld) : P16;
  const exit = go.head ? [ptW(go, gxO, yfO - 5), ptW(go, gxO, yfO + 1.5), lane(go.gate, dOut, 8, lo * 0.8), P18h, lane(go.gate, dOut, 34, lo), lane(go.gate, dOut, Math.abs(ROAD_Z - go.gate.z) - 30, lo)]
    : rounded([{ x: gxO, z: yfO - 7 }, { x: gxO, z: laneO }, { x: gxO + dirO * 18, z: laneO }]).map(q => ptW(go, q.x, q.z)); // arco de radio real (P18 al final)
  const enter = gd.head ? [lane(gd.gate, dIn, -(Math.abs(ROAD_Z - gd.gate.z) - 30), ld), lane(gd.gate, dIn, -34, ld), P16h, lane(gd.gate, dIn, -6, ld * 0.6), ptW(gd, gxD, yfD - 0.5), ptW(gd, gxD, yfD - 3), ptW(gd, gxD, yfD - 6)]
    : rounded([{ x: gxD - dirD * 16, z: gd.rz + dirD * ld }, { x: gxD, z: gd.rz + dirD * ld }, { x: gxD, z: yfD - 6 }]).map(q => ptW(gd, q.x, q.z)); // P16 al principio
  const path = mk(new THREE.CatmullRomCurve3(dedupe([...exit, ...pts, ...enter].map(VV)), false, 'centripetal', 0.5));

  const reach = FRONT - AXLE;
  const sRoad = sNear(path, P18h), sEnd = sNear(path, P16h, sRoad);
  const locD = (pt: THREE.Vector3) => ptL(gd, pt), dirL = (g: SiteGeo, tg: THREE.Vector3) => rotV(tg.x, tg.z, -g.rot);
  const sGate = firstS(path, (pt, tg) => { const l = locD(pt), t = dirL(gd, tg); return t.z < -0.5 && l.z + t.z * reach <= yfD + 0.9; }, sEnd);
  const zones: Zone[] = [{ a: 0, b: sRoad, v: SPEED.turn }, { a: sEnd, b: sGate, v: SPEED.turn }];
  for (const n of nodes) { if (!n.turn && !n.R) continue; const z = zoneNear(path, n.c, n.R ? n.R + 5 : 14, n.R ? SPEED.round : SPEED.turn, sRoad); if (z) zones.push(z); }
  const rDrive = zoned(sGate, zones, SPEED.road, 0, 0);
  const rEnter = chain(prof(path.len - sGate, 0, SPEED.yard, SPEED.yard * 0.7));
  const tail = (sv: number) => poseOn(path, sv);
  let sC = 0; for (; sC < sRoad; sC += 0.2) if (ptL(go, tail(sC)).z >= yfO + 1.5) break;
  const offO = (sv: number) => { const l = ptL(go, tail(sv)); return go.head ? Math.hypot(l.x - gxO, l.z - yfO) * (l.z > yfO ? 1 : 0) : dirO * (l.x - gxO); };
  let sM = sC; for (; sM < sEnd; sM += 0.2) if (offO(sM) >= 7) break;
  let sG = sGate; for (; sG < path.len; sG += 0.2) if (ptL(gd, tail(sG)).z <= yfD - 1) break;
  let sA = sM; for (; sA < sEnd; sA += 0.2) if (offO(sA) >= AWAY) break;
  const r: TransitRoute = { path, rDrive, rEnter, sGate, tClear: timeAt(rDrive, sC), tMouth: timeAt(rDrive, sM), tGate: timeAt(rEnter, Math.min(sG, path.len) - sGate), tAway: timeAt(rDrive, sA), sRoad, sEnd };
  tcache.set(key, r); return r;
}

/** Traslado visto en la calle (DEMO): recorre la principal de punta a punta, del lado del origen hacia el del destino,
 *  y pasa las rotondas. Así aparece y desaparece SOLO en las puntas de la calle, nunca adentro de un patio ni en el
 *  portón de un depósito (pedido del usuario, 9 dic 2026). fade: metros en los que crece / se achica en cada punta. */
export interface PassRoute { path: Path; run: Run; fade: number }
const pcache = new Map<string, PassRoute>();
export function passRoute(plan: SitePlan, dir: 1 | -1): PassRoute {
  const key = JSON.stringify([dir, plan.road.from, plan.road.to, plan.road.lanes ?? 2, plan.cross.map(c => [c.x, c.round ? 1 : 0])]);
  const hit = pcache.get(key); if (hit) return hit;
  const MP = mainProf(plan); const R = roundR(MP); const d = { x: dir, z: 0 }; const lz = ROAD_Z + right(d).z * MP.lane;
  const x0 = dir > 0 ? plan.road.from + END_IN : plan.road.to - END_IN, x1 = dir > 0 ? plan.road.to - END_IN : plan.road.from + END_IN;
  const rounds = plan.cross.filter(c => c.round && (c.x - x0) * (c.x - x1) < 0).sort((p, q) => dir * (p.x - q.x));
  const pts: XZ[] = [{ x: x0, z: lz }]; let x = x0;
  const straight = (xe: number) => { const n = Math.max(1, Math.floor(Math.abs(xe - x) / 20)); for (let i = 1; i <= n; i++) pts.push({ x: x + ((xe - x) * i) / n, z: lz }); x = xe; };
  for (const c of rounds) { straight(c.x - dir * (R + 12)); pts.push(...nodePts({ x: c.x, z: ROAD_Z }, d, MP.lane, d, MP.lane, R)); x = c.x + dir * (R + 12); pts.push({ x, z: lz }); }
  straight(x1);
  const path = mk(new THREE.CatmullRomCurve3(dedupe(pts.map(VV)), false, 'centripetal', 0.5));
  const zones: Zone[] = []; for (const c of rounds) { const z = zoneNear(path, { x: c.x, z: ROAD_Z }, R + 5, SPEED.round); if (z) zones.push(z); }
  const r: PassRoute = { path, run: zoned(path.len, zones, SPEED.road, SPEED.road, SPEED.road), fade: 14 };
  pcache.set(key, r); return r;
}

/* ───────── Validación del plano ───────── */
/** Problemas de un plano antes de guardarlo. error = no se puede guardar; aviso = se puede, pero conviene saberlo. */
export interface PlanIssue { level: 'error' | 'aviso'; text: string }
const hit = (a: Box, b: Box) => a.x0 < b.x1 - 0.01 && b.x0 < a.x1 - 0.01 && a.z0 < b.z1 - 0.01 && b.z0 < a.z1 - 0.01;
export function planIssues(ds: Pick<Dataset, 'warehouses'>, plan: SitePlan): PlanIssue[] {
  const out: PlanIssue[] = []; const P = planOf({ warehouses: ds.warehouses, plan }); const geo = siteGeo(ds, P);
  const { from, to } = P.road; const MP = mainProf(P); const R = roundR(MP), pave = roundPave(MP);
  const cn = (c: PlanCross) => `calle transversal ${P.cross.indexOf(c) + 1}`;
  if (to - from < 160) out.push({ level: 'error', text: 'La calle principal es muy corta: tiene que medir al menos 160.' });
  const S = ds.warehouses.map(W => ({ W, g: geo[W.id], bs: siteBoxes(W, geo[W.id]) }));
  const hitAny = (a: Box[], b: Box[]) => a.some(x => b.some(y => hit(x, y)));
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++)
    if (hitAny(S[i].bs, S[j].bs)) out.push({ level: 'error', text: `${S[i].W.name} y ${S[j].W.name} se superponen: separalos o ponelos en otro lado de la calle.` });
  const mainBox: Box = { x0: from, x1: to, z0: ROAD_Z - MP.hw - WALK, z1: ROAD_Z + MP.hw + WALK };
  for (const { W, g, bs } of S) {
    if (g.street === 'main') {
      if (g.gate.x < from + 30 || g.gate.x > to - 30) out.push({ level: 'error', text: `El portón de ${W.name} queda fuera de la calle o pegado a un extremo: los camiones no tienen por dónde entrar.` });
      else if (bs[0].x0 < from || bs[0].x1 > to) out.push({ level: 'aviso', text: `El terreno de ${W.name} sobresale del extremo de la calle.` });
      for (const c of P.cross) { if (!c.round && c.up <= 12 && c.down <= 12) continue; const need = c.round ? R + 22 : 30; if (Math.abs(g.gate.x - c.x) < need) out.push({ level: 'error', text: `El portón de ${W.name} queda pegado al cruce de la ${cn(c)}${c.round ? ' (rotonda)' : ''}: corré uno de los dos.` }); }
    } else if (g.head) {
      const c = P.cross.find(k => k.id === g.street)!; const len = Math.abs(g.gate.z - ROAD_Z);
      if (len < (c.round ? pave : MP.hw) + 45) out.push({ level: 'error', text: `${W.name} está en la punta de la ${cn(c)}, pero la calle es muy corta: alargala para que los camiones lleguen derecho al portón.` });
      if (bs.some(b => hit(b, mainBox))) out.push({ level: 'error', text: `${W.name} se mete en la calle principal: alargá la ${cn(c)}.` });
    } else {
      const c = P.cross.find(k => k.id === g.street)!; const up = g.gate.z < ROAD_Z; const len = up ? c.up : c.down; const d = Math.abs(g.gate.z - ROAD_Z);
      if (d < (c.round ? pave : MP.hw) + 30 || d > len - 30) out.push({ level: 'error', text: `El portón de ${W.name} queda pegado al cruce o a la punta de la ${cn(c)}: movelo o alargá la calle.` });
      if (bs.some(b => hit(b, mainBox))) out.push({ level: 'error', text: `${W.name} se mete en la calle principal: alejalo del cruce.` });
      const tip = up ? ROAD_Z - len : ROAD_Z + len; if (bs.some(b => (up ? b.z0 < tip : b.z1 > tip))) out.push({ level: 'aviso', text: `El terreno de ${W.name} sobresale de la punta de la ${cn(c)}.` });
    }
  }
  P.cross.forEach((c, i) => {
    if (c.x - CROSS_W / 2 < from + 10 || c.x + CROSS_W / 2 > to - 10) out.push({ level: 'error', text: `La calle transversal ${i + 1} quedó fuera de la calle principal.` });
    if (c.round && (c.x - pave < from + 20 || c.x + pave > to - 20)) out.push({ level: 'error', text: `La rotonda de la calle transversal ${i + 1} queda pegada a un extremo de la calle principal.` });
    for (const [s, len] of [[-1, c.up], [1, c.down]] as const) {
      if (len <= 12) continue;
      const arm = { x0: c.x - CROSS.hw - WALK, x1: c.x + CROSS.hw + WALK, z0: s < 0 ? ROAD_Z - len : ROAD_Z + MP.hw, z1: s < 0 ? ROAD_Z - MP.hw : ROAD_Z + len };
      for (const { W, bs } of S) if (bs.some(b => hit(arm, b))) out.push({ level: 'error', text: `La calle transversal ${i + 1} atraviesa ${W.name}.` });
    }
    if (c.round) { const rb = { x0: c.x - pave, x1: c.x + pave, z0: ROAD_Z - pave, z1: ROAD_Z + pave };
      for (const { W, bs } of S) if (bs.some(b => hit(rb, b) && circleHits(c.x, ROAD_Z, pave, b))) out.push({ level: 'error', text: `La rotonda de la calle transversal ${i + 1} pisa ${W.name}.` }); }
    P.cross.forEach((d, j) => { const need = (c.round ? pave : CROSS.hw + 3) + (d.round ? pave : CROSS.hw + 3) + 6; if (j > i && Math.abs(c.x - d.x) < need) out.push({ level: 'error', text: `Las calles transversales ${i + 1} y ${j + 1} están demasiado juntas.` }); });
  });
  // edificios del predio: no pueden pisar calles ni depósitos (la muralla sí cruza calles: ahí lleva portón)
  const crossBoxes = P.cross.flatMap(c => ([[-1, c.up], [1, c.down]] as const).filter(([, l]) => l > 12).map(([sg, len]) => ({ x0: c.x - CROSS.hw - WALK, x1: c.x + CROSS.hw + WALK, z0: sg < 0 ? ROAD_Z - len : ROAD_Z, z1: sg < 0 ? ROAD_Z : ROAD_Z + len })));
  (P.props ?? []).forEach((p, i) => {
    const nm = propName(p, P.props!); const pb = propBox(p);
    for (const { W, bs } of S) if (bs.some(b => hit(b, pb))) out.push({ level: p.kind === 'muralla' ? 'aviso' : 'error', text: `${nm} pisa ${W.name}.` });
    if (p.kind !== 'muralla' && [mainBox, ...crossBoxes].some(r => hit(r, pb))) out.push({ level: 'error', text: `${nm} queda sobre una calle: corrélo.` });
    (P.props ?? []).forEach((q, j) => { if (j > i && ![p.kind, q.kind].some(k => k === 'muralla' || k === 'pasto') && hit(pb, propBox(q))) out.push({ level: 'aviso', text: `${nm} y ${PROP_NAME[q.kind].toLowerCase()} se superponen.` }); });
  });
  const byEnd = new Map<string, string[]>(); for (const { W, g } of S) { const k = `${g.end.x},${g.end.z}`; byEnd.set(k, [...(byEnd.get(k) ?? []), W.name]); }
  for (const names of byEnd.values()) if (names.length > 1) out.push({ level: 'aviso', text: `${names.join(' y ')} usan la misma punta de calle: en la simulación DEMO sus camiones pueden cruzarse en la calle.` });
  return out;
}
/** Nombre para mostrar: "Fábrica", o "Fábrica 2" si hay más de una. */
export const propName = (p: PlanProp, all: PlanProp[]) => { const same = all.filter(q => q.kind === p.kind); return PROP_NAME[p.kind] + (same.length > 1 ? ` ${same.indexOf(p) + 1}` : ''); };
export const PROP_NAME: Record<PlanProp['kind'], string> = { corporativo: 'Edificio corporativo', fabrica: 'Almacén de fábrica', muralla: 'Muralla', pasto: 'Pasto', tanque: 'Tanque de agua', bobinas: 'Bobinas de chapa', camiones: 'Camiones estacionados' };
/** Medidas por defecto de cada elemento al agregarlo. */
export const PROP_SIZE: Record<PlanProp['kind'], { w: number; d: number }> = { corporativo: { w: 26, d: 16 }, fabrica: { w: 64, d: 46 }, muralla: { w: 90, d: 0.8 }, pasto: { w: 30, d: 20 }, tanque: { w: 3.4, d: 3.4 }, bobinas: { w: 14, d: 8 }, camiones: { w: 15, d: 24 } };
/** Giro en 3D de un elemento del predio: 90° si va girado y 180° más si su frente mira al otro lado. */
export const propRot = (p: PlanProp, plan?: SitePlan) => (p.kind === 'tanque' ? 0 : (p.rot90 ? Math.PI / 2 : 0) + (propFlip(p, plan) ? Math.PI : 0));
/** Hacia dónde mira el frente en el plano (x a la derecha, z hacia abajo). Sin girar, hacia +z. */
export const propFront = (p: PlanProp, plan?: SitePlan) => { const k = propFlip(p, plan) ? -1 : 1; return p.rot90 ? { x: k, z: 0 } : { x: 0, z: k }; };
/** ¿El frente mira al lado opuesto? Si el usuario no lo eligió, el almacén de fábrica pone sus muelles hacia la calle
 *  más cercana (pedido del usuario, 6 dic 2026): girado, hacia la transversal más próxima; sin girar, hacia la principal. */
export function propFlip(p: PlanProp, plan?: SitePlan): boolean {
  if (p.flip !== undefined || !plan || p.kind !== 'fabrica') return !!p.flip;
  if (!p.rot90) return p.z > ROAD_Z;
  const b = propBox(p); let best = Infinity, flip = false;
  for (const c of plan.cross) {
    if (p.z < ROAD_Z - c.up - 20 || p.z > ROAD_Z + c.down + 20) continue;
    const dR = c.x - b.x1, dL = b.x0 - c.x;
    if (dR >= -2 && dR < best) { best = dR; flip = false; }
    if (dL >= -2 && dL < best) { best = dL; flip = true; }
  }
  return flip;
}
/** Almacén de fábrica: fondo del patio que tiene delante (maniobra y acopio); el resto es el galpón. */
/** Piso de la fábrica 2 sobre la calle (dato del usuario: unos 5 m; está en una subida). La fábrica 1 va a nivel de andén. */
export const FACTORY_LEVEL = 5;
export const propLevel = (p: PlanProp) => (p.kind === 'fabrica' ? p.level ?? FACTORY_LEVEL : 0);
export const factoryApron = (d: number) => Math.min(24, Math.max(Math.min(14, d - 10), d * 0.45));
/** Rectángulo (mundo) que ocupa un elemento del predio. */
/** Rectángulo que encierran las murallas (al menos una horizontal y una vertical), o null. Adentro el piso es gris
 *  y las calles también (pedidos del usuario, 9 y 10 dic 2026). */
export function enclosure(plan: SitePlan): Box | null {
  const wb = (plan.props ?? []).filter(p => p.kind === 'muralla').map(propBox);
  if (wb.length < 2 || !wb.some(b => b.x1 - b.x0 > b.z1 - b.z0) || !wb.some(b => b.z1 - b.z0 > b.x1 - b.x0)) return null;
  const e = { x0: Math.min(...wb.map(b => b.x0)) + 0.4, x1: Math.max(...wb.map(b => b.x1)) - 0.4, z0: Math.min(...wb.map(b => b.z0)) + 0.4, z1: Math.max(...wb.map(b => b.z1)) - 0.4 };
  return e.x1 - e.x0 > 20 && e.z1 - e.z0 > 20 ? e : null;
}
export function propBox(p: PlanProp): Box { const w = p.rot90 ? p.d : p.w, d = p.rot90 ? p.w : p.d; return { x0: p.x - w / 2, x1: p.x + w / 2, z0: p.z - d / 2, z1: p.z + d / 2 }; }
/** Huecos de la muralla donde la cruza una calle (en su eje, desde el centro): ahí va el portón. */
export function wallGaps(p: PlanProp, plan: SitePlan): [number, number][] {
  const half = p.w / 2; const out: [number, number][] = []; const MP = mainProf(plan);
  if (p.rot90) { // muralla vertical: la cruza la principal
    if (p.x > plan.road.from && p.x < plan.road.to && Math.abs(ROAD_Z - p.z) < half) out.push([ROAD_Z - p.z - MP.hw - WALK, ROAD_Z - p.z + MP.hw + WALK]);
  } else for (const c of plan.cross) { // horizontal: la cruzan las transversales
    if (Math.abs(c.x - p.x) >= half) continue; const inUp = c.up > 0 && p.z < ROAD_Z && p.z > ROAD_Z - c.up, inDown = c.down > 0 && p.z > ROAD_Z && p.z < ROAD_Z + c.down;
    if (inUp || inDown) out.push([c.x - p.x - CROSS.hw - WALK, c.x - p.x + CROSS.hw + WALK]);
  }
  // acceso para camiones (pedido del usuario, 9 dic 2026: "pasan encima de la muralla"): donde la huella que barre un
  // camión al doblar en un cruce toca la muralla, el portón se abre hasta cubrirla. Un camión de 18,6 m no puede doblar
  // sin barrer la esquina; en la realidad el portón de un predio sobre la calle se hace igual de ancho.
  const b = propBox(p), m = 0.35;
  for (const o of turnSweep(plan)) {
    const r = p.rot90 ? clipRange(o, 'x', b.x0 - m, b.x1 + m) : clipRange(o, 'z', b.z0 - m, b.z1 + m); if (!r) continue;
    out.push(p.rot90 ? [r[0] - p.z - 0.6, r[1] - p.z + 0.6] : [r[0] - p.x - 0.6, r[1] - p.x + 0.6]);
  }
  const cut = out.map(([a, b]) => [Math.max(-half, a), Math.min(half, b)] as [number, number]).filter(([a, b]) => b - a > 0.05).sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = []; for (const g of cut) { const l = merged[merged.length - 1]; if (l && g[0] <= l[1] + 1.5) l[1] = Math.max(l[1], g[1]); else merged.push([...g] as [number, number]); }
  return merged.filter(([a, b]) => b - a > 1);
}
/** Rectángulo de un camión (cola + rumbo) como 4 esquinas (mundo), con un margen a cada lado. */
/** ¿Se tocan dos polígonos convexos? (ejes separadores) */
export function polyHit(A: XZ[], B: XZ[]) {
  // descarte rápido: círculos que contienen a cada polígono (casi todos los pares están lejos). Sin reservar memoria:
  // se llama cientos de miles de veces al buscar turnos y un pico de cálculo se ve como un tirón en la animación.
  const ca = circ(A), ax = cx, az = cz, cb = circ(B), dx = cx - ax, dz = cz - az;
  if (dx * dx + dz * dz > (ca + cb) * (ca + cb)) return false;
  return !(sepAxis(A, A, B) || sepAxis(B, A, B));
}
let cx = 0, cz = 0;
function circ(P: XZ[]) { let x = 0, z = 0; for (const q of P) { x += q.x; z += q.z; } x /= P.length; z /= P.length; let r = 0; for (const q of P) r = Math.max(r, (q.x - x) * (q.x - x) + (q.z - z) * (q.z - z)); cx = x; cz = z; return Math.sqrt(r); }
function sepAxis(P: XZ[], A: XZ[], B: XZ[]) {
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length]; const nx = -(b.z - a.z), nz = b.x - a.x;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const q of A) { const v = q.x * nx + q.z * nz; if (v < a0) a0 = v; if (v > a1) a1 = v; }
    for (const q of B) { const v = q.x * nx + q.z * nz; if (v < b0) b0 = v; if (v > b1) b1 = v; }
    if (a1 < b0 || b1 < a0) return true;
  }
  return false;
}
export function truckCorners(q: { x: number; z: number; h: number }, m = 0): XZ[] {
  const fx = Math.sin(q.h), fz = Math.cos(q.h), w = 2.5 * TOY / 2 + m, l0 = -m, l1 = FRONT + m;
  return [[l0, -w], [l1, -w], [l1, w], [l0, w]].map(([l, s]) => ({ x: q.x + fx * l + fz * s, z: q.z + fz * l - fx * s }));
}
/** Rango (en el otro eje) de un polígono convexo recortado a la franja ax ∈ [lo, hi]; null si no la toca. */
function clipRange(poly: XZ[], ax: 'x' | 'z', lo: number, hi: number): [number, number] | null {
  const o: 'x' | 'z' = ax === 'x' ? 'z' : 'x'; let P = poly;
  for (const [k, sg] of [[lo, 1], [hi, -1]] as const) {
    const Q: XZ[] = []; const inside = (q: XZ) => sg * (q[ax] - k) >= 0;
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length];
      if (inside(a)) Q.push(a); if (inside(a) !== inside(b)) { const t = (k - a[ax]) / (b[ax] - a[ax]); Q.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }); } }
    P = Q; if (!P.length) return null;
  }
  return [Math.min(...P.map(q => q[o])), Math.max(...P.map(q => q[o]))];
}
const sweepCache = new Map<string, XZ[][]>();
/** Huella de los camiones al doblar en cada cruce simple (sin rotonda): rectángulos del camión cada 0,5 m en todos los
 *  giros entre la principal y cada tramo de transversal, con los carriles que usan los recorridos (transversal y punta). */
export function turnSweep(plan: SitePlan): XZ[][] {
  const key = JSON.stringify([plan.road, plan.cross]); const hit = sweepCache.get(key); if (hit) return hit;
  const MP = mainProf(plan); const out: XZ[][] = [];
  for (const c of plan.cross) { if (c.round) continue; const J = { x: c.x, z: ROAD_Z };
    for (const sg of [-1, 1] as const) { if ((sg < 0 ? c.up : c.down) <= 0) continue; const dS = { x: 0, z: sg }, dD = { x: 0, z: -sg };
      for (const dm of [{ x: 1, z: 0 }, { x: -1, z: 0 }]) for (const ln of [CROSS.lane, HEAD_LANE]) {
        for (const [din, lin, dout, lout] of [[dm, MP.lane, dS, ln], [dD, ln, dm, MP.lane]] as const) {
          const pts = nodePts(J, din, lin, dout, lout, 0); if (pts.length < 2) continue;
          const a = pts[0], z = pts[pts.length - 1]; const ext = [{ x: a.x - din.x * 12, z: a.z - din.z * 12 }, ...pts, { x: z.x + dout.x * 12, z: z.z + dout.z * 12 }];
          const path = mk(new THREE.CatmullRomCurve3(dedupe(ext.map(VV)), false, 'centripetal', 0.5));
          for (let s = 0; s <= path.len; s += 0.5) out.push(truckCorners(poseOn(path, s)));
        }
      }
    }
  }
  if (sweepCache.size > 20) sweepCache.clear(); sweepCache.set(key, out); return out;
}
/** ¿El círculo (cx, cz, r) toca el rectángulo? */
function circleHits(cx: number, cz: number, r: number, b: Box) {
  const x = clamp(cx, b.x0, b.x1), z = clamp(cz, b.z0, b.z1); return (x - cx) ** 2 + (z - cz) ** 2 < r * r - 0.01;
}
