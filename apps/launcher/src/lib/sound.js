// Sonido ALAS (24 dic 2026): un "tic" corto y bajito al apretar botones, el mismo en el launcher y en todos los
// módulos. La copia única la sirve alas-api en /client/alas-sound.js (services/alas-api/src/client/alas-sound.js).
// Arranca encendido; se apaga con la casilla "Sonido" de Ajustes (lib/prefs.js), que el launcher avisa a los módulos.
import { API_URL } from './api'

export function loadAlasSound() {
  if (typeof window === 'undefined' || window.AlasSound || !API_URL) return
  const s = document.createElement('script')
  s.src = `${API_URL}/client/alas-sound.js`
  s.async = true
  document.head.appendChild(s)
}
