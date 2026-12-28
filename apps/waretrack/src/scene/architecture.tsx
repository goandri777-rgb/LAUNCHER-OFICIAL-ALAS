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

/* ───────── Relieve barato (28 dic 2026) ─────────
 * Muchas piezas chicas del mismo color van en UNA geometría armada una vez, con solo las caras que se ven: un nervio de techo son
 * 6 triángulos en lugar de los 12 de un <Box>, y React y el <Batch> manejan una malla en vez de cientos. */
type V = [number, number, number];
export type Quad = [V, V, V, V];
/** Caja: f = caras que lleva (r +x, l -x, t arriba, b abajo, f +z, k -z); sin dato, todas menos la de abajo. ry: giro sobre su centro. */
export interface Pz { p: V; s: V; f?: string; ry?: number }
/** Caño vertical sin tapas. */
export interface Tube { x: number; z: number; y0: number; y1: number; r: number }
const FACE: Record<string, [V, V, V]> = { r: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], l: [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], t: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], b: [[0, -1, 0], [1, 0, 0], [0, 0, 1]], f: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], k: [[0, 0, -1], [0, 1, 0], [1, 0, 0]] };
const TUBE_SEG = 8;
export function piecesGeo({ boxes = [], tubes = [], quads = [] }: { boxes?: Pz[]; tubes?: Tube[]; /** cuadriláteros sueltos, en sentido antihorario vistos de frente */ quads?: Quad[] }) {
  const P: number[] = [], N: number[] = [], I: number[] = [];
  const quad = (c: V[], n: V[]) => { const o = P.length / 3; c.forEach((q, i) => { P.push(...q); N.push(...n[i]); }); I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  for (const { p, s, f = 'rltfk', ry = 0 } of boxes) { const co = Math.cos(ry), si = Math.sin(ry); const rot = ([x, y, z]: V): V => [x * co + z * si, y, -x * si + z * co];
    for (const k of f) { const [n, u, v] = FACE[k], nn = rot(n);
      quad(([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => { const q = rot([0, 1, 2].map(i => (n[i] + a * u[i] + b * v[i]) * s[i] / 2) as V); return [p[0] + q[0], p[1] + q[1], p[2] + q[2]] as V; }), [nn, nn, nn, nn]); } }
  for (const { x, z, y0, y1, r } of tubes) for (let i = 0; i < TUBE_SEG; i++) {
    const [a, b] = [i, i + 1].map(k => { const t = (k / TUBE_SEG) * Math.PI * 2; return [Math.cos(t), 0, Math.sin(t)] as V; }); const at = (q: V, y: number): V => [x + q[0] * r, y, z + q[2] * r];
    quad([at(a, y0), at(a, y1), at(b, y1), at(b, y0)], [a, a, b, b]); }
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (const q of quads) { e1.set(...q[1]).sub(e2.set(...q[0])); const w = new THREE.Vector3(...q[2]).sub(e2); const n = e1.cross(w).normalize().toArray() as V; quad(q, [n, n, n, n]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}
/** Malla de relieve: recibe sombra pero no proyecta (a esta escala no se vería y costaría en el pase de sombras). */
export function Relief({ g, color, rough, p, r }: { g: THREE.BufferGeometry; color: string; rough?: number; p?: V; r?: V }) {
  return <mesh geometry={g} material={stdMat({ color, rough })} position={p} rotation={r} receiveShadow />;
}

/* Números y letras con trazos rectos: son geometría, no textura, así se fusionan y no suman una llamada de dibujo por cartel. */
const STROKES: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgcde', 7: 'abc', 8: 'abcdefg', 9: 'abfgcd', P: 'abefg', A: 'abcefg', R: 'abefgx', E: 'adefg' };
/** Trazos de un texto corto, centrado en (0, 0), de frente a +z y a la altura z. */
export function glyphs(text: string, hh: number, z: number, w = hh * 0.5): Quad[] {
  const t = hh * 0.17, adv = w + hh * 0.26, out: Quad[] = []; const bar = (cx: number, cy: number, sx: number, sy: number) => out.push([[cx - sx / 2, cy - sy / 2, z], [cx + sx / 2, cy - sy / 2, z], [cx + sx / 2, cy + sy / 2, z], [cx - sx / 2, cy + sy / 2, z]]);
  [...text].forEach((ch, i) => { const x = (i - (text.length - 1) / 2) * adv, e = (w - t) / 2, half = hh / 2;
    for (const k of STROKES[ch] ?? '') {
      if (k === 'a' || k === 'd' || k === 'g') bar(x, k === 'a' ? half - t / 2 : k === 'd' ? t / 2 - half : 0, w, t);
      else if (k === 'x') out.push([[x + e - t / 2, -half, z], [x + e + t / 2, -half, z], [x + t / 2, 0, z], [x - t / 2, 0, z]]); // pata inclinada de la R
      else bar(x + (k === 'b' || k === 'c' ? e : -e), k === 'b' || k === 'f' ? half / 2 : -half / 2, t, half);
    } });
  return out;
}
export const plate = (s: number, z: number): Quad => [[-s / 2, -s / 2, z], [s / 2, -s / 2, z], [s / 2, s / 2, z], [-s / 2, s / 2, z]];

/* Desagüe pluvial: bajadas de Ø 0,16 cada ~12 m, siempre en el medio de dos nervaduras del muro para no pisarlas. */
const RIB_STEP = 2.6;
export function spoutSpots(len: number, skip: number[] = []): number[] {
  const n = Math.max(1, Math.floor((len - 2.4) / RIB_STEP)), m = Math.max(1, Math.round(len / 12)), s0 = (-n * RIB_STEP) / 2; // s0: medio paso antes de la primera nervadura
  const out = Array.from({ length: m }, (_, i) => { const t = -len / 2 + (len * (i + 0.5)) / m; return s0 + Math.max(0, Math.min(n, Math.round((t - s0) / RIB_STEP))) * RIB_STEP; });
  return [...new Set(out)].filter(u => skip.every(v => Math.abs(u - v) > 1.2));
}
/** Bajada en (x, z), con el muro hacia -(nx, nz): embudo bajo la canaleta, caño y codo que tira el agua hacia afuera. */
export interface Spout { x: number; z: number; nx: number; nz: number; y0: number; y1: number }
export const spoutPieces = (list: Spout[]): { boxes: Pz[]; tubes: Tube[] } => ({
  tubes: list.map(({ x, z, y0, y1 }) => ({ x, z, y0: y0 + 0.1, y1, r: 0.08 })),
  boxes: list.flatMap(({ x, z, nx, nz, y0, y1 }): Pz[] => [
    { p: [x, y1 - 0.12, z], s: [0.28, 0.24, 0.28], f: 'rlfkb' },
    { p: [x + nx * 0.1, y0 + 0.09, z + nz * 0.1], s: [0.17 + Math.abs(nx) * 0.22, 0.18, 0.17 + Math.abs(nz) * 0.22] },
  ]),
});
export const SPOUT = '#B9C6E2', GUTTER = '#5C8AF0';
/** Canaleta al pie de un hastial (los aleros ya la tienen en su remate): cx = cara del muro + 0,2. */
export const sideGutter = (cx: number, y: number, cz: number, len: number): Pz => ({ p: [cx, y, cz], s: [0.24, 0.24, len], f: 'rltbfk' });

/* Chapa engrafada: nervios a lo largo del faldón. El color es apenas más claro que la chapa: de lejos cada nervio mide menos de un
 * píxel y con más contraste titilaría al mover la cámara. */
const SEAM = '#92BDFC', SEAM_STEP = 1.3;
/** Nervios sobre una cara de ancho w (x), entre za y zb (z), apoyados en la altura y. */
export const seamPieces = (w: number, za: number, zb: number, y: number): Pz[] => { const n = Math.max(1, Math.floor((w - 1.2) / SEAM_STEP) + 1);
  return Array.from({ length: n }, (_, i) => ({ p: [(i - (n - 1) / 2) * SEAM_STEP, y + 0.05, (za + zb) / 2] as V, s: [0.1, 0.12, Math.abs(zb - za)] as V, f: 'rlt' })); };
export function Seams({ w, za, zb, y }: { w: number; za: number; zb: number; y: number }) {
  const g = useMemo(() => piecesGeo({ boxes: seamPieces(w, za, zb, y) }), [w, za, zb, y]); useEffect(() => () => g.dispose(), [g]);
  return <Relief g={g} color={SEAM} rough={TOY_R} />;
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
  const wallMat = stdMat(toy ? { color: TP.blue, rough: TOY_R } : { color: '#6FA0F5' }); // hastiales en el azul de los muros
  const sheet = toy ? { color: TP.roof, rough: TOY_R } : { map: tex };
  const sw = d * 0.3, sy = rise - Math.tan(PITCH) * sw / 2; // escalón: ancho y altura del techo en su borde
  return (
    <group position={[0, h, 0]}>
      {[-1, 1].map(sd => (
        <group key={sd} position={[0, rise / 2 + 0.15, sd * half / 2]} rotation={[sd * PITCH, 0, 0]}>
          <Box p={[0, 0, 0]} s={[w + 1.2, 0.45, L]} {...sheet} />
          {/* nervios: nacen bajo el escalón de la cumbrera y mueren bajo el remate de la canaleta (las puntas no se ven) */}
          {toy && <Seams w={w} za={sd * (-L / 2 + sw / 2 / Math.cos(PITCH) - 0.2)} zb={sd * (L / 2 - 0.3)} y={0.225} />}
          {/* remates gruesos y redondeados (estilo maqueta): canaleta y bordes de los hastiales */}
          <Round rad={0.3} p={[0, 0, sd * (L / 2 - 0.15)]} s={[w + 1.7, 0.75, 0.6]} color="#5C8AF0" />
          {[-1, 1].map(sx => <Round rad={0.3} key={sx} p={[sx * (w / 2 + 0.6), 0.05, 0]} s={[0.55, 0.7, L + 0.2]} color="#5C8AF0" />)}
        </group>
      ))}
      {toy ? <>
        <Round rad={0.35} p={[0, (sy + rise + 1.5) / 2, 0]} s={[w + 0.4, rise + 1.5 - sy + 0.3, sw]} color={TP.roofStep} rough={TOY_R} />
        {/* bordes blancos finos del escalón (el techo del escalón queda azul) */}
        {[-1, 1].map(sz => <Round key={sz} rad={0.2} p={[0, rise + 1.62, sz * sw / 2]} s={[w + 0.9, 0.4, 0.5]} color={TP.roof} rough={TOY_R} />)}
        {/* los nervios siguen sobre el escalón y los cierra el caballete de la cumbrera */}
        <group position={[0, rise + 1.65, 0]}><Seams w={w} za={-sw / 2} zb={sw / 2} y={0} /></group>
        <Box p={[0, rise + 1.72, 0]} s={[w + 0.3, 0.2, 0.7]} color={TP.roof} rough={TOY_R} cast={false} />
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
  const white = stdMat({ color: '#F5F7FA', rough: 0.5 }); const BLUE = '#2456CC';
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

