import { useMemo, useState } from 'react';
import { Download, Upload, Check } from 'lucide-react';
import { useStore, useUser, usePeriod } from '../data/store';
import { useOverview } from '../data/hooks';
import { stockOf, inTransitOf, can, makeCtx, analyze } from '../domain/calc';
import { relocate } from '../domain/ops';
import { exportXlsx } from '../data/importers';
import { Btn, Card, Kpi, Seg, StatusBadge, Table, gs, gsShort, n0, td, tdr, fdt, inputCls, Empty, Pill, pct, Prod, Code, Na, NoVal, Wh, whName } from '../ui/kit';
import { PageHead } from '../ui/Shell';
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
          <Table r={[2, 3, 4, 5, 6, 7]} head={['Producto', 'Categoría', 'Central', 'Luque-Sanber', 'Total', 'Disponible', 'Tránsito', 'Valor', 'Estado']}>
            {rows.slice(0, limit).map(({ a, p, cen, lsb, tr, cat }) => { const res = cen.reserved + lsb.reserved, blk = cen.blocked + lsb.blocked; return (
              <tr key={p.id} className="cursor-pointer" onClick={() => set({ sheet: p.id })}>
                <td className={td}><Prod code={p.code} name={p.description} /></td><td className={td}>{cat ? <Pill>{cat}</Pill> : <Na />}</td>
                <td className={tdr}>{n0(cen.onHand)}</td><td className={tdr}>{n0(lsb.onHand)}</td><td className={tdr + ' text-brand-700'}>{n0(cen.onHand + lsb.onHand)}</td>
                <td className={tdr} title={res || blk ? `Reservado ${n0(res)} · Bloqueado ${n0(blk)}` : undefined}>{n0(cen.available + lsb.available)}{blk > 0 && <i className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-red-500 align-middle" />}</td>
                <td className={tdr}>{tr ? n0(tr) : <span className="text-ink-300">—</span>}</td>
                <td className={tdr}>{a.value === null ? <NoVal /> : gs(a.value)}</td><td className={td}><StatusBadge s={a.status} /></td>
              </tr>); })}
          </Table>}
        {rows.length > limit && <div className="border-t border-ink-100 p-3 text-center"><Btn small onClick={() => setLimit(limit + 300)}>Mostrar más ({rows.length - limit} restantes)</Btn></div>}
      </Card>}
      {tab === 'pend' && <Pending />}
      {tab === 'mov' && <Card pad={false}><Table r={[4]} head={['Fecha', 'Tipo', 'Depósito', 'Producto', 'Cantidad', 'Ref.', 'Usuario']}>
        {ds.movements.slice(0, 400).map(m => { const p = ds.products.find(x => x.id === m.productId); return <tr key={m.id} title={m.note || undefined}><td className={td + ' whitespace-nowrap text-ink-500'}>{fdt(m.date)}</td><td className={td}><Pill tone="brand">{m.type.replace('_', ' ')}</Pill></td><td className={td}><Wh w={m.warehouseId} /></td><td className={td}>{p ? <Prod code={p.code} name={p.description} w="max-w-[220px]" /> : <Na />}</td><td className={tdr}><Pill tone={m.qty < 0 ? 'red' : 'green'}>{m.qty > 0 ? '+' : ''}{n0(m.qty)}</Pill></td><td className={td}>{m.ref ? <Code c={m.ref} /> : <span className="text-ink-300">—</span>}</td><td className={td + ' text-ink-500'}>{m.user}</td></tr>; })}
      </Table>{!ds.movements.length && <div className="p-5"><Empty title="Sin movimientos registrados" /></div>}</Card>}
      {tab === 'imp' && <Card pad={false}><Table r={[3]} head={['Fecha', 'Tipo', 'Archivo', 'Filas', 'Resultado', 'Usuario']}>
        {ds.imports.map(i => <tr key={i.id} title={[i.mode, i.note].filter(Boolean).join(' · ') || undefined}><td className={td + ' whitespace-nowrap text-ink-500'}>{fdt(i.date)}</td><td className={td}><Pill tone={i.kind === 'ventas' ? 'violet' : 'brand'}>{i.kind}</Pill></td><td className={td + ' max-w-[220px] truncate font-semibold text-ink-900'}>{i.fileName}</td><td className={tdr}>{n0(i.rows)}</td>
          <td className={td}><span className="flex gap-1"><Pill tone="green" dot>{n0(i.applied)} ok</Pill>{i.skipped > 0 && <Pill>{n0(i.skipped)} omit.</Pill>}{i.warnings > 0 && <Pill tone="amber">{n0(i.warnings)} aviso{i.warnings > 1 ? 's' : ''}</Pill>}</span></td><td className={td + ' text-ink-500'}>{i.user}</td></tr>)}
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
  return <Card pad={false} title="Sin ubicación" sub="Se ve en la playa de recepción del mapa 3D hasta que se le asigne una ubicación.">
    <Table r={[2]} head={['Depósito', 'Producto', 'Cantidad', 'Estado', 'Ubicar en']}>
      {list.map(b => { const p = ds.products.find(x => x.id === b.productId)!; const free = ds.locations.filter(l => l.warehouseId === b.warehouseId && !ds.balances.some(x => x.locationId === l.id));
        return <tr key={b.id}><td className={td}><Wh w={b.warehouseId} /></td><td className={td}><Prod code={p.code} name={p.description} /></td><td className={tdr}>{n0(b.qty)}</td><td className={td}><StatusBadge s={analyze(ctx[b.warehouseId], p).status} /></td>
          <td className={td}>{can(u, 'editar_inventario', b.warehouseId) ? <div className="flex gap-2"><select value={target[b.id] ?? ''} onChange={e => setTarget({ ...target, [b.id]: e.target.value })} className={inputCls + ' !w-36 !py-1 text-xs'}><option value="">Elegir…</option>{free.slice(0, 300).map(l => <option key={l.id} value={l.id}>{l.code}</option>)}</select><Btn small kind="primary" disabled={!target[b.id]} onClick={() => commit(d => relocate(d, b.id, target[b.id], b.qty - b.reserved - b.blocked), 'Ubicado')}><Check size={13} />Ubicar</Btn></div> : <span className="text-[11px] text-ink-400">Sin permiso</span>}</td></tr>; })}
    </Table>
  </Card>;
}
