import { useEffect, useRef, type ReactNode } from 'react';
import { gsap, reduced } from '../ui/motion';
import { ChevronRight } from 'lucide-react';

/** Desplazamientos en píxeles enteros y sin capa 3D: el texto del cartel nunca se desenfoca. */
const PX = gsap.utils.unitize((n: number) => Math.round(n));

/** Cartel flotante de un almacén sobre el mapa 3D (depósitos y fábrica, mismo diseño). Minimalista (pedido del
 *  usuario, 10 dic 2026): ícono, nombre y UNA línea de datos concretos (unidades, productos, materiales); sin códigos
 *  (WH-01, LDFA) ni estados abstractos ("críticos"). La colita y un punto apuntan al edificio.
 *  Animación sobria: aparece subiendo 6 px con un fundido (sin rebote); al pasar el mouse se eleva 2 px, la sombra
 *  crece, el ícono se pinta de azul y la flecha avanza. Todo en píxeles enteros (nunca escala sobre el texto). */
const pctTxt = (v: number) => `${(v * 100).toLocaleString('es-PY', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
/** porcentajes de la línea de abajo (pedido del usuario, 12 dic 2026): rotan, sin stock y sobrestock */
export type TagPcts = { rot: number; out: number; exc: number } | 'nodata' | null;
const PCT_ROWS = [['rot', 'Rotan', '#0D5B83'], ['out', 'Sin stock', '#DC2626'], ['exc', 'Sobrestock', '#B45309']] as const;
export function MapTag({ icon, name, stats, onClick, title, demo, pcts }: {
  icon: ReactNode; name: string; stats: ReactNode; onClick?: () => void; title?: string; demo?: boolean; pcts?: TagPcts;
}) {
  const body = <>
    <span className="wt-icon grid h-8 w-8 shrink-0 place-items-center rounded-lg text-brand-600 max-sm:h-7 max-sm:w-7">{icon}</span>
    <span className="min-w-0 leading-none">
      <span className="flex items-center gap-1.5 text-[14px] font-extrabold tracking-tight text-ink-900 max-sm:text-[13px]">{name}{demo && <span className="rounded bg-amber-100 px-1 py-[2px] text-[8.5px] font-extrabold tracking-wide text-amber-700">DEMO</span>}</span>
      <span className="mt-1 block text-[11.5px] font-semibold tabular-nums text-ink-500 max-sm:hidden">{stats}</span>
      {/* uno abajo del otro (pedido del usuario): rótulo a la izquierda, porcentaje a la derecha */}
      {pcts && (pcts === 'nodata'
        ? <span className="mt-1.5 block border-t border-ink-100 pt-1.5 text-[10.5px] font-semibold text-ink-400 max-sm:hidden">Sin datos de ventas</span>
        : <span className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-ink-100 pt-1.5 text-[11px] font-semibold text-ink-400 max-sm:hidden">
          {PCT_ROWS.map(([k, label, color]) => <span key={k} className="contents"><span className="flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />{label}</span><b className="text-right tabular-nums" style={{ color }}>{pctTxt(pcts[k])}</b></span>)}
        </span>)}
    </span>
    {onClick && <ChevronRight size={16} strokeWidth={2.4} className="wt-tag-go ml-0.5 shrink-0 text-ink-300" />}
  </>;
  const card = useRef<HTMLElement>(null), tail = useRef<HTMLSpanElement>(null), dot = useRef<HTMLSpanElement>(null);
  // entrada: fundido + sube 6 px (tarjeta y colita juntas), el punto de anclaje aparece después
  useEffect(() => {
    const c = card.current, t = tail.current, d = dot.current; if (!c || !t || !d || reduced()) return;
    const from = { y: 6, autoAlpha: 0, duration: 0.5, ease: 'power3.out', force3D: false, modifiers: { y: PX }, clearProps: 'opacity,visibility,transform' };
    const tl = gsap.timeline({ delay: 0.05 + Math.random() * 0.1 });
    tl.from(c, from).from(t, from, 0.04).from(d, { autoAlpha: 0, duration: 0.4, ease: 'power2.out', clearProps: 'opacity,visibility' }, 0.2);
    return () => { tl.kill(); };
  }, []);
  const cls = 'wt-tag-card flex items-center gap-2.5 whitespace-nowrap rounded-xl bg-white py-1.5 pl-1.5 pr-2.5 text-left ring-1 ring-ink-200/80 max-sm:gap-2 max-sm:pr-2';
  return <span className={`wt-tag flex flex-col items-center ${onClick ? 'wt-tag-on' : ''}`}>
    {onClick
      ? <button ref={card as React.RefObject<HTMLButtonElement>} onClick={onClick} aria-label={title ?? name} className={cls}>{body}</button>
      : <span ref={card as React.RefObject<HTMLSpanElement>} aria-label={title} className={`${cls} pointer-events-none`}>{body}</span>}
    <span ref={tail} className="-mt-[6px] h-2.5 w-2.5 rotate-45 rounded-[2px] bg-white ring-1 ring-ink-200/80 [clip-path:polygon(100%_0,100%_100%,0_100%)]" />
    <span ref={dot} aria-hidden className="mt-1 h-1.5 w-1.5 rounded-full bg-brand-600 ring-2 ring-white" />
  </span>;
}
