/* Reglas del patio (simulación DEMO): se verifican sobre el plan real de los depósitos de ejemplo, con el plano
 * estándar y con planos movidos desde Configuración (depósito abajo de la calle, otras posiciones). */
import { describe, expect, it } from 'vitest';
import { demoDataset } from '../domain/seed';
import type { Dataset, SitePlan } from '../domain/types';
import { SIM, dockedOf, transitSim, transitsOf, truckDrive, truckSim, type Drive, type TruckSim } from './sim';
import { CROSS, FRONT, K, SPEED, TOY, WALK, basicPlan, defaultPlan, planEnds, planIssues, planOf, siteGeo, toWorld, wallGaps } from './yard';
import { USER_PLAN } from './testPlan';

const base = demoDataset('2026-12-04');
const std = basicPlan(base);
const PLANS: [string, SitePlan][] = [
  ['plano estándar', std],
  ['Luque-Sanber abajo de la calle', { road: { from: -300, to: 260 }, cross: [{ id: 'c1', x: 180, up: 175, down: 60 }], sites: { CEN: { x: -58, side: 'arriba', tower: 'izq' }, LSB: { x: 80, side: 'abajo', tower: 'der' } } }],
  ['los dos portones del mismo lado del mapa', { road: { from: -280, to: 280 }, cross: [], sites: { CEN: { x: -58, side: 'arriba', tower: null }, LSB: { x: -150, side: 'abajo', tower: null } } }],
  ['Central abajo, Luque-Sanber arriba lejos', { road: { from: -280, to: 280 }, cross: [], sites: { CEN: { x: -120, side: 'abajo', tower: null }, LSB: { x: 150, side: 'arriba', tower: 'izq' } } }],
  ['avenida de 4 carriles con rotonda', { road: { from: -280, to: 280, lanes: 4 }, cross: [{ id: 'c1', x: 0, up: 175, down: 0, round: true }], sites: { CEN: { x: -70, side: 'arriba', tower: 'izq' }, LSB: { x: 52, side: 'arriba', tower: null } } }],
  ['Luque-Sanber girado 90° sobre la transversal', { road: { from: -280, to: 280 }, cross: [{ id: 'c1', x: 0, up: 175, down: 0 }], sites: { CEN: { x: -58, side: 'arriba', tower: 'izq' }, LSB: { x: 49, side: 'arriba', tower: null, street: 'c1', at: -110, cside: 'der' } } }],
  ['Central en la punta de la transversal (plano del usuario)', { road: { from: -280, to: 220 }, cross: [{ id: 'c1', x: 120, up: 170, down: 0 }], sites: { CEN: { x: 0, side: 'arriba', tower: 'izq', street: 'c1', at: -1, head: true }, LSB: { x: -90, side: 'arriba', tower: null } },
    props: [{ id: 'f1', kind: 'fabrica', x: 162, z: 0, w: 50, d: 34 }, { id: 'k1', kind: 'corporativo', x: 150, z: -50, w: 24, d: 14 }, { id: 'm1', kind: 'muralla', x: 150, z: 40, w: 110, d: 0.8 }] }],
  ['portones a la izquierda (Central en la punta, Luque-Sanber en la principal)', { road: { from: -280, to: 220 }, cross: [{ id: 'c1', x: 120, up: 170, down: 0 }], sites: { CEN: { x: 0, side: 'arriba', tower: 'der', street: 'c1', at: -1, head: true, gate: 'izq' }, LSB: { x: -90, side: 'arriba', tower: null, gate: 'izq' } } }],
  ['Luque-Sanber girado con portón a la izquierda', { road: { from: -280, to: 280 }, cross: [{ id: 'c1', x: 0, up: 175, down: 0 }], sites: { CEN: { x: -58, side: 'arriba', tower: 'izq' }, LSB: { x: 49, side: 'arriba', tower: null, street: 'c1', at: -110, cside: 'der', gate: 'izq' } } }],
  ['portón en el medio del frente (Central en la punta)', { road: { from: -280, to: 220 }, cross: [{ id: 'c1', x: 120, up: 170, down: 0 }], sites: { CEN: { x: 0, side: 'arriba', tower: 'izq', street: 'c1', at: -1, head: true, gateX: 0 }, LSB: { x: -90, side: 'arriba', tower: null, gateX: -8 } } }],
  ['portón corrido a un tercio del frente', { road: { from: -280, to: 280 }, cross: [], sites: { CEN: { x: -58, side: 'arriba', tower: 'izq', gateX: 9 }, LSB: { x: 120, side: 'abajo', tower: null, gateX: -15 } } }],
  ['Central girado con rotonda en avenida', { road: { from: -280, to: 280, lanes: 4 }, cross: [{ id: 'c1', x: 60, up: 175, down: 160, round: true }], sites: { CEN: { x: -58, side: 'arriba', tower: 'izq', street: 'c1', at: 80, cside: 'izq' }, LSB: { x: -60, side: 'arriba', tower: null } } }],
];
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

describe('plano del predio', () => {
  it('el plano estándar es el del predio real (sin plano guardado se usa ese)', () => {
    expect(defaultPlan(base)).toEqual(USER_PLAN); expect(siteGeo(base)).toEqual(siteGeo(base, USER_PLAN));
  });
  it('la ubicación básica ubica los depósitos como siempre', () => {
    const g = siteGeo(base, std);
    expect([g.CEN.x, g.CEN.endL, g.LSB.x, g.LSB.endL]).toEqual([-58, -214, 50, 222]); // 9 dic 2026: calles más anchas, depósitos 1 más afuera del cruce
    // el patio crece con la escala de los vehículos (K): Central queda más atrás de la calle, a la misma x
    expect(g.CEN.z).toBeCloseTo(7.5 - 26 * (K - 1) - (6.2 - 5.3)); // y la calle principal más ancha (media calzada 6,2)
  });
  it('los planos de prueba no tienen errores', () => { for (const [n, p] of PLANS) expect([n, planIssues(base, p).filter(i => i.level === 'error')]).toEqual([n, []]); });
  it('en la punta: el portón queda en el final de la transversal, de frente a la calle', () => {
    const user = PLANS.find(([n]) => n.includes('plano del usuario'))![1]; const g = siteGeo(base, user).CEN;
    expect(g.gate.x).toBeCloseTo(120); expect(g.gate.z).toBeCloseTo(62 - 170); expect(g.head).toBeTruthy();
    const short = { ...user, cross: [{ ...user.cross[0], up: 40 }] };
    expect(planIssues(base, short).some(i => i.level === 'error' && i.text.includes('muy corta'))).toBe(true);
  });
  it('edificios del predio: la muralla se abre donde la cruza una calle y el resto no puede pisar calles', () => {
    const user = PLANS.find(([n]) => n.includes('plano del usuario'))![1]; const wall = user.props!.find(p => p.kind === 'muralla')!;
    // un solo portón: cubre la calle con su vereda y, si hace falta, lo que barren los camiones al doblar
    const gs = wallGaps(wall, user); expect(gs.length).toBe(1);
    expect(gs[0][0]).toBeLessThanOrEqual(120 - 150 - CROSS.hw - WALK); expect(gs[0][1]).toBeGreaterThanOrEqual(120 - 150 + CROSS.hw + WALK); expect(gs[0][1] - gs[0][0]).toBeLessThan(40);
    const onRoad = { ...user, props: [{ id: 'x', kind: 'fabrica' as const, x: 120, z: 0, w: 40, d: 30 }] };
    expect(planIssues(base, onRoad).some(i => i.level === 'error' && i.text.startsWith('Almacén de fábrica queda sobre una calle'))).toBe(true);
    const onDepot = { ...user, props: [{ id: 'y', kind: 'corporativo' as const, x: siteGeo(base, user).LSB.x, z: siteGeo(base, user).LSB.z, w: 20, d: 12 }] };
    expect(planIssues(base, onDepot).some(i => i.level === 'error' && i.text.includes('pisa'))).toBe(true);
  });
  it('detecta depósitos superpuestos, portón fuera de la calle y calle que atraviesa un depósito', () => {
    const bad: SitePlan = { road: { from: -100, to: 280 }, cross: [{ id: 'c1', x: 0, up: 100, down: 0 }], sites: { CEN: { x: -110, side: 'arriba', tower: null }, LSB: { x: -20, side: 'arriba', tower: null } } };
    const t = planIssues(base, bad).filter(i => i.level === 'error').map(i => i.text).join(' | ');
    expect(t).toMatch(/se superponen/); expect(t).toMatch(/portón/); expect(t).toMatch(/atraviesa/);
  });
});

for (const [name, plan] of PLANS) describe(`simulación de patio · ${name}`, () => {
  const ds: Dataset = { ...base, plan };
  const geo = siteGeo(ds);
  const MANEUVER = ['ingresando', 'atracando', 'saliendo'];
  const WH = ds.warehouses.map(w => w.id);
  /** Todos los vehículos que se ven en la calle y en los patios, en coordenadas del mundo. */
  function actors(now: number) {
    const out: { id: string; s: TruckSim; d: Drive }[] = [];
    for (const w of WH) for (const t of dockedOf(ds, w)) { const s = truckSim(t, ds, now); out.push({ id: t.plate, s, d: toWorld(geo[w], truckDrive(s)!) }); }
    for (const t of transitsOf(ds)) { const s = transitSim(t, ds, now); out.push({ id: t.number, s, d: truckDrive(s)! }); }
    return out;
  }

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

  it('los camiones aparecen y desaparecen solo en las puntas de la calle (nunca en un patio ni en el portón de la punta)', () => {
    // la punta de una transversal donde hay un depósito es su portón: ahí no puede aparecer nadie
    const heads = WH.filter(w => geo[w].head).map(w => geo[w].gate);
    const ends = planEnds(planOf(ds)).filter(e => !heads.some(h => Math.hypot(e.x - h.x, e.z - h.z) < 30));
    const prev = new Map<string, boolean>();
    for (let now = 0; now < 2400; now += 0.1) for (const a of actors(now)) {
      const vis = a.s.phase !== 'fuera' && a.d.fade > 0.002; const was = prev.get(a.id); prev.set(a.id, vis);
      if (was === undefined || was === vis) continue;
      const atEdge = ends.some(e => Math.hypot(a.d.x - e.x, a.d.z - e.z) < 20);
      expect(atEdge, `${a.id} ${vis ? 'aparece' : 'desaparece'} en x=${a.d.x.toFixed(1)} z=${a.d.z.toFixed(1)} (t=${now.toFixed(1)})`).toBe(true);
    }
  });

  it('el plan de cada camión es continuo y en el orden de un patio real', () => {
    const order = ['operando', 'listo', 'saliendo', 'fuera', 'llegando', 'porton', 'ingresando', 'atracando'];
    for (const t of WH.flatMap(w => dockedOf(ds, w))) {
      const segs = truckSim(t, ds, 0).plan!.segs;
      for (let i = 1; i < segs.length; i++) {
        expect(Math.abs(segs[i].t0 - segs[i - 1].t1)).toBeLessThan(1e-6);
        const a = order.indexOf(segs[i - 1].ph), b = order.indexOf(segs[i].ph);
        // con el patio libre pasa el portón sin parar: de llegando a ingresando, sin fase de portón
        expect(b === (a + 1) % order.length || (segs[i - 1].ph === 'operando' && segs[i].ph === 'saliendo') || (segs[i - 1].ph === 'llegando' && segs[i].ph === 'ingresando' && !!segs[i].roll), `${segs[i - 1].ph} → ${segs[i].ph}`).toBe(true);
      }
      expect(segs.filter(s => s.ph === 'operando').length).toBeGreaterThan(3); // el ciclo se repite
    }
    for (const t of transitsOf(ds)) {
      const segs = transitSim(t, ds, 0).plan!.segs; // pasa por la calle y sale del mapa: fuera → llegando → fuera …
      for (let i = 1; i < segs.length; i++) {
        expect(Math.abs(segs[i].t0 - segs[i - 1].t1)).toBeLessThan(1e-6);
        expect(segs[i].ph, `${segs[i - 1].ph} → ${segs[i].ph}`).toBe(segs[i - 1].ph === 'fuera' ? 'llegando' : 'fuera');
      }
      expect(segs.filter(x => x.ph === 'llegando').length).toBeGreaterThan(3);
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
    const op_ = s.plan!.cyc!; expect(op.t1 - op.t0).toBeCloseTo(op_.T); expect(op_.drop.length).toBe(SIM.pallets); expect(op_.out).toBeLessThan(op_.T - 2); // sale recién con el montacargas afuera y el portón bajo
  });
});
