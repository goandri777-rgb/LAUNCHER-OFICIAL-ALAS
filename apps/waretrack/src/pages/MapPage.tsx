import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StockSheet, type SheetCtl } from './StockSheet';
import { ErpStockSheet } from './ErpStockSheet';
import { ERP_SITES, erpCodes, erpRowsOf, erpSummary, useErpStock, type ErpSite, type ErpView } from '../data/erpStock';
import { ROTS, ROT_HINT, ROT_LABEL, rotIndex, rotSummary, useRotation, type Rot } from '../data/rotation';
import { BAR_ROTS, ROT_COLOR } from '../ui/rotation';
import { AlertTriangle, Boxes, ChevronRight, Factory, LayoutGrid, Warehouse } from 'lucide-react';
import { planOf, propName } from '../scene/yard';
import { Eye, EyeOff, Home, Layers3, Minus, Plus, RotateCcw, RotateCw, Truck, Forklift as ForkliftIcon, ArrowRight, ArrowLeft, Check, MapPin, DoorOpen, User as UserIcon, Sun, Moon, Clock3, Camera, Undo2, Table2 } from 'lucide-react';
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
import { CLEAR, EASE, revealBlocks, Count, Enter, Meter, gsap, reduced, useGSAP, useSlidePill } from '../ui/motion';
import { PHASE_LABEL, PHASE_TONE, inWords, opForklifts, truckSim, useSimTick } from '../scene/sim';

const FILTERS: StockStatus[] = ['SOBRESTOCK', 'BAJA', 'SIN_MOVIMIENTO', 'ALTA', 'CRITICO'];

/** Controles de cámara. Con scope: "Guardar vista" deja la cámara actual como inicio de esa vista (general o depósito)
 *  y, si hay una guardada, "Volver al inicio original" la borra (pedido del usuario: botón repuesto el 9 dic 2026). */
export function SceneControls({ onCmd, scope }: { onCmd: (k: CamCmd['kind']) => void; scope?: string }) {
  const saved = !!scope && !!useCamViews()[scope]; const [ok, setOk] = useState(false);
  useEffect(() => { if (!ok) return; const t = setTimeout(() => setOk(false), 1800); return () => clearTimeout(t); }, [ok]);
  const cls = 'grid h-8 w-8 place-items-center rounded-xl transition duration-200 active:scale-90';
  const b = (k: CamCmd['kind'], icon: React.ReactNode, t: string) => <button key={k} title={t} aria-label={t} onClick={() => onCmd(k)} className={`${cls} text-ink-600 hover:bg-brand-50 hover:text-brand-700`}>{icon}</button>;
  const sep = <span className="mx-1 h-5 w-px bg-ink-200/80" />;
  // horizontal, en la barra de abajo (pedido del usuario, 10 dic 2026); la vista de inicio al final y destacada
  return <div data-anim className="flex items-center gap-0.5 rounded-2xl bg-white/95 p-1 shadow-card ring-1 ring-ink-200">
    {b('in', <Plus size={17} strokeWidth={2.2} />, 'Acercar')}{b('out', <Minus size={17} strokeWidth={2.2} />, 'Alejar')}
    {sep}{b('left', <RotateCcw size={16} />, 'Girar a la izquierda')}{b('right', <RotateCw size={16} />, 'Girar a la derecha')}
    {scope && <>{sep}
      <button title={ok ? 'Vista guardada' : 'Guardar esta vista como inicio'} aria-label="Guardar esta vista como inicio" onClick={() => { onCmd('save'); setOk(true); }} className={`${cls} ${ok ? 'bg-emerald-50 text-emerald-600' : 'text-ink-600 hover:bg-brand-50 hover:text-brand-700'}`}>{ok ? <Check size={16} /> : <Camera size={16} />}</button>
      {saved && <button title="Volver al inicio original (borra la vista guardada)" aria-label="Volver al inicio original" onClick={() => forgetCamView(scope)} className={`${cls} text-ink-400 hover:bg-ink-100 hover:text-ink-700`}><Undo2 size={16} /></button>}
    </>}
    <button title={saved ? 'Volver a la vista guardada' : 'Volver a la vista de inicio'} aria-label="Volver a la vista de inicio" onClick={() => onCmd('reset')}
      className="ml-1 grid h-8 w-9 place-items-center rounded-lg bg-gradient-to-b from-brand-500 to-brand-600 text-white shadow-[0_8px_18px_-8px_rgba(13,91,131,.9)] ring-1 ring-brand-700/30 transition duration-200 hover:from-brand-600 hover:to-brand-700 active:scale-90"><Home size={17} strokeWidth={2.2} /></button>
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
  useEffect(() => { const was = prevSel.current; prevSel.current = sel; if (was?.startsWith('fab:') && !sel && scope === 'ALL') setCmd(c => ({ n: c.n + 1, kind: 'reset' }));
    if (!sel?.startsWith('fab:') || was === sel || !active) return;
    setZooming(true); const t = setTimeout(() => { setZooming(false); setSheet({ site: 'FAB' }); }, reduced() ? 0 : SHEET_AT); return () => { clearTimeout(t); setZooming(false); };
  }, [sel, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => set({ mapSel: null }), [set]);
  const single = scope !== 'ALL';
  const side = useRef<HTMLElement>(null); const root = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const el = side.current; if (!active || !el || !root.current || reduced()) return;
    revealBlocks(root.current);
    gsap.from(el, { x: 380, autoAlpha: 0, duration: 0.8, delay: 0.1, ease: EASE.out, clearProps: CLEAR });
  }, { dependencies: [active] });
  const toggle = (s: StockStatus) => setVisible(v => { const n = new Set(v ?? []); n.has(s) ? n.delete(s) : n.add(s); return n.size ? n : null; });
  const panelKey = sel ?? 'all';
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
    const t = setTimeout(() => { set({ mapSel: null }); setZooming(false); setSheet({ site: scope as ErpSite }); }, reduced() ? 0 : SHEET_AT); return () => clearTimeout(t);
  }, [scope, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const backToMap = useCallback(() => { closeSheet(); set({ scope: 'ALL', mapSel: null }); }, [closeSheet, set]);
  const openStock = useCallback((site: ErpSite) => setSheet({ site }), []);
  const dim = sheet || zooming ? 'pointer-events-none opacity-0' : 'opacity-100';
  // la tabla abierta al entrar a un depósito: cerrarla (X, Esc, velo o Mapa) vuelve al mapa general (ya no hay vista de depósito)
  const closeFab = useCallback(() => { closeSheet(); set({ mapSel: null }); }, [closeSheet, set]);
  const closeAny = sheet && single && sheet.site === scope ? backToMap : sheet?.site === 'FAB' && sel?.startsWith('fab:') ? closeFab : closeSheet;
  // pantallas angostas (< 1280 px): sin columna lateral; el panel del depósito o de la selección aparece como hoja abajo
  const sheetPanel = !!sel && !sel.startsWith('site:');
  // alto de esa hoja (en saltos de 16 px para no re-encuadrar por cada píxel): la cámara encuadra el área libre de arriba
  const [sheetH, setSheetH] = useState(0);
  useEffect(() => { const el = side.current; if (!el || typeof ResizeObserver === 'undefined') return; const ro = new ResizeObserver(() => setSheetH(Math.ceil(el.offsetHeight / 16) * 16)); ro.observe(el); return () => ro.disconnect(); }, []);

  return (
    <div ref={root} className="relative h-full min-h-[640px] overflow-hidden">
      <div className="absolute inset-0 isolate"><WarehouseScene active={active} ds={ds} scope={scope} intel={intel} interior={interior} visible={visible} status={status} selected={sel} onSelect={onSelect} cmd={cmd} highlight={highlight} panelRight={420} panelBottom={16} panelTop={90} panelSheet={sheetPanel ? sheetH + 12 : 0} /></div>
      {/* capa de inteligencia */}
      <div className={`pointer-events-none absolute bottom-5 left-0 right-[420px] transition-opacity duration-300 flex flex-col-reverse items-center gap-2 px-4 max-xl:right-0 2xl:right-0 ${sheetPanel ? 'max-xl:bottom-[calc(42%+20px)]' : ''} ${sheet || zooming ? 'opacity-0 [&_*]:!pointer-events-none' : '[&>*]:pointer-events-auto'}`}><div className="flex flex-wrap items-center justify-center gap-2"><SceneControls scope={scope} onCmd={k => setCmd(c => ({ n: c.n + 1, kind: k }))} /><NightControls />{single && 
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
      <aside ref={side} className={`${dim} absolute right-4 top-[90px] max-h-[calc(100%-106px)] w-[392px] overflow-y-auto rounded-2xl bg-white/95 shadow-card ring-1 ring-ink-200 transition-opacity duration-300 ${sheetPanel ? 'max-xl:inset-x-3 max-xl:bottom-3 max-xl:top-auto max-xl:max-h-[42%] max-xl:w-auto' : 'max-xl:hidden'}`}>
        <OpenStock.Provider value={openStock}><Enter k={panelKey} from="right">
          {sel ? <Inspector k={sel} onClose={() => set({ mapSel: null })} /> : <OverviewPanel />}
        </Enter></OpenStock.Provider>
      </aside>
      {sheet && (sheet.legacy && (sheet.site === 'CEN' || sheet.site === 'LSB')
        ? <StockSheet key={'old' + sheet.site} wh={sheet.site} ctl={sheetCtl} onBack={closeAny} onMap={backToMap} />
        : <ErpStockSheet key={sheet.site} site={sheet.site} name={sheet.site === 'OTROS' ? 'Otros almacenes' : sheet.site === 'FAB' ? ERP_SITES.FAB.name : whName(sheet.site)} ctl={sheetCtl} onClose={closeAny} onMap={backToMap}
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
  if (kind === 'site') return null;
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
      <button onClick={() => openStock('FAB')} className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-2.5 py-1.5 text-[12px] font-bold text-white transition hover:bg-brand-700 active:scale-95"><Table2 size={14} />Ver stock</button>
    </div>
    <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl wt-icon text-brand-600"><Factory size={20} /></span><div><div className="text-[17px] font-extrabold text-ink-900">{name}</div><div className="text-[11.5px] text-ink-500">{snap ? <>Planilla {snap.fileName} · {new Date(snap.loadedAt).toLocaleDateString('es-PY')}</> : 'Sin planilla STOCK cargada'}</div></div></div>
    {rows.length ? <>
      <div className="mt-3 flex flex-wrap gap-1.5"><Pill tone="brand">{n0(sum.units.length)} unidades de medida</Pill>{sum.blocked > 0 && <Pill tone="red">{sum.blocked} con bloqueo</Pill>}</div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat l="Materiales" v={n0(sum.materials)} s="códigos con stock" />
        <Stat l="Filas" v={n0(sum.rows)} s={sum.rows !== sum.materials ? 'por lote' : 'una por material'} />
        <Stat l="Bajo mínimo" v={sum.withMin ? n0(sum.below) : '—'} s={sum.withMin ? `de ${n0(sum.withMin)} con mínimo` : 'sin mínimos cargados'} />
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
    </> : <div className="mt-4 rounded-xl bg-ink-50 p-3 text-[12px] text-ink-600 ring-1 ring-ink-100">{snap ? 'La planilla no tiene filas de la fábrica.' : <>Cargá la planilla STOCK desde la pestaña <b>Stock</b> para ver el stock de la fábrica.</>}</div>}
    {demo && <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">DEMO · los camiones y autoelevadores de la fábrica son una simulación; el stock es el de la planilla.</div>}
  </div>;
}

function useWhCtx(wh: WarehouseId) { const ds = useStore(s => s.ds); const period = usePeriod(); return useMemo(() => makeCtx(ds, wh, period), [ds, wh, period]); }

function Stat({ l, v, s, bar }: { l: string; v: string; s?: string; bar?: number }) {
  return <div className="rounded-xl bg-ink-50 p-2.5 ring-1 ring-ink-100"><div className="text-[11px] font-semibold text-ink-500">{l}</div><div className="truncate text-[15px] font-extrabold text-ink-900">{v}</div>{bar !== undefined && <div className="wt-track mt-1 h-1.5 overflow-hidden rounded-full bg-ink-200"><Meter frac={bar} /></div>}{s && <div className="text-[10.5px] text-ink-400">{s}</div>}</div>;
}

/** Vista general (rehecha 10 dic 2026; participación y ventas por almacén agregadas el mismo día, pedido del usuario con la carpeta STOCK como base, pedido del usuario): cada almacén con sus
 *  materiales de la planilla STOCK y su rotación (Analisis_Stock_Rotacion): barra Alta · Normal · Baja · Sin ventas,
 *  quiebres y exceso valorizado a precio de venta. Las cantidades no se suman entre unidades de medida distintas: se
 *  cuentan materiales. Sin planilla STOCK quedan las unidades DEMO, marcadas. La tarjeta entra al almacén. */
const pct = (v: number, t: number) => (t ? `${((v / t) * 100).toLocaleString('es-PY', { maximumFractionDigits: 1 })} %` : '—');
const pctFmt = (n: number) => `${n.toLocaleString('es-PY', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const SITE_TAB: { id: 'ALL' | ErpSite; label: string; full?: string; icon: React.ReactNode; c: string }[] = [
  { id: 'ALL', label: 'General', icon: <LayoutGrid size={14} />, c: '#0D5B83' },
  { id: 'CEN', label: 'Central', icon: <Warehouse size={14} />, c: '#17729E' },
  { id: 'LSB', label: 'Luque', full: 'Luque-Sanber', icon: <Warehouse size={14} />, c: '#0E7490' },
  { id: 'FAB', label: 'Fábrica', icon: <Factory size={14} />, c: '#475569' },
];
/** códigos de "Status mat." que dicen que el material rota (A alta, B media) */
const SAP_ROTA = new Set(['A', 'B']);

/** Pestañas del panel: misma pastilla que las secciones de arriba (seg3 del Tablero): blanca, íconos de color y
 *  píldora que se desliza con rebote y toma el color de la pestaña. */
function PanelTabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: string; full?: string; icon: React.ReactNode; c: string }[] }) {
  const box = useRef<HTMLDivElement>(null); const placed = useRef(false);
  useGSAP(() => {
    const el = box.current; if (!el) return;
    const b = el.querySelector<HTMLElement>('[data-active="true"]'), pill = el.querySelector<HTMLElement>('[data-pill]'); if (!b || !pill) return;
    const to = { x: b.offsetLeft - 4, width: b.offsetWidth, backgroundColor: tabs.find(t => t.id === value)?.c ?? '#0D5B83', autoAlpha: 1 };
    if (placed.current && !reduced()) gsap.to(pill, { ...to, duration: 0.45, ease: 'back.out(1.5)', overwrite: true }); else gsap.set(pill, to);
    placed.current = true;
  }, { dependencies: [value] });
  return <div ref={box} className="relative flex w-full rounded-[14px] bg-white p-1 ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)]">
    <span data-pill className="pointer-events-none invisible absolute bottom-1 left-1 top-1 w-0 rounded-[10px] shadow-[0_6px_16px_rgba(13,91,131,.28)]" />
    {tabs.map(t => { const on = t.id === value;
      return <button key={t.id} data-active={on} onClick={() => onChange(t.id)} title={t.full ?? t.label} style={{ '--c': t.c } as React.CSSProperties}
        className={`relative z-[1] flex h-[34px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[10px] px-1.5 text-[12px] font-extrabold transition-colors duration-200 ${on ? 'text-white' : 'text-ink-600 hover:text-[var(--c)]'}`}>
        <span className={`shrink-0 transition-colors ${on ? 'text-white' : 'text-[var(--c)]'}`}>{t.icon}</span><span className="truncate">{t.label}</span>
      </button>; })}
  </div>;
}

/** Indicador: rótulo arriba, valor y una línea de contexto. */
function Kpi({ l, v, s, tone = 'text-brand-800', icon }: { l: string; v: React.ReactNode; s?: React.ReactNode; tone?: string; icon?: React.ReactNode }) {
  return <div data-in className="min-w-0 rounded-xl bg-white px-3 py-2.5 ring-1 ring-ink-200/80">
    <div className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-ink-400">{icon}{l}</div>
    <div className={`mt-1 truncate text-[15px] font-bold leading-tight tabular-nums tracking-tight ${tone}`}>{v}</div>
    {s && <div className="mt-0.5 truncate text-[10.5px] text-ink-400">{s}</div>}
  </div>;
}

/** Rotación en filas: punto · nombre · barra · porcentaje (y materiales al pasar el mouse). Las barras crecen con GSAP. */
function RotRows({ by }: { by: Record<Rot, number> }) {
  const t = BAR_ROTS.reduce((a, k) => a + (by[k] ?? 0), 0); const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => { const el = ref.current; if (!el || reduced()) return;
    gsap.from(el.querySelectorAll('[data-bar]'), { scaleX: 0, transformOrigin: '0% 50%', duration: 0.9, ease: 'expo.out', stagger: 0.07, delay: 0.15, clearProps: CLEAR }); }, { scope: ref, dependencies: [t, by.ALTA] });
  if (!t) return null;
  return <div ref={ref} className="space-y-1.5">
    {BAR_ROTS.map(k => { const v = by[k] ?? 0; const f = v / t;
      return <div key={k} title={`${n0(v)} materiales · ${ROT_HINT[k]}`} className="grid grid-cols-[78px_1fr_52px] items-center gap-2 text-[11.5px]">
        <span className="flex items-center gap-1.5 font-semibold text-ink-600"><span className={`h-2 w-2 shrink-0 rounded-full ${k === 'SIN VENTAS' ? 'ring-1 ring-inset ring-ink-300' : ''}`} style={{ background: ROT_COLOR[k] }} />{ROT_LABEL[k]}</span>
        <span className="h-1.5 overflow-hidden rounded-full bg-ink-100"><span data-bar className={`block h-full rounded-full ${k === 'SIN VENTAS' ? 'ring-1 ring-inset ring-ink-300/70' : ''}`} style={{ width: `${Math.max(f * 100, v ? 1.5 : 0)}%`, background: k === 'SIN VENTAS' ? '#C3CFDC' : ROT_COLOR[k] }} /></span>
        <b className="text-right tabular-nums text-brand-800"><Count v={f * 100} fmt={pctFmt} /></b>
      </div>; })}
  </div>;
}

/** Resumen ejecutivo (rehecho 10 dic 2026 para gerencia, pedido del usuario: "que se entienda de entrada"). Entra en una
 *  sola vista: pestañas General · Central · Luque-Sanber · Fábrica con el estilo de las secciones de arriba.
 *  General: totales, participación de cada almacén en materiales y ventas, y la rotación de los tres.
 *  Por almacén: rotación, ventas, exceso, quiebres, bajo mínimo de SAP, materiales que SAP marca que rotan y no
 *  vendieron, y los 3 más vendidos. Todo sale de los Excel de la pestaña Stock; montos a precio de venta (sin costo). */
function OverviewPanel() {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const c1 = useWhCtx('CEN'), c2 = useWhCtx('LSB');
  const erp = useErpStock(s => s.snap); const rotSnap = useRotation(s => s.snap);
  useEffect(() => { useErpStock.getState().init(); useRotation.getState().init(); }, []);
  const props = useMemo(() => planOf(ds).props ?? [], [ds]); const fab = props.find(p => p.kind === 'fabrica');
  const [tab, setTab] = useState<'ALL' | ErpSite>('ALL');
  const SITES: ErpSite[] = ['CEN', 'LSB', 'FAB'];
  const info = useMemo(() => Object.fromEntries(SITES.map(s => {
    const rows = erpRowsOf(erp, s); const code = ERP_SITES[s].code; const rs = rotSummary(rotSnap, code); const idx = rotIndex(rotSnap, code);
    const sapOff = rotSnap ? new Set(rows.filter(r => SAP_ROTA.has((r.status ?? '').trim().toUpperCase()) && idx.get(r.material)?.rot === 'SIN VENTAS').map(r => r.material)).size : 0;
    const top = rotSnap ? rotSnap.rows.filter(r => r.code === code && r.sold > 0 && r.price).sort((a, b) => b.sold * b.price! - a.sold * a.price!).slice(0, 3) : [];
    return [s, { sum: rows.length ? erpSummary(rows) : null, rs, mats: new Set(rows.map(x => x.material)), sapOff, top }];
  })) as Record<ErpSite, { sum: ReturnType<typeof erpSummary> | null; rs: ReturnType<typeof rotSummary>; mats: Set<string>; sapOff: number; top: NonNullable<typeof rotSnap>['rows'] }>, [erp, rotSnap]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = useMemo(() => new Set(SITES.flatMap(s => [...info[s].mats])).size, [info]); // eslint-disable-line react-hooks/exhaustive-deps
  const matSum = SITES.reduce((a, s) => a + (info[s].sum?.materials ?? 0), 0);
  const salesTotal = SITES.reduce((a, s) => a + (info[s].rs?.sales ?? 0), 0);
  const allBy = useMemo(() => Object.fromEntries(ROTS.map(k => [k, SITES.reduce((a, s) => a + (info[s].rs?.by[k] ?? 0), 0)])) as Record<Rot, number>, [info]); // eslint-disable-line react-hooks/exhaustive-deps
  const others = useMemo(() => erpCodes(erpRowsOf(erp, 'OTROS')).length, [erp]);
  // sin planilla: unidades DEMO (como antes)
  const demo = useMemo(() => Object.fromEntries(([['CEN', c1], ['LSB', c2]] as const).map(([wh, c]) => [wh, ds.products.map(p => analyze(c, p)).reduce((a, x) => a + Math.max(0, x.stock.onHand), 0)])) as Record<'CEN' | 'LSB', number>, [ds.products, c1, c2]);

  // entrada y cambio de pestaña: el contenido sube en cascada
  const body = useRef<HTMLDivElement>(null);
  useGSAP(() => { const el = body.current; if (!el || reduced()) return;
    gsap.from(el.querySelectorAll('[data-in]'), { autoAlpha: 0, y: 10, duration: 0.45, ease: EASE.out, stagger: 0.045, clearProps: CLEAR });
    gsap.from(el.querySelectorAll('[data-grow]'), { scaleX: 0, transformOrigin: '0% 50%', duration: 0.9, ease: 'expo.out', stagger: 0.06, delay: 0.2, clearProps: CLEAR }); }, { scope: body, dependencies: [tab, !!erp, !!rotSnap] });

  const sec = (t: string, right?: React.ReactNode) => <div data-in className="mb-1.5 mt-3 flex items-baseline justify-between"><span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400">{t}</span>{right}</div>;
  const enter = (s: ErpSite) => (s === 'FAB' ? fab && set({ mapSel: 'fab:' + fab.id }) : set({ scope: s }));
  const name = (s: ErpSite) => (s === 'FAB' ? 'Fábrica' : whName(s));

  if (!erp) return <div className="p-4">
    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">Almacenes ALAS</div>
    <div className="mt-1 flex items-baseline gap-2"><span className="text-[34px] font-light leading-none tabular-nums tracking-tight text-brand-800"><Count v={demo.CEN + demo.LSB} fmt={n0} /></span><span className="text-[12px] text-ink-400">unidades</span><Pill tone="amber">DEMO</Pill></div>
    <p className="mt-3 rounded-xl bg-brand-50/70 px-3 py-2.5 text-[12px] text-brand-800 ring-1 ring-brand-100">Datos de ejemplo. Cargá los Excel de la carpeta STOCK en la pestaña <b>Stock</b>.</p>
  </div>;

  const cur = tab === 'ALL' ? null : info[tab];
  return <div className="p-4">
    {/* cabecera: número grande y fino, como la marca */}
    <div className="text-center">
      <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">{tab === 'ALL' ? 'Almacenes ALAS' : name(tab)}</div>
      <div className="mt-1 flex items-baseline justify-center gap-2"><span className="text-[34px] font-light leading-none tabular-nums tracking-tight text-brand-800"><Count v={tab === 'ALL' ? total : cur?.sum?.materials ?? 0} fmt={n0} /></span><span className="text-[12px] font-semibold text-ink-400">materiales</span></div>
      <div className="mt-1 text-[11px] text-ink-400">{tab === 'ALL' ? `en stock · 2 depósitos y fábrica` : `${pct(cur?.sum?.materials ?? 0, matSum)} de los materiales de ALAS`}{rotSnap?.period ? ` · ventas ${rotSnap.period}` : ''}</div>
    </div>
    <div className="mt-3"><PanelTabs value={tab} onChange={setTab} tabs={SITE_TAB} /></div>

    <div ref={body}>
      {tab === 'ALL' ? <>
        {rotSnap && <div data-in className="mt-3 grid grid-cols-2 gap-2">
          <Kpi l="Ventas del período" v={gs(salesTotal)} s={`${n0(SITES.reduce((a, s) => a + (info[s].rs?.sellers ?? 0), 0))} materiales vendieron`} />
          <Kpi l="Exceso de stock" v={gs(SITES.reduce((a, s) => a + (info[s].rs?.excessValue ?? 0), 0))} s="a precio de venta · cubre más de 90 días" />
        </div>}
        {sec('Participación por almacén', <span className="text-[10px] font-semibold text-ink-400">materiales · ventas</span>)}
        <div className="space-y-1">
          {SITES.map(s => { const m = info[s].sum?.materials ?? 0, v = info[s].rs?.sales ?? 0;
            return <button data-in key={s} onClick={() => setTab(s)} className="group grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-xl px-2.5 py-2 text-left transition hover:bg-brand-50/70">
              <span className="flex items-center gap-2 text-[12.5px] font-bold text-ink-800">{name(s)}<ChevronRight size={13} className="text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" /></span>
              <span className="text-right text-[12px] tabular-nums"><b className="text-brand-800">{pct(m, matSum)}</b><span className="mx-1.5 text-ink-300">·</span><b className={v ? 'text-brand-800' : 'text-ink-400'}>{rotSnap ? (v ? pct(v, salesTotal) : 'sin ventas') : '—'}</b></span>
              <span className="col-span-2 flex h-1.5 gap-1"><span className="overflow-hidden rounded-full bg-ink-100" style={{ flex: 1 }}><span data-grow className="block h-full rounded-full bg-brand-600" style={{ width: `${matSum ? (m / matSum) * 100 : 0}%` }} /></span>
                <span className="overflow-hidden rounded-full bg-ink-100" style={{ flex: 1 }}><span data-grow className="block h-full rounded-full bg-[#3A8DB5]" style={{ width: `${salesTotal ? (v / salesTotal) * 100 : 0}%` }} /></span></span>
            </button>; })}
        </div>
        {rotSnap && <>{sec('Rotación de los tres almacenes')}<div data-in><RotRows by={allBy} /></div></>}
      </> : cur && cur.sum ? <>
        {cur.rs && <>{sec('Rotación', <span className="text-[10px] font-semibold text-ink-400">% de materiales con stock</span>)}<div data-in><RotRows by={cur.rs.by} /></div></>}
        {cur.rs && <div data-in className="mt-3 grid grid-cols-2 gap-2">
          <Kpi l="Ventas del período" v={cur.rs.sales ? gs(cur.rs.sales) : 'Sin ventas'} tone={cur.rs.sales ? 'text-brand-800' : 'text-ink-400'} s={cur.rs.sales ? `${pct(cur.rs.sales, salesTotal)} de las ventas` : 'en el período'} />
          <Kpi l="Exceso de stock" v={cur.rs.excessValue ? gs(cur.rs.excessValue) : '—'} s="a precio de venta · más de 90 días" />
          <Kpi l="Quiebres" v={n0(cur.rs.by.QUIEBRE)} tone={cur.rs.by.QUIEBRE ? 'text-red-600' : 'text-brand-800'} s="vendieron sin stock" />
          <Kpi l="Bajo mínimo SAP" v={cur.sum.withMin ? n0(cur.sum.below) : '—'} tone={cur.sum.below ? 'text-amber-600' : 'text-brand-800'} s={cur.sum.withMin ? `de ${n0(cur.sum.withMin)} con mínimo` : 'sin mínimos en SAP'} />
        </div>}
        {cur.sapOff > 0 && <div data-in className="mt-2 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900 ring-1 ring-amber-200">
          <AlertTriangle size={14} className="mt-px shrink-0" /><span><b className="tabular-nums">{n0(cur.sapOff)}</b> materiales que SAP marca de alta o media rotación no vendieron en el período.</span></div>}
        {cur.top.length > 0 && <>{sec('Más vendidos')}
          <div className="space-y-1">{cur.top.map((r, i) => <div data-in key={r.material} className="flex items-center gap-2.5 rounded-lg px-1 py-0.5">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-brand-50 text-[11px] font-extrabold text-brand-700 ring-1 ring-brand-100">{i + 1}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[12px] font-semibold text-ink-800" title={r.description}>{r.description}</span><span className="block font-mono text-[10px] text-ink-400">{r.material} · {n0(r.sold)} {r.unit}</span></span>
            <b className="shrink-0 text-[11.5px] tabular-nums text-brand-800">{gs(r.sold * r.price!)}</b>
          </div>)}</div></>}
        <div data-in className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={() => useErpStock.getState().open(tab as ErpSite)} className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-brand-600 text-[12px] font-bold text-white shadow-pill transition hover:bg-brand-700 active:scale-95"><Table2 size={14} />Ver stock</button>
          <button onClick={() => enter(tab as ErpSite)} className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-white text-[12px] font-bold text-brand-700 ring-1 ring-brand-200 transition hover:bg-brand-50 active:scale-95">Ir al depósito<ArrowRight size={14} /></button>
        </div>
      </> : <p data-in className="mt-4 text-center text-[12px] text-ink-400">La planilla no tiene stock de este almacén.</p>}
    </div>

    {others > 0 && <button onClick={() => useErpStock.getState().open('OTROS')} className="group mt-3 flex w-full items-center gap-2.5 border-t border-ink-100 px-1 pt-2.5 text-left">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-brand-100 transition group-hover:bg-brand-600 group-hover:text-white"><Boxes size={14} /></span>
      <span className="min-w-0 flex-1 text-[12px] font-bold text-ink-700">Otros almacenes</span>
      <span className="text-[11.5px] font-bold tabular-nums text-brand-800">{n0(others)} <span className="font-semibold text-ink-400">códigos</span></span>
      <ArrowRight size={14} className="text-brand-600/40 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
    </button>}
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
