/* Lo que se ve frente a los muelles sin camión (23 dic 2026, imagen de referencia del usuario): montacargas trabajando,
 * pallets que esperan y un pallet en cada boca libre. Cálculo en bays.ts. Movimiento simulado (DEMO). */
import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { Dataset, Warehouse } from '../domain/types';
import { moved } from './movers';
import { stageSpots, yardPlan, type Bays } from './bays';
import { Batch } from './batch';
import { dockX, floorLift } from './layout';
import { Blob, Box, ForkliftModel, PalletModel, rigForklift } from './models';
import { depotFade, isRest, restBlending, restW, simNow } from './sim';
import { liftAt, lifts } from './traffic';
import { TOY, type SiteGeo } from './yard';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function YardForklift({ W, g, dock }: { W: Warehouse; g: SiteGeo; dock: number }) {
  const P = useMemo(() => yardPlan(W, g, dock), [W, g, dock]); const key = 'patio-' + W.id;
  const fl = useRef<THREE.Group>(null), lift = useRef<THREE.Group>(null); const pal = useRef<(THREE.Group | null)[]>([]);
  useEffect(() => () => { lifts.delete(key); }, [key]);
  useFrame(() => {
    const G = fl.current; if (!G) return; const day = P.at(simNow()), H = P.at(0), w = restW(), F = day.fork, S = isRest() ? H : day;
    const x = F.x + (H.fork.x - F.x) * w, z = F.z + (H.fork.z - F.z) * w, h = F.h + wrap(H.fork.h - F.h) * w, y = F.fork + (H.fork.fork - F.fork) * w;
    G.position.set(x, 0, z); G.rotation.y = h; rigForklift(G, x, z, h, TOY); if (lift.current) lift.current.position.y = y / TOY - 0.19;
    const k = TOY * Math.max(0.001, restBlending() ? depotFade() : 1);
    pal.current.forEach((o, i) => { if (!o) return; const q = S.pallets[i]; o.visible = !!q; if (q) { if (Math.abs(o.position.x - q.x) + Math.abs(o.position.z - q.z) > 1e-3) moved(q.x, q.y + 1, q.z, 1.9); o.position.set(q.x, q.y, q.z); o.rotation.y = q.h; o.scale.setScalar(k); } });
    liftAt(G, key);
  });
  return <>
    <group ref={fl} scale={TOY}><ForkliftModel liftRef={lift} driver rig /></group>
    {P.spots.map((_, i) => <group key={i} ref={el => (pal.current[i] = el)} scale={TOY}><PalletModel layers={2} seed={i * 3 + 1} /></group>)}
  </>;
}

/** Pallets en espera, sin nada flotando encima (pedido del usuario, 23 dic 2026): azules = traslado en preparación; kraft = mercadería que llegó y espera ubicación (datos del sistema). */
export const YardOps = memo(function YardOps({ W, g, ds, bays, lines }: { W: Warehouse; g: SiteGeo; ds: Dataset; bays: Bays; lines: string }) {
  const Y = floorLift(W.layout) + 0.24, z0 = W.layout.building.d / 2;
  const wait = useMemo(() => {
    if (bays.stage === null) return []; const sp = stageSpots(W, g, bays.stage);
    const tr = ds.transfers.filter(t => t.origin === W.id && t.status === 'preparacion').slice(0, 1).map(t => ({ key: 'trf:' + t.id, blue: true }));
    const pend = ds.balances.filter(b => b.warehouseId === W.id && !b.locationId && b.qty > 0).length;
    return [...tr, ...Array.from({ length: Math.min(sp.length - tr.length, pend) }, () => ({ key: 'pend:' + W.id, blue: false }))].map((p, i) => ({ ...p, ...sp[i], i }));
  }, [W, g, ds, bays]);
  const shut = bays.free.filter(i => i !== bays.ops);
  return <>
    {bays.ops !== null && <YardForklift W={W} g={g} dock={bays.ops} />}
    {shut.map(i => <group key={i} position={[g.gs * dockX(W.layout, i), Y, z0 + 0.9]} scale={TOY}><PalletModel layers={3} seed={i * 3} /></group>)}
    {wait.length > 0 && <Batch>
      {(() => { const xs = wait.map(q => q.x), zs = wait.map(q => q.z), a = Math.min(...xs) - 1.6, b = Math.max(...xs) + 1.6, c = Math.min(...zs) - 1.4, d = Math.max(...zs) + 1.4; return <>
        {[a, b].map(x => <Box key={'x' + x} p={[x, 0.05, (c + d) / 2]} s={[0.12, 0.02, d - c]} color={lines} cast={false} recv={false} />)}
        {[c, d].map(z => <Box key={'z' + z} p={[(a + b) / 2, 0.05, z]} s={[b - a, 0.02, 0.12]} color={lines} cast={false} recv={false} />)}</>; })()}
      {wait.map(q => <Blob key={q.i} p={[q.x, 0.055, q.z]} s={[4, 3.5]} o={0.5} />)}
    </Batch>}
    {wait.map(q => <group key={q.i}>
      <group position={[q.x, 0.05, q.z]} scale={TOY}><PalletModel layers={2} seed={q.i} tint={q.blue ? '#4A80EE' : undefined} /></group>
    </group>)}
  </>;
});
