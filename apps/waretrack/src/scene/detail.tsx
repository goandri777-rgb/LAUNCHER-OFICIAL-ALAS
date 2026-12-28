/* Detalle constructivo del predio: relieve que se fusiona con lo que ya hay (color por vértice, sin texturas nuevas).
 * SiteDetail arma su propio <Batch> dentro del grupo de cada depósito, en coordenadas locales (0,0 = centro del edificio, +z = frente
 * de muelles). StreetDetail va en coordenadas del mundo, en su propio <Batch>.
 * Una geometría por color y todo con el mismo acabado: cada <Batch> termina en UNA llamada de dibujo. Nada proyecta sombra.
 * Dónde va cada cosa sale de funciones puras (signSpots, curbRuns), que detail.test.ts cruza con los recorridos. */
import { memo, useEffect, useMemo } from 'react';
import type { SitePlan, Warehouse } from '../domain/types';
import { glyphs, GUTTER, piecesGeo, plate, Relief, sideGutter, SPOUT, spoutPieces, spoutSpots, type Pz, type Quad, type Spout, type Tube } from './architecture';
import { Batch } from './batch';
import { floorLift } from './layout';
import { CROSS, CROSS_W, ROAD_Z, WALK, enclosure, mainProf, polyHit, propBox, roundPave, toLocal, toWorld, turnSweep, type SiteGeo } from './yard';

type V = [number, number, number];
const WHITE = '#FFFFFF', BLUE = '#2456CC', CURB = '#B4C2E2', POST = '#8C97A8', DRAIN = '#5F6C88', GRATE = '#A3B1CE';
/** Rectángulo pintado en el piso, visto desde arriba. */
const flat = (x0: number, x1: number, z0: number, z1: number, y: number): Quad => [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
const useGeos = <T extends Record<string, ReturnType<typeof piecesGeo>>>(make: () => T, deps: unknown[]): T => {
  const g = useMemo(make, deps); useEffect(() => () => Object.values(g).forEach(x => x.dispose()), [g]); return g; // eslint-disable-line react-hooks/exhaustive-deps
};

/* ───────── Depósitos ───────── */
/* Sin rayado ni senda pintados: el patio y las calles internas van grises y lisos (pedidos del usuario, 9 y 10 dic 2026). */
export const SiteDetail = memo(function SiteDetail({ W, g, open }: { W: Warehouse; g: SiteGeo; /** techo abierto: no dibujar nada sobre el techo */ open: boolean }) {
  const G = useGeos(() => {
    const { w, d, h } = W.layout.building, L = floorLift(W.layout), O = 0.46, y1 = L + h - 0.05; const spouts: Spout[] = [], gut: Pz[] = [];
    // atrás baja hasta el terreno; a los costados, en Central, tira sobre la base de hormigón (que ahí sobresale más)
    for (const x of spoutSpots(w)) spouts.push({ x, z: -d / 2 - O, nx: 0, nz: -1, y0: 0.02, y1 });
    for (const s of [-1, 1] as const) { if (W.layout.showroom === s) continue; // el showroom va pegado a ese muro
      for (const z of spoutSpots(d, s > 0 ? [d / 2 - 5, -d / 2 + 6] : [])) spouts.push({ x: s * (w / 2 + O), z, nx: s, nz: 0, y0: L + 0.02, y1 }); // sin tapar las puertas cortafuego
      gut.push(sideGutter(s * (w / 2 + 0.46), L + h + 0.02, 0, d + 0.4)); }
    return { sp: piecesGeo(spoutPieces(spouts)), gut: piecesGeo({ boxes: gut }) };
  }, [W, g]);
  return open ? null : <Batch><Relief g={G.sp} color={SPOUT} /><Relief g={G.gut} color={GUTTER} /></Batch>;
});

/* ───────── Calles ───────── */
/* Cordón rebajado donde los camiones se suben a la vereda al doblar (medido sobre los recorridos; lo comprueba detail.test.ts). Un
 * camión de 18,6 m se abre antes de doblar: frente a un portón pisa la vereda propia (más larga hacia la punta por la que sale) y
 * también la de enfrente; en un cruce, la de enfrente. */
const CUT = { exit: 46, own: 20, across: 32, cross: 28 };
/** Medio hueco de portón que ninguna señal pisa: gateSpan nunca pasa de ±14 del eje. */
const GATE_KEEP = 14.6, STANDOFF = 0.7, ARM_OFF = 1.3;
export interface Run2 { /** eje a lo largo del que corre */ ax: 'x' | 'z'; a: number; b: number; /** borde de la calzada (en el otro eje) */ at: number; /** hacia dónde queda la vereda */ out: 1 | -1 }
const minus = (a: number, b: number, cuts: [number, number][]) => { const out: [number, number][] = []; let x = a; for (const [p, q] of [...cuts].sort((m, n) => m[0] - n[0])) { if (p > x) out.push([x, Math.min(p, b)]); x = Math.max(x, q); } if (x < b) out.push([x, b]); return out.filter(([p, q]) => q - p > 0.6); };
const gateCut = (gate: number, end: number, own: boolean): [number, number] => (!own ? [gate - CUT.across, gate + CUT.across] : end < gate ? [gate - CUT.exit, gate + CUT.own] : [gate - CUT.own, gate + CUT.exit]);
const armsOf = (plan: SitePlan) => plan.cross.flatMap(c => ([[-1, c.up], [1, c.down]] as const).filter(([, len]) => len > 12).map(([s, len]) => ({ c, s, len })));
/** Tramos de cordón: solo afuera de las murallas (adentro las calles son lisas y grises, pedido del usuario), cortados en cruces,
 *  rotondas y portones. */
export function curbRuns(plan: SitePlan, geo: Record<string, SiteGeo>): Run2[] {
  const { hw } = mainProf(plan), pave = roundPave(mainProf(plan)), e = enclosure(plan), arms = armsOf(plan), out: Run2[] = [], sites = Object.values(geo).filter(g => !g.head);
  const inside = (v: number, lo: number, hi: number) => v > lo - 0.8 && v < hi + 0.8; // con el espesor de la muralla
  for (const s of [-1, 1] as const) { const at = ROAD_Z + s * hw, r = Math.sqrt(pave * pave - hw * hw);
    out.push(...minus(plan.road.from, plan.road.to, [...arms.filter(a => a.s === s && !a.c.round).map(({ c }) => [c.x - CROSS_W / 2, c.x + CROSS_W / 2] as [number, number]), ...plan.cross.filter(c => c.round).map(c => [c.x - r, c.x + r] as [number, number]),
      ...arms.filter(a => a.s !== s && !a.c.round).map(({ c }) => [c.x - CUT.cross, c.x + CUT.cross] as [number, number]),
      ...sites.filter(g => g.street === 'main').map(g => gateCut(g.gate.x, g.end.x, g.n === s)), ...(e && inside(at, e.z0, e.z1) ? [[e.x0 - 0.8, e.x1 + 0.8] as [number, number]] : [])]).map(([a, b]) => ({ ax: 'x' as const, a, b, at, out: s }))); }
  for (const { c, s, len } of arms) for (const k of [-1, 1] as const) { const at = c.x + k * CROSS.hw, u0 = c.round ? Math.sqrt(pave * pave - (CROSS.hw + WALK) ** 2) + 0.4 : hw + WALK + 1.3, z = [ROAD_Z + s * u0, ROAD_Z + s * len].sort((a, b) => a - b);
    out.push(...minus(z[0], z[1], [...sites.filter(g => g.street === c.id).map(g => gateCut(g.gate.z, g.end.z, g.n === k)), ...(e && inside(at, e.x0, e.x1) ? [[e.z0 - 0.8, e.z1 + 0.8] as [number, number]] : [])]).map(([a, b]) => ({ ax: 'z' as const, a, b, at, out: k }))); }
  return out;
}
/** Sumideros: uno cada ~24 m de cordón, repartidos parejo dentro de cada tramo. */
const drainSpots = (runs: Run2[]) => runs.flatMap(r => { const L = r.b - r.a, n = L < 10 ? 0 : Math.max(1, Math.round(L / 24)); return Array.from({ length: n }, (_, i) => ({ r, u: r.a + (L * (i + 0.5)) / n })); });

export type SignKind = 'pare' | 'sentido';
export interface SignSpot { kind: SignKind; x: number; z: number; /** giro del poste: la placa mira hacia +z local */ ry: number }
/** Dónde van las señales (mundo). Mano derecha: cada una va en la vereda derecha del que la lee y mirándolo a él. "Pare" a la salida de
 *  cada portón y de cada transversal; "sentido" cada ~70 m de calle y al entrar a una transversal. Si el lugar no está libre se
 *  corre, y si no hay lugar no se pone. No lleva velocidad máxima: el sistema no tiene ese dato y no se inventa. */
export function signSpots(plan: SitePlan, geo: Record<string, SiteGeo>): SignSpot[] {
  const MP = mainProf(plan), { hw } = MP, pave = roundPave(MP), arms = armsOf(plan), sites = Object.values(geo), out: SignSpot[] = [];
  const props = (plan.props ?? []).map(p => ({ b: propBox(p), m: p.kind === 'fabrica' ? 4 : 1 })), sweep = turnSweep(plan), H = 0.45;
  const clear = (x: number, z: number) => {
    if (Math.abs(z - ROAD_Z) < hw + H && x > plan.road.from && x < plan.road.to) return false;
    if (arms.some(({ c, s, len }) => Math.abs(x - c.x) < CROSS.hw + H && s * (z - ROAD_Z) > 0 && s * (z - ROAD_Z) < len)) return false;
    if (plan.cross.some(c => c.round && Math.hypot(x - c.x, z - ROAD_Z) < pave + H)) return false;
    if (props.some(({ b, m }) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m)) return false;
    if (out.some(q => Math.hypot(q.x - x, q.z - z) < 8)) return false;
    if (sites.some(g => { const l = toLocal(g, { x, z, h: 0 }); return Math.abs(l.x - g.gx) < GATE_KEEP && l.z < g.rz && l.z > g.rz - g.prof.hw - 24; })) return false;
    const me = [{ x: x - H, z: z - H }, { x: x + H, z: z - H }, { x: x + H, z: z + H }, { x: x - H, z: z + H }]; return !sweep.some(p => polyHit(p, me));
  };
  const first = (kind: SignKind, ry: number, at: (i: number) => { x: number; z: number }, n: number) => { for (let i = 0; i < n; i++) { const q = at(i); if (clear(q.x, q.z)) { out.push({ kind, ...q, ry }); return; } } };
  // salida de los portones: a la derecha del que sale, pegada al lote. En la punta de una transversal no hay cruce, así que no lleva
  for (const g of sites) if (!g.head) first('pare', g.rot + Math.PI, i => { const q = toWorld(g, { x: g.gx - 15 - i, z: g.rz - g.prof.hw - WALK + 0.45, h: 0 }); return { x: q.x, z: q.z }; }, 8);
  for (const { c, s } of arms) { const far = c.round ? pave : hw + WALK;
    first('pare', s > 0 ? 0 : Math.PI, i => ({ x: c.x + s * (CROSS.hw + ARM_OFF), z: ROAD_Z + s * (far + 1 + i) }), 26);
    first('sentido', s > 0 ? Math.PI : 0, i => ({ x: c.x - s * (CROSS.hw + ARM_OFF), z: ROAD_Z + s * (far + 4 + i) }), 26); }
  // principal: solo donde hay cordón (afuera de las murallas y lejos de los giros), en el sentido de cada mano
  const runs = curbRuns(plan, geo).filter(r => r.ax === 'x');
  for (const d of [1, -1] as const) { const z = ROAD_Z + d * (hw + STANDOFF), x0 = d > 0 ? plan.road.from : plan.road.to, L = plan.road.to - plan.road.from; let last = -Infinity;
    for (let u = 22; u < L - 12; u += 2) { const x = x0 + d * u; if (u - last < 70 || !runs.some(r => r.out === d && x > r.a + 2 && x < r.b - 2) || !clear(x, z)) continue; out.push({ kind: 'sentido', x, z, ry: (-d * Math.PI) / 2 }); last = u; } }
  return out;
}
const oct = (r: number, z: number, back = false): Quad[] => { const v = Array.from({ length: 8 }, (_, i): V => { const a = ((i + 0.5) * Math.PI) / 4; return [Math.cos(a) * r, Math.sin(a) * r, z]; }); return [[0, 1, 2, 3], [0, 3, 4, 7], [4, 5, 6, 7]].map(q => (back ? [...q].reverse() : q).map(i => v[i]) as Quad); };
/** Caras de cada placa, centradas en la placa y de frente a +z. */
const FACES: Record<SignKind, { white: Quad[]; blue: Quad[]; back: Quad[] }> = {
  pare: { white: [...oct(0.38, 0.02), ...glyphs('PARE', 0.17, 0.05)], blue: oct(0.34, 0.035), back: oct(0.38, -0.01, true) },
  sentido: { white: [plate(0.7, 0.02), [[-0.05, -0.24, 0.05], [0.05, -0.24, 0.05], [0.05, 0.06, 0.05], [-0.05, 0.06, 0.05]], [[-0.17, 0.04, 0.05], [0.17, 0.04, 0.05], [0, 0.25, 0.05], [0, 0.25, 0.05]]], blue: [plate(0.62, 0.035)], back: [[...plate(0.7, -0.01)].reverse() as Quad] },
};
const SIGN_H = 2.4;

export const StreetDetail = memo(function StreetDetail({ plan, geo }: { plan: SitePlan; geo: Record<string, SiteGeo> }) {
  const G = useGeos(() => {
    const runs = curbRuns(plan, geo); const curb: Pz[] = runs.map(({ ax, a, b, at, out }) => { const c = at + out * 0.055, m = (a + b) / 2; // 0,15 de ancho: tapa el canto de la vereda y asoma 3 cm
      return ax === 'x' ? { p: [m, 0.105, c], s: [b - a, 0.21, 0.15] } : { p: [c, 0.105, m], s: [0.15, 0.21, b - a] }; });
    const dark: Quad[] = [], grate: Quad[] = [];
    for (const { r, u } of drainSpots(runs)) { const put = (du: number, lu: number, dv: number, lv: number, y: number) => { const v = r.at - r.out * dv; return r.ax === 'x' ? flat(u + du - lu / 2, u + du + lu / 2, v - lv / 2, v + lv / 2, y) : flat(v - lv / 2, v + lv / 2, u + du - lu / 2, u + du + lu / 2, y); };
      dark.push(put(0, 0.9, 0.22, 0.4, 0.045)); for (let i = 0; i < 5; i++) grate.push(put(-0.34 + i * 0.17, 0.08, 0.22, 0.32, 0.06)); }
    const tubes: Tube[] = [], white: Quad[] = [], blue: Quad[] = [], back: Quad[] = [];
    for (const { kind, x, z, ry } of signSpots(plan, geo)) { const co = Math.cos(ry), si = Math.sin(ry), F = FACES[kind];
      tubes.push({ x: x - si * 0.05, z: z - co * 0.05, y0: 0, y1: SIGN_H, r: 0.04 }); // el caño pasa por detrás de la placa
      const put = (qs: Quad[]) => qs.map(q => q.map(([a, b, c]) => [x + a * co + c * si, SIGN_H - 0.36 + b, z - a * si + c * co]) as Quad); white.push(...put(F.white)); blue.push(...put(F.blue)); back.push(...put(F.back)); }
    return { curb: piecesGeo({ boxes: curb }), dark: piecesGeo({ quads: dark }), grate: piecesGeo({ quads: grate }), post: piecesGeo({ tubes, quads: back }), white: piecesGeo({ quads: white }), blue: piecesGeo({ quads: blue }) };
  }, [plan, geo]);
  return <Batch>
    <Relief g={G.curb} color={CURB} /><Relief g={G.dark} color={DRAIN} /><Relief g={G.grate} color={GRATE} />
    <Relief g={G.post} color={POST} /><Relief g={G.white} color={WHITE} /><Relief g={G.blue} color={BLUE} />
  </Batch>;
});
