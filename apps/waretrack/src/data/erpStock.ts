/** Stock del ERP (planilla STOCK exportada de SAP). Una sola lectura y un solo caché para toda la app: la página
 *  "Stock ERP" y el botón "Ver stock" del mapa 3D leen lo mismo. Cada almacén del mapa se conecta con su código de
 *  almacén SAP (pedido del usuario, 10 dic 2026): LDAL = Depósito Central, LDLQ = Luque-Sanber, LDFA = Fábrica.
 *  Los demás códigos (LDDV, LFTD, LF01, sucursales…) son "Otros almacenes": se abren desde la barra de arriba del mapa.
 *  La planilla no trae costo y mezcla unidades de medida: nunca se suman cantidades de unidades distintas.
 *  La ubicación no se usa (pedido del usuario, 10 dic 2026): se lee pero no se muestra. "Jerarquía productos" no se lee
 *  (significado sin confirmar). */
import { create } from 'zustand';
import { get as idbGet, set as idbSet } from 'idb-keyval';

export interface StockRow {
  sourceRow: number;
  material: string;
  description: string;
  storageCode: string;
  center: string;
  location: string;
  lot: string;
  unit: string;
  free: number | null;
  available: number | null;
  blocked: number | null;
  customerDelivery: number | null;
  transit: number | null;
  /** Código EAN/UPC, Stock Minimo y Stock Maximo de SAP (10 dic 2026). Opcionales: una planilla guardada antes no los
   *  tiene (undefined) hasta que se vuelva a cargar el Excel. */
  ean?: string; minStock?: number | null; maxStock?: number | null;
  /** "Status mat.todos ce." de SAP (código: A, C, MP…; significado en SAP_STATUS). Opcional como los de arriba. */
  status?: string;
}

/** Códigos de "Status mat.todos ce." (tabla de SAP pasada por el usuario, 10 dic 2026). */
export const SAP_STATUS: Record<string, string> = {
  '0': 'Indefinido', '01': 'Bloq. para aprov./almacén', '02': 'Bloq. hoja de ruta', A: 'Alta rotación', B: 'Media rotación', C: 'Baja rotación',
  D: 'Discontinuo', E: 'Exceso o vencido comercializable', F: 'Vencido no comercializable', H: 'Sin vencimiento sin movimiento', I: 'Importante',
  L: 'Locales', MP: 'Materia prima', N: 'Nuevo', O: 'Obsoleto', P: 'Promocionales', R: 'Recuperado', S1: 'Sobrestock S1', S2: 'Sobrestock S2',
  S3: 'Sobrestock S3', SS: 'Sobrestock', U: 'Único',
};
export const sapStatus = (code: string | undefined) => (code ? SAP_STATUS[code.trim().toUpperCase()] ?? code : '');
export interface ErpSnapshot { fileName: string; loadedAt: string; rows: StockRow[] }

/** Almacenes del mapa ↔ código de almacén SAP. */
export const ERP_SITES = {
  CEN: { code: 'LDAL', name: 'Depósito Central' },
  LSB: { code: 'LDLQ', name: 'Luque-Sanber' },
  FAB: { code: 'LDFA', name: 'Fábrica' },
} as const;
export type ErpSite = keyof typeof ERP_SITES;
export const siteOfCode = (code: string): ErpSite | null =>
  (Object.keys(ERP_SITES) as ErpSite[]).find(s => ERP_SITES[s].code === code.trim().toUpperCase()) ?? null;
/** Lo que abre "Ver stock": un almacén del mapa o el resto de los códigos ("Otros almacenes"). */
export type ErpView = ErpSite | 'OTROS';

export const ERP_CACHE_KEY = 'waretrack-alas:stock-source';

const text = (v: unknown) => String(v ?? '').trim();
export const normalize = (v: unknown) => text(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const erpNumber = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = text(v).replace(/[^\d,.-]/g, '');
  if (!s || !/\d/.test(s)) return null;
  const neg = /^-|-$/.test(s); s = s.replace(/-/g, ''); // SAP exporta los negativos con el signo al final ("15-")
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
};

/** Filas de la planilla (primera hoja, fila 1 = encabezados) a filas de stock. */
export function parseStockMatrix(matrix: unknown[][]): StockRow[] {
  if (matrix.length < 2) throw new Error('La hoja no contiene filas de stock.');
  const headers = matrix[0].map(text);
  const col = (label: string) => headers.findIndex(h => normalize(h) === normalize(label));
  const c = {
    material: col('Material'), description: col('Texto breve de material'), storage: col('Almacén'), location: col('Ubicación'),
    lot: col('Lote'), center: col('Centro'), free: col('Libre utilización'), unit: col('Unidad medida base'), blocked: col('Bloqueado'),
    delivery: col('Entrega a Cliente'), transit: col('En traslado'), available: col('Disponible'),
    ean: col('Código EAN/UPC'), min: col('Stock Minimo'), max: col('Stock Maximo'), status: col('Status mat.todos ce.'),
  };
  const missing = ['material', 'storage', 'center', 'free', 'available'].filter(k => c[k as keyof typeof c] < 0);
  if (missing.length) throw new Error('Faltan columnas necesarias: ' + missing.join(', '));
  const opt = (raw: unknown[], i: number) => (i < 0 ? '' : text(raw[i]));
  const num = (raw: unknown[], i: number) => (i < 0 ? null : erpNumber(raw[i]));
  return matrix.slice(1).map((raw, i) => ({
    sourceRow: i + 2,
    material: text(raw[c.material]), description: opt(raw, c.description),
    storageCode: text(raw[c.storage]) || '(sin código)', center: text(raw[c.center]),
    location: opt(raw, c.location), lot: opt(raw, c.lot), unit: opt(raw, c.unit),
    free: erpNumber(raw[c.free]), available: erpNumber(raw[c.available]),
    blocked: num(raw, c.blocked), customerDelivery: num(raw, c.delivery), transit: num(raw, c.transit),
    ean: opt(raw, c.ean), minStock: num(raw, c.min), maxStock: num(raw, c.max), status: opt(raw, c.status),
  })).filter(r => r.material || r.storageCode !== '(sin código)');
}

export async function readStockFile(file: File): Promise<StockRow[]> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error('El archivo no contiene hojas.');
  return parseStockMatrix(XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, raw: true, defval: '', blankrows: false }));
}

/** Nivel de un material contra su Stock Minimo / Maximo de SAP. Se evalúa por material y unidad de medida (sus lotes
 *  se suman: el mínimo es del material, no del lote). Sin mínimo (0 o vacío) no hay "bajo mínimo"; igual con el máximo. */
export type ErpLevel = 'BAJO' | 'SOBRE' | null;
export interface ErpLevelInfo { available: number; min: number; max: number; level: ErpLevel }
export const levelKey = (r: StockRow) => `${r.material}|${r.unit}`;
const levelsCache = new WeakMap<StockRow[], Map<string, ErpLevelInfo>>();
export function erpLevels(rows: StockRow[]): Map<string, ErpLevelInfo> {
  const hit = levelsCache.get(rows); if (hit) return hit;
  const by = new Map<string, ErpLevelInfo>();
  for (const r of rows) { const k = levelKey(r); const x = by.get(k) ?? { available: 0, min: 0, max: 0, level: null }; x.available += r.available ?? 0; x.min = Math.max(x.min, r.minStock ?? 0); x.max = Math.max(x.max, r.maxStock ?? 0); by.set(k, x); }
  for (const x of by.values()) x.level = x.min > 0 && x.available < x.min ? 'BAJO' : x.max > 0 && x.available > x.max ? 'SOBRE' : null;
  levelsCache.set(rows, by); return by;
}
/** La planilla guardada es anterior a mínimos/máximos (hay que volver a cargar el Excel para verlos). */
export const erpStale = (rows: StockRow[]) => rows.length > 0 && rows[0].minStock === undefined;

/** Resumen de un almacén: cuenta filas y materiales; las cantidades solo se suman dentro de cada unidad de medida. */
export interface ErpSummary { rows: number; materials: number; blocked: number; delivery: number; transit: number; withMin: number; below: number; over: number; units: { unit: string; rows: number; free: number }[] }
const sumCache = new WeakMap<StockRow[], ErpSummary>();
export function erpSummary(rows: StockRow[]): ErpSummary {
  const hit = sumCache.get(rows); if (hit) return hit; const out = erpSummaryOf(rows); sumCache.set(rows, out); return out;
}
function erpSummaryOf(rows: StockRow[]): ErpSummary {
  const by = new Map<string, { unit: string; rows: number; free: number }>();
  for (const r of rows) { const k = r.unit || '—'; const u = by.get(k) ?? { unit: k, rows: 0, free: 0 }; u.rows++; u.free += r.free ?? 0; by.set(k, u); }
  const lv = [...erpLevels(rows).values()];
  return {
    rows: rows.length, materials: new Set(rows.map(r => r.material)).size,
    blocked: rows.filter(r => (r.blocked ?? 0) > 0).length,
    delivery: rows.filter(r => (r.customerDelivery ?? 0) > 0).length,
    transit: rows.filter(r => (r.transit ?? 0) > 0).length,
    withMin: lv.filter(x => x.min > 0).length, below: lv.filter(x => x.level === 'BAJO').length, over: lv.filter(x => x.level === 'SOBRE').length,
    units: [...by.values()].sort((a, b) => b.rows - a.rows || a.unit.localeCompare(b.unit)),
  };
}

interface ErpState {
  ready: boolean; loading: boolean; error: string; snap: ErpSnapshot | null;
  /** pedido de abrir un stock desde fuera del mapa (barra de arriba); el mapa lo toma y lo limpia */ request: ErpView | null;
  open: (v: ErpView | null) => void;
  /** lee la última planilla guardada en este navegador (una sola vez) */ init: () => void;
  /** lee un Excel nuevo y lo guarda como la planilla vigente */ load: (file: File) => Promise<boolean>;
}
let started = false;
export const useErpStock = create<ErpState>((set) => ({
  ready: false, loading: false, error: '', snap: null, request: null,
  open: v => set({ request: v }),
  init: () => {
    if (started) return; started = true;
    idbGet<ErpSnapshot>(ERP_CACHE_KEY)
      .then(snap => set(s => (s.snap ? {} : { snap: snap ?? null })))
      .catch(() => set({ error: 'No se pudo recuperar la última planilla guardada en este navegador.' }))
      .finally(() => set({ ready: true }));
  },
  load: async (file) => {
    set({ loading: true, error: '' });
    try {
      const snap: ErpSnapshot = { rows: await readStockFile(file), fileName: file.name, loadedAt: new Date().toISOString() };
      set({ snap, ready: true });
      try { await idbSet(ERP_CACHE_KEY, snap); } catch { set({ error: 'La planilla se leyó, pero no se pudo conservar en este navegador.' }); }
      return true;
    } catch (e) {
      set({ error: 'No se pudo leer el Excel: ' + (e as Error).message });
      return false;
    } finally { set({ loading: false }); }
  },
}));

/** Filas de un almacén del mapa (por su código SAP) o de todos los demás códigos. */
/* Cachés por planilla (11 dic 2026): abrir la tabla de un almacén recalculaba filas, resumen y niveles (~90 ms trabados
 * justo al final del zoom). Mismas entradas, mismo resultado: se guarda por identidad (las filas no se modifican). */
const rowsCache = new WeakMap<ErpSnapshot, Map<ErpView, StockRow[]>>();
export const erpRowsOf = (snap: ErpSnapshot | null, v: ErpView): StockRow[] => {
  if (!snap) return [];
  let m = rowsCache.get(snap); if (!m) rowsCache.set(snap, (m = new Map()));
  let rows = m.get(v); if (!rows) m.set(v, (rows = snap.rows.filter(r => (v === 'OTROS' ? !siteOfCode(r.storageCode) : r.storageCode === ERP_SITES[v].code))));
  return rows;
};

/** Códigos de almacén presentes (con su centro), de más a menos filas. */
export function erpCodes(rows: StockRow[]) {
  const by = new Map<string, { code: string; centers: Set<string>; rows: number }>();
  for (const r of rows) { const c = by.get(r.storageCode) ?? { code: r.storageCode, centers: new Set<string>(), rows: 0 }; c.rows++; if (r.center) c.centers.add(r.center); by.set(r.storageCode, c); }
  return [...by.values()].map(c => ({ code: c.code, center: [...c.centers].sort().join(', '), rows: c.rows })).sort((a, b) => b.rows - a.rows || a.code.localeCompare(b.code));
}
