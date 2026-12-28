/* Las playas de pallets del patio (ilustrativas) no pueden quedar en el camino de los camiones (10 dic 2026). */
import { describe, expect, it } from 'vitest';
import { demoDataset } from '../domain/seed';
import type { Dataset } from '../domain/types';
import { apronLayout } from './apron';
import { dockedOf, truckDrive, truckSim } from './sim';
import { USER_PLAN } from './testPlan';
import { dockX } from './layout';
import { basicPlan, FRONT, TOY, siteGeo } from './yard';

type OB = { c: number[]; ax: number[][]; h: number[] };
const truckBox = (d: { x: number; z: number; h: number }): OB => { const L = FRONT - 0.4, Wd = (2.5 * TOY) / 2; const fx = Math.sin(d.h), fz = Math.cos(d.h); return { c: [d.x + (fx * L) / 2, d.z + (fz * L) / 2], ax: [[fx, fz], [fz, -fx]], h: [L / 2, Wd] }; };
function sat(A: OB, B: OB) {
  for (const ax of [...A.ax, ...B.ax]) {
    const proj = (X: OB) => X.ax.reduce((r, v, i) => r + Math.abs(v[0] * ax[0] + v[1] * ax[1]) * X.h[i], 0);
    if (Math.abs((B.c[0] - A.c[0]) * ax[0] + (B.c[1] - A.c[1]) * ax[1]) > proj(A) + proj(B)) return false;
  }
  return true;
}

describe('playas de pallets fuera del camino de los camiones', () => {
  for (const [name, plan] of [['plano básico', basicPlan(demoDataset('2026-12-04'))], ['plano del usuario', USER_PLAN]] as const) {
    it(name, () => {
      const ds: Dataset = { ...demoDataset('2026-12-04'), ...(plan ? { plan } : {}) };
      const hits: string[] = []; const geo = siteGeo(ds); let control = 0;
      for (const W of ds.warehouses) {
        const spots = apronLayout(W, true).spots.map(s => ({ c: [s.x, s.z], ax: [[1, 0], [0, 1]], h: [s.hx + 0.2, s.hz + 0.2] }));
        for (const t of dockedOf(ds, W.id)) {
          // control positivo: un pallet puesto adrede en el carril de su muelle tiene que detectarse
          const lane = { c: [geo[W.id].gs * dockX(W.layout, (t.dock! - 1) % W.layout.docks), W.layout.building.d / 2 + 6], ax: [[1, 0], [0, 1]], h: [0.8, 0.8] };
          for (let now = 0; now < 900; now += 0.25) { const d = truckDrive(truckSim(t, ds, now)); if (d && d.fade > 0 && sat(truckBox(d), lane)) { control++; break; } }
          for (let now = 0; now < 900; now += 0.25) {
          const d = truckDrive(truckSim(t, ds, now)); if (!d || d.fade === 0) continue; // coordenadas del predio
          const k = spots.findIndex(s => sat(truckBox(d), s));
          if (k >= 0) { hits.push(`${W.id} ${t.plate} t=${now} pallet ${k}`); break; }
          }
        }
      }
      expect(hits).toEqual([]);
      expect(control).toBe(ds.warehouses.flatMap(W => dockedOf(ds, W.id)).length);
    });
  }
});
