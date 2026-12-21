import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { User, GripVertical } from 'lucide-react';
import { cn } from '@/lib/utils';
import { estadoKey, type Tarea } from './types';
import { BAR, MESES_CORTO, dateOf } from './estados';
import { TareaAcciones } from './TareaAcciones';
import { EstadoPill } from './EstadoPill';

interface Props {
  tarea: Tarea;
  index: number;
  /** Vista mes: el bloque de la izquierda muestra la fecha en vez del orden. */
  showDate: boolean;
  reorderable: boolean;
  onOpen: (t: Tarea) => void;
  onTerminada: (t: Tarea) => void;
  onNoTerminada: (t: Tarea) => void;
  onEnCurso: (t: Tarea) => void;
}

/**
 * Tarjeta de escritorio: bloque de orden (o fecha, en la vista mes) a la izquierda, título con su
 * estado, descripción y responsable, y la barra de acciones a la derecha.
 * Se arrastra desde el asa (aparece al pasar el mouse).
 */
export function TareaRowDesktop({ tarea, index, showDate, reorderable, onOpen, onTerminada, onNoTerminada, onEnCurso }: Props) {
  const k = estadoKey(tarea.estado);
  const d = dateOf(tarea.fecha);
  const hecha = k === 'hecho';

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
        'cal-row group relative flex items-center gap-3 overflow-hidden rounded-2xl border py-2.5 pl-2 pr-2.5',
        'cursor-pointer transition-[box-shadow,border-color,background-color] duration-200 hover:shadow-[0_10px_26px_-8px_rgba(15,36,64,0.18)]',
        k === 'en_curso'
          ? 'border-blue-200 bg-gradient-to-r from-blue-50/90 via-surface to-surface hover:border-blue-300'
          : hecha
            ? 'border-border bg-surface-2/50 hover:border-brand/30'
            : 'border-border bg-surface hover:border-brand/35',
        isDragging && 'z-10 border-brand opacity-95 shadow-[0_18px_40px_rgba(15,36,64,0.25)]',
      )}
    >
      <span className={cn('absolute bottom-0 left-0 top-0 w-1', BAR[k])} />

      {/* Asa de arrastre: discreta, se marca al pasar el mouse */}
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
          'ml-1 grid h-10 w-4 shrink-0 place-items-center rounded text-ink-3/25 transition-colors',
          reorderable ? 'cursor-grab group-hover:text-ink-3/70 hover:!text-brand active:cursor-grabbing' : 'cursor-not-allowed opacity-40',
        )}
      >
        <GripVertical className="h-4 w-4" />
      </button>

      {/* Orden del día (o la fecha en la vista mes) */}
      <div className={cn(
        'flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border',
        k === 'en_curso' ? 'border-blue-200 bg-white' : 'border-border bg-surface-2/70',
      )}>
        {showDate ? (
          <>
            <span className="text-[16px] font-extrabold leading-none tabular-nums text-ink">{d.getDate()}</span>
            <span className="mt-0.5 text-[9.5px] font-bold uppercase tracking-wide text-ink-3">{MESES_CORTO[d.getMonth()]}</span>
          </>
        ) : (
          <>
            <span className="text-[9px] font-bold uppercase tracking-wider text-ink-3">Orden</span>
            <span className="text-[17px] font-extrabold leading-none tabular-nums text-ink" aria-label={`Tarea número ${index + 1}`}>{index + 1}</span>
          </>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div
            title={tarea.titulo}
            className={cn('line-clamp-2 min-w-0 text-[14px] font-extrabold leading-snug text-ink', hecha && 'text-ink-3 line-through decoration-ink-3/50')}
          >
            {tarea.titulo}
          </div>
          <EstadoPill k={k} className="mt-px" />
        </div>
        {tarea.descripcion && (
          <div title={tarea.descripcion} className="mt-0.5 truncate text-[12.5px] font-medium text-ink-3">{tarea.descripcion}</div>
        )}
        <div className="mt-1 flex min-w-0 items-center gap-1 text-[11.5px] font-semibold text-ink-2">
          <User className="h-3.5 w-3.5 shrink-0 text-ink-3" />
          {tarea.responsable
            ? <span className="truncate">{tarea.responsable}</span>
            : <span className="font-medium italic text-ink-3">Sin responsable</span>}
        </div>
      </div>

      <TareaAcciones tarea={tarea} size="sm" onTerminada={onTerminada} onNoTerminada={onNoTerminada} onEnCurso={onEnCurso} />
    </div>
  );
}
