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
import { ArrowLeft, Download, FileSpreadsheet, Search, X } from 'lucide-react';
import { ERP_SITES, erpCodes, erpLevels, erpRowsOf, erpStale, erpSummary, levelKey, normalize, sapStatus, useErpStock, type ErpView, type StockRow } from '../data/erpStock';
import { ROT_LABEL, coverageWords, loadStockFiles, rotIndex, rotSummary, useRotation, type Rot } from '../data/rotation';
import { exportXlsx } from '../data/importers';
import { gs, n0 } from '../ui/kit';
import { RotChip } from '../ui/rotation';
import { CLEAR, Count, EASE, gsap, reduced, useSlidePill } from '../ui/motion';
import { pageList, type SheetCtl } from './StockSheet';

const PER = 25;
const qty = (v: number | null) => (v === null ? '—' : v.toLocaleString('es-PY', { maximumFractionDigits: 3 }));
const dt = (s: string) => { const d = new Date(s); return Number.isNaN(+d) ? '' : d.toLocaleString('es-PY', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const SEG_ROTS: Rot[] = ['ALTA', 'NORMAL', 'BAJA', 'SIN VENTAS', 'QUIEBRE'];

export function ErpStockSheet({ site, name, ctl, onClose, onMap, onLegacy }: {
  site: ErpView; name: string; ctl: React.MutableRefObject<SheetCtl | null>; onClose: () => void; onMap: () => void;
  /** sin planilla: abrir el stock que ya tiene el sistema (si el almacén lo tiene) */ onLegacy?: () => void;
}) {
  const other = site === 'OTROS'; const code = other ? 'OTROS' : ERP_SITES[site].code;
  const snap = useErpStock(s => s.snap); const ready = useErpStock(s => s.ready); const loading = useErpStock(s => s.loading); const error = useErpStock(s => s.error);
  const rotSnap = useRotation(s => s.snap); const rotErr = useRotation(s => s.error);
  useEffect(() => useRotation.getState().init(), []);
  const all = useMemo(() => erpRowsOf(snap, site), [snap, site]);
  const codes = useMemo(() => erpCodes(all), [all]);
  const [wc, setWc] = useState(''); // otros almacenes: código elegido ('' = todos)
  const rows = useMemo(() => (wc ? all.filter(r => r.storageCode === wc) : all), [all, wc]);
  const sum = useMemo(() => erpSummary(rows), [rows]); const lv = useMemo(() => erpLevels(rows), [rows]); const stale = erpStale(rows);
  const ri = useMemo(() => (other ? null : rotIndex(rotSnap, code)), [rotSnap, code, other]);
  const rs = useMemo(() => (other ? null : rotSummary(rotSnap, code)), [rotSnap, code, other]);

  const [u, setU] = useState('ALL'); const [q, setQ] = useState(''); const [page, setPage] = useState(0);
  /** rotación elegida ('ALL' = todas) */ const [rf, setRf] = useState<'ALL' | Rot>('ALL');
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
  const rotOpts = rs ? [{ id: 'ALL', label: 'Todos' }, ...SEG_ROTS.filter(k => k !== 'QUIEBRE' || rs.by.QUIEBRE).map(k => ({ id: k, label: ROT_LABEL[k], n: rs.by[k] }))] : null;
  const unitTotal = u === 'ALL' ? null : sum.units.find(x => x.unit === u);
  const showMinMax = sum.withMin > 0;

  // ── animaciones: mismas que el panel de stock del depósito ──
  const veil = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), body = useRef<HTMLTableSectionElement>(null);
  useEffect(() => {
    const v = veil.current, c = card.current; if (!v || !c) return;
    const self: SheetCtl = { exiting: false, exit: then => {
      if (self.exiting) return; self.exiting = true;
      if (reduced()) { then(); return; }
      gsap.to(c, { y: 22, scale: 0.94, autoAlpha: 0, filter: 'blur(6px)', duration: 0.26, ease: 'power2.in', overwrite: true });
      gsap.to(v, { autoAlpha: 0, duration: 0.75, ease: EASE.soft, overwrite: true, onComplete: then });
    } };
    ctl.current = self;
    if (!reduced()) {
      gsap.fromTo(v, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.55, ease: EASE.soft });
      gsap.fromTo(c, { y: 46, scale: 0.93, autoAlpha: 0, transformOrigin: '50% 30%' }, { y: 0, scale: 1, autoAlpha: 1, duration: 0.7, ease: 'expo.out', clearProps: CLEAR });
      gsap.fromTo(c.querySelectorAll('[data-in]'), { y: 14, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.5, ease: EASE.out, stagger: 0.05, delay: 0.12, clearProps: CLEAR });
    } else gsap.set([v, c], { autoAlpha: 1 });
    return () => { if (ctl.current === self) ctl.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const b = body.current; if (!b || reduced()) return; const tr = b.querySelectorAll('tr');
    gsap.set(tr, { autoAlpha: 0, y: 8 }); gsap.to(tr, { autoAlpha: 1, y: 0, duration: 0.36, ease: EASE.out, stagger: { amount: 0.45 }, delay: ctl.current && !ctl.current.exiting ? 0 : 0.25, clearProps: CLEAR });
  }, [u, q, pg, snap, wc, st, rf, rotSnap]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);

  const exp = () => exportXlsx(`stock_${wc || code}_${new Date().toISOString().slice(0, 10)}.xlsx`, [{ name: code, rows: list.map(r => { const l = lv.get(levelKey(r)); const x = ri?.get(r.material);
    return { Material: r.material, Descripción: r.description, EAN: r.ean ?? '', Almacén: r.storageCode, Centro: r.center, Lote: r.lot, 'Libre utilización': r.free, 'U.M.': r.unit, Disponible: r.available, Bloqueado: r.blocked, 'Entrega a cliente': r.customerDelivery,
      'Stock mínimo': r.minStock ?? null, 'Stock máximo': r.maxStock ?? null, Estado: l?.level === 'BAJO' ? 'Bajo mínimo' : l?.level === 'SOBRE' ? 'Sobre máximo' : '', 'Estado SAP': sapStatus(r.status),
      ...(ri ? { Rotación: x ? ROT_LABEL[x.rot] : '', 'Venta diaria': x?.daily ?? null, 'Cobertura (días)': x?.coverage ?? null, 'Exceso (u)': x?.excess ?? null, 'Exceso a precio de venta (Gs)': x?.excessValue ?? null } : {}) }; }) }]);
  /** indicador de la franja: rótulo arriba, número grande (los separadores los pone la franja) */
  const kpi = (l: string, v: React.ReactNode, s?: React.ReactNode, tone = 'text-ink-900') => <div className="min-w-[140px] px-5 py-2.5 text-center max-sm:min-w-[116px] max-sm:px-3"><div className="text-[10px] font-bold uppercase tracking-[0.11em] text-ink-400">{l}</div><div className={`mt-1 text-[19px] font-extrabold leading-tight tabular-nums tracking-tight ${tone}`}>{v}</div>{s && <div className="truncate text-[10.5px] text-ink-400">{s}</div>}</div>;
  const ghost = 'flex h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-[12.5px] font-bold text-white ring-1 ring-white/20 transition hover:bg-white/20 active:scale-95 disabled:opacity-40';
  const upload = (label: string, primary: boolean, onBlue = false) => <label title="Elegí STOCK.XLSX, Analisis_Stock_Rotacion o los dos" className={`${onBlue ? ghost : `flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-[12.5px] font-bold transition active:scale-95 ${primary ? 'bg-brand-600 text-white shadow-pill hover:bg-brand-700' : 'text-ink-700 ring-1 ring-ink-200 hover:bg-ink-50'}`} cursor-pointer ${loading ? 'pointer-events-none opacity-60' : ''}`}>
    <FileSpreadsheet size={15} />{loading ? 'Leyendo Excel…' : label}
    <input type="file" multiple accept=".xlsx,.xls,.csv" className="hidden" disabled={loading} onChange={e => { const fs = [...(e.target.files ?? [])]; e.currentTarget.value = ''; if (fs.length) void loadStockFiles(fs); }} /></label>;
  const sel = 'h-9 max-w-[150px] shrink-0 rounded-xl bg-white px-3 text-[12.5px] font-bold text-brand-700 ring-1 ring-brand-100 focus:outline-none focus:ring-2 focus:ring-brand-400';
  const cols = 6 + (other ? 1 : 0) + (showMinMax ? 1 : 0) + (ri ? 1 : 0);

  return <>
    <div ref={veil} onClick={onClose} className="absolute inset-0 z-30 bg-[radial-gradient(120%_90%_at_50%_45%,rgba(6,47,68,.14),rgba(6,47,68,.42))]" style={{ visibility: 'hidden' }} />
    <div ref={card} role="dialog" aria-modal="true" aria-label={other ? 'Stock de otros almacenes' : `Stock en ${name}`} className="absolute left-1/2 top-[150px] bottom-5 z-40 flex w-[min(1180px,calc(100%-40px))] -translate-x-1/2 flex-col overflow-hidden rounded-[22px] bg-white shadow-[0_40px_90px_-30px_rgba(6,47,68,.55)] ring-1 ring-ink-200 max-sm:w-[calc(100%-16px)] max-sm:top-[146px] max-sm:bottom-2" style={{ visibility: 'hidden' }}>
      {/* cabecera azul: título centrado, acciones a los costados */}
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3 bg-gradient-to-b from-brand-600 to-brand-700 px-5 py-4 text-white max-md:grid-cols-[auto_1fr_auto]">
        <div data-in className="justify-self-start"><button onClick={onMap} title="Volver al mapa" className={`group ${ghost}`}><ArrowLeft size={16} className="transition group-hover:-translate-x-0.5" />Mapa</button></div>
        <div data-in className="min-w-0 text-center">
          <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/60">Stock{other ? ' · almacenes fuera del mapa' : ''}</div>
          <div className="truncate text-[22px] font-extrabold leading-tight tracking-tight max-sm:text-[18px]">{name}</div>
          <div className="truncate text-[11.5px] text-white/65">{snap ? <>{snap.fileName} · {dt(snap.loadedAt)}{rs && rotSnap ? <> · rotación con ventas del {rotSnap.period || 'período'}</> : null}</> : ready ? 'Sin planilla cargada' : 'Buscando la última planilla…'}</div>
        </div>
        <div data-in className="flex items-center gap-2 justify-self-end">
          {snap && <span className="max-md:hidden">{upload('Actualizar', false, true)}</span>}
          <button onClick={exp} disabled={!list.length} className={`${ghost} max-md:hidden`}><Download size={15} />Exportar</button>
          <button onClick={onClose} aria-label="Cerrar" title="Cerrar (Esc)" className="grid h-9 w-9 place-items-center rounded-xl bg-white/10 text-white ring-1 ring-white/20 transition hover:bg-white/20 active:scale-95"><X size={17} /></button>
        </div>
      </div>
      {(error || rotErr) && <div role="alert" className="mx-6 mt-3 rounded-xl bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-700 ring-1 ring-red-200">{error || rotErr}</div>}

      {!snap || !rows.length ? (
        <div data-in className="grid flex-1 place-items-center px-6 text-center">
          <div className="max-w-[460px]">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><FileSpreadsheet size={26} /></span>
            <div className="mt-3 text-[16px] font-extrabold text-ink-900">{!ready ? 'Buscando la última planilla…' : snap ? (other ? 'La planilla no tiene otros almacenes' : `La planilla no tiene stock de ${name}`) : 'Todavía no hay planilla STOCK cargada'}</div>
            <p className="mt-1 text-[12.5px] text-ink-500">Cargá los Excel de la carpeta STOCK (STOCK.XLSX y Analisis_Stock_Rotacion; podés elegir los dos juntos). Quedan guardados en este navegador.</p>
            {ready && <div className="mt-4 flex justify-center gap-2">{upload(snap ? 'Cargar otra planilla' : 'Cargar carpeta STOCK', true)}{onLegacy && !snap && <button onClick={onLegacy} className="h-10 rounded-xl px-3 text-[12.5px] font-bold text-ink-600 ring-1 ring-ink-200 transition hover:bg-ink-50 active:scale-95">Ver stock del sistema</button>}</div>}
          </div>
        </div>
      ) : <>
        {/* indicadores en una franja centrada (sin costo y con unidades mezcladas: conteos y exceso a precio de venta) */}
        <div data-in className="flex justify-center px-4 pt-4">
          <div className="flex max-w-full divide-x divide-ink-100 overflow-x-auto rounded-2xl bg-white ring-1 ring-ink-200 shadow-[0_6px_18px_-12px_rgba(13,91,131,.35)] [scrollbar-width:none]">
            {other && kpi('Almacenes', wc ? wc : n0(codes.length), wc ? codes.find(c => c.code === wc)?.center : 'fuera del mapa')}
            {kpi('Materiales', <Count v={sum.materials} fmt={n0} />, sum.rows !== sum.materials ? `${n0(sum.rows)} filas (por lote)` : undefined)}
            {rs ? <>
              {kpi('Rotación baja', n0(rs.by.BAJA), 'cubren más de 90 días')}
              {kpi('Sin ventas', n0(rs.by['SIN VENTAS']), rotSnap?.period ? `del ${rotSnap.period}` : 'en el período')}
              {kpi('Quiebres', n0(rs.by.QUIEBRE), 'vendieron sin stock', rs.by.QUIEBRE ? 'text-red-600' : 'text-ink-900')}
              {rs.excessValue > 0 && kpi('Exceso a precio de venta', gs(rs.excessValue), 'rotación baja')}
            </> : <>
              {sum.withMin > 0 && kpi('Bajo mínimo', n0(sum.below), `de ${n0(sum.withMin)} con mínimo`, sum.below ? 'text-red-600' : 'text-ink-900')}
              {sum.withMin > 0 && kpi('Sobre máximo', n0(sum.over), 'materiales', sum.over ? 'text-amber-600' : 'text-ink-900')}
              {kpi('Con bloqueo', n0(sum.blocked), 'filas', sum.blocked ? 'text-red-600' : 'text-ink-900')}
              {kpi('Entrega a cliente', n0(sum.delivery), 'filas')}
            </>}
          </div>
        </div>
        {/* filtros en una sola barra: búsqueda · rotación (o estado) · estado · unidad · almacén */}
        <div data-in className="flex justify-center px-4 pb-3 pt-3">
          <div className="flex w-[min(1120px,100%)] items-center gap-1 rounded-2xl bg-brand-50/70 p-1 ring-1 ring-brand-100 max-md:flex-wrap">
            <label className="flex h-9 w-[210px] shrink-0 items-center gap-2 rounded-xl bg-white px-3 ring-1 ring-brand-100 focus-within:ring-2 focus-within:ring-brand-400 max-md:w-full">
              <Search size={15} className="text-brand-500" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar material, EAN o lote" className="w-full bg-transparent text-[12.5px] text-ink-900 outline-none placeholder:text-ink-400" />
              {q && <button onClick={() => setQ('')} aria-label="Borrar búsqueda" className="text-ink-400 hover:text-ink-700"><X size={14} /></button>}
            </label>
            {rotOpts ? <Segment key={'r' + rotOpts.length} opts={rotOpts} v={rf} set={v => setRf(v as 'ALL' | Rot)} />
              : <Segment key={wc + states.length} opts={states} v={st} set={setSt} />}
            {rotOpts && <select value={st} onChange={e => setSt(e.target.value)} aria-label="Estado" className={sel}>
              {states.map(x => <option key={x.id} value={x.id}>{x.id === 'ALL' ? 'Estado' : `${x.label} · ${n0(x.n ?? 0)}`}</option>)}
            </select>}
            <select value={u} onChange={e => setU(e.target.value)} aria-label="Unidad de medida" className={sel}>
              <option value="ALL">Unidad</option>
              {sum.units.map(x => <option key={x.unit} value={x.unit}>{x.unit} · {n0(x.rows)} filas</option>)}
            </select>
            {other && <select value={wc} onChange={e => setWc(e.target.value)} aria-label="Almacén" className={sel + ' !max-w-[240px]'}>
              <option value="">Todos los almacenes ({n0(codes.length)})</option>
              {codes.map(c => <option key={c.code} value={c.code}>{c.code}{c.center ? ` · ${c.center}` : ''} · {n0(c.rows)} filas</option>)}
            </select>}
          </div>
        </div>
        {/* tabla */}
        <div className="min-h-0 flex-1 overflow-auto border-t border-ink-100">
          <table className="w-full text-[12.5px]">
            <thead className="sticky top-0 z-10 bg-white text-left text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400 shadow-[inset_0_-1px_0_#E2E8F0]">
              <tr><th className="px-6 py-3">Material</th>{other && <th className="px-3 py-3">Almacén</th>}<th className="px-3 py-3">Lote</th><th className="px-3 py-3 text-right">Libre utilización</th><th className="px-3 py-3 text-right">Disponible</th><th className="px-3 py-3 text-right">Bloqueado</th>
                <th className="px-3 py-3">{ri ? 'Rotación' : 'Estado SAP'}</th>{ri && <th className="px-3 py-3 text-right">Cobertura</th>}{showMinMax && <th className="px-6 py-3 text-right">Mín · Máx</th>}</tr>
            </thead>
            <tbody ref={body} className="divide-y divide-ink-100">
              {view.map(r => { const x = ri?.get(r.material); const sap = sapStatus(r.status);
                return <tr key={r.sourceRow} className="transition-colors hover:bg-brand-50/60">
                  <td className="px-6 py-2.5"><div className="max-w-[360px] truncate font-bold text-ink-900" title={r.description}>{r.description || '—'}</div><div className="font-mono text-[10.5px] text-ink-400">{r.material}{r.ean ? <span className="ml-2 text-ink-300">EAN {r.ean}</span> : null}</div></td>
                  {other && <td className="px-3 py-2.5"><b className="font-mono text-[11.5px] text-ink-800">{r.storageCode}</b><div className="text-[10.5px] text-ink-400">{r.center || '—'}</div></td>}
                  <td className="px-3 py-2.5 text-[11.5px] text-ink-500">{r.lot || '—'}</td>
                  <td className="px-3 py-2.5 text-right"><b className="tabular-nums text-ink-900">{qty(r.free)}</b> <span className="text-[11px] text-ink-400">{r.unit}</span></td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-ink-700">{qty(r.available)}</td>
                  <td className={`px-3 py-2.5 text-right tabular-nums ${(r.blocked ?? 0) > 0 ? 'font-bold text-red-600' : 'text-ink-300'}`}>{qty(r.blocked)}</td>
                  <td className="px-3 py-2.5">{ri ? <><RotChip rot={x?.rot} />{sap && <div className="mt-0.5 whitespace-nowrap text-[10.5px] text-ink-400" title="Status del material en SAP">SAP · {sap}</div>}</> : <span className="text-[12px] text-ink-600">{sap || '—'}</span>}</td>
                  {ri && <td className="px-3 py-2.5 text-right text-[12px] text-ink-600" title={x?.coverage != null ? `${n0(x.coverage)} días al ritmo de ${qty(x.daily)} ${r.unit || 'u.'} por día` : undefined}>{x?.rot === 'QUIEBRE' ? <span className="font-semibold text-red-600">Sin stock</span> : coverageWords(x?.coverage ?? null)}</td>}
                  {showMinMax && <td className="px-6 py-2.5 text-right"><Level r={r} l={lv.get(levelKey(r))} /></td>}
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
          <span>Mostrando <b className="text-ink-800">{list.length ? pg * PER + 1 : 0}–{Math.min(list.length, pg * PER + PER)}</b> de <b className="text-ink-800">{n0(list.length)}</b> {rf === 'QUIEBRE' ? 'materiales en quiebre' : 'filas'}{unitTotal && <> · libre utilización en {unitTotal.unit}: <b className="text-ink-800">{qty(unitTotal.free)}</b></>}
            {!other && !rotSnap && <> · <b className="text-brand-700">cargá Analisis_Stock_Rotacion para ver la rotación</b></>}{stale && <> · <b className="text-amber-700">volvé a cargar el Excel para ver mínimos y máximos</b></>}</span>
        </div>
      </>}
    </div>
  </>;
}

/** Segmento con píldora azul deslizante (se monta cuando hay filas, así la píldora se ubica). */
function Segment({ opts, v, set }: { opts: { id: string; label: string; n?: number }[]; v: string; set: (v: string) => void }) {
  const ref = useSlidePill(v);
  return <div ref={ref as React.RefObject<HTMLDivElement>} className="relative flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-0.5 [scrollbar-width:none] max-md:basis-full">
    <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-xl bg-brand-600 shadow-pill" />
    {opts.map(x => { const on = v === x.id;
      return <button key={x.id} data-active={on} onClick={() => set(x.id)} className={`relative flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-[12px] font-bold transition-colors ${on ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}>
        {x.label}{x.n !== undefined && <span className={`tabular-nums ${on ? 'text-white/70' : 'text-ink-400'}`}>{n0(x.n)}</span>}</button>; })}
  </div>;
}

/** Mínimo y máximo de SAP con el estado del material (color siempre con texto). */
function Level({ r, l }: { r: { minStock?: number | null; maxStock?: number | null }; l?: { level: 'BAJO' | 'SOBRE' | null } }) {
  const mn = r.minStock ?? 0, mx = r.maxStock ?? 0; if (!mn && !mx) return <span className="text-ink-300">—</span>;
  return <span className="inline-flex items-center gap-2"><span className="tabular-nums text-ink-600">{qty(mn)} · {qty(mx)}</span>
    {l?.level === 'BAJO' && <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[10.5px] font-bold text-red-700 ring-1 ring-red-200">Bajo mínimo</span>}
    {l?.level === 'SOBRE' && <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-700 ring-1 ring-amber-200">Sobre máximo</span>}</span>;
}
