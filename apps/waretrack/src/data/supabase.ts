/* Conexión opcional a Supabase. Sin VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY la app trabaja en modo local.
 * El esquema completo (tablas, índices, RLS) está en supabase/migrations/001_schema.sql. */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const supabaseConfigured = !!(url && key);
export async function getSupabase() {
  if (!supabaseConfigured) return null;
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(url!, key!);
}
