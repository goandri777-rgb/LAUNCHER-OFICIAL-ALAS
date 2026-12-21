// Conexiones del launcher (panel admin → Conexiones):
//  - client_presence: cada sesión abierta avisa cada ~2 min qué versión tiene cargada.
//  - reload_requests: el admin pide actualizar a un usuario (target = id) o a todos ('*').
// Antes de aplicar la migración (supabase/migraciones/2026-12-21_conexiones.sql) las tablas
// no existen: todo sigue funcionando y el panel avisa que falta la migración.

export const ISO_RX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/

export const isMissingPresenceTable = (e) => {
  const m = String(e?.message || '')
  return /client_presence|reload_requests/.test(m) && /no such table|does not exist|relation/i.test(m)
}

// Pedido de actualización más reciente que aplica a este usuario (suyo o para todos).
export async function latestReloadFor(env, userId) {
  const r = await env.DB.prepare("SELECT MAX(requested_at) AS m FROM reload_requests WHERE target IN (?, '*')")
    .bind(String(userId)).first()
  return r?.m || null
}
