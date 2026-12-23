/* Editor del plano del predio (Configuración → Plano del predio).
 * Vista desde arriba del mapa 3D: se arrastran los depósitos (de un lado al otro de la calle principal, o a una
 * transversal, girados 90° con el portón hacia ella), las calles transversales y los extremos de la calle principal.
 * Un depósito también puede ir en la punta de una transversal, de frente a la calle que llega. Se agregan el edificio
 * corporativo, el almacén de fábrica y la muralla de ladrillo visto (se abre sola con un portón donde la cruza una calle).
 * La principal puede ser de 2 carriles o avenida de 4 con cantero; cada cruce puede ser simple o rotonda. Se valida en vivo con las mismas reglas que usa la escena
 * (planIssues); con errores no se puede guardar. Al guardar, el mapa 3D y la simulación DEMO usan el plano nuevo.
 * Medidas de ESCENA, no reales. */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react';
import { AlertTriangle, ArrowRight, Building2, BrickWall, CheckCircle2, Disc, Download, Factory, Lightbulb, Sprout, Droplet, Truck, Plus, RotateCcw, Save, Trash2, Undo2, Upload } from 'lucide-react';
import { useStore, useUser } from '../data/store';
import { can } from '../domain/calc';
import { planFileName, planFromFile, planToFile, PLAN_MAX_BYTES } from '../data/planFile';
import type { PlanCross, PlanLamp, PlanProp, PlanSide, PlanSite, PropKind, SitePlan, Warehouse } from '../domain/types';
import { dockX } from '../scene/layout';
import { yardD, CROSS, CROSS_W, ROAD_Z, SITE_BACK, TOWER_DX, WALK, lotSides, defaultPlan, gateLX, gateMax, mainProf, planIssues, planOf, PROP_NAME, PROP_SIZE, factoryApron, propBox, propFlip, propFront, propName, roadZ, wallGaps, roundIsland, roundPave, siteBoxes, siteGeo, yardFront, type SiteGeo } from '../scene/yard';
import { Btn, Card, Seg, inputCls } from '../ui/kit';
import { lampArm, lampLayout } from '../scene/night';

const ROAD_MAX = 400, ROAD_MIN_LEN = 160;
const snap = (v: number, s = 1) => Math.round(v / s) * s;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const same = (a: SitePlan, b: SitePlan) => JSON.stringify(a) === JSON.stringify(b);
/** Encuadre: la calle, los depósitos y las transversales, con lugar para pasar un depósito al otro lado de la calle. */
function fitView(ds: { warehouses: Warehouse[] }, plan: SitePlan) {
  const geo = siteGeo(ds, plan); const hw = mainProf(plan).hw;
  const deep = Math.max(...ds.warehouses.map(W => roadZ(W, hw) + W.layout.building.d / 2 + SITE_BACK));
  const bs = [...ds.warehouses.flatMap(W => siteBoxes(W, geo[W.id])), ...(plan.props ?? []).map(propBox)];
  const xs = [plan.road.from, plan.road.to, ...bs.flatMap(b => [b.x0 - 6, b.x1 + 6])];
  const up = Math.max(deep, ...plan.cross.map(c => c.up), ...bs.map(b => ROAD_Z - b.z0)) + 16, down = Math.max(deep, ...plan.cross.map(c => c.down), ...bs.map(b => b.z1 - ROAD_Z)) + 16;
  const x0 = Math.floor((Math.min(...xs) - 24) / 20) * 20, x1 = Math.ceil((Math.max(...xs) + 24) / 20) * 20;
  return { x0, x1, z0: ROAD_Z - up, z1: ROAD_Z + down };
}
/** Local del predio → plano (mismo giro que la escena: rotation.y). */
const ptW = (g: SiteGeo, x: number, z: number) => ({ x: g.x + x * Math.cos(g.rot) + z * Math.sin(g.rot), z: g.z - x * Math.sin(g.rot) + z * Math.cos(g.rot) });
/** Tramos de una transversal con largo: donde puede apoyarse un depósito. */
const armsOf = (c: PlanCross) => ([[-1, c.up], [1, c.down]] as const).filter(([, l]) => l > 0);

type Sel = { kind: 'site'; id: string } | { kind: 'cross'; id: string } | { kind: 'prop'; id: string } | { kind: 'lamp'; id: string } | { kind: 'road' } | null;
/** largo del brazo del farol (igual que en la escena) */
const LAMP_ARM = 2.6;
const PROP_MIN: Record<PropKind, { w: number; d: number }> = { corporativo: { w: 10, d: 8 }, fabrica: { w: 20, d: 14 }, muralla: { w: 10, d: 0.8 }, pasto: { w: 4, d: 4 }, tanque: { w: 3.4, d: 3.4 }, bobinas: { w: 4, d: 3 }, camiones: { w: 12, d: 22 } };
const PROP_ICON = { corporativo: Building2, fabrica: Factory, muralla: BrickWall, pasto: Sprout, tanque: Droplet, bobinas: Disc, camiones: Truck } as const;
type Drag =
  | { kind: 'site'; id: string; dx: number; dz: number }
  | { kind: 'cross'; id: string; dx: number }
  | { kind: 'arm'; id: string; s: -1 | 1; dx: number; x0: number; free?: boolean }
  | { kind: 'end'; which: 'from' | 'to' }
  /** mover la calle principal: en la escena los depósitos y transversales cuelgan de ella, así que se corre todo lo demás
   *  (edificios del predio) al revés y el encuadre con ellos: en pantalla la calle sigue al mouse y el resto queda quieto */
  | { kind: 'road'; cx: number; cy: number; sc: number; props0: PlanProp[]; vb0: { x0: number; x1: number; z0: number; z1: number } }
  | { kind: 'prop'; id: string; dx: number; dz: number }
  | { kind: 'lamp'; id: string; dx: number; dz: number }
  | { kind: 'psize'; id: string }
  | { kind: 'gate'; id: string };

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
  /** lo que se dibuja: un depósito apoyado en un tramo sin largo vuelve a la principal (igual que en el mapa) */
  const eff = useMemo(() => planOf({ warehouses: ds.warehouses, plan }), [ds.warehouses, plan]);
  const geo = useMemo(() => siteGeo(ds, eff), [ds, eff]);
  const MP = mainProf(plan); const hw = MP.hw; const pave = roundPave(MP), isl = roundIsland(MP);
  const dirty = !same(plan, saved); const isStd = same(plan, defaultPlan(ds));

  /** Cambio con deshacer (un paso por gesto: el arrastre guarda el estado al empezar). */
  const edit = (next: SitePlan, record = true) => { if (record) setHist(h => [...h.slice(-49), plan]); setPlan(next); };
  const undo = () => setHist(h => { if (!h.length) return h; setPlan(h[h.length - 1]); return h.slice(0, -1); });
  // El plano se guarda en el navegador por dirección web: con un archivo se lleva del HTML suelto o de localhost al
  // launcher. Se exporta el plano GUARDADO; el importado entra al editor (se puede deshacer) y se usa al tocar Guardar.
  const notify = useStore(s => s.notify); const fileIn = useRef<HTMLInputElement>(null);
  const exportPlan = () => {
    const now = new Date(); const url = URL.createObjectURL(new Blob([planToFile(saved, now)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = planFileName(now); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Plano exportado: con «Importar plano» lo cargás en otra dirección');
  };
  const importPlan = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > PLAN_MAX_BYTES) { notify('El archivo es demasiado grande para ser un plano del predio.', 'err'); return; }
    const r = planFromFile(await file.text(), ds.warehouses);
    if (!r.ok) { notify(r.error, 'err'); return; }
    edit(r.plan); setSel(null);
    notify('Plano importado: revisalo y tocá Guardar para usarlo en el mapa');
  };
  const upSite = (id: string, p: Partial<PlanSite>, record = true) => edit({ ...plan, sites: { ...plan.sites, [id]: { ...plan.sites[id], ...p } } }, record);
  const upCross = (id: string, p: Partial<PlanCross>, record = true) => edit({ ...plan, cross: plan.cross.map(c => (c.id === id ? { ...c, ...p } : c)) }, record);
  /** Pasa el portón a la izquierda o a la derecha del frente. En la punta de una transversal el depósito queda
   *  quieto y la calle se corre a la otra punta del frente. */
  const setGate = (W: Warehouse, side: 'izq' | 'der', record = true) => moveGate(W, (side === 'izq' ? -1 : 1) * gateMax(W), record);
  /** Corre el portón a lo largo del frente (x local). En la punta de una transversal el depósito queda quieto y la calle lo sigue. */
  const moveGate = (W: Warehouse, lx: number, record = true) => {
    const s = plan.sites[W.id]; const gx = clamp(snap(lx), -gateMax(W), gateMax(W)); if (gx === gateLX(W, s)) return;
    const sites = { ...plan.sites, [W.id]: { ...s, gate: undefined, gateX: gx } };
    const c = s.head && s.street ? plan.cross.find(x => x.id === s.street) : undefined;
    if (!c) { edit({ ...plan, sites }, record); return; }
    const sg = (s.at ?? -1) < 0 ? -1 : 1; // centro = calle + sg·portón: el centro queda, la calle se corre
    edit({ ...plan, sites, cross: plan.cross.map(x => (x.id === c.id ? { ...x, x: clamp(geo[W.id].x - sg * gx, -ROAD_MAX, ROAD_MAX) } : x)) }, record);
  };
  /** Mover una transversal: si un depósito está en su punta, el depósito queda quieto y su portón se desliza por el frente
   *  siguiendo la calle; recién cuando el portón llega a una punta del frente, el depósito acompaña a la calle. */
  const slideCross = (id: string, p: Partial<PlanCross>, record = true) => {
    if (p.x === undefined) { upCross(id, p, record); return; }
    const sites = { ...plan.sites };
    for (const W of ds.warehouses) { const s = eff.sites[W.id]; if (!s.head || s.street !== id) continue;
      const sg = (s.at ?? -1) < 0 ? -1 : 1; sites[W.id] = { ...plan.sites[W.id], gate: undefined, gateX: clamp(Math.round(sg * (geo[W.id].x - p.x)), -gateMax(W), gateMax(W)) }; }
    edit({ ...plan, sites, cross: plan.cross.map(c => (c.id === id ? { ...c, ...p } : c)) }, record);
  };
  const props = plan.props ?? [];
  /** Faroles: sin plan.lamps se muestran los automáticos (esquinas y puntas de calle); al tocar uno (mover, agregar o
   *  quitar) pasan a ser una lista propia del plano. "Automáticos" vuelve a la ubicación sola. */
  const autoLamps = useMemo<PlanLamp[]>(() => { const { lamps: _l, ...rest } = eff; void _l; return lampLayout(rest, geo, ds.warehouses).posts.map((q, i) => ({ id: 'a' + i, x: Math.round(q.x * 10) / 10, z: Math.round(q.z * 10) / 10 })); }, [eff, geo, ds.warehouses]);
  const lamps = plan.lamps ?? autoLamps;
  const setLamps = (list: PlanLamp[], record = true) => edit({ ...plan, lamps: list }, record);
  const addLamp = () => { const id = 'l' + Date.now().toString(36); setLamps([...lamps, { id, x: snap((vb.x0 + vb.x1) / 2), z: ROAD_Z - hw - WALK * 0.72 }]); setSel({ kind: 'lamp', id }); };
  const delLamp = (id: string) => { setLamps(lamps.filter(l => l.id !== id)); setSel(null); };
  const autoLampsOn = () => { const { lamps: _l, ...rest } = plan; void _l; edit(rest); setSel(null); };
  const upProp = (id: string, p: Partial<PlanProp>, record = true) => edit({ ...plan, props: props.map(q => (q.id === id ? { ...q, ...p } : q)) }, record);
  const propOk = (q: PlanProp, list: PlanProp[]) => { const nm = propName(q, list); return !planIssues(ds, { ...plan, props: list }).some(i => i.level === 'error' && i.text.startsWith(nm + ' ')); };
  const NUDGE = Array.from({ length: 31 * 31 }, (_, i) => ({ dx: ((i % 31) - 15) * 2, dz: (Math.floor(i / 31) - 15) * 2 })).sort((a, b) => Math.hypot(a.dx, a.dz) - Math.hypot(b.dx, b.dz));
  /** Gira 90° sobre su centro; si así pisa una calle o un depósito, se corre al lugar libre más cercano (hasta 30). */
  /** Próxima orientación: 90° para todos; el almacén de fábrica da la vuelta completa (frente abajo → izq → arriba → der). */
  const nextRot = (q0: PlanProp) => { const q = { ...q0, flip: propFlip(q0, plan) }; return q.kind !== 'fabrica' ? { rot90: !q.rot90, flip: !!q.flip }
    : !q.rot90 && !q.flip ? { rot90: true, flip: true } : q.rot90 && q.flip ? { rot90: false, flip: true } : !q.rot90 ? { rot90: true, flip: false } : { rot90: false, flip: false }; };
  const rotProp = (q: PlanProp, o = nextRot(q)) => {
    const base = { ...q, rot90: o.rot90 || undefined, flip: q.kind === 'fabrica' ? o.flip : o.flip || undefined }; // el almacén guarda la elección (si no, mira solo a su calle)
    for (const { dx, dz } of NUDGE) { const nq = { ...base, x: q.x + dx, z: q.z + dz }; const list = props.map(x => (x.id === q.id ? nq : x)); if (propOk(nq, list)) { edit({ ...plan, props: list }); return; } }
    upProp(q.id, { rot90: base.rot90, flip: base.flip });
  };
  /** Arrastrar el tanque de un depósito: deja de estar atado a su esquina y pasa a ser un tanque libre del predio. */
  const grabTower = (W: Warehouse) => (e: RPE) => {
    e.stopPropagation(); const g = geo[W.id]; if (!editable || !g.tower) { setSel({ kind: 'site', id: W.id }); return; }
    const b = W.layout.building; const t = ptW(g, (g.tower === 'izq' ? -1 : 1) * (b.w / 2 + TOWER_DX), b.d / 2 + 4); const q = svgPt(e);
    const id = 'p' + Date.now().toString(36); const tank: PlanProp = { id, kind: 'tanque', x: snap(t.x), z: snap(t.z), ...PROP_SIZE.tanque };
    edit({ ...plan, sites: { ...plan.sites, [W.id]: { ...plan.sites[W.id], tower: null } }, props: [...props, tank] });
    (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = { kind: 'prop', id, dx: q.x - tank.x, dz: q.z - tank.z }; setSel({ kind: 'prop', id });
  };
  /** Corre la calle principal (dx, dz): con ella van los depósitos y las transversales; el resto del predio queda donde está. */
  const shiftProps = (list: PlanProp[], dx: number, dz: number) => list.map(q => ({ ...q, x: q.x - dx, z: q.z - dz }));
  const moveRoad = (dx: number, dz: number) => { if (dx || dz) edit({ ...plan, props: shiftProps(props, dx, dz) }); };
  const grabRoad = (e: RPE) => {
    e.stopPropagation(); setSel({ kind: 'road' }); const m = svg.current?.getScreenCTM(); if (!editable || !m) return;
    (e.target as Element).setPointerCapture?.(e.pointerId); setHist(h => [...h.slice(-49), plan]);
    drag.current = { kind: 'road', cx: e.clientX, cy: e.clientY, sc: 1 / m.a, props0: props, vb0: vb };
  };
  const delProp = (id: string) => { edit({ ...plan, props: props.filter(q => q.id !== id) }); setSel(null); };
  /** Agrega un edificio del predio en el primer lugar libre cerca del centro de la vista (arriba de la calle). */
  const addProp = (kind: PropKind, finish?: 'gris') => {
    const id = 'p' + Date.now().toString(36); const sz = { ...PROP_SIZE[kind], ...(finish ? { finish } : {}) };
    const cx = (vb.x0 + vb.x1) / 2, z0 = kind === 'muralla' ? ROAD_Z - hw - WALK - 14 : ROAD_Z - hw - WALK - 8 - sz.d / 2;
    const ok = (p: PlanProp) => !planIssues(ds, { ...plan, props: [...props, p] }).some(i => i.text.startsWith(propName(p, [...props, p])));
    for (let i = 0; i < 160; i++) {
      const p: PlanProp = { id, kind, x: snap(cx + (i % 2 ? 1 : -1) * Math.ceil((i % 40) / 2) * 15), z: snap(z0 - Math.floor(i / 40) * 30), ...sz };
      if (ok(p)) { edit({ ...plan, props: [...props, p] }); setSel({ kind: 'prop', id }); return; }
    }
    edit({ ...plan, props: [...props, { id, kind, x: snap(cx), z: snap(z0), ...sz }] }); setSel({ kind: 'prop', id });
  };

  const svgPt = (e: { clientX: number; clientY: number }) => {
    const el = svg.current; const m = el?.getScreenCTM(); if (!el || !m) return { x: 0, z: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return { x: p.x, z: p.y };
  };
  const start = (d: Drag, s: Sel) => (e: RPE) => {
    e.stopPropagation(); setSel(s); if (!editable) return;
    (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = d; setHist(h => [...h.slice(-49), plan]);
  };
  const move = (e: RPE) => {
    const d = drag.current; if (!d) return;
    if (d.kind === 'road') { const dx = snap((e.clientX - d.cx) * d.sc), dz = snap((e.clientY - d.cy) * d.sc);
      setPlan(p => ({ ...p, props: shiftProps(d.props0, dx, dz) })); setVb({ x0: d.vb0.x0 - dx, x1: d.vb0.x1 - dx, z0: d.vb0.z0 - dz, z1: d.vb0.z1 - dz }); return; }
    const w = svgPt(e);
    if (d.kind === 'site') { const W = ds.warehouses.find(x => x.id === d.id); if (!W) return; const ps = eff.sites[W.id]; const c = ps.head ? plan.cross.find(x => x.id === ps.street) : undefined;
      if (c) { // en la punta: mientras siga a la altura de la punta, se mueve la calle entera con el depósito
        const sg = (ps.at ?? -1) < 0 ? -1 : 1; const hz = ROAD_Z + sg * (sg < 0 ? c.up : c.down) + sg * yardFront(W);
        if (Math.abs(w.z - d.dz - hz) < 45) { upCross(c.id, { x: snap(clamp(w.x - d.dx - sg * gateLX(W, ps), -ROAD_MAX, ROAD_MAX)) }, false); return; }
      }
      upSite(d.id, placeAt(W, w.x - d.dx, w.z - d.dz), false); }
    else if (d.kind === 'gate') { const W = ds.warehouses.find(x => x.id === d.id); if (W) { const g = geo[W.id]; const dX = w.x - g.x, dZ = w.z - g.z;
      const lx = dX * Math.cos(g.rot) - dZ * Math.sin(g.rot); moveGate(W, lx, false); } }
    else if (d.kind === 'prop') upProp(d.id, { x: snap(clamp(w.x - d.dx, -ROAD_MAX - 100, ROAD_MAX + 100)), z: snap(clamp(w.z - d.dz, ROAD_Z - 330, ROAD_Z + 330)) }, false);
    else if (d.kind === 'lamp') setLamps(lamps.map(l => (l.id === d.id ? { ...l, x: snap(clamp(w.x - d.dx, -ROAD_MAX - 100, ROAD_MAX + 100), 0.5), z: snap(clamp(w.z - d.dz, ROAD_Z - 330, ROAD_Z + 330), 0.5) } : l)), false);
    else if (d.kind === 'psize') { const q = props.find(x => x.id === d.id); if (q) { const m = PROP_MIN[q.kind];
      const ax = Math.abs(w.x - q.x) * 2, az = Math.abs(w.z - q.z) * 2; const along = q.rot90 ? az : ax, across = q.rot90 ? ax : az;
      upProp(q.id, q.kind === 'muralla' ? { w: snap(clamp(along, m.w, 600)) } : { w: snap(clamp(along, m.w, 300)), d: snap(clamp(across, m.d, 300)) }, false); } }
    else if (d.kind === 'cross') slideCross(d.id, { x: snap(clamp(w.x - d.dx, -ROAD_MAX, ROAD_MAX)) }, false);
    else if (d.kind === 'arm') { const len = snap(clamp(d.s * (w.z - ROAD_Z), 0, 230), 5);
      // de costado (pasado un margen, para no correrla sin querer al estirarla) también mueve la calle
      if (!d.free && Math.abs(w.x - d.x0) > 4) d.free = true; const x = d.free ? { x: snap(clamp(w.x - d.dx, -ROAD_MAX, ROAD_MAX)) } : {};
      slideCross(d.id, { ...x, ...(d.s < 0 ? { up: len < 15 ? 0 : len } : { down: len < 15 ? 0 : len }) }, false); }
    else { const r = plan.road; const v = snap(clamp(w.x, -ROAD_MAX, ROAD_MAX), 5);
      edit({ ...plan, road: d.which === 'from' ? { ...r, from: Math.min(v, r.to - ROAD_MIN_LEN) } : { ...r, to: Math.max(v, r.from + ROAD_MIN_LEN) } }, false); }
  };
  /** Ubicación más cercana para el centro (cx, cz): la principal (arriba o abajo) o un tramo de transversal (a su
   *  izquierda o derecha). La calle actual tiene preferencia (6 u) para que no salte de una a otra en el límite. */
  const placeAt = (W: Warehouse, cx: number, cz: number): Partial<PlanSite> => {
    const cur = eff.sites[W.id].street ?? 'main'; const rzM = roadZ(W, hw), rzC = roadZ(W, CROSS.hw);
    let best: { score: number; p: Partial<PlanSite> } = { score: Math.abs(Math.abs(cz - ROAD_Z) - rzM) - (cur === 'main' ? 6 : 0), p: { street: undefined, at: undefined, cside: undefined, head: undefined, x: snap(clamp(cx, -ROAD_MAX, ROAD_MAX)), side: cz < ROAD_Z ? 'arriba' : 'abajo' } };
    for (const c of plan.cross) for (const [sg, len] of armsOf(c)) {
      const at = cz - ROAD_Z; if (sg * at < 0 || Math.abs(at) > len + 10) continue;
      const score = Math.abs(Math.abs(cx - c.x) - rzC) - (cur === c.id ? 6 : 0);
      if (score < best.score) best = { score, p: { street: c.id, head: undefined, cside: cx < c.x ? 'izq' : 'der', at: snap(clamp(at, sg < 0 ? -len : 0, sg < 0 ? 0 : len)) } };
    }
    // en la punta de un tramo: el depósito queda más allá del final de la calle, con el portón de frente a ella
    for (const c of plan.cross) for (const [sg, len] of armsOf(c)) {
      const tip = ROAD_Z + sg * len; const hx = c.x + sg * gateLX(W, eff.sites[W.id]), hz = tip + sg * yardFront(W);
      const dist = Math.hypot(cx - hx, cz - hz); if (dist > 45) continue;
      const score = dist * 0.5 - 3 - (cur === c.id && eff.sites[W.id].head ? 6 : 0);
      if (score < best.score) best = { score, p: { street: c.id, head: true, cside: undefined, at: sg } };
    }
    return best.p;
  };
  const end = () => { if (drag.current) { drag.current = null; setVb(fitView(ds, plan)); } };

  const addCross = () => {
    // primer hueco libre cerca del centro de la calle
    const r = plan.road; const cands = Array.from({ length: 80 }, (_, i) => snap((r.from + r.to) / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 10));
    const id = 'c' + Date.now().toString(36);
    for (const x of cands) { const next = { ...plan, cross: [...plan.cross, { id, x, up: 120, down: 0 }] }; if (!planIssues(ds, next).some(i => i.level === 'error' && i.text.includes('transversal'))) { edit(next); setSel({ kind: 'cross', id }); return; } }
    edit({ ...plan, cross: [...plan.cross, { id, x: snap((r.from + r.to) / 2), up: 120, down: 0 }] }); setSel({ kind: 'cross', id });
  };
  // al quitar una transversal, los depósitos que daban a ella vuelven a la principal
  const delCross = (id: string) => { edit({ ...plan, cross: plan.cross.filter(c => c.id !== id), sites: Object.fromEntries(Object.entries(plan.sites).map(([k, v]) => [k, v.street === id ? { x: v.x, side: v.side, tower: v.tower, gate: v.gate, gateX: v.gateX } : v])) }); setSel(null); };
  /** Pasar un depósito a la principal o a una transversal (a mitad de su tramo más largo, del lado donde está). */
  const moveTo = (W: Warehouse, street: string) => {
    if (street === 'main') { const g = geo[W.id]; upSite(W.id, { street: undefined, at: undefined, cside: undefined, head: undefined, x: snap(clamp(g.street === 'main' ? plan.sites[W.id].x : g.x, -ROAD_MAX, ROAD_MAX)) }); return; }
    const c = plan.cross.find(x => x.id === street); if (!c) return; const up = c.up >= c.down;
    upSite(W.id, { street, head: undefined, cside: geo[W.id].x < c.x ? 'izq' : 'der', at: snap(up ? -c.up * 0.6 : c.down * 0.6, 5) });
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!editable || !sel) return; const k = e.shiftKey ? 10 : 1;
    if (sel.kind === 'road') { const mx = e.key === 'ArrowLeft' ? -k : e.key === 'ArrowRight' ? k : 0, mz = e.key === 'ArrowUp' ? -k : e.key === 'ArrowDown' ? k : 0;
      if (mx || mz) { e.preventDefault(); moveRoad(mx, mz); } return; }
    if (sel.kind === 'lamp') { const l = lamps.find(x => x.id === sel.id); if (!l) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); delLamp(l.id); return; }
      const mx = e.key === 'ArrowLeft' ? -k : e.key === 'ArrowRight' ? k : 0, mz = e.key === 'ArrowUp' ? -k : e.key === 'ArrowDown' ? k : 0;
      if (mx || mz) { e.preventDefault(); setLamps(lamps.map(x => (x.id === l.id ? { ...x, x: x.x + mx, z: x.z + mz } : x))); } return; }
    if (sel.kind === 'prop') { const q = props.find(x => x.id === sel.id); if (!q) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); delProp(q.id); return; }
      if ((e.key === 'r' || e.key === 'R') && q.kind !== 'tanque') { e.preventDefault(); rotProp(q); return; }
      const mx = e.key === 'ArrowLeft' ? -k : e.key === 'ArrowRight' ? k : 0, mz = e.key === 'ArrowUp' ? -k : e.key === 'ArrowDown' ? k : 0;
      if (mx || mz) { e.preventDefault(); upProp(q.id, { x: q.x + mx, z: q.z + mz }); } return; }
    const dx = e.key === 'ArrowLeft' ? -k : e.key === 'ArrowRight' ? k : 0;
    const ps = sel.kind === 'site' ? eff.sites[sel.id] : undefined;
    if (ps?.street && ps.head) { // en la punta: arriba/abajo pasan al tramo de ese lado (si tiene largo)
      const c = plan.cross.find(x => x.id === ps.street); const sg = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (c && sg && (sg < 0 ? c.up : c.down) > 0) { e.preventDefault(); upSite(sel.id, { at: sg }); }
      if (c && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); upCross(c.id, { x: c.x + (e.key === 'ArrowLeft' ? -k : k) }); } return;
    }
    if (ps?.street) { // sobre una transversal: arriba/abajo la corren por la calle; izquierda/derecha cambian de lado
      const dz = e.key === 'ArrowUp' ? -k : e.key === 'ArrowDown' ? k : 0;
      if (dz) { e.preventDefault(); upSite(sel.id, { at: (ps.at ?? 0) + dz }); return; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); upSite(sel.id, { cside: e.key === 'ArrowLeft' ? 'izq' : 'der' }); }
      return;
    }
    if (sel.kind === 'site' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); upSite(sel.id, { side: e.key === 'ArrowUp' ? 'arriba' : 'abajo' }); return; }
    if (!dx) { if (sel.kind === 'cross' && (e.key === 'Delete' || e.key === 'Backspace')) delCross(sel.id); return; }
    e.preventDefault();
    if (sel.kind === 'site') upSite(sel.id, { x: plan.sites[sel.id].x + dx }); else slideCross(sel.id, { x: plan.cross.find(c => c.id === sel.id)!.x + dx });
  };

  const bad = (W: Warehouse) => errors.some(i => i.text.includes(W.name));
  const { from, to } = plan.road;
  const selW = sel?.kind === 'site' ? ds.warehouses.find(w => w.id === sel.id) : undefined;
  const selC = sel?.kind === 'cross' ? plan.cross.find(c => c.id === sel.id) : undefined;
  const selP = sel?.kind === 'prop' ? props.find(q => q.id === sel.id) : undefined;
  const selL = sel?.kind === 'lamp' ? lamps.find(l => l.id === sel.id) : undefined;
  const badP = (q: PlanProp) => errors.some(i => i.text.startsWith(propName(q, props) + ' '));
  const num = (v: string, d: number) => (v.trim() === '' || !Number.isFinite(+v) ? d : +v);

  return (
    <Card title="Plano del predio" sub="Vista desde arriba del mapa 3D. Arrastrá los depósitos y las calles; el mapa y la simulación usan este plano al guardar. Medidas de escena, no reales. Vale para DEMO y para datos reales."
      right={<div className="flex items-center gap-2">
        <Btn small kind="ghost" onClick={exportPlan} title={'Exportar plano\nDescarga el plano guardado en un archivo, para llevarlo a otra dirección web'}><Download size={14} />Exportar plano</Btn>
        {editable && <>
          <Btn small kind="ghost" onClick={() => fileIn.current?.click()} title={'Importar plano\nCarga un archivo exportado. Se ve en el editor y se usa en el mapa al tocar Guardar'}><Upload size={14} />Importar plano</Btn>
          <input ref={fileIn} type="file" accept=".json,application/json" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void importPlan(f); }} />
        </>}
        {editable && <Btn small kind="ghost" onClick={undo} disabled={!hist.length} title="Deshacer el último cambio"><Undo2 size={14} />Deshacer</Btn>}
        {editable && <Btn small onClick={() => { edit(defaultPlan(ds)); setSel(null); }} disabled={isStd} title="Volver a la ubicación estándar"><RotateCcw size={14} />Estándar</Btn>}
        {editable && <Btn small onClick={() => { setPlan(saved); setHist([]); }} disabled={!dirty}>Descartar</Btn>}
        {editable && <Btn small kind="primary" onClick={() => savePlan(isStd ? null : plan)} disabled={!dirty || errors.length > 0} title={errors.length ? 'Corregí los errores para poder guardar' : undefined}><Save size={14} />Guardar</Btn>}
        <Btn small onClick={() => go('mapa')} title={dirty ? 'Los cambios sin guardar no se ven en el mapa' : undefined}>Ver en el mapa<ArrowRight size={14} /></Btn>
      </div>}>
      <div className="grid grid-cols-[1fr_290px] gap-4 max-lg:grid-cols-1">
        <div className="relative self-start overflow-hidden rounded-2xl bg-[#EEF1F6] ring-1 ring-ink-200">
          <svg ref={svg} viewBox={`${vb.x0} ${vb.z0} ${vb.x1 - vb.x0} ${vb.z1 - vb.z0}`} className="block h-[600px] w-full touch-none max-lg:h-[520px] select-none outline-none" tabIndex={0} onKeyDown={onKey}
            onPointerMove={move} onPointerUp={end} onPointerCancel={end} onPointerDown={() => setSel(null)} role="application" aria-label="Plano del predio">
            <Grid vb={vb} />
            {/* calle principal */}
            <g onPointerDown={grabRoad} className={editable ? 'cursor-move' : 'cursor-pointer'}>
              <rect x={from} y={ROAD_Z - hw - WALK} width={to - from} height={2 * (hw + WALK)} fill="#F7F8FB" />
              <rect x={from} y={ROAD_Z - hw} width={to - from} height={2 * hw} fill={sel?.kind === 'road' ? '#AFC2EE' : '#C9D0EA'} />
              {MP.med ? <>
                <rect x={from + 4} y={ROAD_Z - MP.med / 2} width={to - from - 8} height={MP.med} fill="#F7F8FB" />
                {[-1, 1].map(k => <line key={k} x1={from + 10} x2={to - 10} y1={ROAD_Z + k * (MP.med / 2 + (hw - MP.med / 2) / 2)} y2={ROAD_Z + k * (MP.med / 2 + (hw - MP.med / 2) / 2)} stroke="#fff" strokeWidth={0.4} strokeDasharray="3 3" />)}
              </> : <line x1={from + 10} x2={to - 10} y1={ROAD_Z} y2={ROAD_Z} stroke="#fff" strokeWidth={0.5} strokeDasharray="3 3" />}
            </g>
            {/* calles transversales */}
            {plan.cross.map(c => { const on = sel?.kind === 'cross' && sel.id === c.id;
              return <g key={c.id}>
                {armsOf(c).filter(([, l]) => l > hw).map(([s, l]) => <rect key={s} x={c.x - CROSS_W / 2 - WALK} y={s < 0 ? ROAD_Z - l : ROAD_Z + hw} width={CROSS_W + 2 * WALK} height={l - hw} fill="#F7F8FB" />)}
                {armsOf(c).filter(([, l]) => l > hw).map(([s, l]) => <rect key={'h' + s} x={c.x - CROSS_W / 2 - 6} y={s < 0 ? ROAD_Z - l : ROAD_Z + hw} width={CROSS_W + 12} height={l - hw} fill="transparent"
                  className={editable ? 'cursor-ew-resize' : 'cursor-pointer'} onPointerDown={e => start({ kind: 'cross', id: c.id, dx: svgPt(e).x - c.x }, { kind: 'cross', id: c.id })(e)} />)}
                {armsOf(c).filter(([, l]) => l > hw).map(([s, l]) => <rect key={'r' + s} x={c.x - CROSS_W / 2} y={s < 0 ? ROAD_Z - l : ROAD_Z + hw - 0.3} width={CROSS_W} height={l - hw + 0.3} fill={on ? '#AFC2EE' : '#C9D0EA'}
                  className={editable ? 'cursor-ew-resize' : 'cursor-pointer'} onPointerDown={e => start({ kind: 'cross', id: c.id, dx: svgPt(e).x - c.x }, { kind: 'cross', id: c.id })(e)} />)}
                {c.round && <g className={editable ? 'cursor-ew-resize' : 'cursor-pointer'} onPointerDown={e => start({ kind: 'cross', id: c.id, dx: svgPt(e).x - c.x }, { kind: 'cross', id: c.id })(e)}>
                  <title>Rotonda</title>
                  <circle cx={c.x} cy={ROAD_Z} r={pave} fill={on ? '#AFC2EE' : '#C9D0EA'} />
                  <circle cx={c.x} cy={ROAD_Z} r={pave - 0.6} fill="none" stroke="#fff" strokeWidth={0.4} />
                  <circle cx={c.x} cy={ROAD_Z} r={isl} fill="#D6DBE3" stroke="#F2F4F7" strokeWidth={0.7} />
                </g>}
              </g>; })}
            {/* edificios del predio (debajo de los depósitos: se ven las superposiciones) */}
            {[...props].sort((a, b) => Number(b.kind === 'pasto') - Number(a.kind === 'pasto')).map(q => <PropShape key={q.id} q={q} plan={plan} name={propName(q, props)} sel={sel?.kind === 'prop' && sel.id === q.id} bad={badP(q)} editable={editable}
              onDown={e => { const w = svgPt(e); start({ kind: 'prop', id: q.id, dx: w.x - q.x, dz: w.z - q.z }, { kind: 'prop', id: q.id })(e); }}
              onSize={start({ kind: 'psize', id: q.id }, { kind: 'prop', id: q.id })} onRot={e => { e.stopPropagation(); if (editable) rotProp(q); }} />)}
            {/* depósitos */}
            {ds.warehouses.map(W => <SiteShape key={W.id} W={W} g={geo[W.id]} sel={sel?.kind === 'site' && sel.id === W.id} bad={bad(W)} editable={editable}
              onDown={e => { const q = svgPt(e); start({ kind: 'site', id: W.id, dx: q.x - geo[W.id].x, dz: q.z - geo[W.id].z }, { kind: 'site', id: W.id })(e); }}
              onGate={start({ kind: 'gate', id: W.id }, { kind: 'site', id: W.id })} onTower={grabTower(W)} />)}
            {/* faroles: base, brazo hacia su calle y cabezal */}
            {lamps.map(l => { const a = lampArm(eff, l.x, l.z); const on = selL?.id === l.id; const k = (vb.x1 - vb.x0) / 900; const arm = Math.max(LAMP_ARM, 9 * k);
              return <g key={l.id} className={editable ? 'cursor-move' : 'cursor-pointer'} onPointerDown={e => { const q = svgPt(e); start({ kind: 'lamp', id: l.id, dx: q.x - l.x, dz: q.z - l.z }, { kind: 'lamp', id: l.id })(e); }}>
                <title>Farol (arrastralo para moverlo)</title>
                <circle cx={l.x} cy={l.z} r={9 * k} fill="transparent" />
                <line x1={l.x} y1={l.z} x2={l.x + a.dx * arm} y2={l.z + a.dz * arm} stroke={on ? '#0D5B83' : '#64748B'} strokeWidth={1.6 * k} strokeLinecap="round" />
                <circle cx={l.x + a.dx * arm} cy={l.z + a.dz * arm} r={3.4 * k} fill="#FBBF24" stroke={on ? '#0D5B83' : '#B45309'} strokeWidth={1 * k} />
                <circle cx={l.x} cy={l.z} r={(on ? 4 : 3) * k} fill="#fff" stroke={on ? '#0D5B83' : '#64748B'} strokeWidth={(on ? 2 : 1.3) * k} />
              </g>; })}
            {/* círculos de la transversal elegida: encima de todo (el portón de un depósito en su punta no los tapa) */}
                {selC && editable && ([-1, 1] as const).map(s => { const c = selC; const l = s < 0 ? c.up : c.down; const z = ROAD_Z + s * Math.max(l, 14);
                  return <Handle key={s} x={c.x} z={z} cursor="move" title={s < 0 ? 'Largo hacia arriba (y de costado, mueve la calle)' : 'Largo hacia abajo (y de costado, mueve la calle)'} onDown={e => { const q = svgPt(e); start({ kind: 'arm', id: c.id, s, dx: q.x - c.x, x0: q.x }, { kind: 'cross', id: c.id })(e); }} />; })}
            {/* extremos de la calle: por ahí entran y salen los camiones */}
            {(['from', 'to'] as const).map(k => { const x = plan.road[k]; const s = k === 'from' ? 1 : -1;
              return <g key={k}>
                <path d={`M ${x + s * 14} ${ROAD_Z - MP.lane} l ${-s * 7} 0 m ${s * 2.5} -2.2 l ${-s * 2.5} 2.2 l ${s * 2.5} 2.2`} stroke="#0D5B83" strokeWidth={0.8} fill="none" opacity={0.7} />
                <path d={`M ${x + s * 7} ${ROAD_Z + MP.lane} l ${s * 7} 0 m ${-s * 2.5} -2.2 l ${s * 2.5} 2.2 l ${-s * 2.5} 2.2`} stroke="#0D5B83" strokeWidth={0.8} fill="none" opacity={0.7} />
                {editable && <Handle x={x} z={ROAD_Z} cursor="ew-resize" title="Extremo de la calle: entrada y salida de camiones" onDown={start({ kind: 'end', which: k }, { kind: 'road' })} />}
              </g>; })}
            <text x={vb.x0 + 6} y={vb.z0 + 10} fontSize={6.5} fill="#64748B" fontWeight={700}>ARRIBA DE LA CALLE</text>
            <text x={vb.x0 + 6} y={vb.z1 - 6} fontSize={6.5} fill="#64748B" fontWeight={700}>ABAJO DE LA CALLE</text>
          </svg>
          <div className="pointer-events-none absolute bottom-2 right-3 rounded-lg bg-white/90 px-2 py-1 text-[10.5px] text-ink-500 ring-1 ring-ink-200">Cuadrícula: 20 · flechas para mover el elegido (Mayús = de a 10)</div>
        </div>

        <div className="space-y-3">
          {selW && (() => { const s = eff.sites[selW.id]; const c = s.street ? plan.cross.find(x => x.id === s.street) : undefined;
            const streets = [{ id: 'main', label: 'Principal' }, ...plan.cross.filter(x => armsOf(x).length).map(x => ({ id: x.id, label: `Transversal ${plan.cross.indexOf(x) + 1}` }))];
            const at = s.at ?? 0; const tramo = at < 0 ? 'arriba' : 'abajo';
            return <div className="space-y-3 rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-200">
            <div className="text-[13px] font-bold text-ink-900">{selW.name}</div>
            <Grp label="Calle a la que da el portón"><Seg<string> value={c ? c.id : 'main'} onChange={v => editable && moveTo(selW, v)} options={streets} /></Grp>
            {c && <Grp label="Ubicación sobre la transversal"><Seg<'costado' | 'punta'> value={s.head ? 'punta' : 'costado'} onChange={v => { if (!editable || (v === 'punta') === !!s.head) return;
              if (v === 'punta') upSite(selW.id, { head: true, cside: undefined, at: at < 0 || !c.down ? -1 : 1 }); else { const len = at < 0 ? c.up : c.down; upSite(selW.id, { head: undefined, cside: 'der', at: (at < 0 ? -1 : 1) * snap(len * 0.6, 5) }); } }}
              options={[{ id: 'costado', label: 'Al costado' }, { id: 'punta', label: 'En la punta' }]} /></Grp>}
            {c && s.head ? <>
              <Grp label="Tramo"><Seg<PlanSide> value={tramo} onChange={v => { if (!editable || v === tramo) return; if ((v === 'arriba' ? c.up : c.down) > 0) upSite(selW.id, { at: v === 'arriba' ? -1 : 1 }); }}
                options={[{ id: 'arriba', label: 'Arriba' }, { id: 'abajo', label: 'Abajo' }]} /></Grp>
              <Row label="Posición de la calle a lo largo de la principal"><input type="number" step={1} disabled={!editable} value={c.x} onChange={e => slideCross(c.id, { x: clamp(num(e.target.value, c.x), -ROAD_MAX, ROAD_MAX) })} className={inputCls} /></Row>
              <Row label="Largo de la transversal (lleva al portón)"><input type="number" step={5} min={0} disabled={!editable} value={at < 0 ? c.up : c.down} onChange={e => { const v = clamp(num(e.target.value, at < 0 ? c.up : c.down), 0, 230); upCross(c.id, at < 0 ? { up: v } : { down: v }); }} className={inputCls} /></Row>
            </> : c ? <>
              <Grp label="Lado de la transversal"><Seg<'izq' | 'der'> value={s.cside ?? 'izq'} onChange={v => editable && upSite(selW.id, { cside: v })} options={[{ id: 'izq', label: 'Izquierda' }, { id: 'der', label: 'Derecha' }]} /></Grp>
              <Grp label="Tramo"><Seg<PlanSide> value={tramo} onChange={v => { if (!editable || v === tramo) return; const len = v === 'arriba' ? c.up : c.down; if (len > 0) upSite(selW.id, { at: (v === 'arriba' ? -1 : 1) * Math.min(Math.abs(at) || len * 0.6, len) }); }}
                options={[{ id: 'arriba', label: 'Arriba' }, { id: 'abajo', label: 'Abajo' }]} /></Grp>
              <Row label="Distancia desde la calle principal"><input type="number" step={1} min={0} disabled={!editable} value={Math.abs(at)} onChange={e => { const len = at < 0 ? c.up : c.down; upSite(selW.id, { at: (at < 0 ? -1 : 1) * clamp(num(e.target.value, Math.abs(at)), 0, len) }); }} className={inputCls} /></Row>
            </> : <>
              <Grp label="Lado de la calle"><Seg<PlanSide> value={s.side} onChange={v => editable && upSite(selW.id, { side: v })} options={[{ id: 'arriba', label: 'Arriba' }, { id: 'abajo', label: 'Abajo' }]} /></Grp>
              <Row label="Posición a lo largo de la calle"><input type="number" step={1} disabled={!editable} value={s.x} onChange={e => upSite(selW.id, { x: clamp(num(e.target.value, s.x), -ROAD_MAX, ROAD_MAX) })} className={inputCls} /></Row>
            </>}
            <Grp label="Portón (mirando el depósito desde su calle)"><Seg<'izq' | 'der'> value={gateLX(selW, s) < 0 ? 'izq' : 'der'} onChange={v => editable && setGate(selW, v)} options={[{ id: 'izq', label: 'A la izquierda' }, { id: 'der', label: 'A la derecha' }]} /></Grp>
            <Grp label="Tanque de agua"><Seg<'no' | 'izq' | 'der'> value={s.tower ?? 'no'} onChange={v => editable && upSite(selW.id, { tower: v === 'no' ? null : v })} options={[{ id: 'no', label: 'Sin' }, { id: 'izq', label: 'Izquierda' }, { id: 'der', label: 'Derecha' }]} /></Grp>
            <p className="text-[11.5px] text-ink-500">{c && s.head ? 'En la punta: la calle termina en el portón y los camiones llegan de frente por la transversal. Arrastrá el depósito de costado (o flechas izquierda/derecha) para correr la calle entera con él.' : c ? 'Girado 90°: el portón mira a la transversal y sus camiones entran y salen por la punta de ese tramo.' : 'El portón siempre queda hacia la calle.'} Tanque y portón: izquierda y derecha mirando el depósito desde su calle; el tanque también se arrastra en el plano para ponerlo donde quieras. El portón también se arrastra a la otra punta del frente.</p>
          </div>; })()}
          {selC && <div className="space-y-3 rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-200">
            <div className="flex items-center justify-between"><span className="text-[13px] font-bold text-ink-900">Calle transversal {plan.cross.indexOf(selC) + 1}</span>
              {editable && <Btn small kind="ghost" onClick={() => delCross(selC.id)}><Trash2 size={14} />Quitar</Btn>}</div>
            <Row label="Posición a lo largo de la calle"><input type="number" disabled={!editable} value={selC.x} onChange={e => slideCross(selC.id, { x: clamp(num(e.target.value, selC.x), -ROAD_MAX, ROAD_MAX) })} className={inputCls} /></Row>
            <div className="grid grid-cols-2 gap-2">
              <Row label="Largo hacia arriba"><input type="number" min={0} step={5} disabled={!editable} value={selC.up} onChange={e => upCross(selC.id, { up: clamp(num(e.target.value, selC.up), 0, 230) })} className={inputCls} /></Row>
              <Row label="Largo hacia abajo"><input type="number" min={0} step={5} disabled={!editable} value={selC.down} onChange={e => upCross(selC.id, { down: clamp(num(e.target.value, selC.down), 0, 230) })} className={inputCls} /></Row>
            </div>
            <Grp label="Cruce con la principal"><Seg<'simple' | 'rotonda'> value={selC.round ? 'rotonda' : 'simple'} onChange={v => editable && upCross(selC.id, { round: v === 'rotonda' || undefined })} options={[{ id: 'simple', label: 'Simple' }, { id: 'rotonda', label: 'Rotonda' }]} /></Grp>
            <p className="text-[11.5px] text-ink-500">Para correrla, arrastrá la calle o sus círculos de costado (o flechas izquierda/derecha). 0 = no sigue para ese lado. Un depósito puede dar a esta calle (girado 90°). En una rotonda los camiones van más despacio y la rodean en sentido contrario al reloj.</p>
          </div>}
          {selP && (() => { const m = PROP_MIN[selP.kind]; const wall = selP.kind === 'muralla';
            return <div className="space-y-3 rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-200">
              <div className="flex items-center justify-between"><span className="text-[13px] font-bold text-ink-900">{propName(selP, props)}</span>
                {editable && <Btn small kind="ghost" onClick={() => delProp(selP.id)}><Trash2 size={14} />Quitar</Btn>}</div>
              {selP.kind === 'tanque' ? <p className="text-[11.5px] text-ink-500">Tanque de agua con la marca ALAS. Arrastralo adonde quieras; no puede quedar sobre una calle ni sobre un depósito.</p> : <>
              <div className="grid grid-cols-2 gap-2">
                <Row label={wall ? 'Largo' : 'Ancho'}><input type="number" step={1} min={m.w} disabled={!editable} value={selP.w} onChange={e => upProp(selP.id, { w: clamp(num(e.target.value, selP.w), m.w, wall ? 600 : 300) })} className={inputCls} /></Row>
                {!wall && <Row label="Profundidad"><input type="number" step={1} min={m.d} disabled={!editable} value={selP.d} onChange={e => upProp(selP.id, { d: clamp(num(e.target.value, selP.d), m.d, 300) })} className={inputCls} /></Row>}
              </div>
              {wall && <Grp label="Terminación"><Seg<'ladrillo' | 'gris'> value={selP.finish === 'gris' ? 'gris' : 'ladrillo'} onChange={v => editable && upProp(selP.id, { finish: v === 'gris' ? 'gris' : undefined })} options={[{ id: 'ladrillo', label: 'Ladrillo visto' }, { id: 'gris', label: 'Gris' }]} /></Grp>}
              {selP.kind === 'fabrica'
                ? <Grp label="Frente (muelles y patio) hacia"><Seg<'ab' | 'iz' | 'ar' | 'de'> value={selP.rot90 ? (propFlip(selP, plan) ? 'iz' : 'de') : propFlip(selP, plan) ? 'ar' : 'ab'} onChange={v => editable && rotProp(selP, { rot90: v === 'iz' || v === 'de', flip: v === 'iz' || v === 'ar' })} options={[{ id: 'ab', label: 'Abajo' }, { id: 'iz', label: 'Izquierda' }, { id: 'ar', label: 'Arriba' }, { id: 'de', label: 'Derecha' }]} /></Grp>
                : <Grp label="Orientación"><Seg<'h' | 'v'> value={selP.rot90 ? 'v' : 'h'} onChange={v => editable && (v === 'v') !== !!selP.rot90 && rotProp(selP, { rot90: v === 'v', flip: !!selP.flip })} options={[{ id: 'h', label: wall ? 'Horizontal' : 'Normal' }, { id: 'v', label: wall ? 'Vertical' : 'Girado 90°' }]} /></Grp>}
              <p className="text-[11.5px] text-ink-500">{wall ? 'Donde la muralla cruza una calle se abre sola con un portón. Puede cerrar el predio por delante de los edificios.' : (selP.kind === 'pasto' ? 'Cantero de pasto: puede ir debajo o al lado de otros edificios del predio. ' : '') + (selP.kind === 'camiones' ? 'Dos camiones playos estacionados: uno con atados de chapas y otro con 5 bobinas grandes. Van a lo largo del lado más largo. ' : '') + (selP.kind === 'fabrica' ? 'El frente (muelles, camiones y acopio de caños y chapas) conviene que mire a su calle. ' : '') + 'Arrastralo para moverlo; el círculo de abajo cambia su tamaño y el azul de arriba lo gira 90° (tecla R). Si al girar pisa algo, se corre al lugar libre más cercano. No puede quedar sobre una calle ni sobre un depósito.'}</p>
            </>}</div>; })()}
          {selL && <div className="space-y-3 rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-200">
            <div className="flex items-center justify-between"><span className="text-[13px] font-bold text-ink-900">Farol</span>
              {editable && <Btn small kind="ghost" onClick={() => delLamp(selL.id)}><Trash2 size={14} />Quitar</Btn>}</div>
            <div className="grid grid-cols-2 gap-2">
              <Row label="Posición x"><input type="number" step={1} disabled={!editable} value={selL.x} onChange={e => setLamps(lamps.map(l => (l.id === selL.id ? { ...l, x: num(e.target.value, l.x) } : l)))} className={inputCls} /></Row>
              <Row label="Posición z"><input type="number" step={1} disabled={!editable} value={selL.z} onChange={e => setLamps(lamps.map(l => (l.id === selL.id ? { ...l, z: num(e.target.value, l.z) } : l)))} className={inputCls} /></Row>
            </div>
            <p className="text-[11.5px] text-ink-500">Arrastralo (o flechas, Mayús = de a 10) para moverlo; Suprimir lo quita. El brazo apunta solo a la calle más cercana. Se enciende de noche.</p>
          </div>}
          {sel?.kind === 'road' && <div className="space-y-3 rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-200">
            <div className="text-[13px] font-bold text-ink-900">Calle principal</div>
            <div className="grid grid-cols-2 gap-2">
              <Row label="Extremo izquierdo"><input type="number" step={5} disabled={!editable} value={from} onChange={e => edit({ ...plan, road: { ...plan.road, from: clamp(num(e.target.value, from), -ROAD_MAX, to - ROAD_MIN_LEN) } })} className={inputCls} /></Row>
              <Row label="Extremo derecho"><input type="number" step={5} disabled={!editable} value={to} onChange={e => edit({ ...plan, road: { ...plan.road, to: clamp(num(e.target.value, to), from + ROAD_MIN_LEN, ROAD_MAX) } })} className={inputCls} /></Row>
            </div>
            {editable && <Grp label="Mover la calle (con sus depósitos y transversales)"><div className="flex flex-wrap gap-1.5">
              {([['↑ Arriba', 0, -5], ['↓ Abajo', 0, 5], ['← Izquierda', -5, 0], ['→ Derecha', 5, 0]] as const).map(([t, x, z]) => <Btn key={t} small onClick={() => moveRoad(x, z)}>{t}</Btn>)}
            </div></Grp>}
            <Grp label="Carriles"><Seg<'2' | '4'> value={plan.road.lanes === 4 ? '4' : '2'} onChange={v => editable && edit({ ...plan, road: { ...plan.road, lanes: v === '4' ? 4 : undefined } })} options={[{ id: '2', label: '2 carriles' }, { id: '4', label: 'Avenida 4 carriles' }]} /></Grp>
            <p className="text-[11.5px] text-ink-500">Arrastrá la calle (o usá las flechas del teclado, Shift = de a 10) para moverla: los depósitos y las transversales van con ella; el corporativo, la fábrica, la muralla y lo demás del predio quedan en su lugar. Los camiones entran y salen del mapa por los extremos: el depósito de la izquierda usa el extremo izquierdo y el de la derecha, el derecho (uno sobre una transversal usa la punta de su tramo). En la avenida el cantero central se abre frente a cada portón y en los cruces.</p>
          </div>}
          {!sel && <div className="rounded-2xl bg-ink-50 p-3 text-[12px] text-ink-600 ring-1 ring-ink-200">
            <div className="mb-1.5 text-[13px] font-bold text-ink-900">Cómo se usa</div>
            <ul className="list-disc space-y-1 pl-4">
              <li>Arrastrá un depósito a lo largo de la calle, al otro lado para ponerlo abajo, junto a una transversal para girarlo 90° o más allá de su punta para que la calle termine en su portón.</li>
              <li>Agregá el edificio corporativo, el almacén de fábrica o la muralla con los botones de abajo; la muralla se abre con un portón donde la cruza una calle.</li>
              <li>Arrastrá una calle transversal para moverla; elegila y estirá sus puntas.</li>
              <li>Arrastrá la calle principal para moverla (van con ella sus depósitos y transversales); los círculos en sus puntas cambian su largo.</li>
              <li>Faroles: arrastralos para moverlos, agregá con el botón Farol y quitá con Suprimir. "Faroles automáticos" los vuelve a las esquinas.</li>
              <li>Tocá un elemento para ver y escribir sus valores: carriles de la principal, rotonda en un cruce.</li>
            </ul>
          </div>}
          {editable && <div className="flex flex-wrap gap-2">
            <Btn small onClick={addCross}><Plus size={14} />Calle transversal</Btn>
            {(['corporativo', 'fabrica', 'muralla', 'pasto', 'bobinas', 'camiones', 'tanque'] as const).map(k => { const I = PROP_ICON[k]; return <Btn key={k} small onClick={() => addProp(k)}><I size={14} />{k === 'muralla' ? 'Muralla de ladrillo' : PROP_NAME[k]}</Btn>; })}
            <Btn small onClick={() => addProp('muralla', 'gris')}><BrickWall size={14} />Muralla gris</Btn>
            <Btn small onClick={addLamp}><Lightbulb size={14} />Farol</Btn>
            {plan.lamps && <Btn small kind="ghost" onClick={autoLampsOn} title="Volver a poner los faroles solos en cada esquina y punta de calle"><RotateCcw size={14} />Faroles automáticos</Btn>}
          </div>}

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

/** Selector con título (grupo: un <label> pasaría el clic del título al primer botón). */
function Grp({ label, children }: { label: string; children: React.ReactNode }) {
  return <div role="group" aria-label={label}><span className="mb-1 block text-[11.5px] font-semibold text-ink-600">{label}</span>{children}</div>;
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
  return <g style={{ cursor }} onPointerDown={onDown}><title>{title}</title><circle cx={x} cy={z} r={7} fill="transparent" /><circle cx={x} cy={z} r={3.6} fill="#fff" stroke="#0D5B83" strokeWidth={1.4} /></g>;
}
/** Un depósito visto desde arriba, en sus coordenadas locales (su calle en +z) y girado como en el mapa. */
function SiteShape({ W, g, sel, bad, editable, onDown, onGate, onTower }: { W: Warehouse; g: SiteGeo; sel: boolean; bad: boolean; editable: boolean; onDown: (e: RPE) => void; onGate: (e: RPE) => void; onTower: (e: RPE) => void }) {
  const { building: b, yard, docks } = W.layout; const yf = yardFront(W), gx = g.gx, rz = g.rz, hw = g.prof.hw;
  const stroke = bad ? '#DC2626' : sel ? '#0D5B83' : '#94A3B8';
  const lab = ptW(g, gx, yf - 3.6); const side = g.street !== 'main' && !g.head; // etiqueta dentro del patio, junto al portón
  return <g>
    <g transform={`translate(${g.x} ${g.z}) rotate(${(-g.rot * 180) / Math.PI})`} className={editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} onPointerDown={onDown}>
      <title>{W.name}: arrastralo para moverlo</title>
      <rect x={-b.w / 2 - lotSides(W, g.tower)[0]} y={-b.d / 2 - SITE_BACK} width={b.w + lotSides(W, g.tower)[0] + lotSides(W, g.tower)[1]} height={yf + b.d / 2 + SITE_BACK} fill={sel ? '#E4ECF8' : '#E6EAF1'} stroke={stroke} strokeWidth={sel || bad ? 1.2 : 0.5} strokeDasharray={sel || bad ? undefined : '3 2'} rx={2} />
      <rect x={-yard.w / 2} y={b.d / 2} width={yard.w} height={yardD(W)} fill="#DCE1EA" />
      <rect x={gx - 4.5} y={yf} width={9} height={rz - hw - yf} fill="#DCE1EA" />
      <rect x={-b.w / 2} y={-b.d / 2} width={b.w} height={b.d} fill="#FFFFFF" stroke="#B8C2D1" strokeWidth={0.6} />
      <line x1={-b.w / 2} x2={b.w / 2} y1={0} y2={0} stroke="#CBD3DF" strokeWidth={0.6} />
      {Array.from({ length: docks }, (_, i) => <rect key={i} x={dockX(W.layout, i) - 1.9} y={b.d / 2 - 0.4} width={3.8} height={1.2} fill="#17729E" />)}
      <rect x={gx - 4.3} y={yf - 0.6} width={8.6} height={1.2} fill="#0D5B83" />
      {g.tower && <g style={{ cursor: editable ? 'grab' : 'pointer' }} onPointerDown={onTower}><title>Tanque de agua: arrastralo para ubicarlo donde quieras</title>
        <circle cx={(g.tower === 'izq' ? -1 : 1) * (b.w / 2 + TOWER_DX)} cy={b.d / 2 + 4} r={5} fill="transparent" />
        <circle cx={(g.tower === 'izq' ? -1 : 1) * (b.w / 2 + TOWER_DX)} cy={b.d / 2 + 4} r={2.2} fill="#fff" stroke="#17729E" strokeWidth={0.9} /></g>}
    </g>
    {/* el portón se arrastra a la otra punta del frente */}
    <g transform={`translate(${g.x} ${g.z}) rotate(${(-g.rot * 180) / Math.PI})`} style={{ cursor: editable ? 'ew-resize' : 'pointer' }} onPointerDown={onGate}>
      <title>Portón: arrastralo a la otra punta del frente</title>
      <rect x={gx - 7} y={yf - 7} width={14} height={11} fill="transparent" />
      {sel && editable && <><path d={`M ${gx - 6.5} ${yf + 2.4} l 2 -1.6 v 3.2 z M ${gx + 6.5} ${yf + 2.4} l -2 -1.6 v 3.2 z`} fill="#0D5B83" /></>}
    </g>
    <text x={g.x} y={g.z + 3} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="#132437" pointerEvents="none">{W.name.replace(/^Depósito /, '')}</text>
    {(side || g.head) && <text x={g.x} y={g.z + 11} textAnchor="middle" fontSize={5} fontWeight={700} fill="#64748B" pointerEvents="none">{g.head ? 'EN LA PUNTA' : 'GIRADO 90°'}</text>}
    <text x={lab.x} y={lab.z + 2} textAnchor="middle" fontSize={5.5} fontWeight={700} fill="#0D5B83" pointerEvents="none" transform={side ? `rotate(-90 ${lab.x} ${lab.z + 2})` : undefined}>PORTÓN</text>
  </g>;
}
/** Edificio del predio visto desde arriba. La muralla se dibuja con sus portones (donde la cruza una calle). */
function RotHandle({ x, z, onDown }: { x: number; z: number; onDown: (e: RPE) => void }) {
  return <g style={{ cursor: 'pointer' }} onPointerDown={onDown}><title>Girar 90° (tecla R)</title><circle cx={x} cy={z} r={7} fill="transparent" />
    <circle cx={x} cy={z} r={4.2} fill="#0D5B83" /><path d={`M ${x - 2} ${z + 1.2} A 2.2 2.2 0 1 1 ${x + 1.6} ${z + 1.6}`} stroke="#fff" strokeWidth={0.8} fill="none" /><path d={`M ${x + 2.6} ${z + 0.4} l -1 1.4 l -1.4 -0.8`} stroke="#fff" strokeWidth={0.8} fill="none" /></g>;
}
function PropShape({ q, plan, name, sel, bad, editable, onDown, onSize, onRot }: { q: PlanProp; plan: SitePlan; name: string; sel: boolean; bad: boolean; editable: boolean; onDown: (e: RPE) => void; onSize: (e: RPE) => void; onRot: (e: RPE) => void }) {
  const b = propBox(q); const stroke = bad ? '#DC2626' : sel ? '#0D5B83' : '#94A3B8'; const cur = editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer';
  if (q.kind === 'muralla') {
    const half = q.w / 2; const gaps = wallGaps(q, plan); const segs: [number, number][] = []; let a = -half;
    for (const [g0, g1] of gaps) { if (g0 > a) segs.push([a, g0]); a = Math.max(a, g1); } if (a < half) segs.push([a, half]);
    const P = (t: number) => (q.rot90 ? { x: q.x, z: q.z + t } : { x: q.x + t, z: q.z }); const end = P(half);
    return <g>
      <g className={cur} onPointerDown={onDown}><title>{name}: arrastrala para moverla</title>
        <line x1={P(-half).x} y1={P(-half).z} x2={end.x} y2={end.z} stroke="transparent" strokeWidth={7} />
        {segs.map(([s0, s1]) => <line key={s0} x1={P(s0).x} y1={P(s0).z} x2={P(s1).x} y2={P(s1).z} stroke={bad ? '#DC2626' : q.finish === 'gris' ? '#8D96A3' : '#C8734C'} strokeWidth={sel ? 2.4 : 1.8} strokeLinecap="square" />)}
        {gaps.map(([g0, g1]) => { const m = P((g0 + g1) / 2); return <text key={g0} x={m.x} y={m.z + (q.rot90 ? 0 : -3)} textAnchor="middle" fontSize={4.6} fontWeight={800} fill="#9A4B2A" pointerEvents="none">PORTÓN</text>; })}
      </g>
      {sel && editable && <Handle x={end.x} z={end.z} cursor={q.rot90 ? 'ns-resize' : 'ew-resize'} title="Largo de la muralla" onDown={onSize} />}
      {sel && editable && <RotHandle x={q.x} z={q.z + (q.rot90 ? 0 : -8)} onDown={onRot} />}
    </g>;
  }
  if (q.kind === 'tanque') return <g className={cur} onPointerDown={onDown}><title>{name}: arrastralo para moverlo</title>
    <circle cx={q.x} cy={q.z} r={5} fill="transparent" />
    <circle cx={q.x} cy={q.z} r={2.2} fill="#fff" stroke={bad ? '#DC2626' : sel ? '#0D5B83' : '#17729E'} strokeWidth={sel || bad ? 1.3 : 0.9} />
    <text x={q.x} y={q.z + 6.4} textAnchor="middle" fontSize={3.6} fontWeight={800} fill="#17729E" pointerEvents="none">TANQUE</text>
  </g>;
  const corp = q.kind === 'corporativo', grass = q.kind === 'pasto', coil = q.kind === 'bobinas'; const w = b.x1 - b.x0, d = b.z1 - b.z0;
  if (q.kind === 'fabrica') {
    // galpón al fondo y patio (muelles, camiones, acopio de caños y chapas) del lado del frente
    const f = propFront(q, plan), A = factoryApron(q.d);
    const ap = f.z > 0 ? { x: b.x0, z: b.z1 - A, w, d: A } : f.z < 0 ? { x: b.x0, z: b.z0, w, d: A } : f.x > 0 ? { x: b.x1 - A, z: b.z0, w: A, d } : { x: b.x0, z: b.z0, w: A, d };
    const hb = f.z > 0 ? { x: b.x0, z: b.z0, w, d: d - A } : f.z < 0 ? { x: b.x0, z: b.z0 + A, w, d: d - A } : f.x > 0 ? { x: b.x0, z: b.z0, w: w - A, d } : { x: b.x0 + A, z: b.z0, w: w - A, d };
    const hc = { x: hb.x + hb.w / 2, z: hb.z + hb.d / 2 }, ac = { x: ap.x + ap.w / 2, z: ap.z + ap.d / 2 };
    const fw = Math.min(hb.w, hb.d); const vert = f.x !== 0; // muelles: marcas sobre la fachada
    const fx = f.x > 0 ? hb.x + hb.w : hb.x, fzz = f.z > 0 ? hb.z + hb.d : hb.z;
    return <g>
      <g className={cur} onPointerDown={onDown}><title>{name}: arrastralo para moverlo</title>
        <rect x={b.x0} y={b.z0} width={w} height={d} rx={1.5} fill="#E7EBF2" stroke={stroke} strokeWidth={sel || bad ? 1.2 : 0.6} />
        <rect x={ap.x + 0.8} y={ap.z + 0.8} width={ap.w - 1.6} height={ap.d - 1.6} rx={1} fill="none" stroke="#E2B53A" strokeWidth={0.5} strokeDasharray="2 1.5" />
        <rect x={hb.x} y={hb.z} width={hb.w} height={hb.d} rx={1.5} fill="#FFFFFF" stroke="#B8C2D1" strokeWidth={0.6} />
        {vert ? <line x1={hc.x} x2={hc.x} y1={hb.z + 1} y2={hb.z + hb.d - 1} stroke="#CBD3DF" strokeWidth={0.6} /> : <line y1={hc.z} y2={hc.z} x1={hb.x + 1} x2={hb.x + hb.w - 1} stroke="#CBD3DF" strokeWidth={0.6} />}
        {/* pasillo central: dos almacenes gemelos (desde 40 de ancho, como en 3D) */}
        {q.w >= 40 && (vert ? <rect x={hb.x - 0.3} y={hc.z - 2.25} width={hb.w + 0.6} height={4.5} fill="#E7EBF2" /> : <rect x={hc.x - 2.25} y={hb.z - 0.3} width={4.5} height={hb.d + 0.6} fill="#E7EBF2" />)}
        {q.w >= 40 && (vert ? <line x1={hb.x + 1} x2={hb.x + hb.w - 1} y1={hc.z} y2={hc.z} stroke="#E2B53A" strokeWidth={0.4} strokeDasharray="1.5 1.5" /> : <line y1={hb.z + 1} y2={hb.z + hb.d - 1} x1={hc.x} x2={hc.x} stroke="#E2B53A" strokeWidth={0.4} strokeDasharray="1.5 1.5" />)}
        {vert ? <rect x={fx - 0.6} y={hc.z - (hb.d * 0.3)} width={1.2} height={hb.d * 0.6} fill="#17729E" /> : <rect y={fzz - 0.6} x={hc.x - (hb.w * 0.3)} height={1.2} width={hb.w * 0.6} fill="#17729E" />}
        <text x={hc.x} y={hc.z - 1} textAnchor="middle" fontSize={Math.min(6, fw / 6)} fontWeight={800} fill="#132437" pointerEvents="none">ALMACÉN</text>
        <text x={hc.x} y={hc.z + Math.min(6, fw / 6)} textAnchor="middle" fontSize={Math.min(4.6, fw / 8)} fontWeight={700} fill="#64748B" pointerEvents="none">DE FÁBRICA</text>
        <text x={ac.x} y={ac.z + 1.5} textAnchor="middle" fontSize={Math.min(4.2, Math.min(ap.w, ap.d) / 3.2)} fontWeight={800} fill="#A47A12" pointerEvents="none" transform={vert ? `rotate(-90 ${ac.x} ${ac.z + 1.5})` : undefined}>PATIO · FRENTE</text>
      </g>
      {sel && editable && <Handle x={b.x1} z={b.z1} cursor="nwse-resize" title="Tamaño" onDown={onSize} />}
      {sel && editable && <RotHandle x={b.x1} z={b.z0} onDown={onRot} />}
    </g>;
  }
  return <g>
    <g className={cur} onPointerDown={onDown}><title>{name}: arrastralo para moverlo</title>
      <rect x={b.x0} y={b.z0} width={w} height={d} rx={1.5} fill={corp ? '#D5E2FB' : grass ? '#B5DFAB' : coil ? 'rgba(225,230,239,.85)' : '#E1E6EF'} stroke={grass && !sel && !bad ? '#8CCB7E' : stroke} strokeWidth={sel || bad ? 1.2 : 0.6} />
      {coil && Array.from({ length: Math.max(1, Math.min(8, Math.floor((Math.max(w, d) - 0.6) / 1.74))) }, (_, i, n = Math.max(1, Math.min(8, Math.floor((Math.max(w, d) - 0.6) / 1.74)))) => { const t = (i - (n - 1) / 2) * 1.74; return <circle key={'c' + i} cx={q.x + (w >= d ? t : 0)} cy={q.z + (w >= d ? 0 : t)} r={0.78} fill="#fff" stroke="#8D96A3" strokeWidth={0.35} />; })}
      {!corp && !grass && !coil && Array.from({ length: Math.max(2, Math.round((q.rot90 ? w : d) / 8)) - 1 }, (_, i, n = Math.max(2, Math.round((q.rot90 ? w : d) / 8))) =>
        q.rot90 ? <line key={i} x1={b.x0 + (w * (i + 1)) / n} x2={b.x0 + (w * (i + 1)) / n} y1={b.z0 + 1} y2={b.z1 - 1} stroke="#AFBCD3" strokeWidth={0.5} />
          : <line key={i} y1={b.z0 + (d * (i + 1)) / n} y2={b.z0 + (d * (i + 1)) / n} x1={b.x0 + 1} x2={b.x1 - 1} stroke="#AFBCD3" strokeWidth={0.5} />)}
      <text x={q.x} y={q.z + (coil ? -Math.min(d, w) / 2 + 3.4 : 2)} textAnchor="middle" fontSize={Math.min(coil ? 3.4 : 6.5, w / 7)} fontWeight={800} fill={grass ? '#3F7A3A' : '#132437'} pointerEvents="none">{corp ? 'CORPORATIVO' : grass ? 'PASTO' : coil ? 'BOBINAS' : q.kind === 'camiones' ? 'CAMIONES' : 'FÁBRICA'}</text>
    </g>
    {sel && editable && <Handle x={b.x1} z={b.z1} cursor="nwse-resize" title="Tamaño" onDown={onSize} />}
    {sel && editable && <RotHandle x={b.x1} z={b.z0} onDown={onRot} />}
  </g>;
}
