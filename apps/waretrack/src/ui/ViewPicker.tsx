/** Vistas del mapa (28 dic 2026): el cubo de la barra abre la lista de vistas listas. Antes las recorría de a una, sin decir
 *  cuál seguía. No agrega un estado nuevo: Patio, Predio y Frontal son las mismas vistas de fábrica de scene/camView.ts; "Desde
 *  arriba" es el vuelo que ya existía en Ajustes. Ninguna cambia la vista de inicio configurada: el botón Inicio la restaura. */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowUpFromLine, Box, Home, Rows3, Warehouse } from 'lucide-react';
import { backToShared, setHomeView, useHasShared, useHomeView, useOnShared, type HomeView } from '../scene/camView';
import { stage } from '../scene/stage';

type Id = HomeView | 'arriba' | 'fijada';
const OPTS: { id: Id; label: string; icon: ReactNode }[] = [
  { id: 'patio', label: 'Patio de Central', icon: <Warehouse size={16} /> },
  { id: 'iso', label: 'Todo el predio', icon: <Box size={16} /> },
  { id: 'frontal', label: 'Frontal', icon: <Rows3 size={16} /> },
  { id: 'arriba', label: 'Desde arriba', icon: <ArrowUpFromLine size={16} /> },
];

export function ViewPicker({ className }: { className: string }) {
  const view = useHomeView(), shared = useOnShared(), hasShared = useHasShared(); const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null);
  const opts = hasShared ? [...OPTS, { id: 'fijada' as const, label: 'Vista fijada para todos', icon: <Home size={16} /> }] : OPTS;
  const here = (id: Id) => id === 'arriba' ? !!stage.rig?.isAt('arriba') : id === 'fijada' ? shared && !!stage.rig?.isAt('inicio') : !!stage.rig?.isAt(id);
  // captura: la escena 3D maneja sus propios eventos de puntero
  useEffect(() => { if (!open) return; const h = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', h, true); return () => window.removeEventListener('pointerdown', h, true); }, [open]);
  useEffect(() => { if (open) (list.current?.querySelector<HTMLElement>('[data-on="true"]') ?? list.current?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true }); }, [open]);
  const close = () => { setOpen(false); btn.current?.focus({ preventScroll: true }); };
  const pick = (id: Id) => { close();
    if (id === 'arriba') stage.rig?.fly('arriba'); else if (id === 'fijada') { if (shared) stage.rig?.fly('inicio'); else backToShared(); }
    // ya era la vista elegida pero la persona movió el mapa: solo hay que volver a ella
    else if (view === id && !shared) stage.rig?.fly(id); else setHomeView(id); };
  const onKey = (e: KeyboardEvent) => { if (!open) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    const items = Array.from(list.current?.querySelectorAll<HTMLElement>('button') ?? []), i = items.indexOf(document.activeElement as HTMLElement), n = items.length;
    const to = e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowUp' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (e.key !== 'Tab') e.stopPropagation(); if (to >= 0) { e.preventDefault(); items[to]?.focus({ preventScroll: true }); } };
  return <div ref={root} className="relative" onKeyDown={onKey} onBlur={e => { if (open && e.relatedTarget && !root.current?.contains(e.relatedTarget as Node)) setOpen(false); }}>
    <button ref={btn} type="button" aria-haspopup="menu" aria-expanded={open} aria-label="Vistas del mapa" title={open ? undefined : 'Vistas del mapa\nPatio, todo el predio, frontal o desde arriba'} onClick={() => setOpen(o => !o)} className={`${className} ${open ? 'bg-brand-50 text-brand-700' : 'text-ink-600 hover:bg-brand-50 hover:text-brand-700'}`}><Box size={16} /></button>
    {open && <div ref={list} role="menu" aria-label="Vistas del mapa" className="wt-pop absolute bottom-[calc(100%+12px)] left-1/2 z-50 -ml-[112px] flex w-56 flex-col gap-0.5 rounded-2xl bg-surface p-2 shadow-e3 ring-1 ring-line" style={{ transformOrigin: '50% 100%' }}>
      {opts.map(o => { const on = here(o.id);
        return <button key={o.id} type="button" role="menuitemradio" aria-checked={on} data-on={on} onClick={() => pick(o.id)} className={`flex h-10 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-body font-semibold transition-colors duration-1 ${on ? 'bg-brand-50 text-brand-700' : 'text-ink-800 hover:bg-surface-2 focus-visible:bg-surface-2'}`}><span aria-hidden className="text-brand-600">{o.icon}</span>{o.label}</button>; })}
    </div>}
  </div>;
}
