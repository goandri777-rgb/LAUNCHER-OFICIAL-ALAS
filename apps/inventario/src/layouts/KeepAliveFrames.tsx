import { createContext, lazy, Suspense, useContext, useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

/*
 * Acuses e Inventario son apps embebidas (iframe del mismo origen). Antes vivían
 * dentro del elemento de la ruta: al cambiar de apartado React las desmontaba y,
 * al volver, arrancaban de cero (CDN, ~900 KB de JS, DOM nuevo) en el mismo hilo
 * que la interfaz, trabando el fundido. Ahora se montan la primera vez que se
 * entra (después del guard de la ruta, que sigue decidiendo el permiso) y de ahí
 * en más solo se ocultan con visibility, sin perder su estado.
 */
export type KeepAliveKey = 'acuses' | 'inventario';

const AcusesView = lazy(() => import('@/features/acuses/AcusesView').then(m => ({ default: m.AcusesView })));
const InventarioView = lazy(() => import('@/features/inventario/InventarioView').then(m => ({ default: m.InventarioView })));

const VIEWS: Record<KeepAliveKey, () => ReactNode> = {
  acuses: () => <AcusesView />,
  inventario: () => <InventarioView />,
};

export const KeepAliveContext = createContext<(key: KeepAliveKey) => void>(() => {});

/** Va como elemento de la ruta: solo avisa que se entró (pasó el guard). */
export function KeepAliveSlot({ name }: { name: KeepAliveKey }) {
  const markAlive = useContext(KeepAliveContext);
  useEffect(() => { markAlive(name); }, [markAlive, name]);
  return null;
}

export function KeepAliveFrames({ alive, fallback }: { alive: KeepAliveKey[]; fallback: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <>
      {alive.map((key) => {
        const active = pathname === `/${key}` || pathname.startsWith(`/${key}/`);
        return (
          <div
            key={key}
            className={active ? 'h-full' : 'pointer-events-none invisible absolute inset-0'}
            aria-hidden={active ? undefined : true}
          >
            <Suspense fallback={active ? fallback : null}>{VIEWS[key]()}</Suspense>
          </div>
        );
      })}
    </>
  );
}
