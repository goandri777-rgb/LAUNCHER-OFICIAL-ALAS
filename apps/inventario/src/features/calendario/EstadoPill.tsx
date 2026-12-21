import { cn } from '@/lib/utils';
import { EST_BADGE, EST_ICON, type EstadoKey } from './estados';

const TEXTO: Record<EstadoKey, string> = { pendiente: 'Pendiente', en_curso: 'En curso', hecho: 'Hecha' };

/** Punto «en vivo» de En curso: late suave (se apaga con movimiento reducido). */
export function PuntoEnCurso({ className }: { className?: string }) {
  return (
    <span className={cn('relative flex h-2 w-2 shrink-0', className)} aria-hidden>
      <span className="absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-70 motion-safe:animate-ping" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-blue-500" />
    </span>
  );
}

/** Etiqueta de estado de una tarea: Pendiente · En curso · Hecha. */
export function EstadoPill({ k, className }: { k: EstadoKey; className?: string }) {
  const Icon = EST_ICON[k];
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold', EST_BADGE[k], className)}>
      {k === 'en_curso' ? <PuntoEnCurso /> : <Icon className="h-3 w-3" strokeWidth={2.5} />}
      {TEXTO[k]}
    </span>
  );
}
