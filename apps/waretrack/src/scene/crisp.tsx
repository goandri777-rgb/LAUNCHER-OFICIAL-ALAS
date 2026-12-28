/* Carteles HTML nítidos sobre el mapa 3D.
 * drei <Html> ubica cada cartel con translate3d en píxeles fraccionarios (la proyección casi nunca cae en un píxel
 * entero) y lo centra con translate(-50%,-50%): el navegador lo dibuja como una capa de GPU desplazada medio píxel
 * y el texto se re-muestrea (se ve borroso). Acá la posición se redondea al píxel y el centrado usa píxeles enteros. */
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';

const v = new THREE.Vector3();
/** Igual que la proyección por defecto de drei, pero en píxeles enteros. */
export function snapPos(el: THREE.Object3D, cam: THREE.Camera, size: { width: number; height: number }) {
  v.setFromMatrixPosition(el.matrixWorld).project(cam);
  return [Math.round((v.x + 1) * size.width / 2), Math.round((1 - v.y) * size.height / 2)];
}

/* Carteles que no se pisan (12 dic 2026: a 1600×900 el de Fábrica tapaba la última fila del de Central). Cada cartel con
 * `avoid` guarda su punto en pantalla (lo da la proyección de cada cuadro) y su tamaño (ResizeObserver, sin leer el DOM por
 * cuadro). Si choca con otro que está más abajo en pantalla (más cerca de la cámara), el de arriba sube lo justo. */
interface Tag { x: number; y: number; w: number; h: number; dy: number; /** apoyado en su punto (con tallo) en lugar de centrado */ foot: boolean; el: HTMLDivElement | null; /** su punto quedó fuera de la pantalla: oculto */ out?: boolean }
const tags = new Set<Tag>();
const GAP = 6;
/** largo mínimo del tallo (px): el cartel flota sobre el techo sin taparlo; si choca con otro, el tallo se estira */
export const STEM = 26;
function lift(t: Tag) {
  let dy = 0;
  for (const o of tags) {
    if (o === t || !o.w || o.out || o.y <= t.y) continue;
    if (Math.abs(o.x - t.x) * 2 >= o.w + t.w) continue; // no se tocan a lo ancho
    const over = t.y + (t.foot ? -STEM : t.h / 2) - (o.y + o.dy - (o.foot ? o.h : o.h / 2)) + GAP; if (over > 0) dy = Math.min(dy, -over);
  }
  // pantallas bajas o con poco lugar libre (1280×720 con las dos columnas, vista de todo el predio): al subir, el cartel quedaba
  // detrás del menú y no se leía ni el nombre. Sube como mucho hasta debajo del menú; si no alcanza, se superpone un poco con
  // el de adelante, pero su nombre y su cifra siguen a la vista (28 dic 2026)
  if (t.foot) dy = Math.max(dy, Math.min(0, HEAD + t.h - t.y));
  if (dy !== t.dy) { t.dy = dy; place(t); }
}
const place = (t: Tag) => { if (!t.el) return;
  if (t.foot) { t.el.style.setProperty('--stem', `${STEM - t.dy}px`); t.el.style.transform = `translate(${-Math.round(t.w / 2)}px,${-t.h + t.dy}px)`; return; }
  t.el.style.transform = `translate(${-Math.round(t.w / 2)}px,${-Math.round(t.h / 2) + t.dy}px)`; };

/** De cerca el techo sigue más arriba de la pantalla y el cartel quedaba detrás del menú (23 dic 2026): baja lo justo para verse
 *  entero, como mucho DROP px; más allá acompaña al edificio y sale de la pantalla con él. */
const HEAD = 78, DROP = 340;
export const under = (y: number, h: number) => (h && y < HEAD + h ? Math.min(HEAD + h, y + DROP) : y);

/** Centra su contenido sobre el punto con un desplazamiento entero (reemplaza el `center` de drei). */
function Center({ tag, children }: { tag: Tag; children: ReactNode }) {
  const r = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = r.current; if (!el) return; tag.el = el;
    const fit = () => { tag.w = el.offsetWidth; tag.h = el.offsetHeight + (tag.foot ? tag.dy : 0); place(tag); };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => { ro.disconnect(); tag.el = null; };
  }, [tag]);
  return <div ref={r} style={{ position: 'absolute', left: 0, top: 0, width: 'max-content' }}>{children}</div>;
}

export function CrispHtml({ position, zIndexRange, avoid = false, foot = false, children }: { position: [number, number, number]; zIndexRange?: [number, number]; /** se corre si choca con otro cartel */ avoid?: boolean; /** el punto queda al pie del cartel (tallo) */ foot?: boolean; children: ReactNode }) {
  const tag = useMemo<Tag>(() => ({ x: 0, y: 0, w: 0, h: 0, dy: 0, foot, el: null }), [foot]);
  useLayoutEffect(() => { if (!avoid) return; tags.add(tag); return () => { tags.delete(tag); }; }, [avoid, tag]);
  const calc = useMemo(() => (el: THREE.Object3D, cam: THREE.Camera, size: { width: number; height: number }) => {
    const p = snapPos(el, cam, size);
    // edificio fuera de la pantalla (a un costado o abajo): su cartel no queda colgando cortado en el borde, debajo de la
    // barra de botones o de las columnas (28 dic 2026). Solo se escribe el estilo cuando cambia, no en cada cuadro
    const out = foot && (p[0] < 0 || p[0] > size.width || p[1] > size.height);
    if (tag.el && out !== !!tag.out) { tag.out = out; tag.el.style.visibility = out ? 'hidden' : ''; }
    if (foot) p[1] = under(p[1], tag.h); if (avoid) { tag.x = p[0]; tag.y = p[1]; lift(tag); } return p; }, [avoid, tag]);
  return <Html position={position} calculatePosition={calc} zIndexRange={zIndexRange}><Center tag={tag}>{children}</Center></Html>;
}
