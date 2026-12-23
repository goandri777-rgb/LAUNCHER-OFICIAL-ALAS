/** Rotación de stock (pedido del usuario, 10 dic 2026: "la carpeta STOCK es la base del proyecto").
 *  Lee el Excel "Analisis_Stock_Rotacion" (hoja Analisis_SKU: un renglón por material y almacén SAP, armado con STOCK.XLSX
 *  y las ventas del período) y lo guarda en este navegador, igual que la planilla STOCK. Los valores se toman tal cual
 *  vienen calculados en el Excel (chip de rotación, cobertura, exceso): la app no los recalcula ni inventa nada.
 *  Chips: ALTA (cobertura ≤ 30 d), NORMAL (30–90 d), BAJA (> 90 d: sobrestock), SIN VENTAS (stock sin ventas en el
 *  período), QUIEBRE (vendió y no tiene stock), SIN STOCK (ni stock ni ventas). El exceso se valoriza a precio de
 *  venta (la planilla no trae costo) y solo para lo que se vendió en el período. */
import { create } from 'zustand';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import type { WorkBook } from 'xlsx';
import { erpNumber, normalize, useErpStock } from './erpStock';

export const ROTS = ['ALTA', 'NORMAL', 'BAJA', 'SIN VENTAS', 'QUIEBRE', 'SIN STOCK'] as const;
export type Rot = (typeof ROTS)[number];
/** Rótulo corto para la interfaz. */
export const ROT_LABEL: Record<Rot, string> = { ALTA: 'Alta', NORMAL: 'Normal', BAJA: 'Baja', 'SIN VENTAS': 'Sin ventas', QUIEBRE: 'Sin stock', 'SIN STOCK': 'Sin movimiento' };
/** Qué significa cada chip (textos de la hoja Parametros del Excel). */
export const ROT_HINT: Record<Rot, string> = {
  ALTA: 'Cobertura menor a 30 días',
  NORMAL: 'Cobertura de 30 a 90 días',
  BAJA: 'Cobertura mayor a 90 días',
  'SIN VENTAS': 'Sin ventas en el período',
  QUIEBRE: 'Con ventas en el período y sin stock',
  'SIN STOCK': 'Sin stock ni ventas',
};

export interface RotRow {
  material: string; description: string; code: string; unit: string;
  stock: number; blocked: number; sold: number; daily: number;
  /** días de stock al ritmo del período; null sin ventas */ coverage: number | null;
  rot: Rot; excess: number; /** precio unitario de venta (Gs); null si no se vendió */ price: number | null;
  /** exceso a precio de venta (Gs) */ excessValue: number; lost: number;
}
export interface RotSnapshot { fileName: string; loadedAt: string; /** "01–10/12/2026" */ period: string; days: number; rows: RotRow[] }

export const ROT_CACHE_KEY = 'waretrack-alas:rotacion';
export const rotKey = (code: string, material: string) => `${code}|${material}`;

/** Lee el libro del análisis. Falla con un mensaje claro si no tiene la hoja Analisis_SKU. */
export async function parseRotationBook(wb: WorkBook, fileName: string): Promise<RotSnapshot> {
  const XLSX = await import('xlsx');
  const ws = wb.Sheets.Analisis_SKU; if (!ws) throw new Error('El Excel no tiene la hoja Analisis_SKU.');
  const m = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '', blankrows: false });
  const head = (m[0] ?? []).map(normalize); const col = (l: string) => head.indexOf(normalize(l));
  const c = { mat: col('Material'), desc: col('Descripción'), code: col('Almacén'), unit: col('UM'), stock: col('Stock disponible'), blocked: col('Bloqueado'),
    sold: col('Ventas netas (u)'), daily: col('Venta diaria (u)'), cov: col('Cobertura (días)'), rot: col('Rotación'), excess: col('Exceso (u)'),
    price: col('Precio unit. (Gs)'), value: col('Valor exceso a precio venta (Gs)'), lost: col('Demanda perdida (u)') };
  const miss = Object.entries(c).filter(([, i]) => i < 0).map(([k]) => k);
  if (miss.length) throw new Error('Faltan columnas en Analisis_SKU: ' + miss.join(', '));
  const n = (r: unknown[], i: number) => erpNumber(r[i]) ?? 0; const t = (r: unknown[], i: number) => String(r[i] ?? '').trim();
  const rows: RotRow[] = [];
  for (const r of m.slice(1)) {
    const rot = t(r, c.rot).toUpperCase() as Rot; if (!t(r, c.mat) || !ROTS.includes(rot)) continue;
    const price = erpNumber(r[c.price]);
    rows.push({ material: t(r, c.mat), description: t(r, c.desc), code: t(r, c.code).toUpperCase(), unit: t(r, c.unit),
      stock: n(r, c.stock), blocked: n(r, c.blocked), sold: n(r, c.sold), daily: n(r, c.daily), coverage: erpNumber(r[c.cov]),
      rot, excess: n(r, c.excess), price: price && price > 0 ? price : null, excessValue: n(r, c.value), lost: n(r, c.lost) });
  }
  if (!rows.length) throw new Error('La hoja Analisis_SKU no tiene materiales.');
  // período y días: del Resumen ("Ventas: 01–10/12/2026 …") y de Parametros ("Días del período de ventas")
  const cells = (name: string) => (wb.Sheets[name] ? XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: '' }) : []);
  const sub = String(cells('Resumen')[1]?.[0] ?? ''); const period = sub.match(/Ventas:\s*([^(·]+?)\s*(\(|·|$)/)?.[1]?.trim() ?? '';
  const pd = cells('Parametros').find(r => normalize(r[0]).startsWith('dias del periodo')); const days = erpNumber(pd?.[1]) ?? 0;
  return { fileName, loadedAt: new Date().toISOString(), period, days, rows };
}

interface RotState { ready: boolean; snap: RotSnapshot | null; error: string; init: () => void; ingest: (wb: WorkBook, fileName: string) => Promise<void> }
let started = false;
export const useRotation = create<RotState>(set => ({
  ready: false, snap: null, error: '',
  init: () => {
    if (started) return; started = true;
    idbGet<RotSnapshot>(ROT_CACHE_KEY).then(snap => set(s => (s.snap ? {} : { snap: snap ?? null }))).catch(() => {}).finally(() => set({ ready: true }));
  },
  ingest: async (wb, fileName) => {
    const snap = await parseRotationBook(wb, fileName); set({ snap, ready: true, error: '' });
    try { await idbSet(ROT_CACHE_KEY, snap); } catch { set({ error: 'El análisis se leyó, pero no se pudo conservar en este navegador.' }); }
  },
}));

/** Carga uno o varios Excel de la carpeta STOCK: cada uno va a donde corresponde (STOCK.XLSX o el análisis de rotación). */
export async function loadStockFiles(files: File[]) {
  const XLSX = await import('xlsx'); const erp = useErpStock.getState(); let ok = true;
  for (const f of files) {
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', raw: true });
      if (wb.Sheets.Analisis_SKU) { useErpStock.setState({ loading: true, error: '' }); await useRotation.getState().ingest(wb, f.name); useErpStock.setState({ loading: false }); }
      else ok = (await erp.load(f)) && ok;
    } catch (e) { useErpStock.setState({ loading: false, error: `No se pudo leer ${f.name}: ${(e as Error).message}` }); ok = false; }
  }
  return ok;
}

/** Índice material → fila de rotación de un almacén SAP. */
const idxCache = new WeakMap<RotSnapshot, Map<string, Map<string, RotRow>>>();
export function rotIndex(snap: RotSnapshot | null, code: string) {
  if (!snap) return new Map<string, RotRow>();
  let c = idxCache.get(snap); if (!c) idxCache.set(snap, (c = new Map())); const hit = c.get(code); if (hit) return hit;
  const m = new Map<string, RotRow>(); for (const r of snap.rows) if (r.code === code) m.set(r.material, r); c.set(code, m); return m;
}
/** sales = ventas del período a precio de venta (ventas netas × precio unitario, tal cual del Excel); sellers = materiales que vendieron */
export interface RotSummary { total: number; by: Record<Rot, number>; excessValue: number; lost: number; sales: number; sellers: number }
export function rotSummary(snap: RotSnapshot | null, code: string): RotSummary | null {
  if (!snap) return null; const by = Object.fromEntries(ROTS.map(k => [k, 0])) as Record<Rot, number>; let total = 0, excessValue = 0, lost = 0, sales = 0, sellers = 0;
  for (const r of snap.rows) if (r.code === code) { total++; by[r.rot]++; excessValue += r.excessValue; lost += r.lost; if (r.sold > 0) { sellers++; sales += r.sold * (r.price ?? 0); } }
  return total ? { total, by, excessValue, lost, sales, sellers } : null;
}
/** Cobertura en palabras (preferencia del usuario: tiempos en palabras, no en días sueltos). */
export function coverageWords(d: number | null): string {
  if (d === null || !Number.isFinite(d)) return '—';
  if (d < 1) return 'menos de 1 día'; if (d < 14) { const x = Math.round(d); return `${x} ${x === 1 ? 'día' : 'días'}`; }
  if (d < 60) return `${Math.round(d / 7)} semanas`; if (d < 365) { const x = Math.round(d / 30); return `${x} ${x === 1 ? 'mes' : 'meses'}`; }
  const y = d / 365; return y < 2 ? 'más de 1 año' : `más de ${Math.floor(y)} años`;
}

/** Traslado sugerido según ventas (pedido del usuario, 10 dic 2026: "la sugerencia para trasladar de acuerdo a las
 *  ventas"). Regla, con los valores que ya calcula el Excel (no se inventa ninguna métrica):
 *  - destino: el material vendió y está en QUIEBRE o en ALTA (cubre hasta 30 días, "vigilar reposición");
 *  - origen: otro almacén con el mismo material y unidad que no lo vendió (SIN VENTAS: todo su stock) o que tiene
 *    sobrestock (BAJA: su "Exceso (u)");
 *  - cantidad: lo que falta para que el destino cubra el horizonte elegido (semana o mes; SUG_DAYS por defecto) a su venta diaria, sin pasar lo que sobra en origen.
 *  Valor = cantidad × precio de venta del destino. Es una sugerencia: SIN VENTAS se valida con el histórico. */
export const SUG_DAYS = 30;
/** horizontes que se pueden elegir (botón Semana · Mes) */
export const SUG_HORIZONS = [{ id: 7, label: 'Semana' }, { id: 30, label: 'Mes' }] as const;
export interface TransferSug {
  material: string; description: string; unit: string; from: string; to: string;
  qty: number; value: number; toRot: Rot; fromRot: Rot; toCoverage: number | null;
  /** días que cubre el destino con lo que ya tiene más este traslado (a su venta diaria) */ after: number;
}
const sugCache = new WeakMap<RotSnapshot, Map<number, TransferSug[]>>();
export function transferSuggestions(snap: RotSnapshot | null, horizon = SUG_DAYS): TransferSug[] {
  if (!snap) return []; let per = sugCache.get(snap); if (!per) sugCache.set(snap, (per = new Map())); const hit = per.get(horizon); if (hit) return hit;
  const by = new Map<string, RotRow[]>(); for (const r of snap.rows) { const l = by.get(r.material); if (l) l.push(r); else by.set(r.material, [r]); }
  const out: TransferSug[] = [];
  // lo que sobra en cada origen se reparte una sola vez: antes el mismo exceso se ofrecía completo a cada destino. Se
  // atiende primero al que no tiene stock y después al que más vende por día.
  const first = (r: RotRow) => (r.rot === 'QUIEBRE' ? 0 : 1);
  for (const rs of by.values()) {
    if (rs.length < 2) continue;
    const given = new Map<RotRow, number>();
    for (const d of [...rs].sort((a, b) => first(a) - first(b) || b.daily - a.daily)) {
      if (!(d.sold > 0 && (d.rot === 'QUIEBRE' || d.rot === 'ALTA'))) continue;
      let need = Math.ceil(d.daily * horizon - d.stock), sent = 0;
      for (const o of rs) {
        if (need <= 0) break; if (o === d || o.code === d.code || o.unit !== d.unit) continue;
        const spare = Math.floor(o.rot === 'SIN VENTAS' ? o.stock : o.rot === 'BAJA' ? o.excess : 0) - (given.get(o) ?? 0); const qty = Math.min(need, spare); if (qty <= 0) continue;
        need -= qty; sent += qty; given.set(o, (given.get(o) ?? 0) + qty);
        out.push({ material: d.material, description: d.description, unit: d.unit, from: o.code, to: d.code, qty, value: qty * (d.price ?? 0), toRot: d.rot, fromRot: o.rot, toCoverage: d.coverage, after: d.daily > 0 ? (d.stock + sent) / d.daily : 0 });
      }
    }
  }
  out.sort((a, b) => b.value - a.value || b.qty - a.qty); per.set(horizon, out); return out;
}
