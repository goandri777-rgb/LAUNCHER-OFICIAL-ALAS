/* Sesión del launcher ALAS (23 dic 2026, integración al launcher). La verifica alas-client.js, que index.html carga
 * desde alas-api: toma el ?alas_token=, lo valida contra el servidor, lo renueva y, si vence, se lo pide al launcher.
 * Acá solo se lee el resultado. Modelo: apps/inventario/src/lib/alasSso.ts.
 *  - Publicado en el launcher (build de producción): sin sesión válida la aplicación no se muestra.
 *  - Desarrollo (vite) y HTML suelto (npm run build:html): se abre sin sesión y no se le pide nada a la API; el
 *    <script> de alas-client.js se saca en vite.config.ts y en scripts/build-html.mjs. */

interface AlasUser { userId?: string; name?: string; exp?: number }
interface AlasClient {
  ready: Promise<boolean>;
  user: () => AlasUser | null;
  isActive?: () => boolean;
  launcherUrl?: () => string;
  /** fetch a la API con el token del módulo (y un reintento con token nuevo). */
  /** otra vista del mismo módulo en la pestaña del launcher (Calendario: 'mapa' | 'mes') */
  canOpenView?: () => boolean;
  openView?: (view: string) => boolean;
  api?: (path: string, options?: { method?: string; body?: unknown }) => Promise<{ status: number; ok: boolean; data: any }>;
}
declare global { interface Window { Alas?: AlasClient } }

const DEFAULT_LAUNCHER = 'https://launcher-oficial-alas.vercel.app';

/** VITE_REQUIRE_ALAS_SSO=true|false lo fuerza; si no, se pide solo en producción y nunca en el HTML suelto. */
export function requireSession(): boolean {
  const c = import.meta.env.VITE_REQUIRE_ALAS_SSO;
  if (c === 'true') return true;
  if (c === 'false') return false;
  return import.meta.env.PROD && import.meta.env.VITE_WT_STANDALONE !== '1';
}

/** true = se puede abrir: hay sesión del launcher o no hace falta. Si alas-client.js no cargó, no hay sesión. */
export async function checkSession(): Promise<boolean> {
  if (!requireSession()) return true;
  const a = typeof window !== 'undefined' ? window.Alas : undefined;
  if (!a) return false;
  try {
    if (!(await a.ready)) return false;
    const u = a.user();
    return Boolean(u && u.userId && (!u.exp || u.exp > Date.now()));
  } catch { return false; }
}

/** Launcher al que se vuelve: el que abrió el módulo según alas-client.js, o el launcher nuevo. */
export const launcherUrl = (): string => (typeof window !== 'undefined' && window.Alas?.launcherUrl?.()) || DEFAULT_LAUNCHER;

/** false = la pestaña de Waretrack no está a la vista en el launcher (los iframes ocultos siguen montados). */
export const launcherActive = (): boolean => typeof window === 'undefined' || window.Alas?.isActive?.() !== false;

/** Avisa cada vez que la pestaña del launcher se oculta o vuelve a verse. Devuelve la limpieza. */
export function onLauncherActive(fn: (active: boolean) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent<{ active?: boolean }>).detail?.active !== false);
  window.addEventListener('alas:active', h);
  return () => window.removeEventListener('alas:active', h);
}
