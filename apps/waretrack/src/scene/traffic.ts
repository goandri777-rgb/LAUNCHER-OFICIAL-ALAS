/* Tránsito vivo: dónde está cada camión visible en este cuadro (mundo). Lo usan los portones de las murallas para
 * abrirse cuando se acerca un camión y cerrarse cuando no viene ninguno, y los montacargas del patio para ceder el paso
 * a un camión que se mueve cerca (pedido del usuario, 9 dic 2026). */
import * as THREE from 'three';

/** x, z: centro de la caja · x0, z0: cola · x1, z1: frente (mundo) · mv: en marcha */
export interface Unit { x: number; z: number; x0: number; z0: number; x1: number; z1: number; mv: boolean }
const pos = new Map<string, Unit>();
export const units = (): ReadonlyMap<string, Unit> => pos;
const tmp = new THREE.Vector3();
/** Registra (o borra, si no se ve) un camión: el centro de su caja en el mundo y si se está moviendo. Llamar en su
 *  useFrame después de ubicarlo (el modelo tiene el origen en la cola y mide 9,3 de largo, hacia +z). */
export function live(o: THREE.Object3D, id: string, visible: boolean) {
  if (!visible) { pos.delete(id); return; }
  o.localToWorld(tmp.set(0, 0, 4.65)); let p = pos.get(id); const { x, z } = tmp;
  if (p) { p.mv = Math.hypot(x - p.x, z - p.z) > 0.004; p.x = x; p.z = z; } else pos.set(id, (p = { x, z, x0: x, z0: z, x1: x, z1: z, mv: false }));
  tmp.set(0, 0, 0).applyMatrix4(o.matrixWorld); p.x0 = tmp.x; p.z0 = tmp.z; p.x1 = 2 * x - tmp.x; p.z1 = 2 * z - tmp.z;
}
/** El camión dejó de dibujarse (se desmontó): que nadie lo siga esperando ni tape un toque. */
export const unlive = (id: string) => { pos.delete(id); };
/** ¿Hay algún camión (centro) a menos de r del punto (mundo)? moving: solo los que están en marcha. */
export function truckNear(x: number, z: number, r: number, moving = false) {
  for (const p of pos.values()) if ((!moving || p.mv) && (p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true;
  return false;
}

/* En el mapa solo se tocan los almacenes (pedido del usuario, 23 dic 2026). Un camión o un montacargas que está delante de un
 * galpón lo tapa: tocarlo no entra al almacén de atrás ni cambia el cursor. */
export const lifts = new Map<string, { x: number; y: number; z: number }>();
/** Montacargas del patio: se anota en cada cuadro después de ubicarlo. */
export function liftAt(o: THREE.Object3D, id: string) { let s = lifts.get(id); if (!s) lifts.set(id, (s = { x: 0, y: 0, z: 0 })); o.localToWorld(tmp.set(0, 1.2, 0.35)); s.x = tmp.x; s.y = tmp.y; s.z = tmp.z; }
const box = new THREE.Box3(), inv = new THREE.Matrix4(), rayL = new THREE.Ray(), hitP = new THREE.Vector3(), ball = new THREE.Sphere();
/** ¿Hay un camión o un montacargas entre la cámara y un punto a esa distancia? */
export function covered(ray: THREE.Ray, dist: number) {
  for (const u of pos.values()) {
    const L = Math.hypot(u.x1 - u.x0, u.z1 - u.z0); inv.makeRotationY(Math.atan2(u.x1 - u.x0, u.z1 - u.z0)).setPosition(u.x0, 0, u.z0).invert(); rayL.copy(ray).applyMatrix4(inv);
    box.min.set(-2.7, 0, -0.3); box.max.set(2.7, 8.4, L + 0.6); if (rayL.intersectBox(box, hitP) && hitP.distanceTo(rayL.origin) < dist) return true;
  }
  for (const s of lifts.values()) { ball.center.set(s.x, s.y, s.z); ball.radius = 2.7; if (ray.intersectSphere(ball, hitP) && hitP.distanceTo(ray.origin) < dist) return true; }
  return false;
}
