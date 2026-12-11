import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { StockSheet, type SheetCtl } from './StockSheet';
import { ErpStockSheet } from './ErpStockSheet';
import { TransferSheet } from './TransferSheet';
import { ERP_SITES, erpCodes, erpRowsOf, erpSummary, siteOfCode, useErpStock, type ErpSite, type ErpView } from '../data/erpStock';
import { ROTS, SUG_HORIZONS, coverageWords, transferSuggestions, type Rot } from '../data/rotation';
import { Boxes, Factory, Warehouse } from 'lucide-react';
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
import { SITES, SITE_LABEL, pct, rotPcts, salesOf, useOverview, useSalesHistory } from '../ui/overview';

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
/** Al volver a la vista general (vuelo de 1,6 s) los paneles reaparecen cuando la cámara aterrizó: encima del 3D en vuelo
 *  la GT 710 no llega a 60 FPS. */
const BACK_AT = 1700;

/** El mapa queda montado siempre (armar la escena 3D cuesta 1-2 s de pantalla trabada): con active=false está oculto
 *  y sin dibujar; al volver, la cabecera de datos y el panel entran de nuevo con GSAP. */
export function MapPage({ active = true }: { active?: boolean }) {
  const ds = useStore(s => s.ds); const scope = useStore(s => s.scope); const set = useStore(s => s.set); const sel = useStore(s => s.mapSel);
  const status = useStatusMaps();
  const [intel, setIntel] = useState(false); const [interior, setInterior] = useState(false);
  const [visible, setVisible] = useState<Set<StockStatus> | null>(null);
  const [cmd, setCmd] = useState<CamCmd>({ n: 0, kind: 'reset' });
  const highlight = useMemo(() => new Set(ds.transfers.filter(t => COMMITTED.includes(t.status)).flatMap(t => t.items.map(i => `${t.origin}|${i.productId}`))), [ds.transfers]);
  // estable: la escena 3D está en memo y no debe volver a dibujarse por cada render de la página
  const onSelect = useCallback((k: string | null) => {
    if (!k) return set({ mapSel: null });
    if (k.startsWith('site:')) { const wh = k.slice(5) as WarehouseId; if (useStore.getState().scope !== wh) return set({ scope: wh, mapSel: null }); }
    set({ mapSel: k });
  }, [set]);
  useEffect(() => { if (!active) set({ mapSel: null }); }, [active, set]);
  const prevSel = useRef(sel);
  useEffect(() => { const was = prevSel.current; prevSel.current = sel; if (was?.startsWith('fab:') && !sel && scope === 'ALL') { setCmd(c => ({ n: c.n + 1, kind: 'reset' })); if (!reduced()) { setZooming(true); const t = setTimeout(() => setZooming(false), BACK_AT - 400); return () => { clearTimeout(t); setZooming(false); }; } }
    if (!sel?.startsWith('fab:') || was === sel || !active) return;
    setZooming(true); const t = setTimeout(() => { setZooming(false); setSheet({ site: 'FAB' }); }, reduced() ? 0 : SHEET_AT); return () => { clearTimeout(t); setZooming(false); };
  }, [sel, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => set({ mapSel: null }), [set]);
  const single = scope !== 'ALL';
  const side = useRef<HTMLElement>(null); const root = useRef<HTMLDivElement>(null); const rail = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const el = side.current; if (!active || !el || !root.current || reduced()) return;
    revealBlocks(root.current);
    gsap.from(el, { x: 380, autoAlpha: 0, duration: 0.8, delay: 0.1, ease: EASE.out, clearProps: CLEAR });
    if (rail.current) gsap.from(rail.current, { x: -340, autoAlpha: 0, duration: 0.8, delay: 0.15, ease: EASE.out, clearProps: CLEAR });
  }, { dependencies: [active] });
  const toggle = (s: StockStatus) => setVisible(v => { const n = new Set(v ?? []); n.has(s) ? n.delete(s) : n.add(s); return n.size ? n : null; });
  const panelKey = sel ?? 'all';
  useEffect(() => { side.current?.scrollTo({ top: 0 }); }, [panelKey]); // cada panel empieza arriba (no hereda el scroll del anterior)
  // panel de stock: lo abre "Ver stock" (stock ERP del almacén; sin planilla, el del sistema si lo pide). Cerrarlo deja la
  // vista del depósito; "Mapa" vuelve a la vista general mientras la cámara se aleja
  const [sheet, setSheet] = useState<{ site: ErpView; legacy?: boolean } | null>(null);
  /** tabla de traslados sugeridos abierta (horizonte y ruta elegidos) */ const [trf, setTrf] = useState<{ hz: number; route: string | null } | null>(null);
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
    // al volver de un depósito; no cierra lo que se abrió en la general. Dos cuadros después: primero la escena cambia de
    // detalle (con la tabla tapando) y recién entonces la tabla sale, fluida
    if (scope === 'ALL') { if (was === 'ALL' || reduced()) { setZooming(false); if (was !== 'ALL') closeSheet(); return; }
      // los paneles vuelven cuando la cámara aterriza (como al entrar): encima del 3D en movimiento bajaban a ~25 FPS
      setZooming(true); requestAnimationFrame(() => requestAnimationFrame(closeSheet)); const t = setTimeout(() => setZooming(false), BACK_AT); return () => { clearTimeout(t); setZooming(false); }; }
    if (scope === was) return;
    setZooming(true);
    const t = setTimeout(() => { set({ mapSel: null }); setZooming(false); setSheet({ site: scope as ErpSite }); }, reduced() ? 0 : SHEET_AT); return () => clearTimeout(t);
  }, [scope, active]); // eslint-disable-line react-hooks/exhaustive-deps
  // desde un depósito la tabla la cierra el efecto de arriba (después del cambio de detalle); desde la general, enseguida
  const backToMap = useCallback(() => { const was = useStore.getState().scope; set({ scope: 'ALL', mapSel: null }); if (was === 'ALL') closeSheet(); }, [closeSheet, set]);
  const openStock = useCallback((site: ErpSite) => setSheet({ site }), []);
  const hid = !!(sheet || zooming || trf); const dim = hid ? 'opacity-0' : 'opacity-100';
  // la tabla abierta al entrar a un depósito: cerrarla (X, Esc, velo o Mapa) vuelve al mapa general (ya no hay vista de depósito)
  const closeFab = useCallback(() => { closeSheet(); set({ mapSel: null }); }, [closeSheet, set]);
  const closeAny = sheet && single && sheet.site === scope ? backToMap : sheet?.site === 'FAB' && sel?.startsWith('fab:') ? closeFab : closeSheet;
  // pantallas angostas (< 1280 px): sin columna lateral; el panel del depósito o de la selección aparece como hoja abajo
  const sheetPanel = !!sel && !sel.startsWith('site:');
  // alto de esa hoja (en saltos de 16 px para no re-encuadrar por cada píxel): la cámara encuadra el área libre de arriba
  const [sheetH, setSheetH] = useState(0);
  // mismo alto para las dos columnas del mapa: el de la más alta (se mide el contenido real de cada una)
  const [railNat, setRailNat] = useState(0); const [sideNat, setSideNat] = useState(0);
  useEffect(() => { const c = side.current?.firstElementChild as HTMLElement | null; if (!c || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setSideNat(c.offsetHeight)); ro.observe(c); return () => ro.disconnect(); }, [panelKey]);
  const eqH = !sel && railNat && sideNat ? Math.max(railNat, sideNat) : 0;
  useEffect(() => { const el = side.current; if (!el || typeof ResizeObserver === 'undefined') return; const ro = new ResizeObserver(() => setSheetH(Math.ceil(el.offsetHeight / 16) * 16)); ro.observe(el); return () => ro.disconnect(); }, []);

  return (
    <div ref={root} className="relative h-full min-h-[640px] overflow-hidden">
      <div className="absolute inset-0 isolate"><WarehouseScene active={active} ds={ds} scope={scope} intel={intel} interior={interior} visible={visible} status={status} selected={sel} onSelect={onSelect} cmd={cmd} highlight={highlight} panelRight={428} panelLeft={RAIL_W + 16} panelBottom={16} panelTop={90} panelSheet={sheetPanel ? sheetH + 12 : 0} /></div>
      {/* capa de inteligencia */}
      <div className={`pointer-events-none absolute bottom-5 left-0 right-[428px] transition-opacity duration-300 flex flex-col-reverse items-center gap-2 px-4 max-xl:right-0 2xl:right-0 ${sheetPanel ? 'max-xl:bottom-[calc(42%+20px)]' : ''} ${sheet || zooming || trf ? 'opacity-0 [&_*]:!pointer-events-none' : '[&>*]:pointer-events-auto'}`}><div className="flex flex-wrap items-center justify-center gap-2"><SceneControls scope={scope} onCmd={k => setCmd(c => ({ n: c.n + 1, kind: k }))} /><NightControls />{single && 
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
      {/* las dos columnas centradas a lo alto, del mismo ancho y alto, letra un escalón más chica (pedido del usuario, 11 dic 2026) */}
      <div className={`${dim} pointer-events-none absolute bottom-4 left-4 top-[90px] flex flex-col justify-center transition-opacity duration-300 max-xl:hidden`} style={{ width: RAIL_W }}><div ref={rail} className={`max-h-full overflow-y-auto ${hid ? '' : 'pointer-events-auto'}`}><LeftRail onOpen={setTrf} minH={eqH} onNat={setRailNat} fill={sideNat} /></div></div>
      <div className={`${dim} pointer-events-none absolute bottom-4 right-4 top-[90px] flex w-[400px] flex-col justify-center transition-opacity duration-300 ${sheetPanel ? 'max-xl:inset-x-3 max-xl:bottom-3 max-xl:top-[58%] max-xl:w-auto max-xl:justify-end' : 'max-xl:hidden'}`}>
      <aside ref={side} style={{ minHeight: eqH || undefined }} className={`flex max-h-full flex-col overflow-y-auto rounded-2xl ${sel ? "" : "justify-center"} bg-white/95 shadow-card ring-1 ring-ink-200 ${hid ? '' : 'pointer-events-auto'}`}>
        <OpenStock.Provider value={openStock}><Enter k={panelKey} from="right">
          {sel ? <Inspector k={sel} onClose={() => set({ mapSel: null })} /> : <OverviewPanel />}
        </Enter></OpenStock.Provider>
      </aside></div>
      {trf && <TransferSheet initial={trf.hz} route={trf.route} onClose={() => setTrf(null)} />}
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

/** Resumen de almacenes (rehecho 10 dic 2026 para gerencia, pedido del usuario: "a una vista, los 3 almacenes con los
 *  datos principales"). Sin pestañas: una tarjeta por almacén con materiales, participación, rotación (barra apilada
 *  Alta · Normal · Baja · Sin ventas), ventas, exceso y quiebres, y avisos de SAP. Todo sale de los Excel de la pestaña
 *  Stock; montos a precio de venta (la planilla no trae costo). Sin planilla STOCK quedan las unidades DEMO, marcadas. */
const RAIL_W = 400;
const SHORT: Record<ErpSite, string> = { CEN: 'Central', LSB: 'Luque', FAB: 'Fábrica' };
/** días enteros: "4 días", "1 día", "menos de 1 día" */
const days = (d: number | null) => (d === null || !Number.isFinite(d) ? '—' : d < 1 ? 'menos de 1 día' : `${n0(Math.floor(d))} ${Math.floor(d) === 1 ? 'día' : 'días'}`);
const shortOf = (code: string) => { const s = siteOfCode(code); return s ? SHORT[s] : code; };

/** Semana · Mes: misma píldora deslizante que los filtros. */
function HorizonToggle({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const ref = useSlidePill(value);
  return <div ref={ref as React.RefObject<HTMLDivElement>} className="relative flex shrink-0 rounded-[12px] bg-white p-0.5 ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)]">
    <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-[10px] bg-brand-600 shadow-[0_6px_16px_rgba(13,91,131,.28)]" />
    {SUG_HORIZONS.map(h => <button key={h.id} data-active={value === h.id} onClick={() => onChange(h.id)} title={`Cubrir ${h.id} días de venta`}
      className={`relative h-7 rounded-[10px] px-2.5 text-[11.5px] font-bold transition-colors duration-200 ${value === h.id ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}>{h.label}</button>)}
  </div>;
}

/** Columna izquierda del mapa: traslados sugeridos según ventas (pedido del usuario, 10 dic 2026). Cada fila dice en
 *  palabras qué llevar, de dónde y a dónde; Semana · Mes cambia el horizonte; "Ver reporte" abre la tabla completa. */
function LeftRail({ onOpen, minH = 0, onNat, fill = 0 }: { onOpen: (o: { hz: number; route: string | null }) => void; /** alto a igualar con el panel derecho */ minH?: number; /** alto natural del contenido */ onNat?: (h: number) => void; /** alto del panel derecho: se suman filas hasta llegar */ fill?: number }) {
  const { erp, rotSnap } = useOverview(); const [hz, setHz] = useState<number>(30);
  /** ruta elegida en las tarjetas (filtra la lista); null = todas */ const [pick, setPick] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  useGSAP(() => { const el = body.current; if (!el || reduced()) return;
    gsap.from(el.querySelectorAll('[data-in]'), { autoAlpha: 0, y: 8, duration: 0.45, ease: EASE.out, stagger: 0.04, clearProps: CLEAR });
    gsap.from(el.querySelectorAll('[data-grow]'), { scaleX: 0, transformOrigin: '0% 50%', duration: 0.9, ease: 'expo.out', stagger: 0.08, delay: 0.2, clearProps: CLEAR }); }, { scope: body, dependencies: [hz, !!erp, !!rotSnap] });
  // al elegir una ruta solo cambia la lista: sus filas entran en cascada
  const first = useRef(true);
  useGSAP(() => { if (first.current) { first.current = false; return; } const el = body.current; if (!el || reduced()) return;
    gsap.fromTo(el.querySelectorAll('[data-row]'), { autoAlpha: 0, x: -8 }, { autoAlpha: 1, x: 0, duration: 0.35, ease: EASE.out, stagger: 0.035, clearProps: CLEAR }); }, { scope: body, dependencies: [pick] });
  // alto natural = tarjeta menos el relleno que empuja el botón al pie
  const spacer = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = body.current, sp = spacer.current; if (!el || !sp || !onNat || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => onNat(el.offsetHeight - sp.offsetHeight)); ro.observe(el); return () => { ro.disconnect(); onNat(0); }; }, [!!erp, !!rotSnap]); // eslint-disable-line react-hooks/exhaustive-deps
  // filas: 6 o las que entren hasta el alto del panel derecho (sin hueco arriba de "Ver todos")
  const [rows, setRows] = useState(6);
  useEffect(() => { const el = body.current, sp = spacer.current; if (!el || !sp || !fill) return;
    const nat = el.offsetHeight - sp.offsetHeight; const rh = (el.querySelector('[data-row]') as HTMLElement | null)?.offsetHeight ?? 0; const total = Number(el.dataset.total ?? 0); onNat?.(nat);
    if (rh && fill - nat >= rh && rows < total) setRows(rows + 1); else if (nat > fill + 2 && rows > 4) setRows(rows - 1); });
  if (!erp || !rotSnap) return null;
  const sugs = transferSuggestions(rotSnap, hz);
  const totalVal = sugs.reduce((a, x) => a + x.value, 0);
  /** por ruta de almacén: cuántos traslados y cuánto valen (pedido del usuario: "por almacén") */
  const routes = [...sugs.reduce((m, x) => { const k = x.from + '>' + x.to; const v = m.get(k) ?? { from: x.from, to: x.to, n: 0, val: 0 }; v.n++; v.val += x.value; return m.set(k, v); }, new Map<string, { from: string; to: string; n: number; val: number }>()).values()].sort((a, b) => b.val - a.val);
  const cur = pick && routes.some(x => x.from + '>' + x.to === pick) ? pick : null;
  const shown = cur ? sugs.filter(x => x.from + '>' + x.to === cur) : sugs;
  return <section ref={body} data-total={shown.length} style={{ minHeight: minH || undefined }} className="flex flex-col rounded-2xl bg-white/95 p-4 shadow-card ring-1 ring-ink-200">
    {/* cabecera como la de Almacenes ALAS: número grande y fino y una franja con los totales */}
    <div data-in>
      {/* título y número a la izquierda, Semana · Mes a la derecha, alineados al centro */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-brand-700/70">Traslados sugeridos</div>
          <div className="mt-1 flex items-baseline gap-1.5"><span className="text-[30px] font-light leading-none tabular-nums tracking-tight text-brand-800"><Count v={sugs.length} fmt={n0} /></span><span className="text-[11.5px] font-semibold text-ink-400">según ventas</span></div></div>
        <HorizonToggle value={hz} onChange={setHz} />
      </div>
      {routes.length > 0 && <div className="mt-2.5 grid grid-cols-2 gap-2">
        {routes.slice(0, 2).map(x => { const share = totalVal ? x.val / totalVal : 0;
          const k = x.from + '>' + x.to, on = cur === k;
          return <button key={k} onClick={() => setPick(on ? null : k)} aria-pressed={on} title={on ? 'Ver todas las rutas' : `Ver solo ${shortOf(x.from)} → ${shortOf(x.to)}`}
            className={`rounded-xl px-3.5 py-2.5 text-left transition duration-200 active:scale-[.98] ${on ? 'bg-white ring-2 ring-brand-500 shadow-[0_8px_20px_-12px_rgba(13,91,131,.55)]' : 'bg-brand-50/50 ring-1 ring-brand-100/70 hover:ring-brand-300'} ${cur && !on ? 'opacity-55' : ''}`}>
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-brand-700/70">{shortOf(x.from)}<ArrowRight size={10} className="text-brand-500" />{shortOf(x.to)}</div>
            <div className="mt-0.5 flex items-baseline gap-1"><span className="text-[22px] font-light leading-none tabular-nums text-brand-800"><Count v={x.n} fmt={n0} /></span><span className="text-[11px] font-semibold text-ink-400">traslados</span></div>
            <div className="mt-1 truncate text-[11.5px] font-semibold tabular-nums text-brand-700">{gs(x.val)}</div>
            <div className="mt-1.5 flex items-center gap-1.5"><span className="h-1 flex-1 overflow-hidden rounded-full bg-white ring-1 ring-brand-100"><span data-grow className="block h-full rounded-full bg-brand-600" style={{ width: `${share * 100}%` }} /></span><span className="text-[10px] font-semibold tabular-nums text-ink-400">{pct(x.val, totalVal)}</span></div>
          </button>; })}
      </div>}
    </div>
    {sugs.length ? <>
      <div data-in className="mt-2.5 divide-y divide-ink-100 rounded-xl bg-white ring-1 ring-ink-200/80">{shown.slice(0, rows).map(x => <div data-row key={x.material + x.from + x.to} className="px-3.5 py-2.5">
        <div className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-brand-800" title={`${x.material} · ${x.description}`}>{x.description}</span>
          <span className="shrink-0 whitespace-nowrap"><span className="text-[15px] font-light tabular-nums text-brand-800">{n0(x.qty)}</span> <span className="text-[10px] font-semibold text-ink-400">{x.unit}</span></span>
        </div>
        <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-ink-500"><b className="font-semibold text-ink-700">{shortOf(x.from)}</b><ArrowRight size={11} className="shrink-0 text-brand-500" /><b className="font-semibold text-ink-700">{shortOf(x.to)}</b><span className="text-ink-300">·</span>
          {x.toRot === 'QUIEBRE' ? <span className="font-semibold text-red-600">destino sin stock</span> : <span title={`Con el stock actual, ${shortOf(x.to)} cubre ${days(x.toCoverage)} de venta`}>cobertura actual {days(x.toCoverage)}</span>}</div>
      </div>)}</div>
      <div ref={spacer} className="flex-1" />
      <div data-in className="mt-2.5 flex justify-center"><button onClick={() => onOpen({ hz, route: cur })} className="group flex h-9 items-center gap-1.5 rounded-[10px] bg-brand-600 px-4 text-[11.5px] font-bold text-white shadow-[0_6px_16px_rgba(13,91,131,.28)] transition hover:bg-brand-700 active:scale-95">
        {cur ? `Ver los ${n0(shown.length)}` : 'Ver todos'}<ArrowRight size={13} className="transition group-hover:translate-x-0.5" /></button></div>
    </> : <p data-in className="mt-2 text-center text-[11.5px] text-ink-400">No hay traslados para sugerir con las ventas del período.</p>}
  </section>;
}

const pctFmt = (n: number) => `${n.toLocaleString('es-PY', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
/** Resumen gerencial de almacenes (12 dic 2026, pedido del usuario: "solo información, más gerencial, porcentaje de
 *  rotación, sin stock y sobrestock, animaciones livianas"): 4 indicadores arriba y una ficha por almacén con ventas y
 *  tres porcentajes con su barra fina. No es interactivo (la tabla completa vive en Stock). Sin animaciones propias:
 *  solo la entrada del panel y el conteo de los números. */
const PANEL_ORDER: ErpSite[] = ['CEN', 'FAB', 'LSB'];
/** línea de tendencia mínima: venta diaria por período, punto final marcado */
function Spark({ pts }: { pts: number[] }) {
  const W = 96, H = 20, mn = Math.min(...pts), mx = Math.max(...pts);
  const xy = pts.map((v, i) => [i * W / (pts.length - 1), mx === mn ? H / 2 : H - 2 - ((v - mn) / (mx - mn)) * (H - 4)] as const);
  const [lx, ly] = xy[xy.length - 1];
  return <svg width={W + 4} height={H} viewBox={`-2 0 ${W + 4} ${H}`} className="overflow-visible" aria-hidden>
    <polyline points={xy.map(p => p.join(',')).join(' ')} fill="none" stroke="#0D5B83" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    <circle cx={lx} cy={ly} r={2.5} fill="#0D5B83" stroke="#fff" strokeWidth={1.5} /></svg>;
}
const shares = rotPcts;
function OverviewPanel() {
  const ds = useStore(s => s.ds); const c1 = useWhCtx('CEN'), c2 = useWhCtx('LSB');
  const { erp, rotSnap, info } = useOverview();
  const total = useMemo(() => new Set(SITES.flatMap(s => [...info[s].mats])).size, [info]);
  const salesTotal = salesOf(info);
  const others = useMemo(() => erpCodes(erpRowsOf(erp, 'OTROS')).length, [erp]);
  const demo = useMemo(() => Object.fromEntries(([['CEN', c1], ['LSB', c2]] as const).map(([wh, c]) => [wh, ds.products.map(p => analyze(c, p)).reduce((a, x) => a + Math.max(0, x.stock.onHand), 0)])) as Record<'CEN' | 'LSB', number>, [ds.products, c1, c2]);
  const hist = useSalesHistory(rotSnap, info);
  const all = useMemo(() => { const by = Object.fromEntries(ROTS.map(k => [k, SITES.reduce((a, s) => a + (info[s].rs?.by[k] ?? 0), 0)])) as Record<Rot, number>; return shares(by); }, [info]);

  if (!erp) return <div className="p-4">
    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">Almacenes ALAS</div>
    <div className="mt-1 flex items-baseline gap-2"><span className="text-[34px] font-light leading-none tabular-nums tracking-tight text-brand-800"><Count v={demo.CEN + demo.LSB} fmt={n0} /></span><span className="text-[11px] text-ink-400">unidades</span><Pill tone="amber">DEMO</Pill></div>
    <p className="mt-3 rounded-xl bg-brand-50/70 px-3 py-2.5 text-[11px] text-brand-800 ring-1 ring-brand-100">Datos de ejemplo. Cargá los Excel de la carpeta STOCK en la pestaña <b>Stock</b>.</p>
  </div>;

  const cut = new Date(erp.loadedAt).toLocaleString('es-PY', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  /* Diseño tipo ficha de depósito (12 dic 2026, referencia del usuario): cabecera con ícono, estado, 4 indicadores con
     barra, lista por almacén con chip de días de inventario y pie con el sobrestock. Solo información, sin clics. */
  const day = new Date(erp.loadedAt).toLocaleDateString('es-PY', { day: '2-digit', month: '2-digit' });
  const tile = (label: string, value: React.ReactNode, extra: string | null, bar: number | null, color: string, tip: string, tone = 'text-ink-900') =>
    <div title={tip} className="rounded-xl bg-brand-50/50 px-3 py-2.5 ring-1 ring-brand-100/70">
      <div className="text-[11px] text-ink-500">{label}</div>
      <div className="mt-0.5 flex items-baseline gap-1.5 truncate"><span className={`text-[16px] font-extrabold leading-tight tabular-nums ${tone}`}>{value}</span>{extra && <span className="text-[11px] font-semibold tabular-nums text-ink-400">{extra}</span>}</div>
      {bar !== null && <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-brand-100/80"><div className="h-full rounded-full" style={{ width: `${Math.max(bar * 100, bar ? 2 : 0)}%`, background: color }} /></div>}
    </div>;
  /** chip de días de inventario con la misma escala que la rotación: menos de 30 días verde, 30 a 90 azul, más de 90 ámbar */
  const doiChip = (d: number | null) => { const t = d === null ? 'bg-ink-50 text-ink-500 ring-ink-200' : d < 30 ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : d <= 90 ? 'bg-brand-50 text-brand-700 ring-brand-200' : 'bg-amber-50 text-amber-700 ring-amber-200';
    return <span className={`inline-flex min-w-[68px] justify-center whitespace-nowrap rounded-md px-2 py-[3px] text-[11px] font-bold ring-1 ${t}`}>{d === null ? 'Sin ventas' : coverageWords(d)}</span>; };
  const sec = 'flex items-baseline justify-between px-0.5 text-[12px] font-bold text-ink-800';
  const withSales = PANEL_ORDER.filter(s => info[s].rs?.sellers && info[s].st);
  const trend = withSales.map(s => ({ s, pts: hist.filter(h => h.v[s] != null).map(h => h.v[s]!) })).filter(x => x.pts.length > 1);
  return <div className="p-4">
    <div className="flex items-center gap-3">
      <span className="wt-icon grid h-11 w-11 shrink-0 place-items-center rounded-xl text-brand-600"><Warehouse size={20} /></span>
      <div className="min-w-0">
        <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand-600">Red de almacenes</div>
        <div className="text-[17px] font-extrabold leading-tight text-ink-900">Almacenes ALAS</div>
        <div className="truncate text-[11px] text-ink-500" title={`Corte del stock\n${erp.fileName}`}>Corte {cut}{rotSnap ? ` · ventas ${rotSnap.period}` : ''}</div>
      </div>
    </div>
    <div className="mt-3 flex items-center gap-2">
      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200" title={`Stock cargado\n${erp.fileName}`}>Stock al {day}</span>
      <span className="truncate text-[11px] text-ink-500">3 almacenes{others ? ` · ${n0(others)} códigos en otros` : ''}</span>
    </div>

    <div className="mt-3 grid grid-cols-2 gap-2">
      {tile('Materiales en stock', <Count v={total} fmt={n0} />, all ? `rotan ${pctFmt(all.rot * 100)}` : null, all ? all.rot : null, '#0D5B83',
        `Materiales en stock\nCódigos distintos en Central, Fábrica y Luque-Sanber${all ? `\nRotan ${pctFmt(all.rot * 100)}: ${n0(all.rotN)} de ${n0(all.stock)} con rotación alta o normal` : ''}`)}
      {tile('Ventas del período', rotSnap ? <Count v={salesTotal} fmt={gs} /> : '—', null, null, '', `Ventas del período\n${rotSnap?.period ?? ''}\nA precio de venta`)}
      {tile('Sin stock', all ? <Count v={all.outN} fmt={n0} /> : '—', all ? pctFmt(all.out * 100) : null, all ? all.out : null, '#DC2626',
        all ? `Sin stock · ${pctFmt(all.out * 100)}\n${n0(all.outN)} de ${n0(all.sell)} materiales con ventas\nno tienen stock disponible` : 'Sin stock', all?.outN ? 'text-red-600' : 'text-ink-900')}
      {tile('Sobrestock', all ? <Count v={all.excN} fmt={n0} /> : '—', all ? pctFmt(all.exc * 100) : null, all ? all.exc : null, '#D98A0B',
        all ? `Sobrestock · ${pctFmt(all.exc * 100)}\n${n0(all.excN)} de ${n0(all.stock)} materiales con stock\ncubren más de 90 días de venta` : 'Sobrestock', all?.excN ? 'text-amber-700' : 'text-ink-900')}
    </div>

    <div className={`${sec} mt-4`}><span>Por almacén</span><span className="text-[10.5px] font-semibold text-ink-400" title={'Ventas e inventario\nVentas del período a precio de venta\nDías de inventario: stock ÷ venta diaria'}>ventas · inventario</span></div>
    <div className="mt-1.5 divide-y divide-brand-100/60">
      {PANEL_ORDER.map(s => { const i = info[s]; const st = i.st; const ok = withSales.includes(s); const name = SITE_LABEL[s]; const sales = i.rs?.sales ?? 0;
        return <div key={s} className="flex items-center gap-2.5 px-0.5 py-2"
          title={ok && st ? `${name}\nVentas ${gs(sales)} · ${pct(sales, salesTotal)} del total\nInventario ${coverageWords(st.doi)} · sobrestock ${gs(st.exc)} (${pctFmt(st.excShare * 100)})\nVenta perdida ${st.lostV ? gs(st.lostV) : 'sin registro'}\n80 % de las ventas en ${n0(st.p80)} materiales` : `${name}\nEl análisis de rotación no trae ventas de este almacén`}>
          <span className="wt-icon grid h-8 w-8 shrink-0 place-items-center rounded-lg text-brand-600">{s === 'FAB' ? <Factory size={15} /> : <Warehouse size={15} />}</span>
          <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold text-ink-800">{name}</span>
            <span className="block text-[10.5px] tabular-nums text-ink-400">{n0(i.sum?.materials ?? 0)} materiales</span></span>
          <span className="text-right text-[12.5px] font-bold tabular-nums text-ink-800">{ok ? gs(sales) : '—'}</span>
          {doiChip(ok && st ? st.doi : null)}
        </div>; })}
      {others > 0 && <div className="flex items-center gap-2.5 px-0.5 py-2" title={'Otros almacenes\nStock fuera de Central, Fábrica y Luque-Sanber'}>
        <span className="wt-icon grid h-8 w-8 shrink-0 place-items-center rounded-lg text-brand-600"><Boxes size={15} /></span>
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink-800">Otros almacenes</span>
        <span className="text-[12.5px] font-bold tabular-nums text-ink-800">{n0(others)} <span className="text-[11px] font-semibold text-ink-400">códigos</span></span>
      </div>}
    </div>

    {withSales.length > 0 && <>
      <div className={`${sec} mt-3`}><span>Sobrestock</span><span className="text-[10.5px] font-semibold text-ink-400">del valor del stock</span></div>
      <div className="mt-1.5 space-y-1.5 px-0.5">
        {withSales.map(s => { const st = info[s].st!; return <div key={s} className="flex items-center gap-2.5 text-[11.5px]" title={`Sobrestock · ${SITE_LABEL[s]}\n${gs(st.exc)} de ${gs(st.stockV)} en stock\nExceso sobre 90 días de venta, a precio de venta`}>
          <span className="w-[84px] shrink-0 font-semibold text-ink-700">{SITE_LABEL[s]}</span>
          <span className="truncate text-ink-500 tabular-nums">{gs(st.exc)}</span>
          <span className="ml-auto h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-ink-100"><span className="block h-full rounded-full bg-amber-500" style={{ width: `${Math.max(st.excShare * 100, 2)}%` }} /></span>
          <span className="w-11 shrink-0 text-right font-bold tabular-nums text-amber-700">{pctFmt(st.excShare * 100)}</span>
        </div>; })}
      </div>
    </>}
    {trend.length > 0 && <>
      <div className={`${sec} mt-3`}><span>Venta diaria</span><span className="text-[10.5px] font-semibold text-ink-400">por período</span></div>
      <div className="mt-1.5 space-y-1.5 px-0.5">
        {trend.map(({ s, pts }) => { const d = pts[pts.length - 2] ? pts[pts.length - 1] / pts[pts.length - 2] - 1 : 0;
          return <div key={s} className="flex items-center gap-2.5 text-[11.5px]" title={`Venta diaria · ${SITE_LABEL[s]}\n${hist.filter(h => h.v[s] != null).map(h => `${h.period}: ${gs(h.v[s]!)}`).join('\n')}`}>
            <span className="w-[84px] shrink-0 font-semibold text-ink-700">{SITE_LABEL[s]}</span><span className="ml-auto"><Spark pts={pts} /></span>
            <span className={`w-11 shrink-0 text-right font-bold tabular-nums ${d >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{d >= 0 ? '+' : ''}{pctFmt(d * 100)}</span></div>; })}
      </div>
    </>}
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
