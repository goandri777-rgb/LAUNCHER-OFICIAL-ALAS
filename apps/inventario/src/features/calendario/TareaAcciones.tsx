import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import gsap from 'gsap';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { estadoKey, type Tarea } from './types';
import { diaSiguiente, fmtDiaNombre, reduceMotion } from './estados';

interface Props {
  tarea: Tarea;
  /** sm: fila de escritorio (solo íconos + tooltip). lg: tarjeta táctil (ícono + texto, 44px). */
  size: 'sm' | 'lg';
  onTerminada: (t: Tarea) => void;
  onNoTerminada: (t: Tarea) => void;
}

/**
 * Dos acciones directas por tarea: ✓ Terminado y ✗ No terminado.
 * «No terminado» la deja pendiente y la pasa al día siguiente.
 */
export function TareaAcciones({ tarea, size, onTerminada, onNoTerminada }: Props) {
  const hecha = estadoKey(tarea.estado) === 'hecho';
  const manana = fmtDiaNombre(diaSiguiente(tarea.fecha));

  const pop = (el: HTMLElement) => {
    if (reduceMotion()) return;
    gsap.fromTo(el, { scale: 0.78 }, { scale: 1, duration: 0.4, ease: 'back.out(3.2)', clearProps: 'transform' });
  };

  const lg = size === 'lg';
  const base = cn(
    'group/act relative inline-flex shrink-0 items-center justify-center gap-1.5 font-extrabold ring-1 transition-colors duration-150',
    'focus-visible:outline-none focus-visible:ring-2 active:scale-95',
    lg ? 'min-h-[44px] min-w-0 flex-1 whitespace-nowrap rounded-xl px-2 text-[13px] tracking-tight' : 'h-9 w-9 rounded-full',
  );

  return (
    <div className={cn('flex items-center', lg ? 'flex-1 gap-2' : 'gap-1.5')} onClick={(e) => e.stopPropagation()}>
      <Tip label={hecha ? 'Terminada' : 'Terminado'} hint={hecha ? 'Clic para volver a pendiente' : 'Marcar la tarea como hecha'} disabled={lg}>
        <button
          type="button"
          aria-pressed={hecha}
          aria-label={hecha ? `${tarea.titulo}: terminada. Volver a pendiente` : `Marcar ${tarea.titulo} como terminada`}
          onClick={(e) => { onTerminada(tarea); pop(e.currentTarget); }}
          className={cn(
            base,
            hecha
              ? 'bg-emerald-500 text-white ring-emerald-500 shadow-[0_6px_16px_rgba(16,185,129,0.35)] hover:bg-emerald-600 focus-visible:ring-emerald-300'
              : 'bg-emerald-50 text-emerald-600 ring-emerald-200 hover:bg-emerald-500 hover:text-white hover:ring-emerald-500 focus-visible:ring-emerald-400',
          )}
        >
          <Check className={cn('shrink-0', lg ? 'h-4 w-4' : 'h-[18px] w-[18px]')} strokeWidth={3} />
          {lg && (hecha ? 'Terminada' : 'Terminado')}
        </button>
      </Tip>

      <Tip label="No terminado" hint={`Pasa al ${manana}`} disabled={lg}>
        <button
          type="button"
          aria-label={`${tarea.titulo}: no terminada, pasar al ${manana}`}
          onClick={(e) => { pop(e.currentTarget); onNoTerminada(tarea); }}
          className={cn(
            base,
            'bg-rose-50 text-rose-600 ring-rose-200 hover:bg-rose-500 hover:text-white hover:ring-rose-500 focus-visible:ring-rose-400',
          )}
        >
          <X className={cn('shrink-0', lg ? 'h-4 w-4' : 'h-[18px] w-[18px]')} strokeWidth={3} />
          {lg && 'No terminado'}
        </button>
      </Tip>
    </div>
  );
}

/** Tooltip propio: en portal (la fila recorta lo que sobresale), con flecha. */
function Tip({ label, hint, disabled, children }: { label: string; hint: string; disabled?: boolean; children: React.ReactElement }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);

  const show = () => {
    const el = wrap.current?.firstElementChild as HTMLElement | null;
    if (!el || disabled) return;
    setRect(el.getBoundingClientRect());
    requestAnimationFrame(() => {
      if (tipRef.current && !reduceMotion()) {
        gsap.fromTo(tipRef.current, { opacity: 0, y: 4 }, { opacity: 1, y: 0, duration: 0.16, ease: 'power2.out' });
      }
    });
  };
  const hide = () => setRect(null);

  const W = 196;
  const above = rect ? rect.top > 64 : true;
  const left = rect ? Math.max(8, Math.min(rect.left + rect.width / 2 - W / 2, window.innerWidth - W - 8)) : 0;
  const arrowLeft = rect ? rect.left + rect.width / 2 - left : W / 2;

  return (
    <span ref={wrap} className="contents" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} onClick={hide}>
      {children}
      {rect && createPortal(
        <div
          ref={tipRef}
          role="tooltip"
          style={{
            position: 'fixed', left, width: W, zIndex: 2147483000, pointerEvents: 'none',
            ...(above ? { bottom: window.innerHeight - rect.top + 9 } : { top: rect.bottom + 9 }),
          }}
          className="rounded-xl bg-[#0f2440] px-3 py-2 text-center text-white shadow-[0_12px_30px_rgba(15,36,64,0.35)]"
        >
          <div className="text-xs font-extrabold leading-tight">{label}</div>
          <div className="mt-0.5 text-[10.5px] font-semibold leading-tight text-white/70">{hint}</div>
          <span
            aria-hidden
            style={{ left: arrowLeft - 5, ...(above ? { bottom: -5 } : { top: -5 }) }}
            className="absolute h-2.5 w-2.5 rotate-45 bg-[#0f2440]"
          />
        </div>,
        document.body,
      )}
    </span>
  );
}
