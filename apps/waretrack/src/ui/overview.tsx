/** Resumen por almacén compartido (mapa, pestaña Stock y tabla de cada almacén). Pedido del usuario, 10 dic 2026: "este
 *  dato lo tengamos en Stock y en cada tabla de los almacenes". Todo sale de STOCK.XLSX (materiales) y del análisis de
 *  rotación (ventas, rotación, agotados, exceso). Sobrestock = rotación BAJA (cubre más de 90 días); "equivale a N días
 *  de venta" = exceso a precio de venta ÷ (ventas del período ÷ días del período). */
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ERP_SITES, erpRowsOf, erpSummary, useErpStock, type ErpSite } from '../data/erpStock';
import { coverageWords, rotSummary, useRotation, type Rot, type RotSnapshot } from '../data/rotation';
import { BAR_ROTS } from './rotation';
import { gs, n0 } from './kit';

export const SITES: ErpSite[] = ['CEN', 'LSB', 'FAB'];
export const SITE_LABEL: Record<ErpSite, string> = { CEN: 'Central', LSB: 'Luque-Sanber', FAB: 'Fábrica' };
export type SiteInfo = { sum: ReturnType<typeof erpSummary> | null; rs: ReturnType<typeof rotSummary>; mats: Set<string>; st: SiteStats | null };

/** Indicadores gerenciales de un almacén, todos del análisis de rotación (12 dic 2026, pedido: "más datos gerenciales"):
 *  - stockV: stock disponible a precio de venta (solo materiales con precio, es decir que vendieron en el período)
 *  - doi: días de inventario = stockV ÷ venta diaria a precio de venta (mismos materiales)
 *  - excShare: sobrestock (exceso a precio de venta) sobre stockV
 *  - lostV: demanda perdida (u) × precio
 *  - p80: cuántos materiales hacen el 80 % de las ventas (Pareto / ABC) y qué parte son de los que venden */
export interface SiteStats { stockV: number; dailyV: number; doi: number | null; exc: number; excShare: number; lostV: number; sales: number; sellers: number; p80: number; p80Share: number }
export function siteStats(rot: RotSnapshot | null, code: string): SiteStats | null {
  if (!rot) return null; let stockV = 0, dailyV = 0, exc = 0, lostV = 0, sales = 0; const sold: number[] = [];
  for (const r of rot.rows) if (r.code === code) { const p = r.price ?? 0;
    if (p) { stockV += Math.max(0, r.stock) * p; dailyV += r.daily * p; }
    exc += r.excessValue; lostV += r.lost * p; const v = r.sold * p; if (v > 0) { sales += v; sold.push(v); } }
  sold.sort((a, b) => b - a); let c = 0, k = 0; for (const v of sold) { c += v; k++; if (c >= 0.8 * sales) break; }
  return { stockV, dailyV, doi: dailyV > 0 ? stockV / dailyV : null, exc, excShare: stockV ? exc / stockV : 0, lostV, sales, sellers: sold.length, p80: k, p80Share: sold.length ? k / sold.length : 0 };
}

let cache: { erp: unknown; rot: unknown; v: Record<ErpSite, SiteInfo> } | null = null;
/** Datos de los tres almacenes, calculados una vez por planilla. */
export function useOverview() {
  const erp = useErpStock(s => s.snap); const rotSnap = useRotation(s => s.snap);
  useEffect(() => { useErpStock.getState().init(); useRotation.getState().init(); }, []);
  const info = useMemo(() => {
    if (cache && cache.erp === erp && cache.rot === rotSnap) return cache.v;
    const v = Object.fromEntries(SITES.map(s => {
      const rows = erpRowsOf(erp, s); const rs = rotSummary(rotSnap, ERP_SITES[s].code);
      return [s, { sum: rows.length ? erpSummary(rows) : null, rs, mats: new Set(rows.map(x => x.material)), st: siteStats(rotSnap, ERP_SITES[s].code) }];
    })) as Record<ErpSite, SiteInfo>;
    cache = { erp, rot: rotSnap, v }; return v;
  }, [erp, rotSnap]);
  return { erp, rotSnap, info };
}

export const pct = (v: number, t: number) => (t ? `${((v / t) * 100).toLocaleString('es-PY', { maximumFractionDigits: 1 })} %` : '—');
/** días de venta que representa el sobrestock (solo si hubo ventas) */
export const eqDays = (exc: number, sales: number, days: number) => (days && sales > 0 && exc > 0 ? Math.round(exc / (sales / days)) : null);
/** % de materiales con stock que rotan (Alta + Normal) y que no vendieron */
export function rotShares(rs: SiteInfo['rs']) {
  if (!rs) return null; const t = BAR_ROTS.reduce((a, k) => a + rs.by[k], 0);
  return { t, rotan: t ? (rs.by.ALTA + rs.by.NORMAL) / t : 0, sinVentas: t ? rs.by['SIN VENTAS'] / t : 0 };
}
/** porcentajes gerenciales de un almacén (o de la suma): rotan y sobrestock sobre los materiales con stock; sin stock
 *  sobre los materiales que venden (vendieron en el período, tengan o no stock) */
export function rotPcts(by: Record<Rot, number> | undefined) {
  if (!by) return null; const stock = by.ALTA + by.NORMAL + by.BAJA + by['SIN VENTAS']; const sell = by.ALTA + by.NORMAL + by.BAJA + by.QUIEBRE;
  return { stock, sell, rotN: by.ALTA + by.NORMAL, outN: by.QUIEBRE, excN: by.BAJA,
    rot: stock ? (by.ALTA + by.NORMAL) / stock : 0, out: sell ? by.QUIEBRE / sell : 0, exc: stock ? by.BAJA / stock : 0 };
}
export const PCT_COLOR = { rot: '#0D5B83', out: '#DC2626', exc: '#D98A0B' } as const;
/** los tres porcentajes para el cartel del mapa; 'nodata' si el análisis no trae ventas de ese almacén */
export function useSitePcts(site: ErpSite) {
  const { info } = useOverview(); const rs = info[site].rs;
  return useMemo(() => (!rs ? null : rs.sellers === 0 ? 'nodata' as const : rotPcts(rs.by)), [rs]);
}
export const salesOf = (info: Record<ErpSite, SiteInfo>) => SITES.reduce((a, s) => a + (info[s].rs?.sales ?? 0), 0);

/** Los 3 materiales con más sobrestock (exceso a precio de venta) de los almacenes dados. */
export function topExcess(rot: RotSnapshot | null, sites: ErpSite[] = SITES, n = 3) {
  if (!rot) return []; const codes: string[] = sites.map(s => ERP_SITES[s].code);
  return rot.rows.filter(r => r.rot === 'BAJA' && r.excessValue > 0 && codes.includes(r.code)).sort((a, b) => b.excessValue - a.excessValue).slice(0, n);
}

/** Tablero comparativo horizontal: una fila por almacén (pestaña Stock). Tocar una fila filtra ese almacén. */
export function SiteScoreboard({ onPick, active }: { onPick?: (s: ErpSite) => void; active?: ErpSite | null }) {
  const { erp, rotSnap, info } = useOverview(); if (!erp) return null;
  const matSum = SITES.reduce((a, s) => a + (info[s].sum?.materials ?? 0), 0), sales = salesOf(info), days = rotSnap?.days ?? 0;
  const exc = SITES.reduce((a, s) => a + (info[s].rs?.excessValue ?? 0), 0), q = SITES.reduce((a, s) => a + (info[s].rs?.by.QUIEBRE ?? 0), 0);
  const th = 'px-3 py-2.5 text-right text-[10px] font-bold uppercase tracking-[0.12em] text-brand-700/75';
  const cell = (s: ErpSite | null) => { const i = s ? info[s] : null; const rs = i?.rs; const sh = rotShares(rs ?? null);
    const m = s ? i?.sum?.materials ?? 0 : matSum, sv = s ? rs?.sales ?? 0 : sales, ex = s ? rs?.excessValue ?? 0 : exc, ag = s ? rs?.by.QUIEBRE ?? 0 : q, d = eqDays(ex, sv, days);
    return <>
      <td className="px-3 py-2 text-right tabular-nums"><span className="font-semibold text-brand-800">{n0(m)}</span> <span className="text-[10.5px] text-ink-400">{pct(m, matSum)}</span></td>
      {rotSnap && <>
        <td className="px-3 py-2 text-right tabular-nums">{sv ? <><span className="font-semibold text-brand-800">{n0(sv)}</span> <span className="text-[10.5px] text-ink-400">{pct(sv, sales)}</span></> : <span className="text-ink-400">sin ventas</span>}</td>
        <td className="px-3 py-2 text-right tabular-nums text-brand-800">{s ? (sh ? pct(sh.rotan * sh.t, sh.t) : '—') : '—'}</td>
        <td className="px-3 py-2 text-right tabular-nums text-brand-800">{s ? (sh ? pct(sh.sinVentas * sh.t, sh.t) : '—') : '—'}</td>
        <td className={`px-3 py-2 text-right font-semibold tabular-nums ${ag ? 'text-red-600' : 'text-brand-800'}`}>{n0(ag)}</td>
        <td className="bg-amber-50/50 px-3 py-2 text-right font-semibold tabular-nums text-amber-800">{ex ? n0(ex) : '—'}</td>
        <td className="bg-amber-50/50 px-3 py-2 text-right font-semibold tabular-nums text-amber-700">{d === null ? '—' : `${n0(d)} días`}</td>
      </>}
    </>; };
  return <div data-anim className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-ink-200/80">
    <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-[12px]">
      <thead className="bg-brand-50"><tr>
        <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-brand-700/75">Almacén</th>
        <th className={th} title="Materiales distintos con stock">Materiales</th>
        {rotSnap && <>
          <th className={th} title={`Ventas netas del ${rotSnap.period} a precio de venta (Gs)`}>Ventas Gs</th>
          <th className={th} title="Materiales con stock en rotación Alta o Normal">Rotan</th>
          <th className={th} title="Materiales con stock que no vendieron en el período">Sin ventas</th>
          <th className={th} title="Vendieron y hoy no tienen stock">Sin stock</th>
          <th className={`${th} !text-amber-800`} title="Exceso sobre 90 días a precio de venta (Gs)">Sobrestock Gs</th>
          <th className={`${th} !text-amber-800`} title="Días de venta que representa el sobrestock">Equivale a</th>
        </>}
      </tr></thead>
      <tbody className="divide-y divide-ink-100">
        {SITES.map(s => <tr key={s} onClick={onPick ? () => onPick(s) : undefined} className={`${onPick ? 'cursor-pointer' : ''} transition-colors hover:bg-brand-50/50 ${active === s ? 'bg-brand-50/70' : ''}`}>
          <td className="px-4 py-2"><span className="flex items-center gap-1.5 font-semibold text-brand-800">{SITE_LABEL[s]}{onPick && <ArrowRight size={12} className="text-brand-600/40" />}</span></td>{cell(s)}</tr>)}
        <tr className="bg-ink-50/60"><td className="px-4 py-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-ink-500">Total</td>{cell(null)}</tr>
      </tbody>
    </table></div>
  </div>;
}

/** "Mayor sobrestock": lista corta reutilizable. */
export function TopExcessList({ rows, label }: { rows: ReturnType<typeof topExcess>; label: (code: string) => string }) {
  return <div className="divide-y divide-ink-100 rounded-xl ring-1 ring-ink-200/80">{rows.map(x => <div key={x.code + x.material} className="flex items-center gap-2 px-3 py-1.5">
    <div className="min-w-0 flex-1"><div className="truncate text-[11.5px] font-semibold text-brand-800" title={`${x.material} · ${x.description}`}>{x.description}</div>
      <div className="truncate text-[10px] text-ink-400">{label(x.code)} · stock para {coverageWords(x.coverage)}</div></div>
    <span className="shrink-0 text-[11px] font-semibold tabular-nums text-amber-700">{gs(x.excessValue)}</span>
  </div>)}</div>;
}

/** Historial de venta diaria por almacén, un punto por análisis de rotación cargado (12 dic 2026, pedido: "línea de
 *  tendencia por almacén"). Los Excel traen un solo período, así que la tendencia se arma con los análisis que se van
 *  cargando: se guarda en este navegador (localStorage) y la línea aparece desde el segundo período. Nada inventado. */
const HIST_KEY = 'waretrack-alas:historial-venta-diaria';
export type HistPoint = { period: string; end: string; v: Partial<Record<ErpSite, number>> };
const periodEnd = (p: string, at: string) => { const m = p.match(/(\d{2})\/(\d{2})\/(\d{4})\s*$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : at.slice(0, 10); };
export function useSalesHistory(rotSnap: RotSnapshot | null, info: Record<ErpSite, SiteInfo>): HistPoint[] {
  const [h, setH] = useState<HistPoint[]>(() => { try { const v = JSON.parse(localStorage.getItem(HIST_KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } });
  useEffect(() => { if (!rotSnap) return;
    const v = Object.fromEntries(SITES.filter(s => info[s].st?.sellers).map(s => [s, Math.round(info[s].st!.dailyV)]));
    setH(prev => { const next = [...prev.filter(p => p.period !== rotSnap.period), { period: rotSnap.period, end: periodEnd(rotSnap.period, rotSnap.loadedAt), v }]
      .sort((a, b) => a.end.localeCompare(b.end)).slice(-24);
      try { localStorage.setItem(HIST_KEY, JSON.stringify(next)); } catch { /* sin espacio: queda en memoria */ } return next; }); }, [rotSnap, info]);
  return h;
}
