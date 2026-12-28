import * as THREE from 'three';
import type { Rect } from './movers';

const FULL: Rect = { x0: 0, y0: 0, x1: 1, y1: 1 };
/** Rectángulo de pantalla de una caja del mundo, recortado a la pantalla. Con una esquina detrás de la cámara, toda. */
export function screenRect(cam: THREE.Camera, box: THREE.Box3, v = new THREE.Vector4()): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z, 1).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
    if (v.w <= 0.01) return { ...FULL };
    const x = v.x / v.w / 2 + 0.5, y = v.y / v.w / 2 + 0.5; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(1, x1), y1: Math.min(1, y1) };
}
