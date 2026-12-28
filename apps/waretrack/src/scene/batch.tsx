/* Rendimiento: materiales y geometrías compartidos + fusión de mallas estáticas.
 *
 * Antes cada pieza (<Box>, <Cyl>…) creaba su propia geometría y su propio material: un camión eran ~70
 * mallas = ~70 llamadas de dibujo (y otras tantas en el pase de sombras). Ahora:
 *  - stdMat() devuelve UN material por combinación de color/textura/rugosidad (caché global).
 *  - Las cajas y cilindros usan una geometría unitaria escalada (caché global).
 *  - <Batch> fusiona, una vez, todas las mallas estáticas de su contenido en UNA malla por material.
 *    Las piezas originales quedan ocultas pero siguen recibiendo los clics (three no filtra por
 *    visibilidad al hacer raycast), así la selección sigue funcionando igual.
 *    Lo que se anima por su cuenta (portones, horquillas, selección) se marca con userData.noMerge
 *    o tiene su propio <Batch> interno.
 *  Si el contenido cambia (otra cantidad de muelles, interior/exterior, puertas del camión), se vuelve a fusionar. */
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { unitTex } from './textures';

export type MP = { color?: string; map?: THREE.Texture | null; rough?: number; metal?: number; emissive?: string; /** color con que se enciende solo de noche (ventanas) */ glow?: string; opacity?: number; side?: THREE.Side; polygonOffset?: boolean };
const mats = new Map<string, THREE.MeshStandardMaterial>();
/* Sin mapa de entorno (calidad baja/media) los metales se verían negros: se atenúa el metal de todos los materiales. */
let metalK = 1;
export function setMetalScale(k: number) { metalK = k; for (const m of [...mats.values(), ...vcMats.values()]) m.metalness = (m.userData.m0 as number) * k; }
/* Modo noche: faros, luces traseras y luces de muelle brillan más. Se escala la emisión de todos los
 * materiales (los de las piezas y los fusionados); userData.e0 guarda la intensidad de día. */
let emisK = 1, glowK = 0;
/** k: brillo de lo que emite siempre · glow: 0 a 1, luz de las ventanas (n0 = intensidad plena, solo de noche) */
export function setEmissiveScale(k: number, glow = 0) {
  if (Math.abs(k - emisK) < 1e-3 && Math.abs(glow - glowK) < 1e-3) return; emisK = k; glowK = glow;
  for (const m of [...mats.values(), ...vcMats.values(), ...lamVc.values()]) { const e0 = m.userData.e0 as number | undefined; if (e0) m.emissiveIntensity = e0 * k; else if (m.userData.n0) m.emissiveIntensity = (m.userData.n0 as number) * glow; }
}
/* Estilo maqueta (5 dic 2026): todo mate o apenas satinado y sin reflejos metálicos, para que ningún modelo se
 * vea fotorrealista. Se aplica acá, en el único lugar donde se crean los materiales, así vale para toda la escena. */
/* 9 dic 2026 (estilo diorama animado, referencia WareTrack): satinado suave, sin metal ni reflejos duros. */
const GLOW = 0.85;
export const TOY_ROUGH = 0.62, TOY_METAL = 0;
export function stdMat({ color = '#FFFFFF', map = null, rough = 0.6, metal = 0.02, emissive, glow, opacity, side, polygonOffset }: MP) {
  rough = Math.max(rough, TOY_ROUGH); metal = Math.min(metal, TOY_METAL);
  const key = `${color}|${map?.uuid ?? ''}|${rough}|${metal}|${emissive ?? ''}|${glow ?? ''}|${opacity ?? ''}|${side ?? ''}|${polygonOffset ? 1 : 0}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, map, roughness: rough, metalness: metal * metalK, emissive: emissive ?? glow ?? '#000000', emissiveIntensity: emissive ? 1.1 * emisK : glow ? GLOW * glowK : 0, transparent: opacity !== undefined, opacity: opacity ?? 1, side: side ?? THREE.FrontSide });
    m.userData.m0 = metal; m.userData.e0 = emissive ? 1.1 : 0; m.userData.n0 = !emissive && glow ? GLOW : 0; if (opacity !== undefined) m.depthWrite = opacity > 0.9;
    if (polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
    mats.set(key, m);
  }
  return m;
}
/** Material mate barato (Lambert) para superficies grandes: piso, patio, calles. Son la mayoría de los píxeles. */
const lams = new Map<string, THREE.MeshLambertMaterial>();
export function lamMat(color: string, map: THREE.Texture | null = null) { const k = color + '|' + (map?.uuid ?? ''); let m = lams.get(k); if (!m) { m = new THREE.MeshLambertMaterial({ color, map }); lams.set(k, m); } return m; }
const basics = new Map<string, THREE.MeshBasicMaterial>();
export function basicMat(color: string, opts: { map?: THREE.Texture; opacity?: number } = {}) {
  const key = `${color}|${opts.map?.uuid ?? ''}|${opts.opacity ?? ''}`;
  let m = basics.get(key);
  if (!m) { m = new THREE.MeshBasicMaterial({ color, map: opts.map ?? null, transparent: opts.opacity !== undefined || !!opts.map, opacity: opts.opacity ?? 1, depthWrite: !(opts.opacity !== undefined || opts.map) }); basics.set(key, m); }
  return m;
}

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
export const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
const cyls = new Map<number, THREE.CylinderGeometry>();
/** Cilindro de radio 1 y alto 1 (se escala con [r, h, r]). */
export function unitCyl(seg: number) { let g = cyls.get(seg); if (!g) { g = new THREE.CylinderGeometry(1, 1, 1, seg); cyls.set(seg, g); } return g; }
const spheres = new Map<string, THREE.SphereGeometry>();
export function unitSphere(ws = 16, hs = 12, half = false) { const k = `${ws}|${hs}|${half}`; let g = spheres.get(k); if (!g) { g = half ? new THREE.SphereGeometry(1, ws, hs, 0, Math.PI * 2, 0, Math.PI / 2) : new THREE.SphereGeometry(1, ws, hs); spheres.set(k, g); } return g; }

interface BState { sig: string; merged: THREE.Mesh[]; hidden: THREE.Mesh[]; /** fusiones anteriores por firma, para volver a usarlas */ cache: Map<string, { merged: THREE.Mesh[]; hidden: THREE.Mesh[] }> }
/** Material "con color por vértice" equivalente (misma textura, rugosidad, metal, emisión y transparencia). */
const qr = (r: number) => Math.round(r * 4) / 4; const qm = (v: number) => (v < 0.15 ? 0.05 : v < 0.45 ? 0.3 : 0.6);
const vcKey = (m: THREE.MeshStandardMaterial, tex?: THREE.Texture | null) => `vc|${(tex ?? m.map)?.uuid ?? ''}|${qr(m.roughness)}|${qm(m.userData.m0 ?? m.metalness)}|${m.emissive.getHexString()}|${m.userData.e0 ?? m.emissiveIntensity}|${m.userData.n0 ?? 0}|${m.transparent ? m.opacity : 1}|${m.side}|${m.polygonOffset ? 1 : 0}|${m.depthWrite ? 1 : 0}`;
const vcMats = new Map<string, THREE.MeshStandardMaterial>();
function vcMat(src: THREE.MeshStandardMaterial, key: string, tex?: THREE.Texture | null) {
  let m = vcMats.get(key); if (!m) { m = src.clone(); if (tex) m.map = tex; m.color.set('#FFFFFF'); m.vertexColors = true; m.roughness = qr(src.roughness); m.userData.m0 = qm(src.userData.m0 ?? src.metalness); m.metalness = (m.userData.m0 as number) * metalK; vcMats.set(key, m); } return m;
}
/* Modo liviano (calidad baja): las mallas fusionadas usan Lambert (solo difuso) en lugar del material físico.
 * Sin mapa de entorno el brillo especular casi no se ve y el sombreado físico es lo que más cuesta por píxel
 * en placas de video modestas. Se cambia en caliente: no hace falta volver a fusionar. */
const lamVc = new Map<string, THREE.MeshLambertMaterial>();
function vcLam(src: THREE.MeshStandardMaterial, key: string, tex?: THREE.Texture | null) {
  let m = lamVc.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ map: tex ?? src.map, vertexColors: true, emissive: src.emissive, emissiveIntensity: src.emissiveIntensity, transparent: src.transparent, opacity: src.opacity, side: src.side, depthWrite: src.depthWrite });
    if (src.polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = src.polygonOffsetFactor; m.polygonOffsetUnits = src.polygonOffsetUnits; }
    m.userData.e0 = src.userData.e0 ?? src.emissiveIntensity; m.userData.n0 = src.userData.n0 ?? 0; lamVc.set(key, m);
  }
  return m;
}
let cheap = false; const live = new Set<THREE.Mesh>(); const cheapSubs = new Set<() => void>();
export function setCheap(v: boolean) {
  if (v === cheap) return; cheap = v;
  for (const m of live) m.material = (cheap ? m.userData.lam : m.userData.std) as THREE.Material;
  cheapSubs.forEach(f => f());
}
/** Para materiales que no pasan por <Batch> (instancias): true en calidad baja. */
export const useCheap = () => useSyncExternalStore(f => { cheapSubs.add(f); return () => cheapSubs.delete(f); }, () => cheap);
const BOX = new THREE.Box3();
/** Hasta este alto (m) una pieza grande es piso: calles, veredas, patios, marcas. */
const FLOOR_TOP = 0.6;
type Sorted = { groupOrder: number; renderOrder: number; z: number; id: number; object: THREE.Object3D };
/** Orden de lo opaco: primero lo cercano, el piso al final. three ordena por material, que ahorra cambios de estado pero pinta de más. */
export const byDepth = (a: Sorted, b: Sorted) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || (a.object.userData.low ? 1 : 0) - (b.object.userData.low ? 1 : 0) || a.z - b.z || a.id - b.id;
const rel = new THREE.Matrix4(); const inv = new THREE.Matrix4();

function collect(o: THREE.Object3D, root: THREE.Object3D, out: THREE.Mesh[]) {
  for (const c of o.children) {
    const u = c.userData;
    if (u.merged || u.noMerge || (u.batchRoot && c !== root)) continue;
    if (!c.visible && !u.batched) continue;
    const m = c as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && m.geometry?.attributes.position) out.push(m);
    collect(c, root, out);
  }
}

/** Las piezas ocultas (ya fusionadas) no se mueven respecto de su grupo: se congela su matriz local para que three no la
 *  recalcule en cada cuadro (~8.000 por cuadro, ~6 ms; 11 dic 2026). Su matriz de mundo sigue al padre si este se mueve,
 *  así el clic sobre ellas sigue funcionando. Al revisar el contenido se descongelan un momento.
 *  12 dic 2026: además three ya no las recorre en cada cuadro (matrixWorldAutoUpdate en false): eran ~7.300 de los ~8.800
 *  objetos de la escena y el recorrido costaba ~2 ms por cuadro. Si un padre se mueve, three las fuerza igual. */
const freeze = (st: BState, on: boolean) => { for (const s of st.hidden) { s.matrixAutoUpdate = !on; if (!s.children.length) s.matrixWorldAutoUpdate = !on; } };
function rebuild(root: THREE.Group, st: BState) {
  freeze(st, false); root.updateWorldMatrix(true, true); inv.copy(root.matrixWorld).invert();
  const meshes: THREE.Mesh[] = []; collect(root, root, meshes);
  const rels = meshes.map(m => rel.multiplyMatrices(inv, m.matrixWorld).clone());
  let sig = '';
  meshes.forEach((m, i) => { const e = rels[i].elements; sig += `${m.id}.${(m.material as THREE.Material).id}.${m.geometry.id}.${(e[12] * 100 | 0)}.${(e[13] * 100 | 0)}.${(e[14] * 100 | 0)}.${(e[0] * 1000 | 0)}.${(e[5] * 1000 | 0)}.${(e[10] * 1000 | 0)}.${(e[2] * 1000 | 0)}.${m.castShadow ? 1 : 0}|`; });
  if (sig === st.sig) { freeze(st, true); return; }
  stash(root, st);
  // el mismo contenido ya se fusionó antes (p. ej. volver a la vista general): se reusa, sin volver a armar geometría
  const hit = st.cache.get(sig);
  if (hit) { st.cache.delete(sig); for (const m of hit.merged) root.add(m); for (const x of hit.hidden) { x.visible = false; x.userData.batched = true; }
    st.merged = hit.merged; st.hidden = hit.hidden; st.sig = sig; freeze(st, true); return; }
  st.sig = sig;
  // Los materiales estándar se agrupan por textura/rugosidad/metal/emisión (no por color): el color pasa a los
  // vértices. Así un camión entero queda en ~5 llamadas de dibujo en lugar de una por color.
  const groups = new Map<string, { mat: THREE.Material; lam: THREE.Material | null; cast: boolean; recv: boolean; order: number; low: boolean; geos: THREE.BufferGeometry[]; src: THREE.Mesh[] }>();
  // de lo más alto a lo más bajo: la cámara siempre mira desde arriba, así la placa descarta el piso que queda tapado en vez de pintarlo y
  // taparlo después. El piso grande va en su propia malla, que se dibuja al final (ver byDepth). 28 dic 2026: en una GT 710 el límite son los píxeles
  const tops = meshes.map((m, i) => { const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = BOX.copy(g.boundingBox!).applyMatrix4(rels[i]); return { y: b.max.y, big: Math.max(b.max.x - b.min.x, b.max.z - b.min.z) > 6 }; });
  meshes.map((_, i) => i).sort((a, b) => tops[b].y - tops[a].y || a - b).forEach(i => { const m = meshes[i];
    const r = rels[i]; if (r.determinant() <= 0) return; // espejados: se dejan como están
    const src = m.material as THREE.Material; const std = (src as THREE.MeshStandardMaterial).isMeshStandardMaterial ? src as THREE.MeshStandardMaterial : null;
    // textura de una familia que se repite: la repetición pasa a las UV y se comparte la textura de repetición 1
    const fam = std?.map?.userData.fam as string | undefined, tex = fam && std!.map!.wrapS === THREE.RepeatWrapping ? unitTex(fam) : null;
    const mk = std ? vcKey(std, tex) : src.uuid; const low = tops[i].big && tops[i].y < FLOOR_TOP, k = `${mk}|${m.renderOrder}${low ? '|piso' : ''}`;
    let g = groups.get(k); if (!g) { g = { mat: std ? vcMat(std, mk, tex) : src, lam: std ? vcLam(std, mk, tex) : null, cast: false, recv: true, order: m.renderOrder, low, geos: [], src: [] }; groups.set(k, g); }
    if (m.castShadow) g.cast = true; if (!m.receiveShadow && !std) g.recv = false;
    // copia directa: clone() de three hace new this.constructor() y vuelve a generar la caja (o la caja redondeada) entera
    // antes de copiarla; era la mayor parte del tirón al cambiar de vista (12 dic 2026)
    const geo = new THREE.BufferGeometry().copy(m.geometry);
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (tex) { const uv = geo.attributes.uv as THREE.BufferAttribute, rp = std!.map!.repeat, of = std!.map!.offset; for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * rp.x + of.x, uv.getY(j) * rp.y + of.y); }
    if (std) { const n = geo.attributes.position.count; const a = new Float32Array(n * 3); const c = std.color; for (let j = 0; j < n; j++) { a[j * 3] = c.r; a[j * 3 + 1] = c.g; a[j * 3 + 2] = c.b; } geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    geo.applyMatrix4(r); g.geos.push(geo); g.src.push(m);
  });
  for (const g of groups.values()) {
    if (g.src.length < 2) { g.geos.forEach(x => x.dispose()); continue; } // una sola pieza: no gana nada
    const idx = g.geos.every(x => x.index); const list = idx ? g.geos : g.geos.map(x => (x.index ? x.toNonIndexed() : x));
    const merged = mergeGeometries(list, false); g.geos.forEach(x => x.dispose()); if (!idx) list.forEach(x => x.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, cheap && g.lam ? g.lam : g.mat); if (g.lam) { mesh.userData.std = g.mat; mesh.userData.lam = g.lam; live.add(mesh); }
    mesh.castShadow = g.cast; mesh.receiveShadow = g.recv; mesh.renderOrder = g.order;
    mesh.userData.merged = true; mesh.userData.low = g.low; mesh.raycast = () => {}; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    root.add(mesh); st.merged.push(mesh);
    for (const s of g.src) { s.visible = false; s.userData.batched = true; st.hidden.push(s); }
  }
  freeze(st, true);
}
const drop = (ms: THREE.Mesh[]) => { for (const m of ms) { m.geometry.dispose(); live.delete(m); } };
const unhide = (st: BState) => { for (const s of st.hidden) { s.visible = true; s.userData.batched = false; s.matrixAutoUpdate = true; s.matrixWorldAutoUpdate = true; } };
/** Saca la fusión actual de la escena y la guarda (las 2 últimas) por si el contenido vuelve a ser el mismo:
 *  entrar y salir de un depósito cambia el detalle y rearmarlo trababa ~100-250 ms (11 dic 2026). */
function stash(root: THREE.Group, st: BState) {
  if (st.sig) { for (const m of st.merged) root.remove(m); unhide(st); st.cache.set(st.sig, { merged: st.merged, hidden: st.hidden });
    while (st.cache.size > 2) { const k = st.cache.keys().next().value as string; drop(st.cache.get(k)!.merged); st.cache.delete(k); } }
  st.merged = []; st.hidden = []; st.sig = '';
}
function clear(root: THREE.Group, st: BState) {
  for (const m of st.merged) root.remove(m); drop(st.merged); unhide(st);
  for (const c of st.cache.values()) drop(c.merged); st.cache.clear();
  st.merged = []; st.hidden = []; st.sig = '';
}

/** Fusiona el contenido estático. `deps` no es obligatorio: se compara una firma de todo el contenido en cada render. */
export function Batch({ children, position, rotation }: { children: ReactNode; position?: [number, number, number]; rotation?: [number, number, number] }) {
  const ref = useRef<THREE.Group>(null); const st = useRef<BState>({ sig: '', merged: [], hidden: [], cache: new Map() });
  useLayoutEffect(() => { if (ref.current) rebuild(ref.current, st.current); });
  // el grupo se guarda al montar: en la limpieza React ya puso ref.current en null, clear() no corría y la geometría fusionada
  // (hasta decenas de MB) quedaba para siempre en la placa y en `live`
  useLayoutEffect(() => { const root = ref.current!, s = st.current; return () => clear(root, s); }, []);
  return <group ref={ref} position={position} rotation={rotation} userData={{ batchRoot: true }}>{children}</group>;
}
/** Grupo que <Batch> no debe fusionar (se anima por su cuenta). */
export function Live({ children, ...p }: { children: ReactNode } & JSX.IntrinsicElements['group']) {
  return <group {...p} userData={{ noMerge: true }}>{children}</group>;
}
