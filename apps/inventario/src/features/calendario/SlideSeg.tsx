import { useEffect, useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { reduceMotion } from './estados';

export interface SlideItem {
  k: string;
  label: string;
  icon: LucideIcon;
  count?: number;
  /** 'warn' = ámbar (p. ej. "Sin sector"). */
  tone?: 'warn';
}

/**
 * Segmentado unido con una píldora que se desliza hasta la opción elegida
 * (solo transform y width, con un leve rebote). Al tocar, el ícono salta y el
 * número hace "pop".
 *  - variant 'light': sobre fondo claro (sectores).
 *  - variant 'glass': sobre la cabecera azul del teléfono (almacenes).
 *  - equal: todas las opciones del mismo ancho y el control a todo el ancho.
 *  - stacked: nombre arriba y "N tareas" abajo (entra en anchos chicos).
 */
export function SlideSeg({
  items, value, onChange, ariaLabel, variant = 'light', equal = false, stacked = false, className,
}: {
  items: SlideItem[];
  value: string;
  onChange: (k: string) => void;
  ariaLabel: string;
  variant?: 'light' | 'glass';
  equal?: boolean;
  stacked?: boolean;
  className?: string;
}) {
  const glass = variant === 'glass';
  const scrollRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const primera = useRef(true);
  const claves = items.map((i) => i.k).join('|');

  // Ubica la píldora debajo del botón activo; al cambiar se desliza.
  useLayoutEffect(() => {
    const pill = pillRef.current;
    const track = trackRef.current;
    if (!pill || !track) return;
    const colocar = (animar: boolean) => {
      const btn = btnRefs.current[value];
      if (!btn) { pill.style.opacity = '0'; return; }
      pill.style.transition = animar && !reduceMotion()
        ? 'transform 520ms cubic-bezier(0.34,1.32,0.64,1), width 520ms cubic-bezier(0.34,1.32,0.64,1), opacity 200ms ease'
        : 'none';
      pill.style.opacity = '1';
      pill.style.width = `${btn.offsetWidth}px`;
      pill.style.transform = `translate3d(${btn.offsetLeft}px,0,0)`;
    };
    colocar(!primera.current);
    primera.current = false;
    // El observador avisa una vez apenas se conecta: ese aviso se ignora, si no
    // cortaría la animación recién lanzada. Solo reubica con cambios de tamaño reales.
    let ancho = track.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (track.offsetWidth === ancho) return;
      ancho = track.offsetWidth;
      colocar(false);
    });
    ro.observe(track);
    return () => ro.disconnect();
  }, [value, claves]);

  // Si el control se desliza de costado (teléfono), trae el activo a la vista.
  useEffect(() => {
    const btn = btnRefs.current[value];
    const sc = scrollRef.current;
    if (!btn || !sc || sc.scrollWidth <= sc.clientWidth) return;
    sc.scrollTo({ left: btn.offsetLeft - (sc.clientWidth - btn.offsetWidth) / 2, behavior: reduceMotion() ? 'auto' : 'smooth' });
  }, [value]);

  function pick(k: string) {
    if (k !== value) onChange(k);
    const btn = btnRefs.current[k];
    if (!btn || reduceMotion()) return;
    const ic = btn.querySelector('svg');
    if (ic) gsap.fromTo(ic, { scale: 0.55, rotate: -14 }, { scale: 1, rotate: 0, duration: 0.5, ease: 'back.out(3.2)', clearProps: 'transform' });
    const n = btn.querySelector('[data-count]');
    if (n) gsap.fromTo(n, { scale: 0.6 }, { scale: 1, duration: 0.42, ease: 'back.out(3)', clearProps: 'transform' });
    navigator.vibrate?.(8);
  }

  return (
    <div ref={scrollRef} className={cn(!equal && 'overflow-x-auto no-scrollbar', className)}>
      <div
        ref={trackRef}
        role="radiogroup"
        aria-label={ariaLabel}
        className={cn(
          'relative items-stretch rounded-2xl',
          equal ? 'flex w-full' : 'inline-flex min-w-max',
          glass
            ? 'bg-white/10 p-1 ring-1 ring-inset ring-white/20'
            : 'border border-border bg-surface p-1.5 shadow-[0_4px_18px_rgba(15,36,64,0.08)]',
        )}
      >
        {/* Píldora que se desliza (queda detrás de los botones). */}
        <span
          ref={pillRef}
          aria-hidden
          className={cn(
            'pointer-events-none absolute left-0 rounded-xl opacity-0',
            glass
              ? 'bottom-1 top-1 bg-white shadow-[0_6px_16px_rgba(4,21,38,0.30)]'
              : 'bottom-1.5 top-1.5 bg-gradient-to-br from-[#1478b8] to-brand shadow-[0_6px_16px_rgba(20,120,184,0.38)]',
          )}
          style={{ willChange: 'transform, width' }}
        />
        {items.map(({ k, label, icon: Icon, count, tone }, i) => {
          const on = value === k;
          const warn = tone === 'warn';
          const prevOn = i > 0 && items[i - 1]!.k === value;
          return (
            <button
              key={k || '__vacio'}
              ref={(el) => { btnRefs.current[k] = el; }}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => pick(k)}
              className={cn(
                'group relative z-10 flex shrink-0 select-none items-center gap-2 rounded-xl font-bold transition-colors duration-300 active:scale-[0.97]',
                equal ? 'min-w-0 flex-1 justify-center px-2' : 'px-4',
                stacked ? 'min-h-[54px] flex-col gap-0.5 py-1.5 text-[13px]' : glass ? 'min-h-[44px] text-[13px]' : 'min-h-[46px] text-[13px]',
                glass
                  ? (on ? 'text-brand' : 'text-white/85')
                  : (on ? 'text-white' : warn ? 'text-amber-700 hover:bg-amber-50' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'),
              )}
            >
              {/* Divisor fino entre segmentos; se oculta junto a la píldora. */}
              {i > 0 && !glass && (
                <span aria-hidden className={cn('absolute -left-px top-1/2 h-5 w-px -translate-y-1/2 bg-border transition-opacity duration-300', (on || prevOn) && 'opacity-0')} />
              )}
              <span className={cn('flex min-w-0 items-center gap-1.5', !stacked && 'contents')}>
                <Icon
                  className={cn(
                    'shrink-0 transition-[color,transform] duration-300 group-hover:scale-110',
                    stacked ? 'h-4 w-4' : 'h-[18px] w-[18px]',
                    glass ? (on ? 'text-brand' : 'text-white/80') : on ? 'text-white' : warn ? 'text-amber-600' : 'text-brand',
                  )}
                  strokeWidth={2.2}
                />
                <span className={cn('whitespace-nowrap', equal && 'truncate')}>{label}</span>
              </span>
              {stacked && count != null && (
                <span data-count className={cn('text-[11px] font-bold tabular-nums transition-colors duration-300', glass ? (on ? 'text-brand/70' : 'text-white/65') : on ? 'text-white/75' : 'text-ink-3')}>
                  {count} tarea{count === 1 ? '' : 's'}
                </span>
              )}
              {!stacked && count != null && (
                <span
                  data-count
                  className={cn(
                    'grid h-[22px] min-w-[22px] shrink-0 place-items-center rounded-full px-1.5 text-[11px] font-extrabold tabular-nums transition-colors duration-300',
                    glass
                      ? (on ? 'bg-brand-soft text-brand' : 'bg-white/15 text-white')
                      : on ? 'bg-white/25 text-white' : count > 0 ? (warn ? 'bg-amber-100 text-amber-800' : 'bg-brand-soft text-brand') : 'bg-surface-3 text-ink-3',
                  )}
                >{count}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
