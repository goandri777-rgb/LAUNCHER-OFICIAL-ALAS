/* Recepción en la Central (pedido del usuario, 9 dic 2026). Ciclo ILUSTRATIVO, solo en modo DEMO:
 *  1. entra un camión con carpa (lona lateral) por el portón, maniobra como en un muelle y queda estacionado de culata
 *     junto a la playa de recepción, en el sector del patio que los camiones de los muelles no usan;
 *  2. corre la lona hacia la cabina y el montacargas le saca los pallets de costado, uno por uno, a la playa;
 *  3. cierra la lona y se va (con turno: no se cruza con ningún camión de la simulación);
 *  4. el montacargas lleva cada pallet de la playa al muelle de al lado de la puerta de emergencia (el último, que los
 *     camiones de la simulación no usan): levanta la horquilla a la altura del andén, lo apoya en el nivelador y el pallet
 *     entra al galpón (pedido del usuario, 9 dic 2026: la rampa ahora es de la salida de emergencia).
 * Todo con el reloj de la simulación: movimientos deterministas (maneuver.ts) y despacho (dispatch.ts). */
import * as THREE from 'three';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Dataset, Warehouse } from '../domain/types';
import { Batch } from './batch';
import { Box, ChassisKit, ForkliftModel, HeadLights, LiveWheel, PAL, PalletModel, Plane, Round, rigForklift, rigTruck, setHeadOn, TruckCab } from './models';
import { plan as maneuver, type Frame, type Plan, type Step } from './maneuver';
import { dispatcher, keepAhead, simTrucks, type Slot } from './dispatch';
import { REST, depotFade, isRest, restBlending, restW, simNow } from './sim';
import { unlive, liftAt, lifts, live } from './traffic';
import { TOY, join, dockRoute, poseOn, runAt, siteGeo, toWorld, type Pose, type SiteGeo } from './yard';
import { dockX, floorLift } from './layout';

const N = 4; // pallets por camión
const bedAt = (i: number) => 2.6 + 2.85 * i; // lugar del pallet i en la caja (desde la puerta trasera)
const BED_X = 1.2; // corrido hacia el costado por el que descarga: así el mástil no se mete en la caja
const BED_Y = 1.3 * TOY; // piso de la caja (mundo)
const REACH = 1.75 * TOY; // del centro del autoelevador al centro del pallet en la horquilla
const CURTAIN_T = 3; // segundos para correr la lona
const SLIDE = 2.6; // el pallet apoyado en el nivelador entra al galpón (lo arrastra un transpaleta de adentro)
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const sstep = (v: number) => { const u = clamp01(v); return u * u * (3 - 2 * u); };

/** ¿Se puede armar el ciclo en este depósito? Hace falta la rampa (piso a nivel de andén) y el sector libre del patio
 *  del lado del portón: con el portón a la izquierda los muelles con camiones quedan a la derecha. */
export const receptionFits = (W: Warehouse, g: SiteGeo) => floorLift(W.layout) > 0 && g.gs < 0;

export function receptionPlan(W: Warehouse, g: SiteGeo, ds: Dataset) {
  const b = W.layout.building; const L = floorLift(W.layout);
  const TX = -13.5; // camión estacionado (x local): frente al muelle 5 (sin uso), con aire respecto de los camiones del 4
  const R = dockRoute(W, 0, g, TX);
  const rArr = join(R.rInRoll, R.rEnterRoll); // pasa el portón sin frenar
  const tA = rArr.T, tB = R.rBack.T;
  // camión: llegada (calle + patio + marcha atrás), estacionado y salida — poses de la COLA (coordenadas del predio)
  const fadeOf = (s: number) => clamp01(s / R.fade);
  const arrive: Plan = { T: tA + tB, when: () => 0, at: t => {
    const f = t < tA ? { ...poseOn(R.arrive, runAt(rArr, t).s), fade: fadeOf(runAt(rArr, t).s) } : { ...poseOn(R.back, runAt(R.rBack, t - tA).s, true), fade: 1 };
    return { ...f, fork: 0, rev: t >= tA, moving: true } as Frame; } };
  const depart: Plan = { T: R.rOut.T, when: () => 0, at: t => { const s = runAt(R.rOut, t).s; return { ...poseOn(R.depart, s), fade: clamp01((R.depart.len - s) / R.fade), fork: 0, rev: false, moving: true } as Frame; } };
  const park = poseOn(R.back, R.back.len, true);
  const fwd = { x: Math.sin(park.h), z: Math.cos(park.h) };
  const slotZ = Array.from({ length: N }, (_, i) => park.z + fwd.z * bedAt(i));
  // montacargas: pasillo al lado del camión, playa en columna a la misma altura que los pallets de la caja
  const CX = TX - REACH - 5.6, XP = -30.6;
  // muelle de guardado: el más cercano a la puerta de emergencia (el de más a la izquierda)
  const dock = Array.from({ length: W.layout.docks }, (_, i) => i).reduce((a, i) => (g.gs * dockX(W.layout, i) < g.gs * dockX(W.layout, a) ? i : a), 0);
  const RX = g.gs * dockX(W.layout, dock), DOCK_Y = L + 0.24; // piso del andén (nivelador a ras del piso del galpón)
  const PZ = b.d / 2 + 1.75, DZ = PZ + REACH, ZA = DZ + 2; // pallet sobre el nivelador; montacargas frente al muelle
  // maniobras de verdad (23 dic 2026): retrocede hasta despejar la caja, dobla marcha atrás y sale adelante en curva, con
  // la horquilla subiendo o bajando mientras anda. Antes: 67 paradas y giros en el lugar en cada camión.
  const H = Math.PI / 2, RT = 2, TK = TX - BED_X - REACH, PL = XP + REACH, ZLOW = b.d / 2 + 7.9; const st: Step[] = [];
  const home: Pose = { x: CX, z: slotZ[N - 1] + RT, h: Math.PI }; const mark = (ev: string) => st.push({ k: 'mark', ev });
  const lz = (i: number) => Math.max(slotZ[i] + RT, ZLOW); // altura del pasillo desde la que entra a la fila i
  const P2 = (x: number, z: number, h: number): Pose => ({ x, z, h });
  /** del pasillo (cruzado, mirando al depósito) hacia el camión (+1) o hacia la playa (−1) en la fila i */
  const into = (i: number, s: 1 | -1, y: number, up: 'ini' | 'fin' = 'fin'): Step => ({ k: 'leg', v: 2.6, y, up, to: s > 0 ? [P2(CX + RT, slotZ[i], H), P2(TK, slotZ[i], H)] : [P2(CX - RT, slotZ[i], -H), P2(PL, slotZ[i], -H)] });
  /** marcha atrás desde el camión (+1) o la playa (−1), fila i, hasta quedar cruzado en el pasillo a la altura de la fila k */
  const outOf = (i: number, s: 1 | -1, k: number, y: number, lag: number): Step => { const zz = slotZ[i] + RT, zk = Math.max(lz(k), zz); return { k: 'leg', rev: true, v: 2.6, y, lag, to: [P2(CX + s * RT, slotZ[i], s * H), P2(CX, zz, Math.PI), ...(zk > zz + 0.2 ? [P2(CX, zk, Math.PI)] : [])] }; };
  const align = (from: number, k: number): Step[] => { const z = Math.max(slotZ[from] + RT, lz(k)); return z > slotZ[k] + RT + 0.2 ? [{ k: 'leg', v: 2.6, to: P2(CX, slotZ[k] + RT, Math.PI) }] : []; };
  const W0 = tA + tB + CURTAIN_T + 0.6; // espera a que el camión esté estacionado y con la lona corrida
  st.push({ k: 'wait', T: W0 }); const join2 = (a: Step[], q: Step): Step[] => (a.length && a[0].k === 'leg' && q.k === 'leg' ? [{ ...q, to: [a[0].to as Pose, ...(q.to as Pose[])] }] : [q]); // sin parar entre los dos tramos
  // 1) descarga: de la caja a la playa (misma fila)
  for (let i = N - 1; i >= 0; i--) {
    st.push(...(i === N - 1 ? [into(i, 1, BED_Y - 0.12)] : join2(align(i + 1, i), into(i, 1, BED_Y - 0.12))), { k: 'lift', y: BED_Y }); mark(`u${i}:pick`);
    st.push({ k: 'lift', y: BED_Y + 0.16 }, outOf(i, 1, i, 0.35, 1.9), ...join2(align(i, i), into(i, -1, 0.3)), { k: 'lift', y: 0.05 }); mark(`u${i}:drop`); st.push({ k: 'lift', y: -0.02 }, outOf(i, -1, Math.max(0, i - 1), -0.02, 0));
  }
  mark('unloaded');
  // 2) guardado: de la playa al muelle de al lado; sube la horquilla en el acercamiento y apoya el pallet en el nivelador
  const ZF = ZA + 4.2; // desde acá ya va derecho al muelle
  for (let i = N - 1; i >= 0; i--) {
    const from = i === N - 1 ? slotZ[i] + RT : Math.max(slotZ[i] + RT, ZF + 1.6), low = into(i, -1, -0.02);
    st.push(...(i === N - 1 ? [{ k: 'leg', rev: true, v: 2.6, to: P2(CX, from, Math.PI) } as Step] : []), ...(from > slotZ[i] + RT + 0.2 ? join2([{ k: 'leg', to: P2(CX, slotZ[i] + RT, Math.PI) }], low) : [low]), { k: 'lift', y: 0.05 }); mark(`p${i}:pick`);
    const zp = Math.max(slotZ[i] + RT, ZF + 1.6);
    st.push({ k: 'leg', rev: true, v: 2.2, y: 0.35, to: [P2(CX - RT, slotZ[i], -H), P2(CX, slotZ[i] + RT, Math.PI), ...(zp > slotZ[i] + RT + 0.2 ? [P2(CX, zp, Math.PI)] : [])] },
      { k: 'leg', v: 2.4, to: [P2(RX, ZA + 0.4, Math.PI), P2(RX, ZA, Math.PI)], y: DOCK_Y + 0.35, up: 'fin' }, { k: 'leg', v: 1.1, to: P2(RX, DZ, Math.PI) }, { k: 'lift', y: DOCK_Y + 0.04 }); mark(`p${i}:drop`);
    const nx = Math.max(0, i - 1); st.push({ k: 'lift', y: DOCK_Y - 0.1 }, { k: 'leg', rev: true, v: 2.2, y: -0.02, lag: 2.2, to: [P2(RX, ZA, Math.PI), P2(CX, Math.max(slotZ[nx] + RT, ZF + 1.6), Math.PI)] });
  }
  st.push({ k: 'leg', rev: true, v: 2.6, to: home });
  const fl = maneuver(home, -0.02, st);
  const work = fl.when(`u0:pick`) + 3.2 + CURTAIN_T + 0.6; // cierra la lona y recién ahí sale
  const geo = siteGeo(ds);
  const disp = dispatcher({ arrive, depart, work, place: p => toWorld(g, p), others: t => simTrucks(ds, geo, t), hold: toWorld(g, park), holdMargin: 0.2, margin: 0.35, first: 6, gap: 4, warm: W0 + 1,
    next: prev => prev.A + fl.T - W0 + 2 }); // el próximo camión estaciona cuando el montacargas terminó de guardar
  // portón del muelle: abierto mientras se guardan los pallets
  const door = [fl.when(`p${N - 1}:pick`) - 1, fl.when('p0:drop') + SLIDE + 3] as const;
  return { arrive, depart, park, slotZ, fl, W0, work, disp, TX, XP, dock, RX, PZ, DOCK_Y, door, closeAt: fl.when('u0:pick') + 3.2 };
}
export type ReceptionPlan = ReturnType<typeof receptionPlan>;
const plans = new WeakMap<Dataset, Map<string, ReceptionPlan>>();
/** El mismo plan para el ciclo dibujado y para el portón del muelle (que lo abre el edificio). */
export function receptionFor(W: Warehouse, g: SiteGeo, ds: Dataset) {
  let m = plans.get(ds); if (!m) plans.set(ds, (m = new Map()));
  const k = W.id + JSON.stringify(g); let P = m.get(k); if (!P) m.set(k, (P = receptionPlan(W, g, ds))); return P;
}

/** Estado de un instante (para dibujar y para los tests): camión, lona, montacargas y cada pallet (poses del predio). */
export function receptionAt(P: ReceptionPlan, now: number) {
  const sl = P.disp.at(now); let truck: (Pose & { fade: number }) | null = null; let open = 0;
  if (sl) { const t = now - sl.A;
    truck = now < sl.A + P.arrive.T ? (P.arrive.at(t) as unknown as Pose & { fade: number }) : now < sl.D ? { ...P.park, fade: 1 } : (P.depart.at(now - sl.D) as unknown as Pose & { fade: number });
    const t0 = P.arrive.T; open = sstep((t - t0) / CURTAIN_T) - sstep((t - P.closeAt) / CURTAIN_T); }
  // montacargas: el turno cuyo trabajo ya empezó (el anterior termina antes de que empiece el siguiente)
  const slots = P.disp.slots; P.disp.last(now); let fs: Slot | null = null;
  for (let i = slots.length - 1; i >= 0; i--) if (slots[i].A + P.W0 <= now) { fs = slots[i]; break; }
  const F = P.fl.at(fs ? now - fs.A : 0);
  // pallets: dos juegos (turnos pares e impares) para que los del camión que llega no "salten" de los que se guardan
  const pallets: { set: number; i: number; x: number; y: number; z: number; h: number }[] = [];
  for (const s of [sl, fs]) {
    if (!s) continue; const k = slots.indexOf(s); if (pallets.some(p => p.set === k % 2)) continue; const t = now - s.A;
    for (let i = 0; i < N; i++) {
      const up = P.fl.when(`u${i}:pick`), ud = P.fl.when(`u${i}:drop`), pp = P.fl.when(`p${i}:pick`), pd = P.fl.when(`p${i}:drop`);
      const onFork = () => { const ff = P.fl.at(t); return { x: ff.x + Math.sin(ff.h) * REACH, y: ff.fork, z: ff.z + Math.cos(ff.h) * REACH, h: ff.h }; };
      let q: { x: number; y: number; z: number; h: number } | null = null;
      if (t < up) { if (truck && s === sl) { const fx = Math.sin(truck.h), fz = Math.cos(truck.h), d = bedAt(i); q = { x: truck.x + fx * d - fz * BED_X, y: BED_Y, z: truck.z + fz * d + fx * BED_X, h: truck.h + Math.PI / 2 }; } }
      else if (t < ud) q = onFork();
      else if (t < pp) q = { x: P.XP, y: 0.05, z: P.slotZ[i], h: -Math.PI / 2 };
      else if (t < pd) q = onFork();
      else if (t < pd + 0.6 + SLIDE) { const k = sstep((t - pd - 0.6) / SLIDE); q = { x: P.RX, y: P.DOCK_Y + 0.04, z: P.PZ - k * 6, h: Math.PI }; }
      if (q) pallets.push({ set: k % 2, i, ...q });
    }
  }
  const td = fs ? now - fs.A : -1;
  return { slot: sl, truck, open, fork: { ...F, y: 0 }, pallets, door: td >= P.door[0] && td <= P.door[1] };
}

/* ───────── Camión con carpa (lona lateral corrediza) ─────────
 * Mismo chasis que el playo; caja con techo, frente y puertas traseras fijos y la lona de cada costado colgada de un
 * riel: al abrir se junta contra la cabina (escala en z desde el frente). Unidades del modelo (se escala TOY). */
const TARP = '#E9EDF3', TARP_BAND = '#2F6BE6', FRAME = '#B9C2CF';
function CurtainTruck({ curtains }: { curtains: React.MutableRefObject<(THREE.Group | null)[]> }) {
  const H0 = 1.3, H1 = 3.95, Z1 = 6.2, h = H1 - H0;
  return <>
    <Batch>
      <Box p={[0, 0.82, 4.3]} s={[1.05, 0.28, 8.2]} color={PAL.dark} />
      <Box p={[0, 1.2, 3.1]} s={[2.45, 0.2, 6.2]} color="#3A4352" />
      {/* techo, frente y puertas traseras (fijos) */}
      <Round p={[0, H1 + 0.06, Z1 / 2]} s={[2.52, 0.14, Z1 + 0.06]} rad={0.05} color="#F4F6FA" />
      <Box p={[0, (H0 + H1) / 2, Z1 - 0.04]} s={[2.48, h, 0.1]} color={FRAME} />
      <Box p={[0, (H0 + H1) / 2, 0.02]} s={[2.48, h, 0.06]} color="#F2F4F8" />
      {[-0.62, 0.62].map(x => <Box key={x} p={[x, (H0 + H1) / 2, -0.02]} s={[0.04, h - 0.2, 0.03]} color="#9AA4B2" cast={false} />)}
      {[-1, 1].map(s => <Box key={'pt' + s} p={[s * 1.2, (H0 + H1) / 2, 0.05]} s={[0.1, h, 0.1]} color={FRAME} />)}
      {/* rieles de la lona */}
      {[-1, 1].map(s => <Box key={'rl' + s} p={[s * 1.24, H1 - 0.05, Z1 / 2]} s={[0.06, 0.08, Z1]} color={FRAME} cast={false} />)}
      <TruckCab color={PAL.blue} trim={PAL.blueDark} deflector={H1 + 0.1} />
      <ChassisKit />
      <Box p={[0, 0.62, 0.05]} s={[2.2, 0.14, 0.12]} color={PAL.dark} />
      {[-0.95, 0.95].map(x => <Box key={'tl' + x} p={[x, 0.95, -0.02]} s={[0.32, 0.14, 0.05]} color={PAL.red} emissive="#991B1B" cast={false} />)}
    </Batch>
    {/* lonas: ancladas al frente de la caja, se juntan hacia la cabina */}
    {[-1, 1].map((s, k) => <group key={s} ref={el => (curtains.current[k] = el)} position={[s * 1.25, 0, Z1 - 0.1]} userData={{ noMerge: true }}>
      <Box p={[0, (H0 + H1) / 2, -(Z1 - 0.1) / 2]} s={[0.05, h - 0.12, Z1 - 0.1]} color={TARP} rough={0.8} />
      <Box p={[s * 0.01, H1 - 0.55, -(Z1 - 0.1) / 2]} s={[0.05, 0.42, Z1 - 0.1]} color={TARP_BAND} rough={0.7} cast={false} />
      {Array.from({ length: 8 }, (_, i) => <Box key={i} p={[s * 0.03, (H0 + H1) / 2, -((Z1 - 0.1) * (i + 0.5)) / 8]} s={[0.02, h - 0.3, 0.07]} color="#8E99AA" cast={false} />)}
    </group>)}
    {[1.5, 2.8].map(z => [-1.02, 1.02].map(x => <LiveWheel key={x + '/' + z} p={[x, 0, z]} dual />))}
    {[-1.05, 1.05].map(x => <LiveWheel key={'f' + x} p={[x, 0, 7.9]} steer />)}
    <HeadLights />
  </>;
}

/** El ciclo dibujado (coordenadas del predio). */
export function ReceptionOps({ W, g, ds }: { W: Warehouse; g: SiteGeo; ds: Dataset }) {
  useEffect(() => () => { lifts.delete('rec-' + W.id); }, [W.id]);
  const P = useMemo(() => receptionFor(W, g, ds), [W, g, ds]);
  useEffect(() => keepAhead(P.disp, simNow), [P]);
  const tk = useRef<THREE.Group>(null), fl = useRef<THREE.Group>(null), lift = useRef<THREE.Group>(null);
  const curtains = useRef<(THREE.Group | null)[]>([]); const pal = useRef<(THREE.Group | null)[]>([]);
  useEffect(() => () => unlive('rec-truck'), []);
  useFrame(() => {
    // noche: la recepción descansa (camión estacionado con la lona cerrada, montacargas en su lugar); el cruce es suave
    const now = simNow(), night = isRest(), blend = restBlending(), w = restW();
    const S = receptionAt(P, night ? REST : now); const D = blend && night ? receptionAt(P, now) : S; // D: estado de día
    const parkedDay = !!D.slot && now >= D.slot.A + P.arrive.T && now < D.slot.D, mf = blend && !parkedDay ? depotFade() : 1;
    const T = tk.current; if (T) {
      const f = (S.truck?.fade ?? 0) * mf, vis = !!S.truck && f > 0.002; T.visible = vis;
      if (S.truck) { T.position.set(S.truck.x, 0, S.truck.z); T.rotation.y = S.truck.h; T.scale.setScalar(TOY * Math.max(0.001, f)); rigTruck(T, S.truck.x, S.truck.z, S.truck.h, TOY); }
      live(T, 'rec-truck', vis); setHeadOn(T, !night && !parkedDay);
      const open = night ? 0 : S.open * clamp01(1 - 2 * w);
      for (const c of curtains.current) if (c) c.scale.z = 1 - 0.93 * open;
    }
    const F = D.fork, H = P.fl.at(0); // H: lugar de descanso del montacargas
    const fx = F.x + (H.x - F.x) * w, fz = F.z + (H.z - F.z) * w, fh = F.h + wrap(H.h - F.h) * w, fk = F.fork + (H.fork - F.fork) * w;
    const G = fl.current; if (G) { G.position.set(fx, 0, fz); G.rotation.y = fh; rigForklift(G, fx, fz, fh, TOY); liftAt(G, 'rec-' + W.id); }
    if (lift.current) lift.current.position.y = fk / TOY - 0.19;
    const ps = TOY * Math.max(0.001, blend ? depotFade() : 1);
    pal.current.forEach((o, j) => { if (!o) return; const q = S.pallets.find(p => p.set * N + p.i === j); o.visible = !!q && (q.y !== BED_Y || (S.truck?.fade ?? 0) > 0.3); if (q) { o.position.set(q.x, q.y, q.z); o.rotation.y = q.h; o.scale.setScalar(ps); } });
  });
  const cx = P.XP, z0 = Math.min(...P.slotZ) - 1.2, z1 = Math.max(...P.slotZ) + 1.6;
  return <>
    {/* playa de recepción demarcada (al lado del camión) */}
    <Batch>
      <Plane p={[cx, 0.047, (z0 + z1) / 2]} s={[3.4, z1 - z0]} color="#FDE68A" opacity={0.5} />
      {[-1, 1].map(s => <Box key={s} p={[cx + s * 1.7, 0.05, (z0 + z1) / 2]} s={[0.12, 0.02, z1 - z0]} color={PAL.yellow} cast={false} recv={false} />)}
      {[z0, z1].map(z => <Box key={'z' + z} p={[cx, 0.05, z]} s={[3.4, 0.02, 0.12]} color={PAL.yellow} cast={false} recv={false} />)}
    </Batch>
    <group ref={tk} scale={TOY} visible={false}><CurtainTruck curtains={curtains} /></group>
    <group ref={fl} scale={TOY}><ForkliftModel liftRef={lift} driver rig /></group>
    {Array.from({ length: 2 * N }, (_, j) => <group key={j} ref={el => (pal.current[j] = el)} scale={TOY} visible={false}><PalletModel layers={2} seed={j + 2} /></group>)}
  </>;
}

