/* Arquitectura de los depósitos. Desde el 5 dic 2026, dirección de arte "maqueta" (WareTrack): techo y muros de
 * chapa azul con nervios suaves, fachada de muelles blanca, remates blancos, techo limpio (sin lucernarios ni equipos).
 * De las fotos reales del usuario (4 dic 2026) se conservan: techo a dos aguas, marquesina sobre los muelles,
 * tanque de agua con la marca ALAS en la esquina de Central y la ausencia de edificio corporativo.
 * `layout.style` (moderno / clásico) queda en los datos por compatibilidad, pero ya no cambia el aspecto:
 * los dos depósitos comparten un mismo lenguaje visual.
 * Las medidas siguen siendo de escena: no son las reales del edificio. */
import * as THREE from 'three';
import { useEffect, useMemo } from 'react';
import type { Warehouse } from '../domain/types';
import { stdMat } from './batch';
import { Box, Cyl } from './models';
import { metalRoofTex, towerColumnTex, towerTankTex } from './textures';

export type BStyle = 'moderno' | 'clasico';
export const styleOf = (W: Warehouse): BStyle => W.layout.style ?? (W.id === 'LSB' ? 'clasico' : 'moderno');

/** Pendiente del techo (~6°, típica de un galpón de chapa). */
export const PITCH = 0.1;
export const roofRise = (d: number) => Math.tan(PITCH) * (d / 2 + 0.7);

/** Techo a dos aguas con cumbrera a lo largo del galpón, lucernarios en filas, canaletas y hastiales. */
export function GableRoof({ w, d, h }: { w: number; d: number; h: number; style?: BStyle }) {
  const half = d / 2 + 0.7; const L = half / Math.cos(PITCH); const rise = Math.tan(PITCH) * half;
  const tex = useMemo(() => { const t = metalRoofTex(1).clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.round((w + 1.2) / 4.4), 1); return t; }, [w]);
  useEffect(() => () => tex.dispose(), [tex]);
  // hastiales (triángulos de pared bajo el techo, en los extremos)
  const gable = useMemo(() => {
    const s = new THREE.Shape(); s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, Math.tan(PITCH) * d / 2); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.4, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(-0.2, 0, 0); return g;
  }, [d]);
  useEffect(() => () => gable.dispose(), [gable]);
  const wallMat = stdMat({ color: '#2C5BC8' }); // hastiales en el azul de los muros
  return (
    <group position={[0, h, 0]}>
      {[-1, 1].map(sd => (
        <group key={sd} position={[0, rise / 2 + 0.15, sd * half / 2]} rotation={[sd * PITCH, 0, 0]}>
          <Box p={[0, 0, 0]} s={[w + 1.2, 0.22, L]} map={tex} />
          {/* canaleta en el borde */}
          <Box p={[0, -0.05, sd * (L / 2 - 0.1)]} s={[w + 1.3, 0.34, 0.3]} color="#F2F5FA" />
        </group>
      ))}
      <Box p={[0, rise + 0.3, 0]} s={[w + 1.3, 0.22, 0.95]} color="#F2F5FA" />
      {[-1, 1].map(sx => <mesh key={sx} geometry={gable} material={wallMat} position={[sx * w / 2, 0, 0]} castShadow receiveShadow />)}
    </group>
  );
}

/** Marquesina corrida sobre los muelles (en las fotos cubre el frente de carga). Poco profunda y alta para no
 *  tapar los portones desde la cámara. */
export function DockCanopy({ w, d, h }: { w: number; d: number; h: number; style?: BStyle }) {
  const tex = useMemo(() => { const t = metalRoofTex(1).clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.round(w / 4.4), 1); return t; }, [w]);
  useEffect(() => () => tex.dispose(), [tex]);
  const y = Math.min(6.8, h - 2.6), dep = 2.8; const nRod = Math.max(2, Math.floor(w / 9)); const rods = Array.from({ length: nRod }, (_, i) => -w / 2 + (i + 0.5) * (w / nRod));
  const top = Math.min(h - 0.6, y + 2.4); const len = Math.hypot(top - y, dep - 0.2); const ang = Math.atan2(top - y, dep - 0.2);
  return <group position={[0, 0, d / 2]}>
    <Box p={[0, y, dep / 2]} s={[w + 0.8, 0.2, dep]} r={[0.05, 0, 0]} map={tex} />
    <Box p={[0, y - 0.18, dep]} s={[w + 0.8, 0.5, 0.14]} color="#F2F5FA" />
    {rods.map(x => <Box key={x} p={[x, (y + top) / 2, (dep + 0.2) / 2]} s={[0.07, 0.07, len]} r={[ang, 0, 0]} color="#8E9AAB" metal={0.4} cast={false} />)}
  </group>;
}

/** Gira el cilindro para que el centro del canvas (u = 0,5) mire hacia la cámara isométrica (+x, +z). */
const FACE = Math.atan2(1, 1.08) - Math.PI;

/** Tanque de agua elevado como el de la foto: columna blanca con "ALAS" en vertical, transición cónica
 *  y tanque más ancho con el triángulo del logo. */
export function WaterTower({ p }: { p: [number, number, number] }) {
  const cone = useMemo(() => new THREE.CylinderGeometry(1.75, 1.05, 1.4, 28, 1, true), []);
  useEffect(() => () => cone.dispose(), [cone]);
  const white = stdMat({ color: '#F5F7FA', rough: 0.5 });
  return <group position={p}>
    <Cyl p={[0, 0.15, 0]} r={1.7} h={0.3} color="#CBD3DD" seg={28} cast={false} />
    <Cyl p={[0, 6.8, 0]} r={1.05} h={13.0} rot={[0, FACE, 0]} map={towerColumnTex()} rough={0.5} seg={28} />
    <mesh geometry={cone} material={white} position={[0, 14.0, 0]} castShadow receiveShadow />
    <Cyl p={[0, 16.95, 0]} r={1.75} h={4.5} rot={[0, FACE, 0]} map={towerTankTex()} rough={0.45} seg={28} />
    <Cyl p={[0, 19.27, 0]} r={1.8} h={0.14} color="#E6EBF0" seg={28} />
  </group>;
}

