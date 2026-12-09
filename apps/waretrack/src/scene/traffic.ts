/* Tránsito vivo: dónde está cada camión visible en este cuadro (mundo). Lo usan los portones de las murallas para
 * abrirse cuando se acerca un camión y cerrarse cuando no viene ninguno (pedido del usuario, 9 dic 2026). */
import * as THREE from 'three';

const pos = new Map<string, { x: number; z: number }>();
const tmp = new THREE.Vector3();
/** Registra (o borra, si no se ve) la posición de mundo de un camión. Llamar en su useFrame después de ubicarlo. */
export function live(o: THREE.Object3D, id: string, visible: boolean) {
  if (!visible) { pos.delete(id); return; }
  o.getWorldPosition(tmp); const p = pos.get(id); if (p) { p.x = tmp.x; p.z = tmp.z; } else pos.set(id, { x: tmp.x, z: tmp.z });
}
/** ¿Hay algún camión a menos de r del punto (mundo)? */
export function truckNear(x: number, z: number, r: number) {
  for (const p of pos.values()) if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true;
  return false;
}
