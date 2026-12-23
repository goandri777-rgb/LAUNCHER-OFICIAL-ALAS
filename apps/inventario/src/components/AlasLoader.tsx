import { useEffect } from 'react';
import { useSession } from '@/store/session';
import { publicUrl } from '@/lib/basePath';

/*
 * Loader de arranque canónico de ALAS (public/alas-loader.js + alas-loader.css):
 * el mismo que muestra el launcher en la pestaña mientras abre el módulo. Lo
 * pinta index.html antes de que baje la aplicación; acá solo se decide cuándo
 * se va o cuándo pasa a mostrar un aviso.
 */

interface ALASLoaderApi {
  show: (message?: string) => void;
  hide: () => Promise<void>;
  error: (
    message: string,
    opts?: { title?: string; action?: string; onAction?: () => void; actionId?: string },
  ) => void;
  isVisible: () => boolean;
}

declare global {
  interface Window {
    ALASLoader?: ALASLoaderApi;
  }
}

export const alasLoader = (): ALASLoaderApi | undefined =>
  typeof window !== 'undefined' ? window.ALASLoader : undefined;

const SESSION_NOTICE = {
  NO_PERMISSION: {
    title: 'Sin permiso para este módulo',
    message: 'Tu usuario está conectado, pero no tiene habilitado este módulo.',
  },
  OTHER: {
    title: 'Iniciá sesión desde el launcher',
    message: 'Para abrir este módulo, entrá desde el launcher ALAS con tu usuario.',
  },
} as const;

/**
 * Sigue la sesión: mientras resuelve, el loader queda a la vista; si hace falta
 * entrar desde el launcher, el mismo loader muestra el aviso (ícono de alerta);
 * si no, se va con su salida en dos tiempos sobre la app ya dibujada.
 * Va una sola vez, arriba de las rutas (también cubre la impresión de incidencias).
 */
export function AlasBootLoaderSync() {
  const { loading, error, requireSso, goToLauncher } = useSession();

  useEffect(() => {
    const loader = alasLoader();
    if (!loader || loading) return;
    if (requireSso && error) {
      const notice = error === 'NO_PERMISSION' ? SESSION_NOTICE.NO_PERMISSION : SESSION_NOTICE.OTHER;
      loader.error(notice.message, { title: notice.title, action: 'Volver al launcher', onAction: goToLauncher });
      return;
    }
    loader.hide();
  }, [loading, error, requireSso, goToLauncher]);

  return null;
}

/** Mismo anillo, en línea y sin fondo: carga de un apartado dentro del shell. */
export function AlasRingInline({ label = 'Cargando' }: { label?: string }) {
  return (
    <div className="alas-loader is-inline" role="status" aria-label={label}>
      <div className="alas-loader-stage">
        <div className="alas-loader-ring" aria-hidden="true">
          <span className="alas-loader-halo" />
          <svg viewBox="0 0 184 184">
            <circle className="alas-loader-track" cx="92" cy="92" r="77" pathLength={100} transform="rotate(-90 92 92)" />
          </svg>
          <span className="alas-loader-arc"><span className="alas-loader-comet" /><span className="alas-loader-head" /></span>
          <div className="alas-loader-hub">
            <img src={publicUrl('logo-icon-256.png')} alt="" draggable={false} />
            <span className="alas-loader-shine"><i /></span>
          </div>
        </div>
      </div>
    </div>
  );
}
