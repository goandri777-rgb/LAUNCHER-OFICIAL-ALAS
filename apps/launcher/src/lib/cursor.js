// Cursor ALAS animado (flecha y mano, 23 dic 2026): la misma copia que usan todos los módulos, servida por alas-api
// en /client/alas-cursor.js (services/alas-api/src/client/alas-cursor.js). Solo en una PC con mouse.
// Hasta que carga (o si no carga) queda el cursor fijo de index.css.
import { API_URL } from './api'

export function loadAlasCursor() {
  if (typeof window === 'undefined' || window.AlasCursor || !API_URL) return
  if (!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return
  const s = document.createElement('script')
  s.src = `${API_URL}/client/alas-cursor.js`
  s.async = true
  document.head.appendChild(s)
}
