import { useMemo, useRef, useState, useEffect, type ReactNode } from 'react';
import { Bell, CalendarDays, Check, ChevronDown, ClipboardList, Clock3, LayoutGrid, Map as MapIcon, RefreshCw, Settings, Tag, Warehouse, FlaskConical, Database } from 'lucide-react';
import { useStore, useUser, usePeriod, type Route } from '../data/store';
import type { Scope } from '../domain/types';
import { ROLE_LABEL } from '../domain/types';
import { PRESETS, can, type Preset } from '../domain/calc';
import { fdate, n0 } from './kit';
import { CLEAR, EASE, gsap, Pop, reduced, useBump, useGSAP, useSlidePill } from './motion';

/** Secciones visibles (9 dic 2026, pedido del usuario: quedan solo estas). Las demás páginas siguen en el código pero no
 *  se muestran ni se puede entrar por la dirección (ver ROUTES_ON en store.ts). */
export const MENU: { id: Route; label: string; short: string; icon: ReactNode }[] = [
  { id: 'mapa', label: 'Gestión de almacenes', short: 'Gestión de almacenes', icon: <MapIcon size={16} /> },
  { id: 'trabajos', label: 'Trabajos', short: 'Trabajos', icon: <ClipboardList size={16} /> },
  { id: 'config', label: 'Configuración', short: 'Ajustes', icon: <Settings size={16} /> },
];

/** Alto de la cabecera flotante (las secciones dejan este espacio arriba). */
export const HEADER_H = 116;
/** Estilo de todo lo que flota sobre el mapa. SIN backdrop-blur: sobre un canvas 3D que se redibuja cada cuadro, cada desenfoque cuesta FPS (medido: 60 → 41 en GT 710). */
export const GLASS = 'bg-white/95 ring-1 ring-ink-200/80 shadow-[0_8px_24px_-12px_rgba(15,23,42,.28)]';

export const SCOPES: { id: Scope; label: string; short: string; code: string; icon: ReactNode }[] = [
  { id: 'ALL', label: 'Vista general ALAS', short: 'Total', code: 'ALAS', icon: <LayoutGrid size={16} /> },
  { id: 'CEN', label: 'Depósito Central', short: 'Central', code: 'WH-01', icon: <Warehouse size={16} /> },
  { id: 'LSB', label: 'Depósito Luque-Sanber', short: 'Luque-Sanber', code: 'WH-02', icon: <Warehouse size={16} /> },
];
/** Alto común de los controles de la cabecera (como el tablero de Facturación: todos a la misma altura). */
const CTL_H = 'h-11';

function useOutside(cb: () => void) { const r = useRef<HTMLDivElement>(null); useEffect(() => { const h = (e: MouseEvent) => { if (r.current && !r.current.contains(e.target as Node)) cb(); }; addEventListener('mousedown', h); return () => removeEventListener('mousedown', h); }, [cb]); return r; }

/** Depósito como control segmentado (Total · Central · Luque-Sanber): la píldora azul se desliza hasta el elegido. */
function ScopeSeg({ disabled }: { disabled?: boolean }) {
  const scope = useStore(s => s.scope); const set = useStore(s => s.set); const ds = useStore(s => s.ds); const u = useUser();
  const ref = useSlidePill(scope);
  const units = (id: Scope) => ds.balances.reduce((a, b) => a + (id === 'ALL' || b.warehouseId === id ? b.qty : 0), 0);
  return (
    <div ref={ref as React.RefObject<HTMLDivElement>} title={disabled ? 'Esta sección compara los dos depósitos' : undefined} className={`relative inline-flex shrink-0 items-center rounded-2xl p-1 ${CTL_H} ${GLASS} ${disabled ? 'opacity-50' : ''}`}>
      <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-xl bg-brand-600 shadow-pill" />
      {SCOPES.map(x => {
        const ok = x.id === 'ALL' || can(u, 'ver', x.id); const on = scope === x.id;
        return <button key={x.id} data-active={on} disabled={disabled || !ok} onClick={() => set({ scope: x.id })} title={ok ? `${x.label} · ${n0(units(x.id))} unidades` : 'Sin permiso'}
          className={`relative flex h-full items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-[13px] font-extrabold transition-colors duration-300 disabled:cursor-not-allowed ${on ? 'text-white' : 'text-ink-500 hover:text-brand-600'}`}>
          <span className={`transition-colors duration-300 ${on ? 'text-white' : 'text-brand-500'}`}>{x.icon}</span>{x.short}
        </button>;
      })}
    </div>
  );
}

/** Botón + panel desplegable con el estilo del selector de mes del tablero de Facturación. */
function Picker({ icon, label, title, w = 'w-72', align = 'left', children }: { icon: ReactNode; label: ReactNode; title: string; w?: string; align?: 'left' | 'right'; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false); const close = () => setOpen(false); const ref = useOutside(close);
  const chev = useRef<SVGSVGElement>(null);
  useGSAP(() => { if (chev.current) gsap.to(chev.current, { rotation: open ? 180 : 0, duration: reduced() ? 0 : 0.3, ease: EASE.inOut, ...(open ? {} : { clearProps: 'transform' }) }); }, { dependencies: [open] });
  return (
    <div ref={ref} className="relative shrink-0">
      <button onClick={() => setOpen(!open)} title={title} className={`flex ${CTL_H} items-center gap-2 whitespace-nowrap rounded-2xl px-3.5 text-[13px] font-extrabold text-ink-900 transition-shadow ${GLASS} ${open ? '!ring-brand-400 shadow-[0_3px_10px_rgba(11,79,138,.12)]' : 'hover:!ring-brand-300'}`}>
        <span className="text-brand-500">{icon}</span>{label}<ChevronDown ref={chev} size={15} className="text-ink-400" />
      </button>
      {open && <Pop origin={align === 'right' ? 'top right' : 'top left'} className={`absolute top-full z-40 mt-2 rounded-2xl bg-white p-3 shadow-pop ring-1 ring-ink-200 ${w} ${align === 'right' ? 'right-0' : 'left-0'}`}>{children(close)}</Pop>}
    </div>
  );
}

/** Grilla de períodos: la píldora azul se desliza (también en diagonal) hasta la opción elegida. */
function PeriodGrid() {
  const preset = useStore(s => s.preset); const custom = useStore(s => s.custom); const set = useStore(s => s.set); const period = usePeriod();
  const ref = useSlidePill(preset);
  return <>
    <div className="mb-2.5 flex items-center justify-between"><b className="text-[14px] font-extrabold text-ink-900">Período</b><span className="text-[11px] font-semibold text-ink-400">{period.days} días</span></div>
    <div ref={ref as React.RefObject<HTMLDivElement>} className="relative grid grid-cols-2 gap-1.5">
      <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-xl bg-brand-600 shadow-pill" />
      {PRESETS.map(p => <button key={p.id} data-active={preset === p.id} onClick={() => set({ preset: p.id as Preset })} className={`relative h-9 rounded-xl text-[12.5px] font-bold transition-colors duration-300 ${preset === p.id ? 'text-white' : 'text-ink-600 hover:bg-brand-50 hover:text-brand-600'}`}>{p.label}</button>)}
    </div>
    {preset === 'custom' && <div className="mt-3 grid grid-cols-2 gap-2 border-t border-ink-100 pt-3">
      {(['from', 'to'] as const).map(k => <label key={k} className="block"><span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wide text-ink-400">{k === 'from' ? 'Desde' : 'Hasta'}</span>
        <input type="date" value={custom[k]} onChange={e => set({ custom: { ...custom, [k]: e.target.value } })} className="w-full rounded-lg border-0 bg-ink-50 px-2 py-1.5 text-[12.5px] font-semibold text-ink-900 ring-1 ring-ink-200 focus:outline-none focus:ring-2 focus:ring-brand-400" /></label>)}
    </div>}
    <div className="mt-3 rounded-xl bg-brand-50 px-3 py-2 text-[11.5px] font-bold text-brand-700">{fdate(period.from)} – {fdate(period.to)}</div>
  </>;
}
function PeriodPicker() {
  const preset = useStore(s => s.preset); const cur = PRESETS.find(p => p.id === preset)!;
  return <Picker icon={<CalendarDays size={16} />} label={cur.label} title="Período de análisis" w="w-[300px]">{() => <PeriodGrid />}</Picker>;
}

/** Categoría: lista con la cantidad de productos de cada una. */
function CategoryPicker() {
  const ds = useStore(s => s.ds); const categoryId = useStore(s => s.categoryId); const set = useStore(s => s.set);
  const count = useMemo(() => { const m = new Map<string, number>(); for (const p of ds.products) if (p.categoryId) m.set(p.categoryId, (m.get(p.categoryId) || 0) + 1); return m; }, [ds.products]);
  const cur = ds.categories.find(c => c.id === categoryId);
  const row = (id: string | null, name: string, n: number, close: () => void) => {
    const on = categoryId === id;
    return <button key={id ?? 'all'} onClick={() => { set({ categoryId: id }); close(); }} className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[12.5px] font-bold transition-colors ${on ? 'bg-brand-50 text-brand-700' : 'text-ink-700 hover:bg-ink-50'}`}>
      <span className="grid w-4 place-items-center">{on && <Check size={14} />}</span><span className="flex-1 truncate">{name}</span><span className="text-[11px] font-semibold text-ink-400">{n0(n)}</span>
    </button>;
  };
  return <Picker icon={<Tag size={16} />} label={<span className="max-w-[170px] truncate">{cur ? cur.name : 'Todas las categorías'}</span>} title="Categoría">{close => <>
    <div className="mb-1.5 px-1 text-[14px] font-extrabold text-ink-900">Categoría</div>
    <div className="max-h-72 overflow-y-auto">{row(null, 'Todas las categorías', ds.products.length, close)}{ds.categories.map(c => row(c.id, c.name, count.get(c.id) || 0, close))}</div>
  </>}</Picker>;
}

function Clock() {
  const mode = useStore(s => s.mode); const [now, setNow] = useState(new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(id); }, []);
  const hh = now.toLocaleTimeString('es-PY', { hour: '2-digit', minute: '2-digit' });
  return <span className={`hidden items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-[12px] font-bold text-ink-700 lg:flex ${GLASS}`} title={mode === 'demo' ? 'Simulación DEMO en curso' : 'Hora local'}>
    {mode === 'demo' && <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span>}
    {mode === 'demo' ? 'En vivo' : 'Hora'} <span className="tabular-nums">{hh}</span></span>;
}

function UserMenu() {
  const ds = useStore(s => s.ds); const commit = useStore(s => s.commit); const mode = useStore(s => s.mode); const u = useUser();
  const [open, setOpen] = useState(false); const ref = useOutside(() => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2.5 rounded-xl px-2 py-1 hover:bg-ink-100">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-xs font-bold text-white">{u?.name.split(' ').map(x => x[0]).slice(0, 2).join('')}</span>
        <span className="hidden whitespace-nowrap text-left 2xl:block"><span className="block text-[13px] font-bold leading-tight text-ink-900">{u?.name}</span><span className="block text-[11px] leading-tight text-ink-500">{u && ROLE_LABEL[u.role]}</span></span>
        <ChevronDown size={15} className="text-ink-400" />
      </button>
      {open && (
        <Pop origin="top right" className="absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl bg-white p-1.5 shadow-2xl ring-1 ring-ink-200">
          <div className="px-3 py-2 text-[11px] font-semibold text-ink-500">{mode === 'demo' ? 'Cambiar de perfil (DEMO) para probar permisos' : 'Perfiles locales — la autenticación real requiere Supabase'}</div>
          {ds.users.map(x => <button key={x.id} onClick={() => { commit(d => ({ ...d, currentUserId: x.id }), `Perfil: ${x.name}`); setOpen(false); }} className={`flex w-full flex-col rounded-xl px-3 py-2 text-left hover:bg-ink-50 ${x.id === u?.id ? 'bg-brand-50' : ''}`}><span className="text-[13px] font-bold text-ink-900">{x.name}</span><span className="text-[11px] text-ink-500">{ROLE_LABEL[x.role]} · {x.warehouses.join(', ')}</span></button>)}
        </Pop>
      )}
    </div>
  );
}

function Notifications() {
  const ds = useStore(s => s.ds); const commit = useStore(s => s.commit); const [open, setOpen] = useState(false); const ref = useOutside(() => setOpen(false));
  const unread = ds.notifications.filter(n => !n.read).length;
  const bell = useBump<HTMLSpanElement>(ds.notifications.length, 'shake');
  return (
    <div ref={ref} className="relative">
      <button onClick={() => { setOpen(!open); if (unread) commit(d => ({ ...d, notifications: d.notifications.map(n => ({ ...n, read: true })) })); }} className="relative grid h-9 w-9 place-items-center rounded-xl text-ink-700 hover:bg-ink-100" aria-label="Notificaciones">
        <span ref={bell} className="grid place-items-center"><Bell size={18} /></span>{unread > 0 && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />}
      </button>
      {open && <Pop origin="top right" className="absolute right-0 top-full z-40 mt-2 w-80 rounded-2xl bg-white p-2 shadow-2xl ring-1 ring-ink-200">
        {ds.notifications.length ? ds.notifications.slice(0, 8).map(n => <div key={n.id} className="rounded-xl px-3 py-2 text-[12.5px] text-ink-700 hover:bg-ink-50">{n.text}</div>) : <div className="px-3 py-4 text-center text-xs text-ink-500">Sin notificaciones</div>}
      </Pop>}
    </div>
  );
}

function Logo() {
  return <div data-logo className={`flex h-[46px] shrink-0 items-center gap-2.5 rounded-2xl px-3.5 ${GLASS}`}>
    <img src="/logo-alas.png" alt="ALAS" className="h-[22px] w-auto" draggable={false} />
    <span className="h-5 w-px bg-ink-200" />
    <span className="text-[14px] font-extrabold tracking-tight text-brand-600">WARETRACK</span>
  </div>;
}

/** Secciones como pestañas: la píldora azul se desliza hasta la activa (GSAP). */
function NavTabs() {
  const route = useStore(s => s.route); const go = useStore(s => s.go);
  const ref = useSlidePill(route);
  return (
    <nav ref={ref as React.RefObject<HTMLElement>} className={`relative flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-2xl p-1 [scrollbar-width:none] ${GLASS}`}>
      <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-xl bg-brand-600 shadow-pill" />
      {MENU.map(m => (
        <button key={m.id} data-active={route === m.id} onClick={() => go(m.id)} title={m.label}
          className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[12.5px] font-bold transition-colors duration-300 ${route === m.id ? 'text-white' : 'text-ink-500 hover:text-brand-600'}`}>
          {m.icon}<span className={route === m.id ? '' : 'max-xl:hidden'}>{m.short}</span>
        </button>
      ))}
    </nav>
  );
}

/** Filtros unidos, con el lenguaje del tablero de Facturación: depósito en segmentos, período y categoría en
 *  selectores desplegables. Valen para todas las secciones. */
function Filters() {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <ScopeSeg />
      <PeriodPicker />
      <CategoryPicker />
    </div>
  );
}

/** "Última actualización" + botón para recargar (gira con GSAP), como en el tablero de Facturación. */
function UpdateChip() {
  const updatedAt = useStore(s => s.ds.updatedAt); const reload = useStore(s => s.reload); const ico = useRef<SVGSVGElement>(null);
  const d = new Date(updatedAt); const when = `${d.toLocaleDateString('es-PY', { day: '2-digit', month: '2-digit', year: 'numeric' })} · ${d.toLocaleTimeString('es-PY', { hour: '2-digit', minute: '2-digit' })}`;
  const spin = () => { if (ico.current && !reduced()) gsap.fromTo(ico.current, { rotation: 0 }, { rotation: 360, duration: 0.8, ease: EASE.inOut, transformOrigin: '50% 50%' }); reload(); };
  return <>
    <span className={`hidden ${CTL_H} items-center gap-1.5 whitespace-nowrap rounded-2xl bg-ink-100/90 px-3 text-[11.5px] font-bold text-ink-400 ring-1 ring-ink-200 xl:flex`}><Clock3 size={13} /><span className="max-2xl:hidden">Última actualización</span><b className="font-extrabold text-ink-700">{when}</b></span>
    <button onClick={spin} title="Actualizar datos" aria-label="Actualizar datos" className={`grid ${CTL_H} w-11 shrink-0 place-items-center rounded-2xl text-ink-600 hover:text-brand-600 ${GLASS}`}><RefreshCw ref={ico} size={16} /></button>
  </>;
}

/** Cabecera flotante a todo el ancho: no hay barra lateral. Fila 1: marca, secciones y cuenta. Fila 2: búsqueda y filtros.
 *  Flota sobre el mapa (solo las píldoras reciben clics; entre ellas se puede seguir usando el 3D). */
export function Topbar() {
  const mode = useStore(s => s.mode); const setMode = useStore(s => s.setMode);
  const ref = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (reduced()) return;
    gsap.timeline({ defaults: { ease: EASE.out } })
      .from('[data-row] > *', { autoAlpha: 0, y: -14, duration: 0.5, stagger: 0.05, clearProps: CLEAR })
      .from('[data-logo] img', { x: -10, scale: 0.6, transformOrigin: '0% 50%', duration: 0.7, ease: 'back.out(2)', clearProps: CLEAR }, 0);
  }, { scope: ref });
  const modeBtn = useBump<HTMLButtonElement>(mode); // al cambiar DEMO / DATOS REALES el botón "late"
  return (
    <header ref={ref} className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-col gap-2 px-4 pt-3 [&>*>*]:pointer-events-auto">
      <div data-row className="flex items-center gap-2.5">
        <Logo />
        <NavTabs />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button ref={modeBtn} onClick={() => setMode(mode === 'demo' ? 'real' : 'demo')} title="Cambiar entre datos de ejemplo y datos reales (nunca se mezclan)"
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-[12px] font-bold shadow-sm ring-1 ${mode === 'demo' ? 'bg-amber-50 text-amber-700 ring-amber-200' : 'bg-emerald-50 text-emerald-700 ring-emerald-200'}`}>
            {mode === 'demo' ? <FlaskConical size={15} /> : <Database size={15} />}{mode === 'demo' ? 'MODO DEMO' : 'DATOS REALES'}
          </button>
          <Clock />
          <div className={`rounded-xl p-0.5 ${GLASS}`}><Notifications /></div>
          <div className={`rounded-2xl ${GLASS}`}><UserMenu /></div>
        </div>
      </div>
      <div data-row className="flex items-center gap-2">
        <Filters />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <UpdateChip />
          {mode === 'demo' && <span title="Datos de ejemplo: nunca se mezclan con los reales" className={`flex ${CTL_H} items-center whitespace-nowrap rounded-2xl bg-amber-400 px-3.5 text-[11.5px] font-extrabold text-amber-950 shadow-sm`}>DEMO · datos de ejemplo</span>}
        </div>
      </div>
    </header>
  );
}

export function PageHead({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return <div data-anim className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[22px] font-extrabold tracking-tight text-ink-900">{title}</h1>{sub && <p className="mt-0.5 text-[13px] text-ink-500">{sub}</p>}</div>{right && <div className="flex flex-wrap gap-2">{right}</div>}</div>;
}
