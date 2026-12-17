/* Ruedas instanciadas (F0 rendimiento, 10 dic 2026).
 * Antes cada rueda que gira (camiones y autoelevadores con rig) eran 6-7 mallas sueltas: ~350 llamadas de dibujo por
 * cuadro, más otras tantas en el pase de sombras. Ahora cada rueda es un ancla invisible dentro de su grupo "roll" (el
 * rig la sigue girando y doblando igual) y WheelPool dibuja todas las ruedas de un mismo tipo con una sola malla
 * instanciada: copia la matriz de mundo de cada ancla justo antes de dibujar (scene.onBeforeRender, cuando ya corrieron
 * todos los useFrame y se actualizaron las matrices), así no hay un cuadro de atraso. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';

/** Pieza de una rueda (unidades del modelo, eje de la rueda = x). */
export type Part = { k: 'cyl'; r: number; h: number; x: number; seg: number; color: string }
  | { k: 'lathe'; pts: [number, number][]; x: number; seg: number; color: string } // perfil (radio, eje): cubiertas
  | { k: 'box'; p: [number, number, number]; s: [number, number, number]; color: string };

interface Kind { geo: THREE.BufferGeometry; anchors: Set<THREE.Object3D> }
const kinds = new Map<string, Kind>();
let version = 0; // cambia cuando aparece un tipo nuevo: WheelPool crea su malla

function build(parts: Part[]) {
  const c = new THREE.Color();
  const gs = parts.map(pt => {
    const g: THREE.BufferGeometry = pt.k === 'cyl' ? new THREE.CylinderGeometry(1, 1, 1, pt.seg) : pt.k === 'lathe' ? new THREE.LatheGeometry(pt.pts.map(([r, y]) => new THREE.Vector2(r, y)), pt.seg) : new THREE.BoxGeometry(1, 1, 1);
    if (pt.k === 'cyl') { g.scale(pt.r, pt.h, pt.r); g.rotateZ(Math.PI / 2); g.translate(pt.x, 0, 0); }
    else if (pt.k === 'lathe') { g.rotateZ(Math.PI / 2); g.translate(pt.x, 0, 0); }
    else { g.scale(...pt.s); g.translate(...pt.p); }
    c.set(pt.color); const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
  });
  const m = mergeGeometries(gs, false)!; gs.forEach(g => g.dispose()); m.computeBoundingSphere(); return m;
}
function kindOf(key: string, parts: () => Part[]) {
  let k = kinds.get(key); if (!k) { k = { geo: build(parts()), anchors: new Set() }; kinds.set(key, k); version++; } return k;
}

/** Ancla de una rueda: va donde antes estaban sus mallas (dentro del grupo que gira). */
export function WheelAnchor({ id, parts }: { id: string; parts: () => Part[] }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => { const o = ref.current; if (!o) return; const k = kindOf(id, parts); k.anchors.add(o); version++; return () => { k.anchors.delete(o); version++; }; }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <group ref={ref} />;
}

const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02 });
const MAX = 256;
/** ¿Se dibuja? (ella y todos sus padres visibles, y en esta escena) */
function shown(o: THREE.Object3D, scene: THREE.Object3D) {
  let q: THREE.Object3D | null = o; while (q) { if (!q.visible) return false; if (q === scene) return true; q = q.parent; } return false;
}

/** Dibuja todas las ruedas: una malla instanciada por tipo. Va una vez dentro del Canvas. */
export function WheelPool() {
  const scene = useThree(s => s.scene);
  const meshes = useMemo(() => new Map<string, THREE.InstancedMesh>(), []);
  useEffect(() => {
    let seen = -1;
    const sync = () => { // crea la malla de cada tipo nuevo
      if (seen === version) return; seen = version;
      for (const [key, k] of kinds) if (!meshes.has(key)) {
        const m = new THREE.InstancedMesh(k.geo, MAT, MAX); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.name = 'ruedas'; meshes.set(key, m); scene.add(m);
      }
    };
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = (...a) => {
      prev.apply(scene, a); sync();
      for (const [key, m] of meshes) { const k = kinds.get(key)!; let n = 0;
        for (const o of k.anchors) { if (n >= MAX || !shown(o, scene)) continue; m.setMatrixAt(n++, o.matrixWorld); }
        if (n || m.count) { m.count = n; m.instanceMatrix.needsUpdate = true; } m.visible = n > 0; }
    };
    return () => { scene.onBeforeRender = prev; for (const m of meshes.values()) { scene.remove(m); m.dispose(); } meshes.clear(); };
  }, [scene, meshes]);
  return null;
}
