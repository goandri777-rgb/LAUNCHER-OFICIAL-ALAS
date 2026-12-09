/* Carteles HTML nítidos sobre el mapa 3D.
 * drei <Html> ubica cada cartel con translate3d en píxeles fraccionarios (la proyección casi nunca cae en un píxel
 * entero) y lo centra con translate(-50%,-50%): el navegador lo dibuja como una capa de GPU desplazada medio píxel
 * y el texto se re-muestrea (se ve borroso). Acá la posición se redondea al píxel y el centrado usa píxeles enteros. */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';

const v = new THREE.Vector3();
/** Igual que la proyección por defecto de drei, pero en píxeles enteros. */
export function snapPos(el: THREE.Object3D, cam: THREE.Camera, size: { width: number; height: number }) {
  v.setFromMatrixPosition(el.matrixWorld).project(cam);
  return [Math.round((v.x + 1) * size.width / 2), Math.round((1 - v.y) * size.height / 2)];
}

/** Centra su contenido sobre el punto con un desplazamiento entero (reemplaza el `center` de drei). */
function Center({ children }: { children: ReactNode }) {
  const r = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = r.current; if (!el) return;
    const fit = () => { el.style.transform = `translate(${-Math.round(el.offsetWidth / 2)}px,${-Math.round(el.offsetHeight / 2)}px)`; };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, []);
  return <div ref={r} style={{ position: 'absolute', left: 0, top: 0, width: 'max-content' }}>{children}</div>;
}

export function CrispHtml({ position, zIndexRange, children }: { position: [number, number, number]; zIndexRange?: [number, number]; children: ReactNode }) {
  return <Html position={position} calculatePosition={snapPos} zIndexRange={zIndexRange}><Center>{children}</Center></Html>;
}
