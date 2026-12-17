import type { User } from '@/types';

/**
 * Modo "solo calendario".
 *
 * El botón "Calendario de tareas" del launcher abre esta misma app con
 * ?vista=calendario. Se lee una sola vez al cargar y queda en memoria: cada
 * pestaña del launcher es un iframe aparte, así que la de Acuses/Inventario
 * no se ve afectada (localStorage se comparte entre pestañas y no sirve acá).
 */
export const VISTA_CALENDARIO =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('vista') === 'calendario';

/** El usuario solo navega el calendario: rol CALENDARIO o abierto desde ese botón. */
export function soloCalendario(user: Pick<User, 'rol'>): boolean {
  return user.rol === 'CALENDARIO' || VISTA_CALENDARIO;
}
