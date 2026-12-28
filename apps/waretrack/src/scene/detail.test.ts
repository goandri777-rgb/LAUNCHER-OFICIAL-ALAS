/* Nada del detalle del predio puede quedar en el camino de un camión (28 dic 2026): señales y cordones, contra los recorridos. */
import { describe, expect, it } from 'vitest';
import { demoDataset } from '../domain/seed';
import type { Dataset } from '../domain/types';
import { curbRuns, signSpots } from './detail';
import { factoryAccess, factoryOps } from './props';
import { STANDARD_PLAN } from './standardPlan';
import { CROSS, ROAD_Z, TOY, dockRoute, gateSpan, mainProf, passRoute, polyHit, poseOn, propLevel, propRot, siteGeo, toLocal, toWorld, transitRoute, truckCorners, type XZ } from './yard';

const plan = STANDARD_PLAN, ds: Dataset = { ...demoDataset('2026-12-04'), plan }, geo = siteGeo(ds), spots = signSpots(plan, geo);
const box = (x: number, z: number, h = 0.4): XZ[] => [{ x: x - h, z: z - h }, { x: x + h, z: z - h }, { x: x + h, z: z + h }, { x: x - h, z: z + h }];
/** huella (mundo) de todos los camiones que dibuja la escena: cada muelle, el de la Fábrica, traslados y los que pasan de largo */
const sweep: XZ[][] = [];
for (const W of ds.warehouses) for (let d = 0; d < W.layout.docks; d++) { const R = dockRoute(W, d, geo[W.id]);
  for (const [p, rev] of [[R.arrive, false], [R.back, true], [R.depart, false]] as const) for (let s = 0; s <= p.len; s += 0.6) sweep.push(truckCorners(toWorld(geo[W.id], poseOn(p, s, rev)))); }
for (const f of plan.props!.filter(q => q.kind === 'fabrica')) { const o = factoryOps(f.w, f.d, propLevel(f), factoryAccess(f, plan)), G = { x: f.x, z: f.z, rot: propRot(f, plan) } as never, AX = 2.15 * TOY;
  for (const l of [o.arrive, o.depart]) for (let t = 0; t <= l.T; t += 0.1) { const q = l.at(t); sweep.push(truckCorners(toWorld(G, { x: q.x - Math.sin(q.h) * AX, z: q.z - Math.cos(q.h) * AX, h: q.h }))); } }
for (const dir of [1, -1] as const) { const p = passRoute(plan, dir).path; for (let s = 0; s <= p.len; s += 1) sweep.push(truckCorners(poseOn(p, s))); }
const [A, B] = ds.warehouses; for (const [a, b] of [[A, B], [B, A]]) { const p = transitRoute(a, geo[a.id], b, geo[b.id], plan).path; for (let s = 0; s <= p.len; s += 0.6) sweep.push(truckCorners(poseOn(p, s))); }

const hit = (q: XZ[]) => sweep.some(p => polyHit(p, q));

describe('detalle del predio fuera del camino de los camiones', () => {
  it('las señales no pisan calzadas, portones ni recorridos', () => {
    expect(spots.length).toBeGreaterThan(4); expect(hit(box(-67, 0))).toBe(true); // control: en medio de la transversal sí hay camiones
    const { hw } = mainProf(plan);
    for (const s of spots) { const id = `${s.kind} ${s.x} ${s.z}`;
      expect(Math.abs(s.z - ROAD_Z), id).toBeGreaterThan(hw + 0.4);
      for (const c of plan.cross) if (s.z > ROAD_Z - c.up && s.z < ROAD_Z + c.down) expect(Math.abs(s.x - c.x), id).toBeGreaterThan(CROSS.hw + 0.4);
      expect(hit(box(s.x, s.z)), id).toBe(false); }
    for (const W of ds.warehouses) { const g = geo[W.id], [a, b] = gateSpan(W, g, Array.from({ length: W.layout.docks }, (_, i) => i));
      for (const s of spots) { const l = toLocal(g, { x: s.x, z: s.z, h: 0 }); expect(l.z < g.rz && l.z > 0 && l.x > a - 0.4 && l.x < b + 0.4, `${s.kind} en el portón de ${W.id}`).toBe(false); } }
  });
  it('ningún camión se sube a un tramo con cordón', () => {
    const bad: string[] = []; const runs = curbRuns(plan, geo); expect(runs.length).toBeGreaterThan(2);
    for (const r of runs) for (let u = r.a; u <= r.b; u += 1) { const v = r.at + r.out * 0.055, [x, z] = r.ax === 'x' ? [u, v] : [v, u]; if (hit(box(x, z, 0.07))) bad.push(`${x.toFixed(0)}/${z.toFixed(1)}`); }
    expect(bad).toEqual([]);
  });
});
