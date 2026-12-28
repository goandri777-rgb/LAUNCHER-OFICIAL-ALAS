/* Editor sobre el mapa 3D (Ajustes → Predio 3D): se toca y se arrastra lo que se ve. La escena no se entera: el puntero se
 * resuelve acá contra las cajas de cada elemento (planOps.shapesOf) y los contornos se dibujan en un SVG encima, nítidos y
 * sin costo para el 3D. Mientras se arrastra se mueve solo el contorno; la escena se rearma al soltar.
 * Arrastrar el piso mueve el mapa y el botón derecho lo gira, igual que siempre (lo maneja la cámara). */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, DoorOpen, RotateCw, Trash2 } from 'lucide-react';
import type { PlanProp } from '../domain/types';
import { useStore } from '../data/store';
import { stage, useStageTick } from '../scene/stage';
import { ROAD_Z, propBox, yardFront } from '../scene/yard';
import { hint } from './cursor';
import * as ops from './planOps';
import type { Ctx, Guide, Sel, Shape } from './planOps';
import { Projector, pathOf, planeAt, rayAt, type Pt } from './project';
import { studio, useStudio, type Placing } from './studio';

type Handle = { id: string; p: Pt; cursor: 'move' | 'ew' | 'size' | 'turn'; title: string };
type Drag = { kind: 'site' | 'prop' | 'cross' | 'lamp' | 'gate' | 'wall-a' | 'wall-b' | 'size' | 'arm-1' | 'arm1' | 'end-from' | 'end-to'; id: string; dx: number; dz: number; y: number; px: number; py: number; on: boolean; x0: number };
const BRAND = '#0D5B83', BAD = '#DC2626', GUIDE = '#E11D74';
const size = () => { const r = stage.el!.getBoundingClientRect(); return r; };

/** Lo que se agregaría si se soltara en este punto: el elemento ya alineado, dónde queda y si ahí se puede. */
export function placeGhost(c: Ctx, p: Placing, x: number, z: number, tol: number): { plan: Ctx['plan']; id: string; sel: Sel; guides: Guide[] } {
  if (p.kind === 'cross') { const len = ops.armLen(Math.max(60, Math.abs(z - ROAD_Z))), up = z < ROAD_Z; const r = ops.addCross(c, x); return { ...r, plan: { ...r.plan, cross: r.plan.cross.map(k => (k.id === r.id ? { ...k, up: up ? len : 0, down: up ? 0 : len } : k)) }, sel: { kind: 'cross', id: r.id }, guides: [] }; }
  if (p.kind === 'lamp') { const r = ops.addLamp(c, x, z); return { ...r, sel: { kind: 'lamp', id: r.id }, guides: [] }; }
  const r = ops.addProp(c, p.kind, x, z, p.finish); const q = r.plan.props!.find(o => o.id === r.id)!; const m = ops.magnet(c, q, tol);
  return { id: r.id, plan: { ...r.plan, props: r.plan.props!.map(o => (o.id === r.id ? { ...o, x: m.x, z: m.z } : o)) }, sel: { kind: 'prop', id: r.id }, guides: m.guides };
}

export function StudioStage({ editable }: { editable: boolean }) {
  useStageTick(); const whs = useStore(s => s.ds.warehouses); const plan = useStudio(s => s.plan), sel = useStudio(s => s.sel), hover = useStudio(s => s.hover), placing = useStudio(s => s.placing), dragging = useStudio(s => s.dragging), guides = useStudio(s => s.guides), shown = useStudio(s => s.shown);
  const c = useMemo(() => ops.ctxOf(whs, plan), [whs, plan]); const shapes = useMemo(() => ops.shapesOf(c), [c]); const avisos = useMemo(() => ops.avisosOf(c), [c]);
  const [ghost, setGhost] = useState<ReturnType<typeof placeGhost> | null>(null); const [part, setPart] = useState<string | null>(null);
  const live = useRef({ c, shapes, handles: [] as Handle[] }); live.current.c = c; live.current.shapes = shapes;
  const drag = useRef<Drag | null>(null); const click = useRef<{ x: number; y: number; sel: Sel | null; ok: boolean } | null>(null);
  useEffect(() => { if (!placing) setGhost(null); }, [placing]);

  useEffect(() => {
    const inMap = (e: Event) => { const el = stage.el; const t = e.target as Node | null; return !!el && !!t && (t === el || !!el.parentElement?.parentElement?.contains(t)); };
    const at = (e: PointerEvent) => { const r = size(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; };
    const tolOf = () => Math.min(4, Math.max(0.6, 9 / (stage.rig?.pose().zoom ?? 4)));
    const handleAt = (x: number, y: number) => { let best: Handle | null = null, d = 15; for (const h of live.current.handles) { const k = Math.hypot(h.p.x - x, h.p.y - y); if (k < d) { d = k; best = h; } } return best; };
    const pick = (x: number, y: number, w: number, h: number) => { const r = rayAt(stage.cam!, x, y, w, h); return ops.hitShapes(live.current.shapes, r.o, r.d); };
    const eat = (e: Event) => { e.stopImmediatePropagation(); e.preventDefault(); };

    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !stage.cam || !inMap(e)) return; (document.activeElement as HTMLElement | null)?.blur?.(); const q = at(e); const s = useStudio.getState();
      if (s.placing) { click.current = { x: q.x, y: q.y, sel: null, ok: true }; return; }
      const L = live.current; const hd = editable ? handleAt(q.x, q.y) : null;
      if (hd && s.sel) {
        eat(e); if (hd.id === 'turn') { const p = ops.propsOf(L.c).find(o => o.id === s.sel!.id); if (p) studio.edit(ops.rotProp(L.c, p)); return; }
        const f = planeAt(stage.cam, q.x, q.y, q.w, q.h) ?? { x: 0, z: 0 }; const k = s.sel.kind === 'cross' ? L.c.plan.cross.find(o => o.id === s.sel!.id) : undefined;
        drag.current = { kind: hd.id as Drag['kind'], id: s.sel.id, dx: k ? f.x - k.x : 0, dz: 0, y: 0, px: q.x, py: q.y, on: false, x0: f.x }; return;
      }
      const hit = pick(q.x, q.y, q.w, q.h); const t = hit?.shape;
      if (!t || t.sel.kind === 'road' || !editable) { click.current = { x: q.x, y: q.y, sel: t?.sel ?? null, ok: true }; return; } // el mapa se arrastra; si fue un clic, elige
      eat(e); studio.select(t.sel); const f = planeAt(stage.cam, q.x, q.y, q.w, q.h, hit!.p.y) ?? hit!.p; const b = { px: q.x, py: q.y, on: false, x0: f.x, y: hit!.p.y };
      if (t.part === 'tower') { drag.current = { kind: 'prop', id: 'tower:' + t.sel.id, dx: 0, dz: 0, ...b }; return; }
      const o = t.sel.kind === 'site' ? L.c.geo[t.sel.id] : t.sel.kind === 'prop' ? ops.propsOf(L.c).find(p => p.id === t.sel.id) : t.sel.kind === 'lamp' ? ops.lampsOf(L.c).find(l => l.id === t.sel.id) : { x: L.c.plan.cross.find(k => k.id === t.sel.id)!.x, z: 0 };
      if (o) drag.current = { kind: t.sel.kind as Drag['kind'], id: t.sel.id, dx: f.x - o.x, dz: f.z - o.z, ...b };
    };
    const step = (d: Drag, x: number, z: number, free: boolean) => {
      const k = live.current.c;
      if (d.kind === 'site') { const W = k.whs.find(w => w.id === d.id); if (W) studio.drag(ops.moveSite(k, W, x - d.dx, z - d.dz)); }
      else if (d.kind === 'gate') { const W = k.whs.find(w => w.id === d.id); if (W) { const g = k.geo[W.id]; studio.drag(ops.moveGate(k, W, (x - g.x) * Math.cos(g.rot) - (z - g.z) * Math.sin(g.rot))); } }
      else if (d.kind === 'prop') { const q = ops.propsOf(k).find(o => o.id === d.id); if (!q) return; const n = { ...q, ...ops.atProp(x - d.dx, z - d.dz) }; const m = free ? { x: n.x, z: n.z, guides: [] } : ops.magnet(k, n, tolOf()); studio.drag(ops.upProp(k, q.id, { x: m.x, z: m.z }), m.guides); }
      else if (d.kind === 'size') { const q = ops.propsOf(k).find(o => o.id === d.id); if (q) studio.drag(ops.upProp(k, q.id, ops.sizeProp(q, x, z))); }
      else if (d.kind === 'wall-a' || d.kind === 'wall-b') { const q = ops.propsOf(k).find(o => o.id === d.id); if (q) studio.drag(ops.gateEdge(k, q, 0, d.kind === 'wall-a' ? 'a' : 'b', q.rot90 ? z - q.z : x - q.x)); }
      else if (d.kind === 'lamp') studio.drag(ops.upLamp(k, d.id, ops.atLamp(x - d.dx, z - d.dz)));
      else if (d.kind === 'cross') studio.drag(ops.slideCross(k, d.id, { x: ops.snap(ops.clamp(x - d.dx, -ops.ROAD_MAX, ops.ROAD_MAX)) }));
      else if (d.kind === 'arm-1' || d.kind === 'arm1') { const sg = d.kind === 'arm1' ? 1 : -1, len = ops.armLen(sg * (z - ROAD_Z)); studio.drag(ops.slideCross(k, d.id, sg < 0 ? { up: len } : { down: len })); }
      else studio.drag(ops.slideEnd(k, d.kind === 'end-from' ? 'from' : 'to', x));
    };
    let raf = 0, last: PointerEvent | null = null;
    const frame = () => {
      raf = 0; const e = last; if (!e || !stage.cam || !stage.el) return; const q = at(e); const d = drag.current, s = useStudio.getState();
      if (d) {
        if (!d.on) { if (Math.hypot(q.x - d.px, q.y - d.py) < 4) return; d.on = true;
          if (d.id.startsWith('tower:')) { const k = live.current.c, W = k.whs.find(w => w.id === d.id.slice(6)); const r = W && ops.freeTower(k, W); if (!r) { drag.current = null; return; } studio.begin(); studio.drag(r.plan); studio.select({ kind: 'prop', id: r.id }); live.current.c = ops.ctxOf(k.whs, r.plan); d.id = r.id; d.dx = d.x0 - r.x; const f0 = planeAt(stage.cam, d.px, d.py, q.w, q.h, d.y); d.dz = f0 ? f0.z - r.z : 0; }
          else studio.begin(); hint('grab'); }
        const f = planeAt(stage.cam, q.x, q.y, q.w, q.h, d.y); if (f) step(d, f.x, f.z, e.altKey); return;
      }
      if (s.placing) { const f = planeAt(stage.cam, q.x, q.y, q.w, q.h); if (!f || (!inMap(e) && !paletteDrag.on)) { setGhost(null); return; } setGhost(placeGhost(live.current.c, s.placing, f.x, f.z, tolOf())); hint(e.buttons && !paletteDrag.on ? null : 'link'); return; }
      if (e.buttons || !inMap(e)) { if (!e.buttons) { studio.hover(null); setPart(null); hint(null); } return; }
      const hd = editable ? handleAt(q.x, q.y) : null; const h = hd ? null : pick(q.x, q.y, q.w, q.h); studio.hover(h && h.shape.sel.kind !== 'road' ? h.shape.sel : null); setPart(hd?.id ?? h?.shape.part ?? null);
      hint(hd ? 'link' : h && h.shape.sel.kind !== 'road' ? 'link' : null);
    };
    const move = (e: PointerEvent) => { last = e; if (drag.current) e.stopImmediatePropagation(); const k = click.current; if (k?.ok) { const q = at(e); if (Math.hypot(q.x - k.x, q.y - k.y) > 5) k.ok = false; } if (!raf) raf = requestAnimationFrame(frame); };
    const drop = (e: PointerEvent) => {
      const s = useStudio.getState(); if (!s.placing || !stage.cam) return; const q = at(e), f = planeAt(stage.cam, q.x, q.y, q.w, q.h); if (!f) return; const k = live.current.c; let g = placeGhost(k, s.placing, f.x, f.z, tolOf());
      if (g.sel.kind === 'prop') { const c1 = ops.ctxOf(k.whs, g.plan), n = ops.nearestFree(c1, g.plan.props!.find(o => o.id === g.id)!); if (n) g = { ...g, plan: ops.upProp(c1, n.id, { x: n.x, z: n.z }) }; else useStore.getState().notify('No hay lugar libre cerca: movelo a otro lado', 'err'); }
      studio.edit(g.plan, g.sel); if (!e.shiftKey) studio.place(null); setGhost(null);
    };
    const up = (e: PointerEvent) => {
      const d = drag.current; if (d) { e.stopImmediatePropagation(); if (raf) { cancelAnimationFrame(raf); last = e; frame(); } drag.current = null; if (d.on) studio.end(); hint(null); return; }
      if (paletteDrag.on) { const far = paletteDrag.on && Math.hypot(e.clientX - paletteDrag.x, e.clientY - paletteDrag.y) > 12; paletteDrag.on = false; if (far) { const el = document.elementFromPoint(e.clientX, e.clientY); if (el && stage.el?.parentElement?.parentElement?.contains(el)) drop(e); else studio.place(null); } return; }
      const k = click.current; click.current = null; if (!k?.ok || !inMap(e)) return; if (useStudio.getState().placing) drop(e); else studio.select(k.sel);
    };
    const cancel = () => { if (drag.current?.on) studio.cancel(); drag.current = null; click.current = null; paletteDrag.on = false; hint(null); };
    const key = (e: KeyboardEvent) => onKey(e, live.current.c, editable, cancel, () => drag.current?.on ?? false);
    const o = { capture: true } as const;
    window.addEventListener('pointerdown', down, o); window.addEventListener('pointermove', move, o); window.addEventListener('pointerup', up, o); window.addEventListener('pointercancel', cancel, o); window.addEventListener('keydown', key, o); window.addEventListener('blur', cancel);
    return () => { cancelAnimationFrame(raf); cancel(); window.removeEventListener('pointerdown', down, o); window.removeEventListener('pointermove', move, o); window.removeEventListener('pointerup', up, o); window.removeEventListener('pointercancel', cancel, o); window.removeEventListener('keydown', key, o); window.removeEventListener('blur', cancel); };
  }, [editable]);

  if (!stage.cam || !stage.el) return null; const r = size(); const P = new Projector(stage.cam, r.width, r.height);
  const selShape = sel ? shapes.find(s => ops.sameSel(s.sel, sel) && !s.part) : undefined;
  const hovShape = hover && !ops.sameSel(hover, sel) ? shapes.find(s => ops.sameSel(s.sel, hover) && (part === 'tower' ? !!s.part : !s.part)) : undefined;
  const badKeys = new Set(avisos.filter(a => a.level === 'error').map(a => a.on[0]).map(s => s.kind + s.id)); const isBad = (s: Sel) => badKeys.has(s.kind + s.id);
  const handles = !editable || dragging || placing ? [] : handlesOf(P, c, sel); live.current.handles = handles;
  const gs = ghost ? (() => { const gc = ops.ctxOf(whs, ghost.plan); return { shape: ops.shapesOf(gc).find(s => ops.sameSel(s.sel, ghost.sel))!, bad: ops.avisosOf(gc).some(a => a.level === 'error' && ops.sameSel(a.on[0], ghost.sel)) }; })() : null;
  const behind = plan !== shown; // el 3D todavía muestra el lugar anterior: el contorno va con cuerpo
  const top = selShape && topOf(P, selShape);
  return <>
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
      {shapes.filter(s => !s.part && isBad(s.sel) && !ops.sameSel(s.sel, sel)).map(s => <Mark key={s.sel.kind + s.sel.id} P={P} s={s} color={BAD} soft />)}
      {hovShape && <Mark P={P} s={hovShape} color={BRAND} soft />}
      {selShape && <Mark P={P} s={selShape} color={isBad(selShape.sel) ? BAD : BRAND} body={dragging || behind} />}
      {gs?.shape && <Mark P={P} s={gs.shape} color={gs.bad ? BAD : BRAND} body />}
      {(ghost?.guides ?? guides).map((g, i) => { const a = g.axis === 'x' ? P.at(g.at, 0.1, g.from - 8) : P.at(g.from - 8, 0.1, g.at), b = g.axis === 'x' ? P.at(g.at, 0.1, g.to + 8) : P.at(g.to + 8, 0.1, g.at); return a && b && <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={GUIDE} strokeWidth={1.5} strokeDasharray="6 4" />; })}
      {handles.map(h => <g key={h.id} transform={`translate(${h.p.x} ${h.p.y})`}><circle r={part === h.id ? 10 : 8} fill={h.id === 'turn' ? BRAND : '#fff'} stroke={h.id === 'turn' ? '#fff' : BRAND} strokeWidth={2.5} style={{ filter: 'drop-shadow(0 2px 4px rgba(19,36,55,.35))' }} />
        {h.id === 'turn' ? <path d="M-3.2 1.6A3.6 3.6 0 1 1 2.4 2.7M2.6 -.4V3H-.8" fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" /> : <circle r={2.4} fill={BRAND} />}</g>)}
    </svg>
    {hovShape && !dragging && !placing && (() => { const t = topOf(P, hovShape); return t && <Tag p={t}>{hovShape.name}</Tag>; })()}
    {(() => { const h = handles.find(x => x.id === part); return h && <Tag p={{ x: h.p.x, y: h.p.y - 8 }}>{h.title}</Tag>; })()}
    {selShape && top && !placing && <Bar p={top} s={selShape} c={c} editable={editable} dragging={dragging} />}
    {gs?.shape && (() => { const t = topOf(P, gs.shape); return t && <Tag p={t} bad={gs.bad}>{gs.bad ? 'Ahí no entra: se acomoda al lugar libre más cercano' : gs.shape.name}</Tag>; })()}
  </>;
}

/** Empezar a agregar arrastrando desde la paleta (si se suelta sobre el botón, queda en la mano y se pone con un clic). */
export const paletteDrag = { on: false, x: 0, y: 0 };

function Mark({ P, s, color, soft, body }: { P: Projector; s: Shape; color: string; soft?: boolean; body?: boolean }) {
  const [foot, ...tall] = s.vols; const flats = s.sel.kind === 'cross' ? s.vols : [foot]; const solid = s.sel.kind === 'cross' ? [] : tall.length ? tall : foot.h > 1 ? [foot] : [];
  return <g strokeLinejoin="round">
    {flats.map((v, i) => <path key={i} d={pathOf(P.floor(v))} fill={color} fillOpacity={soft ? 0.06 : 0.12} stroke={color} strokeOpacity={soft ? 0.7 : 1} strokeWidth={soft ? 1.5 : 2} />)}
    {body && solid.map((v, i) => P.faces(v).map((f, j) => <path key={i + '-' + j} d={pathOf(f)} fill={color} fillOpacity={0.13} stroke={color} strokeOpacity={0.45} strokeWidth={1} />))}
    {solid.map((v, i) => { const d = pathOf(P.outline(v)); return <g key={'o' + i} fill="none"><path d={d} stroke="#fff" strokeOpacity={0.85} strokeWidth={soft ? 3.5 : 5} /><path d={d} stroke={color} strokeWidth={soft ? 1.5 : 2.25} /></g>; })}
  </g>;
}
/** Punto más alto del elemento en pantalla (ahí van el nombre y los botones). */
function topOf(P: Projector, s: Shape): Pt | null {
  const pts = s.sel.kind === 'road' ? [P.at((s.vols[0].x0 + s.vols[0].x1) / 2, 0, ROAD_Z)].filter((p): p is Pt => !!p) : (s.vols.length > 1 && s.sel.kind !== 'cross' ? s.vols.slice(1) : s.vols).flatMap(v => P.outline({ ...v, h: Math.max(v.h, 0.05) })); if (!pts.length) return null;
  const y = Math.min(...pts.map(p => p.y)), x = (Math.min(...pts.map(p => p.x)) + Math.max(...pts.map(p => p.x))) / 2; const f = stage.free;
  return { x: ops.clamp(x, f.x + 90, f.x + f.w - 90), y: ops.clamp(y, f.y + 48, f.y + f.h - 40) };
}
const Tag = ({ p, children, bad }: { p: Pt; children: React.ReactNode; bad?: boolean }) => <div className={`pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-[12px] font-bold text-white shadow-pop ${bad ? 'bg-red-600' : 'bg-ink-900/90'}`} style={{ transform: `translate(${Math.round(p.x)}px, ${Math.round(p.y - 10)}px) translate(-50%, -100%)` }}>{children}</div>;

function handlesOf(P: Projector, c: Ctx, sel: Sel | null): Handle[] {
  const out: Handle[] = []; const add = (id: string, x: number, z: number, cursor: Handle['cursor'], title: string, y = 0) => { const p = P.at(x, y, z); if (p) out.push({ id, p, cursor, title }); };
  if (!sel) return out;
  if (sel.kind === 'road') { add('end-from', c.plan.road.from, ROAD_Z, 'ew', 'Extremo de la calle: por acá entran y salen los camiones'); add('end-to', c.plan.road.to, ROAD_Z, 'ew', 'Extremo de la calle: por acá entran y salen los camiones'); }
  else if (sel.kind === 'cross') { const k = c.plan.cross.find(x => x.id === sel.id); if (k) for (const s of [-1, 1] as const) add('arm' + s, k.x, ROAD_Z + s * Math.max(s < 0 ? k.up : k.down, c.hw + 8), 'move', (s < 0 ? k.up : k.down) ? 'Estirá o acortá la calle' : 'Estirá para que siga para este lado'); }
  else if (sel.kind === 'site') { const W = c.whs.find(w => w.id === sel.id); if (W) { const g = c.geo[W.id], q = ops.ptW(g, g.gx, yardFront(W)); add('gate', q.x, q.z, 'ew', 'Portón: corrélo a lo largo del frente'); } }
  else if (sel.kind === 'prop') { const q = ops.propsOf(c).find(x => x.id === sel.id); if (q && q.kind !== 'tanque') { const b = propBox(q), wall = q.kind === 'muralla';
    add('size', b.x1, b.z1, 'size', wall ? 'Largo' : 'Tamaño');
    if (wall) { const k = ops.gatesOf(c, q)[0]; if (k) for (const [i, s] of (['a', 'b'] as const).entries()) add('wall-' + s, q.rot90 ? q.x : q.x + k.g[i], q.rot90 ? q.z + k.g[i] : q.z, 'ew', 'Portón: arrastrá para agrandarlo o achicarlo'); } if (!wall) add('turn', b.x0, b.z1, 'turn', 'Girar 90° (tecla R)'); } }
  return out;
}

/** Nombre y acciones del elemento elegido, flotando encima de él. */
function Bar({ p, s, c, editable, dragging }: { p: Pt; s: Shape; c: Ctx; editable: boolean; dragging: boolean }) {
  const q = s.sel.kind === 'prop' ? ops.propsOf(c).find(x => x.id === s.sel.id) : undefined, W = s.sel.kind === 'site' ? c.whs.find(w => w.id === s.sel.id) : undefined;
  const b = (icon: React.ReactNode, t: string, k: string, f: () => void, red?: boolean) => <button key={t} title={t} data-key={k || undefined} aria-label={t} onClick={f} className={`grid h-7 w-7 place-items-center rounded-lg transition-colors active:scale-90 ${red ? 'text-red-600 hover:bg-red-50' : 'text-ink-600 hover:bg-brand-50 hover:text-brand-700'}`}>{icon}</button>;
  return <div className="absolute left-0 top-0 flex items-center gap-0.5 whitespace-nowrap rounded-xl bg-white p-1 pl-2.5 shadow-pop ring-1 ring-ink-200" style={{ transform: `translate(${Math.round(p.x)}px, ${Math.round(p.y - 12)}px) translate(-50%, -100%)`, pointerEvents: dragging ? 'none' : 'auto' }}>
    <span className="pr-1.5 text-[12px] font-bold text-ink-900">{s.name}{dragging && q && q.kind !== 'tanque' && <span className="ml-1.5 font-semibold tabular-nums text-ink-400">{q.kind === 'muralla' ? Math.round(q.w) : `${Math.round(q.w)} × ${Math.round(q.d)}`}</span>}</span>
    {editable && !dragging && <>
      {q && q.kind !== 'tanque' && b(<RotateCw size={15} />, 'Girar 90°', 'R', () => studio.edit(ops.rotProp(c, q)))}
      {q && b(<Copy size={15} />, 'Duplicar', 'Ctrl D', () => dup(c, q))}
      {W && b(<DoorOpen size={15} />, 'Pasar el portón a la otra punta', '', () => studio.edit(ops.setGate(c, W, c.geo[W.id].gx < 0 ? 'der' : 'izq')))}
      {(s.sel.kind === 'prop' || s.sel.kind === 'cross' || s.sel.kind === 'lamp') && b(<Trash2 size={15} />, 'Quitar', 'Supr', () => remove(c, s.sel), true)}
    </>}
  </div>;
}
const dup = (c: Ctx, q: PlanProp) => { const r = ops.copyProp(c, q.id); if (r) studio.edit(r.plan, { kind: 'prop', id: r.id }); };
export const remove = (c: Ctx, s: Sel) => { if (s.kind === 'prop') studio.edit(ops.delProp(c, s.id), null); else if (s.kind === 'cross') studio.edit(ops.delCross(c, s.id), null); else if (s.kind === 'lamp') studio.edit(ops.delLamp(c, s.id), null); };

/** Flechas según cómo está girada la cámara: "arriba" aleja el elemento de quien mira. */
export function arrow(key: string, az: number): { x: number; z: number } | null {
  const i = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(key); if (i < 0) return null; const q = (((Math.round(az / 90) % 4) + 4) % 4); // 0: la cámara mira hacia −z
  const v = [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }]; return v[(i - q + 4) % 4];
}
export function nudge(c: Ctx, s: Sel, x: number, z: number): Ctx['plan'] {
  if (s.kind === 'road') return ops.moveRoad(c, x, z);
  if (s.kind === 'prop') { const q = ops.propsOf(c).find(o => o.id === s.id); return q ? ops.upProp(c, q.id, ops.atProp(q.x + x, q.z + z)) : c.plan; }
  if (s.kind === 'lamp') { const l = ops.lampsOf(c).find(o => o.id === s.id); return l ? ops.upLamp(c, l.id, ops.atLamp(l.x + x, l.z + z)) : c.plan; }
  if (s.kind === 'cross') { const k = c.plan.cross.find(o => o.id === s.id); return k && x ? ops.slideCross(c, k.id, { x: ops.clamp(k.x + x, -ops.ROAD_MAX, ops.ROAD_MAX) }) : c.plan; }
  const W = c.whs.find(w => w.id === s.id), ps = c.eff.sites[s.id]; if (!W || !ps) return c.plan; const k = ps.street ? c.plan.cross.find(o => o.id === ps.street) : undefined;
  if (!k) return x ? ops.upSite(c, s.id, { x: ops.clamp(ps.x + x, -ops.ROAD_MAX, ops.ROAD_MAX) }) : ops.upSite(c, s.id, { side: z < 0 ? 'arriba' : 'abajo' });
  if (ps.head) return x ? ops.upCross(c, k.id, { x: ops.clamp(k.x + x, -ops.ROAD_MAX, ops.ROAD_MAX) }) : (z < 0 ? k.up : k.down) > 0 ? ops.upSite(c, s.id, { at: Math.sign(z) }) : c.plan;
  return z ? ops.upSite(c, s.id, { at: ops.clamp((ps.at ?? 0) + z, -k.up, k.down) }) : ops.upSite(c, s.id, { cside: x < 0 ? 'izq' : 'der' });
}
function onKey(e: KeyboardEvent, c: Ctx, editable: boolean, cancel: () => void, busy: () => boolean) {
  const t = e.target as HTMLElement | null; if (t?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return; const s = useStudio.getState(); const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key === 'Escape') { if (busy()) cancel(); else if (s.placing) studio.place(null); else if (s.sel) studio.select(null); else return; eat(); return; }
  if (!editable || busy()) return; const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) { if (k === 'z') { eat(); if (e.shiftKey) studio.redo(); else studio.undo(); } else if (k === 'y') { eat(); studio.redo(); } else if (k === 'd' && s.sel?.kind === 'prop') { eat(); const q = ops.propsOf(c).find(x => x.id === s.sel!.id); if (q) dup(c, q); } return; }
  if (!s.sel || e.altKey) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && s.sel.kind !== 'site' && s.sel.kind !== 'road') { eat(); remove(c, s.sel); return; }
  if (k === 'r' && s.sel.kind === 'prop') { const q = ops.propsOf(c).find(x => x.id === s.sel!.id); if (q && q.kind !== 'tanque') { eat(); studio.edit(ops.rotProp(c, q)); } return; }
  const a = arrow(e.key, stage.rig?.pose().az ?? 0); if (a) { eat(); const n = e.shiftKey ? 10 : 1; studio.edit(nudge(c, s.sel, a.x * n, a.z * n), undefined, 350); }
}
