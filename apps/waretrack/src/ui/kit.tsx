import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Info, X } from 'lucide-react';
import { STATUS_META, type Coverage, type StockStatus, type Rotation } from '../domain/calc';
import type { WarehouseId, Scope } from '../domain/types';
import { CountText, Count, EASE, gsap, reduced, useGSAP, useSlidePill, CLEAR } from './motion';

/* ───────── Formatos ───────── */
const nf = new Intl.NumberFormat('es-PY', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('es-PY', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('es-PY', { maximumFractionDigits: 2 });
export const n0 = (v: number) => nf.format(Math.round(v));
export const n1 = (v: number) => nf1.format(v);
export const n2 = (v: number) => nf2.format(v);
export const gs = (v: number | null | undefined, cur = 'PYG') => (v === null || v === undefined ? 'NO VALORIZADO' : (cur === 'PYG' ? '₲ ' : cur + ' ') + nf.format(Math.round(v)));
/** Monto compacto para tarjetas: ₲ 1.234 M */
export const gsShort = (v: number | null | undefined) => {
  if (v === null || v === undefined) return 'NO VALORIZADO';
  const a = Math.abs(v); if (a >= 1e9) return '₲ ' + nf1.format(v / 1e9) + ' mil M'; if (a >= 1e6) return '₲ ' + nf1.format(v / 1e6) + ' M'; return '₲ ' + nf.format(v);
};
export const cov = (c: Coverage) => (typeof c === 'number' ? (c >= 999 ? '+999 días' : `${nf1.format(c)} días`) : c);
export const rot = (r: Rotation) => (r.financial !== null ? `${nf2.format(r.financial)}×` : r.units !== null ? `${nf2.format(r.units)}× (u.)` : 'SIN DATOS');
export const pct = (v: number | null) => (v === null ? 'SIN DATOS' : nf1.format(v * 100) + ' %');
export const fdate = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
export const fdt = (s: string) => new Date(s).toLocaleString('es-PY', { dateStyle: 'short', timeStyle: 'short' });
export const whName = (w: WarehouseId | Scope | null) => (w === 'CEN' ? 'Central' : w === 'LSB' ? 'Luque-Sanber' : w === 'ALL' ? 'ALAS' : 'Sin depósito');
export const AVG_LABEL = { historico: 'saldos históricos', inicial_final: 'aprox. inicial/final', actual: 'aprox. solo saldo actual' } as const;

/* ───────── Componentes ───────── */
export function Card({ title, sub, right, children, className = '', pad = true }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  const long = typeof sub === 'string' && sub.length > 48;
  return (
    <section data-anim className={`overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-ink-200/70 ${className}`}>
      {(title || right) && <header className="flex items-center justify-between gap-3 px-5 pb-1 pt-4">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="truncate text-caption font-bold uppercase tracking-[.04em] text-brand-700">{title}</h3>
          {sub && (long ? <span title={sub as string} className="cursor-help text-ink-300 transition-colors hover:text-brand-500"><Info size={14} /></span> : <span className="truncate text-meta font-semibold text-ink-400">{sub}</span>)}
        </div>{right}
      </header>}
      <div className={pad ? 'p-5 pt-3' : title || right ? 'pt-2' : ''}>{children}</div>
    </section>
  );
}

export function Kpi({ icon, label, value, sub, tone = 'brand', onClick, warn }: { icon: ReactNode; label: string; value: ReactNode; sub?: ReactNode; tone?: 'brand' | 'orange' | 'green' | 'red' | 'violet' | 'slate'; onClick?: () => void; warn?: string }) {
  const T = { brand: 'wt-icon text-brand-600', orange: 'bg-orange-50 text-orange-600', green: 'bg-emerald-50 text-emerald-600', red: 'bg-red-50 text-red-600', violet: 'bg-violet-50 text-violet-600', slate: 'bg-ink-100 text-ink-500' }[tone];
  const El = onClick ? 'button' : 'div';
  return (
    <El data-anim data-lift={onClick ? '' : undefined} onClick={onClick} className={`flex min-w-0 items-center gap-3 rounded-2xl bg-white/95 p-3.5 text-left shadow-card ring-1 ring-ink-200/70 ${onClick ? 'transition-colors hover:ring-brand-200' : ''}`}>
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${T}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-caption font-bold uppercase tracking-[.04em] text-ink-400">{label}</span>
        <span className="block truncate text-[24px] font-light leading-tight tabular-nums tracking-tight text-brand-800">{typeof value === 'string' ? <CountText text={value} /> : typeof value === 'number' ? <Count v={value} fmt={n0} /> : value}</span>
        {sub && <span className="block truncate text-caption text-ink-400">{sub}</span>}
        {warn && <span className="block truncate text-caption font-semibold text-amber-600">{warn}</span>}
      </span>
    </El>
  );
}

const CHIP = 'inline-flex h-[23px] items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-caption font-bold ring-1 ring-inset shadow-[0_1px_2px_rgba(19,36,55,.05)] transition-colors duration-300';
export function StatusBadge({ s }: { s: StockStatus }) {
  const m = STATUS_META[s];
  return <span className={CHIP} style={{ background: m.soft, color: m.text, ['--tw-ring-color' as string]: m.color + '38' }}><i className="wt-dot h-1.5 w-1.5 rounded-full" style={{ background: m.color, color: m.color }} />{m.label}</span>;
}
const TONE = { slate: 'bg-ink-100 text-ink-600 ring-ink-200', brand: 'bg-brand-50 text-brand-700 ring-brand-200/70', green: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70', amber: 'bg-amber-50 text-amber-700 ring-amber-200/70', red: 'bg-red-50 text-red-700 ring-red-200/70', violet: 'bg-violet-50 text-violet-700 ring-violet-200/70' } as const;
const DOT = { slate: 'bg-ink-400 text-ink-400', brand: 'bg-brand-500 text-brand-500', green: 'bg-emerald-500 text-emerald-500', amber: 'bg-amber-500 text-amber-500', red: 'bg-red-500 text-red-500', violet: 'bg-violet-500 text-violet-500' } as const;
/** live = operación en curso: punto con pulso suave. */
export function Pill({ children, tone = 'slate', dot, live }: { children: ReactNode; tone?: keyof typeof TONE; dot?: boolean; live?: boolean }) {
  return <span className={`${CHIP} ${TONE[tone]}`}>{(dot || live) && <i className={`wt-dot h-1.5 w-1.5 shrink-0 rounded-full ${DOT[tone]} ${live ? 'wt-live' : ''}`} />}{children}</span>;
}
/** Código de producto / documento como chip. */
export const Code = ({ c }: { c: ReactNode }) => <span className="inline-flex shrink-0 rounded-md bg-brand-50 px-1.5 py-px font-mono text-caption font-bold text-brand-700 ring-1 ring-inset ring-brand-100">{c}</span>;
/** Producto en una línea: código + descripción (la descripción completa queda en el tooltip). */
export const Prod = ({ code, name, w = 'max-w-[260px]' }: { code: string; name: string; w?: string }) => <span className="flex min-w-0 items-center gap-2"><Code c={code} /><span className={`truncate font-semibold text-ink-900 ${w}`} title={name}>{name}</span></span>;
/** Valor faltante: chip gris chico en lugar de texto en mayúsculas. */
export const Na = ({ t = 'Sin datos' }: { t?: string }) => <span className="inline-flex h-5 items-center rounded-full bg-ink-100 px-2 text-caption font-bold text-ink-400">{t}</span>;
export const NoVal = () => <span className="inline-flex h-5 items-center rounded-full bg-amber-50 px-2 text-caption font-bold text-amber-700 ring-1 ring-inset ring-amber-200/70" title="Producto sin costo cargado">No valorizado</span>;
/** Depósito como chip corto. */
export const Wh = ({ w }: { w: WarehouseId | Scope | null }) => <Pill tone={w === 'CEN' ? 'brand' : w === 'LSB' ? 'violet' : 'slate'} dot>{whName(w)}</Pill>;

export function Btn({ children, onClick, kind = 'secondary', disabled, type = 'button', title, small }: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; disabled?: boolean; type?: 'button' | 'submit'; title?: string; small?: boolean }) {
  const K = { primary: 'bg-brand-600 text-white shadow-pill enabled:hover:bg-brand-700 enabled:active:bg-brand-800', secondary: 'bg-white text-ink-700 ring-1 ring-ink-200 enabled:hover:bg-brand-50 enabled:hover:text-brand-700 enabled:hover:ring-brand-200 enabled:active:bg-brand-100', ghost: 'text-ink-700 enabled:hover:bg-brand-50 enabled:hover:text-brand-700 enabled:active:bg-brand-100', danger: 'bg-red-600 text-white enabled:hover:bg-red-700 enabled:active:bg-red-800' }[kind];
  return <button type={type} title={title} disabled={disabled} onClick={onClick} className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition duration-1 disabled:cursor-not-allowed disabled:opacity-45 ${small ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-body'} ${K}`}>{children}</button>;
}

/** Control segmentado: el fondo blanco se desliza hasta la opción elegida (GSAP). */
export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  const ref = useSlidePill(value);
  return (
    <div ref={ref as React.RefObject<HTMLDivElement>} data-anim className="relative inline-flex rounded-xl p-1 bg-white ring-1 ring-ink-200 shadow-e1">
      <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-lg bg-brand-600 shadow-pill" />
      {options.map(o => <button type="button" key={o.id} data-active={value === o.id} onClick={() => onChange(o.id)} className={`relative whitespace-nowrap rounded-lg px-3.5 py-2 text-body font-bold transition-colors duration-300 ${value === o.id ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}>{o.label}</button>)}
    </div>
  );
}

export function Modal({ title, sub, onClose, children, wide, footer }: { title: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  const back = useRef<HTMLDivElement>(null); const box = useRef<HTMLDivElement>(null); const titleId = useId();
  // el foco entra al diálogo (salvo que un campo ya lo haya tomado) y al cerrar vuelve a donde estaba
  useEffect(() => { const antes = document.activeElement as HTMLElement | null; if (!box.current?.contains(antes)) box.current?.focus({ preventScroll: true });
    return () => { if (antes?.isConnected) antes.focus({ preventScroll: true }); }; }, []);
  useGSAP(() => { // entrada: fondo que se oscurece y diálogo que sube con un leve rebote
    if (reduced() || !back.current) return;
    gsap.timeline().from(back.current, { autoAlpha: 0, duration: 0.22, ease: 'none', clearProps: CLEAR })
      .from(back.current.firstElementChild, { autoAlpha: 0, y: 22, scale: 0.97, duration: 0.42, ease: EASE.pop, clearProps: CLEAR }, 0.04);
  }, { scope: back });
  return (
    <div ref={back} className="fixed inset-0 z-50 grid place-items-center bg-ink-900/45 p-4" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-e3 outline-none ${wide ? 'max-w-5xl' : 'max-w-xl'}`}>
        <header className="flex items-start justify-between gap-4 border-b border-ink-200 px-6 py-4"><div><h2 id={titleId} className="text-lg font-bold text-ink-900">{title}</h2>{sub && <p className="text-xs text-ink-500">{sub}</p>}</div><button onClick={onClose} className="rounded-lg p-1.5 text-ink-500 transition-colors duration-1 hover:bg-brand-50 hover:text-brand-700" aria-label="Cerrar"><X size={18} /></button></header>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-ink-200 bg-ink-50 px-6 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block"><span className="mb-1 block text-xs font-semibold text-ink-700">{label}</span>{children}{hint && <span className="mt-1 block text-caption text-ink-400">{hint}</span>}</label>;
}
export const inputCls = 'w-full rounded-xl border-0 bg-ink-50 px-3 py-2 text-body text-ink-900 ring-1 ring-ink-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-400';

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div data-anim className="grid place-items-center rounded-2xl border border-dashed border-ink-200 bg-ink-50/60 px-6 py-10 text-center"><div className="text-sm font-bold text-ink-700">{title}</div>{children && <div className="mt-1 max-w-md text-xs text-ink-500">{children}</div>}</div>;
}

export function Table({ head, children, r = [] }: { head: ReactNode[]; children: ReactNode; dense?: boolean; r?: number[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-left text-body">
        <thead><tr>{head.map((h, i) => <th key={i} className={`sticky top-0 z-[1] whitespace-nowrap bg-brand-50 px-3 py-2.5 text-caption font-bold uppercase tracking-[.04em] text-brand-700 first:pl-5 last:pr-5 ${r.includes(i) ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody className="[&>tr:nth-child(even)]:bg-brand-50/40 [&>tr:hover]:bg-brand-50 [&>tr>td:first-child]:pl-5 [&>tr>td:last-child]:pr-5 [&>tr>td]:border-b [&>tr>td]:border-ink-100 [&>tr]:transition-colors">{children}</tbody>
      </table>
    </div>
  );
}
export const td = 'px-3 py-2 align-middle';
export const tdr = 'px-3 py-2 text-right align-middle font-semibold tabular-nums whitespace-nowrap text-ink-900';
