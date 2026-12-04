import { useMemo, useState } from 'react';
import { Download, Upload, Check } from 'lucide-react';
import { useStore, useUser, usePeriod } from '../data/store';
import { useOverview } from '../data/hooks';
import { stockOf, inTransitOf, can, makeCtx, analyze } from '../domain/calc';
import { relocate } from '../domain/ops';
import { exportXlsx } from '../data/importers';
import { Btn, Card, Kpi, Seg, StatusBadge, Table, gs, gsShort, n0, td, tdr, whName, fdt, inputCls, Empty, Pill, pct } from '../ui/kit';
import { FilterBar, PageHead } from '../ui/Shell';
import { ImportWizard } from './ImportWizard';
import { Boxes, Lock, ShieldCheck, Truck, Wallet } from 'lucide-react';

export function InventoryPage() {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const u = useUser(); const scope = useStore(s => s.scope);
  const ov = useOverview(); const [tab, setTab] = useState<'stock' | 'pend' | 'mov' | 'imp'>('stock'); const [imp, setImp] = useState(false);
  const [limit, setLimit] = useState(150);
  const rows = useMemo(() => ov.analyses.map(a => {
    const p = ds.products.find(x => x.id === a.productId)!;
    return { a, p, cen: stockOf(ds.balances, p.id, 'CEN'), lsb: stockOf(ds.balances, p.id, 'LSB'), tr: inTransitOf(ds, p.id, 'ALL'), cat: ds.categories.find(c => c.id === p.categoryId)?.name ?? '—' };
  }).sort((x, y) => (y.a.value ?? -1) - (x.a.value ?? -1)), [ov, ds]);

  const exportStock = () => exportXlsx(`inventario_${new Date().toISOString().slice(0, 10)}.xlsx`, [{ name: 'Existencias', rows: rows.map(r => ({ Código: r.p.code, Descripción: r.p.description, Categoría: r.cat, Unidad: r.p.uom, 'Stock Central': r.cen.onHand, 'Stock Luque-Sanber': r.lsb.onHand, 'Consolidado (sin tránsito)': r.cen.onHand + r.lsb.onHand, 'En tránsito': r.tr, Reservado: r.cen.reserved + r.lsb.reserved, 'Bloqueado/averiado': r.cen.blocked + r.lsb.blocked, Disponible: r.cen.available + r.lsb.available, 'Costo unitario': r.a.cost ?? 'NO VALORIZADO', 'Valor a costo': r.a.value ?? 'NO VALORIZADO', 'Valor a precio de venta': r.a.priceValue ?? 'SIN PRECIO', Estado: r.a.status })) }]);

  return (
    <div className="space-y-4 p-5">
      <PageHead title="Inventario" sub="Catálogo maestro y dos inventarios independientes. El consolidado suma ambos depósitos sin duplicar lo que está en tránsito."
        right={<><Btn onClick={exportStock}><Download size={15} />Exportar Excel</Btn>{can(u, 'importar') && <Btn kind="primary" onClick={() => setImp(true)}><Upload size={15} />Importar Excel / CSV</Btn>}</>} />
      <FilterBar />
      <div className="grid grid-cols-5 gap-3 max-xl:grid-cols-2">
        <Kpi icon={<Boxes size={19} />} label={`Stock físico · ${whName(scope)}`} value={`${n0(ov.onHand)} u.`} sub={`${ov.productsWithStock} productos con stock de ${ov.products}`} />
        <Kpi icon={<ShieldCheck size={19} />} label="Disponible" value={`${n0(ov.available)} u.`} tone="green" sub="físico − reservado − bloqueado" />
        <Kpi icon={<Lock size={19} />} label="Reservado · Bloqueado/averiado" value={`${n0(ov.reserved)} · ${n0(ov.blocked)}`} tone="red" />
        <Kpi icon={<Truck size={19} />} label="En tránsito" value={`${n0(ov.inTransit)} u.`} tone="violet" sub="no se suma a ningún depósito hasta recibirse" />
        <Kpi icon={<Wallet size={19} />} label="Valor a costo · a precio" value={gsShort(ov.value)} tone="green" sub={`a precio de venta: ${gsShort(ov.priceValue)}`} warn={ov.unvalued ? `${ov.unvalued} productos NO VALORIZADOS · ${pct(ov.valuedShare)} valorizado` : undefined} />
      </div>
      <Seg value={tab} onChange={setTab} options={[{ id: 'stock', label: 'Existencias' }, { id: 'pend', label: 'Pendiente de ubicación' }, { id: 'mov', label: 'Movimientos' }, { id: 'imp', label: 'Historial de importaciones' }]} />
      {tab === 'stock' && <Card pad={false}>
        {!rows.length ? <div className="p-5"><Empty title="Todavía no hay inventario">Importá un Excel con el stock de Central y Luque-Sanber para empezar.</Empty></div> :
          <Table dense head={['Código', 'Descripción', 'Categoría', 'Central', 'Luque-Sanber', 'Consolidado', 'Reservado', 'Bloq.', 'Disponible', 'Tránsito', 'Costo u.', 'Valor a costo', 'Estado']}>
            {rows.slice(0, limit).map(({ a, p, cen, lsb, tr, cat }) => (
              <tr key={p.id} className="cursor-pointer hover:bg-brand-50/40" onClick={() => set({ sheet: p.id })}>
                <td className={td + ' font-mono text-brand-700'}>{p.code}</td><td className={td + ' max-w-[240px] truncate font-semibold text-ink-900'}>{p.description}</td><td className={td + ' text-ink-500'}>{cat}</td>
                <td className={tdr}>{n0(cen.onHand)}</td><td className={tdr}>{n0(lsb.onHand)}</td><td className={tdr + ' font-bold'}>{n0(cen.onHand + lsb.onHand)}</td>
                <td className={tdr}>{n0(cen.reserved + lsb.reserved)}</td><td className={tdr + (cen.blocked + lsb.blocked ? ' text-red-600' : '')}>{n0(cen.blocked + lsb.blocked)}</td><td className={tdr}>{n0(cen.available + lsb.available)}</td><td className={tdr}>{tr ? n0(tr) : '—'}</td>
                <td className={tdr + (a.cost === null ? ' text-[11px] font-bold text-amber-600' : '')}>{a.cost === null ? 'NO VALORIZADO' : gs(a.cost)}</td><td className={tdr + ' font-semibold'}>{a.value === null ? '—' : gs(a.value)}</td><td className={td}><StatusBadge s={a.status} /></td>
              </tr>))}
          </Table>}
        {rows.length > limit && <div className="border-t border-ink-100 p-3 text-center"><Btn small onClick={() => setLimit(limit + 300)}>Mostrar más ({rows.length - limit} restantes)</Btn></div>}
      </Card>}
      {tab === 'pend' && <Pending />}
      {tab === 'mov' && <Card pad={false}><Table dense head={['Fecha', 'Tipo', 'Depósito', 'Producto', 'Cantidad', 'Referencia', 'Usuario', 'Nota']}>
        {ds.movements.slice(0, 400).map(m => { const p = ds.products.find(x => x.id === m.productId); return <tr key={m.id}><td className={td}>{fdt(m.date)}</td><td className={td}><Pill>{m.type.replace('_', ' ')}</Pill></td><td className={td}>{whName(m.warehouseId)}</td><td className={td}><span className="font-mono text-brand-700">{p?.code}</span> {p?.description}</td><td className={tdr + (m.qty < 0 ? ' text-red-600' : ' text-emerald-600')}>{m.qty > 0 ? '+' : ''}{n0(m.qty)}</td><td className={td}>{m.ref}</td><td className={td}>{m.user}</td><td className={td + ' text-ink-500'}>{m.note}</td></tr>; })}
      </Table>{!ds.movements.length && <div className="p-5"><Empty title="Sin movimientos registrados" /></div>}</Card>}
      {tab === 'imp' && <Card pad={false}><Table dense head={['Fecha', 'Tipo', 'Archivo', 'Modo', 'Filas', 'Aplicadas', 'Omitidas', 'Advertencias', 'Resultado', 'Usuario']}>
        {ds.imports.map(i => <tr key={i.id}><td className={td}>{fdt(i.date)}</td><td className={td}><Pill tone={i.kind === 'ventas' ? 'violet' : 'brand'}>{i.kind}</Pill></td><td className={td}>{i.fileName}</td><td className={td}>{i.mode}</td><td className={tdr}>{n0(i.rows)}</td><td className={tdr}>{n0(i.applied)}</td><td className={tdr}>{n0(i.skipped)}</td><td className={tdr}>{n0(i.warnings)}</td><td className={td + ' text-ink-500'}>{i.note}</td><td className={td}>{i.user}</td></tr>)}
      </Table>{!ds.imports.length && <div className="p-5"><Empty title="Sin importaciones todavía" /></div>}</Card>}
      {imp && <ImportWizard kind="inventario" onClose={() => setImp(false)} />}
    </div>
  );
}

function Pending() {
  const ds = useStore(s => s.ds); const commit = useStore(s => s.commit); const u = useUser(); const period = usePeriod(); const scope = useStore(s => s.scope);
  const [target, setTarget] = useState<Record<string, string>>({});
  const list = ds.balances.filter(b => !b.locationId && b.qty > 0 && (scope === 'ALL' || b.warehouseId === scope));
  const ctx = useMemo(() => ({ CEN: makeCtx(ds, 'CEN', period), LSB: makeCtx(ds, 'LSB', period) }), [ds, period]);
  if (!list.length) return <Empty title="No hay mercadería pendiente de ubicación">Todo lo registrado tiene una ubicación asignada.</Empty>;
  return <Card pad={false} title="Mercadería sin ubicación registrada" sub="No se ubica en el mapa 3D hasta asignarle una ubicación. Se muestra en el área de recepción.">
    <Table dense head={['Depósito', 'Código', 'Descripción', 'Cantidad', 'Estado', 'Ubicar en']}>
      {list.map(b => { const p = ds.products.find(x => x.id === b.productId)!; const free = ds.locations.filter(l => l.warehouseId === b.warehouseId && !ds.balances.some(x => x.locationId === l.id));
        return <tr key={b.id}><td className={td}>{whName(b.warehouseId)}</td><td className={td + ' font-mono text-brand-700'}>{p.code}</td><td className={td}>{p.description}</td><td className={tdr}>{n0(b.qty)}</td><td className={td}><StatusBadge s={analyze(ctx[b.warehouseId], p).status} /></td>
          <td className={td}>{can(u, 'editar_inventario', b.warehouseId) ? <div className="flex gap-2"><select value={target[b.id] ?? ''} onChange={e => setTarget({ ...target, [b.id]: e.target.value })} className={inputCls + ' !w-36 !py-1 text-xs'}><option value="">Elegir…</option>{free.slice(0, 300).map(l => <option key={l.id} value={l.id}>{l.code}</option>)}</select><Btn small kind="primary" disabled={!target[b.id]} onClick={() => commit(d => relocate(d, b.id, target[b.id], b.qty - b.reserved - b.blocked), 'Ubicado')}><Check size={13} />Ubicar</Btn></div> : <span className="text-[11px] text-ink-400">Sin permiso</span>}</td></tr>; })}
    </Table>
  </Card>;
}
