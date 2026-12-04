/* Arquitectura de los depósitos según las fotos reales que pasó el usuario (4 dic 2026):
 *  - Galpones de paredes blancas con techo a dos aguas de chapa gris claro y lucernarios.
 *  - Marquesina sobre los muelles.
 *  - Estilo "moderno": todo blanco, con remates grises.
 *  - Estilo "clásico": zócalo de ladrillo visto, faja azul arriba y tanque de agua blanco al costado.
 *  - Oficina de tres pisos con muro cortina de vidrio entre los galpones.
 *  - Alrededor, arboleda y pasto.
 * Qué estilo lleva cada depósito se define en `layout.style` (src/domain/seed.ts).
 * Las medidas siguen siendo de escena: no son las reales del edificio. */
import * as THREE from 'three';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Dataset, Warehouse } from '../domain/types';
import { stdMat } from './batch';
import { Box, Cyl, Hvac, PAL } from './models';
import { blobTex, curtainTex, metalRoofTex, whiteWallTex } from './textures';
import { ROAD_Z, sitePositions } from './yard';

export type BStyle = 'moderno' | 'clasico';
export const styleOf = (W: Warehouse): BStyle => W.layout.style ?? (W.id === 'LSB' ? 'clasico' : 'moderno');

/** Pendiente del techo (~6°, típica de un galpón de chapa). */
export const PITCH = 0.1;
export const roofRise = (d: number) => Math.tan(PITCH) * (d / 2 + 0.7);

/** Techo a dos aguas con cumbrera a lo largo del galpón, lucernarios en filas, canaletas y hastiales. */
export function GableRoof({ w, d, h, style }: { w: number; d: number; h: number; style: BStyle }) {
  const half = d / 2 + 0.7; const L = half / Math.cos(PITCH); const rise = Math.tan(PITCH) * half;
  const tex = useMemo(() => { const t = metalRoofTex(1).clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.round((w + 1.2) / 4.4), 1); return t; }, [w]);
  useEffect(() => () => tex.dispose(), [tex]);
  // hastiales (triángulos de pared bajo el techo, en los extremos)
  const gable = useMemo(() => {
    const s = new THREE.Shape(); s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, Math.tan(PITCH) * d / 2); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.4, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(-0.2, 0, 0); return g;
  }, [d]);
  useEffect(() => () => gable.dispose(), [gable]);
  const wallMat = stdMat({ color: '#F4F6F9', rough: 0.55 });
  const nSky = Math.max(2, Math.floor((w - 4) / 5.2)); const sky = Array.from({ length: nSky }, (_, i) => -w / 2 + 2 + (i + 0.5) * ((w - 4) / nSky));
  return (
    <group position={[0, h, 0]}>
      {[-1, 1].map(sd => (
        <group key={sd} position={[0, rise / 2 + 0.15, sd * half / 2]} rotation={[sd * PITCH, 0, 0]}>
          <Box p={[0, 0, 0]} s={[w + 1.2, 0.22, L]} map={tex} rough={0.42} metal={0.3} />
          {/* lucernarios (chapas traslúcidas): dos filas por faldón */}
          {sky.map(x => [-0.3, 0.02, 0.3].map(k => <Box key={`${x}${k}`} p={[x, 0.122, k * L]} s={[0.85, 0.025, L * 0.17]} color="#E9EFF5" rough={0.25} metal={0.1} cast={false} />))}
          {/* canaleta en el borde */}
          <Box p={[0, -0.05, sd * (L / 2 - 0.1)]} s={[w + 1.3, 0.34, 0.3]} color={style === 'clasico' ? PAL.blue : '#C3CBD5'} rough={0.4} metal={0.25} />
        </group>
      ))}
      <Box p={[0, rise + 0.3, 0]} s={[w + 1.3, 0.2, 0.9]} color="#E7ECF1" rough={0.35} metal={0.3} />
      {[-1, 1].map(sx => <mesh key={sx} geometry={gable} material={wallMat} position={[sx * w / 2, 0, 0]} castShadow receiveShadow />)}
      {/* equipos sobre el techo, pocos (en las fotos el techo es limpio) */}
      <Hvac p={[-w / 4, rise * 0.55 + 0.35, -d / 4]} />
      <Hvac p={[w / 5, rise * 0.55 + 0.35, -d / 4]} />
    </group>
  );
}

/** Marquesina corrida sobre los muelles (en las fotos cubre el frente de carga). Poco profunda y alta para no
 *  tapar los portones desde la cámara. */
export function DockCanopy({ w, d, h, style }: { w: number; d: number; h: number; style: BStyle }) {
  const tex = useMemo(() => { const t = metalRoofTex(1).clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.round(w / 4.4), 1); return t; }, [w]);
  useEffect(() => () => tex.dispose(), [tex]);
  const y = Math.min(6.8, h - 2.6), dep = 2.8; const nRod = Math.max(2, Math.floor(w / 9)); const rods = Array.from({ length: nRod }, (_, i) => -w / 2 + (i + 0.5) * (w / nRod));
  const top = Math.min(h - 0.6, y + 2.4); const len = Math.hypot(top - y, dep - 0.2); const ang = Math.atan2(top - y, dep - 0.2);
  return <group position={[0, 0, d / 2]}>
    <Box p={[0, y, dep / 2]} s={[w + 0.8, 0.2, dep]} r={[0.05, 0, 0]} map={tex} rough={0.45} metal={0.3} />
    <Box p={[0, y - 0.18, dep]} s={[w + 0.8, 0.5, 0.12]} color={style === 'clasico' ? PAL.blue : '#E9EDF2'} rough={0.4} metal={0.2} />
    {rods.map(x => <Box key={x} p={[x, (y + top) / 2, (dep + 0.2) / 2]} s={[0.07, 0.07, len]} r={[ang, 0, 0]} color="#8E9AAB" metal={0.4} cast={false} />)}
  </group>;
}

/** Oficina de tres pisos con muro cortina (entre los galpones, como en las fotos). Huella 11 × 14. */
export function OfficeBlock({ lo }: { lo: boolean }) {
  const floors = 3, fh = 3.2, H = floors * fh;
  return <group>
    <Box p={[0, H / 2, 0]} s={[10.6, H, 13.6]} map={whiteWallTex(4)} rough={0.5} />
    {Array.from({ length: floors + 1 }).map((_, f) => <Box key={'s' + f} p={[0, f * fh + 0.2, 0]} s={[11.1, 0.42, 14.1]} color="#EEF2F6" rough={0.5} />)}
    {Array.from({ length: floors }).map((_, f) => <group key={'g' + f}>
      <Box p={[0, f * fh + 1.85, 6.86]} s={[9.6, 2.3, 0.1]} map={curtainTex(8)} rough={0.12} metal={0.35} cast={false} />
      <Box p={[-5.36, f * fh + 1.85, 0]} s={[0.1, 2.3, 12.6]} map={curtainTex(8)} rough={0.12} metal={0.35} cast={false} />
    </group>)}
    {/* parapeto, caja de escalera / tanque arriba y acceso con alero */}
    <Box p={[0, H + 0.55, 0]} s={[11.1, 0.5, 14.1]} color="#E3E8EE" rough={0.5} />
    <Box p={[-2.6, H + 1.6, -3.6]} s={[3.0, 3.2, 3.0]} map={whiteWallTex(1)} rough={0.5} />
    <Box p={[-2.6, H + 3.3, -3.6]} s={[3.3, 0.2, 3.3]} color="#C9D1DB" rough={0.5} />
    <Box p={[2.5, 1.25, 7.0]} s={[2.0, 2.5, 0.12]} color="#1F3A5C" rough={0.15} metal={0.3} cast={false} />
    <Box p={[2.5, 3.0, 7.9]} s={[3.4, 0.16, 1.9]} color="#E9EDF2" />
    {!lo && <Hvac p={[2.5, H + 0.95, 2]} />}
  </group>;
}

/** Tanque de agua elevado (blanco, como en la foto; sin logo: pedido del usuario). */
export function WaterTower({ p }: { p: [number, number, number] }) {
  return <group position={p}>
    <Cyl p={[0, 0.15, 0]} r={1.9} h={0.3} color="#CBD3DD" seg={20} cast={false} />
    <Cyl p={[0, 8, 0]} r={1.15} h={15.6} color="#F5F7FA" rough={0.5} seg={20} />
    <Cyl p={[0, 16.4, 0]} r={1.45} h={2.0} color="#F8FAFC" rough={0.45} seg={20} />
    <Cyl p={[0, 17.55, 0]} r={1.0} h={0.35} color="#E2E8F0" seg={20} />
    <Cyl p={[0, 15.35, 0]} r={1.5} h={0.12} color={PAL.blue} seg={20} cast={false} />
  </group>;
}

/* ───────── Arboleda y pasto alrededor (instancias: 3 llamadas de dibujo para todos los árboles) ───────── */
function rng(seed: number) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
interface TreeT { x: number; z: number; r: number; h: number; c: THREE.Color }
/** Ubica árboles fuera de los predios, las calles y las veredas (determinístico: siempre los mismos). */
export function treeSpots(ds: Pick<Dataset, 'warehouses'>): TreeT[] {
  const pos = sitePositions(ds); const R = rng(9137);
  const rects = ds.warehouses.map(W => { const [ox, oz] = pos[W.id]; const b = W.layout.building; return [ox - b.w / 2 - 22, ox + b.w / 2 + 20, oz - b.d / 2 - 17, ROAD_Z - 7]; });
  const free = (x: number, z: number, r: number) => {
    if (Math.abs(x) > 285 || z > ROAD_Z + 75 || z < ROAD_Z - 210) return false;
    if (z > ROAD_Z - 8.5 - r && z < ROAD_Z + 9 + r) return false; // calle principal y veredas
    if (Math.abs(x) < 8.5 + r && z < ROAD_Z) return false; // calle transversal
    return rects.every(([x0, x1, z0, z1]) => x < x0 - r || x > x1 + r || z < z0 - r || z > z1 + r);
  };
  const out: TreeT[] = [];
  const add = (x: number, z: number) => {
    const r = 2.1 + R() * 1.9; if (!free(x, z, r * 0.6)) return;
    if (out.some(t => (t.x - x) ** 2 + (t.z - z) ** 2 < ((t.r + r) * 0.72) ** 2)) return;
    out.push({ x, z, r, h: 1.4 + R() * 1.4, c: new THREE.Color().setHSL((88 + R() * 30) / 360, 0.30 + R() * 0.14, 0.25 + R() * 0.09) });
  };
  // bosquecitos: detrás de los galpones (denso), a los costados y, más ralo, del otro lado de la calle
  for (let k = 0; k < 70; k++) {
    const front = R() < 0.18; const cx = -280 + R() * 560, cz = front ? ROAD_Z + 18 + R() * 50 : ROAD_Z - 30 - R() * 175;
    const n = front ? 2 + Math.floor(R() * 3) : 5 + Math.floor(R() * 9);
    for (let i = 0; i < n; i++) add(cx + (R() - 0.5) * 22, cz + (R() - 0.5) * 18);
  }
  return out;
}

export function Trees({ ds }: { ds: Dataset }) {
  const trees = useMemo(() => treeSpots(ds), [ds.warehouses]); // eslint-disable-line react-hooks/exhaustive-deps
  const crown = useRef<THREE.InstancedMesh>(null), crown2 = useRef<THREE.InstancedMesh>(null), trunk = useRef<THREE.InstancedMesh>(null), shade = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => ({ crown: new THREE.SphereGeometry(1, 11, 8), trunk: new THREE.CylinderGeometry(0.2, 0.3, 1, 6), shade: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2) }), []);
  const mat = useMemo(() => ({
    crown: new THREE.MeshLambertMaterial({ color: '#FFFFFF' }),
    trunk: new THREE.MeshLambertMaterial({ color: '#6B5440' }),
    shade: new THREE.MeshBasicMaterial({ color: '#FFFFFF', map: blobTex(), transparent: true, depthWrite: false, opacity: 0.55 }),
  }), []);
  useEffect(() => () => { Object.values(geo).forEach(g => g.dispose()); Object.values(mat).forEach(m => m.dispose()); }, [geo, mat]);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), R = rng(55);
    trees.forEach((t, i) => {
      e.set(0, R() * Math.PI, 0); q.setFromEuler(e);
      crown.current!.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, t.h + t.r * 0.85, t.z), q, new THREE.Vector3(t.r, t.r * 0.82, t.r)));
      crown.current!.setColorAt(i, t.c);
      // segunda copa más chica y desplazada: rompe la forma de bola
      crown2.current!.setMatrixAt(i, m.compose(new THREE.Vector3(t.x + t.r * 0.45, t.h + t.r * 1.15, t.z - t.r * 0.3), q, new THREE.Vector3(t.r * 0.62, t.r * 0.55, t.r * 0.62)));
      crown2.current!.setColorAt(i, t.c.clone().offsetHSL(0, 0.02, 0.05));
      trunk.current!.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, (t.h + 0.6) / 2, t.z), q, new THREE.Vector3(1, t.h + 0.6, 1)));
      shade.current!.setMatrixAt(i, m.compose(new THREE.Vector3(t.x + t.r * 0.35, 0.02, t.z - t.r * 0.25), new THREE.Quaternion(), new THREE.Vector3(t.r * 2.6, 1, t.r * 2.3)));
    });
    for (const r of [crown, crown2, trunk, shade]) { r.current!.instanceMatrix.needsUpdate = true; if (r.current!.instanceColor) r.current!.instanceColor.needsUpdate = true; r.current!.computeBoundingSphere(); }
  }, [trees]);
  const none = () => {};
  const n = trees.length;
  return <group userData={{ noMerge: true }}>
    <instancedMesh ref={shade} args={[geo.shade, mat.shade, n]} raycast={none} renderOrder={1} />
    <instancedMesh ref={trunk} args={[geo.trunk, mat.trunk, n]} raycast={none} castShadow />
    <instancedMesh ref={crown} args={[geo.crown, mat.crown, n]} raycast={none} castShadow />
    <instancedMesh ref={crown2} args={[geo.crown, mat.crown, n]} raycast={none} castShadow />
  </group>;
}
