import { afterEach, describe, expect, it, vi } from 'vitest';
import { simHidden, simNow, simPause, simPlay, simPlaying, simRestart, simSetSpeed, simSpeed } from './sim';

/* Reloj global de la simulación (F1): velocidad, pausa del usuario, pausa por pestaña oculta y reinicio. */
let t = 0;
vi.spyOn(performance, 'now').mockImplementation(() => t);
const at = (ms: number) => { t = ms; };

describe('reloj de la simulación', () => {
  afterEach(() => { simSetSpeed(1); simPlay(); });

  it('avanza en tiempo real a ×1 y se reinicia en 0', () => {
    at(1000); simPlay(); simRestart(); expect(simNow()).toBe(0);
    at(4000); expect(simNow()).toBeCloseTo(3);
  });

  it('×2 y ×0,5 escalan desde el instante del cambio, sin saltos', () => {
    at(0); simRestart(); at(10_000); expect(simNow()).toBeCloseTo(10);
    simSetSpeed(2); expect(simNow()).toBeCloseTo(10); expect(simSpeed()).toBe(2);
    at(15_000); expect(simNow()).toBeCloseTo(20);
    simSetSpeed(0.5); at(19_000); expect(simNow()).toBeCloseTo(22);
  });

  it('en pausa no avanza y al seguir retoma donde estaba', () => {
    at(0); simRestart(); at(5000); simPause(); expect(simPlaying()).toBe(false);
    at(60_000); expect(simNow()).toBeCloseTo(5);
    simPlay(); at(62_000); expect(simNow()).toBeCloseTo(7);
  });

  it('pestaña oculta: pausa sola y al volver sigue', () => {
    at(0); simRestart(); at(3000); simHidden(true); expect(simPlaying()).toBe(false);
    at(90_000); simHidden(false); expect(simPlaying()).toBe(true); expect(simNow()).toBeCloseTo(3);
  });

  it('si el usuario la pausó, volver a la pestaña no la reanuda', () => {
    at(0); simRestart(); at(2000); simPause(); simHidden(true); at(50_000); simHidden(false);
    expect(simPlaying()).toBe(false); expect(simNow()).toBeCloseTo(2);
  });

  it('reiniciar en pausa deja el ciclo en 0 y en pausa', () => {
    at(0); simRestart(); at(8000); simPause(); simRestart(); at(20_000);
    expect(simNow()).toBe(0); expect(simPlaying()).toBe(false);
  });
});
