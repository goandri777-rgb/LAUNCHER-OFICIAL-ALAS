import { describe, expect, it } from 'vitest';
import { transferSuggestions, type RotRow, type RotSnapshot } from './rotation';

const row = (p: Partial<RotRow>): RotRow => ({ material: 'M', description: 'Mat', code: 'LDAL', unit: 'UN', stock: 0, blocked: 0, sold: 0, daily: 0, coverage: null, rot: 'SIN STOCK', excess: 0, price: null, excessValue: 0, lost: 0, ...p });
const snap = (rows: RotRow[]): RotSnapshot => ({ fileName: 'x', loadedAt: '', period: '', days: 10, rows });

describe('traslados sugeridos', () => {
  it('lleva de donde no vende a donde vende, hasta cubrir 30 días', () => {
    const s = transferSuggestions(snap([
      row({ code: 'LDAL', stock: 0, sold: 50, daily: 5, rot: 'QUIEBRE', price: 1000 }),
      row({ code: 'LDLQ', stock: 400, rot: 'SIN VENTAS' }),
    ]));
    expect(s).toEqual([expect.objectContaining({ from: 'LDLQ', to: 'LDAL', qty: 150, value: 150000, after: 30 })]);
  });
  it('de un almacén con sobrestock solo ofrece su exceso, y no mezcla unidades', () => {
    const s = transferSuggestions(snap([
      row({ code: 'LDAL', stock: 10, sold: 100, daily: 10, coverage: 1, rot: 'ALTA', price: 10 }),
      row({ code: 'LDFA', stock: 500, sold: 10, daily: 1, rot: 'BAJA', excess: 40 }),
      row({ code: 'LDLQ', stock: 900, rot: 'SIN VENTAS', unit: 'KG' }),
    ]));
    expect(s).toHaveLength(1); expect(s[0]).toMatchObject({ from: 'LDFA', qty: 40, after: 5 });
  });
  it('con horizonte de una semana pide menos', () => {
    const s = transferSuggestions(snap([row({ code: 'LDAL', stock: 0, sold: 50, daily: 5, rot: 'QUIEBRE', price: 1 }), row({ code: 'LDLQ', stock: 400, rot: 'SIN VENTAS' })]), 7);
    expect(s[0]).toMatchObject({ qty: 35, after: 7 });
  });
  it('no promete dos veces el mismo sobrante: reparte y atiende primero al que no tiene stock', () => {
    const s = transferSuggestions(snap([
      row({ code: 'LDFA', stock: 5, sold: 100, daily: 10, rot: 'ALTA', price: 1 }),
      row({ code: 'LDAL', stock: 0, sold: 50, daily: 5, rot: 'QUIEBRE', price: 1 }),
      row({ code: 'LDLQ', stock: 200, rot: 'SIN VENTAS' }),
    ]));
    expect(s.reduce((a, x) => a + x.qty, 0)).toBe(200);
    expect(s.find(x => x.to === 'LDAL')?.qty).toBe(150); expect(s.find(x => x.to === 'LDFA')?.qty).toBe(50);
  });
  it('sin faltante o sin sobrante no sugiere nada', () => {
    expect(transferSuggestions(snap([
      row({ code: 'LDAL', stock: 400, sold: 100, daily: 10, rot: 'NORMAL', price: 10 }),
      row({ code: 'LDLQ', stock: 900, rot: 'SIN VENTAS' }),
    ]))).toEqual([]);
    expect(transferSuggestions(null)).toEqual([]);
  });
});
