/* Sendas punteadas que brillan (11 dic 2026, estilo caricatura): marcan en la calle la ruta de traslado de cada
 * depósito hacia Central (la misma que usan los camiones). Puntos planos sin sombra ni profundidad (no generan contorno),
 * en un solo InstancedMesh: un dibujo, sin animación (no obliga a redibujar cada cuadro). */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Dataset } from '../domain/types';
import { planOf, siteGeo, transitRoute } from './yard';

const STEP = 4; // metros entre puntos

export function RouteTrails({ ds, to = 'CEN' }: { ds: Dataset; to?: string }) {
  const mesh = useMemo(() => {
    const plan = planOf(ds); const geo = siteGeo(ds, plan); const Wd = ds.warehouses.find(w => w.id === to);
    const pts: THREE.Vector3[] = [];
    if (Wd && geo[Wd.id]) for (const Wo of ds.warehouses) {
      if (Wo.id === Wd.id || !geo[Wo.id]) continue;
      const R = transitRoute(Wo, geo[Wo.id], Wd, geo[Wd.id], plan); const len = R.path.len;
      for (let s = R.sRoad + STEP / 2; s < R.sEnd; s += STEP) pts.push(R.path.c.getPointAt(Math.min(1, s / len)));
    }
    const g = new THREE.CircleGeometry(0.7, 16).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: '#5CC2FF', toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false });
    const m = new THREE.InstancedMesh(g, mat, Math.max(1, pts.length)); m.count = pts.length;
    const M = new THREE.Matrix4(); pts.forEach((q, i) => m.setMatrixAt(i, M.makeTranslation(q.x, 0.08, q.z)));
    m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; m.renderOrder = 2; m.raycast = () => {};
    return m;
  }, [ds, to]);
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }, [mesh]);
  return <primitive object={mesh} />;
}
