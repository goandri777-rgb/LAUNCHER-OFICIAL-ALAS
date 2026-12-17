import { supabase } from '@/lib/supabase';
import type { User } from '@/types';

/**
 * Lista los usuarios activos del módulo (para asignaciones, filtros, etc.).
 * En modo demo (sin window.Alas) devuelve vacío: la UI cae a sus mocks.
 */
export async function listUsers(): Promise<User[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from('users')
    .select('id,nombre,rol,activo')
    .eq('activo', true)
    .order('nombre');
  return (data as User[]) ?? [];
}

/**
 * Aprovisiona (upsert) al usuario del launcher en la tabla `users` local, con su
 * MISMO id, para que aparezca en asignaciones y filtros. El servidor toma id,
 * nombre y rol del token verificado (no de lo que mande el cliente) y calcula el
 * rol interno; las RPC de escritura también lo aprovisionan solas.
 *
 * No lanza: en modo demo (sin window.Alas) o ante un error, no hace nada.
 */
export async function ensureCurrentUser(_user: User): Promise<User | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc('ensure_user', {});
    if (error) {
      console.warn('[users] ensure_user no disponible:', error.message);
      return null;
    }
    return (data as User) ?? null;
  } catch (e) {
    console.warn('[users] ensure_user fallo:', (e as Error).message);
    return null;
  }
}
