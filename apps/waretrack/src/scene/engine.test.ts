import { describe, expect, it } from 'vitest';
import { engine, runEngine, OFF_AFTER } from './engine';
/** recorre una velocidad en el tiempo y cuenta bocanadas por segundo */
const run = (vel: (t: number) => number, T: number, dt = 1 / 60) => { const e = engine(0, 0); let x = 0; const log: { t: number; n: number; load: number; air: boolean }[] = []; for (let t = 0; t < T; t += dt) { x += vel(t) * dt; const o = runEngine(e, x, 0, dt); log.push({ t, n: o.n, load: o.load, air: o.air }); } return { log, puffs: (a: number, b: number) => log.filter(l => l.t >= a && l.t < b).reduce((s, l) => s + l.n, 0) / (b - a) }; };
describe('motor de los camiones', () => {
  it('atracado desde el principio: motor apagado, sin humo', () => { expect(run(() => 0, 20).puffs(0, 20)).toBe(0); });
  it('arranca con una bocanada fuerte, regula en marcha pareja', () => { const r = run(t => (t < 2 ? 0 : Math.min(5, (t - 2) * 1.4)), 14); expect(r.puffs(0, 1.9)).toBe(0); expect(r.puffs(2, 3)).toBeGreaterThan(6); expect(r.puffs(10, 14)).toBeLessThan(r.puffs(2, 4)); expect(r.puffs(10, 14)).toBeGreaterThan(2); });
  it('espera en una maniobra: sigue regulando; quieto más tiempo: se apaga', () => { const r = run(t => (t < 4 ? 3 : 0), 16); expect(r.puffs(4.5, 4 + OFF_AFTER - 0.5)).toBeGreaterThan(1.5); expect(r.puffs(4 + OFF_AFTER + 0.3, 16)).toBe(0); });
  it('suelta el aire del freno una sola vez al detenerse', () => { expect(run(t => (t < 4 ? 3 : 0), 12).log.filter(l => l.air)).toHaveLength(1); });
  it('la cantidad no depende de los cuadros por segundo', () => { const v = (t: number) => Math.min(6, t * 1.4); expect(Math.abs(run(v, 12, 1 / 60).puffs(0, 12) - run(v, 12, 1 / 30).puffs(0, 12))).toBeLessThan(1); });
  it('un salto (reaparece en la calle) no larga humo de más ni con el reloj en pausa', () => { const e = engine(0, 0); expect(runEngine(e, 500, 0, 1 / 60).n).toBe(0); expect(runEngine(e, 500, 0, 0).n).toBe(0); });
});
