import { useEffect, useRef, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Count, gsap, reduced } from '../ui/motion';
import type { CartelTareas, ResumenTareas } from '../data/tareasResumen';

/** Desplazamientos en píxeles enteros y sin capa 3D: el texto del cartel nunca se desenfoca. */
const PX = gsap.utils.unitize((n: number) => Math.round(n));

/** Cartel flotante de un almacén sobre el mapa 3D (depósitos y fábrica). Diseño del 23 dic 2026 (pedido del usuario: "más
 *  bonito" y sin nada que se despliegue): tarjeta blanca con el ícono en un bloque azul ALAS, como el botón activo del menú,
 *  el nombre y la cifra en trazo fino. Con la planilla cargada, una franja fija con los tres porcentajes. El tamaño no
 *  cambia con el mouse: solo se aclara el ícono y la tarjeta sube 2 px. Nunca escala sobre el texto ni desenfoque de fondo. */
const nf = new Intl.NumberFormat('es-PY'); const int = (n: number) => nf.format(Math.round(n));
const pctTxt = (v: number) => `${(v * 100).toLocaleString('es-PY', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
/** porcentajes (pedido del usuario, 12 dic 2026): rotan, sin stock y sobrestock */
export type TagPcts = { rot: number; out: number; exc: number } | 'nodata' | null;
const PCT_ROWS = [['rot', 'Rotan', 'bg-[#2F9BD0]'], ['out', 'Sin stock', 'bg-red-500'], ['exc', 'Sobrestock', 'bg-amber-500']] as const;
/** Tareas de hoy (24 dic 2026, pedido del usuario): mismos colores de estado que el Calendario de tareas
 *  (pages/TareasPanel.tsx EST), en una barra fina partida y tres cifras, en la misma franja clara que los porcentajes. */
const EST_ROWS = [['hechas', 'Hechas', '#10B981'], ['enCurso', 'En curso', '#3B82F6'], ['pendientes', 'Pendientes', '#FBBF24']] as const;
export function resumenTxt(r: ResumenTareas): string {
  const p = [r.hoy ? `${r.hoy} ${r.hoy === 1 ? 'tarea' : 'tareas'} hoy, ${r.hechas} ${r.hechas === 1 ? 'hecha' : 'hechas'}` : 'sin tareas hoy'];
  if (r.atrasadas) p.push(`${r.atrasadas} ${r.atrasadas === 1 ? 'atrasada' : 'atrasadas'}`);
  return p.join(', ');
}
/** Chips de estado del día (28 dic 2026, pedido del usuario: "con chips, no con íconos"). Entran suaves, de a uno. */
const CHIP = {
  red: 'bg-[#FEF2F2] text-[#B42318] ring-[#FBD5D1]',
  green: 'bg-[#ECFDF5] text-[#05704F] ring-[#BCEBD6]',
  neutral: 'bg-white text-ink-600 ring-[#DCE6EE]',
} as const;
const DOT = { red: '#EF4444', green: '#10B981', neutral: '#A8B6C3' } as const;
const ENTRA = 'wt-row-in .5s cubic-bezier(.16,1,.3,1) both';
/** Chip de estado. El texto va en una sola pieza: el número y la palabra separados por la brecha del chip se veían
 *  con doble espacio ("20  atrasadas"). Lo usan el cartel y el panel Almacenes ALAS (28 dic 2026). */
export function Chip({ tone, title, i = 0, children }: { tone: keyof typeof CHIP; title?: string; i?: number; children: ReactNode }) {
  return <span title={title} className={`inline-flex h-[22px] shrink-0 items-center gap-[6px] whitespace-nowrap rounded-full px-[9px] text-[11px] font-semibold leading-none tabular-nums ring-1 ring-inset ${CHIP[tone]}`}
    style={reduced() ? undefined : { animation: ENTRA, animationDelay: `${0.35 + i * 0.07}s` }}>
    <i aria-hidden className="h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: DOT[tone] }} /><span>{children}</span>
  </span>;
}
/** Atrasadas, al día o sin tareas hoy, con los mismos chips en el cartel y en el panel. */
export function chipsDelDia(r: ResumenTareas): ReactNode[] {
  const chips: ReactNode[] = [];
  if (!r.hoy) chips.push(<Chip key="hoy" tone="neutral" i={chips.length}>Sin tareas hoy</Chip>);
  if (r.atrasadas > 0) chips.push(<Chip key="atr" tone="red" i={chips.length} title="Tareas de días anteriores que todavía no se terminaron">
    <Count v={r.atrasadas} fmt={int} />{r.atrasadas === 1 ? ' atrasada' : ' atrasadas'}</Chip>);
  else chips.push(<Chip key="ok" tone="green" i={chips.length} title="No quedó nada pendiente de días anteriores">Al día</Chip>);
  return chips;
}
/** Barra partida y las tres cifras del día (hechas, en curso, pendientes). vacio: también sin tareas hoy (barra gris, ceros). */
export function TaskStats({ r, vacio = false, delay = 0.2 }: { r: ResumenTareas; vacio?: boolean; delay?: number }) {
  const W = r.hoy || 1;
  if (!r.hoy && !vacio) return null;
  return <>
    <span aria-hidden className="flex h-[5px] gap-[2px] overflow-hidden rounded-full bg-[#E1EAF0]">
      {EST_ROWS.map(([k, , c], j) => r[k] > 0 && <i key={k} className="h-full origin-left rounded-full transition-[flex-grow] duration-500 ease-out"
        style={{ flexGrow: r[k] / W, background: c, ...(reduced() ? null : { animation: 'wt-grow .7s cubic-bezier(.16,1,.3,1) both', animationDelay: `${delay + j * 0.08}s` }) }} />)}
    </span>
    <span className="flex justify-between gap-[18px]">
      {EST_ROWS.map(([k, label, c]) => <span key={k} className="flex flex-col gap-[5px]">
        <span className="text-[10px] font-normal text-ink-500">{label}</span>
        <span className="flex items-center gap-[5px] text-[12px] font-medium tabular-nums text-ink-900"><i aria-hidden className="h-[5px] w-[5px] rounded-full" style={{ background: c }} />{int(r[k])}</span>
      </span>)}
    </span>
  </>;
}
function TaskBody({ r }: { r: ResumenTareas }) {
  return <span className="mt-2 flex flex-col gap-2.5 rounded-xl bg-[#F2F7FA] px-[11px] pb-2.5 pt-[10px] leading-none max-sm:hidden">
    <TaskStats r={r} />
    <span className="flex flex-wrap items-center gap-1.5">{chipsDelDia(r)}</span>
  </span>;
}

/** El techo de un almacén está bajo el mouse: su cartel se resalta igual que si lo tocaran a él. */
let hotEl: HTMLElement | null = null;
export function hotTag(id: string | null) {
  const el = id ? document.querySelector<HTMLElement>(`[data-site="${id}"]`) : null; if (el === hotEl) return;
  hotEl?.classList.remove('wt-tag-hot'); hotEl = el; el?.classList.add('wt-tag-hot');
}
export function MapTag({ id, name, icon, value, unit, onClick, action, demo, pcts, locked, tareas }: {
  id: string; name: string; icon: ReactNode; /** cifra principal; null = sin datos */ value: number | null; unit: string;
  /** con el Calendario de tareas, el cartel muestra las tareas del almacén en vez del stock (null/undefined = stock) */
  tareas?: CartelTareas | null;
  onClick?: () => void; /** qué pasa al tocarlo */ action: string; demo?: boolean; pcts?: TagPcts;
  /** el usuario no tiene habilitado este almacén: se ve, con candado, y al tocarlo solo avisa */ locked?: boolean;
}) {
  const tk = tareas && !locked ? tareas : null, tr = tk?.r ?? null; if (tk) demo = tk.demo;
  const big = tk ? <span className="mt-1.5 flex items-baseline gap-1.5 max-sm:hidden">{tr
    ? <><span className="text-[25px] font-light leading-5 tracking-[-.03em] text-brand-800"><Count v={tr.hoy} fmt={int} /></span><span className="text-[11px] font-normal text-ink-500">{tr.hoy === 1 ? 'tarea hoy' : 'tareas hoy'}</span></>
    : <span className="text-[12px] font-normal leading-5 text-ink-500">{tk.error ? 'No se pudieron leer las tareas' : 'Leyendo tareas…'}</span>}</span> : null;
  const body = <>
    <span className="flex items-center gap-[13px] pr-3 max-sm:gap-2 max-sm:pr-2">
      <span aria-hidden className="wt-tag-ico relative grid h-12 w-12 shrink-0 place-items-center rounded-xl text-white max-sm:h-7 max-sm:w-7 max-sm:rounded-lg [&>svg]:h-6 [&>svg]:w-6 max-sm:[&>svg]:h-4 max-sm:[&>svg]:w-4">{icon}
        {locked && <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-white text-ink-600 shadow-[0_2px_6px_rgba(19,36,55,.25)] ring-1 ring-ink-200 [&>svg]:!h-3 [&>svg]:!w-3"><Lock strokeWidth={2.4} /></span>}</span>
      <span className="leading-none">
        <span className="flex items-center gap-[7px] text-[12.5px] font-semibold leading-none text-brand-600">{name}{locked ? <span className="text-[9px] font-semibold uppercase tracking-[.06em] text-ink-500">Sin acceso</span> : demo && <span className="text-[9px] font-semibold uppercase tracking-[.06em] text-amber-700">Demo</span>}</span>
        {big ?? <span className="mt-1.5 flex items-baseline gap-1.5 max-sm:hidden">{value === null ? <span className="text-[12px] font-normal leading-5 text-ink-500">Sin datos de stock</span>
          : <><span className="text-[25px] font-light leading-5 tracking-[-.03em] text-brand-800"><Count v={value} fmt={int} /></span><span className="text-[11px] font-normal text-ink-500">{unit}</span></>}</span>}
      </span>
    </span>
    {tr && <TaskBody r={tr} />}
    {!tk && pcts && <span className="mt-2 flex justify-between gap-[18px] rounded-xl bg-[#F2F7FA] px-[11px] pb-2.5 pt-[9px] leading-none max-sm:hidden">
      {pcts === 'nodata' ? <span className="text-[11px] text-ink-500">Sin datos de ventas</span> : PCT_ROWS.map(([k, label, color]) => <span key={k} className="flex flex-col gap-[5px]">
        <span className="text-[10px] font-normal text-ink-500">{label}</span>
        <span className="flex items-center gap-[5px] text-[12px] font-medium tabular-nums text-ink-900"><i aria-hidden className={`h-[5px] w-[5px] rounded-full ${color}`} />{pctTxt(pcts[k])}</span>
      </span>)}
    </span>}
  </>;
  const card = useRef<HTMLElement>(null), tail = useRef<HTMLSpanElement>(null), dot = useRef<HTMLSpanElement>(null);
  // entrada: fundido + sube 8 px (tarjeta y tallo juntos), el punto de anclaje aparece después
  useEffect(() => {
    const c = card.current, t = tail.current, d = dot.current; if (!c || !t || !d || reduced()) return;
    const from = { y: 8, autoAlpha: 0, duration: 0.55, ease: 'power3.out', force3D: false, modifiers: { y: PX }, clearProps: 'opacity,visibility,transform' };
    const tl = gsap.timeline({ delay: 0.05 + Math.random() * 0.1 });
    tl.from(c, from).from(t, from, 0.04).from(d, { autoAlpha: 0, duration: 0.4, ease: 'power2.out', clearProps: 'opacity,visibility' }, 0.2);
    return () => { tl.kill(); };
  }, []);
  const cls = 'wt-tag-card relative z-[1] block whitespace-nowrap rounded-[18px] bg-white p-2 text-left max-sm:rounded-xl max-sm:p-1';
  return <span data-site={id} className={`wt-tag flex flex-col items-center ${onClick ? 'wt-tag-on' : ''} ${locked ? 'wt-tag-locked' : ''}`}>
    {onClick
      ? <button ref={card as React.RefObject<HTMLButtonElement>} onClick={onClick} aria-label={locked ? `Sin acceso: ${name}` : `${action}: ${name}${tr ? ' · ' + resumenTxt(tr) : ''}`} title={locked ? 'No tenés acceso a este almacén' : undefined} className={`${cls} ${locked ? 'cursor-not-allowed' : ''}`}>{body}</button>
      : <span ref={card as React.RefObject<HTMLSpanElement>} className={`${cls} pointer-events-none`}>{body}</span>}
    <span ref={tail} aria-hidden className="wt-stem w-[1.5px] bg-white" />
    <span ref={dot} aria-hidden className="h-[7px] w-[7px] rounded-full bg-brand-600 shadow-[0_0_0_3px_rgba(255,255,255,.5)]" />
  </span>;
}
