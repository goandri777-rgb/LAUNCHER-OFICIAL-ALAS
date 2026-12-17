// Sesiones del launcher y reglas de acceso (lo que antes hacían RLS y las RPC).
import { HttpError, bool } from './http.js'
import { signToken, verifyTokenSignature, assertSecret } from './crypto.js'

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000 // 12 h
export const ROLES = ['admin', 'supervisor', 'operador', 'invitado', 'registro', 'calendario', 'acuses', 'proveedor-bg']
export const USERNAME_RX = /^[a-z0-9._-]{3,32}$/

// Módulos que ya no se abren desde el launcher.
const RETIRED_MODULES = new Set(['acuses', 'recepcion'])
// Roles que solo pueden ver y abrir un módulo.
const EXCLUSIVE_ROLE_MODULE = { calendario: 'calendario', acuses: 'calendario', 'proveedor-bg': 'estibadores-bg' }
// Módulo que solo ve su rol exclusivo (para el resto se abre dentro de Personal).
const EXCLUSIVE_ONLY_MODULES = new Set(['estibadores-bg'])

export const nowIso = () => new Date().toISOString()

export function publicUser(row) {
  return {
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    role: row.role,
    is_active: bool(row.is_active),
    is_blocked: bool(row.is_blocked),
    last_login: row.last_login,
    must_change_password: bool(row.must_change_password),
  }
}

export async function createSession(env, user, request) {
  assertSecret('AUTH_SECRET', env.AUTH_SECRET)
  const sid = crypto.randomUUID()
  const iat = Date.now()
  const exp = iat + SESSION_TTL_MS
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?)',
  ).bind(sid, user.id, new Date(exp).toISOString(), request.headers.get('CF-Connecting-IP'),
    (request.headers.get('User-Agent') || '').slice(0, 300)).run()
  const token = await signToken({ typ: 'session', sub: user.id, sid, iat, exp }, env.AUTH_SECRET)
  return { token, expiresAt: new Date(exp).toISOString() }
}

// Valida el Bearer token y relee usuario + sesión desde D1 en cada pedido:
// una cuenta bloqueada o una sesión cerrada dejan de funcionar al instante.
export async function requireUser(request, env) {
  assertSecret('AUTH_SECRET', env.AUTH_SECRET)
  const header = request.headers.get('Authorization') || ''
  const match = header.match(/^Bearer\s+(\S+)$/i)
  if (!match) throw new HttpError(401, 'Iniciá sesión para continuar')
  const payload = await verifyTokenSignature(match[1], env.AUTH_SECRET)
  if (!payload || payload.typ !== 'session' || !payload.sub || !payload.sid || !(payload.exp > Date.now())) {
    throw new HttpError(401, 'La sesión venció. Iniciá sesión nuevamente.')
  }
  const row = await env.DB.prepare(
    `SELECT u.*, s.id AS sid FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.user_id = ? AND s.revoked_at IS NULL AND s.expires_at > ?`,
  ).bind(payload.sid, payload.sub, nowIso()).first()
  if (!row) throw new HttpError(401, 'La sesión venció. Iniciá sesión nuevamente.')
  if (!bool(row.is_active) || bool(row.is_blocked)) throw new HttpError(403, 'La cuenta no está habilitada')
  return row
}

export async function requireAdmin(request, env) {
  const user = await requireUser(request, env)
  if (user.role !== 'admin') throw new HttpError(403, 'No autorizado')
  return user
}

export async function logAction(env, userId, action, moduleId = null, ip = null) {
  await env.DB.prepare('INSERT INTO access_logs (user_id, module_id, action, ip) VALUES (?, ?, ?, ?)')
    .bind(userId, moduleId, action, ip).run()
}

// ---- Reglas de módulos (equivalen a get_module_catalog / get_allowed_modules / open_module) ----

export async function loadModuleAccess(env, user) {
  const { results: modules } = await env.DB.prepare(
    'SELECT id, key, name, url, is_active, is_blocked, sort_order FROM modules ORDER BY sort_order',
  ).all()
  const exclusive = EXCLUSIVE_ROLE_MODULE[user.role] || null
  let granted = new Set()
  if (!exclusive) {
    const { results } = await env.DB.prepare('SELECT module_id FROM permissions WHERE user_id = ?').bind(user.id).all()
    granted = new Set(results.map(r => r.module_id))
  }

  const catalog = modules.filter(m => {
    if (RETIRED_MODULES.has(m.key)) return false
    if (exclusive) return m.key === exclusive
    return !EXCLUSIVE_ONLY_MODULES.has(m.key)
  })
  const allowed = catalog.filter(m => exclusive ? m.key === exclusive : granted.has(m.id))
  const usable = allowed.filter(m => bool(m.is_active) && !bool(m.is_blocked))
  return { catalog, allowed, usable }
}

export const moduleMeta = (m) => ({
  id: m.id, key: m.key, name: m.name,
  is_active: bool(m.is_active), is_blocked: bool(m.is_blocked), sort_order: m.sort_order,
})
