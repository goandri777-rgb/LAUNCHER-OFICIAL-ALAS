import { useState } from 'react';
import { Download } from 'lucide-react';
import { useStore, usePeriod } from '../data/store';
import { useOverview } from '../data/hooks';
import { STATUS_META, type StockStatus } from '../domain/calc';
import { exportXlsx } from '../data/importers';
import { Btn, Card, StatusBadge, Table, cov, gs, gsShort, n0, n1, n2, td, tdr, whName, AVG_LABEL, Empty } from '../ui/kit';
import { FilterBar, PageHead } from '../ui/Shell';

const ORDER: StockStatus[] = ['SOBRESTOCK', 'CRITICO', 'SIN_MOVIMIENTO', 'BAJA', 'NORMAL', 'ALTA', 'SIN_HISTORIAL'];

export function OverstockPage() {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const scope = useStore(s => s.scope); const period = usePeriod();
  const ov = useOverview(); const cen = useOverview('CEN'); const lsb = useOverview('LSB');
  const [f, setF] = useState<StockStatus | 'ALL'>('SOBRESTOCK');
  const list = ov.analyses.filter(a => f === 'ALL' || a.status === f).sort((a, b) => (b.overValue ?? 0) - (a.overValue ?? 0) || (b.value ?? 0) - (a.value ?? 0));
  const P = (id: string) => ds.products.find(p => p.id === id)!;
  const S = ds.settings;
  const exp = () => exportXlsx('sobrestock_y_rotacion.xlsx', [{ name: 'Análisis', rows: ov.analyses.map(a => ({ Código: P(a.productId).code, Descripción: P(a.productId).description, Alcance: whName(scope), Disponible: a.stock.available, 'Promedio diario u.': a.daily, 'Días de cobertura': typeof a.coverage === 'number' ? Math.round(a.coverage * 10) / 10 : a.coverage, 'Stock objetivo': a.target ?? 'SIN DATOS', 'Sobrestock u.': a.overUnits ?? 'SIN DATOS', 'Sobrestock ₲': a.overValue ?? (a.overUnits ? 'NO VALORIZADO' : 0), 'Rotación financiera': a.rotation.financial ?? 'SIN DATOS', 'Base costo de ventas': a.rotation.cogsBasis ?? '', 'Rotación por unidades': a.rotation.units ?? 'SIN DATOS', 'Inventario promedio': AVG_LABEL[a.rotation.avgMethod], Estado: STATUS_META[a.status].label, Recomendación: a.actions.join(' · '), Período: `${period.from} a ${period.to}` })) }]);

  return (
    <div className="space-y-4 p-5">
      <PageHead title="Sobrestock y rotación" sub="Rotación y comportamiento del stock: qué rota bien, qué se vende lento y qué acumula existencias innecesarias." right={<Btn onClick={exp}><Download size={15} />Exportar análisis</Btn>} />
      <FilterBar />
      <div className="grid grid-cols-7 gap-2 max-xl:grid-cols-4 max-md:grid-cols-2">
        {ORDER.map(s => { const m = STATUS_META[s]; return (
          <button key={s} data-anim onClick={() => setF(f === s ? 'ALL' : s)} className={`rounded-2xl bg-white p-3 text-left shadow-card ring-1 transition ${f === s ? 'ring-2' : 'ring-ink-200/70 hover:-translate-y-0.5'}`} style={f === s ? { boxShadow: `0 0 0 2px ${m.color}` } : undefined}>
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink-500"><i className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.label}</div>
            <div className="mt-1 text-2xl font-extrabold text-ink-900">{ov.byStatus[s]}</div>
            <div className="text-[10.5px] text-ink-400">productos</div>
          </button>); })}
      </div>
      <div className="grid grid-cols-3 gap-4 max-xl:grid-cols-1">
        <Card title="Sobrestock identificado" sub={`${whName(scope)} · ${period.days} días`}>
          <div className="text-3xl font-extrabold text-orange-600">{gsShort(ov.overValue)}</div>
          <div className="mt-1 text-[12.5px] text-ink-500">{ov.overCount} productos · {n0(ov.overUnits)} unidades excedentes</div>
          <div className="mt-4 space-y-2">{([['CEN', cen], ['LSB', lsb]] as const).map(([w, o]) => <div key={w}><div className="flex justify-between text-[12.5px]"><b className="text-ink-900">{whName(w)}</b><span>{gs(o.overValue)} · {o.overCount} prod.</span></div><div className="mt-1 h-2 rounded-full bg-ink-100"><div className="h-full rounded-full bg-orange-500" style={{ width: `${(o.overValue / Math.max(1, cen.overValue + lsb.overValue)) * 100}%` }} /></div></div>)}</div>
        </Card>
        <Card title="Cómo se calcula" sub="Parámetros editables en Configuración (también por categoría)" className="col-span-2 max-xl:col-span-1">
          <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-[12.5px] text-ink-700 max-md:grid-cols-1">
            <li><b>Cobertura</b> = disponible ÷ promedio diario vendido</li>
            <li><b>Stock objetivo</b> = demanda diaria × {S.targetDays} días + seguridad ({S.safetyDays} días o el del producto)</li>
            <li><b>Sobrestock</b> = máx(0, disponible − objetivo) · valorizado a costo</li>
            <li><b>Rotación</b> = costo de ventas ÷ inventario promedio valorizado (si no hay costo: por unidades)</li>
            <li><b>Crítico</b> ≤ {S.criticalDays} días · <b>Alta</b> ≤ {S.highDays} · <b>Normal</b> ≤ {S.normalDays} · más = <b>Baja</b></li>
            <li><b>Sin historial</b>: menos de {S.minHistoryDays} días de ventas cargadas</li>
          </ul>
          <p className="mt-3 text-[11.5px] text-ink-500">Un producto no es sobrestock solo por tener mucha cantidad: se compara con su demanda y los días objetivo.</p>
        </Card>
      </div>
      <Card pad={false} title={f === 'ALL' ? 'Todos los productos' : STATUS_META[f].label} sub={`${list.length} productos · ${whName(scope)}`}>
        {!list.length ? <div className="p-5"><Empty title="Sin productos en esta clasificación" /></div> :
          <Table dense head={['Producto', 'Disponible', 'u./día', 'Cobertura', 'Objetivo', 'Sobrestock u.', 'Sobrestock ₲', 'Rotación', 'Estado', 'Recomendación']}>
            {list.slice(0, 300).map(a => <tr key={a.productId} className="cursor-pointer hover:bg-ink-50" onClick={() => set({ sheet: a.productId })}>
              <td className={td}><span className="font-mono text-[11px] text-brand-700">{P(a.productId).code}</span> <span className="font-semibold text-ink-900">{P(a.productId).description}</span></td>
              <td className={tdr}>{n0(a.stock.available)}</td><td className={tdr}>{n1(a.daily)}</td><td className={tdr}>{cov(a.coverage)}</td><td className={tdr}>{a.target === null ? 'SIN DATOS' : n0(a.target)}</td>
              <td className={tdr + (a.overUnits ? ' font-bold text-orange-600' : '')}>{a.overUnits === null ? 'SIN DATOS' : n0(a.overUnits)}</td>
              <td className={tdr}>{a.overUnits ? (a.overValue === null ? 'NO VALORIZADO' : gs(a.overValue)) : '—'}</td>
              <td className={tdr} title={`Inventario promedio: ${AVG_LABEL[a.rotation.avgMethod]}${a.rotation.cogsBasis === 'estimado' ? ' · costo de ventas estimado (u. × costo)' : ''}`}>{a.rotation.financial !== null ? `${n2(a.rotation.financial)}×` : a.rotation.units !== null ? `${n2(a.rotation.units)}× u.` : 'SIN DATOS'}{a.rotation.avgMethod !== 'historico' && <span className="text-amber-600">*</span>}</td>
              <td className={td}><StatusBadge s={a.status} /></td><td className={td + ' text-[11.5px] text-ink-700'}>{a.actions[0]}</td>
            </tr>)}
          </Table>}
        <p className="px-5 pb-4 pt-2 text-[11px] text-ink-500">* Rotación con inventario promedio aproximado (no hay suficientes cortes históricos en el período).</p>
      </Card>
    </div>
  );
}
