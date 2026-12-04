import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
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
  return (
    <section data-anim className={`rounded-2xl bg-white shadow-card ring-1 ring-ink-200/70 ${className}`}>
      {(title || right) && <header className="flex items-start justify-between gap-3 px-5 pt-4"><div><h3 className="text-[15px] font-bold text-ink-900">{title}</h3>{sub && <p className="mt-0.5 text-xs text-ink-500">{sub}</p>}</div>{right}</header>}
      <div className={pad ? 'p-5 pt-3' : ''}>{children}</div>
    </section>
  );
}

export function Kpi({ icon, label, value, sub, tone = 'brand', onClick, warn }: { icon: ReactNode; label: string; value: ReactNode; sub?: ReactNode; tone?: 'brand' | 'orange' | 'green' | 'red' | 'violet' | 'slate'; onClick?: () => void; warn?: string }) {
  const T = { brand: 'bg-brand-50 text-brand-600', orange: 'bg-orange-50 text-orange-600', green: 'bg-emerald-50 text-emerald-600', red: 'bg-red-50 text-red-600', violet: 'bg-violet-50 text-violet-600', slate: 'bg-ink-100 text-ink-500' }[tone];
  const El = onClick ? 'button' : 'div';
  return (
    <El data-anim onClick={onClick} className={`flex min-w-0 items-center gap-3 rounded-2xl bg-white/95 p-3.5 text-left shadow-card ring-1 ring-ink-200/70 backdrop-blur ${onClick ? 'transition hover:-translate-y-0.5 hover:ring-brand-200' : ''}`}>
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${T}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-[11.5px] font-semibold text-ink-500">{label}</span>
        <span className="block truncate text-[20px] font-extrabold leading-tight tracking-tight text-ink-900">{typeof value === 'string' ? <CountText text={value} /> : typeof value === 'number' ? <Count v={value} fmt={n0} /> : value}</span>
        {sub && <span className="block truncate text-[11px] text-ink-400">{sub}</span>}
        {warn && <span className="block truncate text-[11px] font-semibold text-amber-600">{warn}</span>}
      </span>
    </El>
  );
}

export function StatusBadge({ s }: { s: StockStatus }) {
  const m = STATUS_META[s];
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold" style={{ background: m.soft, color: m.text }}><i className="h-2 w-2 rounded-full" style={{ background: m.color }} />{m.label}</span>;
}
export function Pill({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'brand' | 'green' | 'amber' | 'red' | 'violet' }) {
  const T = { slate: 'bg-ink-100 text-ink-700', brand: 'bg-brand-50 text-brand-700', green: 'bg-emerald-50 text-emerald-700', amber: 'bg-amber-50 text-amber-700', red: 'bg-red-50 text-red-700', violet: 'bg-violet-50 text-violet-700' }[tone];
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${T}`}>{children}</span>;
}

export function Btn({ children, onClick, kind = 'secondary', disabled, type = 'button', title, small }: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; disabled?: boolean; type?: 'button' | 'submit'; title?: string; small?: boolean }) {
  const K = { primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm', secondary: 'bg-white text-ink-700 ring-1 ring-ink-200 hover:bg-ink-50', ghost: 'text-ink-700 hover:bg-ink-100', danger: 'bg-red-600 text-white hover:bg-red-700' }[kind];
  return <button type={type} title={title} disabled={disabled} onClick={onClick} className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${small ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-[13px]'} ${K}`}>{children}</button>;
}

/** Control segmentado: el fondo blanco se desliza hasta la opción elegida (GSAP). */
export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  const ref = useSlidePill(value);
  return (
    <div ref={ref as React.RefObject<HTMLDivElement>} className="relative inline-flex rounded-xl bg-ink-100 p-1">
      <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-lg bg-white shadow-sm" />
      {options.map(o => <button key={o.id} data-active={value === o.id} onClick={() => onChange(o.id)} className={`relative whitespace-nowrap rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${value === o.id ? 'text-brand-700' : 'text-ink-500 hover:text-ink-700'}`}>{o.label}</button>)}
    </div>
  );
}

export function Modal({ title, sub, onClose, children, wide, footer }: { title: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  const back = useRef<HTMLDivElement>(null);
  useGSAP(() => { // entrada: fondo que se oscurece y diálogo que sube con un leve rebote
    if (reduced() || !back.current) return;
    gsap.timeline().from(back.current, { autoAlpha: 0, duration: 0.22, ease: 'none', clearProps: CLEAR })
      .from(back.current.firstElementChild, { autoAlpha: 0, y: 22, scale: 0.97, duration: 0.42, ease: EASE.pop, clearProps: CLEAR }, 0.04);
  }, { scope: back });
  return (
    <div ref={back} className="fixed inset-0 z-50 grid place-items-center bg-ink-900/40 p-4 backdrop-blur-sm" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ${wide ? 'max-w-5xl' : 'max-w-xl'}`}>
        <header className="flex items-start justify-between gap-4 border-b border-ink-200 px-6 py-4"><div><h2 className="text-lg font-bold text-ink-900">{title}</h2>{sub && <p className="text-xs text-ink-500">{sub}</p>}</div><button onClick={onClose} className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100" aria-label="Cerrar"><X size={18} /></button></header>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-ink-200 bg-ink-50 px-6 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block"><span className="mb-1 block text-xs font-semibold text-ink-700">{label}</span>{children}{hint && <span className="mt-1 block text-[11px] text-ink-400">{hint}</span>}</label>;
}
export const inputCls = 'w-full rounded-xl border-0 bg-ink-50 px-3 py-2 text-[13px] text-ink-900 ring-1 ring-ink-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-400';

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div data-anim className="grid place-items-center rounded-2xl border border-dashed border-ink-200 bg-ink-50/60 px-6 py-10 text-center"><div className="text-sm font-bold text-ink-700">{title}</div>{children && <div className="mt-1 max-w-md text-xs text-ink-500">{children}</div>}</div>;
}

export function Table({ head, children, dense }: { head: ReactNode[]; children: ReactNode; dense?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className={`w-full text-left ${dense ? 'text-[12px]' : 'text-[13px]'}`}>
        <thead><tr className="border-b border-ink-200 text-[11px] uppercase tracking-wide text-ink-500">{head.map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2.5 font-bold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-ink-100">{children}</tbody>
      </table>
    </div>
  );
}
export const td = 'px-3 py-2.5 align-middle';
export const tdr = 'px-3 py-2.5 text-right align-middle tabular-nums whitespace-nowrap';
