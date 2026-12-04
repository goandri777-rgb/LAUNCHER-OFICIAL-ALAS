import { useMemo, useState } from 'react';
import { Boxes as BoxesIcon, ClipboardList, Eye, EyeOff, Home, Layers3, Minus, Plus, RotateCcw, RotateCw, Truck, Forklift as ForkliftIcon, ArrowRight, Check, MapPin } from 'lucide-react';
import { WarehouseScene, type CamCmd } from '../scene/Scene';
import { useStore, usePeriod } from '../data/store';
import { useStatusMaps } from '../data/hooks';
import { analyze, makeCtx, STATUS_META, TRANSIT, COMMITTED, can, type StockStatus } from '../domain/calc';
import { relocate, FLOW } from '../domain/ops';
import type { WarehouseId, Transfer } from '../domain/types';
import { TRANSFER_STATUS, WORK_STATUS } from '../domain/types';
import { Btn, StatusBadge, cov, gs, n0, n1, rot, whName, inputCls, Pill } from '../ui/kit';
import { useUser } from '../data/store';

const FILTERS: StockStatus[] = ['SOBRESTOCK', 'BAJA', 'SIN_MOVIMIENTO', 'ALTA', 'CRITICO'];

export function SceneControls({ onCmd }: { onCmd: (k: CamCmd['kind']) => void }) {
  const b = (k: CamCmd['kind'], icon: React.ReactNode, t: string) => <button key={k} title={t} onClick={() => onCmd(k)} className="grid h-9 w-9 place-items-center rounded-lg text-ink-700 hover:bg-ink-100">{icon}</button>;
  return <div className="flex flex-col gap-0.5 rounded-2xl bg-white/95 p-1 shadow-card ring-1 ring-ink-200">{b('in', <Plus size={17} />, 'Acercar')}{b('out', <Minus size={17} />, 'Alejar')}{b('left', <RotateCcw size={16} />, 'Girar')}{b('right', <RotateCw size={16} />, 'Girar')}{b('reset', <Home size={16} />, 'Vista inicial')}</div>;
}

export function MapPage() {
  const ds = useStore(s => s.ds); const scope = useStore(s => s.scope); const set = useStore(s => s.set);
  const status = useStatusMaps();
  const [intel, setIntel] = useState(true); const [interior, setInterior] = useState(true);
  const [visible, setVisible] = useState<Set<StockStatus> | null>(null);
  const [sel, setSel] = useState<string | null>(null); const [cmd, setCmd] = useState<CamCmd>({ n: 0, kind: 'reset' });
  const highlight = useMemo(() => new Set(ds.transfers.filter(t => COMMITTED.includes(t.status)).flatMap(t => t.items.map(i => `${t.origin}|${i.productId}`))), [ds.transfers]);
  const onSelect = (k: string | null) => { if (k?.startsWith('site:')) { set({ scope: k.slice(5) as WarehouseId }); setSel(null); return; } setSel(k); };
  const single = scope !== 'ALL';
  const toggle = (s: StockStatus) => setVisible(v => { const n = new Set(v ?? []); n.has(s) ? n.delete(s) : n.add(s); return n.size ? n : null; });

  return (
    <div className="relative h-full min-h-[640px] overflow-hidden">
      <div className="absolute inset-0 isolate"><WarehouseScene ds={ds} scope={scope} intel={intel} interior={interior} visible={visible} status={status} selected={sel} onSelect={onSelect} cmd={cmd} highlight={highlight} panelRight={372} /></div>
      <TopCards />
      {/* capa de inteligencia */}
      <div className="absolute top-[104px] flex -translate-x-1/2 flex-col items-center gap-2 max-xl:top-[180px]" style={{ left: 'calc((100% - 372px) / 2 + 110px)' }}>
        {single && <div className="flex items-center gap-1 rounded-2xl bg-white/95 p-1 shadow-card ring-1 ring-ink-200">
          <button onClick={() => setIntel(!intel)} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-bold ${intel ? 'bg-brand-600 text-white' : 'text-ink-700 hover:bg-ink-100'}`}><Layers3 size={15} />Mapa de inteligencia de inventario</button>
          <button onClick={() => setInterior(!interior)} className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-bold text-ink-700 hover:bg-ink-100">{interior ? <EyeOff size={15} /> : <Eye size={15} />}{interior ? 'Ver techo' : 'Ver interior'}</button>
        </div>}
        {single && intel && interior && <div className="flex flex-wrap justify-center gap-1.5">
          {FILTERS.map(s => { const m = STATUS_META[s]; const on = !visible || visible.has(s);
            return <button key={s} onClick={() => toggle(s)} className={`flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11.5px] font-semibold shadow-sm ring-1 transition ${visible?.has(s) ? 'ring-2' : 'ring-ink-200'} ${on ? '' : 'opacity-45'}`} style={visible?.has(s) ? { boxShadow: `0 0 0 2px ${m.color}` } : undefined}><i className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.label}</button>; })}
          {visible && <button onClick={() => setVisible(null)} className="rounded-full bg-ink-900 px-2.5 py-1 text-[11.5px] font-semibold text-white">Mostrar todo</button>}
        </div>}
      </div>
      <div className="absolute right-[372px] top-4 max-xl:right-4 max-xl:top-28"><SceneControls onCmd={k => setCmd(c => ({ n: c.n + 1, kind: k }))} /></div>
      <aside className="absolute bottom-4 right-4 top-4 w-[344px] overflow-y-auto rounded-2xl bg-white/95 shadow-card ring-1 ring-ink-200 backdrop-blur max-xl:hidden">
        {sel ? <SelectionPanel k={sel} onClose={() => setSel(null)} /> : single ? <SitePanel wh={scope as WarehouseId} /> : <OverviewPanel />}
      </aside>
      <div className="absolute bottom-4 left-4 right-[372px] flex items-end gap-3 max-xl:right-4">
        <Tracking />
        {single && <Docks wh={scope as WarehouseId} />}
      </div>
      {single && intel && interior && <Legend />}
    </div>
  );
}

function Legend() {
  return <div className="absolute left-4 top-[104px] rounded-2xl bg-white/95 px-3 py-2.5 text-[11.5px] max-2xl:hidden shadow-card ring-1 ring-ink-200">
    <div className="mb-1 font-bold text-ink-900">Estado del inventario</div>
    {(['ALTA', 'NORMAL', 'BAJA', 'SOBRESTOCK', 'CRITICO', 'SIN_MOVIMIENTO', 'SIN_HISTORIAL'] as StockStatus[]).map(s => <div key={s} className="flex items-center gap-2 py-0.5 text-ink-700"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_META[s].color }} />{s === 'BAJA' ? 'Stock elevado / baja rotación' : s === 'CRITICO' ? 'Crítico o bloqueado' : STATUS_META[s].label}</div>)}
    <div className="flex items-center gap-2 py-0.5 text-ink-700"><i className="h-2.5 w-2.5 rounded-sm bg-[#5B86F5]" />En traslado (preparación)</div>
  </div>;
}

function TopCards() {
  const ds = useStore(s => s.ds); const scope = useStore(s => s.scope);
  const inS = (w: WarehouseId) => scope === 'ALL' || w === scope;
  const units = ds.balances.reduce((a, b) => a + (inS(b.warehouseId) ? b.qty : 0), 0);
  const locs = ds.locations.filter(l => inS(l.warehouseId)).length; const used = new Set(ds.balances.filter(b => b.locationId && inS(b.warehouseId)).map(b => b.locationId)).size;
  const trucks = ds.trucks.filter(t => inS(t.warehouseId) && t.status === 'en_muelle').length;
  const trf = ds.transfers.filter(t => !['finalizado', 'cancelado'].includes(t.status) && (inS(t.origin) || inS(t.dest))).length;
  const works = ds.works.filter(w => inS(w.warehouseId) && ['pendiente', 'asignado', 'proceso'].includes(w.status)).length;
  const card = (icon: React.ReactNode, l: string, v: string, s: string) => <div className="flex items-center gap-3 rounded-2xl bg-white/95 px-3.5 py-2.5 shadow-card ring-1 ring-ink-200 backdrop-blur"><span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600">{icon}</span><span><span className="block text-[11px] font-semibold text-ink-500">{l}</span><span className="block text-lg font-extrabold leading-tight text-ink-900">{v}</span><span className="block text-[10.5px] text-ink-400">{s}</span></span></div>;
  return <div className="pointer-events-none absolute left-4 top-4 flex gap-2.5 [&>*]:pointer-events-auto max-2xl:hidden">
    {card(<BoxesIcon size={19} />, 'Stock en depósito', n0(units), `unidades · ${used}/${locs} ubicaciones ocupadas`)}
    {card(<Truck size={19} />, 'Camiones en muelle', String(trucks), whName(scope))}
    {card(<ArrowRight size={19} />, 'Traslados activos', String(trf), 'pendientes y en curso')}
    {card(<ClipboardList size={19} />, 'Trabajos activos', String(works), 'pendientes, asignados y en proceso')}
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
      <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-600"><BoxesIcon size={20} /></span><div><div className="text-[10.5px] font-bold uppercase tracking-wide text-brand-600">Depósito · {wh === 'CEN' ? 'WH-01' : 'WH-02'}</div><div className="text-[17px] font-extrabold text-ink-900">{W.name}</div><div className="text-[11.5px] text-ink-500">{W.address}</div></div></div>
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
  return <div className="rounded-xl bg-ink-50 p-2.5 ring-1 ring-ink-100"><div className="text-[11px] font-semibold text-ink-500">{l}</div><div className="truncate text-[15px] font-extrabold text-ink-900">{v}</div>{bar !== undefined && <div className="mt-1 h-1.5 rounded-full bg-ink-200"><div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, bar * 100)}%` }} /></div>}{s && <div className="text-[10.5px] text-ink-400">{s}</div>}</div>;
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

function Tracking() {
  const ds = useStore(s => s.ds); const scope = useStore(s => s.scope); const go = useStore(s => s.go);
  const t = ds.transfers.find(x => !['finalizado', 'cancelado'].includes(x.status) && (scope === 'ALL' || x.origin === scope || x.dest === scope));
  if (!t) return <div className="rounded-2xl bg-white/95 px-4 py-3 text-[12.5px] text-ink-500 shadow-card ring-1 ring-ink-200">Sin traslados activos{scope !== 'ALL' ? ` en ${whName(scope)}` : ''}.</div>;
  const steps = ['pendiente', 'preparacion', 'listo', 'transito', 'recibido'] as const; const lab = ['Pendiente', 'Preparación', 'Listo', 'En tránsito', 'Recibido'];
  const map: Record<string, number> = { pendiente: 0, preparacion: 1, listo: 2, despachado: 3, transito: 3, recepcion: 3, recibido: 4, diferencias: 4, finalizado: 4 };
  const cur = map[t.status] ?? 0; const truck = ds.trucks.find(x => x.id === t.truckId); const p = ds.products.find(x => x.id === t.items[0]?.productId);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-4 rounded-2xl bg-white/95 px-4 py-3 shadow-card ring-1 ring-ink-200 backdrop-blur">
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2"><b className="flex items-center gap-2 text-[13.5px] text-ink-900"><Truck size={16} className="text-brand-600" />Seguimiento de traslado</b><span className="truncate text-[11.5px] text-ink-500">{t.number} · {whName(t.origin)} → {whName(t.dest)}</span></div>
        <div className="mt-2 flex items-center">
          {steps.map((s, i) => <div key={s} className="flex flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center"><span className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold ${i < cur ? 'bg-brand-600 text-white' : i === cur ? 'bg-white text-brand-700 ring-[3px] ring-brand-500' : 'bg-ink-100 text-ink-400'}`}>{i < cur ? '✓' : i + 1}</span><span className={`mt-1 whitespace-nowrap text-[10.5px] font-semibold ${i <= cur ? 'text-ink-900' : 'text-ink-400'}`}>{lab[i]}</span></div>
            {i < steps.length - 1 && <div className={`mx-1 mb-4 h-[3px] flex-1 rounded ${i < cur ? 'bg-brand-500' : 'bg-ink-200'}`} />}
          </div>)}
        </div>
      </div>
      <button onClick={() => go('traslados')} className="hidden shrink-0 items-center gap-3 rounded-xl bg-ink-50 px-3 py-2 text-left ring-1 ring-ink-100 hover:ring-brand-200 2xl:flex">
        <Truck size={26} className="text-brand-600" /><span><b className="block text-[12.5px] text-ink-900">{p?.code ?? ''} {t.items.length > 1 ? `+${t.items.length - 1}` : ''}</b><span className="block text-[11px] text-ink-500">{truck ? truck.plate : 'Sin vehículo'} · {TRANSFER_STATUS[t.status]}</span></span><ArrowRight size={15} className="text-ink-400" />
      </button>
    </div>
  );
}

function Docks({ wh }: { wh: WarehouseId }) {
  const ds = useStore(s => s.ds); const [tab, setTab] = useState<'docks' | 'lifts' | 'trucks' | 'works'>('docks'); const W = ds.warehouses.find(w => w.id === wh)!;
  const trucks = ds.trucks.filter(t => t.warehouseId === wh); const lifts = ds.forklifts.filter(f => f.warehouseId === wh); const works = ds.works.filter(w => w.warehouseId === wh && ['pendiente', 'asignado', 'proceso'].includes(w.status));
  const T = (id: typeof tab, l: string, n: string) => <button onClick={() => setTab(id)} className={`rounded-lg px-2.5 py-1 text-[12px] font-semibold ${tab === id ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500'}`}>{l} <span className="text-ink-400">{n}</span></button>;
  return (
    <div className="w-[420px] shrink-0 rounded-2xl bg-white/95 p-3 shadow-card ring-1 ring-ink-200 backdrop-blur max-2xl:hidden">
      <div className="mb-2 flex items-center justify-between"><div className="inline-flex rounded-xl bg-ink-100 p-0.5">{T('docks', 'Muelles', `${trucks.filter(t => t.status === 'en_muelle').length}/${W.layout.docks}`)}{T('lifts', 'Autoelevadores', String(lifts.length))}{T('trucks', 'Camiones', String(trucks.length))}{T('works', 'Trabajos', String(works.length))}</div></div>
      <div className="max-h-[118px] space-y-1 overflow-y-auto text-[12px]">
        {tab === 'docks' && Array.from({ length: W.layout.docks }).map((_, i) => { const t = trucks.find(x => x.dock === i + 1 && x.status === 'en_muelle');
          return <div key={i} className="flex items-center gap-2 rounded-lg px-1.5 py-1"><b className="w-16 text-ink-900">Muelle {i + 1}</b>{t ? <><span className="font-mono text-brand-700">{t.plate}</span><span className="flex-1 truncate text-ink-500">{t.operation}</span><Pill tone="green">Ocupado</Pill></> : <><span className="flex-1 text-ink-400">Sin camión asignado</span><Pill>Libre</Pill></>}</div>; })}
        {tab === 'lifts' && lifts.map(f => <div key={f.id} className="flex items-center gap-2 px-1.5 py-1"><b className="w-16">{f.code}</b><span className="flex-1 truncate text-ink-500">{f.activity || '—'}</span><Pill tone={f.status === 'en_uso' ? 'brand' : f.status === 'mantenimiento' ? 'amber' : 'green'}>{f.status === 'en_uso' ? 'En uso' : f.status === 'mantenimiento' ? 'Mantenimiento' : 'Operativo'}</Pill></div>)}
        {tab === 'trucks' && trucks.map(t => <div key={t.id} className="flex items-center gap-2 px-1.5 py-1"><span className="w-20 font-mono text-brand-700">{t.plate}</span><span className="flex-1 truncate text-ink-500">{t.carrier} · {t.driver}</span><Pill tone={t.status === 'en_muelle' ? 'green' : t.status === 'en_ruta' ? 'brand' : 'slate'}>{t.status.replace('_', ' ')}</Pill></div>)}
        {tab === 'works' && works.map(w => <div key={w.id} className="flex items-center gap-2 px-1.5 py-1"><b className="w-20 text-ink-900">{w.number}</b><span className="flex-1 truncate text-ink-500">{w.category} · {w.description}</span><Pill tone={w.status === 'proceso' ? 'brand' : 'slate'}>{WORK_STATUS[w.status]}</Pill></div>)}
      </div>
    </div>
  );
}
