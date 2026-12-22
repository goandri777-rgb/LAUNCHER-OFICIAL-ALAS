import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { User, GripVertical } from 'lucide-react';
import { cn } from '@/lib/utils';
import { estadoKey, type Tarea } from './types';
import { BAR, MESES_CORTO, SECTOR_ICON, dateOf } from './estados';
import { iconoTipo } from './tipos';
import { TareaAcciones } from './TareaAcciones';
import { EstadoPill } from './EstadoPill';

interface Props {
  tarea: Tarea;
  index: number;
  /** Vista mes: en lugar del orden muestra el día y el mes. */
  showDate: boolean;
  reorderable: boolean;
  onOpen: (t: Tarea) => void;
  onTerminada: (t: Tarea) => void;
  onNoTerminada: (t: Tarea) => void;
  onEnCurso: (t: Tarea) => void;
}

/* Colores suaves para el círculo de iniciales: siempre el mismo para la misma persona. */
const AVATAR = [
  'bg-sky-100 text-sky-700', 'bg-violet-100 text-violet-700', 'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-800', 'bg-rose-100 text-rose-700', 'bg-teal-100 text-teal-700', 'bg-indigo-100 text-indigo-700',
];
const iniciales = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
const colorDe = (n: string) => AVATAR[[...n].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR.length];

/**
 * Tarjeta de escritorio: número de orden grande, ícono del tipo, título con su
 * estado, descripción y responsable con iniciales; acciones a la derecha.
 * Se arrastra desde el asa (aparece al pasar el mouse).
 */
export function TareaRowDesktop({ tarea, index, showDate, reorderable, onOpen, onTerminada, onNoTerminada, onEnCurso }: Props) {
  const k = estadoKey(tarea.estado);
  const d = dateOf(tarea.fecha);
  const hecha = k === 'hecho';
  const enCurso = k === 'en_curso';
  const Tipo = iconoTipo(tarea.titulo);
  const resp = tarea.responsable?.trim() || '';
  const SectorIcon = tarea.sector ? SECTOR_ICON[tarea.sector] : undefined;

  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: tarea.id, disabled: !reorderable });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(tarea)}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(tarea); }}
      className={cn(
        'cal-row group relative flex items-center gap-3.5 overflow-hidden rounded-2xl border bg-surface py-3.5 pl-5 pr-3',
        'cursor-pointer shadow-[0_1px_2px_rgba(15,36,64,0.04)] transition-[box-shadow,border-color,transform] duration-200',
        'hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-12px_rgba(15,36,64,0.28)]',
        enCurso ? 'border-blue-200 hover:border-blue-300' : hecha ? 'border-border hover:border-emerald-200' : 'border-border hover:border-brand/30',
        isDragging && 'z-10 border-brand opacity-95 shadow-[0_18px_40px_rgba(15,36,64,0.25)]',
      )}
    >
      {/* En curso: brillo suave de fondo */}
      {enCurso && <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-blue-50 via-blue-50/30 to-transparent" />}
      {/* Franja de estado */}
      <span className={cn('absolute bottom-3 left-0 top-3 w-1 rounded-r-full', BAR[k])} />

      {/* Asa de arrastre: aparece al pasar el mouse, sobre el borde izquierdo */}
      <button
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        type="button"
        disabled={!reorderable}
        aria-label={reorderable ? `Reordenar ${tarea.titulo}` : 'Quitá los filtros para reordenar'}
        title={reorderable ? 'Arrastrá para reordenar o mover de día' : 'Quitá los filtros para poder reordenar'}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'absolute left-1 top-1/2 grid h-8 w-4 -translate-y-1/2 place-items-center rounded text-ink-3/0 transition-colors',
          reorderable ? 'cursor-grab group-hover:text-ink-3/60 hover:!text-brand active:cursor-grabbing' : 'cursor-not-allowed',
        )}
      >
        <GripVertical className="h-4 w-4" />
      </button>

      {/* Número de orden del día; en la vista mes, el día y el mes */}
      <div className="relative flex w-8 shrink-0 flex-col items-center">
        <span
          aria-label={showDate ? undefined : `Tarea número ${index + 1}`}
          className={cn(
            'text-[26px] font-black leading-none tabular-nums transition-colors duration-200',
            enCurso ? 'text-blue-300 group-hover:text-blue-500' : 'text-slate-300 group-hover:text-brand',
          )}
        >
          {showDate ? d.getDate() : index + 1}
        </span>
        {showDate && (
          <span className="mt-0.5 text-[9.5px] font-bold uppercase leading-none tracking-wide text-ink-3">{MESES_CORTO[d.getMonth()]}</span>
        )}
      </div>

      {/* Ícono del tipo de tarea */}
      <div className={cn(
        'relative grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white transition-transform duration-200 group-hover:scale-105',
        hecha
          ? 'bg-slate-200 text-slate-500'
          : 'bg-gradient-to-br from-[#1a86c8] to-brand shadow-[0_8px_18px_-8px_rgba(20,120,184,0.7)]',
      )}>
        <Tipo className="h-5 w-5" strokeWidth={2.1} />
      </div>

      {/* Texto */}
      <div className="relative min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span
            title={tarea.titulo}
            className={cn('truncate text-[14.5px] font-extrabold tracking-tight text-ink', hecha && 'text-ink-3 line-through decoration-ink-3/50')}
          >
            {tarea.titulo}
          </span>
          <EstadoPill k={k} />
        </div>
        {tarea.descripcion && (
          <p title={tarea.descripcion} className="mt-0.5 line-clamp-2 break-words text-[12.5px] font-medium leading-snug text-ink-2/80">{tarea.descripcion}</p>
        )}
        <div className="mt-1.5 flex items-center gap-1.5">
          {resp ? (
            <>
              <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-full text-[9px] font-extrabold', colorDe(resp))}>{iniciales(resp)}</span>
              <span className="truncate text-[11.5px] font-semibold text-ink-2">{resp}</span>
            </>
          ) : (
            <>
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-dashed border-ink-3/40 text-ink-3"><User className="h-3 w-3" /></span>
              <span className="text-[11.5px] font-medium italic text-ink-3">Sin responsable</span>
            </>
          )}
          {tarea.sector && (
            <span className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-md bg-brand-soft/60 px-1.5 py-0.5 text-[10.5px] font-bold text-brand">
              {SectorIcon && <SectorIcon className="h-3 w-3" strokeWidth={2.3} />}{tarea.sector}
            </span>
          )}
        </div>
      </div>

      <div className="relative">
        <TareaAcciones tarea={tarea} size="sm" onTerminada={onTerminada} onNoTerminada={onNoTerminada} onEnCurso={onEnCurso} />
      </div>
    </div>
  );
}
