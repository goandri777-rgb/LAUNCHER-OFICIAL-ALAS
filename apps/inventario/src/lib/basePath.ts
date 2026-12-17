/* Base pública del sitio: '/' en local y '/modulos/inventario/' cuando se
   publica adentro del proyecto único (vite build --base ...). Todo lo que
   apunte a public/ o al router tiene que pasar por acá, nunca '/x' a mano. */
export const BASE_URL: string = import.meta.env.BASE_URL || '/';

// Para React Router: sin barra final ('' en la raíz).
export const ROUTER_BASENAME = BASE_URL.replace(/\/+$/, '');

// URL de un archivo de public/ respetando la subcarpeta.
export function publicUrl(path: string): string {
  return BASE_URL + path.replace(/^\/+/, '');
}

// Ruta de la app sin la subcarpeta (lo que ve el router).
export function appPathname(pathname: string = window.location.pathname): string {
  if (ROUTER_BASENAME && (pathname === ROUTER_BASENAME || pathname.startsWith(ROUTER_BASENAME + '/'))) {
    return pathname.slice(ROUTER_BASENAME.length) || '/';
  }
  return pathname;
}
