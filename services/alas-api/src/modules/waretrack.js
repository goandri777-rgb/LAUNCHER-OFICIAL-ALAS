// Waretrack: lo que ven todos al abrir el mapa 3D (plano del predio, vistas de cámara
// de inicio y luz). Montado en /m/waretrack/* (MODULE_APIS en src/index.js).
//
//   GET  /m/waretrack/predio                 cualquiera con acceso al mapa
//   PUT  /m/waretrack/predio                 solo administradores  { base, value }
//   GET  /m/waretrack/predio/versiones       solo administradores
//   GET  /m/waretrack/predio/versiones/<n>   solo administradores
//
// Cada guardado es una fila nueva (module_config, versión = anterior + 1): queda quién y
// cuándo, y se puede volver atrás. `base` es la versión que tenía quien guarda: si otro
// administrador guardó en el medio responde 409 en vez de pisarle el cambio.
// El mapa se abre también dentro del Calendario de tareas (MODULE_VIEWS en lib/sso.js),
// con el permiso y el token del calendario: por eso la ruta acepta los dos.
import { HttpError, json, readJson } from '../lib/http.js'

const MODULE = 'waretrack'
const KEY = 'predio'
const MAX_BYTES = 256 * 1024
const KEEP = 20
const VIEW_SCOPES = ['ALL', 'CEN', 'LSB', 'FAB']
const LIGHTS = ['auto', 'dia', 'atardecer', 'noche']

// Antes de aplicar la migración la tabla no existe: el mapa abre igual, con lo estándar.
const missingTable = (e) => /module_config/.test(String(e?.message || '')) && /no such table|does not exist|relation/i.test(String(e?.message || ''))
const NOT_READY = 'Falta aplicar la actualización de la base (tabla module_config). Avisá a IT.'
const duplicate = (e) => e?.code === '23505' || /unique|duplicate key/i.test(String(e?.message || ''))

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const finite = (v, max = 1e5) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max
const vec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(n => finite(n))
const bad = (msg) => { throw new HttpError(400, msg) }

function cleanView(v, scope) {
  if (!isObj(v) || !vec3(v.t) || !vec3(v.dir) || !(finite(v.zoom) && v.zoom > 0) || !(finite(v.aw) && v.aw > 0) || !(finite(v.ah) && v.ah > 0)) bad(`Vista de cámara inválida (${scope})`)
  if (Math.hypot(...v.dir) < 1e-6) bad(`Vista de cámara inválida (${scope})`)
  const out = { t: v.t, dir: v.dir, zoom: v.zoom, aw: v.aw, ah: v.ah }
  if (v.fov !== undefined) { if (!finite(v.fov) || v.fov < 10 || v.fov > 60) bad(`Lente inválido (${scope})`); out.fov = v.fov }
  return out
}

// Forma general; el detalle del plano lo revisa la aplicación al leerlo (planFile.ts), igual que un archivo importado.
export function cleanPredio(value) {
  if (!isObj(value)) bad('Datos inválidos')
  const out = { plan: null, views: {}, light: 'auto' }
  if (value.plan != null) {
    const p = value.plan
    if (!isObj(p) || !isObj(p.road) || !finite(p.road.from) || !finite(p.road.to) || p.road.to <= p.road.from || !Array.isArray(p.cross) || p.cross.length > 40 || !isObj(p.sites)
      || (p.props !== undefined && (!Array.isArray(p.props) || p.props.length > 200)) || (p.lamps !== undefined && (!Array.isArray(p.lamps) || p.lamps.length > 300))) bad('El plano del predio no es válido')
    out.plan = p
  }
  if (value.views != null) {
    if (!isObj(value.views)) bad('Vistas inválidas')
    for (const [k, v] of Object.entries(value.views)) {
      if (!VIEW_SCOPES.includes(k)) bad(`Vista desconocida: ${String(k).slice(0, 20)}`)
      if (v) out.views[k] = cleanView(v, k)
    }
  }
  if (value.light != null) { if (!LIGHTS.includes(value.light)) bad('Luz inválida'); out.light = value.light }
  return out
}

const shape = (r) => r && { version: Number(r.version), updatedAt: r.updated_at, updatedBy: r.updated_by_name || null, value: JSON.parse(r.value) }
const latest = (env) => env.DB.prepare('SELECT version, value, updated_at, updated_by_name FROM module_config WHERE module = ? AND key = ? ORDER BY version DESC LIMIT 1').bind(MODULE, KEY).first()
const requireAdmin = (access) => { if (access.user.role !== 'admin') throw new HttpError(403, 'Solo un administrador puede cambiar lo que ven todos') }

async function read(env, access) {
  const canEdit = access.user.role === 'admin'
  try { return json(200, { ok: true, ready: true, canEdit, data: shape(await latest(env)) || null }) } catch (e) {
    if (missingTable(e)) return json(200, { ok: true, ready: false, canEdit, data: null })
    throw e
  }
}

async function save(request, env, access) {
  requireAdmin(access)
  const body = await readJson(request, MAX_BYTES)
  const value = cleanPredio(body.value)
  const base = Number(body.base ?? 0)
  if (!Number.isInteger(base) || base < 0) bad('Versión inválida')
  const conflict = () => new HttpError(409, 'Otro administrador guardó cambios mientras editabas. Cargá lo último y volvé a intentar.')
  try {
    const cur = Number((await latest(env))?.version || 0)
    if (cur !== base) throw conflict()
    const version = base + 1, at = new Date().toISOString(), by = access.user.full_name || access.user.username
    try {
      await env.DB.prepare('INSERT INTO module_config (module, key, version, value, updated_at, updated_by, updated_by_name) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(MODULE, KEY, version, JSON.stringify(value), at, access.user.id, by).run()
    } catch (e) { if (duplicate(e)) throw conflict(); throw e }
    await env.DB.prepare('DELETE FROM module_config WHERE module = ? AND key = ? AND version <= ?').bind(MODULE, KEY, version - KEEP).run()
    return json(200, { ok: true, data: { version, updatedAt: at, updatedBy: by, value } })
  } catch (e) {
    if (missingTable(e)) throw new HttpError(503, NOT_READY)
    throw e
  }
}

async function versions(env, access, n) {
  requireAdmin(access)
  try {
    if (n !== undefined) {
      const row = await env.DB.prepare('SELECT version, value, updated_at, updated_by_name FROM module_config WHERE module = ? AND key = ? AND version = ?').bind(MODULE, KEY, n).first()
      if (!row) throw new HttpError(404, 'Esa versión ya no está guardada')
      return json(200, { ok: true, data: shape(row) })
    }
    const { results } = await env.DB.prepare('SELECT version, updated_at, updated_by_name FROM module_config WHERE module = ? AND key = ? ORDER BY version DESC LIMIT ?').bind(MODULE, KEY, KEEP).all()
    return json(200, { ok: true, data: (results || []).map(r => ({ version: Number(r.version), updatedAt: r.updated_at, updatedBy: r.updated_by_name || null })) })
  } catch (e) {
    if (missingTable(e)) return json(200, { ok: true, data: [] })
    throw e
  }
}

export async function handle(request, env, access, rest) {
  const path = String(rest || '').replace(/^\/+|\/+$/g, '')
  if (path === 'predio' && request.method === 'GET') return read(env, access)
  if (path === 'predio' && request.method === 'PUT') return save(request, env, access)
  const m = path.match(/^predio\/versiones(?:\/(\d{1,9}))?$/)
  if (m && request.method === 'GET') return versions(env, access, m[1] === undefined ? undefined : Number(m[1]))
  throw new HttpError(404, 'Ruta no encontrada')
}
