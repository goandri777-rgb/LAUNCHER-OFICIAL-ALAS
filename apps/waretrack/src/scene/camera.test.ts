import { describe, expect, it } from 'vitest';
import { arcOf, driftAt } from './camView';

describe('cámara cinematográfica', () => {
  it('la deriva arranca en cero, entra suave y no pasa de ±3°', () => {
    expect(driftAt(0)).toBe(0);
    expect(driftAt(-5)).toBe(0);
    expect(Math.abs(driftAt(0.5))).toBeLessThan(0.005); // entra suave
    let max = 0; for (let t = 0; t < 200; t += 0.1) max = Math.max(max, Math.abs(driftAt(t)));
    expect(max).toBeGreaterThan(0.04); expect(max).toBeLessThanOrEqual(0.05 + 1e-9);
  });
  it('el arco solo aparece en vuelos largos y tiene tope', () => {
    expect(arcOf(10, 100)).toBe(0); // vuelo corto: directo
    expect(arcOf(300, 100)).toBeGreaterThan(0.3);
    expect(arcOf(1e6, 100)).toBeLessThanOrEqual(0.38);
  });
});
