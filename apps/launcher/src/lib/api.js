// Cliente de alas-api (Cloudflare Workers + D1). Reemplaza a supabase-js.
// La seguridad real vive en el Worker: acá solo se guarda el token de sesión.

export const API_URL = String(import.meta.env.VITE_ALAS_API_URL || '').replace(/\/+$/, '')
const SESSION_KEY = 'alas.api.session'
export const SESSION_EXPIRED_EVENT = 'alas:session-expired'
const TIMEOUT_MS = 10000

if (!API_URL) console.warn('[ALAS] Falta configurar VITE_ALAS_API_URL')

// ---- Sesión local: { token, expiresAt, user: { id } } ----

export function getStoredSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')
    if (!s?.token || !s?.expiresAt || new Date(s.expiresAt).getTime() <= Date.now()) return null
    return s
  } catch {
    return null
  }
}

export function storeSession({ token, expiresAt, profile }) {
  const session = { token, expiresAt, user: { id: profile?.id } }
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)) } catch {}
  return session
}

export function clearStoredSession() {
  try { localStorage.removeItem(SESSION_KEY) } catch {}
}

// ---- Llamadas: siempre devuelven { data, error } (como supabase-js) ----

export async function api(path, { method = 'GET', body, auth = true } = {}) {
  if (!API_URL) return { data: null, error: { message: 'La API no está configurada', status: 0 } }
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (auth) {
    const session = getStoredSession()
    if (session) headers.Authorization = `Bearer ${session.token}`
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let res
  try {
    res = await fetch(API_URL + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (e) {
    const message = e?.name === 'AbortError'
      ? 'El servidor no respondió a tiempo. Intentá de nuevo.'
      : 'No se pudo conectar con el servidor. Revisá la conexión.'
    return { data: null, error: { message, status: 0 } }
  } finally {
    clearTimeout(timer)
  }

  let payload = null
  try { payload = await res.json() } catch {}

  if (!res.ok || payload?.ok === false) {
    // Sesión vencida o revocada: se avisa al AuthContext para volver al login.
    if (res.status === 401 && auth && getStoredSession()) {
      clearStoredSession()
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
    }
    return { data: null, error: { message: payload?.reason || `Error ${res.status}`, status: res.status } }
  }
  return { data: payload, error: null }
}
