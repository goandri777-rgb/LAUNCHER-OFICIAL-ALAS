/* Tránsito vivo: dónde está cada camión visible en este cuadro (mundo). Lo usan los portones de las murallas para
 * abrirse cuando se acerca un camión y cerrarse cuando no viene ninguno, y los montacargas del patio para ceder el paso
 * a un camión que se mueve cerca (pedido del usuario, 9 dic 2026). */
import * as THREE from 'three';

const pos = new Map<string, { x: number; z: number; mv: boolean }>();
const tmp = new THREE.Vector3();
/** Registra (o borra, si no se ve) un camión: el centro de su caja en el mundo y si se está moviendo. Llamar en su
 *  useFrame después de ubicarlo (el modelo tiene el origen en la cola y mide 9,3 de largo, hacia +z). */
export function live(o: THREE.Object3D, id: string, visible: boolean) {
  if (!visible) { pos.delete(id); return; }
  o.localToWorld(tmp.set(0, 0, 4.65)); const p = pos.get(id);
  if (p) { p.mv = Math.hypot(tmp.x - p.x, tmp.z - p.z) > 0.004; p.x = tmp.x; p.z = tmp.z; } else pos.set(id, { x: tmp.x, z: tmp.z, mv: false });
}
/** ¿Hay algún camión (centro) a menos de r del punto (mundo)? moving: solo los que están en marcha. */
export function truckNear(x: number, z: number, r: number, moving = false) {
  for (const p of pos.values()) if ((!moving || p.mv) && (p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true;
  return false;
}
