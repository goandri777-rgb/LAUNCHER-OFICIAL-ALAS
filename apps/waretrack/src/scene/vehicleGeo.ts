/* Geometrías de vehículos con relieve real (pedido del usuario, 10 dic 2026: "mejores modelos del montacargas y de los
 * camiones"). Estilo maqueta: sin texturas, la forma la dan perfiles laterales extruidos con bordes redondeados (cabina
 * con parabrisas inclinado y pasarruedas, cuerpo del autoelevador con contrapeso, piso del operador y pasarruedas) y
 * cubiertas con hombro redondeado. Todo en caché: una geometría por forma, compartida por todos los vehículos.
 * Unidades del modelo (los vehículos se escalan TOY). */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const cache = new Map<string, THREE.BufferGeometry>();
const once = (k: string, f: () => THREE.BufferGeometry) => { let g = cache.get(k); if (!g) { g = f(); cache.set(k, g); } return g; };

/** Extruye un perfil lateral (x = z del vehículo, y = altura) a lo ancho (eje x del vehículo), centrado en x = 0.
 *  El bisel agranda el contorno `b` hacia afuera: los perfiles se dibujan `b` hacia adentro. */
function side(shape: THREE.Shape, width: number, b: number, seg = 7) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: seg });
  g.rotateY(-Math.PI / 2); g.translate((width - 2 * b) / 2, 0, 0);
  g.deleteAttribute('uv'); const m = mergeVertices(g, 1e-4); g.dispose(); m.computeVertexNormals(); return m;
}

/* ───────── Cabina de camión (cabina sobre motor) ─────────
 * Origen = eje delantero en el piso (el grupo de la cabina de los tres camiones está en z 7,85). Frente en z 1,12,
 * espalda en z −1,10, piso de cabina 0,98, techo 3,52, ancho 2,45; pasarruedas sobre la rueda delantera (z 0,05). */
export const CAB = { front: 1.12, back: -1.1, roof: 3.52, w: 2.45, b: 0.08 };
/** Parabrisas: tramo inclinado del perfil (z, y) de abajo a arriba, ya con el bisel. */
export const WS = { z0: 0.96, y0: 2.32, z1: 0.82, y1: 3.22 };
export const cabGeo = () => once('cab', () => {
  const s = new THREE.Shape(), ar = 0.76, ay = 0.56, az = 0.05, y0 = 1.06; // ar: pasarruedas (queda 0,68 con el bisel)
  const a0 = Math.asin((y0 - ay) / ar);
  s.moveTo(-1.02, y0); s.lineTo(az - Math.cos(a0) * ar, y0);
  s.absarc(az, ay, ar, Math.PI - a0, a0, true);
  s.lineTo(0.98, y0); s.quadraticCurveTo(1.04, y0, 1.04, y0 + 0.08);
  s.lineTo(1.04, 2.2); s.lineTo(WS.z0, WS.y0); s.lineTo(WS.z1, WS.y1);
  s.quadraticCurveTo(0.74, 3.44, 0.5, 3.44); s.lineTo(-0.84, 3.44); s.quadraticCurveTo(-1.02, 3.44, -1.02, 3.26);
  s.lineTo(-1.02, y0);
  return side(s, CAB.w, CAB.b);
});
/** Deflector de techo (furgón y carpa): sube del techo de la cabina a la altura de la caja. */
export const deflectorGeo = (top: number) => once('defl' + top, () => {
  const s = new THREE.Shape(), y = CAB.roof - 0.06, h = top - 0.05;
  s.moveTo(0.35, y); s.lineTo(-1.04, y); s.lineTo(-1.04, h); s.lineTo(-0.7, h);
  s.quadraticCurveTo(-0.1, h - 0.05, 0.35, y);
  return side(s, 2.3, 0.05);
});

/* ───────── Autoelevador ─────────
 * Origen = centro del chasis, horquillas hacia +z. Ruedas delanteras (tracción) z 0,55 r 0,33; traseras (dirección)
 * z −0,895 r 0,27. Cuerpo: pasarruedas, piso del operador abierto a los costados, capó del motor (bajo el asiento). */
export const FK = { w: 1.16, front: 0.82, hood: 1.12, floor: 0.8, cwz: -0.86 };
export const forkBodyGeo = () => once('fkbody', () => {
  const s = new THREE.Shape(), b = 0.05, x0 = FK.cwz + b; // perfil hacia adentro del bisel
  const ra = 0.36, rz = -0.895, ry = 0.27, fa = 0.4, fz = 0.55, fy = 0.33, zf = FK.front - b;
  const t0 = Math.acos((x0 - rz) / ra), fe = Math.acos((zf - fz) / fa);
  s.moveTo(x0, ry + ra * Math.sin(t0));
  s.absarc(rz, ry, ra, t0, 0, true); // pasarruedas trasero (lo que queda delante del contrapeso)
  s.lineTo(fz - fa, ry); s.lineTo(fz - fa, fy);
  s.absarc(fz, fy, fa, Math.PI, fe, true); // pasarruedas delantero, hasta el frente
  s.lineTo(zf, 0.98); s.quadraticCurveTo(zf, 1.0, zf - 0.1, 1.0);
  s.lineTo(0.46, 1.0); s.lineTo(0.42, FK.floor - b); s.lineTo(-0.1, FK.floor - b); // tablero y piso del operador
  s.lineTo(-0.14, FK.hood - b - 0.04); s.quadraticCurveTo(-0.14, FK.hood - b, -0.2, FK.hood - b); // capó (asiento)
  s.lineTo(x0, FK.hood - b); s.lineTo(x0, ry + ra * Math.sin(t0));
  return side(s, FK.w, b);
});
/** Contrapeso: bloque trasero redondeado con el pasarruedas trasero (frente del contrapeso = FK.cwz). */
export const FK_CW_TOP = 1.24;
export const forkCwGeo = () => once('fkcw', () => {
  const s = new THREE.Shape(), b = 0.06, ra = 0.36, rz = -0.895, ry = 0.27, x1 = FK.cwz - b, x0 = -1.34 + b, top = FK_CW_TOP - b;
  const t1 = Math.acos((x1 - rz) / ra), t0 = Math.PI - Math.asin((0.33 - ry) / ra);
  s.moveTo(x1, ry + ra * Math.sin(t1)); s.lineTo(x1, top); s.lineTo(x0 + 0.18, top);
  s.quadraticCurveTo(x0, top, x0, top - 0.2); s.lineTo(x0, 0.4); s.quadraticCurveTo(x0, 0.33, rz + ra * Math.cos(t0), 0.33);
  s.absarc(rz, ry, ra, t0, t1, true);
  return side(s, FK.w + 0.04, b);
});

/* ───────── Cubiertas ─────────
 * Perfil (radio, eje) de una cubierta con hombros redondeados, para LatheGeometry (eje de giro = y; las ruedas lo
 * rotan a x). Flanco plano hasta 0,6 r: la llanta tapa el centro. */
export function tireProfile(r: number, w: number): [number, number][] {
  const b = Math.min(0.13 * r / 0.56, w * 0.3);
  return [[r * 0.58, -w / 2], [r - b, -w / 2], [r - b * 0.2, -w / 2 + b * 0.45], [r, -w / 2 + b], [r, w / 2 - b], [r - b * 0.2, w / 2 - b * 0.45], [r - b, w / 2], [r * 0.58, w / 2]];
}
