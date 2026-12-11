/* Rotación en la interfaz (10 dic 2026). Escala de un solo tono del azul ALAS (#0D5B83): la rotación es ordinal, de
 * cobertura corta (oscuro) a larga (claro); "Sin ventas" en gris neutro con borde fino para que se vea sobre blanco.
 * Paleta validada (vecinos distinguibles: ΔE ≥ 15 normal, ≥ 12 daltonismo). Quiebre es un estado: rojo, con ícono y texto. */
import { AlertTriangle } from 'lucide-react';
import { ROT_HINT, ROT_LABEL, type Rot } from '../data/rotation';
import { n0 } from './kit';

export const ROT_COLOR: Record<Rot, string> = { ALTA: '#083B55', NORMAL: '#1F78A6', BAJA: '#7DB8D6', 'SIN VENTAS': '#D5DDE6', QUIEBRE: '#DC2626', 'SIN STOCK': '#E2E8F0' };
/** Lo que entra en la barra: materiales con stock (quiebre y sin stock no tienen stock que repartir). */
export const BAR_ROTS: Rot[] = ['ALTA', 'NORMAL', 'BAJA', 'SIN VENTAS'];
const ringed = (k: Rot) => k === 'SIN VENTAS' || k === 'SIN STOCK';

/** Barra segmentada fina (8 px, extremos redondeados, 2 px de aire entre partes) + leyenda con cantidades. */
export function RotBar({ by, className = '', legend = true }: { by: Record<Rot, number>; className?: string; /** sin leyenda: la muestra RotLegend una sola vez */ legend?: boolean }) {
  const parts = BAR_ROTS.map(k => ({ k, v: by[k] ?? 0 })); const total = parts.reduce((a, p) => a + p.v, 0);
  if (!total) return null;
  const pct = (v: number) => (v / total) * 100;
  return <div className={className}>
    <div className="flex h-2 w-full gap-[2px]" role="img" aria-label={parts.map(p => `${ROT_LABEL[p.k]} ${n0(p.v)}`).join(', ')}>
      {parts.filter(p => p.v > 0).map(p => <span key={p.k} title={`${ROT_LABEL[p.k]}: ${n0(p.v)} materiales (${pct(p.v).toFixed(0)} %) · ${ROT_HINT[p.k]}`}
        className={`h-full min-w-[3px] rounded-full ${ringed(p.k) ? 'ring-1 ring-inset ring-ink-300/70' : ''}`} style={{ width: `${pct(p.v)}%`, background: ROT_COLOR[p.k] }} />)}
    </div>
    {legend && <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
      {parts.map(p => <span key={p.k} title={ROT_HINT[p.k]} className="flex items-center gap-1.5 text-[11.5px] text-ink-500">
        <span className={`h-2 w-2 shrink-0 rounded-full ${ringed(p.k) ? 'ring-1 ring-inset ring-ink-300' : ''}`} style={{ background: ROT_COLOR[p.k] }} />
        <span className="min-w-0 flex-1 truncate">{ROT_LABEL[p.k]}</span><b className="tabular-nums text-ink-800">{n0(p.v)}</b></span>)}
    </div>}
  </div>;
}

/** Leyenda única de la barra de rotación (para varias barras sin leyenda propia). */
export function RotLegend({ className = '' }: { className?: string }) {
  return <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-500 ${className}`}>
    {BAR_ROTS.map(k => <span key={k} title={ROT_HINT[k]} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${ringed(k) ? 'ring-1 ring-inset ring-ink-300' : ''}`} style={{ background: ROT_COLOR[k] }} />{ROT_LABEL[k]}</span>)}
  </div>;
}

/** Chip de rotación para tablas: punto de color + texto (el color nunca va solo). */
export function RotChip({ rot }: { rot: Rot | undefined }) {
  if (!rot) return <span className="text-ink-300">—</span>;
  if (rot === 'QUIEBRE') return <span title={ROT_HINT[rot]} className="inline-flex items-center gap-1 rounded-full bg-red-50 py-[3px] pl-2 pr-2.5 text-[11px] font-bold text-red-700 ring-1 ring-red-200"><AlertTriangle size={11} />Agotado</span>;
  // píldora con un tinte suave del color de la rotación (11 dic 2026, "chips pro"); el texto queda en tinta, el color en el punto
  const muted = ringed(rot);
  return <span title={ROT_HINT[rot]} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full py-[3px] pl-2 pr-2.5 text-[11.5px] font-semibold ring-1 ring-inset ${muted ? 'bg-ink-50 text-ink-500 ring-ink-200' : 'text-brand-800'}`}
    style={muted ? undefined : { background: ROT_COLOR[rot] + '14', boxShadow: `inset 0 0 0 1px ${ROT_COLOR[rot]}33` }}>
    <span className={`h-2 w-2 rounded-full ${muted ? 'ring-1 ring-inset ring-ink-300' : ''}`} style={{ background: ROT_COLOR[rot] }} />{ROT_LABEL[rot]}</span>;
}
