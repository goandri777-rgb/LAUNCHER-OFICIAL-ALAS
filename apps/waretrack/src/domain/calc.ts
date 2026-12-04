/* Motor de cálculos de WARETRACK ALAS.
 * Funciones puras: reciben el Dataset y devuelven resultados. Sin efectos.
 * Las fórmulas están documentadas en docs/FORMULAS.md y cubiertas por calc.test.ts.
 *
 * Reglas generales:
 *  - Unidades y montos nunca se mezclan.
 *  - Costo (valor de inventario) y precio (valor comercial) se calculan por separado.
 *  - Si falta un dato se devuelve null (la UI lo muestra como SIN DATOS / NO VALORIZADO), nunca 0.
 *  - Los traslados entre depósitos NO son ventas: las ventas solo salen de sales_documents.
 */
import type { Balance, Dataset, Product, Scope, Settings, Thresholds, TransferStatus, User, WarehouseId } from './types';
import { WAREHOUSE_IDS } from './types';

/* ───────── Fechas ───────── */
export const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Días calendario entre a y b, ambos incluidos. */
export const daysIncl = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5) + 1;

export type Preset = '7' | '30' | '90' | '180' | '365' | 'custom';
export const PRESETS: { id: Preset; label: string }[] = [
  { id: '7', label: 'Últimos 7 días' }, { id: '30', label: 'Últimos 30 días' }, { id: '90', label: 'Últimos 90 días' },
  { id: '180', label: 'Últimos 6 meses' }, { id: '365', label: 'Últimos 12 meses' }, { id: 'custom', label: 'Personalizado' },
];
export interface Period { from: string; to: string; days: number }
/** Período que termina en `today` (incluido). 6 meses = 180 días y 12 meses = 365 días (convención documentada). */
export function periodRange(preset: Preset, today: string, custom?: { from: string; to: string }): Period {
  if (preset === 'custom' && custom && custom.from && custom.to && custom.from <= custom.to) return { from: custom.from, to: custom.to, days: daysIncl(custom.from, custom.to) };
  const n = preset === 'custom' ? 30 : Number(preset);
  return { from: addDays(today, -(n - 1)), to: today, days: n };
}

/* ───────── Umbrales ───────── */
export function thresholdsFor(s: Settings, categoryId: string | null): Thresholds {
  const o = (categoryId && s.categoryOverrides[categoryId]) || {};
  return {
    criticalDays: o.criticalDays ?? s.criticalDays, highDays: o.highDays ?? s.highDays, normalDays: o.normalDays ?? s.normalDays,
    targetDays: o.targetDays ?? s.targetDays, safetyDays: o.safetyDays ?? s.safetyDays, minHistoryDays: o.minHistoryDays ?? s.minHistoryDays,
  };
}

const inScope = (wh: WarehouseId | null, scope: Scope) => scope === 'ALL' || wh === scope;
const whs = (scope: Scope): WarehouseId[] => (scope === 'ALL' ? WAREHOUSE_IDS : [scope]);

/* ───────── Stock ───────── */
export interface Stock { onHand: number; reserved: number; blocked: number; available: number }
/** Disponible = físico − reservado − bloqueado/averiado (por saldo, nunca negativo). */
export function stockOf(balances: Balance[], productId: string, scope: Scope): Stock {
  const r: Stock = { onHand: 0, reserved: 0, blocked: 0, available: 0 };
  for (const b of balances) {
    if (b.productId !== productId || !inScope(b.warehouseId, scope)) continue;
    r.onHand += b.qty; r.reserved += b.reserved; r.blocked += b.blocked;
    r.available += Math.max(0, b.qty - b.reserved - b.blocked);
  }
  return r;
}

export const TRANSIT: TransferStatus[] = ['despachado', 'transito', 'recepcion'];
export const COMMITTED: TransferStatus[] = ['pendiente', 'preparacion', 'listo'];
/** Mercadería en tránsito hacia el alcance indicado. Al despachar se descuenta del origen y
 *  recién al recibir se suma al destino: así nunca se cuenta dos veces. */
export function inTransitOf(ds: Dataset, productId: string, scope: Scope): number {
  let n = 0;
  for (const t of ds.transfers) if (TRANSIT.includes(t.status) && inScope(t.dest, scope)) for (const i of t.items) if (i.productId === productId) n += i.qty;
  return n;
}
/** Unidades comprometidas en traslados aún no despachados desde un depósito. */
export function committedOut(ds: Dataset, productId: string, wh: WarehouseId): number {
  let n = 0;
  for (const t of ds.transfers) if (COMMITTED.includes(t.status) && t.origin === wh) for (const i of t.items) if (i.productId === productId) n += i.qty;
  return n;
}

/* ───────── Costos y valorización ───────── */
/** Costo unitario aplicable. Promedio ponderado = Σ(cant × costo) / Σ cant de los ingresos con costo.
 *  Último costo = costo del ingreso más reciente. Usa los costos del depósito; si no hay, los del producto en ALAS.
 *  Sin costos registrados → null (NO VALORIZADO). */
export function unitCost(ds: Dataset, productId: string, scope: Scope): number | null {
  let es = ds.costs.filter(c => c.productId === productId && c.cost > 0 && inScope(c.warehouseId, scope));
  if (!es.length) es = ds.costs.filter(c => c.productId === productId && c.cost > 0);
  if (!es.length) return null;
  if (ds.settings.valuation === 'ultimo') return [...es].sort((a, b) => a.date.localeCompare(b.date)).at(-1)!.cost;
  let q = 0, v = 0;
  for (const e of es) { const w = Math.max(e.qty, 0) || 1; q += w; v += w * e.cost; }
  return q ? v / q : null;
}

/* ───────── Ventas ───────── */
export interface SalesAgg {
  units: number; soldUnits: number; returnedUnits: number;
  gross: number; discount: number; returns: number; net: number;
  /** costo de ventas: null si alguna línea no trae costo */
  cogs: number | null; lines: number; docs: number;
}
export const emptySales = (): SalesAgg => ({ units: 0, soldUnits: 0, returnedUnits: 0, gross: 0, discount: 0, returns: 0, net: 0, cogs: 0, lines: 0, docs: 0 });

/** Índice de documentos válidos (excluye anulados) por id. */
export function docIndex(ds: Dataset) { const m = new Map<string, Dataset['salesDocs'][number]>(); for (const d of ds.salesDocs) if (d.status === 'valida') m.set(d.id, d); return m; }

/** Agrega ventas por producto en un período y alcance.
 *  Ventas netas (monto) = Σ importe neto de ventas − Σ importe neto de devoluciones.
 *  Unidades netas = vendidas − devueltas. Documentos anulados no cuentan.
 *  Documentos sin depósito identificado solo se cuentan en el consolidado ALAS. */
export function salesByProduct(ds: Dataset, scope: Scope, p: Period, idx = docIndex(ds)): Map<string, SalesAgg> {
  const out = new Map<string, SalesAgg>(); const seenDocs = new Map<string, Set<string>>();
  for (const it of ds.salesItems) {
    if (!it.productId) continue;
    const d = idx.get(it.docId); if (!d || d.date < p.from || d.date > p.to || !inScope(d.warehouseId, scope)) continue;
    let a = out.get(it.productId); if (!a) { a = emptySales(); out.set(it.productId, a); seenDocs.set(it.productId, new Set()); }
    a.lines++; seenDocs.get(it.productId)!.add(d.id);
    if (d.kind === 'venta') {
      a.soldUnits += it.qty; a.units += it.qty; a.gross += it.qty * it.unitPrice; a.discount += it.discount; a.net += it.net;
      a.cogs = a.cogs === null || it.cost === null ? null : a.cogs + it.cost;
    } else {
      a.returnedUnits += it.qty; a.units -= it.qty; a.returns += it.net; a.net -= it.net;
      a.cogs = a.cogs === null || it.cost === null ? null : a.cogs - it.cost;
    }
  }
  for (const [k, a] of out) a.docs = seenDocs.get(k)!.size;
  return out;
}

/** Ventas por día (unidades y monto netos) para gráficos de evolución. */
export function salesSeries(ds: Dataset, scope: Scope, p: Period, productIds?: Set<string>, bucket: 'dia' | 'mes' = 'dia') {
  const idx = docIndex(ds); const m = new Map<string, { units: number; net: number }>();
  for (const it of ds.salesItems) {
    if (!it.productId || (productIds && !productIds.has(it.productId))) continue;
    const d = idx.get(it.docId); if (!d || d.date < p.from || d.date > p.to || !inScope(d.warehouseId, scope)) continue;
    const k = bucket === 'mes' ? d.date.slice(0, 7) : d.date; const s = d.kind === 'venta' ? 1 : -1;
    const a = m.get(k) || { units: 0, net: 0 }; a.units += s * it.qty; a.net += s * it.net; m.set(k, a);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ k, ...v }));
}

/** Primera fecha con ventas registradas en el alcance (para saber si hay historial suficiente). */
export function firstSaleDate(ds: Dataset, scope: Scope): string | null {
  let f: string | null = null;
  for (const d of ds.salesDocs) if (d.status === 'valida' && inScope(d.warehouseId, scope) && (!f || d.date < f)) f = d.date;
  return f;
}

/* ───────── Inventario promedio y rotación ───────── */
export type AvgMethod = 'historico' | 'inicial_final' | 'actual';
/** Inventario promedio en unidades del período.
 *  historico: promedio de los saldos registrados en el período (≥2 cortes).
 *  inicial_final: (saldo registrado + saldo actual) / 2 — aproximación.
 *  actual: solo hay saldo actual — aproximación más débil. */
export function avgInventory(ds: Dataset, productId: string, scope: Scope, p: Period): { units: number; method: AvgMethod } {
  let units = 0; let worst: AvgMethod = 'historico';
  const rank: Record<AvgMethod, number> = { historico: 0, inicial_final: 1, actual: 2 };
  for (const wh of whs(scope)) {
    const snaps = ds.snapshots.filter(s => s.productId === productId && s.warehouseId === wh && s.date >= p.from && s.date <= p.to);
    const cur = stockOf(ds.balances, productId, wh).onHand;
    let u: number, m: AvgMethod;
    if (snaps.length >= 2) { u = snaps.reduce((a, s) => a + s.qty, 0) / snaps.length; m = 'historico'; }
    else if (snaps.length === 1) { u = (snaps[0].qty + cur) / 2; m = 'inicial_final'; }
    else { u = cur; m = 'actual'; }
    units += u; if (rank[m] > rank[worst]) worst = m;
  }
  return { units, method: worst };
}

export interface Rotation {
  /** Rotación financiera = costo de ventas / inventario promedio valorizado */
  financial: number | null;
  /** 'archivo' = costo de ventas importado; 'estimado' = unidades netas × costo unitario */
  cogsBasis: 'archivo' | 'estimado' | null;
  /** Rotación por unidades = unidades vendidas netas / inventario promedio en unidades */
  units: number | null;
  avgUnits: number; avgMethod: AvgMethod;
}
export function rotationOf(sales: SalesAgg | undefined, avg: { units: number; method: AvgMethod }, cost: number | null): Rotation {
  const s = sales || emptySales();
  let cogs: number | null = null, basis: Rotation['cogsBasis'] = null;
  if (s.lines && s.cogs !== null) { cogs = s.cogs; basis = 'archivo'; }
  else if (s.lines && cost !== null) { cogs = s.units * cost; basis = 'estimado'; }
  const avgValue = cost !== null ? avg.units * cost : null;
  return {
    financial: cogs !== null && avgValue ? cogs / avgValue : null, cogsBasis: cogs !== null && avgValue ? basis : null,
    units: avg.units > 0 ? s.units / avg.units : null, avgUnits: avg.units, avgMethod: avg.method,
  };
}

/* ───────── Cobertura y sobrestock ───────── */
export type Coverage = number | 'SIN VENTAS' | 'SIN DATOS';
/** Días de cobertura = stock disponible / promedio diario de unidades vendidas.
 *  Con ventas = 0: SIN VENTAS si hay historial cargado, SIN DATOS si no. Nunca infinito. */
export function coverage(available: number, daily: number, hasHistory: boolean): Coverage {
  if (daily > 0) return available / daily;
  return hasHistory ? 'SIN VENTAS' : 'SIN DATOS';
}
/** Stock de seguridad: el del producto si está cargado; si no, demanda diaria × días de seguridad. */
export const safetyStock = (prod: Product, daily: number, t: Thresholds) => prod.safetyStock ?? daily * t.safetyDays;
/** Stock objetivo = demanda diaria × días objetivo + stock de seguridad. */
export const targetStock = (prod: Product, daily: number, t: Thresholds) => daily * (prod.targetDays ?? t.targetDays) + safetyStock(prod, daily, t);
/** Sobrestock = máx(0, disponible − objetivo). */
export const overstock = (available: number, target: number) => Math.max(0, available - target);

export type StockStatus = 'ALTA' | 'NORMAL' | 'BAJA' | 'SOBRESTOCK' | 'CRITICO' | 'SIN_MOVIMIENTO' | 'SIN_HISTORIAL';
export const STATUS_META: Record<StockStatus, { label: string; color: string; soft: string; text: string }> = {
  ALTA: { label: 'Alta rotación', color: '#1466B0', soft: '#EAF2FA', text: '#0B4F8A' },
  NORMAL: { label: 'Rotación normal', color: '#16A34A', soft: '#E7F7EC', text: '#13753A' },
  BAJA: { label: 'Baja rotación', color: '#EAB308', soft: '#FEF7D6', text: '#8A6A00' },
  SOBRESTOCK: { label: 'Sobrestock', color: '#F97316', soft: '#FFEDE0', text: '#B4500C' },
  CRITICO: { label: 'Stock crítico', color: '#DC2626', soft: '#FDE8E8', text: '#A11B1B' },
  SIN_MOVIMIENTO: { label: 'Sin movimiento', color: '#7C3AED', soft: '#F0E9FF', text: '#5B21B6' },
  SIN_HISTORIAL: { label: 'Sin historial suficiente', color: '#94A3B8', soft: '#EEF2F6', text: '#475569' },
};

export interface ProductAnalysis {
  productId: string; scope: Scope; stock: Stock; inTransit: number;
  cost: number | null; value: number | null; priceValue: number | null;
  sales: SalesAgg; daily: number; monthly: number; dailyAmount: number; monthlyAmount: number;
  rotation: Rotation; coverage: Coverage; target: number | null; overUnits: number | null; overValue: number | null;
  status: StockStatus; actions: string[];
}

export interface Ctx { ds: Dataset; scope: Scope; period: Period; sales: Map<string, SalesAgg>; historyDays: number | null }
export function makeCtx(ds: Dataset, scope: Scope, period: Period): Ctx {
  const f = firstSaleDate(ds, scope);
  return { ds, scope, period, sales: salesByProduct(ds, scope, period), historyDays: f && f <= period.to ? daysIncl(f, period.to) : null };
}

export function analyze(ctx: Ctx, prod: Product): ProductAnalysis {
  const { ds, scope, period } = ctx; const t = thresholdsFor(ds.settings, prod.categoryId);
  const stock = stockOf(ds.balances, prod.id, scope); const inTransit = inTransitOf(ds, prod.id, scope);
  const cost = unitCost(ds, prod.id, scope); const sales = ctx.sales.get(prod.id) || emptySales();
  const daily = Math.max(0, sales.units) / period.days; const dailyAmount = sales.net / period.days;
  const hasHistory = ctx.historyDays !== null; const enough = hasHistory && ctx.historyDays! >= t.minHistoryDays;
  const cov = coverage(stock.available, daily, hasHistory);
  const rot = rotationOf(sales, avgInventory(ds, prod.id, scope, period), cost);
  const target = enough && daily > 0 ? targetStock(prod, daily, t) : null;
  const overUnits = target !== null ? overstock(stock.available, target) : null;

  let status: StockStatus;
  if (!enough) status = 'SIN_HISTORIAL';
  else if (sales.units <= 0) status = stock.onHand > 0 ? 'SIN_MOVIMIENTO' : 'SIN_HISTORIAL';
  else {
    const c = cov as number;
    if (c <= t.criticalDays) status = 'CRITICO';
    else if (overUnits! > 0) status = 'SOBRESTOCK';
    else if (c <= t.highDays) status = 'ALTA';
    else if (c <= t.normalDays) status = 'NORMAL';
    else status = 'BAJA';
  }
  const value = cost !== null ? stock.onHand * cost : null;
  const a = {
    productId: prod.id, scope, stock, inTransit, cost, value, priceValue: prod.price !== null ? stock.onHand * prod.price : null,
    sales, daily, monthly: daily * ds.settings.monthDays, dailyAmount, monthlyAmount: dailyAmount * ds.settings.monthDays,
    rotation: rot, coverage: cov, target, overUnits, overValue: overUnits !== null && cost !== null ? overUnits * cost : null,
    status, actions: [] as string[],
  };
  a.actions = recommend(a, t, prod);
  return a;
}

/** Recomendaciones operativas basadas en el estado calculado. Nunca ejecutan nada. */
export function recommend(a: Omit<ProductAnalysis, 'actions'>, t: Thresholds, prod: Product): string[] {
  const r: string[] = [];
  switch (a.status) {
    case 'SOBRESTOCK':
      r.push('Suspender reposición', 'Priorizar salida');
      if (typeof a.coverage === 'number' && a.coverage > (prod.targetDays ?? t.targetDays) * 3) r.push('Evaluar liquidación o promoción');
      break;
    case 'SIN_MOVIMIENTO': r.push('Revisar producto sin movimiento', 'Verificar inventario físico'); if (a.value) r.push('Evaluar liquidación o promoción'); break;
    case 'CRITICO': r.push('Reponer o evaluar traslado desde el otro depósito'); break;
    case 'BAJA': r.push('Suspender reposición', 'Priorizar salida'); break;
    case 'ALTA': case 'NORMAL': r.push('Mantener existencias'); break;
    case 'SIN_HISTORIAL': r.push('Cargar historial de ventas para analizar'); break;
  }
  if (a.stock.blocked > 0) r.push('Verificar inventario físico (stock bloqueado o averiado)');
  return r;
}

/* ───────── Equilibrio entre depósitos ───────── */
export interface TransferRec {
  productId: string; origin: WarehouseId; dest: WarehouseId; qty: number;
  origin_: ProductAnalysis; dest_: ProductAnalysis; surplus: number; need: number;
}
/** Sugerencia de traslado origen → destino.
 *  Excedente en origen = disponible − comprometido en traslados − (objetivo de origen, o stock de seguridad si no vende).
 *  Necesidad en destino = objetivo de destino − (disponible + en tránsito hacia destino).
 *  Cantidad sugerida = piso(mín(excedente, necesidad)). Nunca supera lo disponible. */
export function transferRecs(ds: Dataset, period: Period): TransferRec[] {
  const ctx = Object.fromEntries(WAREHOUSE_IDS.map(w => [w, makeCtx(ds, w, period)])) as Record<WarehouseId, Ctx>;
  const out: TransferRec[] = [];
  for (const prod of ds.products) {
    const A = Object.fromEntries(WAREHOUSE_IDS.map(w => [w, analyze(ctx[w], prod)])) as Record<WarehouseId, ProductAnalysis>;
    for (const o of WAREHOUSE_IDS) for (const d of WAREHOUSE_IDS) {
      if (o === d) continue; const ao = A[o], ad = A[d];
      if (ad.status === 'SIN_HISTORIAL' || ad.daily <= 0 || ad.target === null) continue;
      if (ao.status === 'SIN_HISTORIAL') continue;
      const t = thresholdsFor(ds.settings, prod.categoryId);
      const keep = ao.target ?? safetyStock(prod, 0, t);
      const surplus = ao.stock.available - committedOut(ds, prod.id, o) - keep;
      const need = ad.target - (ad.stock.available + ad.inTransit);
      const qty = Math.floor(Math.min(surplus, need, ao.stock.available));
      if (qty > 0) out.push({ productId: prod.id, origin: o, dest: d, qty, origin_: ao, dest_: ad, surplus, need });
    }
  }
  return out.sort((a, b) => b.qty * (b.origin_.cost ?? 0) - a.qty * (a.origin_.cost ?? 0) || b.qty - a.qty);
}

/* ───────── Totales para tableros ───────── */
export interface Filter { scope: Scope; period: Period; categoryId: string | null; query: string }
export const matchProduct = (p: Product, f: Pick<Filter, 'categoryId' | 'query'>) => {
  if (f.categoryId && p.categoryId !== f.categoryId) return false;
  const q = f.query.trim().toLowerCase(); return !q || p.code.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
};

export interface Overview {
  products: number; productsWithStock: number; onHand: number; available: number; reserved: number; blocked: number; inTransit: number;
  value: number; valuedUnits: number; valuedShare: number | null; priceValue: number; unvalued: number;
  sales: SalesAgg; daily: number; monthly: number; dailyAmount: number; monthlyAmount: number;
  rotationFin: number | null; rotationUnits: number | null; coverage: Coverage;
  overCount: number; overUnits: number; overValue: number; lowCount: number; noMoveCount: number; criticalCount: number;
  byStatus: Record<StockStatus, number>; hasSales: boolean; analyses: ProductAnalysis[];
}
export function overview(ds: Dataset, f: Filter): Overview {
  const ctx = makeCtx(ds, f.scope, f.period);
  const prods = ds.products.filter(p => matchProduct(p, f));
  const byStatus = Object.fromEntries(Object.keys(STATUS_META).map(k => [k, 0])) as Record<StockStatus, number>;
  const o: Overview = {
    products: prods.length, productsWithStock: 0, onHand: 0, available: 0, reserved: 0, blocked: 0, inTransit: 0,
    value: 0, valuedUnits: 0, valuedShare: null, priceValue: 0, unvalued: 0, sales: emptySales(), daily: 0, monthly: 0, dailyAmount: 0, monthlyAmount: 0,
    rotationFin: null, rotationUnits: null, coverage: 'SIN DATOS', overCount: 0, overUnits: 0, overValue: 0, lowCount: 0, noMoveCount: 0, criticalCount: 0,
    byStatus, hasSales: ctx.historyDays !== null, analyses: [],
  };
  let cogs = 0, avgVal = 0, avgU = 0, finOk = false;
  for (const p of prods) {
    const a = analyze(ctx, p); o.analyses.push(a);
    if (a.stock.onHand > 0) o.productsWithStock++;
    o.onHand += a.stock.onHand; o.available += a.stock.available; o.reserved += a.stock.reserved; o.blocked += a.stock.blocked; o.inTransit += a.inTransit;
    if (a.value !== null) { o.value += a.value; o.valuedUnits += a.stock.onHand; } else if (a.stock.onHand > 0) o.unvalued++;
    if (a.priceValue !== null) o.priceValue += a.priceValue;
    const s = a.sales; o.sales.units += s.units; o.sales.soldUnits += s.soldUnits; o.sales.returnedUnits += s.returnedUnits;
    o.sales.gross += s.gross; o.sales.discount += s.discount; o.sales.returns += s.returns; o.sales.net += s.net; o.sales.lines += s.lines; o.sales.docs += s.docs;
    if (a.rotation.financial !== null && a.cost !== null) { cogs += a.rotation.financial * a.rotation.avgUnits * a.cost; avgVal += a.rotation.avgUnits * a.cost; finOk = true; }
    avgU += a.rotation.avgUnits;
    byStatus[a.status]++;
    if (a.status === 'SOBRESTOCK') { o.overCount++; o.overUnits += a.overUnits || 0; o.overValue += a.overValue || 0; }
    if (a.status === 'BAJA') o.lowCount++; if (a.status === 'SIN_MOVIMIENTO') o.noMoveCount++; if (a.status === 'CRITICO') o.criticalCount++;
  }
  o.valuedShare = o.onHand > 0 ? o.valuedUnits / o.onHand : null;
  o.daily = Math.max(0, o.sales.units) / f.period.days; o.monthly = o.daily * ds.settings.monthDays;
  o.dailyAmount = o.sales.net / f.period.days; o.monthlyAmount = o.dailyAmount * ds.settings.monthDays;
  o.rotationFin = finOk && avgVal > 0 ? cogs / avgVal : null;
  o.rotationUnits = avgU > 0 && o.sales.lines ? o.sales.units / avgU : null;
  o.coverage = coverage(o.available, o.daily, o.hasSales);
  return o;
}

/* ───────── Permisos ───────── */
export type Action = 'ver' | 'importar' | 'editar_inventario' | 'traslado' | 'recibir' | 'trabajos' | 'configurar' | 'usuarios';
/** admin: todo. gerencia: todo menos usuarios, en ambos depósitos.
 *  encargado: opera solo sus depósitos (sin configuración). operador: ve sus depósitos, recibe y actualiza trabajos. */
export function can(u: User | undefined, action: Action, wh?: WarehouseId | null): boolean {
  if (!u) return false;
  if (u.role === 'admin') return true;
  if (u.role === 'gerencia') return action !== 'usuarios';
  const own = !wh || u.warehouses.includes(wh);
  if (u.role === 'encargado') return own && !['configurar', 'usuarios'].includes(action);
  return own && ['ver', 'recibir', 'trabajos'].includes(action);
}
