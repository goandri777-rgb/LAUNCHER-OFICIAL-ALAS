/* Modo noche (9 dic 2026).
 *
 * Día / Noche / Auto. En Auto se mira la hora de la computadora: de noche entre NIGHT_FROM y NIGHT_TO (fijo, no
 * sigue la estación). El cambio es suave: un único valor k (0 día → 1 noche) se acerca a su meta en ~1,5 s y con él
 * se mezclan fondo, niebla, luces, mapa de entorno, brillo de faros/LED y las luminarias.
 *
 * Luminarias (pedido del usuario: sin exagerar, como las tiene):
 *  - Calles: un farol de luz cálida en cada esquina de cruce y donde termina cada calle. Nada en el medio, nada
 *    pasando el portón de una muralla y nada al fondo de una calle que termina en un depósito.
 *  - Depósitos y fábrica: LED blancos solo sobre el frente (pedido del usuario, 9 dic 2026), que iluminan el patio pegado.
 * No van sobre portones, rotondas, predios ni elementos del plano (pasto, murallas, fábrica…). La luz en el piso es un
 * "charco" que se suma al color (sin luces reales: con decenas de luces puntuales la placa de video no da). */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { create } from 'zustand';
import type { SitePlan, Warehouse } from '../domain/types';
import { Batch, UNIT_BOX, UNIT_PLANE, setEmissiveScale } from './batch';
import { Box, Cyl } from './models';
import { STUDIO_EDGE } from './textures';
import { CROSS, ROAD_Z, WALK, mainProf, propBox, propLevel, propRot, roundPave, siteBoxes, toWorld, type Box as SiteBox, type SiteGeo } from './yard';
import { factoryLayout } from './props';
import { setHeadK } from './models';
import { nightMix } from './sim';
import { floorLift } from './layout';
import { TOY_ON } from './toyTheme';

/* ───────── Modo y hora ───────── */
export type NightMode = 'auto' | 'dia' | 'noche';
const KEY = 'waretrack-alas:noche';
/** Auto: noche desde las 19:00 hasta las 06:00 (hora local de la computadora). */
export const NIGHT_FROM = 19, NIGHT_TO = 6;
export const isNightHour = (d = new Date()) => { const h = d.getHours(); return h >= NIGHT_FROM || h < NIGHT_TO; };
const stored = (): NightMode => { try { const v = localStorage.getItem(KEY); return v === 'dia' || v === 'noche' ? v : 'auto'; } catch { return 'auto'; } };
export const useNightMode = create<{ mode: NightMode; setMode: (m: NightMode) => void }>(set => ({
  mode: stored(),
  setMode: m => { try { localStorage.setItem(KEY, m); } catch { /* sin almacenamiento: vale para esta sesión */ } set({ mode: m }); },
}));
/** ¿La escena va de noche? En Auto revisa la hora cada minuto. */
export function useIsNight() {
  const mode = useNightMode(s => s.mode); const [byClock, setByClock] = useState(isNightHour);
  useEffect(() => {
    if (mode !== 'auto') return; setByClock(isNightHour());
    const id = window.setInterval(() => setByClock(isNightHour()), 60_000); return () => window.clearInterval(id);
  }, [mode]);
  return mode === 'auto' ? byClock : mode === 'noche';
}

/* ───────── Luz de día y de noche ───────── */
// día: sol apenas cálido, cielo apenas frío y rebote tibio del piso (luz natural suave, sin dominantes)
const DAY = { bg: STUDIO_EDGE, sky: '#F2F6FF', ground: '#E8E3DA', amb: '#FFFFFF', sun: '#FFF8F0', back: '#DCE6FF', front: '#FFFFFF' };
const NIGHT = { bg: '#121D33', sky: '#93A8D8', ground: '#1B2642', amb: '#8EA3D1', sun: '#B7C9FF', back: '#6F86C0', front: '#A9B9E2' };
// 9 dic 2026: más sol y menos relleno → la sombra se lee (medido: la zona en sombra quedaba al ~82 % de la iluminada y no se leía; ahora ~45 %, como de día real)
// 10 dic 2026 (estilo juguete / clay): más relleno y algo menos de sol → sombras más livianas y colores limpios, sin
// perder la lectura de las caras en sombra.
const I_DAY = TOY_ON ? { amb: 0.2, sun: 2.05, back: 0.26, front: 0.55, env: 0.45 } : { amb: 0.12, sun: 2.3, back: 0.22, front: 0.4, env: 0.45 };
const I_NIGHT = { hemi: 0.5, amb: 0.16, sun: 0.38, back: 0.12, front: 0.22, env: 0.1 };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const C = (h: string) => new THREE.Color(h);
const DAYC = Object.fromEntries(Object.entries(DAY).map(([k, v]) => [k, C(v)])) as Record<keyof typeof DAY, THREE.Color>;
const NIGHTC = Object.fromEntries(Object.entries(NIGHT).map(([k, v]) => [k, C(v)])) as Record<keyof typeof NIGHT, THREE.Color>;
/** Valor actual (0 día → 1 noche), por si otra pieza lo necesita al montarse (p. ej. el mapa de entorno). */
export const nightK = { v: 0 };
export const envIntensity = () => lerp(I_DAY.env, I_NIGHT.env, nightK.v);

/* Materiales de las luminarias: únicos y compartidos, los ajusta DayNight.
 * Dos tipos: farol de calle (cálido) y LED de pared de depósito (blanco frío). */
const radial = (stops: [number, string][]) => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([o, col]) => r.addColorStop(o, col)); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};
const POOL_TEX = radial([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.55)'], [0.7, 'rgba(255,255,255,0.16)'], [1, 'rgba(255,255,255,0)']]);
const GLOW_TEX = radial([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.5)'], [1, 'rgba(255,255,255,0)']]);
const kind = (head: string, emissive: string, pool: string, glow: string, size: number) => {
  const off = C('#E6EAF1'), on = C(head);
  const headM = new THREE.MeshStandardMaterial({ color: off, emissive, emissiveIntensity: 0, roughness: 0.7, metalness: 0 });
  const poolM = new THREE.MeshBasicMaterial({ color: pool, map: POOL_TEX, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const glowM = new THREE.PointsMaterial({ color: glow, map: GLOW_TEX, size, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  poolM.visible = glowM.visible = false;
  return { headM, poolM, glowM, set(k: number, pool: number) { headM.emissiveIntensity = k * 2.6; headM.color.lerpColors(off, on, k); poolM.opacity = k * pool; glowM.opacity = k * 0.95; poolM.visible = glowM.visible = k > 0.01; } };
};
const WARM = kind('#FFE7B8', '#FFC977', '#FFC68A', '#FFD9A3', 7);
const LED = kind('#F4F8FF', '#E4EEFF', '#D6E4FF', '#EAF2FF', 3.2);

/** Fondo, niebla y luces de la escena, mezclados entre día y noche. Reemplaza a las luces fijas de antes. */
export function DayNight({ night, hemiDay, front, sun }: { night: boolean; hemiDay: number; front: boolean; sun: RefObject<THREE.DirectionalLight> }) {
  const { scene, invalidate } = useThree();
  const hemi = useRef<THREE.HemisphereLight>(null), amb = useRef<THREE.AmbientLight>(null), back = useRef<THREE.DirectionalLight>(null), fr = useRef<THREE.DirectionalLight>(null);
  const bg = useMemo(() => DAYC.bg.clone(), []);
  const k = useRef<number | null>(null); const last = useRef(-1); const goal = night ? 1 : 0;
  useLayoutEffect(() => { scene.background = bg; return () => { if (scene.background === bg) scene.background = null; }; }, [scene, bg]);
  useEffect(() => { last.current = -1; invalidate(); }, [goal, hemiDay, front, invalidate]);
  useFrame((_, dt) => {
    let v = k.current ?? goal; // la primera vez, sin transición
    if (Math.abs(goal - v) > 1e-3) { v += (goal - v) * (1 - Math.exp(-Math.min(dt, 1 / 30) * 3)); if (Math.abs(goal - v) < 4e-3) v = goal; invalidate(); }
    k.current = v; if (v === last.current) return; last.current = v; nightK.v = v; nightMix.v = v;
    bg.lerpColors(DAYC.bg, NIGHTC.bg, v); if (scene.fog) scene.fog.color.copy(bg);
    scene.environmentIntensity = envIntensity();
    if (hemi.current) { hemi.current.intensity = lerp(hemiDay, I_NIGHT.hemi, v); hemi.current.color.lerpColors(DAYC.sky, NIGHTC.sky, v); hemi.current.groundColor.lerpColors(DAYC.ground, NIGHTC.ground, v); }
    if (amb.current) { amb.current.intensity = lerp(I_DAY.amb, I_NIGHT.amb, v); amb.current.color.lerpColors(DAYC.amb, NIGHTC.amb, v); }
    if (sun.current) { sun.current.intensity = lerp(I_DAY.sun, I_NIGHT.sun, v); sun.current.color.lerpColors(DAYC.sun, NIGHTC.sun, v); }
    if (back.current) { back.current.intensity = lerp(I_DAY.back, I_NIGHT.back, v); back.current.color.lerpColors(DAYC.back, NIGHTC.back, v); }
    if (fr.current) { fr.current.intensity = lerp(I_DAY.front, I_NIGHT.front, v); fr.current.color.lerpColors(DAYC.front, NIGHTC.front, v); }
    // las luminarias se encienden en la segunda mitad de la transición (al oscurecer)
    const on = THREE.MathUtils.smoothstep(v, 0.35, 0.95);
    WARM.set(on, 0.62); LED.set(on, 0.42); setHeadK(on);
    setEmissiveScale(1 + 1.5 * v);
  });
  return <>
    <hemisphereLight ref={hemi} args={[DAY.sky, DAY.ground, hemiDay]} />
    <ambientLight ref={amb} intensity={I_DAY.amb} color={DAY.amb} />
    <directionalLight ref={back} position={[-80, 60, -50]} intensity={I_DAY.back} color={DAY.back} />
    {/* sin mapa de entorno, las fachadas quedan grises: relleno desde el lado de la cámara, sin sombra */}
    {front && <directionalLight ref={fr} position={[100, 60, 108]} intensity={I_DAY.front} color={DAY.front} />}
  </>;
}

/* ───────── Luminarias ───────── */
const POLE_H = 9.6, ARM = 2.6, LED_STEP = 12;
/** Farol: base en (x, z), brazo hacia (dx, dz) (unitario, sobre un eje). */
interface Post { x: number; z: number; dx: number; dz: number }
/** LED de pared: centro sobre la pared, altura y orientación (hacia afuera). */
interface Led { x: number; z: number; y: number; rot: number }
interface Pool { x: number; z: number; r: number; /** altura del piso (sin dato: el de la calle) */ y?: number }
const inBox = (b: SiteBox, x: number, z: number, m = 0) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m;

/** Hacia dónde apunta el brazo de un farol puesto a mano: al eje de la calle más cercana (principal o transversal). */
export function lampArm(plan: SitePlan, x: number, z: number) {
  let best = { d: Math.abs(z - ROAD_Z) + (x < plan.road.from || x > plan.road.to ? 1e3 : 0), dx: 0, dz: z > ROAD_Z ? -1 : 1 };
  for (const c of plan.cross) { const inside = z >= ROAD_Z - c.up && z <= ROAD_Z + c.down; const d = Math.abs(x - c.x) + (inside ? 0 : 1e3);
    if (d < best.d) best = { d, dx: x > c.x ? -1 : 1, dz: 0 }; }
  return { dx: best.dx, dz: best.dz };
}

/** Dónde van las luminarias según el plano (se recalcula si cambia el plano). Si el plano trae faroles puestos a mano
 *  (plan.lamps), los faroles de calle son esos; los LED de los depósitos siguen siendo automáticos. */
export function lampLayout(plan: SitePlan, geo: Record<string, SiteGeo>, warehouses: Warehouse[]) {
  const MP = mainProf(plan); const hw = MP.hw; const pave = roundPave(MP);
  const props = (plan.props ?? []).map(propBox); const sites = warehouses.flatMap(W => (geo[W.id] ? siteBoxes(W, geo[W.id]) : []));
  const free = (x: number, z: number) => !props.some(b => inBox(b, x, z, 1.2)) && !sites.some(b => inBox(b, x, z));
  const posts: Post[] = [], warmPools: Pool[] = [], leds: Led[] = [], ledPools: Pool[] = [];
  const near = (x: number, z: number) => posts.some(p => Math.hypot(p.x - x, p.z - z) < 6);
  // un farol del otro lado de una muralla (pasando el portón) no alumbra la calle: no va
  const walls = (plan.props ?? []).filter(p => p.kind === 'muralla').map(propBox);
  const behindWall = (x: number, z: number, ax: number, az: number) => walls.some(b => Array.from({ length: 13 }, (_, i) => i / 12).some(t => inBox(b, x + (ax - x) * t, z + (az - z) * t, 0.3)));
  /** reach: distancia hasta el eje de su calle, en la dirección del brazo */
  const post = (x: number, z: number, dx: number, dz: number, reach: number) => {
    if (!free(x, z) || near(x, z) || behindWall(x, z, x + dx * reach, z + dz * reach)) return;
    posts.push({ x, z, dx, dz }); warmPools.push({ x: x + dx * (ARM + 0.6), z: z + dz * (ARM + 0.6), r: 8 });
  };
  const off = hw + WALK * 0.72, xoff = CROSS.hw + WALK * 0.72; // sobre la vereda, del lado de afuera
  // donde termina la calle principal: uno por vereda
  for (const s of [-1, 1] as const) for (const x of [plan.road.from + 4, plan.road.to - 4]) post(x, ROAD_Z + s * off, 0, -s, off);
  // cada cruce: un farol por esquina; en una rotonda, a la salida de cada lado. Y uno donde termina la transversal.
  for (const c of plan.cross) {
    for (const s of [-1, 1] as const) {
      const len = s < 0 ? c.up : c.down; const arm = len > 12;
      if (c.round) { for (const e of [-1, 1]) post(c.x + e * (pave + 3), ROAD_Z + s * off, 0, -s, off); }
      else if (arm) for (const e of [-1, 1]) post(c.x + e * (xoff + 1.5), ROAD_Z + s * (off + 1.5), 0, -s, off + 1.5);
      // fin de la transversal: solo si no termina en un depósito (ese patio ya tiene sus LED)
      if (arm && !Object.values(geo).some(g => g.street === c.id)) post(c.x + xoff, ROAD_Z + s * (len - 4), -1, 0, xoff);
    }
  }
  // faroles puestos a mano: reemplazan a los automáticos
  if (plan.lamps) { posts.length = 0; warmPools.length = 0;
    for (const l of plan.lamps) { const a = lampArm(plan, l.x, l.z); posts.push({ x: l.x, z: l.z, ...a }); warmPools.push({ x: l.x + a.dx * (ARM + 0.6), z: l.z + a.dz * (ARM + 0.6), r: 8 }); } }
  /** LED a lo largo de un frente (x0..x1 en z, mirando a +z, en coordenadas locales de g), cada ~12 m; pool = radio del
   *  charco de luz sobre el piso a la altura gy (0 = sin charco). */
  const front = (g: SiteGeo, x0: number, x1: number, z: number, y: number, pool: number, gy = 0) => {
    const len = x1 - x0; if (len < 4) return; const n = Math.max(1, Math.round((len - 6) / LED_STEP) + 1);
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? (x0 + x1) / 2 : x0 + 3 + ((len - 6) * i) / (n - 1);
      const w = toWorld(g, { x, z: z + 0.42, h: 0 }); leds.push({ x: w.x, z: w.z, y, rot: g.rot });
      if (pool > 0) { const q = toWorld(g, { x, z: z + pool * 0.7, h: 0 }); ledPools.push({ x: q.x, z: q.z, r: pool, y: gy + 0.2 }); }
    }
  };
  // depósitos: solo el frente de muelles (pedido del usuario: la luz va adelante, no en los costados ni en el fondo)
  for (const W of warehouses) {
    const g = geo[W.id]; if (!g) continue; const b = W.layout.building;
    front(g, -b.w / 2, b.w / 2, b.d / 2, floorLift(W.layout) + b.h - 1.1, 7.5);
  }
  // almacén de fábrica: el frente de cada galpón. Fábrica 1: sobre los muelles (luz al patio); fábrica 2: sobre el portón,
  // con la luz en el descanso de la rampa, y en el frente de la ampliación (sin charco: abajo está la calle)
  for (const p of plan.props ?? []) {
    if (p.kind !== 'fabrica') continue; const g = { x: p.x, z: p.z, rot: propRot(p, plan) } as SiteGeo;
    const L = factoryLayout(p.w, p.d, propLevel(p));
    L.halls.forEach((hl, k) => { const hx = (hl.x0 + hl.x1) / 2, gy = L.yOf(hx);
      if (L.two && k === 1) { front(g, hl.x0, L.ax0, L.fz, gy + L.h - 1.1, 5, gy); front(g, L.ax0, hl.x1, L.az1, gy + L.h - 1.1, 0); }
      else front(g, hl.x0, hl.x1, L.fz, gy + L.HL + L.h - 1.1, 7.5, gy);
    });
  }
  return { posts, warmPools, leds, ledPools };
}

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const noRay = () => null;
const pointsGeo = (a: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); return g; };
function setPools(m: THREE.InstancedMesh, list: Pool[], y: number) {
  list.forEach((p, j) => m.setMatrixAt(j, m4.compose(pos.set(p.x, p.y ?? y, p.z), FLAT, scl.set(p.r * 2, p.r * 2, 1))));
  m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere();
}

/** Faroles de calle y LED de pared. Los postes son piezas fijas (se fusionan); cabezales, halos y charcos de luz son
 *  instancias con materiales compartidos que ajusta DayNight. */
export function StreetLamps({ plan, geo, warehouses }: { plan: SitePlan; geo: Record<string, SiteGeo>; warehouses: Warehouse[] }) {
  const L = useMemo(() => lampLayout(plan, geo, warehouses), [plan, geo, warehouses]);
  const heads = useRef<THREE.InstancedMesh>(null), panels = useRef<THREE.InstancedMesh>(null), wp = useRef<THREE.InstancedMesh>(null), lp = useRef<THREE.InstancedMesh>(null);
  const glow = useMemo(() => ({
    warm: pointsGeo(L.posts.flatMap(p => [p.x + p.dx * ARM, POLE_H - 0.55, p.z + p.dz * ARM])),
    led: pointsGeo(L.leds.flatMap(l => [l.x + Math.sin(l.rot) * 0.4, l.y - 0.25, l.z + Math.cos(l.rot) * 0.4])),
  }), [L]);
  useEffect(() => () => { glow.warm.dispose(); glow.led.dispose(); }, [glow]);
  useLayoutEffect(() => {
    const h = heads.current, pn = panels.current;
    if (h) { L.posts.forEach((p, i) => { q.setFromAxisAngle(UP, Math.atan2(p.dx, p.dz)); h.setMatrixAt(i, m4.compose(pos.set(p.x + p.dx * ARM, POLE_H - 0.15, p.z + p.dz * ARM), q, scl.set(0.95, 0.34, 1.9))); }); h.instanceMatrix.needsUpdate = true; h.computeBoundingSphere(); }
    if (pn) { L.leds.forEach((l, i) => { q.setFromAxisAngle(UP, l.rot); pn.setMatrixAt(i, m4.compose(pos.set(l.x, l.y, l.z), q, scl.set(1.5, 0.22, 0.3))); }); pn.instanceMatrix.needsUpdate = true; pn.computeBoundingSphere(); }
    if (wp.current) setPools(wp.current, L.warmPools, 0.21);
    if (lp.current) setPools(lp.current, L.ledPools, 0.2);
  }, [L]);
  return <>
    <Batch>
      {L.posts.map((p, i) => { const tx = p.x + (p.dx * ARM) / 2, tz = p.z + (p.dz * ARM) / 2;
        return <group key={i}>
          <Cyl p={[p.x, 0.4, p.z]} r={0.36} h={0.6} color="#C9D1DD" seg={12} />
          <Cyl p={[p.x, POLE_H / 2, p.z]} r={0.15} h={POLE_H} color="#8C97A8" seg={10} />
          <Box p={[tx, POLE_H + 0.02, tz]} s={[p.dx ? ARM + 0.3 : 0.24, 0.24, p.dz ? ARM + 0.3 : 0.24]} color="#8C97A8" />
        </group>; })}
    </Batch>
    <group userData={{ noMerge: true }}>
      {L.posts.length > 0 && <>
        <instancedMesh key={'h' + L.posts.length} ref={heads} args={[UNIT_BOX, WARM.headM, L.posts.length]} raycast={noRay} />
        <instancedMesh key={'wp' + L.warmPools.length} ref={wp} args={[UNIT_PLANE, WARM.poolM, L.warmPools.length]} renderOrder={3} raycast={noRay} />
        <points geometry={glow.warm} material={WARM.glowM} renderOrder={4} raycast={noRay} />
      </>}
      {L.leds.length > 0 && <>
        <instancedMesh key={'l' + L.leds.length} ref={panels} args={[UNIT_BOX, LED.headM, L.leds.length]} raycast={noRay} />
        <instancedMesh key={'lp' + L.ledPools.length} ref={lp} args={[UNIT_PLANE, LED.poolM, L.ledPools.length]} renderOrder={3} raycast={noRay} />
        <points geometry={glow.led} material={LED.glowM} renderOrder={4} raycast={noRay} />
      </>}
    </group>
  </>;
}
