import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { LogIn, ShieldAlert } from 'lucide-react';
import gsap from 'gsap';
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

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out', clearProps: 'transform,opacity' },
      );
    }, el);
    return () => ctx.revert();
  }, [location.pathname]);

  if (loading) return <SessionLoading />;
  if (requireSso && error) return <SessionRequired error={error} onLogin={goToLauncher} />;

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

/** Mientras baja el apartado: el shell ya esta en pantalla, solo falta el centro. */
function RouteLoading() {
  return (
    <div className="grid min-h-[40vh] place-items-center">
      <span className="alas-boot" aria-label="Cargando" role="status" />
    </div>
  );
}

/**
 * Hold de arranque: mantiene el mismo fondo/shell que la app y solo muestra
 * un spinner sutil (sin texto). Así la entrada es limpia y la transición al
 * contenido es imperceptible (no hay cartel de "validando acceso").
 */
function SessionLoading() {
  return (
    <div className="alas-model-layout">
      <div className="alas-model-shell grid place-items-center">
        <span className="alas-boot" aria-label="Cargando" role="status" />
      </div>
    </div>
  );
}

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
