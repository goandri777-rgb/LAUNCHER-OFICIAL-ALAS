/* Reglas del patio (simulación DEMO): se verifican sobre el plan real de los depósitos de ejemplo. */
import { describe, expect, it } from 'vitest';
import { demoDataset } from '../domain/seed';
import { SIM, truckDrive, truckSim } from './sim';
import { SPEED, dockRoute } from './yard';

const ds = demoDataset('2026-12-04');
const docked = (wh: string) => ds.trucks.filter(t => t.warehouseId === wh && t.status === 'en_muelle' && t.dock);
const MANEUVER = ['ingresando', 'atracando', 'saliendo'];

describe('simulación de patio', () => {
  it('hay camiones en muelle en el DEMO', () => { expect(docked('CEN').length + docked('LSB').length).toBeGreaterThan(0); });

  for (const wh of ['CEN', 'LSB']) {
    it(`${wh}: nunca maniobran dos camiones a la vez en el patio`, () => {
      const ts = docked(wh);
      for (let now = 0; now < 1800; now += 0.5) {
        const busy = ts.filter(t => { const s = truckSim(t, ds, now); if (!MANEUVER.includes(s.phase)) return false;
          if (s.phase !== 'saliendo') return true; return s.t < dockRoute(ds.warehouses.find(w => w.id === wh)!, (t.dock! - 1) % 6).tClear; });
        expect(busy.length, `t=${now}`).toBeLessThanOrEqual(1);
      }
    });
    it(`${wh}: en la barrera espera de a un camión`, () => {
      const ts = docked(wh);
      for (let now = 0; now < 1800; now += 0.5) expect(ts.filter(t => ['porton'].includes(truckSim(t, ds, now).phase)).length).toBeLessThanOrEqual(1);
    });
  }

  it('el plan de cada camión es continuo y en el orden de un patio real', () => {
    const order = ['operando', 'listo', 'saliendo', 'fuera', 'llegando', 'porton', 'ingresando', 'atracando'];
    for (const t of [...docked('CEN'), ...docked('LSB')]) {
      const segs = truckSim(t, ds, 0).plan!.segs;
      for (let i = 1; i < segs.length; i++) {
        expect(Math.abs(segs[i].t0 - segs[i - 1].t1)).toBeLessThan(1e-6);
        const a = order.indexOf(segs[i - 1].ph), b = order.indexOf(segs[i].ph);
        expect(b === (a + 1) % order.length || (segs[i - 1].ph === 'operando' && segs[i].ph === 'saliendo'), `${segs[i - 1].ph} → ${segs[i].ph}`).toBe(true);
      }
      expect(segs.filter(s => s.ph === 'operando').length).toBeGreaterThan(3); // el ciclo se repite
    }
  });

  it('velocidades reales: nunca supera la de la calle y marcha atrás va despacio', () => {
    for (const t of docked('CEN')) for (let now = 0; now < 900; now += 0.25) {
      const d = truckDrive(truckSim(t, ds, now)); if (!d) continue;
      expect(d.v).toBeLessThanOrEqual(SPEED.road + 1e-6); if (d.rev) expect(d.v).toBeLessThanOrEqual(SPEED.reverse + 1e-6);
    }
  });

  it('el movimiento es continuo (sin saltos de posición entre cuadros)', () => {
    for (const t of docked('CEN')) { let prev: { x: number; z: number } | null = null;
      for (let now = 0; now < 900; now += 1 / 30) {
        const s = truckSim(t, ds, now); const d = truckDrive(s); if (!d || s.phase === 'fuera') { prev = null; continue; }
        if (prev) expect(Math.hypot(d.x - prev.x, d.z - prev.z), `${s.phase} t=${now.toFixed(2)}`).toBeLessThan(SPEED.road / 30 + 0.6);
        prev = d;
      } }
  });

  it('pallets: la operación dura lo que dicen los pallets', () => {
    const s = truckSim(docked('CEN')[0], ds, 0); const op = s.plan!.segs.find((x, i) => i > 0 && x.ph === 'operando')!;
    expect(op.t1 - op.t0).toBeCloseTo(SIM.pallets * SIM.perPallet);
  });
});
