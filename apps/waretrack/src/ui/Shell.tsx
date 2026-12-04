import { useMemo, useRef, useState, useEffect, type ReactNode } from 'react';
import { Bell, Box, BrainCircuit, CalendarDays, ChevronDown, ClipboardList, FileText, Gauge, Layers3, Map as MapIcon, Package, PackageSearch, Receipt, Search, Settings, Tag, Truck, Users, FlaskConical, Database } from 'lucide-react';
import { useStore, useUser, usePeriod, type Route } from '../data/store';
import type { Scope } from '../domain/types';
import { ROLE_LABEL } from '../domain/types';
import { PRESETS, can, type Preset } from '../domain/calc';
import { fdate, n0 } from './kit';
import { CLEAR, EASE, gsap, Pop, reduced, useBump, useGSAP, useSlidePill } from './motion';

export const MENU: { id: Route; label: string; short: string; icon: ReactNode }[] = [
  { id: 'mapa', label: 'Mapa 3D', short: 'Mapa 3D', icon: <MapIcon size={16} /> },
  { id: 'control', label: 'Centro de control', short: 'Control', icon: <Gauge size={16} /> },
  { id: 'inventario', label: 'Inventario', short: 'Inventario', icon: <Package size={16} /> },
  { id: 'inteligencia', label: 'Inteligencia de stock', short: 'Inteligencia', icon: <BrainCircuit size={16} /> },
  { id: 'ventas', label: 'Ventas', short: 'Ventas', icon: <Receipt size={16} /> },
  { id: 'sobrestock', label: 'Sobrestock y rotación', short: 'Sobrestock', icon: <Layers3 size={16} /> },
  { id: 'traslados', label: 'Traslados', short: 'Traslados', icon: <Truck size={16} /> },
  { id: 'trabajos', label: 'Trabajos', short: 'Trabajos', icon: <ClipboardList size={16} /> },
  { id: 'recursos', label: 'Personal y equipos', short: 'Personal', icon: <Users size={16} /> },
  { id: 'reportes', label: 'Reportes', short: 'Reportes', icon: <FileText size={16} /> },
  { id: 'config', label: 'Configuración', short: 'Ajustes', icon: <Settings size={16} /> },
];

/** Alto de la cabecera flotante (las secciones dejan este espacio arriba). */
export const HEADER_H = 116;
/** Vidrio: el estilo de todo lo que flota sobre el mapa. */
export const GLASS = 'bg-white/90 backdrop-blur-md ring-1 ring-ink-200/80 shadow-[0_8px_24px_-12px_rgba(15,23,42,.28)]';

export const SCOPES: { id: Scope; label: string; code: string }[] = [
  { id: 'ALL', label: 'Vista general ALAS', code: 'ALAS' },
  { id: 'CEN', label: 'Depósito Central', code: 'WH-01' },
  { id: 'LSB', label: 'Depósito Luque-Sanber', code: 'WH-02' },
];

function useOutside(cb: () => void) { const r = useRef<HTMLDivElement>(null); useEffect(() => { const h = (e: MouseEvent) => { if (r.current && !r.current.contains(e.target as Node)) cb(); }; addEventListener('mousedown', h); return () => removeEventListener('mousedown', h); }, [cb]); return r; }

function ScopeSelector({ disabled }: { disabled?: boolean }) {
  const scope = useStore(s => s.scope); const set = useStore(s => s.set); const ds = useStore(s => s.ds); const u = useUser();
  const [open, setOpen] = useState(false); const ref = useOutside(() => setOpen(false));
  const cur = SCOPES.find(s => s.id === scope)!;
  const units = (id: Scope) => ds.balances.reduce((a, b) => a + (id === 'ALL' || b.warehouseId === id ? b.qty : 0), 0);
  return (
    <div ref={ref} className="relative">
      <button disabled={disabled} title={disabled ? 'Esta sección compara los dos depósitos' : 'Elegir depósito'} onClick={() => setOpen(!open)} className="flex items-center gap-2.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 transition hover:bg-ink-100/70 disabled:opacity-45">
        <span className="rounded-md bg-brand-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">{cur.code}</span>
        <span className="text-left"><span className="block text-[13px] font-bold leading-tight text-ink-900">{cur.label}</span><span className="hidden text-[11px] leading-tight text-ink-500 2xl:block">{n0(units(scope))} unidades en stock</span></span>
        <ChevronDown size={16} className="text-ink-400" />
      </button>
      {open && (
        <Pop className="absolute left-0 top-full z-40 mt-2 w-72 rounded-2xl bg-white p-1.5 shadow-2xl ring-1 ring-ink-200">
          {SCOPES.map(s => {
            const ok = s.id === 'ALL' ? true : can(u, 'ver', s.id);
            return <button key={s.id} disabled={!ok} onClick={() => { set({ scope: s.id }); setOpen(false); }} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-ink-50 disabled:opacity-40 ${scope === s.id ? 'bg-brand-50' : ''}`}>
              <span className="rounded-md bg-ink-100 px-1.5 py-0.5 text-[10px] font-extrabold text-ink-700">{s.code}</span>
              <span><span className="block text-[13px] font-bold text-ink-900">{s.label}</span><span className="block text-[11px] text-ink-500">{ok ? `${n0(units(s.id))} unidades` : 'Sin permiso'}</span></span>
            </button>;
          })}
        </Pop>
      )}
    </div>
  );
}

function GlobalSearch() {
  const ds = useStore(s => s.ds); const set = useStore(s => s.set); const go = useStore(s => s.go); const scope = useStore(s => s.scope);
  const [q, setQ] = useState(''); const [open, setOpen] = useState(false); const ref = useOutside(() => setOpen(false)); const inp = useRef<HTMLInputElement>(null);
  useEffect(() => { const h = (e: KeyboardEvent) => { const t = e.target as HTMLElement; if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) { e.preventDefault(); inp.current?.focus(); setOpen(true); } if (e.key === 'Escape') { setOpen(false); inp.current?.blur(); } }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);
  type Hit = { k: string; icon: ReactNode; a: string; b: string; run: () => void };
  const res = useMemo<Hit[]>(() => {
    const t = q.trim().toLowerCase(); if (t.length < 2) return []; const out: Hit[] = [];
    const onMap = (k: string, wh: Scope | null) => { go('mapa'); if (wh && scope !== wh) set({ scope: wh }); set({ mapSel: k }); };
    ds.warehouses.filter(w => w.name.toLowerCase().includes(t) || w.id.toLowerCase().includes(t)).forEach(w => out.push({ k: 'w' + w.id, icon: <MapIcon size={16} className="text-brand-500" />, a: w.id === 'CEN' ? 'WH-01' : 'WH-02', b: w.name, run: () => { go('mapa'); set({ scope: w.id, mapSel: null }); } }));
    ds.trucks.filter(x => x.plate.toLowerCase().includes(t) || x.carrier.toLowerCase().includes(t)).slice(0, 4).forEach(x => out.push({ k: 't' + x.id, icon: <Truck size={16} className="text-brand-500" />, a: x.plate, b: x.carrier + (x.operation ? ' · ' + x.operation : ''), run: () => onMap('truck:' + x.id, x.status === 'en_ruta' ? null : x.warehouseId) }));
    ds.forklifts.filter(x => x.code.toLowerCase().includes(t)).slice(0, 4).forEach(x => out.push({ k: 'f' + x.id, icon: <Layers3 size={16} className="text-amber-500" />, a: x.code, b: 'Autoelevador · ' + (x.activity || x.status), run: () => onMap('fork:' + x.id, x.warehouseId) }));
    ds.transfers.filter(x => x.number.toLowerCase().includes(t)).slice(0, 4).forEach(x => out.push({ k: 'r' + x.id, icon: <ClipboardList size={16} className="text-brand-500" />, a: x.number, b: 'Traslado', run: () => go('traslados') }));
    ds.products.filter(p => p.code.toLowerCase().includes(t) || p.description.toLowerCase().includes(t)).slice(0, 7).forEach(p => out.push({ k: 'p' + p.id, icon: <Box size={16} className="text-brand-500" />, a: p.code, b: p.description, run: () => set({ sheet: p.id }) }));
    return out.slice(0, 10);
  }, [q, ds, go, set, scope]);
  return (
    <div ref={ref} className={`relative w-[300px] shrink-0 rounded-2xl 2xl:w-[340px] ${GLASS}`}>
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
      <input ref={inp} value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder="Buscar depósitos, camiones, productos…" className="w-full rounded-2xl border-0 bg-transparent py-2.5 pl-9 pr-9 text-[13px] focus:outline-none focus:ring-2 focus:ring-brand-400" />
      <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md bg-white px-1.5 text-[11px] font-semibold text-ink-400 ring-1 ring-ink-200">/</kbd>
      {open && res.length > 0 && (
        <Pop className="absolute left-0 right-0 top-full z-40 mt-2 rounded-2xl bg-white p-1.5 shadow-2xl ring-1 ring-ink-200">
          {res.map(h => <button key={h.k} onClick={() => { h.run(); setOpen(false); setQ(''); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-ink-50">{h.icon}<span className="font-mono text-xs text-brand-700">{h.a}</span><span className="truncate text-[13px] text-ink-900">{h.b}</span></button>)}
        </Pop>
      )}
    </div>
  );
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
  return <div data-logo className={`flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2 ${GLASS}`}>
    <svg width="28" height="28" viewBox="0 0 40 40"><path d="M20 3l15 8.5v17L20 37 5 28.5v-17z" fill="#2F5FE8" /><path d="M20 3l15 8.5L20 20 5 11.5z" fill="#5B86F5" /><path d="M20 20v17l15-8.5v-17z" fill="#1A3AA8" /></svg>
    <div className="leading-none"><div className="text-[15px] font-extrabold tracking-tight text-ink-900">WARETRACK</div><div className="text-[9px] font-bold tracking-[0.3em] text-brand-600">ALAS</div></div>
  </div>;
}

/** Secciones como pestañas: la píldora azul se desliza hasta la activa (GSAP). */
function NavTabs() {
  const route = useStore(s => s.route); const go = useStore(s => s.go);
  const ref = useSlidePill(route);
  return (
    <nav ref={ref as React.RefObject<HTMLElement>} className={`relative flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-2xl p-1 [scrollbar-width:none] ${GLASS}`}>
      <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-xl bg-brand-600 shadow-sm" />
      {MENU.map(m => (
        <button key={m.id} data-active={route === m.id} onClick={() => go(m.id)} title={m.label}
          className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-[12.5px] font-semibold transition-colors duration-300 ${route === m.id ? 'text-white' : 'text-ink-600 hover:bg-ink-100/80 hover:text-ink-900'}`}>
          {m.icon}<span className={route === m.id ? '' : 'max-xl:hidden'}>{m.short}</span>
        </button>
      ))}
    </nav>
  );
}

/** Filtros unidos en una sola píldora: depósito · período · categoría · producto. Valen para todas las secciones. */
function Filters() {
  const s = useStore(); const noScope = s.route === 'inteligencia';
  const seg = 'flex items-center gap-1.5 px-3 text-ink-400';
  const ctl = 'cursor-pointer bg-transparent py-2 text-[12.5px] font-semibold text-ink-800 focus:outline-none';
  return (
    <div className={`flex min-w-0 items-center divide-x divide-ink-200 rounded-2xl ${GLASS}`}>
      <div className="px-1"><ScopeSelector disabled={noScope} /></div>
      <label className={seg} title="Período de análisis"><CalendarDays size={15} />
        <select value={s.preset} onChange={e => s.set({ preset: e.target.value as Preset })} className={ctl}>{PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
      </label>
      {s.preset === 'custom' && <span className={seg}>
        <input type="date" value={s.custom.from} onChange={e => s.set({ custom: { ...s.custom, from: e.target.value } })} className={ctl} />–
        <input type="date" value={s.custom.to} onChange={e => s.set({ custom: { ...s.custom, to: e.target.value } })} className={ctl} />
      </span>}
      <label className={seg} title="Categoría"><Tag size={15} />
        <select value={s.categoryId ?? ''} onChange={e => s.set({ categoryId: e.target.value || null })} className={ctl + ' max-w-[190px]'}>
          <option value="">Todas las categorías</option>{s.ds.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className={seg} title="Filtrar por producto o código"><PackageSearch size={15} />
        <input value={s.query} onChange={e => s.set({ query: e.target.value })} placeholder="Producto o código" className={ctl + ' w-36 cursor-text placeholder:font-normal placeholder:text-ink-400'} />
      </label>
    </div>
  );
}

/** Cabecera flotante a todo el ancho: no hay barra lateral. Fila 1: marca, secciones y cuenta. Fila 2: búsqueda y filtros.
 *  Flota sobre el mapa (solo las píldoras reciben clics; entre ellas se puede seguir usando el 3D). */
export function Topbar() {
  const mode = useStore(s => s.mode); const setMode = useStore(s => s.setMode); const route = useStore(s => s.route); const updatedAt = useStore(s => s.ds.updatedAt);
  const period = usePeriod();
  const ref = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (reduced()) return;
    gsap.timeline({ defaults: { ease: EASE.out } })
      .from('[data-row] > *', { autoAlpha: 0, y: -14, duration: 0.5, stagger: 0.05, clearProps: CLEAR })
      .from('[data-logo] svg', { rotation: -90, scale: 0.4, transformOrigin: '50% 50%', duration: 0.7, ease: 'back.out(2)', clearProps: CLEAR }, 0);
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
      <div data-row className="flex items-center gap-2.5">
        <GlobalSearch />
        <Filters />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {route !== 'mapa' && <span className={`hidden rounded-xl px-3 py-2 text-[11.5px] text-ink-500 2xl:inline ${GLASS}`}>{fdate(period.from)} – {fdate(period.to)} ({period.days} días) · datos al {new Date(updatedAt).toLocaleString('es-PY', { dateStyle: 'short', timeStyle: 'short' })}</span>}
          {mode === 'demo' && <span className="whitespace-nowrap rounded-xl bg-amber-400 px-3 py-2 text-[11.5px] font-bold text-amber-950 shadow-sm">DEMO · datos de ejemplo, no se mezclan con los reales</span>}
        </div>
      </div>
    </header>
  );
}

export function PageHead({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return <div data-anim className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[22px] font-extrabold tracking-tight text-ink-900">{title}</h1>{sub && <p className="mt-0.5 text-[13px] text-ink-500">{sub}</p>}</div>{right && <div className="flex flex-wrap gap-2">{right}</div>}</div>;
}
