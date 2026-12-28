/* Construcciones propias del predio que no son depósitos (6 dic 2026, a pedido del usuario): edificio corporativo,
 * almacén de fábrica y muralla de ladrillo visto con su portón. Se ubican desde el editor del plano (plan.props).
 * Mismo lenguaje maqueta que los depósitos (remates blancos redondeados, colores planos), pero cada uno se distingue:
 * el corporativo por sus bandas de vidrio y la muralla por el ladrillo (o gris, revocada).
 * El almacén de fábrica (rehecho a pedido del usuario, 6 dic 2026) es un galpón nuevo con muelles al frente y, delante,
 * su patio: camiones en los muelles, montacargas trabajando, atados de caños galvanizados y atados de chapas.
 * El pasto (pedido del usuario, 6 dic 2026) es un cantero verde plano con cordón blanco, sin árboles.
 * Medidas de escena, no reales. Lo construido y el acopio se fusionan con <Batch>; los vehículos llevan su propio Batch. */
import { useAlmacenBloqueado } from '../data/tareas';
import * as THREE from 'three';
import type { Dataset, PlanProp, SitePlan } from '../domain/types';
import { dispatcher, keepAhead, simTrucks } from './dispatch';
import { Batch, stdMat } from './batch';
import { CrispHtml } from './crisp';
import { Box, ChassisKit, Cyl, groundOrder, ForkliftModel, HeadLights, LiveWheel, PAL, Plane, REG, Round, TruckCab, TruckModel, rigForklift, rigTruck, setHeadOn } from './models';
import { useFrame } from '@react-three/fiber';
import { simNow } from './sim';
import { live, truckNear } from './traffic';
import { plan as maneuver, type Step } from './maneuver';
import { Factory as FactoryIcon } from 'lucide-react';
import { MapTag } from './tag';
import { PfPiece, usePf, type PfModel } from './polyfork';
import { factoryStock } from '../domain/factory';
import { erpRowsOf, useErpStock } from '../data/erpStock';
import { useSitePcts } from '../ui/overview';
import { useCartelTareas } from '../data/tareasResumen';
import { blueWallTex, brickTex, metalRoofTex, whiteWallTex } from './textures';
import { memo, useEffect, useMemo, useRef } from 'react';
import { CROSS, DOCK_GAP, GATE, SPEED, END_IN, K, ROAD_Z, TOY, enclosure, factoryApron, mainProf, propBox, propLevel, propName, propRot, rounded, siteGeo, toLocal, toWorld, wallGaps } from './yard';
import { DockCanopy, GableRoof, GUTTER, PITCH, piecesGeo, Relief, Ribs, Seams, sideGutter, SPOUT, spoutPieces, spoutSpots, WaterTower, type Pz, type Spout } from './architecture';
import { TOY_FAB, TOY_ON, TOY_R, TP } from './toyTheme';
/** Estilo juguete: colores planos en lugar de texturas (fábrica y murallas). */
const blueP = (len: number) => (TOY_FAB ? { color: TP.blue, rough: TOY_R } : { map: blueWallTex(Math.max(1, Math.round(len / 5))), rough: 0.45 });
const whiteP = (len: number) => (TOY_FAB ? { color: TP.white, rough: TOY_R } : { map: whiteWallTex(Math.max(2, Math.round(len / 3))), rough: 0.5 });

const GLASS = '#B4BCC6', SLAB = '#F6F8FC';

/** Volúmenes que dan sombra en calidad baja (sombras pre-calculadas), en coordenadas del mundo. */
export function propShadows(plan: SitePlan): { x: number; z: number; w: number; d: number; h: number }[] {
  const box = (b: { x0: number; x1: number; z0: number; z1: number }, h: number) => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, w: b.x1 - b.x0, d: b.z1 - b.z0, h });
  return (plan.props ?? []).flatMap(p => {
    if (p.kind === 'corporativo') return [box(propBox(p), 12.2)];
    if (p.kind === 'tanque') return [{ x: p.x, z: p.z, w: 2.6, d: 2.6, h: 19 }];
    if (p.kind === 'muralla') { const r = propRot(p, plan), c = Math.cos(r), s = Math.sin(r); const cuts = wallGaps(p, plan); const out: ReturnType<typeof box>[] = []; let a = -p.w / 2;
      const seg = (u0: number, u1: number) => { if (u1 - u0 < 1) return; const u = (u0 + u1) / 2, len = u1 - u0; out.push({ x: p.x + u * c, z: p.z - u * s, w: Math.abs(c) > 0.5 ? len : WALL_T, d: Math.abs(c) > 0.5 ? WALL_T : len, h: WALL_H }); };
      for (const [g0, g1] of cuts) { seg(a, g0); a = Math.max(a, g1); } seg(a, p.w / 2); return out; }
    if (p.kind === 'fabrica') { // cada galpón con su altura (la fábrica 2 está en la loma), girado con el elemento
      const L = factoryLayout(p.w, p.d, propLevel(p)), r = propRot(p, plan), c = Math.cos(r), s = Math.sin(r), z0 = -p.d / 2, z1 = L.fz;
      return L.halls.map(hl => { const lx = (hl.x0 + hl.x1) / 2, lz = (z0 + z1) / 2, w = hl.x1 - hl.x0, d = z1 - z0, turn = Math.abs(s) > 0.5;
        return { x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c, w: turn ? d : w, d: turn ? w : d, h: L.yOf(lx) + L.h + 1.5 }; }); }
    return [];
  });
}

/** pins: cartel de cada almacén de fábrica (solo en la vista general, como los de los depósitos). Tocarlo selecciona
 *  'fab:<id>' (pedido del usuario, 10 dic 2026): la cámara se acerca a la fábrica y el panel muestra su tablero. */
export function Props({ plan, pins = false, mode = 'real', ds, onSelect, selected }: { plan: SitePlan; pins?: boolean; mode?: 'demo' | 'real'; ds?: Dataset; onSelect?: (k: string) => void; selected?: string | null }) {
  const ps = plan.props ?? []; if (!ps.length) return null;
  // piso gris dentro de las murallas (pedido del usuario, 9 dic 2026): el rectángulo que encierran; afuera queda blanco
  const enc = enclosure(plan);
  return <>
    {enc && <mesh position={[(enc.x0 + enc.x1) / 2, 0.006, (enc.z0 + enc.z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} scale={[enc.x1 - enc.x0, enc.z1 - enc.z0, 1]} receiveShadow renderOrder={groundOrder(0)} userData={{ noMerge: true }}>
      <planeGeometry args={[1, 1]} /><meshLambertMaterial color="#D3DEF8" />
    </mesh>}
    <PropsBatch ps={ps} plan={plan} live={mode === 'demo' && !!ds} />
    {ps.filter(p => p.kind === 'fabrica').map(p => <group key={'v' + p.id} position={[p.x, 0, p.z]} rotation={[0, propRot(p, plan), 0]}><FleetOf p={p} plan={plan} mode={mode} ds={ds} />
      {pins && <FactoryPin p={p} mode={mode} name={propName(p, ps).replace('Almacén de fábrica', 'Fábrica')} onClick={onSelect ? () => onSelect('fab:' + p.id) : undefined} />}</group>)}
    {/* ancla de la selección: la cámara vuela al centro de la fábrica elegida */}
    {ps.filter(p => p.kind === 'fabrica' && selected === 'fab:' + p.id).map(p => <group key={'sel' + p.id} position={[p.x, 0, p.z]} userData={{ noMerge: true }} ref={el => { if (el) REG.set('__sel', el); }} />)}
  </>;
}

/** Edificios y elementos fijos del predio, fusionados. Memorizado (12 dic 2026): mostrar u ocultar los carteles al entrar o
 *  salir de un depósito redibujaba Props entero y el Batch revisaba todas sus piezas en el cuadro del clic (~60 ms). */
const PropsBatch = memo(function PropsBatch({ ps, plan, live }: { ps: PlanProp[]; plan: SitePlan; live: boolean }) {
  /* Las piezas que llegan por red se piden ACÁ y no dentro de <Factory>: el <Batch> solo vuelve a fusionar cuando se redibuja quien
     lo contiene. Pedidas adentro, lo que llegaba tarde quedaba suelto, con una llamada de dibujo por pieza (28 dic 2026).
     Sello y nivelador van juntos: hasta que no están los dos no cambia nada y no se refusiona de más. */
  const cant = usePf('cantilever-rack'), shelter = usePf('dock-shelter'), lev = usePf('dock-leveller'); const dock = useMemo(() => (shelter && lev ? { shelter, lev } : null), [shelter, lev]);
  return <Batch>{[...ps].sort((a, b) => Number(b.kind === 'pasto') - Number(a.kind === 'pasto')).map(p => (
      <group key={p.id} position={[p.x, 0, p.z]} rotation={[0, propRot(p, plan), 0]}>
        {p.kind === 'corporativo' ? <Corporate w={p.w} d={p.d} /> : p.kind === 'fabrica' ? <Factory w={p.w} d={p.d} lv={propLevel(p)} live={live} pfCant={cant} pfDock={dock} /> : p.kind === 'pasto' ? <Grass w={p.w} d={p.d} /> : p.kind === 'tanque' ? <WaterTower p={[0, 0, 0]} /> : p.kind === 'bobinas' ? <Coils w={p.w} d={p.d} /> : p.kind === 'camiones' ? <ParkedTrucks w={p.w} d={p.d} /> : <Wall p={p} plan={plan} />}
      </group>))}
    </Batch>;
});
/** Techo del galpón de fábrica. El usuario pidió (12 dic 2026) que el techo ya no se abra al seleccionar la fábrica:
 *  queda siempre puesto, como Central y Luque. noMerge: va suelto para no refusionar el predio al entrar/salir. */
function Roof({ position, children }: { position?: [number, number, number]; children: React.ReactNode }) {
  return <group position={position} userData={{ noMerge: true }}>{children}</group>;
}
/** Camiones y montacargas de una fábrica (memorizado por el mismo motivo). */
const FleetOf = memo(function FleetOf({ p, plan, mode, ds }: { p: PlanProp; plan: SitePlan; mode: 'demo' | 'real'; ds?: Dataset }) {
  const access = useMemo(() => (mode === 'demo' ? factoryAccess(p, plan) : null), [mode, p, plan]);
  const place = useMemo(() => ({ x: p.x, z: p.z, rot: propRot(p, plan) }), [p, plan]);
  return <FactoryFleet w={p.w} d={p.d} lv={propLevel(p)} demo={mode === 'demo'} access={access} ds={ds} place={place} />;
});

/** Cantero de pasto: cordón blanco redondeado y césped verde suave, apenas elevado (no tapa las sombras). */
function Grass({ w, d }: { w: number; d: number }) {
  return <>
    <Round p={[0, 0.12, 0]} s={[w, 0.24, d]} rad={0.12} color="#F2F4F7" cast={false} />
    <Round p={[0, 0.2, 0]} s={[Math.max(0.5, w - 0.7), 0.2, Math.max(0.5, d - 0.7)]} rad={0.1} color="#BFE6CC" cast={false} />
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
const CONC = '#AEB5BF', BASE = '#A3B1CE', ASPH_M_ = new THREE.MeshStandardMaterial({ color: '#C6D3EE', roughness: 0.95 }); // rampa: gris claro (pedido del usuario)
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
  // pasillo entre las dos fábricas: con la fábrica 2 en la loma es más ancho (pedido del usuario, 10 dic 2026: ahí se
  // apilan caños); 7 m es lo más que entra sin perder un muelle ni una columna del acopio
  const G = w >= 40 ? (lv > 0 ? 7 : 4.5) : 0;
  const two = G > 0 && lv > 0, PH = two ? lv : 0; const yOf = (x: number) => (two && x > -G / 2 ? PH : 0);
  // ancho de cada acopio: una sola columna de estibas (pedido: sin exagerar). Con la fábrica 2 en la loma, todo el acopio
  // queda en el patio de la fábrica 1 (pedido del usuario): dos columnas, caños y chapas, si entran con sus 4 muelles
  const zw0 = clamp((w - 24) / 2, 0, PL + 2.4), zw = two ? clamp(w / 2 - G / 2 - 0.8 - 26.2 - 2.5, zw0, 2 * PL + 2.6) : zw0;
  const cx0 = -w / 2 + 1.5 + zw + (zw > 0 ? 1 : 0), cx1 = -cx0, cw = cx1 - cx0;
  // en la loma, la fábrica 2 deja atrás (lado largo de afuera) un corredor de 1,3 m para caminar, con baranda (pedido del usuario)
  // con la loma el pasillo es más ancho (pedido del usuario, 10 dic 2026): se ensancha 5 m a costa de la fábrica 2 y queda a
  // la altura de la loma; la rampa gris del portón se ensancha hasta cubrir también la boca del pasillo
  const H1 = two ? G / 2 + 5 : G / 2;
  const halls = G ? [{ x0: -w / 2, x1: -G / 2 }, { x0: H1, x1: two ? w / 2 - 1.3 : w / 2 }] : [{ x0: -w / 2, x1: w / 2 }];
  const seg = (a: number, b: number, max: number) => { const L = b - a; if (L < 5) return []; const n = Math.max(1, Math.min(max, Math.floor(L / 6.5))); return Array.from({ length: n }, (_, i) => a + (L * (i + 0.5)) / n); };
  const hallDoors = halls.map(hl => seg(Math.max(cx0, hl.x0 + 0.8), Math.min(cx1, hl.x1 - 0.8), G ? (two ? 4 : 3) : 5));
  // fábrica 2 (pedido del usuario): solo almacena bobinas y chapas adentro. Sin muelles ni camiones: el galpón está al ras de
  // la cima de la loma y se entra únicamente por la rampa gris ancha, al lado del pasillo, hasta un portón grande.
  // El galpón ocupa el resto de la loma: se amplía hacia la calle al costado de la rampa (ax0..w/2, fz..az1)
  const RW = clamp((w / 2 - H1) * 0.4, 9, 18); // ancho de la rampa (pedido del usuario: bien ancha, con el portón casi del mismo ancho)
  const rx0 = two ? -G / 2 + 0.45 : G / 2 - 0.5, rx1 = H1 - 0.5 + RW, rz0 = d / 2 - Math.min(15, A - 2), GW = RW - 3, GH = Math.min(7.2, h - 2.6), gateX = (Math.max(H1, rx0) + rx1) / 2;
  const ax0 = rx1 + 0.6, az1 = d / 2 - 1.2;
  if (two) hallDoors[1] = [];
  const doors = hallDoors.flat();
  // camiones en los muelles: el ALAS en la fábrica 2 y el playo en la fábrica 1 (si hay lugar)
  const trucks = A >= 13.5, both = hallDoors.length === 2 && hallDoors.every(x => x.length), mid = Math.floor(doors.length / 2);
  // con 4 muelles el ALAS va al último: queda uno libre entre él y el playo, así el autoelevador descarga sin rozarlo
  const box: number | undefined = trucks ? (both ? hallDoors[1][0] : doors.length >= 4 ? doors[doors.length - 1] : doors[mid]) : undefined;
  const flat = trucks && doors.length >= 2 ? (both ? hallDoors[0][hallDoors[0].length - 1] : doors[mid - 1]) : null;
  // portón de largos (pedido del usuario, 10 dic 2026: que entren caños y chapas a la fábrica entre camión y camión): el
  // muelle libre más cercano al acopio se ensancha para que pase de través un atado de 7,5 m; se corre lo justo para no
  // pisar el marco del muelle de al lado ni la puerta de personal. Medidas del marco en unidades del muelle (× K)
  const lg = (() => { if (!trucks || zw <= 0) return null;
    const i = doors.findIndex(x => x !== box && x !== flat); if (i < 0) return null;
    const hk = halls.findIndex(q => doors[i] > q.x0 && doors[i] < q.x1), hl = halls[hk], xs = hallDoors[hk], j = xs.indexOf(doors[i]);
    const Wk = (PL + 0.9) / K, HO = (Wk / 2 + 0.46) * K, FO = 2.26 * K;
    const a = j > 0 ? xs[j - 1] + FO : hl.x0 + (hk === 0 ? 8 : 0.8), b = j < xs.length - 1 ? xs[j + 1] - FO : hl.x1 - 0.8;
    return b - a < 2 * HO ? null : { i, x: clamp(doors[i], a + HO, b - HO), Wk, HO };
  })();
  return { A, bd, fz, bz, h, zw, cx0, cx1, cw, G, H1, halls, hallDoors, doors, trucks, box, flat, lg, two, PH, HL, yOf, rx0, rx1, rz0, GW, GH, gateX, ax0, az1 };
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
  const wallMat = useMemo(() => new THREE.MeshStandardMaterial(TOY_FAB ? { color: TP.blue, roughness: TOY_R } : { color: '#6FA0F5', roughness: 0.6 }), []);
  useEffect(() => () => wallMat.dispose(), [wallMat]);
  const TRIM = '#F4F7FB', X0 = -w / 2 - 0.6, X1 = w / 2 + 0.6;
  /** faldón entre t0 y t1 (distancia horizontal desde la cumbrera), hacia sd; con remate en el borde de afuera */
  const slope = (k: string, x0: number, x1: number, t1: number, sd: 1 | -1, sides: number[]) => { const L = t1 / Math.cos(PITCH);
    return <group key={k} position={[(x0 + x1) / 2, h + rise - (T * t1) / 2 + 0.15, (sd * t1) / 2]} rotation={[sd * PITCH, 0, 0]}>
      <Box p={[0, 0, 0]} s={[x1 - x0, 0.45, L]} {...(TOY_FAB ? { color: TP.roof, rough: TOY_R } : { map: tex })} />
      {TOY_FAB && <Seams w={x1 - x0 - 1.2} za={sd * (-L / 2 + 0.4)} zb={sd * (L / 2 - 0.3)} y={0.225} />}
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
    <Box p={[(-w / 2 + xa) / 2, h + (T * (d / 2 - cz)) / 2, cz]} s={[xa + w / 2, T * (d / 2 - cz), 0.3]} {...whiteP(xa + w / 2)} />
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
/* Racks cantilever (Polyfork) ADENTRO del galpón del portón de largos (pedido del usuario, 10 dic 2026: "esto debería estar
 * adentro de la fábrica"; afuera solo quedan los atados que se van entrando). Una fila contra la pared del fondo, brazos
 * hacia el frente; por tramo, dos unidades de dos columnas: el atado (7,56 m) apoya en cuatro brazos y las horquillas
 * pasan entre las columnas del medio. */
const CANT_S: [number, number, number] = [2.8, 4.41, 2.27], CANT_DX = 2.3, CANT_DZ = -0.26;
/** altura (sobre el piso) de la cara de arriba del brazo del nivel i (0 = el más bajo) */
const armTop = (i: number) => (0.93 + 0.7 * i) * 1.4;
/** Racks de adentro: piso del galpón (y0), centro x de cada tramo, z del rack y del atado sobre los brazos, y el tramo
 *  que usa el montacargas de adentro (j: el más cercano al portón de largos). null si no hay portón de largos. */
export function innerRacks(L: ReturnType<typeof factoryLayout>) {
  const { lg, halls, bz, bd, yOf, HL, two } = L; if (!lg) return null;
  const hl = halls.find(q => lg.x > q.x0 && lg.x < q.x1); if (!hl) return null; const hx = (hl.x0 + hl.x1) / 2;
  const n = Math.floor((hl.x1 - hl.x0 - 1.4) / 8); if (n < 1) return null;
  const bays = Array.from({ length: n }, (_, i) => hx + (i - (n - 1) / 2) * 8);
  const zr = bz - bd / 2 + 0.35 + CANT_S[2] / 2, zb = zr - CANT_DZ;
  const j = bays.reduce((b, x, i) => (Math.abs(x - lg.x) < Math.abs(bays[b] - lg.x) ? i : b), 0);
  return { y0: yOf(hx) + (two && hx > 0 ? 0 : HL) + 0.6, bays, zr, zb, j };
}
/** Tirantes de madera bajo una estiba (a lo ancho, en z). */
const Sleepers = ({ x, y, z, dep, len = PIPE_L }: { x: number; y: number; z: number; dep: number; len?: number }) =>
  <>{[-0.4, 0, 0.4].map(t => <Box key={t} p={[x + t * len, y + 0.08, z]} s={[0.26, 0.16, dep]} color={SLEEPER} cast={false} />)}</>;

/** Baranda gris de caño (como la de la rampa de la Central): pasamanos, travesaño al medio y parantes cada ~1,8 m.
 *  Va de a a b; la y de cada punta es el nivel del piso ahí, así sigue una pendiente. */
function Rail({ a, b }: { a: [number, number, number]; b: [number, number, number] }) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], hl = Math.hypot(dx, dz), L = Math.hypot(hl, dy), n = Math.max(1, Math.round(hl / 1.8)), C = '#9AA4B2';
  return <>
    <group position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]} rotation={[0, Math.atan2(dx, dz), 0]}>
      {[1.05, 0.55].map(k => <Box key={k} p={[0, k, 0]} s={[0.08, 0.08, L + 0.08]} r={[-Math.atan2(dy, hl), 0, 0]} color={C} cast={false} />)}
    </group>
    {Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return <Box key={i} p={[a[0] + dx * u, a[1] + dy * u + 0.53, a[2] + dz * u]} s={[0.08, 1.06, 0.08]} color={C} cast={false} />; })}
  </>;
}
/** Portón grande seccional (fábrica 2): marco azul, hoja gris nervada, alero y topes amarillos. Mira hacia +z. */
function BigGate({ GW, GH, posts = true, cv = [-GW / 2 - 1, GW / 2 + 1] }: { GW: number; GH: number; /** topes amarillos */ posts?: boolean; /** largo del alero (x local) */ cv?: [number, number] }) {
  return <>
    {[-1, 1].map(s => <Box key={'gc' + s} p={[s * (GW / 2 + 0.35), (GH + 0.7) / 2, 0.35]} s={[0.7, GH + 0.7, 0.6]} color={PAL.blue} />)}
    <Box p={[0, GH + 0.35, 0.35]} s={[GW + 1.4, 0.7, 0.6]} color={PAL.blue} />
    <Box p={[0, GH / 2, 0.2]} s={[GW, GH, 0.1]} color="#D5DBE3" cast={false} />
    {Array.from({ length: Math.floor(GH / 0.6) }, (_, k) => <Box key={'gr' + k} p={[0, 0.6 * (k + 1), 0.26]} s={[GW, 0.05, 0.02]} color="#AEB8C5" cast={false} />)}
    <Round p={[(cv[0] + cv[1]) / 2, GH + 1.0, 1.4]} s={[cv[1] - cv[0], 0.22, 2.6]} rad={0.08} color="#F7F9FC" />
    {posts && [-1, 1].map(s => <Cyl key={'gb' + s} p={[s * (GW / 2 + 1.0), 0.6, 1.3]} r={0.16} h={1.2} color={PAL.yellow} seg={12} cast={false} />)}
  </>;
}
/** Casita de control en la boca del pasillo (pedido del usuario, 10 dic 2026: "es una casita, no una cabina"): paredes
 *  blancas, techo a dos aguas gris azulado, puerta hacia el carril y ventanas. Apoyada en y = 0. */
/** Techo de la casita: geometría creada UNA vez. Antes se armaba en cada render (new Shape en los args) y R3F la
 *  recreaba: el <Batch> del predio (~980 mallas, ~20 MB) se volvía a fusionar y subir a la GPU en cada cambio de vista. */
const CASITA_ROOF = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-3.4 / 2, 0), new THREE.Vector2(3.4 / 2, 0), new THREE.Vector2(0, 1.1)]), { depth: 4.0, bevelEnabled: false });
function Casita({ p }: { p: [number, number, number] }) {
  const W = 3.4, D = 4.0, H = 2.7, R = 1.1, T = Math.atan2(R, W / 2 + 0.35), Ls = Math.hypot(W / 2 + 0.35, R);
  return <group position={p}>
    <Box p={[0, 0.1, 0]} s={[W + 0.4, 0.2, D + 0.4]} color={SLAB} cast={false} />
    <Box p={[0, 0.2 + H / 2, 0]} s={[W, H, D]} color="#F4F6FA" rough={0.6} />
    {/* hastiales y techo a dos aguas (cumbrera a lo largo de z) */}
    <mesh position={[0, 0.2 + H, 0]} geometry={CASITA_ROOF} material={stdMat({ color: '#F4F6FA', rough: 0.6 })} castShadow receiveShadow />
    {[-1, 1].map(s => <Box key={'t' + s} p={[s * (W / 4 + 0.09), 0.2 + H + R / 2 + 0.05, 0]} s={[Ls, 0.14, D + 0.6]} r={[0, 0, -s * T]} color="#5B6B84" />)}
    <Box p={[W / 2 + 0.01, 1.25, D / 2 - 1.0]} s={[0.04, 2.0, 0.9]} color={PAL.blueDark} cast={false} />
    <Box p={[W / 2 + 0.01, 1.75, -0.7]} s={[0.04, 0.8, 1.1]} color="#C3C9D1" cast={false} />
    <Box p={[0, 1.75, D / 2 + 0.01]} s={[1.3, 0.8, 0.04]} color="#C3C9D1" cast={false} />
    <Box p={[0, 1.3, D / 2 + 0.02]} s={[1.45, 0.08, 0.06]} color={SLAB} cast={false} />
  </group>;
}
/** Ventanal corrido alto, de frente a +z: vidrio que se enciende de noche, parantes cada 1,5 m y marco arriba y abajo.
 *  Geometría en caché por largo, como la de la rampa. */
const paneCache = new Map<string, THREE.BufferGeometry>();
function Clerestory({ p, ry, len }: { p: [number, number, number]; ry: number; len: number }) {
  const k = len.toFixed(2); let g = paneCache.get(k);
  if (!g) { const n = Math.max(1, Math.round(len / 1.5)); const boxes: Pz[] = Array.from({ length: n + 1 }, (_, i) => ({ p: [-len / 2 + (len * i) / n, 0, 0.06], s: [0.1, 1.1, 0.1], f: 'frl' }));
    for (const s of [-1, 1]) boxes.push({ p: [0, s * 0.57, 0.05], s: [len + 0.1, 0.12, 0.14], f: 'ftb' }); g = piecesGeo({ boxes }); paneCache.set(k, g); }
  return <group position={p} rotation={[0, ry, 0]}>
    <Box p={[0, 0, 0]} s={[len, 1.1, 0.06]} color="#C3C9D1" glow="#FFE3B0" cast={false} />
    <Relief g={g} color={SLAB} />
  </group>;
}
/** Desagüe de un galpón de la fábrica (coordenadas del galpón): bajadas atrás y en los costados que dan afuera; en los hastiales,
 *  además, la canaleta. ext: la ampliación de la fábrica 2 sigue el costado derecho hasta z1. */
function Drains({ w, d, h, sides, ext }: { w: number; d: number; h: number; sides: (-1 | 1)[]; ext?: number }) {
  const key = sides.join(); const G = useMemo(() => {
    const O = 0.35, y0 = 0.6, y1 = h - 0.05, sp: Spout[] = spoutSpots(w).map(x => ({ x, z: -d / 2 - O, nx: 0, nz: -1, y0, y1 })), gut: Pz[] = []; const z1 = ext ?? d / 2;
    for (const s of sides) { const x = s * (w / 2 + O); for (const z of spoutSpots(d)) sp.push({ x, z, nx: s, nz: 0, y0, y1 });
      if (s > 0 && z1 - d / 2 > 8) for (const z of spoutSpots(z1 - d / 2)) sp.push({ x, z: (d / 2 + z1) / 2 + z, nx: s, nz: 0, y0, y1 });
      const e = s > 0 ? z1 : d / 2; gut.push(sideGutter(s * (w / 2 + 0.42), h + 0.02, (e - d / 2) / 2, e + d / 2 + 0.4)); }
    return { sp: piecesGeo(spoutPieces(sp)), gut: piecesGeo({ boxes: gut }) };
  }, [w, d, h, key, ext]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { G.sp.dispose(); G.gut.dispose(); }, [G]);
  return <><Relief g={G.sp} color={SPOUT} /><Relief g={G.gut} color={GUTTER} /></>;
}
function Factory({ w, d, lv = 0, live = false, pfCant, pfDock }: { w: number; d: number; lv?: number; /** el portón de largos lo anima FactoryOps */ live?: boolean; pfCant: PfModel | null; /** sello y nivelador de los muelles, los mismos de Central */ pfDock: { shelter: PfModel; lev: PfModel } | null }) {
  const L = factoryLayout(w, d, lv); const { A, bd, fz, bz, h, zw, cx0, cx1, doors, G, H1, halls, hallDoors, two, PH, HL, yOf, rx0, rx1, rz0, box, flat, lg, GW, GH, gateX, ax0, az1 } = L;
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
          <Box p={[0, h / 2, -bd / 2]} s={[hw, h, 0.3]} {...blueP(hw)} />
          {[-1, 1].map(s => <Box key={'sw' + s} p={[s * hw / 2, h / 2, 0]} s={[0.3, h, bd]} {...blueP(bd)} />)}
          <Box p={[0, h / 2, bd / 2]} s={[hw, h, 0.3]} {...whiteP(hw)} />
          {/* estilo juguete: nervaduras en relieve (atrás hasta la faja; a los costados por debajo de los ventanales) */}
          {TOY_FAB && <>
            <Ribs c={[0, -bd / 2 - 0.13]} len={hw} dir="x" out={[0, -1]} y0={0.9} y1={h - 0.7} />
            {[-1, 1].map(s => <Ribs key={'rb' + s} c={[s * (hw / 2 + 0.13), 0]} len={bd} dir="z" out={[s, 0]} y0={0.9} y1={h - 2.9} />)}
          </>}
          <Box p={[0, h - 0.4, bd / 2 + 0.22]} s={[hw + 0.4, 0.8, 0.16]} color="#2F6BE6" cast={false} />
          {[-1, 1].map(s => <Box key={'zs' + s} p={[s * (hw / 2 + 0.2), 0.45, 0]} s={[0.12, 0.9, bd + 0.3]} color={SLAB} cast={false} />)}
          {/* ventanales altos a los costados (luz natural del galpón) */}
          <Drains w={hw} d={bd} h={h} sides={halls.length === 1 ? [-1, 1] : [k ? 1 : -1]} ext={flush ? az1 - bz : undefined} />
          {!flush && <>
            {[-1, 1].map(s => <Clerestory key={'cl' + s} p={[s * (hw / 2 + 0.17), h - 2.2, 0]} ry={(s * Math.PI) / 2} len={Math.max(2, bd - 5)} />)}
            <Roof><Batch><GableRoof w={hw} d={bd} h={h} toy={TOY_FAB} /></Batch></Roof>
          </>}
          {flush && (() => { // fábrica 2: un solo galpón hasta la calle (pedido del usuario: que se vea unido), con un solo techo
            // que cubre también la entrada: la rampa sube bajo techo hasta el portón, como una bahía de carga cubierta
            const zf = az1 - bz, D2 = zf + bd / 2, zc = (zf - bd / 2) / 2, xa = ax0 - hx, aw = hw / 2 - xa, za = (bd / 2 + zf) / 2, ad = zf - bd / 2;
            return <>
              <Round p={[xa + aw / 2, 0.3, za]} s={[aw + 0.8, 0.6, ad + 0.8]} rad={0.25} color="#E3E8F0" />
              <Box p={[hw / 2, h / 2, za]} s={[0.3, h, ad]} {...blueP(ad)} />
              <Box p={[xa, h / 2, za]} s={[0.3, h, ad]} {...whiteP(ad)} />
              <Box p={[xa + aw / 2, h / 2, zf]} s={[aw, h, 0.3]} {...whiteP(aw)} />
              <Box p={[xa + aw / 2, h - 0.4, zf + 0.22]} s={[aw + 0.4, 0.8, 0.16]} color="#2F6BE6" cast={false} />
              <Clerestory p={[hw / 2 + 0.17, h - 2.2, zc]} ry={Math.PI / 2} len={D2 - 5} />
              <Clerestory p={[-hw / 2 - 0.17, h - 2.2, 0]} ry={-Math.PI / 2} len={Math.max(2, bd - 5)} />
              <Clerestory p={[xa + aw / 2, h - 2.2, zf + 0.17]} ry={0} len={Math.max(2, aw - 6)} />
              <Roof position={[0, 0, zc]}><Batch><SplitRoof w={hw} d={D2} h={h} xa={xa} zt={bd / 2 - zc} /></Batch></Roof>
            </>; })()}
          {ds.length > 0 && (() => { const a = Math.min(ds[0] - 2.6, lg && ds.includes(doors[lg.i]) ? lg.x - lg.HO - 0.2 : Infinity), b = ds[ds.length - 1] + 2.6;
            return <group position={[(a + b) / 2 - hx, 0, 0]}><DockCanopy w={b - a} d={bd} h={h} toy={TOY_FAB} /></group>; })()}
        </group>; })}
      {/* pasillo central: calzada de hormigón con línea amarilla al medio (a nivel de la calle) */}
      {G > 0 && !two && <>
        <Plane p={[0, 0.03, 0]} s={[G - 0.6, bd + 0.8]} color="#DEE7FB" lam />
        {Array.from({ length: Math.max(1, Math.floor(bd / 3)) }, (_, i) => <Box key={'pd' + i} p={[0, 0.045, -bd / 2 + 1.5 + i * 3]} s={[0.14, 0.02, 1.6]} color={PAL.yellow} cast={false} recv={false} />)}
      </>}
      {/* muelles: marco, portón seccional, topes y rampa niveladora (a la altura de la caja, sobre un bloque de hormigón) */}
      {doors.map((x, i) => { const open = x === box || x === flat; const Lk = (HL + 0.36) / K;
        if (lg && i === lg.i) { const Wk = lg.Wk; // portón de largos: más ancho, con su niveladora; la hoja la anima FactoryOps
          return <group key={'d' + i} position={[lg.x, yOf(lg.x) + HL + 0.36, bd / 2]} scale={K}>
            <Box p={[0, 4.35, 0.32]} s={[Wk + 0.92, 0.55, 0.5]} color={PAL.blue} />
            {[-1, 1].map(s => <Box key={s} p={[s * (Wk / 2 + 0.25), 2.2, 0.32]} s={[0.42, 4.4, 0.5]} color={PAL.blue} />)}
            {[-1, 1].map(s => <Box key={'sh' + s} p={[s * (Wk / 2 - 0.02), 2.4, 0.72]} s={[0.18, 3.4, 0.44]} color="#55607A" cast={false} />)}
            <Box p={[0, 4.02, 0.72]} s={[Wk + 0.1, 0.22, 0.44]} color="#55607A" cast={false} />
            <Box p={[0, 2.0, 0.2]} s={[Wk, 4.0, 0.05]} color="#2A3242" cast={false} />
            <Box p={[0, 3.86, 0.3]} s={[Wk, 0.3, 0.14]} color="#C6D3EE" cast={false} />
            {!live && <>
              <Box p={[0, 2.0, 0.24]} s={[Wk, 4.0, 0.06]} color="#C6D3EE" cast={false} />
              {[0.8, 1.6, 2.4, 3.2].map(y => <Box key={y} p={[0, y, 0.28]} s={[Wk, 0.05, 0.02]} color="#A9B5C6" cast={false} />)}
            </>}
            <Box p={[0, (0.144 - Lk) / 2, 1.05]} s={[Wk, Lk + 0.144, 1.7]} color="#D3DAE5" />
            <Box p={[0, 0.16, 1.05]} s={[Wk - 1.2, 0.03, 1.6]} color="#AEB8C7" cast={false} />
            {[-1, 1].map(s => <Box key={'yb' + s} p={[s * (Wk / 2 - 0.25), -0.42, 1.93]} s={[0.4, 0.9, 0.22]} color="#1F2937" cast={false} />)}
          </group>; }
        return <group key={'d' + i} position={[x, yOf(x) + HL + 0.36, bd / 2]} scale={K}>
          <Box p={[0, 4.35, 0.32]} s={[4.5, 0.55, 0.5]} color={PAL.blue} />
          {[-1, 1].map(s => <Box key={s} p={[s * 2.05, 2.2, 0.32]} s={[0.42, 4.4, 0.5]} color={PAL.blue} />)}
          {/* sello y nivelador de Central; los topes quedan en caja: la pieza de red son 660 triángulos cada una y acá no se distingue */}
          {pfDock ? <PfPiece m={pfDock.shelter} p={[0, 2.1, 0.72]} s={[3.74, 4.2, 0.44]} /> : <>
            {[-1, 1].map(s => <Box key={'sh' + s} p={[s * 1.78, 2.4, 0.72]} s={[0.18, 3.4, 0.44]} color="#55607A" cast={false} />)}
            <Box p={[0, 4.02, 0.72]} s={[3.7, 0.22, 0.44]} color="#55607A" cast={false} /></>}
          {open ? <>
            <Box p={[0, 2.0, 0.22]} s={[3.6, 4.0, 0.05]} color="#2A3242" cast={false} />
            <Box p={[0, 3.72, 0.3]} s={[3.6, 0.56, 0.12]} color="#C6D3EE" cast={false} />
          </> : <>
            <Box p={[0, 2.0, 0.22]} s={[3.6, 4.0, 0.06]} color="#C6D3EE" cast={false} />
            {[0.8, 1.6, 2.4, 3.2].map(y => <Box key={y} p={[0, y, 0.26]} s={[3.6, 0.05, 0.02]} color="#A9B5C6" cast={false} />)}
          </>}
          <Box p={[0, (0.144 - Lk) / 2, 1.05]} s={[3.6, Lk + 0.144, 1.7]} color="#D3DAE5" />
          {pfDock ? <PfPiece m={pfDock.lev} p={[0, 0.07, 1.05]} s={[2.6, 0.2, 1.62]} /> : <Box p={[0, 0.16, 1.05]} s={[2.4, 0.03, 1.6]} color="#AEB8C7" cast={false} />}
          {[-1.55, 1.55].map(s => <Box key={'yb' + s} p={[s, -0.42, 1.93]} s={[0.4, 0.9, 0.22]} color="#1F2937" cast={false} />)}
        </group>; })}
      {/* portón grande de la fábrica 2: adonde llega la rampa (se entra con vehículos al nivel de la loma) */}
      {two && <group position={[gateX, PH, bd / 2]}><BigGate GW={GW} GH={GH} cv={[-GW / 2 - 1, ax0 - 0.15 - gateX]} /></group>}
      {/* 2.º portón de la fábrica 2 (pedido del usuario, 10 dic 2026): en la pared blanca de la ampliación que da a la rampa,
          al lado del principal; abre sobre el descanso plano de arriba de la rampa (sin topes: el borde da a la rampa) */}
      {/* mismo alto que el principal: los dos aleros quedan a la misma altura y se unen en la esquina (pedido del usuario) */}
      {two && (() => { const W2 = 7, zc = bd / 2 + 0.3 + W2 / 2 + 0.7; return <group position={[ax0 - 0.15, PH, zc]} rotation={[0, -Math.PI / 2, 0]}>
        <BigGate GW={W2} GH={GH} posts={false} cv={[bd / 2 + 2.7 - zc, W2 / 2 + 1]} /></group>; })()}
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
      <meshLambertMaterial color="#DEE7FB" />
    </mesh>)}
    {two && (() => { // pasillo entre fábricas (pedido del usuario, 10 dic 2026): a la altura de la loma, se sube por la rampa gris
      // del portón; todo gris (sin línea). Contra la fábrica 2 se apilan estibas de caños galvanizados a lo largo; en la boca,
      // del lado de la fábrica 1, hay una casita
      const px0 = -G / 2 + 0.45, px1 = H1, zb = -d / 2 + 0.4, zt = fz - 1.6;
      const SW = 2 * (PB_W + 0.06) * IND, sx = px1 - 0.55 - SW / 2, nS = Math.max(0, Math.min(3, Math.floor((zt - zb) / (PL + 1.6))));
      return <>
        {Array.from({ length: nS }, (_, i) => { const z = zt - PL / 2 - i * (PL + 1.6), dep = SW / IND;
          return <group key={'ps' + i} position={[sx, PH, z]} rotation={[0, Math.PI / 2, 0]} scale={IND}>
            <Sleepers x={0} y={0} z={0} dep={dep + 0.3} />
            {[0, 1].map(k => <PipeBundle key={k} p={[0, 0.16, -dep / 2 + (k + 0.5) * (PB_W + 0.06)]} />)}
            {i !== 1 && <><Sleepers x={0} y={0.16 + PB_H} z={0} dep={dep - 0.3} /><PipeBundle p={[0, 0.32 + PB_H, 0]} /></>}
          </group>; })}
        <Casita p={[px0 + 2.0, PH, fz - 2.3]} />
      </>; })()}
    {two && <>
      {/* loma de la fábrica 2: el terreno sube; muro de contención gris detrás de la rampa y a su costado */}
      <Box p={[(rx0 + w / 2) / 2, PH / 2, (rz0 - d / 2) / 2]} s={[w / 2 - rx0, PH, rz0 + d / 2]} color={CONC} rough={0.9} />
      <Box p={[(rx1 + w / 2) / 2, PH / 2, (rz0 + d / 2) / 2]} s={[w / 2 - rx1, PH, d / 2 - rz0]} color={CONC} rough={0.9} />
      {/* subida: rampa maciza de asfalto gris, al lado del pasillo, del lado de la fábrica 2 (sin líneas: pedido del usuario) */}
      <mesh geometry={rampGeo(rz0, d / 2, PH, rx1 - rx0)} position={[rx1, 0, 0]} rotation={[0, -Math.PI / 2, 0]} material={RAMP_MAT} castShadow receiveShadow />
      {/* barandas grises en el corredor elevado de la loma (pedido del usuario, 10 dic 2026): el frente hacia la calle y atrás.
          Ni la entrada de la rampa ni su borde junto a la pared blanca llevan baranda (pedido) */}
      <Rail a={[rx1 + 0.2, PH, d / 2 - 0.2]} b={[w / 2 - 0.2, PH, d / 2 - 0.2]} />
      <Rail a={[w / 2 - 0.2, PH, -d / 2 + 0.2]} b={[w / 2 - 0.2, PH, d / 2 - 0.2]} />
      {/* salida de emergencia de la fábrica 2: al medio de su pared, da al corredor (pedido del usuario, 10 dic 2026) */}
      <group position={[(ax0 + halls[1].x1) / 2, PH, az1 + 0.15]}>
        <Box p={[0, 1.4, 0.04]} s={[1.4, 2.5, 0.08]} color="#E5E7EB" cast={false} />
        <Box p={[0, 1.3, 0.09]} s={[1.1, 2.3, 0.06]} color="#D92D2D" rough={0.45} cast={false} />
        <Box p={[0, 1.8, 0.13]} s={[0.45, 0.55, 0.02]} color="#1C2333" cast={false} />
        <Box p={[0, 1.15, 0.15]} s={[0.9, 0.07, 0.06]} color="#E5E7EB" cast={false} />
        <Box p={[0, 2.95, 0.09]} s={[0.8, 0.28, 0.06]} color="#16A34A" emissive="#16A34A" cast={false} />
        <Box p={[0, 3.3, 0.5]} s={[1.9, 0.1, 0.9]} color={SLAB} />
      </group>
    </>}
    {(two ? [-1] : [-1, 1]).map(s => <Round key={'cb' + s} p={[s * (w / 2 - 0.25), yOf(s * w / 2) + 0.2, yardZ]} s={[0.5, 0.4, A]} rad={0.16} color="#F7F9FC" cast={false} />)}
    {/* demarcación: carriles de cada muelle y recuadros de los acopios */}
    {doors.map((x0, i) => { const wide = lg && i === lg.i, x = wide ? lg.x : x0, hw = wide ? lg.Wk * K / 2 + 0.3 : 2.4, ll = laneLen(x); return <group key={'ln' + i}>{[-hw, hw].filter(s => !(cols > 0 && x + s < cx0 - 0.4)) /* el carril del portón de largos no pisa el acopio: ahí ya está el borde de su recuadro */.map(s => <Box key={s} p={[x + s, yOf(x) + 0.045, fz + 0.5 + ll / 2]} s={[0.16, 0.02, ll]} color={PAL.yellow} cast={false} recv={false} />)}</group>; })}
    {cols > 0 && (two ? [-1] : [-1, 1]).map(s => { const a = s < 0 ? x0 - 0.45 : cx1 + 1, b = s < 0 ? cx0 - 1 : w / 2 - 1.05; const y = yOf(s * w / 2) + 0.045; // a la altura del piso donde está (en la loma quedaba flotando a 5 m)
      const z0 = fz + 3.3, z1 = Math.min(fz + A - 1, fz + 4 + Math.max(PD + (pipeRows - 1) * RP, SD + (sheetRows - 1) * RS) + 0.7); // justo alrededor de las estibas
      return <group key={'zn' + s}>
        {[z0, z1].map(z => <Box key={z} p={[(a + b) / 2, y, z]} s={[b - a, 0.02, 0.16]} color={PAL.yellow} cast={false} recv={false} />)}
        {[a, b].map(x => <Box key={x} p={[x, y, (z0 + z1) / 2]} s={[0.16, 0.02, z1 - z0]} color={PAL.yellow} cast={false} recv={false} />)}
      </group>; })}
    {pipes}{sheets}
    {pfCant && (() => { const R = innerRacks(L); if (!R) return null; // con el ciclo DEMO, dos brazos del tramo j los llena el montacargas
      return R.bays.map((x, b) => <group key={'ir' + b} position={[x, R.y0, R.zr]}>
        {[-1, 1].map(s => <PfPiece key={s} m={pfCant} p={[s * CANT_DX, CANT_S[1] / 2, 0]} s={CANT_S} cast />)}
        {[0, 1, 2].filter(i => (live && b === R.j ? i === 2 : (b + i) % 4 !== 3)).map(i => <group key={'a' + i} position={[0, armTop(i), -CANT_DZ]} scale={IND}>
          {(b + i) % 2 ? <PipeBundle p={[0, 0, 0]} /> : <SheetBundle p={[0, 0, 0]} />}</group>)}
      </group>); })()}
  </>;
}

/** Camión playo (tractor azul ALAS y caja abierta) cargado con atados de caños. Unidades del modelo (se escala TOY). */
function FlatbedTruck({ rig = false, load = true, cargo = 'pipes' }: { rig?: boolean; load?: boolean; cargo?: 'pipes' | 'sheets' | 'coils' }) {
  return <><Batch>
    <Box p={[0, 0.82, 4.3]} s={[1.05, 0.28, 8.2]} color={PAL.dark} />
    <Box p={[0, 1.2, 3.1]} s={[2.45, 0.2, 6.2]} color="#3A4352" />
    {[-1, 1].map(s => <Box key={s} p={[s * 1.2, 1.38, 3.1]} s={[0.08, 0.18, 6.2]} color="#55607A" cast={false} />)}
    <Box p={[0, 2.0, 6.25]} s={[2.45, 1.4, 0.14]} color="#55607A" />
    <TruckCab color={PAL.blue} trim={PAL.blueDark} />
    <ChassisKit />
    {/* paragolpes trasero con pilotos */}
    <Box p={[0, 0.62, 0.05]} s={[2.2, 0.14, 0.12]} color={PAL.dark} />
    {[-0.95, 0.95].map(x => <Box key={'tl' + x} p={[x, 0.95, -0.02]} s={[0.32, 0.14, 0.05]} color={PAL.red} emissive="#991B1B" cast={false} />)}
    {[-0.95, 0.95].map(x => <Box key={'tb' + x} p={[x, 0.95, 0.02]} s={[0.4, 0.22, 0.06]} color={PAL.dark} cast={false} />)}
    {/* carga: dos filas de atados de caños a lo largo de la caja, dos niveles (medidas del modelo: /TOY) */}
    {load && cargo === 'sheets' && <group scale={1 / TOY}>
      {/* atados de chapas: 2 a lo largo x 2 de ancho, 3 niveles con tacos de madera entre niveles */}
      {[0, 1, 2].map(k => [-1, 1].map(a => [-1, 1].map(c => <group key={`${k}${a}${c}`} position={[c * 1.15, 1.3 * TOY + 0.12 + k * 0.5, 3.1 * TOY + a * 2.95]} rotation={[0, Math.PI / 2, 0]}>
        {[-0.36, 0.36].map(t => <Box key={t} p={[t * 5.4, -0.06, 0]} s={[0.22, 0.12, 2.0]} color={SLEEPER} cast={false} />)}
        <SheetBundle p={[0, 0, 0]} len={5.4} w={1.9} h={0.34} />
      </group>)))}
    </group>}
    {load && cargo === 'coils' && <group scale={1 / TOY}>
      {/* 5 bobinas grandes acostadas sobre cunas, con el ojo a lo largo del camión */}
      {[-2, -1, 0, 1, 2].map(i => <group key={i} position={[0, 1.3 * TOY, 3.1 * TOY + i * 2.45]}>
        {[-1, 1].map(sx => <Box key={sx} p={[sx * 0.85, 0.16, 0]} s={[0.4, 0.32, 1.9]} color={SLEEPER} cast={false} />)}
        <group scale={1.18}><Coil p={[0, COIL_R + 0.12, 0]} /></group>
      </group>)}
    </group>}
    {load && cargo === 'pipes' && <group scale={1 / TOY}>
      {[0, 1].map(k => [-1, 1].map(s => <group key={`${k}${s}`} position={[s * 0.5, 1.3 * TOY + k * (PB_H + 0.04), 3.1 * TOY]} rotation={[0, Math.PI / 2, 0]}><PipeBundle p={[0, 0, 0]} len={5.6} /></group>))}
    </group>}
  </Batch>
  {/* ruedas instanciadas: con rig giran y las delanteras doblan; sin rig quedan quietas */}
  {[1.5, 2.8].map(z => [-1.02, 1.02].map(x => <LiveWheel key={x + '/' + z} p={[x, 0, z]} dual />))}
  {[-1.05, 1.05].map(x => <LiveWheel key={'f' + x} p={[x, 0, 7.9]} steer={rig} />)}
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
/** Acceso del almacén de fábrica por la calle de su frente (coordenadas locales del galpón): el camión aparece y
 *  desaparece solo en una punta de la calle principal (pedido del usuario, 9 dic 2026), como los de los depósitos.
 *  inPts: de la punta hasta antes del muelle, por su carril; outPts: del carril de salida hasta una punta.
 *  tx / txOut: sentido (±x local) por el frente al llegar y al salir; zIn / zOut: z local de esos carriles. */
export interface Access { start: { x: number; z: number; h: number }; inPts: { x: number; z: number }[]; outPts: { x: number; z: number }[]; tx: 1 | -1; txOut: 1 | -1; zIn: number; zOut: number }
type XZp = { x: number; z: number };
export function factoryAccess(p: PlanProp, plan: SitePlan): Access | null {
  const G = { x: p.x, z: p.z, rot: propRot(p, plan) } as never; const W = (x: number, z: number) => toWorld(G, { x, z, h: 0 }), Lc = (q: XZp) => toLocal(G, { x: q.x, z: q.z, h: 0 });
  const F = W(0, p.d / 2 + 6), o = W(0, 0), ax = W(1, 0); const axx = ax.x - o.x, axz = ax.z - o.z;
  const MP = mainProf(plan), right = (d: XZp): XZp => ({ x: -d.z, z: d.x });
  const e0 = plan.road.from + END_IN, e1 = plan.road.to - END_IN;
  type Hit = { dist: number; c: SitePlan['cross'][number] | null };
  const hits: Hit[] = [];
  if (Math.abs(axx) > 0.9 && F.x > e0 && F.x < e1) hits.push({ dist: Math.abs(F.z - ROAD_Z), c: null });
  for (const c of plan.cross) if (Math.abs(axz) > 0.9 && F.z > ROAD_Z - c.up && F.z < ROAD_Z + c.down) hits.push({ dist: Math.abs(F.x - c.x), c });
  const h = hits.sort((a, b) => a.dist - b.dist)[0]; if (!h || h.dist > 26) return null;
  const mainLane = (d: number) => ROAD_Z + right({ x: d, z: 0 }).z * MP.lane;
  let inW: XZp[], outW: XZp[], dIn: XZp, dOut: XZp, laneIn: XZp, laneOut: XZp;
  if (!h.c) { // frente sobre la principal: entra por la punta más cercana y sale por la otra
    const E = Math.abs(F.x - e0) < Math.abs(F.x - e1) ? e0 : e1, d = Math.sign(F.x - E) || 1, z = mainLane(d);
    dIn = dOut = { x: d, z: 0 }; laneIn = laneOut = { x: F.x, z }; inW = [{ x: E, z }]; outW = [{ x: d > 0 ? e1 : e0, z }];
  } else { // frente sobre una transversal: entra desde la punta de la principal más cercana al cruce, dobla y vuelve igual
    const c = h.c, s = Math.sign(F.z - ROAD_Z) || 1, E = Math.abs(c.x - e0) < Math.abs(c.x - e1) ? e0 : e1, d1 = Math.sign(c.x - E) || 1;
    const z1 = mainLane(d1); dIn = { x: 0, z: s }; const x2 = c.x + right(dIn).x * CROSS.lane;
    dOut = { x: 0, z: -s }; const x3 = c.x + right(dOut).x * CROSS.lane, z4 = mainLane(-d1);
    inW = [{ x: E, z: z1 }, { x: x2, z: z1 }]; outW = [{ x: x3, z: z4 }, { x: E, z: z4 }];
    laneIn = { x: x2, z: F.z }; laneOut = { x: x3, z: F.z };
  }
  const lin = Lc(laneIn), lout = Lc(laneOut), tdi = Lc({ x: o.x + dIn.x, z: o.z + dIn.z }), tdo = Lc({ x: o.x + dOut.x, z: o.z + dOut.z });
  const tx = (Math.sign(tdi.x) || 1) as 1 | -1, txOut = (Math.sign(tdo.x) || 1) as 1 | -1;
  const loc = inW.map(Lc), st = loc[0], nx = loc[1] ?? { x: 0, z: lin.z };
  return { start: { x: st.x, z: st.z, h: Math.atan2(nx.x - st.x, nx.z - st.z) }, inPts: loc.slice(1).map(q => ({ x: q.x, z: q.z })), outPts: outW.map(Lc).map(q => ({ x: q.x, z: q.z })), tx, txOut, zIn: lin.z, zOut: lout.z };
}
const AX = 2.15 * TOY; // eje trasero adelante de la cola del camión
/** Ciclo del playo y del autoelevador de la fábrica (coordenadas propias de la fábrica; pose del camión = eje trasero). */
export function factoryOps(w: number, d: number, lv: number, access: Access | null, /** acopio con racks cantilever */ cant = false) {
  const L = factoryLayout(w, d, lv); const { fz, A, cx0, two } = L; const FX = L.flat as number;
  {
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
    { k: 'fork', T: 1.2, y: base + 0.35 }, { k: 'move', T: 3, to: S, rev: true }, { k: 'mark', ev: ev + ':clear' }, { k: 'fork', T: 1.8, y: 0.6 },
    { k: 'turn', T: 1.8, h: 0 }, { k: 'move', T: 3, to: { x: S.x, z: LZ, h: 0 } }, { k: 'turn', T: 1.8, h: -Math.PI / 2 },
    { k: 'move', T: Math.max(2, Math.abs(S.x - tx) / sp), to: { x: tx, z: LZ, h: -Math.PI / 2 } }, { k: 'turn', T: 1.8, h: Math.PI },
    { k: 'fork', T: 1.6, y: top + 0.3 }, { k: 'move', T: 2.6, to: { x: tx, z: tz + FORK_Z, h: Math.PI } }, { k: 'fork', T: 0.8, y: top + BATTEN }, { k: 'mark', ev: ev + ':drop' },
    { k: 'fork', T: 0.4, y: top + 0.05 }, { k: 'move', T: 2.6, to: { x: tx, z: LZ, h: Math.PI }, rev: true }, { k: 'fork', T: 1, y: FORK0 },
    { k: 'turn', T: 1.8, h: Math.PI / 2 }, { k: 'move', T: Math.max(2, Math.abs(S.x - tx) / sp), to: { x: S.x, z: LZ, h: Math.PI / 2 } }, { k: 'turn', T: 1.8, h: Math.PI },
    { k: 'move', T: 3, to: { x: S.x, z: zb, h: Math.PI } }, { k: 'turn', T: 1.8, h: Math.PI / 2 },
  ];
  /* 23 dic 2026: maniobras de verdad cuando el acopio está lejos del camión (el plano del usuario). Retrocede en línea y
   * dobla marcha atrás hasta quedar de frente a la estiba; la carga larga va siempre en alto y nunca gira en el lugar. */
  const RF = 2, far = (tx: number) => S.x - tx >= RF + 1.5 && LZ >= zb + RF + 0.4; const P3 = (x: number, z: number, h: number) => ({ x, z, h }), H9 = Math.PI / 2;
  const toPile = (tx: number, y: number): Step => ({ k: 'leg', rev: true, v: 2.4, y, to: [P3(S.x, zb, H9), P3(tx + RF, zb, H9), P3(tx, zb + RF, Math.PI), P3(tx, LZ, Math.PI)] });
  const lay = (tx: number, tz: number, top: number): Step => ({ k: 'leg', v: 1.4, to: P3(tx, tz + FORK_Z, Math.PI), y: top });
  const tripFar = (ev: string, base: number, tx: number, tz: number, top: number): Step[] => [
    { k: 'lift', y: base + 0.05 }, { k: 'leg', v: 1.4, to: Pk }, { k: 'lift', y: base + BATTEN }, { k: 'mark', ev: ev + ':pick' }, { k: 'lift', y: base + 0.35 },
    toPile(tx, Math.max(base, top) + 0.35), { k: 'mark', ev: ev + ':clear' }, lay(tx, tz, top + 0.3), { k: 'lift', y: top + BATTEN }, { k: 'mark', ev: ev + ':drop' }, { k: 'lift', y: top + 0.05 },
    { k: 'leg', rev: true, v: 2, to: [P3(tx, LZ, Math.PI), P3(tx - RF, LZ + RF, H9)] }, { k: 'leg', v: 2.8, to: S, y: 0.6 },
  ];
  // camión: entra por el carril de la calle, pasa el muelle y retrocede doblando hasta atracar; al final sale
  // camión (pose = eje trasero, como los del patio): aparece en una punta de la calle, viene por su carril, pasa el
  // muelle, retrocede doblando hasta atracar; al terminar sale y se va por la calle hasta una punta
  const ZL = d / 2 + 4.5;
  const ac: Access = access ?? { start: { x: w / 2 + 2, z: ZL, h: -Math.PI / 2 }, inPts: [], outPts: [{ x: -w / 2 - 6, z: ZL }], tx: -1, txOut: -1, zIn: ZL, zOut: ZL };
  const tx = ac.tx, txo = ac.txOut, Ca = { x: FX, z: C.z + AX, h: 0 };
  const bz = Math.min(ac.zIn - 0.5, Math.max(fz + 21.5, fz + DOCK_GAP + 9.6 * TOY + 3.4)); // por delante de la trompa del ALAS
  const B = { x: FX + tx * 13, z: bz }, Lp = { x: FX - tx * 18, z: ac.zIn }, Q = { x: FX + txo * 17, z: ac.zOut, h: txo * Math.PI / 2 };
  const V = 7; // m/s por la calle del predio
  // llegada (hasta atracar), carga del autoelevador y salida (desde el muelle): el despacho decide cuándo empieza
  // cada una para no cruzarse con los camiones de los depósitos
  const arrive = maneuver(ac.start, 0, [{ k: 'path', pts: [...rounded([ac.start, ...ac.inPts, Lp]).slice(1), B], v: V }, { k: 'wait', T: 1.2 }, { k: 'leg', to: Ca, rev: true, bend: 0.5, v: SPEED.reverse, acc: 0.8, lat: 0.9 }]);
  const tArr = arrive.T + 0.8;
  /* entre camión y camión (pedido del usuario, 10 dic 2026): el autoelevador entra a la fábrica lo que dejó en el acopio.
   * Toma el atado de arriba de la estiba, va por el carril del frente hasta el portón de largos (que se abre), sube la
   * horquilla a la altura de la niveladora, lo apoya ahí y retrocede; desde adentro lo entran. Primero chapas, después caños. */
  const lg = L.lg, gx = lg ? lg.x : 0, LEV = (lg ? L.yOf(gx) : 0) + L.HL + 0.36 + 0.175 * K, ZB = fz + 2.1, ZD = ZB + FORK_Z;
  const stow = (ev: string, tx: number, tz: number, top: number): Step[] => !lg ? [] : [
    { k: 'turn', T: 1.8, h: 0 }, { k: 'move', T: 3, to: { x: S.x, z: LZ, h: 0 } }, { k: 'turn', T: 1.8, h: -Math.PI / 2 },
    { k: 'move', T: Math.max(2, Math.abs(S.x - tx) / sp), to: { x: tx, z: LZ, h: -Math.PI / 2 } }, { k: 'turn', T: 1.8, h: Math.PI },
    { k: 'fork', T: 1.4, y: top + 0.05 }, { k: 'move', T: 2.6, to: { x: tx, z: tz + FORK_Z, h: Math.PI } }, { k: 'fork', T: 0.6, y: top + BATTEN }, { k: 'mark', ev: ev + ':take' },
    { k: 'fork', T: 0.8, y: top + 0.35 }, { k: 'move', T: 2.6, to: { x: tx, z: LZ, h: Math.PI }, rev: true }, { k: 'fork', T: 1.2, y: 0.6 },
    { k: 'turn', T: 1.8, h: Math.PI / 2 }, { k: 'move', T: Math.max(2, Math.abs(gx - tx) / sp), to: { x: gx, z: LZ, h: Math.PI / 2 } }, { k: 'turn', T: 1.8, h: Math.PI }, { k: 'mark', ev: ev + ':door' },
    { k: 'fork', T: 2.2, y: LEV + BATTEN + 0.45 }, { k: 'move', T: Math.max(3, (LZ - ZD) / 2.2), to: { x: gx, z: ZD, h: Math.PI } }, { k: 'fork', T: 1.1, y: LEV + BATTEN }, { k: 'mark', ev: ev + ':put' },
    { k: 'fork', T: 0.5, y: LEV + 0.05 }, { k: 'move', T: 3, to: { x: S.x, z: zb, h: Math.PI }, rev: true }, { k: 'fork', T: 1.6, y: FORK0 },
  ];
  const roomy = far(xs) && far(xp) && (!lg || (gx - xs > 2 * RF && gx - xp > 2 * RF && LZ - RF > ZD + 1));
  /** de la estiba al portón de largos: sale marcha atrás doblando, avanza por el frente y entra en curva */
  const stowFar = (ev: string, tx: number, tz: number, top: number, first: boolean): Step[] => !lg ? [] : [
    ...(first ? [toPile(tx, top + 0.3), { k: 'leg', v: 1.4, to: P3(tx, tz + FORK_Z, Math.PI), y: top + 0.05 } as Step]
      : [{ k: 'leg', rev: true, v: 2, y: top + 0.3, lag: 2.2, to: [P3(gx, LZ - RF, Math.PI), P3(gx + RF, LZ, -H9)] } as Step, { k: 'leg', v: 2.8, y: top + 0.05, to: [P3(tx + RF, LZ, -H9), P3(tx, LZ - RF * 0.95, Math.PI), P3(tx, tz + FORK_Z, Math.PI)] } as Step]),
    { k: 'lift', y: top + BATTEN }, { k: 'mark', ev: ev + ':take' }, { k: 'lift', y: top + 0.4 },
    { k: 'leg', rev: true, v: 2, to: [P3(tx, LZ, Math.PI), P3(tx - RF, LZ + RF, H9)] }, { k: 'leg', v: 2.6, to: [P3((tx + gx) / 2, LZ, H9), P3(gx - RF, LZ, H9), P3(gx, LZ - RF, Math.PI)], y: LEV + BATTEN + 0.45, up: 'fin' }, { k: 'mark', ev: ev + ':door' },
    { k: 'wait', T: 0.6 }, { k: 'leg', v: 1.3, to: P3(gx, ZD, Math.PI) }, { k: 'lift', y: LEV + BATTEN }, { k: 'mark', ev: ev + ':put' }, { k: 'lift', y: LEV + 0.05 },
  ];
  const fork = maneuver(S, FORK0, roomy ? [{ k: 'wait', T: tArr }, ...tripFar('s', sheetBase, xs, zs, sheetTop), ...tripFar('p', pipeBase, xp, zp, pipeTop), ...stowFar('s', xs, zs, sheetTop, true), ...stowFar('p', xp, zp, pipeTop, false),
    ...(lg ? [{ k: 'leg', rev: true, v: 2, y: FORK0, lag: 2.2, to: [P3(gx, LZ - RF, Math.PI), P3(gx - RF, LZ, H9), P3(S.x - 6, LZ, H9)] } as Step, { k: 'leg', v: 2.4, to: S } as Step] : [{ k: 'lift', y: FORK0 } as Step])]
    : [{ k: 'wait', T: tArr }, ...trip('s', sheetBase, xs, zs, sheetTop), ...trip('p', pipeBase, xp, zp, pipeTop),
    ...stow('s', xs, zs, sheetTop), ...stow('p', xp, zp, pipeTop), ...(lg ? [{ k: 'turn', T: 1.8, h: Math.PI / 2 } as Step] : [])]);
  // salida de un tirón: antes frenaba por completo al llegar a la calle
  const qd = Math.hypot(Q.x - Ca.x, Q.z - Ca.z) * 0.5, bz3 = (a: number, b: number, c: number, e: number, u: number) => { const m = 1 - u; return m * m * m * a + 3 * m * m * u * b + 3 * m * u * u * c + u * u * u * e; };
  const curve = Array.from({ length: 40 }, (_, i) => { const u = (i + 1) / 40; return { x: bz3(Ca.x, Ca.x, Q.x - txo * qd, Q.x, u), z: bz3(Ca.z, Ca.z + qd, Q.z, Q.z, u) }; });
  const depart = maneuver(Ca, 0, [{ k: 'path', pts: [...curve, ...rounded([Q, ...ac.outPts]).slice(1)], v: V }]);
  // el camión se va apenas el autoelevador le sacó los caños; el próximo llega cuando terminó de entrar todo
  /* adentro (pedido del usuario, 10 dic 2026: "que ese montacargas que no se mueve haga eso"): el montacargas que estaba
   * estacionado afuera trabaja en el galpón. Toma cada atado de la niveladora del portón de largos (por adentro) y lo deja
   * en un brazo del rack cantilever del fondo: chapas en el nivel 1, caños en el 2. Sin racks (?nopf), lo entran como antes. */
  const IR = cant && lg ? innerRacks(L) : null;
  const inner = IR ? (() => {
    const y0 = IR.y0, sx = IR.bays[IR.j], zA = IR.zb + FORK_Z, ZL = zA + 2.5, zP = ZB - FORK_Z, home = { x: gx, z: ZL, h: 0 };
    const side = (to: number, h: number): Step[] => Math.abs(to - gx) < 0.5 && Math.abs(sx - gx) < 0.5 ? [] : [{ k: 'move', T: Math.max(2, Math.abs(sx - gx) / sp), to: { x: to, z: ZL, h } }];
    const dir = Math.sign(sx - gx) || 1, near = Math.abs(sx - gx) < 0.5;
    const trip = (ev: string, top: number): Step[] => [
      { k: 'fork', T: 1.2, y: LEV + 0.05 }, { k: 'move', T: Math.max(2.4, (zP - ZL) / 1.6), to: { x: gx, z: zP, h: 0 } }, { k: 'fork', T: 0.6, y: LEV + BATTEN }, { k: 'mark', ev: ev + ':in' },
      { k: 'fork', T: 0.8, y: LEV + 0.4 }, { k: 'move', T: Math.max(2.4, (zP - ZL) / 1.6), to: home, rev: true }, { k: 'fork', T: 1, y: y0 + 0.6 },
      ...(near ? [] : [{ k: 'turn', T: 1.8, h: (dir * Math.PI) / 2 } as Step, ...side(sx, (dir * Math.PI) / 2)]), { k: 'turn', T: 1.8, h: Math.PI },
      { k: 'fork', T: 1.6, y: top + 0.3 }, { k: 'move', T: 2.4, to: { x: sx, z: zA, h: Math.PI } }, { k: 'fork', T: 0.8, y: top + BATTEN }, { k: 'mark', ev: ev + ':rack' },
      { k: 'fork', T: 0.4, y: top + 0.05 }, { k: 'move', T: 2.4, to: { x: sx, z: ZL, h: Math.PI }, rev: true }, { k: 'fork', T: 1, y: y0 + FORK0 },
      ...(near ? [] : [{ k: 'turn', T: 1.8, h: (-dir * Math.PI) / 2 } as Step, ...side(gx, (-dir * Math.PI) / 2)]), { k: 'turn', T: 1.8, h: 0 },
    ];
    // entra recién cuando el de afuera ya dejó el atado y se alejó de la niveladora
    const A: Step[] = [{ k: 'wait', T: fork.when('s:put') + 2.6 }, ...trip('S', y0 + armTop(0))];
    const tA = maneuver(home, y0 + FORK0, A).T;
    const B: Step[] = [...A, { k: 'wait', T: Math.max(0.2, fork.when('p:put') + 2.6 - tA) }, ...trip('P', y0 + armTop(1))];
    return { plan: maneuver(home, y0 + FORK0, B), y0, rack: { x: sx, z: IR.zb, S: y0 + armTop(0), P: y0 + armTop(1) } };
  })() : null;
  const SLIDE = 3.4, open: [number, number] = lg ? [fork.when('s:door') - 2.6, inner ? inner.plan.when('P:in') + 3 : fork.when('p:put') + 1.2 + SLIDE + 3] : [Infinity, Infinity];
  return { fork, inner, arrive, depart, work: (lg ? fork.when('p:clear') : fork.T) + 0.8, cycle: Math.max(fork.T, inner ? inner.plan.T : 0) + 2,
    lg: lg ? { x: gx, Wk: lg.Wk, y: LEV - 0.175 * K, zf: fz, z: ZB, lev: LEV, slide: SLIDE, open } : null,
    rest: { s: { base: sheetBase }, p: { base: pipeBase } }, drop: { s: { x: xs, z: zs, base: sheetTop }, p: { x: xp, z: zp, base: pipeTop } } };
}
}
function FactoryOps({ w, d, lv, access, ds, place }: { w: number; d: number; lv: number; access: Access | null; ds: Dataset; place: { x: number; z: number; rot: number } }) {
  const cant = !!usePf('cantilever-rack'); // con racks el atado se deja en un brazo, no arriba de la estiba
  const P = useMemo(() => {
    const o = factoryOps(w, d, lv, access, cant); const geo = siteGeo(ds);
    const G = place as never; const put = (q: { x: number; z: number; h: number }) => toWorld(G, { x: q.x - Math.sin(q.h) * AX, z: q.z - Math.cos(q.h) * AX, h: q.h });
    return { ...o, disp: dispatcher({ arrive: o.arrive, depart: o.depart, work: o.work, next: prev => prev.A + o.cycle, place: put, others: t => simTrucks(ds, geo, t) }) };
  }, [w, d, lv, JSON.stringify(access), ds, place.x, place.z, place.rot, cant]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => keepAhead(P.disp, simNow), [P]);
  const fl = useRef<THREE.Group>(null), lift = useRef<THREE.Group>(null), tk = useRef<THREE.Group>(null), fi = useRef<THREE.Group>(null), lifti = useRef<THREE.Group>(null);
  const bs = { s: useRef<THREE.Group>(null), p: useRef<THREE.Group>(null) }, leaf = useRef<THREE.Group>(null);
  useFrame(() => {
    // el ciclo sigue después de que se fue el camión (el autoelevador entra la carga): manda el último turno empezado
    const now = simNow(); const last = P.disp.last(now), sl = last && now <= last.end ? last : null; const t = last ? now - last.A : -1; // t: tiempo dentro del ciclo
    const F = P.fork.at(Math.max(0, t));
    const Tk = !sl ? P.arrive.at(0) : now < sl.A + P.arrive.T ? P.arrive.at(t) : now < sl.D ? P.arrive.at(P.arrive.T) : P.depart.at(now - sl.D);
    const fade = !sl ? 0 : Math.min(1, t / 1, Math.max(0, (sl.end - now) / 1.5));
    const lg = P.lg; if (lg && leaf.current) { const [o0, o1] = lg.open, sm = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };
      const e = sm((t - o0) / 2.6) * sm((o1 - t) / 2.6); leaf.current.scale.y = Math.max(0.07, 1 - e); } // hoja seccional: sube y se enrolla arriba
    const G = fl.current; if (G) { G.position.set(F.x, 0, F.z); G.rotation.y = F.h; rigForklift(G, F.x, F.z, F.h, TOY); }
    if (lift.current) lift.current.position.y = forkLift(F.fork);
    const In = P.inner, Fi = In ? In.plan.at(Math.max(0, t)) : null; // montacargas de adentro (mismo reloj del ciclo)
    if (In && Fi && fi.current) { fi.current.position.set(Fi.x, In.y0, Fi.z); fi.current.rotation.y = Fi.h; rigForklift(fi.current, Fi.x, Fi.z, Fi.h, TOY); if (lifti.current) lifti.current.position.y = forkLift(Fi.fork - In.y0); }
    const ox = Tk.x - Math.sin(Tk.h) * AX, oz = Tk.z - Math.cos(Tk.h) * AX; // cola (origen del modelo)
    const T = tk.current; if (T) { T.position.set(ox, 0, oz); T.rotation.y = Tk.h; T.scale.setScalar(TOY * Math.max(0.001, fade)); T.visible = fade > 0.002; rigTruck(T, ox, oz, Tk.h, TOY); live(T, 'fab-playo', T.visible); setHeadOn(T, !sl || now < sl.A + P.arrive.T || now >= sl.D); } // faros: apagados mientras carga
    for (const k of ['s', 'p'] as const) {
      const g = bs[k].current; if (!g) continue; const tp = P.fork.when(k + ':pick'), td = P.fork.when(k + ':drop');
      const tt = P.fork.when(k + ':take'), tu = P.fork.when(k + ':put');
      if (!last || (t < tp && !sl)) { g.visible = false; continue; }
      g.scale.setScalar(1);
      if (t < tp) { // sobre el camión (sigue al camión mientras entra y crece con él: antes la carga aparecía entera flotando)
        const base = P.rest[k].base, f = Math.max(0.001, fade); g.scale.setScalar(f); g.position.set(ox + (Math.sin(Tk.h) * 3.1 * TOY - Math.cos(Tk.h) * OFF) * f, base * f, oz + (Math.cos(Tk.h) * 3.1 * TOY + Math.sin(Tk.h) * OFF) * f); g.rotation.y = Tk.h - Math.PI / 2; g.visible = fade > 0.002;
      } else if (t < td) { g.position.set(F.x + Math.sin(F.h) * FORK_Z, F.fork - BATTEN, F.z + Math.cos(F.h) * FORK_Z); g.rotation.y = F.h; g.visible = true; }
      else if (t < tt) { const D = P.drop[k]; g.position.set(D.x, D.base, D.z); g.rotation.y = Math.PI; g.visible = true; }
      else if (t < tu) { g.position.set(F.x + Math.sin(F.h) * FORK_Z, F.fork - BATTEN, F.z + Math.cos(F.h) * FORK_Z); g.rotation.y = F.h; g.visible = true; }
      else if (In && Fi) { const K2 = k === 's' ? 'S' : 'P', ti = In.plan.when(K2 + ':in'), tr = In.plan.when(K2 + ':rack'), lg = P.lg!;
        if (t < ti) { g.position.set(lg.x, lg.lev, lg.z); g.rotation.y = Math.PI; } // en la niveladora, hasta que lo toma el de adentro
        else if (t < tr) { g.position.set(Fi.x + Math.sin(Fi.h) * FORK_Z, Fi.fork - BATTEN, Fi.z + Math.cos(Fi.h) * FORK_Z); g.rotation.y = Fi.h; }
        else { g.position.set(In.rack.x, In.rack[K2], In.rack.z); g.rotation.y = Math.PI; } // en el rack
        g.visible = true; }
      else { const lg = P.lg!, u = Math.min(1, Math.max(0, (t - tu - 1.2) / lg.slide)), e = u * u * (3 - 2 * u); // sobre la niveladora; después lo entran
        g.position.set(lg.x, lg.lev, lg.z - e * 3.8); g.rotation.y = Math.PI; g.visible = u < 1; }
    }
  });
  return <>
    <group ref={tk} scale={TOY}><FlatbedTruck rig load={false} /><HeadLights /></group>
    <group ref={fl} scale={TOY}><ForkliftModel liftRef={lift} driver rig /></group>
    {P.inner && <group ref={fi} scale={TOY}><ForkliftModel liftRef={lifti} driver rig /></group>}
    <group ref={bs.s}><CargoBundle kind="sheet" /></group>
    <group ref={bs.p}><CargoBundle kind="pipe" /></group>
    {P.lg && <group position={[P.lg.x, P.lg.y, P.lg.zf]} scale={K}>
      <group ref={leaf} position={[0, 4.0, 0.24]} userData={{ noMerge: true }}>
        <Box p={[0, -2.0, 0]} s={[P.lg.Wk, 4.0, 0.06]} color="#C6D3EE" cast={false} />
        {[0.8, 1.6, 2.4, 3.2].map(y => <Box key={y} p={[0, -y, 0.04]} s={[P.lg!.Wk, 0.05, 0.02]} color="#A9B5C6" cast={false} />)}
      </group>
    </group>}
  </>;
}

/** Cartel del almacén de fábrica: mismo lenguaje que el de los depósitos, pero mínimo (ícono, tipo y nombre).
 *  Con la planilla STOCK cargada muestra cuántos materiales tiene el almacén SAP LDFA; sin ella, DEMO o "Sin datos". */
function FactoryPin({ p, name, mode, onClick }: { p: PlanProp; name: string; mode: 'demo' | 'real'; onClick?: () => void }) {
  const { bz, h, bd, HL, PH } = factoryLayout(p.w, p.d, propLevel(p));
  const snap = useErpStock(s => s.snap); const mats = useMemo(() => new Set(erpRowsOf(snap, 'FAB').map(r => r.material)).size, [snap]); const st = mats ? null : factoryStock(mode); const pcts = useSitePcts('FAB');
  const locked = useAlmacenBloqueado()('FAB'); const tareas = useCartelTareas('FAB');
  return <CrispHtml avoid foot position={[0, HL + PH + h + bd * 0.06 + 2, bz]} zIndexRange={[40, 0]}>
    <MapTag id="FAB" name={name} locked={locked} icon={<FactoryIcon strokeWidth={1.6} />} demo={!!st} pcts={mats ? pcts : null} tareas={tareas} onClick={onClick} action="Ver su stock"
      value={mats || (st ? st.units : null)} unit={mats ? 'materiales' : 'unidades'} />
  </CrispHtml>;
}

/** Vehículos del almacén de fábrica: camión ALAS en un muelle, playo con caños en otro y montacargas trabajando. */
function FactoryFleet({ w, d, lv = 0, demo = false, access = null, ds, place }: { w: number; d: number; lv?: number; demo?: boolean; access?: Access | null; ds?: Dataset; place: { x: number; z: number; rot: number } }) {
  const { fz, A, trucks, zw, cx0, cx1, yOf, box, flat, two: up } = factoryLayout(w, d, lv);
  const ops = demo && !!ds && flat !== null && zw > 0; // DEMO: el playo y el autoelevador de caños pasan a ser el ciclo animado
  const inside = !!usePf('cantilever-rack') && !!innerRacks(factoryLayout(w, d, lv)); // el estacionado trabaja adentro (FactoryOps)
  // los que trabajan circulan por el carril del frente, delante de los camiones (si el patio no da, no se ponen)
  const lane = fz + A - 2.4, work = !trucks || A >= 18;
  return <>
    {trucks && box !== undefined && <group position={[box, yOf(box), fz + DOCK_GAP]} scale={TOY}><TruckModel brand="alas" carrier="ALAS" doorsOpen /></group>}
    {ops ? <FactoryOps w={w} d={d} lv={lv} access={access} ds={ds!} place={place} /> : flat !== null && <group position={[flat, yOf(flat), fz + DOCK_GAP]} scale={TOY}><FlatbedTruck /></group>}
    {/* montacargas con un atado de caños, saliendo del acopio de caños hacia los muelles */}
    {work && !ops && <group position={[cx0 + 2.4, yOf(cx0 + 2.4), lane]} rotation={[0, Math.PI / 2, 0]} scale={TOY}>
      <ForkliftModel driver />
      <group position={[0, 0.22, 1.75]} scale={IND / TOY}><PipeBundle p={[0, 0, 0]} len={4.4} /></group>
    </group>}
    {/* montacargas con un atado de chapas, saliendo del acopio de chapas hacia los muelles */}
    {work && zw > 0 && !up && <group position={[cx1 - 2.4, yOf(cx1 - 2.4), lane]} rotation={[0, -Math.PI / 2, 0]} scale={TOY}>
      <ForkliftModel driver />
      <group position={[0, 0.22, 1.75]} scale={IND / TOY}><SheetBundle p={[0, 0, 0]} len={4.4} w={1.0} /></group>
    </group>}
    {/* montacargas estacionado en la vereda de la fachada, frente al acopio de caños */}
    {zw > 0 && !(ops && inside) && <group position={[-w / 2 + 8, yOf(-w / 2 + 8), fz + 1.8]} rotation={[0, -Math.PI / 2, 0]} scale={TOY}><ForkliftModel /></group>}
  </>;
}

/** Camiones estacionados (pedido del usuario, 9 dic 2026): dos playos grandes con carga a la vista, uno con atados de
 *  chapas y otro con 5 bobinas grandes. Van a lo largo del lado más largo del recuadro, uno al lado del otro. */
function ParkedTrucks({ w, d }: { w: number; d: number }) {
  const along = d >= w, span = along ? w : d, gap = Math.min(3.8, span / 4);
  return <group rotation={[0, along ? 0 : Math.PI / 2, 0]}>
    {(['sheets', 'coils'] as const).map((c, i) => <group key={c} position={[(i ? 1 : -1) * gap, 0, -9.3]} scale={TOY}><FlatbedTruck cargo={c} /></group>)}
    {/* demarcación de los dos lugares */}
    {[-1, 0, 1].map(k => <Box key={k} p={[k * gap * 2, 0.04, 0.3]} s={[0.16, 0.02, 21]} color="#FFFFFF" cast={false} recv={false} />)}
  </group>;
}

/** Hoja de portón corredizo industrial: chapa gris nervada (gris medio, pedido del usuario), marco, ruedas sobre el riel. */
function GateLeaf({ len, H }: { len: number; H: number }) {
  const n = Math.max(4, Math.round(len / 0.55)); // casi a la altura de la muralla
  return <Batch>
    <Box p={[0, 0.2 + H / 2, 0]} s={[len, H, 0.08]} color="#6B7380" rough={0.55} metal={0.3} />
    {[-1, 1].map(s => Array.from({ length: n }, (_, i) => <Box key={`${s}${i}`} p={[-len / 2 + (len * (i + 0.5)) / n, 0.2 + H / 2, s * 0.055]} s={[0.07, H - 0.2, 0.03]} color="#7A828F" cast={false} />))}
    {[0.2 + 0.06, 0.2 + H - 0.06, 0.2 + H * 0.5].map(y => <Box key={'h' + y} p={[0, y, 0]} s={[len + 0.04, 0.12, 0.14]} color="#565E6A" cast={false} />)}
    {[-1, 1].map(s => <Box key={'v' + s} p={[s * (len / 2 - 0.06), 0.2 + H / 2, 0]} s={[0.12, H, 0.14]} color="#565E6A" cast={false} />)}
    {[-0.35, 0.35].map(t => <Cyl key={'r' + t} p={[t * len, 0.13, 0]} r={0.12} h={0.1} rot={[Math.PI / 2, 0, 0]} color="#2F343C" cast={false} seg={12} />)}
  </Batch>;
}
/** Portón corredizo de la muralla: se abre solo cuando se acerca un camión y se cierra cuando no viene ninguno.
 *  Abierto queda detrás del muro (nunca sobresale): una hoja hacia el lado con muro suficiente o, si ninguno alcanza,
 *  dos hojas que se abren a los dos lados. room = largo de muro libre a la izquierda y a la derecha de la abertura. */
function WallGate({ g0, g1, H, room }: { g0: number; g1: number; /** alto de la hoja */ H: number; room: { l: number; r: number } }) {
  const len = g1 - g0, cx = (g0 + g1) / 2, z = -WALL_T / 2 - 0.4;
  const one = room.l >= len + 0.8 ? -1 : room.r >= len + 0.8 ? 1 : 0;
  const leaves = one ? [{ L: len + 0.3, c: cx, o: cx + one * (len + 0.6) }]
    : [{ L: len / 2 + 0.15, c: g0 + len / 4, o: g0 + len / 4 - Math.min(len / 2 + 0.6, Math.max(0, room.l - len / 4 - 0.4)) }, { L: len / 2 + 0.15, c: g1 - len / 4, o: g1 - len / 4 + Math.min(len / 2 + 0.6, Math.max(0, room.r - len / 4 - 0.4)) }];
  const mark = useRef<THREE.Group>(null), refs = useRef<(THREE.Group | null)[]>([]), u = useRef(0), w = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const m = mark.current; if (!m) return; m.getWorldPosition(w);
    const target = truckNear(w.x, w.z, 70) ? 1 : 0; // un camión a menos de 70 m: abre (tarda ~2,5 s)
    u.current += Math.sign(target - u.current) * Math.min(Math.abs(target - u.current), Math.min(dt, 0.1) * 0.4);
    const e = u.current * u.current * (3 - 2 * u.current);
    leaves.forEach((lf, i) => { const g = refs.current[i]; if (g) g.position.x = lf.c + (lf.o - lf.c) * e; });
  });
  const x0 = Math.min(...leaves.map(l => Math.min(l.c, l.o) - l.L / 2)), x1 = Math.max(...leaves.map(l => Math.max(l.c, l.o) + l.L / 2));
  return <>
    <group ref={mark} position={[cx, 0, 0]} />
    <Box p={[(x0 + x1) / 2, 0.03, z]} s={[x1 - x0, 0.06, 0.12]} color="#3A414C" cast={false} />
    {leaves.map((lf, i) => <group key={i} ref={el => (refs.current[i] = el)} position={[lf.c, 0, z]} userData={{ noMerge: true }}><GateLeaf len={lf.L} H={H} /></group>)}
  </>;
}

/** Muralla de ladrillo visto con coronamiento, pilares cada ~12 y un portón abierto donde la cruza una calle. */
const WALL_H = 4.2, WALL_T = 0.55; // más alta (pedido del usuario, 9 dic 2026)
function Wall({ p, plan }: { p: PlanProp; plan: SitePlan }) {
  const half = p.w / 2; const gaps = wallGaps(p, plan); const GH = Math.min(GATE.hMax, Math.max(GATE.hMin, p.gateH ?? GATE.h));
  const segs: [number, number][] = []; let a = -half;
  for (const [g0, g1] of gaps) { if (g0 > a) segs.push([a, g0]); a = Math.max(a, g1); }
  if (a < half) segs.push([a, half]);
  const gray = p.finish === 'gris'; const CAP = gray ? '#E4E7EC' : '#EFE7DD';
  // ladrillo: textura y blanco; gris: color plano de revoque (sin textura)
  const face = (len: number) => (gray ? { color: '#C3CFEA' } : TOY_ON ? { color: TP.brick, rough: TOY_R } : { map: brickTex(Math.max(1, Math.round(len / 3))), color: '#FFFFFF' });
  const pier = (x: number, k: string, big = false) => { const s = big ? 1.3 : 0.95, hh = big ? Math.max(WALL_H, GH) + 0.7 : WALL_H + 0.25;
    return <group key={k}>
      <Box p={[x, hh / 2, 0]} s={[s, hh, s]} {...(gray ? { color: '#B4C2E2' } : face(3))} />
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
      <WallGate g0={g0} g1={g1} H={GH} room={{ l: (segs.find(q => Math.abs(q[1] - g0) < 1e-6) ?? [g0, g0]).reduce((a, b) => b - a), r: (segs.find(q => Math.abs(q[0] - g1) < 1e-6) ?? [g1, g1]).reduce((a, b) => b - a) }} />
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
