import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Clock3, DoorOpen, LogOut, Timer, Truck, Undo2 } from 'lucide-react';
import { useStore } from '../data/store';
import { useYardLog } from '../data/yardLog';
import type { Visit, Warehouse, WarehouseId } from '../domain/types';
import { arrive, dayKey, dock, dockMap, dockMs, durWords, leave, plateKey, stateOf, undo, visitStats, waitMs } from '../domain/visits';
import { Btn, Card, Empty, Field, Kpi, Modal, Pill, Seg, Table, inputCls, td, whName } from '../ui/kit';
import { PageHead } from '../ui/Shell';

const hour = (s: string) => new Date(s).toLocaleTimeString('es-PY', { hour: '2-digit', minute: '2-digit', hour12: false });
const startOf = (days: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - days); return d.getTime(); };
const OP = { carga: 'Carga', descarga: 'Descarga' } as const;

/** Muelles de un almacén como botones: libre = se puede elegir; ocupado = muestra quién está. */
function DockPicker({ W, visits, value, onPick, wait }: { W: Warehouse; visits: Visit[]; value: number | null; onPick: (n: number | null) => void; /** ofrece "En espera" */ wait?: boolean }) {
  const m = dockMap(visits, W.id); const cls = (on: boolean) => `h-10 rounded-xl text-[13px] font-bold ring-1 transition-colors ${on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-700 ring-ink-200 hover:ring-brand-400'}`;
  return <div className="flex flex-wrap gap-1.5">
    {wait && <button type="button" aria-pressed={value === null} onClick={() => onPick(null)} className={`${cls(value === null)} px-3`}>En espera</button>}
    {Array.from({ length: W.layout.docks }, (_, i) => i + 1).map(n => { const o = m.get(n);
      return <button type="button" key={n} disabled={!!o} aria-pressed={value === n} aria-label={o ? `Muelle ${n}, ocupado por ${o.plate}` : `Muelle ${n}, libre`} title={o ? `Ocupado por ${o.plate}` : `Muelle ${n} libre`} onClick={() => onPick(n)} className={o ? 'h-10 w-10 cursor-not-allowed rounded-xl bg-ink-100 text-[13px] font-bold text-ink-300 line-through ring-1 ring-ink-200' : `${cls(value === n)} w-10`}>{n}</button>; })}
  </div>;
}

function NewTruck({ whs, visits }: { whs: Warehouse[]; visits: Visit[] }) {
  const act = useYardLog(s => s.act); const [plate, setPlate] = useState(''), [carrier, setCarrier] = useState(''), [wh, setWh] = useState<WarehouseId>('CEN'), [op, setOp] = useState<Visit['op']>('carga'), [dk, setDk] = useState<number | null>(null);
  const W = whs.find(w => w.id === wh)!; const ref = useRef<HTMLInputElement>(null);
  // si el muelle elegido se ocupó mientras tanto (otra pestaña), vuelve a "En espera"
  const taken = dk !== null && dockMap(visits, wh).has(dk); useEffect(() => { if (taken) setDk(null); }, [taken]);
  const known = useMemo(() => { const m = new Map<string, Visit>(); for (const v of visits) if (!m.has(plateKey(v.plate))) m.set(plateKey(v.plate), v); return m; }, [visits]);
  const carriers = useMemo(() => [...new Set(visits.map(v => v.carrier).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [visits]);
  const onPlate = (s: string) => { setPlate(s.toUpperCase()); const k = known.get(plateKey(s)); if (k && !carrier) setCarrier(k.carrier); };
  const send = (e: FormEvent) => { e.preventDefault(); const p = plate.trim();
    if (act(l => arrive(l, W, { plate, carrier, op, dock: dk }), dk ? `${p} al muelle ${dk} de ${W.short}` : `${p} llegó a ${W.short} y queda en espera`)) { setPlate(''); setCarrier(''); setDk(null); ref.current?.focus(); } };
  return <Card title="Llegó un camión">
    <form onSubmit={send} className="grid grid-cols-[minmax(150px,1fr)_minmax(200px,1.5fr)_auto_auto] items-end gap-x-4 gap-y-4 max-xl:grid-cols-2 max-md:grid-cols-1">
      <Field label="Patente"><input ref={ref} value={plate} onChange={e => onPlate(e.target.value)} list="wt-patentes" maxLength={12} autoComplete="off" spellCheck={false} placeholder="ABCD 123" className={`${inputCls} h-11 text-[16px] font-bold uppercase tracking-wide placeholder:font-normal`} /></Field>
      <Field label="Transportista"><input value={carrier} onChange={e => setCarrier(e.target.value)} list="wt-transportistas" maxLength={28} autoComplete="off" placeholder="ALAS si es propio" className={`${inputCls} h-11 text-[14px]`} /></Field>
      <div><div className="mb-1 text-xs font-semibold text-ink-700">Almacén</div><Seg value={wh} onChange={v => { setWh(v); setDk(null); }} options={whs.map(w => ({ id: w.id, label: w.short }))} /></div>
      <div><div className="mb-1 text-xs font-semibold text-ink-700">Operación</div><Seg value={op} onChange={setOp} options={[{ id: 'carga', label: 'Carga' }, { id: 'descarga', label: 'Descarga' }]} /></div>
      <div className="col-span-full flex flex-wrap items-end justify-between gap-4"><div><div className="mb-1 text-xs font-semibold text-ink-700">Muelle de {W.short}</div><DockPicker W={W} visits={visits} value={dk} onPick={setDk} wait /></div>
        <button type="submit" disabled={!plate.trim()} className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-5 text-[14px] font-bold text-white shadow-pill transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-45"><Truck size={17} />{dk ? `Registrar en muelle ${dk}` : 'Registrar llegada'}</button></div>
      <datalist id="wt-patentes">{[...known.values()].slice(0, 200).map(v => <option key={v.id} value={v.plate}>{v.carrier}</option>)}</datalist><datalist id="wt-transportistas">{carriers.map(c => <option key={c} value={c} />)}</datalist>
    </form>
  </Card>;
}

function TruckCard({ v, now, children, onUndo }: { v: Visit; now: number; children: ReactNode; onUndo: () => void }) {
  const s = stateOf(v);
  return <li className="rounded-xl bg-white p-3.5 ring-1 ring-ink-200">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><b className="text-[16px] tracking-wide text-ink-900">{v.plate}</b><Pill tone={v.op === 'carga' ? 'green' : 'amber'}>{OP[v.op]}</Pill></div>
        <div className="mt-0.5 truncate text-[12.5px] text-ink-500">{v.carrier || 'Sin transportista'} · {whName(v.wh)}</div></div>
      {s === 'muelle' && <div className="shrink-0 text-right"><div className="text-[10.5px] font-semibold text-ink-400">Muelle</div><div className="text-[24px] font-light leading-none tabular-nums text-brand-800">{v.dock}</div></div>}
    </div>
    <div className="mt-2 text-[12.5px] text-ink-700">{s === 'espera' ? <>Espera hace <b>{durWords(waitMs(v, now))}</b><span className="text-ink-400"> · llegó {hour(v.arrived)}</span></> : <>En el muelle hace <b>{durWords(dockMs(v, now))}</b><span className="text-ink-400"> · desde {hour(v.docked!)}</span></>}</div>
    <div className="mt-3 flex flex-wrap items-center gap-2">{children}<button onClick={onUndo} title={s === 'muelle' && v.docked !== v.arrived ? 'Vuelve a la espera' : 'Borra este registro'} className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-semibold text-ink-500 hover:bg-ink-100"><Undo2 size={14} />Deshacer</button></div>
  </li>;
}

export function TrucksPage() {
  const whs = useStore(s => s.ds.warehouses); const { visits, live, act, setLive } = useYardLog(); const [now, setNow] = useState(Date.now); const [range, setRange] = useState<'hoy' | 'semana'>('hoy'); const [pick, setPick] = useState<string | null>(null);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(id); }, []); useEffect(() => setNow(Date.now()), [visits]);
  const W = (id: WarehouseId) => whs.find(w => w.id === id)!; const today = startOf(0); const st = visitStats(visits, today); const docks = whs.reduce((a, w) => a + w.layout.docks, 0);
  const wait = visits.filter(v => stateOf(v) === 'espera').sort((a, b) => a.arrived.localeCompare(b.arrived)), busy = visits.filter(v => stateOf(v) === 'muelle').sort((a, b) => a.wh.localeCompare(b.wh) || a.dock! - b.dock!);
  const from = range === 'hoy' ? today : startOf(6), out = visits.filter(v => v.left && Date.parse(v.left) >= from).sort((a, b) => b.left!.localeCompare(a.left!)); const chosen = pick ? wait.find(v => v.id === pick) : undefined;
  const back = (v: Visit) => act(l => undo(l, W(v.wh), v.id), 'Paso deshecho'); const go = (v: Visit) => act(l => leave(l, v.id), v.docked ? `${v.plate} salió del muelle ${v.dock}` : `${v.plate} se fue sin pasar por muelle`);
  return <div className="space-y-4 p-5">
    <PageHead title="Camiones" sub="Registrá cada paso y el mapa lo muestra: entra, atraca y se va." right={<div className="flex items-center gap-2.5"><span className="text-[12px] font-semibold text-ink-500">El mapa muestra</span><Seg value={live ? 'vivo' : 'demo'} onChange={v => setLive(v === 'vivo')} options={[{ id: 'vivo', label: 'Camiones registrados' }, { id: 'demo', label: 'Demostración' }]} /></div>} />
    <NewTruck whs={whs} visits={visits} />
    <div className="grid grid-cols-4 gap-3 max-xl:grid-cols-2 max-sm:grid-cols-1">
      <Kpi icon={<Clock3 size={20} />} label="En espera" value={st.espera} tone="orange" />
      <Kpi icon={<DoorOpen size={20} />} label="Muelles ocupados" value={`${st.muelle} de ${docks}`} />
      <Kpi icon={<Timer size={20} />} label="Espera promedio de hoy" value={<span className="text-[17px]">{durWords(st.wait)}</span>} tone="slate" />
      <Kpi icon={<Timer size={20} />} label="Tiempo en muelle de hoy" value={<span className="text-[17px]">{durWords(st.serv)}</span>} tone="slate" />
    </div>
    <div className="grid grid-cols-2 items-start gap-4 max-lg:grid-cols-1">
      <Card title={`En espera (${wait.length})`}>{wait.length ? <ul className="space-y-2.5">{wait.map(v => <TruckCard key={v.id} v={v} now={now} onUndo={() => back(v)}><Btn kind="primary" onClick={() => setPick(v.id)}><DoorOpen size={15} />Pasar a muelle</Btn><Btn onClick={() => go(v)}>Se fue</Btn></TruckCard>)}</ul> : <Empty title="Nadie espera">Los camiones que llegan sin muelle asignado aparecen acá.</Empty>}</Card>
      <Card title={`En muelle (${busy.length})`}>{busy.length ? <ul className="space-y-2.5">{busy.map(v => <TruckCard key={v.id} v={v} now={now} onUndo={() => back(v)}><Btn kind="primary" onClick={() => go(v)}><LogOut size={15} />Salió</Btn></TruckCard>)}</ul> : <Empty title="Todos los muelles están libres">Elegí un muelle al registrar un camión o pasalo desde la espera.</Empty>}</Card>
    </div>
    <Card pad={false} title={`Salieron (${out.length})`} right={<Seg value={range} onChange={setRange} options={[{ id: 'hoy', label: 'Hoy' }, { id: 'semana', label: 'Últimos 7 días' }]} />}>
      {out.length ? <Table head={['Patente', 'Transportista', 'Almacén', 'Operación', 'Llegó', 'Muelle', 'Salió', 'Espera', 'En muelle', '']}>{out.slice(0, 300).map(v => <tr key={v.id}>
        <td className={`${td} whitespace-nowrap font-bold text-ink-900`}>{v.plate}</td><td className={td}>{v.carrier || '—'}</td><td className={td}>{whName(v.wh)}</td><td className={td}>{OP[v.op]}</td><td className={`${td} whitespace-nowrap tabular-nums`}>{dayKey(v.arrived) === dayKey(now) ? '' : new Date(v.arrived).toLocaleDateString('es-PY', { day: '2-digit', month: '2-digit' }) + ' '}{hour(v.arrived)}</td>
        <td className={td}>{v.docked ? v.dock : 'Sin muelle'}</td><td className={`${td} whitespace-nowrap tabular-nums`}>{hour(v.left!)}</td><td className={td}>{durWords(waitMs(v))}</td><td className={td}>{v.docked ? durWords(dockMs(v)) : '—'}</td>
        <td className={`${td} text-right`}><button onClick={() => back(v)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-ink-500 hover:bg-ink-100"><Undo2 size={14} />Deshacer</button></td></tr>)}</Table>
        : <div className="p-5 pt-2"><Empty title={range === 'hoy' ? 'Hoy todavía no salió ningún camión' : 'Sin salidas en los últimos 7 días'} /></div>}
    </Card>
    <p className="px-1 text-[11.5px] text-ink-400">El registro queda guardado en este navegador. El recorrido del montacargas en el mapa es ilustrativo.</p>
    {chosen && <Modal title={`${chosen.plate} pasa a muelle`} sub={`${whName(chosen.wh)} · ${OP[chosen.op]}`} onClose={() => setPick(null)}><div className="mb-2 text-[13px] text-ink-700">Elegí un muelle libre</div><DockPicker W={W(chosen.wh)} visits={visits} value={null} onPick={n => { if (n && act(l => dock(l, W(chosen.wh), chosen.id, n), `${chosen.plate} al muelle ${n}`)) setPick(null); }} /></Modal>}
  </div>;
}
