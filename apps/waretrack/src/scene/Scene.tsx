/* Escena 3D de WARETRACK ALAS (React Three Fiber) — v2 "maqueta".
 * Un único mundo con los dos depósitos, calles y entorno. La cámara isométrica viaja al depósito elegido.
 * Todo lo que representa la operación sale del dato registrado (ubicaciones, saldos, camiones, autoelevadores,
 * trabajos, traslados). En modo DEMO se agrega la simulación del ciclo de muelle (sim.ts), marcada como DEMO.
 * Calidad visual: materiales PBR suaves, entorno de luz, sombras suaves + oclusión ambiental (N8AO), niebla. */
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { EffectComposer, N8AO, SMAA, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OC } from 'three-stdlib';
import type { Dataset, Scope, WarehouseId, Truck as TruckT, Forklift as ForkliftT, ZoneLayout, Warehouse } from '../domain/types';
import { STATUS_META, TRANSIT, type StockStatus } from '../domain/calc';
import { dockX, locationSlot, stagingSlots, LEVEL_H, zoneCell, type Slot } from './layout';
import { asphaltTex, blueWallTex, concreteTex, cartonTex, crateTex, doorTex, floorTex, numberTex, roofLogoTex, roofTex, whiteWallTex, woodTex } from './textures';
import { Blob, Box, Car, Container, ForkliftModel, LightPole, Mat, NeighborBuilding, PAL, PalletModel, Pin, RB, REG, SelectBox, Trees, TruckModel } from './models';
import { PHASE_LABEL, SIM, opForklifts, simNow, truckSim } from './sim';

export type StatusMaps = Record<WarehouseId, Map<string, StockStatus>>;
export type CamCmd = { n: number; kind: 'in' | 'out' | 'left' | 'right' | 'reset' };
export interface SceneProps {
  ds: Dataset; scope: Scope; intel: boolean; interior: boolean; visible: Set<StockStatus> | null;
  status: StatusMaps; selected: string | null; onSelect: (key: string | null) => void; cmd: CamCmd; highlight?: Set<string>;
  /** píxeles que tapa un panel a la derecha: se corre el encuadre la mitad */ panelRight?: number;
}

const ROAD_Z = 62; const LANE = 2.6;
const C = { rack: '#2457D6', beam: '#F08A24', dim: '#DCE2EA', yellow: '#F5B800', road: '#CDD3EE', walk: '#F7F8FB', ground: '#F1F3F8', yard: '#E6E9F1' };
const RANK: StockStatus[] = ['CRITICO', 'SOBRESTOCK', 'SIN_MOVIMIENTO', 'BAJA', 'ALTA', 'NORMAL', 'SIN_HISTORIAL'];
const worst = (a: StockStatus, b: StockStatus) => (RANK.indexOf(a) <= RANK.indexOf(b) ? a : b);
const CARTON = ['#E7BF86', '#DDB277', '#EBC895', '#E2B983'];
const hash = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const cursor = (on: boolean) => { document.body.style.cursor = on ? 'pointer' : ''; };
const hov = { onPointerOver: (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); cursor(true); }, onPointerOut: () => cursor(false) };

/** Posición de cada depósito en el mundo: uno a cada lado de la calle transversal, patios hacia la avenida. */
export function sitePositions(ds: Dataset): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  ds.warehouses.forEach((w, i) => {
    const { building: b, yard } = w.layout; const z = ROAD_Z - 8.5 - (b.d / 2 + yard.d);
    out[w.id] = [i === 0 ? -(b.w / 2 + 30) : b.w / 2 + 30 + (i - 1) * (b.w + 70), z];
  });
  return out;
}
const gateX = (W: Warehouse) => W.layout.yard.w / 2 - 9;

/* ───────── Instancias ───────── */
interface IBox { x: number; y: number; z: number; sx: number; sy: number; sz: number; color: string; ry?: number }
function Boxes({ items, geo, map, onClick, onHover, cast = true, rough = 0.75, metal = 0.02 }: { items: IBox[]; geo?: THREE.BufferGeometry; map?: THREE.Texture; onClick?: (i: number, e: ThreeEvent<MouseEvent>) => void; onHover?: (i: number | null) => void; cast?: boolean; rough?: number; metal?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current; if (!m) return; const o = new THREE.Object3D(); const c = new THREE.Color();
    items.forEach((b, i) => { o.position.set(b.x, b.y, b.z); o.scale.set(b.sx, b.sy, b.sz); o.rotation.set(0, b.ry || 0, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(b.color)); });
    m.count = items.length; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere();
  }, [items]);
  if (!items.length) return null;
  return (
    <instancedMesh key={items.length} ref={ref} args={[geo, undefined, items.length]} castShadow={cast} receiveShadow
      onClick={onClick ? e => { e.stopPropagation(); if (e.instanceId !== undefined) onClick(e.instanceId, e); } : undefined}
      onPointerMove={onHover ? e => { e.stopPropagation(); onHover(e.instanceId ?? null); cursor(true); } : undefined}
      onPointerOut={onHover ? () => { onHover(null); cursor(false); } : undefined}>
      {!geo && <boxGeometry args={[1, 1, 1]} />}
      <meshStandardMaterial map={map ?? null} roughness={rough} metalness={metal} />
    </instancedMesh>
  );
}

/* ───────── Edificio ───────── */
function Roof({ w, d, h }: { w: number; d: number; h: number }) {
  const bays = Math.max(2, Math.round(w / 16)); const bw = w / bays; const ang = 0.13; const half = bw / 2 / Math.cos(ang);
  const tex = useMemo(() => { const t = roofTex(Math.round(half * 1.6)).clone(); t.needsUpdate = true; t.repeat.set(Math.max(4, Math.round(d / 1.1)), 1); t.rotation = Math.PI / 2; return t; }, [half, d]);
  const top = Math.tan(ang) * bw / 2;
  return (
    <group position={[0, h, 0]}>
      {Array.from({ length: bays }).map((_, i) => {
        const cx = -w / 2 + (i + 0.5) * bw;
        return <group key={i} position={[cx, 0, 0]}>
          <Box p={[-bw / 4, top / 2 + 0.2, 0]} s={[half + 0.06, 0.3, d + 1.2]} r={[0, 0, ang]} map={tex} color="#FFFFFF" rough={0.38} metal={0.35} />
          <Box p={[bw / 4, top / 2 + 0.2, 0]} s={[half + 0.06, 0.3, d + 1.2]} r={[0, 0, -ang]} map={tex} color="#DCE6FF" rough={0.38} metal={0.35} />
          <Box p={[0, top + 0.38, 0]} s={[0.6, 0.18, d + 1.3]} color="#E8EEF9" metal={0.3} rough={0.35} />
          <Box p={[bw / 2 - 0.05, 0.28, 0]} s={[0.4, 0.34, d + 1.25]} color="#F4F7FB" cast={false} />
          {[0.28, 0.72].map(k => { const x = -bw / 2 + k * bw; return <Box key={k} p={[x, Math.tan(ang) * (bw / 2 - Math.abs(x)) + 0.42, -d / 5]} s={[1.6, 0.14, 2.6]} color="#C9D8FB" rough={0.12} metal={0.3} cast={false} />; })}
        </group>;
      })}
      {[-1, 1].map(s => <Box key={s} p={[0, 0.2, s * (d / 2 + 0.62)]} s={[w + 1.2, 0.6, 0.22]} color="#FFFFFF" />)}
      <mesh position={[-w / 2 + bw * 0.5, top + 0.62, d / 6]} castShadow>
        <cylinderGeometry args={[3.2, 3.2, 0.24, 48]} />
        <meshStandardMaterial attach="material-0" color="#FFFFFF" /><meshStandardMaterial attach="material-1" map={roofLogoTex()} roughness={0.4} /><meshStandardMaterial attach="material-2" color="#FFFFFF" />
      </mesh>
    </group>
  );
}

/** Portón seccional: sube cuando hay un camión operando en el muelle. */
function DockDoor({ open }: { open: () => boolean }) {
  const g = useRef<THREE.Group>(null); const k = useRef(open() ? 1 : 0);
  useFrame((_, dt) => { k.current += ((open() ? 1 : 0) - k.current) * Math.min(1, dt * 2.5); if (g.current) { const sy = 1 - k.current * 0.82; g.current.scale.y = sy; g.current.position.y = 4.0 - sy * 2.0; } });
  return <group ref={g}><Box p={[0, 0, 0.1]} s={[3.6, 4.0, 0.08]} map={doorTex()} color="#FFFFFF" rough={0.45} metal={0.15} /></group>;
}

function Building({ W, interior, docksOpen, onPick, onDock, sel }: { W: Warehouse; interior: boolean; docksOpen: (i: number) => boolean; onPick: () => void; onDock: (i: number) => void; sel: string | null }) {
  const { w, d, h } = W.layout.building; const t = 0.4; const low = 1.4;
  const docks = Array.from({ length: W.layout.docks }, (_, i) => dockX(W.layout, i));
  const bw = useMemo(() => { const x = blueWallTex(Math.round(d / 3)).clone(); x.needsUpdate = true; return x; }, [d]);
  const bb = useMemo(() => { const x = blueWallTex(Math.round(w / 3)).clone(); x.needsUpdate = true; return x; }, [w]);
  const ww = useMemo(() => { const x = whiteWallTex(Math.round(w / 3)).clone(); x.needsUpdate = true; return x; }, [w]);
  const front = interior ? low : h; const right = interior ? low : h;
  return (
    <group onClick={e => { e.stopPropagation(); onPick(); }} {...hov}>
      <Blob p={[0, 0.03, 0]} s={[w + 9, d + 9]} o={0.7} />
      <mesh position={[0, 0.12, 0]} receiveShadow><boxGeometry args={[w, 0.24, d]} /><Mat map={floorTex(Math.round(w / 6), Math.round(d / 6))} color="#FFFFFF" rough={0.55} /></mesh>
      {/* muros: laterales y fondo de chapa azul; frente (muelles) blanco con guarda azul */}
      <Box p={[0, h / 2, -d / 2]} s={[w, h, t]} map={bb} color="#FFFFFF" rough={0.45} metal={0.2} />
      <Box p={[-w / 2, h / 2, 0]} s={[t, h, d]} map={bw} color="#FFFFFF" rough={0.45} metal={0.2} />
      <Box p={[w / 2, right / 2, 0]} s={[t, right, d]} map={bw} color="#FFFFFF" rough={0.45} metal={0.2} />
      {(() => {
        const segs: [number, number][] = []; let x0 = -w / 2; const dw = 3.7;
        for (const x of docks) { segs.push([x0, x - dw / 2]); x0 = x + dw / 2; } segs.push([x0, w / 2]);
        return <>{segs.map(([a, b], i) => <Box key={i} p={[(a + b) / 2, front / 2, d / 2]} s={[b - a, front, t]} map={ww} color="#FFFFFF" rough={0.5} />)}
          {!interior && <Box p={[0, (h + 4.1) / 2, d / 2]} s={[w, h - 4.1, t]} map={ww} color="#FFFFFF" rough={0.5} />}
          {!interior && <Box p={[0, h - 0.55, d / 2 + 0.26]} s={[w + 0.4, 1.1, 0.14]} color={PAL.blue} rough={0.35} metal={0.2} />}</>;
      })()}
      <Box p={[0, 0.45, d / 2 + 0.22]} s={[w, 0.9, 0.06]} color="#C9D2DF" cast={false} />
      {[[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]].map(([x, z], i) => { const hh = interior && !(x < 0 && z < 0) && (z > 0 || x > 0) ? low : h; return <Box key={'c' + i} p={[x, hh / 2, z]} s={[0.75, hh, 0.75]} color={PAL.blue} rough={0.35} metal={0.25} />; })}
      {interior && <><Box p={[0, h - 0.4, -d / 2 + 0.3]} s={[w, 0.5, 0.25]} color={PAL.blue} /><Box p={[-w / 2 + 0.3, h - 0.4, 0]} s={[0.25, 0.5, d]} color={PAL.blue} /></>}
      {/* muelles */}
      {docks.map((x, i) => (
        <group key={i} position={[x, 0, d / 2]} onClick={e => { e.stopPropagation(); onDock(i + 1); }}>
          <Box p={[0, 4.35, 0.32]} s={[4.5, 0.55, 0.5]} color={PAL.blue} rough={0.3} metal={0.25} />
          {[-1, 1].map(s => <Box key={s} p={[s * 2.05, 2.2, 0.32]} s={[0.42, 4.4, 0.5]} color={PAL.blue} rough={0.3} metal={0.25} />)}
          {[-1, 1].map(s => <Box key={'sh' + s} p={[s * 1.78, 2.4, 0.75]} s={[0.18, 3.4, 0.5]} color="#2D3440" rough={0.9} cast={false} />)}
          <Box p={[0, 4.02, 0.75]} s={[3.7, 0.22, 0.5]} color="#2D3440" rough={0.9} cast={false} />
          {!interior && <DockDoor open={() => docksOpen(i)} />}
          {!interior && <Box p={[0, 2.0, -0.05]} s={[3.6, 4.0, 0.05]} color="#3B4556" rough={0.9} cast={false} />}
          <Box p={[0, 0.6, 1.05]} s={[3.6, 1.2, 1.7]} color="#C9D1DC" />
          <Box p={[0, 1.215, 1.05]} s={[2.4, 0.03, 1.6]} color="#8E9AAB" metal={0.5} rough={0.4} cast={false} />
          {[-1.55, 1.55].map(s => <Box key={'bp' + s} p={[s, 0.95, 1.93]} s={[0.36, 0.48, 0.18]} color="#111827" />)}
          {[-1.55, 1.55].map(s => <Box key={'yb' + s} p={[s, 0.32, 1.93]} s={[0.38, 0.64, 0.2]} color={C.yellow} cast={false} />)}
          <mesh position={[0, 5.05, 0.27]}><planeGeometry args={[0.9, 0.9]} /><meshStandardMaterial map={numberTex(i + 1)} roughness={0.4} /></mesh>
          <Box p={[2.62, 2.7, 0.25]} s={[0.26, 0.48, 0.1]} color="#111827" cast={false} />
          {sel === `dock:${W.id}:${i + 1}` && <SelectBox size={[4.8, 5.4, 3.8]} center={[0, 2.7, 1.2]} label={`Muelle ${i + 1}`} />}
        </group>
      ))}
      {!interior && <Roof w={w} d={d} h={h} />}
      {/* oficinas */}
      <group position={[-w / 2 - 6, 0, d / 2 - 9]}>
        <Blob p={[0, 0.02, 0]} s={[14, 18]} o={0.6} />
        <Box p={[0, 3, 0]} s={[11, 6, 14]} map={whiteWallTex(4)} color="#FFFFFF" rough={0.5} />
        <Box p={[0, 6.15, 0]} s={[11.8, 0.4, 14.8]} color={PAL.blue} rough={0.35} metal={0.2} />
        <Box p={[-5.53, 3.6, 0]} s={[0.06, 1.5, 12.6]} color="#9DB6F2" rough={0.08} metal={0.4} cast={false} />
        <Box p={[0, 3.6, 7.03]} s={[9.6, 1.5, 0.06]} color="#9DB6F2" rough={0.08} metal={0.4} cast={false} />
        <Box p={[2.5, 1.2, 7.04]} s={[1.8, 2.4, 0.06]} color={PAL.blueDark} cast={false} />
        <Box p={[2.5, 2.7, 7.9]} s={[3.2, 0.18, 1.8]} color="#FFFFFF" />
      </group>
    </group>
  );
}

/* ───────── Interior: racks, sectores y mercadería ───────── */
function Racks({ zones }: { zones: ZoneLayout[] }) {
  const { up, beams, decks } = useMemo(() => {
    const up: IBox[] = [], beams: IBox[] = [], decks: IBox[] = [];
    for (const z of zones) {
      if (z.kind !== 'rack') continue; const { cw, cd, pd } = zoneCell(z); const H = z.levels * LEVEL_H + 0.5;
      for (let r = 0; r < z.racks; r++) {
        const rz = z.z - z.d / 2 + (r + 0.5) * cd;
        for (const side of [-1, 1]) {
          const sz = rz + side * (pd / 2 + 0.1);
          for (let p = 0; p <= z.positions; p++) up.push({ x: z.x - z.w / 2 + p * cw, y: H / 2 + 0.24, z: sz, sx: 0.13, sy: H, sz: 0.13, color: C.rack });
          for (let l = 0; l < z.levels; l++) beams.push({ x: z.x, y: 0.3 + l * LEVEL_H, z: sz, sx: z.w, sy: 0.13, sz: 0.1, color: C.beam });
        }
        for (let l = 1; l < z.levels; l++) decks.push({ x: z.x, y: 0.31 + l * LEVEL_H, z: rz, sx: z.w, sy: 0.03, sz: pd + 0.2, color: '#B9C3D1' });
      }
    }
    return { up, beams, decks };
  }, [zones]);
  return <><Boxes items={up} cast={false} rough={0.4} metal={0.4} /><Boxes items={beams} cast={false} rough={0.4} metal={0.3} /><Boxes items={decks} cast={false} rough={0.6} metal={0.3} /></>;
}

function ZoneFloors({ zones, works, labels }: { zones: ZoneLayout[]; works: Dataset['works']; labels: boolean }) {
  return <>{zones.map(z => {
    const act = works.filter(w => w.zoneId === z.id && ['pendiente', 'asignado', 'proceso'].includes(w.status));
    const lc = z.kind === 'muelle' ? C.yellow : '#B8C6DB';
    return <group key={z.id}>
      {z.kind === 'muelle' && <Box p={[z.x, 0.245, z.z]} s={[z.w + 0.6, 0.01, z.d + 0.6]} color="#FFF5D6" cast={false} />}
      {[-1, 1].map(s => <Box key={'h' + s} p={[z.x, 0.25, z.z + s * (z.d / 2 + 0.3)]} s={[z.w + 0.75, 0.012, 0.16]} color={lc} cast={false} />)}
      {[-1, 1].map(s => <Box key={'v' + s} p={[z.x + s * (z.w / 2 + 0.3), 0.25, z.z]} s={[0.16, 0.012, z.d + 0.75]} color={lc} cast={false} />)}
      {labels && <Html position={[z.x - z.w / 2 + 0.4, 0.4, z.z - z.d / 2 - 0.4]} zIndexRange={[10, 0]}>
        <div className="-translate-y-full whitespace-nowrap rounded-md bg-white/95 px-2 py-0.5 text-[11px] font-bold text-ink-700 shadow-sm ring-1 ring-ink-200">{z.name}</div>
      </Html>}
      {labels && act.length > 0 && <group>
        <Pin p={[z.x + z.w / 2 - 3, 6.2, z.z - z.d / 4]} scale={0.9} />
        <Html position={[z.x + z.w / 2 - 3, 9.4, z.z - z.d / 4]} center zIndexRange={[30, 0]}>
          <div className="whitespace-nowrap rounded-xl bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-900 shadow-card ring-1 ring-ink-200">
            <div className="text-[10px] font-bold uppercase tracking-wide text-brand-600">{act.length} trabajo{act.length > 1 ? 's' : ''} activo{act.length > 1 ? 's' : ''}</div>
            {act.slice(0, 2).map(w => <div key={w.id}>{w.category}</div>)}
          </div>
        </Html>
      </group>}
    </group>;
  })}</>;
}

interface PSlot { key: string; s: Slot; status: StockStatus | null; blocked: boolean; ghost?: boolean; hl: boolean; qty: number; crate: boolean; label: string }
function Pallets({ slots, intel, visible, selected, onSelect }: { slots: PSlot[]; intel: boolean; visible: Set<StockStatus> | null; selected: string | null; onSelect: (k: string) => void }) {
  const [hover, setHover] = useState<string | null>(null);
  const { wood, plastic, cartons, crates, cIdx, kIdx, sel } = useMemo(() => {
    const wood: IBox[] = [], plastic: IBox[] = [], cartons: IBox[] = [], crates: IBox[] = [], cIdx: number[] = [], kIdx: number[] = []; let sel: PSlot | null = null;
    slots.forEach((p, i) => {
      const { x, y, z, w, d } = p.s; const st = p.blocked ? 'CRITICO' : p.status;
      let tint: string | null = null;
      if (intel) tint = st ? (visible && !visible.has(st) ? C.dim : STATUS_META[st].color) : '#F59E0B';
      if (p.ghost) tint = '#A9C1FF';
      if (p.hl && intel) tint = '#5B86F5';
      const dark = hover === p.key;
      if (selected === p.key && !sel) sel = p;
      (p.crate ? plastic : wood).push({ x, y: y + 0.08, z, sx: w, sy: 0.15, sz: d, color: p.crate ? '#2453C9' : '#FFFFFF' });
      const layers = p.qty <= 20 ? 1 : p.qty <= 250 ? 2 : 3; const bw = w / 2 * 0.95, bd = d / 2 * 0.95, bh = p.crate ? 0.34 : 0.38;
      for (let l = 0; l < layers; l++) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const k = i * 13 + l * 4 + (sx + 1) + (sz + 1) / 2; const jit = (hash(k) - 0.5) * 0.06;
        let col = tint ?? (p.crate ? '#FFFFFF' : CARTON[Math.floor(hash(k + 7) * 4)]);
        if (dark) col = new THREE.Color(col).offsetHSL(0, 0, -0.12).getStyle();
        const b = { x: x + sx * w / 4 + jit, y: y + 0.17 + bh / 2 + l * (bh + 0.02), z: z + sz * d / 4 - jit, sx: bw, sy: bh, sz: bd, color: col, ry: jit * 0.6 };
        if (p.crate) { crates.push(b); kIdx.push(i); } else { cartons.push(b); cIdx.push(i); }
      }
    });
    return { wood, plastic, cartons, crates, cIdx, kIdx, sel: sel as PSlot | null };
  }, [slots, intel, visible, selected, hover]);
  return <>
    <Boxes items={wood} map={woodTex()} cast={false} rough={0.85} />
    <Boxes items={plastic} cast={false} rough={0.5} />
    <Boxes items={cartons} geo={RB} map={cartonTex()} rough={0.82} onClick={i => onSelect(slots[cIdx[i]].key)} onHover={i => setHover(i === null ? null : slots[cIdx[i]].key)} />
    <Boxes items={crates} geo={RB} map={crateTex()} rough={0.5} onClick={i => onSelect(slots[kIdx[i]].key)} onHover={i => setHover(i === null ? null : slots[kIdx[i]].key)} />
    {sel && <SelectBox size={[sel.s.w + 0.35, 1.55, sel.s.d + 0.35]} center={[sel.s.x, sel.s.y + 0.78, sel.s.z]} label={sel.label} />}
  </>;
}

/* ───────── Camiones en muelle: quietos (REAL) o en ciclo de muelle (DEMO) ───────── */
interface DockCtx { W: Warehouse; dx: number; roadZl: number; demo: boolean; idx: number }
function truckPaths(c: DockCtx) {
  const { building: b, yard } = c.W.layout; const gx = gateX(c.W); const yf = b.d / 2 + yard.d; const lane = c.roadZl - LANE;
  const s = Math.sign(gx - c.dx) || 1; const D = new THREE.Vector3(c.dx, 0, b.d / 2 + 1.95); const P = new THREE.Vector3(c.dx + s * 1.2, 0, b.d / 2 + 18);
  const V = (x: number, z: number) => new THREE.Vector3(x, 0, z);
  const arrive = new THREE.CatmullRomCurve3([V(gx + 140, lane), V(gx + 16, lane), V(gx + 3, lane - 2.2), V(gx, c.roadZl - 9), V(gx - 0.5, yf - 3), V(c.dx + s * 8, b.d / 2 + 14.5), P], false, 'centripetal', 0.5);
  const depart = new THREE.CatmullRomCurve3([D.clone(), V(c.dx, b.d / 2 + 13), V(c.dx + s * 3, b.d / 2 + 19), V(gx - 2, yf - 3), V(gx, c.roadZl - 9), V(gx - 4, lane - 1), V(gx - 18, lane), V(gx - 150, lane)], false, 'centripetal', 0.5);
  const tP = arrive.getTangentAt(1); const headP = Math.atan2(tP.x, tP.z);
  return { arrive, depart, D, P, headP };
}
function SimTruck({ t, c, sel, onSel }: { t: TruckT; c: DockCtx; sel: boolean; onSel: () => void }) {
  const g = useRef<THREE.Group>(null); const paths = useMemo(() => truckPaths(c), [c.dx, c.roadZl, c.W]); // eslint-disable-line
  const [vis, setVis] = useState(true); const [open, setOpen] = useState(true); const [label, setLabel] = useState('');
  useFrame(() => {
    const s = truckSim(t, c.idx, c.demo); const G = g.current; if (!G) return;
    const v = s.phase !== 'fuera'; if (v !== vis) setVis(v);
    const o = s.phase === 'operando'; if (o !== open) setOpen(o);
    const lb = `${t.plate} · ${PHASE_LABEL(s)}${c.demo ? ' · DEMO' : ''}`; if (lb !== label) setLabel(lb);
    if (s.phase === 'llegando' || s.phase === 'saliendo') {
      const cv = s.phase === 'llegando' ? paths.arrive : paths.depart; const u = Math.min(0.999, Math.max(0.001, s.phase === 'llegando' ? 1 - Math.pow(1 - s.k, 1.6) : Math.pow(s.k, 1.5)));
      const p = cv.getPointAt(u); const tg = cv.getTangentAt(u); G.position.set(p.x, 0, p.z); G.rotation.y = Math.atan2(tg.x, tg.z);
    } else if (s.phase === 'atracando') {
      G.position.lerpVectors(paths.P, paths.D, ease(s.k)); G.rotation.y = paths.headP * (1 - ease(Math.min(1, s.k / 0.55)));
    } else { G.position.copy(paths.D); G.rotation.y = 0; }
  });
  const own = /propio|alas/i.test(t.carrier);
  return <group ref={g} visible={vis} position={paths.D.toArray()} onClick={e => { e.stopPropagation(); onSel(); }} {...hov}>
    <TruckModel brand={own ? 'alas' : 'third'} carrier={t.carrier} doorsOpen={open} />
    {sel && vis && <SelectBox size={[3.2, 4.4, 10.4]} center={[0, 2.2, 4.75]} label={label} />}
  </group>;
}

/** Autoelevador que carga/descarga el camión pallet a pallet (DEMO). Sigue el mismo reloj que el camión. */
function DockForklift({ t, f, c, sel, onSel }: { t: TruckT; f: ForkliftT; c: DockCtx; sel: boolean; onSel: () => void }) {
  const b = c.W.layout.building; const S = b.d / 2 - 3.2, T = b.d / 2 + 0.55, row = S - 1.8;
  const g = useRef<THREE.Group>(null); const lift = useRef<THREE.Group>(null);
  const [carry, setCarry] = useState(false); const [stage, setStage] = useState(0);
  useFrame(() => {
    const s = truckSim(t, c.idx, c.demo); const n = s.total ?? SIM.pallets; let z = S, face = 0, ly = 0.05, cr = false, st = s.op === 'carga' ? n : 0;
    const L = (a: number, b2: number, k: number) => a + (b2 - a) * Math.min(1, Math.max(0, k));
    if (s.phase === 'operando' && c.demo) {
      const j = Math.floor(s.t / SIM.perPallet); const x = s.t - j * SIM.perPallet;
      if (s.op === 'carga') {
        st = n - j - (x >= 0.5 ? 1 : 0);
        if (x < 1) { face = Math.PI; ly = L(0.05, 0.2, x); cr = x >= 0.5; }
        else if (x < 2) { face = Math.PI * (1 - ease(x - 1)); ly = 0.2; cr = true; }
        else if (x < 4.5) { z = L(S, T, ease((x - 2) / 2.5)); ly = L(0.2, 1.0, (x - 2) / 2.5); cr = true; }
        else if (x < 5.3) { z = T; ly = 1.0; cr = x < 4.9; }
        else if (x < 7.8) { z = L(T, S, ease((x - 5.3) / 2.5)); ly = L(1.0, 0.05, (x - 5.3) / 1.2); }
        else if (x < 8.8) face = Math.PI * ease(x - 7.8);
        else face = Math.PI;
      } else {
        st = j + (x >= 7.2 ? 1 : 0);
        if (x < 2.5) { z = L(S, T, ease(x / 2.5)); ly = L(0.05, 1.0, x / 1.5); }
        else if (x < 3.3) { z = T; ly = 1.0; cr = x >= 2.9; }
        else if (x < 5.8) { z = L(T, S, ease((x - 3.3) / 2.5)); ly = L(1.0, 0.2, (x - 3.3) / 1.5); cr = true; }
        else if (x < 6.8) { face = Math.PI * ease(x - 5.8); ly = 0.2; cr = true; }
        else if (x < 7.6) { face = Math.PI; ly = L(0.2, 0.05, (x - 6.8) / 0.8); cr = x < 7.2; }
        else if (x < 8.6) face = Math.PI * (1 - ease(x - 7.6));
      }
    } else if (s.phase === 'saliendo' || s.phase === 'fuera') st = s.op === 'carga' ? 0 : n;
    if (!c.demo) st = 0;
    if (g.current) { g.current.position.set(c.dx, 0.24, z); g.current.rotation.y = face; }
    if (lift.current) lift.current.position.y = ly;
    if (cr !== carry) setCarry(cr); if (Math.max(0, st) !== stage) setStage(Math.max(0, st));
  });
  const xs = Array.from({ length: stage }, (_, k) => c.dx + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.4);
  const what = `${/descarga|recep/i.test(t.operation) ? 'Descarga' : 'Carga'} ${t.plate}`;
  return <>
    {xs.map((x, k) => <group key={k} position={[x, 0.24, row]}><PalletModel layers={2} /></group>)}
    <group ref={g} position={[c.dx, 0.24, S]} onClick={e => { e.stopPropagation(); onSel(); }} {...hov}>
      <ForkliftModel liftRef={lift} load={carry} beacon driver />
      {sel && <SelectBox size={[1.8, 2.7, 3.4]} center={[0, 1.35, 0.45]} label={`${f.code} · ${what}${c.demo ? ' · DEMO' : ''}`} />}
    </group>
  </>;
}

function StaticForklift({ f, pos, rot, sel, onSel }: { f: ForkliftT; pos: [number, number, number]; rot: number; sel: boolean; onSel: () => void }) {
  const lift = useRef<THREE.Group>(null); const busy = f.status === 'en_uso';
  useFrame(({ clock }) => { if (lift.current) lift.current.position.y = busy ? 0.1 + (1 - Math.cos(clock.elapsedTime * 0.9 + f.code.length)) * 0.7 : 0.05; });
  return <group position={pos} rotation={[0, rot, 0]} onClick={e => { e.stopPropagation(); onSel(); }} {...hov}>
    <ForkliftModel liftRef={lift} load={busy} maint={f.status === 'mantenimiento'} beacon={busy} driver={busy} />
    {sel && <SelectBox size={[1.8, 2.7, 3.4]} center={[0, 1.35, 0.45]} label={`${f.code} · ${f.status === 'mantenimiento' ? 'Mantenimiento' : f.activity || 'Disponible'}`} />}
  </group>;
}

/* ───────── Un depósito ───────── */
function Site({ p, W, detail, pos, forkMap }: { p: SceneProps; W: Warehouse; detail: boolean; pos: [number, number]; forkMap: Map<string, string> }) {
  const { ds } = p; const wh = W.id; const { building: b, yard } = W.layout; const demo = ds.mode === 'demo';
  const zones = useMemo(() => ds.zones.filter(z => z.warehouseId === wh), [ds.zones, wh]);
  const interior = detail && p.interior; const roadZl = ROAD_Z - pos[1]; const gx = gateX(W); const yf = b.d / 2 + yard.d;
  const slots = useMemo<PSlot[]>(() => {
    if (!detail) return [];
    const zmap = new Map(zones.map(z => [z.id, z])); const lmap = new Map(ds.locations.map(l => [l.id, l]));
    const st = p.status[wh]; const by = new Map<string, PSlot>(); let pend = 0, pendQ = 0;
    for (const bal of ds.balances) {
      if (bal.warehouseId !== wh || bal.qty <= 0) continue;
      const s0 = st?.get(bal.productId) ?? 'SIN_HISTORIAL';
      if (!bal.locationId) { pend++; pendQ += bal.qty; continue; }
      const l = lmap.get(bal.locationId); const z = l && zmap.get(l.zoneId); if (!l || !z) continue;
      const prev = by.get(l.id); const hl = !!p.highlight?.has(`${wh}|${bal.productId}`);
      if (prev) { prev.status = worst(prev.status!, s0); prev.blocked ||= bal.blocked > 0; prev.hl ||= hl; prev.qty += bal.qty; }
      else by.set(l.id, { key: 'loc:' + l.id, s: locationSlot(z, l), status: s0, blocked: bal.blocked > 0, hl, qty: bal.qty, crate: z.kind === 'piso', label: `Ubicación ${l.code}` });
    }
    const stg = zones.find(z => z.kind === 'muelle');
    const inbound = ds.transfers.filter(t => t.dest === wh && ['transito', 'recepcion'].includes(t.status));
    const extra = stagingSlots(stg, Math.min(pend, 24) + inbound.length, b);
    const out = [...by.values()];
    for (let i = 0; i < Math.min(pend, 24); i++) out.push({ key: 'pend:' + wh, s: extra[i], status: null, blocked: false, hl: false, qty: pendQ / pend, crate: false, label: 'Pendiente de ubicación' });
    inbound.forEach((t, i) => out.push({ key: 'trf:' + t.id, s: extra[Math.min(pend, 24) + i], status: null, blocked: false, ghost: true, hl: false, qty: 50, crate: false, label: `${t.number} por recibir` }));
    return out;
  }, [detail, zones, ds.balances, ds.locations, ds.transfers, p.status, p.highlight, wh, b]);

  const docked = ds.trucks.filter(t => t.warehouseId === wh && t.status === 'en_muelle' && t.dock);
  const parked = ds.trucks.filter(t => t.warehouseId === wh && (t.status === 'disponible' || t.status === 'mantenimiento'));
  const opF = new Set(docked.map(t => forkMap.get(t.id)).filter(Boolean) as string[]);
  const others = ds.forklifts.filter(f => f.warehouseId === wh && !opF.has(f.id));
  const dockOpen = (i: number) => { const t = docked.find(x => (x.dock! - 1) % W.layout.docks === i); return !!t && truckSim(t, ds.trucks.indexOf(t), demo).phase === 'operando'; };
  const sel = p.selected; const S = (k: string) => () => p.onSelect(k);

  const trees = useMemo<[number, number, number][]>(() => {
    const out: [number, number, number][] = []; const R = (k: number) => hash(k + (wh === 'CEN' ? 3 : 91));
    for (let i = 0; i < 6; i++) out.push([-b.w / 2 - 21 - R(i) * 3, -b.d / 2 - 2 + i * (b.d / 5.5), 0.85 + R(i + 3) * 0.4]);
    for (let i = 0; i < 6; i++) out.push([b.w / 2 + 5.5 + R(i + 7) * 2.5, -b.d / 2 + 3 + i * (b.d / 5.5), 0.85 + R(i + 5) * 0.4]);
    for (let i = 0; i < 9; i++) out.push([-b.w / 2 + 2 + i * (b.w / 8), -b.d / 2 - 6.5 - R(i + 2) * 3, 0.8 + R(i) * 0.5]);
    for (let i = 0; i < 3; i++) out.push([-b.w / 2 - 4 - i * 5, yf - 2.5, 0.7 + R(i + 11) * 0.3]);
    return out;
  }, [b.w, b.d, wh, yf]);
  const yardTex = useMemo(() => concreteTex(Math.round(yard.w / 6), Math.round(yard.d / 6)), [yard.w, yard.d]);
  const fPos = (f: ForkliftT, i: number): { pos: [number, number, number]; rot: number } => {
    const z = zones.find(x => x.id === f.zoneId);
    if (f.status === 'en_uso' && z && z.kind !== 'muelle') return { pos: [z.x + z.w / 2 + 1.7, 0.24, z.z + z.d / 2 - 1.5], rot: Math.PI };
    return { pos: [b.w / 2 - 2 - i * 2.3, 0, b.d / 2 + 3.2], rot: Math.PI * 0.92 };
  };
  let parkI = 0;

  return (
    <group position={[pos[0], 0, pos[1]]} onPointerMissed={() => detail && p.onSelect(null)}>
      {/* plataforma, patio y demarcación */}
      <mesh position={[0, 0.012, (yf - b.d / 2 - 14) / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[b.w + 44, yf + b.d / 2 + 14]} /><meshStandardMaterial color={C.ground} roughness={0.95} /></mesh>
      <mesh position={[0, 0.03, b.d / 2 + yard.d / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[yard.w, yard.d]} /><Mat map={yardTex} color={C.yard} rough={0.95} /></mesh>
      <mesh position={[gx, 0.025, (yf + roadZl - 5.3) / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[9, roadZl - 5.3 - yf + 0.2]} /><Mat color={C.yard} rough={0.95} /></mesh>
      {Array.from({ length: W.layout.docks }).map((_, i) => { const x = dockX(W.layout, i);
        return <group key={i}>{[-2.3, 2.3].map(s => <Box key={s} p={[x + s, 0.045, b.d / 2 + 9]} s={[0.18, 0.02, 15]} color={C.yellow} cast={false} recv={false} />)}<Box p={[x, 0.045, b.d / 2 + 16.4]} s={[4.78, 0.02, 0.18]} color={C.yellow} cast={false} recv={false} /></group>; })}
      {[0, 1, 2].map(i => <group key={'fp' + i}>{[-1, 1].map(s => <Box key={s} p={[b.w / 2 - 2 - i * 2.3 + s * 1.05, 0.045, b.d / 2 + 3.2]} s={[0.12, 0.02, 3.6]} color={C.yellow} cast={false} recv={false} />)}</group>)}
      {[0, 1, 2].map(i => <group key={'tp' + i}>{[-1, 1].map(s => <Box key={s} p={[-yard.w / 2 + 6.5 + i * 12, 0.045, yf - 4.2 + s * 1.9]} s={[11, 0.02, 0.16]} color="#FFFFFF" cast={false} recv={false} />)}</group>)}
      {parked.slice(0, 3).map((t, i) => <group key={t.id} position={[-yard.w / 2 + 1.7 + i * 12, 0, yf - 4.2]} rotation={[0, Math.PI / 2, 0]} onClick={e => { e.stopPropagation(); p.onSelect('truck:' + t.id); }} {...hov}>
        <TruckModel brand={/propio|alas/i.test(t.carrier) ? 'alas' : 'third'} carrier={t.carrier} />
        {sel === 'truck:' + t.id && <SelectBox size={[3.2, 4.4, 10.4]} center={[0, 2.2, 4.75]} label={`${t.plate} · ${t.status === 'mantenimiento' ? 'Mantenimiento' : 'Disponible'}`} />}
      </group>)}
      {/* cerco, portón, garita */}
      {[-1, 1].map(s => <group key={'fn' + s}>
        <Box p={[s * (yard.w / 2 + 0.4), 0.9, b.d / 2 + yard.d / 2]} s={[0.06, 1.6, yard.d]} color="#CBD5E1" opacity={0.55} cast={false} />
        {Array.from({ length: Math.floor(yard.d / 3) + 1 }).map((_, i) => <Box key={i} p={[s * (yard.w / 2 + 0.4), 0.9, b.d / 2 + i * 3]} s={[0.1, 1.8, 0.1]} color="#94A3B8" metal={0.4} />)}
      </group>)}
      <Box p={[(-yard.w / 2 + gx - 4.6) / 2, 0.9, yf + 0.3]} s={[gx - 4.6 + yard.w / 2, 1.6, 0.06]} color="#CBD5E1" opacity={0.55} cast={false} />
      <group position={[gx + 6.5, 0, yf - 1.8]}>
        <Box p={[0, 1.45, 0]} s={[3.2, 2.9, 2.8]} map={whiteWallTex(1)} color="#FFFFFF" />
        <Box p={[0, 3.05, 0]} s={[3.8, 0.3, 3.4]} color={PAL.blue} />
        <Box p={[-1.62, 1.8, 0]} s={[0.04, 1.0, 2.0]} color="#9DB6F2" rough={0.1} metal={0.3} cast={false} />
        <Box p={[-4.2, 1.05, 1.2]} s={[5.2, 0.14, 0.14]} color="#EF4444" /><Box p={[-1.7, 0.55, 1.2]} s={[0.3, 1.1, 0.3]} color="#E2E8F0" />
      </group>
      {[[-yard.w / 2 + 1, b.d / 2 + 6], [yard.w / 2 - 1, b.d / 2 + 6], [-yard.w / 2 + 1, yf - 9]].map(([x, z], i) => <LightPole key={i} p={[x, 0, z]} r={x < 0 ? 0 : Math.PI} />)}
      {/* entorno: contenedores, estacionamiento del personal, pallets vacíos (equipamiento, no stock) */}
      <Container p={[-b.w / 2 - 13, 0, b.d / 2 + 4]} color={wh === 'CEN' ? '#2F6FE0' : '#14B8A6'} />
      <Container p={[-b.w / 2 - 13, 2.6, b.d / 2 + 4]} color="#94A3B8" />
      <Container p={[-b.w / 2 - 16.2, 0, b.d / 2 + 4]} color={wh === 'CEN' ? '#14B8A6' : '#2F6FE0'} />
      {[0, 1, 2, 3, 4].map(i => <Box key={'pk' + i} p={[-b.w / 2 - 15.5, 0.04, -b.d / 2 + 11.4 + i * 3.2]} s={[5, 0.02, 0.12]} color="#FFFFFF" cast={false} recv={false} />)}
      {(['#E2E8F0', '#2F5FE8', '#64748B'] as const).map((col, i) => <Car key={col} p={[-b.w / 2 - 15.5, 0, -b.d / 2 + 13 + [0, 1, 3][i] * 3.2]} r={Math.PI / 2} color={col} />)}
      <group position={[b.w / 2 - 9, 0, b.d / 2 + 3.2]}>{[0, 1, 2, 3, 4, 5].map(k => <Box key={k} p={[0, 0.08 + k * 0.15, 0]} s={[1.2, 0.13, 1.0]} map={woodTex()} color="#FFFFFF" rough={0.9} />)}</group>
      <group position={[b.w / 2 - 10.6, 0, b.d / 2 + 3.2]}>{[0, 1, 2, 3].map(k => <Box key={k} p={[0, 0.08 + k * 0.15, 0]} s={[1.2, 0.13, 1.0]} color="#2453C9" rough={0.5} />)}</group>

      <Building W={W} interior={interior} docksOpen={dockOpen} onPick={S('site:' + wh)} onDock={n => p.onSelect(`dock:${wh}:${n}`)} sel={sel} />
      {sel === 'site:' + wh && detail && <SelectBox size={[b.w + 1.5, b.h + 2.5, b.d + 1.5]} center={[0, (b.h + 2.5) / 2, 0]} label={W.name} />}
      {detail && <>
        <ZoneFloors zones={zones} works={ds.works} labels={interior} />
        <Racks zones={zones} />
        <Pallets slots={slots} intel={p.intel && interior} visible={p.visible} selected={sel} onSelect={p.onSelect} />
      </>}
      {docked.map(t => { const c: DockCtx = { W, dx: dockX(W.layout, (t.dock! - 1) % W.layout.docks), roadZl, demo, idx: ds.trucks.indexOf(t) };
        const fid = forkMap.get(t.id); const f = fid ? ds.forklifts.find(x => x.id === fid) : undefined;
        return <group key={t.id}>
          <SimTruck t={t} c={c} sel={sel === 'truck:' + t.id} onSel={S('truck:' + t.id)} />
          {f && <DockForklift t={t} f={f} c={c} sel={sel === 'fork:' + f.id} onSel={S('fork:' + f.id)} />}
        </group>; })}
      {others.map(f => { const inside = f.status === 'en_uso' && zones.find(x => x.id === f.zoneId)?.kind !== 'muelle'; const { pos: fp, rot } = fPos(f, inside ? 0 : parkI++); return <StaticForklift key={f.id} f={f} pos={fp} rot={rot} sel={sel === 'fork:' + f.id} onSel={S('fork:' + f.id)} />; })}
      <Trees items={trees} />
      {!detail && <SitePin p={p} W={W} y={b.h + 7} />}
    </group>
  );
}

function SitePin({ p, W, y }: { p: SceneProps; W: Warehouse; y: number }) {
  const wh = W.id; let units = 0; for (const b of p.ds.balances) if (b.warehouseId === wh) units += b.qty;
  const st = p.status[wh]; let over = 0, crit = 0; st?.forEach(s => { if (s === 'SOBRESTOCK') over++; if (s === 'CRITICO') crit++; });
  return <>
    <Pin p={[0, y - 1, 0]} scale={1.6} />
    <Html position={[0, y + 5.5, 0]} center zIndexRange={[40, 0]}>
      <button onClick={() => p.onSelect('site:' + wh)} className="whitespace-nowrap rounded-2xl bg-white px-3.5 py-2 text-left shadow-card ring-1 ring-ink-200 transition hover:-translate-y-0.5">
        <div className="text-[10px] font-bold uppercase tracking-wide text-brand-600">{wh === 'CEN' ? 'WH-01' : 'WH-02'} · entrar</div>
        <div className="text-sm font-extrabold text-ink-900">{W.name}</div>
        <div className="mt-0.5 text-[11px] text-ink-500">{units.toLocaleString('es-PY')} u. · <span className="font-semibold text-orange-600">{over} sobrestock</span> · <span className="font-semibold text-red-600">{crit} críticos</span></div>
      </button>
    </Html>
  </>;
}

/* ───────── Mundo: calles, veredas, vecinos, traslados en ruta ───────── */
function Streets() {
  const dashes = useMemo(() => { const o: IBox[] = []; for (let i = 0; i < 90; i++) o.push({ x: -270 + i * 6, y: 0.05, z: ROAD_Z, sx: 3, sy: 0.02, sz: 0.22, color: '#FFFFFF' }); for (let i = 0; i < 26; i++) o.push({ x: 0, y: 0.05, z: ROAD_Z - 12 - i * 6, sx: 0.22, sy: 0.02, sz: 3, color: '#FFFFFF' }); return o; }, []);
  const roadTex = useMemo(() => asphaltTex(60, 3), []);
  return <>
    <mesh position={[0, 0.02, ROAD_Z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[560, 10.6]} /><Mat map={roadTex} color={C.road} rough={0.95} /></mesh>
    <mesh position={[0, 0.02, ROAD_Z - 90]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[9, 170]} /><Mat map={roadTex} color={C.road} rough={0.95} /></mesh>
    {[-1, 1].map(s => <Box key={'w' + s} p={[0, 0.09, ROAD_Z + s * 6.5]} s={[560, 0.18, 2.4]} color={C.walk} cast={false} />)}
    {[-1, 1].map(s => <Box key={'v' + s} p={[s * 5.7, 0.09, ROAD_Z - 92]} s={[2.4, 0.18, 166]} color={C.walk} cast={false} />)}
    {[-3, -1.5, 0, 1.5, 3].map(x => <Box key={'zc' + x} p={[x, 0.05, ROAD_Z - 7.6]} s={[0.8, 0.02, 2.6]} color="#FFFFFF" cast={false} recv={false} />)}
    <Boxes items={dashes} cast={false} />
  </>;
}
function Neighbors() {
  const list = useMemo(() => {
    const o: { p: [number, number, number]; s: [number, number, number] }[] = [];
    for (let i = 0; i < 9; i++) { const w = 18 + hash(i) * 14, h = 5 + hash(i + 4) * 7, d = 14 + hash(i + 9) * 8; o.push({ p: [-200 + i * 48 + hash(i + 2) * 8, 0, ROAD_Z + 26 + d / 2], s: [w, h, d] }); }
    for (let i = 0; i < 8; i++) { const w = 20 + hash(i + 30) * 14, h = 10 + hash(i + 40) * 16, d = 16 + hash(i + 50) * 8; o.push({ p: [-190 + i * 52, 0, -78 - d / 2 - hash(i + 60) * 10], s: [w, h, d] }); }
    for (const x of [-175, 175]) for (let i = 0; i < 2; i++) o.push({ p: [x + Math.sign(x) * i * 30, 0, -10 + i * 26], s: [22, 12 + i * 6, 20] });
    return o;
  }, []);
  const trees = useMemo<[number, number, number][]>(() => { const o: [number, number, number][] = []; for (let i = 0; i < 40; i++) o.push([-240 + i * 12 + hash(i) * 4, ROAD_Z + 10.5, 0.8 + hash(i + 1) * 0.4]); for (let i = 0; i < 14; i++) o.push([i % 2 ? 9.5 : -9.5, ROAD_Z - 16 - Math.floor(i / 2) * 12, 0.85]); return o; }, []);
  return <>{list.map((b, i) => <NeighborBuilding key={i} p={b.p} s={b.s} />)}<Trees items={trees} /></>;
}
function TransitTrucks({ ds, pos, sel, onSelect }: { ds: Dataset; pos: Record<string, [number, number]>; sel: string | null; onSelect: (k: string) => void }) {
  const list = ds.transfers.filter(t => TRANSIT.includes(t.status));
  const refs = useRef<(THREE.Group | null)[]>([]);
  const gx = (wh: WarehouseId) => { const W = ds.warehouses.find(w => w.id === wh)!; return pos[wh][0] + gateX(W); };
  useFrame(() => {
    list.forEach((t, i) => {
      const g = refs.current[i]; if (!g) return; const a = gx(t.origin), b = gx(t.dest);
      const k = (simNow() * 0.022 + i * 0.37) % 1; const dir = Math.sign(b - a) || 1;
      g.position.x = a + (b - a) * (0.12 + 0.76 * ease(k)); g.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    });
  });
  return <>{list.map((t, i) => {
    const k = t.truckId ? 'truck:' + t.truckId : 'trf:' + t.id; const tr = ds.trucks.find(x => x.id === t.truckId);
    return <group key={t.id} ref={el => (refs.current[i] = el)} position={[0, 0, ROAD_Z + (gx(t.dest) > gx(t.origin) ? LANE : -LANE)]} onClick={e => { e.stopPropagation(); onSelect(k); }} {...hov}>
      <TruckModel brand={!tr || /propio|alas/i.test(tr.carrier) ? 'alas' : 'third'} carrier={tr?.carrier ?? ''} />
      {sel === k && <SelectBox size={[3.2, 4.4, 10.4]} center={[0, 2.2, 4.75]} label={`${tr?.plate ?? t.number} · En tránsito · posición ilustrativa`} />}
    </group>;
  })}</>;
}

/* ───────── Luz de entorno y cámara ───────── */
function Env() {
  const { gl, scene } = useThree();
  useEffect(() => { const pm = new THREE.PMREMGenerator(gl); const env = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = env; scene.environmentIntensity = 0.5; return () => { env.dispose(); pm.dispose(); scene.environment = null; }; }, [gl, scene]);
  return null;
}
const ISO = new THREE.Vector3(1, 0.98, 1.08).normalize(); const DIST = 320;
interface Anim { t: number; dur: number; from: THREE.Vector3; to: () => THREE.Vector3; z0: number; z1: number; rot: number; done: number }
function CameraRig({ cmd, home, panel = 0, selected }: { cmd: CamCmd; home: (w: number, h: number) => { target: THREE.Vector3; zoom: number }; panel?: number; selected: string | null }) {
  const ctl = useRef<OC>(null); const { camera, size } = useThree(); const anim = useRef<Anim | null>(null); const first = useRef(true); const pend = useRef(false);
  const H = home(size.width - (size.width >= 1100 ? panel : 0), size.height);
  const go = (to: () => THREE.Vector3, z1: number, dur = 1.3, rot = 0) => { const c = ctl.current; if (!c) return; anim.current = { t: 0, dur, from: c.target.clone(), to, z0: (camera as THREE.OrthographicCamera).zoom, z1, rot, done: 0 }; };
  useEffect(() => {
    const c = ctl.current; const cam = camera as THREE.OrthographicCamera; if (!c) return;
    if (first.current) { first.current = false; cam.position.copy(H.target.clone().add(ISO.clone().multiplyScalar(DIST))); cam.zoom = H.zoom; cam.updateProjectionMatrix(); c.target.copy(H.target); c.update(); return; }
    const T = H.target.clone(); go(() => T, H.zoom, 1.6);
  }, [H.target.x, H.target.z, H.zoom]); // eslint-disable-line
  useEffect(() => {
    const c = ctl.current; if (!c || !cmd.n) return; const cam = camera as THREE.OrthographicCamera; const here = c.target.clone();
    if (cmd.kind === 'in') go(() => here, Math.min(H.zoom * 7, cam.zoom * 1.35), 0.5);
    else if (cmd.kind === 'out') go(() => here, Math.max(H.zoom * 0.35, cam.zoom / 1.35), 0.5);
    else if (cmd.kind === 'left' || cmd.kind === 'right') go(() => here, cam.zoom, 0.7, cmd.kind === 'left' ? 0.45 : -0.45);
    else { const T = H.target.clone(); go(() => T, H.zoom, 1.2); }
  }, [cmd]); // eslint-disable-line
  useEffect(() => { pend.current = !!selected && !selected.startsWith('site:'); }, [selected]);
  useEffect(() => { const c = camera as THREE.OrthographicCamera; const off = size.width >= 1100 ? panel / 2 : 0; c.setViewOffset(size.width, size.height, off, 0, size.width, size.height); c.updateProjectionMatrix(); return () => { c.clearViewOffset(); }; }, [camera, size.width, size.height, panel]);
  useFrame((_, dt) => {
    const c = ctl.current; if (!c) return; const cam = camera as THREE.OrthographicCamera;
    if (pend.current) { const o = REG.get('__sel'); if (o) { pend.current = false; const kind = selected?.split(':')[0]; const f = kind === 'loc' || kind === 'pend' ? 2.8 : kind === 'fork' ? 2.2 : kind === 'truck' || kind === 'dock' ? 1.6 : 1.3; go(() => o.getWorldPosition(new THREE.Vector3()).setY(0), Math.max(cam.zoom, H.zoom * f), 1.4); } }
    const a = anim.current; if (!a) return;
    a.t += dt; const k = ease(Math.min(1, a.t / a.dur));
    const tgt = a.from.clone().lerp(a.to(), k); let off = cam.position.clone().sub(c.target);
    if (a.rot) { const dr = a.rot * k - a.done; a.done += dr; off = off.applyAxisAngle(new THREE.Vector3(0, 1, 0), dr); }
    c.target.copy(tgt); cam.position.copy(tgt).add(off); cam.zoom = a.z0 + (a.z1 - a.z0) * k; cam.updateProjectionMatrix(); c.update();
    if (k >= 1) anim.current = null;
  });
  return <OrbitControls ref={ctl as never} makeDefault enableDamping dampingFactor={0.09} minPolarAngle={0.35} maxPolarAngle={1.2} minZoom={H.zoom * 0.35} maxZoom={H.zoom * 7} screenSpacePanning />;
}

export function WarehouseScene(p: SceneProps) {
  const pos = useMemo(() => sitePositions(p.ds), [p.ds]);
  const forkMap = useMemo(() => opForklifts(p.ds), [p.ds]);
  const home = (w: number, h: number) => {
    if (p.scope === 'ALL') {
      const xs = p.ds.warehouses.flatMap(W => [pos[W.id][0] - W.layout.building.w / 2 - 22, pos[W.id][0] + W.layout.building.w / 2 + 14]);
      const lo = Math.min(...xs), hi = Math.max(...xs);
      return { target: new THREE.Vector3((hi + lo) / 2, 0, ROAD_Z - 32), zoom: Math.max(1.5, Math.min(w, h * 1.5) / ((hi - lo) * 1.08)) };
    }
    const W = p.ds.warehouses.find(x => x.id === p.scope)!; const [x, z] = pos[W.id]; const b = W.layout.building;
    return { target: new THREE.Vector3(x - 2, 0, z + b.d * 0.22 + 6), zoom: Math.max(2, Math.min(w, h * 1.5) / (b.w + 30)) };
  };
  return (
    <Canvas shadows orthographic dpr={[1, 2]} camera={{ zoom: 6, near: 1, far: 1400, position: [300, 280, 310] }} gl={{ antialias: false, preserveDrawingBuffer: true, stencil: false }}>
      <color attach="background" args={['#E9EDF5']} />
      <fog attach="fog" args={['#E9EDF5', DIST + 60, DIST + 330]} />
      <Env />
      <hemisphereLight args={['#FFFFFF', '#CCD5E3', 0.85]} />
      <directionalLight position={[70, 140, 90]} intensity={1.85} color="#FFF8EE" castShadow shadow-mapSize={[4096, 4096]} shadow-camera-left={-190} shadow-camera-right={190} shadow-camera-top={190} shadow-camera-bottom={-190} shadow-camera-near={10} shadow-camera-far={500} shadow-bias={-0.0004} shadow-normalBias={0.05} />
      <directionalLight position={[-80, 60, -50]} intensity={0.35} color="#DCE6FF" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, -0.02, 0]}><planeGeometry args={[2400, 2400]} /><meshStandardMaterial color="#F2F4F9" roughness={1} /></mesh>
      {p.ds.warehouses.map(W => <Site key={W.id} p={p} W={W} detail={p.scope === W.id} pos={pos[W.id]} forkMap={forkMap} />)}
      <Streets /><Neighbors />
      <TransitTrucks ds={p.ds} pos={pos} sel={p.selected} onSelect={p.onSelect} />
      <CameraRig cmd={p.cmd} home={home} panel={p.panelRight} selected={p.selected} />
      <EffectComposer multisampling={0} enableNormalPass={false}>
        <N8AO aoRadius={3} distanceFalloff={1.2} intensity={2.4} color="#16213A" halfRes quality="medium" />
        <SMAA />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      </EffectComposer>
    </Canvas>
  );
}
