import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StockSheet, type SheetCtl } from './StockSheet';
import { ErpStockSheet } from './ErpStockSheet';
import { ERP_SITES, erpRowsOf, erpSummary, useErpStock, type ErpSite, type ErpView } from '../data/erpStock';
import { Factory, Warehouse } from 'lucide-react';
import { planOf, propName } from '../scene/yard';
import { factoryStock } from '../domain/factory';
import { Boxes as BoxesIcon, Eye, EyeOff, Home, Layers3, Minus, Plus, RotateCcw, RotateCw, Truck, Forklift as ForkliftIcon, ArrowRight, ArrowLeft, Check, MapPin, DoorOpen, User as UserIcon, Play, Pause, Sun, Moon, Clock3, Camera, Undo2, Table2 } from 'lucide-react';
import { forgetCamView, useCamViews } from '../scene/camView';
import { NIGHT_FROM, NIGHT_TO, useIsNight, useNightMode, type NightMode } from '../scene/night';
import { WarehouseScene, type CamCmd } from '../scene/Scene';
import { useStore, usePeriod } from '../data/store';
import { useStatusMaps } from '../data/hooks';
import { analyze, makeCtx, STATUS_META, TRANSIT, COMMITTED, can, type StockStatus } from '../domain/calc';
import { relocate, FLOW } from '../domain/ops';
import type { WarehouseId, Transfer, Truck as TruckT, Dataset } from '../domain/types';
import { TRANSFER_STATUS, WORK_STATUS } from '../domain/types';
import { Btn, StatusBadge, cov, gs, n0, n1, rot, whName, inputCls, Pill } from '../ui/kit';
import { useUser } from '../data/store';
import { CLEAR, EASE, revealBlocks, Count, Enter, Meter, gsap, reduced, useBump, useGSAP, useSlidePill } from '../ui/motion';
import { simStats, PHASE_LABEL, PHASE_TONE, inWords, opForklifts, truckSim, useSimTick, useSimPlaying, useSimSpeed, simPlay, simPause, simRestart, simSetSpeed, SPEEDS } from '../scene/sim';

const FILTERS: StockStatus[] = ['SOBRESTOCK', 'BAJA', 'SIN_MOVIMIENTO', 'ALTA', 'CRITICO'];

/** Controles de cámara. Con scope: "Guardar vista" deja la cámara actual como inicio de esa vista (general o depósito)
 *  y, si hay una guardada, "Volver al inicio original" la borra (pedido del usuario: botón repuesto el 9 dic 2026). */
export function SceneControls({ onCmd, scope }: { onCmd: (k: CamCmd['kind']) => void; scope?: string }) {
  const saved = !!scope && !!useCamViews()[scope]; const [ok, setOk] = useState(false);
  useEffect(() => { if (!ok) return; const t = setTimeout(() => setOk(false), 1800); return () => clearTimeout(t); }, [ok]);
  const cls = 'grid h-9 w-9 place-items-center rounded-xl transition duration-200 active:scale-90';
  const b = (k: CamCmd['kind'], icon: React.ReactNode, t: string) => <button key={k} title={t} aria-label={t} onClick={() => onCmd(k)} className={`${cls} text-ink-600 hover:bg-brand-50 hover:text-brand-700`}>{icon}</button>;
  const sep = <span className="mx-auto my-1 h-px w-5 bg-ink-200/80" />;
  // vista de inicio abajo de todo y destacada (pedido del usuario, 9 dic 2026): es el botón que más se usa
  return <div data-anim className="flex w-[46px] flex-col items-center rounded-[18px] bg-white/95 p-[5px] shadow-[0_14px_34px_-14px_rgba(8,24,52,.45)] ring-1 ring-ink-200/80">
    {b('in', <Plus size={17} strokeWidth={2.2} />, 'Acercar')}{b('out', <Minus size={17} strokeWidth={2.2} />, 'Alejar')}
    {sep}{b('left', <RotateCcw size={16} />, 'Girar a la izquierda')}{b('right', <RotateCw size={16} />, 'Girar a la derecha')}
    {scope && <>{sep}
      <button title={ok ? 'Vista guardada' : 'Guardar esta vista como inicio'} aria-label="Guardar esta vista como inicio" onClick={() => { onCmd('save'); setOk(true); }} className={`${cls} ${ok ? 'bg-emerald-50 text-emerald-600' : 'text-ink-600 hover:bg-brand-50 hover:text-brand-700'}`}>{ok ? <Check size={16} /> : <Camera size={16} />}</button>
      {saved && <button title="Volver al inicio original (borra la vista guardada)" aria-label="Volver al inicio original" onClick={() => forgetCamView(scope)} className={`${cls} text-ink-400 hover:bg-ink-100 hover:text-ink-700`}><Undo2 size={16} /></button>}
    </>}
    <button title={saved ? 'Volver a la vista guardada' : 'Volver a la vista de inicio'} aria-label="Volver a la vista de inicio" onClick={() => onCmd('reset')}
      className="mt-1.5 grid h-10 w-9 place-items-center rounded-xl bg-gradient-to-b from-brand-500 to-brand-600 text-white shadow-[0_8px_18px_-8px_rgba(11,79,138,.9)] ring-1 ring-brand-700/30 transition duration-200 hover:from-brand-600 hover:to-brand-700 active:scale-90"><Home size={17} strokeWidth={2.2} /></button>
  </div>;
}

/** Controles de la simulación DEMO: iniciar / pausar / reiniciar / velocidad. En pausa la escena deja de redibujarse. */
function SimControls() {
  const playing = useSimPlaying(); const speed = useSimSpeed(); const ref = useSlidePill(playing);
  const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
  const b = (on: () => void, icon: React.ReactNode, t: string, active = false) => <button title={t} aria-label={t} data-active={active} onClick={on} className={`relative grid h-8 w-8 place-items-center rounded-lg transition-colors active:scale-95 ${active ? 'text-white' : 'text-ink-700 hover:bg-ink-100'}`}>{icon}</button>;
  return <div ref={ref as React.RefObject<HTMLDivElement>} data-anim className="relative flex items-center gap-1 rounded-2xl bg-white/95 p-1 pl-2.5 shadow-card ring-1 ring-ink-200">
    <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-lg bg-brand-600" />
    <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-amber-600">Simulación DEMO</span>
    {b(simPlay, <Play size={15} />, 'Iniciar', playing)}{b(simPause, <Pause size={15} />, 'Pausar', !playing)}{b(simRestart, <RotateCcw size={15} />, 'Reiniciar el ciclo')}
    <button title={`Velocidad de la simulación (pasar a ×${String(next).replace('.', ',')})`} aria-label={`Velocidad ×${String(speed).replace('.', ',')}`} onClick={() => simSetSpeed(next)}
      className={`h-8 min-w-[42px] rounded-lg px-1.5 text-[12px] font-bold tabular-nums transition-colors active:scale-95 ${speed === 1 ? 'text-ink-700 hover:bg-ink-100' : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 hover:bg-amber-100'}`}>×{String(speed).replace('.', ',')}</button>
  </div>;
}

/** Día / Noche / Auto (según la hora de la computadora). */
function NightControls() {
  const { mode, setMode } = useNightMode(); const night = useIsNight(); const ref = useSlidePill(mode);
  const b = (m: NightMode, icon: React.ReactNode, t: string) => <button title={t} aria-label={t} aria-pressed={mode === m} data-active={mode === m} onClick={() => setMode(m)} className={`relative flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12px] font-bold transition-colors active:scale-95 ${mode === m ? 'text-white' : 'text-ink-700 hover:bg-ink-100'}`}>{icon}{m === 'auto' && <span>Auto</span>}</button>;
  return <div ref={ref as React.RefObject<HTMLDivElement>} data-anim className="relative flex items-center gap-1 rounded-2xl bg-white/95 p-1 shadow-card ring-1 ring-ink-200">
    <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-lg bg-brand-600" />
    {b('dia', <Sun size={15} />, 'Día')}{b('noche', <Moon size={15} />, 'Noche')}{b('auto', <Clock3 size={15} />, `Automático por hora: noche de ${NIGHT_FROM} a ${NIGHT_TO} h (ahora ${night ? 'noche' : 'día'})`)}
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
/** Abre el panel de stock del depósito (desde el panel lateral, ya dentro del depósito en 3D). */
const OpenStock = createContext<(site: ErpSite) => void>(() => {});
/** Momento del vuelo de la cámara (1,6 s) en que vuelve el panel lateral del depósito: cuando ya casi llegó y está frenando.
 *  El stock ya no se abre solo (pedido del usuario, 10 dic 2026): primero la vista cercana del depósito y "Ver stock" lo abre. */
const SHEET_AT = 1050;

/** El mapa queda montado siempre (armar la escena 3D cuesta 1-2 s de pantalla trabada): con active=false está oculto
 *  y sin dibujar; al volver, la cabecera de datos y el panel entran de nuevo con GSAP. */
export function MapPage({ active = true }: { active?: boolean }) {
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
  useEffect(() => { if (!active) set({ mapSel: null }); }, [active, set]);
  const prevSel = useRef(sel);
  useEffect(() => { const was = prevSel.current; prevSel.current = sel; if (was?.startsWith('fab:') && !sel && scope === 'ALL') setCmd(c => ({ n: c.n + 1, kind: 'reset' })); }, [sel, scope]);
  useEffect(() => () => set({ mapSel: null }), [set]);
  const single = scope !== 'ALL';
  const side = useRef<HTMLElement>(null); const root = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const el = side.current; if (!active || !el || !root.current || reduced()) return;
    revealBlocks(root.current);
    gsap.from(el, { x: 380, autoAlpha: 0, duration: 0.8, delay: 0.1, ease: EASE.out, clearProps: CLEAR });
  }, { dependencies: [active] });
  const toggle = (s: StockStatus) => setVisible(v => { const n = new Set(v ?? []); n.has(s) ? n.delete(s) : n.add(s); return n.size ? n : null; });
  const panelKey = sel ?? (single ? 'site' : 'all');
  useEffect(() => { side.current?.scrollTo({ top: 0 }); }, [panelKey]); // cada panel empieza arriba (no hereda el scroll del anterior)
  // panel de stock: lo abre "Ver stock" (stock ERP del almacén; sin planilla, el del sistema si lo pide). Cerrarlo deja la
  // vista del depósito; "Mapa" vuelve a la vista general mientras la cámara se aleja
  const [sheet, setSheet] = useState<{ site: ErpView; legacy?: boolean } | null>(null);
  useEffect(() => useErpStock.getState().init(), []);
  // "Otros almacenes" se pide desde la barra de arriba (Shell): el mapa lo abre cuando está activo
  const req = useErpStock(s => s.request);
  useEffect(() => { if (!req || !active) return; useErpStock.getState().open(null); set({ mapSel: null }); setSheet({ site: req }); }, [req, active, set]); const sheetCtl = useRef<SheetCtl | null>(null); const prevScope = useRef(scope);
  // mientras la cámara viaja al depósito no se muestra el panel lateral (pedido del usuario): solo el zoom y después el stock
  const [zooming, setZooming] = useState(false);
  const closeSheet = useCallback(() => { const c = sheetCtl.current; if (c) c.exit(() => setSheet(null)); else setSheet(null); }, []);
  useEffect(() => {
    const was = prevScope.current; prevScope.current = scope;
    if (!active) { setSheet(null); setZooming(false); return; }
    if (scope === 'ALL') { setZooming(false); if (was !== 'ALL') closeSheet(); return; } // al volver de un depósito; no cierra lo que se abrió en la general
    if (scope === was) return;
    setZooming(true);
    const t = setTimeout(() => { set({ mapSel: null }); setZooming(false); }, reduced() ? 0 : SHEET_AT); return () => clearTimeout(t);
  }, [scope, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const backToMap = useCallback(() => { closeSheet(); set({ scope: 'ALL', mapSel: null }); }, [closeSheet, set]);
  const openStock = useCallback((site: ErpSite) => setSheet({ site }), []);
  const dim = sheet || zooming ? 'pointer-events-none opacity-0' : 'opacity-100';
  // pantallas angostas (< 1280 px): sin columna lateral; el panel del depósito o de la selección aparece como hoja abajo
  const sheetPanel = single || !!sel;

  return (
    <div ref={root} className="relative h-full min-h-[640px] overflow-hidden">
      <div className="absolute inset-0 isolate"><WarehouseScene active={active} ds={ds} scope={scope} intel={intel} interior={interior} visible={visible} status={status} selected={sel} onSelect={onSelect} cmd={cmd} highlight={highlight} panelRight={372} panelBottom={16} panelTop={156} /></div>
      {/* capa de inteligencia */}
      <div className={`pointer-events-none absolute bottom-5 left-0 right-[372px] transition-opacity duration-300 flex flex-col-reverse items-center gap-2 px-4 max-xl:right-0 2xl:right-0 ${sheetPanel ? 'max-xl:bottom-[calc(42%+20px)]' : ''} ${sheet || zooming ? 'opacity-0 [&_*]:!pointer-events-none' : '[&>*]:pointer-events-auto'}`}><div className="flex flex-wrap items-center justify-center gap-2">{ds.mode === 'demo' && <SimControls />}<NightControls />{single && 
        <div data-anim className="flex items-center gap-1 rounded-2xl bg-white/95 p-1 shadow-card ring-1 ring-ink-200">
          <button onClick={() => { const on = !intel; setIntel(on); if (on) setInterior(true); }} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-bold transition ${intel ? 'bg-brand-600 text-white' : 'text-ink-700 hover:bg-ink-100'}`}><Layers3 size={15} />Mapa de inteligencia</button>
          <button onClick={() => setInterior(!interior)} className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-bold text-ink-700 hover:bg-ink-100">{interior ? <EyeOff size={15} /> : <Eye size={15} />}{interior ? 'Ver techo' : 'Ver interior'}</button>
        </div>}</div>
        {single && intel && interior && <Enter k="chips" stagger={false} className="flex flex-wrap justify-center gap-1.5"><div className="contents">
          {FILTERS.map(s => { const m = STATUS_META[s]; const on = !visible || visible.has(s);
            return <button key={s} onClick={() => toggle(s)} className={`flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11.5px] font-semibold shadow-sm ring-1 transition ${visible?.has(s) ? 'ring-2' : 'ring-ink-200'} ${on ? '' : 'opacity-45'}`} style={visible?.has(s) ? { boxShadow: `0 0 0 2px ${m.color}` } : undefined}><i className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.label}</button>; })}
          <span className="flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11.5px] font-semibold text-ink-500 shadow-sm ring-1 ring-ink-200"><i className="h-2.5 w-2.5 rounded-full bg-[#5B86F5]" />En traslado</span>
          {visible && <button onClick={() => setVisible(null)} className="rounded-full bg-ink-900 px-2.5 py-1 text-[11.5px] font-semibold text-white">Mostrar todo</button>}
        </div></Enter>}
      </div>
      <div className={`absolute right-[372px] top-[156px] transition-opacity duration-300 max-xl:right-4 ${dim}`}><SceneControls scope={scope} onCmd={k => setCmd(c => ({ n: c.n + 1, kind: k }))} /></div>
      <aside ref={side} className={`${dim} absolute right-4 top-[156px] max-h-[calc(100%-172px)] w-[344px] overflow-y-auto rounded-2xl bg-white/95 shadow-card ring-1 ring-ink-200 transition-opacity duration-300 ${sheetPanel ? 'max-xl:inset-x-3 max-xl:bottom-3 max-xl:top-auto max-xl:max-h-[42%] max-xl:w-auto' : 'max-xl:hidden'}`}>
        <OpenStock.Provider value={openStock}><Enter k={panelKey} from="right">
          {sel ? <Inspector k={sel} onClose={() => set({ mapSel: null })} /> : single ? <SitePanel wh={scope as WarehouseId} /> : <OverviewPanel />}
        </Enter></OpenStock.Provider>
      </aside>
      {sheet && (sheet.legacy && (sheet.site === 'CEN' || sheet.site === 'LSB')
        ? <StockSheet key={'old' + sheet.site} wh={sheet.site} ctl={sheetCtl} onBack={closeSheet} onMap={backToMap} />
        : <ErpStockSheet key={sheet.site} site={sheet.site} name={sheet.site === 'OTROS' ? 'Otros almacenes' : sheet.site === 'FAB' ? ERP_SITES.FAB.name : whName(sheet.site)} ctl={sheetCtl} onClose={closeSheet} onMap={backToMap}
            onLegacy={(sheet.site === 'CEN' || sheet.site === 'LSB') && ds.balances.some(b => b.warehouseId === sheet.site) ? () => setSheet({ site: sheet.site, legacy: true }) : undefined} />)}
    </div>
  );
}


/* ───────── Inspector según la selección ───────── */
function Inspector({ k, onClose }: { k: string; onClose: () => void }) {
  const kind = k.split(':')[0];
  if (kind === 'truck') return <TruckPanel id={k.split(':')[1]} onClose={onClose} />;
  if (kind === 'fork') return <ForkPanel id={k.split(':')[1]} onClose={onClose} />;
  if (kind === 'dock') return <DockPanel wh={k.split(':')[1] as WarehouseId} n={+k.split(':')[2]} onClose={onClose} />;
  if (kind === 'site') return <SitePanel wh={k.split(':')[1] as WarehouseId} />;
  if (kind === 'fab') return <FactoryPanel id={k.slice(4)} onClose={onClose} />;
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
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const demo = ds.mode === 'demo'; useSimTick(demo);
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
    {tr && <button onClick={() => set({ mapSel: 'trf:' + tr.id })} className="mt-3 flex w-full items-center gap-3 rounded-xl bg-brand-50 p-3 text-left ring-1 ring-brand-100 hover:ring-brand-300">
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

/** Tablero de la fábrica (pedido del usuario, 10 dic 2026): mismo lugar y lenguaje que el panel de un depósito.
 *  Datos reales del almacén SAP LDFA (planilla STOCK): conteos, unidades de medida (cada una con su total, nunca
 *  sumadas entre sí) y los materiales con cantidad bloqueada. Sin planilla, lo dice (no se inventan números). */
function FactoryPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const ds = useStore(s => s.ds); const openStock = useContext(OpenStock);
  const props = useMemo(() => planOf(ds).props ?? [], [ds]); const f = props.find(p => p.id === id);
  const snap = useErpStock(s => s.snap); const rows = useMemo(() => erpRowsOf(snap, 'FAB'), [snap]); const sum = useMemo(() => erpSummary(rows), [rows]);
  const blocked = useMemo(() => rows.filter(r => (r.blocked ?? 0) > 0).sort((a, b) => (b.blocked ?? 0) - (a.blocked ?? 0)).slice(0, 5), [rows]);
  const demo = ds.mode === 'demo';
  if (!f) return null;
  const name = props.filter(p => p.kind === 'fabrica').length > 1 ? propName(f, props) : 'Fábrica';
  const q = (v: number) => v.toLocaleString('es-PY', { maximumFractionDigits: 2 });
  return <div className="p-4">
    <div className="mb-3 flex items-center justify-between gap-2">
      <button onClick={onClose} className="flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[12px] font-bold text-brand-600 hover:bg-brand-50"><ArrowLeft size={14} />Vista general</button>
      <button onClick={() => openStock('FAB')} title={`Stock ERP · almacén ${ERP_SITES.FAB.code}`} className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-2.5 py-1.5 text-[12px] font-bold text-white transition hover:bg-brand-700 active:scale-95"><Table2 size={14} />Ver stock</button>
    </div>
    <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl wt-icon text-brand-600"><Factory size={20} /></span><div><div className="text-[10.5px] font-bold uppercase tracking-wide text-brand-600">Almacén de fábrica · SAP {ERP_SITES.FAB.code}</div><div className="text-[17px] font-extrabold text-ink-900">{name}</div><div className="text-[11.5px] text-ink-500">{snap ? <>Planilla {snap.fileName} · {new Date(snap.loadedAt).toLocaleDateString('es-PY')}</> : 'Sin planilla STOCK cargada'}</div></div></div>
    {rows.length ? <>
      <div className="mt-3 flex flex-wrap gap-1.5"><Pill tone="brand">{n0(sum.units.length)} unidades de medida</Pill>{sum.blocked > 0 && <Pill tone="red">{sum.blocked} con bloqueo</Pill>}</div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat l="Materiales" v={n0(sum.materials)} s="códigos con stock" />
        <Stat l="Filas" v={n0(sum.rows)} s={sum.rows !== sum.materials ? 'por lote' : 'una por material'} />
        <Stat l="Con ubicación" v={`${Math.round((sum.located / sum.rows) * 100)} %`} bar={sum.located / sum.rows} s={`${n0(sum.located)} de ${n0(sum.rows)} filas`} />
        <Stat l="Con bloqueo" v={n0(sum.blocked)} s="filas" />
      </div>
      <div className="mt-4 flex items-center justify-between text-[13px] font-bold text-ink-900">Libre utilización por unidad<span className="text-[11px] font-semibold text-ink-400">no se suman entre sí</span></div>
      <div className="mt-1 divide-y divide-ink-100">{sum.units.slice(0, 6).map(u => <div key={u.unit} className="flex items-center justify-between gap-2 py-1.5 text-[12.5px]">
        <span className="flex items-center gap-2"><b className="w-10 font-mono text-[11.5px] text-brand-700">{u.unit}</b><span className="text-ink-500">{n0(u.rows)} filas</span></span><b className="tabular-nums text-ink-900">{q(u.free)} {u.unit}</b></div>)}</div>
      {blocked.length > 0 && <>
        <div className="mt-4 text-[13px] font-bold text-ink-900">Materiales con bloqueo</div>
        <div className="mt-1 divide-y divide-ink-100">{blocked.map(r => <div key={r.sourceRow} className="flex items-center gap-2 py-2">
          <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold text-ink-900">{r.description || r.material}</span><span className="block font-mono text-[10.5px] text-ink-400">{r.material}{r.lot ? ` · ${r.lot}` : ''}</span></span>
          <b className="shrink-0 text-[12px] tabular-nums text-red-600">{q(r.blocked ?? 0)} {r.unit}</b></div>)}</div>
      </>}
    </> : <div className="mt-4 rounded-xl bg-ink-50 p-3 text-[12px] text-ink-600 ring-1 ring-ink-100">{snap ? `La planilla no tiene filas del almacén ${ERP_SITES.FAB.code}.` : <>Cargá la planilla STOCK desde <b>Ver stock</b> para ver el almacén {ERP_SITES.FAB.code}.</>}</div>}
    {demo && <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">DEMO · los camiones y autoelevadores de la fábrica son una simulación; el stock es el de la planilla.</div>}
  </div>;
}

function useWhCtx(wh: WarehouseId) { const ds = useStore(s => s.ds); const period = usePeriod(); return useMemo(() => makeCtx(ds, wh, period), [ds, wh, period]); }

function SitePanel({ wh }: { wh: WarehouseId }) {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const ctx = useWhCtx(wh); const W = ds.warehouses.find(w => w.id === wh)!; const openStock = useContext(OpenStock);
  const as = useMemo(() => ds.products.map(p => analyze(ctx, p)).filter(a => a.stock.onHand > 0), [ds.products, ctx]);
  const units = as.reduce((a, x) => a + x.stock.onHand, 0); const value = as.reduce((a, x) => a + (x.value ?? 0), 0);
  const locs = ds.locations.filter(l => l.warehouseId === wh).length; const used = new Set(ds.balances.filter(b => b.warehouseId === wh && b.locationId).map(b => b.locationId)).size;
  const pend = ds.balances.filter(b => b.warehouseId === wh && !b.locationId).reduce((a, b) => a + b.qty, 0);
  useSimTick(ds.mode === 'demo'); const docks = simStats(ds, wh).busy; // mismo criterio que la barra de arriba y las luces de muelle
  const dockBump = useBump<HTMLSpanElement>(docks); // llega o se va un camión: la pastilla "late" (las tarjetas reaccionan a la escena)
  const top = [...as].sort((a, b) => (b.value ?? 0) - (a.value ?? 0)).slice(0, 5);
  const lifts = ds.forklifts.filter(f => f.warehouseId === wh);
  const over = as.filter(a => a.status === 'SOBRESTOCK').length, crit = as.filter(a => a.status === 'CRITICO').length;
  return (
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button onClick={() => set({ scope: 'ALL', mapSel: null })} className="flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[12px] font-bold text-brand-600 hover:bg-brand-50"><ArrowLeft size={14} />Vista general</button>
        <button onClick={() => openStock(wh)} title={`Stock ERP · almacén ${ERP_SITES[wh].code}`} className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-2.5 py-1.5 text-[12px] font-bold text-white transition hover:bg-brand-700 active:scale-95"><Table2 size={14} />Ver stock</button>
      </div>
      <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl wt-icon text-brand-600"><BoxesIcon size={20} /></span><div><div className="text-[10.5px] font-bold uppercase tracking-wide text-brand-600">Depósito · {wh === 'CEN' ? 'WH-01' : 'WH-02'}</div><div className="text-[17px] font-extrabold text-ink-900">{W.name}</div><div className="text-[11.5px] text-ink-500">{W.address}</div></div></div>
      <div className="mt-3 flex flex-wrap gap-1.5"><Pill tone="green">Operativo</Pill><span ref={dockBump} className="inline-flex"><Pill tone={docks ? 'brand' : 'slate'} live={docks > 0}>{docks}/{W.layout.docks} muelles ocupados</Pill></span>{over > 0 && <Pill tone="amber">{over} con sobrestock</Pill>}{crit > 0 && <Pill tone="red">{crit} críticos</Pill>}</div>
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

/** Vista general: resumen de todos los almacenes del predio. Los depósitos con sus números; la fábrica aparece igual,
 *  pero sin números porque su stock todavía no está conectado (no se inventan). */
function OverviewPanel() {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const c1 = useWhCtx('CEN'), c2 = useWhCtx('LSB');
  const rows = useMemo(() => ([['CEN', c1], ['LSB', c2]] as const).map(([wh, c]) => { const as = ds.products.map(p => analyze(c, p)); return { wh, units: as.reduce((a, x) => a + x.stock.onHand, 0), value: as.reduce((a, x) => a + (x.value ?? 0), 0), over: as.filter(a => a.status === 'SOBRESTOCK').length, overV: as.reduce((a, x) => a + (x.status === 'SOBRESTOCK' ? x.overValue ?? 0 : 0), 0), crit: as.filter(a => a.status === 'CRITICO').length }; }), [ds.products, c1, c2]);
  const props = useMemo(() => planOf(ds).props ?? [], [ds]); const fabs = props.filter(p => p.kind === 'fabrica'); const openStock = useContext(OpenStock);
  // fábrica: con la planilla STOCK cargada, conteos reales del almacén LDFA; sin ella, lo de antes (DEMO o sin datos)
  const erp = useErpStock(s => s.snap); const fe = useMemo(() => { const r = erpRowsOf(erp, 'FAB'); return r.length ? erpSummary(r) : null; }, [erp]); const fab = fe ? null : factoryStock(ds.mode);
    /** fila de indicador: punto de color solo si hay algo que mirar (el color nunca va solo: va con el número) */
  const kv = (l: string, v: React.ReactNode, dot?: string) => <div className="flex items-center justify-between gap-2 py-1.5 text-[12px]">
    <span className="flex items-center gap-1.5 text-ink-500">{dot && <i className="h-1.5 w-1.5 rounded-full" style={{ background: dot }} />}{l}</span><b className="tabular-nums text-ink-900">{v}</b></div>;
  const head = (icon: React.ReactNode, name: string, sub: string, right: React.ReactNode) => <div className="flex items-center gap-3">
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-50 to-brand-100 text-brand-600 ring-1 ring-brand-200/70">{icon}</span>
    <span className="min-w-0 flex-1"><b className="block text-[14.5px] leading-tight tracking-tight text-ink-900">{name}</b><span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-400">{sub}</span></span>{right}</div>;
  return <div className="p-4">
    <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-brand-600">Vista general</div>
    <div className="mt-0.5 text-[19px] font-extrabold tracking-tight text-ink-900">Almacenes ALAS</div>
    <div className="text-[12px] text-ink-500">{rows.length} depósitos{fabs.length ? ` · ${fabs.length === 1 ? '1 almacén' : fabs.length + ' almacenes'} de fábrica` : ''}</div>
    {rows.map(r => <button key={r.wh} onClick={() => set({ scope: r.wh })} className="group mt-3 block w-full rounded-2xl bg-white p-3.5 text-left ring-1 ring-ink-200 transition duration-300 hover:-translate-y-0.5 hover:shadow-card hover:ring-brand-300">
      {head(<Warehouse size={18} />, whName(r.wh), `Depósito · ${r.wh === 'CEN' ? 'WH-01' : 'WH-02'}`,
        <span className="flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-bold text-ink-300 transition duration-300 group-hover:bg-brand-50 group-hover:text-brand-600">Ver<ArrowRight size={13} className="transition duration-300 group-hover:translate-x-0.5" /></span>)}
      <div className="mt-3 flex items-baseline gap-1.5"><b className="text-[20px] font-extrabold leading-none tabular-nums tracking-tight text-ink-900"><Count v={r.units} fmt={n0} /></b><span className="text-[11.5px] font-semibold text-ink-400">unidades</span></div>
      <div className="mt-2.5 divide-y divide-ink-100 border-t border-ink-100">{kv('Valor a costo', gs(r.value))}{kv('Sobrestock', r.over ? `${r.over} · ${gs(r.overV)}` : 'Ninguno', r.over ? '#F97316' : undefined)}{kv('Críticos', r.crit ? r.crit : 'Ninguno', r.crit ? '#DC2626' : undefined)}</div>
    </button>)}
    {fabs.map(f => <div key={f.id} role="button" tabIndex={0} onClick={() => set({ mapSel: 'fab:' + f.id })} onKeyDown={e => { if (e.key === 'Enter') set({ mapSel: 'fab:' + f.id }); }}
      className="group mt-2.5 block w-full cursor-pointer rounded-2xl bg-white p-3.5 text-left ring-1 ring-ink-200 transition duration-300 hover:-translate-y-0.5 hover:shadow-card hover:ring-brand-300">
      {head(<Factory size={18} />, fabs.length > 1 ? propName(f, props) : 'Fábrica', `Almacén · ${ERP_SITES.FAB.code}`, <span className="flex items-center gap-1.5">{fe ? <Pill tone="brand">SAP · {ERP_SITES.FAB.code}</Pill> : fab ? <Pill tone="amber">DEMO</Pill> : <Pill>Sin datos</Pill>}
        <span className="flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-bold text-ink-300 transition duration-300 group-hover:bg-brand-50 group-hover:text-brand-600">Ver<ArrowRight size={13} className="transition duration-300 group-hover:translate-x-0.5" /></span></span>)}
      {fe ? <>
        <div className="mt-3 flex items-baseline gap-1.5"><b className="text-[20px] font-extrabold leading-none tabular-nums tracking-tight text-ink-900"><Count v={fe.materials} fmt={n0} /></b><span className="text-[11.5px] font-semibold text-ink-400">materiales</span></div>
        <div className="mt-2.5 divide-y divide-ink-100 border-t border-ink-100">{kv('Filas (por lote)', n0(fe.rows))}{kv('Con bloqueo', fe.blocked ? fe.blocked : 'Ninguno', fe.blocked ? '#DC2626' : undefined)}</div>
      </> : <>
        <div className="mt-3 flex items-baseline gap-1.5"><b className={`text-[20px] font-extrabold leading-none tabular-nums tracking-tight ${fab ? 'text-ink-900' : 'text-ink-300'}`}>{fab ? <Count v={fab.units} fmt={n0} /> : '—'}</b><span className="text-[11.5px] font-semibold text-ink-400">unidades</span></div>
        {fab && <div className="mt-2.5 divide-y divide-ink-100 border-t border-ink-100">{kv('Valor a costo', gs(fab.value))}{kv('Sobrestock', fab.over ? `${fab.over} · ${gs(fab.overV)}` : 'Ninguno', fab.over ? '#F97316' : undefined)}{kv('Críticos', fab.crit ? fab.crit : 'Ninguno', fab.crit ? '#DC2626' : undefined)}</div>}
        <p className="mt-1.5 text-[11px] text-ink-400">{fab ? 'Datos de ejemplo. ' : ''}Cargá la planilla STOCK para ver el almacén {ERP_SITES.FAB.code}.</p>
      </>}
      <button onClick={e => { e.stopPropagation(); openStock('FAB'); }} title={`Stock ERP · almacén ${ERP_SITES.FAB.code}`} className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-50 py-2 text-[12px] font-bold text-brand-700 ring-1 ring-brand-100 transition hover:bg-brand-100 active:scale-[.98]"><Table2 size={14} />Ver stock</button>
    </div>)}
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
