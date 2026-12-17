// Panel admin. Todas las rutas exigen rol admin (antes: is_admin() en cada RPC).
import { HttpError, json, readJson, clientIp, bool } from '../lib/http.js'
import { hashPassword } from '../lib/crypto.js'
import { requireAdmin, publicUser, logAction, ROLES, USERNAME_RX, nowIso } from '../lib/auth.js'

function normalizeUsername(value) {
  const u = String(value ?? '').trim().toLowerCase()
  if (!u) throw new HttpError(400, 'Usuario requerido')
  if (!USERNAME_RX.test(u)) throw new HttpError(400, 'Usuario inválido: usá 3 a 32 caracteres con letras, números, punto, guion o guion bajo')
  return u
}
export function checkPassword(value) {
  const p = String(value ?? '')
  if (p.length < 8 || p.length > 128) throw new HttpError(400, 'La contraseña debe tener entre 8 y 128 caracteres')
  return p
}
function checkRole(value) {
  if (!ROLES.includes(value)) throw new HttpError(400, 'Rol inválido')
  return value
}
async function findUser(env, id) {
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first()
  if (!row) throw new HttpError(404, 'Usuario no encontrado')
  return row
}
const isUniqueError = (e) => /UNIQUE constraint failed/i.test(String(e?.message || e))

// `email` se mantiene por compatibilidad con el panel: ahora es el username.
const adminUser = (row) => ({ ...publicUser(row), email: row.username })

export async function listUsers(request, env) {
  await requireAdmin(request, env)
  const { results } = await env.DB.prepare('SELECT * FROM users ORDER BY created_at').all()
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
  try {
    await env.DB.prepare('INSERT INTO users (id, username, full_name, role, password_hash, must_change_password) VALUES (?, ?, ?, ?, ?, 1)')
      .bind(id, username, fullName, role, await hashPassword(password)).run()
  } catch (e) {
    if (isUniqueError(e)) throw new HttpError(409, 'Ese usuario ya existe')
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
    if (isUniqueError(e)) throw new HttpError(409, 'Ese usuario ya existe')
    throw e
  }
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
  await logAction(env, admin.id, `admin_reset_password:${id}`, null, clientIp(request))
  return json(200, { ok: true })
}

export async function deleteUser(request, env, { id }) {
  const admin = await requireAdmin(request, env)
  if (id === admin.id) throw new HttpError(400, 'No podés eliminar tu propia cuenta')
  const target = await findUser(env, id)
  if (target.role === 'admin') throw new HttpError(400, 'No se puede eliminar a otro administrador')
  await logAction(env, admin.id, `admin_delete_user:${id}`, null, clientIp(request))
  await env.DB.batch([
    env.DB.prepare('DELETE FROM permissions WHERE user_id = ?').bind(id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
    env.DB.prepare('UPDATE access_logs SET user_id = NULL WHERE user_id = ?').bind(id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id),
  ])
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
  await env.DB.prepare(grant
    ? 'INSERT OR IGNORE INTO permissions (user_id, module_id) VALUES (?, ?)'
    : 'DELETE FROM permissions WHERE user_id = ? AND module_id = ?').bind(id, moduleId).run()
  await logAction(env, admin.id, `${grant ? 'admin_grant_permission' : 'admin_revoke_permission'}:${id}`, moduleId, clientIp(request))
  return json(200, { ok: true })
}

export async function listModules(request, env) {
  await requireAdmin(request, env)
  const { results } = await env.DB.prepare('SELECT id, key, name, url, is_active, is_blocked, sort_order FROM modules ORDER BY sort_order').all()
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
  const res = await env.DB.prepare(`UPDATE modules SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run()
  if (!res.meta.changes) throw new HttpError(404, 'Módulo no encontrado')
  await logAction(env, admin.id, 'admin_update_module', id, clientIp(request))
  const row = await env.DB.prepare('SELECT id, key, name, url, is_active, is_blocked, sort_order FROM modules WHERE id = ?').bind(id).first()
  return json(200, { ok: true, data: [{ ...row, is_active: bool(row.is_active), is_blocked: bool(row.is_blocked) }] })
}

export async function listLogs(request, env) {
  await requireAdmin(request, env)
  const limit = Math.min(Math.max(parseInt(new URL(request.url).searchParams.get('limit') || '100', 10) || 100, 1), 500)
  const { results } = await env.DB.prepare(
    `SELECT l.id, u.username AS email, l.action, m.name AS module_name, l.created_at
     FROM access_logs l
     LEFT JOIN users u ON u.id = l.user_id
     LEFT JOIN modules m ON m.id = l.module_id
     ORDER BY l.id DESC LIMIT ?`,
  ).bind(limit).all()
  return json(200, { ok: true, data: results })
}
