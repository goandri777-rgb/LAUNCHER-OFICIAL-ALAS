/* Construcciones propias del predio que no son depósitos (6 dic 2026, a pedido del usuario): edificio corporativo,
 * almacén de fábrica y muralla de ladrillo visto con su portón. Se ubican desde el editor del plano (plan.props).
 * Mismo lenguaje maqueta que los depósitos (remates blancos redondeados, colores planos), pero cada uno se distingue:
 * el corporativo por sus bandas de vidrio y la muralla por el ladrillo (o gris, revocada).
 * El almacén de fábrica (rehecho a pedido del usuario, 6 dic 2026) es un galpón nuevo con muelles al frente y, delante,
 * su patio: camiones en los muelles, montacargas trabajando, atados de caños galvanizados y atados de chapas.
 * El pasto (pedido del usuario, 6 dic 2026) es un cantero verde plano con cordón blanco, sin árboles.
 * Medidas de escena, no reales. Lo construido y el acopio se fusionan con <Batch>; los vehículos llevan su propio Batch. */
import * as THREE from 'three';
import type { PlanProp, SitePlan } from '../domain/types';
import { Batch } from './batch';
import { CrispHtml } from './crisp';
import { Factory as FactoryIcon } from 'lucide-react';
import { Box, Cyl, ForkliftModel, LiveWheel, PAL, Plane, Round, TruckModel, rigTruck } from './models';
import { useFrame } from '@react-three/fiber';
import { simNow } from './sim';
import { plan as maneuver, type Step } from './maneuver';
import { Pop } from '../ui/motion';
import { MapTag, TagStat } from './tag';
import { factoryStock } from '../domain/factory';
import { blueWallTex, brickTex, metalRoofTex, whiteWallTex } from './textures';
import { useEffect, useMemo, useRef } from 'react';
import { DOCK_GAP, K, TOY, factoryApron, propBox, propLevel, propName, propRot, wallGaps } from './yard';
import { DockCanopy, GableRoof, PITCH, WaterTower } from './architecture';

const GLASS = '#86ABF5', SLAB = '#F6F8FC';

/** pins: cartel de cada almacén de fábrica (solo en la vista general, como los de los depósitos). */
export function Props({ plan, pins = false, mode = 'real' }: { plan: SitePlan; pins?: boolean; mode?: 'demo' | 'real' }) {
  const ps = plan.props ?? []; if (!ps.length) return null;
  // piso gris dentro de las murallas (pedido del usuario, 9 dic 2026): el rectángulo que encierran; afuera queda blanco
  const wb = ps.filter(p => p.kind === 'muralla').map(propBox);
  const enc = wb.length >= 2 && wb.some(b => b.x1 - b.x0 > b.z1 - b.z0) && wb.some(b => b.z1 - b.z0 > b.x1 - b.x0)
    ? { x0: Math.min(...wb.map(b => b.x0)) + 0.4, x1: Math.max(...wb.map(b => b.x1)) - 0.4, z0: Math.min(...wb.map(b => b.z0)) + 0.4, z1: Math.max(...wb.map(b => b.z1)) - 0.4 } : null;
  return <>
    {enc && enc.x1 - enc.x0 > 20 && enc.z1 - enc.z0 > 20 && <mesh position={[(enc.x0 + enc.x1) / 2, 0.006, (enc.z0 + enc.z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} scale={[enc.x1 - enc.x0, enc.z1 - enc.z0, 1]} receiveShadow userData={{ noMerge: true }}>
      <planeGeometry args={[1, 1]} /><meshLambertMaterial color="#DCDFE4" />
    </mesh>}
    <Batch>{[...ps].sort((a, b) => Number(b.kind === 'pasto') - Number(a.kind === 'pasto')).map(p => (
      <group key={p.id} position={[p.x, 0, p.z]} rotation={[0, propRot(p, plan), 0]}>
        {p.kind === 'corporativo' ? <Corporate w={p.w} d={p.d} /> : p.kind === 'fabrica' ? <Factory w={p.w} d={p.d} lv={propLevel(p)} /> : p.kind === 'pasto' ? <Grass w={p.w} d={p.d} /> : p.kind === 'tanque' ? <WaterTower p={[0, 0, 0]} /> : p.kind === 'bobinas' ? <Coils w={p.w} d={p.d} /> : <Wall p={p} plan={plan} />}
      </group>))}
    </Batch>
    {ps.filter(p => p.kind === 'fabrica').map(p => <group key={'v' + p.id} position={[p.x, 0, p.z]} rotation={[0, propRot(p, plan), 0]}><FactoryFleet w={p.w} d={p.d} lv={propLevel(p)} demo={mode === 'demo'} />
      {pins && <FactoryPin p={p} mode={mode} name={propName(p, ps).replace('Almacén de fábrica', 'Fábrica')} />}</group>)}
  </>;
}

/** Cantero de pasto: cordón blanco redondeado y césped verde suave, apenas elevado (no tapa las sombras). */
function Grass({ w, d }: { w: number; d: number }) {
  return <>
    <Round p={[0, 0.12, 0]} s={[w, 0.24, d]} rad={0.12} color="#F2F4F7" cast={false} />
    <Round p={[0, 0.2, 0]} s={[Math.max(0.5, w - 0.7), 0.2, Math.max(0.5, d - 0.7)]} rad={0.1} color="#8CCB7E" cast={false} />
  </>;
}

/** Oficinas de 3 pisos: losas blancas gruesas y bandas de vidrio azul; acceso con marquesina hacia +z. */
function Corporate({ w, d }: { w: number; d: number }) {
  const floors = 3, fh = 3.6, H = floors * fh;
  return <>
    <Round p={[0, 0.3, 0]} s={[w + 1.2, 0.6, d + 1.2]} rad={0.25} color="#E3E8F0" />
    {Array.from({ length: floors }, (_, i) => <group key={i}>
      <Box p={[0, 0.6 + i * fh + fh / 2, 0]} s={[w - 0.6, fh - 0.8, d - 0.6]} color={GLASS} />
      <Round p={[0, 0.6 + i * fh + 0.2, 0]} s={[w + 0.5, 0.7, d + 0.5]} rad={0.3} color={SLAB} />
    </group>)}
    <Round p={[0, 0.6 + H - 0.1, 0]} s={[w + 0.4, 0.9, d + 0.4]} rad={0.35} color={SLAB} />
    {/* parteluces verticales blancos sobre el vidrio */}
    {Array.from({ length: Math.max(2, Math.floor(w / 4.5)) - 1 }, (_, i) => { const x = -w / 2 + (w * (i + 1)) / Math.max(2, Math.floor(w / 4.5));
      return [-1, 1].map(s => <Box key={`${i}${s}`} p={[x, 0.6 + H / 2, s * (d / 2 - 0.25)]} s={[0.35, H, 0.2]} color={SLAB} cast={false} />); })}
    {/* núcleo de escaleras en la terraza y marquesina de acceso */}
    <Round p={[w * 0.28, 0.6 + H + 1.6, -d * 0.15]} s={[w * 0.22, 2.2, d * 0.3]} rad={0.3} color="#E9EDF4" />
    <Round p={[0, 3.4, d / 2 + 1.4]} s={[Math.min(10, w * 0.4), 0.45, 3]} rad={0.2} color={SLAB} />
    {[-1, 1].map(s => <Cyl key={s} p={[s * Math.min(4.4, w * 0.18), 1.7, d / 2 + 2.5]} r={0.22} h={3.4} color={SLAB} />)}
  </>;
}

/* ───────── Almacén de fábrica ─────────
 * Coordenadas locales: frente hacia +z. Al fondo el galpón (techo a dos aguas, chapa azul, fachada blanca con muelles
 * y marquesina); adelante el patio: a la izquierda el acopio de caños galvanizados, a la derecha el de chapas y en el
 * medio la playa de muelles con los camiones. Si el elemento es chico, se achica el acopio y quedan menos muelles. */
const CONC = '#AEB5BF', BASE = '#7C8591', ASPH_M_ = new THREE.MeshStandardMaterial({ color: '#C3C8CF', roughness: 0.95 }); // rampa: gris claro (pedido del usuario)
/** Rampa maciza (cuña): sube de 0 en z1 a hh en z0; ancho ww hacia -x una vez girada. */
export const RAMP_MAT = ASPH_M_;
const rampCache = new Map<string, THREE.ExtrudeGeometry>();
export function rampGeo(z0: number, z1: number, hh: number, ww: number) {
  const k = [z0, z1, hh, ww].map(v => v.toFixed(2)).join(); let g = rampCache.get(k);
  if (!g) { const sh = new THREE.Shape([new THREE.Vector2(z1, 0), new THREE.Vector2(z0, 0), new THREE.Vector2(z0, hh)]); g = new THREE.ExtrudeGeometry(sh, { depth: ww, bevelEnabled: false }); rampCache.set(k, g); }
  return g;
}
const ZINC = '#C3CBD6', ZINC_HI = '#DCE2EA', STRAP = '#2B3A55', SLEEPER = '#C99A60';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Niveles (pedido del usuario, 9 dic 2026): la fábrica 1 (galpón de x < 0) va sobre hormigón con el piso a la altura de
 *  la caja del camión, como la Central. La fábrica 2 (x > 0) está en una subida: loma de lv m con el galpón al ras de su
 *  cima, sin muelles; se sube por una rampa gris al lado del pasillo hasta su portón grande. */
const BED = 2.4, DOCK_Y = 0.62, HL = BED - DOCK_Y;
export function factoryLayout(w: number, d: number, lv = 0) {
  const A = factoryApron(d), bd = d - A, fz = -d / 2 + bd, bz = -d / 2 + bd / 2, h = clamp(7 + bd * 0.12, 8, 11);
  // dos almacenes gemelos con un pasillo en el medio (pedido del usuario, 9 dic 2026); si es angosto, uno solo
  const G = w >= 40 ? 4.5 : 0;
  const two = G > 0 && lv > 0, PH = two ? lv : 0; const yOf = (x: number) => (two && x > 0 ? PH : 0);
  // ancho de cada acopio: una sola columna de estibas (pedido: sin exagerar). Con la fábrica 2 en la loma, todo el acopio
  // queda en el patio de la fábrica 1 (pedido del usuario): dos columnas, caños y chapas, si entran con sus 4 muelles
  const zw0 = clamp((w - 24) / 2, 0, PL + 2.4), zw = two ? clamp(w / 2 - G / 2 - 0.8 - 26.2 - 2.5, zw0, 2 * PL + 2.6) : zw0;
  const cx0 = -w / 2 + 1.5 + zw + (zw > 0 ? 1 : 0), cx1 = -cx0, cw = cx1 - cx0;
  const halls = G ? [{ x0: -w / 2, x1: -G / 2 }, { x0: G / 2, x1: w / 2 }] : [{ x0: -w / 2, x1: w / 2 }];
  const seg = (a: number, b: number, max: number) => { const L = b - a; if (L < 5) return []; const n = Math.max(1, Math.min(max, Math.floor(L / 6.5))); return Array.from({ length: n }, (_, i) => a + (L * (i + 0.5)) / n); };
  const hallDoors = halls.map(hl => seg(Math.max(cx0, hl.x0 + 0.8), Math.min(cx1, hl.x1 - 0.8), G ? (two ? 4 : 3) : 5));
  // fábrica 2 (pedido del usuario): solo almacena bobinas y chapas adentro. Sin muelles ni camiones: el galpón está al ras de
  // la cima de la loma y se entra únicamente por la rampa gris ancha, al lado del pasillo, hasta un portón grande.
  // El galpón ocupa el resto de la loma: se amplía hacia la calle al costado de la rampa (ax0..w/2, fz..az1)
  const RW = clamp((w / 2 - G / 2) * 0.4, 9, 18); // ancho de la rampa (pedido del usuario: bien ancha, con el portón casi del mismo ancho)
  const rx0 = G / 2 - 0.5, rx1 = rx0 + RW, rz0 = d / 2 - Math.min(22, A - 2), GW = RW - 3, GH = Math.min(7.2, h - 2.6), gateX = (Math.max(G / 2, rx0) + rx1) / 2;
  const ax0 = rx1 + 0.6, az1 = d / 2 - 1.2;
  if (two) hallDoors[1] = [];
  const doors = hallDoors.flat();
  // camiones en los muelles: el ALAS en la fábrica 2 y el playo en la fábrica 1 (si hay lugar)
  const trucks = A >= 13.5, both = hallDoors.length === 2 && hallDoors.every(x => x.length), mid = Math.floor(doors.length / 2);
  // con 4 muelles el ALAS va al último: queda uno libre entre él y el playo, así el autoelevador descarga sin rozarlo
  const box: number | undefined = trucks ? (both ? hallDoors[1][0] : doors.length >= 4 ? doors[doors.length - 1] : doors[mid]) : undefined;
  const flat = trucks && doors.length >= 2 ? (both ? hallDoors[0][hallDoors[0].length - 1] : doors[mid - 1]) : null;
  return { A, bd, fz, bz, h, zw, cx0, cx1, cw, G, halls, hallDoors, doors, trucks, box, flat, two, PH, HL, yOf, rx0, rx1, rz0, GW, GH, gateX, ax0, az1 };
}
/** Techo a dos aguas de la fábrica 2 (pedido del usuario: un solo techo, pero sin cubrir la rampa). Mismo faldón de
 *  atrás y misma cumbrera en todo el ancho; el faldón de adelante llega hasta la calle solo del lado de la ampliación
 *  (x > xa) y del lado de la rampa termina en zt (sobre el portón). Cumbrera en z = 0, a lo largo de x. */
function SplitRoof({ w, d, h, xa, zt }: { w: number; d: number; h: number; xa: number; zt: number }) {
  const T = Math.tan(PITCH), half = d / 2 + 0.7, rise = T * half, cz = Math.max(0.5, zt);
  const tex = useMemo(() => { const t = metalRoofTex(1).clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.round((w + 1.2) / 4.4), 1); return t; }, [w]);
  useEffect(() => () => tex.dispose(), [tex]);
  const tri = (pts: [number, number][]) => { const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y))); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.4, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(-0.2, 0, 0); return g; };
  const geo = useMemo(() => ({
    full: tri([[-d / 2, 0], [d / 2, 0], [0, T * d / 2]]),
    cut: tri([[-d / 2, 0], [cz, 0], [cz, T * (d / 2 - cz)], [0, T * d / 2]]),
    bay: tri([[cz, 0], [d / 2, 0], [cz, T * (d / 2 - cz)]]),
  }), [d, cz, T]);
  useEffect(() => () => Object.values(geo).forEach(g => g.dispose()), [geo]);
  const wallMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5282EE', roughness: 0.6 }), []);
  useEffect(() => () => wallMat.dispose(), [wallMat]);
  const TRIM = '#F4F7FB', X0 = -w / 2 - 0.6, X1 = w / 2 + 0.6;
  /** faldón entre t0 y t1 (distancia horizontal desde la cumbrera), hacia sd; con remate en el borde de afuera */
  const slope = (k: string, x0: number, x1: number, t1: number, sd: 1 | -1, sides: number[]) => { const L = t1 / Math.cos(PITCH);
    return <group key={k} position={[(x0 + x1) / 2, h + rise - (T * t1) / 2 + 0.15, (sd * t1) / 2]} rotation={[sd * PITCH, 0, 0]}>
      <Box p={[0, 0, 0]} s={[x1 - x0, 0.45, L]} map={tex} />
      <Round rad={0.3} p={[0, 0, sd * (L / 2 - 0.15)]} s={[x1 - x0 + 0.5, 0.75, 0.6]} color={TRIM} />
      {sides.map(x => <Round key={x} rad={0.3} p={[x - (x0 + x1) / 2, 0.05, 0]} s={[0.55, 0.7, L + 0.2]} color={TRIM} />)}
    </group>; };
  return <>
    {slope('b', X0, X1, half, -1, [X0, X1])}
    {slope('fa', xa, X1, half, 1, [xa, X1])}
    {slope('fb', X0, xa, cz + 0.6, 1, [X0])}
    <Round rad={0.3} p={[0, h + rise + 0.42, 0]} s={[w + 1.6, 0.5, 1.3]} color={TRIM} />
    <mesh geometry={geo.full} material={wallMat} position={[w / 2, h, 0]} castShadow receiveShadow />
    <mesh geometry={geo.cut} material={wallMat} position={[-w / 2, h, 0]} castShadow receiveShadow />
    <mesh geometry={geo.bay} material={wallMat} position={[xa, h, 0]} castShadow receiveShadow />
    {/* sobre el portón: cierre entre el muro y el borde del techo */}
    <Box p={[(-w / 2 + xa) / 2, h + (T * (d / 2 - cz)) / 2, cz]} s={[xa + w / 2, T * (d / 2 - cz), 0.3]} map={whiteWallTex(Math.max(2, Math.round((xa + w / 2) / 3)))} rough={0.5} />
  </>;
}

const PIPE_L = 5.6, PIPE_ROWS = [3, 4, 3], PIPE_R = 0.11;
/** Escala de las estibas de caños y chapas de la fábrica (9 dic 2026, pedido: más grandes, en línea con camiones y
 *  montacargas agrandados). Cada estiba se dibuja a su medida real y se agranda en bloque; los acopios se recalculan. */
const IND = 1.35, PL = PIPE_L * IND;
/** Atado de caños galvanizados (a lo largo de x), apoyado en y = 0: caños en tresbolillo y tres flejes. */
function PipeBundle({ p, len = PIPE_L }: { p: [number, number, number]; len?: number }) {
  const R = PIPE_R, dz = 2 * R, dy = R * Math.sqrt(3); const W = Math.max(...PIPE_ROWS) * dz, H = (PIPE_ROWS.length - 1) * dy + 2 * R;
  return <group position={p}>
    {PIPE_ROWS.map((n, j) => Array.from({ length: n }, (_, i) => <Cyl key={j + '-' + i} p={[0, R + j * dy, -((n - 1) * dz) / 2 + i * dz]} r={R} h={len} rot={[0, 0, Math.PI / 2]} seg={8} color={j % 2 ? ZINC_HI : ZINC} />))}
    {[-0.36, 0, 0.36].map(t => <Box key={t} p={[t * len, H / 2, 0]} s={[0.07, H + 0.03, W + 0.03]} color={STRAP} cast={false} />)}
  </group>;
}
const PB_W = Math.max(...PIPE_ROWS) * 2 * PIPE_R, PB_H = (PIPE_ROWS.length - 1) * PIPE_R * Math.sqrt(3) + 2 * PIPE_R;
/** Atado de chapas (a lo largo de x), apoyado en y = 0: paquete de hojas con su ondulado arriba y tres flejes. */
function SheetBundle({ p, len = PIPE_L, w = 1.1, h = 0.34 }: { p: [number, number, number]; len?: number; w?: number; h?: number }) {
  return <group position={p}>
    <Box p={[0, h / 2, 0]} s={[len, h, w]} color={ZINC} />
    {[0.25, 0.5, 0.75].map(t => <Box key={t} p={[0, h * t, 0]} s={[len + 0.02, 0.025, w + 0.02]} color="#AEB8C5" cast={false} />)}
    {Array.from({ length: 6 }, (_, i) => <Box key={'o' + i} p={[0, h + 0.03, -w / 2 + (w * (i + 0.5)) / 6]} s={[len, 0.06, 0.07]} color={ZINC_HI} cast={false} />)}
    {[-0.36, 0, 0.36].map(t => <Box key={t} p={[t * len, h / 2 + 0.02, 0]} s={[0.07, h + 0.1, w + 0.03]} color={STRAP} cast={false} />)}
  </group>;
}
/** Tirantes de madera bajo una estiba (a lo ancho, en z). */
const Sleepers = ({ x, y, z, dep, len = PIPE_L }: { x: number; y: number; z: number; dep: number; len?: number }) =>
  <>{[-0.4, 0, 0.4].map(t => <Box key={t} p={[x + t * len, y + 0.08, z]} s={[0.26, 0.16, dep]} color={SLEEPER} cast={false} />)}</>;

function Factory({ w, d, lv = 0 }: { w: number; d: number; lv?: number }) {
  const L = factoryLayout(w, d, lv); const { A, bd, fz, bz, h, zw, cx0, cx1, doors, G, halls, hallDoors, two, PH, HL, yOf, rx0, rx1, rz0, box, flat, GW, GH, gateX, ax0, az1 } = L;
  const yardZ = fz + A / 2, x0 = -w / 2 + 1.5;
  // acopios: columnas de estibas a lo ancho de cada zona y filas hacia el frente, con pasillo entre filas
  const cols = zw >= PL + 1 ? Math.floor((zw + 0.7) / (PL + 0.7)) : 0;
  const colX = (c: number, side: -1 | 1) => side * (w / 2 - 1.5 - PL / 2 - c * (PL + 0.7));
  const PD = 4 * (PB_W + 0.06) * IND, SD = 2.56 * IND, RP = 4.6 * IND, RS = 4.4 * IND; // fondo y paso de las estibas (ya agrandadas)
  const MR = 2; // sin exagerar (pedido del usuario): dos filas de estibas por columna
  const pipeRows = A > 5.2 + PD ? Math.min(MR, Math.floor((A - 5.2 - PD) / RP) + 1) : 0, sheetRows = A > 5.2 + SD ? Math.min(MR, Math.floor((A - 5.2 - SD) / RS) + 1) : 0;
  const pipes: JSX.Element[] = [], sheets: JSX.Element[] = [];
  // en dos fábricas: caños en la columna de afuera y chapas en la de adentro, las dos en el patio de la fábrica 1
  const pCols = two ? Math.max(1, cols - 1) : cols;
  for (let c = 0; c < cols; c++) {
    const xp = colX(c, -1), xs = two ? cx0 - 1 - PL / 2 - 0.3 : colX(c, 1); // en dos fábricas: chapas contra el borde de adentro, con pasillo entre columnas
    if (two && c >= pCols) { for (let r = 0; r < sheetRows; r++) { const z = fz + 4 + SD / 2 + r * RS;
      sheets.push(<group key={`s${c}-${r}`} position={[xs, 0, z]} scale={IND}>{[-0.68, 0.68].map(o => (r ? [0] : [0, 1]).map(k => <group key={o + '-' + k}>
        <Sleepers x={0} y={k * 0.52} z={o} dep={1.2} />
        <SheetBundle p={[0, k * 0.52 + 0.16, o]} />
      </group>))}</group>); } continue; }
    for (let r = 0; r < pipeRows; r++) { const z = fz + 4 + PD / 2 + r * RP; const n = 4, dep = PD / IND;
      pipes.push(<group key={`p${c}-${r}`} position={[xp, yOf(xp), z]} scale={IND}>
        <Sleepers x={0} y={0} z={0} dep={dep + 0.3} />
        {Array.from({ length: n }, (_, i) => <PipeBundle key={i} p={[0, 0.16, -dep / 2 + (i + 0.5) * (PB_W + 0.06)]} />)}
        {(two ? r === 0 : (r + c) % 3 !== 2) && <><Sleepers x={0} y={0.16 + PB_H} z={0} dep={dep - 0.4} />
          {Array.from({ length: n - 1 }, (_, i) => <PipeBundle key={'b' + i} p={[0, 0.32 + PB_H, -dep / 2 + (i + 1) * (PB_W + 0.06)]} />)}</>}
      </group>); }
    if (!two) for (let r = 0; r < sheetRows; r++) { const z = fz + 4 + SD / 2 + r * RS; const nl = 2;
      sheets.push(<group key={`s${c}-${r}`} position={[xs, yOf(xs), z]} scale={IND}>{[-0.68, 0.68].map(o => Array.from({ length: nl }, (_, k) => <group key={o + '-' + k}>
        <Sleepers x={0} y={k * 0.52} z={o} dep={1.2} />
        <SheetBundle p={[0, k * 0.52 + 0.16, o]} />
      </group>))}</group>); }
  }
  const wallBlue = (len: number) => blueWallTex(Math.max(1, Math.round(len / 5)));
  // patio: el de la fábrica 1 a nivel de la calle; el de la fábrica 2 arriba de la loma, abierto donde sube la rampa
  const yardParts: [number, number, number, number, number][] = two
    ? [[-w / 2, rx0, fz, d / 2, 0], [rx1, w / 2, fz, d / 2, PH], [rx0, rx1, fz, rz0, PH]] : [[-w / 2, w / 2, fz, d / 2, 0]];
  const pdX = zw > 0 ? halls[0].x0 + 3 : halls[halls.length - 1].x1 - 2.2, pdY = yOf(pdX), nSt = Math.ceil(HL / 0.18);
  const laneLen = (x: number) => { const l = Math.min(14, A - 2); return two && x > 0 && x - 2.4 < rx1 + 0.3 ? Math.min(l, rz0 - fz - 1) : l; };
  return <>
    {/* galpones: dos almacenes gemelos separados por el pasillo central (o uno solo si es angosto). Cada uno sobre su base
        de hormigón con el piso a la altura de la caja del camión, como la Central; la fábrica 2 además sobre la loma */}
    <group position={[0, 0, bz]}>
      {halls.map((hl, k) => { const hw = hl.x1 - hl.x0, hx = (hl.x0 + hl.x1) / 2; const ds = hallDoors[k]; const gy = yOf(hx), flush = two && hx > 0, lift = flush ? 0 : HL;
        return <group key={'h' + k} position={[hx, gy + lift, 0]}>
          {lift > 0 && <Box p={[0, -lift / 2, 0]} s={[hw + 0.8, lift, bd + 0.8]} color={BASE} rough={0.92} />}
          <Round p={[0, 0.3, 0]} s={[hw + 0.8, 0.6, bd + 0.8]} rad={0.25} color="#E3E8F0" />
          <Box p={[0, h / 2, -bd / 2]} s={[hw, h, 0.3]} map={wallBlue(hw)} rough={0.45} />
          {[-1, 1].map(s => <Box key={'sw' + s} p={[s * hw / 2, h / 2, 0]} s={[0.3, h, bd]} map={wallBlue(bd)} rough={0.45} />)}
          <Box p={[0, h / 2, bd / 2]} s={[hw, h, 0.3]} map={whiteWallTex(Math.max(2, Math.round(hw / 3)))} rough={0.5} />
          <Box p={[0, h - 0.4, bd / 2 + 0.22]} s={[hw + 0.4, 0.8, 0.16]} color="#3A6CE0" cast={false} />
          {[-1, 1].map(s => <Box key={'zs' + s} p={[s * (hw / 2 + 0.2), 0.45, 0]} s={[0.12, 0.9, bd + 0.3]} color={SLAB} cast={false} />)}
          {/* ventanales altos a los costados (luz natural del galpón) */}
          {!flush && <>
            {[-1, 1].map(s => <Box key={'cl' + s} p={[s * (hw / 2 + 0.17), h - 2.2, 0]} s={[0.06, 1.1, Math.max(2, bd - 5)]} color="#A9C3F5" cast={false} />)}
            <GableRoof w={hw} d={bd} h={h} />
          </>}
          {flush && (() => { // fábrica 2: un solo galpón hasta la calle (pedido del usuario: que se vea unido), con un solo techo
            // que cubre también la entrada: la rampa sube bajo techo hasta el portón, como una bahía de carga cubierta
            const zf = az1 - bz, D2 = zf + bd / 2, zc = (zf - bd / 2) / 2, xa = ax0 - hx, aw = hw / 2 - xa, za = (bd / 2 + zf) / 2, ad = zf - bd / 2;
            const white = (len: number) => whiteWallTex(Math.max(2, Math.round(len / 3)));
            return <>
              <Round p={[xa + aw / 2, 0.3, za]} s={[aw + 0.8, 0.6, ad + 0.8]} rad={0.25} color="#E3E8F0" />
              <Box p={[hw / 2, h / 2, za]} s={[0.3, h, ad]} map={wallBlue(ad)} rough={0.45} />
              <Box p={[xa, h / 2, za]} s={[0.3, h, ad]} map={white(ad)} rough={0.5} />
              <Box p={[xa + aw / 2, h / 2, zf]} s={[aw, h, 0.3]} map={white(aw)} rough={0.5} />
              <Box p={[xa + aw / 2, h - 0.4, zf + 0.22]} s={[aw + 0.4, 0.8, 0.16]} color="#3A6CE0" cast={false} />
              <Box p={[hw / 2 + 0.17, h - 2.2, zc]} s={[0.06, 1.1, D2 - 5]} color="#A9C3F5" cast={false} />
              <Box p={[-hw / 2 - 0.17, h - 2.2, 0]} s={[0.06, 1.1, Math.max(2, bd - 5)]} color="#A9C3F5" cast={false} />
              <Box p={[xa + aw / 2, h - 2.2, zf + 0.17]} s={[Math.max(2, aw - 6), 1.1, 0.06]} color="#A9C3F5" cast={false} />
              <group position={[0, 0, zc]}><SplitRoof w={hw} d={D2} h={h} xa={xa} zt={bd / 2 - zc} /></group>
            </>; })()}
          {ds.length > 0 && <group position={[(ds[0] + ds[ds.length - 1]) / 2 - hx, 0, 0]}><DockCanopy w={ds[ds.length - 1] - ds[0] + 5.2} d={bd} h={h} /></group>}
        </group>; })}
      {/* pasillo central: calzada de hormigón con línea amarilla al medio (a nivel de la calle) */}
      {G > 0 && <>
        <Plane p={[0, 0.03, 0]} s={[G - 0.6, bd + 0.8]} color="#D3D7DD" lam />
        {Array.from({ length: Math.max(1, Math.floor(bd / 3)) }, (_, i) => <Box key={'pd' + i} p={[0, 0.045, -bd / 2 + 1.5 + i * 3]} s={[0.14, 0.02, 1.6]} color={PAL.yellow} cast={false} recv={false} />)}
      </>}
      {/* muelles: marco, portón seccional, topes y rampa niveladora (a la altura de la caja, sobre un bloque de hormigón) */}
      {doors.map((x, i) => { const open = x === box || x === flat; const Lk = (HL + 0.36) / K;
        return <group key={'d' + i} position={[x, yOf(x) + HL + 0.36, bd / 2]} scale={K}>
          <Box p={[0, 4.35, 0.32]} s={[4.5, 0.55, 0.5]} color={PAL.blue} />
          {[-1, 1].map(s => <Box key={s} p={[s * 2.05, 2.2, 0.32]} s={[0.42, 4.4, 0.5]} color={PAL.blue} />)}
          {[-1, 1].map(s => <Box key={'sh' + s} p={[s * 1.78, 2.4, 0.72]} s={[0.18, 3.4, 0.44]} color="#55607A" cast={false} />)}
          <Box p={[0, 4.02, 0.72]} s={[3.7, 0.22, 0.44]} color="#55607A" cast={false} />
          {open ? <>
            <Box p={[0, 2.0, 0.22]} s={[3.6, 4.0, 0.05]} color="#2A3242" cast={false} />
            <Box p={[0, 3.72, 0.3]} s={[3.6, 0.56, 0.12]} color="#C7D0DE" cast={false} />
          </> : <>
            <Box p={[0, 2.0, 0.22]} s={[3.6, 4.0, 0.06]} color="#C7D0DE" cast={false} />
            {[0.8, 1.6, 2.4, 3.2].map(y => <Box key={y} p={[0, y, 0.26]} s={[3.6, 0.05, 0.02]} color="#A9B5C6" cast={false} />)}
          </>}
          <Box p={[0, (0.144 - Lk) / 2, 1.05]} s={[3.6, Lk + 0.144, 1.7]} color="#D3DAE5" />
          <Box p={[0, 0.16, 1.05]} s={[2.4, 0.03, 1.6]} color="#AEB8C7" cast={false} />
          {[-1.55, 1.55].map(s => <Box key={'yb' + s} p={[s, -0.42, 1.93]} s={[0.4, 0.9, 0.22]} color="#1F2937" cast={false} />)}
        </group>; })}
      {/* portón grande de la fábrica 2: adonde llega la rampa (se entra con vehículos al nivel de la loma) */}
      {two && <group position={[gateX, PH, bd / 2]}>
        {[-1, 1].map(s => <Box key={'gc' + s} p={[s * (GW / 2 + 0.35), (GH + 0.7) / 2, 0.35]} s={[0.7, GH + 0.7, 0.6]} color={PAL.blue} />)}
        <Box p={[0, GH + 0.35, 0.35]} s={[GW + 1.4, 0.7, 0.6]} color={PAL.blue} />
        <Box p={[0, GH / 2, 0.2]} s={[GW, GH, 0.1]} color="#D5DBE3" cast={false} />
        {Array.from({ length: Math.floor(GH / 0.6) }, (_, k) => <Box key={'gr' + k} p={[0, 0.6 * (k + 1), 0.26]} s={[GW, 0.05, 0.02]} color="#AEB8C5" cast={false} />)}
        <Round p={[0, GH + 1.0, 1.4]} s={[GW + 2, 0.22, 2.6]} rad={0.08} color="#F7F9FC" />
        {[-1, 1].map(s => <Cyl key={'gb' + s} p={[s * (GW / 2 + 1.0), 0.6, 1.3]} r={0.16} h={1.2} color={PAL.yellow} seg={12} cast={false} />)}
      </group>}
      {/* puerta de personal con alero, descanso y escalera hasta el nivel del piso */}
      <group position={[pdX, pdY + HL, bd / 2]}>
        <Box p={[0, 1.38, 0.22]} s={[1.15, 2.3, 0.08]} color={PAL.blueDark} cast={false} />
        <Box p={[0, 2.75, 0.75]} s={[1.9, 0.1, 1.2]} color={SLAB} />
        <Box p={[0, (0.58 - HL) / 2, 0.85]} s={[1.9, HL + 0.58, 1.4]} color={BASE} rough={0.92} />
        {Array.from({ length: nSt }, (_, k) => { const top = HL + 0.58 - (k + 1) * 0.18; return top > 0.01 && <Box key={'st' + k} p={[0.95 + (k + 0.5) * 0.3, top / 2 - HL, 0.85]} s={[0.3, top, 1.3]} color="#D4D9E0" cast={false} />; })}
      </group>
    </group>
    {/* patio de maniobra y acopio */}
    {yardParts.filter(([a, b, c, e]) => b - a > 0.1 && e - c > 0.1).map(([a, b, c, e, y]) => <mesh key={'yd' + a + c} position={[(a + b) / 2, y + 0.025, (c + e) / 2]} rotation={[-Math.PI / 2, 0, 0]} scale={[b - a, e - c, 1]} receiveShadow>
      <planeGeometry args={[1, 1]} />
      <meshLambertMaterial color="#D3D7DD" />
    </mesh>)}
    {two && <>
      {/* loma de la fábrica 2: el terreno sube; muro de contención gris detrás de la rampa y a su costado */}
      <Box p={[(rx0 + w / 2) / 2, PH / 2, (rz0 - d / 2) / 2]} s={[w / 2 - rx0, PH, rz0 + d / 2]} color={CONC} rough={0.9} />
      <Box p={[(rx1 + w / 2) / 2, PH / 2, (rz0 + d / 2) / 2]} s={[w / 2 - rx1, PH, d / 2 - rz0]} color={CONC} rough={0.9} />
      {/* subida: rampa maciza de asfalto gris, al lado del pasillo, del lado de la fábrica 2 (sin líneas: pedido del usuario) */}
      <mesh geometry={rampGeo(rz0, d / 2, PH, rx1 - rx0)} position={[rx1, 0, 0]} rotation={[0, -Math.PI / 2, 0]} material={RAMP_MAT} castShadow receiveShadow />
      {/* parapetos en el borde de la loma: hacia la calle y hacia el patio de la fábrica 1 */}
      <Round p={[(rx1 + w / 2) / 2, PH + 0.45, d / 2 - 0.25]} s={[w / 2 - rx1, 0.9, 0.5]} rad={0.16} color="#F7F9FC" />
      <Round p={[rx0 + 0.25, PH + 0.45, (fz + rz0) / 2]} s={[0.5, 0.9, rz0 - fz]} rad={0.16} color="#F7F9FC" />
    </>}
    {(two ? [-1] : [-1, 1]).map(s => <Round key={'cb' + s} p={[s * (w / 2 - 0.25), yOf(s) + 0.2, yardZ]} s={[0.5, 0.4, A]} rad={0.16} color="#F7F9FC" cast={false} />)}
    {/* demarcación: carriles de cada muelle y recuadros de los acopios */}
    {doors.map((x, i) => { const ll = laneLen(x); return <group key={'ln' + i}>{[-2.4, 2.4].map(s => <Box key={s} p={[x + s, yOf(x) + 0.045, fz + 0.5 + ll / 2]} s={[0.16, 0.02, ll]} color={PAL.yellow} cast={false} recv={false} />)}</group>; })}
    {cols > 0 && (two ? [-1] : [-1, 1]).map(s => { const a = s < 0 ? x0 : cx1 + 1, b = s < 0 ? cx0 - 1 : w / 2 - 1.5; const z0 = fz + 3.4, z1 = two ? d / 2 - 1.2 : fz + A - 1; const y = yOf(s) + 0.045;
      return <group key={'zn' + s}>
        {[z0, z1].map(z => <Box key={z} p={[(a + b) / 2, y, z]} s={[b - a, 0.02, 0.16]} color={PAL.yellow} cast={false} recv={false} />)}
        {[a, b].map(x => <Box key={x} p={[x, y, (z0 + z1) / 2]} s={[0.16, 0.02, z1 - z0]} color={PAL.yellow} cast={false} recv={false} />)}
      </group>; })}
    {pipes}{sheets}
  </>;
}

/** Camión playo (tractor azul ALAS y caja abierta) cargado con atados de caños. Unidades del modelo (se escala TOY). */
function FlatbedTruck({ rig = false, load = true }: { rig?: boolean; load?: boolean }) {
  return <><Batch>
    <Box p={[0, 0.82, 4.3]} s={[1.05, 0.28, 8.2]} color={PAL.dark} />
    <Box p={[0, 1.2, 3.1]} s={[2.45, 0.2, 6.2]} color="#3A4352" />
    {[-1, 1].map(s => <Box key={s} p={[s * 1.2, 1.38, 3.1]} s={[0.08, 0.18, 6.2]} color="#55607A" cast={false} />)}
    <Box p={[0, 2.0, 6.25]} s={[2.45, 1.4, 0.14]} color="#55607A" />
    {!rig && [[1.5, true], [2.8, true], [7.9, false]].map(([z, dual]) => [-1, 1].map(s => <Cyl key={`${z}${s}`} p={[s * 1.02, 0.56, z as number]} r={0.56} h={dual ? 0.7 : 0.42} rot={[0, 0, Math.PI / 2]} color={PAL.tire} rough={0.95} seg={16} />))}
    <group position={[0, 0, 7.85]}>
      <Round p={[0, 2.25, 0]} s={[2.45, 2.7, 2.2]} rad={0.35} color={PAL.blue} />
      <Box p={[0, 2.78, 1.11]} s={[2.1, 1.0, 0.04]} color="#1C2333" cast={false} />
      {[-1, 1].map(s => <Box key={s} p={[s * 1.23, 2.8, 0.3]} s={[0.03, 0.9, 1.05]} color="#1C2333" cast={false} />)}
      <Box p={[0, 1.12, 1.1]} s={[2.4, 0.4, 0.2]} color="#E6EBF2" />
      {[-0.92, 0.92].map(x => <Box key={x} p={[x, 1.62, 1.12]} s={[0.34, 0.24, 0.05]} color="#FFFFFF" emissive="#FFF4D0" cast={false} />)}
    </group>
    {/* carga: dos filas de atados de caños a lo largo de la caja, dos niveles (medidas del modelo: /TOY) */}
    {load && <group scale={1 / TOY}>
      {[0, 1].map(k => [-1, 1].map(s => <group key={`${k}${s}`} position={[s * 0.5, 1.3 * TOY + k * (PB_H + 0.04), 3.1 * TOY]} rotation={[0, Math.PI / 2, 0]}><PipeBundle p={[0, 0, 0]} len={5.6} /></group>))}
    </group>}
  </Batch>
  {rig && <>{[1.5, 2.8].map(z => [-1.02, 1.02].map(x => <LiveWheel key={x + '/' + z} p={[x, 0, z]} dual />))}
    {[-1.02, 1.02].map(x => <LiveWheel key={'f' + x} p={[x, 0, 7.9]} steer />)}</>}
  </>;
}

/* ───────── Descarga en la fábrica (pedido del usuario, 9 dic 2026) ─────────
 * Ciclo ilustrativo (solo DEMO): entra un camión playo desde la calle, pasa el muelle y retrocede doblando hasta
 * atracar; el autoelevador le saca primero el atado de chapas (de arriba) y lo lleva a la estiba de chapas, después el
 * de caños a la de caños; el camión sale a la calle. Lo maneja maneuver.ts (curvas, marcha atrás, giros, horquilla). */
const FORK_Z = 3.4, FORK0 = 0.38, BATTEN = 0.12, OFF = 1.4; // OFF: corrimiento lateral de la carga sobre el playo // horquilla: centro adelante del autoelevador, altura mínima, tacos
const forkLift = (top: number) => top / TOY - 0.19;
function CargoBundle({ kind }: { kind: 'pipe' | 'sheet' }) {
  return <group scale={IND}>
    {[-0.36, 0.36].map(t => <Box key={t} p={[t * PIPE_L, BATTEN / IND / 2, 0]} s={[0.22, BATTEN / IND, kind === 'pipe' ? PB_W + 0.2 : 1.3]} color={SLEEPER} cast={false} />)}
    {kind === 'pipe' ? <PipeBundle p={[0, BATTEN / IND, 0]} /> : <SheetBundle p={[0, BATTEN / IND, 0]} />}
  </group>;
}
function FactoryOps({ w, d, lv }: { w: number; d: number; lv: number }) {
  const L = factoryLayout(w, d, lv); const { fz, A, cx0, flat, two } = L; const FX = flat as number;
  const P = useMemo(() => {
    const PD = 4 * (PB_W + 0.06) * IND, SD = 2.56 * IND, RP = 4.6 * IND, RS = 4.4 * IND;
    const pipeRows = Math.max(1, Math.min(2, Math.floor((A - 5.2 - PD) / RP) + 1)), sheetRows = Math.max(1, Math.min(2, Math.floor((A - 5.2 - SD) / RS) + 1));
    const xp = -(w / 2 - 1.5 - PL / 2), rp = pipeRows - 1, zp = fz + 4 + PD / 2 + rp * RP;
    const pipeTop = IND * ((two ? rp === 0 : rp % 3 !== 2) ? 0.32 + 2 * PB_H : 0.16 + PB_H);
    // chapas: en dos fábricas, columna de adentro del acopio; si no, sobre la estiba de caños de adelante
    const xs = two ? cx0 - 1 - PL / 2 - 0.3 : xp, rs = two ? sheetRows - 1 : rp, zs = two ? fz + 4 + SD / 2 + rs * RS : zp;
    const sheetTop = two ? IND * ((rs ? 0 : 0.52) + 0.16 + 0.34 + 0.06) : pipeTop + IND * PB_H + BATTEN;
    const C = { x: FX, z: fz + DOCK_GAP, h: 0 }, zb = C.z + 3.1 * TOY;
    const bed = 1.3 * TOY, pipeBase = bed, sheetBase = bed + BATTEN + IND * PB_H;
    // los atados van corridos hacia el lado del autoelevador (OFF): así el mástil queda afuera de la caja al levantarlos
    const Pk = { x: FX - OFF - FORK_Z, z: zb, h: Math.PI / 2 }, S = { x: Pk.x - 3.4, z: zb, h: Math.PI / 2 };
    const LZ = fz + Math.min(19.5, A - 3), sp = 3.2;
    const trip = (ev: string, base: number, tx: number, tz: number, top: number): Step[] => [
      { k: 'fork', T: 2.2, y: base + 0.1 }, { k: 'move', T: 3, to: Pk }, { k: 'fork', T: 0.4, y: base + BATTEN }, { k: 'mark', ev: ev + ':pick' },
      { k: 'fork', T: 1.2, y: base + 0.35 }, { k: 'move', T: 3, to: S, rev: true }, { k: 'fork', T: 1.8, y: 0.6 },
      { k: 'turn', T: 1.8, h: 0 }, { k: 'move', T: 3, to: { x: S.x, z: LZ, h: 0 } }, { k: 'turn', T: 1.8, h: -Math.PI / 2 },
      { k: 'move', T: Math.max(2, Math.abs(S.x - tx) / sp), to: { x: tx, z: LZ, h: -Math.PI / 2 } }, { k: 'turn', T: 1.8, h: Math.PI },
      { k: 'fork', T: 1.6, y: top + 0.3 }, { k: 'move', T: 2.6, to: { x: tx, z: tz + FORK_Z, h: Math.PI } }, { k: 'fork', T: 0.8, y: top + BATTEN }, { k: 'mark', ev: ev + ':drop' },
      { k: 'fork', T: 0.4, y: top + 0.05 }, { k: 'move', T: 2.6, to: { x: tx, z: LZ, h: Math.PI }, rev: true }, { k: 'fork', T: 1, y: FORK0 },
      { k: 'turn', T: 1.8, h: Math.PI / 2 }, { k: 'move', T: Math.max(2, Math.abs(S.x - tx) / sp), to: { x: S.x, z: LZ, h: Math.PI / 2 } }, { k: 'turn', T: 1.8, h: Math.PI },
      { k: 'move', T: 3, to: { x: S.x, z: zb, h: Math.PI } }, { k: 'turn', T: 1.8, h: Math.PI / 2 },
    ];
    // camión: entra por el carril de la calle, pasa el muelle y retrocede doblando hasta atracar; al final sale
    const ZL = d / 2 + 4.5, A0 = { x: w / 2 + 2, z: ZL, h: -Math.PI / 2 }, B = { x: FX - 8, z: fz + 21.5, h: -Math.PI / 2 - 0.1 };
    const arrive: Step[] = [{ k: 'move', T: 9, to: B, bend: 0.35 }, { k: 'wait', T: 1.2 }, { k: 'move', T: 8, to: C, rev: true, bend: 0.5 }];
    const tArr = 9 + 1.2 + 8 + 0.8;
    const fork = maneuver(S, FORK0, [{ k: 'wait', T: tArr }, ...trip('s', sheetBase, xs, zs, sheetTop), ...trip('p', pipeBase, xp, zp, pipeTop)]);
    const truck = maneuver(A0, 0, [...arrive, { k: 'wait', T: fork.T - tArr + 0.8 }, { k: 'move', T: 8, to: { x: FX - 14, z: ZL, h: -Math.PI / 2 } }, { k: 'move', T: 6, to: { x: -w / 2 - 6, z: ZL, h: -Math.PI / 2 } }]);
    return { fork, truck, T: truck.T + 3, rest: { s: { base: sheetBase }, p: { base: pipeBase } }, drop: { s: { x: xs, z: zs, base: sheetTop }, p: { x: xp, z: zp, base: pipeTop } } };
  }, [w, d, lv]); // eslint-disable-line react-hooks/exhaustive-deps
  const fl = useRef<THREE.Group>(null), lift = useRef<THREE.Group>(null), tk = useRef<THREE.Group>(null);
  const bs = { s: useRef<THREE.Group>(null), p: useRef<THREE.Group>(null) };
  useFrame(() => {
    const t = ((simNow() % P.T) + P.T) % P.T; const F = P.fork.at(t), Tk = P.truck.at(t);
    const fade = Math.min(1, t / 1, Math.max(0, (P.truck.T - t) / 1.5));
    const G = fl.current; if (G) { G.position.set(F.x, 0, F.z); G.rotation.y = F.h; }
    if (lift.current) lift.current.position.y = forkLift(F.fork);
    const T = tk.current; if (T) { T.position.set(Tk.x, 0, Tk.z); T.rotation.y = Tk.h; T.scale.setScalar(TOY * Math.max(0.001, fade)); T.visible = fade > 0.002; rigTruck(T, Tk.x, Tk.z, Tk.h, TOY); }
    for (const k of ['s', 'p'] as const) {
      const g = bs[k].current; if (!g) continue; const tp = P.fork.when(k + ':pick'), td = P.fork.when(k + ':drop');
      if (t < tp) { // sobre el camión (sigue al camión mientras entra)
        const base = P.rest[k].base; g.position.set(Tk.x + Math.sin(Tk.h) * 3.1 * TOY - Math.cos(Tk.h) * OFF, base, Tk.z + Math.cos(Tk.h) * 3.1 * TOY + Math.sin(Tk.h) * OFF); g.rotation.y = Tk.h - Math.PI / 2; g.visible = fade > 0.2;
      } else if (t < td) { g.position.set(F.x + Math.sin(F.h) * FORK_Z, F.fork - BATTEN, F.z + Math.cos(F.h) * FORK_Z); g.rotation.y = F.h; g.visible = true; }
      else { const D = P.drop[k]; g.position.set(D.x, D.base, D.z); g.rotation.y = Math.PI; g.visible = true; }
    }
  });
  return <>
    <group ref={tk} scale={TOY}><FlatbedTruck rig load={false} /></group>
    <group ref={fl} scale={TOY}><ForkliftModel liftRef={lift} driver beacon /></group>
    <group ref={bs.s}><CargoBundle kind="sheet" /></group>
    <group ref={bs.p}><CargoBundle kind="pipe" /></group>
  </>;
}

/** Cartel del almacén de fábrica: mismo lenguaje que el de los depósitos, pero mínimo (ícono, tipo y nombre).
 *  Sin unidades ni alertas: la fábrica no tiene stock cargado en el sistema, y no se inventan datos. */
function FactoryPin({ p, name, mode }: { p: PlanProp; name: string; mode: 'demo' | 'real' }) {
  const { bz, h, bd, HL, PH } = factoryLayout(p.w, p.d, propLevel(p)); const st = factoryStock(mode);
  return <CrispHtml position={[0, HL + PH + h + bd * 0.06 + 6, bz]} zIndexRange={[40, 0]}><Pop crisp origin="bottom center" items={false} className="pointer-events-none">
    <MapTag icon={<FactoryIcon size={17} />} over="Almacén de fábrica" name={name} demo={!!st}
      stats={st ? <><TagStat v={<b className="text-ink-900">{st.units.toLocaleString('es-PY')} u.</b>} />{st.over > 0 && <TagStat dot="bg-amber-400" v={`${st.over} sobrestock`} />}{st.crit > 0 && <TagStat dot="bg-red-500" v={`${st.crit} críticos`} />}</> : <TagStat v="Sin datos" />} />
  </Pop></CrispHtml>;
}

/** Vehículos del almacén de fábrica: camión ALAS en un muelle, playo con caños en otro y montacargas trabajando. */
function FactoryFleet({ w, d, lv = 0, demo = false }: { w: number; d: number; lv?: number; demo?: boolean }) {
  const { fz, A, trucks, zw, cx0, cx1, yOf, box, flat, two: up } = factoryLayout(w, d, lv);
  const ops = demo && flat !== null && zw > 0; // DEMO: el playo y el autoelevador de caños pasan a ser el ciclo animado
  // los que trabajan circulan por el carril del frente, delante de los camiones (si el patio no da, no se ponen)
  const lane = fz + A - 2.4, work = !trucks || A >= 18;
  return <>
    {trucks && box !== undefined && <group position={[box, yOf(box), fz + DOCK_GAP]} scale={TOY}><TruckModel brand="alas" carrier="ALAS" doorsOpen /></group>}
    {ops ? <FactoryOps w={w} d={d} lv={lv} /> : flat !== null && <group position={[flat, yOf(flat), fz + DOCK_GAP]} scale={TOY}><FlatbedTruck /></group>}
    {/* montacargas con un atado de caños, saliendo del acopio de caños hacia los muelles */}
    {work && !ops && <group position={[cx0 + 2.4, yOf(cx0 + 2.4), lane]} rotation={[0, Math.PI / 2, 0]} scale={TOY}>
      <ForkliftModel driver beacon />
      <group position={[0, 0.22, 1.75]} scale={IND / TOY}><PipeBundle p={[0, 0, 0]} len={4.4} /></group>
    </group>}
    {/* montacargas con un atado de chapas, saliendo del acopio de chapas hacia los muelles */}
    {work && zw > 0 && !up && <group position={[cx1 - 2.4, yOf(cx1 - 2.4), lane]} rotation={[0, -Math.PI / 2, 0]} scale={TOY}>
      <ForkliftModel driver beacon />
      <group position={[0, 0.22, 1.75]} scale={IND / TOY}><SheetBundle p={[0, 0, 0]} len={4.4} w={1.0} /></group>
    </group>}
    {/* montacargas estacionado en la vereda de la fachada, frente al acopio de caños */}
    {zw > 0 && <group position={[-w / 2 + 8, yOf(-w / 2 + 8), fz + 1.8]} rotation={[0, -Math.PI / 2, 0]} scale={TOY}><ForkliftModel /></group>}
  </>;
}

/** Muralla de ladrillo visto con coronamiento, pilares cada ~12 y un portón abierto donde la cruza una calle. */
const WALL_H = 3.0, WALL_T = 0.55;
function Wall({ p, plan }: { p: PlanProp; plan: SitePlan }) {
  const half = p.w / 2; const gaps = wallGaps(p, plan);
  const segs: [number, number][] = []; let a = -half;
  for (const [g0, g1] of gaps) { if (g0 > a) segs.push([a, g0]); a = Math.max(a, g1); }
  if (a < half) segs.push([a, half]);
  const gray = p.finish === 'gris'; const CAP = gray ? '#E4E7EC' : '#EFE7DD';
  // ladrillo: textura y blanco; gris: color plano de revoque (sin textura)
  const face = (len: number) => (gray ? { color: '#A9B0BB' } : { map: brickTex(Math.max(1, Math.round(len / 3))), color: '#FFFFFF' });
  const pier = (x: number, k: string, big = false) => { const s = big ? 1.3 : 0.95, hh = big ? WALL_H + 0.7 : WALL_H + 0.25;
    return <group key={k}>
      <Box p={[x, hh / 2, 0]} s={[s, hh, s]} {...(gray ? { color: '#9CA4B0' } : face(3))} />
      <Round p={[x, hh + 0.12, 0]} s={[s + 0.3, 0.3, s + 0.3]} rad={0.1} color={CAP} />
    </group>; };
  return <>
    {segs.map(([x0, x1]) => { const len = x1 - x0, cx = (x0 + x1) / 2; const n = Math.max(0, Math.floor(len / 12) - 1);
      return <group key={x0}>
        <Box p={[cx, WALL_H / 2, 0]} s={[len, WALL_H, WALL_T]} {...face(len)} />
        <Round p={[cx, WALL_H + 0.1, 0]} s={[len, 0.24, WALL_T + 0.22]} rad={0.08} color={CAP} />
        {Array.from({ length: n }, (_, i) => pier(x0 + (len * (i + 1)) / (n + 1), 'q' + i))}
        {pier(x0, 'a')}{pier(x1, 'b')}
      </group>; })}
    {gaps.map(([g0, g1]) => <group key={'g' + g0}>
      {pier(g0, 'l', true)}{pier(g1, 'r', true)}
      {/* portón corredizo abierto: queda detrás del muro, del lado izquierdo de la abertura */}
      <group position={[g0 - (g1 - g0) / 2 - 0.4, 0, -WALL_T / 2 - 0.45]}>
        <Box p={[0, 2.5, 0]} s={[g1 - g0, 0.16, 0.12]} color="#4E5A6E" />
        <Box p={[0, 0.35, 0]} s={[g1 - g0, 0.16, 0.12]} color="#4E5A6E" />
        {Array.from({ length: Math.max(3, Math.round((g1 - g0) / 0.9)) }, (_, i) => <Box key={i} p={[-(g1 - g0) / 2 + ((g1 - g0) * (i + 0.5)) / Math.max(3, Math.round((g1 - g0) / 0.9)), 1.42, 0]} s={[0.09, 2.2, 0.09]} color="#5B6679" cast={false} />)}
      </group>
    </group>)}
  </>;
}

/* ───────── Bobinas de chapa (pedido del usuario, 6 dic 2026, con fotos de referencia) ─────────
 * Bobinas galvanizadas acostadas, con el ojo a la vista, en filas sobre cunas de madera; en la fila del medio
 * algunas montadas encima, entre dos de abajo. Se pueden poner sobre el pasto. Sin exagerar: hasta 3 filas. */
const COIL_R = 0.78 * 1.35, COIL_W = 1.05 * 1.35, COIL_EYE = 0.32 * 1.35; // bobinas 35 % más grandes (9 dic 2026)
function Coil({ p }: { p: [number, number, number] }) {
  return <group position={p}>
    <Cyl p={[0, 0, 0]} r={COIL_R} h={COIL_W} rot={[Math.PI / 2, 0, 0]} seg={20} color={ZINC} />
    <Cyl p={[0, 0, 0]} r={COIL_EYE} h={COIL_W + 0.02} rot={[Math.PI / 2, 0, 0]} seg={14} color="#5B6576" cast={false} />
    {[-0.3, 0.3].map(t => <Cyl key={t} p={[0, 0, t * COIL_W]} r={COIL_R + 0.012} h={0.05} rot={[Math.PI / 2, 0, 0]} seg={20} color="#9FAAB8" cast={false} />)}
    <Box p={[0, 0, 0]} s={[0.06, 2 * COIL_R + 0.03, COIL_W * 0.5]} color={STRAP} cast={false} />
  </group>;
}
function Coils({ w, d }: { w: number; d: number }) {
  const step = 2 * COIL_R + 0.18, rowStep = COIL_W + 1.3; const BASE = 0.32;
  const n = Math.max(1, Math.min(8, Math.floor((w - 0.6) / step))), rows = Math.max(1, Math.min(3, Math.floor((d - 0.6) / rowStep)));
  return <>{Array.from({ length: rows }, (_, r) => { const z = -((rows - 1) * rowStep) / 2 + r * rowStep; const top = rows === 1 || r === Math.floor(rows / 2);
    return <group key={r}>
      {/* cunas: dos tirantes a lo largo de la fila */}
      {[-1, 1].map(s => <Box key={s} p={[0, BASE / 2, z + s * COIL_W * 0.3]} s={[n * step, BASE, 0.24]} color={SLEEPER} cast={false} />)}
      {Array.from({ length: n }, (_, i) => <Coil key={i} p={[-((n - 1) * step) / 2 + i * step, BASE + COIL_R - 0.12, z]} />)}
      {top && n >= 2 && Array.from({ length: Math.floor(n / 2) }, (_, i) => <Coil key={'t' + i} p={[-((n - 1) * step) / 2 + (2 * i + 0.5) * step, BASE + COIL_R - 0.12 + Math.sqrt(4 * COIL_R * COIL_R - step * step / 4), z]} />)}
    </group>; })}</>;
}
