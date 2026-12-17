import type { AlasDb } from '@/types/alas';

/**
 * Acceso a datos de la app (Incidencias · Acuses · Calendario · Inventario).
 *
 * Es window.Alas.db, el cliente de la plataforma ALAS que carga index.html
 * desde alas-api: misma forma que supabase-js (from/select/eq/rpc/storage/
 * channel) pero contra la API propia (Cloudflare D1), con el token del launcher.
 * El nombre `supabase` se conserva para no tocar a quienes lo importan.
 *
 * Si el script no está (desarrollo local con VITE_REQUIRE_ALAS_SSO=false,
 * donde vite.config.ts no lo inyecta) queda null y la app usa datos de ejemplo.
 */
export const supabase: AlasDb | null =
  typeof window !== 'undefined' && window.Alas ? window.Alas.db : null;

export const isSupabaseReady = Boolean(supabase);
