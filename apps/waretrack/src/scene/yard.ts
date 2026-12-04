/* Geometría del patio y física simple de manejo de los camiones (solo se usa en la simulación DEMO).
 *
 * Cómo se mueve un camión de verdad y cómo lo representamos:
 *  - El punto que sigue el recorrido es el EJE TRASERO (pivote real de un camión al girar): así la trompa abre
 *    la curva y la cola acompaña por dentro, sin "patinar" de costado.
 *  - La velocidad es física: acelera, va a velocidad de crucero y frena hasta detenerse (perfil trapezoidal).
 *    En la calle va más rápido, en la curva y el patio más despacio, y marcha atrás muy despacio.
 *  - La duración de cada tramo sale del largo del recorrido, no de un número fijo: todos los camiones
 *    se mueven a la misma velocidad, vayan al muelle 1 o al 6.
 * Coordenadas: las del depósito (origen = centro del edificio). La calle queda frente al portón. */
import * as THREE from 'three';
import type { Dataset, Warehouse } from '../domain/types';
import { dockX } from './layout';

export const ROAD_Z = 62; export const LANE = 2.6;
/** Escala de maqueta: vehículos y pallets del exterior un poco más grandes que el edificio (estilo diorama). */
export const TOY = 1.2;
export const gateX = (W: Warehouse) => W.layout.yard.w / 2 - 9;
/** Frente del patio (línea del cerco y del portón). */
export const yardFront = (W: Warehouse) => W.layout.building.d / 2 + W.layout.yard.d;
/** Centro de la calle en coordenadas del depósito (los depósitos se ubican con el portón a 8,5 de la calle). */
export const roadZ = (W: Warehouse) => yardFront(W) + 8.5;

/** Ubicación de cada depósito en el mapa: uno al lado del otro sobre la misma calle, con el portón a 8,5 de ella. */
export function sitePositions(ds: Pick<Dataset, 'warehouses'>): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  ds.warehouses.forEach((w, i) => {
    const { building: b, yard } = w.layout; const z = ROAD_Z - 8.5 - (b.d / 2 + yard.d);
    out[w.id] = [i === 0 ? -(b.w / 2 + 25) : b.w / 2 + 25 + (i - 1) * (b.w + 60), z];
  });
  return out;
}
/** Fin de la calle dibujada (la calle mide 560 de punta a punta). Los camiones entran y salen del mapa
 *  por ahí, nunca a mitad de calle. Cada depósito usa SU extremo (el más cercano), así sus camiones no
 *  pasan por delante del otro depósito. */
export const EDGE = 272;
export const sideOf = (ox: number) => (ox < 0 ? -1 : 1);

/** Medidas del camión desde la cola: eje trasero (pivote) y frente del paragolpes, ya a escala de maqueta. */
export const AXLE = 2.15 * TOY, FRONT = 9.3 * TOY;
/** Velocidades en unidades de escena por segundo y aceleración (la misma para frenar). */
export const SPEED = { road: 11, turn: 3.0, yard: 3.2, reverse: 1.25, acc: 2.0 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/* ───────── Perfil de velocidad ───────── */
export interface Prof { T: number; len: number; s: (t: number) => number; v: (t: number) => number }
/** Recorre `len` saliendo a v0, con tope vm, y llegando a v1 (acelera / crucero / frena). */
export function prof(len: number, v0: number, vm: number, v1: number, a = SPEED.acc): Prof {
  len = Math.max(len, 1e-3);
  const vp = Math.min(vm, Math.sqrt(Math.max(0, (2 * a * len + v0 * v0 + v1 * v1) / 2)));
  if (vp < Math.max(v0, v1) - 1e-6) { // tramo corto: la velocidad pasa de v0 a v1 en forma pareja
    const T = (2 * len) / Math.max(1e-3, v0 + v1), acc = (v1 - v0) / T;
    return { T, len, s: t => { const x = clamp(t, 0, T); return v0 * x + (acc * x * x) / 2; }, v: t => v0 + acc * clamp(t, 0, T) };
  }
  const t1 = (vp - v0) / a, d1 = (vp * vp - v0 * v0) / (2 * a), t3 = (vp - v1) / a, d3 = (vp * vp - v1 * v1) / (2 * a);
  const d2 = Math.max(0, len - d1 - d3), t2 = d2 / vp, T = t1 + t2 + t3;
  return {
    T, len,
    s: t => { if (t <= 0) return 0; if (t >= T) return len; if (t < t1) return v0 * t + (a * t * t) / 2; if (t < t1 + t2) return d1 + vp * (t - t1); const u = t - t1 - t2; return Math.min(len, d1 + d2 + vp * u - (a * u * u) / 2); },
    v: t => (t <= 0 ? v0 : t >= T ? v1 : t < t1 ? v0 + a * t : t < t1 + t2 ? vp : vp - a * (t - t1 - t2)),
  };
}
/** Varios tramos seguidos (p. ej. calle rápida + curva lenta). */
export interface Run { T: number; len: number; parts: { p: Prof; s0: number; t0: number }[] }
export function chain(...ps: Prof[]): Run {
  let s0 = 0, t0 = 0; const parts = ps.map(p => { const r = { p, s0, t0 }; s0 += p.len; t0 += p.T; return r; });
  return { T: t0, len: s0, parts };
}
export function runAt(r: Run, t: number) {
  const last = r.parts[r.parts.length - 1];
  for (const x of r.parts) if (t < x.t0 + x.p.T || x === last) { const u = t - x.t0; return { s: x.s0 + x.p.s(u), v: x.p.v(u) }; }
  return { s: r.len, v: 0 };
}
/** Primer instante en que el recorrido alcanza la distancia s (búsqueda binaria). */
export function timeAt(r: Run, s: number) { let a = 0, b = r.T; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (runAt(r, m).s < s) a = m; else b = m; } return b; }

/* ───────── Recorridos de cada muelle ───────── */
export interface Path { c: THREE.Curve<THREE.Vector3>; len: number }
const mk = (c: THREE.Curve<THREE.Vector3>): Path => ({ c, len: c.getLength() });
export interface DockRoute {
  arrive: Path; back: Path; depart: Path;
  /** distancia (sobre `arrive`) donde el frente queda ante la barrera del portón */ sGate: number;
  /** llegada: calle + curva hasta la barrera */ rIn: Run;
  /** de la barrera al punto de maniobra */ rEnter: Run;
  /** marcha atrás hasta el muelle */ rBack: Run;
  /** salida: patio + calle */ rOut: Run;
  /** segundos de la salida en que la cola ya dejó el patio (el patio queda libre) */ tClear: number;
  /** segundos de la salida en que el camión entero ya dejó la boca del portón (ya va por la calle) */ tMouth: number;
  /** segundos del ingreso en que la cola ya pasó la barrera (la barrera queda libre) */ tGate: number;
  /** distancia (sobre `arrive`/`depart`) a la que el camión termina de entrar / empieza a salir del mapa */ fade: number;
}
const V = (x: number, z: number) => new THREE.Vector3(x, 0, z);
/** Primer punto del recorrido que cumple la condición (muestreo fino por distancia). */
function firstS(p: Path, ok: (pt: THREE.Vector3, tg: THREE.Vector3) => boolean, from = 0) {
  for (let i = 0; i <= 600; i++) { const s = from + ((p.len - from) * i) / 600; const u = s / p.len; if (ok(p.c.getPointAt(u), p.c.getTangentAt(u))) return s; }
  return p.len;
}

const cache = new WeakMap<Warehouse, Map<string, DockRoute>>();
/** Recorridos del muelle `dock` (0-based) del depósito ubicado en x = ox. Se calculan una vez.
 *  Mano derecha: el que viene hacia el portón usa el carril del lado del depósito si llega desde +x. */
export function dockRoute(W: Warehouse, dock: number, ox = 0): DockRoute {
  let m = cache.get(W); if (!m) cache.set(W, (m = new Map()));
  const key = dock + ':' + ox; const hit = m.get(key); if (hit) return hit;
  const b = W.layout.building; const gx = gateX(W), yf = yardFront(W), rz = roadZ(W);
  const sg = sideOf(ox), far = sg * EDGE - ox; // extremo de la calle de este depósito, en coordenadas locales
  const laneIn = rz - sg * LANE, laneOut = rz + sg * LANE;
  const dx = dockX(W.layout, dock); const s = Math.sign(gx - dx) || 1;
  // eje trasero con la cola apoyada en el muelle / en el punto de maniobra
  const D = V(dx, b.d / 2 + 1.95 + AXLE), P = V(dx + s * 1.2, b.d / 2 + 18 + AXLE);
  const arrive = mk(new THREE.CatmullRomCurve3([V(far, laneIn), V(gx + sg * 16, laneIn), V(gx + sg * 3.2, rz - 4.7), V(gx, rz - 9), V(gx - 0.5, yf - 3), V(dx + s * 8, b.d / 2 + 15), P], false, 'centripetal', 0.5));
  // marcha atrás: sale en la dirección contraria a la que llegó y termina derecho contra el muelle
  const tP = arrive.c.getTangentAt(1); const back = mk(new THREE.CubicBezierCurve3(P.clone(), P.clone().addScaledVector(tP, -6), D.clone().add(V(0, 7)), D.clone()));
  const depart = mk(new THREE.CatmullRomCurve3([D.clone(), V(dx, b.d / 2 + 13), V(dx + s * 3, b.d / 2 + 19), V(gx - 2, yf - 3), V(gx, rz - 9), V(gx + sg * 4.5, laneOut > rz ? rz - 1 : rz - 3.6), V(gx + sg * 18, laneOut), V(far, laneOut)], false, 'centripetal', 0.5));

  const reach = FRONT - AXLE;
  const sTurn = firstS(arrive, pt => pt.x <= gx + 16);
  const sGate = firstS(arrive, (pt, tg) => pt.z + tg.z * reach <= yf + 0.9, sTurn); // frente frente a la barrera
  const rIn = chain(prof(sTurn, SPEED.road, SPEED.road, SPEED.turn), prof(sGate - sTurn, SPEED.turn, SPEED.turn, 0));
  const rEnter = chain(prof(arrive.len - sGate, 0, SPEED.yard, 0));
  const rBack = chain(prof(back.len, 0, SPEED.reverse, 0, 1.2));
  const sOut = firstS(depart, pt => pt.z >= rz - 9); // pasa el portón
  const rOut = chain(prof(sOut, 0, SPEED.yard, SPEED.turn), prof(depart.len - sOut, SPEED.turn, SPEED.road, SPEED.road));
  const sClear = firstS(depart, (pt, tg) => pt.z - tg.z * AXLE >= yf + 1.5, sOut * 0.5); // la cola salió del patio
  const sMouth = firstS(depart, (pt, tg) => { const h = Math.atan2(tg.x, tg.z); const tx = pt.x - Math.sin(h) * AXLE; return sg * (tx - gx) >= 7; }, sOut);
  const sGateIn = firstS(arrive, (pt, tg) => pt.z - tg.z * AXLE <= yf - 1, sGate); // la cola pasó la barrera
  const r: DockRoute = { arrive, back, depart, sGate, rIn, rEnter, rBack, rOut, tClear: timeAt(rOut, sClear), tMouth: timeAt(rOut, sMouth), tGate: timeAt(rEnter, sGateIn - sGate), fade: 14 };
  m.set(key, r); return r;
}

/* ───────── Pose del camión ───────── */
export interface Pose { x: number; z: number; h: number }
/** Ubica el camión con el eje trasero en la distancia s del recorrido. reverse = marcha atrás (mira al revés). */
export function poseOn(p: Path, s: number, reverse = false): Pose {
  const u = clamp(s / p.len, 0, 1); const pt = p.c.getPointAt(u), tg = p.c.getTangentAt(u);
  const h = reverse ? Math.atan2(-tg.x, -tg.z) : Math.atan2(tg.x, tg.z);
  return { x: pt.x - Math.sin(h) * AXLE, z: pt.z - Math.cos(h) * AXLE, h }; // el modelo tiene el origen en la cola
}
/** Hacia dónde dobla en los próximos metros: +1 / -1 (lado +x / -x del camión) o 0 si va derecho. */
export function turnAhead(p: Path, s: number, ahead = 9) {
  const h1 = poseOn(p, s).h, h2 = poseOn(p, Math.min(p.len, s + ahead)).h; const d = wrap(h2 - h1);
  return Math.abs(d) > 0.22 ? Math.sign(d) : 0;
}

/* ───────── Traslados entre depósitos (coordenadas del mundo) ───────── */
export interface TransitRoute {
  path: Path;
  /** de adentro del portón de origen hasta la barrera del destino */ rDrive: Run;
  /** de la barrera del destino hacia adentro (ahí se pierde de vista) */ rEnter: Run;
  sGate: number; /** salida: la cola dejó el patio de origen */ tClear: number; /** salida: ya está en la calle */ tMouth: number;
  /** ingreso: la cola pasó la barrera de destino */ tGate: number;
}
const tcache = new Map<string, TransitRoute>();
/** xO / xD = x del portón de origen y de destino en el mundo. Mano derecha según el sentido del viaje. */
export function transitRoute(xO: number, xD: number): TransitRoute {
  const key = xO + '>' + xD; const hit = tcache.get(key); if (hit) return hit;
  const dir = Math.sign(xD - xO) || 1, rz = ROAD_Z, yf = rz - 8.5, lane = rz + dir * LANE;
  const path = mk(new THREE.CatmullRomCurve3([V(xO, yf - 5), V(xO, rz - 7), V(xO + dir * 4.5, lane > rz ? rz - 1 : rz - 3.6), V(xO + dir * 18, lane),
    V(xD - dir * 16, lane), V(xD - dir * 3.2, rz - 4.7), V(xD, rz - 9), V(xD, yf - 3), V(xD, yf - 6)], false, 'centripetal', 0.5));
  const reach = FRONT - AXLE;
  const sRoad = firstS(path, pt => dir * (pt.x - xO) >= 18), sEnd = firstS(path, pt => dir * (pt.x - (xD - dir * 16)) >= 0, sRoad);
  const sGate = firstS(path, (pt, tg) => tg.z < -0.5 && pt.z + tg.z * reach <= yf + 0.9, sEnd);
  const rDrive = chain(prof(sRoad, 0, SPEED.turn, SPEED.turn), prof(sEnd - sRoad, SPEED.turn, SPEED.road, SPEED.turn), prof(sGate - sEnd, SPEED.turn, SPEED.turn, 0));
  const rEnter = chain(prof(path.len - sGate, 0, SPEED.yard, SPEED.yard * 0.7));
  const tail = (sv: number) => poseOn(path, sv);
  let sC = 0; for (; sC < sRoad; sC += 0.2) if (tail(sC).z >= yf + 1.5) break;
  let sM = sC; for (; sM < sEnd; sM += 0.2) if (dir * (tail(sM).x - xO) >= 7) break;
  let sG = sGate; for (; sG < path.len; sG += 0.2) if (tail(sG).z <= yf - 1) break;
  const r: TransitRoute = { path, rDrive, rEnter, sGate, tClear: timeAt(rDrive, sC), tMouth: timeAt(rDrive, sM), tGate: timeAt(rEnter, Math.min(sG, path.len) - sGate) };
  tcache.set(key, r); return r;
}
