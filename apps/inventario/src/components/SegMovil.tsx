import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Pestañas de las vistas de un apartado en el celular: tres botones del mismo
 * ancho en lugar de una lista desplegable. En la PC se sigue usando SegStrip.
 */
export function SegMovil({ label, items, value, onChange }: {
  label: string;
  items: { v: string; label: string; icon: LucideIcon }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div role="tablist" aria-label={label} className="md:hidden flex w-full gap-1 rounded-2xl bg-surface-3 p-1">
      {items.map(({ v, label: texto, icon: Icon }) => {
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={on}
            data-vista={v}
            onClick={() => onChange(v)}
            className={cn(
              'flex h-11 min-w-0 flex-auto items-center justify-center gap-1.5 rounded-xl px-1 text-[13px] font-bold whitespace-nowrap transition-transform active:scale-[0.97]',
              on ? 'bg-brand text-white shadow-sm' : 'text-ink-2',
            )}
          >
            <Icon className="h-4 w-4 shrink-0" strokeWidth={2.2} />
            {texto}
          </button>
        );
      })}
    </div>
  );
}
