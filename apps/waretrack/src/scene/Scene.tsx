/* Escena 3D de WARETRACK ALAS (React Three Fiber).
 * Cámara ortográfica isométrica · materiales PBR con texturas procedurales · entorno de luz (RoomEnvironment)
 * · sombras suaves + sombras de contacto · modelos propios detallados (camión, autoelevador, pallet).
 * Vista general: los dos depósitos, la ruta y los traslados en tránsito.
 * Vista de depósito: edificio en corte con racks y pallets por ubicación registrada, camiones en muelles,
 * autoelevadores y animación de carga ligada a los traslados en preparación (no decorativa). */
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Html, OrbitControls } from '@react-three/drei';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OC } from 'three-stdlib';
import type { Dataset, Scope, WarehouseId, Truck as TruckT, Forklift as ForkliftT, ZoneLayout, Transfer } from '../domain/types';
import { STATUS_META, TRANSIT, COMMITTED, type StockStatus } from '../domain/calc';
import { dockX, locationSlot, stagingSlots, LEVEL_H, zoneCell, type Slot } from './layout';
import { asphaltTex, blobTex, cartonTex, concreteTex, doorTex, floorTex, roofLogoTex, roofTex, trailerTex, wallTex, woodTex } from './textures';

export type StatusMaps = Record<WarehouseId, Map<string, StockStatus>>;
export type CamCmd = { n: number; kind: 'in' | 'out' | 'left' | 'right' | 'reset' };
export interface SceneProps {
  ds: Dataset; scope: Scope; intel: boolean; interior: boolean; visible: Set<StockStatus> | null;
  status: StatusMaps; selected: string | null; onSelect: (key: string | null) => void; cmd: CamCmd; highlight?: Set<string>;
  /** píxeles que tapa un panel a la derecha: se corre el encuadre la mitad */ panelRight?: number;
}

const C = { frame: '#2457D6', frameDark: '#1C46B0', wall: '#F4F6FA', wallBase: '#CED6E2', yellow: '#F2B705', rack: '#2457D6', beam: '#F08A24', leaf: ['#7CC46D', '#62B45C', '#8FD079'], trunk: '#8A6A4A', dim: '#DCE2EA', tire: '#1D232C', rim: '#C9D1DB', glass: '#22344F', chrome: '#D7DEE7' };
const RANK: StockStatus[] = ['CRITICO', 'SOBRESTOCK', 'SIN_MOVIMIENTO', 'BAJA', 'ALTA', 'NORMAL', 'SIN_HISTORIAL'];
const worst = (a: StockStatus, b: StockStatus) => (RANK.indexOf(a) <= RANK.indexOf(b) ? a : b);
const CARTON = ['#E3B97F', '#D6A86D', '#EBC795'];

/* ───────── Materiales compartidos ───────── */
type MatP = { color?: string; map?: THREE.Texture | null; rough?: number; metal?: number; emissive?: string; opacity?: number };
function Mat({ color = '#FFFFFF', map = null, rough = 0.7, metal = 0.02, emissive, opacity }: MatP) {
  return <meshStandardMaterial color={color} map={map} roughness={rough} metalness={metal} emissive={emissive ?? '#000000'} emissiveIntensity={emissive ? 1.2 : 0} transparent={opacity !== undefined} opacity={opacity ?? 1} />;
}
function Box({ p, s, r, cast = true, recv = true, ...m }: { p: [number, number, number]; s: [number, number, number]; r?: [number, number, number]; cast?: boolean; recv?: boolean } & MatP) {
  return <mesh position={p} rotation={r} castShadow={cast} receiveShadow={recv}><boxGeometry args={s} /><Mat {...m} /></mesh>;
}
function Cyl({ p, r = 0.5, h = 1, rot, seg = 20, cast = true, ...m }: { p: [number, number, number]; r?: number; h?: number; rot?: [number, number, number]; seg?: number; cast?: boolean } & MatP) {
  return <mesh position={p} rotation={rot} castShadow={cast} receiveShadow><cylinderGeometry args={[r, r, h, seg]} /><Mat {...m} /></mesh>;
}
function Blob({ p, s }: { p: [number, number, number]; s: [number, number] }) {
  return <mesh position={p} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}><planeGeometry args={s} /><meshBasicMaterial map={blobTex()} transparent depthWrite={false} /></mesh>;
}

/* ───────── Instancias ───────── */
interface IBox { x: number; y: number; z: number; sx: number; sy: number; sz: number; color: string; ry?: number }
function Boxes({ items, map, onClick, onHover, cast = true, rough = 0.75, metal = 0.02 }: { items: IBox[]; map?: THREE.Texture; onClick?: (i: number, e: ThreeEvent<MouseEvent>) => void; onHover?: (i: number | null) => void; cast?: boolean; rough?: number; metal?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current; if (!m) return; const o = new THREE.Object3D(); const c = new THREE.Color();
    items.forEach((b, i) => { o.position.set(b.x, b.y, b.z); o.scale.set(b.sx, b.sy, b.sz); o.rotation.set(0, b.ry || 0, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(b.color)); });
    m.count = items.length; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere();
  }, [items]);
  if (!items.length) return null;
  return (
    <instancedMesh key={items.length} ref={ref} args={[undefined, undefined, items.length]} castShadow={cast} receiveShadow
      onClick={onClick ? e => { e.stopPropagation(); if (e.instanceId !== undefined) onClick(e.instanceId, e); } : undefined}
      onPointerMove={onHover ? e => { e.stopPropagation(); onHover(e.instanceId ?? null); document.body.style.cursor = 'pointer'; } : undefined}
      onPointerOut={onHover ? () => { onHover(null); document.body.style.cursor = ''; } : undefined}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial map={map ?? null} roughness={rough} metalness={metal} />
    </instancedMesh>
  );
}

/* ───────── Camión (tractor + semirremolque, ~16 m) ─────────
 * Origen local = puerta trasera del remolque; el camión se extiende hacia +z (cabina adelante). */
export function TruckModel({ brand = 'alas', label }: { brand?: 'alas' | 'third'; label?: ReactNode }) {
  const side = useMemo(() => trailerTex(brand), [brand]);
  const cab = brand === 'alas' ? C.frame : '#F5F7FA';
  const L = 12.4, W = 2.55, H = 2.85, Y0 = 1.3;
  const wheel = (x: number, z: number, k: string) => <group key={k} position={[x, 0.52, z]}><Cyl p={[0, 0, 0]} r={0.52} h={0.42} rot={[0, 0, Math.PI / 2]} color={C.tire} rough={0.95} /><Cyl p={[x > 0 ? 0.22 : -0.22, 0, 0]} r={0.3} h={0.04} rot={[0, 0, Math.PI / 2]} color={C.rim} metal={0.6} rough={0.35} cast={false} /></group>;
  return (
    <group>
      <Blob p={[0, 0.03, 8]} s={[4.2, 18]} />
      {/* remolque */}
      <mesh position={[0, Y0 + H / 2, L / 2]} castShadow receiveShadow>
        <boxGeometry args={[W, H, L]} />
        {[side, side, null, null, null, null].map((m, i) => <meshStandardMaterial key={i} attach={`material-${i}`} map={m} color={m ? '#FFFFFF' : '#F7F9FC'} roughness={0.5} metalness={0.05} />)}
      </mesh>
      <Box p={[0, Y0 + H + 0.04, L / 2]} s={[W + 0.04, 0.08, L + 0.04]} color="#E2E8F0" cast={false} />
      <Box p={[0, Y0 + H / 2, -0.03]} s={[W - 0.1, H - 0.1, 0.06]} color="#E8EDF3" rough={0.45} />
      <Box p={[0, Y0 + H / 2, -0.07]} s={[0.04, H - 0.2, 0.02]} color="#94A3B8" cast={false} />
      {[-0.6, 0.6].map(x => <Box key={x} p={[x, Y0 + 1.1, -0.08]} s={[0.05, 1.8, 0.05]} color={C.chrome} metal={0.7} rough={0.3} cast={false} />)}
      <Box p={[0, Y0 - 0.15, 0.1]} s={[W, 0.22, 0.2]} color="#1F2937" />
      {[-0.95, 0.95].map(x => <Box key={'tl' + x} p={[x, Y0 - 0.05, -0.02]} s={[0.35, 0.14, 0.05]} color="#EF4444" emissive="#7F1D1D" cast={false} />)}
      {/* chasis y faldones */}
      <Box p={[0, Y0 - 0.25, L / 2 + 1.2]} s={[1.1, 0.3, L + 2.2]} color="#2B3340" />
      {[-1, 1].map(s => <Box key={'sk' + s} p={[s * (W / 2 - 0.05), Y0 - 0.35, L / 2 + 0.4]} s={[0.05, 0.5, 5.2]} color="#CBD5E1" cast={false} />)}
      {[[-1, 0.9], [1, 0.9], [-1, 2.1], [1, 2.1], [-1, 3.3], [1, 3.3]].map(([s, z], i) => wheel(s * 1.02, z, 'w' + i))}
      <Box p={[0, 0.75, 4.6]} s={[0.12, 1.2, 0.12]} color="#475569" />
      {/* tractor */}
      <group position={[0, 0, L + 0.45]}>
        <Box p={[0, 0.85, 1.6]} s={[2.4, 0.45, 4.4]} color="#2B3340" />
        <Box p={[0, 2.25, 2.6]} s={[2.5, 2.3, 2.2]} color={cab} rough={0.35} metal={0.25} />
        <Box p={[0, 3.6, 2.45]} s={[2.4, 0.55, 1.9]} color={cab} rough={0.35} metal={0.25} />
        <Box p={[0, 3.15, 1.0]} s={[2.3, 1.2, 0.7]} color={cab} rough={0.35} metal={0.25} />
        <Box p={[0, 2.75, 3.71]} s={[2.2, 1.0, 0.04]} color={C.glass} rough={0.1} metal={0.4} cast={false} />
        {[-1, 1].map(s => <Box key={'sw' + s} p={[s * 1.255, 2.85, 2.95]} s={[0.03, 0.75, 0.9]} color={C.glass} rough={0.1} metal={0.4} cast={false} />)}
        <Box p={[0, 1.55, 3.72]} s={[1.5, 0.75, 0.05]} color="#1E293B" rough={0.4} metal={0.5} cast={false} />
        {[-0.85, 0.85].map(x => <Box key={'hl' + x} p={[x, 1.5, 3.73]} s={[0.4, 0.22, 0.04]} color="#FFFFFF" emissive="#FFF7D6" cast={false} />)}
        <Box p={[0, 0.95, 3.75]} s={[2.5, 0.35, 0.18]} color={C.chrome} metal={0.6} rough={0.3} />
        {[-1, 1].map(s => <group key={'mi' + s}><Box p={[s * 1.45, 2.95, 3.4]} s={[0.06, 0.06, 0.4]} color="#334155" cast={false} /><Box p={[s * 1.62, 2.75, 3.4]} s={[0.1, 0.55, 0.22]} color="#111827" /></group>)}
        {[-1, 1].map(s => <Cyl key={'ft' + s} p={[s * 1.15, 1.05, 1.4]} r={0.32} h={1.1} rot={[Math.PI / 2, 0, 0]} color={C.chrome} metal={0.7} rough={0.3} />)}
        {[-1, 1].map(s => <Box key={'st' + s} p={[s * 1.28, 1.3, 2.2]} s={[0.12, 0.5, 0.6]} color="#334155" cast={false} />)}
        <Cyl p={[1.05, 3.6, 0.85]} r={0.09} h={1.8} color={C.chrome} metal={0.7} rough={0.3} />
        {[[-1, 3.0], [1, 3.0], [-1, 0.3], [1, 0.3], [-1, -0.6], [1, -0.6]].map(([s, z], i) => wheel(s * 1.05, z, 'tw' + i))}
      </group>
      {label && <Html position={[0, 5.6, 7]} center zIndexRange={[20, 0]}>{label}</Html>}
    </group>
  );
}

/* ───────── Autoelevador ─────────
 * Origen = centro del chasis; horquillas hacia +z. `lift` 0..1 eleva el carro; `load` muestra un pallet. */
function ForkliftModel({ liftRef, load, maint, beacon }: { liftRef?: React.RefObject<THREE.Group>; load?: boolean; maint?: boolean; beacon?: boolean }) {
  const body = maint ? '#9AA4B2' : C.yellow;
  return (
    <group>
      <Blob p={[0, 0.03, 0.3]} s={[2.4, 3.6]} />
      <Box p={[0, 0.62, -0.05]} s={[1.15, 0.7, 1.9]} color={body} rough={0.4} metal={0.15} />
      <mesh position={[0, 0.78, -1.05]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.5, 0.5, 1.15, 24, 1, false, 0, Math.PI]} /><Mat color="#2D3542" rough={0.55} metal={0.3} /></mesh>
      <Box p={[0, 1.02, -0.25]} s={[0.55, 0.15, 0.5]} color="#1F2937" />
      <Box p={[0, 1.3, -0.48]} s={[0.55, 0.55, 0.1]} color="#1F2937" />
      <Cyl p={[0, 1.25, 0.35]} r={0.03} h={0.5} rot={[0.5, 0, 0]} color="#111827" />
      <Cyl p={[0, 1.42, 0.45]} r={0.16} h={0.03} rot={[0.5, 0, 0]} color="#111827" />
      <Cyl p={[0, 1.25, -1.0]} r={0.2} h={0.75} rot={[0, 0, Math.PI / 2]} color="#E5E7EB" metal={0.5} rough={0.35} />
      {[[-0.52, 0.62], [0.52, 0.62], [-0.52, -0.75], [0.52, -0.75]].map(([x, z], i) => <Box key={i} p={[x, 1.55, z]} s={[0.07, 1.35, 0.07]} color="#1F2937" metal={0.4} />)}
      <Box p={[0, 2.24, -0.06]} s={[1.15, 0.06, 1.45]} color="#1F2937" metal={0.4} />
      {[-0.3, 0, 0.3].map(x => <Box key={'g' + x} p={[x, 2.29, -0.06]} s={[0.04, 0.04, 1.4]} color="#374151" cast={false} />)}
      {beacon && <mesh position={[0, 2.38, -0.6]}><sphereGeometry args={[0.1, 12, 8]} /><Mat color="#F59E0B" emissive="#F59E0B" /></mesh>}
      {/* mástil */}
      {[-0.42, 0.42].map(x => <Box key={'m' + x} p={[x, 1.42, 1.0]} s={[0.12, 2.6, 0.16]} color="#4B5563" metal={0.55} rough={0.35} />)}
      {[0.55, 1.6, 2.65].map(y => <Box key={'mx' + y} p={[0, y, 1.0]} s={[0.96, 0.08, 0.1]} color="#4B5563" metal={0.55} />)}
      <group ref={liftRef}>
        <Box p={[0, 0.45, 1.12]} s={[1.0, 0.55, 0.08]} color="#374151" metal={0.5} />
        {[-0.3, 0.3].map(x => <Box key={'f' + x} p={[x, 0.2, 1.72]} s={[0.12, 0.06, 1.15]} color="#6B7280" metal={0.6} rough={0.3} />)}
        {load && <group position={[0, 0.24, 1.75]}><PalletModel /></group>}
      </group>
      {[[-0.55, 0.55], [0.55, 0.55], [-0.55, -0.8], [0.55, -0.8]].map(([x, z], i) => <Cyl key={'w' + i} p={[x, 0.3, z]} r={0.3} h={0.26} rot={[0, 0, Math.PI / 2]} color={C.tire} rough={0.95} />)}
      <Box p={[0, 0.7, 0.88]} s={[1.18, 0.25, 0.06]} color="#111827" cast={false} />
    </group>
  );
}
function PalletModel({ color = CARTON[0] }: { color?: string }) {
  return <group>
    <Box p={[0, 0.07, 0]} s={[1.2, 0.14, 1.0]} map={woodTex()} color="#FFFFFF" rough={0.85} />
    <Box p={[0, 0.6, 0]} s={[1.1, 0.92, 0.92]} map={cartonTex()} color={color} rough={0.9} />
  </group>;
}

/* ───────── Edificio ───────── */
function Roof({ w, d, h }: { w: number; d: number; h: number }) {
  const bays = Math.max(2, Math.round(w / 16)); const bw = w / bays; const ang = 0.15; const half = bw / 2 / Math.cos(ang);
  const tex = useMemo(() => { const t = roofTex(Math.round(half * 1.6)).clone(); t.needsUpdate = true; t.repeat.set(Math.max(4, Math.round(d / 1.2)), 1); t.rotation = Math.PI / 2; return t; }, [half, d]);
  return (
    <group position={[0, h, 0]}>
      {Array.from({ length: bays }).map((_, i) => {
        const cx = -w / 2 + (i + 0.5) * bw; const top = Math.tan(ang) * bw / 2;
        return (
          <group key={i} position={[cx, 0, 0]}>
            <Box p={[-bw / 4, top / 2 + 0.2, 0]} s={[half + 0.06, 0.3, d + 1]} r={[0, 0, ang]} map={tex} color="#FFFFFF" rough={0.42} metal={0.45} />
            <Box p={[bw / 4, top / 2 + 0.2, 0]} s={[half + 0.06, 0.3, d + 1]} r={[0, 0, -ang]} map={tex} color="#E4EBFF" rough={0.42} metal={0.45} />
            <Box p={[0, top + 0.38, 0]} s={[0.55, 0.16, d + 1.1]} color="#DCE5F7" metal={0.4} rough={0.4} />
            <Box p={[bw / 2 - 0.05, 0.25, 0]} s={[0.35, 0.3, d + 1.05]} color="#F2F5FA" cast={false} />
            {[0.3, 0.7].map(k => <Box key={k} p={[-bw / 2 + k * bw, Math.tan(ang) * (bw / 2 - Math.abs(-bw / 2 + k * bw)) + 0.42, -d / 4]} s={[1.4, 0.12, 2.4]} color="#BFD2FF" rough={0.15} metal={0.3} cast={false} />)}
          </group>
        );
      })}
      <Box p={[0, 0.15, d / 2 + 0.55]} s={[w + 1, 0.55, 0.2]} color="#FFFFFF" />
      <Box p={[0, 0.15, -d / 2 - 0.55]} s={[w + 1, 0.55, 0.2]} color="#FFFFFF" />
      <group position={[-w / 2 + bw * 0.5, Math.tan(ang) * bw / 2 + 0.55, d / 5]}>
        <mesh castShadow rotation={[0, 0, 0]}><cylinderGeometry args={[3.1, 3.1, 0.22, 48]} /><meshStandardMaterial attach="material-0" color="#FFFFFF" /><meshStandardMaterial attach="material-1" map={roofLogoTex()} /><meshStandardMaterial attach="material-2" color="#FFFFFF" /></mesh>
      </group>
    </group>
  );
}

function Building({ wh, interior }: { wh: Dataset['warehouses'][number]; interior: boolean }) {
  const { w, d, h } = wh.layout.building; const t = 0.45; const low = 1.5;
  const docks = Array.from({ length: wh.layout.docks }, (_, i) => dockX(wh.layout, i));
  const wt = useMemo(() => wallTex(Math.round(w / 4)), [w]); const wtd = useMemo(() => { const x = wallTex(Math.round(d / 4)).clone(); x.repeat.set(Math.round(d / 4), 1); x.needsUpdate = true; return x; }, [d]);
  const front = interior ? low : h; const right = interior ? low : h;
  return (
    <group>
      <Blob p={[0, 0.02, 0]} s={[w + 8, d + 8]} />
      <mesh position={[0, 0.12, 0]} receiveShadow><boxGeometry args={[w, 0.24, d]} /><Mat map={floorTex(Math.round(w / 6), Math.round(d / 6))} color="#FFFFFF" rough={0.55} /></mesh>
      {/* corte: fondo e izquierda completos; frente y derecha bajos para ver el interior */}
      <Box p={[0, h / 2, -d / 2]} s={[w, h, t]} map={wt} color="#FFFFFF" rough={0.6} />
      <Box p={[-w / 2, h / 2, 0]} s={[t, h, d]} map={wtd} color="#FFFFFF" rough={0.6} />
      <Box p={[w / 2, right / 2, 0]} s={[t, right, d]} map={wtd} color="#FFFFFF" rough={0.6} />
      {(() => { const segs: [number, number][] = []; let x0 = -w / 2; const dw = 3.8; for (const x of docks) { segs.push([x0, x - dw / 2]); x0 = x + dw / 2; } segs.push([x0, w / 2]);
        return <>{segs.map(([a, b], i) => <Box key={i} p={[(a + b) / 2, front / 2, d / 2]} s={[b - a, front, t]} map={wt} color="#FFFFFF" rough={0.6} />)}
          {!interior && <Box p={[0, (h + 4.1) / 2, d / 2]} s={[w, h - 4.1, t]} map={wt} color="#FFFFFF" rough={0.6} />}</>; })()}
      {/* zócalo */}
      <Box p={[0, 0.6, d / 2 + 0.24]} s={[w, 1.2, 0.05]} color={C.wallBase} cast={false} />
      <Box p={[0, 0.6, -d / 2 - 0.24]} s={[w, 1.2, 0.05]} color={C.wallBase} cast={false} />
      {/* columnas estructurales azules */}
      {[...Array(Math.round(w / 12) + 1)].map((_, i) => { const x = -w / 2 + i * (w / Math.round(w / 12)); return <Box key={'pc' + i} p={[x, h / 2, -d / 2 - 0.05]} s={[0.55, h, 0.6]} color={C.frame} rough={0.4} metal={0.3} />; })}
      {[-w / 2, w / 2].map((x, i) => <Box key={'cf' + i} p={[x, (x < 0 || !interior ? h : low) / 2, d / 2]} s={[0.7, x < 0 || !interior ? h : low, 0.7]} color={C.frame} rough={0.4} metal={0.3} />)}
      {[-d / 2, d / 2].map((z, i) => <Box key={'cl' + i} p={[-w / 2, h / 2, z]} s={[0.7, h, 0.7]} color={C.frame} rough={0.4} metal={0.3} />)}
      {interior && <Box p={[0, h - 0.4, -d / 2 + 0.3]} s={[w, 0.5, 0.25]} color={C.frame} />}
      {interior && <Box p={[-w / 2 + 0.3, h - 0.4, 0]} s={[0.25, 0.5, d]} color={C.frame} />}
      {/* ventanas altas */}
      {Array.from({ length: Math.floor(w / 9) }).map((_, i) => <Box key={'wb' + i} p={[-w / 2 + 4.5 + i * 9, h - 2.2, -d / 2 + 0.25]} s={[5, 1.1, 0.05]} color="#A9C2F5" rough={0.1} metal={0.3} cast={false} />)}
      {/* muelles */}
      {docks.map((x, i) => (
        <group key={i} position={[x, 0, d / 2]}>
          <Box p={[0, 3.45, 0.35]} s={[4.4, 0.45, 0.55]} color={C.frame} rough={0.35} metal={0.3} />
          {[-2, 2].map(s => <Box key={s} p={[s, 1.75, 0.35]} s={[0.4, 3.5, 0.55]} color={C.frame} rough={0.35} metal={0.3} />)}
          <Box p={[0, 3.95, 0.9]} s={[4.6, 0.12, 1.6]} color="#E2E8F0" />
          <Box p={[0, interior ? 3.0 : 1.75, 0.12]} s={[3.6, interior ? 0.9 : 3.3, 0.08]} map={doorTex()} color="#FFFFFF" rough={0.5} metal={0.2} />
          <Box p={[0, 0.6, 1.0]} s={[3.6, 1.2, 1.6]} color="#C5CDD8" />
          <Box p={[0, 1.215, 1.0]} s={[2.4, 0.03, 1.5]} color="#9AA6B5" metal={0.5} rough={0.4} cast={false} />
          {[-1.55, 1.55].map(s => <Box key={'bp' + s} p={[s, 1.0, 1.85]} s={[0.35, 0.5, 0.2]} color="#111827" />)}
          {[-1.55, 1.55].map(s => <Box key={'yb' + s} p={[s, 0.3, 1.85]} s={[0.36, 0.6, 0.21]} color={C.yellow} cast={false} />)}
          <Box p={[2.55, 2.6, 0.3]} s={[0.28, 0.5, 0.1]} color="#111827" cast={false} />
          <mesh position={[2.55, 2.72, 0.36]}><sphereGeometry args={[0.07, 10, 8]} /><Mat color="#22C55E" emissive="#16A34A" /></mesh>
          <Html position={[0, 4.5, 0.6]} center zIndexRange={[5, 0]}><div className="rounded bg-white/90 px-1.5 text-[10px] font-extrabold text-brand-700 ring-1 ring-brand-200">{i + 1}</div></Html>
        </group>
      ))}
      {!interior && <Roof w={w} d={d} h={h} />}
      {/* anexo de oficinas */}
      <group position={[-w / 2 - 5.5, 0, -d / 4]}>
        <Blob p={[0, 0.02, 0]} s={[13, 17]} />
        <Box p={[0, 2.7, 0]} s={[11, 5.4, 14]} map={wallTex(3)} color="#FFFFFF" />
        <Box p={[0, 5.6, 0]} s={[11.8, 0.45, 14.8]} map={roofTex(4)} color="#FFFFFF" rough={0.4} metal={0.45} />
        {[-4.2, -1.4, 1.4, 4.2].map(z => <Box key={z} p={[-5.53, 3.2, z]} s={[0.05, 1.5, 2.2]} color="#9DB9F2" rough={0.1} metal={0.3} cast={false} />)}
        <Box p={[-5.55, 1.2, 0]} s={[0.06, 2.4, 1.8]} color={C.frame} cast={false} />
      </group>
    </group>
  );
}

/* ───────── Interior ───────── */
function Racks({ zones }: { zones: ZoneLayout[] }) {
  const { up, beams } = useMemo(() => {
    const up: IBox[] = [], beams: IBox[] = [];
    for (const z of zones) {
      if (z.kind !== 'rack') continue; const { cw, cd, pd } = zoneCell(z); const H = z.levels * LEVEL_H + 0.5;
      for (let r = 0; r < z.racks; r++) {
        const rz = z.z - z.d / 2 + (r + 0.5) * cd;
        for (const side of [-1, 1]) {
          const sz = rz + side * (pd / 2 + 0.1);
          for (let p = 0; p <= z.positions; p++) up.push({ x: z.x - z.w / 2 + p * cw, y: H / 2 + 0.24, z: sz, sx: 0.12, sy: H, sz: 0.12, color: C.rack });
          for (let l = 0; l < z.levels; l++) beams.push({ x: z.x, y: 0.3 + l * LEVEL_H + (l ? 0 : 0), z: sz, sx: z.w, sy: 0.12, sz: 0.09, color: C.beam });
        }
        for (let p = 0; p <= z.positions; p++) for (let k = 0; k < 3; k++) up.push({ x: z.x - z.w / 2 + p * cw, y: 0.8 + k * (H / 3), z: rz, sx: 0.05, sy: 0.05, sz: pd + 0.2, color: C.rack });
      }
    }
    return { up, beams };
  }, [zones]);
  return <><Boxes items={up} cast={false} rough={0.4} metal={0.4} /><Boxes items={beams} cast={false} rough={0.45} metal={0.3} /></>;
}

function ZoneFloors({ zones, works }: { zones: ZoneLayout[]; works: Dataset['works'] }) {
  return <>{zones.map(z => {
    const act = works.filter(w => w.zoneId === z.id && ['pendiente', 'asignado', 'proceso'].includes(w.status));
    const lc = z.kind === 'muelle' ? C.yellow : '#B8C6DB';
    return (
      <group key={z.id}>
        {z.kind === 'muelle' && <Box p={[z.x, 0.245, z.z]} s={[z.w + 0.6, 0.01, z.d + 0.6]} color="#FFF5D1" cast={false} />}
        {[-1, 1].map(s => <Box key={'h' + s} p={[z.x, 0.25, z.z + s * (z.d / 2 + 0.3)]} s={[z.w + 0.7, 0.012, 0.14]} color={lc} cast={false} />)}
        {[-1, 1].map(s => <Box key={'v' + s} p={[z.x + s * (z.w / 2 + 0.3), 0.25, z.z]} s={[0.14, 0.012, z.d + 0.7]} color={lc} cast={false} />)}
        <Html position={[z.x - z.w / 2 + 0.4, 0.4, z.z - z.d / 2 - 0.4]} zIndexRange={[10, 0]}>
          <div className="-translate-y-full whitespace-nowrap rounded-md bg-white/95 px-2 py-0.5 text-[11px] font-bold text-ink-700 shadow-sm ring-1 ring-ink-200">{z.name}</div>
        </Html>
        {act.length > 0 && (
          <Html position={[z.x + z.w / 2 - 3, 7, z.z - z.d / 4]} center zIndexRange={[30, 0]}>
            <div className="flex flex-col items-center">
              <div className="whitespace-nowrap rounded-xl bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-900 shadow-card ring-1 ring-ink-200">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-brand-600"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-brand-500" /></span>{act.length} trabajo{act.length > 1 ? 's' : ''} activo{act.length > 1 ? 's' : ''}</div>
                {act.slice(0, 2).map(w => <div key={w.id}>{w.category}</div>)}
              </div>
              <div className="h-5 w-0.5 bg-brand-500" />
              <svg width="26" height="34" viewBox="0 0 24 32" className="drop-shadow"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 32 12 32s12-11.5 12-20.3C24 5.2 18.6 0 12 0z" fill="#2457D6" /><circle cx="12" cy="11.5" r="4.5" fill="#fff" /></svg>
            </div>
          </Html>
        )}
      </group>
    );
  })}</>;
}

interface PSlot { key: string; s: Slot; status: StockStatus | null; blocked: boolean; ghost?: boolean; hl: boolean; qty: number }
function Pallets({ slots, intel, visible, selected, onSelect }: { slots: PSlot[]; intel: boolean; visible: Set<StockStatus> | null; selected: string | null; onSelect: (k: string) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const { bases, loads, sel } = useMemo(() => {
    const bases: IBox[] = [], loads: IBox[] = []; let sel: Slot | null = null;
    slots.forEach((p, i) => {
      const { x, y, z, w, d } = p.s; let color = CARTON[i % 3];
      const st = p.blocked ? 'CRITICO' : p.status;
      if (intel) color = st ? (visible && !visible.has(st) ? C.dim : STATUS_META[st].color) : '#F59E0B';
      if (p.ghost) color = '#A9C1FF';
      if (p.hl) color = '#5B86F5';
      if (hover === i) color = new THREE.Color(color).offsetHSL(0, 0, -0.1).getStyle();
      if (selected === p.key && !sel) sel = p.s;
      const hgt = Math.min(1.25, 0.55 + Math.log10(1 + p.qty) * 0.28);
      bases.push({ x, y: y + 0.08, z, sx: w, sy: 0.15, sz: d, color: '#FFFFFF' });
      loads.push({ x, y: y + 0.16 + hgt / 2, z, sx: w * 0.92, sy: hgt, sz: d * 0.9, color });
    });
    return { bases, loads, sel: sel as Slot | null };
  }, [slots, intel, visible, selected, hover]);
  return <>
    <Boxes items={bases} map={woodTex()} cast={false} rough={0.85} />
    <Boxes items={loads} map={cartonTex()} rough={0.85} onClick={i => onSelect(slots[i].key)} onHover={setHover} />
    {sel && <SelRing s={sel} />}
  </>;
}
function SelRing({ s }: { s: Slot }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => { if (ref.current) { const k = 1 + Math.sin(clock.elapsedTime * 4) * 0.06; ref.current.scale.set(k, 1, k); } });
  return <group position={[s.x, s.y + 0.7, s.z]}>
    <mesh ref={ref}><boxGeometry args={[s.w + 0.35, 1.7, s.d + 0.35]} /><meshBasicMaterial color="#2457D6" wireframe transparent opacity={0.9} /></mesh>
    <mesh position={[0, 1.6, 0]}><coneGeometry args={[0.35, 0.7, 4]} /><meshStandardMaterial color="#2457D6" emissive="#2457D6" emissiveIntensity={0.4} /></mesh>
  </group>;
}

function Trees({ items }: { items: [number, number, number][] }) {
  const trunks = useMemo(() => items.map(([x, z, s]) => ({ x, y: 1.1 * s, z, sx: 0.32 * s, sy: 2.2 * s, sz: 0.32 * s, color: C.trunk })), [items]);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current; if (!m) return; const o = new THREE.Object3D(); const c = new THREE.Color();
    items.forEach(([x, z, s], i) => { o.position.set(x, 3.1 * s, z); o.scale.set(1.5 * s, 1.8 * s, 1.5 * s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(C.leaf[i % 3])); });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [items]);
  return <>
    <Boxes items={trunks} rough={0.9} />
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} castShadow><sphereGeometry args={[1, 14, 10]} /><meshStandardMaterial roughness={0.85} /></instancedMesh>
  </>;
}

/* ───────── Operación de carga animada ─────────
 * Solo existe si hay un traslado en preparación / listo con un camión asignado en un muelle del origen.
 * El autoelevador lleva un pallet desde la ubicación registrada del producto hasta el camión y vuelve. */
function LoadingOp({ ds, t, wh, zones, b, label }: { ds: Dataset; t: Transfer; wh: WarehouseId; zones: ZoneLayout[]; b: Dataset['warehouses'][number]['layout']; label: string }) {
  const truck = ds.trucks.find(x => x.id === t.truckId)!;
  const path = useMemo(() => {
    const dx = dockX(b, (truck.dock! - 1) % b.docks); const D = b.building.d / 2;
    const bal = ds.balances.filter(x => x.warehouseId === wh && x.productId === t.items[0].productId && x.locationId).sort((a, c) => c.qty - a.qty)[0];
    const loc = bal && ds.locations.find(l => l.id === bal.locationId); const z = loc && zones.find(q => q.id === loc.zoneId);
    const pts: THREE.Vector3[] = [];
    if (loc && z) {
      const s = locationSlot(z, loc); const { cd } = zoneCell(z); const aisle = s.z + cd / 2; const cross = z.x + z.w / 2 + 1.7;
      pts.push(new THREE.Vector3(s.x, 0, aisle - 0.2), new THREE.Vector3(s.x + 1.2, 0, aisle), new THREE.Vector3(cross - 1, 0, aisle), new THREE.Vector3(cross, 0, aisle + 1.5), new THREE.Vector3(cross, 0, D - 3), new THREE.Vector3(cross + Math.sign(dx - cross) * 2, 0, D - 2));
    } else pts.push(new THREE.Vector3(dx - 6, 0, D - 6), new THREE.Vector3(dx - 3, 0, D - 2.5));
    pts.push(new THREE.Vector3(dx, 0, D - 2), new THREE.Vector3(dx, 0, D + 1.4), new THREE.Vector3(dx, 0, D + 3.2));
    return { curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.3), pickY: loc ? Math.min(2.6, (loc.level - 1) * LEVEL_H) : 0 };
  }, [ds.balances, ds.locations, zones, t, wh, b, truck]);
  const g = useRef<THREE.Group>(null); const lift = useRef<THREE.Group>(null); const [carry, setCarry] = useState(true);
  useFrame(({ clock }) => {
    const T = 30, k = clock.elapsedTime % T; let u: number, ly: number, c: boolean;
    if (k < 3) { u = 0; ly = path.pickY * Math.sin((k / 3) * Math.PI); c = k > 1.5; }       // toma el pallet
    else if (k < 14) { u = (k - 3) / 11; ly = 0.15; c = true; }                         // viaja al camión
    else if (k < 17) { u = 1; ly = 0.15 + 0.9 * Math.sin(((k - 14) / 3) * Math.PI); c = k < 15.5; } // deja el pallet
    else if (k < 28) { u = 1 - (k - 17) / 11; ly = 0.05; c = false; }                   // vuelve
    else { u = 0; ly = 0.05; c = false; }
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; // suavizado
    const p = path.curve.getPointAt(Math.min(1, Math.max(0, e))); const tg = path.curve.getTangentAt(Math.min(0.999, Math.max(0.001, e)));
    if (g.current) { g.current.position.set(p.x, 0.24, p.z); const back = k >= 17 && k < 28; g.current.rotation.y = Math.atan2(tg.x, tg.z) + (back ? Math.PI : 0); }
    if (lift.current) lift.current.position.y = ly;
    if (c !== carry) setCarry(c);
  });
  return <group ref={g}>
    <ForkliftModel liftRef={lift} load={carry} beacon />
    <Html position={[0, 3.4, 0]} center zIndexRange={[25, 0]}><div className="whitespace-nowrap rounded-lg bg-white/95 px-2 py-1 text-[11px] font-semibold text-ink-900 shadow-card ring-1 ring-ink-200"><span className="text-amber-600">●</span> {label}</div></Html>
  </group>;
}

/* ───────── Un depósito ───────── */
function Site({ p, wh, detail, offset }: { p: SceneProps; wh: WarehouseId; detail: boolean; offset: [number, number] }) {
  const { ds } = p; const W = ds.warehouses.find(w => w.id === wh)!; const { building: b, yard } = W.layout;
  const zones = useMemo(() => ds.zones.filter(z => z.warehouseId === wh), [ds.zones, wh]);
  const interior = detail && p.interior;
  const slots = useMemo<PSlot[]>(() => {
    if (!interior) return [];
    const zmap = new Map(zones.map(z => [z.id, z])); const lmap = new Map(ds.locations.map(l => [l.id, l]));
    const st = p.status[wh]; const by = new Map<string, PSlot>(); let pend = 0, pendQ = 0;
    for (const bal of ds.balances) {
      if (bal.warehouseId !== wh || bal.qty <= 0) continue;
      const s0 = st.get(bal.productId) ?? 'SIN_HISTORIAL';
      if (!bal.locationId) { pend++; pendQ += bal.qty; continue; }
      const l = lmap.get(bal.locationId); const z = l && zmap.get(l.zoneId); if (!l || !z) continue;
      const prev = by.get(l.id); const hl = !!p.highlight?.has(`${wh}|${bal.productId}`);
      if (prev) { prev.status = worst(prev.status!, s0); prev.blocked ||= bal.blocked > 0; prev.hl ||= hl; prev.qty += bal.qty; }
      else by.set(l.id, { key: 'loc:' + l.id, s: locationSlot(z, l), status: s0, blocked: bal.blocked > 0, hl, qty: bal.qty });
    }
    const stg = zones.find(z => z.kind === 'muelle');
    const inbound = ds.transfers.filter(t => t.dest === wh && ['transito', 'recepcion'].includes(t.status));
    const extra = stagingSlots(stg, Math.min(pend, 24) + inbound.length, b);
    const out = [...by.values()];
    for (let i = 0; i < Math.min(pend, 24); i++) out.push({ key: 'pend:' + wh, s: extra[i], status: null, blocked: false, hl: false, qty: pendQ / pend });
    inbound.forEach((t, i) => out.push({ key: 'trf:' + t.id, s: extra[Math.min(pend, 24) + i], status: null, blocked: false, ghost: true, hl: false, qty: 50 }));
    return out;
  }, [interior, zones, ds.balances, ds.locations, ds.transfers, p.status, p.highlight, wh, b]);

  const trucks = ds.trucks.filter(t => t.warehouseId === wh && t.status === 'en_muelle' && t.dock);
  const loading = interior ? ds.transfers.filter(t => t.origin === wh && COMMITTED.includes(t.status) && t.status !== 'pendiente' && t.truckId && trucks.some(x => x.id === t.truckId)) : [];
  const opLift = loading.length ? ds.forklifts.find(f => f.warehouseId === wh && f.status === 'en_uso') : undefined;
  const lifts = ds.forklifts.filter(f => f.warehouseId === wh && f.id !== opLift?.id);
  const trees = useMemo<[number, number, number][]>(() => {
    const out: [number, number, number][] = []; const R = (k: number) => (Math.sin(k * 9301.7 + (wh === 'CEN' ? 1 : 7) * 4929.3) + 1) / 2;
    for (let i = 0; i < 8; i++) out.push([-b.w / 2 - 17 - R(i) * 5, -b.d / 2 + 2 + i * (b.d / 7.5), 0.85 + R(i + 3) * 0.45]);
    for (let i = 0; i < 8; i++) out.push([b.w / 2 + 6.5 + R(i + 7) * 4, -b.d / 2 + 2 + i * (b.d / 7.5), 0.85 + R(i + 5) * 0.45]);
    for (let i = 0; i < 8; i++) out.push([-b.w / 2 + 2 + i * (b.w / 7.5), -b.d / 2 - 7 - R(i + 2) * 3, 0.8 + R(i) * 0.5]);
    return out;
  }, [b.w, b.d, wh]);
  const yardTex = useMemo(() => asphaltTex(Math.round(yard.w / 8), Math.round(yard.d / 8)), [yard.w, yard.d]);

  return (
    <group position={[offset[0], 0, offset[1]]} onPointerMissed={() => detail && p.onSelect(null)}>
      {/* vereda perimetral + patio */}
      <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[b.w + 44, b.d + 22]} /><Mat map={concreteTex(Math.round((b.w + 44) / 5), Math.round((b.d + 22) / 5))} color="#FFFFFF" rough={0.9} /></mesh>
      <mesh position={[0, 0.03, b.d / 2 + yard.d / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[yard.w, yard.d]} /><Mat map={yardTex} color="#FFFFFF" rough={0.95} /></mesh>
      <Box p={[0, 0.06, b.d / 2 + yard.d + 0.1]} s={[yard.w, 0.12, 0.25]} color="#E2E8F0" cast={false} />
      {Array.from({ length: W.layout.docks }).map((_, i) => {
        const x = dockX(W.layout, i);
        return <group key={i}>
          {[-2.25, 2.25].map(s => <Box key={s} p={[x + s, 0.045, b.d / 2 + 9]} s={[0.16, 0.02, 15]} color={C.yellow} cast={false} recv={false} />)}
          <Box p={[x, 0.045, b.d / 2 + 16.4]} s={[4.66, 0.02, 0.16]} color={C.yellow} cast={false} recv={false} />
        </group>;
      })}
      {Array.from({ length: Math.floor(yard.w / 7) }).map((_, i) => <Box key={'l' + i} p={[-yard.w / 2 + 3.5 + i * 7, 0.045, b.d / 2 + yard.d - 4]} s={[3.2, 0.02, 0.28]} color="#FFFFFF" cast={false} recv={false} />)}
      {/* cerco y garita */}
      {[-1, 1].map(s => <Box key={'fn' + s} p={[s * (yard.w / 2 + 0.2), 0.6, b.d / 2 + yard.d / 2]} s={[0.08, 1.2, yard.d]} color="#94A3B8" metal={0.4} rough={0.4} />)}
      <group position={[yard.w / 2 - 4, 0, b.d / 2 + yard.d - 2.5]}><Box p={[0, 1.4, 0]} s={[3, 2.8, 2.6]} map={wallTex(1)} color="#FFFFFF" /><Box p={[0, 2.95, 0]} s={[3.6, 0.3, 3.2]} color={C.frame} /><Box p={[-1.52, 1.7, 0]} s={[0.04, 1, 1.8]} color="#9DB9F2" cast={false} /><Box p={[-5, 1.1, 0.4]} s={[6, 0.14, 0.14]} color="#EF4444" /></group>
      <Building wh={W} interior={interior} />
      {interior && <>
        <ZoneFloors zones={zones} works={ds.works} />
        <Racks zones={zones} />
        <Pallets slots={slots} intel={p.intel} visible={p.visible} selected={p.selected} onSelect={p.onSelect} />
      </>}
      {trucks.map(t => <TruckAt key={t.id} t={t} x={dockX(W.layout, (t.dock! - 1) % W.layout.docks)} z={b.d / 2 + 1.95} detail={detail} loading={loading.find(x => x.truckId === t.id)} demo={ds.mode === 'demo'} />)}
      {loading.map(t => opLift && <LoadingOp key={t.id} ds={ds} t={t} wh={wh} zones={zones} b={W.layout} label={`${opLift.code} · carga ${t.number}${ds.mode === 'demo' ? ' (DEMO)' : ''}`} />)}
      {lifts.map((f, i) => <ForkliftAt key={f.id} f={f} zones={zones} b={b} i={i} interior={interior} />)}
      <Trees items={trees} />
      {!detail && <SitePin p={p} wh={wh} y={b.h + 7} />}
    </group>
  );
}

function TruckAt({ t, x, z, detail, loading, demo }: { t: TruckT; x: number; z: number; detail: boolean; loading?: Transfer; demo: boolean }) {
  const own = /propio|alas/i.test(t.carrier);
  return <group position={[x, 0, z]}>
    <TruckModel brand={own ? 'alas' : 'third'} label={detail ? <div className="whitespace-nowrap rounded-lg bg-white/95 px-2 py-1 text-[11px] font-semibold text-ink-900 shadow-card ring-1 ring-ink-200">
      <span className="font-mono text-brand-600">{t.plate}</span> · Muelle {t.dock}{loading ? <span className="text-amber-600"> · cargando {loading.number}</span> : ` · ${t.operation || 'en muelle'}`}{demo && <span className="ml-1 text-[9px] font-bold text-amber-600">DEMO</span>}</div> : undefined} />
  </group>;
}

function ForkliftAt({ f, zones, b, i, interior }: { f: ForkliftT; zones: ZoneLayout[]; b: { w: number; d: number }; i: number; interior: boolean }) {
  const z = zones.find(x => x.id === f.zoneId); const lift = useRef<THREE.Group>(null); const busy = f.status === 'en_uso';
  useFrame(({ clock }) => { if (lift.current) lift.current.position.y = busy ? 0.1 + (1 - Math.cos(clock.elapsedTime * 0.9 + i)) * 0.7 : 0.05; });
  const outside = !z || z.kind === 'muelle' || !interior;
  const pos: [number, number, number] = outside ? [(z ? z.x : 0) - 8 + i * 5, 0.0, b.d / 2 + 21.5 + (i % 2) * 2.5] : [z.x + z.w / 2 + 1.7, 0.24, z.z + z.d / 2 - 1.5];
  return <group position={pos} rotation={[0, outside ? Math.PI * 0.85 : Math.PI, 0]}><ForkliftModel liftRef={lift} load={busy} maint={f.status === 'mantenimiento'} beacon={busy} /></group>;
}

function SitePin({ p, wh, y }: { p: SceneProps; wh: WarehouseId; y: number }) {
  const W = p.ds.warehouses.find(w => w.id === wh)!; let units = 0; for (const b of p.ds.balances) if (b.warehouseId === wh) units += b.qty;
  const st = p.status[wh]; let over = 0, crit = 0; st.forEach(s => { if (s === 'SOBRESTOCK') over++; if (s === 'CRITICO') crit++; });
  return (
    <Html position={[0, y, 0]} center zIndexRange={[40, 0]}>
      <button onClick={() => p.onSelect('site:' + wh)} className="flex flex-col items-center transition hover:-translate-y-0.5">
        <div className="whitespace-nowrap rounded-2xl bg-white px-3.5 py-2 text-left shadow-card ring-1 ring-ink-200">
          <div className="text-[10px] font-bold uppercase tracking-wide text-brand-600">{wh === 'CEN' ? 'WH-01' : 'WH-02'} · entrar</div>
          <div className="text-sm font-extrabold text-ink-900">{W.name}</div>
          <div className="mt-0.5 text-[11px] text-ink-500">{units.toLocaleString('es-PY')} u. · <span className="font-semibold text-orange-600">{over} sobrestock</span> · <span className="font-semibold text-red-600">{crit} críticos</span></div>
        </div>
        <svg width="34" height="44" viewBox="0 0 24 32" className="-mt-0.5 drop-shadow"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 32 12 32s12-11.5 12-20.3C24 5.2 18.6 0 12 0z" fill="#2457D6" /><circle cx="12" cy="11.5" r="4.5" fill="#fff" /></svg>
      </button>
    </Html>
  );
}

/* ───────── Vista general: ruta y traslados en tránsito ───────── */
const ROAD_Z = 56;
function TransitTrucks({ ds }: { ds: Dataset }) {
  const list = ds.transfers.filter(t => TRANSIT.includes(t.status));
  const pos = (wh: WarehouseId) => ds.warehouses.find(w => w.id === wh)!.layout.overview.x;
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    list.forEach((t, i) => {
      const g = refs.current[i]; if (!g) return; const a = pos(t.origin), b = pos(t.dest);
      const k = (clock.elapsedTime * 0.03 + i * 0.37) % 1; const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      g.position.x = a + (b - a) * (0.15 + 0.7 * e) - (b > a ? 8 : -8); g.rotation.y = b > a ? Math.PI / 2 : -Math.PI / 2;
    });
  });
  return <>{list.map((t, i) => (
    <group key={t.id} ref={el => (refs.current[i] = el)} position={[0, 0, ROAD_Z + (t.dest === 'LSB' ? 2.4 : -2.4)]}>
      <TruckModel brand="alas" label={<div className="whitespace-nowrap rounded-lg bg-white/95 px-2 py-1 text-[11px] font-semibold shadow-card ring-1 ring-ink-200"><span className="text-brand-600">{t.number}</span> · {t.origin === 'CEN' ? 'Central → Luque-Sanber' : 'Luque-Sanber → Central'}<div className="text-[10px] font-normal text-ink-500">en tránsito · posición ilustrativa (sin GPS)</div></div>} />
    </group>
  ))}</>;
}
function Road() {
  const dashes = useMemo(() => Array.from({ length: 50 }, (_, i) => ({ x: -150 + i * 6, y: 0.06, z: ROAD_Z, sx: 3, sy: 0.02, sz: 0.25, color: '#FFFFFF' })), []);
  return <>
    <mesh position={[0, 0.02, ROAD_Z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[300, 11]} /><Mat map={asphaltTex(36, 2)} color="#D7DCE4" rough={0.95} /></mesh>
    {[-5.6, 5.6].map(s => <Box key={s} p={[0, 0.08, ROAD_Z + s]} s={[300, 0.16, 0.4]} color="#F1F5F9" cast={false} />)}
    <Boxes items={dashes} cast={false} />
  </>;
}

/* ───────── Luz de entorno y cámara ───────── */
function Env() {
  const { gl, scene } = useThree();
  useEffect(() => { const pm = new THREE.PMREMGenerator(gl); const env = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = env; scene.environmentIntensity = 0.45; return () => { env.dispose(); pm.dispose(); scene.environment = null; }; }, [gl, scene]);
  return null;
}
const ISO = new THREE.Vector3(1, 0.95, 1.05).normalize();
function CameraRig({ cmd, extent, target, panel = 0 }: { cmd: CamCmd; extent: number; target: [number, number, number]; panel?: number }) {
  const ctl = useRef<OC>(null); const { camera, size } = useThree();
  const home = useMemo(() => Math.max(2, Math.min(size.width, size.height * 1.55) / extent), [size.width, size.height, extent]);
  const reset = () => { const c = camera as THREE.OrthographicCamera; const t = new THREE.Vector3(...target); c.position.copy(t.clone().add(ISO.clone().multiplyScalar(300))); c.zoom = home; c.updateProjectionMatrix(); ctl.current?.target.copy(t); ctl.current?.update(); };
  useEffect(reset, [home, target[0], target[2]]); // eslint-disable-line
  // el panel derecho (≈372 px) tapa parte del lienzo: se corre el encuadre para centrar la escena en el área libre
  useEffect(() => { const c = camera as THREE.OrthographicCamera; const off = size.width >= 1100 ? panel / 2 : 0; c.setViewOffset(size.width, size.height, off, 0, size.width, size.height); c.updateProjectionMatrix(); return () => { c.clearViewOffset(); }; }, [camera, size.width, size.height, panel]);
  useEffect(() => {
    const c = ctl.current; if (!c || !cmd.n) return; const cam = camera as THREE.OrthographicCamera;
    if (cmd.kind === 'in') cam.zoom *= 1.25; else if (cmd.kind === 'out') cam.zoom /= 1.25;
    else if (cmd.kind === 'left' || cmd.kind === 'right') { const off = cam.position.clone().sub(c.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), cmd.kind === 'left' ? 0.4 : -0.4); cam.position.copy(c.target.clone().add(off)); }
    else return reset();
    cam.updateProjectionMatrix(); c.update();
  }, [cmd]); // eslint-disable-line
  return <OrbitControls ref={ctl as never} makeDefault enableDamping dampingFactor={0.09} minPolarAngle={0.35} maxPolarAngle={1.2} minZoom={home * 0.45} maxZoom={home * 5} screenSpacePanning />;
}

export function WarehouseScene(p: SceneProps) {
  const single = p.scope !== 'ALL';
  const W = single ? p.ds.warehouses.find(w => w.id === p.scope)! : null;
  const extent = single ? W!.layout.building.w + 46 : 235;
  const target: [number, number, number] = single ? [-3, 0, W!.layout.building.d * 0.18 + 7] : [0, 0, 14];
  const sKey = p.ds.updatedAt + p.scope + p.interior;
  return (
    <Canvas shadows orthographic dpr={[1, 2]} camera={{ zoom: 6, near: -2000, far: 4000, position: [300, 280, 310] }}
      gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.05 }}>
      <color attach="background" args={['#E9EEF5']} />
      <Env />
      <hemisphereLight args={['#FFFFFF', '#C3CEDE', 0.55]} />
      <directionalLight position={[80, 140, 60]} intensity={2.1} color="#FFF8EE" castShadow shadow-mapSize={[4096, 4096]} shadow-camera-left={-170} shadow-camera-right={170} shadow-camera-top={170} shadow-camera-bottom={-170} shadow-bias={-0.0003} shadow-normalBias={0.04} shadow-radius={4} />
      <directionalLight position={[-60, 50, -40]} intensity={0.35} color="#DCE6FF" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, -0.02, 0]}><planeGeometry args={[2000, 2000]} /><Mat map={concreteTex(160, 160)} color="#F1F4F8" rough={0.95} /></mesh>
      <ContactShadows key={sKey} position={[0, 0.05, single ? 6 : 10]} scale={single ? 160 : 320} resolution={1024} far={6} blur={2.6} opacity={0.42} frames={1} color="#1E293B" />
      {single ? <Site p={p} wh={p.scope as WarehouseId} detail offset={[0, 0]} />
        : <>
          {p.ds.warehouses.map(w => <Site key={w.id} p={p} wh={w.id} detail={false} offset={[w.layout.overview.x, w.layout.overview.z - 12]} />)}
          <Road /><TransitTrucks ds={p.ds} />
        </>}
      <CameraRig cmd={p.cmd} extent={extent} target={target} panel={p.panelRight} />
    </Canvas>
  );
}
