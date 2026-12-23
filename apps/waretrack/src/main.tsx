import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { bootHold, bootStep } from './ui/boot';
import { checkSession, launcherUrl, requireSession } from './data/alasSso';

interface Loader { error: (msg: string, o: { title: string; action: string; onAction: () => void }) => void }

// Publicado en el launcher, la aplicación no se arma hasta confirmar la sesión. Mientras tanto la pantalla de carga
// no se va (ni por su tope de tiempo): sin sesión queda el aviso con "Volver al launcher".
if (requireSession()) { bootHold(true); bootStep(30, 'Verificando sesión'); }
checkSession().then(ok => {
  if (!ok) {
    const L = (window as unknown as { ALASLoader?: Loader }).ALASLoader;
    L?.error('Para abrir Waretrack, entrá desde el launcher ALAS con tu usuario.', { title: 'Iniciá sesión desde el launcher', action: 'Volver al launcher', onAction: () => { window.location.href = launcherUrl(); } });
    return;
  }
  bootHold(false);
  bootStep(40, 'Leyendo datos');
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
});
