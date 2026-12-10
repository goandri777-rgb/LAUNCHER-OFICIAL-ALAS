import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { gsap, reduced } from '../ui/motion';
import { ChevronRight } from 'lucide-react';

/** Imán del hover en píxeles enteros y sin capa 3D: el texto del cartel no se desenfoca mientras sigue al cursor. */
const PX = gsap.utils.unitize((n: number) => Math.round(n));
const SHARP = { force3D: false, modifiers: { x: gsap.utils.unitize((n: number) => Math.round(n)), y: gsap.utils.unitize((n: number) => Math.round(n)) } };

/** Cartel flotante de un almacén sobre el mapa 3D (depósitos y fábrica, mismo diseño): tarjeta blanca con ícono,
 *  rótulo, nombre y una línea de datos con puntos de color (no pastillas chillonas). La colita apunta al edificio.
 *  Si es clicable, al pasar el mouse se eleva apenas y acompaña al cursor unos píxeles (efecto imán, GSAP) y la
 *  flecha avanza. Sin el aviso nativo del navegador (title): el nombre va en aria-label para lectores de pantalla.
 *  Animación (pedido del usuario, 10 dic 2026): entra cayendo con rebote, la colita después y un punto de anclaje
 *  que "aterriza" sobre el edificio. Hover: el ícono se pinta de azul, la flecha late y el punto hace ping. Todo con
 *  desplazamientos de píxel entero (nunca escala sobre el texto: se vería borroso). */
export function MapTag({ icon, over, name, stats, onClick, title, demo }: {
  icon: ReactNode; over: string; name: string; stats: ReactNode; onClick?: () => void; title?: string; demo?: boolean;
}) {
  const body = <>
    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl wt-icon text-brand-600`}>{icon}</span>
    <span className="min-w-0">
      <span className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-ink-400">{over}{demo && <span className="rounded bg-amber-100 px-1 py-px text-[8.5px] tracking-wide text-amber-700">DEMO</span>}</span>
      <span className="block text-[15px] font-extrabold leading-tight text-ink-900">{name}</span>
      <span className="mt-0.5 flex items-center gap-2.5 text-[11px] font-semibold text-ink-500">{stats}</span>
    </span>
    {onClick && <span className="wt-tag-go relative ml-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand-600 text-white shadow-sm transition-transform duration-300 group-hover:translate-x-0.5"><ChevronRight size={15} strokeWidth={2.6} /></span>}
  </>;
  const box = useRef<HTMLSpanElement>(null); const to = useRef<{ x: (v: number) => void; y: (v: number) => void } | null>(null);
  const card = useRef<HTMLElement>(null), tail = useRef<HTMLSpanElement>(null), dot = useRef<HTMLSpanElement>(null);
  // entrada: la tarjeta cae con rebote (píxel entero), después la colita y el punto de anclaje aterriza con un resorte
  useEffect(() => {
    const c = card.current, t = tail.current, d = dot.current; if (!c || !t || !d || reduced()) return;
    const tl = gsap.timeline({ delay: Math.random() * 0.12 });
    tl.from(c, { y: -16, autoAlpha: 0, duration: 0.6, ease: 'back.out(2.4)', force3D: false, modifiers: { y: PX }, clearProps: 'opacity,visibility,transform' })
      .from(t, { y: -5, autoAlpha: 0, duration: 0.3, ease: 'power2.out', force3D: false, modifiers: { y: PX }, clearProps: 'opacity,visibility,transform' }, 0.16)
      .from(d, { scale: 0, autoAlpha: 0, duration: 0.7, ease: 'elastic.out(1.1, 0.45)', clearProps: 'opacity,visibility,transform' }, 0.26);
    return () => { tl.kill(); };
  }, []);
  useEffect(() => {
    const el = box.current; if (!el || !onClick || reduced()) return;
    to.current = { x: gsap.quickTo(el, 'x', { duration: 0.55, ease: 'power3.out', ...SHARP }), y: gsap.quickTo(el, 'y', { duration: 0.55, ease: 'power3.out', ...SHARP }) };
    return () => { gsap.killTweensOf(el); to.current = null; };
  }, [onClick]);
  const follow = (e: PointerEvent<HTMLElement>) => {
    const t = to.current; if (!t) return; const r = e.currentTarget.getBoundingClientRect();
    t.x(((e.clientX - r.left) / r.width - 0.5) * 8); t.y(((e.clientY - r.top) / r.height - 0.5) * 4 - 3);
  };
  const rest = () => { to.current?.x(0); to.current?.y(0); };
  const press = () => { const c = card.current; if (c && !reduced()) gsap.fromTo(c, { y: 2 }, { y: 0, duration: 0.35, ease: 'back.out(3)', force3D: false, modifiers: { y: PX }, overwrite: 'auto' }); };
  const cls = 'group flex items-center gap-2.5 whitespace-nowrap rounded-2xl bg-white/95 py-2 pl-2 pr-2.5 text-left shadow-[0_14px_32px_-14px_rgba(15,23,42,.45)] ring-1 ring-ink-200/80';
  return <span ref={box} className={`wt-tag flex flex-col items-center ${onClick ? 'wt-tag-on' : ''}`}>
    {onClick
      ? <button ref={card as React.RefObject<HTMLButtonElement>} onClick={() => { press(); onClick(); }} aria-label={title ?? name} onPointerMove={follow} onPointerLeave={rest} className={`${cls} transition-[box-shadow,--tw-ring-color] duration-300 hover:shadow-[0_24px_44px_-16px_rgba(11,79,138,.5)] hover:ring-2 hover:ring-brand-300`}>{body}</button>
      : <span ref={card as React.RefObject<HTMLSpanElement>} aria-label={title} className={`${cls} pointer-events-none`}>{body}</span>}
    <span ref={tail} className="-mt-[7px] h-3 w-3 rotate-45 rounded-[2px] bg-white ring-1 ring-ink-200/80 [clip-path:polygon(100%_0,100%_100%,0_100%)]" />
    <span ref={dot} aria-hidden className="wt-tag-dot mt-1 h-2 w-2 rounded-full bg-brand-600 text-brand-500 ring-2 ring-white shadow-[0_2px_6px_rgba(11,79,138,.45)]" />
  </span>;
}

/** Dato de la línea del cartel: número y, si corresponde, un punto de color que indica el estado. */
export const TagStat = ({ v, dot }: { v: ReactNode; dot?: string }) => <span className="flex items-center gap-1">{dot && <i className={`h-1.5 w-1.5 rounded-full ${dot}`} />}{v}</span>;
