import { HttpError, json, readJson, clientIp, bool } from '../lib/http.js'
import { requireUser, loadModuleAccess, moduleMeta, logAction } from '../lib/auth.js'
import { signToken, verifyTokenSignature, assertSecret } from '../lib/crypto.js'

const SSO_TTL_MS = 60 * 60 * 1000
const SSO_ISSUER = 'alas-launcher'
const SSO_AUDIENCE = 'alas-modules'
const CLOCK_SKEW_MS = 30 * 1000

// Catálogo para el launcher: todos los módulos visibles para el rol (sin URL)
// y cuáles puede abrir el usuario.
export async function list(request, env) {
  const user = await requireUser(request, env)
  const { catalog, allowed } = await loadModuleAccess(env, user)
  return json(200, { ok: true, catalog: catalog.map(moduleMeta), allowed: allowed.map(moduleMeta) })
}

function urlIsSafe(raw, env) {
  try {
    const u = new URL(raw)
    if (u.protocol === 'https:') return true
    return env.ALLOW_LOCAL_MODULES === 'true' && u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)
  } catch {
    return false
  }
}

// Abre un módulo: revalida cuenta y permiso, registra el acceso y emite el token SSO.
export async function open(request, env) {
  assertSecret('SSO_SECRET', env.SSO_SECRET)
  const user = await requireUser(request, env)
  const body = await readJson(request)
  const moduleKey = String(body.moduleKey ?? '').trim()
  if (!/^[a-z0-9._-]{2,64}$/.test(moduleKey)) throw new HttpError(400, 'Módulo inválido')

  const ip = clientIp(request)
  const { catalog, allowed, usable } = await loadModuleAccess(env, user)
  const mod = catalog.find(m => m.key === moduleKey)
  const deny = async (status, reason) => {
    await logAction(env, user.id, 'denied', mod?.id ?? null, ip)
    throw new HttpError(status, reason)
  }

  if (!mod) await deny(403, 'No tenés acceso a este módulo')
  if (!bool(mod.is_active) || bool(mod.is_blocked)) await deny(403, 'Módulo no disponible')
  if (!allowed.some(m => m.key === moduleKey)) await deny(403, 'No tenés permiso para abrir este módulo')
  if (!mod.url || !urlIsSafe(mod.url, env)) await deny(503, 'El módulo no tiene una dirección HTTPS configurada')

  const iat = Date.now()
  const token = await signToken({
    userId: user.id,
    name: user.full_name || user.username,
    email: user.username,
    role: user.role,
    permissions: usable.map(m => m.key),
    iss: SSO_ISSUER,
    aud: SSO_AUDIENCE,
    jti: crypto.randomUUID(),
    iat,
    exp: iat + SSO_TTL_MS,
  }, env.SSO_SECRET)

  await logAction(env, user.id, 'open_module', mod.id, ip)
  return json(200, { ok: true, url: mod.url, token })
}

// Verificación del token SSO desde los módulos. Mismo contrato que la Edge
// Function verify-sso-token: { valid, payload }. Rol y permisos se releen de D1.
export async function verifySso(request, env) {
  assertSecret('SSO_SECRET', env.SSO_SECRET)
  let body
  try { body = await readJson(request) } catch { return json(400, { valid: false }) }
  const payload = await verifyTokenSignature(String(body.token ?? ''), env.SSO_SECRET)
  const now = Date.now()
  if (
    !payload || payload.iss !== SSO_ISSUER || payload.aud !== SSO_AUDIENCE || !payload.userId
    || !Number.isFinite(payload.iat) || !Number.isFinite(payload.exp)
    || payload.iat > now + CLOCK_SKEW_MS || payload.exp <= now || payload.exp - payload.iat > SSO_TTL_MS
  ) {
    return json(200, { valid: false })
  }

  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(payload.userId).first()
  if (!user || !bool(user.is_active) || bool(user.is_blocked)) return json(200, { valid: false })
  const { usable } = await loadModuleAccess(env, user)

  return json(200, {
    valid: true,
    payload: {
      userId: user.id,
      name: user.full_name || user.username,
      email: user.username,
      role: user.role,
      permissions: usable.map(m => m.key),
      iss: SSO_ISSUER,
      aud: SSO_AUDIENCE,
      jti: String(payload.jti ?? ''),
      iat: payload.iat,
      exp: payload.exp,
    },
  })
}
