// alas-api · Worker de Cloudflare: login, permisos, SSO de módulos y panel admin.
import { HttpError, json, corsHeaders } from './lib/http.js'
import * as auth from './routes/auth.js'
import * as modules from './routes/modules.js'
import * as admin from './routes/admin.js'
import * as sidebar from './routes/sidebar.js'
import * as data from './routes/data.js'
import CLIENT_JS from './generated/alas-client-text.js'
import CURSOR_JS from './generated/alas-cursor-text.js'
import SOUND_JS from './generated/alas-sound-text.js'
import * as files from './routes/files.js'
import { checkModuleToken, modulesReaching, moduleUrl } from './lib/sso.js'
import * as monitoreoPedidos from './modules/monitoreo-pedidos.js'
import * as personal from './modules/personal.js'
import * as waretrack from './modules/waretrack.js'
import { withDatabases, releaseDatabases } from './lib/db/index.js'
import { loadModules } from './lib/auth.js'

// Módulos con API propia (rutas a medida), montados en /m/<módulo>/...
// accessKeys: permisos de módulo que habilitan la API (alcanza con uno).
const MODULE_APIS = {
  'monitoreo-pedidos': { handle: monitoreoPedidos.handle, accessKeys: ['monitoreo-pedidos'] },
  personal: { handle: personal.handle, accessKeys: ['personal', 'estibadores-bg'] },
  // el mapa 3D también se abre dentro del Calendario de tareas (MODULE_VIEWS en lib/sso.js)
  waretrack: { handle: waretrack.handle, accessKeys: ['waretrack', 'calendario'] },
}


// [método, patrón, handler, cors]  cors: false = ALLOWED_ORIGINS · 'open' = cualquiera · 'module' = dominio del módulo
const ROUTES = [
  ['GET', '/health', () => json(200, { ok: true, service: 'alas-api' })],

  ['POST', '/auth/login', auth.login],
  ['POST', '/auth/logout', auth.logout],
  ['GET', '/auth/me', auth.me],
  ['POST', '/auth/heartbeat', auth.heartbeat],
  ['POST', '/auth/password', auth.changePassword],

  ['GET', '/modules', modules.list],
  ['POST', '/modules/open', modules.open],
  ['POST', '/sso/verify', modules.verifySso, 'open'],
  ['POST', '/sso/refresh', modules.refreshSso, 'open'],
  ['GET', '/client/alas-client.js', serveClient, 'open'],
  ['GET', '/client/alas-cursor.js', serveCursor, 'open'],
  ['GET', '/client/alas-sound.js', serveSound, 'open'],
  ['GET', '/client/version.json', serveClientVersion, 'open'],
  ['POST', '/data/:module/:table', data.query, 'module'],
  ['POST', '/rpc/:module/:fn', data.rpc, 'module'],
  ['*', '/m/:module/*', moduleApi, 'module'],
  ['POST', '/files/:module/:bucket/*', files.upload, 'module'],
  ['GET', '/files/:module/:bucket/*', files.serve, 'open'],
  ['DELETE', '/files/:module/:bucket/*', files.remove, 'module'],

  ['GET', '/admin/users', admin.listUsers],
  ['POST', '/admin/users', admin.createUser],
  ['PATCH', '/admin/users/:id', admin.editUser],
  ['DELETE', '/admin/users/:id', admin.deleteUser],
  ['POST', '/admin/users/:id/active', admin.setActive],
  ['POST', '/admin/users/:id/blocked', admin.setBlocked],
  ['POST', '/admin/users/:id/password', admin.setPassword],
  ['GET', '/admin/users/:id/permissions', admin.getPermissions],
  ['PUT', '/admin/users/:id/permissions/:moduleId', admin.setPermission],
  ['DELETE', '/admin/users/:id/permissions/:moduleId', admin.setPermission],
  ['GET', '/admin/scopes', admin.listScopes],
  ['GET', '/admin/users/:id/scopes', admin.getScopes],
  ['PUT', '/admin/users/:id/scopes/:scope', admin.setScope],
  ['GET', '/admin/modules', admin.listModules],
  ['PATCH', '/admin/modules/:id', admin.updateModule],
  ['GET', '/admin/logs', admin.listLogs],
  ['GET', '/admin/connections', admin.listConnections],
  ['POST', '/admin/reload-all', admin.forceReloadAll],
  ['POST', '/admin/users/:id/reload', admin.forceReloadUser],
  ['POST', '/admin/users/:id/logout', admin.logoutUser],

  ['GET', '/sidebar-projects', sidebar.list],
  ['POST', '/sidebar-projects', sidebar.create],
  ['POST', '/sidebar-projects/reorder', sidebar.reorder],
  ['PATCH', '/sidebar-projects/:id', sidebar.update],
  ['DELETE', '/sidebar-projects/:id', sidebar.remove],
].map(([method, pattern, handler, cors = false]) => {
  const keys = []
  let source = pattern.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([A-Za-z0-9_-]{1,64})' })
  if (source.endsWith('/*')) { source = source.slice(0, -2) + '(/.*)'; keys.push('rest') }
  const rx = new RegExp('^' + source + '$')
  return { method, rx, keys, handler, cors }
})

// /m/<módulo>/<resto>: valida token y permiso del módulo y delega en su API.
async function moduleApi(request, env, { module: moduleKey, rest }) {
  const api = MODULE_APIS[moduleKey]
  if (!api) throw new HttpError(404, 'Ruta no encontrada')
  const m = (request.headers.get('Authorization') || '').match(/^Bearer\s+(\S+)$/i)
  if (!m) throw new HttpError(401, 'Abrí este módulo desde el launcher')
  const access = await checkModuleToken(env, m[1])
  if (!access) throw new HttpError(401, 'La sesión del módulo venció. Volvé a abrirlo desde el launcher.')
  if (!access.scope.some(k => api.accessKeys.includes(k))) throw new HttpError(403, 'Esta sesión es de otro módulo. Abrilo desde el launcher.')
  if (!access.usable.some(u => api.accessKeys.includes(u.key))) throw new HttpError(403, 'No tenés permiso para este módulo')
  return api.handle(request, env, access, rest)
}

// Huella de cada script del cliente (cambia cuando se publica una versión nueva).
// El launcher compara la del cursor y la del sonido (/client/version.json) para avisar
// "Nueva versión" también cuando cambian ellos, aunque el launcher siga igual (28 dic 2026).
function huella(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return (h >>> 0).toString(36) + text.length.toString(36)
}
const TAG = { client: huella(CLIENT_JS), cursor: huella(CURSOR_JS), sound: huella(SOUND_JS) }

function serveCursor(request) { return serveScript(request, CURSOR_JS, TAG.cursor) }
function serveSound(request) { return serveScript(request, SOUND_JS, TAG.sound) }
function serveClient(request) { return serveScript(request, CLIENT_JS, TAG.client) }
// no-cache + ETag: el navegador pregunta en cada carga y, si no cambió, recibe un 304 sin
// cuerpo. Antes (max-age=300) una recarga justo después de publicar seguía con el script viejo.
function serveScript(request, text, tag) {
  const etag = `"${tag}"`
  const headers = {
    'Content-Type': 'application/javascript; charset=utf-8',
    'Cache-Control': 'no-cache',
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
  }
  // W/: algunos intermediarios lo marcan como débil al comprimir
  const pedido = (request?.headers.get('If-None-Match') || '').split(',').map(t => t.trim().replace(/^W\//, ''))
  if (pedido.includes(etag)) return new Response(null, { status: 304, headers })
  return new Response(text, { headers })
}
function serveClientVersion() {
  return new Response(JSON.stringify({ cursor: TAG.cursor, sound: TAG.sound }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

// CORS de rutas de datos: el origen de la URL configurada para el módulo.
// Sale del catálogo en caché (lib/auth-cache.js, 30 s): los OPTIONS y cada
// request de módulo ya no consultan la base.
async function moduleOrigin(env, moduleKey, requestOrigin) {
  if (!moduleKey) return null
  // Incluye los módulos que le piden prestadas tablas (MODULE_SHARES).
  const keys = modulesReaching(moduleKey)
  try {
    const all = await loadModules(env)
    // las apps de las vistas (p. ej. Waretrack) cuentan aunque no tengan fila en el catálogo
    const results = keys.map(k => all.find(m => m.key === k) || { key: k })
    const origins = results.map(r => { try { return new URL(moduleUrl(env, r)).origin } catch { return null } }).filter(Boolean)
    return origins.find(o => o === requestOrigin) || origins[0] || null
  } catch {
    return null
  }
}

async function corsFor(request, env, found) {
  const kind = found?.route?.cors
  if (kind === 'open') return corsHeaders(request, env, true)
  if (kind === 'module') {
    const key = found.params?.module || found.path?.split('/')[2]
    return corsHeaders(request, env, false, await moduleOrigin(env, key, request.headers.get('Origin')))
  }
  return corsHeaders(request, env, false)
}

function match(method, path) {
  let pathMatched = null
  for (const r of ROUTES) {
    const m = path.match(r.rx)
    if (!m) continue
    pathMatched = r
    if (r.method !== method && r.method !== '*') continue
    return { route: r, params: Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]])), path }
  }
  return pathMatched ? { route: pathMatched, params: null, wrongMethod: true, path } : null
}

export default {
  // DB_ENGINE=postgres|pglite: los bindings de base pasan al adaptador Postgres (ver lib/db/index.js).
  async fetch(request, env, ctx) {
    const dbEnv = withDatabases(env, ctx)
    if (dbEnv === env) return handle(request, env)
    try {
      return await handle(request, dbEnv)
    } finally {
      releaseDatabases(dbEnv, ctx)
    }
  },
}

async function handle(request, env) {
  const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/'
  const method = request.method === 'HEAD' ? 'GET' : request.method

  if (method === 'OPTIONS') {
    const found = match('OPTIONS', path)
    return new Response(null, { status: 204, headers: await corsFor(request, env, found) })
  }

  const found = match(method, path)
  const cors = await corsFor(request, env, found)
  const withCors = (res) => { for (const [k, v] of Object.entries(cors)) res.headers.set(k, v); return res }

  if (!found) return withCors(json(404, { ok: false, reason: 'Ruta no encontrada' }))
  if (found.wrongMethod) return withCors(json(405, { ok: false, reason: 'Método no permitido' }))

  try {
    return withCors(await found.route.handler(request, env, found.params))
  } catch (err) {
    if (err instanceof HttpError) {
      return withCors(json(err.status, { ok: false, reason: err.reason, ...err.extra }))
    }
    console.error('[alas-api]', method, path, err?.stack || err)
    return withCors(json(500, { ok: false, reason: 'Error interno. Intentá de nuevo.' }))
  }
}
