/* Reglas para editar el plano del predio, sin interfaz: cada función recibe el plano y devuelve otro. Las usa el editor 3D
 * de Ajustes (salieron del editor en 2D que había antes, con el mismo comportamiento). Medidas de ESCENA, no reales. */
import type { PlanCross, PlanLamp, PlanProp, PlanSide, PlanSite, PropKind, SitePlan, Warehouse } from '../domain/types';
import { CROSS, GATE, PROP_NAME, PROP_SIZE, ROAD_Z, SITE_BACK, TOWER_DX, WALK, gateLX, gateMax, lotSides, mainProf, planIssues, planOf, propBox, propFlip, propName, roadZ, roundPave, siteBoxes, siteGeo, wallGaps, wallStreets, yardFront, type Box, type PlanIssue, type SiteGeo } from '../scene/yard';
import { lampLayout } from '../scene/night';
import { propShadows } from '../scene/props';
import { gateNeed } from '../scene/gate';

export const ROAD_MAX = 400, ROAD_MIN_LEN = 160, ARM_MAX = 230;
export const snap = (v: number, s = 1) => Math.round(v / s) * s;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const samePlan = (a: SitePlan, b: SitePlan) => a === b || JSON.stringify(a) === JSON.stringify(b);
export const PROP_MIN: Record<PropKind, { w: number; d: number }> = { corporativo: { w: 10, d: 8 }, fabrica: { w: 20, d: 14 }, muralla: { w: 10, d: 0.8 }, pasto: { w: 4, d: 4 }, tanque: { w: 3.4, d: 3.4 }, bobinas: { w: 4, d: 3 }, camiones: { w: 12, d: 22 } };

export type Sel = { kind: 'site' | 'cross' | 'prop' | 'lamp'; id: string } | { kind: 'road'; id: 'road' };
export const sameSel = (a: Sel | null, b: Sel | null) => a === b || (!!a && !!b && a.kind === b.kind && a.id === b.id);
/** Un plano con todo lo que se calcula de él. */
export interface Ctx { whs: Warehouse[]; plan: SitePlan; /** lo que se dibuja: un depósito apoyado en un tramo sin largo vuelve a la principal */ eff: SitePlan; geo: Record<string, SiteGeo>; hw: number }
export const ctxOf = (whs: Warehouse[], plan: SitePlan): Ctx => { const eff = planOf({ warehouses: whs, plan }); return { whs, plan, eff, geo: siteGeo({ warehouses: whs }, eff), hw: mainProf(plan).hw }; };
export const propsOf = (c: Ctx) => c.plan.props ?? [];
/** Tramos de una transversal con largo: donde puede apoyarse un depósito. */
export const armsOf = (c: PlanCross) => ([[-1, c.up], [1, c.down]] as const).filter(([, l]) => l > 0);
/** Local del predio → plano. */
export const ptW = (g: SiteGeo, x: number, z: number) => ({ x: g.x + x * Math.cos(g.rot) + z * Math.sin(g.rot), z: g.z - x * Math.sin(g.rot) + z * Math.cos(g.rot) });
let nid = 0; const newId = (k: string) => k + Date.now().toString(36) + (nid++).toString(36);

/* ───────── Depósitos ───────── */
export const upSite = (c: Ctx, id: string, p: Partial<PlanSite>): SitePlan => ({ ...c.plan, sites: { ...c.plan.sites, [id]: clean({ ...(c.plan.sites[id] ?? c.eff.sites[id]), ...p }) } });
/** Sin claves "undefined": el plano se compara y se guarda como texto. */
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
export const upCross = (c: Ctx, id: string, p: Partial<PlanCross>): SitePlan => ({ ...c.plan, cross: c.plan.cross.map(x => (x.id === id ? clean({ ...x, ...p }) : x)) });

/** Ubicación más cercana para el centro (cx, cz): la principal (arriba o abajo), un tramo de transversal (a su izquierda o
 *  derecha) o su punta. La calle actual tiene preferencia (6 u) para que no salte de una a otra en el límite. */
export function placeAt(c: Ctx, W: Warehouse, cx: number, cz: number): Partial<PlanSite> {
  const cur = c.eff.sites[W.id].street ?? 'main'; const rzM = roadZ(W, c.hw), rzC = roadZ(W, CROSS.hw);
  let best: { score: number; p: Partial<PlanSite> } = { score: Math.abs(Math.abs(cz - ROAD_Z) - rzM) - (cur === 'main' ? 6 : 0), p: { street: undefined, at: undefined, cside: undefined, head: undefined, x: snap(clamp(cx, -ROAD_MAX, ROAD_MAX)), side: cz < ROAD_Z ? 'arriba' : 'abajo' } };
  for (const k of c.plan.cross) for (const [sg, len] of armsOf(k)) {
    const at = cz - ROAD_Z; if (sg * at < 0 || Math.abs(at) > len + 10) continue;
    const score = Math.abs(Math.abs(cx - k.x) - rzC) - (cur === k.id ? 6 : 0);
    if (score < best.score) best = { score, p: { street: k.id, head: undefined, cside: cx < k.x ? 'izq' : 'der', at: snap(clamp(at, sg < 0 ? -len : 0, sg < 0 ? 0 : len)) } };
  }
  // en la punta de un tramo: el depósito queda más allá del final de la calle, con el portón de frente a ella
  for (const k of c.plan.cross) for (const [sg, len] of armsOf(k)) {
    const tip = ROAD_Z + sg * len; const hx = k.x + sg * gateLX(W, c.eff.sites[W.id]), hz = tip + sg * yardFront(W);
    const dist = Math.hypot(cx - hx, cz - hz); if (dist > 45) continue;
    const score = dist * 0.5 - 3 - (cur === k.id && c.eff.sites[W.id].head ? 6 : 0);
    if (score < best.score) best = { score, p: { street: k.id, head: true, cside: undefined, at: sg } };
  }
  return best.p;
}
/** Lleva el centro de un depósito hacia (cx, cz). En la punta de una transversal, mientras siga a la altura de la punta, se
 *  mueve la calle entera con él. */
export function moveSite(c: Ctx, W: Warehouse, cx: number, cz: number): SitePlan {
  const s = c.eff.sites[W.id]; const k = s.head ? c.plan.cross.find(x => x.id === s.street) : undefined;
  if (k) { const sg = (s.at ?? -1) < 0 ? -1 : 1; const hz = ROAD_Z + sg * (sg < 0 ? k.up : k.down) + sg * yardFront(W);
    if (Math.abs(cz - hz) < 45) return upCross(c, k.id, { x: snap(clamp(cx - sg * gateLX(W, s), -ROAD_MAX, ROAD_MAX)) }); }
  return upSite(c, W.id, placeAt(c, W, cx, cz));
}
/** Corre el portón a lo largo del frente (x local). En la punta de una transversal el depósito queda quieto y la calle lo sigue. */
export function moveGate(c: Ctx, W: Warehouse, lx: number): SitePlan {
  const s = c.eff.sites[W.id]; const gx = clamp(snap(lx), -gateMax(W), gateMax(W)); if (gx === gateLX(W, s)) return c.plan;
  const next = upSite(c, W.id, { gate: undefined, gateX: gx }); const k = s.head && s.street ? c.plan.cross.find(x => x.id === s.street) : undefined; if (!k) return next;
  const sg = (s.at ?? -1) < 0 ? -1 : 1; // centro = calle + sg·portón: el centro queda, la calle se corre
  return { ...next, cross: next.cross.map(x => (x.id === k.id ? { ...x, x: clamp(c.geo[W.id].x - sg * gx, -ROAD_MAX, ROAD_MAX) } : x)) };
}
export const setGate = (c: Ctx, W: Warehouse, side: 'izq' | 'der') => moveGate(c, W, (side === 'izq' ? -1 : 1) * gateMax(W));
/** Pasa un depósito a la principal o a una transversal (a mitad de su tramo más largo, del lado donde está). */
export function siteToStreet(c: Ctx, W: Warehouse, street: string): SitePlan {
  const g = c.geo[W.id];
  if (street === 'main') return upSite(c, W.id, { street: undefined, at: undefined, cside: undefined, head: undefined, x: snap(clamp(g.x, -ROAD_MAX, ROAD_MAX)) });
  const k = c.plan.cross.find(x => x.id === street); if (!k) return c.plan; const up = k.up >= k.down;
  return upSite(c, W.id, { street, head: undefined, cside: g.x < k.x ? 'izq' : 'der', at: snap(up ? -k.up * 0.6 : k.down * 0.6, 5) });
}
export function siteHead(c: Ctx, W: Warehouse, head: boolean): SitePlan {
  const s = c.eff.sites[W.id], k = c.plan.cross.find(x => x.id === s.street); if (!k || head === !!s.head) return c.plan; const at = s.at ?? 0;
  if (head) return upSite(c, W.id, { head: true, cside: undefined, at: at < 0 || !k.down ? -1 : 1 });
  const len = at < 0 ? k.up : k.down; return upSite(c, W.id, { head: undefined, cside: 'der', at: (at < 0 ? -1 : 1) * snap(len * 0.6, 5) });
}
export function siteArm(c: Ctx, W: Warehouse, v: PlanSide): SitePlan {
  const s = c.eff.sites[W.id], k = c.plan.cross.find(x => x.id === s.street); if (!k) return c.plan; const at = s.at ?? 0, len = v === 'arriba' ? k.up : k.down, sg = v === 'arriba' ? -1 : 1;
  if (len <= 0 || (at < 0 ? -1 : 1) === sg) return c.plan; return upSite(c, W.id, { at: s.head ? sg : sg * Math.min(Math.abs(at) || len * 0.6, len) });
}
/** El tanque de un depósito deja de estar atado a su esquina y pasa a ser un tanque libre del predio. */
export function freeTower(c: Ctx, W: Warehouse): { plan: SitePlan; id: string; x: number; z: number } | null {
  const t = towerAt(c, W); if (!t) return null; const id = newId('p'); const x = snap(t.x), z = snap(t.z);
  const plan = upSite(c, W.id, { tower: null }); return { plan: { ...plan, props: [...propsOf(c), { id, kind: 'tanque', x, z, ...PROP_SIZE.tanque }] }, id, x, z };
}
export const towerAt = (c: Ctx, W: Warehouse) => { const g = c.geo[W.id], b = W.layout.building; return g.tower ? ptW(g, (g.tower === 'izq' ? -1 : 1) * (b.w / 2 + TOWER_DX), b.d / 2 + 4) : null; };

/* ───────── Calles ───────── */
/** Mueve una transversal: si un depósito está en su punta, queda quieto y su portón se desliza por el frente siguiendo la
 *  calle; recién cuando el portón llega a una punta del frente, el depósito acompaña a la calle. */
export function slideCross(c: Ctx, id: string, p: Partial<PlanCross>): SitePlan {
  const next = upCross(c, id, p); if (p.x === undefined) return next; const sites = { ...c.plan.sites };
  for (const W of c.whs) { const s = c.eff.sites[W.id]; if (!s.head || s.street !== id) continue;
    const sg = (s.at ?? -1) < 0 ? -1 : 1; sites[W.id] = clean({ ...sites[W.id], gate: undefined, gateX: clamp(Math.round(sg * (c.geo[W.id].x - p.x)), -gateMax(W), gateMax(W)) }); }
  return { ...next, sites };
}
export const armLen = (v: number) => { const l = snap(clamp(v, 0, ARM_MAX), 5); return l < 15 ? 0 : l; };
export const slideEnd = (c: Ctx, which: 'from' | 'to', x: number): SitePlan => { const r = c.plan.road, v = snap(clamp(x, -ROAD_MAX, ROAD_MAX), 5); return { ...c.plan, road: which === 'from' ? { ...r, from: Math.min(v, r.to - ROAD_MIN_LEN) } : { ...r, to: Math.max(v, r.from + ROAD_MIN_LEN) } }; };
/** Corre la calle principal con sus depósitos y transversales: en la escena todo cuelga de ella, así que se corre el resto al revés. */
export const moveRoad = (c: Ctx, dx: number, dz: number): SitePlan => (dx || dz ? { ...c.plan, props: propsOf(c).map(q => ({ ...q, x: q.x - dx, z: q.z - dz })) } : c.plan);
export const setLanes = (c: Ctx, four: boolean): SitePlan => ({ ...c.plan, road: clean({ ...c.plan.road, lanes: four ? (4 as const) : undefined }) });
export function addCross(c: Ctx, x: number): { plan: SitePlan; id: string } { const id = newId('c'); return { plan: { ...c.plan, cross: [...c.plan.cross, { id, x: snap(clamp(x, -ROAD_MAX, ROAD_MAX)), up: 120, down: 0 }] }, id }; }
/** Los depósitos que daban a la calle que se quita vuelven a la principal. */
export const delCross = (c: Ctx, id: string): SitePlan => ({ ...c.plan, cross: c.plan.cross.filter(k => k.id !== id), sites: Object.fromEntries(Object.entries(c.plan.sites).map(([k, v]) => [k, v.street === id ? clean({ x: c.geo[k] ? snap(c.geo[k].x) : v.x, side: v.side, tower: v.tower, gate: v.gate, gateX: v.gateX }) : v])) });

/* ───────── Portón de la muralla ───────── */
/** Portones de una muralla, uno por calle que la cruza: eje de la calle, abertura actual y la que necesitan los camiones. */
export function gatesOf(c: Ctx, q: PlanProp): { at: number; g: [number, number]; need: [number, number] }[] {
  const st = q.kind === 'muralla' ? wallStreets(q, c.plan) : []; if (!st.length) return []; const gs = wallGaps(q, c.plan), need = gateNeed(c.whs, c.plan, q);
  return st.flatMap((s, i) => { const g = gs.find(([a, b]) => s.at >= a && s.at <= b); return g ? [{ at: s.at, g, need: need[i] }] : []; });
}
const put1 = (n: number) => Math.round(n * 10) / 10;
/** Portón a medida entre dos puntos del eje del muro. */
export const gateTo = (c: Ctx, q: PlanProp, at: number, a: number, b: number): SitePlan => { const w = put1(clamp(b - a, GATE.min, q.w)), lim = w / 2 - GATE.min / 2; return upProp(c, q.id, { gateW: w, gateDx: put1(clamp((a + b) / 2 - at, -lim, lim)) }); };
/** Justo lo que usan los camiones (con varias calles, la que más pide), redondeado hacia arriba. */
export function gateFit(c: Ctx, q: PlanProp): SitePlan { const l = gatesOf(c, q); if (!l.length) return c.plan; const a = Math.min(...l.map(k => k.need[0] - k.at)), b = Math.max(...l.map(k => k.need[1] - k.at)), m = (a + b) / 2, w = Math.ceil(b - a + 0.2); return gateTo(c, q, 0, m - w / 2, m + w / 2); }
/** Otro ancho: se agranda o achica alrededor de donde está, sin dejar afuera a los camiones mientras entren. */
export function gateWide(c: Ctx, q: PlanProp, w: number): SitePlan { const k = gatesOf(c, q)[0]; if (!k) return c.plan; const m = (k.g[0] + k.g[1]) / 2, lo = k.need[1] - w / 2, hi = k.need[0] + w / 2; const x = lo <= hi ? clamp(m, lo, hi) : (k.need[0] + k.need[1]) / 2; return gateTo(c, q, k.at, x - w / 2, x + w / 2); }
/** Arrastrar una punta: la otra queda quieta. x = punto sobre el eje del muro. */
export function gateEdge(c: Ctx, q: PlanProp, i: number, side: 'a' | 'b', x: number): SitePlan { const k = gatesOf(c, q)[i]; if (!k) return c.plan; const h = q.w / 2, m = GATE.min / 2, v = put1(clamp(x, -h, h)); return side === 'a' ? gateTo(c, q, k.at, Math.min(v, k.g[1] - GATE.min, k.at - m), k.g[1]) : gateTo(c, q, k.at, k.g[0], Math.max(v, k.g[0] + GATE.min, k.at + m)); }

/* ───────── Elementos del predio ───────── */
export const upProp = (c: Ctx, id: string, p: Partial<PlanProp>): SitePlan => ({ ...c.plan, props: propsOf(c).map(q => (q.id === id ? clean({ ...q, ...p }) : q)) });
export const atProp = (x: number, z: number) => ({ x: snap(clamp(x, -ROAD_MAX - 100, ROAD_MAX + 100)), z: snap(clamp(z, ROAD_Z - 330, ROAD_Z + 330)) });
export const addProp = (c: Ctx, kind: PropKind, x: number, z: number, finish?: 'gris', more: Partial<PlanProp> = {}): { plan: SitePlan; id: string } => { const id = newId('p'); return { plan: { ...c.plan, props: [...propsOf(c), clean({ id, kind, ...atProp(x, z), ...PROP_SIZE[kind], finish, ...more })] }, id }; };
export const sizeProp = (q: PlanProp, x: number, z: number): Partial<PlanProp> => {
  const m = PROP_MIN[q.kind], ax = Math.abs(x - q.x) * 2, az = Math.abs(z - q.z) * 2; const along = q.rot90 ? az : ax, across = q.rot90 ? ax : az;
  return q.kind === 'muralla' ? { w: snap(clamp(along, m.w, 600)) } : { w: snap(clamp(along, m.w, 300)), d: snap(clamp(across, m.d, 300)) };
};
/** Próxima orientación: 90° para todos; el almacén de fábrica da la vuelta completa (frente abajo → izq → arriba → der). */
export const nextRot = (c: Ctx, q0: PlanProp) => { const q = { ...q0, flip: propFlip(q0, c.plan) }; return q.kind !== 'fabrica' ? { rot90: !q.rot90, flip: !!q.flip }
  : !q.rot90 && !q.flip ? { rot90: true, flip: true } : q.rot90 && q.flip ? { rot90: false, flip: true } : !q.rot90 ? { rot90: true, flip: false } : { rot90: false, flip: false }; };
const withProp = (c: Ctx, q: PlanProp): SitePlan => ({ ...c.plan, props: propsOf(c).map(x => (x.id === q.id ? q : x)) });
/** Lugares alrededor, del más cercano al más lejano (hasta 60). */
const NUDGE = Array.from({ length: 41 * 41 }, (_, i) => ({ dx: ((i % 41) - 20) * 3, dz: (Math.floor(i / 41) - 20) * 3 })).sort((a, b) => Math.hypot(a.dx, a.dz) - Math.hypot(b.dx, b.dz));
/** ¿Pisa una calle o un depósito? Lo mismo que revisa planIssues para un elemento, sin recorrer todo lo demás. */
function propFree(q: PlanProp, block: Box[]) { const b = propBox(q); return !block.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.z0 < o.z1 && b.z1 > o.z0); }
function blocks(c: Ctx, id: string): Box[] {
  const P = c.eff, hw = c.hw + WALK; const out: Box[] = [{ x0: P.road.from, x1: P.road.to, z0: ROAD_Z - hw, z1: ROAD_Z + hw }, ...c.whs.flatMap(W => siteBoxes(W, c.geo[W.id]))];
  for (const k of P.cross) for (const [sg, len] of armsOf(k)) if (len > 12) out.push({ x0: k.x - CROSS.hw - WALK, x1: k.x + CROSS.hw + WALK, z0: sg < 0 ? ROAD_Z - len : ROAD_Z, z1: sg < 0 ? ROAD_Z : ROAD_Z + len });
  for (const q of propsOf(c)) if (q.id !== id && q.kind !== 'muralla' && q.kind !== 'pasto') out.push(propBox(q));
  return out;
}
/** El mismo elemento en el lugar libre más cercano, o null si no hay uno cerca. La muralla puede cruzar calles. */
export function nearestFree(c: Ctx, q: PlanProp): PlanProp | null {
  if (q.kind === 'muralla') return q; const bl = blocks(c, q.id); for (const { dx, dz } of NUDGE) { const n = { ...q, x: q.x + dx, z: q.z + dz }; if (propFree(n, bl)) return n; } return null;
}
/** Gira 90° sobre su centro; si así pisa algo, se corre al lugar libre más cercano. */
export function rotProp(c: Ctx, q: PlanProp, o = nextRot(c, q)): SitePlan {
  const base = clean({ ...q, rot90: o.rot90 || undefined, flip: q.kind === 'fabrica' ? o.flip : o.flip || undefined }); // el almacén guarda la elección (si no, mira solo a su calle)
  return withProp(c, nearestFree(c, base) ?? base);
}
export const fixProp = (c: Ctx, id: string): SitePlan | null => { const q = propsOf(c).find(x => x.id === id), n = q && nearestFree(c, q); return n && n !== q ? withProp(c, n) : null; };
export function copyProp(c: Ctx, id: string): { plan: SitePlan; id: string } | null {
  const q = propsOf(c).find(x => x.id === id); if (!q) return null; const b = propBox(q); const nid2 = newId('p'); const n0 = { ...q, id: nid2, x: q.x + Math.min(40, b.x1 - b.x0 + 4) };
  const n = nearestFree({ ...c, plan: { ...c.plan, props: [...propsOf(c), n0] } }, n0) ?? n0; return { plan: { ...c.plan, props: [...propsOf(c), n] }, id: nid2 };
}
export const delProp = (c: Ctx, id: string): SitePlan => ({ ...c.plan, props: propsOf(c).filter(q => q.id !== id) });

/* ───────── Faroles ───────── */
/** Sin plan.lamps se muestran los automáticos (esquinas y puntas de calle); al tocar uno pasan a ser una lista propia. */
export function lampsOf(c: Ctx): PlanLamp[] {
  if (c.plan.lamps) return c.plan.lamps; const { lamps: _l, ...rest } = c.eff; void _l;
  return lampLayout(rest, c.geo, c.whs).posts.map((q, i) => ({ id: 'a' + i, x: Math.round(q.x * 10) / 10, z: Math.round(q.z * 10) / 10 }));
}
export const atLamp = (x: number, z: number) => ({ x: snap(clamp(x, -ROAD_MAX - 100, ROAD_MAX + 100), 0.5), z: snap(clamp(z, ROAD_Z - 330, ROAD_Z + 330), 0.5) });
export const upLamp = (c: Ctx, id: string, p: Partial<PlanLamp>): SitePlan => ({ ...c.plan, lamps: lampsOf(c).map(l => (l.id === id ? { ...l, ...p } : l)) });
export const addLamp = (c: Ctx, x: number, z: number): { plan: SitePlan; id: string } => { const id = newId('l'); return { plan: { ...c.plan, lamps: [...lampsOf(c), { id, ...atLamp(x, z) }] }, id }; };
export const delLamp = (c: Ctx, id: string): SitePlan => ({ ...c.plan, lamps: lampsOf(c).filter(l => l.id !== id) });
export const autoLamps = (c: Ctx): SitePlan => { const { lamps: _l, ...rest } = c.plan; void _l; return rest; };

/* ───────── Alineación ───────── */
/** Línea de alineación: x o z fijos, y de dónde a dónde se dibuja. */
export interface Guide { axis: 'x' | 'z'; at: number; from: number; to: number }
/** Imán: si un borde o el centro del elemento queda a menos de `tol` del borde o el centro de otro, se alinea con él. */
export function magnet(c: Ctx, q: PlanProp, tol: number): { x: number; z: number; guides: Guide[] } {
  const b = propBox(q), others = [...propsOf(c).filter(o => o.id !== q.id).map(propBox), ...c.whs.map(W => lotBox(W, c.geo[W.id]))];
  const near = (a0: number, a1: number, o0: (o: Box) => number, o1: (o: Box) => number) => { let best: { d: number; at: number; o: Box } | null = null; const mine = [(a0 + a1) / 2, a0, a1];
    for (const o of others) { const t = [(o0(o) + o1(o)) / 2, o0(o), o1(o)]; mine.forEach((m, i) => t.forEach((v, j) => { if ((i === 0) !== (j === 0)) return; const d = v - m; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d) - 1e-6)) best = { d, at: v, o }; })); }
    return best as { d: number; at: number; o: Box } | null; };
  const gx = near(b.x0, b.x1, o => o.x0, o => o.x1), gz = near(b.z0, b.z1, o => o.z0, o => o.z1);
  const x = q.x + (gx?.d ?? 0), z = q.z + (gz?.d ?? 0); const nb = propBox({ ...q, x, z }); const guides: Guide[] = [];
  if (gx) guides.push({ axis: 'x', at: gx.at, from: Math.min(nb.z0, gx.o.z0), to: Math.max(nb.z1, gx.o.z1) });
  if (gz) guides.push({ axis: 'z', at: gz.at, from: Math.min(nb.x0, gz.o.x0), to: Math.max(nb.x1, gz.o.x1) });
  return { x, z, guides };
}

/* ───────── Volúmenes para tocar y resaltar ───────── */
export interface Vol extends Box { h: number }
export interface Shape { sel: Sel; name: string; /** cajas en el mundo; la primera es la huella en el piso */ vols: Vol[]; /** parte: el tanque de un depósito */ part?: 'tower' }
const lotBox = (W: Warehouse, g: SiteGeo): Box => { const b = W.layout.building, [l, r] = lotSides(W, g.tower); return world(g, -b.w / 2 - l, b.w / 2 + r, -b.d / 2 - SITE_BACK, yardFront(W)); };
const world = (g: SiteGeo, x0: number, x1: number, z0: number, z1: number): Box => { const p = [ptW(g, x0, z0), ptW(g, x1, z0), ptW(g, x0, z1), ptW(g, x1, z1)]; return { x0: Math.min(...p.map(v => v.x)), x1: Math.max(...p.map(v => v.x)), z0: Math.min(...p.map(v => v.z)), z1: Math.max(...p.map(v => v.z)) }; };
export const whShort = (W: Warehouse) => W.name.replace(/^Depósito /, '');
export function shapesOf(c: Ctx): Shape[] {
  const out: Shape[] = []; const { from, to } = c.plan.road, P = mainProf(c.plan);
  out.push({ sel: { kind: 'road', id: 'road' }, name: 'Calle principal', vols: [{ x0: from, x1: to, z0: ROAD_Z - c.hw - WALK, z1: ROAD_Z + c.hw + WALK, h: 0 }] });
  c.plan.cross.forEach((k, i) => { const pv = k.round ? roundPave(P) : CROSS.hw + WALK; const vols: Vol[] = armsOf(k).filter(([, l]) => l > c.hw).map(([s, l]) => ({ x0: k.x - CROSS.hw - WALK, x1: k.x + CROSS.hw + WALK, z0: s < 0 ? ROAD_Z - l : ROAD_Z + c.hw, z1: s < 0 ? ROAD_Z - c.hw : ROAD_Z + l, h: 0.02 }));
    if (k.round || !vols.length) vols.push({ x0: k.x - pv, x1: k.x + pv, z0: ROAD_Z - pv, z1: ROAD_Z + pv, h: 0.02 }); out.push({ sel: { kind: 'cross', id: k.id }, name: `Calle transversal ${i + 1}`, vols }); });
  const all = propsOf(c), tall = new Map<string, Vol[]>();
  for (const q of all) tall.set(q.id, propShadows({ ...c.plan, props: [q] }).map(s => ({ x0: s.x - s.w / 2, x1: s.x + s.w / 2, z0: s.z - s.d / 2, z1: s.z + s.d / 2, h: s.h })));
  for (const q of all) { const b = propBox(q), wall = q.kind === 'muralla'; const foot = wall ? { x0: b.x0 - (q.rot90 ? 0.6 : 0), x1: b.x1 + (q.rot90 ? 0.6 : 0), z0: b.z0 - (q.rot90 ? 0 : 0.6), z1: b.z1 + (q.rot90 ? 0 : 0.6) } : b;
    out.push({ sel: { kind: 'prop', id: q.id }, name: propName(q, all), vols: [{ ...foot, h: q.kind === 'pasto' ? 0.05 : q.kind === 'bobinas' ? 2 : q.kind === 'camiones' ? 5 : 0.06 }, ...(tall.get(q.id) ?? [])] }); }
  for (const W of c.whs) { const g = c.geo[W.id], b = W.layout.building; out.push({ sel: { kind: 'site', id: W.id }, name: W.name, vols: [{ ...lotBox(W, g), h: 0.06 }, { ...world(g, -b.w / 2, b.w / 2, -b.d / 2, b.d / 2), h: b.h + 1.5 }] });
    const t = towerAt(c, W); if (t) out.push({ sel: { kind: 'site', id: W.id }, name: `Tanque de ${whShort(W)}`, part: 'tower', vols: [{ x0: t.x - 1.7, x1: t.x + 1.7, z0: t.z - 1.7, z1: t.z + 1.7, h: 19 }] }); }
  for (const l of lampsOf(c)) out.push({ sel: { kind: 'lamp', id: l.id }, name: 'Farol', vols: [{ x0: l.x - 0.9, x1: l.x + 0.9, z0: l.z - 0.9, z1: l.z + 0.9, h: 8 }] });
  return out;
}
/** Primer volumen que toca un rayo (o, d): qué es y en qué punto. */
export function hitShapes(shapes: Shape[], o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }): { shape: Shape; p: { x: number; y: number; z: number } } | null {
  let best: { t: number; shape: Shape } | null = null;
  for (const s of shapes) for (const v of s.vols) {
    let a = 0, b = Infinity; const ax: [number, number, number, number][] = [[o.x, d.x, v.x0, v.x1], [o.y, d.y, 0, Math.max(v.h, 0.001)], [o.z, d.z, v.z0, v.z1]];
    for (const [p, k, lo, hi] of ax) { if (Math.abs(k) < 1e-9) { if (p < lo || p > hi) { b = -1; break; } continue; } let t0 = (lo - p) / k, t1 = (hi - p) / k; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); b = Math.min(b, t1); }
    if (a <= b && (!best || a < best.t - 1e-6)) best = { t: a, shape: s };
  }
  return best && { shape: best.shape, p: { x: o.x + d.x * best.t, y: o.y + d.y * best.t, z: o.z + d.z * best.t } };
}

/* ───────── Avisos ───────── */
export interface Aviso extends PlanIssue { /** elementos de los que habla */ on: Sel[] }
/** Los avisos del plano con los elementos que nombran, para poder ir a ellos con un clic. */
export function avisosOf(c: Ctx): Aviso[] {
  const names: [string, Sel][] = [...propsOf(c).map((q): [string, Sel] => [propName(q, propsOf(c)), { kind: 'prop', id: q.id }]), ...c.whs.map((W): [string, Sel] => [W.name, { kind: 'site', id: W.id }]), ...c.plan.cross.map((k, i): [string, Sel] => [`transversal ${i + 1}`, { kind: 'cross', id: k.id }])].sort((a, b) => b[0].length - a[0].length) as [string, Sel][];
  const angosto = propsOf(c).filter(q => q.kind === 'muralla' && q.gateW !== undefined).flatMap((q): Aviso[] => { const k = gatesOf(c, q).find(k => k.g[0] > k.need[0] + 0.05 || k.g[1] < k.need[1] - 0.05); return k ? [{ level: 'aviso', text: `El portón de ${propName(q, propsOf(c)).toLowerCase()} no cubre el paso de los camiones: al doblar van a rozar el muro. Necesitan ${Math.ceil(k.need[1] - k.need[0])} m.`, on: [{ kind: 'prop', id: q.id }] }] : []; });
  return [...planIssues({ warehouses: c.whs }, c.plan).map(i => {
    let t = i.text.toLowerCase(); const on: { at: number; s: Sel }[] = [];
    for (const [n, s] of names) { const at = t.search(new RegExp(n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\wáéíóú]| \\d)')); if (at >= 0) { on.push({ at, s }); t = t.slice(0, at) + '·'.repeat(n.length) + t.slice(at + n.length); } }
    if (!on.length) on.push({ at: 0, s: { kind: 'road', id: 'road' } });
    return { ...i, on: on.sort((a, b) => a.at - b.at).map(o => o.s) };
  }), ...angosto];
}
export { PROP_NAME };
