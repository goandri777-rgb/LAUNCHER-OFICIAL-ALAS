import { describe, expect, it } from 'vitest';
import { lay, trail, type Mark } from './skid';
const drive = (R: number, L: number, ds = 0.07) => { const t = trail(0, 0, 0), out: Mark[] = []; for (let s = 0; s < L; s += ds) { const a = R === Infinity ? 0 : s / R; const m = lay(t, R === Infinity ? 0 : R * (1 - Math.cos(a)), R === Infinity ? s : R * Math.sin(a), a); if (m) out.push(m); } return out; };
describe('marcas de neumáticos', () => {
  it('derecho no marca; doblar cerrado sí, y más que una curva abierta', () => { expect(drive(Infinity, 60)).toHaveLength(0); const a = drive(12, 20), b = drive(30, 20); expect(a.length).toBeGreaterThan(15); expect(a[5].s1).toBeGreaterThan(b[5].s1); expect(drive(80, 60)).toHaveLength(0); });
  it('la huella es continua', () => { const m = drive(12, 25); for (let i = 1; i < m.length; i++) { expect(m[i].x0).toBe(m[i - 1].x1); expect(m[i].z0).toBe(m[i - 1].z1); expect(m[i].s0).toBe(m[i - 1].s1); } });
  it('un salto (el camión reaparece en la calle) no dibuja una raya', () => { const t = trail(0, 0, 0); for (let i = 1; i < 20; i++) lay(t, i, 0, i * 0.1); expect(lay(t, 300, 40, 1)).toBeNull(); expect(lay(t, 301, 40, 1.1)).toBeNull(); });
});
