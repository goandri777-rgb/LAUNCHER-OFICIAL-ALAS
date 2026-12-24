import { HttpError, json, readJson, clientIp, bool } from '../lib/http.js'
import { requireUser, loadModuleAccess, moduleMeta, logAction } from '../lib/auth.js'
import { issueModuleToken, checkModuleToken, moduleUrl, viewTarget, SSO_ISSUER, SSO_AUDIENCE } from '../lib/sso.js'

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
  // vista: "mapa" abre el Calendario de tareas dentro del mapa 3D (MODULE_VIEWS).
  // Mismo permiso y mismo token del módulo; cambia solo la dirección.
  const target = viewTarget(moduleKey, String(body.vista ?? ''))
  const url = target ? moduleUrl(env, catalog.find(m => m.key === target) || { key: target }) : moduleUrl(env, mod)
  if (!url || !urlIsSafe(url, env)) await deny(503, 'El módulo no tiene una dirección HTTPS configurada')

  const token = await issueModuleToken(env, user, usable, moduleKey)
  await logAction(env, user.id, 'open_module', mod.id, ip)
  return json(200, { ok: true, url, token })
}

const publicPayload = (access) => ({
  userId: access.user.id,
  name: access.user.full_name || access.user.username,
  email: access.user.username,
  role: access.user.role,
  permissions: access.usable.map(m => m.key),
  module: access.payload.mod,
  iss: SSO_ISSUER,
  aud: SSO_AUDIENCE,
  jti: String(access.payload.jti ?? ''),
  iat: access.payload.iat,
  exp: access.payload.exp,
})

// Verificación del token SSO desde los módulos. Mismo contrato que la Edge
// Function verify-sso-token: { valid, payload }. Rol y permisos se releen de D1.
export async function verifySso(request, env) {
  let body
  try { body = await readJson(request) } catch { return json(400, { valid: false }) }
  const access = await checkModuleToken(env, body.token)
  if (!access) return json(200, { valid: false })
  return json(200, { valid: true, payload: publicPayload(access) })
}

// Renueva un token de módulo todavía vigente (el módulo lo pide antes de que venza).
// Un token vencido no se renueva: hay que volver a pasar por el launcher.
export async function refreshSso(request, env) {
  let body
  try { body = await readJson(request) } catch { return json(400, { valid: false }) }
  const access = await checkModuleToken(env, body.token)
  if (!access) return json(200, { valid: false })
  const token = await issueModuleToken(env, access.user, access.usable, access.payload.mod)
  const fresh = await checkModuleToken(env, token)
  return json(200, { valid: true, token, payload: publicPayload(fresh) })
}
