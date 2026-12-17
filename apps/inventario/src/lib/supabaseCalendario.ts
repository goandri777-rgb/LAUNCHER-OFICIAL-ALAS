import { supabase } from './supabase';

/**
 * Cliente del apartado Calendario de tareas: el mismo window.Alas.db del resto
 * de la app (la tabla `tareas` vive en la misma base D1, alas-calendario).
 * Sin él queda null y el apartado corre con datos de ejemplo.
 */
export const supabaseCal = supabase;
export const isCalReady = Boolean(supabaseCal);
