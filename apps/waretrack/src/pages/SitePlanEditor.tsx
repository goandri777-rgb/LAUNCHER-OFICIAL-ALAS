/* Editor del plano del predio (Configuración → Plano del predio).
 * Vista desde arriba del mapa 3D: se arrastran los depósitos (y se pasan de un lado al otro de la calle), las calles
 * transversales y los extremos de la calle principal. Se valida en vivo con las mismas reglas que usa la escena
 * (planIssues); con errores no se puede guardar. Al guardar, el mapa 3D y la simulación DEMO usan el plano nuevo.
 * Medidas de ESCENA, no reales. */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Plus, RotateCcw, Save, Trash2, Undo2 } from 'lucide-react';
import { useStore, useUser } from '../data/store';
import { can } from '../domain/calc';
import type { PlanCross, PlanSide, PlanSite, SitePlan, Warehouse } from '../domain/types';
import { dockX } from '../scene/layout';
import { CROSS_W, ROAD_Z, SITE_BACK, SITE_PAD, defaultPlan, gateX, planIssues, planOf, roadZ, siteGeo, yardFront } from '../scene/yard';
import { Btn, Card, Seg, inputCls } from '../ui/kit';

const ROAD_MAX = 400, ROAD_MIN_LEN = 160;
const snap = (v: number, s = 1) => Math.round(v / s) * s;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const same = (a: SitePlan, b: SitePlan) => JSON.stringify(a) === JSON.stringify(b);
/** Encuadre: la calle, los depósitos y las transversales, con lugar para pasar un depósito al otro lado de la calle. */
function fitView(ds: { warehouses: Warehouse[] }, plan: SitePlan) {
  const geo = siteGeo(ds, plan); const deep = Math.max(...ds.warehouses.map(W => roadZ(W) + W.layout.building.d / 2 + SITE_BACK));
  const xs = [plan.road.from, plan.road.to, ...ds.warehouses.flatMap(W => [geo[W.id].x - W.layout.building.w / 2 - SITE_PAD, geo[W.id].x + W.layout.building.w / 2 + SITE_PAD])];
  const up = Math.max(deep, ...plan.cross.map(c => c.up)) + 16, down = Math.max(deep, ...plan.cross.map(c => c.down)) + 16;
  const x0 = Math.floor((Math.min(...xs) - 24) / 20) * 20, x1 = Math.ceil((Math.max(...xs) + 24) / 20) * 20;
  return { x0, x1, z0: ROAD_Z - up, z1: ROAD_Z + down };
}

type Sel = { kind: 'site'; id: string } | { kind: 'cross'; id: string } | { kind: 'road' } | null;
type Drag =
  | { kind: 'site'; id: string; dx: number }
  | { kind: 'cross'; id: string; dx: number }
  | { kind: 'arm'; id: string; s: -1 | 1 }
  | { kind: 'end'; which: 'from' | 'to' };

export function SitePlanEditor() {
  const ds = useStore(s => s.ds); const savePlan = useStore(s => s.savePlan); const go = useStore(s => s.go); const u = useUser();
  const editable = can(u, 'configurar');
  const saved = useMemo(() => planOf(ds), [ds]);
  const [plan, setPlan] = useState<SitePlan>(saved);
  const [hist, setHist] = useState<SitePlan[]>([]);
  const [sel, setSel] = useState<Sel>(null);
  const svg = useRef<SVGSVGElement>(null); const drag = useRef<Drag | null>(null);
  useEffect(() => { setPlan(saved); setHist([]); }, [saved]);
  // el encuadre se recalcula al soltar (no durante el arrastre, para que el plano no se mueva bajo el mouse)
  const [vb, setVb] = useState(() => fitView(ds, saved));
  useEffect(() => { if (!drag.current) setVb(fitView(ds, plan)); }, [ds, plan]);

  const issues = useMemo(() => planIssues(ds, plan), [ds, plan]);
  const errors = issues.filter(i => i.level === 'error');
  const geo = useMemo(() => siteGeo(ds, plan), [ds, plan]);
  const dirty = !same(plan, saved); const isStd = same(plan, defaultPlan(ds));

  /** Cambio con deshacer (un paso por gesto: el arrastre guarda el estado al empezar). */
  const edit = (next: SitePlan, record = true) => { if (record) setHist(h => [...h.slice(-49), plan]); setPlan(next); };
  const undo = () => setHist(h => { if (!h.length) return h; setPlan(h[h.length - 1]); return h.slice(0, -1); });
  const upSite = (id: string, p: Partial<PlanSite>, record = true) => edit({ ...plan, sites: { ...plan.sites, [id]: { ...plan.sites[id], ...p } } }, record);
  const upCross = (id: string, p: Partial<PlanCross>, record = true) => edit({ ...plan, cross: plan.cross.map(c => (c.id === id ? { ...c, ...p } : c)) }, record);

  const toWorld = (e: { clientX: number; clientY: number }) => {
    const el = svg.current; const m = el?.getScreenCTM(); if (!el || !m) return { x: 0, z: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return { x: p.x, z: p.y };
  };
  const start = (d: Drag, s: Sel) => (e: RPE) => {
    e.stopPropagation(); setSel(s); if (!editable) return;
    (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = d; setHist(h => [...h.slice(-49), plan]);
  };
  const move = (e: RPE) => {
    const d = drag.current; if (!d) return; const w = toWorld(e);
    if (d.kind === 'site') upSite(d.id, { x: snap(clamp(w.x - d.dx, -ROAD_MAX, ROAD_MAX)), side: w.z < ROAD_Z ? 'arriba' : 'abajo' }, false);
    else if (d.kind === 'cross') upCross(d.id, { x: snap(clamp(w.x - d.dx, -ROAD_MAX, ROAD_MAX)) }, false);
    else if (d.kind === 'arm') { const len = snap(clamp(d.s * (w.z - ROAD_Z), 0, 230), 5); upCross(d.id, d.s < 0 ? { up: len < 15 ? 0 : len } : { down: len < 15 ? 0 : len }, false); }
    else { const r = plan.road; const v = snap(clamp(w.x, -ROAD_MAX, ROAD_MAX), 5);
      edit({ ...plan, road: d.which === 'from' ? { ...r, from: Math.min(v, r.to - ROAD_MIN_LEN) } : { ...r, to: Math.max(v, r.from + ROAD_MIN_LEN) } }, false); }
  };
  const end = () => { if (drag.current) { drag.current = null; setVb(fitView(ds, plan)); } };

  const addCross = () => {
    // primer hueco libre cerca del centro de la calle
    const r = plan.road; const cands = Array.from({ length: 80 }, (_, i) => snap((r.from + r.to) / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 10));
    const id = 'c' + Date.now().toString(36);
    for (const x of cands) { const next = { ...plan, cross: [...plan.cross, { id, x, up: 120, down: 0 }] }; if (!planIssues(ds, next).some(i => i.level === 'error' && i.text.includes('transversal'))) { edit(next); setSel({ kind: 'cross', id }); return; } }
    edit({ ...plan, cross: [...plan.cross, { id, x: snap((r.from + r.to) / 2), up: 120, down: 0 }] }); setSel({ kind: 'cross', id });
  };
  const delCross = (id: string) => { edit({ ...plan, cross: plan.cross.filter(c => c.id !== id) }); setSel(null); };
  const onKey = (e: React.KeyboardEvent) => {
    if (!editable || !sel || sel.kind === 'road') return; const k = e.shiftKey ? 10 : 1;
    const dx = e.key === 'ArrowLeft' ? -k : e.key === 'ArrowRight' ? k : 0;
    if (sel.kind === 'site' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); upSite(sel.id, { side: e.key === 'ArrowUp' ? 'arriba' : 'abajo' }); return; }
    if (!dx) { if (sel.kind === 'cross' && (e.key === 'Delete' || e.key === 'Backspace')) delCross(sel.id); return; }
    e.preventDefault();
    if (sel.kind === 'site') upSite(sel.id, { x: plan.sites[sel.id].x + dx }); else upCross(sel.id, { x: plan.cross.find(c => c.id === sel.id)!.x + dx });
  };

  const bad = (W: Warehouse) => errors.some(i => i.text.includes(W.name));
  const { from, to } = plan.road;
  const selW = sel?.kind === 'site' ? ds.warehouses.find(w => w.id === sel.id) : undefined;
  const selC = sel?.kind === 'cross' ? plan.cross.find(c => c.id === sel.id) : undefined;
  const num = (v: string, d: number) => (v.trim() === '' || !Number.isFinite(+v) ? d : +v);

  return (
    <Card title="Plano del predio" sub="Vista desde arriba del mapa 3D. Arrastrá los depósitos y las calles; el mapa y la simulación usan este plano al guardar. Medidas de escena, no reales. Vale para DEMO y para datos reales."
      right={<div className="flex items-center gap-2">
        {editable && <Btn small kind="ghost" onClick={undo} disabled={!hist.length} title="Deshacer el último cambio"><Undo2 size={14} />Deshacer</Btn>}
        {editable && <Btn small onClick={() => { edit(defaultPlan(ds)); setSel(null); }} disabled={isStd} title="Volver a la ubicación estándar"><RotateCcw size={14} />Estándar</Btn>}
        {editable && <Btn small onClick={() => { setPlan(saved); setHist([]); }} disabled={!dirty}>Descartar</Btn>}
        {editable && <Btn small kind="primary" onClick={() => savePlan(isStd ? null : plan)} disabled={!dirty || errors.length > 0} title={errors.length ? 'Corregí los errores para poder guardar' : undefined}><Save size={14} />Guardar</Btn>}
        <Btn small onClick={() => go('mapa')} title={dirty ? 'Los cambios sin guardar no se ven en el mapa' : undefined}>Ver en el mapa<ArrowRight size={14} /></Btn>
      </div>}>
      <div className="grid grid-cols-[1fr_290px] gap-4 max-lg:grid-cols-1">
        <div className="relative overflow-hidden rounded-2xl bg-[#EEF1F6] ring-1 ring-ink-200">
          <svg ref={svg} viewBox={`${vb.x0} ${vb.z0} ${vb.x1 - vb.x0} ${vb.z1 - vb.z0}`} className="block h-[520px] w-full touch-none select-none outline-none" tabIndex={0} onKeyDown={onKey}
            onPointerMove={move} onPointerUp={end} onPointerCancel={end} onPointerDown={() => setSel(null)} role="application" aria-label="Plano del predio">
            <Grid vb={vb} />
            {/* calle principal */}
            <g onPointerDown={e => { e.stopPropagation(); setSel({ kind: 'road' }); }} className="cursor-pointer">
              <rect x={from} y={ROAD_Z - 7.7} width={to - from} height={15.4} fill="#F7F8FB" />
              <rect x={from} y={ROAD_Z - 5.3} width={to - from} height={10.6} fill={sel?.kind === 'road' ? '#AFC2EE' : '#C9D0EA'} />
              <line x1={from + 10} x2={to - 10} y1={ROAD_Z} y2={ROAD_Z} stroke="#fff" strokeWidth={0.5} strokeDasharray="3 3" />
            </g>
            {/* calles transversales */}
            {plan.cross.map(c => { const on = sel?.kind === 'cross' && sel.id === c.id;
              return <g key={c.id}>
                {([[-1, c.up], [1, c.down]] as const).filter(([, l]) => l > 0).map(([s, l]) => <rect key={s} x={c.x - CROSS_W / 2 - 2.4} y={s < 0 ? ROAD_Z - l : ROAD_Z + 5.3} width={CROSS_W + 4.8} height={l - 5.3} fill="#F7F8FB" />)}
                {([[-1, c.up], [1, c.down]] as const).filter(([, l]) => l > 0).map(([s, l]) => <rect key={'r' + s} x={c.x - CROSS_W / 2} y={s < 0 ? ROAD_Z - l : ROAD_Z + 5} width={CROSS_W} height={l - 5} fill={on ? '#AFC2EE' : '#C9D0EA'}
                  className={editable ? 'cursor-ew-resize' : 'cursor-pointer'} onPointerDown={e => start({ kind: 'cross', id: c.id, dx: toWorld(e).x - c.x }, { kind: 'cross', id: c.id })(e)} />)}
                {on && editable && ([-1, 1] as const).map(s => { const l = s < 0 ? c.up : c.down; const z = ROAD_Z + s * Math.max(l, 14);
                  return <Handle key={s} x={c.x} z={z} cursor="ns-resize" title={s < 0 ? 'Largo hacia arriba' : 'Largo hacia abajo'} onDown={start({ kind: 'arm', id: c.id, s }, { kind: 'cross', id: c.id })} />; })}
              </g>; })}
            {/* depósitos */}
            {ds.warehouses.map(W => <SiteShape key={W.id} W={W} g={geo[W.id]} sel={sel?.kind === 'site' && sel.id === W.id} bad={bad(W)} editable={editable}
              onDown={e => start({ kind: 'site', id: W.id, dx: toWorld(e).x - plan.sites[W.id].x }, { kind: 'site', id: W.id })(e)} />)}
            {/* extremos de la calle: por ahí entran y salen los camiones */}
            {(['from', 'to'] as const).map(k => { const x = plan.road[k]; const s = k === 'from' ? 1 : -1;
              return <g key={k}>
                <path d={`M ${x + s * 14} ${ROAD_Z - 2.6} l ${-s * 7} 0 m ${s * 2.5} -2.2 l ${-s * 2.5} 2.2 l ${s * 2.5} 2.2`} stroke="#0B4F8A" strokeWidth={0.8} fill="none" opacity={0.7} />
                <path d={`M ${x + s * 7} ${ROAD_Z + 2.6} l ${s * 7} 0 m ${-s * 2.5} -2.2 l ${s * 2.5} 2.2 l ${-s * 2.5} 2.2`} stroke="#0B4F8A" strokeWidth={0.8} fill="none" opacity={0.7} />
                {editable && <Handle x={x} z={ROAD_Z} cursor="ew-resize" title="Extremo de la calle: entrada y salida de camiones" onDown={start({ kind: 'end', which: k }, { kind: 'road' })} />}
              </g>; })}
            <text x={vb.x0 + 6} y={vb.z0 + 10} fontSize={6.5} fill="#64748B" fontWeight={700}>ARRIBA DE LA CALLE</text>
            <text x={vb.x0 + 6} y={vb.z1 - 6} fontSize={6.5} fill="#64748B" fontWeight={700}>ABAJO DE LA CALLE</text>
          </svg>
          <div className="pointer-events-none absolute bottom-2 right-3 rounded-lg bg-white/90 px-2 py-1 text-[10.5px] text-ink-500 ring-1 ring-ink-200">Cuadrícula: 20 · flechas para mover el elegido (Mayús = de a 10)</div>
        </div>

        <div className="space-y-3">
          {selW && (() => { const s = plan.sites[selW.id]; return <div className="space-y-3 rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-200">
            <div className="text-[13px] font-bold text-ink-900">{selW.name}</div>
            <Row label="Lado de la calle"><Seg<PlanSide> value={s.side} onChange={v => editable && upSite(selW.id, { side: v })} options={[{ id: 'arriba', label: 'Arriba' }, { id: 'abajo', label: 'Abajo' }]} /></Row>
            <Row label="Posición a lo largo de la calle"><input type="number" step={1} disabled={!editable} value={s.x} onChange={e => upSite(selW.id, { x: clamp(num(e.target.value, s.x), -ROAD_MAX, ROAD_MAX) })} className={inputCls} /></Row>
            <Row label="Tanque de agua"><Seg<'no' | 'izq' | 'der'> value={s.tower ?? 'no'} onChange={v => editable && upSite(selW.id, { tower: v === 'no' ? null : v })} options={[{ id: 'no', label: 'Sin' }, { id: 'izq', label: 'Izquierda' }, { id: 'der', label: 'Derecha' }]} /></Row>
            <p className="text-[11.5px] text-ink-500">Izquierda y derecha mirando el depósito desde la calle. El portón siempre queda hacia la calle.</p>
          </div>; })()}
          {selC && <div className="space-y-3 rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-200">
            <div className="flex items-center justify-between"><span className="text-[13px] font-bold text-ink-900">Calle transversal {plan.cross.indexOf(selC) + 1}</span>
              {editable && <Btn small kind="ghost" onClick={() => delCross(selC.id)}><Trash2 size={14} />Quitar</Btn>}</div>
            <Row label="Posición a lo largo de la calle"><input type="number" disabled={!editable} value={selC.x} onChange={e => upCross(selC.id, { x: clamp(num(e.target.value, selC.x), -ROAD_MAX, ROAD_MAX) })} className={inputCls} /></Row>
            <div className="grid grid-cols-2 gap-2">
              <Row label="Largo hacia arriba"><input type="number" min={0} step={5} disabled={!editable} value={selC.up} onChange={e => upCross(selC.id, { up: clamp(num(e.target.value, selC.up), 0, 230) })} className={inputCls} /></Row>
              <Row label="Largo hacia abajo"><input type="number" min={0} step={5} disabled={!editable} value={selC.down} onChange={e => upCross(selC.id, { down: clamp(num(e.target.value, selC.down), 0, 230) })} className={inputCls} /></Row>
            </div>
            <p className="text-[11.5px] text-ink-500">0 = no sigue para ese lado. Es solo de paisaje: los camiones usan la calle principal.</p>
          </div>}
          {sel?.kind === 'road' && <div className="space-y-3 rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-200">
            <div className="text-[13px] font-bold text-ink-900">Calle principal</div>
            <div className="grid grid-cols-2 gap-2">
              <Row label="Extremo izquierdo"><input type="number" step={5} disabled={!editable} value={from} onChange={e => edit({ ...plan, road: { ...plan.road, from: clamp(num(e.target.value, from), -ROAD_MAX, to - ROAD_MIN_LEN) } })} className={inputCls} /></Row>
              <Row label="Extremo derecho"><input type="number" step={5} disabled={!editable} value={to} onChange={e => edit({ ...plan, road: { ...plan.road, to: clamp(num(e.target.value, to), from + ROAD_MIN_LEN, ROAD_MAX) } })} className={inputCls} /></Row>
            </div>
            <p className="text-[11.5px] text-ink-500">Los camiones entran y salen del mapa por los extremos: el depósito de la izquierda usa el extremo izquierdo y el de la derecha, el derecho.</p>
          </div>}
          {!sel && <div className="rounded-2xl bg-ink-50 p-3 text-[12px] text-ink-600 ring-1 ring-ink-200">
            <div className="mb-1.5 text-[13px] font-bold text-ink-900">Cómo se usa</div>
            <ul className="list-disc space-y-1 pl-4">
              <li>Arrastrá un depósito a lo largo de la calle, o al otro lado para ponerlo abajo.</li>
              <li>Arrastrá una calle transversal para moverla; elegila y estirá sus puntas.</li>
              <li>Los círculos en las puntas de la calle principal cambian su largo.</li>
              <li>Tocá un elemento para ver y escribir sus valores.</li>
            </ul>
          </div>}
          {editable && <Btn small onClick={addCross}><Plus size={14} />Agregar calle transversal</Btn>}

          <div className="space-y-1.5">
            {!issues.length && <div className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-[12px] font-semibold text-emerald-800 ring-1 ring-emerald-200"><CheckCircle2 size={15} className="mt-px shrink-0" />Plano sin problemas.</div>}
            {issues.map((i, k) => <div key={k} className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[12px] ring-1 ${i.level === 'error' ? 'bg-red-50 text-red-800 ring-red-200' : 'bg-amber-50 text-amber-900 ring-amber-200'}`}>
              <AlertTriangle size={15} className="mt-px shrink-0" />{i.text}</div>)}
            {dirty && <div className="text-[11.5px] font-semibold text-brand-600">Hay cambios sin guardar.</div>}
          </div>
        </div>
      </div>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-[11.5px] font-semibold text-ink-600">{label}</span>{children}</label>;
}
function Grid({ vb }: { vb: { x0: number; x1: number; z0: number; z1: number } }) {
  const xs: number[] = [], zs: number[] = [];
  const X0 = vb.x0 - 600, X1 = vb.x1 + 600, Z0 = vb.z0 - 300, Z1 = vb.z1 + 300; // más allá del encuadre: el recuadro puede ser más ancho
  for (let x = Math.ceil(X0 / 20) * 20; x <= X1; x += 20) xs.push(x);
  for (let z = Math.ceil(Z0 / 20) * 20; z <= Z1; z += 20) zs.push(z);
  return <g pointerEvents="none">
    {xs.map(x => <line key={'x' + x} x1={x} x2={x} y1={Z0} y2={Z1} stroke={x % 100 === 0 ? '#D3DAE6' : '#E2E7EF'} strokeWidth={x % 100 === 0 ? 0.6 : 0.35} />)}
    {zs.map(z => <line key={'z' + z} y1={z} y2={z} x1={X0} x2={X1} stroke="#E2E7EF" strokeWidth={0.35} />)}
  </g>;
}
function Handle({ x, z, cursor, title, onDown }: { x: number; z: number; cursor: string; title: string; onDown: (e: RPE) => void }) {
  return <g style={{ cursor }} onPointerDown={onDown}><title>{title}</title><circle cx={x} cy={z} r={7} fill="transparent" /><circle cx={x} cy={z} r={3.6} fill="#fff" stroke="#0B4F8A" strokeWidth={1.4} /></g>;
}
/** Un depósito visto desde arriba, en sus coordenadas locales (la calle en +z) y girado según el lado. */
function SiteShape({ W, g, sel, bad, editable, onDown }: { W: Warehouse; g: ReturnType<typeof siteGeo>[string]; sel: boolean; bad: boolean; editable: boolean; onDown: (e: RPE) => void }) {
  const { building: b, yard, docks } = W.layout; const yf = yardFront(W), gx = gateX(W), rz = roadZ(W);
  const stroke = bad ? '#DC2626' : sel ? '#0B4F8A' : '#94A3B8';
  return <g>
    <g transform={`translate(${g.x} ${g.z}) rotate(${g.n < 0 ? 0 : 180})`} className={editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} onPointerDown={onDown}>
      <title>{W.name}: arrastralo para moverlo</title>
      <rect x={-b.w / 2 - SITE_PAD} y={-b.d / 2 - SITE_BACK} width={b.w + 2 * SITE_PAD} height={yf + b.d / 2 + SITE_BACK} fill={sel ? '#E4ECF8' : '#E6EAF1'} stroke={stroke} strokeWidth={sel || bad ? 1.2 : 0.5} strokeDasharray={sel || bad ? undefined : '3 2'} rx={2} />
      <rect x={-yard.w / 2} y={b.d / 2} width={yard.w} height={yard.d} fill="#DCE1EA" />
      <rect x={gx - 4.5} y={yf} width={9} height={rz - 5.3 - yf} fill="#DCE1EA" />
      <rect x={-b.w / 2} y={-b.d / 2} width={b.w} height={b.d} fill="#FFFFFF" stroke="#B8C2D1" strokeWidth={0.6} />
      <line x1={-b.w / 2} x2={b.w / 2} y1={0} y2={0} stroke="#CBD3DF" strokeWidth={0.6} />
      {Array.from({ length: docks }, (_, i) => <rect key={i} x={dockX(W.layout, i) - 1.9} y={b.d / 2 - 0.4} width={3.8} height={1.2} fill="#1466B0" />)}
      <rect x={gx - 4.3} y={yf - 0.6} width={8.6} height={1.2} fill="#0B4F8A" />
      {g.tower && <circle cx={(g.tower === 'izq' ? -1 : 1) * (b.w / 2 + 9)} cy={b.d / 2 + 4} r={2.2} fill="#fff" stroke="#1466B0" strokeWidth={0.9} />}
    </g>
    <text x={g.x} y={g.z + 3} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="#132437" pointerEvents="none">{W.name.replace(/^Depósito /, '')}</text>
    <text x={g.gate} y={g.n < 0 ? ROAD_Z - 10.5 : ROAD_Z + 14} textAnchor="middle" fontSize={5.5} fontWeight={700} fill="#0B4F8A" pointerEvents="none">PORTÓN</text>
  </g>;
}
