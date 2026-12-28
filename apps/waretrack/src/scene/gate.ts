/* Portón de la muralla: cuánto lugar usan de verdad los camiones al pasar (24 dic 2026).
 * El ancho automático (yard.wallGaps) cubre cualquier giro posible en el cruce y queda muy ancho; esto mira solo los
 * recorridos que se usan: los de cada muelle de los depósitos y el del camión de la Fábrica. Sirve para "Ajustar a los
 * camiones" y para avisar si el portón elegido queda angosto. */
import type { PlanProp, SitePlan, Warehouse } from '../domain/types';
import { factoryAccess, factoryOps } from './props';
import { TOY, clipRange, dockRoute, poseOn, propBox, propLevel, propRot, siteGeo, toWorld, truckCorners, wallStreets, type XZ } from './yard';

const MARGIN = 0.6, cache = new Map<string, [number, number][]>();
/** Por cada calle que cruza la muralla (mismo orden que wallStreets): tramo que necesita abierto, sobre el eje del muro. */
export function gateNeed(whs: Warehouse[], plan: SitePlan, p: PlanProp): [number, number][] {
  const streets = wallStreets(p, plan); if (!streets.length) return [];
  const key = JSON.stringify([plan.road, plan.cross, plan.sites, (plan.props ?? []).filter(q => q.kind === 'fabrica'), p.x, p.z, p.w, p.rot90, whs.map(w => [w.id, w.layout.docks])]); const hit = cache.get(key); if (hit) return hit;
  const b = propBox(p), o = p.rot90 ? p.z : p.x, need = streets.map(s => [s.at - s.hw, s.at + s.hw] as [number, number]);
  const add = (c: XZ[]) => {
    // sin margen a lo ancho del muro: un camión que pasa por la avenida al lado de la muralla no cuenta
    const r = p.rot90 ? clipRange(c, 'x', b.x0, b.x1) : clipRange(c, 'z', b.z0, b.z1); if (!r) return;
    const x0 = r[0] - o - MARGIN, x1 = r[1] - o + MARGIN; if (x1 < -p.w / 2 || x0 > p.w / 2) return;
    const m = (x0 + x1) / 2; let k = 0; streets.forEach((s, i) => { if (Math.abs(s.at - m) < Math.abs(streets[k].at - m)) k = i; }); if (Math.abs(streets[k].at - m) > 40) return;
    need[k] = [Math.min(need[k][0], x0), Math.max(need[k][1], x1)];
  };
  const geo = siteGeo({ warehouses: whs, plan });
  for (const W of whs) for (let d = 0; d < W.layout.docks; d++) { const R = dockRoute(W, d, geo[W.id]); for (const path of [R.arrive, R.depart]) for (let s = 0; s <= path.len; s += 0.6) add(truckCorners(toWorld(geo[W.id], poseOn(path, s)))); }
  for (const f of plan.props ?? []) if (f.kind === 'fabrica') {
    const acc = factoryAccess(f, plan); if (!acc) continue; const ops = factoryOps(f.w, f.d, propLevel(f), acc), G = { x: f.x, z: f.z, rot: propRot(f, plan) } as never, AX = 2.15 * TOY;
    for (const l of [ops.arrive, ops.depart]) for (let t = 0; t <= l.T; t += 0.1) { const q = l.at(t); add(truckCorners(toWorld(G, { x: q.x - Math.sin(q.h) * AX, z: q.z - Math.cos(q.h) * AX, h: q.h }))); }
  }
  const out = need.map(([a, c]) => [Math.max(-p.w / 2, a), Math.min(p.w / 2, c)] as [number, number]);
  if (cache.size > 40) cache.clear(); cache.set(key, out); return out;
}
