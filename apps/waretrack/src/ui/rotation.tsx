/* Rotación en la interfaz. Colores (11 dic 2026): verde alta, azul normal, ámbar baja (sobrestock), gris sin ventas;
 * siempre con su texto. Quiebre es un estado: rojo, con ícono y texto. */
import { AlertTriangle } from 'lucide-react';
import { ROT_HINT, ROT_LABEL, type Rot } from '../data/rotation';
import { n0 } from './kit';

/* 11 dic 2026 (pedido: colores más pro y minimalistas): verde rota rápido, azul normal, ámbar sobrestock, gris sin ventas.
 * Validada con el script de dataviz (CVD ΔE ≥ 17 entre vecinos); siempre va con su texto, nunca el color solo. */
export const ROT_COLOR: Record<Rot, string> = { ALTA: '#0F9F6E', NORMAL: '#2F7CC4', BAJA: '#D98A0B', 'SIN VENTAS': '#B4C0CC', QUIEBRE: '#DC2626', 'SIN STOCK': '#E2E8F0' };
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
  if (rot === 'QUIEBRE') return <span title={ROT_HINT[rot]} className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-semibold text-red-600"><AlertTriangle size={12} />Sin stock</span>;
  // minimalista: punto de color + texto en tinta, sin caja (11 dic 2026)
  return <span title={ROT_HINT[rot]} className={`inline-flex items-center gap-2 whitespace-nowrap text-[12px] font-semibold ${ringed(rot) ? 'text-ink-400' : 'text-ink-700'}`}>
    <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: ROT_COLOR[rot] }} />{ROT_LABEL[rot]}</span>;
}
