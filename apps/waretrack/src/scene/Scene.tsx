/* Escena 3D de WARETRACK ALAS (React Three Fiber) — v3.
 * Un único mundo con los dos depósitos. Tres composiciones de cámara:
 *  - GENERAL (scope ALL): los dos depósitos simplificados.
 *  - DEPÓSITO: el elegido en detalle y en primer plano; el otro, simplificado y sin actividad.
 *  - TRASLADO: al elegir un camión en ruta, se encuadran origen y destino con el recorrido.
 * Todo lo que representa la operación sale del dato registrado. En DEMO se agrega la simulación (sim.ts).
 * Rendimiento: materiales/geometrías compartidos y mallas estáticas fusionadas (batch.tsx), calidad adaptativa
 * según los FPS medidos, sombras ajustadas al área visible y redibujado solo cuando hay movimiento. */
import { useAlmacenBloqueado } from '../data/tareas';
import { useCartelTareas } from '../data/tareasResumen';
import { addEffect, Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, OrbitControls, SoftShadows } from '@react-three/drei';
import { erpRowsOf, useErpStock } from '../data/erpStock';
import { useSitePcts } from '../ui/overview';
import { CrispHtml } from './crisp';
import { Bloom, EffectComposer, FXAA, N8AO, SMAA, TiltShift2, ToneMapping } from '@react-three/postprocessing';
import { WheelPool } from './wheels';
import { afterBoot, bootDone, bootFinished, bootStep } from '../ui/boot';
import { EffectPass, SMAAPreset, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { useStore } from '../data/store';
import { createRef, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { unlive, covered, live, units } from './traffic';
import { baysOf, parkSpot } from './bays';
import { cargoAt, dockAt, dockDoorOpen, stageSpot, truckDoorOpen, PALLETS } from './dockops';
import { zonePlan, zoneSpots } from './zoneops';
import { YardOps } from './yardops';
import { ReceptionOps, receptionAt, receptionFits, receptionFor } from './reception';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import './softLight';
import type { OrbitControls as OC } from 'three-stdlib';
import type { Dataset, Scope, WarehouseId, Truck as TruckT, Forklift as ForkliftT, ZoneLayout, Warehouse, SitePlan, PlanProp, PlanCross } from '../domain/types';
import { STATUS_META, TRANSIT, type StockStatus } from '../domain/calc';
import { dockX, floorLift, RAMP_L, RAMP_W, rampX, locationSlot, stagingSlots, LEVEL_H, zoneCell, type Slot } from './layout';
import { arrowTex, asphaltTex, blueWallTex, crateTex, doorTex, floorTex, numberTex, STUDIO_EDGE, whiteWallTex, woodTex } from './textures';
import { Batch, TOY_METAL, TOY_ROUGH, UNIT_PLANE, basicMat, setCheap, setMetalScale, stdMat, useCheap } from './batch';
import { Blob, Bollard, Box, Cyl, ForkliftModel, PAL, PalletModel, Plane, REG, Round, SelectBox, TruckModel, rigForklift, rigTruck, setHeadOn } from './models';
import { liveCrew } from './live';
import { isDemo, type DockState, dockStateOf, PHASE_LABEL, SIM, simFrame, depotFade, depotNow, dockClock, isRest, opForklifts, restBlending, restW, simNow, transitSim, transitsOf, truckDrive, truckSim, useSimPlaying } from './sim';
import { MapTag, hotTag } from './tag';
import { Warehouse as WarehouseIcon } from 'lucide-react';
import { PfPiece, usePf } from './polyfork';
import { DOCK_GAP, K, enclosure, yardD, CROSS, CROSS_W, ROAD_Z, SITE_BACK, TOWER_DX, TOWER_DZ, lotSides, TOY, WALK, mainProf, planOf, poseOn, propBox, propFront, roundIsland, roundPave, siteBoxes, siteGeo, gateSpan, toWorld, transitRoute, type Box as SiteBox, type SiteGeo } from './yard';
import { DockCanopy, GableRoof, Ribs, WaterTower, roofRise, styleOf } from './architecture';
import { DEBUG_HUD, DebugHud, PerfProbe } from './perf';
import { isToy, TOY_ON, TOY_R, TP } from './toyTheme';
import { apronLayout, type IBox } from './apron';
import { CARTON_GEO, PALLET, PALLET_GEO } from './pallet';
import { SHOW, Showroom, showroomBox, showroomH } from './showroom';
import { BakedShadows } from './shadows';
import { footOf, type Caster } from './shadowGeo';
import { DayNight, StreetLamps, envIntensity, nightK, skyNow, sunPos, useSky } from './night';
import { FLOOR_SIZE, floorMat, GradeEffect } from './atmosphere';
import { MotionBlurPass } from './motionBlur';
import { along, backInside, carry, damp, flightAt, flightDur, glide, mapKey, motionEnd, motionFrame, moveDpr, onFlight, sharpDpr, rts, zoomAbout } from './rts';
import { Units } from './units';
import { MiniMapPainter } from './minimap';
import { AARegion, RegionSMAA } from './aa';
import { StillPass } from './still';
import { Props, propShadows, RAMP_MAT, rampGeo } from './props';
import { useHomeView, useStartView, type CamView, type CamViews, type HomeView } from './camView';
import { setLanded, stage, stageMoved, useLanded, useStagePins, type FrameKind, type RigApi } from './stage';
import { gsap, Pop, reduced } from '../ui/motion';

export type StatusMaps = Record<WarehouseId, Map<string, StockStatus>>;
export type CamCmd = { n: number; kind: 'in' | 'out' | 'left' | 'right' | 'reset' };
export interface SceneProps {
  ds: Dataset; scope: Scope; intel: boolean; interior: boolean; visible: Set<StockStatus> | null;
  status: StatusMaps; selected: string | null; onSelect: (key: string | null) => void; cmd: CamCmd; highlight?: Set<string>;
  /** false = la escena sigue armada pero oculta (otra sección): no dibuja nada hasta volver */ active?: boolean;
  /** píxeles que tapa un panel a la derecha / abajo: se corre el encuadre la mitad */ panelRight?: number; panelBottom?: number; panelTop?: number; /** columna fija a la izquierda */ panelLeft?: number;
  /** pantallas angostas (< 1280 px): alto de la hoja inferior que tapa el mapa (0 = sin hoja) */ panelSheet?: number;
  /** Ajustes: free = la cámara queda donde la deja el usuario; views = vistas en edición (las que verían todos) */ studio?: { free: boolean; views: CamViews; /** se está armando la entrada a la Fábrica */ fab?: boolean };
  /** (interno) zonas del mundo ocupadas por otros predios y calles: ahí no van pallets de adorno */ keepOut?: Record<string, SiteBox[]>;
}

/* ROAD_Z, LANE, TOY y gateX viven en yard.ts (los comparte la simulación). Los autoelevadores dentro de los
 * racks quedan a escala real para que entren en los pasillos. */
/* Paleta maqueta (5 dic 2026): azul intenso para edificios, blanco para fachadas, gris muy claro para el pavimento,
 * amarillo para autoelevadores y demarcación. Sin negros dominantes. */
const C = { rack: '#2F6BE6', beam: '#F59E2E', dim: '#DCE2EA', yellow: '#F6BE62', road: '#C6D2EC', walk: '#F9FAFC', /** vereda dentro de las murallas: gris */ walkIn: '#CBD6EE', ground: '#EEF2FB', lot: '#D3DEF8', yard: '#DEE7FB' }; // terreno y patio grises alrededor de los almacenes (pedido 9 dic 2026)
const BLUE = '#5C8AF0', WHITE = '#F5F7FB';
const RANK: StockStatus[] = ['CRITICO', 'SOBRESTOCK', 'SIN_MOVIMIENTO', 'BAJA', 'ALTA', 'NORMAL', 'SIN_HISTORIAL'];
const worst = (a: StockStatus, b: StockStatus) => (RANK.indexOf(a) <= RANK.indexOf(b) ? a : b);
/** Tanque de agua: esquina delantera izquierda del predio, donde antes estaban los contenedores. */
const CARTON = TP.carton;
const hash = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Curva de aceleración/frenado de vehículos (GSAP). El tiempo lo da el reloj de la simulación. */
addEffect(simFrame); // un solo reloj por cuadro para todo lo que se mueve
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
/** Cursor ALAS (alas-cursor.js, lo carga alas-client.js): el mapa es un <canvas>, así que se le dice qué hay debajo. */
const alasCursor = (k: 'link' | 'grab' | null) => (window as unknown as { AlasCursor?: { hint: (k: string | null) => void } }).AlasCursor?.hint(k);
const cursor = (on: boolean) => { document.body.style.cursor = on ? 'pointer' : ''; alasCursor(on ? 'link' : null); };
const UNIT_BOX_GEO = new THREE.BoxGeometry(1, 1, 1);


/* ───────── Calidad adaptativa ───────── */
interface Tier { /** sombras PCSS (las más suaves, caras por píxel); si no, PCF con radio */ pcss?: boolean; /** redibujar el mapa de sombra cada N cuadros */ shEvery?: number; name: string; dpr: number; ao: boolean; smaa: boolean; shadow: number; env: boolean; post: boolean; /** MSAA del pase de posproceso (sin SMAA) */ msaa: number; tilt: boolean; /** suavizado barato de un solo pase */ fxaa?: boolean }
const TIERS: Tier[] = [
  // bajo: resolución nativa (nunca por debajo de 1: se ve borroso); sombras horneadas (manchas) + SMAA
  { name: 'bajo', dpr: 1, ao: false, smaa: true, fxaa: false, shadow: 0, env: false, post: true, msaa: 0, tilt: false },
  // 9 dic 2026 (pedido del usuario: bordes suaves y sombras ultra suaves): SMAA en calidad máxima y, en alto, mapa de
  // sombras 4096 para que el PCSS no muestre escalones. Sin MSAA en el posproceso: al resolver las muestras sobre la
  // imagen HDR deja puntitos blancos en todos los bordes (medido: con 0 no hay, con 2 aparecen y con 8 empeoran).
  // 10 dic 2026 (F0 rendimiento, medido en una GeForce GT 710 a 1600×900): PCSS costaba más de la mitad del cuadro
  // (15 → 39 FPS con PCF) y SMAA ULTRA otro tanto. En medio: sombra PCF con radio, mapa 1024 redibujado cada 2 cuadros
  // (a la vista igual que 2048) y FXAA → ~49 FPS, p95 26 ms.
  // 12 dic 2026 (pedido del usuario: "no quiero verlo con dientes de sierra"; eligió bordes limpios a ~40 FPS antes que
  // FXAA a 60): SMAA en todas las calidades. Medido en GT 710: FXAA ~59 FPS, SMAA ~40 FPS, MSAA 4x ~16 FPS.
  // 12 dic 2026 (pedido "60 FPS estables en todos los apartados"; medido en GT 710 a 1600×900, vista general): el lienzo va
  // sin antialias propio (el posproceso siempre está y ya suaviza con SMAA: el MSAA del lienzo solo gastaba), sin el
  // desenfoque de movimiento (no actuaba y pedía la profundidad) y el tilt-shift queda solo en alto. Bajo: 50 → 60 FPS
  // (p95 17 ms) con SMAA HIGH; medio, con sombras reales, llega a ~50: en esa placa el regulador se queda en bajo.
  // Además el lienzo es opaco y sin profundidad (alpha/depth en false): el posproceso dibuja todo el cuadro con su propia
  // profundidad, y un lienzo transparente obliga al navegador a mezclarlo con la página en cada cuadro. Medido: 52 → 60
  // FPS sin saltos en bajo, imagen idéntica.
  { name: 'medio', shEvery: 2, dpr: 1, ao: false, smaa: true, fxaa: false, shadow: 1024, env: false, post: true, msaa: 0, tilt: false },
  { name: 'alto', pcss: true, dpr: Math.min(1.5, typeof window !== 'undefined' ? window.devicePixelRatio : 1), ao: true, smaa: true, shadow: 4096, env: true, post: true, msaa: 0, tilt: true },
];
/** Calidad fija para pruebas: ?q=bajo|medio|alto en la URL, o localStorage 'wt-calidad'. Si no, es automática. */
function forcedTier(): number | null {
  const q = (location.search.match(/[?&]q=(bajo|medio|alto)/)?.[1]) ?? localStorage.getItem('wt-calidad');
  const i = TIERS.findIndex(t => t.name === q); return i >= 0 ? i : null;
}

/** Ajuste automático de calidad según el tiempo real de cada cuadro (ventanas de 2 s mientras hay animación).
 *  Baja apenas el promedio supera 24 ms (< 42 FPS) y ese nivel queda como techo (se recuerda en el equipo);
 *  sube solo si se sostiene en 60 FPS durante 6 s y el techo lo permite. Así no oscila ni se traba al cambiar de vista. */
/** v3 (24 dic 2026): el tope viejo se guardó sin medir la placa; se ignora para que vuelva a medir */
const MAX_KEY = 'wt-calidad-max-3';
/** Tiempo real de la placa por cuadro (ms) por debajo del cual conviene subir de calidad. Contar cuadros no alcanza: una GT 710
 *  llega justo a 60 en 'bajo', subía a 'medio', no daba, y volvía a bajar, con dos congelamientos al abrir el mapa. Además
 *  'bajo' ya tiene la imagen quieta en calidad de estudio (still.tsx): subir solo vale la pena si sobra placa. */
const GPU_ROOM = 4; const perfGpu = { ms: Infinity }; if (DEBUG_HUD) (window as unknown as { __wtGpu: unknown }).__wtGpu = perfGpu;
/** Hasta cuándo la escena está en movimiento a propósito (vuelo de cámara, arrastre, entrada a un depósito). En ese lapso
 *  el regulador de calidad no mide ni cambia nada: subir de calidad recompila todos los shaders (en una GT 710, ~4 s con la
 *  pantalla congelada) y caía justo en medio del zoom al abrir un almacén (11 dic 2026). */
let busyUntil = 0;
export const markBusy = (ms: number) => { busyUntil = Math.max(busyUntil, performance.now() + ms); };
/** Hasta cuándo vuela la cámara: en el vuelo el mapa de sombras queda quieto (el sol y casi todo están fijos). Volver a
 *  la vista general bajaba a ~25 FPS en una GT 710 por el pase de sombras de todo el predio (11 dic 2026). */
let flyUntil = 0; const flying = () => performance.now() < flyUntil;
/** Mide lo que tarda la placa en cada cuadro, sin frenarla (consulta asíncrona). Infinity si el navegador no lo permite. */
function useGpuTime(on: boolean) {
  const gl = useThree(s => s.gl); const ms = useRef(Infinity); const st = useRef<{ q: WebGLQuery | null; open: boolean; wait: number; list: number[] }>({ q: null, open: false, wait: 0, list: [] });
  const ext = useMemo(() => (on ? (gl.getContext().getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null) : null), [gl, on]);
  useFrame(() => {
    const g = gl.getContext() as WebGL2RenderingContext, s = st.current; if (!ext) return;
    if (s.q && !s.open) { // el resultado llega unos cuadros después
      if (!g.getQueryParameter(s.q, g.QUERY_RESULT_AVAILABLE)) return;
      if (!g.getParameter(ext.GPU_DISJOINT_EXT)) { s.list.push(g.getQueryParameter(s.q, g.QUERY_RESULT) / 1e6); if (s.list.length > 9) s.list.shift(); if (s.list.length >= 5) ms.current = [...s.list].sort((a, b) => a - b)[s.list.length >> 1]; }
      g.deleteQuery(s.q); s.q = null; s.wait = 12;
    }
    if (s.wait-- > 0 || s.q) return; s.q = g.createQuery(); if (s.q) { g.beginQuery(ext.TIME_ELAPSED_EXT, s.q); s.open = true; }
  }, 0.5);
  useFrame(() => { const s = st.current; if (ext && s.open) { (gl.getContext() as WebGL2RenderingContext).endQuery(ext.TIME_ELAPSED_EXT); s.open = false; perfGpu.ms = ms.current; } }, 2);
  return ms;
}
function QualityGovernor({ tier, setTier }: { tier: number; setTier: (t: number) => void }) {
  const acc = useRef({ t: 0, n: 0, good: 0, skip: 1.5, slow: 0 });
  const gpu = useGpuTime(tier === 0);
  useFrame((_, dt) => {
    const a = acc.current;
    if (performance.now() < busyUntil) { a.t = 0; a.n = 0; a.good = 0; a.slow = 0; return; } // en movimiento: no se mide
    if (a.skip > 0) { a.skip -= dt; return; } // tras un cambio se ignora la recompilación
    a.t += dt; a.n++; if (a.t < 2) return;
    const ms = (a.t / a.n) * 1000; a.t = 0; a.n = 0;
    const max = Number(localStorage.getItem(MAX_KEY) ?? TIERS.length - 1);
    // por encima del mínimo, la calidad se queda solo si sostiene ~60 FPS: muy lento, o algo lento dos ventanas seguidas
    // (unos 4 s), baja y no vuelve a subir. Sin esto se quedaba en ~45 FPS, entre los dos umbrales.
    // 12 dic 2026: el objetivo vuelve a ser 60 FPS (pedido del usuario); el SMAA de bajo ya entra en 60 en una GT 710
    a.slow = ms > 18.5 ? a.slow + 1 : 0;
    if (tier > 0 && (ms > 24 || a.slow >= 2)) { localStorage.setItem(MAX_KEY, String(tier - 1)); a.good = 0; a.slow = 0; a.skip = 1.5; setTier(tier - 1); return; }
    if (ms < 17.6) a.good++; else a.good = 0;
    if (a.good >= 3 && tier < max && (tier > 0 || gpu.current < GPU_ROOM)) { a.good = 0; a.slow = 0; a.skip = 1.5; setTier(tier + 1); }
  });
  return null;
}

/* ───────── Instancias ───────── */
const POP_O = new THREE.Object3D();
/** Rebote elástico de las cajas al aparecer (fase 3). */
const POP_EASE = gsap.parseEase('elastic.out(1, 0.55)');
/** pop: cada vez que cambia a un valor verdadero, las cajas aparecen desde el piso con rebote elástico y escalonadas,
 *  después de popDelay s (al entrar a un depósito: cuando la cámara ya casi llegó). Avanza por cuadros con paso máximo
 *  de 0,1 s: armar el depósito traba la escena un instante y con la hora real la animación se saltaba entera. */
function Boxes({ items, geo, map, onClick, onHover, cast = true, rough = 0.75, metal = 0.02, pop, popDelay = 0.3 }: { items: IBox[]; geo?: THREE.BufferGeometry; map?: THREE.Texture; onClick?: (i: number, e: ThreeEvent<MouseEvent>) => void; onHover?: (i: number | null) => void; cast?: boolean; rough?: number; metal?: number; pop?: boolean; popDelay?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null); const inv = useThree(s => s.invalidate);
  const anim = useRef<number | null>(null); // tiempo de la animación (s; negativo = esperando)
  useEffect(() => { if (!pop || reduced() || !items.length) return; anim.current = -popDelay; inv(); }, [pop]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((_, delta) => {
    const m = ref.current; if (anim.current === null || !m) return;
    const t = (anim.current += Math.min(delta, 0.1)), n = items.length, step = Math.min(0.035, 0.7 / n), dur = 0.75; const o = POP_O;
    items.forEach((b, i) => { const k = Math.max(0, Math.min(1, (t - i * step) / dur)); const s = k <= 0 ? 0.0001 : k >= 1 ? 1 : Math.max(0.0001, POP_EASE(k));
      o.position.set(b.x, b.y - b.sy / 2 + (b.sy * s) / 2, b.z); o.scale.set(b.sx * s, b.sy * s, b.sz * s); o.rotation.set(0, b.ry || 0, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.instanceMatrix.needsUpdate = true;
    if (t > (n - 1) * step + dur) anim.current = null; else inv();
  });
  const cheap = useCheap();
  const vc = !!geo?.attributes.color; // pallet y caja: el tono de cada pieza va por vértice y multiplica el de la instancia
  const mat = useMemo(() => cheap ? new THREE.MeshLambertMaterial({ map: map ?? null, vertexColors: vc }) : new THREE.MeshStandardMaterial({ map: map ?? null, vertexColors: vc, roughness: Math.max(rough, TOY_ROUGH), metalness: Math.min(metal, TOY_METAL) }), [map, rough, metal, cheap, vc]);
  useEffect(() => () => mat.dispose(), [mat]);
  useLayoutEffect(() => {
    const m = ref.current; if (!m) return; const o = new THREE.Object3D(); const c = new THREE.Color();
    items.forEach((b, i) => { o.position.set(b.x, b.y, b.z); o.scale.set(b.sx, b.sy, b.sz); o.rotation.set(0, b.ry || 0, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(b.color)); });
    m.count = items.length; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere();
  }, [items, mat]);
  if (!items.length) return null;
  return (
    <instancedMesh key={items.length} ref={ref} args={[geo ?? UNIT_BOX_GEO, mat, items.length]} castShadow={cast} receiveShadow
      onClick={onClick ? e => { e.stopPropagation(); if (e.instanceId !== undefined) onClick(e.instanceId, e); } : undefined}
      onPointerMove={onHover ? e => { e.stopPropagation(); onHover(e.instanceId ?? null); cursor(true); } : undefined}
      onPointerOut={onHover ? () => { onHover(null); cursor(false); } : undefined} />
  );
}

/* ───────── Edificio ───────── */
/** Portón seccional: sube cuando hay un camión operando en el muelle. */
function DockDoor({ open, toy = false }: { open: () => boolean; toy?: boolean }) {
  const g = useRef<THREE.Group>(null); const st = useRef({ k: open() ? 1 : 0, target: open() ? 1 : 0 }); const inv = useThree(s => s.invalidate);
  const tw = useRef<gsap.core.Tween | null>(null);
  useEffect(() => () => { tw.current?.kill(); }, []);
  useFrame(() => {
    const t = open() ? 1 : 0; const S = st.current; if (t === S.target) return; S.target = t;
    tw.current?.kill();
    // abre con arranque suave y frena arriba; cierra un poco más rápido
    tw.current = gsap.to(S, { k: t, duration: reduced() ? 0.01 : t ? 1.9 : 1.4, ease: t ? 'power2.inOut' : 'power3.in', onUpdate: () => {
      if (g.current) { const sy = 1 - S.k * 0.82; g.current.scale.y = sy; g.current.position.y = 4.0 - sy * 2.0; } inv();
    } });
  });
  const sy0 = 1 - st.current.k * 0.82;
  return <group ref={g} userData={{ noMerge: true }} scale={[1, sy0, 1]} position={[0, 4.0 - sy0 * 2.0, 0]}>
    {/* toy: hoja lisa clara con juntas en relieve (sin textura); el Batch interno la deja en una sola malla que sube con el grupo */}
    {toy ? <Batch><Box p={[0, 0, 0.1]} s={[3.6, 4.0, 0.08]} color={TP.door} rough={TOY_R} />{[-1.2, -0.4, 0.4, 1.2].map(y => <Box key={y} p={[0, y, 0.16]} s={[3.5, 0.08, 0.05]} color={TP.doorGroove} rough={TOY_R} cast={false} />)}</Batch>
      : <Box p={[0, 0, 0.1]} s={[3.6, 4.0, 0.08]} map={doorTex()} rough={0.45} metal={0.15} />}
  </group>;
}

/** Luz de estado sobre cada muelle: verde libre, ámbar maniobra, roja ocupado. Cambia con la simulación. */
const LED: Record<DockState, string> = { libre: '#22C55E', maniobra: '#F59E0B', ocupado: '#EF4444' };
function DockLed({ state, on }: { state: () => DockState; /** se ve solo de cerca; se decide por cuadro, sin redibujar el edificio */ on: () => boolean }) {
  const m = useRef<THREE.MeshStandardMaterial>(null); const cur = useRef<DockState | null>(null); const g = useRef<THREE.Group>(null);
  useFrame(() => { if (g.current) g.current.visible = on(); const s = state(); if (s === cur.current || !m.current) return; cur.current = s; m.current.color.set(LED[s]); m.current.emissive.set(LED[s]); });
  return <group ref={g} visible={false} userData={{ noMerge: true }}><mesh position={[-1.25, 4.36, 0.6]}><boxGeometry args={[0.62, 0.3, 0.12]} /><meshStandardMaterial ref={m} color={LED.libre} emissive={LED.libre} emissiveIntensity={0.85} roughness={0.4} toneMapped={false} /></mesh></group>;
}

/** Rampa de acceso de la Central (piso a nivel de andén): ancho, largo y centro x respecto de la puerta de personal. */
/** topes de Luque-Sanber: amarillos como antes (la goma del modelo es negra) */
const BUMP_YELLOW = { '#1F2937': C.yellow, '#2B3445': '#D9A70F' };
const BuildingM = memo(Building);
function Building({ W, gs, tower, interior, near, docksOpen, dockState, onPick, sel }: { dockState: (i: number) => DockState; W: Warehouse; gs: 1 | -1; tower: SiteGeo['tower']; interior: boolean; /** ¿se mira de cerca? (por cuadro) */ near: () => boolean; docksOpen: (i: number) => boolean; onPick: () => void; onDock: (i: number) => void; sel: string | null }) {
  const { w, d, h } = W.layout.building; const t = 0.4; const low = 1.4; const style = styleOf(W);
  const toy = isToy(W); // estilo juguete: colores planos y relieve real en lugar de texturas
  const pfShelter = usePf('dock-shelter'), pfLev = usePf('dock-leveller'), pfBump = usePf('dock-bumper'); // piezas de muelle Polyfork (piloto)
  const wallP = (m: THREE.Texture) => (toy ? { color: TP.blue, rough: TOY_R } : { map: m, rough: 0.45, metal: 0.2 });
  const whiteP = toy ? { color: TP.white, rough: TOY_R } : { map: undefined as THREE.Texture | undefined, rough: 0.5 };
  const trim = BLUE; // remates azules sobre la chapa clara (referencia del usuario, 23 dic 2026)
  const docks = Array.from({ length: W.layout.docks }, (_, i) => gs * dockX(W.layout, i)); // con el portón a la izquierda, el muelle 1 queda a la derecha
  const rib = (len: number) => { const x = blueWallTex(1).clone(); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(Math.max(1, Math.round(len / 5)), 1); x.needsUpdate = true; return x; };
  const bw = useMemo(() => rib(d), [d]); const bb = useMemo(() => rib(w), [w]);
  useEffect(() => () => { bw.dispose(); bb.dispose(); }, [bw, bb]);
  const ww = useMemo(() => { const x = whiteWallTex(Math.round(w / 3)).clone(); x.needsUpdate = true; return x; }, [w]);
  const front = interior ? low : h; const right = interior ? low : h;
  const segs: [number, number][] = []; { let x0 = -w / 2; const dw = 3.7 * K; for (const x of docks) { segs.push([x0, x - dw / 2]); x0 = x + dw / 2; } segs.push([x0, w / 2]); }
  const doorX = floorLift(W.layout) ? rampX(w) : -w / 2 + 2.4;
  // piso a nivel de andén (Central, dato del usuario): el galpón va sobre una base de hormigón a la altura de la caja del camión
  const L = floorLift(W.layout), Lk = L / K, RW = RAMP_W, RL = RAMP_L;
  return (
    <group onClick={e => { e.stopPropagation(); if (e.delta < 6 && !covered(e.ray, e.distance)) onPick(); }} onPointerMove={e => { e.stopPropagation(); const on = !e.buttons && !covered(e.ray, e.distance); cursor(on); hotTag(on ? W.id : null); }} onPointerOut={() => { cursor(false); hotTag(null); }}>
      <Batch>
        <Blob p={[0, 0.03, 0]} s={[w + 9, d + 9]} o={0.7} />
        {L > 0 && <>
          {/* base de hormigón: más oscura que el patio y saliente de las paredes, con coronamiento claro y juntas */}
          <Box p={[0, L / 2, 0]} s={[w + 1.2, L, d + 0.6]} color="#A3B1CE" rough={0.92} />
          <Box p={[0, L - 0.07, 0]} s={[w + 1.3, 0.14, d + 0.7]} color="#E3E7ED" rough={0.8} cast={false} />
          <Box p={[0, L - 0.2, d / 2 + 0.36]} s={[w + 1.2, 0.12, 0.04]} color={C.yellow} cast={false} />
          <>
            {Array.from({ length: Math.max(0, Math.floor(w / 6) - 1) }, (_, k) => -w / 2 + (w * (k + 1)) / Math.floor(w / 6)).map(x => <Box key={'jb' + x} p={[x, L / 2 - 0.07, -d / 2 - 0.31]} s={[0.07, L - 0.14, 0.03]} color="#8B9ABB" cast={false} />)}
            {Array.from({ length: Math.max(0, Math.floor(d / 6) - 1) }, (_, k) => -d / 2 + (d * (k + 1)) / Math.floor(d / 6)).flatMap(z => [-1, 1].map(sx => <Box key={'js' + z + sx} p={[sx * (w / 2 + 0.61), L / 2 - 0.07, z]} s={[0.03, L - 0.14, 0.07]} color="#8B9ABB" cast={false} />))}
          </>
          {/* salida de emergencia (pedido del usuario, 9 dic 2026): descanso y rampa maciza gris como la de la fábrica, con baranda.
              Se ve también en la vista general (el depósito se mira desde ahí) */}
          <>
            <Box p={[doorX, L / 2, d / 2 + 0.85]} s={[RW, L, 1.4]} color="#A3B1CE" rough={0.92} />
            <mesh geometry={rampGeo(d / 2 + 1.55, d / 2 + 1.55 + RL, L, RW)} material={RAMP_MAT} position={[doorX + RW / 2, 0, 0]} rotation={[0, -Math.PI / 2, 0]} castShadow receiveShadow />
            {[-1, 1].map(k => <group key={'bd' + k}>
              <Box p={[doorX + k * (RW / 2 - 0.08), L / 2 + 0.95, d / 2 + 1.55 + RL / 2]} s={[0.07, 0.07, Math.hypot(RL, L)]} r={[Math.atan2(L, RL), 0, 0]} color="#9AA4B2" cast={false} />
              <Box p={[doorX + k * (RW / 2 - 0.08), L + 0.95, d / 2 + 0.85]} s={[0.07, 0.07, 1.4]} color="#9AA4B2" cast={false} />
              {[0, 1, 2, 3, 4].map(j => <Box key={j} p={[doorX + k * (RW / 2 - 0.08), (L * (4 - j)) / 4 + 0.47, d / 2 + 1.55 + (RL * j) / 4]} s={[0.07, 0.95, 0.07]} color="#9AA4B2" cast={false} />)}
            </group>)}
          </>
        </>}
        <group position={[0, L, 0]}>
        <mesh position={[0, 0.12, 0]} receiveShadow scale={[w, 0.24, d]} geometry={UNIT_BOX_GEO} material={stdMat(toy ? { color: TP.floor, rough: TOY_R } : { map: floorTex(Math.round(w / 6), Math.round(d / 6)), rough: 0.55 })} />
        {/* muros: chapa nervada azul intenso; la fachada de muelles es blanca */}
        <Box p={[0, h / 2, -d / 2]} s={[w, h, t]} {...wallP(bb)} />
        <Box p={[-w / 2, h / 2, 0]} s={[t, h, d]} {...wallP(bw)} />
        <Box p={[w / 2, right / 2, 0]} s={[t, right, d]} {...wallP(bw)} />
        {/* toy: nervaduras verticales grandes EN RELIEVE (geometría, no textura), entre el zócalo y la faja blancos.
            En el muro derecho se saltean las puertas de emergencia. Se fusionan con el resto: no suman llamadas de dibujo */}
        {toy && !interior && <>
          <Ribs c={[0, -d / 2 - t / 2 + 0.02]} len={w} dir="x" out={[0, -1]} y0={0.9} y1={h - 0.7} />
          <Ribs c={[-w / 2 - t / 2 + 0.02, 0]} len={d} dir="z" out={[-1, 0]} y0={0.9} y1={h - 0.7} />
          <Ribs c={[w / 2 + t / 2 - 0.02, 0]} len={d} dir="z" out={[1, 0]} y0={0.9} y1={h - 0.7} skip={[d / 2 - 5, -d / 2 + 6]} />
        </>}
        {!interior && <>
          {/* chapa acanalada también al frente, de piso a techo entre los muelles (referencia del usuario) */}
        {toy && Array.from({ length: Math.floor((w - 2) / 1.3) }, (_, i) => -w / 2 + 1.4 + i * 1.3).filter(x => Math.abs(x - doorX) > 1.4).map(x => { const y0 = docks.some(q => Math.abs(q - x) < 2.5 * K) ? 4.7 * K : 0.95, y1 = h - 0.8; return <Box key={'rf' + x} p={[x, (y0 + y1) / 2, d / 2 + t / 2 + 0.03]} s={[0.24, y1 - y0, 0.12]} color={TP.rib} rough={TOY_R} cast={false} />; })}
        {/* zócalo y faja superior blancos; puertas cortafuego rojas */}
          {[-1, 1].map(s => <Box key={'zs' + s} p={[s * (w / 2 + 0.24), 0.45, 0]} s={[0.14, 0.9, d + 0.4]} color={WHITE} cast={false} />)}
          <Box p={[0, 0.45, -d / 2 - 0.24]} s={[w + 0.4, 0.9, 0.14]} color={WHITE} cast={false} />
          {[-1, 1].map(s => <Box key={'fj' + s} p={[s * (w / 2 + 0.27), h - 0.35, 0]} s={[0.12, 0.7, d + 0.5]} color={trim} cast={false} />)}
          <Box p={[0, h - 0.35, -d / 2 - 0.27]} s={[w + 0.5, 0.7, 0.12]} color={trim} cast={false} />
          <Box p={[w / 2 + 0.26, 1.15, d / 2 - 5]} s={[0.06, 2.3, 1.2]} color="#D92D2D" rough={0.5} cast={false} />
          <Box p={[w / 2 + 0.26, 1.15, -d / 2 + 6]} s={[0.06, 2.3, 1.2]} color="#D92D2D" rough={0.5} cast={false} />
        </>}
        {/* frente: blanco entre muelles, con pilastras, guarda azul y luminarias (sin logos: pedido del usuario) */}
        {segs.map(([a, b], i) => <Box key={'fs' + i} p={[(a + b) / 2, front / 2, d / 2]} s={[b - a, front, t]} {...whiteP} map={toy ? undefined : ww} />)}
        {!interior && <Box p={[0, (h + 4.1 * K) / 2, d / 2]} s={[w, h - 4.1 * K, t]} {...whiteP} map={toy ? undefined : ww} />}
        {!interior && <Box p={[0, h - 0.4, d / 2 + 0.26]} s={[w + 0.5, 0.8, 0.16]} color={BLUE} />}
        {!interior && <>
          {segs.slice(1, -1).map(([a, b], i) => <Box key={'fp' + i} p={[(a + b) / 2, h / 2 - 0.3, d / 2 + 0.16]} s={[0.55, h - 1.1, 0.3]} color="#E8EDF5" />)}
          {/* puerta de personal con alero, escalón y salida de emergencia */}
          {L > 0 ? null : <>
          <Box p={[doorX, 1.38, d / 2 + 0.22]} s={[1.15, 2.3, 0.08]} color={PAL.blueDark} rough={0.4} />
          <Box p={[doorX, 2.75, d / 2 + 0.75]} s={[1.9, 0.1, 1.2]} />
          <Box p={[doorX, 0.12, d / 2 + 0.7]} s={[1.7, 0.24, 1.0]} color="#CBD5E1" cast={false} />
          <Box p={[doorX, 2.95, d / 2 + 0.24]} s={[0.55, 0.22, 0.04]} color="#16A34A" emissive="#16A34A" cast={false} />
          </>}
        </>}
        {!interior && L > 0 && <>
            {/* puerta de emergencia roja de una hoja (pedido del usuario, 10 dic 2026), barra antipánico y cartel de salida */}
            <Box p={[doorX, 1.4, d / 2 + 0.22]} s={[1.4, 2.5, 0.08]} color="#E5E7EB" cast={false} />
            <Box p={[doorX, 1.3, d / 2 + 0.27]} s={[1.1, 2.3, 0.06]} color="#D92D2D" rough={0.45} cast={false} />
            <Box p={[doorX, 1.8, d / 2 + 0.31]} s={[0.45, 0.55, 0.02]} color="#1C2333" cast={false} />
            <Box p={[doorX, 1.15, d / 2 + 0.33]} s={[0.9, 0.07, 0.06]} color="#E5E7EB" cast={false} />
            <Box p={[doorX, 2.95, d / 2 + 0.27]} s={[0.8, 0.28, 0.06]} color="#16A34A" emissive="#16A34A" cast={false} />
            <Box p={[doorX, 3.55, d / 2 + 0.85]} s={[RW, 0.1, 1.4]} />
        </>}
        <Box p={[0, 0.45, d / 2 + 0.22]} s={[w, 0.9, 0.06]} color="#DCE3EE" cast={false} />
        {[[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]].map(([x, z], i) => { const hh = interior && !(x < 0 && z < 0) && (z > 0 || x > 0) ? low : h; return <Round key={'c' + i} p={[x, hh / 2, z]} s={[1.0, hh, 1.0]} rad={0.4} color={BLUE} />; })}
        {interior && <><Box p={[0, h - 0.4, -d / 2 + 0.3]} s={[w, 0.5, 0.25]} color={PAL.blue} /><Box p={[-w / 2 + 0.3, h - 0.4, 0]} s={[0.25, 0.5, d]} color={PAL.blue} /></>}
        {/* muelles: marco azul, sello, nivelador, topes, alero, luz de muelle y número */}
        {docks.map((x, i) => (
          <group key={i} position={[x, 0, d / 2]} scale={K}>
            <Box p={[0, 4.35, 0.32]} s={[4.5, 0.55, 0.5]} color={BLUE} />
            {[-1, 1].map(s => <Box key={s} p={[s * 2.05, 2.2, 0.32]} s={[0.42, 4.4, 0.5]} color={BLUE} />)}
            {pfShelter ? <PfPiece m={pfShelter} p={[0, 2.1, 0.72]} s={[3.74, 4.2, 0.44]} /> : <>
              {[-1, 1].map(s => <Box key={'sh' + s} p={[s * 1.78, 2.4, 0.72]} s={[0.18, 3.4, 0.44]} color="#55607A" cast={false} />)}
              <Box p={[0, 4.02, 0.72]} s={[3.7, 0.22, 0.44]} color="#55607A" cast={false} /></>}
            {!interior && <Box p={[0, 2.0, -0.05]} s={[3.6, 4.0, 0.05]} color="#7E8DB4" cast={false} />}
            {/* andén: con el piso elevado, el nivelador queda a ras del piso (a la altura de la caja) y los topes debajo */}
            {Lk > 0 ? <>
              <Box p={[0, (0.144 - Lk) / 2, 1.05]} s={[3.6, Lk + 0.144, 1.7]} color="#D3DAE5" />
              {pfLev ? <PfPiece m={pfLev} p={[0, 0.07, 1.05]} s={[2.6, 0.2, 1.62]} /> : <Box p={[0, 0.16, 1.05]} s={[2.4, 0.03, 1.6]} color="#AEB8C7" cast={false} />}
              {[-1.55, 1.55].map(s => pfBump ? <PfPiece key={'yb' + s} m={pfBump} p={[s, -0.42, 1.93]} s={[0.9, 0.4, 0.22]} rot={[0, 0, Math.PI / 2]} /> : <Box key={'yb' + s} p={[s, -0.42, 1.93]} s={[0.4, 0.9, 0.22]} color="#1F2937" cast={false} />)}
            </> : <>
              {/* depósito a nivel del piso (Luque-Sanber, pedido del usuario): sin bloque de andén, chapa al ras y topes en la pared */}
              {pfLev ? <PfPiece m={pfLev} p={[0, 0.03, 1.05]} s={[3.6, 0.06, 1.7]} /> : <Box p={[0, 0.03, 1.05]} s={[3.6, 0.06, 1.7]} color="#AEB8C7" cast={false} />}
              {[-1.55, 1.55].map(s => pfBump ? <PfPiece key={'yb' + s} m={pfBump} p={[s * 1.15, 0.5, 0.55]} s={[0.8, 0.4, 0.22]} rot={[0, 0, Math.PI / 2]} swap={BUMP_YELLOW} /> : <Box key={'yb' + s} p={[s * 1.15, 0.5, 0.55]} s={[0.4, 0.8, 0.22]} color={C.yellow} cast={false} />)}
            </>}
            <mesh geometry={UNIT_PLANE} material={stdMat({ map: numberTex(i + 1), rough: 0.4 })} position={[0, 4.36, 0.58]} scale={[0.5, 0.5, 1]} />
            {!interior && <DockDoor open={() => docksOpen(i)} toy={toy} />}
            <DockLed state={() => dockState(i)} on={near} />
            {sel === `dock:${W.id}:${i + 1}` && <SelectBox size={[4.8, 5.4, 3.8]} center={[0, 2.7, 1.2]} label={`Muelle ${i + 1}`} />}
          </group>
        ))}
        {!interior && <GableRoof w={w} d={d} h={h} style={style} toy={toy} />}
        {!interior && !toy && <DockCanopy w={w} d={d} h={h} style={style} toy={toy} />}{/* sin alero en el estilo de la referencia: tapaba los marcos y los pallets de las bocas (23 dic 2026) */}
        </group>
        {!interior && [[-w / 2 + 0.5, d / 2 + 0.9], [w / 2 - 0.5, d / 2 + 0.9], ...(L > 0 ? [] : [[doorX - 1.1, d / 2 + 1.4], [doorX + 1.1, d / 2 + 1.4]])].map(([x, z], i) => <Bollard key={'bo' + i} p={[x, 0, z]} />)}
        {/* tanque de agua en la esquina del predio (foto del usuario) */}
        {tower && <WaterTower p={[(tower === 'izq' ? -1 : 1) * (w / 2 + TOWER_DX), 0, d / 2 + TOWER_DZ]} />}
      </Batch>
    </group>
  );
}

/* ───────── Interior: racks, sectores y mercadería ───────── */
const RacksM = memo(Racks);
/** slots: con el techo abierto, cada ubicación pinta su tramo de estantería según el estado del stock (rojo = crítico) */
function Racks({ zones, slots }: { zones: ZoneLayout[]; slots: PSlot[] | null }) {
  const { up, beams, decks } = useMemo(() => {
    const up: IBox[] = [], beams: IBox[] = [], decks: IBox[] = [];
    for (const z of zones) {
      if (z.kind !== 'rack') continue; const { cw, cd, pd } = zoneCell(z); const H = z.levels * LEVEL_H + 0.5;
      for (let r = 0; r < z.racks; r++) {
        const rz = z.z - z.d / 2 + (r + 0.5) * cd;
        for (const side of [-1, 1]) {
          const sz = rz + side * (pd / 2 + 0.1);
          for (let p = 0; p <= z.positions; p++) up.push({ x: z.x - z.w / 2 + p * cw, y: H / 2 + 0.24, z: sz, sx: 0.13, sy: H, sz: 0.13, color: C.rack });
          for (let l = 0; l < z.levels; l++) beams.push({ x: z.x, y: 0.3 + l * LEVEL_H, z: sz, sx: z.w, sy: 0.13, sz: 0.1, color: slots ? '#B9C6E6' : C.beam });
        }
        for (let l = 1; l < z.levels; l++) decks.push({ x: z.x, y: 0.31 + l * LEVEL_H, z: rz, sx: z.w, sy: 0.03, sz: pd + 0.2, color: '#B9C3D1' });
      }
    }
    if (slots) for (const p of slots) {
      const st = p.blocked ? 'CRITICO' : p.status; const z = zones.find(q => q.kind === 'rack' && Math.abs(p.s.x - q.x) <= q.w / 2 && Math.abs(p.s.z - q.z) <= q.d / 2); if (!st || !z) continue;
      const { cw, pd } = zoneCell(z), l = Math.round((p.s.y - 0.3) / LEVEL_H);
      for (const side of [-1, 1]) beams.push({ x: p.s.x, y: 0.3 + l * LEVEL_H, z: p.s.z + side * (pd / 2 + 0.13), sx: cw * 0.94, sy: 0.26, sz: 0.14, color: STATUS_META[st].color });
    }
    return { up, beams, decks };
  }, [zones, slots]);
  return <><Boxes items={up} cast={false} rough={0.4} metal={0.4} /><Boxes items={beams} cast={false} rough={0.4} metal={0.3} /><Boxes items={decks} cast={false} rough={0.6} metal={0.3} /></>;
}

const ZoneFloorsM = memo(ZoneFloors);
function ZoneFloors({ zones, works, labels }: { zones: ZoneLayout[]; works: Dataset['works']; labels: boolean }) {
  return <Batch>{zones.map(z => {
    const act = works.filter(w => w.zoneId === z.id && ['pendiente', 'asignado', 'proceso'].includes(w.status));
    const lc = z.kind === 'muelle' ? C.yellow : '#B8C6DB';
    return <group key={z.id}>
      {z.kind === 'muelle' && <Box p={[z.x, 0.245, z.z]} s={[z.w + 0.6, 0.01, z.d + 0.6]} color="#FFF5D6" cast={false} />}
      {[-1, 1].map(s => <Box key={'h' + s} p={[z.x, 0.25, z.z + s * (z.d / 2 + 0.3)]} s={[z.w + 0.75, 0.012, 0.16]} color={lc} cast={false} />)}
      {[-1, 1].map(s => <Box key={'v' + s} p={[z.x + s * (z.w / 2 + 0.3), 0.25, z.z]} s={[0.16, 0.012, z.d + 0.75]} color={lc} cast={false} />)}
      {labels && <Html position={[z.x - z.w / 2 + 0.4, 0.4, z.z - z.d / 2 - 0.4]} zIndexRange={[10, 0]}>
        <Pop items={false} origin="bottom left" className="-translate-y-full whitespace-nowrap rounded-md bg-white/95 px-2 py-0.5 text-[11px] font-bold text-ink-700 shadow-sm ring-1 ring-ink-200">{z.name}</Pop>
      </Html>}
      {labels && act.length > 0 && <group>
        <CrispHtml position={[z.x + z.w / 2 - 3, 5.5, z.z - z.d / 4]} zIndexRange={[30, 0]}>
          <Pop crisp origin="bottom center" className="whitespace-nowrap rounded-xl bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-900 shadow-card ring-1 ring-ink-200">
            <div className="text-[10px] font-bold uppercase tracking-wide text-brand-600">{act.length} trabajo{act.length > 1 ? 's' : ''} activo{act.length > 1 ? 's' : ''}</div>
            {act.slice(0, 2).map(w => <div key={w.id}>{w.category}</div>)}
          </Pop>
        </CrispHtml>
      </group>}
    </group>;
  })}</Batch>;
}

/** Pallets de las ubicaciones: base de madera (o plástica azul) armada con tablas y tacos + cajas.
 *  Todo instanciado: 2 llamadas de dibujo para las bases y 2 para las cajas, sin importar la cantidad. */
interface PSlot { key: string; s: Slot; status: StockStatus | null; blocked: boolean; ghost?: boolean; hl: boolean; qty: number; crate: boolean; label: string }
const PalletsM = memo(Pallets);
function Pallets({ slots, intel, visible, selected, onSelect, pick = true }: { slots: PSlot[]; intel: boolean; visible: Set<StockStatus> | null; selected: string | null; onSelect: (k: string) => void; /** false = oculto (precargado): no recibe clics */ pick?: boolean }) {
  const [hover, setHover] = useState<string | null>(null);
  const { wood, plastic, cartons, crates, cIdx, kIdx, sel } = useMemo(() => {
    const wood: IBox[] = [], plastic: IBox[] = [], cartons: IBox[] = [], crates: IBox[] = [], cIdx: number[] = [], kIdx: number[] = []; let sel: PSlot | null = null;
    slots.forEach((p, i) => {
      const { x, y, z, w, d } = p.s; const st = p.blocked ? 'CRITICO' : p.status;
      let tint: string | null = null;
      if (intel) tint = st ? (visible && !visible.has(st) ? C.dim : STATUS_META[st].color) : '#F59E0B';
      if (p.ghost) tint = '#A9D0E3';
      const dark = hover === p.key;
      if (selected === p.key && !sel) sel = p;
      // pallet de tacos (tablas, tacos y entradas de horquilla en relieve) con cajas de cartón: también en las zonas de
      // piso, donde antes iban cajones plásticos azules (pedido del usuario, 10 dic 2026: "cajas azules no")
      wood.push({ x, y: y + PALLET.h / 2, z, sx: w, sy: PALLET.h, sz: d, color: TP.wood });
      // cajas: 3×2 medianas (como la foto de referencia) o 2×2 grandes según la ubicación; capas según la cantidad
      const layers = p.qty <= 20 ? 1 : p.qty <= 250 ? 2 : 3; const nx = hash(i * 7 + 3) > 0.35 ? 3 : 2;
      const bw = w / nx * 0.985, bd = d / 2 * 0.985, bh = nx === 3 ? 0.32 : 0.38;
      for (let l = 0; l < layers; l++) for (let a = 0; a < nx; a++) for (const sz of [-1, 1]) {
        const k = i * 13 + l * 6 + a * 2 + (sz + 1) / 2; const jit = (hash(k) - 0.5) * 0.05;
        let col = tint ?? CARTON[Math.floor(hash(k + 7) * 4)];
        if (dark) col = new THREE.Color(col).offsetHSL(0, 0, -0.12).getStyle();
        const b = { x: x - w / 2 + (a + 0.5) * (w / nx) + jit * 0.3, y: y + PALLET.h + 0.004 + bh / 2 + l * (bh + 0.004), z: z + sz * d / 4 - jit * 0.3, sx: bw, sy: bh, sz: bd, color: col, ry: jit * 0.15 };
        cartons.push(b); cIdx.push(i);
      }
    });
    return { wood, plastic, cartons, crates, cIdx, kIdx, sel: sel as PSlot | null };
  }, [slots, intel, visible, selected, hover]);
  return <>
    <Boxes items={wood} geo={PALLET_GEO} cast={false} rough={0.85} />
    <Boxes items={plastic} cast={false} rough={0.5} />
    <Boxes items={cartons} geo={CARTON_GEO} rough={0.82} onClick={pick ? i => onSelect(slots[cIdx[i]].key) : undefined} onHover={pick ? i => setHover(i === null ? null : slots[cIdx[i]].key) : undefined} />
    <Boxes items={crates} map={crateTex()} rough={0.5} onClick={pick ? i => onSelect(slots[kIdx[i]].key) : undefined} onHover={pick ? i => setHover(i === null ? null : slots[kIdx[i]].key) : undefined} />
    {sel && <SelectBox size={[sel.s.w + 0.35, 1.55, sel.s.d + 0.35]} center={[sel.s.x, sel.s.y + 0.78, sel.s.z]} />}
  </>;
}

/* ───────── Camiones en muelle: quietos (REAL) o manejando según el plan del depósito (DEMO) ───────── */
interface DockCtx { W: Warehouse; dx: number; demo: boolean; ds: Dataset }
/** Pallets dentro de la caja según la fase: en carga se van sumando, en descarga se van restando. */
const cargoOf = (s: ReturnType<typeof truckSim>, demo: boolean) => {
  if (!demo) return 0; const n = s.total ?? SIM.pallets; const done = s.done ?? 0;
  const full = s.phase === 'listo' || s.phase === 'saliendo';
  const c = s.phase === 'operando' ? dockClock(s) : null; if (c) return cargoAt(c.cyc, c.t); // el mismo reloj que el montacargas
  if (s.op === 'carga') return s.phase === 'operando' ? done : full ? n : 0;
  return s.phase === 'operando' ? n - done : full || s.phase === 'fuera' ? 0 : n;
};
const BLINK = (t: number) => Math.floor(t * 2.6) % 2 === 0; // ~1,3 destellos por segundo, como un camión real
/* vehículos memorizados (12 dic 2026): al pasar el depósito a detalle se redibujaban todos con sus cargas (pallets) en el
   mismo cuadro. onSel no se usa adentro (sin clic en vehículos) y DockCtx se compara por campos */
const sameCtx = (a: DockCtx, b: DockCtx) => a.W === b.W && a.dx === b.dx && a.demo === b.demo && a.ds === b.ds;
const SimTruckM = memo(SimTruck, (a, b) => a.t === b.t && a.sel === b.sel && sameCtx(a.c, b.c));
const DockForkliftM = memo(DockForklift, (a, b) => a.t === b.t && a.f === b.f && a.sel === b.sel && sameCtx(a.c, b.c));
const StaticForkliftM = memo(StaticForklift, (a, b) => a.f === b.f && a.rot === b.rot && a.sel === b.sel && a.pos[0] === b.pos[0] && a.pos[1] === b.pos[1] && a.pos[2] === b.pos[2]);
const ZoneForkliftM = memo(ZoneForklift, (a, b) => a.f === b.f && a.z === b.z && a.busy === b.busy && a.demo === b.demo && a.sel === b.sel && a.idx === b.idx);
const ReceptionOpsM = memo(ReceptionOps);
function SimTruck({ t, c, sel }: { t: TruckT; c: DockCtx; sel: boolean; onSel: () => void }) {
  const g = useRef<THREE.Group>(null); const lights = useRef<THREE.Group>(null);
  const s0 = truckSim(t, c.ds);
  const [open, setOpen] = useState(s0.phase === 'operando'); const [label, setLabel] = useState(''); const [cargo, setCargo] = useState(cargoOf(s0, c.demo));
  const lamp = useRef<Record<string, THREE.Object3D | undefined>>({});
  useFrame(() => {
    const s = truckSim(t, c.ds); const G = g.current; if (!G) return;
    G.visible = s.phase !== 'fuera';
    const ck = s.phase === 'operando' ? dockClock(s) : null; const o = !!ck && truckDoorOpen(ck.cyc, ck.t, ck.hold) && !isRest(); if (o !== open) setOpen(o); // de noche: atracado con las puertas cerradas
    const cg = cargoOf(s, c.demo); if (cg !== cargo) setCargo(cg);
    if (sel) { const lb = `${t.plate} · ${PHASE_LABEL(s)}${isDemo(c.ds) ? ' · DEMO' : ''}`; if (lb !== label) setLabel(lb); }
    const d = c.demo ? truckDrive(s) : null;
    if (!d) { G.position.set(c.dx, 0, c.W.layout.building.d / 2 + DOCK_GAP); G.rotation.y = 0; return; }
    // cruce día ↔ noche: el que no estaba atracado se achica y aparece atracado (sin saltos)
    let mf = 1; if (restBlending()) { const ph = truckSim(t, c.ds, simNow()).phase; if (ph !== 'operando' && ph !== 'listo') mf = depotFade(); }
    const fd = d.fade * mf; const parked = s.phase === 'operando' || s.phase === 'listo';
    G.position.set(d.x, 0, d.z); G.rotation.y = d.h; G.scale.setScalar(TOY * Math.max(0.001, fd)); G.visible = fd > 0.002; rigTruck(G, d.x, d.z, d.h, TOY); live(G, 'sim:' + t.id, G.visible);
    setHeadOn(G, !parked); // faros: solo en marcha (estacionado, motor apagado)
    // luces: freno al frenar o detenido en la maniobra, blanca en marcha atrás, giro que titila antes de doblar
    const L = lights.current; if (!L) return; const m = lamp.current;
    if (!m.brake) for (const k of ['brake', 'rev', 'blL', 'blR']) m[k] = L.getObjectByName(k);
    const blink = BLINK(s.now);
    if (m.brake) m.brake.visible = d.brake && s.phase !== 'operando';
    if (m.rev) m.rev.visible = d.rev;
    if (m.blR) m.blR.visible = d.turn > 0 && blink;
    if (m.blL) m.blL.visible = d.turn < 0 && blink;
  });
  useEffect(() => () => unlive('sim:' + t.id), [t.id]);
  const own = /propio|alas/i.test(t.carrier);
  return <group ref={g} position={[c.dx, 0, c.W.layout.building.d / 2 + DOCK_GAP]} scale={TOY}>
    <TruckModel brand={own ? 'alas' : 'third'} carrier={t.carrier} doorsOpen={open} cargo={cargo} lightsRef={lights} rig />
    {sel && <SelectBox size={[3.2, 4.4, 10.4]} center={[0, 2.2, 4.75]} label={label || t.plate} />}
  </group>;
}

/** Barrera del portón: sube sola cuando un camión está por pasar y baja cuando terminó de pasar.
 *  Movimiento amortiguado (no instantáneo), como un brazo motorizado. */

/** Autoelevador que carga/descarga el camión pallet a pallet (DEMO). Todo sale de dockops.ts con el mismo reloj que el
 *  camión y el portón; acá solo se dibuja. Se mueve por refs: ningún setState por cuadro. */
const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
function DockForklift({ t, c, sel }: { t: TruckT; f: ForkliftT; c: DockCtx; sel: boolean; onSel: () => void }) {
  const z0 = c.W.layout.building.d / 2; const g = useRef<THREE.Group>(null), lift = useRef<THREE.Group>(null); const pal = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    const G = g.current; if (!G) return; const w = restW(); const s = truckSim(t, c.ds, w >= 1 ? depotNow() : simNow()), ck = c.demo ? dockClock(s) : null;
    if (!ck) { G.visible = !s.plan?.live; G.position.set(c.dx, 0, z0 - 9); G.rotation.y = 0; if (lift.current) lift.current.position.y = -0.19; for (const o of pal.current) if (o) o.visible = false; return; }
    const own = s.plan?.live ? liveCrew(s.plan, s.now) : 1; G.visible = own > 0; G.scale.setScalar(TOY * Math.max(0.001, own));
    const D = dockAt(ck.cyc, ck.t), F = D.fork, H = ck.cyc.fork.at(0); // H: su lugar entre camiones y de noche
    const x = c.dx + F.x + (H.x - F.x) * w, z = z0 + F.z + (H.z - F.z) * w, h = F.h + wrapA(H.h - F.h) * w, y = F.fork + (H.fork - F.fork) * w;
    G.position.set(x, 0.24, z); G.rotation.y = h; G.userData.hid = !REG.has('__abierto'); rigForklift(G, x, z, h, TOY); if (lift.current) lift.current.position.y = (y - 0.24) / TOY - 0.19;
    pal.current.forEach((o, i) => { if (!o) return; let q = D.pallets[i], k = 1;
      // entre un camión y el otro el piso se vacía (descarga) o se vuelve a armar (carga), de a un pallet
      if (ck.t > ck.cyc.T) { const sp = stageSpot(i), r = clamp01(ck.rest * 3 - i * 0.5); k = ck.cyc.op === 'carga' ? r : 1 - r; q = { x: sp.x, y: 0.26, z: sp.z, h: (sp.s * Math.PI) / 2 }; }
      k *= restBlending() ? depotFade() : 1; o.visible = !!q && k > 0.01; if (q) { o.position.set(c.dx + q.x, q.y, z0 + q.z); o.rotation.y = q.h; o.scale.setScalar(TOY * Math.max(0.001, k * k * (3 - 2 * k))); } });
  });
  return <>
    {Array.from({ length: PALLETS }, (_, k) => <group key={k} ref={el => (pal.current[k] = el)} scale={TOY} visible={false}><PalletModel layers={2} seed={k} /></group>)}
    <group ref={g} position={[c.dx, 0.24, z0 - 9]} scale={TOY}>
      <ForkliftModel liftRef={lift} driver rig />
      {sel && <SelectBox size={[1.8, 2.7, 3.4]} center={[0, 1.35, 0.45]} />}
    </group>
  </>;
}

/** Autoelevador con tarea en un sector (p. ej. reposición). En DEMO pasa un pallet entre dos ubicaciones vacías del
 *  frente del sector y lo vuelve a traer (zoneops.ts). En REAL queda quieto. */
function ZoneForklift({ z, busy, demo, sel, idx }: { f: ForkliftT; z: ZoneLayout; busy: Set<string>; demo: boolean; sel: boolean; onSel: () => void; idx: number }) {
  const g = useRef<THREE.Group>(null), lift = useRef<THREE.Group>(null), pal = useRef<THREE.Group>(null); const P = useMemo(() => { const s = zoneSpots(z, busy, idx); return s ? zonePlan(s[0], s[1], z.z + z.d / 2) : null; }, [z, busy, idx]);
  const x0 = z.x, aisle = z.z + z.d / 2 + 2;
  useFrame(() => {
    const G = g.current; if (!G || !G.parent?.visible) return; // oculto con el techo cerrado: no se anima
    if (!demo || !P) { G.position.set(x0, 0.24, aisle); G.rotation.y = Math.PI; if (lift.current) lift.current.position.y = -0.18; if (pal.current) pal.current.visible = false; return; }
    const w = restW(), S = P.at(isRest() ? 0 : simNow() + idx * 7), F = P.at(simNow() + idx * 7).fork, H = P.at(0).fork; const x = F.x + (H.x - F.x) * w, pz = F.z + (H.z - F.z) * w, h = F.h + wrapA(H.h - F.h) * w, y = F.fork + (H.fork - F.fork) * w;
    G.position.set(x, 0.24, pz); G.rotation.y = h; rigForklift(G, x, pz, h, 1); if (lift.current) lift.current.position.y = y - 0.43;
    const o = pal.current; if (o) { o.visible = true; o.position.set(S.pallet.x, S.pallet.y, S.pallet.z); o.rotation.y = S.pallet.h; o.scale.setScalar(Math.max(0.001, restBlending() ? depotFade() : 1)); }
  });
  return <>
    <group ref={g} position={[x0, 0.24, aisle]} rotation={[0, Math.PI, 0]}>
      <ForkliftModel liftRef={lift} driver rig />
      {sel && <SelectBox size={[1.8, 2.7, 3.4]} center={[0, 1.35, 0.45]} />}
    </group>
    <group ref={pal} visible={false}><PalletModel layers={2} seed={idx + 4} /></group>
  </>;
}

function StaticForklift({ f, pos, rot, sel }: { f: ForkliftT; pos: [number, number, number]; rot: number; sel: boolean; onSel: () => void }) {
  return <group position={pos} rotation={[0, rot, 0]} scale={TOY}>
    <ForkliftModel maint={f.status === 'mantenimiento'} driver={f.status === 'en_uso'} />
    {sel && <SelectBox size={[1.8, 2.7, 3.4]} center={[0, 1.35, 0.45]} />}
  </group>;
}

/* ───────── Un depósito ───────── */
/** memo: solo se vuelve a dibujar si cambia algo suyo (antes cada cambio de la página rearmaba los miles de piezas) */
const Site = memo(SiteImpl);
function SiteImpl({ p, W, detail, actors, g, forkMap }: { p: SceneProps; W: Warehouse; detail: boolean; actors: boolean; g: SiteGeo; forkMap: Map<string, string>; }) {
  const pfScale = usePf('pallet-floor-scale'); // balanza de pallets (Polyfork)
  const { ds } = p; const wh = W.id; const b = W.layout.building; const yard = { ...W.layout.yard, d: yardD(W) }; const demo = isDemo(ds), moves = demo || !!ds.visits; const lo = !detail; const FL = floorLift(W.layout);
  // dentro de las murallas: cordones grises y sin línea de pare blanca (la calle interna es toda gris, pedido del usuario)
  const inEnc = useMemo(() => { const e = enclosure(planOf(ds)); return !!e && g.x > e.x0 && g.x < e.x1 && g.z > e.z0 && g.z < e.z1; }, [ds, g.x, g.z]);
  const curbC = inEnc ? C.walkIn : '#F7F9FC';
  const lotC = C.lot, yardC = C.yard; // terreno y patio GRISES también en el estilo juguete (pedido del usuario, 10 dic 2026: nada de celeste)
  const zones = useMemo(() => ds.zones.filter(z => z.warehouseId === wh), [ds.zones, wh]);
  const interior = p.interior; const bays = useMemo(() => baysOf(W, g, ds), [W, g, ds]); const roadZl = g.rz; const hwl = g.prof.hw; const gx = g.gx; const yf = b.d / 2 + yard.d;
  const slots = useMemo<PSlot[]>(() => {
    // también fuera del depósito: el interior queda montado (oculto) para precompilarlo y entrar sin trabas
    const zmap = new Map(zones.map(z => [z.id, z])); const lmap = new Map(ds.locations.map(l => [l.id, l]));
    const st = p.status[wh]; const by = new Map<string, PSlot>(); let pend = 0, pendQ = 0;
    for (const bal of ds.balances) {
      if (bal.warehouseId !== wh || bal.qty <= 0) continue;
      const s0 = st?.get(bal.productId) ?? 'SIN_HISTORIAL';
      if (!bal.locationId) { pend++; pendQ += bal.qty; continue; }
      const l = lmap.get(bal.locationId); const z = l && zmap.get(l.zoneId); if (!l || !z) continue;
      const prev = by.get(l.id); const hl = !!p.highlight?.has(`${wh}|${bal.productId}`);
      if (prev) { prev.status = worst(prev.status!, s0); prev.blocked ||= bal.blocked > 0; prev.hl ||= hl; prev.qty += bal.qty; }
      else by.set(l.id, { key: 'loc:' + l.id, s: locationSlot(z, l), status: s0, blocked: bal.blocked > 0, hl, qty: bal.qty, crate: z.kind === 'piso', label: `Ubicación ${l.code}` });
    }
    const stg = zones.find(z => z.kind === 'muelle');
    const inbound = ds.transfers.filter(t => t.dest === wh && ['transito', 'recepcion'].includes(t.status));
    const extra = stagingSlots(stg, inbound.length, b);
    const out = [...by.values()];
    void pendQ; // lo pendiente de ubicación se muestra en la playa de recepción del patio (<YardReception>)
    inbound.forEach((t, i) => out.push({ key: 'trf:' + t.id, s: extra[i], status: null, blocked: false, ghost: true, hl: false, qty: 50, crate: false, label: `${t.number} por recibir` }));
    return out;
  }, [zones, ds.balances, ds.locations, ds.transfers, p.status, p.highlight, wh, b]);

  const docked = ds.trucks.filter(t => t.warehouseId === wh && t.status === 'en_muelle' && t.dock);
  const opF = new Set(docked.map(t => forkMap.get(t.id)).filter(Boolean) as string[]);
  const others = ds.forklifts.filter(f => f.warehouseId === wh && !opF.has(f.id));
  const busy = useMemo(() => new Set(slots.map(s => s.key.replace(/^loc:/, ''))), [slots]); // ubicaciones con stock: el montacargas usa solo las vacías
  /** camión del muelle: si uno se va y otro ya viene al mismo, el que está apoyado */
  const atDock = (i: number) => { const l = docked.filter(x => (x.dock! - 1) % W.layout.docks === i); return l.length > 1 ? l.find(t => ['operando', 'listo'].includes(truckSim(t, ds).phase)) ?? l[0] : l[0]; };
  const dockState = (i: number) => { const t = atDock(i); return t && actors ? dockStateOf(truckSim(t, ds)) : 'libre'; };
  // recepción DEMO: el portón del muelle de al lado de la salida de emergencia se abre mientras entran los pallets
  const rec = actors && demo && FL > 0 && receptionFits(W, g) ? receptionFor(W, g, ds) : null;
  const dockOpen = (i: number) => { if (isRest()) return false; // de noche los portones quedan cerrados
    if (bays.free.includes(i)) return true; // boca sin camión: abierta, con su pallet a la vista (referencia del usuario, 23 dic 2026)
    if (rec && i === rec.dock && receptionAt(rec, simNow()).door) return true;
    const t = atDock(i); if (!t || !actors) return false; const s = truckSim(t, ds), ck = s.phase === 'operando' ? dockClock(s) : null; return s.phase === 'operando' && (!ck || dockDoorOpen(ck.cyc, ck.t, ck.hold)); };
  const sel = p.selected; const S = (k: string) => () => p.onSelect(k);
  /* funciones estables para el edificio (12 dic 2026): leen lo último por ref, así <Building> memorizado no se redibuja
     cuando solo cambia si los vehículos se ven (salir de otro depósito) */
  const live = useRef({ dockOpen, dockState, detail }); live.current = { dockOpen, dockState, detail };
  const nearS = useCallback(() => live.current.detail, []);
  const dockOpenS = useCallback((i: number) => live.current.dockOpen(i), []); const dockStateS = useCallback((i: number) => live.current.dockState(i), []);
  const { onSelect } = p; const pickS = useCallback(() => onSelect('site:' + wh), [onSelect, wh]); const dockS = useCallback((n: number) => onSelect(`dock:${wh}:${n}`), [onSelect, wh]);

  // montacargas estacionados (los camiones estacionados ya no se dibujan: pedido del usuario, 9 dic 2026)
  let parkI = 0; const park = (i: number) => parkSpot(W, i); // adelante, a la vista (antes, detrás del galpón)
  const show = W.layout.showroom; const sr = show ? showroomBox(W, show) : null;
  const [padL, padR] = lotSides(W, g.tower); const lx0 = -b.w / 2 - padL, lx1 = b.w / 2 + padR, lw = lx1 - lx0, lcx = (lx0 + lx1) / 2;
  // el cordón se corta donde de verdad pasan los camiones (lo que barren al doblar), no a un ancho fijo
  const [ga, gb] = useMemo(() => { const n = W.layout.docks; if (ds.visits) return gateSpan(W, g, Array.from({ length: n }, (_, i) => i)); return gateSpan(W, g, ds.trucks.filter(t => t.warehouseId === W.id && t.status === 'en_muelle' && t.dock).map(t => (t.dock! - 1) % n)); }, [W, g, ds.visits ? null : ds.trucks]); // eslint-disable-line react-hooks/exhaustive-deps
  const fronts = ([[lx0, -yard.w / 2 - 0.7], [yard.w / 2 + 0.7, lx1]] as [number, number][]).flatMap(([a, b2]) => (sr && sr.cx > a && sr.cx < b2 ? [[a, sr.cx - 1.9], [sr.cx + 1.9, b2]] as [number, number][] : [[a, b2]] as [number, number][])).filter(([a, b2]) => b2 - a > 1);
  // piso, patio, cordones y equipamiento del predio: solo dependen del depósito y del nivel de detalle
  const ground = useMemo(() => (
      <Batch>
        {/* terreno del predio = el recuadro punteado del plano: tono propio y cordón en todo el borde, así lo que se apoya
            en él en el plano (una muralla, otro elemento) se ve apoyado también en 3D (6 dic 2026) */}
        <Plane p={[lcx, 0.012, (yf - b.d / 2 - SITE_BACK) / 2]} s={[lw, yf + b.d / 2 + SITE_BACK]} color={lotC} lam />
        {[lx0 + 0.25, lx1 - 0.25].map(x => <Round key={'lt' + x} p={[x, 0.2, (yf - b.d / 2 - SITE_BACK) / 2]} s={[0.5, 0.4, yf + b.d / 2 + SITE_BACK]} rad={0.16} color={curbC} cast={false} />)}
        <Round p={[lcx, 0.2, -b.d / 2 - SITE_BACK + 0.25]} s={[lw, 0.4, 0.5]} rad={0.16} color={curbC} cast={false} />
        {fronts.map(([a, e]) => <Round key={'lf' + a} p={[(a + e) / 2, 0.2, yf + 0.3]} s={[e - a, 0.4, 0.5]} rad={0.16} color={curbC} cast={false} />)}
        <Plane p={[0, 0.03, b.d / 2 + yard.d / 2]} s={[yard.w, yard.d]} color={yardC} lam /> {/* liso, sin grilla de baldosas: la grilla daba aspecto de foto/plano (9 dic 2026) */}
        <Plane p={[(ga + gb) / 2, 0.025, (yf + roadZl - hwl) / 2]} s={[gb - ga, roadZl - hwl - yf + 0.2]} color={yardC} lam />
        {Array.from({ length: W.layout.docks }).map((_, i) => { const x = dockX(W.layout, i);
          return <group key={i}>{[-2.3, 2.3].map(s => <Box key={s} p={[x + s, 0.045, b.d / 2 + 9]} s={[0.18, 0.02, 15]} color={C.yellow} cast={false} recv={false} />)}<Box p={[x, 0.045, b.d / 2 + 16.4]} s={[4.78, 0.02, 0.18]} color={C.yellow} cast={false} recv={false} /></group>; })}
        {/* franja peatonal amarilla frente a los muelles, flechas de circulación y línea de pare */}
        {Array.from({ length: Math.floor(b.w / 1.2) }).map((_, i) => <Box key={'hz' + i} p={[-b.w / 2 + 0.6 + i * 1.2, 0.046, b.d / 2 + 0.5]} s={[0.55, 0.02, 0.5]} color={C.yellow} cast={false} recv={false} />)}
        {/* flechas de circulación: siempre (2 planos); antes solo de cerca y su shader se compilaba al entrar (tirón) */}
        {[[gx - 1.6, yf - 8, Math.PI], [gx + 1.6, yf - 8, 0]].map(([x, z, r], i) => <Plane key={'ar' + i} p={[x, 0.05, z]} s={[1.4, 2.8]} r={[-Math.PI / 2, 0, r]} map={arrowTex()} opacity={0.95} />)}
        {!inEnc && <Box p={[gx, 0.046, yf - 1.4]} s={[8.6, 0.02, 0.3]} color="#FFFFFF" cast={false} recv={false} />}
        {[0, 1].map(i => <group key={'fp' + i}>{[-1, 1].map(s => <Box key={s} p={[park(i).x - 0.9, 0.045, park(i).z + s * 1.5]} s={[8, 0.02, 0.12]} color={C.yellow} cast={false} recv={false} />)}</group>)}
        {/* límite del patio: cordón bajo y macizo (estilo maqueta; el cerco translúcido con postes se veía fotográfico) */}
        {[-1, 1].map(s => <Round key={'fn' + s} p={[s * (yard.w / 2 + 0.4), 0.3, b.d / 2 + yard.d / 2]} s={[0.5, 0.6, yard.d]} rad={0.24} color={curbC} />)}
        {[[-yard.w / 2, ga], [gb, yard.w / 2]].filter(([a, b2]) => b2 - a > 1).map(([a, b2]) => <Round key={'cf' + a} p={[(a + b2) / 2, 0.3, yf + 0.3]} s={[b2 - a, 0.6, 0.5]} rad={0.24} color={curbC} />)}
        {/* pallets vacíos (equipamiento, no stock). Autos y estacionamiento del personal quitados a pedido (6 dic 2026);
            el contenedor de residuos verde de atrás del depósito, también (28 dic 2026) */}
        {/* siempre (también lejos): son pocas piezas y así su material con textura ya está compilado al entrar */}
        {<>
          <group position={[FL ? rampX(b.w) + RAMP_W / 2 + 1.0 : -b.w / 2 + 2.6, 0, b.d / 2 + (FL ? 2.0 : 3.4)]}>{[0, 1, 2, 3, 4, 5].map(k => <Box key={k} p={[0, 0.08 + k * 0.15, 0]} s={[1.2, 0.13, 1.0]} map={woodTex()} rough={0.9} />)}</group>
          {/* balanza de pallets junto a la entrada peatonal de Central (pedido del usuario, 10 dic 2026; Polyfork) */}
          {pfScale && wh === 'CEN' && <PfPiece m={pfScale} p={[rampX(b.w) + RAMP_W / 2 + 3.0, 1.82 / 2 - 0.04, b.d / 2 + 5.2]} s={[2.82, 1.82, 3.7]} />}
          <group position={[FL ? rampX(b.w) + RAMP_W / 2 + 1.0 : -b.w / 2 + 4.2, 0, b.d / 2 + 3.4]}>{[0, 1, 2, 3].map(k => <Box key={k} p={[0, 0.08 + k * 0.15, 0]} s={[1.2, 0.13, 1.0]} color="#2456CC" rough={0.5} />)}</group>
        </>}
      </Batch>
  ), [W, g, inEnc, pfScale]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <group position={[g.x, 0, g.z]} rotation={[0, g.rot, 0]} >
      {/* plataforma, patio, demarcación, cordón y entorno (todo fusionado). Sin portería ni barrera: pedido del usuario (6 dic 2026) */}
      {ground}
      {/* camiones estacionados (disponibles o en mantenimiento): no se dibujan detrás del edificio (pedido del usuario, 9 dic 2026); siguen en los datos */}

      <StockApronM W={W} pop={detail} />
      {show && <ShowroomM W={W} side={show} lo={lo} />}
      <BuildingM W={W} gs={g.gs} tower={g.tower} interior={interior} near={nearS} docksOpen={dockOpenS} dockState={dockStateS} onPick={pickS} onDock={dockS} sel={sel} />
      {demo && <group visible={actors}><YardOps W={W} g={g} ds={ds} bays={bays} lines={C.yellow} /></group>}
      {sel === 'site:' + wh && detail && <SelectBox size={[b.w + 1.5, FL + b.h + 2.5, b.d + 1.5]} center={[0, (FL + b.h + 2.5) / 2, 0]} label={W.name} />}
      {/* interior siempre montado y oculto fuera del depósito: así <Prewarm> lo compila de antemano y entrar no traba */}
      <group position={[0, FL, 0]} visible={detail || interior} userData={{ prewarm: true }}>
        <ZoneFloorsM zones={zones} works={ds.works} labels={interior} />
        <RacksM zones={zones} slots={interior ? slots : null} />
        <PalletsM slots={slots} intel={interior} visible={p.visible} selected={sel} onSelect={p.onSelect} pick={false} />
      </group>
      {/* camiones y montacargas siempre montados; fuera de su vista solo se ocultan (12 dic 2026): volver de un depósito
          los volvía a crear justo al arrancar el vuelo de cámara (tarea de 150-300 ms en una GT 710) */}
      <group visible={actors}>
      {docked.map(t => { const c: DockCtx = { W, dx: g.gs * dockX(W.layout, (t.dock! - 1) % W.layout.docks), demo: moves, ds };
        const fid = forkMap.get(t.id); const f = fid ? ds.forklifts.find(x => x.id === fid) : undefined;
        return <group key={t.id}>
          <SimTruckM t={t} c={c} sel={sel === 'truck:' + t.id} onSel={S('truck:' + t.id)} />
          {f && <group position={[0, FL, 0]}><DockForkliftM t={t} f={f} c={c} sel={sel === 'fork:' + f.id} onSel={S('fork:' + f.id)} /></group>}
        </group>; })}
      {others.map((f, k) => {
        const z = zones.find(x => x.id === f.zoneId);
        if (f.status === 'en_uso' && z && z.kind !== 'muelle') return <group key={f.id} position={[0, FL, 0]} visible={detail || interior}><ZoneForkliftM f={f} z={z} busy={busy} demo={demo} idx={k} sel={sel === 'fork:' + f.id} onSel={S('fork:' + f.id)} /></group>;
        const i = parkI++; return <StaticForkliftM key={f.id} f={f} pos={[park(i).x, 0, park(i).z]} rot={-Math.PI / 2} sel={sel === 'fork:' + f.id} onSel={S('fork:' + f.id)} />;
      })}
      </group>
      {!detail && <SitePin p={p} W={W} y={FL + b.h + b.d * 0.06 + 2} />}
      {/* recepción: en DEMO, ciclo del camión con carpa + montacargas (si el patio lo permite); si no, la playa con los datos */}
      {demo && FL > 0 && receptionFits(W, g) ? <group visible={actors}><ReceptionOpsM W={W} g={g} ds={ds} /></group> : <>
        <group visible={detail}><YardReception p={p} W={W} /></group>
      </>}
    </group>
  );
}

/** Playa de pallets (pedido del usuario, 9 dic 2026): las cajas que antes estaban sueltas a los costados del predio van
 *  paletizadas DENTRO del patio, en el costado libre del frente (entre el último muelle y la esquina del galpón),
 *  demarcadas en amarillo, como las chapas frente a la fábrica. Ilustrativas: NO representan stock (no se pueden tocar
 *  ni tienen etiqueta). Instanciado: pocas llamadas de dibujo por predio. */
const StockApronM = memo(StockApron); const ShowroomM = memo(Showroom);
function StockApron({ W, pop }: { W: Warehouse; /** al entrar al depósito las cajas aparecen con rebote */ pop: boolean }) {
  const toy = isToy(W);
  const { wood, cartons, areas, blobs } = useMemo(() => apronLayout(W, toy), [W, toy]);
  return <>
    <Batch>
      {areas.map(({ x0, x1, z0, z1 }, k) => { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; return <group key={k}>
        <Plane p={[cx, 0.047, cz]} s={[x1 - x0, z1 - z0]} color="#FDE68A" opacity={0.35} />
        {[x0, x1].map(x => <Box key={'ax' + x} p={[x, 0.05, cz]} s={[0.14, 0.02, z1 - z0]} color={C.yellow} cast={false} recv={false} />)}
        {[z0, z1].map(z => <Box key={'az' + z} p={[cx, 0.05, z]} s={[x1 - x0, 0.02, 0.14]} color={C.yellow} cast={false} recv={false} />)}
      </group>; })}
      {/* sombra de contacto difusa bajo cada pallet (mancha, sin pase extra de render) */}
      {blobs.map(([x, z], k) => <Blob key={'bl' + k} p={[x, 0.055, z]} s={[1.75 * TOY * 1.15, 1.5 * TOY * 1.15]} o={0.55} />)}
    </Batch>
    <Boxes items={wood} geo={PALLET_GEO} rough={TOY_R} pop={toy && pop} popDelay={0.85} /><Boxes items={cartons} geo={CARTON_GEO} rough={TOY_R} pop={toy && pop} popDelay={1.0} />
  </>;
}

/** Playa de recepción (patio, junto al primer muelle): un pallet por cada producto que llegó y todavía no tiene
 *  ubicación (dato real: saldos sin ubicación). Sin globos (pedido del usuario). */
function YardReception({ p, W }: { p: SceneProps; W: Warehouse }) {
  const wh = W.id; const b = W.layout.building;
  const { n, qty } = useMemo(() => { let n = 0, qty = 0; for (const x of p.ds.balances) if (x.warehouseId === wh && !x.locationId && x.qty > 0) { n++; qty += x.qty; } return { n, qty }; }, [p.ds.balances, wh]);
  if (!n) return null;
  // franja libre entre el cerco y el carril del muelle 1 (los camiones de ese muelle maniobran hacia la derecha)
  const shown = Math.min(n, 10); const avg = qty / n; const x0 = -W.layout.yard.w / 2 + 1.6, z0 = b.d / 2 + (floorLift(W.layout) ? 15.5 : 7.6 * K), ST = 1.9 * K; const k = 'pend:' + wh;
  const cells = Array.from({ length: shown }, (_, i) => [x0 + (i % 2) * ST, z0 + Math.floor(i / 2) * ST] as const);
  const rows = Math.ceil(shown / 2); const cx = x0 + ST / 2, cz = z0 + (rows - 1) * ST / 2, dz = rows * ST + 0.5;
  return <group>
    <Batch>
      <Plane p={[cx, 0.047, cz]} s={[3.8, dz]} color="#FDE68A" opacity={0.55} />
      {[-1, 1].map(sx => <Box key={sx} p={[cx + sx * 1.9, 0.05, cz]} s={[0.12, 0.02, dz]} color={C.yellow} cast={false} recv={false} />)}
    </Batch>
    {cells.map(([x, z], i) => <group key={i} position={[x, 0.05, z]} scale={TOY}><PalletModel layers={avg > 60 ? 3 : 2} seed={i + 3} /></group>)}
    {p.selected === k && <SelectBox size={[4, 2.6, dz + 0.2]} center={[cx, 1.3, cz]} />}
  </group>;
}
function SitePin({ p, W, y }: { p: SceneProps; W: Warehouse; y: number }) {
  // datos concretos (pedido del usuario): con la planilla STOCK (base del proyecto, 10 dic 2026), materiales del almacén
  // SAP (Central = LDAL, Luque-Sanber = LDLQ); sin planilla, unidades y productos DEMO del sistema, marcados
  const wh = W.id; const snap = useErpStock(s => s.snap);
  const mats = useMemo(() => (snap && (wh === 'CEN' || wh === 'LSB') ? new Set(erpRowsOf(snap, wh).map(r => r.material)).size : 0), [snap, wh]);
  // al entrar a un depósito el cartel se va enseguida (el detalle del predio cambia más tarde, ver LOD_IN)
  const inside = useStore(s => s.scope !== 'ALL' || !!s.mapSel?.startsWith('fab:')), landed = useLanded();
  const pcts = useSitePcts(wh === 'CEN' ? 'CEN' : 'LSB'); const locked = useAlmacenBloqueado()(wh === 'CEN' ? 'CEN' : 'LSB'); const hide = !useStagePins();
  // tareas del Calendario de tareas (24 dic 2026, pedido del usuario); sin el Calendario, el stock como antes
  const tareas = useCartelTareas(wh === 'CEN' ? 'CEN' : 'LSB'); if (inside || !landed || p.interior || hide) return null;
  let units = 0; if (!snap) for (const b of p.ds.balances) if (b.warehouseId === wh && b.qty > 0) units += b.qty;
  const name = wh === 'CEN' ? 'Central' : 'Luque-Sanber';
  return <CrispHtml avoid foot position={[0, y, 0]} zIndexRange={[40, 0]}>
    <MapTag id={wh} name={name} locked={locked} icon={<WarehouseIcon strokeWidth={1.6} />} demo={!snap} pcts={snap ? pcts : null} tareas={tareas} onClick={() => p.onSelect('site:' + wh)} action="Entrar al almacén"
      value={snap ? mats : units} unit={snap ? 'materiales' : 'unidades'} />
  </CrispHtml>;
}

/* ───────── Mundo: calles, traslados en ruta y recorrido de traslado ───────── */
/** Calle principal (2 carriles o avenida de 4 con cantero central) y transversales según el plano, con rotondas en los
 *  cruces que la tengan. Las veredas se cortan donde entra una transversal o una rotonda; el cantero, frente a cada
 *  portón y en cada cruce (por ahí cruzan los camiones). */
/* Memorizados (12 dic 2026, tirones al entrar/salir): el cambio de vista redibujaba en React estas partes que no dependen
 * de ella, y cada <Batch> de adentro volvía a revisar (y a veces a refusionar) sus piezas en el mismo cuadro del clic. */
const StreetsM = memo(Streets); const StreetLampsM = memo(StreetLamps); const TransitTrucksM = memo(TransitTrucks);
function Streets({ plan, geo }: { plan: SitePlan; geo: Record<string, SiteGeo> }) {
  const roadTex = useMemo(() => asphaltTex(60, 3), []);
  const ringGeo = useMemo(() => new THREE.RingGeometry(0.92, 1, 64), []);
  useEffect(() => () => ringGeo.dispose(), [ringGeo]);
  const white = basicMat('#FFFFFF');
  const { from, to } = plan.road; const L = to - from; const MP = mainProf(plan); const hw = MP.hw;
  const pave = roundPave(MP), isl = roundIsland(MP); const four = plan.road.lanes === 4;
  const rounds = plan.cross.filter(c => c.round);
  const arms = plan.cross.flatMap(c => ([[-1, c.up], [1, c.down]] as const).filter(([, len]) => len > 12).map(([s, len]) => ({ c, s, len })));
  /** tramos [a, b] de [from, to] que quedan fuera de los cortes */
  const keep = (cuts: [number, number][]) => {
    const out: [number, number][] = []; let x = from;
    for (const [a, b] of [...cuts].sort((p, q) => p[0] - q[0])) { if (a > x) out.push([x, Math.min(a, to)]); x = Math.max(x, b); }
    if (x < to) out.push([x, to]); return out;
  };
  const roundCut = Math.sqrt(Math.max(0, pave * pave - hw * hw)); // donde el disco de la rotonda toca el borde de la calzada
  const walks = ([-1, 1] as const).flatMap(s => keep([...arms.filter(a => a.s === s && !a.c.round).map(a => [a.c.x - CROSS_W / 2, a.c.x + CROSS_W / 2] as [number, number]), ...rounds.map(c => [c.x - roundCut, c.x + roundCut] as [number, number])]).map(([a, b]) => ({ s, a, b })));
  const noDash = rounds.map(c => [c.x - pave - 2, c.x + pave + 2] as [number, number]);
  const dashes = (z: number) => keep(noDash).flatMap(([a, b]) => Array.from({ length: Math.max(0, Math.floor((b - a - 8) / 6) + 1) }, (_, i) => ({ x: a + 5.5 + i * 6, z })));
  const gates = Object.values(geo).filter(g => g.street === 'main').map(g => [g.gate.x - 13, g.gate.x + 13] as [number, number]);
  const median = four ? keep([...gates, ...arms.map(a => [a.c.x - CROSS.hw - 6, a.c.x + CROSS.hw + 6] as [number, number]), ...rounds.map(c => [c.x - pave - 1, c.x + pave + 1] as [number, number])]).filter(([a, b]) => b - a > 3) : [];
  // dentro de las murallas la calle es TODA gris: sin líneas blancas, sin cebra y con veredas grises (pedido del usuario, 10 dic 2026)
  const enc = enclosure(plan);
  /** distancia desde el eje de la principal a la que el brazo entra al recinto (Infinity si no entra) y a la que sale */
  const encSpan = (x: number, s: number): [number, number] => {
    if (!enc || x <= enc.x0 || x >= enc.x1) return [Infinity, Infinity];
    const a = s > 0 ? enc.z0 - ROAD_Z : ROAD_Z - enc.z1, b = s > 0 ? enc.z1 - ROAD_Z : ROAD_Z - enc.z0; return b > Math.max(0, a) ? [Math.max(0, a), b] : [Infinity, Infinity];
  };
  /** parte [u0, u1] en tramos de afuera / de adentro del recinto */
  const split = (u0: number, u1: number, [i0, i1]: [number, number]) => [[u0, Math.min(u1, i0), false], [Math.max(u0, i0), Math.min(u1, i1), true], [Math.max(u0, i1), u1, false]].filter(([a, b]) => (b as number) - (a as number) > 0.05) as [number, number, boolean][];
  const armStart = (c: PlanCross) => (c.round ? Math.sqrt(pave * pave - CROSS.hw * CROSS.hw) - 0.5 : hw - 0.3);
  const walkStart = (c: PlanCross) => (c.round ? Math.sqrt(pave * pave - (CROSS.hw + WALK) ** 2) + 0.4 : hw + WALK + 1.3);
  return <Batch>
    <Plane p={[(from + to) / 2, 0.02, ROAD_Z]} s={[L, 2 * hw]} map={TOY_ON ? undefined : roadTex} color={C.road} lam />
    {/* líneas de borde de calzada, blancas y continuas (se cortan en los cruces y rotondas, como las veredas) */}
    {walks.map(({ s, a, b }) => b - a > 2 && <Box key={`eb${s}${a}`} p={[(a + b) / 2, 0.05, ROAD_Z + s * (hw - 0.5)]} s={[b - a, 0.02, 0.2]} color="#FFFFFF" cast={false} recv={false} />)}
    {walks.map(({ s, a, b }) => <Box key={`w${s}${a}`} p={[(a + b) / 2, 0.09, ROAD_Z + s * (hw + WALK / 2)]} s={[b - a, 0.18, WALK]} color={C.walk} cast={false} />)}
    {four ? <>
      {median.map(([a, b]) => <Box key={'m' + a} p={[(a + b) / 2, 0.12, ROAD_Z]} s={[b - a, 0.24, MP.med]} color="#DDE2EA" cast={false} />)}
      {[-1, 1].flatMap(k => dashes(ROAD_Z + k * (MP.med / 2 + (hw - MP.med / 2) / 2))).map(d => <Box key={`d${d.x}${d.z}`} p={[d.x, 0.05, d.z]} s={[3, 0.02, 0.22]} color="#FFFFFF" cast={false} recv={false} />)}
    </> : dashes(ROAD_Z).map(d => <Box key={'d' + d.x} p={[d.x, 0.05, d.z]} s={[3, 0.02, 0.22]} color="#FFFFFF" cast={false} recv={false} />)}
    {rounds.map(c => <group key={'r' + c.id}>
      <Cyl p={[c.x, 0.025, ROAD_Z]} r={pave} h={0.02} color={C.road} cast={false} seg={56} />
      <mesh geometry={ringGeo} material={white} position={[c.x, 0.045, ROAD_Z]} rotation={[-Math.PI / 2, 0, 0]} scale={[pave - 0.5, pave - 0.5, 1]} />
      <Cyl p={[c.x, 0.16, ROAD_Z]} r={isl + 0.35} h={0.3} color="#F2F4F7" cast={false} seg={48} />
      <Cyl p={[c.x, 0.22, ROAD_Z]} r={isl} h={0.36} color="#D6DBE3" seg={48} />
    </group>)}
    {arms.map(({ c, s, len }) => { const a0 = armStart(c), w0 = walkStart(c), zc = c.round ? w0 + 2.5 : hw + 2.3;
      const sp = encSpan(c.x, s); const out = (u: number, r = 0) => u + r < sp[0] || u - r > sp[1];
      return <group key={c.id + s}>
        <Plane p={[c.x, 0.02, ROAD_Z + s * (a0 + len) / 2]} s={[CROSS_W, len - a0]} map={TOY_ON ? undefined : roadTex} color={C.road} lam />
        {split(w0, len, sp).flatMap(([a, b, inn]) => [-1, 1].map(k => <Box key={'v' + k + a} p={[c.x + k * (CROSS.hw + WALK / 2), 0.09, ROAD_Z + s * (a + b) / 2]} s={[WALK, 0.18, b - a]} color={inn ? C.walkIn : C.walk} cast={false} />))}
        {split(w0, len, sp).filter(([, , inn]) => !inn).flatMap(([a, b]) => [-1, 1].map(k => <Box key={'eb' + k + a} p={[c.x + k * (CROSS.hw - 0.5), 0.05, ROAD_Z + s * (a + b) / 2]} s={[0.2, 0.02, b - a]} color="#FFFFFF" cast={false} recv={false} />))}
        {out(zc, 1.3) && [-3, -1.5, 0, 1.5, 3].map(x => <Box key={'zc' + x} p={[c.x + x, 0.05, ROAD_Z + s * zc]} s={[0.8, 0.02, 2.6]} color="#FFFFFF" cast={false} recv={false} />)}
        {Array.from({ length: Math.max(0, Math.floor((len - zc - 10) / 6) + 1) }).map((_, i) => zc + 4.4 + i * 6).filter(u => out(u, 1.5)).map(u => <Box key={'e' + u} p={[c.x, 0.05, ROAD_Z + s * u]} s={[0.22, 0.02, 3]} color="#FFFFFF" cast={false} recv={false} />)}
      </group>; })}
  </Batch>;
}
function TransitTrucks({ ds, sel }: { ds: Dataset; sel: string | null; onSelect: (k: string) => void }) {
  const list = useMemo(() => transitsOf(ds), [ds]);
  const refs = useRef<(THREE.Group | null)[]>([]); const lamps = useMemo(() => list.map(() => createRef<THREE.Group>()), [list]);
  // sin simulación: quieto a mitad del recorrido por la calle (posición ilustrativa)
  const still = useMemo(() => {
    if (ds.mode === 'demo') return [];
    const plan = planOf(ds); const geo = siteGeo(ds, plan); const wh = (id: string) => ds.warehouses.find(w => w.id === id);
    return list.map(t => { const Wo = wh(t.origin), Wd = wh(t.dest); if (!Wo || !Wd) return null;
      const R = transitRoute(Wo, geo[Wo.id], Wd, geo[Wd.id], plan); return poseOn(R.path, (R.sRoad + R.sEnd) / 2); });
  }, [ds, list]);
  useEffect(() => () => list.forEach(t => unlive('trf:' + t.id)), [list]);
  useFrame(() => {
    list.forEach((t, i) => {
      const g = refs.current[i]; if (!g) return;
      if (ds.mode !== 'demo') { const q = still[i]; if (!q) { g.visible = false; return; } g.position.set(q.x, 0, q.z); g.rotation.y = q.h; return; }
      const st = transitSim(t, ds); const d = truckDrive(st);
      if (!d || st.phase === 'fuera' || d.fade < 0.002) { g.visible = false; live(g, 'trf:' + t.id, false); return; }
      const fd = d.fade * depotFade(); g.visible = fd > 0.002; g.position.set(d.x, 0, d.z); g.rotation.y = d.h; g.scale.setScalar(TOY * Math.max(0.001, fd)); rigTruck(g, d.x, d.z, d.h, TOY); live(g, 'trf:' + t.id, true);
      const L = lamps[i]?.current; if (!L) return; const blink = Math.floor(st.now * 2.6) % 2 === 0;
      const br = L.getObjectByName('brake'), r = L.getObjectByName('blR'), l = L.getObjectByName('blL');
      if (br) br.visible = d.brake; if (r) r.visible = d.turn > 0 && blink; if (l) l.visible = d.turn < 0 && blink;
    });
  });
  return <>{list.map((t, i) => {
    const k = t.truckId ? 'truck:' + t.truckId : 'trf:' + t.id; const tr = ds.trucks.find(x => x.id === t.truckId);
    return <group key={t.id} ref={el => (refs.current[i] = el)} scale={TOY}>
      <TruckModel brand={!tr || /propio|alas/i.test(tr.carrier) ? 'alas' : 'third'} carrier={tr?.carrier ?? ''} lightsRef={lamps[i]} rig />
      {sel === k && <SelectBox size={[3.2, 4.4, 10.4]} center={[0, 2.2, 4.75]} />}
    </group>;
  })}</>;
}
/** Recorrido de un traslado: línea azul por la calle (con sus cruces y rotondas) entre el portón de origen y el de destino. */
interface RouteT { dashes: { x: number; z: number; a: number }[]; a: THREE.Vector3; b: THREE.Vector3; origin: string; dest: string; /** encuadre */ box: { x0: number; x1: number; z0: number; z1: number } }
function Route({ r }: { r: RouteT }) {
  const mat = basicMat('#2F6BE6', { opacity: 0.9 });
  const ends: [THREE.Vector3, string, string][] = [[r.a, 'Origen', r.origin], [r.b, 'Destino', r.dest]];
  return <group userData={{ noMerge: true }}>
    <Batch>{r.dashes.map((d, i) => <mesh key={i} geometry={UNIT_PLANE} material={mat} position={[d.x, 0.07, d.z]} rotation={[-Math.PI / 2, d.a, 0, 'YXZ']} scale={[1.2, 0.5, 1]} />)}</Batch>
    {ends.map(([v, k, name], i) => <group key={i}>
      <Cyl p={[v.x, 0.08, v.z]} r={1.1} h={0.06} color="#2F6BE6" cast={false} seg={24} />
      <CrispHtml position={[v.x, 3.5, v.z]} zIndexRange={[38, 0]}>
        <Pop crisp origin="bottom center" className="whitespace-nowrap rounded-xl bg-white px-2.5 py-1.5 text-center shadow-card ring-1 ring-brand-200"><div className="text-[10px] font-bold uppercase tracking-wide text-brand-600">{k}</div><div className="text-[12px] font-bold text-ink-900">{name}</div></Pop>
      </CrispHtml>
    </group>)}
  </group>;
}

/* ───────── Luz, entorno y cámara ───────── */
function Env() {
  const { gl, scene } = useThree();
  useEffect(() => { const pm = new THREE.PMREMGenerator(gl); const env = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = env; scene.environmentIntensity = envIntensity(); return () => { env.dispose(); pm.dispose(); scene.environment = null; }; }, [gl, scene]);
  return null;
}
/** Sol desde adelante a la izquierda DE LA VISTA ESTÁNDAR (HOME_DIR de frente, 9 dic 2026): ilumina el frente y las sombras caen
 *  hacia la derecha de la pantalla, el lado visible, como en la referencia. Antes estaba puesto para el ángulo viejo y,
 *  con la vista girada, el sol quedaba detrás de la cámara y las sombras caían escondidas detrás de cada objeto. */
/** Volúmenes de un depósito que dan sombra, en coordenadas del mundo. */
function siteCasters(W: Warehouse, g: SiteGeo, open: boolean): Caster[] {
  const b = W.layout.building, show = W.layout.showroom; const sr = show ? showroomBox(W, show) : null;
  const boxes = [
    ...(open ? [] : [{ x: 0, z: 0, w: b.w, d: b.d, h: floorLift(W.layout) + b.h + roofRise(b.d) * 0.6 }]),
    ...(g.tower ? [{ x: (g.tower === 'izq' ? -1 : 1) * (b.w / 2 + TOWER_DX), z: b.d / 2 + TOWER_DZ, w: 2.6, d: 2.6, h: 19 }] : []),
    ...(sr ? [{ x: sr.cx, z: sr.cz, w: SHOW.w, d: sr.d, h: showroomH(W) + 1.4 }] : []),
  ];
  return boxes.map(q => ({ h: q.h, foot: footOf(q).map(([x, z]) => { const w = toWorld(g, { x, z, h: 0 }); return [w.x, w.z] as [number, number]; }) }));
}

/** Sol con sombras ajustadas al área en pantalla (más nitidez con un mapa más chico). */
function Sun({ cx, cz, half, mapSize, light, radius = 1, every = 1 }: { cx: number; cz: number; half: number; mapSize: number; light: React.RefObject<THREE.DirectionalLight>; /** desenfoque PCF (sin PCSS) */ radius?: number; /** redibuja el mapa de sombra cada N cuadros (1 = siempre) */ every?: number }) { const scene = useThree(s => s.scene); const inv = useThree(s => s.invalidate);
  const fr = useRef(0); const lastG = useRef(-1);
  useFrame(() => { const l = light.current; if (!l) return;
    if (skyNow.g !== lastG.current) { lastG.current = skyNow.g; const s = sunPos(skyNow.g); l.position.set(cx + s[0], s[1], cz + s[2]); l.shadow.needsUpdate = true; } // el sol gira con la hora
    if (performance.now() < flyUntil) { l.shadow.autoUpdate = false; fr.current = -1; return; } // en vuelo: sombras quietas
    if (fr.current < 0) { fr.current = 0; l.shadow.needsUpdate = true; } // al aterrizar, una al día
    l.shadow.autoUpdate = every <= 1; if (every > 1 && ++fr.current % every === 0) l.shadow.needsUpdate = true; });
  const target = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => { scene.add(target); return () => { scene.remove(target); }; }, [scene, target]);
  useLayoutEffect(() => {
    const l = light.current; if (!l) return;
    const s = sunPos(skyNow.g); l.position.set(cx + s[0], s[1], cz + s[2]); target.position.set(cx, 0, cz); target.updateMatrixWorld(); l.target = target;
    const c = l.shadow.camera; c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.near = 20; c.far = 420; c.updateProjectionMatrix();
    if (mapSize > 0 && l.shadow.mapSize.x !== mapSize) { l.shadow.mapSize.set(mapSize, mapSize); l.shadow.map?.dispose(); (l.shadow as unknown as { map: null }).map = null; }
    l.shadow.needsUpdate = true; inv();
  }, [cx, cz, half, mapSize, target, inv]);
  return <directionalLight ref={light} intensity={2.3} color="#FFF8F0" castShadow={mapSize > 0} shadow-radius={radius} shadow-bias={-0.0005} shadow-normalBias={0.06} shadow-intensity={TOY_ON ? 0.62 : 0.88} />;
}

/** Cámara de juego (6 dic 2026): perspectiva de 30° (antes 14°, casi isométrica: se veía "a escala",
 *  como un plano). Al elegir un camión o autoelevador la cámara baja a un primer plano (closeFor). Los encuadres se siguen expresando como "zoom"
 *  (píxeles por metro en el plano del objetivo, como la cámara ortográfica de antes) y se traducen a distancia:
 *  con FOV fijo, lo visible en el objetivo mide 2·d·tan(fov/2) de alto, igual a alto/zoom. */
/* 9 dic 2026: 38° (antes 30): más perspectiva, como cámara de videojuego, menos "plano a escala". */
/* 23 dic 2026: la vista isométrica usa un lente largo (24°, líneas casi paralelas, como un juego de estrategia); la frontal
 * conserva los 38° con que el usuario la encuadró. */
const LENS = { patio: 26, iso: 24, frontal: 38 }; export let FOV = LENS.iso; let TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const lensNow = () => FOV; const setLens = (f: number) => { FOV = f; TAN = Math.tan(THREE.MathUtils.degToRad(f / 2)); };
/** efecto tilt-shift vivo: su desenfoque baja al acercarse (pedido del usuario: con mucho zoom se veía borroso) */
const tiltFx: { current: { uniforms: Map<string, THREE.Uniform> } | null } = { current: null };
const TILT_BLUR = 0.07;
const ISO = new THREE.Vector3(1, 0.95, 1.08).normalize();
const Y_AXIS = new THREE.Vector3(0, 1, 0);
/** Mismo ángulo, girado con el predio (abajo de la calle o sobre una transversal): la cámara lo mira desde su calle.
 *  Un vector por giro, siempre el mismo objeto (la cámara se mueve cuando cambia). */
const isoCache = new Map<number, THREE.Vector3>();
/** Primer plano "de juego" para un vehículo elegido: mismo acimut que la vista del depósito, más bajo (unos 34°). */
const closeFor = (base: THREE.Vector3) => new THREE.Vector3().setFromSpherical(new THREE.Spherical().setFromVector3(base).set(1, 0.98, new THREE.Spherical().setFromVector3(base).theta));
const isoFor = (rot: number, base = ISO) => { const k = Math.round(rot * 1000) * 2 + (base === ISO ? 0 : base === YARD_DIR ? 0.5 : base === RACK_DIR ? 0.25 : 1); let v = isoCache.get(k); if (!v) isoCache.set(k, (v = rot === 0 ? base : base.clone().applyAxisAngle(Y_AXIS, rot))); return v; };
/** Vista de un depósito en el estilo juguete (10 dic 2026): más baja (~29° en lugar de ~33°), como un diorama visto de cerca. */
const ISO_TOY = new THREE.Vector3(1, 0.72, 1.08).normalize();
/** Vista general estándar = la que el usuario armó a mano y guardó (9 dic 2026, leída de su navegador): desde adelante,
 *  apenas a la izquierda (13° de acimut) y baja (26° de altura). Sobre el encuadre automático (todo a la vista) se aplica
 *  su ajuste: la escena corrida a la derecha y un poco abajo (fracción del área libre) y el zoom casi igual. */
const HOME_AZ = -13.07, HOME_EL = 25.83; // grados
/** Vista isométrica de juego de estrategia (23 dic 2026, pedido del usuario): el mismo giro que las vistas de depósito, así
 *  al entrar a un almacén la cámara solo se acerca, sin girar. */
const RTS_DIR = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 36), Math.atan2(1, 1.08));
/** Vista de patio (imagen de referencia): 33° de altura, la fachada de muelles en diagonal */
const OPEN_ROOF = new THREE.Object3D();
/** Con el techo abierto: más alta, para ver los pasillos. */
const RACK_DIR = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 50), Math.atan2(0.55, 1.08));
const YARD_DIR = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 36), Math.atan2(0.72, 1.08));
/** desde arriba, con la calle principal horizontal, como un plano */
const TOP_DIR = new THREE.Vector3().setFromSphericalCoords(1, 0.03, 0);
const HOME_DIR = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - HOME_EL), THREE.MathUtils.degToRad(HOME_AZ));
/* 22 dic 2026: el corrimiento a la derecha compensa la columna izquierda; si está vacía (sin planilla cargada) la escena se
 * centra en el área libre y no queda debajo del panel derecho. */
const HOME_SHIFT = { x: -0.127, y: -0.045, k: 0.987 };
/** Corre el objetivo HOME_SHIFT.x / .y del área libre (en pantalla) y ajusta el zoom. */
function shiftFrame(fr: Frame, w: number, h: number, kx: number) {
  const d = fr.dir!, hz = new THREE.Vector3(d.x, 0, d.z).normalize(), right = new THREE.Vector3(hz.z, 0, -hz.x);
  fr.target.addScaledVector(right, (HOME_SHIFT.x * kx * w) / fr.zoom).addScaledVector(hz, (HOME_SHIFT.y * h) / (fr.zoom * d.y));
  fr.zoom *= HOME_SHIFT.k;
}
/** Encuadre exacto con perspectiva: distancia mínima a la que todos los puntos caen dentro del área libre (aw × ah, sin
 *  paneles) con un pequeño margen, y objetivo corrido para que queden centrados. zoom = píxeles por metro en el objetivo. */
function fitFrame(pts: THREE.Vector3[], dir: THREE.Vector3, aw: number, ah: number, W: number, H: number): Frame {
  const cam = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 20000); const q = new THREE.Vector3();
  const hz = new THREE.Vector3(dir.x, 0, dir.z).normalize(), right = new THREE.Vector3(hz.z, 0, -hz.x), sinE = dir.y;
  const T = pts.reduce((a, v) => a.add(new THREE.Vector3(v.x, 0, v.z)), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  const bounds = (d: number) => { cam.position.copy(T).addScaledVector(dir, d); cam.lookAt(T); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const v of pts) { q.copy(v).project(cam); const px = (q.x * W) / 2, py = (q.y * H) / 2; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    return { x0, x1, y0, y1 }; };
  let d = 400;
  for (let it = 0; it < 4; it++) {
    let lo = 10, hi = 6000;
    for (let k = 0; k < 32; k++) { const m = (lo + hi) / 2; const b = bounds(m); if (Math.max(-b.x0, b.x1) <= aw * 0.47 && Math.max(-b.y0, b.y1) <= ah * 0.47) hi = m; else lo = m; }
    d = hi; const b = bounds(d); const ppm = H / (2 * TAN * d);
    T.addScaledVector(right, (b.x0 + b.x1) / 2 / ppm).addScaledVector(hz, -((b.y0 + b.y1) / 2) / ppm / sinE);
  }
  return { target: T, zoom: H / (2 * TAN * d), dir };
}
/** Caja del mundo: predios, elementos del plano y calles de punta a punta. */
export function worldBox(ds: Dataset, plan: SitePlan, geo: Record<string, SiteGeo>): SiteBox {
  const bs = [...ds.warehouses.flatMap(W => siteBoxes(W, geo[W.id])), ...(plan.props ?? []).map(propBox), { x0: plan.road.from, x1: plan.road.to, z0: ROAD_Z - 13, z1: ROAD_Z + 13 },
    ...plan.cross.map(c => ({ x0: c.x - 9, x1: c.x + 9, z0: ROAD_Z - c.up, z1: ROAD_Z + c.down }))];
  return { x0: Math.min(...bs.map(b => b.x0)) - 6, x1: Math.max(...bs.map(b => b.x1)) + 6, z0: Math.min(...bs.map(b => b.z0)) - 6, z1: Math.max(...bs.map(b => b.z1)) + 6 };
}
/** arrastrar con el izquierdo lo maneja el mapa (rts.ts): acá solo el derecho, que gira; táctil: un dedo mueve, dos giran y acercan */
const RTS_BUTTONS = { MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE } as unknown as { LEFT: THREE.MOUSE; MIDDLE: THREE.MOUSE; RIGHT: THREE.MOUSE };
const RTS_TOUCH = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
/** Marca de la selección actual. La anterior queda registrada pero suelta (sin padre): no sirve para ubicar la cámara. */
const selObj = () => { const o = REG.get('__sel'); return o?.parent ? o : undefined; };
interface Frame { target: THREE.Vector3; zoom: number; /** ángulo de la cámara (sin dato: el estándar) */ dir?: THREE.Vector3 }
function CameraRig({ free = false, frames, cmd, home, panel = 0, left = 0, bottom = 0, top = 0, sheet = 0, selected, routeFrame, onLowRes, world, roam, onEsc }: { /** Ajustes: no vuelve sola al inicio */ free?: boolean; /** vistas listas */ frames: (k: FrameKind, w: number, h: number, W: number, H: number) => Frame & { fov?: number }; /** hasta dónde se puede pasear */ world: SiteBox; /** vista general: al seguir un camión no vuelve sola */ roam: boolean; /** Esc: soltar la selección */ onEsc: () => void; /** pide bajar la resolución durante un vuelo largo (la aplica el Canvas) */ onLowRes?: (on: boolean) => void; cmd: CamCmd; home: (w: number, h: number, W?: number, H?: number) => Frame; panel?: number; left?: number; bottom?: number; top?: number; /** hoja inferior en pantallas angostas */ sheet?: number; selected: string | null; routeFrame: ((w: number, h: number) => Frame) | null }) {
  const ctl = useRef<OC>(null); const { camera, size, invalidate, scene } = useThree();
  // resolución adaptativa (11 dic 2026): en los vuelos largos se dibuja al 70 % y al aterrizar vuelve la nitidez completa.
  // Volver a la vista general caía a ~25 FPS en una GT 710 (sombras + efecto maqueta a pantalla completa).
  const low = useRef(false); const lastMove = useRef(0); const lowRes = (on: boolean) => { if (low.current === on) return; low.current = on; if (!on) motionEnd(); onLowRes?.(on); }; const cam = camera as THREE.PerspectiveCamera;
  const tw = useRef<gsap.core.Tween | null>(null); /** velocidad del vuelo en curso (por segundo): si otro lo corta, arranca con ella */ const vel = useRef({ x: 0, z: 0, l: 0, p: 0, a: 0 }); const first = useRef(true); const pend = useRef(false);
  /** cámara de seguimiento: última posición del vehículo elegido (null = no sigue) */ const follow = useRef<THREE.Vector3 | null>(null);
  const wide = size.width >= 1280; const aw = size.width - (wide ? panel + left : 0), ah = size.height - (wide ? bottom + top : top + sheet);
  const H = home(aw, ah, size.width, size.height); const homeRef = useRef(H); homeRef.current = H; const intro = useRef(false);
  /** lente que se está viendo (en un vuelo pasa de a poco del de una vista al de la otra); TAN y FOV son los de la vista de destino */
  const tan = () => Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)); const distOf = (z: number) => size.height / (2 * tan() * z);
  const zoomNow = () => { const c = ctl.current; return c ? size.height / (2 * tan() * cam.position.distanceTo(c.target)) : H.zoom; };
  // cambio de lente: se corrige la distancia para que lo que se mira conserve su tamaño. Entre vistas lo mezcla el vuelo
  // (antes cambiaba de golpe en el primer cuadro y la escena daba un salto)
  useLayoutEffect(() => { const c = ctl.current; if (!c || cam.fov === FOV || !(free || first.current || intro.current || reduced())) return; const k = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / TAN; cam.fov = FOV; cam.position.sub(c.target).multiplyScalar(k).add(c.target); fit(cam.position.distanceTo(c.target)); }); // eslint-disable-line react-hooks/exhaustive-deps
  /** plano cercano/lejano y niebla según la distancia: precisión de profundidad y horizonte que se funde con el fondo */
  const fit = (d: number) => {
    cam.near = Math.max(0.5, d * 0.03); cam.far = d * 10 + 600; cam.updateProjectionMatrix();
    // la niebla solo funde el horizonte: con zoom fuerte no puede arrancar pegada a la cámara (se veía todo lechoso)
    if (scene.fog instanceof THREE.Fog) { scene.fog.near = Math.max(d * 1.7, 320); scene.fog.far = Math.max(d * 5.5, 1100); }
    // tilt-shift (efecto maqueta) pleno en la vista general, nulo de cerca
    const u = tiltFx.current?.uniforms.get('blur'); if (u) { const h = distOf(H.zoom); u.value = TILT_BLUR * THREE.MathUtils.smoothstep(d, h * 0.3, h * 0.75); }
  };
  const place = (c: OC, tgt: THREE.Vector3, dir: THREE.Vector3, z: number) => { const d = distOf(z); c.target.copy(tgt); cam.position.copy(tgt).addScaledVector(dir, d); fit(d); c.update(); };
  /** dirTo: ángulo final de la cámara (el botón de inicio vuelve siempre al ángulo estándar, aunque el usuario la haya girado o inclinado) */
  const go = (to: () => THREE.Vector3, z1: number, dur = 1.3, rot = 0, dirTo?: THREE.Vector3, done?: () => void, ease?: string, noLow = false, fov1 = FOV) => { // sin ease y de 1 s o más: el vuelo suave (glide)
    const c = ctl.current; if (!c) return;
    const was = tw.current ? vel.current : null; tw.current?.kill(); c.minDistance = 0; c.maxDistance = Infinity; // los topes de zoom son de la vista de destino: aplicados desde el primer cuadro, la escena daba un salto
    follow.current = null; markBusy((reduced() ? 0 : dur * 1000) + 3000); if (dur >= 1) flyUntil = performance.now() + (reduced() ? 0 : dur * 1000);
    lowRes(dur >= 1 && !reduced() && !noLow);
    const from = c.target.clone(); const z0 = zoomNow(); const dir0 = cam.position.clone().sub(c.target).normalize(); const st = { s: 0 }; const fov0 = cam.fov;
    // giro por el camino más corto: se interpolan acimut e inclinación por separado
    const s0 = new THREE.Spherical().setFromVector3(dir0), s1 = dirTo ? new THREE.Spherical().setFromVector3(dirTo) : null;
    if (s1) { let d = s1.theta - s0.theta; d = Math.atan2(Math.sin(d), Math.cos(d)); s1.theta = s0.theta + d; }
    const sk = new THREE.Spherical(1), dir = new THREE.Vector3(), tg = new THREE.Vector3(); const D = reduced() ? 0.01 : dur; const E = !ease && dur >= 1 ? glide : gsap.parseEase(ease ?? (rot ? 'power2.inOut' : 'power3.inOut'));
    const V = vel.current = { x: 0, z: 0, l: 0, p: 0, a: 0 }; let near = false, ls = 0; const last = { x: from.x, z: from.z, l: Math.log(z0), p: s0.phi, a: s0.theta };
    tw.current = gsap.to(st, {
      s: 1, duration: D, ease: 'none',
      onUpdate: () => {
        const s = st.s, k = E(s), h = was ? carry(s) * D : 0; if (fov1 !== fov0) { cam.fov = fov0 + (fov1 - fov0) * k; if (free) { setLens(cam.fov); stage.lens = FOV; } }
        // zoom en escala logarítmica y el objetivo sobre la recta (along); más lo que traía del vuelo que se cortó
        const l = Math.log(z0) + Math.log(z1 / z0) * k + (was?.l ?? 0) * h, p = s0.phi + (s1 ? s1.phi - s0.phi : 0) * k + (was?.p ?? 0) * h, a = s0.theta + (s1 ? s1.theta - s0.theta : rot) * k + (was?.a ?? 0) * h;
        tg.copy(from).lerp(to(), along(k, z0, z1)); tg.x += (was?.x ?? 0) * h; tg.z += (was?.z ?? 0) * h;
        const dt = (s - ls) * D; if (dt > 1e-4) { V.x = (tg.x - last.x) / dt; V.z = (tg.z - last.z) / dt; V.l = (l - last.l) / dt; V.p = (p - last.p) / dt; V.a = (a - last.a) / dt; last.x = tg.x; last.z = tg.z; last.l = l; last.p = p; last.a = a; ls = s; }
        place(c, tg, dir.setFromSpherical(sk.set(1, p, a)), Math.exp(l)); invalidate();
        if (!near && s >= 0.86) { near = true; flightAt('cerca'); }
      },
      onComplete: () => { tw.current = null; limits(); flyUntil = 0; lowRes(false); done?.(); flightAt('llego'); },
    });
  };
  useEffect(() => () => { tw.current?.kill(); }, []);
  /** topes de acercamiento de la vista actual (en vuelo no rigen) */ const limits = () => { const c = ctl.current; if (!c) return; c.minDistance = size.height / (2 * TAN * lim.current.hi * 1.03); c.maxDistance = size.height / (2 * TAN * lim.current.lo * 0.78); };
  /** el usuario tomó el control: se corta cualquier vuelo en curso */
  const take = () => { const cut = !!tw.current; tw.current?.kill(); tw.current = null; limits(); if (cut) flightAt('llego'); intro.current = false; flyUntil = 0; lowRes(false); markBusy(2500); invalidate(); };
  const lim = useRef({ lo: 1, hi: 1 }); const Z = free ? Math.min(H.zoom, frames('iso', aw, ah, size.width, size.height).zoom) : H.zoom; lim.current = { lo: Z * 0.45, hi: Z * (free ? 14 : 9) }; const takeRef = useRef(take); takeRef.current = take; const zoomRef = useRef(zoomNow); zoomRef.current = zoomNow;
  /** movimiento libre: teclas apretadas, velocidades (se frenan solas), zoom pendiente con su punto fijo y arrastre */
  const mv = useRef({ keys: new Set<string>(), vx: 0, vz: 0, vr: 0, vk: 0, zt: 0, ax: 0, az: 0, drag: null as null | { x: number; z: number; px: number; py: number; sx: number; sy: number; on: boolean }, ix: 0, iz: 0 });
  const gl = useThree(s => s.gl); const onHome = useRef(() => {}); onHome.current = () => { toHome(); };
  /** vuelo a la vista que corresponde ahora (la de inicio configurada, o la del almacén elegido), con duración según el viaje */
  const toHome = () => { const c = ctl.current; if (!c) return; const h = homeRef.current, T = h.target.clone(), dir = h.dir ?? ISO, z = zoomNow(), a = new THREE.Spherical().setFromVector3(cam.position.clone().sub(c.target)), b = new THREE.Spherical().setFromVector3(dir), dt = b.theta - a.theta;
    go(() => T, h.zoom, flightDur(z, h.zoom, (c.target.distanceTo(T) * Math.min(z, h.zoom) * 2) / size.height, Math.hypot(Math.atan2(Math.sin(dt), Math.cos(dt)), b.phi - a.phi)), 0, dir); };
  const selRef = useRef(selected); selRef.current = selected; const escRef = useRef(onEsc); escRef.current = onEsc;
  useEffect(() => {
    const el = gl.domElement, m = mv.current; const ray = new THREE.Raycaster(), nd = new THREE.Vector2(), plane = new THREE.Plane(Y_AXIS, 0);
    /** punto del piso bajo un píxel; por encima del horizonte, null */
    const floorAt = (px: number, py: number, out: THREE.Vector3) => { const r = el.getBoundingClientRect(); cam.updateMatrixWorld(); ray.setFromCamera(nd.set(((px - r.left) / r.width) * 2 - 1, 1 - ((py - r.top) / r.height) * 2), cam); return ray.ray.intersectPlane(plane, out); };
    grab.current = floorAt; const P = new THREE.Vector3();
    const wheel = (e: WheelEvent) => {
      e.preventDefault(); e.stopPropagation(); const c = ctl.current; if (!c) return; if (tw.current) takeRef.current(); markBusy(2000);
      const dy = Math.max(-140, Math.min(140, e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1))) * (e.ctrlKey ? 4 : 1);
      m.zt = Math.max(lim.current.lo, Math.min(lim.current.hi, (m.zt || zoomRef.current()) * Math.exp(-dy * 0.0021)));
      const hit = follow.current ? null : floorAt(e.clientX, e.clientY, P); m.ax = hit ? P.x : c.target.x; m.az = hit ? P.z : c.target.z; invalidate();
    };
    const down = (e: PointerEvent) => { if (e.button !== 0 || e.pointerType === 'touch') return; if (!floorAt(e.clientX, e.clientY, P)) return; m.drag = { x: P.x, z: P.z, px: e.clientX, py: e.clientY, sx: e.clientX, sy: e.clientY, on: false }; m.ix = m.iz = 0; };
    const move = (e: PointerEvent) => { const d = m.drag; if (!d) return; d.px = e.clientX; d.py = e.clientY; if (!d.on && Math.hypot(d.px - d.sx, d.py - d.sy) > 4) { d.on = true; takeRef.current(); follow.current = null; rts.goal = null; m.zt = 0; document.body.style.cursor = 'grabbing'; alasCursor('grab'); } if (d.on) invalidate(); };
    const up = () => { if (m.drag?.on) { document.body.style.cursor = ''; alasCursor(null); markBusy(1500); invalidate(); } m.drag = null; };
    const kd = (e: KeyboardEvent) => { const k = mapKey(e); if (!k) return; if (k === 'esc') { if (selRef.current) escRef.current(); return; } if (k === 'home') { e.preventDefault(); onHome.current(); return; } if (k !== 'fast') { e.preventDefault(); if (tw.current) takeRef.current(); } m.keys.add(k); invalidate(); };
    const ku = (e: KeyboardEvent) => { const k = mapKey(e); if (k) m.keys.delete(k); else m.keys.clear(); }; const blur = () => { m.keys.clear(); up(); };
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', blur);
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); };
  }, [gl, cam, invalidate]);
  const grab = useRef<(px: number, py: number, out: THREE.Vector3) => THREE.Vector3 | null>(() => null); const G = useMemo(() => new THREE.Vector3(), []);
  /** un paso de movimiento por cuadro: todo se acerca a su meta con la misma suavidad a cualquier cantidad de cuadros */
  useFrame((_, dt0) => {
    if (low.current) motionFrame(dt0);
    const c = ctl.current, m = mv.current; if (!c || tw.current) { m.vx = m.vz = m.vr = m.vk = m.zt = m.ix = m.iz = 0; return; } const dt = Math.min(dt0, 0.05); if (dt <= 0) return;
    if (!rts.keys) m.keys.clear(); const K = m.keys, on = (a: string, b: string) => (K.has(a) ? 1 : 0) - (K.has(b) ? 1 : 0);
    const a = damp(9, dt); let ix = on('right', 'left'), iz = on('up', 'down'); if (ix && iz) { ix *= 0.707; iz *= 0.707; }
    m.vx += (ix - m.vx) * a; m.vz += (iz - m.vz) * a; m.vr += (on('ccw', 'cw') - m.vr) * a; m.vk += (on('in', 'out') - m.vk) * a; let live = false;
    const slide = (x: number, z: number) => { c.target.x += x; c.target.z += z; cam.position.x += x; cam.position.z += z; live = true; };
    const d = cam.position.distanceTo(c.target);
    if (Math.abs(m.vx) + Math.abs(m.vz) > 0.004) { follow.current = null; rts.goal = null; const fx = c.target.x - cam.position.x, fz = c.target.z - cam.position.z, l = Math.hypot(fx, fz) || 1, v = d * tan() * 1.5 * (K.has('fast') ? 2 : 1) * dt; slide(((fx * m.vz - fz * m.vx) / l) * v, ((fz * m.vz + fx * m.vx) / l) * v); }
    if (Math.abs(m.vr) > 0.004) { cam.position.sub(c.target).applyAxisAngle(Y_AXIS, m.vr * 1.5 * dt).add(c.target); cam.lookAt(c.target); live = true; }
    if (Math.abs(m.vk) > 0.004) { m.zt = Math.max(lim.current.lo, Math.min(lim.current.hi, zoomNow() * Math.exp(m.vk * 0.16))); m.ax = c.target.x; m.az = c.target.z; }
    if (m.drag?.on) { if (grab.current(m.drag.px, m.drag.py, G)) { const k = damp(32, dt), x = (m.drag.x - G.x) * k, z = (m.drag.z - G.z) * k; if (Math.hypot(x, z) < d) { slide(x, z); const q = damp(14, dt); m.ix += (x / dt - m.ix) * q; m.iz += (z / dt - m.iz) * q; } } }
    else if (Math.hypot(m.ix, m.iz) > d * 0.004) { const k = Math.exp(-5.5 * dt); m.ix *= k; m.iz *= k; slide(m.ix * dt, m.iz * dt); } else m.ix = m.iz = 0;
    if (rts.goal) { follow.current = null; const x = rts.goal.x - c.target.x, z = rts.goal.z - c.target.z, k = reduced() ? 1 : damp(9, dt); if (Math.hypot(x, z) < 0.05) rts.goal = null; else slide(x * k, z * k); }
    if (m.zt) { const z = zoomNow(), r = Math.log(m.zt / z); if (Math.abs(r) < 0.0015) m.zt = 0; else { if (follow.current) { m.ax = c.target.x; m.az = c.target.z; } zoomAbout(cam.position, c.target, { x: m.ax, z: m.az }, Math.exp(-r * (reduced() ? 1 : damp(11, dt)))); live = true; } }
    if (!follow.current) { const b = backInside(c.target, world); if (Math.abs(b.x) + Math.abs(b.z) > 0.01) { const k = damp(10, dt); slide(b.x * k, b.z * k); } }
    // paseando la cámara: resolución de movimiento; vuelve la nitidez apenas se detiene
    const now = performance.now(); if (live && !follow.current) { lastMove.current = now; } else if (low.current && now - lastMove.current > 140) lowRes(false); else if (low.current) invalidate();
    if (live) { fit(cam.position.distanceTo(c.target)); cam.updateMatrixWorld(); markBusy(1200); invalidate(); }
  });
  // solo desarrollo: acceso a la cámara para las pruebas automáticas (capturas de cerca)
  useEffect(() => { if (!import.meta.env.DEV) return; (window as unknown as { __wt?: unknown }).__wt = { cam, ctl, scene, invalidate, units, composerRef: (window as unknown as { __wtC?: unknown }).__wtC }; }, [cam, scene, invalidate]);
  useEffect(() => {
    const c = ctl.current; if (!c) return;
    if (first.current) {
      first.current = false;
      // entrada (22 dic 2026): al irse la pantalla de carga la cámara se acerca un 12 % en línea recta, sin giros
      if (bootFinished() || reduced()) { place(c, H.target.clone(), H.dir ?? ISO, H.zoom); invalidate(); return; }
      place(c, H.target.clone(), H.dir ?? ISO, H.zoom * 0.88); invalidate(); intro.current = true;
      afterBoot(() => { if (!intro.current) return; intro.current = false; const h = homeRef.current; go(() => h.target.clone(), h.zoom, 1.5, 0, h.dir ?? ISO, undefined, 'power2.out', true); });
      return;
    }
    if (free) { intro.current = false; return; } // en Ajustes la cámara es de quien edita
    if (intro.current) { place(c, H.target.clone(), H.dir ?? ISO, H.zoom * 0.88); invalidate(); return; } // cambió el área libre durante la carga
    // entrar a un almacén / volver a la vista de inicio: un solo vuelo recto y suave (ver toHome y rts.ts)
    toHome();
  }, [H.target.x, H.target.z, H.zoom, H.dir, FOV, free]); // eslint-disable-line
  useEffect(() => {
    const c = ctl.current; if (!c || !cmd.n) return; const here = c.target.clone(); const z = zoomNow();
    if (cmd.kind === 'in') go(() => here, Math.min(H.zoom * 7, z * 1.35), 0.5);
    else if (cmd.kind === 'out') go(() => here, Math.max(H.zoom * 0.35, z / 1.35), 0.5);
    else if (cmd.kind === 'left' || cmd.kind === 'right') go(() => here, z, 0.7, cmd.kind === 'left' ? 0.45 : -0.45);
    else toHome();
  }, [cmd]); // eslint-disable-line
  // manejo de la cámara desde Ajustes (ver stage.ts)
  const api = useRef<RigApi | null>(null); const goal = useRef<{ t: THREE.Vector3; z: number; d: THREE.Vector3; f: number } | null>(null);
  const frameTo = (to: FrameKind | CamView): Frame & { fov?: number } => (typeof to === 'string' ? frames(to, aw, ah, size.width, size.height) : { target: new THREE.Vector3(...to.t), zoom: to.zoom * Math.min(aw / to.aw, ah / to.ah), dir: new THREE.Vector3(...to.dir).normalize(), fov: to.fov });
  const deg = THREE.MathUtils.radToDeg, rad = THREE.MathUtils.degToRad;
  api.current = {
    view: () => { const c = ctl.current!; const d = cam.position.clone().sub(c.target).normalize(); return { t: [c.target.x, c.target.y, c.target.z], dir: [d.x, d.y, d.z], zoom: zoomNow(), aw, ah, fov: FOV }; },
    pose: () => { const c = ctl.current; if (!c) return { az: 0, el: 45, zoom: 1, fov: FOV }; const s = new THREE.Spherical().setFromVector3(cam.position.clone().sub(c.target)); return { az: deg(s.theta), el: 90 - deg(s.phi), zoom: zoomNow(), fov: FOV }; },
    set: q => { const c = ctl.current; if (!c) return; take(); const p0 = api.current!.pose(), n = { ...p0, ...q }; mv.current.zt = 0;
      if (n.fov !== FOV) { setLens(n.fov); cam.fov = FOV; stage.lens = FOV; }
      place(c, c.target.clone(), new THREE.Vector3().setFromSphericalCoords(1, rad(90 - n.el), rad(n.az)), Math.max(lim.current.lo, Math.min(lim.current.hi, n.zoom))); lastMove.current = performance.now(); invalidate(); },
    isAt: to => { const c = ctl.current; if (!c) return true; const f = frameTo(to), g = tw.current && goal.current, t = g ? g.t : c.target, z = g ? g.z : zoomNow(), d = g ? g.d : cam.position.clone().sub(c.target).normalize();
      return t.distanceTo(f.target) * f.zoom < 6 && Math.abs(Math.log(z / f.zoom)) < 0.012 && d.angleTo(f.dir ?? ISO) < 0.006 && Math.abs((g ? g.f : FOV) - (f.fov ?? FOV)) < 0.4; },
    fly: (to, dur = 1.1) => { intro.current = false; // si el mapa todavía estaba por entrar, esto lo reemplaza
      const f = frameTo(to);
      const T = f.target.clone(); goal.current = { t: T, z: f.zoom, d: (f.dir ?? ISO).clone(), f: f.fov ?? FOV }; go(() => T, f.zoom, dur, 0, f.dir ?? ISO, undefined, 'power2.inOut', false, f.fov ?? FOV); },
    replay: () => { const c = ctl.current; if (!c) return; const h = homeRef.current; take(); place(c, h.target.clone(), h.dir ?? ISO, h.zoom * 0.8); invalidate(); go(() => homeRef.current.target.clone(), h.zoom, 1.7, 0, h.dir ?? ISO, undefined, 'power2.out'); },
    step: k => { const c = ctl.current; if (!c) return; const T = c.target.clone(); go(() => T, Math.max(lim.current.lo, Math.min(lim.current.hi, zoomNow() * k)), 0.45); },
  };
  useEffect(() => { stage.rig = { view: () => api.current!.view(), pose: () => api.current!.pose(), set: q => api.current!.set(q), isAt: t => api.current!.isAt(t), fly: (t, d) => api.current!.fly(t, d), replay: () => api.current!.replay(), step: k => api.current!.step(k) }; stage.cam = cam; stage.el = gl.domElement; return () => { stage.rig = null; stage.cam = null; stage.el = null; }; }, [cam, gl]);
  stage.limits = lim.current; stage.free = wide ? { x: left, y: top, w: aw, h: ah } : { x: 0, y: top, w: aw, h: ah };
  useEffect(() => {
    if (routeFrame) { const f = routeFrame(aw, ah); pend.current = false; go(() => f.target, f.zoom, 1.5); return; }
    follow.current = null; pend.current = !!selected && !selected.startsWith('site:') && !selected.startsWith('fab:'); if (pend.current) invalidate();
  }, [selected, !!routeFrame]); // eslint-disable-line
  // el área libre (sin paneles) es la que se encuadra: se corre el centro óptico
  useEffect(() => { const ox = wide ? (panel - left) / 2 : 0, oy = wide ? (bottom - top) / 2 : (sheet - top) / 2; cam.setViewOffset(size.width, size.height, ox, oy, size.width, size.height); cam.updateProjectionMatrix(); invalidate(); return () => { cam.clearViewOffset(); }; }, [cam, size.width, size.height, panel, left, bottom, top, sheet, wide, invalidate]);
  // sin deriva en reposo ni arco en los vuelos (pedido del usuario, 10 dic 2026: "que no se mueva la cámara, marea")
  useFrame(() => {
    if (pend.current) { const o = selObj(); if (o) { pend.current = false; const kind = selected?.split(':')[0]; const f = kind === 'loc' || kind === 'pend' ? 2.4 : kind === 'fork' ? 2.3 : kind === 'truck' ? 1.8 : kind === 'dock' ? 1.5 : 1.25; const moving = kind === 'truck' || kind === 'fork';
        go(() => o.getWorldPosition(new THREE.Vector3()).setY(0), Math.max(zoomNow(), H.zoom * f), 1.5, 0, moving ? closeFor(H.dir ?? ISO) : undefined, moving ? () => { follow.current = o.getWorldPosition(new THREE.Vector3()).setY(0); } : undefined); } else invalidate(); }
    const fl = follow.current; const c = ctl.current;
    if (fl && c && !tw.current) {
      const o = selObj(); let vis = !!o; o?.traverseAncestors(a => { if (!a.visible) vis = false; });
      if (!o || !vis) { follow.current = null; return; } // salió del depósito: deja de seguir
      const p = o.getWorldPosition(new THREE.Vector3()).setY(0); const d = p.clone().sub(fl);
      // se va del predio por la calle: la cámara vuelve, suave, a la vista del depósito (no lo acompaña hasta el fin del mapa)
      const away = p.distanceTo(H.target), was = fl.distanceTo(H.target);
      if (!roam && away > 48 && away > was + 1e-3) { follow.current = null; const T = H.target.clone(); go(() => T, H.zoom, 1.8, 0, H.dir ?? ISO, undefined, 'power3.inOut'); return; }
      if (d.lengthSq() > 1e-6 && d.lengthSq() < 400) { c.target.add(d); cam.position.add(d); cam.updateMatrixWorld(); }
      fl.copy(p);
    }
  });
  return <OrbitControls ref={ctl as never} onStart={() => { const cut = !!tw.current; tw.current?.kill(); tw.current = null; limits(); if (cut) flightAt('llego'); flyUntil = 0; follow.current = null; lastMove.current = performance.now(); markBusy(3000); }} onEnd={() => markBusy(2000)} onChange={() => { const c = ctl.current; if (low.current) lastMove.current = performance.now(); if (c && !tw.current) fit(cam.position.distanceTo(c.target)); }}
    makeDefault enableDamping dampingFactor={0.06} rotateSpeed={0.82} zoomSpeed={0.8} panSpeed={1} minPolarAngle={free ? 0.02 : 0.4} maxPolarAngle={free ? 1.3 : 1.12} minDistance={size.height / (2 * TAN * lim.current.hi * 1.03)} maxDistance={size.height / (2 * TAN * lim.current.lo * 0.78)} screenSpacePanning={false} mouseButtons={RTS_BUTTONS} touches={RTS_TOUCH} />;
}

/** Al volver a la sección del mapa: un cuadro nuevo enseguida (en modo "demand" no se dibuja solo). */
/** Precalentamiento (10 dic 2026): la primera vez que se entraba a un depósito la escena se trababa ~1-2 s compilando
 *  shaders y subiendo geometría a la GPU (la segunda vez, no). En un momento libre después de cargar se dibuja una vez
 *  todo lo oculto marcado con userData.prewarm en un destino de 1×1 píxel (no se ve) y se vuelve a ocultar. */
/** Al iniciar (con la pantalla de carga encima) el precompilado corre enseguida, no a los 2,5 s: así entrar después a un
 *  depósito no traba y la pantalla de carga se va recién con todo compilado (BootSignal). */
let prewarmed = false;
function Prewarm() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    const booting = !bootFinished();
    let done = false; const run = () => {
      if (done) return; done = true;
      const hidden: THREE.Object3D[] = []; scene.traverse(o => { if (o.userData.prewarm && !o.visible) hidden.push(o); });
      if (!hidden.length) { prewarmed = true; return; }
      const rt = new THREE.WebGLRenderTarget(1, 1); const prev = gl.getRenderTarget();
      hidden.forEach(o => { o.visible = true; });
      // compile: todos los materiales sin importar el encuadre; el dibujo con el mapa de sombras sube geometría y compila las variantes de sombra
      try { gl.compile(scene, camera); gl.shadowMap.needsUpdate = true; gl.setRenderTarget(rt); gl.render(scene, camera); } finally { hidden.forEach(o => { o.visible = false; }); gl.setRenderTarget(prev); rt.dispose(); prewarmed = true; }
    };
    const idle = (cb: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(cb, { timeout: 4000 }) : setTimeout(cb, 0));
    if (booting) bootStep(72, 'Preparando materiales');
    const t = setTimeout(booting ? run : () => idle(run), booting ? 400 : 2500); return () => { done = true; clearTimeout(t); };
  }, [gl, scene, camera]);
  return null;
}

/** Fin de la pantalla de carga: materiales precompilados y 12 cuadros seguidos fluidos (< 34 ms). Si la escena no anima
 *  (simulación en pausa), a los 1,5 s del precompilado. */
function BootSignal() {
  const st = useRef({ good: 0, last: 0, since: 0 });
  useFrame(() => {
    if (bootFinished()) return; const s = st.current; const now = performance.now();
    if (!prewarmed) { s.last = now; return; }
    if (!s.since) { s.since = now; bootStep(88, 'Últimos detalles'); }
    s.good = s.last && now - s.last < 34 ? s.good + 1 : 0; s.last = now;
    if (s.good >= 12) bootDone();
  });
  useEffect(() => { const t = setInterval(() => { const s = st.current; if (prewarmed && !s.since) s.since = performance.now(); if (prewarmed && !bootFinished() && performance.now() - s.since > 1500) bootDone(); }, 250); return () => clearInterval(t); }, []);
  return null;
}
/** El posproceso no se redimensiona solo al cambiar la resolución (solo con el tamaño): sin esto, bajar la resolución en
 *  los vuelos no aliviaba nada porque la escena se seguía dibujando a tamaño completo. */
/** Posproceso en UN solo pase (12 dic 2026, pedido "60 FPS estables"): el EffectComposer de react-postprocessing pone el
 *  SMAA (efecto de convolución) en un pase propio y el color (tono, saturación, contraste) en otro: dos pasadas de pantalla
 *  completa sobre un búfer de 16 bits. postprocessing admite juntar un efecto de convolución con los de color en el mismo
 *  pase, así que se arma a mano. Se usa en bajo y medio (sin AO ni tilt-shift); alto sigue con la lista de efectos. */
function OnePass({ preset }: { preset: SMAAPreset }) {
  const camera = useThree(s => s.camera);
  const pass = useMemo(() => new EffectPass(camera, new RegionSMAA(preset), new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), new GradeEffect()), [camera, preset]);
  useEffect(() => () => pass.dispose(), [pass]);
  return <primitive object={pass} />;
}

/** Resplandor de faros, LED y ventanas: solo de noche (de día el sol sobre lo blanco pasaba el umbral y todo brillaba). */
function NightBloom() { const fx = useRef<{ intensity: number }>(null); useFrame(() => { if (fx.current) fx.current.intensity = 0.7 * nightK.v; }); return <Bloom ref={fx as never} mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0} radius={0.7} />; }
/** El mismo color final en la lista de efectos de calidad alta. */
function GradeFx() { const fx = useMemo(() => new GradeEffect(), []); useEffect(() => () => fx.dispose(), [fx]); return <primitive object={fx} />; }

function ComposerFit({ target, dpr }: { target: React.MutableRefObject<{ setSize: (w: number, h: number) => void } | null>; dpr: number }) {
  const size = useThree(s => s.size); const inv = useThree(s => s.invalidate);
  const done = useRef<unknown>(null);
  useFrame(() => {
    if (!target.current || done.current === target.current) return; done.current = target.current; // una vez por compositor
    if (import.meta.env.DEV) (window as unknown as { __wtC?: unknown }).__wtC = target.current;
  });
  useEffect(() => { target.current?.setSize(size.width, size.height); inv(); }, [dpr, size, target, inv]);
  return null;
}
/** Avisa a lo que se dibuja encima del mapa cuando la cámara se movió, en el mismo cuadro. En Ajustes la escena no recibe el
 *  mouse (lo que se toca lo resuelve el editor). */
function StageLink({ on }: { on: boolean }) {
  const cam = useThree(s => s.camera), setEvents = useThree(s => s.setEvents); const last = useRef({ a: new THREE.Matrix4(), b: new THREE.Matrix4() });
  useEffect(() => { setEvents({ enabled: on }); if (!on) cursor(false); }, [on, setEvents]);
  useFrame(() => { cam.updateMatrixWorld(); const l = last.current; if (l.a.equals(cam.matrixWorld) && l.b.equals(cam.projectionMatrix)) return; l.a.copy(cam.matrixWorld); l.b.copy(cam.projectionMatrix); stageMoved(); });
  return null;
}
function Wake({ on }: { on: boolean }) { const { invalidate } = useThree(); useEffect(() => { if (on) invalidate(); }, [on, invalidate]); return null; }

/** ¿La luz está cambiando? (paso entre día, atardecer y noche) */
const lastSky = { v: -1, g: -1 }; const skyMoving = () => { const m = nightK.v !== lastSky.v || skyNow.g !== lastSky.g; lastSky.v = nightK.v; lastSky.g = skyNow.g; return m; };
/** Transición al entrar o salir de un depósito (11 dic 2026, pedido del usuario: "zoom pro y fluido"): el cambio de nivel de
 *  detalle (piezas de cerca, camiones de cada predio) rearma geometría y trababa 100-250 ms justo al arrancar el vuelo. Ahora
 *  la cámara vuela sola y el detalle cambia después, cuando la tabla del almacén ya está abierta encima. Al salir el
 *  detalle se quita enseguida (con la tabla todavía tapando; la página la cierra un instante después): volar con el depósito
 *  completo a la vista general bajaba a ~25 FPS. */
const LOD_IN = 2400;
/** memo: la escena no se vuelve a dibujar por cambios de la página que no le tocan (tabla, paneles, medidas) */
export const WarehouseScene = memo(WarehouseSceneImpl);
function WarehouseSceneImpl(p: SceneProps) {
  const plan = useMemo(() => planOf(p.ds), [p.ds]);
  const geo = useMemo(() => siteGeo(p.ds, plan), [p.ds, plan]);
  const forkMap = useMemo(() => opForklifts(p.ds), [p.ds]);
  const keepOut = useMemo(() => {
    const arms: SiteBox[] = plan.cross.flatMap(c => [{ x0: c.x - 8, x1: c.x + 8, z0: ROAD_Z - c.up, z1: ROAD_Z + c.down }]);
    const props: SiteBox[] = (plan.props ?? []).map(propBox);
    return Object.fromEntries(p.ds.warehouses.map(W => [W.id, [...arms, ...props, ...p.ds.warehouses.filter(o => o.id !== W.id).flatMap(o => siteBoxes(o, geo[o.id]))]]));
  }, [p.ds.warehouses, plan, geo]);
  // solo lo que usan los predios: así un cambio de alcance, cámara o paneles no los vuelve a dibujar
  const inFab = p.selected?.startsWith('fab:') ? (plan.props ?? []).find(q => 'fab:' + q.id === p.selected) : undefined; // Fábrica elegida: vista propia, como un depósito
  /** la vista de Fábrica fijada en Ajustes es una sola: vale para la primera del plano */ const fab0 = plan.props?.find(q => q.kind === 'fabrica'); const fab = p.studio ? (p.studio.fab ? fab0 : undefined) : inFab;
  const psSel = inFab ? null : p.selected; const ps = useMemo(() => ({ ...p, selected: psSel, keepOut }), [p.ds, p.highlight, p.intel, p.interior, p.onSelect, psSel, p.status, p.visible, keepOut]); // eslint-disable-line react-hooks/exhaustive-deps
  const playing = useSimPlaying(); const animated = (p.ds.mode === 'demo' || !!p.ds.visits) && playing;
  const forced = useMemo(forcedTier, []); const [tier, setTier] = useState(() => forced ?? Math.min(1, Number(localStorage.getItem(MAX_KEY) ?? 0))); const T = TIERS[tier];
  const single = p.scope !== 'ALL' ? p.ds.warehouses.find(x => x.id === p.scope) : undefined;
  /** alcance del nivel de detalle: sigue al de la cámara con retraso (ver LOD_IN) */ const [lod, setLod] = useState(p.scope);
  useEffect(() => { if (lod === p.scope) return; markBusy(LOD_IN + 2000); const t = setTimeout(() => setLod(p.scope), reduced() || p.scope === 'ALL' ? 0 : LOD_IN); return () => clearTimeout(t); }, [p.scope]); // eslint-disable-line react-hooks/exhaustive-deps
  /** vuelo largo de cámara en curso: se dibuja a menor resolución (ver CameraRig) */ const [flyLow, setFlyLow] = useState(false);
  const [scr, setScr] = useState(() => ({ w: window.innerWidth, h: window.innerHeight, d: window.devicePixelRatio })); // cambia con el zoom del navegador
  useEffect(() => { const f = () => setScr(s => { const n = { w: window.innerWidth, h: window.innerHeight, d: window.devicePixelRatio }; return n.w === s.w && n.h === s.h && n.d === s.d ? s : n; }); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const composerRef = useRef<{ setSize: (w: number, h: number) => void } | null>(null);
  /** al salir a la vista general el detalle se quita en el mismo cuadro (no espera al efecto) */ const lodNow = p.scope === 'ALL' ? 'ALL' : lod;
  // carteles de los almacenes: al volver a la vista general aparecen cuando la cámara aterriza (recolocar sus HTML en cada
  // cuadro del vuelo costaba ~30 ms por cuadro en una GT 710); al entrar se ocultan enseguida
  const inside = !!single || !!fab; const [pinsOn, setPinsOn] = useState(!inside);
  useEffect(() => { if (inside) { setPinsOn(false); setLanded(false); return; } if (pinsOn) return; return onFlight('llego', () => { setPinsOn(true); setLanded(true); }, reduced() ? 0 : 2600); }, [inside]); // eslint-disable-line react-hooks/exhaustive-deps
  const sky = useSky(); const sunRef = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => { setMetalScale(T.env ? 1 : 0.4); setCheap(T.name === 'bajo'); }, [T.env, T.name]);

  // vista guardada por el usuario con el botón de la cámara (una por alcance: general o cada depósito)
  const camKey = fab ? (fab === fab0 ? 'FAB' : 'otra') : p.scope; const start = useStartView(camKey); const studio = p.studio; const saved = studio ? studio.views[camKey] : start; const view = useHomeView();
  if (!studio?.free) stage.lens = null; const pinsShown = useStagePins();
  setLens(studio?.free ? stage.lens ?? FOV : ((fab || !p.interior) && saved?.fov) || LENS[studio && !single ? 'patio' : view]);
  const savedDir = useMemo(() => saved && new THREE.Vector3(...saved.dir).normalize(), [saved]);
  const fitCache = useMemo(() => new Map<string, Frame>(), [geo, plan, p.ds.warehouses]); // eslint-disable-line react-hooks/exhaustive-deps
  /** patio de Central en primer plano: la fila de muelles en diagonal arriba y los camiones entrando por abajo */
  const yardFrame = (w: number, h: number): Frame => { const Wh = p.ds.warehouses[0], g = geo[Wh.id], b = Wh.layout.building; if (p.interior) { const q = toWorld(g, { x: 0, z: 2, h: 0 }); return { target: new THREE.Vector3(q.x, 0, q.z), zoom: Math.max(3, Math.min(w, h * 1.7) / (b.w * 1.12)), dir: isoFor(g.rot, RACK_DIR) }; }
    const t = toWorld(g, { x: b.w * 0.03, z: b.d / 2 + 9, h: 0 });
    return { target: new THREE.Vector3(t.x, 0, t.z), zoom: Math.max(4, Math.min(w, h * 1.6) / (b.w * 0.95)), dir: isoFor(g.rot, YARD_DIR) }; };
  /** la Fábrica de frente, con sus muelles a la vista (pedido del usuario, 24 dic 2026): la cámara gira hacia el lado al que mira
   *  el frente. De las dos diagonales posibles se elige la que está más cerca de la vista general: el giro es el menor posible. */
  const fabFrame = (q: PlanProp, w: number, h: number): Frame => { const base = TOY_ON ? ISO_TOY : ISO, f = propFront(q, plan), b = propBox(q), r = Math.hypot(base.x, base.z), A = 0.7;
    const [sx, sz] = [A, -A].map(a => [f.x * Math.cos(a) + f.z * Math.sin(a), f.z * Math.cos(a) - f.x * Math.sin(a)]).sort((p, q) => q[0] * base.x + q[1] * base.z - p[0] * base.x - p[1] * base.z)[0];
    const wide = (b.x1 - b.x0) * Math.abs(sz) + (b.z1 - b.z0) * Math.abs(sx);
    return { target: new THREE.Vector3(q.x + f.x * q.d * 0.3, 0, q.z + f.z * q.d * 0.3), zoom: Math.max(2, Math.min(w, h * 1.45) / (wide * 0.9)), dir: new THREE.Vector3(sx * r, base.y, sz * r).normalize() }; };
  const home = (w: number, h: number, W?: number, H?: number): Frame => {
    if (saved && savedDir && (fab || !p.interior)) return { target: new THREE.Vector3(...saved.t), zoom: saved.zoom * Math.min(w / saved.aw, h / saved.ah), dir: savedDir };
    if (fab) return fabFrame(fab, w, h);
    return factory(studio && !single ? 'patio' : view, w, h, W, H);
  };
  /** vistas de fábrica */
  const factory = (view: HomeView | 'arriba', w: number, h: number, W?: number, H?: number): Frame => {
    if (!single && (view === 'patio' || p.interior)) return yardFrame(w, h);
    if (!single || view === 'arriba') {
      // todo lo construido (terrenos de los depósitos y elementos del predio, a nivel del piso y a la altura de techos y
      // carteles) encuadrado exacto con la perspectiva real de la cámara estándar
      const iso = view === 'iso'; const key = [view, w, h, W, H, p.panelLeft ? 1 : 0, FOV].join('x'); const hit = fitCache.get(key); if (hit) return hit;
      const bs = [...p.ds.warehouses.flatMap(Wh => siteBoxes(Wh, geo[Wh.id])), ...(plan.props ?? []).map(propBox)];
      const pts = bs.flatMap(b => [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]]).flatMap(([x, z]) => [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 12, z)]);
      const xs = bs.flatMap(b => [b.x0, b.x1]); for (const x of [Math.min(...xs), Math.max(...xs)]) pts.push(new THREE.Vector3(x, 0, ROAD_Z + 9)); // la avenida, a la vista
      for (const Wh of p.ds.warehouses) pts.push(new THREE.Vector3(geo[Wh.id].x, Wh.layout.building.h + 16, geo[Wh.id].z)); // carteles
      const fr = fitFrame(pts, iso ? RTS_DIR : view === 'arriba' ? TOP_DIR : HOME_DIR, w, h, W ?? w, H ?? h); if (view === 'frontal') shiftFrame(fr, w, h, p.panelLeft ? 1 : 0); fitCache.set(key, fr); return fr;
    }
    const g = geo[single.id]; const b = single.layout.building;
    // el depósito protagonista: fachada, muelles y patio ocupan la pantalla (la cámara lo mira desde su calle)
    // estilo juguete: más cerca y más bajo, centrado en el frente de muelles (los muelles y el patio en primer plano)
    const t = toWorld(g, { x: 0, z: b.d * (TOY_ON ? 0.45 : 0.3) + 4, h: 0 });
    return { target: new THREE.Vector3(t.x, 0, t.z), zoom: Math.max(2, Math.min(w, h * 1.45) / (b.w * (TOY_ON ? 0.7 : 0.84) + 6)), dir: isoFor(g.rot, TOY_ON ? ISO_TOY : ISO) };
  };
  const frames = (k: FrameKind, w: number, h: number, W: number, H: number): Frame & { fov?: number } => {
    if (k === 'inicio') return { ...home(w, h, W, H), fov: saved?.fov ?? LENS.patio };
    const v = k === 'todo' ? 'iso' : k; const fov = LENS[v === 'arriba' ? 'iso' : v]; const f0 = lensNow(); setLens(fov); try { return { ...factory(v, w, h, W, H), fov }; } finally { setLens(f0); }
  };
  // traslado: camión en ruta o traslado seleccionado → encuadre origen–destino con el recorrido
  const route = useMemo<RouteT | null>(() => {
    const s = p.selected; if (!s) return null; const [kind, id] = s.split(':');
    const tr = kind === 'trf' ? p.ds.transfers.find(t => t.id === id) : kind === 'truck' ? p.ds.transfers.find(t => t.truckId === id && TRANSIT.includes(t.status)) : undefined;
    if (!tr || !TRANSIT.includes(tr.status)) return null;
    const Wo = p.ds.warehouses.find(w => w.id === tr.origin), Wd = p.ds.warehouses.find(w => w.id === tr.dest); if (!Wo || !Wd) return null;
    const R = transitRoute(Wo, geo[Wo.id], Wd, geo[Wd.id], plan); const c = R.path.c, len = R.path.len;
    const at = (sv: number) => c.getPointAt(Math.min(1, Math.max(0, sv / len)));
    const n = Math.max(2, Math.floor((R.sEnd - R.sRoad) / 2.2)); const tg = new THREE.Vector3();
    const dashes = Array.from({ length: n }, (_, i) => { const sv = R.sRoad + ((R.sEnd - R.sRoad) * (i + 0.5)) / n; const q = at(sv); c.getTangentAt(Math.min(1, sv / len), tg); return { x: q.x, z: q.z, a: Math.atan2(-tg.z, tg.x) }; });
    const pts = Array.from({ length: 41 }, (_, i) => at((len * i) / 40));
    const box = { x0: Math.min(...pts.map(q => q.x)), x1: Math.max(...pts.map(q => q.x)), z0: Math.min(...pts.map(q => q.z)), z1: Math.max(...pts.map(q => q.z)) };
    return { dashes, a: at(R.sRoad), b: at(R.sEnd), origin: Wo.name, dest: Wd.name, box };
  }, [p.selected, p.ds, geo, plan]);
  const routeFrame = route ? (w: number, h: number): Frame => { const b = route.box; return { target: new THREE.Vector3((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2 - 10), zoom: Math.min(w, h * 1.5) / (b.x1 - b.x0 + (b.z1 - b.z0) * 0.9 + 70) }; } : null; // vista isométrica: x y z suman en pantalla

  /** todo lo construido más las calles, con margen: ahí trabaja el suavizado y por ahí se puede pasear la cámara */
  const world = useMemo(() => worldBox(p.ds, plan, geo), [p.ds, plan, geo]);
  // sombras: solo el área que se está mirando
  const sh = useMemo(() => {
    if (single) { const g = geo[single.id]; const b = single.layout.building; const c = toWorld(g, { x: 4, z: b.d * 0.25, h: 0 }); return { cx: c.x, cz: c.z, half: Math.max(b.w, b.d + yardD(single)) / 2 + 22 }; }
    const xs = p.ds.warehouses.map(W => geo[W.id].x); const zs = p.ds.warehouses.map(W => geo[W.id].z);
    return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cz: (Math.min(...zs) + Math.max(...zs)) / 2 + 10, half: (Math.max(...xs) - Math.min(...xs)) / 2 + 70 };
  }, [single, geo, p.ds.warehouses]);
  // volúmenes que dan sombra en calidad baja: depósitos (sin techo si se mira el interior), tanque, showroom y elementos del plano
  if (p.interior) REG.set('__abierto', OPEN_ROOF); else REG.delete('__abierto'); // con el techo abierto los montacargas de adentro están a la vista (ver rigForklift)
  const casters = useMemo<Caster[]>(() => [...p.ds.warehouses.flatMap(W => siteCasters(W, geo[W.id], p.interior)), ...propShadows(plan).map(b => ({ foot: footOf(b), h: b.h }))], [p.ds.warehouses, geo, plan, p.interior]);
  const dbg = useMemo(() => (import.meta.env.DEV ? new URLSearchParams(location.search) : new URLSearchParams()), []);
  const dprNow = (dbg.has('dpr') ? Number(dbg.get('dpr')) : T.dpr > 1 ? T.dpr : sharpDpr(scr.w, scr.h, scr.d)) * (flyLow ? moveDpr(scr.w, scr.h) : 1);
  const effects = [T.ao && !dbg.has('noao') && <N8AO key="ao" aoRadius={3} distanceFalloff={1.2} intensity={2.2} color="#16213A" halfRes quality="performance" />, T.smaa && !dbg.has('nosmaa') && <SMAA key="aa" preset={T.name === 'alto' ? SMAAPreset.ULTRA : SMAAPreset.HIGH} />, T.fxaa && !dbg.has('noaa') && <FXAA key="fx" />, T.tilt && !dbg.has('notilt') && <TiltShift2 key="ts" ref={tiltFx as never} blur={TILT_BLUR} taper={0.6} start={[0, 0.55]} end={[1, 0.55]} samples={6} />, /* resplandor de faros, LED y faroles (solo lo que emite pasa el umbral) */ <NightBloom key="bl" />,<ToneMapping key="tm" mode={ToneMappingMode.NEUTRAL} />, <GradeFx key="gr" />].filter(Boolean) as JSX.Element[];

  return (
    <><Canvas shadows={dbg.has('nosh') ? false : 'percentage'} frameloop={p.active === false ? 'never' : animated ? 'always' : 'demand'} dpr={dprNow} camera={{ fov: FOV, near: 1, far: 4000, position: [300, 240, 310] }}
      gl={{ antialias: false, alpha: false, depth: dbg.has('nopost'), stencil: false, powerPreference: 'high-performance' }} onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; bootStep(64, 'Armando el mapa 3D'); }}>
      <Wake on={p.active !== false} />
      <Prewarm />
      <BootSignal />
      {forced === null && animated && p.active !== false && <QualityGovernor tier={tier} setTier={setTier} />}
      {/* estudio (9 dic 2026): fondo y niebla del mismo celeste suave que el borde del piso; de noche, azul noche (DayNight) */}
      <fog attach="fog" args={[STUDIO_EDGE, 400, 1400]} />
      {T.env && !dbg.has('noenv') && <Env />}
      {/* luz envolvente de estudio (cielo + rebote del piso + relleno), mezclada entre día y noche */}
      <DayNight sky={sky} hemiDay={TOY_ON ? (T.env ? 0.7 : 1.05) : T.env ? 0.45 : 0.65} front={!T.env} sun={sunRef} />
      <Sun cx={sh.cx} cz={sh.cz} half={sh.half} mapSize={dbg.has('smap') ? Number(dbg.get('smap')) : T.shadow} light={sunRef} radius={T.pcss ? 1 : Number(dbg.get('srad') ?? 3)} every={animated ? Number(dbg.get('severy') ?? T.shEvery ?? 1) : 1} />
      {/* sombras suaves reales (PCSS): nítidas donde el objeto toca el piso y más difusas cuanto más lejos cae la sombra */}
      {T.shadow > 0 && T.pcss && !dbg.has('nopcss') && <SoftShadows size={T.name === 'alto' ? 32 : 25} focus={0.45} samples={T.name === 'alto' ? 18 : 12} />}
      {T.shadow > 0 && <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[sh.cx, -0.02, sh.cz]} geometry={UNIT_PLANE} scale={[FLOOR_SIZE, FLOOR_SIZE, 1]} material={floorMat} />}
      {T.shadow === 0 && casters.length > 0 && <BakedShadows casters={casters} />}
      {p.ds.warehouses.map(W => <Site key={W.id} p={ps} W={W} detail={lodNow === W.id} actors={lodNow === 'ALL' || lodNow === W.id} g={geo[W.id]} forkMap={forkMap} />)}
      <StreetsM plan={plan} geo={geo} />
      <StreetLampsM plan={plan} geo={geo} warehouses={p.ds.warehouses} />
      <Props plan={plan} pins={!single && pinsOn && pinsShown} mode={p.ds.visits ? 'real' : p.ds.mode} ds={p.ds} onSelect={p.onSelect} selected={p.selected} />
      <TransitTrucksM ds={p.ds} sel={p.selected} onSelect={p.onSelect} />
      {route && <Route r={route} />}
      <CameraRig free={!!studio?.free} frames={frames} onLowRes={setFlyLow} cmd={p.cmd} home={home} panel={p.panelRight} left={p.panelLeft} bottom={p.panelBottom} top={p.panelTop} sheet={p.panelSheet} selected={p.selected} routeFrame={routeFrame} world={world} roam={!single} onEsc={() => p.onSelect(null)} />
      <StageLink on={!studio?.free} />
      <Units ds={p.ds} />
      <MiniMapPainter pad={[p.panelLeft ?? 0, p.panelRight ?? 0]} />
      {T.post && !dbg.has('nopost') && <ComposerFit target={composerRef} dpr={dprNow} />}
      {T.post && !dbg.has('nopost') && <EffectComposer ref={composerRef as never} multisampling={dbg.has('msaa') ? Number(dbg.get('msaa')) : T.msaa} enableNormalPass={false}>{T.smaa && !T.ao && !T.tilt && !T.fxaa && !dbg.has('nosmaa') ? [T.shadow === 0 && !dbg.has('nostill') && <StillPass key="st" />, <OnePass key="op" preset={SMAAPreset.HIGH} />, (!dbg.has('nomb') && !reduced() && <MotionBlurPass key="mb" when={flying} strength={dbg.has('mb') ? Number(dbg.get('mb')) : undefined} />)].filter(Boolean) as JSX.Element[] : effects}</EffectComposer>}
      <AARegion {...world} changing={skyMoving} />
      <WheelPool />
      {(import.meta.env.DEV || DEBUG_HUD) && <PerfProbe tier={T.name} />}
    </Canvas>{DEBUG_HUD && <DebugHud />}</>
  );
}
