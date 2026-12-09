import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

/** Cartel flotante de un almacén sobre el mapa 3D (depósitos y fábrica, mismo diseño): tarjeta blanca con ícono,
 *  rótulo, nombre y una línea de datos con puntos de color (no pastillas chillonas). Si es clicable, se eleva al pasar
 *  el mouse y la flecha avanza. La colita apunta al edificio. */
export function MapTag({ icon, over, name, stats, onClick, title, demo }: {
  icon: ReactNode; over: string; name: string; stats: ReactNode; onClick?: () => void; title?: string; demo?: boolean;
}) {
  const body = <>
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl wt-icon text-brand-600">{icon}</span>
    <span className="min-w-0">
      <span className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-ink-400">{over}{demo && <span className="rounded bg-amber-100 px-1 py-px text-[8.5px] tracking-wide text-amber-700">DEMO</span>}</span>
      <span className="block text-[15px] font-extrabold leading-tight text-ink-900">{name}</span>
      <span className="mt-0.5 flex items-center gap-2.5 text-[11px] font-semibold text-ink-500">{stats}</span>
    </span>
    {onClick && <span className="ml-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand-600 text-white shadow-sm transition-transform duration-300 group-hover:translate-x-0.5"><ChevronRight size={15} strokeWidth={2.6} /></span>}
  </>;
  const cls = 'group flex items-center gap-2.5 whitespace-nowrap rounded-2xl bg-white/95 py-2 pl-2 pr-2.5 text-left shadow-[0_14px_32px_-14px_rgba(15,23,42,.45)] ring-1 ring-ink-200/80';
  return <span className="flex flex-col items-center">
    {onClick
      ? <button onClick={onClick} title={title} className={`${cls} transition duration-300 hover:-translate-y-0.5 hover:ring-brand-300`}>{body}</button>
      : <span title={title} className={`${cls} pointer-events-none`}>{body}</span>}
    <span className="-mt-[7px] h-3 w-3 rotate-45 rounded-[2px] bg-white ring-1 ring-ink-200/80 [clip-path:polygon(100%_0,100%_100%,0_100%)]" />
  </span>;
}

/** Dato de la línea del cartel: número y, si corresponde, un punto de color que indica el estado. */
export const TagStat = ({ v, dot }: { v: ReactNode; dot?: string }) => <span className="flex items-center gap-1">{dot && <i className={`h-1.5 w-1.5 rounded-full ${dot}`} />}{v}</span>;
