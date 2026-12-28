/* Patio en vivo: los camiones registrados se mueven con las reglas del patio, en todos los muelles y sin cruzarse. */
import { beforeEach, describe, expect, it } from 'vitest';
import { demoDataset } from '../domain/seed';
import type { Dataset, Visit, WarehouseId } from '../domain/types';
import { CLOSE, liveClock, liveKey, livePlans, liveReset, liveTrucks, PAUSE } from './live';
import type { Plan } from './sim';
import { truckDrive, type TruckSim } from './sim';
import { USER_PLAN } from './testPlan';
import { basicPlan, AXLE, polyHit, siteGeo, toWorld, truckCorners } from './yard';

const at = (m: number) => new Date(Date.UTC(2026, 11, 23, 8, m)).toISOString(); let n = 0;
const V = (wh: WarehouseId, dock: number, op: Visit['op'] = 'carga', left: string | null = null, id = 'v' + ++n): Visit => ({ id, plate: id, carrier: 'ALAS', wh, op, dock, arrived: at(n % 60), docked: at(n % 60), left });
const PLANS = [['básico', basicPlan(demoDataset('2026-12-04'))], ['del usuario', USER_PLAN]] as const; const base = demoDataset('2026-12-04');
/** un "mapa": cada set() es un cambio en el registro */
const world = (plan?: typeof USER_PLAN) => { let rev = 0, ds: Dataset = { ...base, ...(plan ? { plan } : {}) }, plans = new Map<string, Plan>(); const geo = siteGeo(ds);
  return { set(visits: Visit[], now: number, o = {}) { ds = { ...ds, visits, yardRev: ++rev, trucks: liveTrucks(visits, now) }; plans = livePlans(ds, now, o); return plans; }, get plans() { return plans; }, get ds() { return ds; }, geo }; };
const phase = (p: Plan, now: number) => { let s = p.segs[0]; for (const q of p.segs) if (q.t0 <= now) s = q; return s; };
const drive = (p: Plan, now: number) => { const seg = phase(p, now), t = Math.max(0, now - seg.t0); return truckDrive({ phase: seg.ph, k: 0, t, done: null, total: null, left: null, op: p.op, plan: p, seg, now } as TruckSim)!; };
const boxes = (w: ReturnType<typeof world>, now: number) => [...w.plans].map(([k, p]) => ({ k, p, d: drive(p, now) })).filter(x => phase(x.p, now).ph !== 'fuera' && x.d.fade > 0.05).map(x => ({ k: x.k, b: truckCorners(toWorld(w.geo[x.p.wh], x.d), 0.2) }));
const clash = (w: ReturnType<typeof world>, a: number, b: number, dt = 0.4) => { const bad = new Set<string>(); for (let t = a; t < b; t += dt) { const l = boxes(w, t); for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) if (polyHit(l[i].b, l[j].b)) bad.add(`${l[i].k} con ${l[j].k} t=${(t - a).toFixed(0)}`); } return [...bad].slice(0, 6); };
beforeEach(liveReset);

describe('patio en vivo', () => {
  it('al abrir, lo que ya estaba en muelle aparece atracado; lo nuevo entra manejando', () => {
    const w = world(), a = V('CEN', 2), b = V('CEN', 4); w.set([a], 100); expect(phase(w.plans.get(liveKey(a))!, 100).ph).toBe('operando');
    w.set([a, b], 110); const p = w.plans.get(liveKey(b))!; expect(p.segs.map(s => s.ph)).toEqual(['llegando', 'ingresando', 'atracando', 'operando']); expect(p.segs[0].t0).toBe(110); expect(p.segs[3].t0 - 110).toBeLessThan(75); expect(p.segs[3].t1).toBe(Infinity);
  });
  it('registrar otro camión no mueve al que ya espera su turno para entrar', () => { const w = world(), a = V('CEN', 1), b = V('CEN', 3), c = V('CEN', 5); w.set([], 0); w.set([a, b], 5); const s = JSON.stringify(w.plans.get(liveKey(b))!.segs); expect(phase(w.plans.get(liveKey(b))!, 5).ph).toBe('fuera'); w.set([a, b, c], 6); expect(JSON.stringify(w.plans.get(liveKey(b))!.segs)).toBe(s); });
  it('recién registrado: al abrir el mapa todavía se lo ve entrar', () => { const w = world(), a = { ...V('CEN', 2), docked: new Date(Date.now() - 5000).toISOString() }; w.set([a], 100); expect(phase(w.plans.get(liveKey(a))!, 101).ph).toBe('llegando'); });
  for (const [name, plan] of PLANS) for (const wh of ['CEN', 'LSB'] as const) {
    const docks = base.warehouses.find(x => x.id === wh)!.layout.docks;
    it(`todos los muelles de ${wh}: llenar, vaciar y volver a llenar sin choques ni saltos (${name})`, () => {
      const w = world(plan); w.set([], 0); let vs = Array.from({ length: docks }, (_, i) => V(wh, i + 1, i % 2 ? 'carga' : 'descarga')); w.set(vs, 10); expect(clash(w, 10, 420)).toEqual([]);
      // salen todos a la vez y, en el mismo momento, entra otro a cada muelle
      vs = vs.map((v, i) => ({ ...v, left: at(i) })); const next = vs.map(v => V(wh, v.dock!)); w.set([...vs, ...next], 430); expect(clash(w, 430, 1100)).toEqual([]);
      for (const v of next) expect(phase(w.plans.get(liveKey(v))!, 1100).ph).toBe('operando');
      const bad: string[] = []; for (const [k, p] of w.plans) { let q: { x: number; z: number; h: number } | null = null; for (let t = 10; t < 1100; t += 0.1) { const d = drive(p, t); if (phase(p, t).ph === 'fuera' || d.fade < 0.98) { q = null; continue; } const c = { x: d.x + Math.sin(d.h) * AXLE, z: d.z + Math.cos(d.h) * AXLE, h: d.h };
        if (q) { const v = Math.hypot(c.x - q.x, c.z - q.z) / 0.1, g = Math.abs(Math.atan2(Math.sin(c.h - q.h), Math.cos(c.h - q.h))) / 0.1; if (v > 10 || g > 0.65) bad.push(`${k} ${phase(p, t).ph} v=${v.toFixed(1)} giro=${((g * 180) / Math.PI).toFixed(0)}°/s`); } q = c; } } expect(bad.slice(0, 4)).toEqual([]);
    }, 60000);
  }
  it('el camión no sale hasta que el montacargas terminó y se cerraron las puertas', () => {
    for (const op of ['carga', 'descarga'] as const) for (const wait of [3, 40, 70, 80, 95, 106, 111, 250, 999]) { liveReset(); const w = world(), a = V('CEN', 3, op); w.set([], 0); w.set([a], 5); const p = w.plans.get(liveKey(a))!, t0 = p.segs[p.segs.length - 1].t0, now = t0 + wait;
      expect(liveClock(p, now)!.hold).toBeCloseTo(wait); w.set([{ ...a, left: at(30) }], now); const go = p.segs.find(s => s.ph === 'saliendo')!.t0; const c = liveClock(p, go)!; expect(c.hold).toBeUndefined(); expect(c.t).toBeGreaterThanOrEqual(p.cyc!.T - 1e-6); expect(go - now).toBeLessThanOrEqual(p.cyc!.T / 2.5 + 1e-6);
      let q = liveClock(p, now)!.t; for (let t = now; t < go; t += 0.1) { const u = liveClock(p, t)!.t; expect(u - q).toBeLessThan(0.26); expect(u).toBeGreaterThanOrEqual(q - 1e-6); q = u; } // se apura, sin saltos
     
      if (wait % (p.cyc!.T + PAUSE) > p.cyc!.T) expect(go - now).toBeCloseTo(CLOSE); }
  });
  it('salida registrada mientras todavía entra: termina de atracar y después se va', () => { const w = world(), a = V('CEN', 1); w.set([], 0); w.set([a], 5); w.set([{ ...a, left: at(1) }], 20); expect(w.plans.get(liveKey(a))!.segs.map(s => s.ph)).toEqual(['llegando', 'ingresando', 'atracando', 'operando', 'saliendo', 'fuera']); });
  it('entró y salió sin que nadie mirara el mapa: no se dibuja', () => { const w = world(), a = V('CEN', 1); w.set([], 0); w.set([a], 5, { hidden: true }); w.set([{ ...a, left: at(1) }], 5, { hidden: true }); expect(phase(w.plans.get(liveKey(a))!, 5).ph).toBe('fuera'); expect(liveClock(w.plans.get(liveKey(a))!, 5)).toBeNull(); expect(liveTrucks(w.ds.visits!, 60)).toHaveLength(0); });
  it('deshacer: la salida vuelve a su muelle y la llegada desaparece', () => { const w = world(), a = V('CEN', 2); w.set([a], 0); w.set([{ ...a, left: at(9) }], 10); w.set([a], 20); expect(phase(w.plans.get(liveKey(a))!, 20).ph).toBe('operando'); expect(w.plans.get(liveKey(a))!.live!.last).toBeUndefined(); w.set([], 30); expect(w.plans.size).toBe(0); });
  it('en pausa va directo a su lugar; una versión vieja no pisa la nueva', () => { const w = world(), a = V('CEN', 2), b = V('CEN', 3); w.set([], 0); w.set([a, b], 5, { still: true }); expect(phase(w.plans.get(liveKey(b))!, 5).ph).toBe('operando'); const old = { ...w.ds, visits: [], trucks: [], yardRev: 1 }; expect(livePlans(old, 6).size).toBe(2); });
  it('muchos registrados con el mapa cerrado: los que no entran enseguida ya aparecen atracados', () => { const w = world(); w.set([], 0); const l: Visit[] = []; for (let i = 1; i <= 6; i++) { l.push(V('CEN', i)); w.set([...l], 5, { hidden: true }); } for (const p of w.plans.values()) expect(phase(p, 5 + 140).ph).toBe('operando'); expect(clash(w, 5, 200)).toEqual([]); });
});
