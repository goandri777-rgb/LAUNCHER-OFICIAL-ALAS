/*
 * Modo noche en las apps embebidas (Acuses e Inventario, iframes del mismo origen, y los
 * iframes que ellas abren adentro, como la tabla de Acuses).
 * alas-client pone <html data-alas-theme="night"> en esta página cuando el launcher está en
 * Modo noche; acá se copia ese atributo a cada iframe, en todos los niveles, al cargar y cada vez
 * que cambia. Cada app embebida pinta su versión oscura con él (sus noche-*.css, en public/).
 * Al arrancar, cada app embebida ya lo toma sola de su alas-client; esto cubre el cambio en vivo.
 */
const ATTR = 'data-alas-theme';
const escuchados = new WeakSet<Document>();

// 'load' no burbujea: se escucha en captura para enterarse de cada iframe que termina de cargar.
function escuchar(doc: Document) {
  if (escuchados.has(doc)) return;
  escuchados.add(doc);
  doc.addEventListener('load', (e) => { if (e.target instanceof HTMLIFrameElement) copiar(e.target); }, true);
}

function copiar(frame: HTMLIFrameElement) {
  try {
    const doc = frame.contentDocument;
    const html = doc?.documentElement;
    if (!doc || !html) return;
    const v = document.documentElement.getAttribute(ATTR);
    if (v) html.setAttribute(ATTR, v);
    else html.removeAttribute(ATTR);
    escuchar(doc);
    doc.querySelectorAll('iframe').forEach(copiar);
  } catch {
    /* iframe de otro origen: no se toca */
  }
}

export function sincronizarTemaFrames() {
  const todos = () => document.querySelectorAll('iframe').forEach(copiar);
  new MutationObserver(todos).observe(document.documentElement, { attributes: true, attributeFilter: [ATTR] });
  escuchar(document);
  todos();
}
