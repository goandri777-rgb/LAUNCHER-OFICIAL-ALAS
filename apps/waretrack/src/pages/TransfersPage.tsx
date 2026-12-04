import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Download } from 'lucide-react';
import { useStore, useUser } from '../data/store';
import { createTransfer, advanceTransfer, receiveTransfer, FLOW } from '../domain/ops';
import { stockOf, committedOut, can, TRANSIT } from '../domain/calc';
import type { Transfer, TransferStatus, WarehouseId } from '../domain/types';
import { TRANSFER_STATUS } from '../domain/types';
import { exportXlsx } from '../data/importers';
import { Btn, Card, Field, Modal, Pill, Table, inputCls, n0, td, tdr, whName, fdate, fdt, Empty } from '../ui/kit';
import { PageHead } from '../ui/Shell';
import { TransferCard } from './MapPage';
import { Banner } from './ImportWizard';

const tone = (s: TransferStatus) => (s === 'diferencias' ? 'amber' : s === 'cancelado' ? 'red' : ['recibido', 'finalizado'].includes(s) ? 'green' : TRANSIT.includes(s) ? 'brand' : 'slate') as 'amber';

export function TransfersPage() {
  const ds = useStore(s => s.ds); const draft = useStore(s => s.transferDraft); const set = useStore(s => s.set); const u = useUser();
  const [form, setForm] = useState(false); const [open, setOpen] = useState<string | null>(null); const [f, setF] = useState<'activos' | 'todos'>('activos');
  useEffect(() => { if (draft) setForm(true); }, [draft]);
  const list = ds.transfers.filter(t => f === 'todos' || !['finalizado', 'cancelado'].includes(t.status));
  const exp = () => exportXlsx('traslados.xlsx', [{ name: 'Traslados', rows: ds.transfers.flatMap(t => t.items.map(i => ({ Número: t.number, Fecha: t.date, Origen: whName(t.origin), Destino: whName(t.dest), Estado: TRANSFER_STATUS[t.status], Código: ds.products.find(p => p.id === i.productId)?.code, Cantidad: i.qty, Recibido: i.received ?? '', Averiado: i.damaged ?? '', Responsable: t.responsible, Chofer: t.driver, Vehículo: ds.trucks.find(x => x.id === t.truckId)?.plate ?? '' }))) }]);
  return (
    <div className="space-y-4 p-5">
      <PageHead title="Traslados" sub="Entre Central y Luque-Sanber. Al despachar, la mercadería sale del origen y queda en tránsito; entra al destino recién al confirmar la recepción."
        right={<><Btn onClick={exp}><Download size={15} />Exportar</Btn>{can(u, 'traslado') && <Btn kind="primary" onClick={() => setForm(true)}><Plus size={15} />Nuevo traslado</Btn>}</>} />
      <div className="inline-flex rounded-xl bg-ink-100 p-1">{(['activos', 'todos'] as const).map(x => <button key={x} onClick={() => setF(x)} className={`rounded-lg px-3 py-1.5 text-[12.5px] font-semibold ${f === x ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-500'}`}>{x === 'activos' ? 'Activos' : 'Todos'}</button>)}</div>
      <Card pad={false}>
        {!list.length ? <div className="p-5"><Empty title="No hay traslados">Creá uno nuevo o iniciá uno desde Inteligencia de stock.</Empty></div> :
          <Table head={['Número', 'Fecha', 'Origen → destino', 'Productos', 'Unidades', 'Vehículo / chofer', 'Responsable', 'Estado']}>
            {list.map(t => <tr key={t.id} className="cursor-pointer hover:bg-ink-50" onClick={() => setOpen(t.id)}>
              <td className={td + ' font-bold text-brand-700'}>{t.number}</td><td className={td}>{fdate(t.date)}</td><td className={td + ' font-semibold'}>{whName(t.origin)} → {whName(t.dest)}</td><td className={tdr}>{t.items.length}</td><td className={tdr}>{n0(t.items.reduce((a, i) => a + i.qty, 0))}</td>
              <td className={td}>{ds.trucks.find(x => x.id === t.truckId)?.plate ?? '—'} · {t.driver || '—'}</td><td className={td}>{t.responsible}</td><td className={td}><Pill tone={tone(t.status)}>{TRANSFER_STATUS[t.status]}</Pill></td>
            </tr>)}
          </Table>}
      </Card>
      {form && <TransferForm onClose={() => { setForm(false); set({ transferDraft: null }); }} />}
      {open && <TransferDetail id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function TransferForm({ onClose }: { onClose: () => void }) {
  const ds = useStore(s => s.ds); const draft = useStore(s => s.transferDraft); const commit = useStore(s => s.commit); const u = useUser();
  const [origin, setOrigin] = useState<WarehouseId>(draft?.origin ?? 'CEN'); const dest: WarehouseId = origin === 'CEN' ? 'LSB' : 'CEN';
  const [items, setItems] = useState(draft?.items ?? [{ productId: '', qty: 0 }]);
  const [resp, setResp] = useState(''); const [truck, setTruck] = useState(''); const [driver, setDriver] = useState(''); const [notes, setNotes] = useState(draft ? 'Sugerido por Inteligencia de stock' : '');
  const [confirm, setConfirm] = useState(false);
  const free = (pid: string) => stockOf(ds.balances, pid, origin).available - committedOut(ds, pid, origin);
  const prods = useMemo(() => ds.products.filter(p => stockOf(ds.balances, p.id, origin).available > 0), [ds, origin]);
  const valid = items.length > 0 && items.every(i => i.productId && i.qty > 0 && Number.isInteger(i.qty) && i.qty <= free(i.productId)) && can(u, 'traslado', origin);
  const save = () => { if (commit(d => createTransfer(d, { origin, dest, items, responsible: resp, truckId: truck || null, driver, notes }), 'Traslado creado (pendiente)')) onClose(); };
  return (
    <Modal wide title="Nuevo traslado" sub="Queda en estado Pendiente. No mueve stock hasta despacharlo." onClose={onClose}
      footer={<>{!confirm ? <Btn kind="primary" disabled={!valid} onClick={() => setConfirm(true)}>Revisar y confirmar</Btn> : <><Btn onClick={() => setConfirm(false)}>Volver</Btn><Btn kind="primary" onClick={save}>Confirmar traslado</Btn></>}</>}>
      {!can(u, 'traslado', origin) && <div className="mb-3"><Banner tone="red">Tu perfil no puede crear traslados desde {whName(origin)}.</Banner></div>}
      {confirm ? <div className="space-y-2 text-[13px]"><p><b>{whName(origin)} → {whName(dest)}</b> · {items.length} productos · {n0(items.reduce((a, i) => a + i.qty, 0))} unidades.</p>{items.map(i => { const p = ds.products.find(x => x.id === i.productId)!; return <div key={i.productId}>{p.code} · {p.description}: <b>{n0(i.qty)}</b></div>; })}<p className="text-ink-500">¿Confirmás la creación del traslado?</p></div> : <>
        <div className="grid grid-cols-3 gap-3 max-md:grid-cols-1">
          <Field label="Origen"><select value={origin} onChange={e => { setOrigin(e.target.value as WarehouseId); setItems([{ productId: '', qty: 0 }]); }} className={inputCls}><option value="CEN">Depósito Central</option><option value="LSB">Depósito Luque-Sanber</option></select></Field>
          <Field label="Destino"><input value={whName(dest)} disabled className={inputCls} /></Field>
          <Field label="Responsable"><input value={resp} onChange={e => setResp(e.target.value)} className={inputCls} list="emps" /><datalist id="emps">{ds.employees.map(e => <option key={e.id} value={e.name} />)}</datalist></Field>
          <Field label="Vehículo"><select value={truck} onChange={e => { setTruck(e.target.value); const t = ds.trucks.find(x => x.id === e.target.value); if (t && !driver) setDriver(t.driver); }} className={inputCls}><option value="">— sin asignar —</option>{ds.trucks.map(t => <option key={t.id} value={t.id}>{t.plate} · {t.carrier}</option>)}</select></Field>
          <Field label="Chofer"><input value={driver} onChange={e => setDriver(e.target.value)} className={inputCls} /></Field>
          <Field label="Observaciones"><input value={notes} onChange={e => setNotes(e.target.value)} className={inputCls} /></Field>
        </div>
        <div className="mt-4 space-y-2">
          <div className="text-[13px] font-bold text-ink-900">Productos</div>
          {items.map((it, i) => { const fr = it.productId ? free(it.productId) : 0; return (
            <div key={i} className="flex items-center gap-2">
              <select value={it.productId} onChange={e => setItems(items.map((x, j) => (j === i ? { ...x, productId: e.target.value } : x)))} className={inputCls + ' flex-1'}><option value="">Elegir producto…</option>{prods.map(p => <option key={p.id} value={p.id}>{p.code} · {p.description}</option>)}</select>
              <input type="number" min={1} value={it.qty || ''} onChange={e => setItems(items.map((x, j) => (j === i ? { ...x, qty: Math.floor(+e.target.value) } : x)))} className={inputCls + ' !w-28 text-right' + (it.qty > fr ? ' ring-red-400' : '')} placeholder="Cantidad" />
              <span className={`w-36 text-[11.5px] ${it.qty > fr ? 'font-bold text-red-600' : 'text-ink-500'}`}>{it.productId ? `${n0(Math.max(0, fr))} libres` : ''}</span>
              <button onClick={() => setItems(items.filter((_, j) => j !== i))} className="rounded-lg p-2 text-ink-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
            </div>); })}
          <Btn small onClick={() => setItems([...items, { productId: '', qty: 0 }])}><Plus size={13} />Agregar producto</Btn>
        </div>
      </>}
    </Modal>
  );
}

function TransferDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const ds = useStore(s => s.ds); const commit = useStore(s => s.commit); const u = useUser(); const t = ds.transfers.find(x => x.id === id) as Transfer;
  const [rec, setRec] = useState<Record<string, { received: number; damaged: number }>>(() => Object.fromEntries(t.items.map(i => [i.productId, { received: i.qty, damaged: 0 }])));
  const [note, setNote] = useState('');
  const idx = FLOW.indexOf(t.status); const next = idx >= 0 && idx < FLOW.length - 1 ? FLOW[idx + 1] : null;
  const canNext = next && (idx < FLOW.indexOf('despachado') ? can(u, 'traslado', t.origin) : can(u, 'recibir', t.dest));
  const receiving = ['transito', 'recepcion'].includes(t.status);
  return (
    <Modal wide title={`Traslado ${t.number}`} sub={`${whName(t.origin)} → ${whName(t.dest)} · creado ${fdate(t.date)}`} onClose={onClose}
      footer={<>
        {['pendiente', 'preparacion', 'listo'].includes(t.status) && can(u, 'traslado', t.origin) && <Btn kind="danger" onClick={() => commit(d => advanceTransfer(d, id, 'cancelado'), 'Traslado cancelado')}>Cancelar traslado</Btn>}
        {next && canNext && <Btn kind="primary" onClick={() => commit(d => advanceTransfer(d, id, next), `Estado: ${TRANSFER_STATUS[next]}`)}>Pasar a «{TRANSFER_STATUS[next]}»{next === 'despachado' ? ' (descuenta del origen)' : ''}</Btn>}
        {receiving && can(u, 'recibir', t.dest) && <Btn kind="primary" onClick={() => commit(d => receiveTransfer(d, id, Object.entries(rec).map(([productId, v]) => ({ productId, ...v })), note), 'Recepción registrada')}>Confirmar recepción</Btn>}
        {['recibido', 'diferencias'].includes(t.status) && can(u, 'recibir', t.dest) && <Btn kind="primary" onClick={() => commit(d => advanceTransfer(d, id, 'finalizado'), 'Traslado finalizado')}>Finalizar</Btn>}
      </>}>
      <div className="grid grid-cols-[260px_1fr] gap-6 max-md:grid-cols-1">
        <TransferCard t={t} />
        <div className="space-y-4">
          <Table dense head={['Producto', 'Enviado', ...(receiving || t.items[0].received !== null ? ['Recibido', 'Averiado', 'Diferencia'] : [])]}>
            {t.items.map(i => { const p = ds.products.find(x => x.id === i.productId)!; const r = rec[i.productId];
              return <tr key={i.productId}><td className={td}><span className="font-mono text-[11px] text-brand-700">{p.code}</span> {p.description}</td><td className={tdr + ' font-bold'}>{n0(i.qty)}</td>
                {receiving ? <>
                  <td className={tdr}><input type="number" min={0} value={r.received} onChange={e => setRec({ ...rec, [i.productId]: { ...r, received: Math.max(0, Math.floor(+e.target.value)) } })} className="w-20 rounded-lg bg-ink-50 px-2 py-1 text-right ring-1 ring-ink-200" /></td>
                  <td className={tdr}><input type="number" min={0} value={r.damaged} onChange={e => setRec({ ...rec, [i.productId]: { ...r, damaged: Math.max(0, Math.floor(+e.target.value)) } })} className="w-20 rounded-lg bg-ink-50 px-2 py-1 text-right ring-1 ring-ink-200" /></td>
                  <td className={tdr + (r.received !== i.qty ? ' font-bold text-amber-600' : ' text-ink-400')}>{r.received - i.qty > 0 ? '+' : ''}{n0(r.received - i.qty)}</td>
                </> : i.received !== null ? <><td className={tdr}>{n0(i.received)}</td><td className={tdr}>{n0(i.damaged ?? 0)}</td><td className={tdr + (i.received !== i.qty ? ' font-bold text-amber-600' : '')}>{n0(i.received - i.qty)}</td></> : null}
              </tr>; })}
          </Table>
          {receiving && <Field label="Observación de recepción"><input value={note} onChange={e => setNote(e.target.value)} className={inputCls} placeholder="Faltantes, sobrantes, averías…" /></Field>}
          {receiving && <p className="text-[11.5px] text-ink-500">Lo recibido entra al destino como «pendiente de ubicación». Lo averiado entra bloqueado. Las diferencias quedan registradas en movimientos.</p>}
          <div><div className="mb-1 text-[13px] font-bold text-ink-900">Historial</div>{t.history.map((h, i) => <div key={i} className="text-[12px] text-ink-600">{fdt(h.date.length > 10 ? h.date : h.date + 'T12:00:00')} · <b>{TRANSFER_STATUS[h.status]}</b> · {h.user}{h.note ? ` · ${h.note}` : ''}</div>)}</div>
          <div className="text-[12px] text-ink-500">Responsable: {t.responsible || '—'} · Vehículo: {ds.trucks.find(x => x.id === t.truckId)?.plate ?? '—'} · Chofer: {t.driver || '—'} · {t.notes}</div>
        </div>
      </div>
    </Modal>
  );
}
