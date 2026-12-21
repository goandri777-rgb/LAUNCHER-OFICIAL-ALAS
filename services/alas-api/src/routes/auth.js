import { HttpError, json, readJson, clientIp, bool } from '../lib/http.js'
import { verifyPassword, hashPassword, isBcryptHash, DUMMY_HASH } from '../lib/crypto.js'
import { checkPassword } from './admin.js'
import { createSession, requireUser, publicUser, logAction, nowIso, AUTH_USER_COLS } from '../lib/auth.js'
import { invalidateSession, invalidateUser } from '../lib/auth-cache.js'
import { ISO_RX, isMissingPresenceTable, latestReloadFor } from '../lib/presence.js'

const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILS_PER_USER = 5
const MAX_FAILS_PER_IP = 30

export async function login(request, env) {
  const body = await readJson(request)
  const username = String(body.username ?? '').trim().toLowerCase()
  const password = String(body.password ?? '')
  if (!username || !password || username.length > 64 || password.length > 256) {
    throw new HttpError(400, 'Ingresá usuario y contraseña')
  }

  // Ventanas de tiempo calculadas en JS (ISO UTC con ms, mismo formato que created_at):
  // la comparación de texto funciona igual en D1 y Postgres.
  const ip = clientIp(request)
  const since = new Date(Date.now() - WINDOW_MS).toISOString()
  const fails = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM login_attempts WHERE username = ? AND created_at > ?) AS by_user,
       (SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND created_at > ?) AS by_ip`,
  ).bind(username, since, ip, since).first()
  if (fails.by_user >= MAX_FAILS_PER_USER || (ip && fails.by_ip >= MAX_FAILS_PER_IP)) {
    throw new HttpError(429, 'Demasiados intentos. Esperá 15 minutos e intentá de nuevo.')
  }

  const user = await env.DB.prepare(`SELECT ${AUTH_USER_COLS}, password_hash FROM users WHERE username = ?`).bind(username).first()
  const valid = await verifyPassword(password, user ? user.password_hash : DUMMY_HASH)
  if (!user || !valid) {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO login_attempts (username, ip, created_at) VALUES (?, ?, ?)').bind(username, ip, nowIso()),
      env.DB.prepare('DELETE FROM login_attempts WHERE created_at < ?').bind(new Date(Date.now() - 86400000).toISOString()),
    ])
    throw new HttpError(401, 'Usuario o contraseña incorrectos')
  }
  if (!bool(user.is_active) || bool(user.is_blocked)) {
    await logAction(env, user.id, 'denied', null, ip)
    throw new HttpError(403, 'Tu cuenta está deshabilitada. Consultá con un administrador.')
  }

  const at = nowIso()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM login_attempts WHERE username = ?').bind(username),
    env.DB.prepare('UPDATE users SET last_login = ? WHERE id = ?').bind(at, user.id),
    env.DB.prepare("INSERT INTO access_logs (user_id, action, ip, created_at) VALUES (?, 'login', ?, ?)").bind(user.id, ip, at),
  ])
  const mustChange = isBcryptHash(user.password_hash) && await upgradeBcrypt(env, user, password) ? 0 : user.must_change_password
  const session = await createSession(env, user, request)
  return json(200, { ok: true, ...session, profile: publicUser({ ...user, last_login: at, must_change_password: mustChange }) })
}

// Entró con la contraseña del launcher viejo (bcrypt): se re-guarda en PBKDF2 y ya no
// hace falta cambiarla (la clave provisoria quedó reemplazada). Si falla, el login
// sigue igual (el bcrypt sigue sirviendo y se reintenta en el próximo ingreso).
// WHERE password_hash = anterior: no pisa un cambio de clave hecho en paralelo.
async function upgradeBcrypt(env, user, password) {
  try {
    const r = await env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ? AND password_hash = ?')
      .bind(await hashPassword(password), nowIso(), user.id, user.password_hash).run()
    return (r?.meta?.changes ?? 0) > 0
  } catch {
    console.error('[auth] no se pudo actualizar el formato de la contraseña')
    return false
  }
}

export async function logout(request, env) {
  const user = await requireUser(request, env)
  const at = nowIso()
  await env.DB.batch([
    env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').bind(at, user.sid),
    env.DB.prepare("INSERT INTO access_logs (user_id, action, ip, created_at) VALUES (?, 'logout', ?, ?)").bind(user.id, clientIp(request), at),
  ])
  // Caché de sesiones: corte inmediato en esta instancia (en otras, <= 30 s).
  invalidateSession(user.sid)
  return json(200, { ok: true })
}

// El launcher avisa cada ~2 min que sigue abierto y qué versión tiene cargada
// (panel admin → Conexiones). Responde si el admin pidió actualizar después de
// `since` (hora del servidor que el launcher recibió en su primer aviso).
export async function heartbeat(request, env) {
  const user = await requireUser(request, env)
  const body = await readJson(request)
  const build = String(body.build ?? '').trim().slice(0, 64) || null
  const since = typeof body.since === 'string' && ISO_RX.test(body.since) ? body.since : null
  const ua = String(request.headers.get('User-Agent') || '').slice(0, 300) || null
  const at = nowIso()
  let reload = false
  try {
    await env.DB.prepare(
      `INSERT INTO client_presence (session_id, user_id, last_seen_at, client_build, user_agent) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (session_id) DO UPDATE SET last_seen_at = excluded.last_seen_at, client_build = excluded.client_build, user_agent = excluded.user_agent`,
    ).bind(user.sid, user.id, at, build, ua).run()
    if (since) {
      const requested = await latestReloadFor(env, user.id)
      reload = !!(requested && requested > since)
    }
  } catch (e) {
    if (!isMissingPresenceTable(e)) throw e
  }
  return json(200, { ok: true, now: at, reload })
}

export async function me(request, env) {
  const user = await requireUser(request, env)
  return json(200, { ok: true, profile: publicUser(user) })
}

// El propio usuario cambia su contraseña. Pide la actual; los intentos fallidos
// cuentan para el mismo límite que el login. Cierra las otras sesiones abiertas.
export async function changePassword(request, env) {
  const user = await requireUser(request, env)
  const body = await readJson(request)
  const current = String(body.current_password ?? '')
  const next = checkPassword(body.new_password)
  if (!current || current.length > 256) throw new HttpError(400, 'Ingresá tu contraseña actual')

  const ip = clientIp(request)
  const since = new Date(Date.now() - WINDOW_MS).toISOString()
  const fails = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE username = ? AND created_at > ?')
    .bind(user.username.toLowerCase(), since).first()
  if (fails.n >= MAX_FAILS_PER_USER) throw new HttpError(429, 'Demasiados intentos. Esperá 15 minutos e intentá de nuevo.')

  // requireUser no trae el hash: se lee solo acá.
  const stored = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.id).first()
  if (!stored || !(await verifyPassword(current, stored.password_hash))) {
    await env.DB.prepare('INSERT INTO login_attempts (username, ip, created_at) VALUES (?, ?, ?)').bind(user.username.toLowerCase(), ip, nowIso()).run()
    throw new HttpError(400, 'La contraseña actual no es correcta')
  }
  if (next === current) throw new HttpError(400, 'La contraseña nueva tiene que ser distinta de la actual')
  if (next.toLowerCase().includes(user.username.toLowerCase())) throw new HttpError(400, 'La contraseña no puede contener tu usuario')

  const at = nowIso()
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?').bind(await hashPassword(next), at, user.id),
    env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id <> ? AND revoked_at IS NULL').bind(at, user.id, user.sid),
    env.DB.prepare('DELETE FROM login_attempts WHERE username = ?').bind(user.username.toLowerCase()),
    env.DB.prepare("INSERT INTO access_logs (user_id, action, ip, created_at) VALUES (?, 'change_password', ?, ?)").bind(user.id, ip, at),
  ])
  // Las otras sesiones quedaron revocadas: se limpian de la caché de esta instancia.
  invalidateUser(user.id)
  return json(200, { ok: true, profile: publicUser({ ...user, must_change_password: 0 }) })
}
