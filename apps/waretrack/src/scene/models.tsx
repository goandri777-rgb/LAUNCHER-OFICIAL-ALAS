/* Modelos 3D propios (no hay GLB de ALAS disponibles): proporciones reales aproximadas, aristas redondeadas y
 * materiales PBR compartidos. Cada modelo se fusiona con <Batch> (pocas llamadas de dibujo por vehículo);
 * las partes que se mueven solas (carro de horquillas, carga, selección) quedan fuera de la fusión. */
import { useFrame, useThree } from '@react-three/fiber';
import { CrispHtml } from './crisp';
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three-stdlib';
import { WheelAnchor, type Part } from './wheels';
import { CAB, FK, FK_CW_TOP, WS, cabGeo, deflectorGeo, forkBodyGeo, forkCwGeo, tireProfile } from './vehicleGeo';
import { simNow } from './sim';
import { moved } from './movers';
import { Batch, UNIT_BOX, UNIT_PLANE, basicMat, lamMat, stdMat, unitCyl, unitSphere, type MP } from './batch';
import { gsap, Pop, reduced } from '../ui/motion';
import { blobTex, carrierTex, containerTex, trailerTex } from './textures';
import { CARTON_PARTS, PALLET, PALLET_PARTS } from './pallet';
import { TP } from './toyTheme';

/** Registro de objetos seleccionables (para centrar la cámara). */
export const REG = new Map<string, THREE.Object3D>();

export const RB = new RoundedBoxGeometry(1, 1, 1, 1, 0.06);
const BODY = new RoundedBoxGeometry(2.5, 2.9, 6.6, 4, 0.34);
const VEST = new RoundedBoxGeometry(0.46, 0.58, 0.3, 2, 0.1);
const CAR = new RoundedBoxGeometry(1.8, 0.75, 4.2, 2, 0.25);
const CAR_TOP = new RoundedBoxGeometry(1.6, 0.6, 2.2, 2, 0.25);

/** Paleta maqueta: azul intenso, amarillo, gris pizarra en lugar de negro, vidrio azul mate. */
export const PAL = { blue: '#5C8AF0', blueDark: '#2456CC', yellow: '#F9A92B', tire: '#353D4E', rim: '#D5DBE5', glass: '#3B5283', dark: '#465066', chrome: '#D5DBE5', amber: '#F59E0B', red: '#EF4444' };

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
export function Round({ p, s, rad = 0.2, r, cast = true, seg = 3, ...m }: { p: V3; s: V3; rad?: number; r?: V3; cast?: boolean; seg?: number } & MP) {
  const k = s.map(v => v.toFixed(2)).join("x") + "|" + rad + "|" + seg; let g = rounds.get(k);
  if (!g) { g = new RoundedBoxGeometry(s[0], s[1], s[2], seg, Math.min(rad, Math.min(...s) / 2 - 0.005)); rounds.set(k, g); }
  return <mesh geometry={g} material={stdMat(m)} position={p} rotation={r} castShadow={cast} receiveShadow />;
}
export function Cyl({ p, r = 0.5, h = 1, rot, seg = 16, cast = true, ...m }: { p: V3; r?: number; h?: number; rot?: V3; seg?: number; cast?: boolean } & MP) {
  return <mesh geometry={unitCyl(seg)} material={stdMat(m)} position={p} rotation={rot} scale={[r, h, r]} castShadow={cast} receiveShadow />;
}
export function Plane({ p, s, r = [-Math.PI / 2, 0, 0], recv = true, lam, ...m }: { p: V3; s: [number, number]; r?: V3; recv?: boolean; lam?: boolean } & MP) {
  return <mesh geometry={UNIT_PLANE} material={lam ? lamMat(m.color ?? '#FFFFFF', m.map ?? null) : stdMat(m)} position={p} rotation={r} scale={[s[0], s[1], 1]} receiveShadow={recv} renderOrder={lam ? groundOrder(p[1]) : 0} />;
}
/** Los pisos se dibujan después de todo lo opaco y de arriba hacia abajo (23 dic 2026): lo tapado no se pinta. En una GT 710,
 *  de cerca, los pisos superpuestos eran más de la mitad del costo de la escena. */
export const groundOrder = (y: number) => 30 - Math.round(Math.min(0.1, Math.max(0, y)) * 200);
/** Sombra de contacto suave bajo un objeto. */
export function Blob({ p, s, o = 1 }: { p: V3; s: [number, number]; o?: number }) {
  return <mesh geometry={UNIT_PLANE} material={basicMat('#FFFFFF', { map: blobTex(), opacity: o })} position={p} rotation={[-Math.PI / 2, 0, 0]} scale={[s[0], s[1], 1]} renderOrder={1} />;
}
/** Rueda (10 dic 2026, modelos mejorados): cubierta con hombros redondeados (doble en los ejes traseros, con la
 *  separación entre las dos), llanta blanca con aro, maza y 6 tuercas (las tuercas muestran que la rueda gira). */
const DUAL_K = 0.94;
export function wheelParts(r: number, w: number, dual: boolean, side: number, seg = 14): Part[] {
  const tw = dual ? w * DUAL_K : w, off = dual ? w * 0.49 : 0, face = side * (off + tw / 2);
  return [
    { k: 'lathe', pts: tireProfile(r, tw), x: side * off, seg, color: PAL.tire },
    ...(dual ? [{ k: 'cyl' as const, r: r * 0.97, h: tw, x: -side * off, seg: 14, color: PAL.tire }] : []), // la de adentro casi no se ve: cilindro simple
    { k: 'cyl', r: r * 0.6, h: 0.04, x: face - side * 0.04, seg: 16, color: '#F1F4F9' },
    { k: 'cyl', r: r * 0.44, h: 0.02, x: face - side * 0.015, seg: 12, color: '#D5DBE5' },
    { k: 'cyl', r: r * 0.2, h: 0.08, x: face, seg: 8, color: '#B9C3D2' },
    ...[0, 1, 2, 3, 4, 5].map(k => ({ k: 'box' as const, p: [face + side * 0.005, Math.cos((k * Math.PI) / 3) * r * 0.31, Math.sin((k * Math.PI) / 3) * r * 0.31] as V3, s: [0.04, r * 0.09, r * 0.09] as V3, color: '#7C8799' })),
  ];
}
/** Rueda quieta (camiones sin rig): misma pieza instanciada que las que giran. */
function Wheel({ p, r = 0.56, w = 0.42, dual = false }: { p: V3; r?: number; w?: number; dual?: boolean }) {
  const side = p[0] > 0 ? 1 : -1;
  return <group position={[p[0], r, p[2]]} userData={{ noMerge: true }}><WheelAnchor id={`t2|${r}|${w}|${dual}|${side}`} parts={() => wheelParts(r, w, dual, side)} /></group>;
}

/** Rueda que se mueve (fuera del lote fusionado): "roll" gira al rodar (las tuercas muestran el giro) y, si es
 *  delantera, "steer" dobla. Las mueve rigTruck. */
export function LiveWheel({ p, r = 0.56, w = 0.42, dual = false, steer = false }: { p: V3; r?: number; w?: number; dual?: boolean; steer?: boolean }) {
  const side = p[0] > 0 ? 1 : -1;
  // instanciada (wheels.tsx): el grupo "roll" lleva solo el ancla; WheelPool dibuja todas las ruedas iguales juntas
  const roll = <group name="roll"><WheelAnchor id={`t2|${r}|${w}|${dual}|${side}`} parts={() => wheelParts(r, w, dual, side)} /></group>;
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
/** Inclinación lateral en las curvas (23 dic 2026): la carrocería se recuesta hacia afuera según velocidad × giro. */
const ROLL_MAX = 0.045;
type Rig = { x: number; z: number; h: number; d: number; a: number; t: number; lean: number; pt: Pitch; steer: THREE.Object3D[]; roll: THREE.Object3D[]; body: THREE.Object3D | null };
const AT = new THREE.Vector3();
export function rigTruck(G: THREE.Object3D, x: number, z: number, h: number, sc: number) {
  const u = G.userData as { rig?: Rig };
  if (!u.rig) { const steer: THREE.Object3D[] = [], roll: THREE.Object3D[] = []; G.traverse(o => { if (o.name === 'steer') steer.push(o); else if (o.name === 'roll') roll.push(o); }); u.rig = { x, z, h, d: 0, a: 0, t: simNow(), lean: 0, pt: { v: 0, p: 0, w: 0 }, steer, roll, body: G.getObjectByName('sprung') ?? null }; return; }
  const r = u.rig; const dx = x - r.x, dz = z - r.z; const ds = Math.hypot(dx, dz); const now = simNow(); const dt = now - r.t; r.t = now;
  if (ds > 6) { r.x = x; r.z = z; r.h = h; r.pt.v = r.pt.p = r.pt.w = r.lean = 0; if (r.body) r.body.rotation.x = r.body.rotation.z = 0; return; } // salto (vuelve a empezar el ciclo): no se calcula giro
  const sd = (dx * Math.sin(h) + dz * Math.cos(h)) >= 0 ? ds : -ds; // + adelante, − marcha atrás
  const dh = Math.atan2(Math.sin(h - r.h), Math.cos(h - r.h)); const soft = (rate: number) => 1 - Math.exp(-rate * Math.max(0, Math.min(dt, 0.1))); // igual a cualquier cantidad de cuadros
  if (ds > 1e-4) { const k = dh / sd; const target = Math.max(-0.7, Math.min(0.7, Math.atan(WHEELBASE * sc * k)));
    r.d += (target - r.d) * soft(17); r.a += sd / (WHEEL_R * sc); }
  r.x = x; r.z = z; r.h = h;
  for (const o of r.steer) o.rotation.y = r.d;
  for (const o of r.roll) o.rotation.x = r.a;
  if (ds > 1e-4 || Math.abs(r.pt.p) + Math.abs(r.lean) > 1e-3) { G.localToWorld(AT.set(0, 1.8, 4.65)); moved(AT.x, AT.y, AT.z, 5.2 * sc); } // el suavizado de bordes se rehace alrededor
  if (r.body && !reduced()) {
    pitchStep(r.pt, sd / sc, dt); r.body.rotation.x = r.pt.p;
    const lat = dt > 1e-4 ? (sd / sc / dt) * (dh / dt) : 0; r.lean += (Math.max(-ROLL_MAX, Math.min(ROLL_MAX, lat * 0.035)) - r.lean) * soft(4.5); r.body.rotation.z = r.lean;
  }
}

/** Ruedas del autoelevador: x, z, radio base (delanteras de tracción, traseras de dirección). */
/** ruedas (x, z, r; el radio dibujado es r·1,12) */
const FL_WHEELS: [number, number, number][] = [[-0.53, 0.55, 0.295], [0.53, 0.55, 0.295], [-0.55, -0.895, 0.24], [0.55, -0.895, 0.24]];
/** Mueve las ruedas de un autoelevador con rig: dirección TRASERA (dobla al revés que un auto) y, al girar en el lugar,
 *  las traseras se cruzan casi a 80° y las delanteras ruedan en sentidos opuestos. Llamar cada cuadro tras ubicarlo. */
export function rigForklift(G: THREE.Object3D, x: number, z: number, h: number, sc: number) {
  const u = G.userData as { frig?: { x: number; z: number; h: number; d: number; aL: number; aR: number; steer: THREE.Object3D[]; L: THREE.Object3D[]; R: THREE.Object3D[]; lift?: THREE.Object3D; ly: number } };
  if (!u.frig) { const steer: THREE.Object3D[] = [], L: THREE.Object3D[] = [], R: THREE.Object3D[] = []; let lift: THREE.Object3D | undefined; G.traverse(o => { if (o.name === 'carro') lift = o; else if (o.name === 'fsteer') steer.push(o); else if (o.name === 'rollL') L.push(o); else if (o.name === 'rollR') R.push(o); }); u.frig = { x, z, h, d: 0, aL: 0, aR: 0, steer, L, R, lift, ly: 0 }; return; }
  const r = u.frig; const dx = x - r.x, dz = z - r.z, ds = Math.hypot(dx, dz), dh = Math.atan2(Math.sin(h - r.h), Math.cos(h - r.h));
  if (ds > 4 * sc) { r.x = x; r.z = z; r.h = h; return; }
  const sd = (dx * Math.sin(h) + dz * Math.cos(h)) >= 0 ? ds : -ds; const WB = 1.445 * sc, TR = 0.54 * sc, RW = 0.33 * sc;
  let target = r.d;
  if (Math.abs(sd) > 1e-3) target = Math.max(-1.25, Math.min(1.25, -Math.atan((WB * dh) / sd))); // trasera: signo opuesto
  else if (Math.abs(dh) > 1e-4) target = -Math.sign(dh) * 1.3; // giro en el lugar
  r.d += (target - r.d) * 0.2; r.aL += (sd - dh * TR) / RW; r.aR += (sd + dh * TR) / RW;
  r.x = x; r.z = z; r.h = h;
  // el suavizado se rehace alrededor solo si de verdad se movió o movió la horquilla, y si está a la vista (hid: bajo el techo cerrado)
  const ly = r.lift?.position.y ?? 0; if (G.visible && !G.userData.hid && (ds > 1e-4 || Math.abs(dh) > 1e-4 || Math.abs(ly - r.ly) > 1e-4)) { G.localToWorld(AT.set(0, 1.5, 0.45)); moved(AT.x, AT.y, AT.z, 2.1 * sc); }
  r.ly = ly;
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
 * medidas de cabina en los tres modelos (furgón, playo y con carpa; TruckCab): faros en z 9,03, pilotos en z −0,05. */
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
const HEAD_GEO = ptsGeo([-0.84, 1.5, 9.12, 0.84, 1.5, 9.12]), TAIL_GEO = ptsGeo([-0.95, 1.0, -0.14, 0.95, 1.0, -0.14]);
const noRay = () => null;
export function HeadLights() {
  return <group name="head" userData={{ noMerge: true }}>
    {[-0.83, 0.83].map(x => <mesh key={x} geometry={UNIT_PLANE} material={HEAD.lens} position={[x, 1.5, 9.05]} scale={[0.34, 0.2, 1]} raycast={noRay} />)}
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
      <Lamp p={[sd * 1.24, 1.32, 7.55]} s={[0.04, 0.1, 0.2]} m={LMAT.blink} />
      <Lamp p={[sd * 1.07, 1.5, 9.04]} s={[0.12, 0.22, 0.04]} m={LMAT.blink} />
    </group>)}
  </group>;
}

/* ───────── Cabina y chasis comunes (10 dic 2026: "mejores modelos de los camiones") ─────────
 * La usan los tres camiones (furgón, playo y con carpa). Va dentro del <Batch> de cada camión: se fusiona igual.
 * Cabina con perfil real (parabrisas inclinado, pasarruedas, techo redondeado), parrilla con listones, ópticas,
 * paragolpes con faros antiniebla, espejos con brazo, ventanillas, puerta, estribos y luces de techo. */
const GLASS_C = '#22304A', DARKP = '#2A3245', CHROME = '#C9D1DC', RUBBER = '#1F2633';
const wsA = Math.atan2(WS.z0 - WS.z1, WS.y1 - WS.y0), wsL = Math.hypot(WS.z0 - WS.z1, WS.y1 - WS.y0);
const wsAt = (d: number, n: number): [number, number] => { // punto sobre el parabrisas: d a lo largo (desde el centro), n hacia afuera
  const z = (WS.z0 + WS.z1) / 2 - Math.sin(wsA) * d + Math.cos(wsA) * (CAB.b + n), y = (WS.y0 + WS.y1) / 2 + Math.cos(wsA) * d + Math.sin(wsA) * (CAB.b + n); return [z, y]; };
export function TruckCab({ color, trim, deflector }: { color: string; trim: string; deflector?: number }) {
  const [gz, gy] = wsAt(0, 0.015), [wz, wy] = wsAt(-0.3, 0.035), xs = CAB.w / 2 + 0.008;
  return <group name="cabina" position={[0, 0, 7.85]}>
    <mesh geometry={cabGeo()} material={stdMat({ color, rough: 0.4 })} castShadow receiveShadow />
    {deflector && <mesh geometry={deflectorGeo(deflector)} material={stdMat({ color, rough: 0.4 })} castShadow receiveShadow />}
    {/* parabrisas, limpiaparabrisas y visera */}
    <Box p={[0, gy, gz]} s={[2.06, wsL - 0.12, 0.03]} r={[-wsA, 0, 0]} color={GLASS_C} rough={0.3} cast={false} />
    {[-0.5, 0.42].map(x => <Box key={'wp' + x} p={[x, wy, wz]} s={[0.035, 0.62, 0.03]} r={[-wsA, 0, 1.38]} color={RUBBER} cast={false} />)}
    <Box p={[0, 3.36, 0.97]} s={[2.2, 0.05, 0.3]} r={[0.32, 0, 0]} color={trim} />
    {[-0.45, 0, 0.45].map(x => <Box key={'rm' + x} p={[x, CAB.roof + 0.02, 0.42]} s={[0.14, 0.05, 0.07]} color={PAL.amber} emissive="#B45309" cast={false} />)}
    {/* parrilla con listones y emblema */}
    <Box p={[0, 1.78, CAB.front + 0.01]} s={[1.2, 0.7, 0.04]} color="#232A38" cast={false} />
    {[1.56, 1.7, 1.84, 1.98].map(y => <Box key={'gr' + y} p={[0, y, CAB.front + 0.035]} s={[1.12, 0.05, 0.03]} color={CHROME} cast={false} />)}
    <Box p={[0, 2.1, CAB.front + 0.02]} s={[0.42, 0.06, 0.03]} color="#F1F4F9" cast={false} />
    {/* ópticas: carcasa, faro y giro */}
    {[-1, 1].map(s => <group key={'op' + s}>
      <Round p={[s * 0.86, 1.5, CAB.front]} s={[0.5, 0.3, 0.1]} rad={0.04} color="#DCE2EA" cast={false} seg={1} />
      <Box p={[s * 0.81, 1.5, CAB.front + 0.055]} s={[0.32, 0.2, 0.03]} color="#F4F1E8" cast={false} />
      <Box p={[s * 1.04, 1.5, CAB.front + 0.055]} s={[0.1, 0.2, 0.03]} color={PAL.amber} cast={false} />
    </group>)}
    {/* paragolpes, antiniebla y patente */}
    <Round p={[0, 0.92, CAB.front - 0.02]} s={[2.52, 0.38, 0.36]} rad={0.12} color="#3A4352" seg={1} />
    {[-0.88, 0.88].map(x => <Box key={'fg' + x} p={[x, 0.92, CAB.front + 0.165]} s={[0.22, 0.1, 0.03]} color="#F4F1E8" cast={false} />)}
    <Box p={[0, 0.92, CAB.front + 0.165]} s={[0.52, 0.15, 0.02]} color="#F1F4F9" cast={false} />
    {[-1, 1].map(s => <group key={'sd' + s}>
      {/* ventanilla, puerta (junta y manija) */}
      <Box p={[s * xs, 2.78, 0.36]} s={[0.03, 0.78, 0.86]} color={GLASS_C} rough={0.3} cast={false} />
      <Box p={[s * xs, 2.3, -0.34]} s={[0.02, 1.9, 0.025]} color={DARKP} cast={false} />
      <Box p={[s * (xs + 0.01), 2.1, -0.16]} s={[0.03, 0.05, 0.22]} color={DARKP} cast={false} />
      <Cyl p={[s * (xs + 0.03), 2.2, -0.98]} r={0.025} h={0.9} seg={6} color={CHROME} cast={false} />
      {/* espejo con brazo y espejo de acera */}
      <Box p={[s * 1.37, 3.05, 0.8]} s={[0.3, 0.04, 0.05]} color={DARKP} cast={false} />
      <Round p={[s * 1.53, 2.78, 0.82]} s={[0.1, 0.52, 0.22]} rad={0.04} color={DARKP} seg={1} />
      <Box p={[s * 1.36, 2.32, 0.84]} s={[0.26, 0.03, 0.04]} color={DARKP} cast={false} />
      <Round p={[s * 1.5, 2.28, 0.86]} s={[0.09, 0.2, 0.18]} rad={0.03} color={DARKP} cast={false} seg={1} />
      {/* estribos bajo la puerta y guardabarros trasero de la rueda delantera */}
      {[0.78, 0.46].map(y => <Box key={'es' + y} p={[s * 1.1, y, -0.76]} s={[0.28, 0.05, 0.42]} color={DARKP} cast={false} />)}
      <Box p={[s * 1.22, 0.62, -0.76]} s={[0.04, 0.4, 0.4]} color={DARKP} cast={false} />
      <Box p={[s * 1.05, 0.6, -0.66]} s={[0.4, 0.36, 0.03]} color={RUBBER} cast={false} />
    </group>)}
  </group>;
}
/** Chasis a la vista (coordenadas del camión): tanque de combustible, caja de baterías, tanque de aire, silenciador,
 *  ejes con diferencial, guardas laterales y faldones detrás de las ruedas traseras. */
export function ChassisKit() {
  return <>
    <Cyl p={[-0.9, 0.74, 5.15]} r={0.29} h={1.25} rot={[Math.PI / 2, 0, 0]} seg={18} color="#D5DBE5" />
    {[4.72, 5.58].map(z => <Cyl key={'ts' + z} p={[-0.9, 0.74, z]} r={0.3} h={0.05} rot={[Math.PI / 2, 0, 0]} seg={18} color={DARKP} cast={false} />)}
    <Cyl p={[-0.9, 1.04, 5.35]} r={0.06} h={0.05} seg={10} color={DARKP} cast={false} />
    <Round p={[0.93, 0.74, 5.25]} s={[0.46, 0.46, 0.75]} rad={0.06} color={DARKP} seg={1} />
    <Cyl p={[0.84, 0.46, 4.25]} r={0.13} h={0.9} rot={[Math.PI / 2, 0, 0]} seg={12} color="#9AA4B2" cast={false} />
    <Cyl p={[0.45, 0.52, 6.2]} r={0.16} h={0.7} rot={[Math.PI / 2, 0, 0]} seg={12} color="#9AA4B2" cast={false} />
    {/* caño de escape: corre bajo el chasis y asoma atrás, debajo del paragolpes (pedido del usuario, 23 dic 2026). De su
        punta sale el humo (PIPE en exhaust.tsx) */}
    <Cyl p={[0.5, 0.4, 0.5]} r={0.07} h={1.2} rot={[Math.PI / 2, 0, 0]} seg={12} color="#9AA4B2" cast={false} />
    <Cyl p={[0.5, 0.39, -0.12]} r={0.095} h={0.26} rot={[Math.PI / 2 - 0.12, 0, 0]} seg={14} color={CHROME} cast={false} />
    <Cyl p={[0.5, 0.374, -0.252]} r={0.07} h={0.012} rot={[Math.PI / 2 - 0.12, 0, 0]} seg={14} color="#15181E" cast={false} />
    {[1.5, 2.8].map(z => <group key={'ax' + z}>
      <Cyl p={[0, 0.56, z]} r={0.08} h={1.7} rot={[0, 0, Math.PI / 2]} seg={8} color={DARKP} cast={false} />
      <Round p={[0, 0.56, z]} s={[0.42, 0.34, 0.36]} rad={0.08} color={DARKP} cast={false} seg={1} />
    </group>)}
    {[-1, 1].map(s => <group key={'gd' + s}>
      {[0.52, 0.8].map(y => <Box key={'gr' + y} p={[s * 1.19, y, 4.95]} s={[0.05, 0.07, 2.9]} color="#B9C3D2" cast={false} />)}
      {[3.62, 6.28].map(z => <Box key={'gp' + z} p={[s * 1.15, 0.7, z]} s={[0.1, 0.4, 0.06]} color={DARKP} cast={false} />)}
      <Box p={[s * 1.02, 0.56, 0.8]} s={[0.78, 0.5, 0.03]} color={RUBBER} cast={false} />
    </group>)}
  </>;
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
        {/* furgón: caja, zócalo, marco trasero, luces laterales */}
        <mesh geometry={BODY} material={stdMat({ color: '#FFFFFF', rough: 0.42, metal: 0.04 })} position={[0, 2.6, 3.3]} castShadow receiveShadow />
        {[-1, 1].map(s => <mesh key={s} geometry={UNIT_PLANE} material={stdMat({ map: side, rough: 0.5, polygonOffset: true })} position={[s * 1.256, 2.6, 3.3]} rotation={[0, s * Math.PI / 2, 0]} scale={[5.9, 2.2, 1]} />)}
        <Box p={[0, 1.1, 3.3]} s={[2.3, 0.14, 6.4]} color={trim} cast={false} />
        {[-1, 1].map(s => <group key={'bx' + s}>
          <Box p={[s * 1.2, 2.6, 0.04]} s={[0.12, 2.86, 0.12]} color="#D5DCE6" cast={false} />
          {[0.9, 2.5, 4.1, 5.7].map(z => <Box key={'mk' + z} p={[s * 1.262, 1.32, z]} s={[0.03, 0.07, 0.12]} color={PAL.amber} emissive="#B45309" cast={false} />)}
        </group>)}
        {/* puertas traseras: barras de cierre y bisagras */}
        {doorsOpen
          ? [-1, 1].map(s => <Box key={s} p={[s * 1.25, 2.5, -0.55]} s={[0.05, 2.45, 1.15]} color="#EEF2F7" rough={0.4} />)
          : <><Box p={[0, 2.5, -0.02]} s={[2.38, 2.5, 0.05]} color="#EEF2F7" rough={0.4} /><Box p={[0, 2.5, -0.05]} s={[0.03, 2.4, 0.02]} color="#9AA6B5" cast={false} />
            {[-0.85, -0.32, 0.32, 0.85].map(x => <group key={'lr' + x}>
              <Cyl p={[x, 2.45, -0.07]} r={0.025} h={2.3} seg={6} color="#9AA6B5" cast={false} />
              <Box p={[x + (x < 0 ? 0.07 : -0.07), 1.9, -0.09]} s={[0.14, 0.04, 0.04]} color="#7C8799" cast={false} />
            </group>)}
            {[-1, 1].map(s => [1.6, 2.5, 3.4].map(y => <Box key={`hg${s}${y}`} p={[s * 1.15, y, -0.07]} s={[0.08, 0.1, 0.05]} color="#7C8799" cast={false} />))}
          </>}
        {doorsOpen && <Box p={[0, 2.5, 0.05]} s={[2.3, 2.45, 0.05]} color="#3A4352" rough={0.8} cast={false} />}
        {doorsOpen && <Box p={[0, 1.2, 3.2]} s={[2.3, 0.04, 6.3]} color="#6B7280" rough={0.8} cast={false} />}
        {[-0.95, 0.95].map(x => <Box key={'tl' + x} p={[x, 1.0, -0.04]} s={[0.32, 0.14, 0.05]} color={PAL.red} emissive="#991B1B" cast={false} />)}
        <Box p={[0, 0.62, 0.05]} s={[2.2, 0.14, 0.12]} color={PAL.dark} />
        {/* chasis y lo que cuelga de él */}
        <Box p={[0, 0.82, 4.3]} s={[1.05, 0.28, 8.2]} color={PAL.dark} />
        <ChassisKit />
        {!rig && <><Wheel p={[-1.02, 0, 1.5]} dual /><Wheel p={[1.02, 0, 1.5]} dual />
        <Wheel p={[-1.02, 0, 2.8]} dual /><Wheel p={[1.02, 0, 2.8]} dual />
        <Wheel p={[-1.05, 0, 7.9]} /><Wheel p={[1.05, 0, 7.9]} /></>}
        <TruckCab color={cab} trim={trim} deflector={4.05} />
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

/* ───────── Autoelevador con operador (10 dic 2026: modelo propio con relieve, reemplaza al LIFT2) ─────────
 * Origen = centro del chasis; horquillas hacia +z. `liftRef` sube el carro; `loadRef`/`load` muestran el pallet.
 * Cuerpo con pasarruedas, piso del operador abierto, capó bajo el asiento y contrapeso redondeado; techo protector
 * con parantes delanteros inclinados y listones; mástil con travesaños, cilindro de elevación y cadenas; carro con
 * respaldo de carga y horquillas en L (cara de arriba en reposo a 0,19, donde la espera la simulación). */
const FKC = { guard: '#232B3D', mast: '#232B3D', iron: '#3C465A', seat: '#1F2937', plate: '#2E3643', cw: '#4F80EE' };
const TORUS = new THREE.TorusGeometry(1, 0.16, 6, 20);
const GUARD_Y = 2.22, POST_F: [number, number, number, number] = [0.68, 1.02, 0.5, GUARD_Y]; // parante delantero: (z, y) abajo → arriba
const postF = { z: (POST_F[0] + POST_F[2]) / 2, y: (POST_F[1] + POST_F[3]) / 2, l: Math.hypot(POST_F[0] - POST_F[2], POST_F[3] - POST_F[1]), a: -Math.atan2(POST_F[0] - POST_F[2], POST_F[3] - POST_F[1]) };
const COL = { z: 0.375, y: 1.215, a: -Math.atan2(0.15, 0.33) }; // columna de dirección
export function ForkliftModel({ liftRef, loadRef, load, maint, driver, carried, rig }: { liftRef?: RefObject<THREE.Group>; loadRef?: RefObject<THREE.Group>; load?: boolean; maint?: boolean; driver?: boolean; carried?: React.ReactNode; rig?: boolean }) {
  const body = PAL.yellow; void maint; // en mantenimiento no cambia de color (referencia del usuario)
  return (
    <group name="autoelevador">
      <Batch>
        <Blob p={[0, 0.06, 0.35]} s={[2.6, 4.0]} />
        <mesh geometry={forkBodyGeo()} material={stdMat({ color: body, rough: 0.38 })} castShadow receiveShadow />
        <mesh geometry={forkCwGeo()} material={stdMat({ color: FKC.cw })} castShadow receiveShadow />
        {/* piso antideslizante, escalones y rejillas del capó */}
        <Box p={[0, FK.floor + 0.006, 0.16]} s={[1.0, 0.02, 0.5]} color={FKC.plate} cast={false} />
        {[-1, 1].map(s => <group key={'st' + s}>
          <Box p={[s * 0.61, 0.5, 0.16]} s={[0.1, 0.04, 0.38]} color={FKC.plate} cast={false} />
          {[0.9, 0.98].map(y => <Box key={'vt' + y} p={[s * (FK.w / 2 + 0.005), y, -0.5]} s={[0.02, 0.04, 0.46]} color={FKC.plate} cast={false} />)}
        </group>)}
        {/* asiento con respaldo y apoyos laterales */}
        <Round p={[0, FK.hood + 0.06, -0.45]} s={[0.52, 0.12, 0.46]} rad={0.05} color={FKC.seat} seg={1} />
        <Round p={[0, 1.45, -0.71]} s={[0.52, 0.46, 0.12]} rad={0.05} r={[-0.15, 0, 0]} color={FKC.seat} seg={1} />
        {[-1, 1].map(s => <Round key={'bl' + s} p={[s * 0.27, 1.26, -0.52]} s={[0.06, 0.16, 0.34]} rad={0.025} color={FKC.seat} cast={false} seg={1} />)}
        {/* tablero: columna, volante con rayos, palancas */}
        <Cyl p={[0, COL.y, COL.z]} r={0.035} h={0.4} rot={[COL.a, 0, 0]} seg={8} color={FKC.seat} cast={false} />
        <mesh geometry={TORUS} material={stdMat({ color: FKC.seat })} position={[0, 1.4, 0.29]} rotation={[COL.a - Math.PI / 2, 0, 0]} scale={0.17} />
        <Box p={[0, 1.4, 0.29]} s={[0.3, 0.025, 0.025]} r={[COL.a - Math.PI / 2, 0, 0]} color={FKC.seat} cast={false} />
        {[0.2, 0.27, 0.34].map(x => <group key={'lv' + x}>
          <Cyl p={[x, 1.12, 0.56]} r={0.014} h={0.2} rot={[-0.3, 0, 0]} seg={5} color={FKC.seat} cast={false} />
          <mesh geometry={unitSphere(8, 6)} material={stdMat({ color: x === 0.27 ? PAL.red : FKC.seat })} position={[x, 1.215, 0.53]} scale={0.03} />
        </group>)}
        {/* tanque de gas sobre el contrapeso */}
        <Cyl p={[0, FK_CW_TOP + 0.18, -1.1]} r={0.155} h={0.7} rot={[0, 0, Math.PI / 2]} seg={16} color="#E5E7EB" />
        {[-0.28, 0.28].map(x => <Box key={'tb' + x} p={[x, FK_CW_TOP + 0.1, -1.1]} s={[0.05, 0.18, 0.26]} color={FKC.guard} cast={false} />)}
        <Cyl p={[0.38, FK_CW_TOP + 0.18, -1.1]} r={0.05} h={0.06} rot={[0, 0, Math.PI / 2]} seg={8} color="#9AA4B2" cast={false} />
        {/* techo protector: parantes, marco y listones. Sin luces ni baliza (pedido del usuario, 23 dic 2026) */}
        {[-1, 1].map(s => <group key={'gd' + s}>
          <Box p={[s * 0.52, (FK_CW_TOP + GUARD_Y) / 2, -1.0]} s={[0.08, GUARD_Y - FK_CW_TOP, 0.08]} color={FKC.guard} />
          <Box p={[s * 0.52, postF.y, postF.z]} s={[0.09, postF.l, 0.09]} r={[postF.a, 0, 0]} color={FKC.guard} />
          <Box p={[s * 0.52, GUARD_Y, -0.25]} s={[0.08, 0.08, 1.62]} color={FKC.guard} />
        </group>)}
        {[0.54, -1.04].map(z => <Box key={'gx' + z} p={[0, GUARD_Y, z]} s={[1.12, 0.08, 0.08]} color={FKC.guard} />)}
        {[-0.78, -0.5, -0.22, 0.06, 0.32].map(z => <Box key={'gs' + z} p={[0, GUARD_Y, z]} s={[0.98, 0.04, 0.07]} color={FKC.guard} cast={false} />)}
        {driver && <group position={[0, -0.04, -0.4]}>
          <mesh geometry={VEST} material={stdMat({ color: '#F97316', rough: 0.6 })} position={[0, 1.5, 0]} castShadow />
          <Box p={[0, 1.25, 0.2]} s={[0.4, 0.14, 0.42]} color="#1E3A8A" cast={false} />
          {[-0.22, 0.22].map(x => <Box key={x} p={[x, 1.5, 0.28]} s={[0.1, 0.1, 0.42]} r={[0.3, 0, 0]} color="#F97316" cast={false} />)}
          <mesh geometry={unitSphere(14, 10)} material={stdMat({ color: '#E0B48C', rough: 0.7 })} position={[0, 1.93, 0]} scale={0.15} castShadow />
          <mesh geometry={unitSphere(14, 8, true)} material={stdMat({ color: '#FFFFFF', rough: 0.35 })} position={[0, 1.99, 0]} scale={0.17} castShadow />
        </group>}
        {/* mástil: perfiles, travesaños, cilindro de elevación y cadenas */}
        {[-0.38, 0.38].map(x => <Box key={'m' + x} p={[x, 1.3, 0.98]} s={[0.12, 2.12, 0.18]} color={FKC.mast} />)}
        {[0.42, 1.35, 2.3].map(y => <Box key={'mx' + y} p={[0, y, 0.98]} s={[0.88, 0.1, 0.12]} color={FKC.mast} />)}
        <Cyl p={[0, 1.2, 0.93]} r={0.055} h={1.7} seg={10} color={CHROME} cast={false} />
        {[-0.15, 0.15].map(x => <Box key={'ch' + x} p={[x, 1.32, 1.05]} s={[0.05, 1.9, 0.02]} color="#4B5563" cast={false} />)}
      </Batch>
      {/* ruedas (instanciadas): delanteras de tracción, traseras de dirección (como un autoelevador real); con rig giran */}
      {FL_WHEELS.map(([x, z, r], i) => { const rr = r * 1.12, side = Math.sign(x);
        const roll = <group name={rig ? (side < 0 ? 'rollL' : 'rollR') : undefined}><WheelAnchor id={`f2|${rr}|${side}`} parts={() => wheelParts(rr, 0.32, false, side, 12)} /></group>;
        return <group key={'lw' + i} position={[x, rr, z]} userData={{ noMerge: true }}>{rig && z < 0 ? <group name="fsteer">{roll}</group> : roll}</group>; })}
      <group ref={liftRef} name="carro" userData={{ noMerge: true }}>
        <Batch>
          {/* carro: travesaños, guías y respaldo de carga */}
          {[0.32, 0.78].map(y => <Box key={'cb' + y} p={[0, y, 1.13]} s={[1.0, 0.11, 0.07]} color={FKC.mast} />)}
          {[-1, 1].map(s => <Box key={'cg' + s} p={[s * 0.47, 0.55, 1.13]} s={[0.06, 0.56, 0.07]} color={FKC.mast} cast={false} />)}
          {[-0.4, -0.2, 0, 0.2, 0.4].map(x => <Box key={'br' + x} p={[x, 1.1, 1.13]} s={[0.04, 0.6, 0.04]} color={FKC.mast} cast={false} />)}
          <Box p={[0, 1.4, 1.13]} s={[1.0, 0.05, 0.05]} color={FKC.mast} cast={false} />
          {/* horquillas en L: talón, hoja y punta más fina */}
          {[-0.3, 0.3].map(x => <group key={'f' + x}>
            <Box p={[x, 0.42, 1.19]} s={[0.11, 0.5, 0.05]} color={FKC.iron} />
            <Box p={[x, 0.1625, 1.72]} s={[0.11, 0.055, 1.06]} color={FKC.iron} />
            <Box p={[x, 0.17, 2.3]} s={[0.11, 0.04, 0.1]} color={FKC.iron} cast={false} />
          </group>)}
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
  const plate = useMemo(() => new THREE.MeshBasicMaterial({ color: '#2F6BE6', transparent: true, opacity: 0.15, depthWrite: false }), []); useEffect(() => () => plate.dispose(), [plate]);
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
    <group ref={inner}><Batch>{arms.map((a, i) => <mesh key={i} geometry={UNIT_BOX} material={basicMat('#2F6BE6')} position={a.p} scale={a.s} />)}</Batch></group>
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
