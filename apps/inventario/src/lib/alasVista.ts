/**
 * ALAS Motion Kit v3 — los mismos números que shared/alas-vista.js (los
 * módulos HTML), para que la app React se mueva igual que el resto.
 * Si cambiás un valor acá, cambialo también allá.
 */
export const VISTA = {
  ENTRADA: 420, // ms · contenido nuevo
  SALIDA: 170, // ms · lo viejo se aparta
  ESCALON: 40, // ms · entre bloques en cascada
  MAX_ESCALON: 8,
  LADO_APARTADO: 32, // px · entre apartados (rutas)
  LADO_FILTRO: 44, // px · entre filtros
  SUBE: 10, // px · cuando no hay lado
  EASE: 'cubic-bezier(0.16, 1, 0.3, 1)',
  EASE_IN: 'cubic-bezier(0.4, 0, 1, 1)',
} as const;

/** Mismas curvas para GSAP (expo.out ≈ EASE). */
export const VISTA_GSAP = { entra: 'expo.out', sale: 'power2.in' } as const;

export const quieto = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Orden de los apartados, como en la barra lateral: define el lado de entrada. */
const ORDEN_RUTAS = ['/dashboard', '/acuses', '/incidents', '/inventario', '/calendario', '/reports', '/suppliers', '/products', '/audit'];

function seccion(path: string) {
  return ORDEN_RUTAS.findIndex((r) => path === r || path.startsWith(`${r}/`));
}

/** 1 = el apartado nuevo está más abajo en el menú (entra desde la derecha), -1 = más arriba, 0 = mismo apartado. */
export function dirRuta(antes: string, ahora: string): number {
  const a = seccion(antes), b = seccion(ahora);
  if (a < 0 || b < 0 || a === b) return 0;
  return b > a ? 1 : -1;
}

/** Nivel 2: el contenido ya pintado entra con dirección (Web Animations, en el compositor). */
export function entrar(el: HTMLElement | null, dir: number, lado: number = VISTA.LADO_APARTADO): Animation | null {
  if (!el || typeof el.animate !== 'function' || quieto()) return null;
  const desde = dir ? `translate3d(${dir * lado}px,0,0)` : `translate3d(0,${VISTA.SUBE}px,0)`;
  return el.animate(
    [{ opacity: 0, transform: desde }, { opacity: 1, transform: 'translate3d(0,0,0)' }],
    { duration: VISTA.ENTRADA, easing: VISTA.EASE, fill: 'backwards' },
  );
}
