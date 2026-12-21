// Panel admin. Todas las rutas exigen rol admin (antes: is_admin() en cada RPC).
import { HttpError, json, readJson, clientIp, bool } from '../lib/http.js'
import { hashPassword } from '../lib/crypto.js'
import { requireAdmin, publicUser, logAction, ROLES, USERNAME_RX, nowIso } from '../lib/auth.js'
import { invalidateUser, invalidateModules } from '../lib/auth-cache.js'
import { insertIgnoreSql } from '../lib/db/dialect.js'
import { isUniqueViolation } from '../lib/db/errors.js'
import { SCOPES, normalizeScopeValue, isMissingScopesTable } from '../lib/scopes.js'
import { isMissingPresenceTable } from '../lib/presence.js'

function normalizeUsername(value) {
  const u = String(value ?? '').trim().toLowerCase()
  if (!u) throw new HttpError(400, 'Usuario requerido')
  if (!USERNAME_RX.test(u)) throw new HttpError(400, 'Usuario inválido: usá 3 a 32 caracteres con letras, números, punto, guion o guion bajo')
  return u
}
export function checkPassword(value) {
  const p = String(value ?? '')
  if (p.length < 4 || p.length > 128) throw new HttpError(400, 'La contraseña debe tener entre 4 y 128 caracteres')
  return p
}
function checkRole(value) {
  if (!ROLES.includes(value)) throw new HttpError(400, 'Rol inválido')
  return value
}
// Cada cambio sobre un usuario invalida su caché de autenticación en esta instancia
// (lib/auth-cache.js): acá el efecto es inmediato; en otras instancias, <= 30 s.
async function findUser(env, id) {
  const row = await env.DB.prepare('SELECT id, role FROM users WHERE id = ?').bind(id).first()
  if (!row) throw new HttpError(404, 'Usuario no encontrado')
  return row
}

// `email` se mantiene por compatibilidad con el panel: ahora es el username.
const adminUser = (row) => ({ ...publicUser(row), email: row.username })

export async function listUsers(request, env) {
  await requireAdmin(request, env)
  const { results } = await env.DB.prepare(
    'SELECT id, username, full_name, role, is_active, is_blocked, last_login, must_change_password FROM users ORDER BY created_at',
  ).all()
  return json(200, { ok: true, data: results.map(adminUser) })
}

export async function createUser(request, env) {
  const admin = await requireAdmin(request, env)
  const body = await readJson(request)
  const username = normalizeUsername(body.username)
  const password = checkPassword(body.password)
  const role = checkRole(body.role || 'operador')
  const fullName = String(body.fullName ?? body.full_name ?? '').trim().slice(0, 120) || null
  const id = crypto.randomUUID()
  const at = nowIso()
  try {
    await env.DB.prepare('INSERT INTO users (id, username, full_name, role, password_hash, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
      .bind(id, username, fullName, role, await hashPassword(password), at, at).run()
  } catch (e) {
    if (isUniqueViolation(e)) throw new HttpError(409, 'Ese usuario ya existe')
    throw e
  }
  await logAction(env, admin.id, `admin_create_user:${id}`, null, clientIp(request))
  return json(201, { ok: true, id })
}

export async function editUser(request, env, { id }) {
  const admin = await requireAdmin(request, env)
  await findUser(env, id)
  const body = await readJson(request)
  const sets = []
  const args = []
  if (body.username != null) { sets.push('username = ?'); args.push(normalizeUsername(body.username)) }
  if (body.full_name != null && String(body.full_name).trim()) { sets.push('full_name = ?'); args.push(String(body.full_name).trim().slice(0, 120)) }
  if (body.role != null) {
    const role = checkRole(body.role)
    if (id === admin.id && role !== 'admin') throw new HttpError(400, 'No podés quitarte el rol admin a vos mismo')
    sets.push('role = ?'); args.push(role)
  }
  if (!sets.length) return json(200, { ok: true })
  sets.push('updated_at = ?'); args.push(nowIso())
  try {
    await env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run()
  } catch (e) {
    if (isUniqueViolation(e)) throw new HttpError(409, 'Ese usuario ya existe')
    throw e
  }
  invalidateUser(id)
  await logAction(env, admin.id, `admin_edit_user:${id}`, null, clientIp(request))
  return json(200, { ok: true })
}

async function setFlag(request, env, id, column, onAction, offAction) {
  const admin = await requireAdmin(request, env)
  await findUser(env, id)
  const body = await readJson(request)
  if (typeof body.value !== 'boolean') throw new HttpError(400, 'Falta value (true/false)')
  if (id === admin.id && ((column === 'is_active' && !body.value) || (column === 'is_blocked' && body.value))) {
    throw new HttpError(400, 'No podés deshabilitar tu propia cuenta')
  }
  const stmts = [env.DB.prepare(`UPDATE users SET ${column} = ?, updated_at = ? WHERE id = ?`).bind(body.value ? 1 : 0, nowIso(), id)]
  // Al deshabilitar, se cierran sus sesiones abiertas.
  const disabling = (column === 'is_active' && !body.value) || (column === 'is_blocked' && body.value)
  if (disabling) stmts.push(env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(nowIso(), id))
  await env.DB.batch(stmts)
  invalidateUser(id)
  await logAction(env, admin.id, `${body.value ? onAction : offAction}:${id}`, null, clientIp(request))
  return json(200, { ok: true })
}
export const setActive = (req, env, p) => setFlag(req, env, p.id, 'is_active', 'admin_activate_user', 'admin_deactivate_user')
export const setBlocked = (req, env, p) => setFlag(req, env, p.id, 'is_blocked', 'admin_block_user', 'admin_unblock_user')

export async function setPassword(request, env, { id }) {
  const admin = await requireAdmin(request, env)
  await findUser(env, id)
  const body = await readJson(request)
  const password = checkPassword(body.password)
  await env.DB.batch([
    // Clave puesta por un admin = provisoria: el usuario la cambia al entrar (salvo la propia).
    env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = ?, updated_at = ? WHERE id = ?')
      .bind(await hashPassword(password), id === admin.id ? 0 : 1, nowIso(), id),
    env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(nowIso(), id),
  ])
  invalidateUser(id)
  await logAction(env, admin.id, `admin_reset_password:${id}`, null, clientIp(request))
  return json(200, { ok: true })
}

export async function deleteUser(request, env, { id }) {
  const admin = await requireAdmin(request, env)
  if (id === admin.id) throw new HttpError(400, 'No podés eliminar tu propia cuenta')
  const target = await findUser(env, id)
  if (target.role === 'admin') throw new HttpError(400, 'No se puede eliminar a otro administrador')
  await logAction(env, admin.id, `admin_delete_user:${id}`, null, clientIp(request))
  // Aparte del lote: antes de aplicar la migración la tabla no existe (y la FK ya borra en cascada).
  try { await env.DB.prepare('DELETE FROM user_scopes WHERE user_id = ?').bind(id).run() } catch (e) { if (!isMissingScopesTable(e)) throw e }
  try { await env.DB.prepare('DELETE FROM reload_requests WHERE target = ?').bind(String(id)).run() } catch (e) { if (!isMissingPresenceTable(e)) throw e }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM permissions WHERE user_id = ?').bind(id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
    env.DB.prepare('UPDATE access_logs SET user_id = NULL WHERE user_id = ?').bind(id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id),
  ])
  invalidateUser(id)
  return json(200, { ok: true })
}

export async function getPermissions(request, env, { id }) {
  await requireAdmin(request, env)
  const { results } = await env.DB.prepare('SELECT module_id FROM permissions WHERE user_id = ?').bind(id).all()
  return json(200, { ok: true, data: results })
}

export async function setPermission(request, env, { id, moduleId }) {
  const admin = await requireAdmin(request, env)
  await findUser(env, id)
  const mod = await env.DB.prepare('SELECT id FROM modules WHERE id = ?').bind(moduleId).first()
  if (!mod) throw new HttpError(404, 'Módulo no encontrado')
  const grant = request.method === 'PUT'
  if (grant) {
    await env.DB.prepare(insertIgnoreSql(env.DB, 'permissions', ['user_id', 'module_id', 'granted_at'])).bind(id, moduleId, nowIso()).run()
  } else {
    await env.DB.prepare('DELETE FROM permissions WHERE user_id = ? AND module_id = ?').bind(id, moduleId).run()
  }
  invalidateUser(id)
  await logAction(env, admin.id, `${grant ? 'admin_grant_permission' : 'admin_revoke_permission'}:${id}`, moduleId, clientIp(request))
  return json(200, { ok: true })
}

/* ── Alcances por usuario (lib/scopes.js): p. ej. almacenes del Calendario de tareas ── */
export async function listScopes(request, env) {
  await requireAdmin(request, env)
  return json(200, { ok: true, data: Object.entries(SCOPES).map(([scope, d]) => ({ scope, module: d.module, label: d.label, values: d.values })) })
}

// { "<alcance>": [valores] } solo de los que tienen restricción (sin fila = todo).
export async function getScopes(request, env, { id }) {
  await requireAdmin(request, env)
  let rows = []
  try {
    rows = (await env.DB.prepare('SELECT scope, value FROM user_scopes WHERE user_id = ?').bind(id).all()).results || []
  } catch (e) { if (!isMissingScopesTable(e)) throw e }
  const data = {}
  for (const r of rows) { try { const v = JSON.parse(r.value); if (Array.isArray(v) && SCOPES[r.scope]) data[r.scope] = v } catch { /* fila rota: se ignora */ } }
  return json(200, { ok: true, data })
}

// body { value: [valores] }: la lista completa (o null) quita la restricción.
export async function setScope(request, env, { id, scope }) {
  const admin = await requireAdmin(request, env)
  await findUser(env, id)
  const body = await readJson(request)
  const value = normalizeScopeValue(scope, body.value)
  try {
    if (value === null) {
      await env.DB.prepare('DELETE FROM user_scopes WHERE user_id = ? AND scope = ?').bind(id, scope).run()
    } else {
      await env.DB.prepare(
        'INSERT INTO user_scopes (user_id, scope, value, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, scope) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      ).bind(id, scope, JSON.stringify(value), nowIso()).run()
    }
  } catch (e) {
    if (isMissingScopesTable(e)) throw new HttpError(503, 'Falta aplicar la actualización de la base (tabla user_scopes). Avisá a IT.')
    throw e
  }
  invalidateUser(id)
  await logAction(env, admin.id, `admin_set_scope:${id}:${scope}=${value ? value.join('|') : 'todos'}`.slice(0, 300), null, clientIp(request))
  return json(200, { ok: true, data: value })
}

// "key" entre comillas: es palabra clave de SQL (se acepta igual en SQLite y Postgres).
const MODULE_COLS = 'id, "key", name, url, is_active, is_blocked, sort_order'

export async function listModules(request, env) {
  await requireAdmin(request, env)
  const { results } = await env.DB.prepare(`SELECT ${MODULE_COLS} FROM modules ORDER BY sort_order`).all()
  return json(200, { ok: true, data: results.map(m => ({ ...m, is_active: bool(m.is_active), is_blocked: bool(m.is_blocked) })) })
}

export async function updateModule(request, env, { id }) {
  const admin = await requireAdmin(request, env)
  const body = await readJson(request)
  const sets = []
  const args = []
  if (body.name != null) {
    const name = String(body.name).trim()
    if (!name || name.length > 120) throw new HttpError(400, 'Nombre inválido')
    sets.push('name = ?'); args.push(name)
  }
  if (body.url != null) {
    const url = String(body.url).trim()
    if (url) {
      let parsed
      try { parsed = new URL(url) } catch { throw new HttpError(400, 'URL inválida') }
      if (parsed.protocol !== 'https:' && !(env.ALLOW_LOCAL_MODULES === 'true' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) {
        throw new HttpError(400, 'La URL del módulo debe ser HTTPS')
      }
    }
    sets.push('url = ?'); args.push(url)
  }
  for (const col of ['is_active', 'is_blocked']) {
    if (body[col] != null) {
      if (typeof body[col] !== 'boolean') throw new HttpError(400, `${col} debe ser true/false`)
      sets.push(`${col} = ?`); args.push(body[col] ? 1 : 0)
    }
  }
  if (body.sort_order != null) {
    if (!Number.isInteger(body.sort_order)) throw new HttpError(400, 'sort_order debe ser entero')
    sets.push('sort_order = ?'); args.push(body.sort_order)
  }
  if (!sets.length) throw new HttpError(400, 'Nada para actualizar')
  // meta.changes cuenta las filas que cumplen el WHERE (aunque los valores no cambien).
  const res = await env.DB.prepare(`UPDATE modules SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run()
  if (!res?.meta?.changes) throw new HttpError(404, 'Módulo no encontrado')
  invalidateModules()
  await logAction(env, admin.id, 'admin_update_module', id, clientIp(request))
  const row = await env.DB.prepare(`SELECT ${MODULE_COLS} FROM modules WHERE id = ?`).bind(id).first()
  return json(200, { ok: true, data: [{ ...row, is_active: bool(row.is_active), is_blocked: bool(row.is_blocked) }] })
}

export async function listLogs(request, env) {
  await requireAdmin(request, env)
  const limit = Math.min(Math.max(parseInt(new URL(request.url).searchParams.get('limit') || '100', 10) || 100, 1), 500)
  // LIMIT como literal (entero ya acotado arriba).
  const { results } = await env.DB.prepare(
    `SELECT l.id, u.username AS email, l.action, m.name AS module_name, l.created_at
     FROM access_logs l
     LEFT JOIN users u ON u.id = l.user_id
     LEFT JOIN modules m ON m.id = l.module_id
     ORDER BY l.id DESC LIMIT ${limit}`,
  ).all()
  return json(200, { ok: true, data: results })
}

// ---- Conexiones: quién tiene el launcher abierto, con qué versión, y acciones ----

// Una fila por usuario: último aviso del launcher (de sus sesiones vigentes), versión
// cargada y sesiones abiertas. `needs_migration` = faltan las tablas de presencia.
export async function listConnections(request, env) {
  await requireAdmin(request, env)
  const now = nowIso()
  const { results: users } = await env.DB.prepare(
    'SELECT id, username, full_name, role, is_active, is_blocked, last_login FROM users ORDER BY created_at',
  ).all()
  const { results: sessions } = await env.DB.prepare(
    'SELECT id, user_id, created_at FROM sessions WHERE revoked_at IS NULL AND expires_at > ?',
  ).bind(now).all()
  let presence = []
  let reloads = []
  let needsMigration = false
  try {
    presence = (await env.DB.prepare(
      `SELECT p.session_id, p.user_id, p.last_seen_at, p.client_build, p.user_agent
       FROM client_presence p JOIN sessions s ON s.id = p.session_id
       WHERE s.revoked_at IS NULL AND s.expires_at > ?`,
    ).bind(now).all()).results
    reloads = (await env.DB.prepare('SELECT target, requested_at FROM reload_requests').all()).results
  } catch (e) {
    if (!isMissingPresenceTable(e)) throw e
    needsMigration = true
  }
  const openByUser = {}
  for (const s of sessions) openByUser[s.user_id] = (openByUser[s.user_id] || 0) + 1
  const lastByUser = {}
  for (const p of presence) {
    const cur = lastByUser[p.user_id]
    if (!cur || p.last_seen_at > cur.last_seen_at) lastByUser[p.user_id] = p
  }
  const reloadBy = Object.fromEntries(reloads.map(r => [r.target, r.requested_at]))
  const data = users.map(u => {
    const p = lastByUser[u.id]
    return {
      id: u.id, username: u.username, full_name: u.full_name, role: u.role,
      is_active: bool(u.is_active), is_blocked: bool(u.is_blocked), last_login: u.last_login,
      open_sessions: openByUser[u.id] || 0,
      last_seen_at: p?.last_seen_at || null,
      client_build: p?.client_build || null,
      user_agent: p?.user_agent || null,
      reload_requested_at: reloadBy[u.id] || null,
    }
  })
  return json(200, { ok: true, data, server_now: now, reload_all_at: reloadBy['*'] || null, needs_migration: needsMigration })
}

async function requestReload(env, target, adminId) {
  try {
    await env.DB.prepare(
      `INSERT INTO reload_requests (target, requested_at, requested_by) VALUES (?, ?, ?)
       ON CONFLICT (target) DO UPDATE SET requested_at = excluded.requested_at, requested_by = excluded.requested_by`,
    ).bind(target, nowIso(), adminId).run()
  } catch (e) {
    if (isMissingPresenceTable(e)) throw new HttpError(503, 'Falta aplicar la migración de Conexiones en la base')
    throw e
  }
}

// El launcher de ese usuario se recarga en su próximo aviso (≤ 2 min).
export async function forceReloadUser(request, env, { id }) {
  const admin = await requireAdmin(request, env)
  await findUser(env, id)
  await requestReload(env, String(id), admin.id)
  await logAction(env, admin.id, `admin_force_reload:${id}`, null, clientIp(request))
  return json(200, { ok: true })
}

export async function forceReloadAll(request, env) {
  const admin = await requireAdmin(request, env)
  await requestReload(env, '*', admin.id)
  await logAction(env, admin.id, 'admin_force_reload:*', null, clientIp(request))
  return json(200, { ok: true })
}

// Cierra todas las sesiones del usuario: en su launcher aparece "Sesión cerrada".
export async function logoutUser(request, env, { id }) {
  const admin = await requireAdmin(request, env)
  if (id === admin.id) throw new HttpError(400, 'Para cerrar tu propia sesión usá "Cerrar sesión" en el launcher')
  await findUser(env, id)
  const res = await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .bind(nowIso(), id).run()
  invalidateUser(id)
  await logAction(env, admin.id, `admin_logout_user:${id}`, null, clientIp(request))
  return json(200, { ok: true, closed: res?.meta?.changes ?? null })
}
