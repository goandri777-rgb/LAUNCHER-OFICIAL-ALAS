import { useMemo, useState } from 'react';
import { ArrowRight, Truck } from 'lucide-react';
import { useStore, useUser, usePeriod } from '../data/store';
import { useTransferRecs } from '../data/hooks';
import { analyze, makeCtx, matchProduct, can } from '../domain/calc';
import { Btn, Card, StatusBadge, Table, cov, gs, n0, n1, td, tdr, whName, Empty } from '../ui/kit';
import { FilterBar, PageHead } from '../ui/Shell';
import { Banner } from './ImportWizard';
import type { WarehouseId } from '../domain/types';

export function IntelligencePage() {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const go = useStore(s => s.go); const u = useUser();
  const period = usePeriod(); const categoryId = useStore(s => s.categoryId), query = useStore(s => s.query);
  const recs = useTransferRecs().filter(r => matchProduct(ds.products.find(p => p.id === r.productId)!, { categoryId, query }));
  const [sel, setSel] = useState<Record<string, number>>({});
  const ctx = useMemo(() => ({ CEN: makeCtx(ds, 'CEN', period), LSB: makeCtx(ds, 'LSB', period) }), [ds, period]);
  const cmp = useMemo(() => ds.products.filter(p => matchProduct(p, { categoryId, query })).map(p => ({ p, c: analyze(ctx.CEN, p), l: analyze(ctx.LSB, p) }))
    .filter(x => x.c.stock.onHand + x.l.stock.onHand > 0 || x.c.sales.units + x.l.sales.units > 0)
    .sort((a, b) => imbalance(b) - imbalance(a)), [ds.products, ctx, categoryId, query]);
  const key = (r: { productId: string; origin: string; dest: string }) => `${r.productId}|${r.origin}|${r.dest}`;
  const chosen = recs.filter(r => sel[key(r)] !== undefined);
  const origins = new Set(chosen.map(r => r.origin));
  const start = () => {
    const o = chosen[0].origin as WarehouseId;
    set({ transferDraft: { origin: o, dest: chosen[0].dest as WarehouseId, items: chosen.map(r => ({ productId: r.productId, qty: Math.min(r.qty, Math.max(0, Math.floor(sel[key(r)]))) })) } }); go('traslados');
  };
  return (
    <div className="space-y-4 p-5">
      <PageHead title="Inteligencia de stock" sub="Compará cada producto entre Central y Luque-Sanber y aprovechá las existencias de ALAS antes de reponer o comprar." />
      <FilterBar noScope />
      <Card title="Traslados sugeridos" sub="Origen con excedente sobre su stock objetivo → destino por debajo de su objetivo. Considera reservas, traslados ya comprometidos y mercadería en tránsito. Nada se ejecuta sin tu confirmación."
        right={chosen.length > 0 && can(u, 'traslado', chosen[0].origin) ? <Btn kind="primary" disabled={origins.size > 1} title={origins.size > 1 ? 'Elegí sugerencias con el mismo origen y destino' : ''} onClick={start}><Truck size={15} />Iniciar traslado ({chosen.length})</Btn> : undefined}>
        {origins.size > 1 && <div className="mb-3"><Banner tone="amber">Un traslado tiene un solo origen y destino: seleccioná sugerencias del mismo sentido.</Banner></div>}
        {!recs.length ? <Empty title="No hay traslados sugeridos">{ds.salesDocs.length ? 'Las existencias están equilibradas según los parámetros configurados.' : 'Se necesita historial de ventas para calcular la demanda de cada depósito.'}</Empty> :
          <Table dense head={['', 'Producto', 'Sentido', 'Origen: stock · cobertura', 'Destino: stock · cobertura', 'Excedente origen', 'Necesidad destino', 'Sugerido', 'A trasladar', 'Valor']}>
            {recs.slice(0, 120).map(r => { const p = ds.products.find(x => x.id === r.productId)!; const k = key(r); const on = sel[k] !== undefined;
              return <tr key={k} className={on ? 'bg-brand-50/50' : ''}>
                <td className={td}><input type="checkbox" checked={on} onChange={e => setSel(s => { const n = { ...s }; if (e.target.checked) n[k] = r.qty; else delete n[k]; return n; })} /></td>
                <td className={td}><button onClick={() => set({ sheet: p.id })} className="text-left"><span className="font-mono text-[11px] text-brand-700">{p.code}</span><span className="block font-semibold text-ink-900">{p.description}</span></button></td>
                <td className={td}><span className="inline-flex items-center gap-1 whitespace-nowrap font-bold text-ink-900">{whName(r.origin)}<ArrowRight size={13} className="text-brand-500" />{whName(r.dest)}</span></td>
                <td className={td}><div className="whitespace-nowrap">{n0(r.origin_.stock.available)} u. · {cov(r.origin_.coverage)}</div><StatusBadge s={r.origin_.status} /></td>
                <td className={td}><div className="whitespace-nowrap">{n0(r.dest_.stock.available)} u. · {cov(r.dest_.coverage)}</div><StatusBadge s={r.dest_.status} /></td>
                <td className={tdr}>{n0(r.surplus)}</td><td className={tdr}>{n0(r.need)}</td><td className={tdr + ' font-extrabold text-brand-700'}>{n0(r.qty)}</td>
                <td className={td}><input type="number" min={1} max={r.qty} disabled={!on} value={on ? sel[k] : ''} onChange={e => setSel(s => ({ ...s, [k]: Math.min(r.qty, Math.max(0, +e.target.value)) }))} className="w-20 rounded-lg bg-ink-50 px-2 py-1 text-right ring-1 ring-ink-200 disabled:opacity-40" /></td>
                <td className={tdr}>{r.origin_.cost !== null ? gs(r.qty * r.origin_.cost) : 'NO VALORIZADO'}</td>
              </tr>; })}
          </Table>}
      </Card>
      <Card title="Comparación de existencias por producto" sub={`Stock disponible, demanda promedio (últimos ${period.days} días) y cobertura en cada depósito. Ordenado por mayor desequilibrio.`} pad={false}>
        <Table dense head={['Producto', 'Central: disp.', 'u./día', 'cobertura', 'estado', 'Luque-Sanber: disp.', 'u./día', 'cobertura', 'estado']}>
          {cmp.slice(0, 200).map(({ p, c, l }) => <tr key={p.id} className="cursor-pointer hover:bg-ink-50" onClick={() => set({ sheet: p.id })}>
            <td className={td}><span className="font-mono text-[11px] text-brand-700">{p.code}</span> <span className="font-semibold text-ink-900">{p.description}</span></td>
            <td className={tdr + ' font-bold'}>{n0(c.stock.available)}</td><td className={tdr}>{n1(c.daily)}</td><td className={tdr}>{cov(c.coverage)}</td><td className={td}><StatusBadge s={c.status} /></td>
            <td className={tdr + ' font-bold'}>{n0(l.stock.available)}</td><td className={tdr}>{n1(l.daily)}</td><td className={tdr}>{cov(l.coverage)}</td><td className={td}><StatusBadge s={l.status} /></td>
          </tr>)}
        </Table>
      </Card>
    </div>
  );
}
function imbalance(x: { c: { coverage: unknown }; l: { coverage: unknown } }) {
  const a = typeof x.c.coverage === 'number' ? x.c.coverage : 0, b = typeof x.l.coverage === 'number' ? x.l.coverage : 0;
  return Math.abs(Math.log((a + 1) / (b + 1)));
}
