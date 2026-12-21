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

  /* ── Escritorio: botones redondos de 40px que al pasar el mouse se estiran
     hacia la izquierda y dicen qué hacen. Van en una capa absoluta, así al
     estirarse tapan el texto en vez de reacomodar la tarjeta. ── */
  if (!lg) {
    const btn = cn(
      'group/act pointer-events-auto relative inline-flex h-10 shrink-0 items-center justify-center overflow-hidden rounded-full px-[11px] text-[12px] font-extrabold ring-1',
      'transition-[background-color,color,box-shadow,transform] duration-200 ease-out hover:-translate-y-px hover:shadow-[0_8px_18px_-4px_rgba(15,36,64,0.28)]',
      'focus-visible:outline-none focus-visible:ring-2 active:scale-95',
    );
    const label = cn(
      'max-w-0 overflow-hidden whitespace-nowrap opacity-0',
      'transition-[max-width,opacity,margin] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
      'group-hover/act:ml-1.5 group-hover/act:max-w-[220px] group-hover/act:opacity-100',
      'group-focus-visible/act:ml-1.5 group-focus-visible/act:max-w-[220px] group-focus-visible/act:opacity-100',
    );
    return (
      <div className="relative h-10 w-[132px] shrink-0" onClick={(e) => e.stopPropagation()}>
        <div className="pointer-events-none absolute right-0 top-0 z-10 flex items-center gap-1.5">
          {onEnCurso && !hecha && (
            <button
              type="button"
              aria-pressed={enCurso}
              aria-label={enCurso ? `${tarea.titulo}: en curso. Volver a pendiente` : `Poner ${tarea.titulo} en curso`}
              onClick={(e) => { onEnCurso(tarea); pop(e.currentTarget); }}
              className={cn(
                btn,
                enCurso
                  ? 'bg-blue-500 text-white ring-blue-500 shadow-[0_6px_16px_rgba(59,130,246,0.35)] hover:bg-blue-600 focus-visible:ring-blue-300'
                  : 'bg-blue-50 text-blue-600 ring-blue-200 hover:bg-blue-500 hover:text-white hover:ring-blue-500 focus-visible:ring-blue-400',
              )}
            >
              {enCurso
                ? <Pause className="h-[18px] w-[18px] shrink-0" strokeWidth={2.8} fill="currentColor" />
                : <Play className="h-[18px] w-[18px] shrink-0 translate-x-px" strokeWidth={2.6} fill="currentColor" />}
              <span className={label}>{enCurso ? 'Volver a pendiente' : 'Poner en curso'}</span>
            </button>
          )}
          <button
            type="button"
            aria-pressed={hecha}
            aria-label={hecha ? `${tarea.titulo}: terminada. Volver a pendiente` : `Marcar ${tarea.titulo} como terminada`}
            onClick={(e) => { onTerminada(tarea); pop(e.currentTarget); }}
            className={cn(
              btn,
              hecha
                ? 'bg-emerald-500 text-white ring-emerald-500 shadow-[0_6px_16px_rgba(16,185,129,0.35)] hover:bg-emerald-600 focus-visible:ring-emerald-300'
                : 'bg-emerald-50 text-emerald-600 ring-emerald-200 hover:bg-emerald-500 hover:text-white hover:ring-emerald-500 focus-visible:ring-emerald-400',
            )}
          >
            <Check className="h-[18px] w-[18px] shrink-0" strokeWidth={3} />
            <span className={label}>{hecha ? 'Volver a pendiente' : 'Terminado'}</span>
          </button>
          <button
            type="button"
            aria-label={`${tarea.titulo}: no terminada, pasar al ${manana}`}
            onClick={(e) => { pop(e.currentTarget); onNoTerminada(tarea); }}
            className={cn(btn, 'bg-rose-50 text-rose-600 ring-rose-200 hover:bg-rose-500 hover:text-white hover:ring-rose-500 focus-visible:ring-rose-400')}
          >
            <X className="h-[18px] w-[18px] shrink-0" strokeWidth={3} />
            <span className={label}>No terminado · pasa al {fmtDiaCorto(diaSiguiente(tarea.fecha))}</span>
          </button>
        </div>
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

/** «lun 22»: para que la etiqueta del botón entre en una línea. */
const fmtDiaCorto = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('es-PY', { weekday: 'short', day: 'numeric' }).replace(',', '').replace('.', '');
