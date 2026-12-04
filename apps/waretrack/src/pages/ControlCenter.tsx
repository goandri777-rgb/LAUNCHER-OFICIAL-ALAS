import { useMemo, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Boxes, Wallet, Receipt, TrendingUp, RefreshCw, Layers3, Truck, ClipboardList } from 'lucide-react';
import { useStore, usePeriod } from '../data/store';
import { useOverview, useStatusMaps } from '../data/hooks';
import { overview, salesSeries, addDays, matchProduct } from '../domain/calc';
import { WarehouseScene, type CamCmd } from '../scene/Scene';
import { SceneControls } from './MapPage';
import { Card, Kpi, gsShort, n0, n1, n2, pct, cov, gs, whName, StatusBadge } from '../ui/kit';
import { FilterBar, PageHead } from '../ui/Shell';

export const WH_COLOR = { CEN: '#2F5FE8', LSB: '#0EA5A4' } as const;
const tip = { contentStyle: { borderRadius: 12, border: '1px solid #E2E8F0', fontSize: 12 }, labelStyle: { fontWeight: 700, color: '#0F172A' } };
export const axis = { fontSize: 11, fill: '#64748B' };

export function ControlCenter() {
  const ds = useStore(s => s.ds); const scope = useStore(s => s.scope); const go = useStore(s => s.go); const set = useStore(s => s.set);
  const period = usePeriod(); const ov = useOverview(); const cen = useOverview('CEN'); const lsb = useOverview('LSB');
  const categoryId = useStore(s => s.categoryId), query = useStore(s => s.query);
  const prev = useMemo(() => overview(ds, { scope, categoryId, query, period: { from: addDays(period.from, -period.days), to: addDays(period.from, -1), days: period.days } }), [ds, scope, categoryId, query, period]);
  const status = useStatusMaps(); const [cmd, setCmd] = useState<CamCmd>({ n: 0, kind: 'reset' });
  const ids = useMemo(() => new Set(ds.products.filter(p => matchProduct(p, { categoryId, query })).map(p => p.id)), [ds.products, categoryId, query]);
  const series = useMemo(() => {
    const bucket = period.days > 92 ? 'mes' : 'dia';
    const a = salesSeries(ds, 'CEN', period, ids, bucket), b = salesSeries(ds, 'LSB', period, ids, bucket), all = salesSeries(ds, 'ALL', period, ids, bucket);
    return all.map(x => ({ k: bucket === 'mes' ? x.k.slice(5) + '/' + x.k.slice(2, 4) : x.k.slice(8) + '/' + x.k.slice(5, 7), Central: a.find(y => y.k === x.k)?.net ?? 0, 'Luque-Sanber': b.find(y => y.k === x.k)?.net ?? 0, 'Sin depósito': x.net - (a.find(y => y.k === x.k)?.net ?? 0) - (b.find(y => y.k === x.k)?.net ?? 0) }));
  }, [ds, period, ids]);
  const delta = (a: number, b: number) => (b ? `${a >= b ? '▲' : '▼'} ${n1(Math.abs((a - b) / b) * 100)} % vs período anterior` : 'sin período anterior');
  const trf = ds.transfers.filter(t => !['finalizado', 'cancelado'].includes(t.status) && (scope === 'ALL' || t.origin === scope || t.dest === scope)).length;
  const works = ds.works.filter(w => ['pendiente', 'asignado', 'proceso'].includes(w.status) && (scope === 'ALL' || w.warehouseId === scope)).length;
  const topVal = [...ov.analyses].filter(a => a.value).sort((a, b) => b.value! - a.value!).slice(0, 7);
  const topSales = [...ov.analyses].filter(a => a.sales.units > 0).sort((a, b) => b.sales.net - a.sales.net).slice(0, 7);
  const name = (id: string) => ds.products.find(p => p.id === id)!;
  const noSales = !ov.hasSales;

  return (
    <div className="space-y-4 p-5">
      <PageHead title="Centro de control" sub={`Inteligencia logística · ${whName(scope)}${ds.mode === 'demo' ? ' · datos DEMO' : ''}`} />
      <FilterBar />
      <div className="grid grid-cols-4 gap-3 max-xl:grid-cols-2">
        <Kpi icon={<Boxes size={20} />} label="Stock total" value={`${n0(ov.onHand)} u.`} sub={`${ov.productsWithStock} productos · disp. ${n0(ov.available)} · tránsito ${n0(ov.inTransit)}`} onClick={() => go('inventario')} />
        <Kpi icon={<Wallet size={20} />} label="Valor del inventario (costo)" value={gsShort(ov.value)} sub={`valorizado ${pct(ov.valuedShare)} de las unidades`} warn={ov.unvalued ? `${ov.unvalued} productos sin costo` : undefined} tone="green" onClick={() => go('inventario')} />
        <Kpi icon={<Receipt size={20} />} label="Ventas netas" value={noSales ? 'SIN DATOS' : gsShort(ov.sales.net)} sub={noSales ? 'cargá el historial de ventas' : `${n0(ov.sales.units)} u. · ${delta(ov.sales.net, prev.sales.net)}`} onClick={() => go('ventas')} />
        <Kpi icon={<TrendingUp size={20} />} label="Promedio de ventas" value={noSales ? 'SIN DATOS' : `${gsShort(ov.dailyAmount)}/día`} sub={noSales ? '' : `${n1(ov.daily)} u./día · ${gsShort(ov.monthlyAmount)}/mes`} onClick={() => go('ventas')} />
        <Kpi icon={<RefreshCw size={20} />} label="Rotación de inventario" value={ov.rotationFin !== null ? `${n2(ov.rotationFin)}×` : ov.rotationUnits !== null ? `${n2(ov.rotationUnits)}× u.` : 'SIN DATOS'} sub={`en ${period.days} días · cobertura ${cov(ov.coverage)}`} tone="violet" onClick={() => go('sobrestock')} />
        <Kpi icon={<Layers3 size={20} />} label="Sobrestock identificado" value={ov.overCount ? gsShort(ov.overValue) : noSales ? 'SIN DATOS' : '₲ 0'} sub={`${ov.overCount} productos · ${n0(ov.overUnits)} u. excedentes`} tone="orange" onClick={() => go('sobrestock')} />
        <Kpi icon={<Truck size={20} />} label="Traslados activos" value={String(trf)} sub="pendientes, en preparación o en tránsito" onClick={() => go('traslados')} />
        <Kpi icon={<ClipboardList size={20} />} label="Trabajos pendientes" value={String(works)} sub="pendientes, asignados y en proceso" tone="slate" onClick={() => go('trabajos')} />
      </div>

      <div className="relative h-[430px] overflow-hidden rounded-2xl shadow-card ring-1 ring-ink-200">
        <WarehouseScene ds={ds} scope={scope} intel interior={scope !== 'ALL'} visible={null} status={status} selected={null} onSelect={k => k?.startsWith('site:') && set({ scope: k.slice(5) as 'CEN' | 'LSB' })} cmd={cmd} />
        <div className="absolute left-4 top-4 rounded-xl bg-white/95 px-3 py-2 text-[12px] font-semibold text-ink-700 shadow-card ring-1 ring-ink-200">{scope === 'ALL' ? 'Vista general ALAS · tocá un depósito para entrar' : `${whName(scope)} · colores = estado del inventario`}</div>
        <div className="absolute right-4 top-4"><SceneControls onCmd={k => setCmd(c => ({ n: c.n + 1, kind: k }))} /></div>
        <button onClick={() => go('mapa')} className="absolute bottom-4 right-4 rounded-xl bg-brand-600 px-4 py-2 text-[13px] font-bold text-white shadow-card hover:bg-brand-700">Abrir mapa 3D completo</button>
      </div>

      <div className="grid grid-cols-3 gap-4 max-xl:grid-cols-1">
        <Card title="Evolución de ventas netas" sub={`${period.days > 92 ? 'Por mes' : 'Por día'} · ${whName(scope)} · importe neto (ventas − devoluciones)`} className="col-span-2 max-xl:col-span-1">
          {noSales ? <NoData /> : <ResponsiveContainer width="100%" height={260}><AreaChart data={series} margin={{ left: 10, right: 8, top: 8 }}>
            <defs>{(['CEN', 'LSB'] as const).map(w => <linearGradient key={w} id={'g' + w} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={WH_COLOR[w]} stopOpacity={0.28} /><stop offset="1" stopColor={WH_COLOR[w]} stopOpacity={0} /></linearGradient>)}</defs>
            <CartesianGrid stroke="#EEF2F6" vertical={false} /><XAxis dataKey="k" tick={axis} tickLine={false} axisLine={false} minTickGap={16} /><YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={v => gsShort(v).replace('₲ ', '')} width={70} />
            <Tooltip {...tip} formatter={(v: number) => gs(v)} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
            {(scope === 'ALL' || scope === 'CEN') && <Area type="monotone" dataKey="Central" stackId="1" stroke={WH_COLOR.CEN} strokeWidth={2} fill="url(#gCEN)" />}
            {(scope === 'ALL' || scope === 'LSB') && <Area type="monotone" dataKey="Luque-Sanber" stackId="1" stroke={WH_COLOR.LSB} strokeWidth={2} fill="url(#gLSB)" />}
          </AreaChart></ResponsiveContainer>}
        </Card>
        <Card title="Central vs Luque-Sanber" sub="Existencias, valor y sobrestock por depósito">
          <ResponsiveContainer width="100%" height={260}><BarChart data={[{ k: 'Unidades', Central: cen.onHand, 'Luque-Sanber': lsb.onHand }, { k: 'Disponible', Central: cen.available, 'Luque-Sanber': lsb.available }, { k: 'Sobrestock u.', Central: cen.overUnits, 'Luque-Sanber': lsb.overUnits }]} margin={{ left: 0, right: 8, top: 8 }} barGap={2}>
            <CartesianGrid stroke="#EEF2F6" vertical={false} /><XAxis dataKey="k" tick={axis} tickLine={false} axisLine={false} /><YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={v => n0(v)} width={56} />
            <Tooltip {...tip} formatter={(v: number) => n0(v) + ' u.'} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Central" fill={WH_COLOR.CEN} radius={[4, 4, 0, 0]} maxBarSize={34} /><Bar dataKey="Luque-Sanber" fill={WH_COLOR.LSB} radius={[4, 4, 0, 0]} maxBarSize={34} />
          </BarChart></ResponsiveContainer>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[12px]">{([['CEN', cen], ['LSB', lsb]] as const).map(([w, o]) => <div key={w} className="rounded-xl bg-ink-50 p-2.5"><div className="flex items-center gap-1.5 font-bold text-ink-900"><i className="h-2.5 w-2.5 rounded-full" style={{ background: WH_COLOR[w] }} />{whName(w)}</div><div className="text-ink-500">Valor: <b className="text-ink-900">{gsShort(o.value)}</b></div><div className="text-ink-500">Sobrestock: <b className="text-orange-600">{gsShort(o.overValue)}</b></div></div>)}</div>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-4 max-xl:grid-cols-1">
        <Card title="Mayor valor inmovilizado" sub="Valor a costo del stock actual">
          <RankList rows={topVal.map(a => ({ id: a.productId, p: name(a.productId), v: gs(a.value), s: `${n0(a.stock.onHand)} u. · cobertura ${cov(a.coverage)}`, w: a.value! / (topVal[0]?.value || 1), st: a.status }))} />
        </Card>
        <Card title="Productos con mayor venta" sub={`Ventas netas en ${period.days} días`}>
          {noSales ? <NoData /> : <RankList rows={topSales.map(a => ({ id: a.productId, p: name(a.productId), v: gs(a.sales.net), s: `${n0(a.sales.units)} u. · ${n1(a.daily)} u./día`, w: a.sales.net / (topSales[0]?.sales.net || 1), st: a.status }))} />}
        </Card>
      </div>
    </div>
  );
}

export function NoData({ text = 'Sin historial de ventas cargado: la rotación y los promedios quedan pendientes de información.' }: { text?: string }) {
  return <div className="grid h-[200px] place-items-center rounded-xl bg-ink-50 px-6 text-center text-[12.5px] font-semibold text-ink-500">{text}</div>;
}

export function RankList({ rows }: { rows: { id: string; p: { code: string; description: string }; v: string; s: string; w: number; st: import('../domain/calc').StockStatus }[] }) {
  const set = useStore(s => s.set);
  if (!rows.length) return <NoData text="Sin datos para este filtro." />;
  return <div className="space-y-1">{rows.map((r, i) => (
    <button key={r.id} onClick={() => set({ sheet: r.id })} className="group flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-ink-50">
      <span className="w-5 text-center text-[12px] font-bold text-ink-400">{i + 1}</span>
      <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="truncate text-[13px] font-semibold text-ink-900">{r.p.description}</span><span className="font-mono text-[10.5px] text-ink-400">{r.p.code}</span></span>
        <span className="mt-1 block h-1.5 rounded-full bg-ink-100"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${Math.max(3, r.w * 100)}%` }} /></span>
        <span className="mt-0.5 block text-[11px] text-ink-500">{r.s}</span></span>
      <span className="flex flex-col items-end gap-1"><b className="whitespace-nowrap text-[13px] text-ink-900">{r.v}</b><StatusBadge s={r.st} /></span>
    </button>))}</div>;
}
