import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { LogIn, ShieldAlert } from 'lucide-react';
import { CommandPalette } from '@/components/CommandPalette';
import { MobileNav } from '@/components/MobileNav';
import { Sidebar } from '@/components/Sidebar';
import { Topbar } from '@/components/Topbar';
import { ToastHost } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { useSession } from '@/store/session';
import { soloCalendario } from '@/lib/vista';
import { KeepAliveContext, KeepAliveFrames, type KeepAliveKey } from '@/layouts/KeepAliveFrames';
import { publicUrl } from '@/lib/basePath';
import { AlasRingInline, alasLoader } from '@/components/AlasLoader';
import { dirRuta, entrar } from '@/lib/alasVista';

export function AppShell() {
  const { user, loading, source, error, requireSso, goToLauncher } = useSession();
  const location = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  // Apps embebidas que ya se abrieron: quedan montadas (ver KeepAliveFrames).
  const [alive, setAlive] = useState<KeepAliveKey[]>([]);
  const markAlive = useCallback((key: KeepAliveKey) => {
    setAlive((cur) => (cur.includes(key) ? cur : [...cur, key]));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[aria-modal="true"]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* Cambio de apartado (ALAS Motion Kit): entra desde el lado del menú en que
     está — más abajo en la barra lateral, desde la derecha. */
  const rutaPrevia = useRef(location.pathname);
  useEffect(() => {
    const antes = rutaPrevia.current;
    rutaPrevia.current = location.pathname;
    if (antes === location.pathname) return;
    const anim = entrar(mainRef.current, dirRuta(antes, location.pathname));
    return () => anim?.cancel();
  }, [location.pathname]);

  // Mientras resuelve la sesión (y si hay que volver al launcher) se ve el loader
  // canónico de arranque: lo maneja AlasBootLoaderSync (main.tsx).
  if (loading) return null;
  if (requireSso && error) return alasLoader() ? null : <SessionRequired error={error} onLogin={goToLauncher} />;

  return (
    <div className="alas-model-layout">
      <div className="alas-model-shell">
        <Sidebar
          user={user}
          sessionSource={source}
        />
        <section className="alas-model-stage">
          {!(location.pathname.startsWith('/acuses') || location.pathname.startsWith('/calendario') || location.pathname.startsWith('/inventario')) && <Topbar notifCount={0} />}
          <main
            ref={mainRef}
            className={cn(
              'alas-model-content relative md:pb-0',
              soloCalendario(user) || user.rol === 'ACUSES'
                ? 'pb-[env(safe-area-inset-bottom)]'
                : 'pb-[calc(4rem+env(safe-area-inset-bottom))]',
            )}
          >
            <KeepAliveContext.Provider value={markAlive}>
              <Suspense fallback={<RouteLoading />}>
                <Outlet />
              </Suspense>
              <KeepAliveFrames alive={alive} fallback={<RouteLoading />} />
            </KeepAliveContext.Provider>
          </main>
        </section>
        <MobileNav />
        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        <ToastHost />
      </div>
    </div>
  );
}

/** Mientras baja el apartado: el shell ya esta en pantalla, solo falta el centro (mismo anillo ALAS). */
function RouteLoading() {
  return <AlasRingInline />;
}

/** Respaldo si alas-loader.js no cargó: el aviso de sesión en una tarjeta. */
function SessionRequired({ error, onLogin }: { error: string; onLogin: () => void }) {
  const isPermissionError = error === 'NO_PERMISSION';

  return (
    <div className="alas-model-layout">
      <div className="alas-model-shell grid place-items-center px-4">
        <section className="alas-session-panel">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-xl bg-brand-soft text-brand">
            {isPermissionError ? <ShieldAlert className="h-7 w-7" /> : <LogIn className="h-7 w-7" />}
          </div>
          <img src={publicUrl('logo-alas.png')} alt="ALAS" className="mx-auto mt-5 h-8 w-auto" />
          <h1 className="mt-5 text-xl font-extrabold text-ink">
            {isPermissionError ? 'Sin permiso para este módulo' : 'Iniciar sesion desde el launcher'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-ink-2">
            {isPermissionError
              ? 'Tu usuario esta conectado, pero no tiene habilitado este módulo.'
              : 'Para abrir este modulo en produccion, entra desde el launcher ALAS con tu usuario.'}
          </p>
          <button onClick={onLogin} className="btn-primary mt-6 w-full">
            <LogIn className="h-4 w-4" />
            Volver al launcher
          </button>
        </section>
      </div>
    </div>
  );
}
