/* Reglas del patio (simulación DEMO): se verifican sobre el plan real de los depósitos de ejemplo. */
import { describe, expect, it } from 'vitest';
import { demoDataset } from '../domain/seed';
import { SIM, dockedOf, transitSim, transitsOf, truckDrive, truckSim, type Drive, type TruckSim } from './sim';
import { EDGE, FRONT, ROAD_Z, SPEED, TOY, gateX, sitePositions } from './yard';

const ds = demoDataset('2026-12-04');
const pos = sitePositions(ds);
const MANEUVER = ['ingresando', 'atracando', 'saliendo'];
const WH = ds.warehouses.map(w => w.id);

/** Todos los vehículos que se ven en la calle y en los patios, en coordenadas del mundo. */
function actors(now: number) {
  const out: { id: string; s: TruckSim; d: Drive }[] = [];
  for (const w of WH) for (const t of dockedOf(ds, w)) {
    const s = truckSim(t, ds, now); const d = truckDrive(s)!;
    out.push({ id: t.plate, s, d: { ...d, x: d.x + pos[w][0], z: d.z + pos[w][1] } });
  }
  for (const t of transitsOf(ds)) { const s = transitSim(t, ds, now); out.push({ id: t.number, s, d: truckDrive(s)! }); }
  return out;
}
/** ¿Se pisan dos camiones? (rectángulos orientados, con un margen chico). */
function overlap(a: Drive, b: Drive) {
  const L = FRONT - 0.4, Wd = 2.5 * TOY / 2;
  const box = (d: Drive) => { const fx = Math.sin(d.h), fz = Math.cos(d.h); return { c: [d.x + fx * L / 2, d.z + fz * L / 2], ax: [[fx, fz], [fz, -fx]], h: [L / 2, Wd] }; };
  const A = box(a), B = box(b);
  for (const ax of [...A.ax, ...B.ax]) {
    const proj = (X: typeof A) => X.ax.reduce((r, v, i) => r + Math.abs(v[0] * ax[0] + v[1] * ax[1]) * X.h[i], 0);
    const dist = Math.abs((B.c[0] - A.c[0]) * ax[0] + (B.c[1] - A.c[1]) * ax[1]);
    if (dist > proj(A) + proj(B)) return false;
  }
  return true;
}

describe('simulación de patio', () => {
  it('hay camiones en muelle y traslados en el DEMO', () => {
    expect(WH.reduce((n, w) => n + dockedOf(ds, w).length, 0)).toBeGreaterThan(0);
    expect(transitsOf(ds).length).toBeGreaterThan(0);
  });

  for (const wh of WH) {
    it(`${wh}: nunca maniobran dos camiones a la vez en el patio`, () => {
      const ts = dockedOf(ds, wh);
      for (let now = 0; now < 1800; now += 0.5) {
        const busy = ts.filter(t => { const s = truckSim(t, ds, now); if (!MANEUVER.includes(s.phase)) return false;
          return s.phase !== 'saliendo' || s.t < s.plan!.route!.tClear; });
        expect(busy.length, `t=${now}`).toBeLessThanOrEqual(1);
      }
    });
  }

  it('en cada barrera espera de a un camión (muelles y traslados)', () => {
    for (let now = 0; now < 1800; now += 0.5) {
      const at: Record<string, number> = {};
      for (const a of actors(now)) if (a.s.phase === 'porton') { const w = a.s.plan!.dest ?? a.s.plan!.wh; at[w] = (at[w] ?? 0) + 1; }
      for (const w of WH) expect(at[w] ?? 0, `${w} t=${now}`).toBeLessThanOrEqual(1);
    }
  });

  it('dos camiones nunca se pisan (calle, portón y patio)', () => {
    const hits: string[] = [];
    for (let now = 0; now < 2400; now += 0.25) {
      const xs = actors(now).filter(a => a.s.phase !== 'fuera' && a.d.fade > 0.5);
      for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++)
        if (overlap(xs[i].d, xs[j].d)) hits.push(`t=${now} ${xs[i].id}(${xs[i].s.phase}) × ${xs[j].id}(${xs[j].s.phase})`);
    }
    expect(hits.slice(0, 5)).toEqual([]);
  });

  it('ningún camión aparece ni desaparece a mitad de calle', () => {
    const gates = ds.warehouses.map(w => pos[w.id][0] + gateX(w));
    const prev = new Map<string, boolean>();
    for (let now = 0; now < 2400; now += 0.1) for (const a of actors(now)) {
      const vis = a.s.phase !== 'fuera' && a.d.fade > 0.002; const was = prev.get(a.id); prev.set(a.id, vis);
      if (was === undefined || was === vis) continue;
      const atEdge = Math.abs(a.d.x) > EDGE - 20 && Math.abs(a.d.z - ROAD_Z) < 4;
      const atGate = gates.some(g => Math.abs(a.d.x - g) < 6) && a.d.z < ROAD_Z;
      expect(atEdge || atGate, `${a.id} ${vis ? 'aparece' : 'desaparece'} en x=${a.d.x.toFixed(1)} z=${a.d.z.toFixed(1)} (t=${now.toFixed(1)})`).toBe(true);
    }
  });

  it('el plan de cada camión es continuo y en el orden de un patio real', () => {
    const order = ['operando', 'listo', 'saliendo', 'fuera', 'llegando', 'porton', 'ingresando', 'atracando'];
    for (const t of WH.flatMap(w => dockedOf(ds, w))) {
      const segs = truckSim(t, ds, 0).plan!.segs;
      for (let i = 1; i < segs.length; i++) {
        expect(Math.abs(segs[i].t0 - segs[i - 1].t1)).toBeLessThan(1e-6);
        const a = order.indexOf(segs[i - 1].ph), b = order.indexOf(segs[i].ph);
        expect(b === (a + 1) % order.length || (segs[i - 1].ph === 'operando' && segs[i].ph === 'saliendo'), `${segs[i - 1].ph} → ${segs[i].ph}`).toBe(true);
      }
      expect(segs.filter(s => s.ph === 'operando').length).toBeGreaterThan(3); // el ciclo se repite
    }
    for (const t of transitsOf(ds)) {
      const segs = transitSim(t, ds, 0).plan!.segs; const order2 = ['fuera', 'llegando', 'porton', 'ingresando'];
      for (let i = 1; i < segs.length; i++) {
        expect(Math.abs(segs[i].t0 - segs[i - 1].t1)).toBeLessThan(1e-6);
        expect(order2.indexOf(segs[i].ph), `${segs[i - 1].ph} → ${segs[i].ph}`).toBe((order2.indexOf(segs[i - 1].ph) + 1) % 4);
      }
    }
  });

  it('velocidades reales: nunca supera la de la calle y marcha atrás va despacio', () => {
    for (let now = 0; now < 900; now += 0.25) for (const a of actors(now)) {
      expect(a.d.v).toBeLessThanOrEqual(SPEED.road + 1e-6); if (a.d.rev) expect(a.d.v).toBeLessThanOrEqual(SPEED.reverse + 1e-6);
    }
  });

  it('el movimiento es continuo (sin saltos de posición entre cuadros)', () => {
    const prev = new Map<string, Drive | null>();
    for (let now = 0; now < 1200; now += 1 / 30) for (const a of actors(now)) {
      const p = prev.get(a.id); const vis = a.s.phase !== 'fuera'; prev.set(a.id, vis ? a.d : null);
      if (p && vis) expect(Math.hypot(a.d.x - p.x, a.d.z - p.z), `${a.id} ${a.s.phase} t=${now.toFixed(2)}`).toBeLessThan(SPEED.road / 30 + 0.6);
    }
  });

  it('pallets: la operación dura lo que dicen los pallets', () => {
    const s = truckSim(dockedOf(ds, WH[0])[0], ds, 0); const op = s.plan!.segs.find((x, i) => i > 0 && x.ph === 'operando')!;
    expect(op.t1 - op.t0).toBeCloseTo(SIM.pallets * SIM.perPallet);
  });
});
