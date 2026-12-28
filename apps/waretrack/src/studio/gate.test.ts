/* Portón de la muralla a medida (Ajustes → Predio 3D). */
import { describe, expect, it, vi } from 'vitest';
import { demoDataset } from '../domain/seed';
import type { Dataset, SitePlan } from '../domain/types';
import { planFromFile, planToFile } from '../data/planFile';
import { dockedOf, transitSim, transitsOf, truckDrive, truckSim } from '../scene/sim';
import { STANDARD_PLAN } from '../scene/standardPlan';
import { GATE, polyHit, propBox, siteGeo, toWorld, truckCorners, wallGaps } from '../scene/yard';
import * as ops from './planOps';

/* night.tsx dibuja sus texturas al cargarse (necesita navegador) */
vi.mock('../scene/night', () => ({ lampLayout: () => ({ posts: [], walls: [] }) }));

const base = demoDataset('2026-12-24'), WALL = 'pmxah5kgm'; const ctx = (plan: SitePlan) => ops.ctxOf(base.warehouses, plan), wall = (plan: SitePlan) => plan.props!.find(q => q.id === WALL)!;
const span = (plan: SitePlan) => { const [g] = wallGaps(wall(plan), plan); return g[1] - g[0]; }; const c0 = ctx(STANDARD_PLAN), fit = ops.gateFit(c0, wall(STANDARD_PLAN));
const angosto = (plan: SitePlan) => ops.avisosOf(ctx(plan)).filter(a => a.text.includes('no cubre el paso'));

describe('portón de la muralla', () => {
  it('ajustado a los camiones queda mucho más angosto y ninguno toca el muro', () => {
    expect(span(STANDARD_PLAN)).toBeGreaterThan(60); expect(span(fit)).toBeLessThan(30); expect(angosto(fit)).toEqual([]);
    const ds: Dataset = { ...base, plan: fit }, geo = siteGeo(ds), q = wall(fit), b = propBox(q), [g] = wallGaps(q, fit);
    const muros = [[b.x0, q.x + g[0]], [q.x + g[1], b.x1]].map(([a, z]) => [{ x: a, z: b.z0 }, { x: z, z: b.z0 }, { x: z, z: b.z1 }, { x: a, z: b.z1 }]); let choques = 0;
    for (let now = 0; now < 1200; now += 0.5) {
      for (const w of ds.warehouses.map(x => x.id)) for (const t of dockedOf(ds, w)) { const s = truckSim(t, ds, now); if (s.phase !== 'fuera' && muros.some(m => polyHit(m, truckCorners(toWorld(geo[w], truckDrive(s)!))))) choques++; }
      for (const t of transitsOf(ds)) { const s = transitSim(t, ds, now); if (s.phase !== 'fuera' && muros.some(m => polyHit(m, truckCorners(truckDrive(s)!)))) choques++; }
    }
    expect(choques).toBe(0);
  });
  it('cambia de ancho sin dejar afuera a los camiones, y avisa si no entran', () => {
    const c = ctx(fit); const ancho = ops.gateWide(c, wall(fit), 40); expect(span(ancho)).toBeCloseTo(40, 1); expect(angosto(ancho)).toEqual([]);
    const chico = ops.gateWide(c, wall(fit), 10); expect(span(chico)).toBeCloseTo(10, 1); expect(angosto(chico)).toHaveLength(1); expect(angosto(chico)[0].on[0]).toEqual({ kind: 'prop', id: WALL });
  });
  it('al arrastrar una punta la otra queda quieta, y nunca deja la calle afuera', () => {
    const c = ctx(fit), q = wall(fit), [g] = wallGaps(q, fit); const p = ops.gateEdge(c, q, 0, 'b', g[1] + 9), [n] = wallGaps(wall(p), p); expect(n[0]).toBeCloseTo(g[0], 0); expect(n[1]).toBeCloseTo(g[1] + 9, 0);
    const m = ops.gateEdge(c, q, 0, 'b', -500), k = ops.gatesOf(ctx(m), wall(m)); expect(k).toHaveLength(1); expect(span(m)).toBeGreaterThanOrEqual(GATE.min - 0.05);
  });
  it('se guarda en el archivo y vuelve a automático', () => {
    const p = ops.upProp(ctx(fit), WALL, { gateH: 5 }); const r = planFromFile(planToFile(p), base.warehouses); expect(JSON.stringify(r)).toContain('"gateH":5'); expect(JSON.stringify(r)).toContain(`"gateW":${wall(p).gateW}`);
    const a = ops.upProp(ctx(p), WALL, { gateW: undefined, gateDx: undefined, gateH: undefined }); expect(ops.samePlan(a, STANDARD_PLAN)).toBe(true);
  });
});
