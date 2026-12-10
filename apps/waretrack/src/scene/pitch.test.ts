import { describe, expect, it } from 'vitest';
import { pitchStep, PITCH_MAX, type Pitch } from './models';

/** Corre el cabeceo con una velocidad por cuadro (m/s) durante `secs` a 60 cuadros por segundo. */
const run = (s: Pitch, speed: (t: number) => number, secs: number, t0 = 0) => { const dt = 1 / 60; let min = 0, max = 0;
  for (let t = t0; t < t0 + secs; t += dt) { pitchStep(s, speed(t) * dt, dt); min = Math.min(min, s.p); max = Math.max(max, s.p); } return { min, max }; };

describe('cabeceo del camión', () => {
  it('a velocidad constante queda derecho', () => {
    const s: Pitch = { v: 8, p: 0, w: 0 }; run(s, () => 8, 3);
    expect(Math.abs(s.p)).toBeLessThan(1e-3);
  });
  it('al frenar baja la trompa y al acelerar se agacha la cola', () => {
    const brake: Pitch = { v: 8, p: 0, w: 0 }; const b = run(brake, t => Math.max(0, 8 - 4 * t), 1.5);
    expect(b.max).toBeGreaterThan(0.01);
    const go: Pitch = { v: 0, p: 0, w: 0 }; const g = run(go, t => Math.min(8, 3 * t), 1.5);
    expect(g.min).toBeLessThan(-0.01);
  });
  it('nunca pasa el tope y vuelve a cero al detenerse', () => {
    const s: Pitch = { v: 15, p: 0, w: 0 }; const r = run(s, () => 0, 0.5); // frenada brusca
    expect(r.max).toBeLessThanOrEqual(PITCH_MAX * 1.4 + 1e-9);
    run(s, () => 0, 3, 0.5);
    expect(Math.abs(s.p)).toBeLessThan(1e-3);
  });
  it('en pausa (dt = 0) no cambia', () => {
    const s: Pitch = { v: 5, p: 0.01, w: 0.2 }; pitchStep(s, 0, 0);
    expect(s).toEqual({ v: 5, p: 0.01, w: 0.2 });
  });
});
