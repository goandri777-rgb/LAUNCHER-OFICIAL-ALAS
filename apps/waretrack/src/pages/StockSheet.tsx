/* Stock del depósito al entrar desde el mapa (pedido del usuario, 9 dic 2026): cuando la cámara termina de acercarse al
 * depósito, la escena se apaga detrás de un velo y sube un panel ancho con el stock por ubicación. "Volver al mapa"
 * lo achica y la cámara se aleja a la vista general al mismo tiempo. Al tocar una fila se despliega, dentro del panel, el
 * detalle de ese producto EN ESTE depósito: todo lo necesario para decidir, sin ficha aparte (pedido del usuario).
 * Todo con datos reales del dataset: estado = el mismo análisis del resto del sistema; la barra compara el stock del
 * producto en el depósito con su stock objetivo (si no hay historial suficiente no hay objetivo y se dice). */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, Lightbulb, MapPin, Search, Truck, X } from 'lucide-react';
import { useStore, usePeriod } from '../data/store';
import { analyze, makeCtx, salesSeries, STATUS_META, iso, addDays, type ProductAnalysis, type StockStatus } from '../domain/calc';
import type { WarehouseId } from '../domain/types';
import { StatusBadge, fdate, gs, n0, whName } from '../ui/kit';
import { CLEAR, Count, EASE, gsap, reduced, useSlidePill } from '../ui/motion';
import { exportXlsx } from '../data/importers';

const ORDER: StockStatus[] = ['CRITICO', 'SOBRESTOCK', 'ALTA', 'NORMAL', 'BAJA', 'SIN_MOVIMIENTO', 'SIN_HISTORIAL'];
const SEV: Record<StockStatus, number> = { CRITICO: 0, SOBRESTOCK: 1, BAJA: 2, SIN_MOVIMIENTO: 3, ALTA: 4, NORMAL: 5, SIN_HISTORIAL: 6 };
const PER = 10;

export interface SheetCtl { exit: (then: () => void) => void; exiting: boolean }

interface Row { id: string; pid: string; code: string; name: string; uom: string; loc: string | null; zone: string; qty: number; reserved: number; blocked: number; a: ProductAnalysis; last: string | null }

export function StockSheet({ wh, ctl, onBack, onMap }: { wh: WarehouseId; ctl: React.MutableRefObject<SheetCtl | null>; /** X, Esc y clic afuera */ onBack: () => void; /** botón Mapa (sin él, igual que onBack) */ onMap?: () => void }) {
  const ds = useStore(s => s.ds); const period = usePeriod();
  const W = ds.warehouses.find(w => w.id === wh)!;
  const ctx = useMemo(() => makeCtx(ds, wh, period), [ds, wh, period]);
  const { rows, units, value, locs, used, pend, overV } = useMemo(() => {
    const an = new Map<string, ProductAnalysis>(); const prod = new Map(ds.products.map(p => [p.id, p]));
    const locOf = new Map(ds.locations.map(l => [l.id, l])); const zoneOf = new Map(ds.zones.map(z => [z.id, z.name]));
    const last = new Map<string, string>(); for (const m of ds.movements) if (m.warehouseId === wh && (last.get(m.productId) ?? '') < m.date) last.set(m.productId, m.date);
    const rows: Row[] = ds.balances.filter(b => b.warehouseId === wh && b.qty > 0).map(b => {
      const p = prod.get(b.productId)!; let a = an.get(p.id); if (!a) { a = analyze(ctx, p); an.set(p.id, a); }
      const l = b.locationId ? locOf.get(b.locationId) : undefined;
      return { id: b.id, pid: p.id, code: p.code, name: p.description, uom: p.uom, loc: l?.code ?? null, zone: l ? zoneOf.get(l.zoneId) ?? '' : 'Recepción', qty: b.qty, reserved: b.reserved, blocked: b.blocked, a, last: last.get(p.id) ?? null };
    });
    const uniq = [...an.values()];
    return {
      rows, units: rows.reduce((s, r) => s + r.qty, 0), value: uniq.reduce((s, a) => s + (a.value ?? 0), 0), overV: uniq.reduce((s, a) => s + (a.status === 'SOBRESTOCK' ? a.overValue ?? 0 : 0), 0),
      locs: ds.locations.filter(l => l.warehouseId === wh).length, used: new Set(rows.filter(r => r.loc).map(r => r.loc)).size, pend: rows.filter(r => !r.loc).reduce((s, r) => s + r.qty, 0),
    };
  }, [ds, wh, ctx]);
  const prodCount = (s: StockStatus) => new Set(rows.filter(r => r.a.status === s).map(r => r.pid)).size;

  const [f, setF] = useState<StockStatus | 'ALL'>('ALL'); const [q, setQ] = useState(''); const [page, setPage] = useState(0);
  const counts = useMemo(() => { const c = new Map<StockStatus, number>(); for (const r of rows) c.set(r.a.status, (c.get(r.a.status) ?? 0) + 1); return c; }, [rows]);
  const list = useMemo(() => { const t = q.trim().toLowerCase();
    return rows.filter(r => (f === 'ALL' || r.a.status === f) && (!t || r.name.toLowerCase().includes(t) || r.code.toLowerCase().includes(t) || (r.loc ?? '').toLowerCase().includes(t)))
      .sort((a, b) => SEV[a.a.status] - SEV[b.a.status] || Number(!a.loc) - Number(!b.loc) || (a.loc ?? '').localeCompare(b.loc ?? '')); }, [rows, f, q]);
  const pages = Math.max(1, Math.ceil(list.length / PER)); const pg = Math.min(page, pages - 1); const view = list.slice(pg * PER, pg * PER + PER);
  useEffect(() => setPage(0), [f, q]);
  const [sel, setSel] = useState<string | null>(null); const det = useRef<DetailCtl | null>(null);
  const closeDetail = () => (det.current ? det.current.close() : setSel(null));

  // ── animaciones: entrada sincronizada con el final del zoom, salida al volver al mapa ──
  const veil = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), body = useRef<HTMLTableSectionElement>(null);
  useEffect(() => {
    const v = veil.current, c = card.current; if (!v || !c) return;
    const self: SheetCtl = { exiting: false, exit: then => {
      if (self.exiting) return; self.exiting = true;
      if (reduced()) { then(); return; }
      gsap.to(c, { y: 22, scale: 0.94, autoAlpha: 0, filter: 'blur(6px)', duration: 0.26, ease: 'power2.in', overwrite: true }); // se desenfoca la tarjeta (no la escena)
      gsap.to(v, { autoAlpha: 0, duration: 0.75, ease: EASE.soft, overwrite: true, onComplete: then });
    } };
    ctl.current = self;
    if (!reduced()) {
      gsap.fromTo(v, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.55, ease: EASE.soft });
      gsap.fromTo(c, { y: 46, scale: 0.93, autoAlpha: 0, transformOrigin: '50% 30%' }, { y: 0, scale: 1, autoAlpha: 1, duration: 0.7, ease: 'expo.out', clearProps: CLEAR });
      gsap.fromTo(c.querySelectorAll('[data-in]'), { y: 14, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.5, ease: EASE.out, stagger: 0.05, delay: 0.12, clearProps: CLEAR });
    }
    return () => { if (ctl.current === self) ctl.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // filas: entran escalonadas al abrir, filtrar o cambiar de página (gsap.set + to: nunca clearProps 'all')
  useEffect(() => {
    const b = body.current; if (!b || reduced()) return; const tr = b.querySelectorAll('tr');
    gsap.set(tr, { autoAlpha: 0, y: 8 }); gsap.to(tr, { autoAlpha: 1, y: 0, duration: 0.36, ease: EASE.out, stagger: 0.028, delay: ctl.current && !ctl.current.exiting ? 0 : 0.25, clearProps: CLEAR });
    b.querySelectorAll<HTMLElement>('[data-bar]').forEach(el => gsap.fromTo(el, { scaleX: 0 }, { scaleX: 1, duration: 0.7, ease: EASE.out, delay: 0.15, transformOrigin: 'left center' }));
  }, [f, q, pg, wh]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key !== 'Escape' || useStore.getState().sheet) return; if (det.current) det.current.close(); else onBack(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onBack]);

  const chips = useSlidePill(f);
  const today = iso(new Date()), yest = addDays(today, -1);
  const when = (d: string | null) => (!d ? '—' : d.slice(0, 10) === today ? 'Hoy' : d.slice(0, 10) === yest ? 'Ayer' : fdate(d));
  const exp = () => exportXlsx(`stock_${W.short || wh}_${today}.xlsx`, [{ name: 'Stock', rows: list.map(r => ({ Código: r.code, Producto: r.name, Ubicación: r.loc ?? 'PENDIENTE DE UBICACIÓN', Zona: r.zone, Cantidad: r.qty, Reservado: r.reserved, Bloqueado: r.blocked, 'Stock del producto en el depósito': r.a.stock.onHand, 'Stock objetivo': r.a.target === null ? 'SIN DATOS' : Math.round(r.a.target), Estado: STATUS_META[r.a.status].label, 'Último movimiento': r.last ?? '' })) }]);
  const kpi = (l: string, v: React.ReactNode, s?: React.ReactNode, tone = 'text-ink-900') => <div data-in className="rounded-2xl bg-ink-50/80 px-3.5 py-2.5 ring-1 ring-ink-100"><div className="text-[11px] font-semibold text-ink-500">{l}</div><div className={`text-[17px] font-extrabold tabular-nums tracking-tight ${tone}`}>{v}</div>{s && <div className="truncate text-[10.5px] text-ink-400">{s}</div>}</div>;

  return <>
    {/* velo sobre la escena (sin blur sobre el 3D): la apaga y la empuja al fondo */}
    <div ref={veil} onClick={onBack} className="absolute inset-0 z-30 bg-[radial-gradient(120%_90%_at_50%_45%,rgba(15,30,55,.16),rgba(15,30,55,.42))]" style={{ visibility: 'hidden' }} />
    <div ref={card} role="dialog" aria-modal="true" aria-label={`Stock en ${W.name}`} className="absolute left-1/2 top-[150px] bottom-5 z-40 flex w-[min(1180px,calc(100%-40px))] -translate-x-1/2 flex-col overflow-hidden rounded-[22px] bg-white shadow-[0_40px_90px_-30px_rgba(8,24,52,.55)] ring-1 ring-ink-200" style={{ visibility: 'hidden' }}>
      {/* cabecera */}
      <div className="flex items-start gap-4 border-b border-ink-100 px-6 pb-4 pt-5">
        <button data-in onClick={onMap ?? onBack} title="Volver a la vista general" className="group mt-0.5 flex h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-3 text-[12.5px] font-bold text-white shadow-[0_6px_16px_-6px_rgba(13,91,131,.6)] transition hover:bg-brand-700 active:scale-95"><ArrowLeft size={16} className="transition group-hover:-translate-x-0.5" />Mapa</button>
        <div data-in className="min-w-0 flex-1">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-brand-600">Inventario · Depósito {wh === 'CEN' ? 'WH-01' : 'WH-02'}</div>
          <div className="text-[22px] font-extrabold leading-tight tracking-tight text-ink-900">Stock en {W.name}</div>
          <div className="text-[12px] text-ink-500"><b className="text-ink-800">{n0(units)}</b> unidades · <b className="text-ink-800">{used}</b>/{locs} ubicaciones ocupadas{pend > 0 && <> · <span className="text-amber-700">{n0(pend)} u. pendientes de ubicación</span></>}{ds.mode === 'demo' && <span className="ml-2 rounded-full bg-amber-50 px-2 py-px text-[10.5px] font-bold text-amber-700 ring-1 ring-amber-200">DEMO</span>}</div>
        </div>
        <div data-in className="flex items-center gap-2">
          <button onClick={exp} disabled={!list.length} className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-bold text-ink-700 ring-1 ring-ink-200 transition hover:bg-ink-50 active:scale-95 disabled:opacity-40"><Download size={15} />Exportar</button>
          <button onClick={onBack} aria-label="Cerrar" title="Cerrar (Esc)" className="grid h-10 w-10 place-items-center rounded-xl text-ink-500 ring-1 ring-ink-200 transition hover:bg-ink-50 hover:text-ink-900 active:scale-95"><X size={17} /></button>
        </div>
      </div>
      {/* indicadores */}
      <div className="grid grid-cols-5 gap-2.5 px-6 pt-4 max-lg:grid-cols-3">
        {kpi('Unidades en stock', <Count v={units} fmt={n0} />, `${rows.length} ubicaciones con mercadería`)}
        {kpi('Valor a costo', gs(value), rows.some(r => r.a.value === null) ? 'hay productos sin valorizar' : 'todo valorizado')}
        {kpi('Ocupación', `${locs ? Math.round((used / locs) * 100) : 0} %`, `${used} de ${locs} ubicaciones`)}
        {kpi('Sobrestock', `${prodCount('SOBRESTOCK')} productos`, gs(overV), prodCount('SOBRESTOCK') ? 'text-orange-600' : 'text-ink-900')}
        {kpi('Stock crítico', `${prodCount('CRITICO')} productos`, 'cobertura bajo el mínimo', prodCount('CRITICO') ? 'text-red-600' : 'text-ink-900')}
      </div>
      {/* filtros y búsqueda */}
      <div data-in className="flex flex-wrap items-center gap-3 px-6 pb-3 pt-4">
        <div ref={chips as React.RefObject<HTMLDivElement>} className="relative flex flex-wrap items-center gap-1.5">
          <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-full bg-brand-600" />
          {(['ALL', ...ORDER.filter(s => counts.get(s))] as const).map(s => { const on = f === s; const m = s === 'ALL' ? null : STATUS_META[s];
            return <button key={s} data-active={on} onClick={() => setF(s)} className={`relative flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-bold ring-1 transition-colors ${on ? 'text-white ring-transparent' : 'text-ink-700 ring-ink-200 hover:bg-ink-50'}`}>
              {m && <i className="h-2 w-2 rounded-full" style={{ background: m.color }} />}{m ? m.label : 'Todos'}<span className={`tabular-nums ${on ? 'text-white/70' : 'text-ink-400'}`}>{s === 'ALL' ? rows.length : counts.get(s)}</span></button>; })}
        </div>
        <label className="ml-auto flex h-9 w-[280px] items-center gap-2 rounded-xl bg-ink-50 px-3 ring-1 ring-ink-200 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-400 max-lg:w-full">
          <Search size={15} className="text-ink-400" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar producto, código o ubicación" className="w-full bg-transparent text-[12.5px] text-ink-900 outline-none placeholder:text-ink-400" />
          {q && <button onClick={() => setQ('')} aria-label="Borrar búsqueda" className="text-ink-400 hover:text-ink-700"><X size={14} /></button>}
        </label>
      </div>
      {/* tabla */}
      <div className="min-h-0 flex-1 overflow-auto border-t border-ink-100">
        <table className="w-full text-[12.5px]">
          <thead className="sticky top-0 z-10 bg-ink-50/95 text-left text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-500">
            <tr><th className="px-6 py-2.5">Producto</th><th className="px-3 py-2.5">Ubicación</th><th className="px-3 py-2.5 text-right">En la ubicación</th><th className="w-[230px] px-3 py-2.5">Stock del producto / objetivo</th><th className="px-3 py-2.5">Estado</th><th className="px-6 py-2.5 text-right">Último mov.</th></tr>
          </thead>
          <tbody ref={body} className="divide-y divide-ink-100">
            {view.map(r => { const m = STATUS_META[r.a.status]; const t = r.a.target; const frac = t ? Math.min(1, r.a.stock.onHand / (t * 1.25)) : 0;
              return <tr key={r.id} onClick={() => (sel === r.pid ? closeDetail() : setSel(r.pid))} className={`cursor-pointer transition-colors ${sel === r.pid ? 'bg-brand-50' : 'hover:bg-brand-50/50'}`}>
                <td className="px-6 py-2.5"><div className="max-w-[340px] truncate font-bold text-ink-900">{r.name}</div><div className="font-mono text-[10.5px] text-ink-400">{r.code}</div></td>
                <td className="px-3 py-2.5">{r.loc ? <span className="inline-flex items-center gap-1 rounded-md bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-brand-700 ring-1 ring-ink-200">{r.loc}</span> : <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200"><MapPin size={11} />Pendiente</span>}<div className="mt-0.5 text-[10.5px] text-ink-400">{r.zone}</div></td>
                <td className="px-3 py-2.5 text-right"><b className="tabular-nums text-ink-900">{n0(r.qty)}</b> <span className="text-[11px] text-ink-400">{r.uom}</span>{(r.reserved > 0 || r.blocked > 0) && <div className="text-[10.5px] text-ink-400">{r.reserved > 0 && `${n0(r.reserved)} res.`}{r.reserved > 0 && r.blocked > 0 && ' · '}{r.blocked > 0 && <span className="text-red-600">{n0(r.blocked)} bloq.</span>}</div>}</td>
                <td className="px-3 py-2.5">{t ? <div className="flex items-center gap-2.5"><span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100"><span data-bar className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${frac * 100}%`, background: m.color }} /><i className="absolute inset-y-[-2px] w-px bg-ink-400" style={{ left: '80%' }} title="objetivo" /></span><span className="w-[88px] text-right text-[11px] tabular-nums text-ink-500"><b className="text-ink-800">{n0(r.a.stock.onHand)}</b> / {n0(t)}</span></div> : <span className="text-[11px] text-ink-400">{n0(r.a.stock.onHand)} u. · sin objetivo (falta historial)</span>}</td>
                <td className="px-3 py-2.5"><StatusBadge s={r.a.status} /></td>
                <td className="px-6 py-2.5 text-right text-[11.5px] text-ink-500">{when(r.last)}</td>
              </tr>; })}
            {!view.length && <tr><td colSpan={6} className="px-6 py-14 text-center text-[13px] text-ink-400">Sin resultados{q && <> para “{q}”</>}.</td></tr>}
          </tbody>
        </table>
      </div>
      {/* pie */}
      <div className="flex items-center justify-between border-t border-ink-100 px-6 py-3 text-[12px] text-ink-500">
        <span>Mostrando <b className="text-ink-800">{list.length ? pg * PER + 1 : 0}–{Math.min(list.length, pg * PER + PER)}</b> de <b className="text-ink-800">{list.length}</b> ubicaciones · la barra compara el stock del producto en {whName(wh)} con su objetivo (línea)</span>
        <div className="flex items-center gap-1">
          {pageList(pg, pages).map((p, i) => p < 0 ? <span key={'e' + i} className="px-1 text-ink-300">…</span>
            : <button key={p} onClick={() => setPage(p)} className={`grid h-8 min-w-8 place-items-center rounded-lg px-2 text-[12px] font-bold transition active:scale-95 ${p === pg ? 'bg-brand-600 text-white' : 'text-ink-600 ring-1 ring-ink-200 hover:bg-ink-50'}`}>{p + 1}</button>)}
        </div>
      </div>
      {sel && <Detail key={sel} ctl={det} rows={rows.filter(r => r.pid === sel)} wh={wh} onClose={() => setSel(null)} />}
    </div>
  </>;
}

/* ───────── Detalle del producto en el depósito ─────────
 * Se despliega desde la derecha dentro del panel (la tabla queda atenuada detrás, sin blur). Solo lo que hace falta para
 * decidir en ESTE depósito: cuánto hay y dónde, contra el objetivo, cuánto dura y qué conviene hacer. */
interface DetailCtl { close: () => void }
function Detail({ rows, wh, ctl, onClose }: { rows: Row[]; wh: WarehouseId; ctl: React.MutableRefObject<DetailCtl | null>; onClose: () => void }) {
  const r = rows[0]; const a = r.a; const m = STATUS_META[a.status]; const t = a.target;
  const ds = useStore(s => s.ds); const period = usePeriod();
  // el resto de la red: otro depósito y lo que viene en camino (dato real)
  const others = useMemo(() => ds.warehouses.filter(w => w.id !== wh).map(w => ({ id: w.id as WarehouseId, qty: ds.balances.filter(b => b.warehouseId === w.id && b.productId === r.pid).reduce((s, b) => s + b.qty, 0) })), [ds, wh, r.pid]);
  // ventas del producto en ESTE depósito, por mes, últimos 12 meses
  const months = useMemo(() => { const to = period.to; const ser = salesSeries(ds, wh, { from: addDays(to, -364), to, days: 365 }, new Set([r.pid]), 'mes'); const by = new Map(ser.map(x => [x.k, x.units]));
    return Array.from({ length: 12 }, (_, i) => { const d = new Date(to + 'T12:00:00'); d.setDate(1); d.setMonth(d.getMonth() - 11 + i); const k = d.toISOString().slice(0, 7); return { k, u: Math.max(0, by.get(k) ?? 0) }; }); }, [ds, wh, r.pid, period.to]);
  const mMax = Math.max(1, ...months.map(x => x.u)); const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']; const ml = (k: string) => `${MES[+k.slice(5) - 1]} ${k.slice(2, 4)}`;
  const dim = useRef<HTMLDivElement>(null), pane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const d = dim.current, p = pane.current; if (!d || !p) return; let done = false;
    const self: DetailCtl = { close: () => { if (done) return; done = true; if (reduced()) { onClose(); return; }
      gsap.to(p, { xPercent: 104, duration: 0.34, ease: 'power3.in', overwrite: true });
      gsap.to(d, { autoAlpha: 0, duration: 0.3, ease: EASE.soft, overwrite: true, onComplete: onClose }); } };
    ctl.current = self;
    if (!reduced()) {
      gsap.fromTo(d, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.35, ease: EASE.soft });
      gsap.fromTo(p, { xPercent: 104, autoAlpha: 1 }, { xPercent: 0, duration: 0.55, ease: 'expo.out' });
      gsap.fromTo(p.querySelectorAll('[data-d]'), { y: 12, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.45, ease: EASE.out, stagger: 0.05, delay: 0.14, clearProps: CLEAR });
      p.querySelectorAll<HTMLElement>('[data-bar]').forEach(el => gsap.fromTo(el, { scaleX: 0 }, { scaleX: 1, duration: 0.8, ease: EASE.out, delay: 0.3, transformOrigin: 'left center' }));
      gsap.fromTo(p.querySelectorAll('[data-col]'), { scaleY: 0 }, { scaleY: 1, duration: 0.6, ease: EASE.out, delay: 0.35, stagger: 0.03, transformOrigin: 'bottom center' });
    } else gsap.set([d, p], { autoAlpha: 1 });
    return () => { if (ctl.current === self) ctl.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const cov = a.coverage; const frac = t ? Math.min(1, a.stock.onHand / (t * 1.25)) : 0;
  const sec = (l: string, c: React.ReactNode) => <div data-d className="border-t border-ink-100 px-6 py-4"><div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-ink-400">{l}</div>{c}</div>;
  return <>
    <div ref={dim} onClick={() => ctl.current?.close()} className="absolute inset-0 z-20 bg-white/55" style={{ visibility: 'hidden' }} />
    <aside ref={pane} aria-label={`Detalle de ${r.name}`} className="absolute bottom-0 right-0 top-0 z-30 flex w-[min(420px,92%)] flex-col overflow-y-auto bg-white shadow-[-30px_0_60px_-30px_rgba(8,24,52,.45)] ring-1 ring-ink-200" style={{ visibility: 'hidden' }}>
      <div data-d className="flex items-start gap-3 px-6 pb-4 pt-5">
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[11px] text-ink-400">{r.code}</div>
          <div className="text-[18px] font-extrabold leading-snug tracking-tight text-ink-900">{r.name}</div>
          <div className="mt-1.5"><StatusBadge s={a.status} /></div>
        </div>
        <button onClick={() => ctl.current?.close()} aria-label="Cerrar detalle" className="grid h-9 w-9 place-items-center rounded-xl text-ink-500 ring-1 ring-ink-200 transition hover:bg-ink-50 hover:text-ink-900 active:scale-95"><X size={16} /></button>
      </div>
      {sec(`En ${whName(wh)}`, <>
        <div className="flex items-baseline gap-1.5"><span className="text-[30px] font-extrabold tabular-nums leading-none tracking-tight text-ink-900"><Count v={a.stock.onHand} fmt={n0} /></span><span className="text-[13px] font-semibold text-ink-400">{r.uom}</span></div>
        <div className="mt-1 text-[12px] text-ink-500">{n0(a.stock.available)} disponibles{a.stock.reserved > 0 && <> · {n0(a.stock.reserved)} reservadas</>}{a.stock.blocked > 0 && <> · <span className="text-red-600">{n0(a.stock.blocked)} bloqueadas</span></>}</div>
        {t ? <div className="mt-3"><div className="relative h-2 overflow-hidden rounded-full bg-ink-100"><span data-bar className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${frac * 100}%`, background: m.color }} /><i className="absolute inset-y-[-2px] w-0.5 bg-ink-500" style={{ left: '80%' }} /></div>
          <div className="mt-1.5 flex justify-between text-[11.5px] text-ink-500"><span>Objetivo <b className="text-ink-800">{n0(t)}</b></span>{a.overUnits ? <span style={{ color: m.text }}><b>{n0(a.overUnits)}</b> de más</span> : null}</div></div>
          : <div className="mt-3 text-[11.5px] text-ink-400">Sin objetivo: falta historial de ventas.</div>}
      </>)}
      {sec('Resto de la red', <div className="flex flex-wrap gap-1.5">
        {others.map(o => <span key={o.id} className="inline-flex items-center gap-1.5 rounded-lg bg-ink-50/80 px-2.5 py-1.5 text-[12px] text-ink-600 ring-1 ring-ink-100">{whName(o.id)}<b className="tabular-nums text-ink-900">{n0(o.qty)}</b></span>)}
        <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] ring-1 ${a.inTransit > 0 ? 'bg-brand-50 text-brand-700 ring-brand-100' : 'bg-ink-50/80 text-ink-500 ring-ink-100'}`}><Truck size={13} />En camino<b className="tabular-nums">{n0(a.inTransit)}</b></span>
      </div>)}
      {sec('Dónde está', <div className="flex flex-col gap-1.5">{rows.map(x => <div key={x.id} className="flex items-center gap-2.5 rounded-xl bg-ink-50/80 px-3 py-2 ring-1 ring-ink-100">
        {x.loc ? <span className="font-mono text-[12px] font-bold text-brand-700">{x.loc}</span> : <span className="inline-flex items-center gap-1 text-[12px] font-bold text-amber-700"><MapPin size={12} />Pendiente de ubicación</span>}
        <span className="text-[11px] text-ink-400">{x.zone}</span><b className="ml-auto tabular-nums text-ink-900">{n0(x.qty)}</b></div>)}</div>)}
      {sec('Rendimiento', <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-ink-50/80 px-3 py-2 ring-1 ring-ink-100"><div className="text-[11px] text-ink-500">Alcanza para</div><div className="text-[15px] font-extrabold text-ink-900">{typeof cov === 'number' ? lapse(cov) : cov === 'SIN VENTAS' ? 'Sin ventas' : 'Sin datos'}</div></div>
        <div className="rounded-xl bg-ink-50/80 px-3 py-2 ring-1 ring-ink-100"><div className="text-[11px] text-ink-500">Vende por mes</div><div className="text-[15px] font-extrabold tabular-nums text-ink-900">{n0(Math.round(a.monthly))} {r.uom}</div></div>
        <div className="rounded-xl bg-ink-50/80 px-3 py-2 ring-1 ring-ink-100"><div className="text-[11px] text-ink-500">Valor a costo</div><div className="text-[14px] font-extrabold tabular-nums text-ink-900">{a.value === null ? 'Sin costo' : gs(a.value)}</div></div>
        <div className="rounded-xl bg-ink-50/80 px-3 py-2 ring-1 ring-ink-100"><div className="text-[11px] text-ink-500">Valor a precio de venta</div><div className="text-[14px] font-extrabold tabular-nums text-ink-900">{a.priceValue === null ? 'Sin precio' : gs(a.priceValue)}</div></div>
      </div>)}
      {sec(`Ventas en ${whName(wh)} · 12 meses`, <>
        <div className="flex h-[64px] items-end gap-[3px]" role="img" aria-label="Unidades vendidas por mes">
          {months.map(x => <div key={x.k} title={`${ml(x.k)}: ${n0(x.u)} ${r.uom}`} className="group relative flex h-full flex-1 items-end">
            <span data-col className="w-full rounded-t-[4px] bg-brand-500/85 transition-colors group-hover:bg-brand-700" style={{ height: `${Math.max(x.u ? 6 : 2, (x.u / mMax) * 100)}%`, transformOrigin: 'bottom', ...(x.u ? {} : { background: '#E3E8EF' }) }} />
          </div>)}
        </div>
        <div className="mt-1.5 flex justify-between text-[10.5px] text-ink-400"><span>{ml(months[0].k)}</span><span>máx. {n0(mMax)} {r.uom}/mes</span><span>{ml(months[11].k)}</span></div>
      </>)}
      {a.actions.length > 0 && sec('Qué conviene', <div className="flex flex-col gap-1.5">{a.actions.map(x => <div key={x} className="flex items-center gap-2 text-[12.5px] font-semibold text-ink-800"><Lightbulb size={14} className="shrink-0 text-brand-600" />{x}</div>)}</div>)}
    </aside>
  </>;
}
/** Días de cobertura en palabras (preferencia del usuario: tiempos legibles). */
function lapse(d: number) {
  if (d < 1) return 'Menos de 1 día'; if (d < 14) return `${Math.round(d)} días`; if (d < 60) return `${Math.round(d / 7)} semanas`;
  const mo = Math.round(d / 30); return mo >= 24 ? `${Math.round(d / 365)} años` : `${mo} meses`;
}
/** Páginas a mostrar: primera, última y vecinas de la actual (−1 = puntos suspensivos). */
export function pageList(cur: number, n: number) {
  if (n <= 7) return Array.from({ length: n }, (_, i) => i);
  const s = new Set([0, n - 1, cur - 1, cur, cur + 1].filter(p => p >= 0 && p < n)); const a = [...s].sort((x, y) => x - y); const out: number[] = [];
  a.forEach((p, i) => { if (i && p - a[i - 1] > 1) out.push(-1); out.push(p); }); return out;
}
