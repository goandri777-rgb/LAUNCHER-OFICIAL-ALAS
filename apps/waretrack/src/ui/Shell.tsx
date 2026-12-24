import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, ClipboardList, FileDown, LayoutGrid, Map as MapIcon, Settings, Warehouse, FileSpreadsheet, Truck } from 'lucide-react';
import { ROUTES_ON, useStore, type Route } from '../data/store';
import { useYardLog } from '../data/yardLog';
import { visitStats } from '../domain/visits';
import { liveTrucks } from '../scene/live';
import { simNow } from '../scene/sim';
import type { Scope } from '../domain/types';
import { CLEAR, EASE, gsap, reduced, useGSAP } from './motion';
import { afterBoot } from './boot';
import { useIsNight } from '../scene/night';
import { useTareasAcceso } from '../data/tareas';

/** Secciones visibles (9 dic 2026, pedido del usuario: quedan solo estas). Las demás páginas siguen en el código pero no
 *  se muestran ni se puede entrar por la dirección (ver ROUTES_ON en store.ts). */
export const MENU: { id: Route; label: string; short: string; /** detalle del tooltip */ tip: string; icon: ReactNode }[] = [
  { id: 'mapa', label: 'Gestión de almacenes', short: 'Gestión de almacenes', tip: 'Mapa 3D del predio y sus almacenes', icon: <MapIcon size={16} /> },
  { id: 'calendario', label: 'Calendario de tareas', short: 'Calendario', tip: 'Cargá, editá y seguí las tareas de cada almacén', icon: <CalendarDays size={16} /> },
  { id: 'camiones', label: 'Registro de camiones', short: 'Camiones', tip: 'Llegadas, muelles, esperas y salidas', icon: <Truck size={16} /> },
  { id: 'stock', label: 'Stock ERP', short: 'Stock', tip: 'Cargá y consultá la planilla de stock', icon: <FileSpreadsheet size={16} /> },
  { id: 'reportes', label: 'Reportes', short: 'Reportes', tip: 'Informes para ver y descargar', icon: <FileDown size={16} /> },
  { id: 'trabajos', label: 'Trabajos', short: 'Trabajos', tip: 'Tareas de los almacenes y su avance', icon: <ClipboardList size={16} /> },
  { id: 'config', label: 'Configuración', short: 'Ajustes', tip: 'Parámetros y plano del predio', icon: <Settings size={16} /> },
];

/** Alto de la cabecera flotante (las secciones dejan este espacio arriba). */
export const HEADER_H = 86;
/** Estilo de todo lo que flota sobre el mapa. SIN backdrop-blur: sobre un canvas 3D que se redibuja cada cuadro, cada desenfoque cuesta FPS (medido: 60 → 41 en GT 710). */
export const GLASS = 'bg-white/95 ring-1 ring-ink-200/80 shadow-[0_8px_24px_-12px_rgba(15,23,42,.28)]';

export const SCOPES: { id: Scope; label: string; short: string; code: string; icon: ReactNode }[] = [
  { id: 'ALL', label: 'Vista general ALAS', short: 'Total', code: 'ALAS', icon: <LayoutGrid size={16} /> },
  { id: 'CEN', label: 'Depósito Central', short: 'Central', code: 'WH-01', icon: <Warehouse size={16} /> },
  { id: 'LSB', label: 'Depósito Luque-Sanber', short: 'Luque-Sanber', code: 'WH-02', icon: <Warehouse size={16} /> },
];

function Logo({ className = '' }: { className?: string }) {
  // de noche el mapa queda oscuro detrás: la marca va sobre una pastilla blanca para que se lea
  const night = useIsNight(); const route = useStore(s => s.route); const dark = night && route === 'mapa';
  return <div data-logo className={`${className} flex h-[52px] shrink-0 items-center gap-3.5 rounded-2xl px-2 transition-colors duration-300 ${dark ? 'bg-white/95 pr-4 shadow-card ring-1 ring-ink-200' : ''}`}>
    <span className="text-[27px] font-light leading-none tracking-[-0.01em] text-brand-700/75">Waretrack</span>
  </div>;
}

/** Color de cada sección (el ícono lo lleva cuando no está activa; la píldora toma ese color al llegar). */
const NAV_COLOR: Partial<Record<Route, string>> = { mapa: '#0D5B83', calendario: '#1478B8', camiones: '#1D6FA5', stock: '#17729E', reportes: '#0E7490', trabajos: '#475569', config: '#64748B' };

/** Secciones: copia del selector "seg3" del Tablero de Facturación (pedido del usuario, 10 dic 2026): pastilla blanca con
 *  borde fino y sombra suave, íconos de color y una píldora que se desliza con rebote (back.out) y cambia de color. */
function NavTabs() {
  const route = useStore(s => s.route); const go = useStore(s => s.go);
  // Calendario: solo para quien tiene el Calendario de tareas (sin saberlo todavía, no se muestra)
  const almacenes = useTareasAcceso(s => s.almacenes); const conCalendario = !!almacenes?.length;
  const box = useRef<HTMLElement>(null); const placed = useRef(false);
  const move = (anim: boolean) => {
    const el = box.current; if (!el) return;
    const b = el.querySelector<HTMLElement>('[data-active="true"]'), pill = el.querySelector<HTMLElement>('[data-pill]'); if (!b || !pill) return;
    const to = { x: b.offsetLeft - 4, width: b.offsetWidth, backgroundColor: NAV_COLOR[route] ?? '#0D5B83', autoAlpha: 1 };
    if (anim && placed.current && !reduced()) gsap.to(pill, { ...to, duration: 0.45, ease: 'back.out(1.5)', overwrite: true }); else gsap.set(pill, to);
    placed.current = true;
  };
  useGSAP(() => move(true), { dependencies: [route, conCalendario] });
  useEffect(() => { const el = box.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => move(false)); ro.observe(el); return () => ro.disconnect(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <nav ref={box} data-seg className="relative flex min-w-0 items-center overflow-x-auto rounded-[14px] bg-white p-1 ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)] [scrollbar-width:none]">
      <span data-pill className="pointer-events-none invisible absolute bottom-1 left-1 top-1 w-0 rounded-[10px] shadow-[0_6px_16px_rgba(13,91,131,.28)]" />
      {MENU.filter(m => ROUTES_ON.includes(m.id) && (m.id !== 'calendario' || conCalendario || route === 'calendario')).map(m => { const on = route === m.id;
        return <button key={m.id} data-active={on} onClick={() => go(m.id)} title={`${m.label}\n${m.tip}`} aria-label={m.label} style={{ '--c': NAV_COLOR[m.id] ?? '#0D5B83' } as React.CSSProperties}
          className={`group relative z-[1] flex h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] px-[18px] text-[13.5px] font-extrabold transition-colors duration-200 max-xl:px-3 ${on ? 'text-white' : 'text-ink-600 hover:text-[var(--c)]'}`}>
          <span className={`transition-colors duration-200 [&>svg]:h-[17px] [&>svg]:w-[17px] ${on ? 'text-white' : 'text-[var(--c)]'}`}>{m.icon}</span>
          <span className={on ? 'max-sm:hidden' : 'max-xl:hidden'}>{m.short}</span>
        </button>; })}
    </nav>
  );
}

/** Qué muestran los muelles del mapa: camiones registrados o la demostración. Siempre a la vista en el mapa. */
function YardPill() {
  const { live, visits } = useYardLog(); const route = useStore(s => s.route); const go = useStore(s => s.go);
  const [, tick] = useState(0); useEffect(() => { if (!live) return; const id = setInterval(() => tick(k => k + 1), 3000); return () => clearInterval(id); }, [live]);
  if (route !== 'mapa') return <div aria-hidden />;
  const s = visitStats(visits, 0), going = live ? liveTrucks(visits.filter(v => v.left), simNow()).length : 0; const n = (k: number, one: string, many: string) => (k === 1 ? one : `${k} ${many}`);
  const txt = !live ? 'Movimiento de demostración' : !s.muelle && !s.espera && !going ? 'Sin camiones en el patio' : [s.muelle ? `${s.muelle} en muelle` : '', s.espera ? n(s.espera, 'uno en espera', 'en espera') : '', going ? n(going, 'uno saliendo', 'saliendo') : ''].filter(Boolean).join(' · ');
  const log = ROUTES_ON.includes('camiones'), Tag = log ? 'button' : 'span'; // sin la sección es solo un aviso
  return <Tag onClick={log ? () => go('camiones') : undefined} title={live ? 'Registro de camiones\nEl mapa muestra los camiones que registraste' : 'Movimiento de demostración\nNo representa camiones reales ni toca el stock'} className={`flex h-9 items-center gap-2 justify-self-end rounded-xl bg-white/95 px-3 text-[12px] font-bold text-ink-700 ring-1 ring-ink-200 transition-colors max-lg:hidden ${log ? 'hover:text-brand-700' : 'cursor-default'}`}>
    <i className={`h-2 w-2 rounded-full ${live ? 'bg-emerald-500' : 'bg-amber-500'}`} />{live && <span className="text-emerald-700">En vivo</span>}{txt}
  </Tag>;
}

/** Cabecera (9 dic 2026; sin barra blanca de fondo, sin campana ni usuario desde el 10 dic): marca · secciones (al centro);
 *  (la fila 2 de indicadores se quitó el 10 dic 2026, pedido del usuario). Sin buscadores, período, categoría ni reloj (pedido: quitar lo innecesario).
 *  Flota sobre el mapa: solo las píldoras reciben clics. Sin el botón MODO DEMO / DATOS REALES (pedido del usuario,
 *  10 dic 2026): el modo guardado queda como está. */
export function Topbar() {
  const ref = useRef<HTMLElement>(null);
  useGSAP(() => afterBoot(() => { // la entrada se ve al irse la pantalla de carga
    if (reduced()) return;
    gsap.timeline({ defaults: { ease: EASE.out } })
      .from(ref.current?.querySelectorAll('[data-row] > *') ?? [], { autoAlpha: 0, y: -14, duration: 0.5, stagger: 0.06, clearProps: CLEAR })
      .from(ref.current?.querySelectorAll('[data-logo] img') ?? [], { x: -10, scale: 0.6, transformOrigin: '0% 50%', duration: 0.7, ease: 'back.out(2)', clearProps: CLEAR }, 0)
      .from(ref.current?.querySelectorAll('[data-seg]') ?? [], { autoAlpha: 0, y: -10, scale: 0.96, duration: 0.45, ease: 'back.out(1.6)', clearProps: CLEAR }, 0.05);
  }), { scope: ref });
  return (
    <header ref={ref} className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-col gap-2.5 px-4 pt-3 max-sm:px-2 [&>*]:pointer-events-auto">
      <div data-row className="pointer-events-none grid h-[62px] grid-cols-[1fr_auto_1fr] items-center gap-2.5 px-2.5 max-sm:grid-cols-[auto_minmax(0,1fr)_auto] max-sm:gap-1.5 max-sm:px-1.5 [&>*]:pointer-events-auto">
        <Logo className="justify-self-start" />
        <NavTabs />
        <YardPill />
      </div>
    </header>
  );
}

export function PageHead({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return <div data-anim className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[28px] font-light leading-none tracking-[-0.01em] text-brand-700/80">{title}</h1>{sub && <p className="mt-1.5 text-[12.5px] text-ink-400">{sub}</p>}</div>{right && <div className="flex flex-wrap gap-2">{right}</div>}</div>;
}
