/** Tabla de traslados sugeridos (pedido del usuario, 10 dic 2026: "cuando le den Ver reporte pongamos una tabla pro con
 *  todos los datos para que se entienda"). Misma ventana que la tabla de stock: cabecera blanca con la letra de la marca,
 *  franja de indicadores, filtros con píldora y la tabla. La regla está en transferSuggestions (data/rotation.ts). */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Search, X } from 'lucide-react';
import { SUG_HORIZONS, transferSuggestions, useRotation } from '../data/rotation';
import { siteOfCode, type ErpSite } from '../data/erpStock';
import { gs, n0 } from '../ui/kit';
import { cascade, sheetIn, sheetOut, useSlidePill } from '../ui/motion';
import { useSceneCover } from '../scene/sim';

const SHORT: Record<ErpSite, string> = { CEN: 'Central', LSB: 'Luque-Sanber', FAB: 'Fábrica' };
const site = (code: string) => { const s = siteOfCode(code); return s ? SHORT[s] : code; };
const days = (d: number | null) => (d === null || !Number.isFinite(d) ? '—' : d < 1 ? 'menos de 1 día' : `${n0(Math.floor(d))} ${Math.floor(d) === 1 ? 'día' : 'días'}`);
const SEG = 'bg-white ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)]';
const PILL = 'pointer-events-none invisible absolute left-0 top-0 rounded-[10px] bg-brand-600 shadow-[0_6px_16px_rgba(13,91,131,.28)]';

function Pills<T extends string | number>({ value, opts, onChange }: { value: T; opts: { id: T; label: string; n?: number }[]; onChange: (v: T) => void }) {
  const ref = useSlidePill(value);
  return <div ref={ref as React.RefObject<HTMLDivElement>} className={`relative flex shrink-0 items-center gap-0.5 rounded-[14px] p-1 ${SEG}`}>
    <span data-pill className={PILL} />
    {opts.map(o => { const on = o.id === value;
      return <button key={String(o.id)} data-active={on} onClick={() => onChange(o.id)} className={`relative flex h-8 items-center gap-1.5 rounded-[10px] px-3 text-[12px] font-bold transition-colors duration-200 ${on ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}>
        {o.label}{o.n !== undefined && <span className={`tabular-nums text-[11px] font-semibold ${on ? 'text-white/70' : 'text-ink-400'}`}>{n0(o.n)}</span>}</button>; })}
  </div>;
}

export function TransferSheet({ initial = 30, route: route0 = null, onClose }: { initial?: number; /** ruta elegida en el mapa (desde>hacia) */ route?: string | null; onClose: () => void }) {
  const rot = useRotation(s => s.snap);
  const [hz, setHz] = useState(initial); const [route, setRoute] = useState(route0 ?? 'ALL'); const [q, setQ] = useState('');
  /** filtro rápido: solo los traslados cuyo destino hoy está sin stock (pedido del usuario, 12 dic 2026) */ const [onlyOut, setOnlyOut] = useState(false);
  const all = useMemo(() => transferSuggestions(rot, hz), [rot, hz]);
  const routes = useMemo(() => { const m = new Map<string, number>(); for (const x of all) m.set(`${x.from}>${x.to}`, (m.get(`${x.from}>${x.to}`) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); }, [all]);
  useEffect(() => { if (route !== 'ALL' && !routes.some(([k]) => k === route)) setRoute('ALL'); }, [routes, route]);
  // base = ruta + búsqueda; sobre ella se cuenta cuántos reponen un destino sin stock, y el filtro deja solo esos
  const base = useMemo(() => { const t = q.trim().toLowerCase();
    return all.filter(x => (route === 'ALL' || `${x.from}>${x.to}` === route) && (!t || x.material.toLowerCase().includes(t) || x.description.toLowerCase().includes(t))); }, [all, route, q]);
  const outCount = useMemo(() => base.filter(x => x.toRot === 'QUIEBRE').length, [base]);
  const hasOut = useMemo(() => all.some(x => x.toRot === 'QUIEBRE'), [all]);
  useEffect(() => { if (onlyOut && !outCount) setOnlyOut(false); }, [onlyOut, outCount]);
  const list = onlyOut ? base.filter(x => x.toRot === 'QUIEBRE') : base;
  const value = list.reduce((a, x) => a + x.value, 0);

  // entrada y salida como la tabla de stock
  const veil = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), body = useRef<HTMLTableSectionElement>(null); const closing = useRef(false); const uncover = useSceneCover();
  useLayoutEffect(() => { const v = veil.current, c = card.current; if (!v || !c) return;
    sheetIn(v, c);
  }, []);
  const close = () => { const v = veil.current, c = card.current; if (closing.current) return; closing.current = true; const fin = () => { uncover(); onClose(); };
    if (!v || !c) return fin();
    sheetOut(v, c, fin); };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = body.current; if (el) cascade(el.querySelectorAll('tr'), { y: 8, dur: 0.36, total: 0.4, max: 30 }); }, [hz, route, q, onlyOut]);

  const kpi = (l: string, v: React.ReactNode, s?: string, tone = 'text-brand-800', onClick?: () => void, active?: boolean) => {
    const inner = <><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand-700/60">{l}</div><div className={`mt-0.5 text-[24px] font-light leading-tight tabular-nums tracking-tight ${tone}`}>{v}</div>{s && <div className="text-[10.5px] text-ink-400">{s}</div>}</>;
    return onClick ? <button type="button" onClick={onClick} aria-pressed={active} className={`min-w-[150px] px-5 py-2.5 text-center transition ${active ? 'bg-red-50/80' : 'hover:bg-red-50/40'}`}>{inner}</button> : <div className="min-w-[150px] px-5 py-2.5 text-center">{inner}</div>;
  };
  const btn = `flex h-9 items-center gap-1.5 rounded-[12px] px-3 text-[12.5px] font-bold text-brand-700 ${SEG} transition hover:ring-brand-300 active:scale-95`;
  return <>
    <div ref={veil} onClick={close} className="absolute inset-0 z-30 bg-[radial-gradient(120%_90%_at_50%_45%,rgba(6,47,68,.14),rgba(6,47,68,.42))]" style={{ visibility: 'hidden' }} />
    <div ref={card} role="dialog" aria-modal="true" aria-label="Traslados sugeridos" className="absolute left-1/2 top-[90px] bottom-5 z-40 flex w-[min(1180px,calc(100%-40px))] -translate-x-1/2 flex-col overflow-hidden rounded-[22px] bg-white shadow-[0_40px_90px_-30px_rgba(6,47,68,.55)] ring-1 ring-ink-200" style={{ visibility: 'hidden' }}>
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-ink-100 bg-gradient-to-b from-[#F6F9FC] to-white px-5 py-3.5">
        <div data-in className="justify-self-start"><button onClick={close} className={`group ${btn}`}><ArrowLeft size={16} className="transition group-hover:-translate-x-0.5" />Mapa</button></div>
        <div data-in className="text-center">
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-brand-700/70">Según ventas{rot?.period ? ` del ${rot.period}` : ''}</div>
          <div className="text-[30px] font-light leading-tight tracking-[-0.01em] text-brand-700/85">Traslados sugeridos</div>
        </div>
        <div data-in className="justify-self-end"><button onClick={close} aria-label="Cerrar" title="Cerrar (Esc)" className={`grid h-9 w-9 place-items-center rounded-[12px] text-ink-500 ${SEG} transition hover:text-brand-700 hover:ring-brand-300 active:scale-95`}><X size={17} /></button></div>
      </div>

      <div data-in className="flex justify-center px-6 pt-4">
        <div className="flex divide-x divide-ink-100 rounded-2xl ring-1 ring-ink-200/80">
          {kpi('Traslados', n0(list.length), `para cubrir ${hz === 7 ? 'una semana' : 'un mes'} de venta`)}
          {kpi('Sin stock que se reponen', n0(outCount), onlyOut ? 'viendo solo estos' : outCount ? 'tocá para ver solo estos' : 'hoy sin stock en destino', outCount ? 'text-red-600' : 'text-brand-800', outCount ? () => setOnlyOut(v => !v) : undefined, onlyOut)}
          {kpi('Valor', gs(value), 'a precio de venta')}
        </div>
      </div>

      <div data-in className="flex flex-wrap items-center justify-center gap-2 px-6 pb-3 pt-3">
        <label className={`flex h-10 w-[260px] items-center gap-2 rounded-[14px] px-3 ${SEG} focus-within:ring-2 focus-within:ring-brand-400`}>
          <Search size={15} className="text-brand-500" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar código o descripción" className="w-full bg-transparent text-[12.5px] outline-none placeholder:text-ink-400" /></label>
        <Pills value={hz} onChange={setHz} opts={SUG_HORIZONS.map(h => ({ id: h.id as number, label: h.label }))} />
        <Pills value={route} onChange={setRoute} opts={[{ id: 'ALL', label: 'Todas las rutas', n: all.length }, ...routes.map(([k, n]) => { const [f, t] = k.split('>'); return { id: k, label: `${site(f)} → ${site(t)}`, n }; })]} />
        {hasOut && <button type="button" onClick={() => setOnlyOut(v => !v)} aria-pressed={onlyOut} title="Solo los que reponen un destino hoy sin stock"
          className={`flex h-10 shrink-0 items-center gap-2 rounded-[14px] px-3.5 text-[12px] font-bold transition active:scale-95 ${onlyOut ? 'bg-red-600 text-white shadow-[0_6px_16px_rgba(220,38,38,.3)]' : `text-red-700 ${SEG} hover:ring-red-300`}`}>
          <span className={`h-2 w-2 rounded-full ${onlyOut ? 'bg-white' : 'bg-red-500'}`} />Sin stock<span className={`tabular-nums text-[11px] font-semibold ${onlyOut ? 'text-white/75' : 'text-red-400'}`}>{n0(outCount)}</span></button>}
      </div>

      <div className="min-h-0 flex-1 overflow-auto border-t border-ink-100">
        <table className="w-full min-w-[980px] text-[12.5px]">
          <thead className="sticky top-0 z-10 bg-brand-50 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-brand-700/75 shadow-[inset_0_-1px_0_#D4E8F1]">
            <tr><th className="py-3 pl-6 pr-3">Código</th><th className="px-3 py-3">Descripción</th><th className="px-3 py-3" title="Almacén de origen: no vendió el material o le sobra stock">Desde</th><th className="px-3 py-3" title="Almacén de destino: ahí sí se vende">Hacia</th>
              <th className="px-3 py-3 text-right">Cantidad</th><th className="px-3 py-3" title="Días de venta que cubre hoy el stock del destino">Cobertura hoy</th><th className="px-3 py-3" title="Días de venta que cubriría el destino después del traslado">Queda en</th><th className="py-3 pl-3 pr-6 text-right">Valor</th></tr>
          </thead>
          <tbody ref={body} className="divide-y divide-ink-100">
            {list.slice(0, 400).map(x => <tr key={x.material + x.from + x.to} className={`transition-colors ${x.toRot === 'QUIEBRE' ? 'bg-red-50/50 hover:bg-red-50' : 'hover:bg-brand-50/60'}`}>
              <td className="whitespace-nowrap py-2.5 pl-6 pr-3"><span className="text-[12px] font-semibold tabular-nums text-brand-700">{x.material}</span></td>
              <td className="px-3 py-2.5"><div className="max-w-[320px] truncate font-medium text-ink-700" title={x.description}>{x.description}</div></td>
              <td className="whitespace-nowrap px-3 py-2.5"><span className="rounded-md bg-ink-50 px-1.5 py-0.5 text-[11px] font-semibold text-ink-600 ring-1 ring-ink-200" title={x.fromRot === 'SIN VENTAS' ? 'No vendió en el período' : 'Le sobra stock (rotación baja)'}>{site(x.from)}</span>
                <span className="ml-1.5 text-[10.5px] text-ink-400">{x.fromRot === 'SIN VENTAS' ? 'no vendió' : 'le sobra'}</span></td>
              <td className="whitespace-nowrap px-3 py-2.5"><span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700 ring-1 ring-brand-100"><ArrowRight size={11} />{site(x.to)}</span></td>
              <td className="whitespace-nowrap px-3 py-2.5 text-right"><span className="font-semibold tabular-nums text-brand-800">{n0(x.qty)}</span> <span className="text-[11px] text-ink-400">{x.unit}</span></td>
              <td className="whitespace-nowrap px-3 py-2.5">{x.toRot === 'QUIEBRE' ? <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-bold text-red-700 ring-1 ring-red-200">Sin stock</span> : <span className="text-amber-700">{days(x.toCoverage)}</span>}</td>
              <td className="whitespace-nowrap px-3 py-2.5"><span className="font-semibold text-emerald-700">{days(x.after)}</span></td>
              <td className="whitespace-nowrap py-2.5 pl-3 pr-6 text-right tabular-nums text-ink-600">{gs(x.value)}</td>
            </tr>)}
            {!list.length && <tr><td colSpan={8} className="px-6 py-14 text-center text-[13px] text-ink-400">{rot ? 'No hay traslados para esos filtros.' : 'Cargá Analisis_Stock_Rotacion en la pestaña Stock.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  </>;
}
