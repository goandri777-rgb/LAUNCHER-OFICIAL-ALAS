import { useMemo } from 'react';
import { X } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { useStore, usePeriod } from '../data/store';
import { useProductAnalysis } from '../data/hooks';
import { salesSeries, addDays } from '../domain/calc';
import { TRANSFER_STATUS } from '../domain/types';
import { SlideIn } from '../ui/motion';
import { StatusBadge, cov, gs, n0, n1, n2, whName, fdt, AVG_LABEL, Pill } from '../ui/kit';

export function ProductSheet() {
  const id = useStore(s => s.sheet); const set = useStore(s => s.set); const ds = useStore(s => s.ds); const period = usePeriod();
  const r = useProductAnalysis(id);
  const series = useMemo(() => (id ? salesSeries(ds, 'ALL', { from: addDays(period.to, -364), to: period.to, days: 365 }, new Set([id]), 'mes').map(x => ({ k: x.k.slice(5) + '/' + x.k.slice(2, 4), u: x.units })) : []), [ds, id, period.to]);
  if (!r) return null;
  const { product: p, a } = r; const cat = ds.categories.find(c => c.id === p.categoryId)?.name ?? 'Sin categoría';
  const locs = ds.balances.filter(b => b.productId === p.id && b.qty > 0).map(b => ({ b, l: ds.locations.find(l => l.id === b.locationId) }));
  const movs = ds.movements.filter(m => m.productId === p.id).slice(0, 12);
  const trfs = ds.transfers.filter(t => t.items.some(i => i.productId === p.id)).slice(0, 6);
  const A = a.ALL;
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink-900/25 backdrop-blur-[2px]" onMouseDown={e => e.target === e.currentTarget && set({ sheet: null })}>
      <SlideIn className="h-full w-[560px] max-w-full overflow-y-auto bg-white shadow-2xl">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-ink-200 bg-white/95 px-6 py-4 backdrop-blur">
          <div><div className="font-mono text-[12px] text-brand-700">{p.code}</div><h2 className="text-lg font-extrabold leading-tight text-ink-900">{p.description}</h2><div className="mt-1 flex flex-wrap gap-1.5"><Pill>{cat}</Pill><Pill>{p.uom}</Pill><StatusBadge s={A.status} /></div></div>
          <button onClick={() => set({ sheet: null })} className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100"><X size={18} /></button>
        </header>
        <div className="space-y-5 px-6 py-5 text-[13px]">
          <Sec t="Inventario">
            <div className="grid grid-cols-3 gap-2">{(['CEN', 'LSB', 'ALL'] as const).map(w => <div key={w} className="rounded-xl bg-ink-50 p-2.5 ring-1 ring-ink-100"><div className="text-[11px] font-semibold text-ink-500">{w === 'ALL' ? 'Consolidado' : whName(w)}</div><div className="text-lg font-extrabold text-ink-900">{n0(a[w].stock.onHand)}</div><div className="text-[11px] text-ink-500">disp. {n0(a[w].stock.available)} · res. {n0(a[w].stock.reserved)} · bloq. {n0(a[w].stock.blocked)}</div></div>)}</div>
            <div className="mt-2 text-[12px] text-ink-500">En tránsito: <b className="text-ink-900">{n0(A.inTransit)}</b> (no incluido en el consolidado hasta recibirse)</div>
            <div className="mt-2 flex flex-wrap gap-1.5">{locs.map(({ b, l }) => <Pill key={b.id} tone={l ? 'brand' : 'amber'}>{whName(b.warehouseId)} · {l ? l.code : 'pendiente de ubicación'} · {n0(b.qty)}</Pill>)}</div>
          </Sec>
          <Sec t={`Comercial · últimos ${period.days} días`}>
            <Grid rows={[['Unidades vendidas netas', `${n0(A.sales.units)} (${n0(A.sales.soldUnits)} − ${n0(A.sales.returnedUnits)} dev.)`], ['Ventas netas', gs(A.sales.net)], ['Promedio diario', `${n1(A.daily)} u. · ${gs(A.dailyAmount)}`], ['Promedio mensual', `${n0(A.monthly)} u. · ${gs(A.monthlyAmount)}`]]} />
            {series.length > 0 && <div className="mt-2 h-28"><ResponsiveContainer><BarChart data={series}><XAxis dataKey="k" tick={{ fontSize: 10, fill: '#64748B' }} tickLine={false} axisLine={false} /><Tooltip formatter={(v: number) => n0(v) + ' u.'} contentStyle={{ borderRadius: 10, fontSize: 12 }} /><Bar dataKey="u" name="Unidades netas" fill="#17729E" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer><div className="text-center text-[10.5px] text-ink-400">Unidades netas por mes · últimos 12 meses · ALAS</div></div>}
          </Sec>
          <Sec t="Valorización">
            <Grid rows={[['Costo unitario', a.ALL.cost === null ? 'NO VALORIZADO' : gs(a.ALL.cost)], ['Valor de stock (costo)', gs(A.value)], ['Precio de venta', p.price === null ? 'SIN PRECIO' : gs(p.price)], ['Valor comercial potencial', A.priceValue === null ? 'SIN PRECIO' : gs(A.priceValue)]]} />
          </Sec>
          <Sec t="Análisis por depósito">
            <table className="w-full text-[12px]"><thead><tr className="text-left text-[10.5px] uppercase text-ink-500"><th className="py-1"></th><th>Central</th><th>Luque-Sanber</th><th>ALAS</th></tr></thead><tbody className="divide-y divide-ink-100">
              {([['Rotación', (x: typeof A) => x.rotation.financial !== null ? `${n2(x.rotation.financial)}×` : x.rotation.units !== null ? `${n2(x.rotation.units)}× u.` : 'SIN DATOS'], ['Inv. promedio', (x: typeof A) => `${n0(x.rotation.avgUnits)} (${AVG_LABEL[x.rotation.avgMethod]})`], ['Cobertura', (x: typeof A) => cov(x.coverage)], ['Stock objetivo', (x: typeof A) => x.target === null ? 'SIN DATOS' : n0(x.target)], ['Sobrestock', (x: typeof A) => x.overUnits === null ? 'SIN DATOS' : `${n0(x.overUnits)} u. · ${x.overValue === null ? 'NO VALORIZADO' : gs(x.overValue)}`]] as const).map(([l, f]) => <tr key={l}><td className="py-1.5 font-semibold text-ink-700">{l}</td><td>{f(a.CEN)}</td><td>{f(a.LSB)}</td><td>{f(A)}</td></tr>)}
              <tr><td className="py-1.5 font-semibold text-ink-700">Estado</td><td><StatusBadge s={a.CEN.status} /></td><td><StatusBadge s={a.LSB.status} /></td><td><StatusBadge s={A.status} /></td></tr>
            </tbody></table>
            <div className="mt-3 rounded-xl bg-brand-50 p-3 ring-1 ring-brand-100"><div className="text-[11px] font-bold uppercase tracking-wide text-brand-700">Recomendación</div>{(['CEN', 'LSB'] as const).map(w => <div key={w} className="text-[12.5px] text-ink-800"><b>{whName(w)}:</b> {a[w].actions.join(' · ')}</div>)}<div className="mt-1 text-[11px] text-ink-500">Sugerencias basadas en los datos. La decisión corresponde al usuario.</div></div>
          </Sec>
          <Sec t="Historial">
            {trfs.map(t => <div key={t.id} className="text-[12px] text-ink-700">{t.number} · {whName(t.origin)} → {whName(t.dest)} · {n0(t.items.find(i => i.productId === p.id)!.qty)} u. · <b>{TRANSFER_STATUS[t.status]}</b></div>)}
            {movs.map(m => <div key={m.id} className="text-[12px] text-ink-600">{fdt(m.date)} · {m.type.replace('_', ' ')} · {whName(m.warehouseId)} · <b className={m.qty < 0 ? 'text-red-600' : 'text-emerald-600'}>{m.qty > 0 ? '+' : ''}{n0(m.qty)}</b> · {m.ref}</div>)}
            {!trfs.length && !movs.length && <div className="text-[12px] text-ink-400">Sin movimientos registrados.</div>}
          </Sec>
        </div>
      </SlideIn>
    </div>
  );
}
const Sec = ({ t, children }: { t: string; children: React.ReactNode }) => <section><h3 className="mb-2 text-[12px] font-extrabold uppercase tracking-wide text-ink-500">{t}</h3>{children}</section>;
const Grid = ({ rows }: { rows: [string, string][] }) => <dl className="grid grid-cols-2 gap-2">{rows.map(([l, v]) => <div key={l} className="rounded-xl bg-ink-50 px-3 py-2 ring-1 ring-ink-100"><dt className="text-[11px] font-semibold text-ink-500">{l}</dt><dd className="font-bold text-ink-900">{v}</dd></div>)}</dl>;
