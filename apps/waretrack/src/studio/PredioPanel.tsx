/* Ajustes → Predio 3D: qué se puede agregar (izquierda) y las propiedades de lo elegido y los avisos (derecha). */
import { useMemo } from 'react';
import { AlertTriangle, BrickWall, Building2, CheckCircle2, Disc, Droplet, Factory, Lightbulb, MousePointerClick, RotateCcw, Ruler, Route as RoadIcon, Sprout, Truck, Wand2 } from 'lucide-react';
import type { PlanProp, PlanSide, PropKind, SitePlan, Warehouse } from '../domain/types';
import { useStore } from '../data/store';
import { GATE, gateLX, propFlip, propName } from '../scene/yard';
import { Btn } from '../ui/kit';
import * as ops from './planOps';
import type { Ctx } from './planOps';
import { studio, useStudio, type Placing } from './studio';
import { paletteDrag } from './StudioStage';
import { Num, PANEL, Pick } from './ui';

const ITEMS: { p: Placing; label: string; icon: React.ReactNode }[] = [
  { p: { kind: 'cross' }, label: 'Calle', icon: <RoadIcon size={18} /> }, { p: { kind: 'fabrica' }, label: 'Fábrica', icon: <Factory size={18} /> },
  { p: { kind: 'corporativo' }, label: 'Oficinas', icon: <Building2 size={18} /> }, { p: { kind: 'muralla' }, label: 'Muralla', icon: <BrickWall size={18} /> },
  { p: { kind: 'muralla', finish: 'gris' }, label: 'Muralla gris', icon: <BrickWall size={18} /> }, { p: { kind: 'pasto' }, label: 'Pasto', icon: <Sprout size={18} /> },
  { p: { kind: 'camiones' }, label: 'Camiones', icon: <Truck size={18} /> }, { p: { kind: 'bobinas' }, label: 'Bobinas', icon: <Disc size={18} /> },
  { p: { kind: 'tanque' }, label: 'Tanque', icon: <Droplet size={18} /> }, { p: { kind: 'lamp' }, label: 'Farol', icon: <Lightbulb size={18} /> },
];
const samePlacing = (a: Placing | null, b: Placing) => a?.kind === b.kind && a.finish === b.finish;

export function Palette() {
  const placing = useStudio(s => s.placing);
  return <section data-anim className={`${PANEL} p-3`}>
    <div className="px-1 text-[13px] font-bold text-ink-900">Agregar</div>
    <p className="px-1 pb-2.5 pt-0.5 text-[11.5px] leading-snug text-ink-500">{placing ? 'Hacé clic en el mapa donde lo querés. Esc cancela; con Mayús seguís agregando.' : 'Arrastrá al mapa, o tocá y después hacé clic donde lo querés.'}</p>
    <div className="grid grid-cols-2 gap-1">{ITEMS.map(i => { const on = samePlacing(placing, i.p);
      return <button key={i.label} type="button" aria-pressed={on} onPointerDown={e => { if (e.button !== 0) return; e.preventDefault(); paletteDrag.on = true; paletteDrag.x = e.clientX; paletteDrag.y = e.clientY; studio.place(on ? null : i.p); if (on) paletteDrag.on = false; }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); studio.place(on ? null : i.p); } }}
        className={`flex h-9 touch-none select-none items-center gap-2 rounded-xl px-2.5 text-[12px] font-bold transition-colors ${on ? 'bg-brand-600 text-white' : 'bg-ink-50 text-ink-700 ring-1 ring-ink-200/70 hover:bg-brand-50 hover:text-brand-700'}`}><span className={on ? 'text-white' : 'text-brand-600'}>{i.icon}</span>{i.label}</button>; })}</div>
  </section>;
}

export function Inspector({ editable }: { editable: boolean }) {
  const whs = useStore(s => s.ds.warehouses); const plan = useStudio(s => s.plan), sel = useStudio(s => s.sel); const c = useMemo(() => ops.ctxOf(whs, plan), [whs, plan]);
  const W = sel?.kind === 'site' ? whs.find(w => w.id === sel.id) : undefined, q = sel?.kind === 'prop' ? ops.propsOf(c).find(x => x.id === sel.id) : undefined;
  const off = !editable; const k = sel?.kind === 'cross' ? plan.cross.find(x => x.id === sel.id) : undefined, l = sel?.kind === 'lamp' ? ops.lampsOf(c).find(x => x.id === sel.id) : undefined;
  if (W) return <Box title={W.name} hint="Arrastralo a cualquier calle: se gira solo para que el portón mire hacia ella."><SiteFields c={c} W={W} off={off} /></Box>;
  if (q) return <Box title={propName(q, ops.propsOf(c))} hint={HINT[q.kind]}><PropFields c={c} q={q} off={off} /></Box>;
  if (k) { const put = (p: Parameters<typeof ops.slideCross>[2]) => studio.edit(ops.slideCross(c, k.id, p), undefined, 350);
    return <Box title={`Calle transversal ${plan.cross.indexOf(k) + 1}`} hint="Arrastrala para correrla y estirá sus puntas. Con 0 no sigue para ese lado.">
      <Num label="Posición" value={k.x} min={-ops.ROAD_MAX} max={ops.ROAD_MAX} disabled={off} onChange={x => put({ x })} />
      <div className="grid grid-cols-2 gap-2"><Num label="Largo hacia arriba" value={k.up} min={0} max={ops.ARM_MAX} step={5} disabled={off} onChange={up => put({ up })} /><Num label="Largo hacia abajo" value={k.down} min={0} max={ops.ARM_MAX} step={5} disabled={off} onChange={down => put({ down })} /></div>
      <Pick label="Cruce con la principal" value={k.round ? 'rotonda' : 'simple'} disabled={off} options={[{ id: 'simple', label: 'Simple' }, { id: 'rotonda', label: 'Rotonda' }]} onChange={v => studio.edit(ops.upCross(c, k.id, { round: v === 'rotonda' || undefined }))} />
    </Box>; }
  if (l) return <Box title="Farol" hint="El brazo apunta solo a la calle más cercana. Se enciende de noche."><div className="grid grid-cols-2 gap-2"><Num label="Posición X" value={l.x} min={-500} max={500} disabled={off} onChange={x => studio.edit(ops.upLamp(c, l.id, { x }), undefined, 350)} /><Num label="Posición Z" value={l.z} min={-300} max={400} disabled={off} onChange={z => studio.edit(ops.upLamp(c, l.id, { z }), undefined, 350)} /></div>
    {plan.lamps && editable && <Btn small onClick={() => studio.edit(ops.autoLamps(c), null)}><RotateCcw size={14} />Volver a los faroles automáticos</Btn>}</Box>;
  if (sel?.kind === 'road') { const r = plan.road;
    return <Box title="Calle principal" hint="Los camiones entran y salen del mapa por sus extremos: arrastralos para alargarla o acortarla.">
      <Pick label="Carriles" value={r.lanes === 4 ? '4' : '2'} disabled={off} options={[{ id: '2', label: '2 carriles' }, { id: '4', label: 'Avenida de 4' }]} onChange={v => studio.edit(ops.setLanes(c, v === '4'))} />
      <div className="grid grid-cols-2 gap-2"><Num label="Extremo izquierdo" value={r.from} min={-ops.ROAD_MAX} max={r.to - ops.ROAD_MIN_LEN} step={5} disabled={off} onChange={v => studio.edit(ops.slideEnd(c, 'from', v), undefined, 350)} /><Num label="Extremo derecho" value={r.to} min={r.from + ops.ROAD_MIN_LEN} max={ops.ROAD_MAX} step={5} disabled={off} onChange={v => studio.edit(ops.slideEnd(c, 'to', v), undefined, 350)} /></div>
      {editable && <p className="text-[11.5px] text-ink-500">Con las flechas del teclado la calle se corre entera, con sus depósitos y transversales.</p>}
    </Box>; }
  return <Box title="Predio" hint={editable ? undefined : 'Tocá un elemento para ver sus datos.'}>
    {editable && <ul className="space-y-2 text-[12px] leading-snug text-ink-600">
      <li className="flex gap-2"><MousePointerClick size={15} className="mt-px shrink-0 text-brand-600" /><span>Tocá algo para elegirlo y <b>arrastralo</b> para moverlo. Se alinea solo con lo de al lado (Alt lo suelta).</span></li>
      <li className="flex gap-2"><RoadIcon size={15} className="mt-px shrink-0 text-brand-600" /><span>Arrastrá el piso para moverte, la rueda acerca y el <b>botón derecho</b> gira la vista.</span></li>
      <li className="flex gap-2"><RotateCcw size={15} className="mt-px shrink-0 text-brand-600" /><span>Todo se puede deshacer. Nadie ve los cambios hasta que guardes.</span></li></ul>}
  </Box>;
}
const Box = ({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) => <section className="space-y-3"><div><h3 className="text-[15px] font-extrabold text-ink-900">{title}</h3>{hint && <p className="mt-0.5 text-[11.5px] leading-snug text-ink-500">{hint}</p>}</div>{children}</section>;
const HINT: Record<PropKind, string> = {
  corporativo: 'Edificio de oficinas.', fabrica: 'El frente es el patio con los muelles: conviene que mire a su calle.', muralla: 'Donde la cruza una calle lleva un portón: arrastrá sus dos puntas o cambiale el tamaño acá.', pasto: 'Puede ir debajo o al lado de otros edificios.',
  tanque: 'Tanque de agua con la marca ALAS.', bobinas: 'Bobinas de chapa acopiadas en el piso.', camiones: 'Dos camiones playos cargados, estacionados.',
};

function SiteFields({ c, W, off }: { c: Ctx; W: Warehouse; off: boolean }) {
  const s = c.eff.sites[W.id], k = s.street ? c.plan.cross.find(x => x.id === s.street) : undefined, at = s.at ?? 0, len = k ? (at < 0 ? k.up : k.down) : 0;
  const streets = [{ id: 'main', label: 'Principal' }, ...c.plan.cross.filter(x => ops.armsOf(x).length).map(x => ({ id: x.id, label: `Transv. ${c.plan.cross.indexOf(x) + 1}` }))];
  const up = (p: Parameters<typeof ops.upSite>[2], wait = 0) => studio.edit(ops.upSite(c, W.id, p), undefined, wait);
  return <>
    {streets.length > 1 && <Pick label="Calle del portón" value={k ? k.id : 'main'} options={streets} disabled={off} onChange={v => studio.edit(ops.siteToStreet(c, W, v))} />}
    {k ? <>
      <Pick label="Ubicación" value={s.head ? 'punta' : 'costado'} disabled={off} options={[{ id: 'costado', label: 'Al costado' }, { id: 'punta', label: 'En la punta' }]} onChange={v => studio.edit(ops.siteHead(c, W, v === 'punta'))} />
      {k.up > 0 && k.down > 0 && <Pick<PlanSide> label="Tramo" value={at < 0 ? 'arriba' : 'abajo'} disabled={off} options={[{ id: 'arriba', label: 'Arriba' }, { id: 'abajo', label: 'Abajo' }]} onChange={v => studio.edit(ops.siteArm(c, W, v))} />}
      {!s.head && <><Pick<'izq' | 'der'> label="Lado de la calle" value={s.cside ?? 'izq'} disabled={off} options={[{ id: 'izq', label: 'Izquierda' }, { id: 'der', label: 'Derecha' }]} onChange={cside => up({ cside })} />
        <Num label="Distancia a la principal" value={Math.abs(at)} min={0} max={len} disabled={off} onChange={v => up({ at: (at < 0 ? -1 : 1) * v }, 350)} /></>}
    </> : <>
      <Pick<PlanSide> label="Lado de la calle" value={s.side} disabled={off} options={[{ id: 'arriba', label: 'Arriba' }, { id: 'abajo', label: 'Abajo' }]} onChange={side => up({ side })} />
      <Num label="Posición a lo largo de la calle" value={s.x} min={-ops.ROAD_MAX} max={ops.ROAD_MAX} disabled={off} onChange={x => up({ x }, 350)} />
    </>}
    <Pick<'izq' | 'der'> label="Portón (visto desde su calle)" value={gateLX(W, s) < 0 ? 'izq' : 'der'} disabled={off} options={[{ id: 'izq', label: 'Izquierda' }, { id: 'der', label: 'Derecha' }]} onChange={v => studio.edit(ops.setGate(c, W, v))} />
    <Pick<'no' | 'izq' | 'der'> label="Tanque de agua" value={s.tower ?? 'no'} disabled={off} options={[{ id: 'no', label: 'Sin' }, { id: 'izq', label: 'Izquierda' }, { id: 'der', label: 'Derecha' }]} onChange={v => up({ tower: v === 'no' ? null : v })} />
  </>;
}
function PropFields({ c, q, off }: { c: Ctx; q: PlanProp; off: boolean }) {
  const m = ops.PROP_MIN[q.kind], wall = q.kind === 'muralla', flip = propFlip(q, c.plan); const up = (p: Partial<PlanProp>) => studio.edit(ops.upProp(c, q.id, p), undefined, 350);
  return <>
    {q.kind !== 'tanque' && <div className="grid grid-cols-2 gap-2"><Num label={wall ? 'Largo' : 'Ancho'} value={q.w} min={m.w} max={wall ? 600 : 300} disabled={off} onChange={w => up({ w })} />{!wall && <Num label="Profundidad" value={q.d} min={m.d} max={300} disabled={off} onChange={d => up({ d })} />}</div>}
    <div className="grid grid-cols-2 gap-2"><Num label="Posición X" value={q.x} min={-500} max={500} disabled={off} onChange={x => up({ x })} /><Num label="Posición Z" value={q.z} min={-268} max={392} disabled={off} onChange={z => up({ z })} /></div>
    {wall && <Pick label="Terminación" value={q.finish === 'gris' ? 'gris' : 'ladrillo'} disabled={off} options={[{ id: 'ladrillo', label: 'Ladrillo visto' }, { id: 'gris', label: 'Gris' }]} onChange={v => studio.edit(ops.upProp(c, q.id, { finish: v === 'gris' ? 'gris' : undefined }))} />}
    {wall && <GateFields c={c} q={q} off={off} />}
    {q.kind === 'fabrica' ? <Pick<'ab' | 'iz' | 'ar' | 'de'> label="El frente mira hacia" value={q.rot90 ? (flip ? 'iz' : 'de') : flip ? 'ar' : 'ab'} disabled={off} options={[{ id: 'ab', label: 'Abajo' }, { id: 'iz', label: 'Izq.' }, { id: 'ar', label: 'Arriba' }, { id: 'de', label: 'Der.' }]} onChange={v => studio.edit(ops.rotProp(c, q, { rot90: v === 'iz' || v === 'de', flip: v === 'iz' || v === 'ar' }))} />
      : q.kind !== 'tanque' && <Pick label="Orientación" value={q.rot90 ? 'v' : 'h'} disabled={off} options={[{ id: 'h', label: wall ? 'Horizontal' : 'Normal' }, { id: 'v', label: wall ? 'Vertical' : 'Girado 90°' }]} onChange={v => studio.edit(ops.rotProp(c, q, { rot90: v === 'v', flip: !!q.flip }))} />}
  </>;
}

/** Portón de la muralla: automático (cubre cualquier giro) o a medida. */
function GateFields({ c, q, off }: { c: Ctx; q: PlanProp; off: boolean }) {
  const k = ops.gatesOf(c, q)[0]; if (!k) return <p className="text-[11.5px] text-ink-500">Ninguna calle la cruza: no lleva portón.</p>;
  const own = q.gateW !== undefined, w = k.g[1] - k.g[0], mid = (k.g[0] + k.g[1]) / 2, lim = Math.max(0, w / 2 - GATE.min / 2), need = Math.ceil(k.need[1] - k.need[0]); const go = (p: SitePlan) => studio.edit(p, undefined, 350);
  return <div className="space-y-2.5 rounded-xl bg-brand-50/60 p-2.5 ring-1 ring-brand-100">
    <Pick label="Portón" value={own ? 'medida' : 'auto'} disabled={off} options={[{ id: 'auto', label: 'Automático' }, { id: 'medida', label: 'A medida' }]} onChange={v => studio.edit(v === 'auto' ? ops.upProp(c, q.id, { gateW: undefined, gateDx: undefined, gateH: undefined }) : ops.gateFit(c, q))} />
    {own ? <>
      <div className="grid grid-cols-2 gap-2"><Num label="Ancho (m)" value={w} min={GATE.min} max={q.w} disabled={off} onChange={v => go(ops.gateWide(c, q, v))} /><Num label="Alto (m)" value={q.gateH ?? GATE.h} min={GATE.hMin} max={GATE.hMax} step={0.5} disabled={off} onChange={gateH => go(ops.upProp(c, q.id, { gateH }))} /></div>
      <Num label={q.rot90 ? 'Correrlo a lo largo del muro (m)' : 'Correrlo a los costados (m)'} value={mid - k.at} min={-lim} max={lim} disabled={off} onChange={v => go(ops.gateTo(c, q, k.at, k.at + v - w / 2, k.at + v + w / 2))} />
      {!off && <Btn small title={`Ajustar a los camiones\nJusto lo que usan para pasar: ${need} m`} onClick={() => studio.edit(ops.gateFit(c, q))}><Ruler size={14} />Ajustar a los camiones ({need} m)</Btn>}
    </> : <p className="text-[11.5px] leading-snug text-ink-600">Hoy mide {Math.round(w)} m: cubre cualquier giro en el cruce. Tus camiones usan {need} m.</p>}
  </div>;
}

/** Problemas del plano: tocar uno lleva al elemento; los que pisan algo se pueden acomodar solos. */
export function Avisos({ editable }: { editable: boolean }) {
  const whs = useStore(s => s.ds.warehouses); const plan = useStudio(s => s.plan); const c = useMemo(() => ops.ctxOf(whs, plan), [whs, plan]); const list = useMemo(() => ops.avisosOf(c), [c]);
  if (!list.length) return <div className="flex items-center gap-2 text-[12px] font-semibold text-emerald-700"><CheckCircle2 size={15} />Sin problemas en el plano</div>;
  return <ul className="space-y-1.5">{list.map((a, i) => { const err = a.level === 'error', s = a.on[0];
    return <li key={i} className={`rounded-xl px-3 py-2 text-[12px] leading-snug ring-1 ${err ? 'bg-red-50 text-red-800 ring-red-200' : 'bg-amber-50 text-amber-900 ring-amber-200'}`}>
      <button type="button" onClick={() => studio.select(s)} className="flex w-full items-start gap-2 text-left"><AlertTriangle size={14} className="mt-0.5 shrink-0" /><span>{a.text}</span></button>
      {editable && err && s.kind === 'prop' && <button type="button" onClick={() => { const n = ops.fixProp(c, s.id); if (n) studio.edit(n, s); else useStore.getState().notify('No hay lugar libre cerca: movelo a mano', 'err'); }} className="ml-[22px] mt-1 inline-flex items-center gap-1 font-bold underline-offset-2 hover:underline"><Wand2 size={13} />Acomodarlo solo</button>}
    </li>; })}</ul>;
}
