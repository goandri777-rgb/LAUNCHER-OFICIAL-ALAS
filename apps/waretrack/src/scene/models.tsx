/* Modelos 3D propios (no hay GLB de ALAS disponibles): proporciones reales aproximadas, aristas redondeadas y
 * materiales PBR compartidos. Cada modelo se fusiona con <Batch> (pocas llamadas de dibujo por vehículo);
 * las partes que se mueven solas (carro de horquillas, carga, selección) quedan fuera de la fusión. */
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three-stdlib';
import { Batch, UNIT_BOX, UNIT_PLANE, basicMat, lamMat, stdMat, unitCyl, unitSphere, type MP } from './batch';
import { gsap, Pop, reduced } from '../ui/motion';
import { blobTex, cartonTex, carrierTex, containerTex, crateTex, trailerTex, woodTex } from './textures';

/** Registro de objetos seleccionables (para centrar la cámara). */
export const REG = new Map<string, THREE.Object3D>();

export const RB = new RoundedBoxGeometry(1, 1, 1, 1, 0.06);
const BODY = new RoundedBoxGeometry(2.5, 2.7, 6.6, 2, 0.1);
const CAB = new RoundedBoxGeometry(2.45, 2.35, 2.2, 3, 0.3);
const FL_BODY = new RoundedBoxGeometry(1.2, 0.72, 1.9, 2, 0.14);
const FL_CW = new RoundedBoxGeometry(1.22, 0.9, 0.6, 2, 0.22);
const VEST = new RoundedBoxGeometry(0.46, 0.58, 0.3, 2, 0.1);
const CAR = new RoundedBoxGeometry(1.8, 0.75, 4.2, 2, 0.25);
const CAR_TOP = new RoundedBoxGeometry(1.6, 0.6, 2.2, 2, 0.25);
const CONE = new THREE.ConeGeometry(1, 1, 20);

export const PAL = { blue: '#1466B0', blueDark: '#0B4F8A', yellow: '#F5B800', tire: '#1B2029', rim: '#CBD3DE', glass: '#1D2A44', dark: '#2B3340', chrome: '#D9E0E8', amber: '#F59E0B', red: '#EF4444' };

type V3 = [number, number, number];
export { stdMat };
export function Box({ p, s, r, cast = true, recv = true, ...m }: { p: V3; s: V3; r?: V3; cast?: boolean; recv?: boolean } & MP) {
  return <mesh geometry={UNIT_BOX} material={stdMat(m)} position={p} rotation={r} scale={s} castShadow={cast} receiveShadow={recv} />;
}
export function RBox({ p, s, r, cast = true, ...m }: { p: V3; s: V3; r?: V3; cast?: boolean } & MP) {
  return <mesh geometry={RB} material={stdMat(m)} position={p} scale={s} rotation={r} castShadow={cast} receiveShadow />;
}
export function Cyl({ p, r = 0.5, h = 1, rot, seg = 16, cast = true, ...m }: { p: V3; r?: number; h?: number; rot?: V3; seg?: number; cast?: boolean } & MP) {
  return <mesh geometry={unitCyl(seg)} material={stdMat(m)} position={p} rotation={rot} scale={[r, h, r]} castShadow={cast} receiveShadow />;
}
export function Plane({ p, s, r = [-Math.PI / 2, 0, 0], recv = true, lam, ...m }: { p: V3; s: [number, number]; r?: V3; recv?: boolean; lam?: boolean } & MP) {
  return <mesh geometry={UNIT_PLANE} material={lam ? lamMat(m.color ?? '#FFFFFF', m.map ?? null) : stdMat(m)} position={p} rotation={r} scale={[s[0], s[1], 1]} receiveShadow={recv} />;
}
/** Sombra de contacto suave bajo un objeto. */
export function Blob({ p, s, o = 1 }: { p: V3; s: [number, number]; o?: number }) {
  return <mesh geometry={UNIT_PLANE} material={basicMat('#FFFFFF', { map: blobTex(), opacity: o })} position={p} rotation={[-Math.PI / 2, 0, 0]} scale={[s[0], s[1], 1]} renderOrder={1} />;
}
function Wheel({ p, r = 0.5, w = 0.38, dual = false }: { p: V3; r?: number; w?: number; dual?: boolean }) {
  const side = p[0] > 0 ? 1 : -1;
  return <group position={p}>
    <Cyl p={[0, 0, 0]} r={r} h={dual ? w * 1.9 : w} rot={[0, 0, Math.PI / 2]} color={PAL.tire} rough={0.92} seg={18} />
    <Cyl p={[side * (dual ? w * 0.96 : w / 2 + 0.01), 0, 0]} r={r * 0.58} h={0.03} rot={[0, 0, Math.PI / 2]} color={PAL.rim} metal={0.55} rough={0.35} cast={false} seg={16} />
    <Cyl p={[side * (dual ? w * 0.98 : w / 2 + 0.025), 0, 0]} r={r * 0.2} h={0.04} rot={[0, 0, Math.PI / 2]} color="#8A94A3" metal={0.6} rough={0.3} cast={false} seg={8} />
  </group>;
}

/* ───────── Camión furgón (cabina sobre motor) ─────────
 * Origen = puertas traseras del furgón, a nivel del piso; el camión se extiende hacia +z (cabina adelante).
 * `cargo` = pallets visibles dentro de la caja (se ven con las puertas abiertas). */
/* Luces que se encienden según cómo maneja el camión (freno, marcha atrás, giro). Materiales sin iluminación:
 * brillan igual de día y no cuestan sombras. Arrancan apagadas; las prende la simulación por nombre. */
const LGEO = new THREE.BoxGeometry(1, 1, 1);
const LMAT = { brake: new THREE.MeshBasicMaterial({ color: '#FF2B2B' }), rev: new THREE.MeshBasicMaterial({ color: '#F8FAFC' }), blink: new THREE.MeshBasicMaterial({ color: '#FFB020' }) };
const Lamp = ({ p, s, m }: { p: [number, number, number]; s: [number, number, number]; m: THREE.Material }) => <mesh geometry={LGEO} material={m} position={p} scale={s} />;
function TruckLights({ lightsRef }: { lightsRef: RefObject<THREE.Group> }) {
  return <group ref={lightsRef} userData={{ noMerge: true }}>
    <group name="brake" visible={false}>{[-0.95, 0.95].map(x => <Lamp key={x} p={[x, 1.0, -0.09]} s={[0.36, 0.17, 0.04]} m={LMAT.brake} />)}<Lamp p={[0, 3.82, -0.09]} s={[0.7, 0.07, 0.03]} m={LMAT.brake} /></group>
    <group name="rev" visible={false}>{[-0.6, 0.6].map(x => <Lamp key={x} p={[x, 1.0, -0.09]} s={[0.17, 0.13, 0.04]} m={LMAT.rev} />)}</group>
    {[1, -1].map(sd => <group key={sd} name={sd > 0 ? 'blR' : 'blL'} visible={false}>
      <Lamp p={[sd * 1.2, 1.0, -0.09]} s={[0.14, 0.15, 0.04]} m={LMAT.blink} />
      <Lamp p={[sd * 1.27, 1.25, 7.6]} s={[0.04, 0.12, 0.22]} m={LMAT.blink} />
      <Lamp p={[sd * 1.18, 1.42, 8.98]} s={[0.16, 0.16, 0.04]} m={LMAT.blink} />
    </group>)}
  </group>;
}

export function TruckModel({ brand, carrier, doorsOpen = false, cargo = 0, lightsRef }: { brand: 'alas' | 'third'; carrier: string; doorsOpen?: boolean; cargo?: number; lightsRef?: RefObject<THREE.Group> }) {
  const side = useMemo(() => (brand === 'alas' ? trailerTex('alas') : carrierTex(carrier)), [brand, carrier]);
  const cab = brand === 'alas' ? PAL.blue : '#F6F8FB';
  const trim = brand === 'alas' ? PAL.blueDark : '#D5DCE6';
  return (
    <group>
      <Batch>
        <Blob p={[0, 0.025, 4.5]} s={[4.4, 12]} o={0.9} />
        {/* furgón */}
        <mesh geometry={BODY} material={stdMat({ color: '#FFFFFF', rough: 0.42, metal: 0.04 })} position={[0, 2.5, 3.3]} castShadow receiveShadow />
        {[-1, 1].map(s => <mesh key={s} geometry={UNIT_PLANE} material={stdMat({ map: side, rough: 0.5, polygonOffset: true })} position={[s * 1.256, 2.48, 3.35]} rotation={[0, s * Math.PI / 2, 0]} scale={[6.15, 2.35, 1]} />)}
        {[-1, 1].map(s => <Box key={'rr' + s} p={[s * 1.18, 3.87, 3.3]} s={[0.1, 0.06, 6.55]} color="#E2E8F0" metal={0.4} cast={false} />)}
        <Box p={[0, 1.08, 3.3]} s={[2.52, 0.12, 6.5]} color={trim} cast={false} />
        {[-1, 1].map(s => [0.6, 2.2, 3.8, 5.4].map(z => <Box key={`ml${s}${z}`} p={[s * 1.262, 1.2, z]} s={[0.02, 0.08, 0.16]} color={PAL.amber} emissive={PAL.amber} cast={false} />))}
        {/* puertas traseras */}
        {doorsOpen
          ? [-1, 1].map(s => <Box key={s} p={[s * 1.25, 2.5, -0.55]} s={[0.05, 2.45, 1.15]} color="#EEF2F7" rough={0.4} />)
          : <><Box p={[0, 2.5, -0.02]} s={[2.38, 2.5, 0.05]} color="#EEF2F7" rough={0.4} /><Box p={[0, 2.5, -0.05]} s={[0.03, 2.4, 0.02]} color="#9AA6B5" cast={false} />
            {[-0.45, 0.45].map(x => <Box key={x} p={[x, 2.2, -0.07]} s={[0.05, 1.5, 0.05]} color={PAL.chrome} metal={0.7} rough={0.25} cast={false} />)}</>}
        {doorsOpen && <Box p={[0, 2.5, 0.05]} s={[2.3, 2.45, 0.05]} color="#3A4352" rough={0.8} cast={false} />}
        {doorsOpen && <Box p={[0, 1.2, 3.2]} s={[2.3, 0.04, 6.3]} color="#6B7280" rough={0.8} cast={false} />}
        {[-0.95, 0.95].map(x => <Box key={'tl' + x} p={[x, 1.0, -0.04]} s={[0.32, 0.14, 0.05]} color={PAL.red} emissive="#991B1B" cast={false} />)}
        <Box p={[0, 0.62, 0.05]} s={[2.2, 0.14, 0.12]} color={PAL.dark} />
        {[-0.8, -0.27, 0.27, 0.8].map((x, i) => <Box key={'rf' + x} p={[x, 0.62, -0.02]} s={[0.5, 0.1, 0.02]} color={i % 2 ? '#FFFFFF' : PAL.red} cast={false} />)}
        <Box p={[0, 0.86, -0.04]} s={[0.52, 0.16, 0.02]} color="#F8FAFC" cast={false} />
        {/* chasis, guardabarros, guardas laterales, tanque */}
        <Box p={[0, 0.82, 4.3]} s={[1.05, 0.28, 8.2]} color={PAL.dark} />
        {[-1, 1].map(s => <Box key={'fd' + s} p={[s * 1.18, 1.12, 2.15]} s={[0.22, 0.08, 2.6]} color={PAL.dark} cast={false} />)}
        {[-1, 1].map(s => <Box key={'mf' + s} p={[s * 1.05, 0.62, 0.62]} s={[0.4, 0.5, 0.03]} color={PAL.dark} cast={false} />)}
        {[-1, 1].map(s => [0.55, 0.85].map(y => <Box key={`ug${s}${y}`} p={[s * 1.2, y, 4.15]} s={[0.05, 0.08, 1.5]} color="#9CA3AF" metal={0.5} rough={0.4} cast={false} />))}
        <Cyl p={[-0.95, 0.85, 5.6]} r={0.3} h={1.0} rot={[Math.PI / 2, 0, 0]} color={PAL.chrome} metal={0.65} rough={0.3} />
        <Box p={[0.95, 0.85, 5.6]} s={[0.4, 0.5, 0.8]} color="#1F2937" />
        <Wheel p={[-1.02, 0.5, 1.55]} dual /><Wheel p={[1.02, 0.5, 1.55]} dual />
        <Wheel p={[-1.02, 0.5, 2.75]} dual /><Wheel p={[1.02, 0.5, 2.75]} dual />
        {/* cabina */}
        <group position={[0, 0, 7.85]}>
          <mesh geometry={CAB} material={stdMat({ color: cab, rough: 0.3, metal: 0.2 })} position={[0, 2.1, 0]} castShadow receiveShadow />
          <Box p={[0, 3.45, -0.55]} s={[2.3, 0.12, 1.3]} r={[-0.42, 0, 0]} color={cab} rough={0.3} metal={0.2} />
          <mesh geometry={UNIT_PLANE} material={stdMat({ color: PAL.glass, rough: 0.08, metal: 0.55 })} position={[0, 2.62, 1.105]} rotation={[-0.06, 0, 0]} scale={[2.12, 1.0, 1]} />
          {[-1, 1].map(s => <mesh key={'sw' + s} geometry={UNIT_PLANE} material={stdMat({ color: PAL.glass, rough: 0.08, metal: 0.55 })} position={[s * 1.228, 2.65, 0.35]} rotation={[0, s * Math.PI / 2, 0]} scale={[0.95, 0.85, 1]} />)}
          {[-1, 1].map(s => <Box key={'wp' + s} p={[s * 0.45, 2.16, 1.13]} s={[0.62, 0.03, 0.03]} r={[0, 0, s * 0.3]} color="#111827" cast={false} />)}
          <Box p={[0, 3.18, 1.04]} s={[2.2, 0.07, 0.28]} color={PAL.dark} cast={false} />
          {[-0.32, 0, 0.32].map(x => <Box key={'rm' + x} p={[x, 3.3, 0.98]} s={[0.12, 0.06, 0.06]} color={PAL.amber} emissive={PAL.amber} cast={false} />)}
          {[-1, 1].map(s => <Box key={'dl' + s} p={[s * 1.229, 1.7, -0.05]} s={[0.01, 1.3, 0.02]} color={trim} cast={false} />)}
          {[-1, 1].map(s => <Box key={'dh' + s} p={[s * 1.235, 2.0, -0.42]} s={[0.02, 0.05, 0.22]} color={PAL.chrome} metal={0.7} cast={false} />)}
          <Box p={[0, 1.55, 1.1]} s={[1.5, 0.55, 0.05]} color={PAL.dark} rough={0.4} metal={0.4} cast={false} />
          {[-0.62, -0.42, -0.22, 0.22, 0.42, 0.62].map(x => <Box key={'gr' + x} p={[x, 1.55, 1.13]} s={[0.1, 0.42, 0.02]} color="#4B5563" cast={false} />)}
          {[-0.92, 0.92].map(x => <Box key={'hl' + x} p={[x, 1.42, 1.11]} s={[0.36, 0.22, 0.04]} color="#FFFFFF" emissive="#FFF4D0" cast={false} />)}
          <Box p={[0, 1.05, 1.12]} s={[2.5, 0.38, 0.28]} color={PAL.dark} rough={0.5} />
          {[-1, 1].map(s => <group key={'mi' + s}><Box p={[s * 1.4, 2.95, 0.85]} s={[0.36, 0.05, 0.05]} color="#334155" cast={false} /><Box p={[s * 1.6, 2.7, 0.85]} s={[0.08, 0.55, 0.2]} color="#111827" /></group>)}
          {[-1, 1].map(s => <Box key={'st' + s} p={[s * 1.15, 0.85, 0.3]} s={[0.2, 0.08, 0.5]} color="#475569" cast={false} />)}
          <Wheel p={[-1.05, 0.5, 0.05]} /><Wheel p={[1.05, 0.5, 0.05]} />
        </group>
      </Batch>
      {lightsRef && <TruckLights lightsRef={lightsRef} />}
      {cargo > 0 && <group userData={{ noMerge: true }}>
        {Array.from({ length: Math.min(6, cargo) }).map((_, k) => <group key={k} position={[k % 2 ? 0.58 : -0.58, 1.18, 5.4 - Math.floor(k / 2) * 1.25]}><PalletModel layers={2} seed={k} /></group>)}
      </group>}
    </group>
  );
}

/* ───────── Autoelevador con operador ─────────
 * Origen = centro del chasis; horquillas hacia +z. `liftRef` sube el carro; `loadRef`/`load` muestran el pallet. */
export function ForkliftModel({ liftRef, loadRef, load, maint, beacon, driver }: { liftRef?: RefObject<THREE.Group>; loadRef?: RefObject<THREE.Group>; load?: boolean; maint?: boolean; beacon?: boolean; driver?: boolean }) {
  const body = maint ? '#A3ADBA' : PAL.yellow;
  return (
    <group>
      <Batch>
        <Blob p={[0, 0.02, 0.35]} s={[2.4, 3.8]} />
        <mesh geometry={FL_BODY} material={stdMat({ color: body, rough: 0.38, metal: 0.12 })} position={[0, 0.62, 0.05]} castShadow receiveShadow />
        <mesh geometry={FL_CW} material={stdMat({ color: '#2E3643', rough: 0.5, metal: 0.25 })} position={[0, 0.78, -0.92]} castShadow />
        <Box p={[0, 0.99, 0.7]} s={[1.0, 0.1, 0.5]} color="#2E3643" cast={false} />
        {/* tanque de gas, luces traseras, estribos */}
        <Cyl p={[0, 1.42, -0.98]} r={0.2} h={0.92} rot={[0, 0, Math.PI / 2]} color="#E5E7EB" metal={0.45} rough={0.35} />
        {[-0.3, 0.3].map(x => <Box key={'ts' + x} p={[x, 1.42, -0.98]} s={[0.04, 0.44, 0.44]} color="#1F2937" cast={false} />)}
        {[-0.45, 0.45].map(x => <Box key={'tl' + x} p={[x, 0.85, -1.23]} s={[0.12, 0.1, 0.03]} color={PAL.red} emissive="#B91C1C" cast={false} />)}
        {[-1, 1].map(s => <Box key={'sp' + s} p={[s * 0.63, 0.42, 0.0]} s={[0.06, 0.06, 0.42]} color="#111827" cast={false} />)}
        {/* techo de protección y faros */}
        {[[-0.5, 0.62], [0.5, 0.62], [-0.5, -0.62], [0.5, -0.62]].map(([x, z], i) => <Box key={i} p={[x, 1.6, z]} s={[0.07, 1.25, 0.07]} color="#1F2937" metal={0.4} />)}
        <Box p={[0, 2.24, 0]} s={[1.1, 0.06, 1.35]} color="#1F2937" metal={0.4} />
        {[-0.28, 0, 0.28].map(x => <Box key={'g' + x} p={[x, 2.29, 0]} s={[0.05, 0.04, 1.3]} color="#374151" cast={false} />)}
        {[-0.5, 0.5].map(x => <Box key={'hl' + x} p={[x, 2.08, 0.68]} s={[0.14, 0.1, 0.06]} color="#FFFFFF" emissive="#FFF7D6" cast={false} />)}
        {beacon && <mesh geometry={unitSphere(10, 8)} material={stdMat({ color: PAL.amber, emissive: PAL.amber })} position={[0, 2.38, -0.5]} scale={0.09} />}
        {/* luz azul de seguridad proyectada al piso (solo trabajando) */}
        {beacon && <mesh geometry={UNIT_PLANE} material={basicMat('#3B82F6', { opacity: 0.55 })} position={[0, 0.035, 3.1]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.55, 0.55, 1]} renderOrder={2} />}
        {/* asiento, volante, operador */}
        <Box p={[0, 1.08, -0.38]} s={[0.55, 0.14, 0.5]} color="#111827" />
        <Box p={[0, 1.35, -0.6]} s={[0.55, 0.5, 0.1]} color="#111827" />
        <Cyl p={[0, 1.3, 0.3]} r={0.03} h={0.5} rot={[0.5, 0, 0]} color="#111827" />
        <Cyl p={[0, 1.5, 0.42]} r={0.17} h={0.03} rot={[0.5, 0, 0]} color="#111827" />
        {driver && <group position={[0, 0, -0.3]}>
          <mesh geometry={VEST} material={stdMat({ color: '#F97316', rough: 0.6 })} position={[0, 1.5, 0]} castShadow />
          {[-0.12, 0.12].map(x => <Box key={'rs' + x} p={[x, 1.5, 0.16]} s={[0.05, 0.56, 0.01]} color="#E5E7EB" emissive="#9CA3AF" cast={false} />)}
          <Box p={[0, 1.25, 0.2]} s={[0.4, 0.14, 0.42]} color="#1E3A8A" cast={false} />
          {[-0.22, 0.22].map(x => <Box key={x} p={[x, 1.5, 0.28]} s={[0.1, 0.1, 0.42]} r={[0.3, 0, 0]} color="#F97316" cast={false} />)}
          <mesh geometry={unitSphere(14, 10)} material={stdMat({ color: '#E0B48C', rough: 0.7 })} position={[0, 1.93, 0]} scale={0.15} castShadow />
          <mesh geometry={unitSphere(14, 8, true)} material={stdMat({ color: '#FFFFFF', rough: 0.35 })} position={[0, 1.99, 0]} scale={0.17} castShadow />
        </group>}
        {/* mástil, cadenas y cilindros de inclinación */}
        {[-0.38, 0.38].map(x => <Box key={'m' + x} p={[x, 1.32, 1.0]} s={[0.12, 2.5, 0.16]} color="#3A4250" metal={0.55} rough={0.35} />)}
        {[0.45, 1.5, 2.52].map(y => <Box key={'mx' + y} p={[0, y, 1.0]} s={[0.88, 0.08, 0.1]} color="#3A4250" metal={0.55} />)}
        {[-0.2, 0.2].map(x => <Box key={'ch' + x} p={[x, 1.45, 0.94]} s={[0.04, 2.1, 0.04]} color="#111827" cast={false} />)}
        <Cyl p={[0, 1.3, 0.92]} r={0.06} h={1.9} color={PAL.chrome} metal={0.7} rough={0.25} cast={false} seg={10} />
        {[-0.45, 0.45].map(x => <Cyl key={'hc' + x} p={[x, 0.98, 0.72]} r={0.05} h={0.5} rot={[1.15, 0, 0]} color={PAL.chrome} metal={0.7} rough={0.25} cast={false} seg={10} />)}
        {[[-0.56, 0.55, 0.32], [0.56, 0.55, 0.32], [-0.52, -0.78, 0.26], [0.52, -0.78, 0.26]].map(([x, z, r], i) => <group key={'w' + i}>
          <Cyl p={[x, r, z]} r={r} h={0.26} rot={[0, 0, Math.PI / 2]} color={PAL.tire} rough={0.95} />
          <Cyl p={[x + Math.sign(x) * 0.135, r, z]} r={r * 0.55} h={0.02} rot={[0, 0, Math.PI / 2]} color={PAL.rim} metal={0.5} rough={0.35} cast={false} seg={12} />
        </group>)}
      </Batch>
      <group ref={liftRef} userData={{ noMerge: true }}>
        <Batch>
          <Box p={[0, 0.5, 1.12]} s={[1.0, 0.6, 0.06]} color="#2B3340" metal={0.5} />
          {[-0.25, 0, 0.25].map(x => <Box key={'br' + x} p={[x, 1.0, 1.12]} s={[0.05, 0.5, 0.05]} color="#2B3340" cast={false} />)}
          {[-0.3, 0.3].map(x => <Box key={'f' + x} p={[x, 0.16, 1.7]} s={[0.12, 0.06, 1.15]} color="#6B7280" metal={0.6} rough={0.3} />)}
        </Batch>
        <group ref={loadRef} visible={!!load} userData={{ noMerge: true }} position={[0, 0.2, 1.75]}><PalletModel layers={2} /></group>
      </group>
    </group>
  );
}

/* ───────── Pallet con mercadería ─────────
 * Pallet de madera de verdad: tablas inferiores, tacos, largueros y tablas superiores. `crate` = pallet
 * plástico azul con cajones. `seed` varía el armado de cajas (2×2 grandes o 3×2 medianas). */
const BOXC = ['#E7BF86', '#DDB277', '#EBC895', '#D9AE72'];
export function PalletModel({ layers = 2, crate = false, tint, seed = 0 }: { layers?: number; crate?: boolean; tint?: string; seed?: number }) {
  const wood = crate ? null : woodTex(); const top = crate ? '#1F4FD8' : '#FFFFFF'; const low = crate ? '#1A43B8' : '#D9C09A';
  const small = !crate && seed % 3 === 2;
  const boxes: { p: V3; s: V3; c: string }[] = [];
  const nx = small ? 3 : 2, nz = 2, bw = 1.16 / nx, bd = 0.96 / nz, bh = small ? 0.3 : crate ? 0.36 : 0.4;
  for (let l = 0; l < layers; l++) for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++)
    boxes.push({ p: [-0.58 + bw * (i + 0.5), 0.16 + bh / 2 + l * (bh + 0.015), -0.48 + bd * (k + 0.5)], s: [bw * 0.95, bh, bd * 0.95], c: tint ?? (crate ? '#FFFFFF' : BOXC[(i + k * 2 + l + seed) % 4]) });
  return <Batch>
    {[-0.43, 0, 0.43].map(z => <Box key={'b' + z} p={[0, 0.011, z]} s={[1.2, 0.022, 0.14]} map={wood} color={low} rough={0.9} cast={false} />)}
    {[-0.53, 0, 0.53].map(x => [-0.43, 0, 0.43].map(z => <Box key={`k${x}${z}`} p={[x, 0.061, z]} s={[0.14, 0.078, 0.14]} map={wood} color={low} rough={0.9} cast={false} />))}
    {[-0.43, 0, 0.43].map(z => <Box key={'s' + z} p={[0, 0.111, z]} s={[1.2, 0.022, 0.14]} map={wood} color={top} rough={0.88} cast={false} />)}
    {[-0.53, -0.35, -0.18, 0, 0.18, 0.35, 0.53].map(x => <Box key={'t' + x} p={[x, 0.133, 0]} s={[0.13, 0.022, 1.0]} map={wood} color={top} rough={0.85} />)}
    {boxes.map((b, i) => <mesh key={i} geometry={RB} material={stdMat({ map: crate ? crateTex() : cartonTex(), color: b.c, rough: 0.85 })} position={b.p} scale={b.s} castShadow receiveShadow />)}
  </Batch>;
}

/* ───────── Marcador azul flotante ───────── */
export function Pin({ p, scale = 1, color = PAL.blue }: { p: V3; scale?: number; color?: string }) {
  const g = useRef<THREE.Group>(null); const ph = useMemo(() => Math.random() * 6, []);
  useFrame(({ clock }) => { if (g.current) g.current.position.y = p[1] + Math.sin(clock.elapsedTime * 2 + ph) * 0.25 * scale; });
  const m = stdMat({ color, rough: 0.25, metal: 0.1 });
  return <group ref={g} position={p} scale={scale} userData={{ noMerge: true }}>
    <mesh geometry={unitSphere(24, 18)} material={m} position={[0, 1.55, 0]} scale={0.8} castShadow />
    <mesh geometry={CONE} material={m} position={[0, 0.7, 0]} rotation={[Math.PI, 0, 0]} scale={[0.62, 1.4, 0.62]} castShadow />
    <mesh geometry={unitSphere(16, 12)} material={stdMat({ color: '#FFFFFF', rough: 0.3 })} position={[0.42, 1.6, 0.42]} scale={0.34} />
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
  const plate = useMemo(() => new THREE.MeshBasicMaterial({ color: '#2563EB', transparent: true, opacity: 0.15, depthWrite: false }), []);
  const fade = useRef({ k: reduced() ? 1 : 0 });
  useFrame(({ clock }) => { plate.opacity = (0.12 + (Math.sin(clock.elapsedTime * 3) + 1) * 0.06) * fade.current.k; });
  // "enganche": los corchetes llegan desde afuera y se cierran sobre el objeto con un leve rebote
  const inner = useRef<THREE.Group>(null); const inv = useThree(st => st.invalidate);
  useLayoutEffect(() => {
    const g = inner.current; if (!g || reduced()) return;
    const tl = gsap.timeline({ onUpdate: inv });
    tl.fromTo(g.scale, { x: 1.45, y: 1.45, z: 1.45 }, { x: 1, y: 1, z: 1, duration: 0.55, ease: 'back.out(1.8)' })
      .to(fade.current, { k: 1, duration: 0.4, ease: 'power2.out' }, 0);
    return () => { tl.kill(); };
  }, [w, h, d, inv]);
  return <group position={center} ref={el => { if (el) REG.set('__sel', el); }} userData={{ noMerge: true }}>
    <group ref={inner}><Batch>{arms.map((a, i) => <mesh key={i} geometry={UNIT_BOX} material={basicMat('#2563EB')} position={a.p} scale={a.s} />)}</Batch></group>
    <mesh geometry={UNIT_PLANE} material={plate} position={[0, -h / 2 + 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[w + 0.4, d + 0.4, 1]} />
    {label && <Html position={[0, h / 2 + 0.9, 0]} center zIndexRange={[35, 0]}><Pop origin="bottom center" items={false} className="whitespace-nowrap rounded-lg bg-brand-600 px-2.5 py-1 text-[11.5px] font-bold text-white shadow-lg">{label}</Pop></Html>}
  </group>;
}

/* ───────── Entorno del predio ───────── */
export function Container({ p, r = 0, color }: { p: V3; r?: number; color: string }) {
  const t = containerTex(color);
  const side = stdMat({ map: t, rough: 0.55, metal: 0.25 }); const flat = stdMat({ color, rough: 0.55, metal: 0.25 });
  return <group position={p} rotation={[0, r, 0]}>
    <mesh geometry={UNIT_BOX} material={[side, side, flat, flat, side, side]} position={[0, 1.3, 0]} scale={[2.44, 2.6, 6.06]} castShadow receiveShadow />
    {[-0.6, -0.2, 0.2, 0.6].map(x => <Box key={x} p={[x, 1.3, 3.04]} s={[0.05, 2.3, 0.05]} color="#CBD5E1" metal={0.6} cast={false} />)}
  </group>;
}
export function Car({ p, r = 0, color }: { p: V3; r?: number; color: string }) {
  return <group position={p} rotation={[0, r, 0]}>
    <Blob p={[0, 0.02, 0]} s={[2.6, 5]} />
    <mesh geometry={CAR} material={stdMat({ color, rough: 0.3, metal: 0.3 })} position={[0, 0.7, 0]} castShadow />
    <mesh geometry={CAR_TOP} material={stdMat({ color: PAL.glass, rough: 0.1, metal: 0.5 })} position={[0, 1.25, -0.2]} castShadow />
    {[[-0.85, 1.35], [0.85, 1.35], [-0.85, -1.35], [0.85, -1.35]].map(([x, z], i) => <Cyl key={i} p={[x, 0.34, z]} r={0.34} h={0.25} rot={[0, 0, Math.PI / 2]} color={PAL.tire} rough={0.9} seg={12} />)}
  </group>;
}
export function LightPole({ p, r = 0 }: { p: V3; r?: number }) {
  return <group position={p} rotation={[0, r, 0]}>
    <Cyl p={[0, 0.15, 0]} r={0.25} h={0.3} color="#CBD5E1" cast={false} seg={10} />
    <Cyl p={[0, 3.5, 0]} r={0.09} h={7} color="#94A3B8" metal={0.5} rough={0.4} seg={10} />
    <Box p={[0, 6.95, 0.6]} s={[0.12, 0.1, 1.3]} color="#94A3B8" metal={0.5} />
    <Box p={[0, 6.85, 1.2]} s={[0.35, 0.12, 0.6]} color="#E2E8F0" emissive="#FFFBEB" cast={false} />
  </group>;
}
/** Bolardo de seguridad amarillo con banda negra. */
export function Bollard({ p }: { p: V3 }) {
  return <group position={p}>
    <Cyl p={[0, 0.5, 0]} r={0.12} h={1.0} color={PAL.yellow} rough={0.45} seg={10} />
    <Cyl p={[0, 0.78, 0]} r={0.125} h={0.12} color="#111827" cast={false} seg={10} />
    <Cyl p={[0, 1.02, 0]} r={0.1} h={0.04} color={PAL.yellow} cast={false} seg={10} />
  </group>;
}
/** Equipo de aire acondicionado de techo. */
export function Hvac({ p, r = 0 }: { p: V3; r?: number }) {
  return <group position={p} rotation={[0, r, 0]}>
    <Box p={[0, 0.55, 0]} s={[2.6, 1.1, 1.6]} color="#E2E8F0" rough={0.5} metal={0.3} />
    {[-0.6, 0.6].map(x => <group key={x}><Cyl p={[x, 1.12, 0]} r={0.5} h={0.05} color="#94A3B8" metal={0.4} cast={false} seg={16} /><Cyl p={[x, 1.15, 0]} r={0.12} h={0.04} color="#475569" cast={false} seg={8} /></group>)}
    {[-1.1, -0.9, -0.7, 0.7, 0.9, 1.1].map(x => <Box key={'f' + x} p={[x, 0.55, 0.81]} s={[0.05, 0.8, 0.02]} color="#94A3B8" cast={false} />)}
  </group>;
}
/** Contenedor de residuos (volquete). */
export function Dumpster({ p, r = 0 }: { p: V3; r?: number }) {
  return <group position={p} rotation={[0, r, 0]}>
    <Box p={[0, 0.7, 0]} s={[2.2, 1.2, 1.4]} color="#15803D" rough={0.55} metal={0.3} />
    <Box p={[0, 1.33, -0.05]} s={[2.25, 0.08, 1.45]} r={[0.08, 0, 0]} color="#166534" />
    {[-1.15, 1.15].map(x => <Box key={x} p={[x, 0.75, 0]} s={[0.06, 0.12, 1.2]} color="#111827" cast={false} />)}
  </group>;
}
