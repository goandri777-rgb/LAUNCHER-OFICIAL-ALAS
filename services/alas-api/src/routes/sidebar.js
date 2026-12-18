// Proyectos de la barra lateral: lectura para usuarios con sesión, escritura solo admin.
import { HttpError, json, readJson } from '../lib/http.js'
import { requireUser, requireAdmin, nowIso } from '../lib/auth.js'

const cleanName = (v) => {
  const name = String(v ?? '').trim()
  if (!name || name.length > 120) throw new HttpError(400, 'Nombre inválido')
  return name
}
const cleanStatus = (v) => {
  const s = String(v ?? 'trabajando').trim().toLowerCase()
  if (!/^[a-z_-]{2,24}$/.test(s)) throw new HttpError(400, 'Estado inválido')
  return s
}

export async function list(request, env) {
  await requireUser(request, env)
  const { results } = await env.DB.prepare('SELECT * FROM sidebar_projects ORDER BY position, created_at').all()
  return json(200, { ok: true, data: results })
}

export async function create(request, env) {
  await requireAdmin(request, env)
  const body = await readJson(request)
  const id = crypto.randomUUID()
  const position = Number.isInteger(body.position) ? body.position
    : ((await env.DB.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM sidebar_projects').first()).p)
  await env.DB.prepare('INSERT INTO sidebar_projects (id, name, status, position, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, cleanName(body.name), cleanStatus(body.status), Number(position), nowIso()).run()
  const row = await env.DB.prepare('SELECT * FROM sidebar_projects WHERE id = ?').bind(id).first()
  return json(201, { ok: true, data: [row] })
}

export async function update(request, env, { id }) {
  await requireAdmin(request, env)
  const body = await readJson(request)
  const sets = []
  const args = []
  if (body.name != null) { sets.push('name = ?'); args.push(cleanName(body.name)) }
  if (body.status != null) { sets.push('status = ?'); args.push(cleanStatus(body.status)) }
  if (body.position != null) {
    if (!Number.isInteger(body.position)) throw new HttpError(400, 'position debe ser entero')
    sets.push('position = ?'); args.push(body.position)
  }
  if (!sets.length) throw new HttpError(400, 'Nada para actualizar')
  await env.DB.prepare(`UPDATE sidebar_projects SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run()
  return json(200, { ok: true })
}

// Reordena en un solo pedido: body { ids: [id1, id2, ...] } en el orden nuevo.
export async function reorder(request, env) {
  await requireAdmin(request, env)
  const body = await readJson(request)
  if (!Array.isArray(body.ids) || body.ids.length > 500) throw new HttpError(400, 'ids inválido')
  if (body.ids.length) {
    await env.DB.batch(body.ids.map((id, i) => env.DB.prepare('UPDATE sidebar_projects SET position = ? WHERE id = ?').bind(i, String(id))))
  }
  return json(200, { ok: true })
}

export async function remove(request, env, { id }) {
  await requireAdmin(request, env)
  await env.DB.prepare('DELETE FROM sidebar_projects WHERE id = ?').bind(id).run()
  return json(200, { ok: true })
}
