import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Clock, User, GripVertical } from 'lucide-react';
import { cn } from '@/lib/utils';
import { estadoKey, type Tarea } from './types';
import { BAR, EST_BADGE, EST_ICON, EST_SOFT, EST_TEXT, MESES_CORTO, dateOf } from './estados';
import { TareaAcciones } from './TareaAcciones';
import { EstadoPill } from './EstadoPill';

interface Props {
  tarea: Tarea;
  index: number;
  /** Vista mes: muestra la fecha. Con un día elegido muestra el ícono de estado. */
  showDate: boolean;
  reorderable: boolean;
  onOpen: (t: Tarea) => void;
  onTerminada: (t: Tarea) => void;
  onNoTerminada: (t: Tarea) => void;
  onEnCurso: (t: Tarea) => void;
}

/** Tarjeta de escritorio: título completo (hasta 2 líneas), estado visible y arrastrable por el asa. */
export function TareaRowDesktop({ tarea, index, showDate, reorderable, onOpen, onTerminada, onNoTerminada, onEnCurso }: Props) {
  const k = estadoKey(tarea.estado);
  const d = dateOf(tarea.fecha);
  const Icon = EST_ICON[k];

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
        'cal-row group relative flex items-center gap-2.5 overflow-hidden rounded-2xl border py-3 pl-2 pr-3 transition-[box-shadow,border-color,background-color] duration-200',
        'cursor-pointer hover:shadow-[0_10px_26px_rgba(20,120,184,0.13)]',
        k === 'en_curso'
          ? 'border-blue-200 bg-gradient-to-r from-blue-50 via-surface to-surface hover:border-blue-300'
          : k === 'hecho'
            ? 'border-border bg-surface-2/60 hover:border-brand/30'
            : 'border-border bg-surface hover:border-brand/40',
        isDragging && 'z-10 border-brand opacity-95 shadow-[0_18px_40px_rgba(15,36,64,0.25)]',
      )}
    >
      <span className={cn('absolute bottom-0 left-0 top-0 w-1.5 transition-all group-hover:w-2', BAR[k])} />

      {/* Asa: el arrastre arranca acá, así el click en la fila sigue abriendo la tarea */}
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
          'ml-0.5 grid h-9 w-5 shrink-0 place-items-center rounded-md text-ink-3/35 transition-colors',
          reorderable ? 'cursor-grab hover:text-brand active:cursor-grabbing' : 'cursor-not-allowed opacity-30',
        )}
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <span
        className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand text-[10px] font-bold tabular-nums text-white"
        aria-label={`Tarea número ${index + 1}`}
      >
        {index + 1}
      </span>

      {showDate ? (
        <div className={cn('flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border', EST_BADGE[k])}>
          <span className="text-base font-extrabold leading-none tabular-nums">{d.getDate()}</span>
          <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wide opacity-80">{MESES_CORTO[d.getMonth()]}</span>
        </div>
      ) : (
        <div className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-xl ring-1', EST_SOFT[k])} aria-hidden>
          <Icon
            className={cn('h-5 w-5', EST_TEXT[k], k === 'en_curso' && 'motion-safe:animate-[spin_3s_linear_infinite]')}
            strokeWidth={2.3}
          />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div
          title={tarea.titulo}
          className={cn('line-clamp-2 text-[13.5px] font-bold leading-snug text-ink transition-colors', k === 'hecho' && 'text-ink-3 line-through decoration-ink-3/50')}
        >
          {tarea.titulo}
        </div>
        {tarea.descripcion && (
          <div title={tarea.descripcion} className="mt-0.5 truncate text-xs font-medium text-ink-3">{tarea.descripcion}</div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <EstadoPill k={k} />
          {tarea.hora && (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-3 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-ink-2">
              <Clock className="h-3 w-3" />{tarea.hora.slice(0, 5)}
            </span>
          )}
          <span className="inline-flex min-w-0 max-w-[200px] items-center gap-1 rounded-full bg-surface-3 px-1.5 py-0.5 text-[10px] font-semibold text-ink-2">
            <User className="h-3 w-3 shrink-0" /><span className="truncate">{tarea.responsable ?? 'Sin responsable'}</span>
          </span>
        </div>
      </div>

      <TareaAcciones tarea={tarea} size="sm" onTerminada={onTerminada} onNoTerminada={onNoTerminada} onEnCurso={onEnCurso} />
    </div>
  );
}
