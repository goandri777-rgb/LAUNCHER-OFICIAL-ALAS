import { useMemo, useRef, useState, useEffect, type ReactNode } from 'react';
import { Bell, ChevronDown, ClipboardList, LayoutGrid, Map as MapIcon, Settings, Warehouse, FlaskConical, Database, FileSpreadsheet, Boxes, Factory } from 'lucide-react';
import { erpCodes, erpRowsOf, useErpStock } from '../data/erpStock';
import { useStore, useUser, type Route } from '../data/store';
import type { Scope } from '../domain/types';
import { ROLE_LABEL } from '../domain/types';
import { n0 } from './kit';
import { factoryStock } from '../domain/factory';
import { CLEAR, Count, EASE, gsap, Pop, reduced, useBump, useGSAP, useSlidePill } from './motion';

/** Secciones visibles (9 dic 2026, pedido del usuario: quedan solo estas). Las demás páginas siguen en el código pero no
 *  se muestran ni se puede entrar por la dirección (ver ROUTES_ON en store.ts). */
export const MENU: { id: Route; label: string; short: string; icon: ReactNode }[] = [
  { id: 'mapa', label: 'Gestión de almacenes', short: 'Gestión de almacenes', icon: <MapIcon size={16} /> },
  { id: 'stock', label: 'Stock ERP', short: 'Stock', icon: <FileSpreadsheet size={16} /> },
  { id: 'trabajos', label: 'Trabajos', short: 'Trabajos', icon: <ClipboardList size={16} /> },
  { id: 'config', label: 'Configuración', short: 'Ajustes', icon: <Settings size={16} /> },
];

/** Alto de la cabecera flotante (las secciones dejan este espacio arriba). */
export const HEADER_H = 150;
/** Estilo de todo lo que flota sobre el mapa. SIN backdrop-blur: sobre un canvas 3D que se redibuja cada cuadro, cada desenfoque cuesta FPS (medido: 60 → 41 en GT 710). */
export const GLASS = 'bg-white/95 ring-1 ring-ink-200/80 shadow-[0_8px_24px_-12px_rgba(15,23,42,.28)]';

export const SCOPES: { id: Scope; label: string; short: string; code: string; icon: ReactNode }[] = [
  { id: 'ALL', label: 'Vista general ALAS', short: 'Total', code: 'ALAS', icon: <LayoutGrid size={16} /> },
  { id: 'CEN', label: 'Depósito Central', short: 'Central', code: 'WH-01', icon: <Warehouse size={16} /> },
  { id: 'LSB', label: 'Depósito Luque-Sanber', short: 'Luque-Sanber', code: 'WH-02', icon: <Warehouse size={16} /> },
];

function useOutside(cb: () => void) { const r = useRef<HTMLDivElement>(null); useEffect(() => { const h = (e: MouseEvent) => { if (r.current && !r.current.contains(e.target as Node)) cb(); }; addEventListener('mousedown', h); return () => removeEventListener('mousedown', h); }, [cb]); return r; }

/** Unidades en stock por almacén (pedido del usuario, 9 dic 2026): solo KPIs, sin clic. A un depósito se entra desde
 *  su cartel en el mapa y se vuelve con "Vista general" en su panel. El total va resaltado en azul.
 *  Al final, "Otros almacenes" (pedido del usuario, 10 dic 2026): los códigos SAP de la planilla STOCK que no son
 *  Central, Luque-Sanber ni Fábrica; abre su stock sobre el mapa. */
function StockKpis({ disabled }: { disabled?: boolean }) {
  const ds = useStore(s => s.ds);
  const units = (id: Scope) => ds.balances.reduce((a, b) => a + (id === 'ALL' || b.warehouseId === id ? b.qty : 0), 0);
  const snap = useErpStock(s => s.snap); const go = useStore(s => s.go);
  useEffect(() => useErpStock.getState().init(), []);
  const others = useMemo(() => (snap ? erpCodes(erpRowsOf(snap, 'OTROS')).length : null), [snap]);
  // Fábrica (pedido del usuario, 10 dic 2026): con la planilla STOCK, sus materiales (unidades de medida mezcladas: no se
  // suman ni entran en el total); sin planilla, las unidades DEMO o "—"
  const fabMats = useMemo(() => (snap ? new Set(erpRowsOf(snap, 'FAB').map(r => r.material)).size : 0), [snap]); const fabDemo = fabMats ? null : factoryStock(ds.mode);
  return (
    <div className={`relative inline-flex max-w-full shrink-0 items-center overflow-x-auto rounded-2xl p-1 [scrollbar-width:none] ${GLASS} ${disabled ? 'opacity-50' : ''}`}>
      {SCOPES.map((x, i) => { const hero = x.id === 'ALL';
        return <div key={x.id} className="contents">
          {i > 1 && <span aria-hidden className="h-8 w-px shrink-0 bg-ink-200" />}
          <div title={`${x.label} · ${n0(units(x.id))} unidades en stock`}
            className={`flex h-[50px] cursor-default select-none items-center gap-3 whitespace-nowrap rounded-xl pl-3.5 pr-6 ${hero ? 'bg-gradient-to-br from-brand-500 to-brand-700 shadow-pill' : ''}`}>
            <span className={`grid h-8 w-8 place-items-center rounded-lg ${hero ? 'bg-white/15 text-white' : 'text-ink-400'}`}>{x.icon}</span>
            <span className="flex flex-col leading-none">
              <span className={`text-[10.5px] font-bold uppercase tracking-[0.08em] ${hero ? 'text-white/85' : 'text-ink-400'}`}>{x.short}</span>
              <span className={`mt-1 text-[17px] font-extrabold tabular-nums tracking-tight ${hero ? 'text-white' : 'text-ink-900'}`}><Count v={units(x.id)} fmt={n0} /><span className={`ml-1 text-[11px] font-bold ${hero ? 'text-white/70' : 'text-ink-400'}`}>u.</span></span>
            </span>
          </div>
        </div>;
      })}
      <span aria-hidden className="h-8 w-px shrink-0 bg-ink-200" />
      <div title={fabMats ? `Fábrica · ${n0(fabMats)} materiales en stock (planilla STOCK)` : fabDemo ? 'Fábrica · unidades de ejemplo (DEMO)' : 'Fábrica · cargá la planilla STOCK'}
        className="flex h-[50px] cursor-default select-none items-center gap-3 whitespace-nowrap rounded-xl pl-3.5 pr-6">
        <span className="grid h-8 w-8 place-items-center rounded-lg text-ink-400"><Factory size={16} /></span>
        <span className="flex flex-col leading-none">
          <span className="flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-400">Fábrica{fabDemo && <span className="rounded bg-amber-100 px-1 py-px text-[8.5px] tracking-wide text-amber-700">DEMO</span>}</span>
          <span className="mt-1 text-[17px] font-extrabold tabular-nums tracking-tight text-ink-900">{fabMats ? <><Count v={fabMats} fmt={n0} /><span className="ml-1 text-[11px] font-bold text-ink-400">mat.</span></> : fabDemo ? <><Count v={fabDemo.units} fmt={n0} /><span className="ml-1 text-[11px] font-bold text-ink-400">u.</span></> : <span className="text-ink-300">—</span>}</span>
        </span>
      </div>
      <span aria-hidden className="h-8 w-px shrink-0 bg-ink-200" />
      <button onClick={() => { go('mapa'); useErpStock.getState().open('OTROS'); }} disabled={disabled}
        title={others === null ? 'Otros almacenes del ERP · cargá la planilla STOCK' : `Otros almacenes del ERP · ${others} códigos SAP fuera del mapa`}
        className="group flex h-[50px] items-center gap-3 whitespace-nowrap rounded-xl pl-3.5 pr-5 transition hover:bg-brand-50 active:scale-[.97]">
        <span className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition group-hover:text-brand-600"><Boxes size={16} /></span>
        <span className="flex flex-col items-start leading-none">
          <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-400 transition group-hover:text-brand-600">Otros almacenes</span>
          <span className="mt-1 text-[17px] font-extrabold tabular-nums tracking-tight text-ink-900">{others === null ? <span className="text-[13px] text-ink-400">Ver ERP</span> : <><Count v={others} fmt={n0} /><span className="ml-1 text-[11px] font-bold text-ink-400">cód.</span></>}</span>
        </span>
      </button>
    </div>
  );
}

function UserMenu() {
  const ds = useStore(s => s.ds); const commit = useStore(s => s.commit); const mode = useStore(s => s.mode); const u = useUser();
  const [open, setOpen] = useState(false); const ref = useOutside(() => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2.5 rounded-xl px-2 py-1 hover:bg-ink-100">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-xs font-bold text-white">{u?.name.split(' ').map(x => x[0]).slice(0, 2).join('')}</span>
        <span className="hidden whitespace-nowrap text-left 2xl:block"><span className="block text-[13px] font-bold leading-tight text-ink-900">{u?.name}</span><span className="block text-[11px] leading-tight text-ink-500">{u && ROLE_LABEL[u.role]}</span></span>
        <ChevronDown size={15} className="text-ink-400 max-sm:hidden" />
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

function Logo({ className = '' }: { className?: string }) {
  return <div data-logo className={`${className} flex h-[46px] shrink-0 items-center gap-2.5 px-2`}>
    <img src="/logo-alas.png" alt="ALAS" className="h-[22px] w-auto" draggable={false} />
    <span className="h-5 w-px bg-ink-200 max-lg:hidden" />
    <span className="text-[14px] font-extrabold tracking-tight text-brand-600 max-lg:hidden">WARETRACK</span>
  </div>;
}

/** Secciones como pestañas: la píldora azul se desliza hasta la activa (GSAP). */
function NavTabs() {
  const route = useStore(s => s.route); const go = useStore(s => s.go);
  const ref = useSlidePill(route);
  return (
    <nav ref={ref as React.RefObject<HTMLElement>} className="relative flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-2xl bg-ink-100/80 p-1 ring-1 ring-ink-200/70 [scrollbar-width:none]">
      <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-xl bg-brand-600 shadow-pill" />
      {MENU.map(m => (
        <button key={m.id} data-active={route === m.id} onClick={() => go(m.id)} title={m.label}
          className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-[12.5px] font-bold transition-colors duration-300 ${route === m.id ? 'text-white' : 'text-ink-500 hover:text-brand-600'}`}>
          {m.icon}<span className={route === m.id ? 'max-sm:hidden' : 'max-xl:hidden'}>{m.short}</span>
        </button>
      ))}
    </nav>
  );
}

/** Cabecera (9 dic 2026): fila 1 = una barra ancha de lado a lado con marca · secciones (al centro) · modo y cuenta;
 *  fila 2 = filtro de almacenes, centrado (pedido del usuario). Sin buscadores, período, categoría ni reloj (pedido: quitar lo innecesario).
 *  Flota sobre el mapa: solo las píldoras reciben clics. */
export function Topbar() {
  const mode = useStore(s => s.mode); const setMode = useStore(s => s.setMode);
  const ref = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (reduced()) return;
    gsap.timeline({ defaults: { ease: EASE.out } })
      .from('[data-row] > *', { autoAlpha: 0, y: -14, duration: 0.5, stagger: 0.06, clearProps: CLEAR })
      .from('[data-logo] img', { x: -10, scale: 0.6, transformOrigin: '0% 50%', duration: 0.7, ease: 'back.out(2)', clearProps: CLEAR }, 0);
  }, { scope: ref });
  const modeBtn = useBump<HTMLButtonElement>(mode); // al cambiar DEMO / DATOS REALES el botón "late"
  return (
    <header ref={ref} className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-col gap-2.5 px-4 pt-3 max-sm:px-2 [&>*]:pointer-events-auto">
      <div data-row className={`grid h-[62px] grid-cols-[1fr_auto_1fr] items-center gap-2.5 rounded-2xl px-2.5 max-sm:grid-cols-[auto_minmax(0,1fr)_auto] max-sm:gap-1.5 max-sm:px-1.5 ${GLASS}`}>
        <Logo className="justify-self-start" />
        <NavTabs />
        <div className="flex items-center gap-2 justify-self-end">
          <button ref={modeBtn} onClick={() => setMode(mode === 'demo' ? 'real' : 'demo')} title="Cambiar entre datos de ejemplo y datos reales (nunca se mezclan)"
            className={`flex h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-[12px] font-bold shadow-sm ring-1 ${mode === 'demo' ? 'bg-amber-50 text-amber-700 ring-amber-200' : 'bg-emerald-50 text-emerald-700 ring-emerald-200'}`}>
            {mode === 'demo' ? <FlaskConical size={15} /> : <Database size={15} />}<span className="max-sm:hidden">{mode === 'demo' ? 'MODO DEMO' : 'DATOS REALES'}</span>
          </button>
          <span className="mx-0.5 h-7 w-px bg-ink-200 max-sm:hidden" />
          <Notifications />
          <UserMenu />
        </div>
      </div>
      <div data-row className="pointer-events-none flex justify-center [&>*]:pointer-events-auto"><StockKpis /></div>
    </header>
  );
}

export function PageHead({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return <div data-anim className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[22px] font-extrabold tracking-tight text-ink-900">{title}</h1>{sub && <p className="mt-0.5 text-[13px] text-ink-500">{sub}</p>}</div>{right && <div className="flex flex-wrap gap-2">{right}</div>}</div>;
}
