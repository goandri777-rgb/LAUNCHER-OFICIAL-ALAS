// alas-api · Worker de Cloudflare: login, permisos, SSO de módulos y panel admin.
import { HttpError, json, corsHeaders } from './lib/http.js'
import * as auth from './routes/auth.js'
import * as modules from './routes/modules.js'
import * as admin from './routes/admin.js'
import * as sidebar from './routes/sidebar.js'

// [método, patrón, handler, cors abierto]
const ROUTES = [
  ['GET', '/health', () => json(200, { ok: true, service: 'alas-api' })],

  ['POST', '/auth/login', auth.login],
  ['POST', '/auth/logout', auth.logout],
  ['GET', '/auth/me', auth.me],

  ['GET', '/modules', modules.list],
  ['POST', '/modules/open', modules.open],
  ['POST', '/sso/verify', modules.verifySso, true],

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
  ['GET', '/admin/modules', admin.listModules],
  ['PATCH', '/admin/modules/:id', admin.updateModule],
  ['GET', '/admin/logs', admin.listLogs],

  ['GET', '/sidebar-projects', sidebar.list],
  ['POST', '/sidebar-projects', sidebar.create],
  ['POST', '/sidebar-projects/reorder', sidebar.reorder],
  ['PATCH', '/sidebar-projects/:id', sidebar.update],
  ['DELETE', '/sidebar-projects/:id', sidebar.remove],
].map(([method, pattern, handler, openCors = false]) => {
  const keys = []
  const rx = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([A-Za-z0-9_-]{1,64})' }) + '$')
  return { method, rx, keys, handler, openCors }
})

function match(method, path) {
  let pathMatched = null
  for (const r of ROUTES) {
    const m = path.match(r.rx)
    if (!m) continue
    pathMatched = r
    if (r.method !== method) continue
    return { route: r, params: Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]])) }
  }
  return pathMatched ? { route: pathMatched, params: null, wrongMethod: true } : null
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/'
    const method = request.method === 'HEAD' ? 'GET' : request.method

    if (method === 'OPTIONS') {
      const found = match('OPTIONS', path)
      return new Response(null, { status: 204, headers: corsHeaders(request, env, found?.route?.openCors) })
    }

    const found = match(method, path)
    const cors = corsHeaders(request, env, found?.route?.openCors)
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
  },
}
