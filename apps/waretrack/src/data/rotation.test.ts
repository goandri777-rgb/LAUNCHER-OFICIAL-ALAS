import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { coverageWords, parseRotationBook, rotIndex, rotSummary } from './rotation';
import { sapStatus } from './erpStock';

const HEAD = ['Material', 'Descripción', 'Línea (cód.)', 'Almacén', 'UM', 'Stock disponible', 'Bloqueado', 'Ventas (u)', 'Devoluciones (u)', 'Ventas netas (u)', 'Venta diaria (u)', 'Cobertura (días)', 'Rotación', 'Exceso (u)', 'Precio unit. (Gs)', 'Valor exceso a precio venta (Gs)', 'Demanda perdida (u)'];
function book() {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Análisis'], ['Ventas: 01–10/12/2026 (VENTAS.XLSX) · Stock: STOCK.XLSX']]), 'Resumen');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([HEAD,
    ['A1', 'Tornillo', 'FE', 'LDAL', 'UN', 1000, 0, 100, 0, 100, 10, 100, 'BAJA', 400, 50, 20000, 0],
    ['A2', 'Chapa', 'FE', 'LDFA', 'UN', 0, 0, 30, 0, 30, 3, 0, 'QUIEBRE', 0, 90000, 0, 12],
    ['A3', 'Perno', '', 'LDAL', 'UN', 5, 0, 0, 0, 0, 0, '', 'SIN VENTAS', 5, '', 0, 0],
    ['', '', '', 'LDAL', '', 0, 0, 0, 0, 0, 0, '', 'ALTA', 0, '', 0, 0], // sin material: se ignora
  ]), 'Analisis_SKU');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Parámetros'], [''], ['Días del período de ventas', 10]]), 'Parametros');
  return XLSX.read(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), { type: 'array', raw: true });
}

describe('análisis de rotación', () => {
  it('lee materiales, período y días tal cual vienen del Excel', async () => {
    const s = await parseRotationBook(book(), 'Analisis_Stock_Rotacion.xlsx');
    expect(s.rows).toHaveLength(3); expect(s.period).toBe('01–10/12/2026'); expect(s.days).toBe(10);
    const a = rotIndex(s, 'LDAL');
    expect(a.get('A1')).toMatchObject({ rot: 'BAJA', coverage: 100, excessValue: 20000, price: 50 });
    expect(a.get('A3')).toMatchObject({ rot: 'SIN VENTAS', coverage: null, price: null });
    const f = rotSummary(s, 'LDFA')!; expect(f.by.QUIEBRE).toBe(1); expect(f.lost).toBe(12);
    expect(rotSummary(s, 'LDLQ')).toBeNull();
  });
  it('rechaza un libro sin la hoja Analisis_SKU', async () => {
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['x']]), 'Sheet1');
    await expect(parseRotationBook(wb, 'x.xlsx')).rejects.toThrow('Analisis_SKU');
  });
  it('cobertura en palabras', () => {
    expect(coverageWords(null)).toBe('—'); expect(coverageWords(0.4)).toBe('menos de 1 día'); expect(coverageWords(1)).toBe('1 día');
    expect(coverageWords(20)).toBe('3 semanas'); expect(coverageWords(95)).toBe('3 meses'); expect(coverageWords(400)).toBe('más de 1 año'); expect(coverageWords(2661)).toBe('más de 7 años');
  });
  it('estado SAP con la tabla de códigos', () => {
    expect(sapStatus('C')).toBe('Baja rotación'); expect(sapStatus('mp')).toBe('Materia prima'); expect(sapStatus('ZZ')).toBe('ZZ'); expect(sapStatus('')).toBe('');
  });
});
