/* Showroom de Central (pedido del usuario, 9 dic 2026): local de atención al público pegado al costado del depósito,
 * con frente vidriado, cartel con el logo ALAS, alero y puerta automática corrediza que se abre cuando se acerca
 * alguien. Un camino peatonal lo une con el frente del predio y unas pocas personas entran y salen caminando.
 * Las personas son ILUSTRATIVAS (animación), no datos de visitas.
 * Todo en coordenadas del predio (su calle en +z). Lo fijo se fusiona; puerta y personas se mueven por su cuenta. */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Warehouse } from '../domain/types';
import { Batch, UNIT_PLANE, stdMat } from './batch';
import { Box, Cyl, Round } from './models';
import { showroomSignTex } from './textures';
import { yardD } from './yard';

export const SHOW = { w: 15, d: 16, h: 6.2, gap: 2.5, door: 4.2 } as const;
/** Ubicación del showroom en el predio: centro x, frente (z del vidrio) y centro z. */
export function showroomBox(W: Warehouse, side: 1 | -1) {
  const b = W.layout.building; const cx = side * (b.w / 2 + SHOW.gap + SHOW.w / 2); const front = b.d / 2 + 4;
  return { cx, front, cz: front - SHOW.d / 2 };
}

const GLASS = stdMat({ color: '#CFE2F7', rough: 0.2, opacity: 0.3 });
const SKIN = ['#F1C9A5', '#C68B5E', '#E0AC80', '#8D5A3B'], SHIRT = ['#2F62D6', '#F59E0B', '#16A3A0', '#E2E8F0', '#EF4444'], PANTS = ['#334155', '#1E293B', '#475569'];
const WALK = 1.25 * 1.4; // m/s a escala de maqueta (las personas van un poco agrandadas, como los vehículos)
const PERSON_K = 1.35;

/** Una persona estilizada (cuerpo redondeado, cabeza, piernas que se balancean). */
function Person({ i, pr }: { i: number; pr: React.MutableRefObject<THREE.Group | null> }) {
  const legL = useRef<THREE.Group>(null), legR = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = pr.current; if (!g || !g.visible) return; const a = Math.sin(clock.elapsedTime * 7 + i) * 0.5;
    if (legL.current) legL.current.rotation.x = a; if (legR.current) legR.current.rotation.x = -a;
  });
  const shirt = SHIRT[i % SHIRT.length], pants = PANTS[i % PANTS.length], skin = SKIN[i % SKIN.length];
  return <group ref={pr} scale={PERSON_K}>
    {[[-0.13, legL], [0.13, legR]].map(([x, r]) => <group key={x as number} ref={r as React.RefObject<THREE.Group>} position={[x as number, 0.82, 0]}>
      <Box p={[0, -0.41, 0]} s={[0.17, 0.82, 0.2]} color={pants} cast={false} />
    </group>)}
    <Round p={[0, 1.18, 0]} s={[0.5, 0.72, 0.3]} rad={0.12} color={shirt} />
    <Cyl p={[0, 1.66, 0]} r={0.15} h={0.2} color={skin} seg={10} cast={false} />
    <mesh position={[0, 1.83, 0]} scale={0.19} geometry={HEAD} material={stdMat({ color: skin })} castShadow />
  </group>;
}
const HEAD = new THREE.SphereGeometry(1, 14, 10);

/** Recorrido: de la vereda del frente del predio a la puerta y adentro (o al revés). Desfasados para que haya movimiento. */
function useWalkers(n: number, from: THREE.Vector3, door: THREE.Vector3) {
  const refs = useMemo(() => Array.from({ length: n }, () => ({ current: null as THREE.Group | null })), [n]);
  const len = from.distanceTo(door) + 3.5; const period = len / WALK + 6; // 6 s adentro antes de volver a aparecer
  return { refs, len, period };
}

export function Showroom({ W, side, lo }: { W: Warehouse; side: 1 | -1; lo: boolean }) {
  const b = W.layout.building; const yf = b.d / 2 + yardD(W); const { cx, front, cz } = showroomBox(W, side);
  const { w, d, h, door } = SHOW;
  const doorL = useRef<THREE.Group>(null), doorR = useRef<THREE.Group>(null); const open = useRef(0);
  const from = useMemo(() => new THREE.Vector3(cx, 0, yf - 1.2), [cx, yf]); const doorP = useMemo(() => new THREE.Vector3(cx, 0, front), [cx, front]);
  const N = lo ? 0 : 4; const { refs, len, period } = useWalkers(N, from, doorP);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime; let near = 99;
    refs.forEach((r, i) => {
      const g = r.current; if (!g) return;
      const u = ((t + (i * period) / N) % period) * WALK; const enter = i % 2 === 0; // los pares entran, los impares salen
      if (u > len) { g.visible = false; return; }
      const s = enter ? u : len - u; // distancia recorrida desde la vereda
      const lane = (enter ? -0.8 : 0.8); const z = from.z - s;
      g.visible = z > front - 3.4; g.position.set(cx + lane, 0, z); g.rotation.y = enter ? Math.PI : 0;
      near = Math.min(near, Math.abs(z - front));
    });
    const goal = near < 4.2 ? 1 : 0; open.current += (goal - open.current) * (1 - Math.exp(-Math.min(dt, 0.05) * 6));
    const o = open.current * (door / 2 - 0.15);
    if (doorL.current) doorL.current.position.x = -door / 4 - o; if (doorR.current) doorR.current.position.x = door / 4 + o;
  });
  const glassW = (w - door) / 2;
  return <group>
    <Batch>
      {/* zócalo, losa de piso y camino peatonal hasta el frente del predio */}
      <Round p={[cx, 0.15, cz]} s={[w + 1.2, 0.3, d + 1.2]} rad={0.12} color="#E9EDF2" cast={false} />
      <Plane2 p={[cx, 0.05, (front + yf) / 2]} s={[3.6, yf - front]} color="#EEF1F5" />
      {[-1, 1].map(k => <Box key={'wb' + k} p={[cx + k * 1.85, 0.07, (front + yf) / 2]} s={[0.14, 0.06, yf - front]} color="#CBD3DE" cast={false} />)}
      {/* muros: fondo y costados blancos; techo plano con faja azul de marca */}
      <Box p={[cx, h / 2 + 0.3, cz - d / 2 + 0.15]} s={[w, h, 0.3]} color="#F5F7FA" />
      {[-1, 1].map(k => <Box key={'sw' + k} p={[cx + k * (w / 2 - 0.15), h / 2 + 0.3, cz]} s={[0.3, h, d]} color="#F5F7FA" />)}
      {/* techo: losa gris claro con pretil blanco (no un bloque blanco macizo) */}
      <Box p={[cx, h + 0.35, cz]} s={[w + 0.6, 0.3, d + 0.6]} color="#DDE3EA" />
      {[-1, 1].map(k => <Round key={'px' + k} p={[cx + k * (w / 2 + 0.2), h + 0.75, cz]} s={[0.4, 0.8, d + 0.8]} rad={0.1} color="#F7F9FC" />)}
      <Round p={[cx, h + 0.75, cz - d / 2 - 0.2]} s={[w + 0.8, 0.8, 0.4]} rad={0.1} color="#F7F9FC" />
      {/* faja de marca azul en el frente (lleva el cartel ALAS) */}
      <Round p={[cx, h + 0.45, front + 0.3]} s={[w + 0.8, 1.5, 0.5]} rad={0.1} color="#1F4FA8" />
      {/* frente vidriado con parantes, y alero sobre la entrada */}
      {[-1, 1].map(k => <mesh key={'gl' + k} geometry={UNIT_PLANE} material={GLASS} position={[cx + k * (door / 2 + glassW / 2), h / 2 + 0.3, front]} scale={[glassW, h - 0.6, 1]} />)}
      {[-w / 2 + 0.1, -door / 2 - 0.08, door / 2 + 0.08, w / 2 - 0.1, -w / 4 - door / 4, w / 4 + door / 4].map(x => <Box key={'mu' + x} p={[cx + x, h / 2 + 0.3, front + 0.02]} s={[0.16, h - 0.4, 0.16]} color="#E2E8F0" cast={false} />)}
      <Box p={[cx, 3.35, front]} s={[door + 0.3, 0.22, 0.2]} color="#E2E8F0" cast={false} />
      <Round p={[cx, 3.6, front + 1.2]} s={[door + 2.4, 0.22, 2.4]} rad={0.08} color="#F7F9FC" />
      {/* adentro, visto a través del vidrio: exhibidores y mostrador */}
      {[-1, 1].map(k => <Round key={'ex' + k} p={[cx + k * 4.6, 1.1, cz + 1]} s={[2.6, 2.2, 0.9]} rad={0.1} color="#2F62D6" />)}
      <Round p={[cx, 0.85, cz - d / 2 + 2.4]} s={[4.4, 1.1, 1.1]} rad={0.12} color="#E2E8F0" />
    </Batch>
    {/* cartel con el logo ALAS sobre la faja */}
    <mesh geometry={UNIT_PLANE} material={stdMat({ map: showroomSignTex(), rough: 0.5 })} position={[cx, h + 0.45, front + 0.57]} scale={[8.8, 1.1, 1]} userData={{ noMerge: true }} />
    {/* puerta automática corrediza (dos hojas de vidrio) */}
    <group position={[cx, 0, front + 0.05]} userData={{ noMerge: true }}>
      {[doorL, doorR].map((r, k) => <group key={k} ref={r} position={[(k ? 1 : -1) * door / 4, 0, 0]}>
        <mesh geometry={UNIT_PLANE} material={GLASS} position={[0, 1.65, 0]} scale={[door / 2 - 0.05, 3.0, 1]} />
        <Box p={[(k ? -1 : 1) * (door / 4 - 0.1), 1.65, 0.04]} s={[0.08, 3.0, 0.08]} color="#CBD5E1" cast={false} />
      </group>)}
    </group>
    {refs.map((r, i) => <Person key={i} i={i} pr={r} />)}
  </group>;
}
/** Plano horizontal simple (para el camino), sin sombra propia. */
function Plane2({ p, s, color }: { p: [number, number, number]; s: [number, number]; color: string }) {
  return <mesh geometry={UNIT_PLANE} material={stdMat({ color })} position={p} rotation={[-Math.PI / 2, 0, 0]} scale={[s[0], s[1], 1]} receiveShadow />;
}
