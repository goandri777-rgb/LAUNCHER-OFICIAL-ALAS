import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts';
import { Upload, Download, Receipt, Percent, Undo2, Wallet, TrendingUp, CalendarDays } from 'lucide-react';
import { useStore, useUser, usePeriod } from '../data/store';
import { useOverview } from '../data/hooks';
import { overview, salesSeries, addDays, matchProduct, can, firstSaleDate } from '../domain/calc';
import { exportXlsx } from '../data/importers';
import { Btn, Card, Kpi, Table, gs, gsShort, n0, n1, td, tdr, whName, fdate, Empty } from '../ui/kit';
import { FilterBar, PageHead } from '../ui/Shell';
import { ImportWizard } from './ImportWizard';
import { NoData, WH_COLOR, axis } from './ControlCenter';

const tip = { contentStyle: { borderRadius: 12, border: '1px solid #E2E8F0', fontSize: 12 } };

export function SalesPage() {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const scope = useStore(s => s.scope); const u = useUser();
  const categoryId = useStore(s => s.categoryId), query = useStore(s => s.query);
  const period = usePeriod(); const ov = useOverview(); const [imp, setImp] = useState(false);
  const prevP = { from: addDays(period.from, -period.days), to: addDays(period.from, -1), days: period.days };
  const prev = useMemo(() => overview(ds, { scope, categoryId, query, period: prevP }), [ds, scope, categoryId, query, period]); // eslint-disable-line
  const ids = useMemo(() => new Set(ds.products.filter(p => matchProduct(p, { categoryId, query })).map(p => p.id)), [ds.products, categoryId, query]);
  const bucket = period.days > 92 ? 'mes' : 'dia';
  const series = useMemo(() => salesSeries(ds, scope, period, ids, bucket).map(x => ({ ...x, k: bucket === 'mes' ? x.k.slice(5) + '/' + x.k.slice(2, 4) : x.k.slice(8) + '/' + x.k.slice(5, 7) })), [ds, scope, period, ids, bucket]);
  const byCat = useMemo(() => { const m = new Map<string, number>(); for (const a of ov.analyses) { const c = ds.categories.find(x => x.id === ds.products.find(p => p.id === a.productId)?.categoryId)?.name ?? 'Sin categoría'; m.set(c, (m.get(c) ?? 0) + a.sales.net); } return [...m].map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v); }, [ov, ds]);
  const cen = useOverview('CEN'), lsb = useOverview('LSB'), all = useOverview('ALL');
  const sold = ov.analyses.filter(a => a.sales.lines > 0).sort((a, b) => b.sales.net - a.sales.net);
  const low = ov.analyses.filter(a => a.stock.onHand > 0).sort((a, b) => a.sales.units - b.sales.units).slice(0, 10);
  const first = firstSaleDate(ds, 'ALL');
  const d = (a: number, b: number) => (b ? `${a >= b ? '▲' : '▼'} ${n1(Math.abs((a - b) / b) * 100)} % vs ${fdate(prevP.from)}–${fdate(prevP.to)}` : 'sin datos del período anterior');
  const P = (id: string) => ds.products.find(p => p.id === id)!;
  const exportSales = () => exportXlsx('ventas_por_producto.xlsx', [{ name: 'Ventas', rows: sold.map(a => ({ Código: P(a.productId).code, Descripción: P(a.productId).description, 'Unidades vendidas': a.sales.soldUnits, 'Unidades devueltas': a.sales.returnedUnits, 'Unidades netas': a.sales.units, 'Facturación bruta': a.sales.gross, Descuentos: a.sales.discount, Devoluciones: a.sales.returns, 'Ventas netas': a.sales.net, 'Promedio diario u.': a.daily, 'Promedio mensual u.': a.monthly, 'Promedio diario ₲': a.dailyAmount, 'Promedio mensual ₲': a.monthlyAmount, Período: `${period.from} a ${period.to}` })) }]);

  return (
    <div className="space-y-4 p-5">
      <PageHead title="Ventas" sub={first ? `Historial cargado desde ${fdate(first)} · ${n0(ds.salesDocs.length)} documentos. Los traslados entre depósitos no son ventas.` : 'Sin historial de ventas cargado.'}
        right={<><Btn onClick={exportSales} disabled={!sold.length}><Download size={15} />Exportar</Btn>{can(u, 'importar') && <Btn kind="primary" onClick={() => setImp(true)}><Upload size={15} />Importar ventas</Btn>}</>} />
      <FilterBar />
      {!ov.hasSales ? <Empty title="Rotación y promedios pendientes de información">Importá el historial de ventas (Excel o CSV) para calcular ventas, promedios, rotación y sobrestock. No se inventan ventas faltantes.</Empty> : <>
        <div className="grid grid-cols-3 gap-3 max-xl:grid-cols-2">
          <Kpi icon={<Receipt size={19} />} label="Ventas netas (₲)" value={gs(ov.sales.net)} sub={d(ov.sales.net, prev.sales.net)} />
          <Kpi icon={<TrendingUp size={19} />} label="Unidades vendidas netas" value={`${n0(ov.sales.units)} u.`} sub={`${n0(ov.sales.soldUnits)} vendidas − ${n0(ov.sales.returnedUnits)} devueltas · ${d(ov.sales.units, prev.sales.units)}`} tone="violet" />
          <Kpi icon={<Wallet size={19} />} label="Facturación bruta" value={gs(ov.sales.gross)} sub={`${n0(ov.sales.docs)} documentos con estos productos`} tone="green" />
          <Kpi icon={<Percent size={19} />} label="Descuentos" value={gs(ov.sales.discount)} tone="orange" />
          <Kpi icon={<Undo2 size={19} />} label="Devoluciones" value={gs(ov.sales.returns)} sub={`${n0(ov.sales.returnedUnits)} unidades`} tone="red" />
          <Kpi icon={<CalendarDays size={19} />} label="Promedios" value={`${n1(ov.daily)} u./día · ${gsShort(ov.dailyAmount)}/día`} sub={`${n0(ov.monthly)} u./mes · ${gsShort(ov.monthlyAmount)}/mes (mes = ${n1(ds.settings.monthDays)} días)`} tone="slate" />
        </div>
        <div className="grid grid-cols-2 gap-4 max-xl:grid-cols-1">
          <Card title="Evolución en dinero" sub={`Ventas netas ${bucket === 'mes' ? 'por mes' : 'por día'} (₲)`}>{series.length ? <ResponsiveContainer width="100%" height={240}><BarChart data={series} margin={{ left: 8, right: 8, top: 8 }}><CartesianGrid stroke="#EEF2F6" vertical={false} /><XAxis dataKey="k" tick={axis} tickLine={false} axisLine={false} minTickGap={12} /><YAxis tick={axis} tickLine={false} axisLine={false} width={64} tickFormatter={v => gsShort(v).replace('₲ ', '')} /><Tooltip {...tip} formatter={(v: number) => gs(v)} /><Bar dataKey="net" name="Ventas netas" fill="#2F5FE8" radius={[4, 4, 0, 0]} maxBarSize={28} /></BarChart></ResponsiveContainer> : <NoData text="Sin ventas en el período." />}</Card>
          <Card title="Evolución en unidades" sub={`Unidades netas ${bucket === 'mes' ? 'por mes' : 'por día'}`}>{series.length ? <ResponsiveContainer width="100%" height={240}><BarChart data={series} margin={{ left: 8, right: 8, top: 8 }}><CartesianGrid stroke="#EEF2F6" vertical={false} /><XAxis dataKey="k" tick={axis} tickLine={false} axisLine={false} minTickGap={12} /><YAxis tick={axis} tickLine={false} axisLine={false} width={50} tickFormatter={v => n0(v)} /><Tooltip {...tip} formatter={(v: number) => n0(v) + ' u.'} /><Bar dataKey="units" name="Unidades netas" fill="#7C3AED" radius={[4, 4, 0, 0]} maxBarSize={28} /></BarChart></ResponsiveContainer> : <NoData text="Sin ventas en el período." />}</Card>
        </div>
        <div className="grid grid-cols-2 gap-4 max-xl:grid-cols-1">
          <Card title="Ventas por categoría" sub="Ventas netas del período (₲)"><ResponsiveContainer width="100%" height={Math.max(160, byCat.length * 34)}><BarChart data={byCat} layout="vertical" margin={{ left: 10, right: 30 }}><XAxis type="number" hide /><YAxis type="category" dataKey="k" tick={axis} width={110} tickLine={false} axisLine={false} /><Tooltip {...tip} formatter={(v: number) => gs(v)} /><Bar dataKey="v" name="Ventas netas" fill="#2F5FE8" radius={[0, 4, 4, 0]} maxBarSize={20} /></BarChart></ResponsiveContainer></Card>
          <Card title="Ventas por depósito" sub="Solo documentos con depósito identificado. Los que no lo tienen cuentan únicamente en el consolidado.">
            <ResponsiveContainer width="100%" height={180}><BarChart data={[{ k: 'Central', v: cen.sales.net, w: 'CEN' }, { k: 'Luque-Sanber', v: lsb.sales.net, w: 'LSB' }, { k: 'Sin depósito', v: Math.max(0, all.sales.net - cen.sales.net - lsb.sales.net), w: 'X' }]} margin={{ left: 8, right: 8, top: 8 }}><CartesianGrid stroke="#EEF2F6" vertical={false} /><XAxis dataKey="k" tick={axis} tickLine={false} axisLine={false} /><YAxis tick={axis} width={64} tickLine={false} axisLine={false} tickFormatter={v => gsShort(v).replace('₲ ', '')} /><Tooltip {...tip} formatter={(v: number) => gs(v)} /><Bar dataKey="v" name="Ventas netas" radius={[4, 4, 0, 0]} maxBarSize={44}>{['CEN', 'LSB', 'X'].map(w => <Cell key={w} fill={w === 'X' ? '#94A3B8' : WH_COLOR[w as 'CEN']} />)}</Bar></BarChart></ResponsiveContainer>
            <div className="mt-2 text-[12px] text-ink-500">Consolidado ALAS: <b className="text-ink-900">{gs(all.sales.net)}</b> · {n0(all.sales.units)} u.</div>
          </Card>
        </div>
        <div className="grid grid-cols-2 gap-4 max-xl:grid-cols-1">
          <Card title="Productos más vendidos" pad={false}><Table dense head={['Producto', 'Unidades', 'u./día', 'Ventas netas', 'Prom. mensual']}>{sold.slice(0, 12).map(a => <tr key={a.productId} className="cursor-pointer hover:bg-ink-50" onClick={() => set({ sheet: a.productId })}><td className={td}><span className="font-mono text-[11px] text-brand-700">{P(a.productId).code}</span> {P(a.productId).description}</td><td className={tdr}>{n0(a.sales.units)}</td><td className={tdr}>{n1(a.daily)}</td><td className={tdr + ' font-bold'}>{gs(a.sales.net)}</td><td className={tdr}>{gs(a.monthlyAmount)}</td></tr>)}</Table></Card>
          <Card title="Productos con menor movimiento" sub="Con stock y menos unidades vendidas en el período" pad={false}><Table dense head={['Producto', 'Stock', 'Unidades vendidas', 'Ventas netas']}>{low.map(a => <tr key={a.productId} className="cursor-pointer hover:bg-ink-50" onClick={() => set({ sheet: a.productId })}><td className={td}><span className="font-mono text-[11px] text-brand-700">{P(a.productId).code}</span> {P(a.productId).description}</td><td className={tdr}>{n0(a.stock.onHand)}</td><td className={tdr + (a.sales.units <= 0 ? ' font-bold text-violet-600' : '')}>{n0(a.sales.units)}</td><td className={tdr}>{gs(a.sales.net)}</td></tr>)}</Table></Card>
        </div>
      </>}
      <p className="text-[11.5px] text-ink-500">Promedio diario = unidades (o importe) netas del período ÷ {period.days} días calendario. Promedio mensual = promedio diario × {n1(ds.settings.monthDays)}. Alcance: {whName(scope)}.</p>
      {imp && <ImportWizard kind="ventas" onClose={() => setImp(false)} />}
    </div>
  );
}
