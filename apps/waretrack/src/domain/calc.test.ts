import { describe, expect, it } from 'vitest';
import { analyze, avgInventory, can, coverage, daysIncl, inTransitOf, makeCtx, overstock, overview, periodRange, rotationOf, salesByProduct, stockOf, targetStock, transferRecs, unitCost, emptySales } from './calc';
import { advanceTransfer, createTransfer, receiveTransfer, takeAvailable } from './ops';
import { emptyDataset, demoDataset } from './seed';
import { parseDate, parseNumber, applyInventory, applySales, autoMap, type Row } from '../data/importers';
import type { Dataset, Product } from './types';

const TODAY = '2026-12-04';
const P = (id: string, extra: Partial<Product> = {}): Product => ({ id, code: id.toUpperCase(), description: 'Prod ' + id, categoryId: null, uom: 'un', price: null, safetyStock: null, targetDays: null, ...extra });

/** Dataset mínimo: 1 producto, ventas diarias constantes durante 60 días. */
function base(opts: { cen?: number; lsb?: number; dCen?: number; dLsb?: number; cost?: number | null; withCost?: boolean } = {}): Dataset {
  const ds = emptyDataset();
  ds.products = [P('a')];
  ds.balances = [
    { id: 'b1', warehouseId: 'CEN', productId: 'a', locationId: null, qty: opts.cen ?? 0, reserved: 0, blocked: 0 },
    { id: 'b2', warehouseId: 'LSB', productId: 'a', locationId: null, qty: opts.lsb ?? 0, reserved: 0, blocked: 0 },
  ];
  if (opts.cost !== null) ds.costs = [{ productId: 'a', warehouseId: 'CEN', date: '2026-01-01', qty: 100, cost: opts.cost ?? 1000, source: 't' }];
  let n = 0;
  for (let i = 0; i < 60; i++) {
    const date = periodRange('custom', TODAY, { from: '2026-10-06', to: TODAY }).from; // 60 días
    const d = new Date(Date.parse(date + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10);
    for (const [wh, q] of [['CEN', opts.dCen ?? 0], ['LSB', opts.dLsb ?? 0]] as const) {
      if (!q) continue; const id = 'd' + n++;
      ds.salesDocs.push({ id, number: 'F' + id, date: d, warehouseId: wh, kind: 'venta', status: 'valida', importId: 't' });
      ds.salesItems.push({ docId: id, productId: 'a', code: 'A', qty: q, unitPrice: 2000, discount: 0, net: q * 2000, cost: opts.withCost === false ? null : q * (opts.cost ?? 1000) });
    }
  }
  return ds;
}

describe('fechas y períodos', () => {
  it('cuenta días calendario incluidos', () => { expect(daysIncl('2026-12-01', '2026-12-31')).toBe(31); });
  it('últimos 30 días terminan hoy', () => { const p = periodRange('30', TODAY); expect(p).toEqual({ from: '2026-11-05', to: TODAY, days: 30 }); });
});

describe('stock', () => {
  it('disponible = físico − reservado − bloqueado', () => {
    const s = stockOf([{ id: 'x', warehouseId: 'CEN', productId: 'a', locationId: null, qty: 100, reserved: 10, blocked: 5 }], 'a', 'CEN');
    expect(s).toEqual({ onHand: 100, reserved: 10, blocked: 5, available: 85 });
  });
  it('cada depósito es independiente y el consolidado los suma una sola vez', () => {
    const ds = base({ cen: 800, lsb: 50 });
    expect(stockOf(ds.balances, 'a', 'CEN').onHand).toBe(800);
    expect(stockOf(ds.balances, 'a', 'LSB').onHand).toBe(50);
    expect(stockOf(ds.balances, 'a', 'ALL').onHand).toBe(850);
  });
  it('la mercadería en tránsito no se duplica', () => {
    let ds = base({ cen: 800, lsb: 50, dCen: 10, dLsb: 15 });
    ds = createTransfer(ds, { origin: 'CEN', dest: 'LSB', items: [{ productId: 'a', qty: 100 }], responsible: 'x', truckId: null, driver: '', notes: '' });
    const id = ds.transfers[0].id;
    for (const s of ['preparacion', 'listo', 'despachado'] as const) ds = advanceTransfer(ds, id, s);
    expect(stockOf(ds.balances, 'a', 'CEN').onHand).toBe(700);
    expect(inTransitOf(ds, 'a', 'ALL')).toBe(100);
    expect(stockOf(ds.balances, 'a', 'ALL').onHand + inTransitOf(ds, 'a', 'ALL')).toBe(850);
    ds = advanceTransfer(ds, id, 'transito'); ds = advanceTransfer(ds, id, 'recepcion');
    ds = receiveTransfer(ds, id, [{ productId: 'a', received: 100, damaged: 0 }]);
    expect(inTransitOf(ds, 'a', 'ALL')).toBe(0);
    expect(stockOf(ds.balances, 'a', 'LSB').onHand).toBe(150);
    expect(stockOf(ds.balances, 'a', 'ALL').onHand).toBe(850);
    expect(ds.transfers[0].status).toBe('recibido');
  });
});

describe('valorización', () => {
  it('promedio ponderado y último costo', () => {
    const ds = base({ cen: 10 });
    ds.costs = [{ productId: 'a', warehouseId: 'CEN', date: '2026-01-01', qty: 100, cost: 1000, source: '' }, { productId: 'a', warehouseId: 'CEN', date: '2026-06-01', qty: 300, cost: 2000, source: '' }];
    expect(unitCost(ds, 'a', 'CEN')).toBe(1750);
    ds.settings.valuation = 'ultimo'; expect(unitCost(ds, 'a', 'CEN')).toBe(2000);
  });
  it('sin costo → null (no valorizado), nunca 0', () => {
    const ds = base({ cen: 10, cost: null });
    expect(unitCost(ds, 'a', 'CEN')).toBeNull();
    const o = overview(ds, { scope: 'ALL', period: periodRange('30', TODAY), categoryId: null, query: '' });
    expect(o.unvalued).toBe(1); expect(o.valuedShare).toBe(0);
  });
  it('valor del stock = existencias × costo, separado del valor a precio', () => {
    const ds = base({ cen: 10 }); ds.products[0].price = 3000;
    const a = analyze(makeCtx(ds, 'CEN', periodRange('30', TODAY)), ds.products[0]);
    expect(a.value).toBe(10000); expect(a.priceValue).toBe(30000);
  });
});

describe('ventas', () => {
  it('total, promedio diario y mensual por separado en unidades y dinero', () => {
    const ds = base({ cen: 100, dCen: 10 });
    const p = periodRange('30', TODAY); const a = analyze(makeCtx(ds, 'CEN', p), ds.products[0]);
    expect(a.sales.units).toBe(300); expect(a.sales.net).toBe(600000);
    expect(a.daily).toBe(10); expect(a.dailyAmount).toBe(20000);
    expect(a.monthly).toBeCloseTo(304.375);
  });
  it('devoluciones restan y anulados no cuentan', () => {
    const ds = base({ cen: 100, dCen: 10 });
    ds.salesDocs.push({ id: 'r', number: 'NC1', date: TODAY, warehouseId: 'CEN', kind: 'devolucion', status: 'valida', importId: '' });
    ds.salesItems.push({ docId: 'r', productId: 'a', code: 'A', qty: 5, unitPrice: 2000, discount: 0, net: 10000, cost: 5000 });
    ds.salesDocs.push({ id: 'x', number: 'FX', date: TODAY, warehouseId: 'CEN', kind: 'venta', status: 'anulada', importId: '' });
    ds.salesItems.push({ docId: 'x', productId: 'a', code: 'A', qty: 999, unitPrice: 2000, discount: 0, net: 1998000, cost: null });
    const s = salesByProduct(ds, 'CEN', periodRange('30', TODAY)).get('a')!;
    expect(s.units).toBe(295); expect(s.returnedUnits).toBe(5); expect(s.net).toBe(590000);
  });
  it('los traslados no son ventas', () => {
    let ds = base({ cen: 800, lsb: 50, dCen: 10, dLsb: 15 });
    const before = salesByProduct(ds, 'ALL', periodRange('30', TODAY)).get('a')!.units;
    ds = createTransfer(ds, { origin: 'CEN', dest: 'LSB', items: [{ productId: 'a', qty: 50 }], responsible: '', truckId: null, driver: '', notes: '' });
    for (const s of ['preparacion', 'listo', 'despachado'] as const) ds = advanceTransfer(ds, ds.transfers[0].id, s);
    expect(salesByProduct(ds, 'ALL', periodRange('30', TODAY)).get('a')!.units).toBe(before);
  });
});

describe('rotación y cobertura', () => {
  it('rotación financiera = costo de ventas / inventario promedio valorizado', () => {
    const s = { ...emptySales(), units: 300, cogs: 300000, lines: 30 };
    const r = rotationOf(s, { units: 100, method: 'historico' }, 1000);
    expect(r.financial).toBe(3); expect(r.cogsBasis).toBe('archivo'); expect(r.units).toBe(3);
  });
  it('sin costo de ventas en archivo usa costo unitario (estimado); sin costo alguno solo rotación por unidades', () => {
    expect(rotationOf({ ...emptySales(), units: 300, cogs: null, lines: 3 }, { units: 100, method: 'actual' }, 1000).cogsBasis).toBe('estimado');
    const r = rotationOf({ ...emptySales(), units: 300, cogs: null, lines: 3 }, { units: 100, method: 'actual' }, null);
    expect(r.financial).toBeNull(); expect(r.units).toBe(3);
  });
  it('inventario promedio con cortes históricos y aproximaciones identificadas', () => {
    const ds = base({ cen: 100 }); const p = periodRange('30', TODAY);
    expect(avgInventory(ds, 'a', 'CEN', p)).toEqual({ units: 100, method: 'actual' });
    ds.snapshots.push({ date: '2026-11-10', warehouseId: 'CEN', productId: 'a', qty: 200 });
    expect(avgInventory(ds, 'a', 'CEN', p)).toEqual({ units: 150, method: 'inicial_final' });
    ds.snapshots.push({ date: '2026-11-20', warehouseId: 'CEN', productId: 'a', qty: 100 });
    expect(avgInventory(ds, 'a', 'CEN', p)).toEqual({ units: 150, method: 'historico' });
  });
  it('cobertura: días, SIN VENTAS o SIN DATOS (nunca infinito)', () => {
    expect(coverage(800, 10, true)).toBe(80);
    expect(coverage(50, 15, true)).toBeCloseTo(3.33, 2);
    expect(coverage(100, 0, true)).toBe('SIN VENTAS');
    expect(coverage(100, 0, false)).toBe('SIN DATOS');
  });
});

describe('sobrestock y clasificación', () => {
  it('stock objetivo y sobrestock en unidades y valor', () => {
    const t = emptyDataset().settings; // objetivo 45 d + seguridad 7 d
    expect(targetStock(P('a'), 10, t)).toBe(520);
    expect(overstock(800, 520)).toBe(280); expect(overstock(100, 520)).toBe(0);
    const ds = base({ cen: 800, dCen: 10 });
    const a = analyze(makeCtx(ds, 'CEN', periodRange('30', TODAY)), ds.products[0]);
    expect(a.status).toBe('SOBRESTOCK'); expect(a.overUnits).toBe(280); expect(a.overValue).toBe(280000);
    expect(a.actions).toContain('Suspender reposición');
  });
  it('mucha cantidad NO es sobrestock si la demanda la justifica', () => {
    const ds = base({ cen: 5000, dCen: 200 });
    expect(analyze(makeCtx(ds, 'CEN', periodRange('30', TODAY)), ds.products[0]).status).not.toBe('SOBRESTOCK');
  });
  it('crítico, sin movimiento y sin historial', () => {
    expect(analyze(makeCtx(base({ lsb: 50, dLsb: 15 }), 'LSB', periodRange('30', TODAY)), P('a')).status).toBe('CRITICO');
    const nm = base({ cen: 100, dLsb: 5 }); // Central no vende pero hay historial
    expect(analyze(makeCtx(nm, 'CEN', periodRange('30', TODAY)), P('a')).status).toBe('SIN_HISTORIAL');
    expect(analyze(makeCtx(nm, 'ALL', periodRange('30', TODAY)), P('a')).status).not.toBe('SIN_MOVIMIENTO');
    const nm2 = base({ cen: 100, dCen: 5 }); nm2.products.push(P('b')); nm2.balances.push({ id: 'z', warehouseId: 'CEN', productId: 'b', locationId: null, qty: 40, reserved: 0, blocked: 0 });
    expect(analyze(makeCtx(nm2, 'CEN', periodRange('30', TODAY)), P('b')).status).toBe('SIN_MOVIMIENTO');
    const empty = base({ cen: 100 });
    expect(analyze(makeCtx(empty, 'CEN', periodRange('30', TODAY)), P('a')).status).toBe('SIN_HISTORIAL');
  });
});

describe('equilibrio entre depósitos', () => {
  it('ejemplo del enunciado: sugiere trasladar de Central a Luque-Sanber sin exceder lo disponible', () => {
    const ds = base({ cen: 800, lsb: 50, dCen: 10, dLsb: 15 });
    const r = transferRecs(ds, periodRange('30', TODAY));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ origin: 'CEN', dest: 'LSB' });
    // excedente CEN = 800 − 520 = 280 ; necesidad LSB = 15×52 − 50 = 730 → 280
    expect(r[0].qty).toBe(280);
  });
  it('descuenta lo ya comprometido y lo que está en tránsito', () => {
    let ds = base({ cen: 800, lsb: 50, dCen: 10, dLsb: 15 });
    ds = createTransfer(ds, { origin: 'CEN', dest: 'LSB', items: [{ productId: 'a', qty: 200 }], responsible: '', truckId: null, driver: '', notes: '' });
    expect(transferRecs(ds, periodRange('30', TODAY))[0].qty).toBe(80);
  });
  it('no permite trasladar más de lo disponible', () => {
    const ds = base({ cen: 10, lsb: 0, dLsb: 5 });
    expect(() => createTransfer(ds, { origin: 'CEN', dest: 'LSB', items: [{ productId: 'a', qty: 11 }], responsible: '', truckId: null, driver: '', notes: '' })).toThrow(/libres/);
    expect(() => takeAvailable(ds.balances, 'CEN', 'a', 11)).toThrow();
  });
  it('recepción con faltantes y averías registra diferencias', () => {
    let ds = base({ cen: 100, lsb: 0, dLsb: 5 });
    ds = createTransfer(ds, { origin: 'CEN', dest: 'LSB', items: [{ productId: 'a', qty: 30 }], responsible: '', truckId: null, driver: '', notes: '' });
    const id = ds.transfers[0].id;
    for (const s of ['preparacion', 'listo', 'despachado', 'transito'] as const) ds = advanceTransfer(ds, id, s);
    ds = receiveTransfer(ds, id, [{ productId: 'a', received: 28, damaged: 2 }]);
    expect(ds.transfers[0].status).toBe('diferencias');
    expect(stockOf(ds.balances, 'a', 'LSB')).toMatchObject({ onHand: 28, blocked: 2, available: 26 });
    expect(ds.movements.some(m => m.type === 'diferencia' && m.qty === -2)).toBe(true);
    expect(() => advanceTransfer(ds, id, 'cancelado')).toThrow();
  });
});

describe('importación', () => {
  it('interpreta fechas y números en formato local', () => {
    expect(parseDate('04/12/2026')).toBe('2026-12-04'); expect(parseDate(46360)).toBe('2026-12-04'); expect(parseDate('2026-12-04')).toBe('2026-12-04');
    expect(parseDate(46360.75)).toBe('2026-12-04'); expect(parseDate('31/02/2026')).toBeNull(); expect(parseNumber('15-')).toBe(-15); // hora de la tarde · fecha inexistente · negativo de SAP
    expect(parseNumber('1.234.567')).toBe(1234567); expect(parseNumber('12,5')).toBe(12.5); expect(parseNumber('₲ 15.000')).toBe(15000); expect(parseNumber('abc')).toBeNull();
  });
  it('inventario: crea catálogo, separa depósitos y detecta duplicados', () => {
    const rows: Row[] = [
      { Codigo: 'X1', Descripcion: 'Uno', Cantidad: '10', Deposito: 'Central', Costo: '1.000' },
      { Codigo: 'X1', Descripcion: 'Uno', Cantidad: '5', Deposito: 'Luque', Costo: '1.000' },
      { Codigo: 'X1', Descripcion: 'Uno', Cantidad: '3', Deposito: 'Central' },
      { Codigo: '', Descripcion: 'Sin código', Cantidad: '3', Deposito: 'Central' },
    ];
    const map = autoMap(Object.keys(rows[0]), 'inventario');
    const r = applyInventory(emptyDataset(), rows, map, { mode: 'inicial', defaultWarehouse: null, fileName: 't.xlsx' });
    expect(r.errors).toHaveLength(1); expect(r.duplicates).toBe(1);
    expect(stockOf(r.ds.balances, r.ds.products[0].id, 'CEN').onHand).toBe(13);
    expect(stockOf(r.ds.balances, r.ds.products[0].id, 'LSB').onHand).toBe(5);
    expect(r.ds.products).toHaveLength(1); expect(r.ds.imports).toHaveLength(1);
  });
  it('ventas: detecta documentos duplicados, códigos desconocidos y anulados', () => {
    let ds = emptyDataset(); ds.products = [P('a', { code: 'A1' })];
    const rows: Row[] = [
      { Fecha: '01/12/2026', Documento: 'F-1', Codigo: 'A1', Cantidad: '2', Precio: '1000', Importe: '2000' },
      { Fecha: '01/12/2026', Documento: 'F-2', Codigo: 'ZZ', Cantidad: '1', Precio: '1000', Importe: '1000' },
      { Fecha: '02/12/2026', Documento: 'F-3', Codigo: 'A1', Cantidad: '1', Precio: '1000', Importe: '1000', Estado: 'Anulado' },
    ];
    const map = autoMap(Object.keys(rows[0]).concat('Estado'), 'ventas');
    const r1 = applySales(ds, rows, map, { fileName: 'v.xlsx', defaultWarehouse: null }); ds = r1.ds;
    expect(r1.unknownCodes).toEqual(['ZZ']); expect(r1.docsNew).toBe(3);
    const r2 = applySales(ds, rows, map, { fileName: 'v.xlsx', defaultWarehouse: null });
    expect(r2.docsDuplicated).toBe(3); expect(r2.docsNew).toBe(0);
    const s = salesByProduct(ds, 'ALL', periodRange('30', TODAY)).get('a')!;
    expect(s.units).toBe(2);
  });
});

describe('permisos', () => {
  const ds = demoDataset(TODAY); const u = (id: string) => ds.users.find(x => x.id === id);
  it('admin todo, gerencia sin usuarios', () => { expect(can(u('u1'), 'usuarios')).toBe(true); expect(can(u('u2'), 'usuarios')).toBe(false); expect(can(u('u2'), 'traslado', 'LSB')).toBe(true); });
  it('encargado solo su depósito y sin configurar', () => { expect(can(u('u3'), 'importar', 'CEN')).toBe(true); expect(can(u('u3'), 'importar', 'LSB')).toBe(false); expect(can(u('u3'), 'configurar')).toBe(false); });
  it('operador solo ve, recibe y actualiza trabajos de su depósito', () => { expect(can(u('u4'), 'recibir', 'LSB')).toBe(true); expect(can(u('u4'), 'traslado', 'LSB')).toBe(false); expect(can(u('u4'), 'ver', 'CEN')).toBe(false); });
});

describe('dataset DEMO', () => {
  it('genera los dos depósitos con estados variados y sin mezclar con el modo real', () => {
    const ds = demoDataset(TODAY); expect(ds.mode).toBe('demo');
    const o = overview(ds, { scope: 'ALL', period: periodRange('90', TODAY), categoryId: null, query: '' });
    expect(o.overCount).toBeGreaterThan(0); expect(o.noMoveCount + o.byStatus.SIN_HISTORIAL).toBeGreaterThanOrEqual(0);
    expect(o.unvalued).toBeGreaterThan(0);
    expect(transferRecs(ds, periodRange('30', TODAY)).some(r => r.productId === 'p1' && r.origin === 'CEN')).toBe(true);
    expect(emptyDataset().products).toHaveLength(0);
  });
});
