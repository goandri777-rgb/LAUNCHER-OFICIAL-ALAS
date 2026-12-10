/* Modelos 3D propios (no hay GLB de ALAS disponibles): proporciones reales aproximadas, aristas redondeadas y
 * materiales PBR compartidos. Cada modelo se fusiona con <Batch> (pocas llamadas de dibujo por vehículo);
 * las partes que se mueven solas (carro de horquillas, carga, selección) quedan fuera de la fusión. */
import { useFrame, useThree } from '@react-three/fiber';
import { CrispHtml } from './crisp';
import { useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three-stdlib';
import { WheelAnchor } from './wheels';
import { simNow } from './sim';
import { Batch, UNIT_BOX, UNIT_PLANE, basicMat, lamMat, stdMat, unitCyl, unitSphere, type MP } from './batch';
import { gsap, Pop, reduced } from '../ui/motion';
import { blobTex, carrierTex, containerTex, trailerTex } from './textures';
import { CARTON_PARTS, PALLET, PALLET_PARTS } from './pallet';
import { PfPiece, usePf } from './polyfork';
import { TP } from './toyTheme';

/** Registro de objetos seleccionables (para centrar la cámara). */
export const REG = new Map<string, THREE.Object3D>();

export const RB = new RoundedBoxGeometry(1, 1, 1, 1, 0.06);
const BODY = new RoundedBoxGeometry(2.5, 2.9, 6.6, 4, 0.34);
const CAB = new RoundedBoxGeometry(2.45, 2.55, 2.25, 4, 0.5);
const BUMPER = new RoundedBoxGeometry(2.56, 0.5, 0.42, 3, 0.18);
const GLASS = new RoundedBoxGeometry(2.2, 1.12, 0.1, 3, 0.18);
const FL_BODY = new RoundedBoxGeometry(1.2, 0.72, 1.9, 2, 0.14);
const FL_CW = new RoundedBoxGeometry(1.22, 0.9, 0.6, 2, 0.22);
const VEST = new RoundedBoxGeometry(0.46, 0.58, 0.3, 2, 0.1);
const CAR = new RoundedBoxGeometry(1.8, 0.75, 4.2, 2, 0.25);
const CAR_TOP = new RoundedBoxGeometry(1.6, 0.6, 2.2, 2, 0.25);
const CONE = new THREE.ConeGeometry(1, 1, 20);

/** Paleta maqueta: azul intenso, amarillo, gris pizarra en lugar de negro, vidrio azul mate. */
export const PAL = { blue: '#2F62D6', blueDark: '#2449A8', yellow: '#F7C21B', tire: '#353D4E', rim: '#D5DBE5', glass: '#3B5283', dark: '#465066', chrome: '#D5DBE5', amber: '#F59E0B', red: '#EF4444' };

type V3 = [number, number, number];
export { stdMat };
export function Box({ p, s, r, cast = true, recv = true, ...m }: { p: V3; s: V3; r?: V3; cast?: boolean; recv?: boolean } & MP) {
  return <mesh geometry={UNIT_BOX} material={stdMat(m)} position={p} rotation={r} scale={s} castShadow={cast} receiveShadow={recv} />;
}
export function RBox({ p, s, r, cast = true, ...m }: { p: V3; s: V3; r?: V3; cast?: boolean } & MP) {
  return <mesh geometry={RB} material={stdMat(m)} position={p} scale={s} rotation={r} castShadow={cast} receiveShadow />;
}
const rounds = new Map<string, THREE.BufferGeometry>();
/** Caja con bordes redondeados de radio real (no escalada): para remates gruesos del estilo maqueta. Geometría en caché por medida. */
export function Round({ p, s, rad = 0.2, r, cast = true, ...m }: { p: V3; s: V3; rad?: number; r?: V3; cast?: boolean } & MP) {
  const k = s.map(v => v.toFixed(2)).join("x") + "|" + rad; let g = rounds.get(k);
  if (!g) { g = new RoundedBoxGeometry(s[0], s[1], s[2], 3, Math.min(rad, Math.min(...s) / 2 - 0.005)); rounds.set(k, g); }
  return <mesh geometry={g} material={stdMat(m)} position={p} rotation={r} castShadow={cast} receiveShadow />;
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
/** Rueda de juguete: cubierta gruesa y masa blanca grande. */
function Wheel({ p, r = 0.56, w = 0.42, dual = false }: { p: V3; r?: number; w?: number; dual?: boolean }) {
  const side = p[0] > 0 ? 1 : -1;
  return <group position={[p[0], r, p[2]]}>
    <Cyl p={[0, 0, 0]} r={r} h={dual ? w * 1.9 : w} rot={[0, 0, Math.PI / 2]} color={PAL.tire} rough={0.92} seg={22} />
    <Cyl p={[side * (dual ? w * 0.96 : w / 2 + 0.01), 0, 0]} r={r * 0.62} h={0.05} rot={[0, 0, Math.PI / 2]} color="#F1F4F9" cast={false} seg={20} />
    <Cyl p={[side * (dual ? w * 0.96 + 0.03 : w / 2 + 0.04), 0, 0]} r={r * 0.24} h={0.05} rot={[0, 0, Math.PI / 2]} color="#B9C3D2" cast={false} seg={12} />
  </group>;
}

/** Rueda que se mueve (fuera del lote fusionado): "roll" gira al rodar (con una marca en la llanta para que se note) y,
 *  si es delantera, "steer" dobla. Las mueve rigTruck. */
export function LiveWheel({ p, r = 0.56, w = 0.42, dual = false, steer = false }: { p: V3; r?: number; w?: number; dual?: boolean; steer?: boolean }) {
  const side = p[0] > 0 ? 1 : -1; const hub = side * (dual ? w * 0.96 + 0.05 : w / 2 + 0.06);
  // instanciada (wheels.tsx): el grupo "roll" lleva solo el ancla; WheelPool dibuja todas las ruedas iguales juntas
  const roll = <group name="roll"><WheelAnchor id={`t${r}|${w}|${dual}|${side}`} parts={() => [
    { k: 'cyl', r, h: dual ? w * 1.9 : w, x: 0, seg: 22, color: PAL.tire },
    { k: 'cyl', r: r * 0.62, h: 0.05, x: side * (dual ? w * 0.96 : w / 2 + 0.01), seg: 20, color: '#F1F4F9' },
    { k: 'cyl', r: r * 0.24, h: 0.05, x: side * (dual ? w * 0.96 + 0.03 : w / 2 + 0.04), seg: 12, color: '#B9C3D2' },
    ...[0, 1, 2, 3].map(k => ({ k: 'box' as const, p: [hub, Math.cos((k * Math.PI) / 2) * r * 0.42, Math.sin((k * Math.PI) / 2) * r * 0.42] as V3, s: [0.03, 0.1, 0.1] as V3, color: '#7C8799' })),
  ]} /></group>;
  return <group position={[p[0], r, p[2]]} userData={{ noMerge: true }}>{steer ? <group name="steer">{roll}</group> : roll}</group>;
}
/** Distancia entre ejes del camión (modelo) y radio de rueda: para el ángulo de las delanteras y el giro al rodar. */
const WHEELBASE = 5.75, WHEEL_R = 0.56;
/** Mueve las ruedas de un camión con rig (TruckModel/Flatbed con rig): las delanteras doblan según cuánto cambia el
 *  rumbo por metro recorrido (bicicleta: tan δ = L·κ) y todas giran según lo que avanzó. Llamar cada cuadro después de
 *  ubicar el grupo (x, z, h en el mundo; el grupo escalado por sc). */
/** Cabeceo de la carrocería (fase 3): al frenar baja la trompa, al acelerar se agacha la cola, y al parar vuelve con un
 *  pequeño rebote (resorte amortiguado). Estado puro para poder probarlo: v = velocidad con signo (+ adelante), p =
 *  ángulo (rad, + = trompa abajo), w = velocidad angular. Tope ±2,3° (juguete: se nota sin parecer roto). */
export interface Pitch { v: number; p: number; w: number }
export const PITCH_MAX = 0.04;
export function pitchStep(s: Pitch, sd: number, dt: number) {
  if (dt <= 0) return;
  const h = Math.min(dt, 0.1); const v = sd / dt; const acc = (v - s.v) / dt;
  s.v += (v - s.v) * Math.min(1, h * 12); // velocidad suavizada: la derivada de la posición por cuadro es ruidosa
  const target = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, -acc * 0.35)); // el simulador frena y arranca suave: con esta ganancia se nota (~1-2°)
  const W = 9, Z = 0.42; // resorte: ω y amortiguamiento (subamortiguado → un rebote corto)
  for (let t = h; t > 1e-6; t -= 1 / 120) { const k = Math.min(t, 1 / 120); s.w += (-W * W * (s.p - target) - 2 * Z * W * s.w) * k; s.p += s.w * k; }
  if (Math.abs(s.p) > PITCH_MAX * 1.4) { s.p = Math.sign(s.p) * PITCH_MAX * 1.4; s.w = 0; }
}
type Rig = { x: number; z: number; h: number; d: number; a: number; t: number; pt: Pitch; steer: THREE.Object3D[]; roll: THREE.Object3D[]; body: THREE.Object3D | null };
export function rigTruck(G: THREE.Object3D, x: number, z: number, h: number, sc: number) {
  const u = G.userData as { rig?: Rig };
  if (!u.rig) { const steer: THREE.Object3D[] = [], roll: THREE.Object3D[] = []; G.traverse(o => { if (o.name === 'steer') steer.push(o); else if (o.name === 'roll') roll.push(o); }); u.rig = { x, z, h, d: 0, a: 0, t: simNow(), pt: { v: 0, p: 0, w: 0 }, steer, roll, body: G.getObjectByName('sprung') ?? null }; return; }
  const r = u.rig; const dx = x - r.x, dz = z - r.z; const ds = Math.hypot(dx, dz); const now = simNow(); const dt = now - r.t; r.t = now;
  if (ds > 6) { r.x = x; r.z = z; r.h = h; r.pt.v = r.pt.p = r.pt.w = 0; if (r.body) r.body.rotation.x = 0; return; } // salto (vuelve a empezar el ciclo): no se calcula giro
  const sd = (dx * Math.sin(h) + dz * Math.cos(h)) >= 0 ? ds : -ds; // + adelante, − marcha atrás
  if (ds > 1e-4) { const k = Math.atan2(Math.sin(h - r.h), Math.cos(h - r.h)) / sd; const target = Math.max(-0.7, Math.min(0.7, Math.atan(WHEELBASE * sc * k)));
    r.d += (target - r.d) * 0.25; r.a += sd / (WHEEL_R * sc); }
  r.x = x; r.z = z; r.h = h;
  for (const o of r.steer) o.rotation.y = r.d;
  for (const o of r.roll) o.rotation.x = r.a;
  if (r.body && !reduced()) { pitchStep(r.pt, sd / sc, dt); r.body.rotation.x = r.pt.p; }
}

/** Ruedas del autoelevador: x, z, radio base (delanteras de tracción, traseras de dirección). */
/** ruedas (x, z, r; el radio dibujado es r·1,12): las del montacargas LIFT2 (10 dic 2026), que es el que se ve */
const FL_WHEELS: [number, number, number][] = [[-0.53, 0.55, 0.295], [0.53, 0.55, 0.295], [-0.55, -0.895, 0.24], [0.55, -0.895, 0.24]];
/** Mueve las ruedas de un autoelevador con rig: dirección TRASERA (dobla al revés que un auto) y, al girar en el lugar,
 *  las traseras se cruzan casi a 80° y las delanteras ruedan en sentidos opuestos. Llamar cada cuadro tras ubicarlo. */
export function rigForklift(G: THREE.Object3D, x: number, z: number, h: number, sc: number) {
  const u = G.userData as { frig?: { x: number; z: number; h: number; d: number; aL: number; aR: number; steer: THREE.Object3D[]; L: THREE.Object3D[]; R: THREE.Object3D[] } };
  if (!u.frig) { const steer: THREE.Object3D[] = [], L: THREE.Object3D[] = [], R: THREE.Object3D[] = []; G.traverse(o => { if (o.name === 'fsteer') steer.push(o); else if (o.name === 'rollL') L.push(o); else if (o.name === 'rollR') R.push(o); }); u.frig = { x, z, h, d: 0, aL: 0, aR: 0, steer, L, R }; return; }
  const r = u.frig; const dx = x - r.x, dz = z - r.z, ds = Math.hypot(dx, dz), dh = Math.atan2(Math.sin(h - r.h), Math.cos(h - r.h));
  if (ds > 4 * sc) { r.x = x; r.z = z; r.h = h; return; }
  const sd = (dx * Math.sin(h) + dz * Math.cos(h)) >= 0 ? ds : -ds; const WB = 1.445 * sc, TR = 0.54 * sc, RW = 0.33 * sc;
  let target = r.d;
  if (Math.abs(sd) > 1e-3) target = Math.max(-1.25, Math.min(1.25, -Math.atan((WB * dh) / sd))); // trasera: signo opuesto
  else if (Math.abs(dh) > 1e-4) target = -Math.sign(dh) * 1.3; // giro en el lugar
  r.d += (target - r.d) * 0.2; r.aL += (sd - dh * TR) / RW; r.aR += (sd + dh * TR) / RW;
  r.x = x; r.z = z; r.h = h;
  for (const o of r.steer) o.rotation.y = r.d; for (const o of r.L) o.rotation.x = r.aL; for (const o of r.R) o.rotation.x = r.aR;
}

/* ───────── Camión furgón (cabina sobre motor) ─────────
 * Origen = puertas traseras del furgón, a nivel del piso; el camión se extiende hacia +z (cabina adelante).
 * `cargo` = pallets visibles dentro de la caja (se ven con las puertas abiertas). */
/* Luces que se encienden según cómo maneja el camión (freno, marcha atrás, giro). Materiales sin iluminación:
 * brillan igual de día y no cuestan sombras. Arrancan apagadas; las prende la simulación por nombre. */
const LGEO = new THREE.BoxGeometry(1, 1, 1);
const LMAT = { brake: new THREE.MeshBasicMaterial({ color: '#FF2B2B' }), rev: new THREE.MeshBasicMaterial({ color: '#F8FAFC' }), blink: new THREE.MeshBasicMaterial({ color: '#FFB020' }) };
const Lamp = ({ p, s, m }: { p: [number, number, number]; s: [number, number, number]; m: THREE.Material }) => <mesh geometry={LGEO} material={m} position={p} scale={s} />;

/* ───────── Faros de noche (pedido del usuario, 9 dic 2026) ─────────
 * Halo en cada faro, haz cálido sobre el piso delante de la cabina y pilotos traseros rojos. Sin luces reales (con
 * muchos camiones la placa de video no da): sprites y un plano aditivo. Materiales únicos y compartidos: DayNight los
 * enciende con la noche (setHeadK); cada camión los apaga cuando está estacionado (grupo "head" invisible). Mismas
 * medidas de cabina en los tres modelos (furgón, playo y con carpa): faros en z 8,97, pilotos en z −0,05. */
const glowTex = (() => { if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.22, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
/** haz: fuerte al pie del camión, se abre y se apaga hacia adelante, bordes suaves */
const beamTex = (() => { if (typeof document === 'undefined') return null;
  const W = 64, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = y / (H - 1), half = 0.18 + 0.32 * v, u = Math.abs(x / (W - 1) - 0.5) / half;
    const a = Math.max(0, 1 - u * u) * Math.pow(1 - v, 1.6) * Math.min(1, v * 9); const i = (y * W + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.round(255 * a); }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const HEAD = {
  glow: new THREE.PointsMaterial({ color: '#FFF1D2', map: glowTex, size: 3.4, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  tail: new THREE.PointsMaterial({ color: '#FF3030', map: glowTex, size: 1.9, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  lens: new THREE.MeshBasicMaterial({ color: '#FFF6DE', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  beam: new THREE.MeshBasicMaterial({ color: '#FFE4B0', map: beamTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
};
for (const m of Object.values(HEAD)) m.visible = false;
/** 0 día → 1 noche (lo llama DayNight en cada cambio). */
export function setHeadK(k: number) { HEAD.glow.opacity = k; HEAD.lens.opacity = k; HEAD.tail.opacity = 0.85 * k; HEAD.beam.opacity = 0.5 * k; for (const m of Object.values(HEAD)) m.visible = k > 0.01; }
const ptsGeo = (pts: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return g; };
const HEAD_GEO = ptsGeo([-0.92, 1.62, 9.08, 0.92, 1.62, 9.08]), TAIL_GEO = ptsGeo([-0.95, 1.0, -0.14, 0.95, 1.0, -0.14]);
const noRay = () => null;
export function HeadLights() {
  return <group name="head" userData={{ noMerge: true }}>
    {[-0.92, 0.92].map(x => <mesh key={x} geometry={UNIT_PLANE} material={HEAD.lens} position={[x, 1.62, 9.0]} scale={[0.34, 0.24, 1]} raycast={noRay} />)}
    <points geometry={HEAD_GEO} material={HEAD.glow} raycast={noRay} />
    <points geometry={TAIL_GEO} material={HEAD.tail} raycast={noRay} />
    <mesh geometry={UNIT_PLANE} material={HEAD.beam} position={[0, 0.07, 9.2 + 4.6]} rotation={[-Math.PI / 2, 0, 0]} scale={[3.8, 9.2, 1]} raycast={noRay} />
  </group>;
}
/** Prende o apaga los faros de un camión (estacionado = apagado). */
export function setHeadOn(G: THREE.Object3D, on: boolean) { const u = G.userData as { head?: THREE.Object3D | null }; if (u.head === undefined) u.head = G.getObjectByName('head') ?? null; if (u.head) u.head.visible = on; }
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

export function TruckModel({ brand, carrier, doorsOpen = false, cargo = 0, lightsRef, rig = false }: { brand: 'alas' | 'third'; carrier: string; doorsOpen?: boolean; cargo?: number; lightsRef?: RefObject<THREE.Group>; rig?: boolean }) {
  const side = useMemo(() => (brand === 'alas' ? trailerTex('alas') : carrierTex(carrier)), [brand, carrier]);
  const cab = brand === 'alas' ? PAL.blue : '#F6F8FB';
  const trim = brand === 'alas' ? PAL.blueDark : '#D5DCE6';
  return (
    <group>
      {/* carrocería suspendida: pivote a la altura del chasis, entre los ejes; las ruedas quedan afuera (no cabecean) */}
      <group name="sprung" position={[0, 0.9, 4.6]}><group position={[0, -0.9, -4.6]}>
      <Batch>
        <Blob p={[0, 0.06, 4.5]} s={[4.6, 12.4]} o={1} /> {/* sobre el piso del patio (0,03) y la demarcación (0,05): antes quedaba tapada */}
        {/* furgón */}
        <mesh geometry={BODY} material={stdMat({ color: '#FFFFFF', rough: 0.42, metal: 0.04 })} position={[0, 2.6, 3.3]} castShadow receiveShadow />
        {[-1, 1].map(s => <mesh key={s} geometry={UNIT_PLANE} material={stdMat({ map: side, rough: 0.5, polygonOffset: true })} position={[s * 1.256, 2.6, 3.3]} rotation={[0, s * Math.PI / 2, 0]} scale={[5.9, 2.2, 1]} />)}
        <Box p={[0, 1.1, 3.3]} s={[2.3, 0.14, 6.4]} color={trim} cast={false} />
        {/* puertas traseras */}
        {doorsOpen
          ? [-1, 1].map(s => <Box key={s} p={[s * 1.25, 2.5, -0.55]} s={[0.05, 2.45, 1.15]} color="#EEF2F7" rough={0.4} />)
          : <><Box p={[0, 2.5, -0.02]} s={[2.38, 2.5, 0.05]} color="#EEF2F7" rough={0.4} /><Box p={[0, 2.5, -0.05]} s={[0.03, 2.4, 0.02]} color="#9AA6B5" cast={false} />
</>}
        {doorsOpen && <Box p={[0, 2.5, 0.05]} s={[2.3, 2.45, 0.05]} color="#3A4352" rough={0.8} cast={false} />}
        {doorsOpen && <Box p={[0, 1.2, 3.2]} s={[2.3, 0.04, 6.3]} color="#6B7280" rough={0.8} cast={false} />}
        {[-0.95, 0.95].map(x => <Box key={'tl' + x} p={[x, 1.0, -0.04]} s={[0.32, 0.14, 0.05]} color={PAL.red} emissive="#991B1B" cast={false} />)}
        <Box p={[0, 0.62, 0.05]} s={[2.2, 0.14, 0.12]} color={PAL.dark} />
        {/* chasis, guardabarros, guardas laterales, tanque */}
        <Box p={[0, 0.82, 4.3]} s={[1.05, 0.28, 8.2]} color={PAL.dark} />
        {!rig && <><Wheel p={[-1.02, 0, 1.5]} dual /><Wheel p={[1.02, 0, 1.5]} dual />
        <Wheel p={[-1.02, 0, 2.8]} dual /><Wheel p={[1.02, 0, 2.8]} dual /></>}
        {/* cabina */}
        <group position={[0, 0, 7.85]}>
          <mesh geometry={CAB} material={stdMat({ color: cab, rough: 0.4 })} position={[0, 2.25, 0]} castShadow receiveShadow />
          {/* parabrisas grande y oscuro, ventanillas laterales, parrilla con listones, faros y paragolpes */}
          <mesh geometry={GLASS} material={stdMat({ color: '#1C2333', rough: 0.5 })} position={[0, 2.78, 1.11]} rotation={[-0.08, 0, 0]} />
          {[-1, 1].map(s => <mesh key={'sw' + s} geometry={UNIT_PLANE} material={stdMat({ color: '#1C2333', rough: 0.5, polygonOffset: true })} position={[s * 1.23, 2.8, 0.3]} rotation={[0, s * Math.PI / 2, 0]} scale={[1.05, 0.9, 1]} />)}
          <Box p={[0, 1.72, 1.13]} s={[1.3, 0.62, 0.06]} color="#2A3245" cast={false} />
          {[1.56, 1.72, 1.88].map(y => <Box key={'gr' + y} p={[0, y, 1.17]} s={[1.18, 0.06, 0.03]} color="#8C97AB" cast={false} />)}
          {[-0.92, 0.92].map(x => <Box key={'hl' + x} p={[x, 1.62, 1.12]} s={[0.34, 0.24, 0.05]} color="#F4F1E8" cast={false} />)}
          <mesh geometry={BUMPER} material={stdMat({ color: '#E6EBF2' })} position={[0, 1.12, 1.08]} castShadow />
          {[-1, 1].map(s => <Round key={'mi' + s} p={[s * 1.42, 2.75, 0.85]} s={[0.14, 0.62, 0.26]} rad={0.06} color="#2A3245" />)}
          {!rig && <><Wheel p={[-1.05, 0, 0.05]} /><Wheel p={[1.05, 0, 0.05]} /></>}
        </group>
      </Batch>
      {lightsRef && <TruckLights lightsRef={lightsRef} />}
      {lightsRef && <HeadLights />}
      {cargo > 0 && <group userData={{ noMerge: true }}>
        {Array.from({ length: Math.min(6, cargo) }).map((_, k) => <group key={k} position={[k % 2 ? 0.58 : -0.58, 1.18, 5.4 - Math.floor(k / 2) * 1.25]}><PalletModel layers={2} seed={k} /></group>)}
      </group>}
      </group></group>
      {rig && <>{[1.5, 2.8].map(z => [-1.02, 1.02].map(x => <LiveWheel key={x + '/' + z} p={[x, 0, z]} dual />))}
        {[-1.05, 1.05].map(x => <LiveWheel key={'f' + x} p={[x, 0, 7.9]} steer />)}</>}
    </group>
  );
}

/* ───────── Autoelevador con operador ─────────
 * Origen = centro del chasis; horquillas hacia +z. `liftRef` sube el carro; `loadRef`/`load` muestran el pallet. */
export function ForkliftModel({ liftRef, loadRef, load, maint, beacon, driver, carried, rig }: { liftRef?: RefObject<THREE.Group>; loadRef?: RefObject<THREE.Group>; load?: boolean; maint?: boolean; beacon?: boolean; driver?: boolean; carried?: React.ReactNode; rig?: boolean }) {
  const body = maint ? '#A3ADBA' : PAL.yellow;
  // modelo LIFT2 (pedido del usuario, 10 dic 2026); mientras carga, o con ?nopf, el de piezas de antes
  const pfB = usePf('lift2-body'), pfL = usePf('lift2-lift');
  return (
    <group>
      <Batch>
        <Blob p={[0, 0.06, 0.35]} s={[2.6, 4.0]} />
        {pfB && <>
          <PfPiece m={pfB} p={pfB.center.toArray()} s={pfB.size.toArray()} cast swap={maint ? { [PAL.yellow]: body } : undefined} />
          {[-0.45, 0.45].map(x => <Box key={'tl' + x} p={[x, 0.85, -1.33]} s={[0.12, 0.1, 0.03]} color={PAL.red} emissive="#B91C1C" cast={false} />)}
          {[-0.5, 0.5].map(x => <Box key={'hl' + x} p={[x, 2.02, 0.47]} s={[0.14, 0.1, 0.06]} color="#FFFFFF" emissive="#FFF7D6" cast={false} />)}
          {beacon && <mesh geometry={unitSphere(10, 8)} material={stdMat({ color: PAL.amber, emissive: PAL.amber })} position={[0, 2.27, -0.5]} scale={0.09} />}
        </>}
        {!pfB && <>
        <mesh geometry={FL_BODY} material={stdMat({ color: body, rough: 0.38, metal: 0.12 })} position={[0, 0.62, 0.05]} castShadow receiveShadow />
        <mesh geometry={FL_CW} material={stdMat({ color: '#4A5570' })} position={[0, 0.78, -0.92]} castShadow />
        <Box p={[0, 0.99, 0.7]} s={[1.0, 0.1, 0.5]} color="#2E3643" cast={false} />
        {/* tanque de gas, luces traseras, estribos */}
        <Cyl p={[0, 1.42, -0.98]} r={0.2} h={0.92} rot={[0, 0, Math.PI / 2]} color="#E5E7EB" metal={0.45} rough={0.35} />
        {[-0.45, 0.45].map(x => <Box key={'tl' + x} p={[x, 0.85, -1.23]} s={[0.12, 0.1, 0.03]} color={PAL.red} emissive="#B91C1C" cast={false} />)}
        {[-1, 1].map(s => <Box key={'sp' + s} p={[s * 0.63, 0.42, 0.0]} s={[0.06, 0.06, 0.42]} color="#111827" cast={false} />)}
        {/* techo de protección y faros */}
        {[[-0.5, 0.62], [0.5, 0.62], [-0.5, -0.62], [0.5, -0.62]].map(([x, z], i) => <Round key={i} p={[x, 1.6, z]} s={[0.15, 1.25, 0.15]} rad={0.06} color="#2F3747" />)}
        <Round p={[0, 2.26, 0]} s={[1.22, 0.18, 1.46]} rad={0.08} color="#2F3747" />
        {[-0.5, 0.5].map(x => <Box key={'hl' + x} p={[x, 2.08, 0.68]} s={[0.14, 0.1, 0.06]} color="#FFFFFF" emissive="#FFF7D6" cast={false} />)}
        {beacon && <mesh geometry={unitSphere(10, 8)} material={stdMat({ color: PAL.amber, emissive: PAL.amber })} position={[0, 2.38, -0.5]} scale={0.09} />}
        </>}
        {/* luz azul de seguridad proyectada al piso (solo trabajando) */}
        {beacon && <mesh geometry={UNIT_PLANE} material={basicMat('#3B82F6', { opacity: 0.55 })} position={[0, 0.035, 3.1]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.55, 0.55, 1]} renderOrder={2} />}
        {/* asiento, volante, operador (LIFT2 trae asiento y volante; el operador baja un poco: su techo es más bajo) */}
        {!pfB && <>
        <Box p={[0, 1.08, -0.38]} s={[0.55, 0.14, 0.5]} color="#111827" />
        <Box p={[0, 1.35, -0.6]} s={[0.55, 0.5, 0.1]} color="#111827" />
        <Cyl p={[0, 1.3, 0.3]} r={0.03} h={0.5} rot={[0.5, 0, 0]} color="#111827" />
        <Cyl p={[0, 1.5, 0.42]} r={0.17} h={0.03} rot={[0.5, 0, 0]} color="#111827" />
        </>}
        {driver && <group position={[0, pfB ? -0.12 : 0, pfB ? -0.36 : -0.3]}>
          <mesh geometry={VEST} material={stdMat({ color: '#F97316', rough: 0.6 })} position={[0, 1.5, 0]} castShadow />
          <Box p={[0, 1.25, 0.2]} s={[0.4, 0.14, 0.42]} color="#1E3A8A" cast={false} />
          {[-0.22, 0.22].map(x => <Box key={x} p={[x, 1.5, 0.28]} s={[0.1, 0.1, 0.42]} r={[0.3, 0, 0]} color="#F97316" cast={false} />)}
          <mesh geometry={unitSphere(14, 10)} material={stdMat({ color: '#E0B48C', rough: 0.7 })} position={[0, 1.93, 0]} scale={0.15} castShadow />
          <mesh geometry={unitSphere(14, 8, true)} material={stdMat({ color: '#FFFFFF', rough: 0.35 })} position={[0, 1.99, 0]} scale={0.17} castShadow />
        </group>}
        {/* mástil, cadenas y cilindros de inclinación */}
        {!pfB && <>
        {[-0.38, 0.38].map(x => <Round key={'m' + x} p={[x, 1.32, 1.0]} s={[0.2, 2.5, 0.22]} rad={0.07} color="#3B4558" />)}
        {[0.45, 1.5, 2.52].map(y => <Box key={'mx' + y} p={[0, y, 1.0]} s={[0.88, 0.1, 0.12]} color="#4A5570" />)}
        </>}
        {!rig && FL_WHEELS.map(([x, z, r], i) => <group key={'w' + i}>
          <Cyl p={[x, r * 1.12, z]} r={r * 1.12} h={0.32} rot={[0, 0, Math.PI / 2]} color={PAL.tire} rough={0.95} seg={20} />
          <Cyl p={[x + Math.sign(x) * 0.165, r * 1.12, z]} r={r * 0.68} h={0.03} rot={[0, 0, Math.PI / 2]} color="#F1F4F9" cast={false} seg={16} />
        </group>)}
      </Batch>
      {/* ruedas que se mueven (rig): las delanteras traccionan, las traseras doblan (como un autoelevador real) */}
      {rig && FL_WHEELS.map(([x, z, r], i) => { const rr = r * 1.12, side = Math.sign(x);
        const roll = <group name={side < 0 ? 'rollL' : 'rollR'}><WheelAnchor id={`f${rr}|${side}`} parts={() => [
          { k: 'cyl', r: rr, h: 0.32, x: 0, seg: 20, color: PAL.tire },
          { k: 'cyl', r: rr * 0.68, h: 0.03, x: side * 0.165, seg: 16, color: '#F1F4F9' },
          ...[0, 1, 2].map(k => ({ k: 'box' as const, p: [side * 0.18, Math.cos((k * 2 * Math.PI) / 3) * rr * 0.4, Math.sin((k * 2 * Math.PI) / 3) * rr * 0.4] as V3, s: [0.02, 0.07, 0.07] as V3, color: '#7C8799' })),
        ]} /></group>;
        return <group key={'lw' + i} position={[x, rr, z]} userData={{ noMerge: true }}>{z < 0 ? <group name="fsteer">{roll}</group> : roll}</group>; })}
      <group ref={liftRef} userData={{ noMerge: true }}>
        <Batch>
          {/* +0,07: la cara de arriba de la horquilla en reposo queda donde la espera la simulación (FORK0) */}
          {pfL ? <PfPiece m={pfL} p={[pfL.center.x, pfL.center.y + 0.07, pfL.center.z]} s={pfL.size.toArray()} cast /> : <>
          <Box p={[0, 0.5, 1.12]} s={[1.0, 0.6, 0.06]} color="#2B3340" metal={0.5} />
          {[-0.25, 0, 0.25].map(x => <Box key={'br' + x} p={[x, 1.0, 1.12]} s={[0.05, 0.5, 0.05]} color="#2B3340" cast={false} />)}
          {[-0.3, 0.3].map(x => <Box key={'f' + x} p={[x, 0.16, 1.7]} s={[0.12, 0.06, 1.15]} color="#6B7280" metal={0.6} rough={0.3} />)}
          </>}
        </Batch>
        <group ref={loadRef} visible={!!load} userData={{ noMerge: true }} position={[0, 0.2, 1.75]}><PalletModel layers={2} /></group>
        {carried}
      </group>
    </group>
  );
}

/* ───────── Pallet con mercadería ─────────
 * Pallet de tacos con cajas kraft, como la foto de referencia del usuario (10 dic 2026): tablas, tacos y entradas de la
 * horquilla en relieve; cajas con agarraderas caladas y cinta en la tapa (piezas en pallet.ts). Sin texturas (tema
 * juguete). `seed` varía el armado: 3×2 medianas o, a veces, 2×2 grandes. */
const shade = (c: string, k: number) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
export function PalletModel({ layers = 2, tint, seed = 0 }: { layers?: number; tint?: string; seed?: number }) {
  const big = seed % 3 === 2; const nx = big ? 2 : 3, nz = 2, bw = 1.2 / nx, bd = 1.0 / nz, bh = big ? 0.4 : 0.34;
  const parts: { p: V3; s: V3; c: string }[] = PALLET_PARTS.map(q => ({ p: q.p, s: q.s, c: shade(TP.wood, q.k) }));
  for (let l = 0; l < layers; l++) for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const c = tint ?? TP.carton[(i + k * 2 + l + seed) % TP.carton.length]; const cx = -0.6 + bw * (i + 0.5), cy = PALLET.h + 0.004 + bh / 2 + l * (bh + 0.004), cz = -0.5 + bd * (k + 0.5);
    const sx = bw * 0.985, sz = bd * 0.985;
    for (const q of CARTON_PARTS) parts.push({ p: [cx + q.p[0] * sx, cy + q.p[1] * bh, cz + q.p[2] * sz], s: [q.s[0] * sx, q.s[1] * bh, q.s[2] * sz], c: shade(c, q.k) });
  }
  return <Batch>{parts.map((b, i) => <Box key={i} p={b.p} s={b.s} color={b.c} rough={0.85} />)}</Batch>;
}

/* ───────── Marcador azul flotante ───────── */
export function Pin({ p, scale = 1, color = PAL.blue }: { p: V3; scale?: number; color?: string }) {
  const g = useRef<THREE.Group>(null); const ph = useMemo(() => Math.random() * 6, []);
  useFrame(({ clock }) => { if (g.current) g.current.position.y = p[1] + (reduced() ? 0 : Math.sin(clock.elapsedTime * 2 + ph) * 0.25 * scale); });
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
    {label && <CrispHtml position={[0, h / 2 + 0.9, 0]} zIndexRange={[35, 0]}><Pop crisp origin="bottom center" items={false} className="whitespace-nowrap rounded-lg bg-brand-600 px-2.5 py-1 text-[11.5px] font-bold text-white shadow-lg">{label}</Pop></CrispHtml>}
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
    <Blob p={[0, 0.06, 0]} s={[2.6, 5]} />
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
