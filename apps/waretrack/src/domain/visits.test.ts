import { describe, expect, it } from 'vitest';
import { WAREHOUSES } from './seed';
import { arrive, dock, dockMs, durWords, freeDocks, leave, readVisits, stateOf, undo, visitStats, waitMs } from './visits';

const [CEN, LSB] = WAREHOUSES; const T = (m: number) => new Date(Date.UTC(2026, 11, 23, 12, m)).toISOString();
const n = (plate: string, d: number | null = null) => ({ plate, carrier: 'Logística Norte', op: 'carga' as const, dock: d });

describe('registro de camiones', () => {
  it('llegó → en muelle → salió, con sus tiempos', () => {
    let l = arrive([], CEN, n(' abc  123 '), T(0)); expect(l[0]).toMatchObject({ plate: 'ABC 123', wh: 'CEN', dock: null, docked: null }); expect(stateOf(l[0])).toBe('espera');
    l = dock(l, CEN, l[0].id, 3, T(12)); expect(stateOf(l[0])).toBe('muelle'); expect(waitMs(l[0])).toBe(12 * 60000); expect(freeDocks(l, CEN)).toEqual([1, 2, 4, 5, 6]);
    l = leave(l, l[0].id, T(50)); expect(stateOf(l[0])).toBe('salio'); expect(dockMs(l[0])).toBe(38 * 60000); expect(freeDocks(l, CEN)).toHaveLength(6);
  });
  it('no acepta datos imposibles', () => {
    const l = arrive([], CEN, n('ABC123', 2), T(0)); expect(() => arrive(l, CEN, n('abc-123'))).toThrow('todavía no salió'); expect(() => arrive(l, CEN, n('XYZ789', 2))).toThrow('ocupado');
    expect(() => arrive(l, LSB, n('XYZ789', 5))).toThrow('no tiene muelle'); expect(() => arrive(l, CEN, n('  '))).toThrow('patente'); expect(() => dock(l, CEN, l[0].id, 3)).toThrow('no está en espera'); expect(() => leave(l, 'nada')).toThrow();
    expect(arrive(l, LSB, n('XYZ789', 2))).toHaveLength(2); // mismo número de muelle, otro almacén
  });
  it('deshacer vuelve un paso, y no pisa un muelle que ya se ocupó', () => {
    let l = arrive([], CEN, n('AAA111'), T(0)); const id = l[0].id; l = leave(dock(l, CEN, id, 1, T(5)), id, T(9));
    expect(() => undo(arrive(l, CEN, n('BBB222', 1)), CEN, id)).toThrow('ocupado'); expect(() => undo(arrive(l, CEN, n('AAA111')), CEN, id)).toThrow('ya volvió');
    l = undo(l, CEN, id); expect(stateOf(l[0])).toBe('muelle'); l = undo(l, CEN, id); expect(stateOf(l[0])).toBe('espera'); expect(l[0].dock).toBeNull(); expect(undo(l, CEN, id)).toEqual([]);
    const d = arrive([], CEN, n('CCC333', 4), T(0)); expect(undo(d, CEN, d[0].id)).toEqual([]); // fue directo al muelle: un solo paso
  });
  it('promedios del día: sin datos no inventa un cero', () => {
    expect(visitStats([], 0)).toEqual({ espera: 0, muelle: 0, salio: 0, wait: null, serv: null });
    let l = arrive([], CEN, n('AAA111'), T(0)); l = dock(l, CEN, l[0].id, 1, T(10)); l = arrive(l, CEN, n('BBB222'), T(10)); l = dock(l, CEN, l[0].id, 2, T(30)); l = leave(l, l[0].id, T(50));
    expect(visitStats(l, Date.parse(T(0)))).toEqual({ espera: 0, muelle: 1, salio: 1, wait: 15 * 60000, serv: 20 * 60000 });
    expect(visitStats(l, Date.parse(T(59)))).toMatchObject({ muelle: 1, salio: 0, wait: null }); // el que sigue en muelle se cuenta aunque haya llegado antes
  });
  it('tiempos en palabras', () => { expect([null, 2e4, 6e4, 35 * 6e4, 60 * 6e4, 130 * 6e4, 1500 * 6e4].map(durWords)).toEqual(['Sin datos', 'menos de un minuto', 'un minuto', '35 minutos', 'una hora', '2 horas y 10 minutos', 'un día y una hora']); });
  it('lo guardado dañado no rompe la página', () => { const l = arrive([], CEN, n('AAA111', 1), T(0)); expect(readVisits([...l, null, { id: 1 }, { ...l[0], docked: 'x' }])).toEqual(l); expect(readVisits('x')).toEqual([]); });
});
