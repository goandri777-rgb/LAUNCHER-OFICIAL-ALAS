/* Modelos 3D propios (sin GLB disponibles): proporciones reales aproximadas, aristas redondeadas y
 * materiales PBR suaves para lograr el estilo "maqueta" limpio de la referencia. */
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three-stdlib';
import { blobTex, cartonTex, carrierTex, containerTex, crateTex, trailerTex, woodTex, bldgTex } from './textures';

/** Registro de objetos seleccionables (para centrar la cámara). */
export const REG = new Map<string, THREE.Object3D>();

export const RB = new RoundedBoxGeometry(1, 1, 1, 2, 0.07);
const BODY = new RoundedBoxGeometry(2.5, 2.7, 6.6, 3, 0.1);
const CAB = new RoundedBoxGeometry(2.45, 2.35, 2.2, 4, 0.3);
const FL_BODY = new RoundedBoxGeometry(1.2, 0.72, 1.9, 3, 0.14);
const FL_CW = new RoundedBoxGeometry(1.22, 0.9, 0.6, 3, 0.22);
const VEST = new RoundedBoxGeometry(0.46, 0.58, 0.3, 3, 0.1);
const CAR = new RoundedBoxGeometry(1.8, 0.75, 4.2, 3, 0.25);
const CAR_TOP = new RoundedBoxGeometry(1.6, 0.6, 2.2, 3, 0.25);

export const PAL = { blue: '#1F4FD8', blueDark: '#163C9E', yellow: '#F5B800', tire: '#1B2029', rim: '#CBD3DE', glass: '#1D2A44', dark: '#2B3340', chrome: '#D9E0E8' };

type MP = { color?: string; map?: THREE.Texture | null; rough?: number; metal?: number; emissive?: string; opacity?: number };
export function Mat({ color = '#FFFFFF', map = null, rough = 0.6, metal = 0.02, emissive, opacity }: MP) {
  return <meshStandardMaterial color={color} map={map} roughness={rough} metalness={metal} emissive={emissive ?? '#000000'} emissiveIntensity={emissive ? 1.1 : 0} transparent={opacity !== undefined} opacity={opacity ?? 1} />;
}
type V3 = [number, number, number];
export function Box({ p, s, r, cast = true, recv = true, ...m }: { p: V3; s: V3; r?: V3; cast?: boolean; recv?: boolean } & MP) {
  return <mesh position={p} rotation={r} castShadow={cast} receiveShadow={recv}><boxGeometry args={s} /><Mat {...m} /></mesh>;
}
export function RBox({ p, s, r, cast = true, ...m }: { p: V3; s: V3; r?: V3; cast?: boolean } & MP) {
  return <mesh geometry={RB} position={p} scale={s} rotation={r} castShadow={cast} receiveShadow><Mat {...m} /></mesh>;
}
export function Cyl({ p, r = 0.5, h = 1, rot, seg = 20, cast = true, ...m }: { p: V3; r?: number; h?: number; rot?: V3; seg?: number; cast?: boolean } & MP) {
  return <mesh position={p} rotation={rot} castShadow={cast} receiveShadow><cylinderGeometry args={[r, r, h, seg]} /><Mat {...m} /></mesh>;
}
export function Blob({ p, s, o = 1 }: { p: V3; s: [number, number]; o?: number }) {
  return <mesh position={p} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}><planeGeometry args={s} /><meshBasicMaterial map={blobTex()} transparent opacity={o} depthWrite={false} /></mesh>;
}
function Wheel({ p, r = 0.5, w = 0.38, dual = false }: { p: V3; r?: number; w?: number; dual?: boolean }) {
  const side = p[0] > 0 ? 1 : -1;
  return <group position={p}>
    <Cyl p={[0, 0, 0]} r={r} h={dual ? w * 1.9 : w} rot={[0, 0, Math.PI / 2]} color={PAL.tire} rough={0.92} seg={22} />
    <Cyl p={[side * (dual ? w * 0.96 : w / 2 + 0.01), 0, 0]} r={r * 0.58} h={0.03} rot={[0, 0, Math.PI / 2]} color={PAL.rim} metal={0.55} rough={0.35} cast={false} seg={18} />
    <Cyl p={[side * (dual ? w * 0.98 : w / 2 + 0.025), 0, 0]} r={r * 0.2} h={0.04} rot={[0, 0, Math.PI / 2]} color="#8A94A3" metal={0.6} rough={0.3} cast={false} seg={10} />
  </group>;
}

/* ───────── Camión furgón (cabina sobre motor) ─────────
 * Origen = puertas traseras del furgón, a nivel del piso; el camión se extiende hacia +z (cabina adelante). */
export function TruckModel({ brand, carrier, doorsOpen = false }: { brand: 'alas' | 'third'; carrier: string; doorsOpen?: boolean }) {
  const side = useMemo(() => (brand === 'alas' ? trailerTex('alas') : carrierTex(carrier)), [brand, carrier]);
  const cab = brand === 'alas' ? PAL.blue : '#F6F8FB';
  const trim = brand === 'alas' ? PAL.blueDark : '#D5DCE6';
  return (
    <group>
      <Blob p={[0, 0.025, 4.5]} s={[4.4, 12]} o={0.9} />
      {/* furgón */}
      <mesh geometry={BODY} position={[0, 2.5, 3.3]} castShadow receiveShadow><meshStandardMaterial color="#FFFFFF" roughness={0.42} metalness={0.04} /></mesh>
      {[-1, 1].map(s => <mesh key={s} position={[s * 1.256, 2.48, 3.35]} rotation={[0, s * Math.PI / 2, 0]}><planeGeometry args={[6.15, 2.35]} /><meshStandardMaterial map={side} roughness={0.5} polygonOffset polygonOffsetFactor={-2} /></mesh>)}
      <Box p={[0, 1.08, 3.3]} s={[2.52, 0.12, 6.5]} color={trim} cast={false} />
      {/* puertas traseras */}
      {doorsOpen
        ? [-1, 1].map(s => <Box key={s} p={[s * 1.25, 2.5, -0.55]} s={[0.05, 2.45, 1.15]} color="#EEF2F7" rough={0.4} />)
        : <><Box p={[0, 2.5, -0.02]} s={[2.38, 2.5, 0.05]} color="#EEF2F7" rough={0.4} /><Box p={[0, 2.5, -0.05]} s={[0.03, 2.4, 0.02]} color="#9AA6B5" cast={false} />
          {[-0.45, 0.45].map(x => <Box key={x} p={[x, 2.2, -0.07]} s={[0.05, 1.5, 0.05]} color={PAL.chrome} metal={0.7} rough={0.25} cast={false} />)}</>}
      {doorsOpen && <Box p={[0, 2.5, 0.05]} s={[2.3, 2.45, 0.05]} color="#3A4352" rough={0.8} cast={false} />}
      {[-0.95, 0.95].map(x => <Box key={'tl' + x} p={[x, 1.0, -0.04]} s={[0.32, 0.14, 0.05]} color="#EF4444" emissive="#991B1B" cast={false} />)}
      <Box p={[0, 0.62, 0.05]} s={[2.2, 0.14, 0.12]} color={PAL.dark} />
      {/* chasis, guardabarros, tanque */}
      <Box p={[0, 0.82, 4.3]} s={[1.05, 0.28, 8.2]} color={PAL.dark} />
      {[-1, 1].map(s => <Box key={'fd' + s} p={[s * 1.18, 1.12, 2.15]} s={[0.22, 0.08, 2.6]} color={PAL.dark} cast={false} />)}
      {[-1, 1].map(s => <Box key={'mf' + s} p={[s * 1.05, 0.62, 0.62]} s={[0.4, 0.5, 0.03]} color={PAL.dark} cast={false} />)}
      <Cyl p={[-0.95, 0.85, 5.6]} r={0.3} h={1.0} rot={[Math.PI / 2, 0, 0]} color={PAL.chrome} metal={0.65} rough={0.3} />
      <Box p={[0.95, 0.85, 5.6]} s={[0.4, 0.5, 0.8]} color="#1F2937" />
      <Wheel p={[-1.02, 0.5, 1.55]} dual /><Wheel p={[1.02, 0.5, 1.55]} dual />
      <Wheel p={[-1.02, 0.5, 2.75]} dual /><Wheel p={[1.02, 0.5, 2.75]} dual />
      {/* cabina */}
      <group position={[0, 0, 7.85]}>
        <mesh geometry={CAB} position={[0, 2.1, 0]} castShadow receiveShadow><meshStandardMaterial color={cab} roughness={0.3} metalness={0.2} /></mesh>
        <mesh position={[0, 3.45, -0.55]} rotation={[-0.42, 0, 0]} castShadow><boxGeometry args={[2.3, 0.12, 1.3]} /><Mat color={cab} rough={0.3} metal={0.2} /></mesh>
        <mesh position={[0, 2.62, 1.105]} rotation={[-0.06, 0, 0]}><planeGeometry args={[2.12, 1.0]} /><Mat color={PAL.glass} rough={0.08} metal={0.55} /></mesh>
        {[-1, 1].map(s => <mesh key={'sw' + s} position={[s * 1.228, 2.65, 0.35]} rotation={[0, s * Math.PI / 2, 0]}><planeGeometry args={[0.95, 0.85]} /><Mat color={PAL.glass} rough={0.08} metal={0.55} /></mesh>)}
        {[-1, 1].map(s => <Box key={'dl' + s} p={[s * 1.229, 1.7, -0.05]} s={[0.01, 1.3, 0.02]} color={trim} cast={false} />)}
        <Box p={[0, 1.55, 1.1]} s={[1.5, 0.55, 0.05]} color={PAL.dark} rough={0.4} metal={0.4} cast={false} />
        {[-0.62, -0.42, -0.22, 0.22, 0.42, 0.62].map(x => <Box key={'gr' + x} p={[x, 1.55, 1.13]} s={[0.1, 0.42, 0.02]} color="#4B5563" cast={false} />)}
        {[-0.92, 0.92].map(x => <Box key={'hl' + x} p={[x, 1.42, 1.11]} s={[0.36, 0.22, 0.04]} color="#FFFFFF" emissive="#FFF4D0" cast={false} />)}
        <Box p={[0, 1.05, 1.12]} s={[2.5, 0.38, 0.28]} color={PAL.dark} rough={0.5} />
        {[-1, 1].map(s => <group key={'mi' + s}><Box p={[s * 1.4, 2.95, 0.85]} s={[0.36, 0.05, 0.05]} color="#334155" cast={false} /><Box p={[s * 1.6, 2.7, 0.85]} s={[0.08, 0.55, 0.2]} color="#111827" /></group>)}
        {[-1, 1].map(s => <Box key={'st' + s} p={[s * 1.15, 0.85, 0.3]} s={[0.2, 0.08, 0.5]} color="#475569" cast={false} />)}
        <Wheel p={[-1.05, 0.5, 0.05]} /><Wheel p={[1.05, 0.5, 0.05]} />
      </group>
    </group>
  );
}

/* ───────── Autoelevador con operador ─────────
 * Origen = centro del chasis; horquillas hacia +z. `liftRef` sube el carro; `load` muestra un pallet. */
export function ForkliftModel({ liftRef, load, maint, beacon, driver }: { liftRef?: React.RefObject<THREE.Group>; load?: boolean; maint?: boolean; beacon?: boolean; driver?: boolean }) {
  const body = maint ? '#A3ADBA' : PAL.yellow;
  return (
    <group>
      <Blob p={[0, 0.02, 0.35]} s={[2.4, 3.8]} />
      <mesh geometry={FL_BODY} position={[0, 0.62, 0.05]} castShadow receiveShadow><meshStandardMaterial color={body} roughness={0.38} metalness={0.12} /></mesh>
      <mesh geometry={FL_CW} position={[0, 0.78, -0.92]} castShadow><meshStandardMaterial color="#2E3643" roughness={0.5} metalness={0.25} /></mesh>
      <Box p={[0, 0.99, 0.7]} s={[1.0, 0.1, 0.5]} color="#2E3643" cast={false} />
      {/* techo de protección */}
      {[[-0.5, 0.62], [0.5, 0.62], [-0.5, -0.62], [0.5, -0.62]].map(([x, z], i) => <Box key={i} p={[x, 1.6, z]} s={[0.07, 1.25, 0.07]} color="#1F2937" metal={0.4} />)}
      <Box p={[0, 2.24, 0]} s={[1.1, 0.06, 1.35]} color="#1F2937" metal={0.4} />
      {[-0.28, 0, 0.28].map(x => <Box key={'g' + x} p={[x, 2.29, 0]} s={[0.05, 0.04, 1.3]} color="#374151" cast={false} />)}
      {beacon && <mesh position={[0, 2.38, -0.5]}><sphereGeometry args={[0.09, 12, 8]} /><Mat color="#F59E0B" emissive="#F59E0B" /></mesh>}
      {/* asiento, volante, operador */}
      <Box p={[0, 1.08, -0.38]} s={[0.55, 0.14, 0.5]} color="#111827" />
      <Box p={[0, 1.35, -0.6]} s={[0.55, 0.5, 0.1]} color="#111827" />
      <Cyl p={[0, 1.3, 0.3]} r={0.03} h={0.5} rot={[0.5, 0, 0]} color="#111827" />
      <Cyl p={[0, 1.5, 0.42]} r={0.17} h={0.03} rot={[0.5, 0, 0]} color="#111827" />
      {driver && <group position={[0, 0, -0.3]}>
        <mesh geometry={VEST} position={[0, 1.5, 0]} castShadow><meshStandardMaterial color="#F97316" roughness={0.6} /></mesh>
        <Box p={[0, 1.25, 0.2]} s={[0.4, 0.14, 0.42]} color="#1E3A8A" cast={false} />
        {[-0.22, 0.22].map(x => <Box key={x} p={[x, 1.5, 0.28]} s={[0.1, 0.1, 0.42]} r={[0.3, 0, 0]} color="#F97316" cast={false} />)}
        <mesh position={[0, 1.93, 0]} castShadow><sphereGeometry args={[0.15, 16, 12]} /><Mat color="#E0B48C" rough={0.7} /></mesh>
        <mesh position={[0, 1.99, 0]} castShadow><sphereGeometry args={[0.17, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /><Mat color="#FFFFFF" rough={0.35} /></mesh>
      </group>}
      {/* mástil */}
      {[-0.38, 0.38].map(x => <Box key={'m' + x} p={[x, 1.32, 1.0]} s={[0.12, 2.5, 0.16]} color="#3A4250" metal={0.55} rough={0.35} />)}
      {[0.45, 1.5, 2.52].map(y => <Box key={'mx' + y} p={[0, y, 1.0]} s={[0.88, 0.08, 0.1]} color="#3A4250" metal={0.55} />)}
      <group ref={liftRef}>
        <Box p={[0, 0.5, 1.12]} s={[1.0, 0.6, 0.06]} color="#2B3340" metal={0.5} />
        {[-0.25, 0, 0.25].map(x => <Box key={'br' + x} p={[x, 1.0, 1.12]} s={[0.05, 0.5, 0.05]} color="#2B3340" cast={false} />)}
        {[-0.3, 0.3].map(x => <Box key={'f' + x} p={[x, 0.16, 1.7]} s={[0.12, 0.06, 1.15]} color="#6B7280" metal={0.6} rough={0.3} />)}
        {load && <group position={[0, 0.2, 1.75]}><PalletModel layers={2} /></group>}
      </group>
      {[[-0.56, 0.55, 0.32], [0.56, 0.55, 0.32], [-0.52, -0.78, 0.26], [0.52, -0.78, 0.26]].map(([x, z, r], i) => <Cyl key={'w' + i} p={[x, r, z]} r={r} h={0.26} rot={[0, 0, Math.PI / 2]} color={PAL.tire} rough={0.95} />)}
    </group>
  );
}

/* ───────── Pallet con mercadería (para la simulación y el autoelevador) ───────── */
export function PalletModel({ layers = 2, crate = false, tint }: { layers?: number; crate?: boolean; tint?: string }) {
  const boxes: [number, number, number][] = [];
  for (let l = 0; l < layers; l++) for (const x of [-0.29, 0.29]) for (const z of [-0.24, 0.24]) boxes.push([x, 0.16 + 0.2 + l * 0.42, z]);
  return <group>
    {[-0.4, -0.2, 0, 0.2, 0.4].map(z => <Box key={z} p={[0, 0.13, z]} s={[1.2, 0.03, 0.14]} map={crate ? null : woodTex()} color={crate ? '#1F4FD8' : '#FFFFFF'} rough={0.85} cast={false} />)}
    {[-0.52, 0, 0.52].map(x => <Box key={x} p={[x, 0.06, 0]} s={[0.14, 0.1, 1.0]} map={crate ? null : woodTex()} color={crate ? '#1A43B8' : '#E7D2B2'} rough={0.9} />)}
    {boxes.map((b, i) => <mesh key={i} geometry={RB} position={b} scale={crate ? [0.54, 0.36, 0.44] : [0.55, 0.4, 0.45]} castShadow receiveShadow>
      <meshStandardMaterial map={crate ? crateTex() : cartonTex()} color={tint ?? (crate ? '#FFFFFF' : ['#E7BF86', '#DDB277', '#EBC895'][i % 3])} roughness={0.85} />
    </mesh>)}
  </group>;
}

/* ───────── Marcador azul flotante ───────── */
export function Pin({ p, scale = 1, color = PAL.blue }: { p: V3; scale?: number; color?: string }) {
  const g = useRef<THREE.Group>(null); const ph = useMemo(() => Math.random() * 6, []);
  useFrame(({ clock }) => { if (g.current) g.current.position.y = p[1] + Math.sin(clock.elapsedTime * 2 + ph) * 0.25 * scale; });
  return <group ref={g} position={p} scale={scale}>
    <mesh position={[0, 1.55, 0]} castShadow><sphereGeometry args={[0.8, 24, 18]} /><meshStandardMaterial color={color} roughness={0.25} metalness={0.1} /></mesh>
    <mesh position={[0, 0.7, 0]} rotation={[Math.PI, 0, 0]} castShadow><coneGeometry args={[0.62, 1.4, 24]} /><meshStandardMaterial color={color} roughness={0.25} metalness={0.1} /></mesh>
    <mesh position={[0.42, 1.6, 0.42]}><sphereGeometry args={[0.34, 16, 12]} /><meshStandardMaterial color="#FFFFFF" roughness={0.3} /></mesh>
  </group>;
}

/* ───────── Selección: corchetes azules en las esquinas + etiqueta ───────── */
export function SelectBox({ size, center = [0, size[1] / 2, 0], label }: { size: V3; center?: V3; label?: ReactNode }) {
  const [w, h, d] = size; const L = Math.max(0.5, Math.min(w, h, d) * 0.3); const t = 0.09;
  const arms = useMemo(() => {
    const out: { p: V3; s: V3 }[] = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * w / 2, y = sy * h / 2, z = sz * d / 2;
      out.push({ p: [x - sx * L / 2, y, z], s: [L, t, t] }, { p: [x, y - sy * L / 2, z], s: [t, L, t] }, { p: [x, y, z - sz * L / 2], s: [t, t, L] });
    }
    return out;
  }, [w, h, d, L]);
  const plate = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => { if (plate.current) plate.current.opacity = 0.12 + (Math.sin(clock.elapsedTime * 3) + 1) * 0.06; });
  return <group position={center} ref={el => { if (el) REG.set('__sel', el); }}>
    {arms.map((a, i) => <mesh key={i} position={a.p}><boxGeometry args={a.s} /><meshBasicMaterial color="#2563EB" /></mesh>)}
    <mesh position={[0, -h / 2 + 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[w + 0.4, d + 0.4]} /><meshBasicMaterial ref={plate} color="#2563EB" transparent opacity={0.15} depthWrite={false} /></mesh>
    {label && <Html position={[0, h / 2 + 0.9, 0]} center zIndexRange={[35, 0]}><div className="whitespace-nowrap rounded-lg bg-brand-600 px-2.5 py-1 text-[11.5px] font-bold text-white shadow-lg">{label}</div></Html>}
  </group>;
}

/* ───────── Entorno ───────── */
export function Trees({ items }: { items: [number, number, number][] }) {
  const trunk = useRef<THREE.InstancedMesh>(null); const crown = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new THREE.Object3D(); const c = new THREE.Color(); const G = ['#7DCB6A', '#68BD5C', '#8FD47B', '#5DB357'];
    items.forEach(([x, z, s], i) => {
      o.position.set(x, 1.0 * s, z); o.scale.set(s, s, s); o.rotation.set(0, i, 0); o.updateMatrix(); trunk.current?.setMatrixAt(i, o.matrix);
      o.position.set(x, 2.9 * s, z); o.scale.set(1.55 * s, 1.75 * s, 1.55 * s); o.updateMatrix(); crown.current?.setMatrixAt(i, o.matrix); crown.current?.setColorAt(i, c.set(G[i % 4]));
    });
    [trunk.current, crown.current].forEach(m => { if (!m) return; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere(); });
  }, [items]);
  return <>
    <instancedMesh key={'t' + items.length} ref={trunk} args={[undefined, undefined, items.length]} castShadow><cylinderGeometry args={[0.16, 0.22, 2, 8]} /><meshStandardMaterial color="#8C6A4C" roughness={0.9} /></instancedMesh>
    <instancedMesh key={'c' + items.length} ref={crown} args={[undefined, undefined, items.length]} castShadow receiveShadow><icosahedronGeometry args={[1, 1]} /><meshStandardMaterial roughness={0.8} flatShading /></instancedMesh>
  </>;
}
export function Container({ p, r = 0, color }: { p: V3; r?: number; color: string }) {
  const t = containerTex(color);
  return <group position={p} rotation={[0, r, 0]}>
    <mesh position={[0, 1.3, 0]} castShadow receiveShadow><boxGeometry args={[2.44, 2.6, 6.06]} />
      {[t, t, null, null, t, t].map((m, i) => <meshStandardMaterial key={i} attach={`material-${i}`} map={m} color={m ? '#FFFFFF' : color} roughness={0.55} metalness={0.25} />)}
    </mesh>
    {[-0.6, -0.2, 0.2, 0.6].map(x => <Box key={x} p={[x, 1.3, 3.04]} s={[0.05, 2.3, 0.05]} color="#CBD5E1" metal={0.6} cast={false} />)}
  </group>;
}
export function Car({ p, r = 0, color }: { p: V3; r?: number; color: string }) {
  return <group position={p} rotation={[0, r, 0]}>
    <Blob p={[0, 0.02, 0]} s={[2.6, 5]} />
    <mesh geometry={CAR} position={[0, 0.7, 0]} castShadow><meshStandardMaterial color={color} roughness={0.3} metalness={0.3} /></mesh>
    <mesh geometry={CAR_TOP} position={[0, 1.25, -0.2]} castShadow><meshStandardMaterial color={PAL.glass} roughness={0.1} metalness={0.5} /></mesh>
    {[[-0.85, 1.35], [0.85, 1.35], [-0.85, -1.35], [0.85, -1.35]].map(([x, z], i) => <Cyl key={i} p={[x, 0.34, z]} r={0.34} h={0.25} rot={[0, 0, Math.PI / 2]} color={PAL.tire} rough={0.9} />)}
  </group>;
}
export function LightPole({ p, r = 0 }: { p: V3; r?: number }) {
  return <group position={p} rotation={[0, r, 0]}>
    <Cyl p={[0, 3.5, 0]} r={0.09} h={7} color="#94A3B8" metal={0.5} rough={0.4} />
    <Box p={[0, 6.95, 0.6]} s={[0.12, 0.1, 1.3]} color="#94A3B8" metal={0.5} />
    <Box p={[0, 6.85, 1.2]} s={[0.35, 0.12, 0.6]} color="#E2E8F0" emissive="#FFFBEB" cast={false} />
  </group>;
}
export function NeighborBuilding({ p, s, roof = '#CBD5E1' }: { p: V3; s: V3; roof?: string }) {
  const [w, h, d] = s; const t = bldgTex(Math.max(2, Math.round(w / 4)), Math.max(1, Math.round(h / 3.5)));
  const td = bldgTex(Math.max(2, Math.round(d / 4)), Math.max(1, Math.round(h / 3.5)));
  return <group position={p}>
    <mesh position={[0, h / 2, 0]} castShadow receiveShadow><boxGeometry args={s} />
      {[td, td, null, null, t, t].map((m, i) => <meshStandardMaterial key={i} attach={`material-${i}`} map={m} color={m ? '#FFFFFF' : roof} roughness={0.7} />)}
    </mesh>
    <Box p={[0, h + 0.3, 0]} s={[w + 0.3, 0.6, d + 0.3]} color="#E7ECF3" />
  </group>;
}
