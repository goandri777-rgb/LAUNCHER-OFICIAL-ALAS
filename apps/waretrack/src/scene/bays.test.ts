/* Los pallets y montacargas que se ven frente a los muelles libres no pueden estar en el camino de un camión. */
import { describe, expect, it } from 'vitest';
import { demoDataset } from '../domain/seed';
import type { Dataset } from '../domain/types';
import { apronLayout } from './apron';
import { baysOf, parkSpot, REACH, stageSpots, yardPlan } from './bays';
import { receptionAt, receptionFits, receptionFor } from './reception';
import { dockedOf, truckDrive, truckSim } from './sim';
import { USER_PLAN } from './testPlan';
import { basicPlan, FRONT, TOY, siteGeo } from './yard';

interface OB { n: string; c: number[]; ax: number[][]; h: number[] }
const box = (n: string, x: number, z: number, hx: number, hz: number, h = 0): OB => ({ n, c: [x, z], ax: [[Math.cos(h), -Math.sin(h)], [Math.sin(h), Math.cos(h)]], h: [hx, hz] });
const truck = (d: { x: number; z: number; h: number }) => box('camión', d.x + Math.sin(d.h) * (FRONT - 0.4) / 2, d.z + Math.cos(d.h) * (FRONT - 0.4) / 2, 1.25 * TOY, (FRONT - 0.4) / 2, d.h);
const fork = (f: { x: number; z: number; h: number }, n = 'montacargas') => box(n, f.x + Math.sin(f.h) * (REACH - 1.6) / 2, f.z + Math.cos(f.h) * (REACH - 1.6) / 2, 0.65 * TOY, (REACH + 1.2 + 2.8) / 2, f.h);
const hit = (A: OB, B: OB) => [...A.ax, ...B.ax].every(ax => { const pr = (X: OB) => X.ax.reduce((r, v, i) => r + Math.abs(v[0] * ax[0] + v[1] * ax[1]) * X.h[i], 0); return Math.abs((B.c[0] - A.c[0]) * ax[0] + (B.c[1] - A.c[1]) * ax[1]) < pr(A) + pr(B); });

describe('muelles libres: montacargas y pallets fuera del camino de los camiones', () => {
  for (const [name, plan] of [['plano básico', basicPlan(demoDataset('2026-12-04'))], ['plano del usuario', USER_PLAN]] as const) it(name, () => {
    const ds: Dataset = { ...demoDataset('2026-12-04'), ...(plan ? { plan } : {}) }; const geo = siteGeo(ds); const bad = new Set<string>();
    for (const W of ds.warehouses) {
      const g = geo[W.id], B = baysOf(W, g, ds); expect(B.ops, W.id).not.toBeNull(); expect(B.stage, W.id).not.toBeNull(); const Y = yardPlan(W, g, B.ops!);
      const still = [...stageSpots(W, g, B.stage!).map(s => box('pallet en espera', s.x, s.z, 1.3, 1.1)), ...Y.spots.map(s => box('pallet del patio', s.x, s.z, 1.3, 1.1, s.h)), ...[0, 1].map(i => { const q = parkSpot(W, i); return fork({ ...q, h: -Math.PI / 2 }, 'estacionado'); }),
        ...apronLayout(W, true).areas.map(a => box('playa', (a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2, (a.x1 - a.x0) / 2, (a.z1 - a.z0) / 2))];
      const rec = receptionFits(W, g) ? receptionFor(W, g, ds) : null; const docked = dockedOf(ds, W.id);
      for (let i = 0; i < still.length; i++) for (let j = i + 1; j < still.length; j++) if (hit(still[i], still[j])) bad.add(`${W.id} ${still[i].n} / ${still[j].n}`);
      for (let t = 0; t < 900; t += 0.5) {
        const mv = docked.map(k => truckDrive(truckSim(k, ds, t))).filter(d => d && d.fade > 0).map(d => truck(d!)); const F = fork(Y.at(t).fork);
        if (rec) { const S = receptionAt(rec, t); if (S.truck && S.truck.fade > 0) mv.push(truck(S.truck)); mv.push(fork(S.fork, 'montacargas de recepción')); }
        for (const m of mv) { if (hit(m, F)) bad.add(`${W.id} ${m.n} / montacargas`); for (const s of still) if (hit(m, s)) bad.add(`${W.id} ${m.n} / ${s.n}`); }
        for (const s of still) if (s.n !== 'pallet del patio' && hit(F, s)) bad.add(`${W.id} montacargas / ${s.n}`);
      }
    }
    expect([...bad]).toEqual([]);
  }, 30000);
  it('el ciclo es continuo: ni el montacargas ni los pallets saltan', () => {
    const ds = demoDataset('2026-12-04'), geo = siteGeo(ds);
    for (const W of ds.warehouses) { const Y = yardPlan(W, geo[W.id], baysOf(W, geo[W.id], ds).ops!); let p = Y.at(0);
      for (let t = 0.05; t < Y.T * 2; t += 0.05) { const q = Y.at(t); expect(Math.hypot(q.fork.x - p.fork.x, q.fork.z - p.fork.z)).toBeLessThan(0.35);
        q.pallets.forEach((a, i) => { const b = p.pallets[i]; if (a && b) expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), `${W.id} t=${t.toFixed(2)} p${i}`).toBeLessThan(0.45); }); p = q; } }
  });
});
