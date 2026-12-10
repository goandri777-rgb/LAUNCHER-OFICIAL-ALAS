/* Piezas low-poly de Polyfork (piloto, 10 dic 2026; licencia en public/models/polyfork/LEEME.md).
 *
 * Los GLB traen un color por vértice. Nuestro <Batch> fusiona por material y pinta los vértices con el color del
 * material, así que cada pieza se separa en una geometría por color y cada color se pasa a la paleta de la maqueta.
 * Resultado: se fusionan con el resto del depósito sin sumar llamadas de dibujo.
 * La carga es asíncrona y una sola vez por pieza (caché de módulo: geometrías estables = el Batch no se re-fusiona).
 * `?nopf` las apaga (vuelven las cajas de antes) para comparar. */
import { useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { stdMat } from './batch';

export const PF_ON = typeof location === 'undefined' || !new URLSearchParams(location.search).has('nopf');

export type PfName = 'dock-shelter' | 'dock-leveller' | 'dock-bumper' | 'pallet-floor-scale' | 'cantilever-rack' | 'lift2-body' | 'lift2-lift';
/* Montacargas LIFT2 (Descargas\MODELOS del usuario, 10 dic 2026; ver public/models/lift2/LEEME.md): convertido a GLB ya
 * en metros y con el origen de ForkliftModel, sin sus ruedas (van las nuestras, que ruedan y doblan). Cuerpo y carro
 * de horquillas separados: el carro sube con liftRef. */
const FL = { yellow: '#F7C21B', dark: '#2F3747', mast: '#3B4558', deck: '#4A5570', seat: '#1F2937', iron: '#2B3340' };
/** color original (sRGB) → color de la paleta; lo que no esté en la tabla usa `rest` */
const RECOLOR: Record<PfName, { map: Record<string, string>; rest: string }> = {
  // sello de muelle: lona gris pizarra (la de antes) con bandas amarillas
  'dock-shelter': { map: { '393432': '#55607A', 'dbb64c': '#F7C21B', '8b827a': '#6B7690', 'ede9e4': '#E5E7EB' }, rest: '#55607A' },
  // niveladora: chapa gris clara, marco de hormigón del andén, borde amarillo
  'dock-leveller': { map: { '4c5966': '#AEB8C7', '758593': '#C3CBD8', 'a0988d': '#D3DAE5', '56514a': '#8A94A6', 'dbb64c': '#F7C21B', '393432': '#1F2937' }, rest: '#AEB8C7' },
  // tope de goma: negro con placa gris
  'dock-bumper': { map: { '4c5966': '#1F2937', 'ded8d5': '#2B3445', 'a0988d': '#9CA3AF', '758593': '#6B7280' }, rest: '#1F2937' },
  // balanza de pallets: plataforma gris azulada, visor con pantalla
  'lift2-body': { map: { 'd99800': FL.yellow, '474747': FL.mast, '575757': FL.deck, '575759': FL.seat, '2e2e2e': FL.dark, '2e2d2a': FL.iron }, rest: FL.mast },
  'lift2-lift': { map: { '474747': FL.iron }, rest: FL.iron },
  // rack cantilever del acopio de caños: columnas y brazos azul de los racks, topes amarillos, cruces grises
  'cantilever-rack': { map: { '54769e': '#2F62D6', 'dcb74b': '#F7C21B', 'a1998e': '#9AA3B2', '36312e': '#1F2937' }, rest: '#2F62D6' },
  'pallet-floor-scale': { map: { '758593': '#9AA6B8', '4c5966': '#6B7690', '56514a': '#55607A', 'dbb64c': '#F7C21B', 'a0988d': '#AEB8C7', '393432': '#1F2937', 'e7e1db': '#E5E7EB', 'a64335': '#EF4444', 'ded8d5': '#E5E7EB', '49648c': '#3B5283' }, rest: '#9AA6B8' },
};

export interface PfPart { geo: THREE.BufferGeometry; color: string }
export interface PfModel { name: PfName; parts: PfPart[]; size: THREE.Vector3; /** centro original (antes de centrar) */ center: THREE.Vector3 }

const cache = new Map<PfName, PfModel | null>(); const subs = new Set<() => void>(); const started = new Set<PfName>();
const hex = (c: THREE.Color) => c.getHexString(); const col = new THREE.Color();

function build(name: PfName, root: THREE.Object3D): PfModel {
  root.updateWorldMatrix(true, true);
  const byColor = new Map<string, number[]>(); const norms = new Map<string, number[]>();
  const rc = RECOLOR[name];
  root.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld);
    const P = g.attributes.position, N = g.attributes.normal, Cc = g.attributes.color;
    for (let t = 0; t < P.count; t += 3) {
      // el color del triángulo es el de su primer vértice (las piezas son de colores planos por cara)
      if (Cc) col.setRGB(Cc.getX(t), Cc.getY(t), Cc.getZ(t), THREE.LinearSRGBColorSpace); else col.set('#ffffff');
      const to = rc.map[hex(col)] ?? rc.rest;
      let p = byColor.get(to), n = norms.get(to); if (!p) { p = []; n = []; byColor.set(to, p); norms.set(to, n); }
      for (let k = 0; k < 3; k++) { p.push(P.getX(t + k), P.getY(t + k), P.getZ(t + k)); if (N) n!.push(N.getX(t + k), N.getY(t + k), N.getZ(t + k)); }
    }
    g.dispose();
  });
  const parts: PfPart[] = []; const box = new THREE.Box3();
  for (const [color, p] of byColor) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const n = norms.get(color)!; if (n.length === p.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); else geo.computeVertexNormals();
    geo.computeBoundingBox(); box.union(geo.boundingBox!); parts.push({ geo, color });
  }
  // centrada en su caja: se coloca por centro y medida, como un <Box>
  const c = box.getCenter(new THREE.Vector3()); for (const x of parts) { x.geo.translate(-c.x, -c.y, -c.z); x.geo.computeBoundingSphere(); }
  return { name, parts, size: box.getSize(new THREE.Vector3()), center: c };
}

function load(name: PfName) {
  if (started.has(name)) return; started.add(name);
  new GLTFLoader().load(`${import.meta.env.BASE_URL}models/${name.startsWith('lift2-') ? 'lift2' : 'polyfork'}/${name}.glb`,
    g => { cache.set(name, build(name, g.scene)); subs.forEach(f => f()); },
    undefined,
    () => { cache.set(name, null); subs.forEach(f => f()); }); // sin archivo: quedan las cajas de antes
}

/** Modelo listo (o null mientras carga / si falló). */
export function usePf(name: PfName): PfModel | null {
  if (PF_ON) load(name);
  return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => (PF_ON ? cache.get(name) ?? null : null));
}

/** Pieza colocada como un <Box>: centro `p`, medida `s` en los ejes del modelo (estira sin espejar) y giro `rot`. */
export function PfPiece({ m, p, s, rot, cast = false, swap }: { m: PfModel; p: [number, number, number]; s: [number, number, number]; rot?: [number, number, number]; cast?: boolean; /** cambia colores de la paleta (p. ej. topes amarillos) */ swap?: Record<string, string> }) {
  return <group position={p} rotation={rot} userData={{ pf: m.name }}>
    <group scale={[s[0] / m.size.x, s[1] / m.size.y, s[2] / m.size.z]}>
      {m.parts.map(x => <mesh key={x.color} geometry={x.geo} material={stdMat({ color: swap?.[x.color] ?? x.color, rough: 0.8 })} castShadow={cast} receiveShadow />)}
    </group>
  </group>;
}
