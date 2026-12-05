/* Construcciones propias del predio que no son depósitos (6 dic 2026, a pedido del usuario): edificio corporativo,
 * fábrica y muralla de ladrillo visto con su portón. Se ubican desde el editor del plano (plan.props).
 * Mismo lenguaje maqueta que los depósitos (remates blancos redondeados, colores planos), pero cada uno se distingue:
 * el corporativo por sus bandas de vidrio, la fábrica por el techo en diente de sierra y la muralla por el ladrillo
 * (o gris, revocada). El pasto (pedido del usuario, 6 dic 2026) es un cantero verde plano con cordón blanco, sin árboles.
 * Medidas de escena, no reales. Todo es estático: se fusiona con <Batch>. */
import type { PlanProp, SitePlan } from '../domain/types';
import { Batch } from './batch';
import { Box, Cyl, Round } from './models';
import { brickTex, whiteWallTex } from './textures';
import { wallGaps } from './yard';
import { WaterTower } from './architecture';

const GLASS = '#86ABF5', SLAB = '#F6F8FC', FACT_WALL = '#E4E9F2', SAW = '#5F7CC4', SAW_GLASS = '#C9DAFB';

export function Props({ plan }: { plan: SitePlan }) {
  const ps = plan.props ?? []; if (!ps.length) return null;
  return <Batch>{[...ps].sort((a, b) => Number(b.kind === 'pasto') - Number(a.kind === 'pasto')).map(p => (
    <group key={p.id} position={[p.x, 0, p.z]} rotation={[0, p.rot90 && p.kind !== 'tanque' ? Math.PI / 2 : 0, 0]}>
      {p.kind === 'corporativo' ? <Corporate w={p.w} d={p.d} /> : p.kind === 'fabrica' ? <Factory w={p.w} d={p.d} /> : p.kind === 'pasto' ? <Grass w={p.w} d={p.d} /> : p.kind === 'tanque' ? <WaterTower p={[0, 0, 0]} /> : <Wall p={p} plan={plan} />}
    </group>))}
  </Batch>;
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

/** Fábrica: una o dos naves (si es bastante más ancha que profunda) con techo en diente de sierra y chimenea. */
function Factory({ w, d }: { w: number; d: number }) {
  const two = w > d * 1.25; const gap = 2; const bw = two ? (w - gap) / 2 : w;
  const halls = two ? [{ x: -(bw + gap) / 2, h: 9 }, { x: (bw + gap) / 2, h: 10.5 }] : [{ x: 0, h: 10 }];
  return <>
    {halls.map((hl, i) => <Hall key={i} x={hl.x} w={bw} d={d} h={hl.h} />)}
    <Cyl p={[halls[halls.length - 1].x + bw / 2 - 4, 9, -d / 2 + 4]} r={1.3} h={18} color="#F3F5F9" seg={20} />
    <Cyl p={[halls[halls.length - 1].x + bw / 2 - 4, 15.5, -d / 2 + 4]} r={1.36} h={1.6} color="#3A6CE0" seg={20} />
  </>;
}
function Hall({ x, w, d, h }: { x: number; w: number; d: number; h: number }) {
  const n = Math.max(3, Math.round(d / 8)); const t = d / n, rise = 2.4; const L = Math.hypot(t, rise), a = Math.atan2(rise, t);
  const wall = whiteWallTex(Math.max(2, Math.round(w / 6)));
  return <group position={[x, 0, 0]}>
    <Box p={[0, h / 2, 0]} s={[w, h, d]} map={wall} color={FACT_WALL} />
    <Box p={[0, 0.6, 0]} s={[w + 0.15, 1.2, d + 0.15]} color="#D3DAE6" cast={false} />
    <Box p={[0, h - 1.1, 0]} s={[w + 0.12, 0.8, d + 0.12]} color="#3A6CE0" cast={false} />
    {/* dientes de sierra: faldón de chapa inclinado + vidriado vertical mirando a -z */}
    {Array.from({ length: n }, (_, i) => { const z0 = -d / 2 + i * t;
      return <group key={i}>
        <Box p={[0, h + rise / 2, z0 + t / 2]} r={[-a, 0, 0]} s={[w + 0.6, 0.35, L]} color={SAW} />
        <Box p={[0, h + rise / 2, z0 + 0.12]} s={[w, rise, 0.22]} color={SAW_GLASS} cast={false} />
      </group>; })}
    <Round p={[0, h + 0.15, d / 2]} s={[w + 0.9, 0.55, 0.6]} rad={0.25} color={SLAB} />
    {[-1, 1].map(s => <Round key={s} p={[s * (w / 2), h + 0.15, 0]} s={[0.6, 0.55, d + 0.6]} rad={0.25} color={SLAB} />)}
    {/* portones de carga hacia +z */}
    {Array.from({ length: Math.max(1, Math.floor(w / 14)) }, (_, i) => <Box key={'p' + i} p={[-w / 2 + (w * (i + 0.5)) / Math.max(1, Math.floor(w / 14)), 2.6, d / 2 + 0.06]} s={[4.6, 5.2, 0.12]} color="#C7D0DE" cast={false} />)}
  </group>;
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
