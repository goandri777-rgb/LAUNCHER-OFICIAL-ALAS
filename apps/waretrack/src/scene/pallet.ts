/* Pallet de madera y cajas de cartón (pedido del usuario, 10 dic 2026: "el modelo 3D de los pallets hacé así", con una
 * foto de un pallet de tacos con cajas kraft). Tema juguete: sin texturas, el detalle va en relieve real:
 *   pallet = 5 tablas arriba, 9 tacos y 3 tablas abajo (se ven las entradas de la horquilla);
 *   caja  = cuerpo liso, agarraderas caladas en los cuatro lados y cinta sobre la tapa.
 * Las piezas se describen una sola vez y sirven para el modelo suelto (<Batch>) y para las instancias (geometría única
 * con colores por vértice que multiplican el color de cada instancia). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type V3 = [number, number, number];
/** pieza: centro y tamaño; `k` = tono relativo al color de la pieza (1 = igual, <1 más oscuro) */
export interface Part { p: V3; s: V3; k: number }

/** Medidas reales del pallet (m): 1,2 × 1,0 y 0,144 de alto. Origen en el centro, apoyado en y = 0. */
export const PALLET = { w: 1.2, d: 1.0, h: 0.144 };
const T = 0.022, B = 0.145; // espesor de tabla y ancho de tabla/taco
export const PALLET_PARTS: Part[] = (() => {
  const out: Part[] = []; const zs = [-(PALLET.d - B) / 2, 0, (PALLET.d - B) / 2], xs = [-(PALLET.w - B) / 2, 0, (PALLET.w - B) / 2];
  // tablas de arriba (a lo largo): las de los bordes y la del medio anchas, dos angostas entre medio
  for (const [z, w] of [[zs[0], B], [-0.2125, 0.1], [0, B], [0.2125, 0.1], [zs[2], B]] as const) out.push({ p: [0, PALLET.h - T / 2, z], s: [PALLET.w, T, w], k: 1 });
  // tacos
  for (const x of xs) for (const z of zs) out.push({ p: [x, T + (PALLET.h - 2 * T) / 2, z], s: [B, PALLET.h - 2 * T, B], k: 0.84 });
  // tablas de abajo
  for (const z of zs) out.push({ p: [0, T / 2, z], s: [PALLET.w, T, B], k: 0.92 });
  return out;
})();

/** Caja en unidades de una caja de 1 × 1 × 1 centrada (se escala a la medida de cada caja). */
export const CARTON_PARTS: Part[] = (() => {
  const out: Part[] = [{ p: [0, 0, 0], s: [1, 1, 1], k: 1 }];
  const hy = 0.29, hh = 0.085, hl = 0.3, e = 0.008; // agarradera: altura, alto, largo y cuánto sobresale
  for (const z of [-1, 1]) out.push({ p: [0, hy, z * (0.5 + e / 2 - 0.002)], s: [hl, hh, e], k: 0.22 });
  for (const x of [-1, 1]) out.push({ p: [x * (0.5 + e / 2 - 0.002), hy, 0], s: [e, hh, hl], k: 0.22 });
  // cinta: tira a lo largo de la tapa que baja un poco por los dos frentes
  out.push({ p: [0, 0.5 + 0.004, 0], s: [1.004, 0.008, 0.16], k: 1.12 });
  for (const x of [-1, 1]) out.push({ p: [x * (0.5 + 0.004), 0.42, 0], s: [0.008, 0.16, 0.16], k: 1.12 });
  return out;
})();

/** Geometría única (para instancias) normalizada a una caja de 1 × 1 × 1 centrada, con el tono en el color por vértice. */
function build(parts: Part[], size: V3, base: V3) {
  const gs = parts.map(q => {
    const s = [q.s[0] / size[0], q.s[1] / size[1], q.s[2] / size[2]], p = [(q.p[0] - base[0]) / size[0], (q.p[1] - base[1]) / size[1], (q.p[2] - base[2]) / size[2]];
    // piezas finitas (agarraderas, cinta): un solo plano en la cara de afuera (4 vértices en vez de 24: hay miles de cajas)
    const thin = q.s.findIndex(v => v <= 0.01); let g: THREE.BufferGeometry;
    if (thin >= 0) {
      const sg = Math.sign(q.p[thin]) || 1; p[thin] += sg * s[thin] / 2;
      if (thin === 0) g = new THREE.PlaneGeometry(s[2], s[1]).rotateY(sg * Math.PI / 2);
      else if (thin === 1) g = new THREE.PlaneGeometry(s[0], s[2]).rotateX(-sg * Math.PI / 2);
      else g = new THREE.PlaneGeometry(s[0], s[1]).rotateY(sg > 0 ? 0 : Math.PI);
      g = g.toNonIndexed();
    } else g = new THREE.BoxGeometry(s[0], s[1], s[2]).toNonIndexed();
    g.translate(p[0], p[1], p[2]);
    const n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(q.k), 3));
    return g;
  });
  const m = mergeGeometries(gs, false)!; gs.forEach(g => g.dispose()); m.computeBoundingSphere(); return m;
}
/** Pallet para instancias: escalar a (ancho, 0,144, fondo) con el centro a 0,072 del piso. */
export const PALLET_GEO = build(PALLET_PARTS, [PALLET.w, PALLET.h, PALLET.d], [0, PALLET.h / 2, 0]);
/** Caja para instancias: escalar a su medida, como una caja común. */
export const CARTON_GEO = build(CARTON_PARTS, [1, 1, 1], [0, 0, 0]);
