/* Del mundo a la pantalla para lo que se dibuja encima del mapa: cajas, contornos y puntos, recortados contra el plano
 * cercano de la cámara (con mucho zoom, parte de una calle queda detrás). */
import * as THREE from 'three';
import type { Box } from '../scene/yard';
import type { Vol } from './planOps';

export interface Pt { x: number; y: number }
const V = new THREE.Vector4(), RAY = new THREE.Raycaster(), ND = new THREE.Vector2(), PL = new THREE.Plane(), UP = new THREE.Vector3(0, 1, 0), OUT = new THREE.Vector3();
export class Projector {
  private m: number[];
  constructor(private cam: THREE.PerspectiveCamera, private w: number, private h: number) { cam.updateMatrixWorld(); this.m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements; }
  private clip(x: number, y: number, z: number) { const e = this.m; return V.set(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], 0, e[3] * x + e[7] * y + e[11] * z + e[15]).clone(); }
  private px(v: THREE.Vector4): Pt { return { x: (v.x / v.w * 0.5 + 0.5) * this.w, y: (0.5 - v.y / v.w * 0.5) * this.h }; }
  /** null si está detrás de la cámara */
  at(x: number, y: number, z: number): Pt | null { const v = this.clip(x, y, z); return v.w > this.cam.near ? this.px(v) : null; }
  /** polígono recortado, en píxeles */
  poly(ps: [number, number, number][]): Pt[] {
    const n = this.cam.near, q = ps.map(p => this.clip(...p)), out: Pt[] = [];
    for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; if (a.w > n) out.push(this.px(a)); if ((a.w > n) !== (b.w > n)) out.push(this.px(a.clone().lerp(b, (n - a.w) / (b.w - a.w)))); }
    return out;
  }
  floor(b: Box, y = 0.06) { return this.poly([[b.x0, y, b.z0], [b.x1, y, b.z0], [b.x1, y, b.z1], [b.x0, y, b.z1]]); }
  faces(v: Vol): Pt[][] { const { x0, x1, z0, z1, h } = v; return [
    this.poly([[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]]), this.poly([[x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]]), this.poly([[x1, 0, z0], [x1, 0, z1], [x1, h, z1], [x1, h, z0]]),
    this.poly([[x0, 0, z0], [x1, 0, z0], [x1, h, z0], [x0, h, z0]]), this.poly([[x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0]])]; }
  /** silueta de una caja en pantalla */
  outline(v: Vol): Pt[] { return hull(this.faces(v).flat()); }
}
export function hull(p: Pt[]): Pt[] {
  if (p.length < 3) return p; const s = [...p].sort((a, b) => a.x - b.x || a.y - b.y); const cr = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (l: Pt[]) => { const o: Pt[] = []; for (const q of l) { while (o.length > 1 && cr(o[o.length - 2], o[o.length - 1], q) <= 0) o.pop(); o.push(q); } o.pop(); return o; };
  return [...half(s), ...half(s.reverse())];
}
export const pathOf = (p: Pt[]) => (p.length < 2 ? '' : 'M' + p.map(q => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join('L') + 'Z');
/** Rayo desde un píxel del lienzo. */
export function rayAt(cam: THREE.PerspectiveCamera, x: number, y: number, w: number, h: number) { cam.updateMatrixWorld(); RAY.setFromCamera(ND.set((x / w) * 2 - 1, 1 - (y / h) * 2), cam); return { o: RAY.ray.origin.clone(), d: RAY.ray.direction.clone() }; }
/** Punto a la altura `y` bajo un píxel, o null por encima del horizonte. */
export function planeAt(cam: THREE.PerspectiveCamera, px: number, py: number, w: number, h: number, y = 0): { x: number; z: number } | null {
  rayAt(cam, px, py, w, h); PL.set(UP, -y); const p = RAY.ray.intersectPlane(PL, OUT); return p && p.distanceTo(cam.position) < 4000 ? { x: p.x, z: p.z } : null;
}
