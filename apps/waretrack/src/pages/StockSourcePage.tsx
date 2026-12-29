/** Pestaña Stock: el ÚNICO lugar donde se cargan / actualizan los Excel de la carpeta STOCK (pedido del usuario, 10 dic 2026).
 *  Usa los mismos stores que el resto de la app (useErpStock y useRotation): al cargar acá se actualizan solos el panel
 *  "Almacenes ALAS" del mapa, los carteles 3D, el tablero de la fábrica, "Ver stock" y Reportes.
 *  Diseño (pedido: "menos texto, directo a la tabla, chips y porcentajes"): una barra con los archivos y Actualizar, los
 *  filtros como chips con su porcentaje de materiales y la tabla con lo principal. La ubicación no se muestra. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Boxes, ChevronLeft, Factory, Layers, Warehouse, ChevronRight, FileSpreadsheet, RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import { gs, n0 } from '../ui/kit';
import { Select } from '../ui/Select';
import { RotChip, ROT_COLOR, BAR_ROTS } from '../ui/rotation';
import { cascade, useSlidePill } from '../ui/motion';
import { normalize, useErpStock, type StockRow } from '../data/erpStock';
import { soloPermitidos, useSitiosPermitidos } from '../data/tareas';
import { ROT_HINT, ROT_LABEL, SUG_HORIZONS, coverageWords, loadStockFiles, transferSuggestions, useRotation, type Rot, type RotRow } from '../data/rotation';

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
/** venta por semana / mes al ritmo del período (venta diaria del Excel × 7 o × 30) */
const perDays = (daily: number, d: number) => { const v = Math.round(daily * d); return v < 1 ? '< 1' : n0(v); };
/** traslado sugerido hacia Central de un material: cantidad total, de qué almacenes y cuánto cubre Central después */
interface ToCentral { qty: number; after: number; from: string[] }
const CEN = 'LDAL';
/** Cobertura en Central como barra de carga (pedido del usuario, 11 dic 2026): llena = cubre el objetivo elegido (semana o mes);
 *  rojo menos de una semana, ámbar por debajo del objetivo, azul cubierto. El tramo claro es cómo queda con el traslado sugerido. */
export function CovBar({ c, after, hz }: { c: RotRow | undefined; after?: number; hz: number }) {
  if (!c) return <span className="text-ink-300" title="El material no está en Central">—</span>;
  if (c.stock <= 0) return <span className="text-[12px] font-semibold text-red-600" title={'Sin stock en Central'}>sin stock</span>;
  if (!(c.daily > 0)) return <span className="text-ink-300" title={'Sin cobertura\nSin ventas en el período'}>—</span>;
  const d = c.coverage ?? c.stock / c.daily; const w = Math.min(1, d / hz); const wa = after ? Math.min(1, after / hz) : 0;
  const tone = d < 7 ? '#dc2626' : d < hz ? '#d97706' : '#0D5B83';
  return <div className="flex items-center justify-end gap-2.5" title={after ? `Con reposición: ${coverageWords(after)}` : undefined}>
    <span className="text-[12px] font-semibold tabular-nums" style={{ color: tone }}>{d >= 999 ? 'más de 2 años' : coverageWords(d)}</span>
    <span className="relative h-2 w-[88px] shrink-0 overflow-hidden rounded-full bg-ink-100 ring-1 ring-inset ring-ink-200/60">
      {wa > w && <span className="wt-grow absolute inset-y-0 left-0 rounded-full bg-brand-200" style={{ width: `${wa * 100}%` }} />}
      <span className="wt-grow absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(w, 0.04) * 100}%`, background: tone }} />
    </span></div>;
}

/** rótulo de cada grupo de filtros y caja segmentada (mismo estilo que el resto) */
const G_ICON: Record<Group, React.ReactNode> = { ALL: <Layers size={16} />, CENTRAL: <Warehouse size={16} />, LUQUE: <Warehouse size={16} />, FACTORY: <Factory size={16} />, OTHER: <Boxes size={16} /> };
const GRP = 'px-3 pb-0 pt-3 text-center';
const SUB = 'px-3 pb-3 pt-1.5';
const CAP = 'pl-1 text-[10px] font-bold uppercase tracking-[0.14em] text-brand-700/70';
const SEG = 'relative flex items-center gap-0.5 rounded-[14px] p-1 bg-white ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)]';
export function StockSourcePage() {
  // solo los almacenes habilitados del usuario (los mismos del mapa); sin restricción, todo
  const sitios = useSitiosPermitidos();
  const snapAll = useErpStock(s => s.snap); const snap = useMemo(() => soloPermitidos(snapAll, sitios, r => r.storageCode), [snapAll, sitios]);
  const ready = useErpStock(s => s.ready); const loading = useErpStock(s => s.loading); const error = useErpStock(s => s.error);
  const rotAll = useRotation(s => s.snap); const rot = useMemo(() => soloPermitidos(rotAll, sitios, r => r.code), [rotAll, sitios]);
  /** Reponer Central: solo si ve Central */ const conCentral = !sitios || sitios.includes('CEN');
  const groups = useMemo(() => GROUPS.filter(g => !sitios || g === 'ALL' || (g === 'CENTRAL' && sitios.includes('CEN')) || (g === 'LUQUE' && sitios.includes('LSB')) || (g === 'FACTORY' && sitios.includes('FAB'))), [sitios]);
  const rotErr = useRotation(s => s.error);
  useEffect(() => { useErpStock.getState().init(); useRotation.getState().init(); }, []);
  const rows = useMemo(() => snap?.rows ?? [], [snap]);
  /** rotación por almacén|material (solo LDAL, LDLQ y LDFA tienen análisis) */
  const rIdx = useMemo(() => { const m = new Map<string, Rot>(); if (rot) for (const r of rot.rows) m.set(`${r.code}|${r.material}`, r.rot); return m; }, [rot]);
  /** fila del análisis por almacén y material: ventas, cobertura, precio y sobrestock de cada material */
  const rRow = useMemo(() => { const m = new Map<string, RotRow>(); if (rot) for (const r of rot.rows) m.set(`${r.code}|${r.material}`, r); return m; }, [rot]);

  /** objetivo de cobertura para reponer Central: semana o mes (mismo criterio que Traslados sugeridos del mapa) */
  const [hz, setHz] = useState<number>(30);
  /** solo los materiales con traslado sugerido a Central */
  const [toCen, setToCen] = useState(false);
  const cen = useMemo(() => { const m = new Map<string, RotRow>(); if (rot) for (const r of rot.rows) if (r.code === CEN) m.set(r.material, r); return m; }, [rot]);
  const send = useMemo(() => { const m = new Map<string, ToCentral>(); for (const x of transferSuggestions(rot, hz)) if (x.to === CEN) {
    const v = m.get(x.material) ?? { qty: 0, after: 0, from: [] }; v.qty += x.qty; v.after = Math.max(v.after, x.after); const f = groupName(groupOf(x.from)); if (!v.from.includes(f)) v.from.push(f); m.set(x.material, v); } return m; }, [rot, hz]);
  /** "Sin stock" (antes Agotados): materiales con ventas en el período y sin stock. No están en STOCK.XLSX, salen del análisis */
  const outRows = useMemo<StockRow[]>(() => (rot?.rows ?? []).filter(r => r.rot === 'QUIEBRE').map((r, i) => ({ sourceRow: -1 - i, material: r.material, description: r.description,
    storageCode: r.code, center: '', location: '', lot: '', unit: r.unit, free: Math.max(0, r.stock), available: null, blocked: r.blocked || null, customerDelivery: null, transit: null })), [rot]);
  const [group, setGroup] = useState<Group>('ALL');
  const [rf, setRf] = useState<'ALL' | Rot>('ALTA'); // arranca en Alta (pedido del usuario); clic de nuevo en la activa = todas
  const [storageCode, setStorageCode] = useState('');
  const [unit, setUnit] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const clearAll = () => { setGroup('ALL'); setRf('ALTA'); setStorageCode(''); setUnit(''); setQuery(''); setToCen(false); setPage(1); };
  useEffect(clearAll, [snap]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setPage(1), [group, rf, storageCode, unit, query, toCen, hz]);
  const anyFilter = group !== 'ALL' || rf !== 'ALTA' || !!storageCode || !!unit || !!query || toCen;

  const out = rf === 'QUIEBRE' && !toCen;
  const stockInGroup = useMemo(() => rows.filter(r => group === 'ALL' || groupOf(r.storageCode) === group), [rows, group]);
  const outInGroup = useMemo(() => outRows.filter(r => group === 'ALL' || groupOf(r.storageCode) === group), [outRows, group]);
  const inGroup = out ? outInGroup : stockInGroup;
  const groupMats = useMemo(() => { const t = mats(rows); return Object.fromEntries(GROUPS.map(g => { const m = g === 'ALL' ? t : mats(rows.filter(r => groupOf(r.storageCode) === g)); return [g, { m, p: pct(m, t) }]; })) as Record<Group, { m: number; p: string }>; }, [rows]);
  /** rotación del grupo elegido, en materiales (sobre los que tienen análisis) */
  const rotBy = useMemo(() => { const by = new Map<Rot, Set<string>>(); for (const r of stockInGroup) { const k = rIdx.get(`${r.storageCode}|${r.material}`); if (k) { if (!by.has(k)) by.set(k, new Set()); by.get(k)!.add(r.storageCode + '|' + r.material); } }
    const n = Object.fromEntries(BAR_ROTS.map(k => [k, by.get(k)?.size ?? 0])) as Record<Rot, number>; n.QUIEBRE = outInGroup.length; return { n, t: BAR_ROTS.reduce((a, k) => a + n[k], 0) }; }, [stockInGroup, outInGroup, rIdx]);
  const storageOptions = useMemo(() => { const by = new Map<string, number>(); for (const r of inGroup) by.set(r.storageCode, (by.get(r.storageCode) ?? 0) + 1); return [...by].sort((a, b) => b[1] - a[1]); }, [inGroup]);
  const unitOptions = useMemo(() => { const by = new Map<string, number>(); for (const r of inGroup) if (r.unit && (!storageCode || r.storageCode === storageCode)) by.set(r.unit, (by.get(r.unit) ?? 0) + 1); return [...by].sort((a, b) => b[1] - a[1]); }, [inGroup, storageCode]);

  const filtered = useMemo(() => { const q = normalize(query);
    return inGroup.filter(r => (!storageCode || r.storageCode === storageCode) && (!unit || r.unit === unit)
      && (rf === 'ALL' || toCen || !rot || out || rIdx.get(`${r.storageCode}|${r.material}`) === rf)
      && (!toCen || send.has(r.material))
      && (!q || normalize(`${r.material} ${r.description} ${r.ean ?? ''} ${r.lot}`).includes(q))); }, [inGroup, storageCode, unit, rf, rIdx, query, toCen, send, rot]);
  const toSend = useMemo(() => new Set(stockInGroup.filter(r => send.has(r.material)).map(r => r.material)).size, [stockInGroup, send]);
  /** con "Para enviar": primero lo más urgente (menor cobertura en Central) */
  const list = useMemo(() => { if (out) return [...filtered].sort((a, b) => (rRow.get(`${b.storageCode}|${b.material}`)?.daily ?? 0) - (rRow.get(`${a.storageCode}|${a.material}`)?.daily ?? 0));
    if (!toCen) return filtered; const cv = (m: string) => { const c = cen.get(m); return c && c.daily > 0 ? (c.coverage ?? c.stock / c.daily) : Infinity; };
    return [...filtered].sort((a, b) => cv(a.material) - cv(b.material)); }, [filtered, toCen, cen, out, rRow]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // filas que entran en cascada al cambiar filtro o página
  const body = useRef<HTMLTableSectionElement>(null);
  useEffect(() => { const b = body.current; if (b) cascade(b.querySelectorAll('tr'), { y: 6, dur: 0.3, total: 0.3, max: 24 }); }, [page, filtered]);
  const gPill = useSlidePill(group); const rPill = useSlidePill(rf); const hPill = useSlidePill(rot ? hz : -1);

  const chip = (key: string, on: boolean, label: React.ReactNode, sub: string | undefined, onClick: () => void, title?: string, dot?: string) =>
    <button key={key} data-active={on} onClick={onClick} title={title} className={`relative z-[1] flex h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] px-4 text-[13px] font-extrabold transition-colors duration-200 ${on ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}>
      {dot && <span className={`h-2 w-2 rounded-full ${on ? 'ring-1 ring-white/70' : ''}`} style={{ background: dot }} />}{label}
      {sub && <span className={`tabular-nums text-[11px] font-semibold ${on ? 'text-white/75' : 'text-ink-400'}`}>{sub}</span>}</button>;
  const file = (label: string, name: string | undefined, at: string | undefined) => <span title={name ? `${name} · cargado ${at ? when(at) : ''}` : 'Sin cargar'}
    className={`flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-[11.5px] font-semibold ring-1 ${name ? 'bg-white/70 text-brand-700 ring-brand-100' : 'bg-white/70 text-ink-400 ring-ink-200'}`}>
    <span className={`h-1.5 w-1.5 rounded-full ${name ? 'bg-emerald-500' : 'bg-ink-300'}`} />{label}{name && at && <span className="font-semibold text-ink-400">{when(at)}</span>}</span>;

  return (
    <section className="wt-stk mx-auto max-w-[1600px] space-y-3 px-5 pb-8 pt-5">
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
        <div className="wt-stk-acc flex items-center justify-end gap-2">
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

      {/* filtros en dos filas alineadas con la tabla (pedido del usuario, 12 dic 2026: "ordenar los filtros, más pro"):
          rótulo a la izquierda, chips al medio y, a la derecha, la reposición de Central y Limpiar */}
      <div data-anim className="wt-stk-fil grid grid-cols-[100px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 max-xl:grid-cols-[100px_minmax(0,1fr)]">
        <span className={CAP}>Almacén</span>
        <div className="flex"><div ref={gPill as React.RefObject<HTMLDivElement>} className={SEG}>
          <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-[10px] bg-brand-600 shadow-[0_6px_16px_rgba(13,91,131,.28)]" />
          {groups.map(g => chip(g, group === g, <><span className={`transition-colors duration-200 ${group === g ? 'text-white' : 'text-brand-600'}`}>{G_ICON[g]}</span>{groupName(g)}</>, g === 'ALL' ? n0(groupMats.ALL?.m ?? 0) : groupMats[g]?.p, () => { setGroup(g); setStorageCode(''); setUnit(''); },
            g === 'ALL' ? (sitios ? 'Todos tus almacenes\nMateriales distintos de los almacenes que tenés habilitados' : 'Todos los almacenes\nMateriales distintos en la planilla') : `${groupName(g)}\n${n0(groupMats[g]?.m ?? 0)} materiales · ${groupMats[g]?.p} del total`))}
        </div></div>
        {/* siempre montado (oculto sin análisis): así la píldora de Semana/Mes se ubica al cargar la planilla */}
        <div className={`${rot ? 'flex' : 'hidden'} items-center justify-end gap-2 max-xl:col-span-2 max-xl:justify-start`}>
          {conCentral && <><span className={`${CAP} mr-1`}>Reponer Central</span>
            <div ref={hPill as React.RefObject<HTMLDivElement>} className={SEG}>
              <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-[10px] bg-brand-600 shadow-[0_6px_16px_rgba(13,91,131,.28)]" />
              {SUG_HORIZONS.map(h => chip(String(h.id), hz === h.id, h.label, undefined, () => setHz(h.id), `Objetivo ${h.id === 7 ? 'semanal' : 'mensual'}\nCentral cubre ${h.id === 7 ? 'una semana' : 'un mes'} de venta`))}
            </div>
            <button onClick={() => setToCen(v => !v)} aria-pressed={toCen} title={'Para enviar\nMateriales con reposición sugerida a Central'}
              className={`flex h-[46px] items-center gap-2 rounded-[14px] px-[18px] text-[13px] font-extrabold ring-1 transition duration-200 active:scale-[.98] ${toCen ? 'bg-brand-600 text-white ring-brand-600 shadow-[0_6px_16px_rgba(13,91,131,.28)]' : 'bg-white text-ink-600 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)] hover:text-brand-700'}`}>
              <ArrowRight size={16} className={toCen ? 'text-white' : 'text-brand-600'} />Para enviar<span className={`tabular-nums text-[11px] font-semibold ${toCen ? 'text-white/70' : 'text-ink-400'}`}>{n0(toSend)}</span></button></>}
        </div>
        {/* siempre montado (oculto sin análisis): así la píldora se ubica cuando aparece */}
        <span className={`${rotBy.t > 0 ? '' : 'hidden'} ${CAP} leading-tight`}>Rotación{rot?.period && <span className="mt-0.5 block whitespace-nowrap text-[9.5px] font-semibold normal-case tracking-normal text-ink-400" title={`Período de ventas\n${rot.period}`}>{rot.period}</span>}</span>
        <div className={`${rotBy.t > 0 ? 'flex' : 'hidden'} transition-opacity duration-200 ${toCen ? 'pointer-events-none opacity-40' : ''}`}>
          <div ref={rPill as React.RefObject<HTMLDivElement>} className={SEG}>
            <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-[10px] bg-brand-600 shadow-[0_6px_16px_rgba(13,91,131,.28)]" />
            {BAR_ROTS.map(k => chip(k, rf === k, ROT_LABEL[k], pct(rotBy.n[k], rotBy.t), () => setRf(rf === k ? 'ALL' : k), `${ROT_LABEL[k]} · ${n0(rotBy.n[k])} materiales\n${ROT_HINT[k]}`, ROT_COLOR[k]))}
            <span className="mx-1 h-5 w-px bg-ink-200" />
            {chip('QUIEBRE', rf === 'QUIEBRE', ROT_LABEL.QUIEBRE, n0(rotBy.n.QUIEBRE ?? 0), () => setRf(rf === 'QUIEBRE' ? 'ALL' : 'QUIEBRE'), `${ROT_LABEL.QUIEBRE} · ${n0(rotBy.n.QUIEBRE ?? 0)} materiales\n${ROT_HINT.QUIEBRE}`, ROT_COLOR.QUIEBRE)}
          </div>
        </div>
        <div className={`${rotBy.t > 0 ? 'flex' : 'hidden'} justify-end max-xl:col-span-2 max-xl:justify-start`}>
          {anyFilter && <button onClick={clearAll} title={'Limpiar\nVolver a los filtros iniciales'} className="flex h-[46px] items-center gap-1.5 rounded-[14px] px-3 text-[13px] font-bold text-ink-500 transition hover:bg-white hover:text-brand-700"><RotateCcw size={13} />Limpiar</button>}
        </div>
      </div>

      <div data-anim className="overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-ink-200/80">
        <div className="overflow-x-auto">
          <table className="wt-stk-tab w-full min-w-[1320px] text-[12.5px]">
            {/* dos niveles: grupo arriba (Stock · Ventas · Central · Valor) y la columna abajo, con un separador fino entre grupos */}
            <thead className="bg-brand-50 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-brand-700/75">
              <tr className="text-[10.5px] text-brand-800"><th colSpan={3} className="pb-0 pl-5 pt-3" />
                <th colSpan={2} className={`${GRP} border-l border-brand-100`}>Stock</th>
                {rot && <><th colSpan={3} className={`${GRP} border-l border-brand-100`}>Ventas <span className="font-semibold normal-case tracking-normal text-brand-700/60">· promedio {rot.period}</span></th>
                  <th colSpan={2} className={`${GRP} border-l border-brand-100 bg-brand-100/60`}>Central <span className="font-semibold normal-case tracking-normal text-brand-700/60">· objetivo {hz === 7 ? '1 semana' : '1 mes'}</span></th>
                  <th colSpan={2} className={`${GRP} border-l border-brand-100 pr-5`}>Valor</th></>}</tr>
              <tr><th className="pb-3 pl-5 pr-3 pt-1.5">Código</th><th className={SUB}>Descripción</th><th className={SUB}>Almacén</th>
                <th className={`${SUB} border-l border-brand-100 text-right`}>Libre</th><th className={`${SUB} text-right`}>Bloqueado</th>
                {rot && <><th className={`${SUB} border-l border-brand-100`}>Rotación</th><th className={`${SUB} text-right`}>Semana</th><th className={`${SUB} text-right`}>Mes</th>
                  <th className={`${SUB} border-l border-brand-100 bg-brand-100/60 text-right`}>Cobertura</th><th className={`${SUB} bg-brand-100/60 text-right`}>Enviar</th>
                  <th className={`${SUB} border-l border-brand-100 text-right`} title="Libre × precio de venta">Stock</th><th className="pb-3 pl-3 pr-5 pt-1.5 text-right" title="Cobertura mayor a 90 días, a precio de venta">Sobrestock</th></>}</tr>
            </thead>
            <tbody ref={body} className="divide-y divide-ink-100">
              {pageRows.map(r => { const g = groupOf(r.storageCode); const x = rRow.get(`${r.storageCode}|${r.material}`); const val = x?.price != null && (r.free ?? 0) > 0 ? (r.free ?? 0) * x.price : null; const c = cen.get(r.material); const sd = send.get(r.material);
                return <tr key={r.sourceRow} className="transition-colors hover:bg-brand-50/50">
                  <td className="whitespace-nowrap py-2.5 pl-5 pr-3"><span className="text-[12px] font-semibold tabular-nums text-brand-700">{r.material}</span></td>
                  <td className="px-3 py-2.5"><div className="max-w-[300px] truncate font-medium text-ink-700" title={r.description}>{r.description || '—'}</div></td>
                  <td className="whitespace-nowrap px-3 py-2.5"><span className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold ring-1 ${g === 'OTHER' ? 'bg-ink-50 text-ink-600 ring-ink-200' : 'bg-brand-50 text-brand-700 ring-brand-100'}`}>{g === 'OTHER' ? r.storageCode : groupName(g)}</span></td>
                  <td className="whitespace-nowrap border-l border-ink-100 px-3 py-2.5 text-right"><span className="font-semibold tabular-nums text-brand-800">{qty(r.free)}</span> <span className="text-[11px] text-ink-400">{r.unit}</span></td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">{(r.blocked ?? 0) > 0 ? <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[11.5px] font-bold tabular-nums text-red-700 ring-1 ring-red-200">{qty(r.blocked)}</span> : <span className="text-ink-300">—</span>}</td>
                  {rot && <><td className="whitespace-nowrap border-l border-ink-100 px-3 py-2.5"><RotChip rot={x?.rot} /></td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{x?.daily ? <span className="font-semibold text-brand-800">{perDays(x.daily, 7)}</span> : <span className="text-ink-300">—</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{x?.daily ? <span className="font-semibold text-brand-800">{perDays(x.daily, 30)}</span> : <span className="text-ink-300">—</span>}</td>
                    <td className="whitespace-nowrap border-l border-ink-100 bg-brand-50/40 px-3 py-2.5 text-right"><CovBar c={c} after={sd?.after} hz={hz} /></td>
                    <td className="whitespace-nowrap bg-brand-50/40 px-3 py-2.5 text-right">{sd ? <div className="inline-flex flex-col items-end"><span className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-2.5 py-0.5 text-[12px] font-bold tabular-nums text-white shadow-[0_4px_10px_-4px_rgba(13,91,131,.6)]">{qty(sd.qty)}<span className="text-[10.5px] font-semibold text-white/70">{c?.unit ?? r.unit}</span></span><span className="mt-0.5 text-[10.5px] text-ink-400">desde {sd.from.join(' y ')}</span></div> : <span className="text-ink-300">—</span>}</td>
                    <td className="whitespace-nowrap border-l border-ink-100 px-3 py-2.5 text-right tabular-nums" title={val === null && x?.price == null ? 'Sin precio\nNo se vendió en el período' : undefined}>{val === null ? <span className="text-ink-300">—</span> : <span className="font-semibold text-brand-800">{gs(val)}</span>}</td>
                    <td className="whitespace-nowrap py-2.5 pl-3 pr-5 text-right tabular-nums">{x?.excessValue ? <span className="font-semibold text-amber-700">{gs(x.excessValue)}</span> : <span className="text-ink-300">—</span>}</td></>}
                </tr>; })}
              {!pageRows.length && <tr><td colSpan={rot ? 12 : 5} className="px-4 py-14 text-center text-[13px] text-ink-400">{!ready ? 'Buscando la última planilla…' : rows.length ? 'Sin resultados para esos filtros.' : <div className="mx-auto max-w-[440px] py-8">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><FileSpreadsheet size={26} /></span>
                <div className="mt-3 text-[20px] font-light text-brand-800">Todavía no hay planillas cargadas</div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">Elegí <b className="font-semibold text-ink-700">STOCK.XLSX</b>, <b className="font-semibold text-ink-700">Analisis_Stock_Rotacion</b> o los dos juntos. Con eso se completan el mapa, los traslados sugeridos y los reportes.</p>
                <label className={`mt-4 inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-brand-600 px-4 text-[12.5px] font-bold text-white shadow-pill transition hover:bg-brand-700 active:scale-95 ${loading ? 'pointer-events-none opacity-60' : ''}`}>
                  {loading ? <RefreshCw size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}{loading ? 'Leyendo Excel…' : 'Elegir archivos'}
                  <input type="file" multiple accept=".xlsx,.xls,.csv" className="hidden" disabled={loading} onChange={e => { const fs = [...(e.target.files ?? [])]; e.currentTarget.value = ''; if (fs.length) void loadStockFiles(fs); }} />
                </label></div>}</td></tr>}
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
