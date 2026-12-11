/** Pestaña Stock: el ÚNICO lugar donde se cargan / actualizan los Excel de la carpeta STOCK (pedido del usuario, 10 dic 2026).
 *  Usa los mismos stores que el resto de la app (useErpStock y useRotation): al cargar acá se actualizan solos el panel
 *  "Almacenes ALAS" del mapa, los carteles 3D, el tablero de la fábrica, "Ver stock" y Reportes.
 *  Diseño (pedido: "menos texto, directo a la tabla, chips y porcentajes"): una barra con los archivos y Actualizar, los
 *  filtros como chips con su porcentaje de materiales y la tabla con lo principal. La ubicación no se muestra. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileSpreadsheet, RefreshCw, Search, X } from 'lucide-react';
import { gs, n0 } from '../ui/kit';
import { Select } from '../ui/Select';
import { RotChip, ROT_COLOR, BAR_ROTS } from '../ui/rotation';
import { CLEAR, EASE, gsap, reduced, useSlidePill } from '../ui/motion';
import { normalize, useErpStock, type StockRow } from '../data/erpStock';
import { ROT_HINT, ROT_LABEL, loadStockFiles, useRotation, type Rot, type RotRow } from '../data/rotation';

type Group = 'ALL' | 'CENTRAL' | 'LUQUE' | 'FACTORY' | 'OTHER';
const GROUPS: Group[] = ['ALL', 'CENTRAL', 'LUQUE', 'FACTORY', 'OTHER'];
const PAGE_SIZE = 50;
const groupOf = (code: string): Exclude<Group, 'ALL'> =>
  code === 'LDAL' ? 'CENTRAL' : code === 'LDLQ' ? 'LUQUE' : code === 'LDFA' ? 'FACTORY' : 'OTHER';
const groupName = (g: Group) => g === 'CENTRAL' ? 'Central' : g === 'LUQUE' ? 'Luque-Sanber' : g === 'FACTORY' ? 'Fábrica' : g === 'OTHER' ? 'Otros' : 'Todos';
const qty = (v: number | null | undefined) => v == null ? '—' : v.toLocaleString('es-PY', { maximumFractionDigits: 3 });
const pct = (v: number, t: number) => (t ? `${((v / t) * 100).toLocaleString('es-PY', { maximumFractionDigits: 1 })} %` : '0 %');
const when = (iso: string) => new Date(iso).toLocaleString('es-PY', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const mats = (rs: StockRow[]) => new Set(rs.map(r => r.material)).size;

export function StockSourcePage() {
  const snap = useErpStock(s => s.snap); const ready = useErpStock(s => s.ready); const loading = useErpStock(s => s.loading); const error = useErpStock(s => s.error);
  const rot = useRotation(s => s.snap); const rotErr = useRotation(s => s.error);
  useEffect(() => { useErpStock.getState().init(); useRotation.getState().init(); }, []);
  const rows = useMemo(() => snap?.rows ?? [], [snap]);
  /** rotación por almacén|material (solo LDAL, LDLQ y LDFA tienen análisis) */
  const rIdx = useMemo(() => { const m = new Map<string, Rot>(); if (rot) for (const r of rot.rows) m.set(`${r.code}|${r.material}`, r.rot); return m; }, [rot]);
  /** fila del análisis por almacén y material: ventas, cobertura, precio y sobrestock de cada material */
  const rRow = useMemo(() => { const m = new Map<string, RotRow>(); if (rot) for (const r of rot.rows) m.set(`${r.code}|${r.material}`, r); return m; }, [rot]);

  const [group, setGroup] = useState<Group>('ALL');
  const [rf, setRf] = useState<'ALL' | Rot>('ALL');
  const [storageCode, setStorageCode] = useState('');
  const [unit, setUnit] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { setGroup('ALL'); setRf('ALL'); setStorageCode(''); setUnit(''); setQuery(''); setPage(1); }, [snap]);
  useEffect(() => setPage(1), [group, rf, storageCode, unit, query]);

  const inGroup = useMemo(() => rows.filter(r => group === 'ALL' || groupOf(r.storageCode) === group), [rows, group]);
  const groupMats = useMemo(() => { const t = mats(rows); return Object.fromEntries(GROUPS.map(g => { const m = g === 'ALL' ? t : mats(rows.filter(r => groupOf(r.storageCode) === g)); return [g, { m, p: pct(m, t) }]; })) as Record<Group, { m: number; p: string }>; }, [rows]);
  /** rotación del grupo elegido, en materiales (sobre los que tienen análisis) */
  const rotBy = useMemo(() => { const by = new Map<Rot, Set<string>>(); for (const r of inGroup) { const k = rIdx.get(`${r.storageCode}|${r.material}`); if (k) { if (!by.has(k)) by.set(k, new Set()); by.get(k)!.add(r.storageCode + '|' + r.material); } }
    const n = Object.fromEntries(BAR_ROTS.map(k => [k, by.get(k)?.size ?? 0])) as Record<Rot, number>; return { n, t: BAR_ROTS.reduce((a, k) => a + n[k], 0) }; }, [inGroup, rIdx]);
  const storageOptions = useMemo(() => { const by = new Map<string, number>(); for (const r of inGroup) by.set(r.storageCode, (by.get(r.storageCode) ?? 0) + 1); return [...by].sort((a, b) => b[1] - a[1]); }, [inGroup]);
  const unitOptions = useMemo(() => { const by = new Map<string, number>(); for (const r of inGroup) if (r.unit && (!storageCode || r.storageCode === storageCode)) by.set(r.unit, (by.get(r.unit) ?? 0) + 1); return [...by].sort((a, b) => b[1] - a[1]); }, [inGroup, storageCode]);

  const filtered = useMemo(() => { const q = normalize(query);
    return inGroup.filter(r => (!storageCode || r.storageCode === storageCode) && (!unit || r.unit === unit)
      && (rf === 'ALL' || rIdx.get(`${r.storageCode}|${r.material}`) === rf)
      && (!q || normalize(`${r.material} ${r.description} ${r.ean ?? ''} ${r.lot}`).includes(q))); }, [inGroup, storageCode, unit, rf, rIdx, query]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // filas que entran en cascada al cambiar filtro o página
  const body = useRef<HTMLTableSectionElement>(null);
  useEffect(() => { const b = body.current; if (!b || reduced()) return; const tr = b.querySelectorAll('tr');
    gsap.fromTo(tr, { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.3, ease: EASE.out, stagger: { amount: 0.3 }, clearProps: CLEAR }); }, [page, filtered]);
  const gPill = useSlidePill(group); const rPill = useSlidePill(rf);

  const chip = (key: string, on: boolean, label: React.ReactNode, sub: string | undefined, onClick: () => void, title?: string, dot?: string) =>
    <button key={key} data-active={on} onClick={onClick} title={title} className={`relative flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] px-2.5 text-[12px] font-bold transition-colors duration-200 ${on ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}>
      {dot && <span className={`h-2 w-2 rounded-full ${on ? 'ring-1 ring-white/70' : ''}`} style={{ background: dot }} />}{label}
      {sub && <span className={`tabular-nums text-[11px] font-semibold ${on ? 'text-white/70' : 'text-ink-400'}`}>{sub}</span>}</button>;
  const file = (label: string, name: string | undefined, at: string | undefined) => <span title={name ? `${name} · cargado ${at ? when(at) : ''}` : 'Sin cargar'}
    className={`flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-[11.5px] font-semibold ring-1 ${name ? 'bg-white/70 text-brand-700 ring-brand-100' : 'bg-white/70 text-ink-400 ring-ink-200'}`}>
    <span className={`h-1.5 w-1.5 rounded-full ${name ? 'bg-emerald-500' : 'bg-ink-300'}`} />{label}{name && at && <span className="font-semibold text-ink-400">{when(at)}</span>}</span>;

  return (
    <section className="mx-auto max-w-[1600px] space-y-3 px-5 pb-8 pt-5">
      {/* barra superior: título · archivos · actualizar */}
      <div data-anim className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 max-xl:grid-cols-1">
        <div className="flex min-w-0 items-center gap-2">
        <h1 className="mr-2 text-[28px] font-light leading-none tracking-[-0.01em] text-brand-700/80">Stock</h1>
        {file('STOCK', snap?.fileName, snap?.loadedAt)}
        {file(rot?.period ? `Rotación ${rot.period}` : 'Rotación', rot?.fileName, rot?.loadedAt)}
        </div>
        <div className="flex justify-center">
          <label className="flex h-10 w-[400px] max-xl:w-full items-center gap-2.5 rounded-[14px] bg-white px-4 ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)] transition-shadow focus-within:ring-2 focus-within:ring-brand-400">
            <Search size={16} className="text-brand-500" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Código, descripción, EAN o lote" className="w-full bg-transparent text-[13px] text-ink-900 outline-none placeholder:text-ink-400" />
            {query && <button onClick={() => setQuery('')} aria-label="Borrar búsqueda" className="text-ink-400 hover:text-ink-700"><X size={14} /></button>}
          </label>
        </div>
        <div className="flex items-center justify-end gap-2">
          <Select label="Código de almacén" placeholder="Almacén" value={storageCode} onChange={setStorageCode} width="w-[130px]" menuWidth="w-[240px]" align="right"
            options={[{ id: '', label: 'Todos los almacenes' }, ...storageOptions.map(([c, n]) => ({ id: c, label: c, n }))]} />
          <Select label="Unidad de medida" placeholder="Unidad" value={unit} onChange={setUnit} width="w-[110px]" menuWidth="w-[200px]" align="right"
            options={[{ id: '', label: 'Todas las unidades' }, ...unitOptions.map(([u, n]) => ({ id: u, label: u, n }))]} />
        <label title="Elegí STOCK.XLSX, Analisis_Stock_Rotacion o los dos juntos"
          className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl bg-brand-600 px-3.5 text-[12.5px] font-bold text-white shadow-pill transition hover:bg-brand-700 active:scale-95 ${loading ? 'pointer-events-none opacity-60' : ''}`}>
          {loading ? <RefreshCw size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}{loading ? 'Leyendo Excel…' : snap || rot ? 'Actualizar Excel' : 'Cargar carpeta STOCK'}
          <input type="file" multiple accept=".xlsx,.xls,.csv" className="hidden" disabled={loading} onChange={e => { const fs = [...(e.target.files ?? [])]; e.currentTarget.value = ''; if (fs.length) void loadStockFiles(fs); }} />
        </label>
        </div>
      </div>
      {(error || rotErr) && <div role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-700 ring-1 ring-red-200">{error || rotErr}</div>}

      {/* filtros: almacén y rotación como chips con su porcentaje · código · unidad · búsqueda */}
      <div data-anim className="flex flex-wrap items-center justify-center gap-2">
        <div ref={gPill as React.RefObject<HTMLDivElement>} className="relative flex items-center gap-0.5 rounded-[14px] p-1 bg-white ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)]">
          <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-[10px] bg-brand-600 shadow-[0_6px_16px_rgba(13,91,131,.28)]" />
          {GROUPS.map(g => chip(g, group === g, groupName(g), g === 'ALL' ? n0(groupMats.ALL?.m ?? 0) : groupMats[g]?.p, () => { setGroup(g); setStorageCode(''); setUnit(''); },
            g === 'ALL' ? 'Materiales distintos en la planilla' : `${n0(groupMats[g]?.m ?? 0)} materiales (${groupMats[g]?.p} del total)`))}
        </div>
        {/* siempre montado (oculto sin análisis): así la píldora se ubica cuando aparece */}
        <div ref={rPill as React.RefObject<HTMLDivElement>} className={`${rotBy.t > 0 ? 'flex' : 'hidden'} relative items-center gap-0.5 rounded-[14px] p-1 bg-white ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)]`}>
          <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-[10px] bg-brand-600 shadow-[0_6px_16px_rgba(13,91,131,.28)]" />
          {chip('ALL', rf === 'ALL', 'Rotación', undefined, () => setRf('ALL'), 'Todas las rotaciones')}
          {BAR_ROTS.map(k => chip(k, rf === k, ROT_LABEL[k], pct(rotBy.n[k], rotBy.t), () => setRf(k), `${n0(rotBy.n[k])} materiales · ${ROT_HINT[k]}`, ROT_COLOR[k]))}
        </div>
      </div>

      <div data-anim className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-ink-200/80">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-[12.5px]">
            <thead className="bg-brand-50 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-brand-700/75">
              <tr><th className="py-3 pl-5 pr-3">Código</th><th className="px-3 py-3">Descripción</th><th className="px-3 py-3">Almacén</th>
                <th className="px-3 py-3 text-right">Libre utilización</th><th className="px-3 py-3 text-right">Disponible</th><th className="px-3 py-3 text-right">Bloqueado</th>
                {rot && <><th className="px-3 py-3">Rotación</th><th className="px-3 py-3 text-right" title="Ventas netas del período, en unidades">Ventas</th><th className="px-3 py-3 text-right" title="Días de venta que cubre el stock al ritmo del período">Cobertura</th>
                  <th className="px-3 py-3 text-right" title="Libre utilización × precio de venta del período">Valor</th><th className="py-3 pl-3 pr-5 text-right" title="Stock de más de 90 días de venta, a precio de venta">Sobrestock</th></>}</tr>
            </thead>
            <tbody ref={body} className="divide-y divide-ink-100">
              {pageRows.map(r => { const g = groupOf(r.storageCode); const x = rRow.get(`${r.storageCode}|${r.material}`); const val = x?.price != null ? (r.free ?? 0) * x.price : null;
                return <tr key={r.sourceRow} className="transition-colors hover:bg-brand-50/50">
                  <td className="whitespace-nowrap py-2.5 pl-5 pr-3"><span className="text-[12px] font-semibold tabular-nums text-brand-700">{r.material}</span></td>
                  <td className="px-3 py-2.5"><div className="max-w-[380px] truncate font-medium text-ink-700" title={r.description}>{r.description || '—'}</div></td>
                  <td className="whitespace-nowrap px-3 py-2.5"><span className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold ring-1 ${g === 'OTHER' ? 'bg-ink-50 text-ink-600 ring-ink-200' : 'bg-brand-50 text-brand-700 ring-brand-100'}`}>{g === 'OTHER' ? r.storageCode : groupName(g)}</span></td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right"><span className="font-semibold tabular-nums text-brand-800">{qty(r.free)}</span> <span className="text-[11px] text-ink-400">{r.unit}</span></td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-ink-500">{qty(r.available)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">{(r.blocked ?? 0) > 0 ? <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[11.5px] font-bold tabular-nums text-red-700 ring-1 ring-red-200">{qty(r.blocked)}</span> : <span className="text-ink-300">0</span>}</td>
                  {rot && <><td className="whitespace-nowrap px-3 py-2.5"><RotChip rot={x?.rot} /></td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{x?.sold ? <span className="font-semibold text-brand-800">{qty(x.sold)}</span> : <span className="text-ink-300">—</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-ink-600">{x?.coverage == null ? <span className="text-ink-300">—</span> : x.coverage >= 999 ? '+999 días' : `${n0(Math.round(x.coverage))} ${Math.round(x.coverage) === 1 ? 'día' : 'días'}`}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums" title={val === null ? 'Sin precio: no se vendió en el período' : undefined}>{val === null ? <span className="text-ink-300">—</span> : <span className="font-semibold text-brand-800">{gs(val)}</span>}</td>
                    <td className="whitespace-nowrap py-2.5 pl-3 pr-5 text-right tabular-nums">{x?.excessValue ? <span className="font-semibold text-amber-700">{gs(x.excessValue)}</span> : <span className="text-ink-300">—</span>}</td></>}
                </tr>; })}
              {!pageRows.length && <tr><td colSpan={rot ? 11 : 6} className="px-4 py-14 text-center text-[13px] text-ink-400">{!ready ? 'Buscando la última planilla…' : rows.length ? 'Sin resultados para esos filtros.' : 'Cargá STOCK.XLSX y Analisis_Stock_Rotacion con el botón de arriba.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-ink-100 px-5 py-2.5 text-[12px] text-ink-500">
          <span><b className="tabular-nums text-ink-800">{n0(filtered.length)}</b> filas · <b className="tabular-nums text-ink-800">{n0(mats(filtered))}</b> materiales</span>
          <div className="flex items-center gap-1.5">
            <button className="grid h-8 w-8 place-items-center rounded-lg text-brand-700 transition hover:bg-brand-50 disabled:opacity-30" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} aria-label="Página anterior"><ChevronLeft size={17} /></button>
            <span className="tabular-nums"><b className="text-ink-800">{page}</b> de {n0(pageCount)}</span>
            <button className="grid h-8 w-8 place-items-center rounded-lg text-brand-700 transition hover:bg-brand-50 disabled:opacity-30" disabled={page >= pageCount} onClick={() => setPage(p => Math.min(pageCount, p + 1))} aria-label="Página siguiente"><ChevronRight size={17} /></button>
          </div>
        </div>
      </div>
    </section>
  );
}
