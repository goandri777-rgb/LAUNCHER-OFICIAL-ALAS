/* Pantalla de carga del inicio (11 dic 2026, pedido del usuario: "al iniciar tarda, un loader pro que cargue mientras se
 * arma toda la interfaz"). La pantalla vive en index.html (se ve antes de que baje la aplicación); acá solo se informa el
 * avance y cuándo terminar. Etapas: aplicación → datos → mapa 3D → materiales precompilados → cuadros fluidos → fuera. */
interface Boot { set: (pct: number, label?: string) => void; done: () => void; hold?: (on: boolean) => void; readonly finished: boolean }
const B = (): Boot | undefined => (typeof window !== 'undefined' ? (window as unknown as { __wtBoot?: Boot }).__wtBoot : undefined);

export const bootStep = (pct: number, label?: string) => B()?.set(pct, label);
export const bootDone = () => B()?.done();
/** Retiene la pantalla de carga (sesión del launcher sin confirmar): done() espera a que se suelte. */
export const bootHold = (on: boolean) => B()?.hold?.(on);
export const bootFinished = () => B()?.finished ?? true;

/** Corre `fn` cuando la pantalla de carga se va (enseguida si ya no está). Devuelve la limpieza. Sirve para que las
 *  entradas animadas de la interfaz se vean, en vez de pasar tapadas por la pantalla de carga. */
export function afterBoot(fn: () => void): () => void {
  if (bootFinished()) { fn(); return () => {}; }
  let on = true; const h = () => { if (on) fn(); };
  window.addEventListener('wt-boot-done', h, { once: true });
  return () => { on = false; window.removeEventListener('wt-boot-done', h); };
}
