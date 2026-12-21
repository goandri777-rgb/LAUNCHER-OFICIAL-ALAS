import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import gsap from 'gsap';
import { Check, Pause, Play, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { estadoKey, type Tarea } from './types';
import { diaSiguiente, fmtDiaNombre, reduceMotion } from './estados';

interface Props {
  tarea: Tarea;
  /** sm: fila de escritorio (solo íconos + tooltip). lg: tarjeta táctil (ícono + texto, 44px). */
  size: 'sm' | 'lg';
  onTerminada: (t: Tarea) => void;
  onNoTerminada: (t: Tarea) => void;
  /** ▶ En curso (solo escritorio: en el teléfono va como chip en la tarjeta). */
  onEnCurso?: (t: Tarea) => void;
}

/**
 * Acciones directas por tarea: ▶ En curso (escritorio), ✓ Terminado y ✗ No terminado.
 * «No terminado» la deja pendiente y la pasa al día siguiente.
 */
export function TareaAcciones({ tarea, size, onTerminada, onNoTerminada, onEnCurso }: Props) {
  const k = estadoKey(tarea.estado);
  const hecha = k === 'hecho';
  const enCurso = k === 'en_curso';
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
      {onEnCurso && !lg && !hecha && (
        <Tip tone="info" label={enCurso ? 'En curso' : 'Empezar'} hint={enCurso ? 'Clic para volver a pendiente' : 'Marcar que ya se está haciendo'}>
          <button
            type="button"
            aria-pressed={enCurso}
            aria-label={enCurso ? `${tarea.titulo}: en curso. Volver a pendiente` : `Marcar ${tarea.titulo} en curso`}
            onClick={(e) => { onEnCurso(tarea); pop(e.currentTarget); }}
            className={cn(
              base,
              enCurso
                ? 'bg-blue-500 text-white ring-blue-500 shadow-[0_6px_16px_rgba(59,130,246,0.35)] hover:bg-blue-600 focus-visible:ring-blue-300'
                : 'bg-blue-50 text-blue-600 ring-blue-200 hover:bg-blue-500 hover:text-white hover:ring-blue-500 focus-visible:ring-blue-400',
            )}
          >
            {enCurso
              ? <Pause className="h-4 w-4 shrink-0" strokeWidth={2.8} fill="currentColor" />
              : <Play className="ml-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} fill="currentColor" />}
          </button>
        </Tip>
      )}
      <Tip tone="success" label={hecha ? 'Terminada' : 'Terminado'} hint={hecha ? 'Clic para volver a pendiente' : 'Marcar la tarea como hecha'} disabled={lg}>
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

      <Tip tone="danger" label="No terminado" hint={`Pasa al ${manana}`} disabled={lg}>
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

/* Mismos tonos que los tooltips del launcher y de Caja Venta. */
const TIP_BG = { success: '#16A34A', danger: '#DC2626', info: '#2563EB' } as const;
const TIP_GLOW = { success: 'rgba(22,163,74,0.36)', danger: 'rgba(220,38,38,0.36)', info: 'rgba(37,99,235,0.36)' } as const;

/** Tooltip propio: en portal (la fila recorta lo que sobresale), con flecha. */
function Tip({ label, hint, tone, disabled, children }: { label: string; hint: string; tone: keyof typeof TIP_BG; disabled?: boolean; children: React.ReactElement }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);

  const show = () => {
    const el = wrap.current?.firstElementChild as HTMLElement | null;
    if (!el || disabled) return;
    setRect(el.getBoundingClientRect());
    requestAnimationFrame(() => {
      if (tipRef.current && !reduceMotion()) {
        gsap.fromTo(tipRef.current, { opacity: 0, y: 6, scale: 0.86 }, { opacity: 1, y: 0, scale: 1, duration: 0.3, ease: 'back.out(2.4)' });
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
            background: TIP_BG[tone], boxShadow: `0 8px 22px -6px ${TIP_GLOW[tone]}, 0 2px 6px rgba(3,22,35,0.14)`,
            transformOrigin: `${arrowLeft}px ${above ? '100%' : '0%'}`,
            ...(above ? { bottom: window.innerHeight - rect.top + 9 } : { top: rect.bottom + 9 }),
          }}
          className="rounded-xl px-3.5 py-2 text-center text-white"
        >
          <div className="text-xs font-extrabold leading-tight">{label}</div>
          <div className="mt-0.5 text-[10.5px] font-medium leading-tight text-white/85">{hint}</div>
          <span
            aria-hidden
            style={{ left: arrowLeft - 5, background: TIP_BG[tone], ...(above ? { bottom: -4 } : { top: -4 }) }}
            className="absolute h-2.5 w-2.5 rotate-45 rounded-[2px]"
          />
        </div>,
        document.body,
      )}
    </span>
  );
}
