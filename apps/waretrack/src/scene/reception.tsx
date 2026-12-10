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
import { Box, ForkliftModel, HeadLights, LiveWheel, PAL, PalletModel, Plane, Round, rigForklift, rigTruck, setHeadOn } from './models';
import { plan as maneuver, type Frame, type Plan, type Step } from './maneuver';
import { dispatcher, keepAhead, simTrucks, type Slot } from './dispatch';
import { REST, depotFade, isRest, restBlending, restW, simNow } from './sim';
import { live } from './traffic';
import { TOY, chain, dockRoute, poseOn, runAt, siteGeo, toWorld, type Pose, type SiteGeo } from './yard';
import { dockX, floorLift } from './layout';

const N = 5; // pallets por camión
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
  const rArr = chain(...R.rInRoll.parts.map(p => p.p), ...R.rEnterRoll.parts.map(p => p.p)); // pasa el portón sin frenar
  const tA = rArr.T, tB = R.rBack.T;
  // camión: llegada (calle + patio + marcha atrás), estacionado y salida — poses de la COLA (coordenadas del predio)
  const fadeOf = (s: number) => clamp01(s / R.fade);
  const arrive: Plan = { T: tA + tB, when: () => 0, at: t => {
    const f = t < tA ? { ...poseOn(R.arrive, runAt(rArr, t).s), fade: fadeOf(runAt(rArr, t).s) } : { ...poseOn(R.back, runAt(R.rBack, t - tA).s, true), fade: 1 };
    return { ...f, fork: 0, rev: t >= tA, moving: true } as Frame; } };
  const depart: Plan = { T: R.rOut.T, when: () => 0, at: t => { const s = runAt(R.rOut, t).s; return { ...poseOn(R.depart, s), fade: clamp01((R.depart.len - s) / R.fade), fork: 0, rev: false, moving: true } as Frame; } };
  const park = poseOn(R.back, R.back.len, true);
  const fwd = { x: Math.sin(park.h), z: Math.cos(park.h) };
  const slotZ = Array.from({ length: N }, (_, i) => park.z + fwd.z * (1.25 + 2.45 * i));
  // montacargas: pasillo al lado del camión, playa en columna a la misma altura que los pallets de la caja
  const CX = TX - REACH - 3.5, XP = -28;
  // muelle de guardado: el más cercano a la puerta de emergencia (el de más a la izquierda)
  const dock = Array.from({ length: W.layout.docks }, (_, i) => i).reduce((a, i) => (g.gs * dockX(W.layout, i) < g.gs * dockX(W.layout, a) ? i : a), 0);
  const RX = g.gs * dockX(W.layout, dock), DOCK_Y = L + 0.24; // piso del andén (nivelador a ras del piso del galpón)
  const PZ = b.d / 2 + 1.75, DZ = PZ + REACH, ZA = DZ + 1.6, ZQ = ZA + 3.5; // pallet sobre el nivelador; montacargas frente al muelle
  const home: Pose = { x: CX - 1, z: slotZ[0], h: Math.PI / 2 };
  const st: Step[] = []; let cur = { ...home };
  const go = (x: number, z: number, h = cur.h, rev = false, v = 2.8) => { const d = Math.hypot(x - cur.x, z - cur.z); if (d < 0.02 && Math.abs(wrap(h - cur.h)) < 0.01) return; st.push({ k: 'move', T: Math.max(0.9, d / v + 0.5), to: { x, z, h }, rev }); cur = { x, z, h }; };
  const turn = (h: number) => { const dh = Math.abs(wrap(h - cur.h)); if (dh < 0.01) return; st.push({ k: 'turn', T: 0.7 + dh * 0.8, h }); cur = { ...cur, h }; };
  const fork = (y: number, T = 0.8) => st.push({ k: 'fork', T, y });
  const mark = (ev: string) => st.push({ k: 'mark', ev });
  const lane = (z: number) => { if (Math.abs(z - cur.z) < 0.02) return; turn(z > cur.z ? 0 : Math.PI); go(CX, z); };
  const W0 = tA + tB + CURTAIN_T + 0.6; // espera a que el camión esté estacionado y con la lona corrida
  st.push({ k: 'wait', T: W0 });
  // 1) descarga: de la caja a la playa (misma altura)
  for (let i = N - 1; i >= 0; i--) {
    lane(slotZ[i]); turn(Math.PI / 2);
    fork(BED_Y - 0.12, 1.2); go(TX - REACH, slotZ[i], Math.PI / 2, false, 1.6); fork(BED_Y, 0.5); mark(`u${i}:pick`); fork(BED_Y + 0.12, 0.5);
    go(CX, slotZ[i], Math.PI / 2, true, 1.6); fork(0.3, 1.3);
    turn(-Math.PI / 2); go(XP + REACH, slotZ[i], -Math.PI / 2, false, 1.8); fork(0.05, 1.0); mark(`u${i}:drop`); fork(-0.02, 0.3);
    go(CX, slotZ[i], -Math.PI / 2, true, 1.8);
  }
  mark('unloaded');
  // 2) guardado: de la playa al muelle de al lado; sube la horquilla al nivel del andén y apoya el pallet en el nivelador
  for (let i = N - 1; i >= 0; i--) {
    lane(slotZ[i]); turn(-Math.PI / 2);
    fork(-0.02, 0.4); go(XP + REACH, slotZ[i], -Math.PI / 2, false, 1.6); fork(0.05, 0.4); mark(`p${i}:pick`); fork(0.3, 0.6);
    go(CX, slotZ[i], -Math.PI / 2, true, 1.6);
    lane(ZQ); turn(Math.PI); go(RX, ZA, Math.PI, false, 1.4); // se abre hasta quedar de frente al muelle
    fork(DOCK_Y + 0.4, 1.8); go(RX, DZ, Math.PI, false, 1.0);
    fork(DOCK_Y + 0.04, 0.8); mark(`p${i}:drop`); fork(DOCK_Y - 0.12, 0.4);
    go(RX, ZA, Math.PI, true, 1.0); fork(0.3, 1.6); go(CX, ZQ, Math.PI, true, 1.4);
  }
  lane(home.z); turn(home.h); go(home.x, home.z, home.h, true);
  const fl = maneuver(home, -0.02, st);
  const work = fl.when(`u0:pick`) + 2 + CURTAIN_T + 0.6; // cierra la lona y recién ahí sale
  const geo = siteGeo(ds);
  const disp = dispatcher({ arrive, depart, work, place: p => toWorld(g, p), others: t => simTrucks(ds, geo, t), hold: toWorld(g, park), holdMargin: 0.2, first: 6, gap: 4, warm: W0 + 1,
    next: prev => prev.A + fl.T - W0 + 2 }); // el próximo camión estaciona cuando el montacargas terminó de guardar
  // portón del muelle: abierto mientras se guardan los pallets
  const door = [fl.when(`p${N - 1}:pick`) - 1, fl.when('p0:drop') + SLIDE + 3] as const;
  return { arrive, depart, park, slotZ, fl, W0, work, disp, TX, XP, dock, RX, PZ, DOCK_Y, door, closeAt: fl.when('u0:pick') + 2 };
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
      if (t < up) { if (truck && s === sl) { const fx = Math.sin(truck.h), fz = Math.cos(truck.h), d = 1.25 + 2.45 * i; q = { x: truck.x + fx * d, y: BED_Y, z: truck.z + fz * d, h: truck.h + Math.PI / 2 }; } }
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
const TARP = '#E9EDF3', TARP_BAND = '#2F62D6', FRAME = '#B9C2CF';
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
      <group position={[0, 0, 7.85]}>
        <Round p={[0, 2.25, 0]} s={[2.45, 2.7, 2.2]} rad={0.35} color={PAL.blue} />
        <Box p={[0, 2.78, 1.11]} s={[2.1, 1.0, 0.04]} color="#1C2333" cast={false} />
        {[-1, 1].map(s => <Box key={s} p={[s * 1.23, 2.8, 0.3]} s={[0.03, 0.9, 1.05]} color="#1C2333" cast={false} />)}
        <Box p={[0, 1.12, 1.1]} s={[2.4, 0.4, 0.2]} color="#E6EBF2" />
        {[-0.92, 0.92].map(x => <Box key={x} p={[x, 1.62, 1.12]} s={[0.34, 0.24, 0.05]} color="#F4F1E8" cast={false} />)}
      </group>
    </Batch>
    {/* lonas: ancladas al frente de la caja, se juntan hacia la cabina */}
    {[-1, 1].map((s, k) => <group key={s} ref={el => (curtains.current[k] = el)} position={[s * 1.25, 0, Z1 - 0.1]} userData={{ noMerge: true }}>
      <Box p={[0, (H0 + H1) / 2, -(Z1 - 0.1) / 2]} s={[0.05, h - 0.12, Z1 - 0.1]} color={TARP} rough={0.8} />
      <Box p={[s * 0.01, H1 - 0.55, -(Z1 - 0.1) / 2]} s={[0.05, 0.42, Z1 - 0.1]} color={TARP_BAND} rough={0.7} cast={false} />
      {Array.from({ length: 8 }, (_, i) => <Box key={i} p={[s * 0.03, (H0 + H1) / 2, -((Z1 - 0.1) * (i + 0.5)) / 8]} s={[0.02, h - 0.3, 0.07]} color="#8E99AA" cast={false} />)}
    </group>)}
    {[1.5, 2.8].map(z => [-1.02, 1.02].map(x => <LiveWheel key={x + '/' + z} p={[x, 0, z]} dual />))}
    {[-1.02, 1.02].map(x => <LiveWheel key={'f' + x} p={[x, 0, 7.9]} steer />)}
    <HeadLights />
  </>;
}

/** El ciclo dibujado (coordenadas del predio). */
export function ReceptionOps({ W, g, ds }: { W: Warehouse; g: SiteGeo; ds: Dataset }) {
  const P = useMemo(() => receptionFor(W, g, ds), [W, g, ds]);
  useEffect(() => keepAhead(P.disp, simNow), [P]);
  const tk = useRef<THREE.Group>(null), fl = useRef<THREE.Group>(null), lift = useRef<THREE.Group>(null);
  const curtains = useRef<(THREE.Group | null)[]>([]); const pal = useRef<(THREE.Group | null)[]>([]);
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
    const G = fl.current; if (G) { G.position.set(fx, 0, fz); G.rotation.y = fh; rigForklift(G, fx, fz, fh, TOY); }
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
    <group ref={fl} scale={TOY}><ForkliftModel liftRef={lift} driver beacon rig /></group>
    {Array.from({ length: 2 * N }, (_, j) => <group key={j} ref={el => (pal.current[j] = el)} scale={TOY} visible={false}><PalletModel layers={2} seed={j + 2} /></group>)}
  </>;
}

