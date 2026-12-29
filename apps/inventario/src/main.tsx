import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { SessionProvider } from '@/store/session';
import { AlasBootLoaderSync } from '@/components/AlasLoader';
import './index.css';
import './styles/modelShell.css';
import './styles/movil.css';
import { BASE_URL, publicUrl } from '@/lib/basePath';
import { sincronizarTemaFrames } from '@/lib/temaFrames';

// Modo noche también en Acuses e Inventario (iframes del mismo origen).
sincronizarTemaFrames();

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('No se encontró el elemento #root');

createRoot(rootEl).render(
  <StrictMode>
    <SessionProvider>
      <AlasBootLoaderSync />
      <App />
    </SessionProvider>
  </StrictMode>,
);

// PWA: registrar service worker (solo en producción, tras la carga)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    // SW y scope dentro de la subcarpeta: no pisa a otros módulos del mismo dominio.
    navigator.serviceWorker.register(publicUrl('sw.js'), { scope: BASE_URL }).catch(() => {
      /* PWA opcional; si falla, la app sigue funcionando */
    });
  });
}
