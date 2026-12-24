/** Reportes (rehecho 10 dic 2026, pedido del usuario: "quitá Exportar de las tablas y poné un apartado Reportes al lado de
 *  Stock"). Toda la exportación a Excel vive acá. Los datos salen de los Excel cargados en la pestaña Stock (planilla STOCK
 *  y Analisis_Stock_Rotacion), tal cual: no se inventan valores. Sin costo en la planilla: los montos son a precio de venta. */
import { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useStore } from '../data/store';
import { exportXlsx } from '../data/importers';
import { ERP_SITES, erpLevels, erpRowsOf, erpStale, erpSummary, levelKey, sapStatus, useErpStock, type ErpSite, type ErpView, type StockRow } from '../data/erpStock';
import { ROT_LABEL, SUG_HORIZONS, rotSummary, transferSuggestions, useRotation, type RotRow } from '../data/rotation';
import { WORK_STATUS } from '../domain/types';
import { gs, n0, whName } from '../ui/kit';
import { PageHead } from '../ui/Shell';
import { ROUTES_ON } from '../data/store';
import { soloPermitidos, useSitiosPermitidos } from '../data/tareas';
import { useSlidePill } from '../ui/motion';

type View = 'ALL' | ErpView;
const VIEWS: { id: View; label: string }[] = [
  { id: 'ALL', label: 'Todos' }, { id: 'CEN', label: 'Central' }, { id: 'LSB', label: 'Luque-Sanber' }, { id: 'FAB', label: 'Fábrica' }, { id: 'OTROS', label: 'Otros almacenes' },
];
const SITES: ErpSite[] = ['CEN', 'LSB', 'FAB'];
const SITE_NAME: Record<ErpSite, string> = { CEN: 'Central', LSB: 'Luque-Sanber', FAB: 'Fábrica' };
const pctNum = (v: number, t: number) => (t ? +((v / t) * 100).toFixed(1) : 0);
const today = () => new Date().toISOString().slice(0, 10);

interface Report { id: string; title: string; desc: string; count: number; unit: string; need?: string; run: () => void }

export function ReportsPage() {
  const ds = useStore(s => s.ds); const go = useStore(s => s.go);
  // solo los almacenes habilitados del usuario (los mismos del mapa); sin restricción, todo
  const sitios = useSitiosPermitidos(); const SITES_V = sitios ?? SITES;
  const snapAll = useErpStock(s => s.snap); const rotAll = useRotation(s => s.snap);
  const snap = useMemo(() => soloPermitidos(snapAll, sitios, r => r.storageCode), [snapAll, sitios]);
  const rot = useMemo(() => soloPermitidos(rotAll, sitios, r => r.code), [rotAll, sitios]);
  const views = useMemo(() => VIEWS.filter(v => !sitios || v.id === 'ALL' || (v.id !== 'OTROS' && sitios.includes(v.id))), [sitios]);
  useEffect(() => { useErpStock.getState().init(); useRotation.getState().init(); }, []);
  const [view, setView] = useState<View>('ALL');
  const pill = useSlidePill(view);

  const rows = useMemo<StockRow[]>(() => (!snap ? [] : view === 'ALL' ? snap.rows : erpRowsOf(snap, view)), [snap, view]);
  /** filas del análisis del almacén elegido (solo LDAL, LDLQ y LDFA tienen análisis) */
  const rrows = useMemo<RotRow[]>(() => { if (!rot || view === 'OTROS') return [];
    const codes: string[] = view === 'ALL' ? SITES_V.map(s => ERP_SITES[s].code) : [ERP_SITES[view].code]; return rot.rows.filter(r => codes.includes(r.code)); }, [rot, view, SITES_V]);
  const siteOf = (code: string) => SITES.find(s => ERP_SITES[s].code === code);
  const rIdx = useMemo(() => { const m = new Map<string, RotRow>(); for (const r of rrows) m.set(`${r.code}|${r.material}`, r); return m; }, [rrows]);
  const lv = useMemo(() => erpLevels(rows), [rows]);
  const tag = `${(VIEWS.find(v => v.id === view) ?? VIEWS[0]).label.replace(/\s+/g, '_')}_${today()}`;

  const stockRow = (r: StockRow) => { const l = lv.get(levelKey(r)); const x = rIdx.get(`${r.storageCode}|${r.material}`);
    return { Material: r.material, Descripción: r.description, EAN: r.ean ?? '', Almacén: r.storageCode, Centro: r.center, Lote: r.lot, 'Libre utilización': r.free, 'U.M.': r.unit,
      Disponible: r.available, Bloqueado: r.blocked, 'Entrega a cliente': r.customerDelivery, 'En traslado': r.transit, 'Stock mínimo': r.minStock ?? null, 'Stock máximo': r.maxStock ?? null,
      Nivel: l?.level === 'BAJO' ? 'Bajo mínimo' : l?.level === 'SOBRE' ? 'Sobre máximo' : '', 'Estado SAP': sapStatus(r.status),
      ...(rot ? { Rotación: x ? ROT_LABEL[x.rot] : '', 'Venta diaria': x?.daily ?? null, 'Cobertura (días)': x?.coverage ?? null } : {}) }; };
  const rotRow = (r: RotRow) => ({ Material: r.material, Descripción: r.description, Almacén: siteOf(r.code) ? SITE_NAME[siteOf(r.code)!] : r.code, 'U.M.': r.unit, 'Stock disponible': r.stock,
    Bloqueado: r.blocked, 'Ventas netas (u)': r.sold, 'Venta diaria (u)': r.daily, 'Cobertura (días)': r.coverage, Rotación: ROT_LABEL[r.rot], 'Exceso (u)': r.excess,
    'Precio unit. (Gs)': r.price, 'Ventas del período (Gs)': r.price ? r.sold * r.price : null, 'Exceso a precio de venta (Gs)': r.excessValue, 'Demanda perdida (u)': r.lost });

  const blocked = rows.filter(r => (r.blocked ?? 0) > 0);
  const below = rows.filter(r => lv.get(levelKey(r))?.level === 'BAJO'), over = rows.filter(r => lv.get(levelKey(r))?.level === 'SOBRE');
  const by = (k: RotRow['rot']) => rrows.filter(r => r.rot === k);
  const baja = by('BAJA').sort((a, b) => b.excessValue - a.excessValue), sinv = by('SIN VENTAS'), quiebre = by('QUIEBRE').sort((a, b) => b.lost - a.lost);
  const top = rrows.filter(r => r.sold > 0 && r.price).sort((a, b) => b.sold * b.price! - a.sold * a.price!).slice(0, 100);
  const sugOf = (h: number) => { const all = transferSuggestions(rot, h); if (view === 'ALL') return all; if (view === 'OTROS') return []; const c = ERP_SITES[view].code; return all.filter(x => x.from === c || x.to === c); };
  const sugs = useMemo(() => sugOf(30), [rot, view]); // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = (code: string) => (siteOf(code) ? SITE_NAME[siteOf(code)!] : code);
  const sumRows = () => { const sum = SITES_V.map(s => ({ s, e: erpSummary(erpRowsOf(snap, s)), r: rotSummary(rot, ERP_SITES[s].code) }));
    const mt = sum.reduce((a, x) => a + x.e.materials, 0), st = sum.reduce((a, x) => a + (x.r?.sales ?? 0), 0);
    return sum.map(({ s, e, r }) => ({ Almacén: SITE_NAME[s], 'Código SAP': ERP_SITES[s].code, Materiales: e.materials, Filas: e.rows, 'Participación materiales (%)': pctNum(e.materials, mt),
      ...(rot ? { 'Ventas del período (Gs)': r?.sales ?? 0, 'Participación ventas (%)': pctNum(r?.sales ?? 0, st), 'Materiales que vendieron': r?.sellers ?? 0,
        'Rotación alta': r?.by.ALTA ?? 0, 'Rotación normal': r?.by.NORMAL ?? 0, 'Rotación baja': r?.by.BAJA ?? 0, 'Sin ventas': r?.by['SIN VENTAS'] ?? 0, 'Sin stock': r?.by.QUIEBRE ?? 0,
        'Exceso a precio de venta (Gs)': r?.excessValue ?? 0 } : {}), 'Filas con bloqueo': e.blocked })); };
  const E = (id: string | null) => ds.employees.find(e => e.id === id)?.name ?? '';
  const needStock = snap ? undefined : 'Cargá la planilla STOCK en la pestaña Stock';
  const needRot = !rot ? 'Cargá Analisis_Stock_Rotacion en la pestaña Stock' : view === 'OTROS' ? 'Sin análisis de rotación para otros almacenes' : undefined;
  const stale = erpStale(rows);

  const groups: { g: string; items: Report[] }[] = [
    { g: 'Stock', items: [
      { id: 'resumen', title: 'Resumen por almacén', desc: 'Materiales, participación, ventas, rotación, sin stock y exceso de cada almacén', count: snap ? SITES_V.length : 0, unit: SITES_V.length === 1 ? 'almacén' : 'almacenes', need: needStock,
        run: () => exportXlsx(`resumen_almacenes_${today()}.xlsx`, [{ name: 'Resumen', rows: sumRows() }]) },
      { id: 'stock', title: 'Stock completo', desc: 'Todas las filas de la planilla STOCK con estado SAP y rotación', count: rows.length, unit: 'filas', need: needStock,
        run: () => exportXlsx(`stock_${tag}.xlsx`, [{ name: 'Stock', rows: rows.map(stockRow) }]) },
      { id: 'bloq', title: 'Stock bloqueado', desc: 'Filas con cantidad bloqueada', count: blocked.length, unit: 'filas', need: needStock,
        run: () => exportXlsx(`bloqueado_${tag}.xlsx`, [{ name: 'Bloqueado', rows: blocked.map(stockRow) }]) },
      { id: 'minmax', title: 'Mínimos y máximos', desc: 'Materiales bajo el mínimo y sobre el máximo de SAP', count: below.length + over.length, unit: 'filas', need: needStock ?? (stale ? 'Volvé a cargar STOCK.XLSX en la pestaña Stock' : undefined),
        run: () => exportXlsx(`minimos_maximos_${tag}.xlsx`, [{ name: 'Bajo mínimo', rows: below.map(stockRow) }, { name: 'Sobre máximo', rows: over.map(stockRow) }]) },
    ] },
    { g: 'Rotación y ventas', items: [
      { id: 'baja', title: 'Sobrestock', desc: 'Rotación baja (cubre más de 90 días), de mayor a menor exceso a precio de venta', count: baja.length, unit: 'materiales', need: needRot,
        run: () => exportXlsx(`sobrestock_${tag}.xlsx`, [{ name: 'Sobrestock', rows: baja.map(rotRow) }]) },
      { id: 'sinv', title: 'Sin ventas en el período', desc: `Con stock y sin ventas${rot?.period ? ` del ${rot.period}` : ''}`, count: sinv.length, unit: 'materiales', need: needRot,
        run: () => exportXlsx(`sin_ventas_${tag}.xlsx`, [{ name: 'Sin ventas', rows: sinv.map(rotRow) }]) },
      { id: 'quiebre', title: 'Sin stock', desc: 'Vendieron y no tienen stock disponible, con demanda perdida', count: quiebre.length, unit: 'materiales', need: needRot,
        run: () => exportXlsx(`sin_stock_${tag}.xlsx`, [{ name: 'Sin stock', rows: quiebre.map(rotRow) }]) },
      { id: 'sug', title: 'Traslados sugeridos', desc: `De donde no vendió o sobra hacia donde vende, para cubrir una semana y un mes de venta`, count: sugs.length, unit: 'traslados', need: needRot,
        run: () => exportXlsx(`traslados_sugeridos_${tag}.xlsx`, SUG_HORIZONS.map(H => ({ name: `Para ${H.label.toLowerCase()} (${H.id} días)`, rows: sugOf(H.id).map(x => ({ Material: x.material, Descripción: x.description, Desde: nameOf(x.from), 'Rotación en origen': ROT_LABEL[x.fromRot], Hacia: nameOf(x.to), 'Rotación en destino': ROT_LABEL[x.toRot], 'Cobertura destino (días)': x.toCoverage, Cantidad: x.qty, 'U.M.': x.unit, 'Cubre con el traslado (días)': Math.floor(x.after), 'Valor a precio de venta (Gs)': x.value })) }))) },
      { id: 'top', title: 'Más vendidos', desc: 'Los 100 materiales con más ventas del período a precio de venta', count: top.length, unit: 'materiales', need: needRot,
        run: () => exportXlsx(`mas_vendidos_${tag}.xlsx`, [{ name: 'Más vendidos', rows: top.map(rotRow) }]) },
    ] },
    // Trabajos (órdenes de demostración guardadas en el navegador): solo con su sección visible
    ...(!ROUTES_ON.includes('trabajos') ? [] : [{ g: 'Operativo', items: [
      { id: 'trabajos', title: 'Trabajos', desc: 'Trabajos por depósito y estado, con responsables', count: ds.works.length, unit: 'trabajos',
        run: () => exportXlsx(`trabajos_${today()}.xlsx`, [{ name: 'Trabajos', rows: ds.works.map(w => ({ Número: w.number, Fecha: w.date, Depósito: whName(w.warehouseId), Categoría: w.category, Descripción: w.description, Prioridad: w.priority, Estado: WORK_STATUS[w.status], Responsable: E(w.responsibleId), Personal: w.assignedIds.map(E).join(', '), Inicio: w.start ?? '', Fin: w.end ?? '' })) }]) },
    ] }]),
  ];

  return (
    <section className="mx-auto max-w-[1600px] space-y-4 px-5 pb-10 pt-5">
      <PageHead title="Reportes" sub={<>Descargas en Excel con los datos cargados en la pestaña <button onClick={() => go('stock')} className="font-bold text-brand-700 hover:underline">Stock</button>{snap ? <> · {snap.fileName}{rot ? ` + ${rot.fileName}` : ''}</> : null}</>} />
      <div ref={pill as React.RefObject<HTMLDivElement>} className="relative inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[14px] p-1 bg-white ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)] [scrollbar-width:none]">
        <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-[10px] bg-brand-600 shadow-[0_6px_16px_rgba(13,91,131,.28)]" />
        {views.map(v => <button key={v.id} data-active={view === v.id} onClick={() => setView(v.id)}
          className={`relative h-9 shrink-0 rounded-[10px] px-3.5 text-[12.5px] font-bold transition-colors ${view === v.id ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}>{v.label}</button>)}
      </div>
      <div className="grid grid-cols-3 gap-4 max-xl:grid-cols-2 max-md:grid-cols-1">
        {groups.map(g => <div key={g.g} className="rounded-2xl bg-white p-4 ring-1 ring-ink-200/80">
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-brand-700/70">{g.g}</div>
          <div className="divide-y divide-ink-100">{g.items.map(r => { const off = !!r.need || !r.count;
            return <div key={r.id} className="flex items-center gap-3 py-3">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${off ? 'bg-ink-100 text-ink-400' : 'bg-gradient-to-b from-brand-500 to-brand-600 text-white'}`}><FileSpreadsheet size={16} /></span>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-brand-800">{r.title}</div>
                <div className="text-[11.5px] text-ink-500">{r.need ?? r.desc}</div>
              </div>
              <div className="shrink-0 text-right">
                <button onClick={r.run} disabled={off} title={off ? r.need ?? 'Sin filas para exportar' : `Descargar ${r.title} en Excel`}
                  className="flex h-9 items-center gap-1.5 rounded-xl bg-brand-600 px-3 text-[12px] font-bold text-white shadow-pill transition hover:bg-brand-700 active:scale-95 disabled:bg-ink-200 disabled:text-ink-400 disabled:shadow-none"><Download size={14} />Excel</button>
                {!r.need && <div className="mt-1 text-[10.5px] tabular-nums text-ink-400">{n0(r.count)} {r.unit}</div>}
              </div>
            </div>; })}</div>
        </div>)}
      </div>
      {rot && view !== 'OTROS' && <p className="text-[11.5px] text-ink-400">Montos a precio de venta (la planilla no trae costo). Ventas del {rot.period || 'período'}{rot.days ? ` (${rot.days} días)` : ''}: "Sin ventas" no significa obsoleto. Total ventas de la selección: {gs(rrows.reduce((a, r) => a + (r.price ? r.sold * r.price : 0), 0))}.</p>}
    </section>
  );
}
