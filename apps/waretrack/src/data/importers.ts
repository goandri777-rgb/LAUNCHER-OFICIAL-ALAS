/* Importación de inventario y ventas desde XLSX/CSV.
 * parseFile → filas crudas; autoMap → columnas sugeridas; applyInventory / applySales → Dataset NUEVO + informe.
 * Nada se guarda hasta que el usuario confirma (la UI guarda r.ds solo al confirmar). */
import type { Balance, CostEntry, Dataset, Product, SalesDoc, SalesItem, Snapshot, WarehouseId } from '../domain/types';
import { iso } from '../domain/calc';
import { nowIso, uid, userName, withAudit } from '../domain/ops';

export type Row = Record<string, unknown>;

export async function parseFile(file: File): Promise<{ headers: string[]; rows: Row[] }> {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: false, raw: false, codepage: 65001 });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Row>(ws, { defval: '', raw: true });
  const headers = rows.length ? Object.keys(rows[0]) : [];
  return { headers, rows };
}

/* ───────── Normalización ───────── */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Números en formato local: "1.234.567" → 1234567 ; "12,5" → 12.5 ; "₲ 15.000" → 15000. Vacío/ilegible → null. */
export function parseNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v === null || v === undefined) return null;
  let s = String(v).trim(); if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || /^-|-$/.test(s.replace(/[^\d,.-]/g, '')); // SAP exporta los negativos con el signo al final ("15-")
  s = s.replace(/[^\d.,]/g, ''); if (!s || !/\d/.test(s)) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s); return Number.isFinite(n) ? (neg ? -n : n) : null;
}
/** Fechas: serial de Excel, dd/mm/aaaa, aaaa-mm-dd, Date. Ilegible → null. */
export function parseDate(v: unknown): string | null {
  if (v instanceof Date && !isNaN(+v)) return iso(v);
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v + 1e-6) * 864e5); /* la parte decimal es la hora: redondear pasaba las de la tarde al día siguiente */ return d.toISOString().slice(0, 10); }
  const s = String(v ?? '').trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; const mo = +m[2], d = +m[1]; if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(+y, mo, 0)).getUTCDate()) return null; return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
  return null;
}
/** "Central", "CEN", "deposito central" → CEN ; "Luque", "Sanber", "LSB" → LSB */
export function parseWarehouse(v: unknown): WarehouseId | null {
  const s = norm(String(v ?? '')); if (!s) return null;
  if (/\b(cen|central)\b/.test(s)) return 'CEN';
  if (/(luque|sanber|lsb)/.test(s)) return 'LSB';
  return null;
}

/* ───────── Mapeo de columnas ───────── */
export const FIELDS = {
  inventario: [
    { k: 'code', l: 'Código', req: true, syn: ['codigo', 'cod', 'articulo', 'item', 'sku', 'codigo articulo', 'numero de articulo'] },
    { k: 'description', l: 'Descripción', req: false, syn: ['descripcion', 'nombre', 'detalle', 'descripcion articulo', 'producto'] },
    { k: 'qty', l: 'Cantidad', req: true, syn: ['cantidad', 'cant', 'stock', 'existencia', 'existencias', 'en stock', 'saldo'] },
    { k: 'uom', l: 'Unidad de medida', req: false, syn: ['unidad', 'um', 'unidad de medida', 'u m'] },
    { k: 'warehouse', l: 'Depósito', req: false, syn: ['deposito', 'almacen', 'sucursal', 'bodega'] },
    { k: 'sector', l: 'Sector', req: false, syn: ['sector', 'zona'] },
    { k: 'location', l: 'Ubicación', req: false, syn: ['ubicacion', 'posicion', 'location'] },
    { k: 'cost', l: 'Costo unitario', req: false, syn: ['costo', 'costo unitario', 'precio costo', 'costo promedio'] },
    { k: 'price', l: 'Precio de venta', req: false, syn: ['precio', 'precio venta', 'precio de venta', 'pvp'] },
    { k: 'category', l: 'Categoría', req: false, syn: ['categoria', 'familia', 'grupo', 'rubro'] },
    { k: 'notes', l: 'Observaciones', req: false, syn: ['observaciones', 'obs', 'nota', 'comentario'] },
  ],
  ventas: [
    { k: 'date', l: 'Fecha', req: true, syn: ['fecha', 'fecha documento', 'fecha factura', 'fecha contabilizacion'] },
    { k: 'doc', l: 'Nº de documento', req: true, syn: ['documento', 'numero', 'nro', 'factura', 'numero documento', 'comprobante', 'n documento'] },
    { k: 'code', l: 'Código del producto', req: true, syn: ['codigo', 'cod', 'articulo', 'item', 'sku', 'codigo articulo'] },
    { k: 'description', l: 'Descripción', req: false, syn: ['descripcion', 'nombre', 'detalle', 'producto'] },
    { k: 'qty', l: 'Cantidad vendida', req: true, syn: ['cantidad', 'cant', 'cantidad vendida', 'unidades'] },
    { k: 'uom', l: 'Unidad de medida', req: false, syn: ['unidad', 'um', 'unidad de medida'] },
    { k: 'price', l: 'Precio unitario', req: false, syn: ['precio', 'precio unitario', 'p unitario', 'precio unit'] },
    { k: 'discount', l: 'Descuento', req: false, syn: ['descuento', 'desc', 'bonificacion'] },
    { k: 'net', l: 'Importe neto', req: false, syn: ['importe', 'importe neto', 'total', 'neto', 'total linea', 'monto'] },
    { k: 'cost', l: 'Costo de venta', req: false, syn: ['costo', 'costo de venta', 'costo venta', 'costo total'] },
    { k: 'warehouse', l: 'Depósito / sucursal', req: false, syn: ['deposito', 'almacen', 'sucursal', 'bodega'] },
    { k: 'status', l: 'Estado / tipo', req: false, syn: ['estado', 'tipo', 'tipo documento', 'situacion'] },
  ],
} as const;
export type Kind = keyof typeof FIELDS;
export type Mapping = Record<string, string | null>;

export function autoMap(headers: string[], kind: Kind): Mapping {
  const m: Mapping = {}; const used = new Set<string>();
  for (const f of FIELDS[kind]) {
    const h = headers.find(x => !used.has(x) && (f.syn as readonly string[]).includes(norm(x))) ?? headers.find(x => !used.has(x) && (f.syn as readonly string[]).some(s => norm(x).startsWith(s)));
    m[f.k] = h ?? null; if (h) used.add(h);
  }
  return m;
}
const get = (r: Row, m: Mapping, k: string) => (m[k] ? r[m[k]!] : undefined);
const str = (v: unknown) => String(v ?? '').trim();

export interface Issue { row: number; msg: string }

/* ───────── Inventario ───────── */
export type InvMode = 'inicial' | 'actualizacion' | 'ajuste';
export interface InvDiff { code: string; description: string; warehouseId: WarehouseId; location: string; before: number; after: number; isNew: boolean }
export interface InvResult { ds: Dataset; errors: Issue[]; warnings: Issue[]; duplicates: number; created: number; diffs: InvDiff[]; applied: number }

/** Inicial: reemplaza todo el stock de los depósitos presentes en el archivo.
 *  Actualización: reemplaza el stock de los productos presentes (por depósito).
 *  Ajuste: suma (o resta) las cantidades del archivo al stock existente. */
export function applyInventory(ds0: Dataset, rows: Row[], m: Mapping, o: { mode: InvMode; defaultWarehouse: WarehouseId | null; fileName: string }): InvResult {
  const errors: Issue[] = [], warnings: Issue[] = []; let duplicates = 0, created = 0;
  const products = [...ds0.products]; const categories = [...ds0.categories]; const byCode = new Map(products.map(p => [p.code.toUpperCase(), p]));
  const locByCode = new Map(ds0.locations.map(l => [`${l.warehouseId}|${l.code.toUpperCase()}`, l.id]));
  type Agg = { productId: string; wh: WarehouseId; locationId: string | null; locLabel: string; qty: number };
  const agg = new Map<string, Agg>(); const costs: CostEntry[] = [];
  rows.forEach((r, i) => {
    const n = i + 2; const code = str(get(r, m, 'code')).toUpperCase();
    if (!code) { errors.push({ row: n, msg: 'Falta el código' }); return; }
    const qty = parseNumber(get(r, m, 'qty'));
    if (qty === null) { errors.push({ row: n, msg: `${code}: cantidad inválida` }); return; }
    if (qty < 0 && o.mode !== 'ajuste') { errors.push({ row: n, msg: `${code}: cantidad negativa (solo se permite en ajuste)` }); return; }
    if (!Number.isInteger(qty)) warnings.push({ row: n, msg: `${code}: cantidad con decimales (${qty})` });
    const wh = parseWarehouse(get(r, m, 'warehouse')) ?? o.defaultWarehouse;
    if (!wh) { errors.push({ row: n, msg: `${code}: no se reconoce el depósito "${str(get(r, m, 'warehouse'))}"` }); return; }
    let p = byCode.get(code);
    const desc = str(get(r, m, 'description'));
    const catName = str(get(r, m, 'category'));
    let catId: string | null = null;
    if (catName) { let c = categories.find(x => norm(x.name) === norm(catName)); if (!c) { c = { id: uid('cat'), name: catName }; categories.push(c); } catId = c.id; }
    const price = parseNumber(get(r, m, 'price'));
    if (!p) { p = { id: uid('prd'), code, description: desc || code, categoryId: catId, uom: str(get(r, m, 'uom')) || 'un', price: price && price > 0 ? price : null, safetyStock: null, targetDays: null }; products.push(p); byCode.set(code, p); created++; }
    else {
      const upd: Product = { ...p };
      if (desc && !p.description) upd.description = desc; if (catId && !p.categoryId) upd.categoryId = catId; if (price && price > 0) upd.price = price;
      const ix = products.findIndex(x => x.id === p!.id); products[ix] = upd; byCode.set(code, upd); p = upd;
    }
    const locRaw = str(get(r, m, 'location')).toUpperCase();
    let locationId: string | null = null;
    if (locRaw) { locationId = locByCode.get(`${wh}|${locRaw}`) ?? null; if (!locationId) warnings.push({ row: n, msg: `${code}: ubicación "${locRaw}" no registrada en ${wh} → queda pendiente de ubicación` }); }
    const key = `${p.id}|${wh}|${locationId ?? ''}`; const prev = agg.get(key);
    if (prev) { duplicates++; warnings.push({ row: n, msg: `${code}: fila repetida para el mismo depósito y ubicación — se suman las cantidades` }); prev.qty += qty; }
    else agg.set(key, { productId: p.id, wh, locationId, locLabel: locRaw, qty });
    const cost = parseNumber(get(r, m, 'cost'));
    if (cost !== null && cost > 0) costs.push({ productId: p.id, warehouseId: wh, date: iso(new Date()), qty: Math.max(qty, 0), cost, source: o.fileName });
    else if (cost !== null && cost <= 0) warnings.push({ row: n, msg: `${code}: costo ${cost} ignorado` });
  });

  // Aplicación
  let balances: Balance[] = ds0.balances.map(b => ({ ...b }));
  const whsInFile = new Set([...agg.values()].map(a => a.wh));
  const touched = new Set([...agg.values()].map(a => `${a.productId}|${a.wh}`));
  const before = (pid: string, wh: WarehouseId) => ds0.balances.filter(b => b.productId === pid && b.warehouseId === wh).reduce((s, b) => s + b.qty, 0);
  if (o.mode === 'inicial') balances = balances.filter(b => !whsInFile.has(b.warehouseId));
  if (o.mode === 'actualizacion') balances = balances.filter(b => !touched.has(`${b.productId}|${b.warehouseId}`));
  for (const a of agg.values()) {
    const b = balances.find(x => x.productId === a.productId && x.warehouseId === a.wh && x.locationId === a.locationId);
    if (o.mode === 'ajuste') {
      if (b) b.qty += a.qty; else balances.push({ id: uid('bal'), warehouseId: a.wh, productId: a.productId, locationId: a.locationId, qty: a.qty, reserved: 0, blocked: 0 });
    } else if (b) b.qty += a.qty; else balances.push({ id: uid('bal'), warehouseId: a.wh, productId: a.productId, locationId: a.locationId, qty: a.qty, reserved: 0, blocked: 0 });
  }
  const neg = balances.filter(b => b.qty < 0);
  for (const b of neg) { const p = products.find(x => x.id === b.productId); errors.push({ row: 0, msg: `${p?.code}: el ajuste deja stock negativo en ${b.warehouseId}` }); }
  balances = balances.filter(b => b.qty > 0 || b.reserved > 0 || b.blocked > 0);

  const diffs: InvDiff[] = []; const snaps: Snapshot[] = []; const today = iso(new Date());
  const keys = new Set(o.mode === 'inicial' ? [...ds0.balances.filter(b => whsInFile.has(b.warehouseId)).map(b => `${b.productId}|${b.warehouseId}`), ...touched] : [...touched]);
  const movements = [...ds0.movements]; const user = userName(ds0);
  for (const k of keys) {
    const [pid, wh] = k.split('|') as [string, WarehouseId]; const p = products.find(x => x.id === pid)!;
    const b0 = before(pid, wh), b1 = balances.filter(b => b.productId === pid && b.warehouseId === wh).reduce((s, b) => s + b.qty, 0);
    const locs = [...agg.values()].filter(a => a.productId === pid && a.wh === wh).map(a => a.locLabel || 'pendiente').join(', ');
    diffs.push({ code: p.code, description: p.description, warehouseId: wh, location: locs, before: b0, after: b1, isNew: !ds0.products.some(x => x.id === pid) });
    snaps.push({ date: today, warehouseId: wh, productId: pid, qty: b1 });
    if (b1 !== b0) movements.unshift({ id: uid('mov'), date: nowIso(), type: o.mode === 'ajuste' ? 'ajuste' : 'importacion', warehouseId: wh, productId: pid, qty: b1 - b0, ref: o.fileName, user });
  }
  const rec = { id: uid('imp'), kind: 'inventario' as const, date: nowIso(), fileName: o.fileName, user, mode: o.mode, rows: rows.length, applied: agg.size, skipped: errors.length, warnings: warnings.length, note: `${created} productos nuevos · ${diffs.filter(d => d.before !== d.after).length} saldos cambiados` };
  let ds: Dataset = { ...ds0, products, categories, balances, costs: [...ds0.costs, ...costs], snapshots: [...ds0.snapshots.filter(s => !(s.date === today && keys.has(`${s.productId}|${s.warehouseId}`))), ...snaps], movements, imports: [rec, ...ds0.imports] };
  ds = withAudit(ds, 'importar', 'inventario', `${o.fileName} (${o.mode}): ${rec.note}`);
  return { ds, errors, warnings, duplicates, created, diffs: diffs.sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before)), applied: agg.size };
}

/* ───────── Ventas ───────── */
export interface SalesResult { ds: Dataset; errors: Issue[]; warnings: Issue[]; docsNew: number; docsDuplicated: number; unknownCodes: string[]; lines: number; from: string | null; to: string | null }

export function applySales(ds0: Dataset, rows: Row[], m: Mapping, o: { fileName: string; defaultWarehouse: WarehouseId | null }): SalesResult {
  const errors: Issue[] = [], warnings: Issue[] = []; const unknown = new Set<string>();
  const byCode = new Map(ds0.products.map(p => [p.code.toUpperCase(), p]));
  const existing = new Set(ds0.salesDocs.map(d => `${d.kind}|${d.number}`));
  const importId = uid('imp');
  const docs = new Map<string, SalesDoc>(); const items: SalesItem[] = []; const dupDocs = new Set<string>();
  let from: string | null = null, to: string | null = null;
  rows.forEach((r, i) => {
    const n = i + 2; const number = str(get(r, m, 'doc'));
    if (!number) { errors.push({ row: n, msg: 'Falta el número de documento' }); return; }
    const date = parseDate(get(r, m, 'date')); if (!date) { errors.push({ row: n, msg: `${number}: fecha inválida "${str(get(r, m, 'date'))}"` }); return; }
    const code = str(get(r, m, 'code')).toUpperCase(); if (!code) { errors.push({ row: n, msg: `${number}: falta el código del producto` }); return; }
    let qty = parseNumber(get(r, m, 'qty')); if (qty === null || qty === 0) { errors.push({ row: n, msg: `${number}: cantidad inválida` }); return; }
    const st = norm(str(get(r, m, 'status')));
    const anulado = /anulad|cancelad|void/.test(st);
    const devol = qty < 0 || /devol|nota de cred|credito|nc\b/.test(st);
    qty = Math.abs(qty);
    const kind: SalesDoc['kind'] = devol ? 'devolucion' : 'venta';
    const key = `${kind}|${number}`;
    if (existing.has(key)) { dupDocs.add(key); return; }
    const price = parseNumber(get(r, m, 'price')); const disc = Math.abs(parseNumber(get(r, m, 'discount')) ?? 0);
    let net = parseNumber(get(r, m, 'net')); if (net !== null) net = Math.abs(net);
    if (net === null && price === null) { errors.push({ row: n, msg: `${number}: falta importe o precio unitario` }); return; }
    const unitPrice = price !== null ? Math.abs(price) : (net! + disc) / qty;
    if (net === null) net = qty * unitPrice - disc;
    const costRaw = parseNumber(get(r, m, 'cost'));
    const wh = parseWarehouse(get(r, m, 'warehouse')) ?? o.defaultWarehouse;
    let d = docs.get(key);
    if (!d) { d = { id: uid('sd'), number, date, warehouseId: wh, kind, status: anulado ? 'anulada' : 'valida', importId }; docs.set(key, d); }
    else if (d.date !== date) warnings.push({ row: n, msg: `${number}: líneas del mismo documento con fechas distintas (se usa ${d.date})` });
    const p = byCode.get(code); if (!p) unknown.add(code);
    items.push({ docId: d.id, productId: p?.id ?? null, code, qty, unitPrice, discount: disc, net, cost: costRaw !== null ? Math.abs(costRaw) : null });
    if (!from || date < from) from = date; if (!to || date > to) to = date;
  });
  if (unknown.size) warnings.push({ row: 0, msg: `${unknown.size} códigos no existen en el catálogo: se guardan pero no se incluyen en los análisis por producto hasta cargarlos` });
  const user = userName(ds0);
  const rec = { id: importId, kind: 'ventas' as const, date: nowIso(), fileName: o.fileName, user, mode: 'historial', rows: rows.length, applied: items.length, skipped: errors.length + dupDocs.size, warnings: warnings.length, note: `${docs.size} documentos nuevos · ${dupDocs.size} duplicados omitidos · ${unknown.size} códigos desconocidos` };
  let ds: Dataset = { ...ds0, salesDocs: [...ds0.salesDocs, ...docs.values()], salesItems: [...ds0.salesItems, ...items], imports: [rec, ...ds0.imports] };
  ds = withAudit(ds, 'importar', 'ventas', `${o.fileName}: ${rec.note}`);
  return { ds, errors, warnings, docsNew: docs.size, docsDuplicated: dupDocs.size, unknownCodes: [...unknown], lines: items.length, from, to };
}

/** Exporta filas a XLSX (descarga en el navegador). */
export async function exportXlsx(fileName: string, sheets: { name: string; rows: Record<string, unknown>[] }[]) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const s of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(s.rows.length ? s.rows : [{ '': 'Sin datos' }]), s.name.slice(0, 31));
  XLSX.writeFile(wb, fileName);
}
