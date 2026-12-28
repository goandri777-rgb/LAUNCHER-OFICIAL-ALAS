/* Manejo creíble (23 dic 2026): lo que se mueve en el mapa respeta la física de un vehículo de verdad. Mide sobre las
 * poses que se dibujan, no sobre los parámetros: ángulo de ruedas, giro, aceleración, patinazo, pallets que saltan. */
import { describe, expect, it } from 'vitest';
import { demoDataset } from '../domain/seed';
import type { Dataset } from '../domain/types';
import { baysOf, yardPlan } from './bays';
import { cycleOf, dockAt, stageSpot } from './dockops';
import type { Frame } from './maneuver';
import { receptionAt, receptionFits, receptionFor } from './reception';
import { dockedOf, truckDrive, truckSim } from './sim';
import { USER_PLAN } from './testPlan';
import { factoryAccess, factoryOps } from './props';
import { basicPlan, AXLE, propLevel, siteGeo, toWorld } from './yard';
import { simTrucks } from './dispatch';
import { zonePlan, zoneSpots } from './zoneops';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)); const DEG = 180 / Math.PI;
type P = { x: number; y: number; z: number; h: number };
/** Recorre un ciclo y devuelve los peores valores. */
function scan(T: number, at: (t: number) => { fork: Frame; pallets: (P | null)[] }, dt = 0.05) {
  const m = { v: 0, acc: 0, giro: 0, patina: 0, salto: 0, horq: 0, quieto: 0, paradas: 0, enLugar: 0 }; let q = at(0), pv = 0, still = true;
  for (let t = dt; t < T; t += dt) { const p = at(t), a = q.fork, b = p.fork; const dx = b.x - a.x, dz = b.z - a.z, ds = Math.hypot(dx, dz), v = ds / dt, dh = wrap(b.h - a.h), mh = a.h + dh / 2;
    m.v = Math.max(m.v, v); if (t > dt) m.acc = Math.max(m.acc, Math.abs(v - pv) / dt); pv = v; m.giro = Math.max(m.giro, (Math.abs(dh) / dt) * DEG); m.horq = Math.max(m.horq, Math.abs(b.fork - a.fork) / dt);
    if (v > 0.3) m.patina = Math.max(m.patina, Math.asin(Math.min(1, Math.abs(dx * Math.cos(mh) - dz * Math.sin(mh)) / ds)) * DEG); if (v < 0.02 && Math.abs(dh) > 0.01) m.enLugar += dt;
    const s = v < 0.05; if (s) m.quieto += dt; if (s && !still) m.paradas++; still = s;
    p.pallets.forEach((c, i) => { const d = q.pallets[i]; if (c && d) m.salto = Math.max(m.salto, Math.hypot(c.x - d.x, c.y - d.y, c.z - d.z)); }); q = p; }
  m.quieto /= T; return m;
}
const show = (n: string, T: number, m: object) => { if (import.meta.env.VITE_MOV) console.log('MOV', n, 'T', T.toFixed(0), JSON.stringify(m, (_, v) => (typeof v === 'number' ? +v.toFixed(2) : v))); }; // VITE_MOV=1 para ver las medidas
const forkOk = (n: string, m: ReturnType<typeof scan>) => {
  expect(m.giro, n + ' giro °/s').toBeLessThan(85); expect(m.acc, n + ' aceleración').toBeLessThan(4); expect(m.patina, n + ' patina °').toBeLessThan(3); expect(m.horq, n + ' horquilla').toBeLessThan(1.6);
  expect(m.enLugar, n + ' gira en el lugar').toBe(0); expect(m.salto, n + ' salto de pallet').toBeLessThan(0.45); };
interface B { x: number; z: number; h: number; a: number; b: number }
const hit = (p: B, q: B) => { const ax = (o: B) => [[Math.cos(o.h), -Math.sin(o.h)], [Math.sin(o.h), Math.cos(o.h)]]; return [...ax(p), ...ax(q)].every(n => { const r = (o: B) => { const [u, w] = ax(o); return Math.abs(u[0] * n[0] + u[1] * n[1]) * o.a + Math.abs(w[0] * n[0] + w[1] * n[1]) * o.b; }; return Math.abs((p.x - q.x) * n[0] + (p.z - q.z) * n[1]) < r(p) + r(q); }); };
const pal = (q: { x: number; z: number; h: number }): B => ({ x: q.x, z: q.z, h: q.h, a: 1.15, b: 0.95 });
/** cuerpo del montacargas sin la horquilla */
const body = (f: { x: number; z: number; h: number }): B => ({ x: f.x - Math.sin(f.h) * 0.1, z: f.z - Math.cos(f.h) * 0.1, h: f.h, a: 1.1, b: 2.1 });

/** camión a partir de la cola */
const truckB = (t: { x: number; z: number; h: number }): B => ({ x: t.x + Math.sin(t.h) * 9.2, z: t.z + Math.cos(t.h) * 9.2, h: t.h, a: 2.5, b: 9.2 });

describe('manejo creíble', () => {
  it('fábrica: el autoelevador no gira en el lugar ni toca el camión', () => {
    const p = USER_PLAN.props!.find(x => x.kind === 'fabrica')!, o = factoryOps(p.w, p.d, propLevel(p), factoryAccess(p, USER_PLAN)!); const m = scan(o.fork.T, t => ({ fork: o.fork.at(t), pallets: [] })); show('fábrica', o.fork.T, m); const bad = new Set<string>();
    for (let t = 0; t < o.fork.T; t += 0.1) { const F = o.fork.at(t); const a = t < o.arrive.T ? o.arrive.at(t) : t < o.work ? o.arrive.at(o.arrive.T) : t < o.work + o.depart.T ? o.depart.at(t - o.work) : null; if (!a) continue; const T = truckB({ x: a.x - Math.sin(a.h) * AXLE, z: a.z - Math.cos(a.h) * AXLE, h: a.h });
      if (hit({ ...body(F), b: 1.9 }, T)) bad.add(`autoelevador/camión t=${t.toFixed(0)} (${F.x.toFixed(1)},${F.z.toFixed(1)})`); }
    if (bad.size) console.warn('MAL ' + [...bad].join('\nMAL ')); expect([...bad]).toEqual([]); forkOk('fábrica', m);
  });
  for (const [name, plan] of [['plano básico', basicPlan(demoDataset('2026-12-04'))], ['plano del usuario', USER_PLAN]] as const) {
    const ds: Dataset = { ...demoDataset('2026-12-04'), ...(plan ? { plan } : {}) }, geo = siteGeo(ds);
    it(`camiones: ruedas, giro y frenado posibles (${name})`, () => {
      const bad: string[] = []; const L = 11.5, dt = 0.05; const M = { rueda: 0, giro: 0, lat: 0, acc: 0, patina: 0, v: 0 };
      for (const W of ds.warehouses) for (const t of dockedOf(ds, W.id)) { let p: { x: number; z: number; h: number; v: number; ph: string } | null = null;
        for (let now = 0; now < 420; now += dt) { const s = truckSim(t, ds, now), d = truckDrive(s); if (!d || s.phase === 'fuera' || d.fade < 0.98) { p = null; continue; }
          const h = d.h, x = d.x + Math.sin(h) * AXLE, z = d.z + Math.cos(h) * AXLE; let v = 0; if (p) { const dx = x - p.x, dz = z - p.z, ds2 = Math.hypot(dx, dz), dh = wrap(h - p.h), mh = p.h + dh / 2; v = ds2 / dt;
            if (v > 0.4) { M.rueda = Math.max(M.rueda, Math.atan((Math.abs(dh) / ds2) * L) * DEG); M.patina = Math.max(M.patina, Math.asin(Math.min(1, Math.abs(dx * Math.cos(mh) - dz * Math.sin(mh)) / ds2)) * DEG); M.lat = Math.max(M.lat, (v * Math.abs(dh)) / dt); }
            M.giro = Math.max(M.giro, (Math.abs(dh) / dt) * DEG); M.v = Math.max(M.v, v); if (p.v >= 0) { const a = Math.abs(v - p.v) / dt; if (a > 3) bad.push(`${W.id} ${t.dock} ${s.phase} t=${now.toFixed(1)} acc ${a.toFixed(1)}`); M.acc = Math.max(M.acc, a); } }
          p = { x, z, h, v: p ? v : -1, ph: s.phase }; } }
      show('camiones ' + name, 420, M); expect(bad.slice(0, 5)).toEqual([]); expect(M.rueda).toBeLessThan(55); expect(M.giro).toBeLessThan(35); expect(M.lat).toBeLessThan(2.8); expect(M.patina).toBeLessThan(3);
    }, 60000);
    it(`montacargas: curvas, horquilla y pallets sin saltos (${name})`, () => {
      const bad = new Set<string>();
      for (const W of ds.warehouses) { const g = geo[W.id], Y = yardPlan(W, g, baysOf(W, g, ds).ops!); const m = scan(Y.T, Y.at); show('patio ' + W.id, Y.T, m); try { forkOk('patio ' + W.id, m); } catch (e) { bad.add(String((e as Error).message)); }
        for (let t = 0; t < Y.T; t += 0.1) { const S = Y.at(t); const on = S.pallets.findIndex(q => q && Math.hypot(q.x - S.fork.x - Math.sin(S.fork.h) * 3.5, q.z - S.fork.z - Math.cos(S.fork.h) * 3.5) < 0.05); S.pallets.forEach((q, i) => { if (q && i !== on && hit(body(S.fork), pal(q))) bad.add(`patio ${W.id} cuerpo/pallet ${i}`); if (q && on >= 0 && i !== on && S.pallets[on]!.y > 0.1 && hit(pal(S.pallets[on]!), pal(q))) bad.add(`patio ${W.id} pallet/pallet t=${t.toFixed(0)}`); }); }
        if (receptionFits(W, g)) { const P = receptionFor(W, g, ds); const A = P.disp.slots.length ? 0 : (P.disp.at(1), 0); void A; const a0 = P.disp.slots[1]?.A ?? (P.disp.at(900), P.disp.slots[1].A); let S0 = P.fl.at(0);
          const rm = scan(P.fl.T - P.W0 - 0.5, t => { const S = receptionAt(P, a0 + P.W0 + t); return { fork: S.fork, pallets: Array.from({ length: 8 }, (_, j) => S.pallets.find(p => p.set * 4 + p.i === j) ?? null) }; }); void S0; show('recepción', P.fl.T - P.W0, rm); try { forkOk("recepción", rm); } catch (e) { bad.add(String((e as Error).message)); }
          for (let t = 0; t < P.fl.T - P.W0; t += 0.1) { const S = receptionAt(P, a0 + P.W0 + t); const F = S.fork, on = S.pallets.find(q => Math.hypot(q.x - F.x - Math.sin(F.h) * 3.5, q.z - F.z - Math.cos(F.h) * 3.5) < 0.05);
            for (const q of S.pallets) if (q !== on) { if (hit(body(F), pal(q)) && q.y < 2) bad.add(`recepción cuerpo/pallet ${q.i} t=${t.toFixed(0)}`); if (on && Math.abs(on.y - q.y) < 1.8 && hit(pal(on), pal(q))) bad.add(`recepción pallet ${on.i}/${q.i} t=${t.toFixed(0)}`); }
            if (S.truck) { const T: B = { x: S.truck.x + Math.sin(S.truck.h) * 9.2, z: S.truck.z + Math.cos(S.truck.h) * 9.2, h: S.truck.h, a: 2.5, b: 9.2 }; if (hit(body(F), T)) bad.add(`recepción montacargas/camión t=${t.toFixed(0)}`); if (on && Math.abs(wrap(F.h - Math.PI / 2)) > 0.12 && hit(pal(on), T)) bad.add(`recepción pallet ${on.i} gira contra el camión t=${t.toFixed(0)}`); } } }
        if (receptionFits(W, g)) { const P = receptionFor(W, g, ds); for (let t = 0; t < 900; t += 0.25) { const S = receptionAt(P, t), F = toWorld(g, S.fork); if (S.truck && S.truck.fade > 0.05 && hit(body(S.fork), truckB(S.truck))) bad.add(`recepción montacargas/camión propio t=${t.toFixed(0)}`); for (const q of simTrucks(ds, geo, t)) if (hit(body(F), truckB(q))) bad.add(`recepción montacargas/camión de muelle t=${t.toFixed(0)}`); } }
        for (const op of ['carga', 'descarga'] as const) { const c = cycleOf(W, op), n = `muelle ${W.id} ${op}`, dm = scan(c.fork.T, t => dockAt(c, t)); show(n, c.T, dm); try { forkOk(n, dm); } catch (e) { bad.add(String((e as Error).message)); } expect(Math.hypot(c.fork.at(0).x - c.fork.at(c.fork.T).x, c.fork.at(0).z - c.fork.at(c.fork.T).z), n + ' vuelve a su lugar').toBeLessThan(0.05);
          for (let t = 0; t < c.fork.T; t += 0.1) { const D = dockAt(c, t); if (Math.abs(D.fork.z) < 2.5 && (t < 2.1 || t > c.out + 0.05)) bad.add(n + ' cruza el portón cerrado'); D.pallets.forEach((q, i) => { if (q && q.y < 0.3 && Math.abs(q.x - stageSpot(i).x) < 0.01 && Math.abs(q.z - stageSpot(i).z) < 0.01 && hit(body(D.fork), pal(q))) bad.add(`${n} cuerpo/pallet ${i} t=${t.toFixed(0)}`); }); } }
        ds.zones.filter(z => z.warehouseId === W.id && z.kind !== 'muelle').forEach((z, i) => { const s = zoneSpots(z, new Set(), i)!; const Z = zonePlan(s[0], s[1], z.z + z.d / 2); const zm = scan(Z.T, t => { const q = Z.at(t); return { fork: q.fork, pallets: [q.pallet] }; }); show('sector ' + z.id, Z.T, zm); try { forkOk("sector " + z.id, zm); } catch (e) { bad.add(String((e as Error).message)); } }); }
      if (bad.size) console.log("MAL " + [...bad].join("\nMAL ")); expect([...bad]).toEqual([]);
    }, 60000);
  }
});
