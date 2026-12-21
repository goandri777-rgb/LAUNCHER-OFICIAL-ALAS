import gsap from 'gsap';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

  /* ── Escritorio: barra compacta de 3 íconos con tooltip que explica cada uno ── */
  if (!lg) {
    const b = 'grid h-10 w-10 place-items-center rounded-xl ring-1 transition-[background-color,box-shadow,transform,color] duration-150 hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 active:scale-90';
    return (
      <div
        className="flex shrink-0 items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        {onEnCurso && !hecha && (
          <Tip tone="info" label={enCurso ? 'Volver a pendiente' : 'Poner en curso'} hint={enCurso ? 'Pausa la tarea' : 'Marca que ya se está haciendo'}>
            <button
              type="button"
              aria-pressed={enCurso}
              aria-label={enCurso ? `${tarea.titulo}: en curso. Volver a pendiente` : `Poner ${tarea.titulo} en curso`}
              onClick={(e) => { onEnCurso(tarea); pop(e.currentTarget); }}
              className={cn(b, enCurso ? 'bg-blue-500 text-white ring-blue-500 shadow-[0_6px_14px_-4px_rgba(59,130,246,0.55)] hover:bg-blue-600 focus-visible:ring-blue-300' : 'bg-blue-50 text-blue-600 ring-blue-100 hover:bg-blue-100 hover:ring-blue-200 focus-visible:ring-blue-300')}
            >
              {enCurso
                ? <Pause className="h-[18px] w-[18px]" strokeWidth={2.6} fill="currentColor" />
                : <Play className="h-[18px] w-[18px] translate-x-px" strokeWidth={2.4} fill="currentColor" />}
            </button>
          </Tip>
        )}
        {/* Hecha: lugar vacío para que todas las barras queden alineadas */}
        {onEnCurso && hecha && <span className="h-10 w-10" aria-hidden />}
        <Tip tone="success" label={hecha ? 'Volver a pendiente' : 'Marcar terminada'} hint={hecha ? 'La tarea deja de estar hecha' : 'La tarea queda como hecha'}>
          <button
            type="button"
            aria-pressed={hecha}
            aria-label={hecha ? `${tarea.titulo}: terminada. Volver a pendiente` : `Marcar ${tarea.titulo} como terminada`}
            onClick={(e) => { onTerminada(tarea); pop(e.currentTarget); }}
            className={cn(b, hecha ? 'bg-emerald-500 text-white ring-emerald-500 shadow-[0_6px_14px_-4px_rgba(16,185,129,0.55)] hover:bg-emerald-600 focus-visible:ring-emerald-300' : 'bg-emerald-50 text-emerald-600 ring-emerald-100 hover:bg-emerald-100 hover:ring-emerald-200 focus-visible:ring-emerald-300')}
          >
            <Check className="h-[19px] w-[19px]" strokeWidth={3} />
          </button>
        </Tip>
        <Tip tone="danger" label="No terminada" hint={`Pasa al ${manana}`}>
          <button
            type="button"
            aria-label={`${tarea.titulo}: no terminada, pasar al ${manana}`}
            onClick={(e) => { pop(e.currentTarget); onNoTerminada(tarea); }}
            className={cn(b, 'bg-rose-50 text-rose-600 ring-rose-100 hover:bg-rose-100 hover:ring-rose-200 focus-visible:ring-rose-300')}
          >
            <X className="h-[19px] w-[19px]" strokeWidth={3} />
          </button>
        </Tip>
      </div>
    );
  }

  /* ── Teléfono: botones con texto, 44px de alto ── */
  const base = cn(
    'group/act relative inline-flex min-h-[44px] min-w-0 flex-1 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 text-[13px] font-extrabold tracking-tight ring-1 transition-colors duration-150',
    'focus-visible:outline-none focus-visible:ring-2 active:scale-95',
  );

  return (
    <div className="flex flex-1 items-center gap-2" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-pressed={hecha}
        aria-label={hecha ? `${tarea.titulo}: terminada. Volver a pendiente` : `Marcar ${tarea.titulo} como terminada`}
        onClick={(e) => { onTerminada(tarea); pop(e.currentTarget); }}
        className={cn(
          base,
          hecha
            ? 'bg-emerald-500 text-white ring-emerald-500 shadow-[0_6px_16px_rgba(16,185,129,0.35)] focus-visible:ring-emerald-300'
            : 'bg-emerald-50 text-emerald-600 ring-emerald-200 focus-visible:ring-emerald-400',
        )}
      >
        <Check className="h-4 w-4 shrink-0" strokeWidth={3} />
        {hecha ? 'Terminada' : 'Terminado'}
      </button>
      <button
        type="button"
        aria-label={`${tarea.titulo}: no terminada, pasar al ${manana}`}
        onClick={(e) => { pop(e.currentTarget); onNoTerminada(tarea); }}
        className={cn(base, 'bg-rose-50 text-rose-600 ring-rose-200 focus-visible:ring-rose-400')}
      >
        <X className="h-4 w-4 shrink-0" strokeWidth={3} />
        No terminado
      </button>
    </div>
  );
}

/* ── Tooltip del color de su acción: azul En curso, verde Terminada, rojo No terminada ── */
const TIP_BG = { success: 'bg-emerald-600', danger: 'bg-rose-600', info: 'bg-blue-600' } as const;
const TIP_GLOW = {
  success: 'shadow-[0_10px_24px_-8px_rgba(5,150,105,0.65)]',
  danger: 'shadow-[0_10px_24px_-8px_rgba(225,29,72,0.65)]',
  info: 'shadow-[0_10px_24px_-8px_rgba(37,99,235,0.65)]',
} as const;

function Tip({ label, hint, tone, children }: { label: string; hint: string; tone: keyof typeof TIP_BG; children: React.ReactElement }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number>();

  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const el = wrap.current?.firstElementChild as HTMLElement | null;
      if (!el) return;
      setRect(el.getBoundingClientRect());
      requestAnimationFrame(() => {
        if (tipRef.current && !reduceMotion()) {
          gsap.fromTo(tipRef.current, { opacity: 0, y: 4, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.18, ease: 'power2.out' });
        }
      });
    }, 120);
  };
  const hide = () => { window.clearTimeout(timer.current); setRect(null); };

  const W = 236;
  const above = rect ? rect.top > 70 : true;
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
            transformOrigin: `${arrowLeft}px ${above ? '100%' : '0%'}`,
            ...(above ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 }),
          }}
          className="flex justify-center"
        >
          <div className={cn('relative max-w-full rounded-lg px-3 py-2 text-left ring-1 ring-white/15', TIP_BG[tone], TIP_GLOW[tone])}>
            <div className="text-[12px] font-bold leading-tight text-white">{label}</div>
            <div className="mt-0.5 text-[11px] font-medium leading-tight text-white/85">{hint}</div>
          </div>
          <span
            aria-hidden
            style={{ left: arrowLeft - 5, ...(above ? { bottom: -4 } : { top: -4 }) }}
            className={cn('absolute h-2.5 w-2.5 rotate-45 rounded-[2px]', TIP_BG[tone])}
          />
        </div>,
        document.body,
      )}
    </span>
  );
}
