/** Selector propio para los filtros (pedido del usuario, 10 dic 2026: "filtros pro, buen diseño, con animación"): reemplaza
 *  al <select> nativo. Botón con el valor elegido, lista que entra con GSAP (Pop), opción elegida con tilde, cantidades a la
 *  derecha y búsqueda cuando la lista es larga. Teclado: ↑ ↓ para moverse, Enter para elegir, Esc para cerrar. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { normalize } from '../data/erpStock';
import { Pop } from './motion';
import { n0 } from './kit';

export interface SelectOpt { id: string; label: string; /** texto chico a la derecha del rótulo (ej. el centro) */ sub?: string; n?: number }

export function Select({ value, options, onChange, label, placeholder, className = '', width = 'w-[170px]', menuWidth = 'w-[260px]', align = 'left', tone = 'light' }: {
  value: string; options: SelectOpt[]; onChange: (v: string) => void; label: string;
  /** texto del botón cuando el valor es la primera opción ("todos") */ placeholder?: string;
  className?: string; width?: string; menuWidth?: string; align?: 'left' | 'right'; tone?: 'light' | 'field';
}) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [hi, setHi] = useState(0);
  const root = useRef<HTMLDivElement>(null); const list = useRef<HTMLDivElement>(null);
  const cur = options.find(o => o.id === value) ?? options[0];
  const isAll = cur?.id === options[0]?.id;
  const searchable = options.length > 10;
  const shown = useMemo(() => { const t = normalize(q); return t ? options.filter(o => normalize(`${o.label} ${o.sub ?? ''}`).includes(t)) : options; }, [options, q]);

  useEffect(() => { if (!open) return;
    const h = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false); };
    addEventListener('mousedown', h); return () => removeEventListener('mousedown', h); }, [open]);
  useEffect(() => { if (open) { setQ(''); setHi(Math.max(0, options.findIndex(o => o.id === value))); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: 'nearest' }); }, [hi, open]);

  const pick = (o: SelectOpt | undefined) => { if (!o) return; onChange(o.id); setOpen(false); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { if (open) { e.stopPropagation(); setOpen(false); } return; }
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setOpen(true); return; }
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi(i => Math.min(shown.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(i => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(shown[hi]); }
  };
  const btn = tone === 'field'
    ? 'h-10 rounded-xl bg-white px-3 ring-1 ring-ink-200 hover:ring-brand-300'
    : 'h-9 rounded-[12px] px-3 bg-white ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)] hover:ring-brand-300';

  return <div ref={root} className={`relative shrink-0 ${className}`} onKeyDown={onKey}>
    <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={label} onClick={() => setOpen(o => !o)}
      className={`${btn} ${width} flex items-center gap-2 text-left text-[12.5px] font-semibold transition duration-200 active:scale-[.98] ${open ? '!ring-2 !ring-brand-400' : ''} ${isAll ? 'text-brand-700/80' : 'text-brand-800'}`}>
      <span className="min-w-0 flex-1 truncate">{isAll && placeholder ? placeholder : cur?.label}{!isAll && cur?.sub && <span className="ml-1 font-semibold text-ink-400">{cur.sub}</span>}</span>
      {!isAll && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />}
      <ChevronDown size={15} className={`shrink-0 text-brand-500 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <Pop origin={align === 'right' ? 'top right' : 'top left'} items={false}
      className={`absolute top-[calc(100%+6px)] z-50 ${align === 'right' ? 'right-0' : 'left-0'} ${menuWidth} overflow-hidden rounded-2xl bg-white p-1.5 shadow-[0_24px_50px_-20px_rgba(6,47,68,.45)] ring-1 ring-ink-200`}>
      {searchable && <label className="mb-1 flex h-9 items-center gap-2 rounded-xl bg-brand-50/70 px-2.5 ring-1 ring-brand-100 focus-within:ring-2 focus-within:ring-brand-400">
        <Search size={14} className="text-brand-500" />
        <input autoFocus value={q} onChange={e => { setQ(e.target.value); setHi(0); }} placeholder="Buscar…" className="w-full bg-transparent text-[12.5px] text-ink-900 outline-none placeholder:text-ink-400" />
      </label>}
      <div ref={list} role="listbox" aria-label={label} className="max-h-[300px] overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        {shown.map((o, i) => { const on = o.id === value;
          return <button key={o.id} type="button" role="option" aria-selected={on} data-i={i} onMouseEnter={() => setHi(i)} onClick={() => pick(o)}
            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors duration-150 ${i === hi ? 'bg-brand-50' : ''} ${on ? 'font-bold text-brand-800' : 'font-semibold text-ink-700'}`}>
            <span className="grid w-4 shrink-0 place-items-center">{on && <Check size={14} className="text-brand-600" />}</span>
            <span className="min-w-0 flex-1 truncate">{o.label}{o.sub && <span className="ml-1.5 font-medium text-ink-400">{o.sub}</span>}</span>
            {o.n !== undefined && <span className={`shrink-0 rounded-md px-1.5 py-px text-[11px] font-bold tabular-nums ${on ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-500'}`}>{n0(o.n)}</span>}
          </button>; })}
        {!shown.length && <div className="px-3 py-4 text-center text-[12px] text-ink-400">Sin resultados</div>}
      </div>
    </Pop>}
  </div>;
}
