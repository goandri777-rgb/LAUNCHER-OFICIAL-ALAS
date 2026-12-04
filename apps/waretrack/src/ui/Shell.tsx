import { useMemo, useRef, useState, useEffect, type ReactNode } from 'react';
import { Bell, Box, BrainCircuit, ChevronDown, ClipboardList, FileText, Gauge, Layers3, Map as MapIcon, Package, Receipt, Search, Settings, Truck, Users, FlaskConical, Database } from 'lucide-react';
import { useStore, useUser, usePeriod, type Route } from '../data/store';
import type { Scope } from '../domain/types';
import { ROLE_LABEL } from '../domain/types';
import { PRESETS, can, type Preset } from '../domain/calc';
import { fdate, inputCls, n0 } from './kit';
import { CLEAR, EASE, gsap, Pop, reduced, useBump, useGSAP, useSlidePill } from './motion';

export const MENU: { id: Route; label: string; icon: ReactNode }[] = [
  { id: 'control', label: 'Centro de control', icon: <Gauge size={18} /> },
  { id: 'mapa', label: 'Mapa 3D', icon: <MapIcon size={18} /> },
  { id: 'inventario', label: 'Inventario', icon: <Package size={18} /> },
  { id: 'inteligencia', label: 'Inteligencia de stock', icon: <BrainCircuit size={18} /> },
  { id: 'ventas', label: 'Ventas', icon: <Receipt size={18} /> },
  { id: 'sobrestock', label: 'Sobrestock y rotación', icon: <Layers3 size={18} /> },
  { id: 'traslados', label: 'Traslados', icon: <Truck size={18} /> },
  { id: 'trabajos', label: 'Trabajos', icon: <ClipboardList size={18} /> },
  { id: 'recursos', label: 'Personal y equipos', icon: <Users size={18} /> },
  { id: 'reportes', label: 'Reportes', icon: <FileText size={18} /> },
  { id: 'config', label: 'Configuración', icon: <Settings size={18} /> },
];

export const SCOPES: { id: Scope; label: string; code: string }[] = [
  { id: 'ALL', label: 'Vista general ALAS', code: 'ALAS' },
  { id: 'CEN', label: 'Depósito Central', code: 'WH-01' },
  { id: 'LSB', label: 'Depósito Luque-Sanber', code: 'WH-02' },
];

function useOutside(cb: () => void) { const r = useRef<HTMLDivElement>(null); useEffect(() => { const h = (e: MouseEvent) => { if (r.current && !r.current.contains(e.target as Node)) cb(); }; addEventListener('mousedown', h); return () => removeEventListener('mousedown', h); }, [cb]); return r; }

function ScopeSelector() {
  const scope = useStore(s => s.scope); const set = useStore(s => s.set); const ds = useStore(s => s.ds); const u = useUser();
  const [open, setOpen] = useState(false); const ref = useOutside(() => setOpen(false));
  const cur = SCOPES.find(s => s.id === scope)!;
  const units = (id: Scope) => ds.balances.reduce((a, b) => a + (id === 'ALL' || b.warehouseId === id ? b.qty : 0), 0);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2.5 whitespace-nowrap rounded-xl bg-white px-2.5 py-1.5 ring-1 ring-ink-200 hover:ring-brand-200">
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
    <div ref={ref} className="relative w-full min-w-[220px] max-w-md flex-1">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
      <input ref={inp} value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder="Buscar depósitos, camiones, autoelevadores, productos…" className="w-full rounded-xl border-0 bg-ink-50 py-2 pl-9 pr-9 text-[13px] ring-1 ring-ink-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-400" />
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
  return <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-xl bg-ink-50 px-3 py-2 text-[12px] font-bold text-ink-700 ring-1 ring-ink-200 lg:flex" title={mode === 'demo' ? 'Simulación DEMO en curso' : 'Hora local'}>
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

export function Topbar() {
  const mode = useStore(s => s.mode); const setMode = useStore(s => s.setMode);
  const ref = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (reduced()) return;
    gsap.timeline({ defaults: { ease: EASE.out } })
      .from('[data-logo]', { autoAlpha: 0, x: -14, duration: 0.5, clearProps: CLEAR })
      .from('[data-logo] svg', { rotation: -90, scale: 0.4, transformOrigin: '50% 50%', duration: 0.7, ease: 'back.out(2)', clearProps: CLEAR }, 0)
      .from('[data-top] > *', { autoAlpha: 0, y: -10, duration: 0.4, stagger: 0.05, clearProps: CLEAR }, 0.12);
  }, { scope: ref });
  // al cambiar entre DEMO y DATOS REALES el botón "late"
  const modeBtn = useBump<HTMLButtonElement>(mode);
  return (
    <header ref={ref} className="z-30 flex h-16 shrink-0 items-center gap-4 border-b border-ink-200 bg-white/90 px-4 backdrop-blur">
      <div data-logo className="flex items-center gap-2.5 pr-2">
        <svg width="34" height="34" viewBox="0 0 40 40"><path d="M20 3l15 8.5v17L20 37 5 28.5v-17z" fill="#2F5FE8" /><path d="M20 3l15 8.5L20 20 5 11.5z" fill="#5B86F5" /><path d="M20 20v17l15-8.5v-17z" fill="#1A3AA8" /></svg>
        <div className="leading-none"><div className="text-[17px] font-extrabold tracking-tight text-ink-900">WARETRACK</div><div className="text-[10px] font-bold tracking-[0.3em] text-brand-600">ALAS</div></div>
      </div>
      <GlobalSearch />
      <div data-top className="ml-auto flex items-center gap-2.5">
        <ScopeSelector />
        <Clock />
        <button ref={modeBtn} onClick={() => setMode(mode === 'demo' ? 'real' : 'demo')} title="Cambiar entre datos de ejemplo y datos reales (nunca se mezclan)"
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-[12px] font-bold ring-1 ${mode === 'demo' ? 'bg-amber-50 text-amber-700 ring-amber-200' : 'bg-emerald-50 text-emerald-700 ring-emerald-200'}`}>
          {mode === 'demo' ? <FlaskConical size={15} /> : <Database size={15} />}{mode === 'demo' ? 'MODO DEMO' : 'DATOS REALES'}
        </button>
        <Notifications />
        <UserMenu />
      </div>
    </header>
  );
}

export function Sidebar() {
  const route = useStore(s => s.route); const go = useStore(s => s.go);
  const ref = useSlidePill(route);
  useGSAP(() => {
    if (reduced()) return;
    gsap.from('[data-item]', { autoAlpha: 0, x: -14, duration: 0.45, stagger: 0.035, delay: 0.1, clearProps: CLEAR });
  }, { scope: ref });
  return (
    <nav ref={ref as React.RefObject<HTMLElement>} className="relative flex w-[218px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-ink-200 bg-white px-3 py-4 max-lg:w-[64px] max-lg:px-2">
      <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-xl bg-brand-600 shadow-sm" />
      {MENU.map(m => (
        <button key={m.id} data-item data-active={route === m.id} onClick={() => go(m.id)} title={m.label} className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-colors duration-300 ease-in-out ${route === m.id ? 'text-white' : 'text-ink-700 hover:bg-ink-100'}`}>
          {m.icon}<span className="truncate max-lg:hidden">{m.label}</span>
        </button>
      ))}
    </nav>
  );
}

/** Barra de filtros común: depósito, período, categoría y producto/código. */
export function FilterBar({ noScope, extra }: { noScope?: boolean; extra?: ReactNode }) {
  const s = useStore(); const period = usePeriod(); const pill = useSlidePill(s.scope);
  return (
    <div data-anim className="flex flex-wrap items-end gap-2.5">
      {!noScope && <div ref={pill as React.RefObject<HTMLDivElement>} className="relative inline-flex rounded-xl bg-white p-1 ring-1 ring-ink-200"><span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-lg bg-brand-600" />{SCOPES.map(x => <button key={x.id} data-active={s.scope === x.id} onClick={() => s.set({ scope: x.id })} className={`relative rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${s.scope === x.id ? 'text-white' : 'text-ink-500 hover:text-ink-900'}`}>{x.id === 'ALL' ? 'ALAS consolidado' : x.label.replace('Depósito ', '')}</button>)}</div>}
      <select value={s.preset} onChange={e => s.set({ preset: e.target.value as Preset })} className={inputCls + ' !w-auto bg-white'}>{PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
      {s.preset === 'custom' && <>
        <input type="date" value={s.custom.from} onChange={e => s.set({ custom: { ...s.custom, from: e.target.value } })} className={inputCls + ' !w-auto bg-white'} />
        <input type="date" value={s.custom.to} onChange={e => s.set({ custom: { ...s.custom, to: e.target.value } })} className={inputCls + ' !w-auto bg-white'} />
      </>}
      <select value={s.categoryId ?? ''} onChange={e => s.set({ categoryId: e.target.value || null })} className={inputCls + ' !w-auto bg-white'}>
        <option value="">Todas las categorías</option>{s.ds.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <input value={s.query} onChange={e => s.set({ query: e.target.value })} placeholder="Producto o código" className={inputCls + ' !w-44 bg-white'} />
      {extra}
      <span className="ml-auto text-[11.5px] text-ink-500">Período {fdate(period.from)} – {fdate(period.to)} ({period.days} días) · datos al {new Date(s.ds.updatedAt).toLocaleString('es-PY', { dateStyle: 'short', timeStyle: 'short' })}</span>
    </div>
  );
}

export function PageHead({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return <div data-anim className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[22px] font-extrabold tracking-tight text-ink-900">{title}</h1>{sub && <p className="mt-0.5 text-[13px] text-ink-500">{sub}</p>}</div>{right && <div className="flex flex-wrap gap-2">{right}</div>}</div>;
}
