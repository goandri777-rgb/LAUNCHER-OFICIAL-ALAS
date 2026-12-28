/* "Ver stock" de un almacén del mapa con el stock del ERP (pedido del usuario, 10 dic 2026): Central = almacén SAP
 * LDAL, Luque-Sanber = LDLQ, Fábrica = LDFA (los códigos no se muestran: solo el nombre). Datos de la planilla STOCK tal
 * cual (sin costo; cantidades solo dentro de su unidad de medida). Diseño: cabecera azul ALAS (#0D5B83) con título
 * centrado, indicadores en una franja y los filtros (búsqueda · rotación · estado · unidad · almacén) en una barra.
 * Rotación (10 dic 2026, la carpeta STOCK es la base): con el Excel Analisis_Stock_Rotacion cargado, cada material lleva
 * su chip (Alta · Normal · Baja · Sin ventas · Quiebre), su cobertura en palabras y el estado de SAP ("Status mat.",
 * tabla de códigos del usuario). Los quiebres no están en STOCK (stock 0): se listan desde el análisis.
 * Sin ubicación (pedido del usuario: no se maneja). Al entrar a un depósito se abre sola tras el zoom; X / Esc / clic
 * afuera / Mapa vuelven al mapa general. "Otros almacenes": todos los códigos fuera del mapa, con selector por código. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Boxes, CalendarDays, FileSpreadsheet, Search, X } from 'lucide-react';
import { ERP_SITES, erpCodes, erpLevels, erpRowsOf, erpSummary, levelKey, normalize, sapStatus, useErpStock, type ErpView, type StockRow } from '../data/erpStock';
import { ROT_LABEL, rotIndex, rotSummary, useRotation, type Rot } from '../data/rotation';
import { useTareasAcceso } from '../data/tareas';
import { useStore } from '../data/store';
import { gs, n0 } from '../ui/kit';
import { RotChip, ROT_COLOR } from '../ui/rotation';
import { CovBar } from './StockSourcePage';
import { Select } from '../ui/Select';
import { Count, sheetIn, sheetOut, useSlidePill } from '../ui/motion';
import { pageList, type SheetCtl } from './StockSheet';
import { useSceneCover } from '../scene/sim';
import { eqDays, pct, rotShares, salesOf, useOverview } from '../ui/overview';
import { TareasPanel } from './TareasPanel';

/** Vista del modal del almacén: la primera vez Tareas; después, la última usada (pedido del usuario, 23 dic 2026). */
type Vista = 'tareas' | 'stock';
const VISTA_KEY = 'waretrack-alas:vista-almacen';
const leerVista = (): Vista => { try { return localStorage.getItem(VISTA_KEY) === 'stock' ? 'stock' : 'tareas'; } catch { return 'tareas'; } };

const PER = 25;
const qty = (v: number | null) => (v === null ? '—' : v.toLocaleString('es-PY', { maximumFractionDigits: 3 }));
const SEG_ROTS: Rot[] = ['ALTA', 'NORMAL', 'BAJA', 'SIN VENTAS', 'QUIEBRE'];
/** venta por semana / mes al ritmo del período (mismo criterio que la pestaña Stock) */
const perDays = (daily: number, d: number) => { const v = Math.round(daily * d); return v < 1 ? '< 1' : n0(v); };
/** encabezado en dos niveles, igual que la pestaña Stock */
const GRP = 'px-3 pb-0 pt-3 text-center';
const SUB = 'px-3 pb-3 pt-1.5';

export function ErpStockSheet({ site, name, ctl, onClose, onMap, onLegacy, tareas }: {
  site: ErpView; name: string; ctl: React.MutableRefObject<SheetCtl | null>; onClose: () => void; onMap: () => void;
  /** sin planilla: abrir el stock que ya tiene el sistema (si el almacén lo tiene) */ onLegacy?: () => void;
  /** almacén del Calendario de tareas (p. ej. "Depósito Central") si el usuario puede ver sus tareas; sin él, solo stock */ tareas?: string | null;
}) {
  const almacenes = useTareasAcceso(s => s.almacenes) ?? undefined; const [pref, setPref] = useState<Vista>(leerVista);
  const vista: Vista = tareas ? pref : 'stock';
  const elegir = (v: Vista) => { setPref(v); try { localStorage.setItem(VISTA_KEY, v); } catch { /* sin almacenamiento: queda en esta vez */ } };
  const other = site === 'OTROS'; const code = other ? 'OTROS' : ERP_SITES[site].code;
  const snap = useErpStock(s => s.snap); const ready = useErpStock(s => s.ready); const error = useErpStock(s => s.error);
  const rotSnap = useRotation(s => s.snap); const rotErr = useRotation(s => s.error);
  useEffect(() => useRotation.getState().init(), []);
  const all = useMemo(() => erpRowsOf(snap, site), [snap, site]);
  const codes = useMemo(() => erpCodes(all), [all]);
  const [wc, setWc] = useState(''); // otros almacenes: código elegido ('' = todos)
  const rows = useMemo(() => (wc ? all.filter(r => r.storageCode === wc) : all), [all, wc]);
  const sum = useMemo(() => erpSummary(rows), [rows]); const lv = useMemo(() => erpLevels(rows), [rows]);
  const ri = useMemo(() => (other ? null : rotIndex(rotSnap, code)), [rotSnap, code, other]);
  const rs = useMemo(() => (other ? null : rotSummary(rotSnap, code)), [rotSnap, code, other]);
  const { info: ov } = useOverview(); const allSales = salesOf(ov); const sh = rotShares(rs); const eqd = rs ? eqDays(rs.excessValue, rs.sales, rotSnap?.days ?? 0) : null;

  const [u, setU] = useState('ALL'); const [q, setQ] = useState(''); const [page, setPage] = useState(0);
  /** rotación elegida ('ALL' = todas). Arranca en Alta (pedido del usuario, 11 dic 2026) */ const [rf, setRf] = useState<'ALL' | Rot>(() => (rotSnap && !other ? 'ALTA' : 'ALL')); const rfTouched = useRef(false);
  /** estado: todos, bajo mínimo, sobre máximo, con bloqueo o con entrega a cliente */ const [st, setSt] = useState('ALL');
  useEffect(() => { setU('ALL'); setSt('ALL'); }, [wc]);
  const stOk = (r: StockRow) => st === 'ALL' || (st === 'BAJO' || st === 'SOBRE' ? lv.get(levelKey(r))?.level === st : st === 'BLOQ' ? (r.blocked ?? 0) > 0 : (r.customerDelivery ?? 0) > 0);
  // quiebres: no tienen fila en STOCK (stock 0); se arman desde el análisis
  const breaks = useMemo<StockRow[]>(() => (rotSnap && !other ? rotSnap.rows.filter(r => r.code === code && r.rot === 'QUIEBRE').map((r, i) => ({
    sourceRow: -(i + 1), material: r.material, description: r.description, storageCode: code, center: '', location: '', lot: '', unit: r.unit,
    free: 0, available: 0, blocked: r.blocked, customerDelivery: 0, transit: 0 })) : []), [rotSnap, code, other]);
  const list = useMemo(() => { const t = normalize(q); const src = rf === 'QUIEBRE' ? breaks : rows;
    return src.filter(r => (rf === 'ALL' || rf === 'QUIEBRE' || ri?.get(r.material)?.rot === rf) && (u === 'ALL' || (r.unit || '—') === u) && stOk(r)
      && (!t || normalize(`${r.material} ${r.description} ${r.ean ?? ''} ${r.lot} ${other ? r.storageCode : ''}`).includes(t)))
      .sort((a, b) => a.material.localeCompare(b.material) || a.lot.localeCompare(b.lot)); }, [rows, breaks, u, q, other, st, lv, rf, ri]); // eslint-disable-line react-hooks/exhaustive-deps
  const pages = Math.max(1, Math.ceil(list.length / PER)); const pg = Math.min(page, pages - 1); const view = list.slice(pg * PER, pg * PER + PER);
  useEffect(() => setPage(0), [u, q, snap, wc, st, rf]);
  const states = [{ id: 'ALL', label: 'Todos' }, ...(sum.withMin ? [{ id: 'BAJO', label: 'Bajo mínimo', n: sum.below }, { id: 'SOBRE', label: 'Sobre máximo', n: sum.over }] : []), { id: 'BLOQ', label: 'Con bloqueo', n: sum.blocked }, ...(sum.delivery ? [{ id: 'ENT', label: 'Entrega a cliente', n: sum.delivery }] : [])];
  const rotOpts = rs ? SEG_ROTS.filter(k => k !== 'QUIEBRE' || rs.by.QUIEBRE).map(k => ({ id: k, label: ROT_LABEL[k], dot: ROT_COLOR[k], sep: k === 'QUIEBRE',
    sub: k === 'QUIEBRE' ? n0(rs.by[k]) : pct(rs.by[k], sh?.t ?? 0), tip: `${ROT_LABEL[k]} · ${n0(rs.by[k])} materiales${rf === k ? '\nClic de nuevo para ver todos' : ''}` })) : null;
  const hasRot = !!rotSnap && !other;
  useEffect(() => { if (hasRot && !rfTouched.current) setRf('ALTA'); }, [hasRot]); // el análisis puede llegar después de abrir la tabla
  const unitTotal = u === 'ALL' ? null : sum.units.find(x => x.unit === u);
  const showMinMax = sum.withMin > 0;

  // ── animaciones: mismas que el panel de stock del depósito ──
  const veil = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), body = useRef<HTMLTableSectionElement>(null); const uncover = useSceneCover();
  useEffect(() => {
    const v = veil.current, c = card.current; if (!v || !c) return;
    const self: SheetCtl = { exiting: false, exit: then => {
      if (self.exiting) return; self.exiting = true;
      sheetOut(v, c, () => { uncover(); then(); }); // el mapa vuelve a moverse recién con la tabla afuera
    } };
    ctl.current = self;
    sheetIn(v, c);
    return () => { if (ctl.current === self) ctl.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // filas en cascada con animación CSS (11 dic 2026): con GSAP cada fila forzaba a recalcular estilos (~150 ms trabados al
  // abrir la tabla). La clave del cuerpo cambia con página y filtros, así la cascada se repite; la primera espera a la tarjeta.
  const rowsKey = [u, q, pg, snap?.loadedAt, wc, st, rf, !!rotSnap].join('|'); const firstRows = useRef(true);
  useEffect(() => { firstRows.current = false; }, [rowsKey]);
  const rowBase = firstRows.current ? 220 : 0;
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);

  /** indicador de la franja: rótulo arriba, número grande (los separadores los pone la franja) */
  const kpi = (l: string, v: React.ReactNode, s?: React.ReactNode, tone = 'text-brand-800') => <div className="min-w-[140px] px-5 py-2.5 text-center max-sm:min-w-[116px] max-sm:px-3"><div className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand-700/60">{l}</div><div className={`mt-0.5 text-[24px] font-light leading-tight tabular-nums tracking-tight ${tone}`}>{v}</div>{s && <div className="truncate text-[10.5px] text-ink-400">{s}</div>}</div>;
  const ghost = 'flex h-9 max-sm:h-10 items-center gap-1.5 rounded-[12px] px-3 text-[12.5px] font-bold text-brand-700 bg-white ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)] transition hover:text-brand-800 hover:ring-brand-300 active:scale-95 disabled:opacity-40';
  const cols = 4 + (other ? 1 : 0) + (showMinMax ? 1 : 0) + (hasRot ? 6 : 1);

  return <>
    <div ref={veil} onClick={onClose} className="absolute inset-0 z-30 bg-[radial-gradient(120%_90%_at_50%_45%,rgba(6,47,68,.14),rgba(6,47,68,.42))]" style={{ visibility: 'hidden' }} />
    <div ref={card} role="dialog" aria-modal="true" aria-label={other ? 'Stock de otros almacenes' : `${vista === 'tareas' ? 'Tareas' : 'Stock'} en ${name}`} className="absolute inset-0 z-40 flex flex-col overflow-hidden bg-white" style={{ visibility: 'hidden' }}>
      {/* cabecera blanca con la letra de la marca (pedido del usuario, 10 dic 2026): sin franja azul ni línea del archivo */}
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-ink-100 bg-gradient-to-b from-[#F6F9FC] to-white px-5 py-3.5 max-md:grid-cols-[auto_1fr_auto] max-sm:gap-2 max-sm:px-3 max-sm:py-2.5 [@media(max-height:800px)]:py-2.5">
        <div data-in className="justify-self-start"><button onClick={onMap} title="Volver al mapa" className={`group ${ghost}`}><ArrowLeft size={16} className="transition group-hover:-translate-x-0.5" />Mapa</button></div>
        {tareas ? <div data-in className="flex min-w-0 flex-col items-center gap-2 max-sm:gap-1.5 md:[@media(max-height:800px)]:flex-row md:[@media(max-height:800px)]:gap-5">
          <div className="max-w-full truncate text-[28px] font-light leading-tight tracking-[-0.01em] text-brand-700/85 max-sm:text-[20px] [@media(max-height:800px)]:text-[24px] max-sm:[@media(max-height:800px)]:text-[20px]">{name}</div>
          <VistaToggle v={vista} set={elegir} />
        </div> : <div data-in className="min-w-0 text-center">
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-brand-700/70">Stock{other ? ' · fuera del mapa' : ''}</div>
          <div className="truncate text-[30px] font-light leading-tight tracking-[-0.01em] text-brand-700/85 max-sm:text-[20px]">{name}</div>
          {!snap && <div className="text-[11.5px] text-ink-400">{ready ? 'Sin planilla cargada' : 'Buscando la última planilla…'}</div>}
        </div>}
        <div data-in className="flex items-center gap-2 justify-self-end">
          <button onClick={onClose} aria-label="Cerrar" title="Cerrar (Esc)" className="grid h-9 w-9 max-sm:h-10 max-sm:w-10 place-items-center rounded-[12px] text-ink-500 bg-white ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)] transition hover:text-brand-700 hover:ring-brand-300 active:scale-95"><X size={17} /></button>
        </div>
      </div>
      {vista === 'tareas' && tareas ? <div key="tareas" className="wt-swap flex min-h-0 flex-1 flex-col" style={{ ['--sx' as string]: '-28px' }}><TareasPanel deposito={tareas} conSector={site === 'FAB'} almacenes={almacenes} /></div>
      : <div key="stock" className="wt-swap flex min-h-0 flex-1 flex-col" style={{ ['--sx' as string]: tareas ? '28px' : '0px' }}>
      {(error || rotErr) && <div role="alert" className="mx-6 mt-3 rounded-xl bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-700 ring-1 ring-red-200">{error || rotErr}</div>}

      {!snap || !rows.length ? (
        <div data-in className="grid flex-1 place-items-center px-6 text-center">
          <div className="max-w-[460px]">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><FileSpreadsheet size={26} /></span>
            <div className="mt-3 text-[20px] font-light text-brand-800">{!ready ? 'Buscando la última planilla…' : snap ? (other ? 'La planilla no tiene otros almacenes' : `La planilla no tiene stock de ${name}`) : 'Todavía no hay planilla STOCK cargada'}</div>
            <p className="mt-1 text-[12.5px] text-ink-500">Los Excel de la carpeta STOCK se cargan y actualizan desde la pestaña Stock.</p>
            {ready && <div className="mt-4 flex justify-center gap-2"><button onClick={() => useStore.getState().go('stock')} className="flex h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 text-[12.5px] font-bold text-white shadow-pill transition hover:bg-brand-700 active:scale-95"><FileSpreadsheet size={15} />Ir a Stock</button>{onLegacy && !snap && <button onClick={onLegacy} className="h-10 rounded-xl px-3 text-[12.5px] font-bold text-ink-600 ring-1 ring-ink-200 transition hover:bg-ink-50 active:scale-95">Ver stock del sistema</button>}</div>}
          </div>
        </div>
      ) : <>
        {/* indicadores en una franja centrada (sin costo y con unidades mezcladas: conteos y exceso a precio de venta) */}
        <div data-in className="flex justify-center px-4 pt-4">
          <div className="flex max-w-full divide-x divide-ink-100 overflow-x-auto rounded-2xl bg-white ring-1 ring-ink-200 shadow-[0_6px_18px_-12px_rgba(13,91,131,.35)] [scrollbar-width:none]">
            {other && kpi('Almacenes', wc ? wc : n0(codes.length), wc ? codes.find(c => c.code === wc)?.center : 'fuera del mapa')}
            {kpi('Materiales', <Count v={sum.materials} fmt={n0} />, sum.rows !== sum.materials ? `${n0(sum.rows)} filas (por lote)` : undefined)}
            {rs ? <>
              {/* mismo resumen que el tablero del mapa y de la pestaña Stock */}
              {kpi('Ventas', rs.sales ? gs(rs.sales) : 'Sin ventas', rs.sales ? `${pct(rs.sales, allSales)} de ALAS` : rotSnap?.period ? `del ${rotSnap.period}` : undefined, rs.sales ? 'text-brand-800' : 'text-ink-400')}
              {sh && kpi('Rotan', pct(rs.by.ALTA + rs.by.NORMAL, sh.t), 'alta y normal')}
              {sh && kpi('Sin ventas', pct(rs.by['SIN VENTAS'], sh.t), `${n0(rs.by['SIN VENTAS'])} materiales`)}
              {kpi('Sin stock', n0(rs.by.QUIEBRE), 'vendieron y no tienen stock', rs.by.QUIEBRE ? 'text-red-600' : 'text-brand-800')}
              {rs.excessValue > 0 && kpi('Sobrestock', gs(rs.excessValue), eqd !== null ? `${n0(rs.by.BAJA)} mat. · equivale a ${n0(eqd)} días de venta` : `${n0(rs.by.BAJA)} materiales`, 'text-amber-700')}
            </> : <>
              {sum.withMin > 0 && kpi('Bajo mínimo', n0(sum.below), `de ${n0(sum.withMin)} con mínimo`, sum.below ? 'text-red-600' : 'text-brand-800')}
              {sum.withMin > 0 && kpi('Sobre máximo', n0(sum.over), 'materiales', sum.over ? 'text-amber-600' : 'text-brand-800')}
              {kpi('Con bloqueo', n0(sum.blocked), 'filas', sum.blocked ? 'text-red-600' : 'text-brand-800')}
              {kpi('Entrega a cliente', n0(sum.delivery), 'filas')}
            </>}
          </div>
        </div>
        {/* filtros en una sola barra: búsqueda · rotación (o estado) · estado · unidad · almacén */}
        <div data-in className="flex justify-center px-4 pb-3 pt-3">
          <div className="flex w-[min(1340px,100%)] items-center gap-1 rounded-[14px] p-1 bg-white ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)] max-md:flex-wrap">
            <label className="flex h-9 w-[300px] shrink-0 items-center gap-2 rounded-[10px] bg-brand-50/70 px-3 ring-[1.5px] ring-brand-300 shadow-[0_0_0_3px_rgba(23,114,158,.08)] transition focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500 focus-within:shadow-[0_0_0_4px_rgba(23,114,158,.14)] max-md:w-full">
              <Search size={16} strokeWidth={2.4} className="shrink-0 text-brand-600" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar material, EAN o lote" className="w-full bg-transparent text-[13px] font-medium text-ink-900 outline-none placeholder:font-normal placeholder:text-brand-700/60" />
              {q && <button onClick={() => setQ('')} aria-label="Borrar búsqueda" className="text-ink-400 hover:text-ink-700"><X size={14} /></button>}
            </label>
            {rotOpts ? <Segment key={'r' + rotOpts.length} opts={rotOpts} v={rf} set={v => { rfTouched.current = true; setRf(rf === v ? 'ALL' : v as Rot); }} />
              : <Segment key={wc + states.length} opts={states} v={st} set={setSt} />}
            {rotOpts && <Select label="Estado" placeholder="Estado" value={st} onChange={setSt} width="w-[150px]" align="right"
              options={states.map(x => ({ id: x.id, label: x.id === 'ALL' ? 'Todos los estados' : x.label, n: x.n }))} />}
            <Select label="Unidad de medida" placeholder="Unidad" value={u} onChange={setU} width="w-[130px]" menuWidth="w-[220px]" align="right"
              options={[{ id: 'ALL', label: 'Todas las unidades' }, ...sum.units.map(x => ({ id: x.unit, label: x.unit, n: x.rows }))]} />
            {other && <Select label="Almacén" value={wc} onChange={setWc} width="w-[210px]" menuWidth="w-[300px]" align="right"
              options={[{ id: '', label: `Todos los almacenes`, n: codes.reduce((t, c) => t + c.rows, 0) }, ...codes.map(c => ({ id: c.code, label: c.code, sub: c.center, n: c.rows }))]} />}
          </div>
        </div>
        {/* tabla */}
        <div className="min-h-0 flex-1 overflow-auto border-t border-ink-100">
          <table className="w-full text-[12.5px]">
            {/* mismo formato que la pestaña Stock (pedido del usuario, 12 dic 2026): grupo arriba y columna abajo */}
            <thead className="sticky top-0 z-10 bg-brand-50 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-brand-700/75 shadow-[inset_0_-1px_0_#D4E8F1]">
              <tr className="text-[10.5px] text-brand-800"><th colSpan={other ? 3 : 2} className="pb-0 pl-6 pt-3" />
                <th colSpan={2} className={`${GRP} border-l border-brand-100`}>Stock</th>
                {hasRot ? <><th colSpan={3} className={`${GRP} border-l border-brand-100`}>Ventas <span className="font-semibold normal-case tracking-normal text-brand-700/60">· promedio {rotSnap!.period}</span></th>
                  <th className={`${GRP} border-l border-brand-100 bg-brand-100/60`}>{name} <span className="font-semibold normal-case tracking-normal text-brand-700/60">· objetivo 1 mes</span></th>
                  <th colSpan={2} className={`${GRP} border-l border-brand-100`}>Valor</th></> : <th className={`${GRP} border-l border-brand-100`} />}
                {showMinMax && <th className={`${GRP} border-l border-brand-100 pr-6`}>SAP</th>}</tr>
              <tr><th className="pb-3 pl-6 pr-3 pt-1.5">Código</th><th className={SUB}>Descripción</th>{other && <th className={SUB}>Almacén</th>}
                <th className={`${SUB} border-l border-brand-100 text-right`}>Libre</th><th className={`${SUB} text-right`}>Bloqueado</th>
                {hasRot ? <><th className={`${SUB} border-l border-brand-100`}>Rotación</th><th className={`${SUB} text-right`}>Semana</th><th className={`${SUB} text-right`}>Mes</th>
                  <th className={`${SUB} border-l border-brand-100 bg-brand-100/60 text-right`}>Cobertura</th>
                  <th className={`${SUB} border-l border-brand-100 text-right`} title={'Stock\nLibre × precio de venta'}>Stock</th><th className={`${SUB} text-right`} title={'Sobrestock\nCobertura mayor a 90 días, a precio de venta'}>Sobrestock</th></>
                  : <th className={`${SUB} border-l border-brand-100`}>Estado SAP</th>}
                {showMinMax && <th className={`${SUB} border-l border-brand-100 pr-6 text-right`}>Mín · Máx</th>}</tr>
            </thead>
            <tbody ref={body} key={rowsKey} className="wt-rows divide-y divide-ink-100">
              {view.map((r, i) => { const x = ri?.get(r.material); const sap = sapStatus(r.status);
                return <tr key={r.sourceRow} style={{ animationDelay: `${rowBase + i * 18}ms` }} className="transition-colors hover:bg-brand-50/60">
                  <td className="whitespace-nowrap py-2.5 pl-6 pr-3"><span className="text-[12px] font-semibold tabular-nums text-brand-700" title={[r.ean && `EAN ${r.ean}`, r.lot && `Lote ${r.lot}`].filter(Boolean).join('\n') || undefined}>{r.material}</span></td>
                  <td className="px-3 py-2.5"><div className="max-w-[300px] truncate font-medium text-ink-700" title={r.description}>{r.description || '—'}</div></td>
                  {other && <td className="px-3 py-2.5"><span className="text-[11.5px] font-semibold text-ink-700">{r.storageCode}</span><div className="text-[10.5px] text-ink-400">{r.center || '—'}</div></td>}
                  <td className="whitespace-nowrap border-l border-ink-100 px-3 py-2.5 text-right"><span className="font-semibold tabular-nums text-brand-800">{qty(r.free)}</span> <span className="text-[11px] text-ink-400">{r.unit}</span></td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">{(r.blocked ?? 0) > 0 ? <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[11.5px] font-bold tabular-nums text-red-700 ring-1 ring-red-200">{qty(r.blocked)}</span> : <span className="text-ink-300">—</span>}</td>
                  {hasRot ? <>
                    <td className="whitespace-nowrap border-l border-ink-100 px-3 py-2.5" title={sap ? `Status SAP\n${sap}` : undefined}><RotChip rot={x?.rot} /></td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{x?.daily ? <span className="font-semibold text-brand-800">{perDays(x.daily, 7)}</span> : <span className="text-ink-300">—</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{x?.daily ? <span className="font-semibold text-brand-800">{perDays(x.daily, 30)}</span> : <span className="text-ink-300">—</span>}</td>
                    <td className="whitespace-nowrap border-l border-ink-100 bg-brand-50/40 px-3 py-2.5 text-right"><CovBar c={x} hz={30} /></td>
                    <td className="whitespace-nowrap border-l border-ink-100 px-3 py-2.5 text-right tabular-nums">{x?.price != null && (r.free ?? 0) > 0 ? <span className="font-semibold text-brand-800">{gs((r.free ?? 0) * x.price)}</span> : <span className="text-ink-300">—</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{x?.excessValue ? <span className="font-semibold text-amber-700">{gs(x.excessValue)}</span> : <span className="text-ink-300">—</span>}</td>
                  </> : <td className="border-l border-ink-100 px-3 py-2.5"><span className="text-[12px] text-ink-600">{sap || '—'}</span></td>}
                  {showMinMax && <td className="border-l border-ink-100 px-6 py-2.5 text-right"><Level r={r} l={lv.get(levelKey(r))} /></td>}
                </tr>; })}
              {!view.length && <tr><td colSpan={cols} className="px-6 py-14 text-center text-[13px] text-ink-400">Sin resultados{q && <> para “{q}”</>}.</td></tr>}
            </tbody>
          </table>
        </div>
        {/* pie: resumen y paginación, centrados */}
        <div className="flex flex-col items-center gap-2 border-t border-ink-100 px-6 py-3 text-[12px] text-ink-500">
          <div className="flex items-center gap-1">
            {pageList(pg, pages).map((p, i) => p < 0 ? <span key={'e' + i} className="px-1 text-ink-300">…</span>
              : <button key={p} onClick={() => setPage(p)} className={`grid h-8 min-w-8 place-items-center rounded-lg px-2 text-[12px] font-bold transition active:scale-95 ${p === pg ? 'bg-brand-600 text-white shadow-pill' : 'text-ink-600 hover:bg-brand-50 hover:text-brand-700'}`}>{p + 1}</button>)}
          </div>
          <span>Mostrando <b className="text-ink-800">{list.length ? pg * PER + 1 : 0}–{Math.min(list.length, pg * PER + PER)}</b> de <b className="text-ink-800">{n0(list.length)}</b> {rf === 'QUIEBRE' ? 'materiales sin stock' : 'filas'}{unitTotal && <> · libre utilización en {unitTotal.unit}: <b className="text-ink-800">{qty(unitTotal.free)}</b></>}</span>
        </div>
      </>}
      </div>}
    </div>
  </>;
}

/** [Tareas | Stock] arriba del modal, con la píldora deslizante de los filtros. */
function VistaToggle({ v, set }: { v: Vista; set: (v: Vista) => void }) {
  const ref = useSlidePill(v);
  const opt = (id: Vista, label: string, Icon: typeof Boxes) => <button role="tab" aria-selected={v === id} data-active={v === id} onClick={() => set(id)}
    className={`relative flex h-8 items-center gap-1.5 rounded-[9px] px-3.5 text-[12.5px] font-extrabold transition-colors max-sm:h-9 ${v === id ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}><Icon size={14} />{label}</button>;
  return <div ref={ref as React.RefObject<HTMLDivElement>} role="tablist" aria-label="Ver tareas o stock" className="relative flex items-center gap-0.5 rounded-[12px] bg-white p-1 ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)]">
    <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-[9px] bg-brand-600 shadow-[0_6px_16px_rgba(13,91,131,.28)]" />
    {opt('tareas', 'Tareas', CalendarDays)}{opt('stock', 'Stock', Boxes)}
  </div>;
}

/** Segmento con píldora azul deslizante (se monta cuando hay filas, así la píldora se ubica). */
export function Segment({ opts, v, set }: { opts: { id: string; label: string; n?: number; sub?: string; dot?: string; sep?: boolean; tip?: string }[]; v: string; set: (v: string) => void }) {
  const ref = useSlidePill(v);
  return <div ref={ref as React.RefObject<HTMLDivElement>} className="relative flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-0.5 [scrollbar-width:none] max-md:basis-full">
    <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-[10px] bg-brand-600 shadow-[0_6px_16px_rgba(13,91,131,.28)]" />
    {opts.map(x => { const on = v === x.id;
      return <span key={x.id} className="contents">{x.sep && <span className="mx-1 h-5 w-px shrink-0 bg-ink-200" />}
        <button data-active={on} onClick={() => set(x.id)} title={x.tip} className={`relative flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-3 text-[12.5px] font-extrabold transition-colors ${on ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}>
        {x.dot && <span className={`h-2 w-2 rounded-full ${on ? 'ring-1 ring-white/70' : ''}`} style={{ background: x.dot }} />}{x.label}
        {(x.sub ?? (x.n !== undefined ? n0(x.n) : undefined)) && <span className={`text-[11px] font-semibold tabular-nums ${on ? 'text-white/75' : 'text-ink-400'}`}>{x.sub ?? n0(x.n!)}</span>}</button></span>; })}
  </div>;
}

/** Mínimo y máximo de SAP con el estado del material (color siempre con texto). */
function Level({ r, l }: { r: { minStock?: number | null; maxStock?: number | null }; l?: { level: 'BAJO' | 'SOBRE' | null } }) {
  const mn = r.minStock ?? 0, mx = r.maxStock ?? 0; if (!mn && !mx) return <span className="text-ink-300">—</span>;
  return <span className="inline-flex items-center gap-2"><span className="tabular-nums text-ink-600">{qty(mn)} · {qty(mx)}</span>
    {l?.level === 'BAJO' && <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[10.5px] font-bold text-red-700 ring-1 ring-red-200">Bajo mínimo</span>}
    {l?.level === 'SOBRE' && <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-700 ring-1 ring-amber-200">Sobre máximo</span>}</span>;
}
