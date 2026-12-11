/* Showroom de Central (pedido del usuario, 9 dic 2026): local de atención al público pegado al costado del depósito,
 * de punta a punta (desde la línea del frente hasta el fondo del galpón), unido a él para que se lean como un solo
 * edificio. Minimalista y cerrado (pedido del usuario): un solo volumen con el mismo muro azul del galpón, frente blanco
 * con la faja y el cartel "ALAS | SHOWROOM", y una sola entrada de dos hojas de vidrio corredizas que se abren solas.
 * Sin vidrieras, sin interior a la vista y sin personas. Todo en coordenadas del predio (su calle en +z); lo fijo se fusiona. */
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { Warehouse } from '../domain/types';
import { Batch, UNIT_PLANE, stdMat } from './batch';
import { Box, Round } from './models';
import { blueWallTex, showroomSignTex, whiteWallTex } from './textures';
import { yardD } from './yard';
import { floorLift } from './layout';
import { simNow } from './sim';
import { isToy, TOY_R, TP } from './toyTheme';

/** w ancho, gap = lo que sale la base de hormigón del galpón (el showroom se apoya contra ella), door = ancho de la entrada. */
export const SHOW = { w: 15, fd: 18, gap: 0.6, door: 4.4 } as const;
/** Alto: el mismo que el alero del galpón (base + muros), para que galpón y showroom se lean como un solo edificio. */
export const showroomH = (W: Warehouse) => floorLift(W.layout) + W.layout.building.h;
/** Ubicación del showroom en el predio: centro x, frente (z del vidrio), fondo, profundidad y centro z. */
export function showroomBox(W: Warehouse, side: 1 | -1) {
  const b = W.layout.building; const cx = side * (b.w / 2 + SHOW.gap + SHOW.w / 2); const front = b.d / 2 + 4, back = -b.d / 2;
  return { cx, front, back, d: front - back, cz: (front + back) / 2 };
}

const GLASS = stdMat({ color: '#CFE2F7', rough: 0.15, opacity: 0.45 });
const MUL = '#3B4656', BRAND = '#0D5B83';
/** Ciclo de la puerta automática (s): cerrada, se abre, queda abierta, se cierra. */
const CYCLE = 9;
const openAt = (t: number) => { const u = t % CYCLE; const e = (x: number) => x * x * (3 - 2 * x); return u < 4 ? 0 : u < 5 ? e(u - 4) : u < 7 ? 1 : u < 8 ? 1 - e(u - 7) : 0; };

export function Showroom({ W, side, lo }: { W: Warehouse; side: 1 | -1; lo: boolean }) {
  const b = W.layout.building; const yf = b.d / 2 + yardD(W); const { cx, front, back } = showroomBox(W, side);
  const { w, door } = SHOW; const out = side; const h = showroomH(W) - 0.3; const Y0 = 0.3;
  const d = front - back, cz = (front + back) / 2, fw = 0.5; // fw: el frente blanco sale un poco (marco de la fachada)
  const dh = 3.0; // alto de las hojas
  const L = useRef<THREE.Group>(null), R = useRef<THREE.Group>(null);
  useFrame(() => { const o = lo ? 0 : openAt(simNow()) * (door / 2 - 0.1); if (L.current) L.current.position.x = -o; if (R.current) R.current.position.x = o; });
  return <group>
    <Batch>
      {/* zócalo continuo y camino peatonal hasta el frente del predio */}
      <Round p={[cx, 0.15, cz]} s={[w + 1.0, 0.3, d + 1.0]} rad={0.12} color="#E9EDF2" cast={false} />
      <Plane2 p={[cx, 0.05, (front + yf) / 2]} s={[4, yf - front]} color="#EEF1F5" />
      {/* volumen único, cerrado: mismo muro azul que el galpón, remate blanco arriba y abajo */}
      <Box p={[cx, Y0 + h / 2, cz - fw / 2]} s={[w, h, d - fw]} {...(isToy(W) ? { color: TP.blue, rough: TOY_R } : { map: blueWallTex(Math.max(1, Math.round(d / 5))), rough: 0.45, metal: 0.2 })} />
      <Box p={[cx + out * (w / 2 + 0.06), Y0 + h - 0.35, cz]} s={[0.12, 0.7, d]} color="#FFFFFF" cast={false} />
      {!lo && <Box p={[cx + out * (w / 2 + 0.06), Y0 + 0.45, cz]} s={[0.12, 0.9, d]} color="#FFFFFF" cast={false} />}
      <Box p={[cx, Y0 + h + 0.1, cz]} s={[w + 0.4, 0.2, d + 0.2]} color="#DDE3EA" />
      <Round p={[cx + out * (w / 2 + 0.1), Y0 + h + 0.45, cz]} s={[0.35, 0.7, d + 0.2]} rad={0.08} color="#F7F9FC" />
      <Round p={[cx, Y0 + h + 0.45, back - 0.05]} s={[w + 0.4, 0.7, 0.35]} rad={0.08} color="#F7F9FC" />
      {/* frente: placa blanca lisa con la faja azul de marca (lleva el cartel) */}
      <Box p={[cx, Y0 + h / 2, front - fw / 2]} s={[w + 0.3, h, fw]} {...(isToy(W) ? { color: TP.white, rough: TOY_R } : { map: whiteWallTex(Math.max(2, Math.round(w / 3))), rough: 0.5 })} />
      <Round p={[cx, Y0 + h + 0.75, front + 0.12]} s={[w + 0.8, 1.5, 0.45]} rad={0.08} color={BRAND} />
      {/* entrada: vano con marco oscuro, alero liso y las dos hojas corredizas */}
      <Box p={[cx, Y0 + dh / 2, front + 0.01]} s={[door, dh, 0.02]} color="#27303D" cast={false} />
      <Box p={[cx, Y0 + dh + 0.12, front + 0.06]} s={[door + 0.5, 0.24, 0.14]} color={MUL} cast={false} />
      {[-1, 1].map(k => <Box key={'jb' + k} p={[cx + k * (door / 2 + 0.12), Y0 + dh / 2, front + 0.06]} s={[0.24, dh, 0.14]} color={MUL} cast={false} />)}
      <Round p={[cx, Y0 + dh + 0.6, front + 1.0]} s={[door + 2.4, 0.18, 2.0]} rad={0.06} color="#F7F9FC" />
    </Batch>
    {/* hojas de vidrio (fuera del lote: se mueven) */}
    {([[-1, L], [1, R]] as const).map(([k, r]) => <group key={'dl' + k} ref={r} position={[0, 0, 0]}>
      <mesh geometry={UNIT_PLANE} material={GLASS} position={[cx + (k * door) / 4, Y0 + dh / 2, front + 0.1]} scale={[door / 2 - 0.04, dh - 0.04, 1]} userData={{ noMerge: true }} />
      <Box p={[cx + k * 0.04, Y0 + dh / 2, front + 0.12]} s={[0.07, dh, 0.06]} color={MUL} cast={false} />
      <Box p={[cx + k * (door / 2 - 0.04), Y0 + dh / 2, front + 0.12]} s={[0.07, dh, 0.06]} color={MUL} cast={false} />
    </group>)}
    {/* cartel ALAS | SHOWROOM sobre la faja */}
    <mesh geometry={UNIT_PLANE} material={stdMat({ map: showroomSignTex(), rough: 0.5 })} position={[cx, Y0 + h + 0.75, front + 0.36]} scale={[11, 1.15, 1]} userData={{ noMerge: true }} />
  </group>;
}
/** Plano horizontal simple (camino, piso interior), sin sombra propia. */
function Plane2({ p, s, color }: { p: [number, number, number]; s: [number, number]; color: string }) {
  return <mesh geometry={UNIT_PLANE} material={stdMat({ color })} position={p} rotation={[-Math.PI / 2, 0, 0]} scale={[s[0], s[1], 1]} receiveShadow />;
}
