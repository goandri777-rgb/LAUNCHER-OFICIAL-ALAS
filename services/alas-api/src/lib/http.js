// Respuestas JSON, CORS y errores HTTP.

export class HttpError extends Error {
  constructor(status, reason, extra = {}) {
    super(reason)
    this.status = status
    this.reason = reason
    this.extra = extra
  }
}

const BASE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

export function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...BASE_HEADERS, ...headers } })
}

// Orígenes permitidos: lista separada por comas en ALLOWED_ORIGINS.
// Admite comodín de subdominio, p. ej. https://*-goandri777-9571s-projects.vercel.app
function originAllowed(origin, env) {
  if (!origin) return false
  const list = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)
  return list.some(rule => {
    if (rule === origin) return true
    if (!rule.includes('*')) return false
    const rx = new RegExp('^' + rule.split('*').map(p => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[a-z0-9-]+') + '$', 'i')
    return rx.test(origin)
  })
}

// `open` = true para endpoints que cualquier módulo puede llamar desde el navegador
// (verificación SSO). El resto solo responde a orígenes de la lista.
export function corsHeaders(request, env, open = false, extraOrigin = null) {
  const origin = request.headers.get('Origin')
  const allow = open ? (origin || '*')
    : (originAllowed(origin, env) || (extraOrigin && origin === extraOrigin)) ? origin : null
  if (!allow) return {}
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  }
}

export async function readJson(request, maxBytes = 64 * 1024) {
  const type = request.headers.get('Content-Type') || ''
  if (!type.toLowerCase().includes('application/json')) throw new HttpError(415, 'Se esperaba JSON')
  const text = await request.text()
  if (text.length > maxBytes) throw new HttpError(413, 'Solicitud demasiado grande')
  try {
    const body = JSON.parse(text || '{}')
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('no-object')
    return body
  } catch {
    throw new HttpError(400, 'JSON inválido')
  }
}

export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || null
}

// 1 en D1 y en columnas INTEGER de Postgres; true si la columna es boolean; '1'/1n por las dudas.
export const bool = (v) => v === true || v === 1 || v === '1' || (typeof v === 'bigint' && v === 1n)
