/* Piezas de interfaz de Ajustes. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useSlidePill } from '../ui/motion';
import { stage } from '../scene/stage';
import { bootFinished } from '../ui/boot';
import { clamp } from './planOps';

export const PANEL = 'pointer-events-auto rounded-2xl bg-white shadow-card ring-1 ring-ink-200';
export const Label = ({ children }: { children: ReactNode }) => <div className="mb-1.5 text-[11.5px] font-semibold text-ink-600">{children}</div>;
export function Group({ label, children }: { label: string; children: ReactNode }) { return <div role="group" aria-label={label}><Label>{label}</Label>{children}</div>; }

/** Número con − y +. Lo escrito se aplica al salir del campo o con Enter; las flechas suman o restan un paso. */
export function Num({ label, value, min, max, step = 1, unit, disabled, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; disabled?: boolean; onChange: (v: number) => void }) {
  const [txt, setTxt] = useState<string | null>(null); const v = Math.round(value * 10) / 10;
  const put = (n: number) => { const k = clamp(n, min, max); if (k !== value) onChange(k); };
  const commit = () => { if (txt === null) return; const n = parseFloat(txt.replace(',', '.')); setTxt(null); if (Number.isFinite(n)) put(n); };
  const btn = (d: number, icon: ReactNode, t: string) => <button type="button" disabled={disabled || (d < 0 ? value <= min : value >= max)} aria-label={`${t} ${label.toLowerCase()}`} onClick={() => put(Math.round((value + d * step) * 10) / 10)} className="grid w-8 shrink-0 place-items-center text-ink-500 transition-colors hover:bg-brand-50 hover:text-brand-700 disabled:opacity-30">{icon}</button>;
  return <label className="block"><Label>{label}</Label>
    <span className="flex h-9 overflow-hidden rounded-xl bg-ink-50 ring-1 ring-ink-200 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-400">
      {btn(-1, <Minus size={14} />, 'Restar a')}
      <input inputMode="decimal" disabled={disabled} value={txt ?? String(v)} onChange={e => setTxt(e.target.value)} onBlur={commit} aria-label={label}
        onKeyDown={e => { if (e.key === 'Enter') { commit(); e.currentTarget.blur(); } else if (e.key === 'Escape') { setTxt(null); e.currentTarget.blur(); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setTxt(null); put(value + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1)); } }}
        className="w-full min-w-0 border-0 bg-transparent text-center text-[13px] font-semibold tabular-nums text-ink-900 focus:outline-none" />
      {unit && <span className="self-center pr-1 text-[11px] text-ink-400">{unit}</span>}
      {btn(1, <Plus size={14} />, 'Sumar a')}
    </span></label>;
}
/** Elección entre pocas opciones, a todo el ancho. */
export function Pick<T extends string>({ label, value, options, onChange, disabled, fit }: { label?: string; /** cada opción ocupa según su texto (nombres de largo muy distinto) */ fit?: boolean; value: T; options: { id: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  const ref = useSlidePill(value); const el = <div ref={ref as React.RefObject<HTMLDivElement>} className={`relative flex rounded-xl bg-ink-50 p-0.5 ring-1 ring-ink-200 ${disabled ? 'opacity-60' : ''}`}>
    <span data-pill className="pointer-events-none invisible absolute left-0 top-0 rounded-[10px] bg-brand-600" />
    {options.map(o => <button key={o.id} type="button" disabled={disabled} data-active={value === o.id} aria-pressed={value === o.id} title={o.title} onClick={() => value !== o.id && onChange(o.id)} className={`relative flex min-w-0 ${fit ? 'flex-auto' : 'flex-1'} items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-2 py-1.5 text-[12px] font-bold transition-colors duration-200 ${value === o.id ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}>{o.label}</button>)}
  </div>;
  return label ? <Group label={label}>{el}</Group> : el;
}
/** Deslizador con su valor a la vista. */
export function Slide({ label, value, min, max, step = 1, show, onChange }: { label: string; value: number; min: number; max: number; step?: number; show: string; onChange: (v: number) => void }) {
  const k = clamp((value - min) / (max - min), 0, 1);
  return <label className="block"><span className="mb-1 flex items-baseline justify-between text-[11.5px] font-semibold text-ink-600"><span>{label}</span><span className="tabular-nums text-ink-900">{show}</span></span>
    <input type="range" min={min} max={max} step={step} value={clamp(value, min, max)} onChange={e => onChange(+e.target.value)} className="wt-range w-full" style={{ '--k': `${k * 100}%` } as React.CSSProperties} /></label>;
}
/** Botón de ícono de la barra de abajo. */
export function Tool({ icon, t, k, onClick, disabled, children }: { icon: ReactNode; t: string; k?: string; onClick: () => void; disabled?: boolean; children?: ReactNode }) {
  return <button type="button" title={t} data-key={k} aria-label={t.split('\n')[0]} disabled={disabled} onClick={onClick} className={`flex h-10 items-center justify-center gap-2 rounded-xl text-[13px] font-bold text-ink-600 [&_svg]:h-[18px] [&_svg]:w-[18px] transition duration-200 hover:bg-brand-50 hover:text-brand-700 active:scale-95 disabled:pointer-events-none disabled:opacity-35 ${children ? 'px-3' : 'w-10'}`}>{icon}{children}</button>;
}
export const Sep = () => <span className="mx-1 h-5 w-px bg-ink-200/80" />;
/** Dos cuadros después (la escena ya tomó el cambio de sección, de alcance o de paneles) y con la pantalla de carga ya cerrada. */
export function useSoon(f: () => void, deps: unknown[]) { const g = useRef(f); g.current = f; useEffect(() => { let id = 0, k = 0; const go = () => { if (++k > 2 && stage.rig && stage.free.w > 0 && bootFinished()) g.current(); else id = requestAnimationFrame(go); }; id = requestAnimationFrame(go); return () => cancelAnimationFrame(id); }, deps); } // eslint-disable-line react-hooks/exhaustive-deps
