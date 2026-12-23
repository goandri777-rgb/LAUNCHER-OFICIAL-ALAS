import { describe, expect, it } from 'vitest';
import { ERP_SITES, erpCodes, erpLevels, erpNumber, erpRowsOf, erpStale, erpSummary, levelKey, parseStockMatrix, siteOfCode } from './erpStock';

// encabezados como los exporta SAP (incluye la columna "Unidad medida base" repetida)
const H = ['Material', 'Texto breve de material', 'Almacén', 'Ubicación', 'Lote', 'Centro', 'Libre utilización', 'Unidad medida base', 'Unidad medida base', 'En traslado', 'Bloqueado', 'Entrega a Cliente', 'Disponible'];
const row = (mat: string, alm: string, loc: string, lot: string, free: unknown, um: string, transit = 0, blocked = 0) => [mat, 'Desc ' + mat, alm, loc, lot, 'LCC1', free, um, um, transit, blocked, 0, free];

describe('stock ERP', () => {
  it('conecta cada almacén del mapa con su código SAP', () => {
    expect(ERP_SITES.CEN.code).toBe('LDAL');
    expect(ERP_SITES.LSB.code).toBe('LDLQ');
    expect(ERP_SITES.FAB.code).toBe('LDFA');
    expect(siteOfCode('LDAL')).toBe('CEN');
    expect(siteOfCode(' ldlq ')).toBe('LSB');
    expect(siteOfCode('LDFA')).toBe('FAB');
    expect(siteOfCode('LDDV')).toBeNull();
  });

  it('lee los negativos como los exporta SAP (signo al final)', () => {
    expect(erpNumber('15-')).toBe(-15); expect(erpNumber('1.250,5-')).toBe(-1250.5); expect(erpNumber('-3')).toBe(-3); expect(erpNumber('1.250')).toBe(1250); expect(erpNumber('-')).toBeNull();
  });

  it('lee la planilla y separa por almacén', () => {
    const rows = parseStockMatrix([H,
      row('A1', 'LDAL', '58-003-01A', '', 10, 'UN'),
      row('A2', 'LDAL', '', '', '1.250', 'M', 5),
      row('B1', 'LDLQ', '', '', 3, 'UN'),
      row('F1', 'LDFA', '', 'L1', 2, 'UN', 0, 1),
      row('F1', 'LDFA', '', 'L2', 4, 'UN'),
      row('X1', 'LDDV', '', '', 1, 'UN'),
    ]);
    expect(rows).toHaveLength(6);
    expect(rows[1].free).toBe(1250);
    const cen = erpRowsOf({ fileName: 'f', loadedAt: '', rows }, 'CEN');
    expect(cen.map(r => r.material)).toEqual(['A1', 'A2']);
    const fab = erpSummary(erpRowsOf({ fileName: 'f', loadedAt: '', rows }, 'FAB'));
    expect(fab).toMatchObject({ rows: 2, materials: 1, blocked: 1, transit: 0, withMin: 0, below: 0 });
    expect(erpRowsOf(null, 'LSB')).toEqual([]);
  });

  it('junta en "Otros almacenes" todo lo que no es Central, Luque-Sanber ni Fábrica', () => {
    const rows = parseStockMatrix([H, row('A1', 'LDAL', '', '', 1, 'UN'), row('B1', 'LDLQ', '', '', 1, 'UN'), row('F1', 'LDFA', '', '', 1, 'UN'),
      row('X1', 'LDDV', '', '', 1, 'UN'), row('X2', 'LDDV', '', '', 1, 'UN'), row('Y1', 'LF01', '', '', 1, 'KG')]);
    const otros = erpRowsOf({ fileName: 'f', loadedAt: '', rows }, 'OTROS');
    expect(otros.map(r => r.material)).toEqual(['X1', 'X2', 'Y1']);
    expect(erpCodes(otros)).toEqual([{ code: 'LDDV', center: 'LCC1', rows: 2 }, { code: 'LF01', center: 'LCC1', rows: 1 }]);
  });

  it('no suma cantidades de unidades distintas', () => {
    const rows = parseStockMatrix([H, row('A1', 'LDAL', '', '', 10, 'UN'), row('A2', 'LDAL', '', '', 4, 'M'), row('A3', 'LDAL', '', '', 5, 'UN')]);
    expect(erpSummary(rows).units).toEqual([{ unit: 'UN', rows: 2, free: 15 }, { unit: 'M', rows: 1, free: 4 }]);
  });

  it('avisa si faltan columnas necesarias', () => {
    expect(() => parseStockMatrix([['Material', 'Centro'], ['A', 'B']])).toThrow(/Faltan columnas/);
  });

  it('entiende números con formato local', () => {
    expect(erpNumber('1.234,5')).toBe(1234.5);
    expect(erpNumber('1,234.5')).toBe(1234.5);
    expect(erpNumber('12.345')).toBe(12345);
    expect(erpNumber('')).toBeNull();
  });

  it('bajo mínimo / sobre máximo por material: suma sus lotes y sin mínimo no hay alerta', () => {
    const HM = [...H, 'Código EAN/UPC', 'Stock Minimo', 'Stock Maximo'];
    const r = (mat: string, lot: string, disp: number, min: number, max: number) => [...row(mat, 'LDFA', '', lot, disp, 'UN'), '7841230145696', min, max];
    const rows = parseStockMatrix([HM, r('M1', 'L1', 3, 10, 50), r('M1', 'L2', 4, 10, 50), r('M2', '', 80, 5, 60), r('M3', '', 0, 0, 0), r('M4', '', 20, 10, 50)]);
    expect(rows[0].ean).toBe('7841230145696');
    const lv = erpLevels(rows);
    expect(lv.get(levelKey(rows[0]))).toMatchObject({ available: 7, min: 10, level: 'BAJO' }); // 3 + 4 < 10
    expect(lv.get(levelKey(rows[2]))?.level).toBe('SOBRE');
    expect(lv.get(levelKey(rows[3]))?.level).toBeNull(); // sin mínimo ni máximo
    expect(lv.get(levelKey(rows[4]))?.level).toBeNull();
    expect(erpSummary(rows)).toMatchObject({ withMin: 3, below: 1, over: 1 });
    expect(erpStale(rows)).toBe(false);
    expect(erpStale([{ ...rows[0], minStock: undefined }])).toBe(true); // planilla guardada antes de leer mínimos
  });
});
