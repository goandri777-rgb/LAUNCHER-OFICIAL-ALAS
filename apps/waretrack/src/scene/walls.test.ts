/* Diagnóstico: camiones contra murallas y contra otros camiones sobre el plano real del usuario (9 dic 2026). */
import { describe, expect, it } from 'vitest';
import { demoDataset } from '../domain/seed';
import type { Dataset, SitePlan } from '../domain/types';
import { dockedOf, transitSim, transitsOf, truckDrive, truckSim, type Drive } from './sim';
import { FRONT, TOY, propBox, propLevel, propRot, siteGeo, toWorld, wallGaps, type Box } from './yard';
import { factoryAccess, factoryOps } from './props';
import { dispatcher, simTrucks } from './dispatch';
import { receptionAt, receptionFits, receptionPlan } from './reception';

const USER: SitePlan = JSON.parse('{"road":{"from":-235,"to":85},"cross":[{"id":"cmx9gyzan","x":-186,"up":0,"down":0},{"id":"cmxahjj84","x":-67,"up":145,"down":0}],"sites":{"CEN":{"x":-80,"side":"arriba","tower":null,"street":"cmxahjj84","at":-1,"head":true,"gateX":-23},"LSB":{"x":-177,"side":"arriba","tower":null}},"props":[{"id":"pmxah5kgm","kind":"muralla","x":-10,"z":56,"w":183,"d":0.8},{"id":"pmxahix2c","kind":"muralla","x":-101,"z":-56,"w":220,"d":0.8,"finish":"gris","rot90":true},{"id":"pmxahl7mc","kind":"pasto","x":-41,"z":45,"w":34,"d":16},{"id":"pmxahr061","kind":"fabrica","x":-25,"z":-16,"w":98,"d":68,"rot90":true},{"id":"pmxai1jpn","kind":"tanque","x":-90,"z":-79,"w":3.4,"d":3.4},{"id":"pmxai2dmj","kind":"muralla","x":13,"z":-55,"w":218,"d":0.8,"rot90":true},{"id":"pmxg23rtq","kind":"bobinas","x":-46,"z":46,"w":16,"d":12},{"id":"pmxg2g4qp","kind":"muralla","x":-44,"z":-166,"w":113,"d":0.8,"finish":"gris"},{"id":"pmxg2kr9i","kind":"corporativo","x":-22,"z":-74,"w":26,"d":16}]}');

/** Tramos macizos de muralla (sin los huecos de portón). */
export function wallBoxes(plan: SitePlan): Box[] {
  const out: Box[] = [];
  for (const p of plan.props ?? []) if (p.kind === 'muralla') {
    const b = propBox(p); const half = p.w / 2; let a = -half;
    const cuts = [...wallGaps(p, plan), [half, half] as [number, number]];
    for (const [g0, g1] of cuts) { if (g0 - a > 0.05) out.push(p.rot90 ? { x0: b.x0, x1: b.x1, z0: p.z + a, z1: p.z + g0 } : { x0: p.x + a, x1: p.x + g0, z0: b.z0, z1: b.z1 }); a = g1; }
  }
  return out;
}
type OB = { c: number[]; ax: number[][]; h: number[] };
const truckBox = (d: { x: number; z: number; h: number }, m = 0): OB => { const L = FRONT - 0.4, Wd = 2.5 * TOY / 2 - m; const fx = Math.sin(d.h), fz = Math.cos(d.h); return { c: [d.x + fx * L / 2, d.z + fz * L / 2], ax: [[fx, fz], [fz, -fx]], h: [L / 2 - m, Wd] }; };
const aabb = (b: Box): OB => ({ c: [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2], ax: [[1, 0], [0, 1]], h: [(b.x1 - b.x0) / 2, (b.z1 - b.z0) / 2] });
export function sat(A: OB, B: OB) {
  for (const ax of [...A.ax, ...B.ax]) {
    const proj = (X: OB) => X.ax.reduce((r, v, i) => r + Math.abs(v[0] * ax[0] + v[1] * ax[1]) * X.h[i], 0);
    if (Math.abs((B.c[0] - A.c[0]) * ax[0] + (B.c[1] - A.c[1]) * ax[1]) > proj(A) + proj(B)) return false;
  }
  return true;
}
export const hitsWall = (d: { x: number; z: number; h: number }, walls: Box[]) => walls.find(w => sat(truckBox(d, 0.15), aabb(w)));

describe('plano del usuario: murallas', () => {
  const ds: Dataset = { ...demoDataset('2026-12-04'), plan: USER };
  const geo = siteGeo(ds); const walls = wallBoxes(USER);
  function actors(now: number) {
    const out: { id: string; ph: string; d: Drive }[] = [];
    for (const w of ds.warehouses.map(x => x.id)) for (const t of dockedOf(ds, w)) { const s = truckSim(t, ds, now); out.push({ id: t.plate, ph: s.phase, d: toWorld(geo[w], truckDrive(s)!) }); }
    for (const t of transitsOf(ds)) { const s = transitSim(t, ds, now); out.push({ id: t.number, ph: s.phase, d: truckDrive(s)! }); }
    return out;
  }
  it('ningún camión atraviesa una muralla', () => {
    const hits: string[] = []; const seen = new Set<string>();
    for (let now = 0; now < 2400; now += 0.25) for (const a of actors(now)) {
      if (a.ph === 'fuera' || a.d.fade < 0.5) continue; const w = hitsWall(a.d, walls);
      if (w) { const k = a.id + a.ph; if (!seen.has(k)) { seen.add(k); hits.push(`t=${now} ${a.id}(${a.ph}) x=${a.d.x.toFixed(1)} z=${a.d.z.toFixed(1)} h=${(a.d.h * 57.3).toFixed(0)} muro x${w.x0.toFixed(1)}..${w.x1.toFixed(1)} z${w.z0.toFixed(1)}..${w.z1.toFixed(1)}`); } }
    }
    expect(hits).toEqual([]);
  });
  it('dos camiones nunca se pisan', () => {
    const hits: string[] = [];
    for (let now = 0; now < 2400; now += 0.25) {
      const xs = actors(now).filter(a => a.ph !== 'fuera' && a.d.fade > 0.5);
      for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) if (sat(truckBox(xs[i].d, 0.2), truckBox(xs[j].d, 0.2))) hits.push(`t=${now} ${xs[i].id}(${xs[i].ph}) × ${xs[j].id}(${xs[j].ph})`);
    }
    expect(hits.slice(0, 6)).toEqual([]);
  });
  it('el camión de fábrica tiene turno: no se cruza con ningún camión ni pisa la muralla', () => {
    const p = USER.props!.find(x => x.kind === 'fabrica')!; const acc = factoryAccess(p, USER); expect(acc).not.toBeNull();
    const o = factoryOps(p.w, p.d, propLevel(p), acc); const G = { x: p.x, z: p.z, rot: propRot(p, USER) } as never; const AX = 2.15 * TOY;
    const put = (q: { x: number; z: number; h: number }) => toWorld(G, { x: q.x - Math.sin(q.h) * AX, z: q.z - Math.cos(q.h) * AX, h: q.h });
    const D = dispatcher({ arrive: o.arrive, depart: o.depart, work: o.work, next: prev => prev.A + o.cycle, place: put, others: t => simTrucks(ds, geo, t) });
    const hits: string[] = []; let cycles = 0;
    for (let now = 0; now < 2400; now += 0.25) {
      const sl = D.at(now); if (!sl) continue; const t = now - sl.A; if (Math.abs(t) < 0.01) cycles++;
      const fade = Math.min(1, t / 1, Math.max(0, (sl.end - now) / 1.5)); if (fade < 0.5) continue;
      const Tk = now < sl.A + o.arrive.T ? o.arrive.at(t) : now < sl.D ? o.arrive.at(o.arrive.T) : o.depart.at(now - sl.D); const me = put(Tk);
      for (const a of actors(now)) if (a.ph !== 'fuera' && a.d.fade > 0.5 && sat(truckBox(me, 0.2), truckBox(a.d, 0.2))) hits.push(`t=${now} fábrica × ${a.id}(${a.ph})`);
      const w = hitsWall(me, walls); if (w) hits.push(`t=${now} fábrica × muro x${w.x0.toFixed(1)}..${w.x1.toFixed(1)}`);
    }
    expect(hits.slice(0, 6)).toEqual([]); expect(D.slots.filter(x => x.A < 2400).length).toBeGreaterThan(3);
  });
  it('recepción en Central: el camión con carpa tiene turno y el montacargas nunca se cruza con un camión', () => {
    const W = ds.warehouses.find(w => w.id === 'CEN')!; const g = geo.CEN; expect(receptionFits(W, g)).toBe(true);
    const P = receptionPlan(W, g, ds); const hits: string[] = []; let parked = 0, maxPal = 0;
    for (let now = 0; now < 2400; now += 0.25) {
      const S = receptionAt(P, now); maxPal = Math.max(maxPal, S.pallets.length);
      const others = actors(now).filter(a => a.ph !== 'fuera' && a.d.fade > 0.5);
      if (S.truck && S.truck.fade > 0.5) { const me = toWorld(g, S.truck); if (S.slot && now > S.slot.A + P.arrive.T && now < S.slot.D) parked++;
        for (const a of others) if (sat(truckBox(me, 0.2), truckBox(a.d, 0.2))) hits.push(`t=${now} carpa × ${a.id}(${a.ph})`);
        const w = hitsWall(me, walls); if (w) hits.push(`t=${now} carpa × muro`); }
      // montacargas con su pallet: 2,6 de ancho, de 2,5 atrás a 4,8 adelante
      const F = S.fork; const fx = Math.sin(F.h), fz = Math.cos(F.h); const c = toWorld(g, { x: F.x + fx * 1.15, z: F.z + fz * 1.15, h: F.h });
      const fb = { c: [c.x, c.z], ax: [[Math.sin(c.h), Math.cos(c.h)], [Math.cos(c.h), -Math.sin(c.h)]], h: [3.65, 1.3] };
      for (const a of others) if (sat(fb, truckBox(a.d, 0))) hits.push(`t=${now} montacargas × ${a.id}(${a.ph})`);
    }
    expect(hits.slice(0, 6)).toEqual([]); expect(parked).toBeGreaterThan(100); expect(maxPal).toBeGreaterThanOrEqual(5);
    expect(P.disp.slots.filter(x => x.A < 2400).length).toBeGreaterThanOrEqual(2);
    expect(P.disp.slots[0].D, 'el primer camión no queda esperando para salir').toBeLessThan(P.work + 120);
  });
});
