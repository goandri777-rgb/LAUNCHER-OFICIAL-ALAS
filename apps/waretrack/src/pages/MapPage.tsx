import { useEffect, useMemo, useState } from 'react';
import { Boxes as BoxesIcon, ClipboardList, Eye, EyeOff, Home, Layers3, Minus, Plus, RotateCcw, RotateCw, Truck, Forklift as ForkliftIcon, ArrowRight, Check, MapPin, DoorOpen, Clock3, User as UserIcon, Play, Pause, Camera, Undo2 } from 'lucide-react';
import { forgetCamView, useCamViews } from '../scene/camView';
import { WarehouseScene, type CamCmd } from '../scene/Scene';
import { useStore, usePeriod } from '../data/store';
import { useStatusMaps } from '../data/hooks';
import { analyze, makeCtx, STATUS_META, TRANSIT, COMMITTED, can, type StockStatus } from '../domain/calc';
import { relocate, FLOW } from '../domain/ops';
import type { WarehouseId, Transfer, Truck as TruckT, Dataset } from '../domain/types';
import { TRANSFER_STATUS, WORK_STATUS } from '../domain/types';
import { Btn, StatusBadge, cov, gs, n0, n1, rot, whName, inputCls, Pill } from '../ui/kit';
import { useUser } from '../data/store';
import { Count, Enter, Meter, useBump, useSlidePill } from '../ui/motion';
import { ARRIVING, PHASE_LABEL, PHASE_TONE, inWords, opForklifts, truckSim, useSimTick, useSimPlaying, simPlay, simPause, simRestart, type TruckSim } from '../scene/sim';

const FILTERS: StockStatus[] = ['SOBRESTOCK', 'BAJA', 'SIN_MOVIMIENTO', 'ALTA', 'CRITICO'];

/** Controles de cámara. Con scope: "Guardar vista" deja la cámara actual como inicio de esa vista (general o depósito)
 *  y, si hay una guardada, "Volver al inicio original" la borra. */
export function SceneControls({ onCmd, scope }: { onCmd: (k: CamCmd['kind']) => void; scope?: string }) {
  const saved = !!useCamViews()[scope ?? ''] && !!scope; const [ok, setOk] = useState(false);
  useEffect(() => { if (!ok) return; const t = setTimeout(() => setOk(false), 1800); return () => clearTimeout(t); }, [ok]);
  const cls = 'grid h-9 w-9 place-items-center rounded-lg transition active:scale-95';
  const b = (k: CamCmd['kind'], icon: React.ReactNode, t: string) => <button key={k} title={t} aria-label={t} onClick={() => onCmd(k)} className={`${cls} text-ink-700 hover:bg-ink-100`}>{icon}</button>;
  return <div data-anim className="flex flex-col gap-0.5 rounded-2xl bg-white/95 p-1 shadow-card ring-1 ring-ink-200">{b('in', <Plus size={17} />, 'Acercar')}{b('out', <Minus size={17} />, 'Alejar')}{b('left', <RotateCcw size={16} />, 'Girar a la izquierda')}{b('right', <RotateCw size={16} />, 'Girar a la derecha')}{b('reset', <Home size={16} />, saved ? 'Volver a la vista guardada' : 'Volver al inicio')}
    {scope && <>
      <span className="mx-2 my-0.5 h-px bg-ink-200" />
      <button title={ok ? 'Vista guardada' : 'Guardar esta vista como inicio'} aria-label="Guardar esta vista como inicio" onClick={() => { onCmd('save'); setOk(true); }} className={`${cls} ${ok ? 'bg-emerald-50 text-emerald-600' : 'text-ink-700 hover:bg-ink-100'}`}>{ok ? <Check size={16} /> : <Camera size={16} />}</button>
      {saved && <button title="Volver al inicio original (borra la vista guardada)" aria-label="Volver al inicio original" onClick={() => forgetCamView(scope)} className={`${cls} text-ink-500 hover:bg-ink-100`}><Undo2 size={16} /></button>}
    </>}
  </div>;
}

/** Controles de la simulación DEMO: iniciar / pausar / reiniciar. En pausa la escena deja de redibujarse. */
function SimControls() {
  const playing = useSimPlaying(); const ref = useSlidePill(playing);
  const b = (on: () => void, icon: React.ReactNode, t: string, active = false) => <button title={t} aria-label={t} data-active={active} onClick={on} className={`relative grid h-8 w-8 place-items-center rounded-lg transition-colors active:scale-95 ${active ? 'text-white' : 'text-ink-700 hover:bg-ink-100'}`}>{icon}</button>;
  return <div ref={ref as React.RefObject<HTMLDivElement>} data-anim className="relative flex items-center gap-1 rounded-2xl bg-white/95 p-1 pl-2.5 shadow-card ring-1 ring-ink-200">
    <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-lg bg-brand-600" />
    <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-amber-600">Simulación DEMO</span>
    {b(simPlay, <Play size={15} />, 'Iniciar', playing)}{b(simPause, <Pause size={15} />, 'Pausar', !playing)}{b(simRestart, <RotateCcw size={15} />, 'Reiniciar el ciclo')}
  </div>;
}

/** Depósito al que pertenece un objeto seleccionable (para viajar con la cámara). */
export function whOf(ds: Dataset, k: string): WarehouseId | null {
  const [kind, id, n] = k.split(':');
  if (kind === 'truck') return ds.trucks.find(t => t.id === id)?.status === 'en_ruta' ? null : ds.trucks.find(t => t.id === id)?.warehouseId ?? null;
  if (kind === 'fork') return ds.forklifts.find(f => f.id === id)?.warehouseId ?? null;
  if (kind === 'dock' || kind === 'site' || kind === 'pend') return (id as WarehouseId) ?? null;
  if (kind === 'loc') return ds.locations.find(l => l.id === id)?.warehouseId ?? null;
  void n; return null;
}
const simOf = (ds: Dataset, t: TruckT) => truckSim(t, ds);

export function MapPage() {
  const ds = useStore(s => s.ds); const scope = useStore(s => s.scope); const set = useStore(s => s.set); const sel = useStore(s => s.mapSel);
  const status = useStatusMaps();
  const [intel, setIntel] = useState(false); const [interior, setInterior] = useState(false);
  const [visible, setVisible] = useState<Set<StockStatus> | null>(null);
  const [cmd, setCmd] = useState<CamCmd>({ n: 0, kind: 'reset' });
  const highlight = useMemo(() => new Set(ds.transfers.filter(t => COMMITTED.includes(t.status)).flatMap(t => t.items.map(i => `${t.origin}|${i.productId}`))), [ds.transfers]);
  const onSelect = (k: string | null) => {
    if (!k) return set({ mapSel: null });
    if (k.startsWith('site:')) { const wh = k.slice(5) as WarehouseId; if (scope !== wh) return set({ scope: wh, mapSel: null }); }
    set({ mapSel: k });
  };
  useEffect(() => () => set({ mapSel: null }), [set]);
  const single = scope !== 'ALL';
  const toggle = (s: StockStatus) => setVisible(v => { const n = new Set(v ?? []); n.has(s) ? n.delete(s) : n.add(s); return n.size ? n : null; });
  const panelKey = sel ?? (single ? 'site' : 'all');

  return (
    <div className="relative h-full min-h-[640px] overflow-hidden">
      <div className="absolute inset-0 isolate"><WarehouseScene ds={ds} scope={scope} intel={intel} interior={interior} visible={visible} status={status} selected={sel} onSelect={onSelect} cmd={cmd} highlight={highlight} panelRight={372} panelBottom={150} panelTop={196} /></div>
      <TopCards />
      {/* capa de inteligencia */}
      <div className="absolute left-4 top-[204px] flex max-w-[calc(100%-760px)] flex-col items-start gap-2 max-xl:max-w-none"><div className="flex items-center gap-2">{ds.mode === 'demo' && <SimControls />}{single && 
        <div data-anim className="flex items-center gap-1 rounded-2xl bg-white/95 p-1 shadow-card ring-1 ring-ink-200">
          <button onClick={() => { const on = !intel; setIntel(on); if (on) setInterior(true); }} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-bold transition ${intel ? 'bg-brand-600 text-white' : 'text-ink-700 hover:bg-ink-100'}`}><Layers3 size={15} />Mapa de inteligencia</button>
          <button onClick={() => setInterior(!interior)} className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-bold text-ink-700 hover:bg-ink-100">{interior ? <EyeOff size={15} /> : <Eye size={15} />}{interior ? 'Ver techo' : 'Ver interior'}</button>
        </div>}</div>
        {single && intel && interior && <Enter k="chips" stagger={false} className="flex flex-wrap gap-1.5"><div className="contents">
          {FILTERS.map(s => { const m = STATUS_META[s]; const on = !visible || visible.has(s);
            return <button key={s} onClick={() => toggle(s)} className={`flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11.5px] font-semibold shadow-sm ring-1 transition ${visible?.has(s) ? 'ring-2' : 'ring-ink-200'} ${on ? '' : 'opacity-45'}`} style={visible?.has(s) ? { boxShadow: `0 0 0 2px ${m.color}` } : undefined}><i className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.label}</button>; })}
          <span className="flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11.5px] font-semibold text-ink-500 shadow-sm ring-1 ring-ink-200"><i className="h-2.5 w-2.5 rounded-full bg-[#5B86F5]" />En traslado</span>
          {visible && <button onClick={() => setVisible(null)} className="rounded-full bg-ink-900 px-2.5 py-1 text-[11.5px] font-semibold text-white">Mostrar todo</button>}
        </div></Enter>}
      </div>
      <div className="absolute right-[372px] top-[124px] max-xl:right-4 max-xl:top-[204px]"><SceneControls scope={scope} onCmd={k => setCmd(c => ({ n: c.n + 1, kind: k }))} /></div>
      <aside data-anim className="absolute right-4 top-[124px] max-h-[calc(100%-140px)] w-[344px] overflow-y-auto rounded-2xl bg-white/95 shadow-card ring-1 ring-ink-200 max-xl:hidden">
        <Enter k={panelKey} from="right">
          {sel ? <Inspector k={sel} onClose={() => set({ mapSel: null })} /> : single ? <SitePanel wh={scope as WarehouseId} /> : <OverviewPanel />}
        </Enter>
      </aside>
      <div className="pointer-events-none absolute bottom-4 left-4 right-[372px] flex items-end gap-3 max-xl:right-4 [&>*]:pointer-events-auto">
        <Tracking />
        <OpsDesk />
      </div>
    </div>
  );
}

const CountUp = ({ v, fmt = n0 }: { v: number; fmt?: (n: number) => string }) => <Count v={v} fmt={fmt} />;

function TopCards() {
  const ds = useStore(s => s.ds); const scope = useStore(s => s.scope); useSimTick(ds.mode === 'demo');
  const inS = (w: WarehouseId) => scope === 'ALL' || w === scope;
  const units = ds.balances.reduce((a, b) => a + (inS(b.warehouseId) ? b.qty : 0), 0);
  const locs = ds.locations.filter(l => inS(l.warehouseId)).length; const used = new Set(ds.balances.filter(b => b.locationId && inS(b.warehouseId)).map(b => b.locationId)).size;
  const docked = ds.trucks.filter(t => inS(t.warehouseId) && t.status === 'en_muelle' && t.dock).map(t => simOf(ds, t));
  const onSite = docked.filter(s => s.phase !== 'fuera').length; const arriving = docked.filter(s => ARRIVING.includes(s.phase)).length;
  const trf = ds.transfers.filter(t => !['finalizado', 'cancelado'].includes(t.status) && (inS(t.origin) || inS(t.dest)));
  const transit = trf.filter(t => TRANSIT.includes(t.status)).length;
  const card = (icon: React.ReactNode, l: string, v: React.ReactNode, s: React.ReactNode, extra = '') => <div data-anim className={`flex items-center gap-3 rounded-2xl bg-white/95 px-3.5 py-2.5 shadow-card ring-1 ring-ink-200 ${extra}`}><span className="grid h-10 w-10 place-items-center rounded-xl wt-icon text-brand-600">{icon}</span><span><span className="block text-[11px] font-semibold text-ink-500">{l}</span><span className="block text-[19px] font-extrabold leading-tight text-ink-900">{v}</span><span className="block text-[10.5px] text-ink-400">{s}</span></span></div>;
  return <div className="pointer-events-none absolute left-4 top-[124px] flex gap-2.5 [&>*]:pointer-events-auto max-xl:hidden">
    {card(<BoxesIcon size={19} />, 'Stock en depósito', <CountUp v={units} />, <>unidades · {used}/{locs} ubicaciones</>)}
    {card(<Truck size={19} />, 'Camiones en planta', <CountUp v={onSite} />, <>{arriving ? <span className="font-semibold text-brand-600">{arriving} ingresando</span> : 'en muelles'} · {whName(scope)}</>)}
    {card(<ArrowRight size={19} />, 'Traslados activos', <CountUp v={trf.length} />, <>{transit} en tránsito</>)}
    {card(<ClipboardList size={19} />, 'Trabajos activos', <CountUp v={ds.works.filter(w => inS(w.warehouseId) && ['pendiente', 'asignado', 'proceso'].includes(w.status)).length} />, 'pendientes y en proceso', 'max-2xl:hidden')}
  </div>;
}

/* ───────── Inspector según la selección ───────── */
function Inspector({ k, onClose }: { k: string; onClose: () => void }) {
  const kind = k.split(':')[0];
  if (kind === 'truck') return <TruckPanel id={k.split(':')[1]} onClose={onClose} />;
  if (kind === 'fork') return <ForkPanel id={k.split(':')[1]} onClose={onClose} />;
  if (kind === 'dock') return <DockPanel wh={k.split(':')[1] as WarehouseId} n={+k.split(':')[2]} onClose={onClose} />;
  if (kind === 'site') return <SitePanel wh={k.split(':')[1] as WarehouseId} />;
  return <SelectionPanel k={k} onClose={onClose} />;
}
function Head({ icon, over, title, sub, onClose }: { icon: React.ReactNode; over: string; title: string; sub?: React.ReactNode; onClose: () => void }) {
  return <div className="flex items-start gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl wt-icon text-brand-600">{icon}</span><div className="min-w-0 flex-1"><div className="text-[10.5px] font-bold uppercase tracking-wide text-brand-600">{over}</div><div className="truncate text-[17px] font-extrabold text-ink-900">{title}</div>{sub && <div className="text-[11.5px] text-ink-500">{sub}</div>}</div><Close onClose={onClose} /></div>;
}
const Row = ({ l, v }: { l: string; v: React.ReactNode }) => <><dt className="text-ink-500">{l}</dt><dd className="text-right font-semibold text-ink-900">{v}</dd></>;
function Progress({ done, total }: { done: number; total: number }) {
  return <div className="mt-1 flex items-center gap-2"><div className="wt-track h-2 flex-1 overflow-hidden rounded-full bg-ink-100"><Meter frac={done / total} /></div><b className="text-[12px] text-ink-900">{done}/{total}</b></div>;
}
const DemoNote = () => <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">DEMO · ciclo de muelle simulado para mostrar la operación. No modifica el inventario.</div>;

function TruckPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const ds = useStore(s => s.ds); const go = useStore(s => s.go); const set = useStore(s => s.set); const demo = ds.mode === 'demo'; useSimTick(demo);
  const t = ds.trucks.find(x => x.id === id); if (!t) return null;
  const tr = ds.transfers.find(x => x.truckId === t.id && !['finalizado', 'cancelado'].includes(x.status));
  const docked = t.status === 'en_muelle' && t.dock; const s = docked ? simOf(ds, t) : null;
  const fork = docked ? ds.forklifts.find(f => f.id === opForklifts(ds).get(t.id)) : undefined;
  const st = s ? PHASE_LABEL(s) : t.status === 'en_ruta' ? 'En ruta' : t.status === 'mantenimiento' ? 'Mantenimiento' : 'Disponible';
  return <div className="p-4">
    <Head icon={<Truck size={20} />} over={`${t.carrier} · camión`} title={t.plate} sub={t.driver ? <span className="inline-flex items-center gap-1"><UserIcon size={12} />{t.driver}</span> : undefined} onClose={onClose} />
    <div className="mt-3 flex flex-wrap gap-1.5"><Pill tone={s ? PHASE_TONE(s) : t.status === 'en_ruta' ? 'brand' : 'slate'} live={s?.phase === 'operando'}>{st}</Pill>{t.dock && <Pill>Muelle {t.dock}</Pill>}<Pill>{whName(t.warehouseId)}</Pill></div>
    {s && s.done !== null && s.total !== null && <div className="mt-3 rounded-xl bg-ink-50 p-3 ring-1 ring-ink-100"><div className="text-[11px] font-semibold text-ink-500">{s.op === 'carga' ? 'Pallets cargados' : 'Pallets descargados'}</div><Progress done={s.done} total={s.total} /><div className="mt-1 text-[11px] text-ink-500">{s.left === null ? (s.op === 'carga' ? 'Carga terminada' : 'Descarga terminada') : `Termina en ${inWords(s.left)}`}</div></div>}
    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12.5px]">
      <Row l="Operación" v={t.operation || '—'} />
      <Row l="Transportista" v={t.carrier} />
      <Row l="Chofer" v={t.driver || '—'} />
      {fork && <Row l="Autoelevador" v={<button className="text-brand-700 hover:underline" onClick={() => set({ mapSel: 'fork:' + fork.id })}>{fork.code}</button>} />}
    </dl>
    {tr && <button onClick={() => go('traslados')} className="mt-3 flex w-full items-center gap-3 rounded-xl bg-brand-50 p-3 text-left ring-1 ring-brand-100 hover:ring-brand-300">
      <ArrowRight size={18} className="text-brand-600" /><span className="min-w-0 flex-1"><b className="block text-[13px] text-ink-900">{tr.number}</b><span className="block text-[11.5px] text-ink-600">{whName(tr.origin)} → {whName(tr.dest)} · {TRANSFER_STATUS[tr.status]}</span></span><span className="text-[11px] font-semibold text-brand-700">Ver</span>
    </button>}
    {!s && t.status === 'en_ruta' && <p className="mt-3 text-[11.5px] text-ink-500">Posición en el mapa ilustrativa: no hay GPS conectado.</p>}
    {demo && s && <DemoNote />}
    {!demo && s && <p className="mt-3 text-[11.5px] text-ink-500">El avance pallet a pallet no se registra todavía: se muestra el camión en el muelle informado.</p>}
  </div>;
}

function ForkPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const demo = ds.mode === 'demo'; useSimTick(demo);
  const f = ds.forklifts.find(x => x.id === id); if (!f) return null;
  const tid = [...opForklifts(ds).entries()].find(([, fid]) => fid === f.id)?.[0]; const t = tid ? ds.trucks.find(x => x.id === tid) : undefined; const s = t ? simOf(ds, t) : null;
  const resp = ds.employees.find(e => e.id === f.responsibleId); const zone = ds.zones.find(z => z.id === f.zoneId);
  const works = ds.works.filter(w => w.zoneId === f.zoneId && ['pendiente', 'asignado', 'proceso'].includes(w.status));
  return <div className="p-4">
    <Head icon={<ForkliftIcon size={20} />} over={`Autoelevador · ${whName(f.warehouseId)}`} title={f.code} sub={zone?.name} onClose={onClose} />
    <div className="mt-3 flex flex-wrap gap-1.5"><Pill tone={f.status === 'en_uso' || s ? 'brand' : f.status === 'mantenimiento' ? 'amber' : 'green'}>{f.status === 'mantenimiento' ? 'Mantenimiento' : f.status === 'en_uso' || s ? 'Trabajando' : 'Disponible'}</Pill></div>
    {t && s && <button onClick={() => set({ mapSel: 'truck:' + t.id })} className="mt-3 block w-full rounded-xl bg-ink-50 p-3 text-left ring-1 ring-ink-100 hover:ring-brand-200">
      <div className="text-[11px] font-semibold text-ink-500">Tarea actual</div><div className="text-[13px] font-bold text-ink-900">{PHASE_LABEL(s)} · {t.plate} · muelle {t.dock}</div>
      {s.done !== null && s.total !== null && <Progress done={s.done} total={s.total} />}
    </button>}
    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12.5px]">
      <Row l="Operador" v={resp?.name ?? 'Sin asignar'} />
      <Row l="Actividad registrada" v={f.activity || '—'} />
      <Row l="Sector" v={zone?.name ?? '—'} />
    </dl>
    {works.length > 0 && <div className="mt-3"><div className="text-[12px] font-bold text-ink-900">Trabajos en el sector</div>{works.map(w => <div key={w.id} className="flex items-center gap-2 py-1 text-[12px]"><b>{w.number}</b><span className="flex-1 truncate text-ink-500">{w.description}</span><Pill tone={w.status === 'proceso' ? 'brand' : 'slate'}>{WORK_STATUS[w.status]}</Pill></div>)}</div>}
    {demo && s && <DemoNote />}
  </div>;
}

function DockPanel({ wh, n, onClose }: { wh: WarehouseId; n: number; onClose: () => void }) {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); useSimTick(ds.mode === 'demo');
  const t = ds.trucks.find(x => x.warehouseId === wh && x.status === 'en_muelle' && x.dock === n); const s = t ? simOf(ds, t) : null;
  const occ = !!s && s.phase !== 'fuera';
  return <div className="p-4">
    <Head icon={<DoorOpen size={20} />} over={`Muelle · ${whName(wh)}`} title={`Muelle ${n}`} onClose={onClose} />
    <div className="mt-3"><Pill tone={occ ? (s!.phase === 'operando' ? 'green' : 'brand') : 'slate'} live={occ && s!.phase === 'operando'}>{occ ? PHASE_LABEL(s!) : 'Libre'}</Pill></div>
    {t ? <button onClick={() => set({ mapSel: 'truck:' + t.id })} className="mt-3 block w-full rounded-xl bg-ink-50 p-3 text-left ring-1 ring-ink-100 hover:ring-brand-200">
      <div className="text-[11px] font-semibold text-ink-500">Camión asignado</div><div className="font-mono text-[14px] font-bold text-brand-700">{t.plate}</div><div className="text-[12px] text-ink-600">{t.carrier} · {t.operation}</div>
      {s && s.done !== null && s.total !== null && s.phase === 'operando' && <Progress done={s.done} total={s.total} />}
    </button> : <p className="mt-3 text-[12px] text-ink-500">Sin camión asignado. Asigná un camión a este muelle desde Personal y equipos.</p>}
    {ds.mode === 'demo' && t && <DemoNote />}
  </div>;
}

function useWhCtx(wh: WarehouseId) { const ds = useStore(s => s.ds); const period = usePeriod(); return useMemo(() => makeCtx(ds, wh, period), [ds, wh, period]); }

function SitePanel({ wh }: { wh: WarehouseId }) {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const ctx = useWhCtx(wh); const W = ds.warehouses.find(w => w.id === wh)!;
  const as = useMemo(() => ds.products.map(p => analyze(ctx, p)).filter(a => a.stock.onHand > 0), [ds.products, ctx]);
  const units = as.reduce((a, x) => a + x.stock.onHand, 0); const value = as.reduce((a, x) => a + (x.value ?? 0), 0);
  const locs = ds.locations.filter(l => l.warehouseId === wh).length; const used = new Set(ds.balances.filter(b => b.warehouseId === wh && b.locationId).map(b => b.locationId)).size;
  const pend = ds.balances.filter(b => b.warehouseId === wh && !b.locationId).reduce((a, b) => a + b.qty, 0);
  const docks = ds.trucks.filter(t => t.warehouseId === wh && t.status === 'en_muelle').length;
  const top = [...as].sort((a, b) => (b.value ?? 0) - (a.value ?? 0)).slice(0, 5);
  const lifts = ds.forklifts.filter(f => f.warehouseId === wh);
  const over = as.filter(a => a.status === 'SOBRESTOCK').length, crit = as.filter(a => a.status === 'CRITICO').length;
  return (
    <div className="p-4">
      <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl wt-icon text-brand-600"><BoxesIcon size={20} /></span><div><div className="text-[10.5px] font-bold uppercase tracking-wide text-brand-600">Depósito · {wh === 'CEN' ? 'WH-01' : 'WH-02'}</div><div className="text-[17px] font-extrabold text-ink-900">{W.name}</div><div className="text-[11.5px] text-ink-500">{W.address}</div></div></div>
      <div className="mt-3 flex flex-wrap gap-1.5"><Pill tone="green">Operativo</Pill><Pill>{docks}/{W.layout.docks} muelles ocupados</Pill>{over > 0 && <Pill tone="amber">{over} con sobrestock</Pill>}{crit > 0 && <Pill tone="red">{crit} críticos</Pill>}</div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat l="Unidades en stock" v={n0(units)} bar={locs ? used / locs : 0} s={`${used}/${locs} ubicaciones`} />
        <Stat l="Valor a costo" v={gs(value)} s={as.some(a => a.value === null) ? 'hay productos sin valorizar' : 'todo valorizado'} />
        <Stat l="Pendiente de ubicación" v={n0(pend)} s="unidades" />
        <Stat l="Productos con stock" v={String(as.length)} s="códigos" />
      </div>
      <div className="mt-4 flex items-center justify-between text-[13px] font-bold text-ink-900">Mayor valor inmovilizado<span className="text-[11px] font-semibold text-ink-400">valor a costo</span></div>
      <div className="mt-1 divide-y divide-ink-100">{top.map(a => { const p = ds.products.find(x => x.id === a.productId)!; return (
        <button key={p.id} onClick={() => set({ sheet: p.id })} className="flex w-full items-center gap-2 py-2 text-left hover:bg-ink-50">
          <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold text-ink-900">{p.description}</span><span className="block text-[11px] text-ink-500">{p.code} · {n0(a.stock.onHand)} u.</span></span>
          <StatusBadge s={a.status} />
        </button>); })}</div>
      <div className="mt-4 flex items-center justify-between text-[13px] font-bold text-ink-900">Autoelevadores<span className="text-[11px] font-semibold text-ink-400">{lifts.filter(f => f.status === 'en_uso').length}/{lifts.length} trabajando</span></div>
      {lifts.map(f => <div key={f.id} className="flex items-center gap-2 py-1.5 text-[12px]"><ForkliftIcon size={15} className="text-amber-500" /><b className="text-ink-900">{f.code}</b><span className="flex-1 truncate text-ink-500">{f.activity || 'Sin actividad'}</span><Pill tone={f.status === 'en_uso' ? 'brand' : f.status === 'mantenimiento' ? 'amber' : 'green'}>{f.status === 'en_uso' ? 'En uso' : f.status === 'mantenimiento' ? 'Mant.' : 'Libre'}</Pill></div>)}
    </div>
  );
}
function Stat({ l, v, s, bar }: { l: string; v: string; s?: string; bar?: number }) {
  return <div className="rounded-xl bg-ink-50 p-2.5 ring-1 ring-ink-100"><div className="text-[11px] font-semibold text-ink-500">{l}</div><div className="truncate text-[15px] font-extrabold text-ink-900">{v}</div>{bar !== undefined && <div className="wt-track mt-1 h-1.5 overflow-hidden rounded-full bg-ink-200"><Meter frac={bar} /></div>}{s && <div className="text-[10.5px] text-ink-400">{s}</div>}</div>;
}

function OverviewPanel() {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const c1 = useWhCtx('CEN'), c2 = useWhCtx('LSB');
  const rows = useMemo(() => ([['CEN', c1], ['LSB', c2]] as const).map(([wh, c]) => { const as = ds.products.map(p => analyze(c, p)); return { wh, units: as.reduce((a, x) => a + x.stock.onHand, 0), value: as.reduce((a, x) => a + (x.value ?? 0), 0), over: as.filter(a => a.status === 'SOBRESTOCK').length, overV: as.reduce((a, x) => a + (x.status === 'SOBRESTOCK' ? x.overValue ?? 0 : 0), 0), crit: as.filter(a => a.status === 'CRITICO').length }; }), [ds.products, c1, c2]);
  return <div className="p-4">
    <div className="text-[10.5px] font-bold uppercase tracking-wide text-brand-600">Vista general</div><div className="text-[17px] font-extrabold text-ink-900">ALAS · 2 depósitos</div>
    <p className="mt-1 text-[12px] text-ink-500">Tocá un depósito en el mapa para entrar a su escena 3D.</p>
    {rows.map(r => <button key={r.wh} onClick={() => set({ scope: r.wh })} className="mt-3 block w-full rounded-2xl bg-ink-50 p-3 text-left ring-1 ring-ink-100 hover:ring-brand-200">
      <div className="flex items-center justify-between"><b className="text-[14px] text-ink-900">{whName(r.wh)}</b><ArrowRight size={15} className="text-brand-500" /></div>
      <div className="mt-2 grid grid-cols-2 gap-1.5 text-[12px]"><span className="text-ink-500">Unidades</span><b className="text-right text-ink-900">{n0(r.units)}</b><span className="text-ink-500">Valor a costo</span><b className="text-right text-ink-900">{gs(r.value)}</b><span className="text-ink-500">Sobrestock</span><b className="text-right text-orange-600">{r.over} · {gs(r.overV)}</b><span className="text-ink-500">Críticos</span><b className="text-right text-red-600">{r.crit}</b></div>
    </button>)}
  </div>;
}

function SelectionPanel({ k, onClose }: { k: string; onClose: () => void }) {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const commit = useStore(s => s.commit); const u = useUser();
  const [kind, id] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
  const loc = kind === 'loc' ? ds.locations.find(l => l.id === id) : undefined;
  const wh = (loc?.warehouseId ?? (kind === 'pend' ? id : ds.transfers.find(t => t.id === id)?.dest ?? 'CEN')) as WarehouseId;
  const ctx = useWhCtx(wh);
  const [target, setTarget] = useState<Record<string, string>>({});
  if (kind === 'trf') { const t = ds.transfers.find(x => x.id === id); return t ? <div className="p-4"><Close onClose={onClose} /><TransferCard t={t} /></div> : null; }
  const bals = ds.balances.filter(b => b.warehouseId === wh && (kind === 'loc' ? b.locationId === id : !b.locationId) && b.qty > 0);
  const free = ds.locations.filter(l => l.warehouseId === wh && !ds.balances.some(b => b.locationId === l.id));
  const zone = loc && ds.zones.find(z => z.id === loc.zoneId);
  return (
    <div className="p-4">
      <Close onClose={onClose} />
      <div className="flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-wide text-brand-600"><MapPin size={13} />{kind === 'loc' ? `${whName(wh)} · ${zone?.name}` : `${whName(wh)} · Recepción`}</div>
      <div className="text-[18px] font-extrabold text-ink-900">{kind === 'loc' ? `Ubicación ${loc?.code}` : 'Pendiente de ubicación'}</div>
      {kind === 'pend' && <p className="mt-1 text-[12px] text-ink-500">Mercadería registrada sin ubicación. Asignale una ubicación libre para que aparezca en su lugar del depósito.</p>}
      <div className="mt-3 space-y-3">
        {bals.map(b => { const p = ds.products.find(x => x.id === b.productId)!; const a = analyze(ctx, p);
          return <div key={b.id} className="rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-100">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="font-mono text-[11px] text-brand-700">{p.code}</div><div className="truncate text-[13.5px] font-bold text-ink-900">{p.description}</div></div><StatusBadge s={b.blocked ? 'CRITICO' : a.status} /></div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
              <dt className="text-ink-500">Cantidad aquí</dt><dd className="text-right font-bold text-ink-900">{n0(b.qty)} {p.uom}{b.blocked ? <span className="text-red-600"> · {b.blocked} bloq.</span> : null}</dd>
              <dt className="text-ink-500">Valor de stock</dt><dd className="text-right font-semibold">{a.cost !== null ? gs(b.qty * a.cost) : 'NO VALORIZADO'}</dd>
              <dt className="text-ink-500">Promedio de ventas</dt><dd className="text-right font-semibold">{n1(a.daily)} u./día</dd>
              <dt className="text-ink-500">Rotación</dt><dd className="text-right font-semibold">{rot(a.rotation)}</dd>
              <dt className="text-ink-500">Cobertura ({whName(wh)})</dt><dd className="text-right font-semibold">{cov(a.coverage)}</dd>
              <dt className="text-ink-500">Sobrestock</dt><dd className="text-right font-semibold">{a.overUnits === null ? 'SIN DATOS' : `${n0(a.overUnits)} u. · ${gs(a.overValue)}`}</dd>
            </dl>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Btn small onClick={() => set({ sheet: p.id })}>Ver ficha</Btn>
              {kind === 'pend' && can(u, 'editar_inventario', wh) && <>
                <select value={target[b.id] ?? ''} onChange={e => setTarget({ ...target, [b.id]: e.target.value })} className={inputCls + ' !w-32 !py-1 text-xs'}><option value="">Ubicar en…</option>{free.slice(0, 200).map(l => <option key={l.id} value={l.id}>{l.code}</option>)}</select>
                <Btn small kind="primary" disabled={!target[b.id]} onClick={() => commit(d => relocate(d, b.id, target[b.id], b.qty - b.reserved - b.blocked), 'Mercadería ubicada')}><Check size={14} />Ubicar</Btn>
              </>}
            </div>
          </div>; })}
        {!bals.length && <p className="text-[12px] text-ink-500">Sin mercadería.</p>}
      </div>
    </div>
  );
}
const Close = ({ onClose }: { onClose: () => void }) => <button onClick={onClose} className="float-right rounded-lg px-2 py-1 text-[12px] font-semibold text-ink-500 hover:bg-ink-100">Cerrar</button>;

export function TransferCard({ t }: { t: Transfer }) {
  const ds = useStore(s => s.ds); const steps = [...FLOW, 'recibido' as const];
  const cur = ['recibido', 'diferencias', 'finalizado'].includes(t.status) ? steps.length - 1 : steps.indexOf(t.status as never);
  return <div>
    <div className="text-[10.5px] font-bold uppercase tracking-wide text-brand-600">Traslado {t.number}</div>
    <div className="text-[16px] font-extrabold text-ink-900">{whName(t.origin)} → {whName(t.dest)}</div>
    <div className="mt-1"><Pill tone={t.status === 'diferencias' ? 'amber' : TRANSIT.includes(t.status) ? 'brand' : 'slate'}>{TRANSFER_STATUS[t.status]}</Pill></div>
    <ol className="mt-3 space-y-1.5">{steps.map((s, i) => <li key={s} className={`flex items-center gap-2 text-[12px] ${i <= cur ? 'font-semibold text-ink-900' : 'text-ink-400'}`}><span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] ${i < cur ? 'bg-brand-600 text-white' : i === cur ? 'bg-brand-100 text-brand-700 ring-2 ring-brand-500' : 'bg-ink-100'}`}>{i < cur ? '✓' : i + 1}</span>{TRANSFER_STATUS[s]}</li>)}</ol>
    <div className="mt-3 text-[12px] text-ink-500">{t.items.map(i => { const p = ds.products.find(x => x.id === i.productId); return <div key={i.productId}>{p?.code} · {p?.description} — <b className="text-ink-900">{n0(i.qty)}</b></div>; })}</div>
  </div>;
}

/* ───────── Seguimiento (abajo a la izquierda): sigue al camión seleccionado ───────── */
function Tracking() {
  const ds = useStore(s => s.ds); const scope = useStore(s => s.scope); const go = useStore(s => s.go); const sel = useStore(s => s.mapSel); const set = useStore(s => s.set); useSimTick(ds.mode === 'demo');
  const selTruck = sel?.startsWith('truck:') ? ds.trucks.find(x => x.id === sel.slice(6)) : undefined;
  const t: Transfer | undefined = (selTruck && ds.transfers.find(x => x.truckId === selTruck.id && !['finalizado', 'cancelado'].includes(x.status)))
    ?? ds.transfers.find(x => !['finalizado', 'cancelado'].includes(x.status) && (scope === 'ALL' || x.origin === scope || x.dest === scope));
  if (!t) return <div data-anim className="rounded-2xl bg-white/95 px-4 py-3 text-[12.5px] text-ink-500 shadow-card ring-1 ring-ink-200">Sin traslados activos{scope !== 'ALL' ? ` en ${whName(scope)}` : ''}.</div>;
  const truck = ds.trucks.find(x => x.id === t.truckId); const s: TruckSim | null = truck && truck.status === 'en_muelle' && truck.dock ? simOf(ds, truck) : null;
  const loading = !!s && s.phase === 'operando' && ['preparacion', 'listo'].includes(t.status);
  const steps = ['pendiente', 'preparacion', 'listo', 'transito', 'recibido'] as const;
  const lab = ['Pendiente', 'Preparación', loading && s?.done !== null ? `Cargando ${s!.done}/${s!.total}` : 'Listo', 'En tránsito', 'Recibido'];
  const map: Record<string, number> = { pendiente: 0, preparacion: 1, listo: 2, despachado: 3, transito: 3, recepcion: 3, recibido: 4, diferencias: 4, finalizado: 4 };
  const cur = loading ? 2 : map[t.status] ?? 0; const p = ds.products.find(x => x.id === t.items[0]?.productId);
  const curRef = useBump<HTMLSpanElement>(`${t.id}:${cur}`);
  const when = (i: number) => { const h = [...t.history].reverse().find(x => map[x.status] === i); if (!h) return ''; return h.date.length > 10 ? new Date(h.date).toLocaleTimeString('es-PY', { hour: '2-digit', minute: '2-digit' }) : h.date.slice(8, 10) + '/' + h.date.slice(5, 7); };
  return (
    <div data-anim className="flex min-w-0 flex-1 items-center gap-4 rounded-2xl bg-white/95 px-4 py-3 shadow-card ring-1 ring-ink-200">
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2"><b className="flex items-center gap-2 text-[13.5px] text-ink-900"><Truck size={16} className="text-brand-600" />Seguimiento de traslado</b><span className="truncate text-[11.5px] text-ink-500">{t.number} · {whName(t.origin)} → {whName(t.dest)}</span></div>
        <div className="mt-2 flex items-center">
          {steps.map((st, i) => <div key={st} className="flex flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center"><span ref={i === cur ? curRef : undefined} className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold transition-all duration-500 ${i < cur ? 'bg-brand-600 text-white' : i === cur ? 'wt-step-now bg-white text-brand-700 ring-[3px] ring-brand-500' : 'bg-ink-100 text-ink-400'}`}>{i < cur ? '✓' : i + 1}</span><span className={`mt-1 whitespace-nowrap text-[10.5px] font-semibold ${i <= cur ? 'text-ink-900' : 'text-ink-400'}`}>{lab[i]}</span><span className="h-3 text-[9.5px] text-ink-400">{i <= cur ? when(i) : ''}</span></div>
            {i < steps.length - 1 && <div className={`mx-1 mb-7 h-[3px] flex-1 rounded transition-colors duration-500 ${i < cur ? 'bg-brand-500' : 'bg-ink-200'}`} />}
          </div>)}
        </div>
      </div>
      <button onClick={() => truck ? set({ mapSel: 'truck:' + truck.id }) : go('traslados')} className="hidden shrink-0 items-center gap-3 rounded-xl bg-ink-50 px-3 py-2 text-left ring-1 ring-ink-100 hover:ring-brand-200 2xl:flex">
        <Truck size={26} className="text-brand-600" /><span><b className="block text-[12.5px] text-ink-900">{p?.code ?? ''} {t.items.length > 1 ? `+${t.items.length - 1}` : ''}</b><span className="block text-[11px] text-ink-500">{truck ? truck.plate : 'Sin vehículo'} · {s ? PHASE_LABEL(s) : TRANSFER_STATUS[t.status]}</span>{s?.left ? <span className="flex items-center gap-1 text-[10.5px] text-ink-400"><Clock3 size={11} />{inWords(s.left)}</span> : null}</span><ArrowRight size={15} className="text-ink-400" />
      </button>
    </div>
  );
}

/* ───────── Mesa de operaciones (abajo a la derecha): las filas seleccionan el objeto en 3D ───────── */
function OpsDesk() {
  const ds = useStore(s => s.ds); const scope = useStore(s => s.scope); const set = useStore(s => s.set); const sel = useStore(s => s.mapSel); useSimTick(ds.mode === 'demo');
  const [tab, setTab] = useState<'docks' | 'lifts' | 'trucks'>('docks'); const tabs = useSlidePill(tab);
  const whs = scope === 'ALL' ? ds.warehouses : ds.warehouses.filter(w => w.id === scope);
  const fm = opForklifts(ds);
  const pick = (k: string, wh: WarehouseId | null) => { if (wh && scope !== 'ALL' && wh !== scope) set({ scope: wh }); set({ mapSel: k }); };
  const trucks = ds.trucks.filter(t => scope === 'ALL' || t.warehouseId === scope);
  const lifts = ds.forklifts.filter(f => scope === 'ALL' || f.warehouseId === scope);
  const docks = whs.flatMap(w => Array.from({ length: w.layout.docks }, (_, i) => ({ w, n: i + 1, t: ds.trucks.find(x => x.warehouseId === w.id && x.status === 'en_muelle' && x.dock === i + 1) })));
  const busyDocks = docks.filter(d => d.t && simOf(ds, d.t).phase !== 'fuera').length;
  const busyLifts = lifts.filter(f => f.status === 'en_uso' || [...fm.values()].includes(f.id)).length;
  const T = (id: typeof tab, l: string, n: string) => <button data-active={tab === id} onClick={() => setTab(id)} className={`relative rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-colors ${tab === id ? 'text-ink-900' : 'text-ink-500 hover:text-ink-700'}`}>{l} <span className="text-ink-400">{n}</span></button>;
  const R = ({ k, wh, children }: { k: string; wh: WarehouseId | null; children: React.ReactNode }) => <button key={k} onClick={() => pick(k, wh)} className={`flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left transition hover:bg-ink-50 ${sel === k ? 'bg-brand-50 ring-1 ring-brand-200' : ''}`}>{children}</button>;
  // función, no componente: un componente definido acá se remontaría cada segundo y la barra volvería a 0
  const bar = (s: TruckSim) => s.phase === 'operando' && s.done !== null && s.total ? <span className="wt-track h-1.5 w-12 overflow-hidden rounded-full bg-ink-100"><Meter frac={s.done / s.total} className={({ green: 'bg-emerald-500', amber: 'bg-amber-500', brand: 'bg-brand-500', slate: 'bg-ink-400' } as const)[PHASE_TONE(s)]} /></span> : <span className="w-12" />;
  return (
    <div data-anim className="w-[430px] shrink-0 rounded-2xl bg-white/95 p-3 shadow-card ring-1 ring-ink-200 max-2xl:w-[360px]">
      <div className="mb-1.5 flex items-center justify-between"><div ref={tabs as React.RefObject<HTMLDivElement>} className="relative inline-flex rounded-xl bg-ink-100 p-0.5"><span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-lg bg-white shadow-sm" />{T('docks', 'Muelles', `${busyDocks}/${docks.length}`)}{T('lifts', 'Autoelevadores', `${busyLifts}/${lifts.length}`)}{T('trucks', 'Camiones', String(trucks.length))}</div>{ds.mode === 'demo' && <span className="text-[10px] font-bold text-amber-600">DEMO</span>}</div>
      <Enter k={tab} from="left" className="max-h-[124px] overflow-y-auto text-[12px]"><div className="space-y-0.5">
        {tab === 'docks' && docks.map(({ w, n, t }) => { const s = t ? simOf(ds, t) : null; const occ = !!s && s.phase !== 'fuera';
          return R({ k: `dock:${w.id}:${n}`, wh: w.id, children: <><b className="w-[74px] shrink-0 text-ink-900">Muelle {n}<span className="block text-[10px] font-normal text-ink-400">{w.id === 'CEN' ? 'WH-01' : 'WH-02'}</span></b>{occ ? <><span className="w-[70px] shrink-0 font-mono text-brand-700">{t!.plate}</span><span className="flex-1" /><Pill tone={PHASE_TONE(s!)} live={s!.phase === 'operando'}>{PHASE_LABEL(s!)}</Pill>{bar(s!)}</> : <><span className="flex-1 text-ink-400">Sin camión asignado</span><Pill>Libre</Pill><span className="w-12" /></>}</> }); })}
        {tab === 'lifts' && lifts.map(f => { const tid = [...fm.entries()].find(([, x]) => x === f.id)?.[0]; const t = tid ? ds.trucks.find(x => x.id === tid) : undefined; const s = t ? simOf(ds, t) : null;
          return R({ k: 'fork:' + f.id, wh: f.warehouseId, children: <><b className="w-14 shrink-0">{f.code}</b><span className="flex-1 truncate text-ink-500">{s && t ? `${PHASE_LABEL(s)} · ${t.plate}` : f.activity || '—'}</span><Pill tone={f.status === 'mantenimiento' ? 'amber' : f.status === 'en_uso' || s ? 'brand' : 'green'} live={f.status !== 'mantenimiento' && (f.status === 'en_uso' || !!s)}>{f.status === 'mantenimiento' ? 'Mantenimiento' : f.status === 'en_uso' || s ? 'Trabajando' : 'Disponible'}</Pill></> }); })}
        {tab === 'trucks' && trucks.map(t => { const s = t.status === 'en_muelle' && t.dock ? simOf(ds, t) : null; const where = s ? (s.phase === 'fuera' ? 'En ruta' : `Muelle ${t.dock}`) : t.status === 'en_ruta' ? (t.operation.match(/hacia .+/)?.[0] ?? 'En ruta') : 'Patio';
          return R({ k: 'truck:' + t.id, wh: t.status === 'en_ruta' ? null : t.warehouseId, children: <><span className="w-[70px] shrink-0 font-mono text-brand-700">{t.plate}</span><span className="min-w-0 flex-1 truncate text-ink-500">{t.carrier} · {where}</span><Pill tone={s ? PHASE_TONE(s) : t.status === 'en_ruta' ? 'brand' : 'slate'} live={s?.phase === 'operando'}>{s ? PHASE_LABEL(s) : t.status === 'en_ruta' ? 'En ruta' : t.status === 'mantenimiento' ? 'Mantenimiento' : 'Disponible'}</Pill>{s ? bar(s) : <span className="w-12" />}</> }); })}
      </div></Enter>
    </div>
  );
}
