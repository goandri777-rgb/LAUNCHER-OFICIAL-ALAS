/* Arquitectura de los depósitos. Desde el 5 dic 2026, dirección de arte "maqueta" (WareTrack): techo y muros de
 * chapa azul con nervios suaves, fachada de muelles blanca, remates blancos, techo limpio (sin lucernarios ni equipos).
 * De las fotos reales del usuario (4 dic 2026) se conservan: techo a dos aguas, marquesina sobre los muelles,
 * tanque de agua con la marca ALAS en la esquina de Central y la ausencia de edificio corporativo.
 * `layout.style` (moderno / clásico) queda en los datos por compatibilidad, pero ya no cambia el aspecto:
 * los dos depósitos comparten un mismo lenguaje visual.
 * Las medidas siguen siendo de escena: no son las reales del edificio. */
import * as THREE from 'three';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Warehouse } from '../domain/types';
import { stdMat } from './batch';
import { Box, Cyl, Round } from './models';
import { metalRoofTex, towerColumnTex, towerTankTex } from './textures';
import { TOY_R, TP } from './toyTheme';

export type BStyle = 'moderno' | 'clasico';
export const styleOf = (W: Warehouse): BStyle => W.layout.style ?? (W.id === 'LSB' ? 'clasico' : 'moderno');

/** Nervaduras verticales EN RELIEVE sobre un muro (estilo juguete). c: punto del eje del muro sobre su cara de afuera;
 *  dir: dirección del muro; out: normal hacia afuera; skip: posiciones (a lo largo del muro) que se saltean (puertas).
 *  Son cajas simples (12 triángulos): las redondeadas costaban 588 cada una y de lejos no se distinguen. */
export function Ribs({ c, len, dir, out, y0, y1, skip = [], step = 2.6 }: { c: [number, number]; len: number; dir: 'x' | 'z'; out: [number, number]; y0: number; y1: number; skip?: number[]; step?: number }) {
  const RW = 0.42, RD = 0.26, n = Math.floor((len - 2.4) / step); if (n < 1 || y1 - y0 < 0.5) return null;
  const s0 = -((n - 1) * step) / 2;
  return <>{Array.from({ length: n }, (_, k) => s0 + k * step).filter(u => skip.every(v => Math.abs(u - v) > 1.3)).map(u => {
    const x = c[0] + (dir === 'x' ? u : 0) + (out[0] * RD) / 2, z = c[1] + (dir === 'z' ? u : 0) + (out[1] * RD) / 2;
    return <Box key={u} p={[x, (y0 + y1) / 2, z]} s={dir === 'x' ? [RW, y1 - y0, RD] : [RD, y1 - y0, RW]} color={TP.rib} rough={TOY_R} cast={false} />;
  })}</>;
}

/** Pendiente del techo (~6°, típica de un galpón de chapa). */
export const PITCH = 0.1;
export const roofRise = (d: number) => Math.tan(PITCH) * (d / 2 + 0.7);

/** Techo a dos aguas con cumbrera a lo largo del galpón, canaletas y hastiales.
 *  toy (estilo juguete): chapa lisa de color plano y un escalón corrido en la cumbrera (lucernario), sin líneas finas. */
export function GableRoof({ w, d, h, toy = false }: { w: number; d: number; h: number; style?: BStyle; toy?: boolean }) {
  const half = d / 2 + 0.7; const L = half / Math.cos(PITCH); const rise = Math.tan(PITCH) * half;
  const tex = useMemo(() => { const t = metalRoofTex(1).clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.round((w + 1.2) / 4.4), 1); return t; }, [w]);
  useEffect(() => () => tex.dispose(), [tex]);
  // hastiales (triángulos de pared bajo el techo, en los extremos)
  const gable = useMemo(() => {
    const s = new THREE.Shape(); s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, Math.tan(PITCH) * d / 2); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.4, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(-0.2, 0, 0); return g;
  }, [d]);
  useEffect(() => () => gable.dispose(), [gable]);
  const wallMat = stdMat(toy ? { color: TP.blue, rough: TOY_R } : { color: '#5282EE' }); // hastiales en el azul de los muros
  const sheet = toy ? { color: TP.roof, rough: TOY_R } : { map: tex };
  const sw = d * 0.3, sy = rise - Math.tan(PITCH) * sw / 2; // escalón: ancho y altura del techo en su borde
  return (
    <group position={[0, h, 0]}>
      {[-1, 1].map(sd => (
        <group key={sd} position={[0, rise / 2 + 0.15, sd * half / 2]} rotation={[sd * PITCH, 0, 0]}>
          <Box p={[0, 0, 0]} s={[w + 1.2, 0.45, L]} {...sheet} />
          {/* remates gruesos y redondeados (estilo maqueta): canaleta y bordes de los hastiales */}
          <Round rad={0.3} p={[0, 0, sd * (L / 2 - 0.15)]} s={[w + 1.7, 0.75, 0.6]} color="#F4F7FB" />
          {[-1, 1].map(sx => <Round rad={0.3} key={sx} p={[sx * (w / 2 + 0.6), 0.05, 0]} s={[0.55, 0.7, L + 0.2]} color="#F4F7FB" />)}
        </group>
      ))}
      {toy ? <>
        <Round rad={0.35} p={[0, (sy + rise + 1.5) / 2, 0]} s={[w + 0.4, rise + 1.5 - sy + 0.3, sw]} color={TP.roofStep} rough={TOY_R} />
        {/* bordes blancos finos del escalón (el techo del escalón queda azul) */}
        {[-1, 1].map(sz => <Round key={sz} rad={0.2} p={[0, rise + 1.62, sz * sw / 2]} s={[w + 0.9, 0.4, 0.5]} color={TP.white} rough={TOY_R} />)}
      </> : <Round rad={0.3} p={[0, rise + 0.42, 0]} s={[w + 1.6, 0.5, 1.3]} color="#F4F7FB" />}
      {[-1, 1].map(sx => <mesh key={sx} geometry={gable} material={wallMat} position={[sx * w / 2, 0, 0]} castShadow receiveShadow />)}
    </group>
  );
}

/** Marquesina corrida sobre los muelles (en las fotos cubre el frente de carga). Poco profunda y alta para no
 *  tapar los portones desde la cámara. */
export function DockCanopy({ w, d, h, toy = false }: { w: number; d: number; h: number; style?: BStyle; toy?: boolean }) {
  const tex = useMemo(() => { const t = metalRoofTex(1).clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.round(w / 4.4), 1); return t; }, [w]);
  useEffect(() => () => tex.dispose(), [tex]);
  const y = Math.min(6.8, h - 2.6), dep = 2.8;
  return <group position={[0, 0, d / 2]}>
    <Box p={[0, y, dep / 2]} s={[w + 0.8, 0.36, dep]} r={[0.05, 0, 0]} {...(toy ? { color: TP.roof, rough: TOY_R } : { map: tex })} />
    <Round rad={0.3} p={[0, y - 0.15, dep]} s={[w + 1.0, 0.7, 0.4]} color="#F4F7FB" />
  </group>;
}


/** Tanque de agua elevado (rehecho 9 dic 2026, pedido del usuario: más pro y de frente).
 *  Base de hormigón con escalón, columna blanca con "ALAS" en vertical, anillos azules, transición cónica, pasarela,
 *  tanque con el triángulo del logo y techo cónico con ventilación. La columna y el tanque (las piezas con marca) giran
 *  solos sobre su eje para mirar siempre a la cámara: el logo se ve de frente desde cualquier ángulo o vista. */
export function WaterTower({ p }: { p: [number, number, number] }) {
  const cone = useMemo(() => new THREE.CylinderGeometry(1.75, 1.05, 1.4, 28, 1, true), []);
  const roof = useMemo(() => new THREE.CylinderGeometry(0.32, 1.86, 0.95, 28), []);
  useEffect(() => () => { cone.dispose(); roof.dispose(); }, [cone, roof]);
  const white = stdMat({ color: '#F5F7FA', rough: 0.5 }); const BLUE = '#1F4FA8';
  const face = useRef<THREE.Group>(null); const root = useRef<THREE.Group>(null); const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const g = face.current, r = root.current; if (!g || !r) return;
    r.worldToLocal(v.copy(camera.position)); const a = Math.atan2(v.x, v.z) + Math.PI; // centro de la textura (u = 0,5) mira a -z
    if (Math.abs(a - g.rotation.y) > 1e-4) g.rotation.y = a;
  });
  return <group position={p} ref={root}>
    {/* base: zócalo octogonal de hormigón y escalón */}
    <Cyl p={[0, 0.22, 0]} r={2.05} h={0.44} color="#D5DBE3" seg={8} cast={false} />
    <Cyl p={[0, 0.52, 0]} r={1.45} h={0.2} color="#E6EAF0" seg={28} cast={false} />
    {/* anillos azules: pie y cabeza de la columna, pasarela y bordes del tanque */}
    <Cyl p={[0, 0.8, 0]} r={1.1} h={0.36} color={BLUE} seg={28} cast={false} />
    <Cyl p={[0, 13.05, 0]} r={1.1} h={0.3} color={BLUE} seg={28} cast={false} />
    <mesh geometry={cone} material={white} position={[0, 14.0, 0]} castShadow receiveShadow />
    <Cyl p={[0, 14.72, 0]} r={2.12} h={0.12} color="#DCE2EA" seg={28} />
    <Cyl p={[0, 14.86, 0]} r={1.8} h={0.18} color={BLUE} seg={28} cast={false} />
    <Cyl p={[0, 19.1, 0]} r={1.8} h={0.2} color={BLUE} seg={28} cast={false} />
    <mesh geometry={roof} material={white} position={[0, 19.68, 0]} castShadow receiveShadow />
    <Cyl p={[0, 20.3, 0]} r={0.22} h={0.32} color="#E6EBF0" seg={14} />
    {/* piezas con marca: siempre de frente a la cámara */}
    <group ref={face} userData={{ noMerge: true }}>
      <Cyl p={[0, 6.9, 0]} r={1.05} h={12.0} map={towerColumnTex()} rough={0.5} seg={28} />
      <Cyl p={[0, 16.97, 0]} r={1.75} h={4.05} map={towerTankTex()} rough={0.45} seg={28} />
    </group>
  </group>;
}

