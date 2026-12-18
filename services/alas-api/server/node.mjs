// alas-api · servidor Node: desarrollo local y opción de servidor propio.
//
//   node server/node.mjs                (lee .env del servicio si existe; ENV_FILE=… para otro)
//
// Corre el mismo src/index.js del Worker que usa la función de Vercel (api/index.mjs),
// con la misma lógica común (server/runtime.mjs): convierte cada request de node:http
// en un Request web estándar, llama a `fetch(request, env, ctx)` y escribe el Response
// de vuelta (en streaming).
//
// Base (DB_ENGINE): pglite por defecto (desarrollo, carpeta PGLITE_DIR; aplica
// supabase/schema y seed solo), postgres (DATABASE_URL, p. ej. Supabase) o sqlite
// (server/sqlite-d1.mjs, respaldo de pruebas). Archivos: Supabase Storage si hay SUPABASE_URL; si no, disco
// (FILES_DIR, default data/files).
//
// IP del cliente (CF-Connecting-IP): la del socket; con TRUST_PROXY=1, el último salto
// de X-Forwarded-For (lo agrega nuestro proxy inverso). La que mande el cliente se descarta.
import './register.mjs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { SERVICE_ROOT, ConfigError, buildEnv, cleanIp, createContext, isTrue } from './runtime.mjs'

// ── configuración ──────────────────────────────────────────────────────────

const envFile = process.env.ENV_FILE ? path.resolve(process.env.ENV_FILE) : path.join(SERVICE_ROOT, '.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)

const E = process.env
const log = (...a) => console.log(new Date().toISOString(), ...a)
const logError = (...a) => console.error(new Date().toISOString(), ...a)
function fail(msg) { logError(`[alas-api] No arranca: ${msg}`); process.exit(1) }

const int = (name, def) => {
  const v = E[name]
  if (v === undefined || v === '') return def
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0) fail(`${name} debe ser un número`)
  return n
}
const fromRoot = (p) => path.resolve(SERVICE_ROOT, p)
const dbIndexUrl = pathToFileURL(path.join(SERVICE_ROOT, 'src', 'lib', 'db', 'index.js')).href

const HOST = E.HOST || '127.0.0.1'
const PORT = int('PORT', 8787)
const TRUST_PROXY = isTrue(E.TRUST_PROXY)
const MAX_BODY_BYTES = int('MAX_BODY_MB', 30) * 1024 * 1024
const REQUEST_TIMEOUT_MS = int('REQUEST_TIMEOUT_MS', 120_000)   // recibir el request completo (incl. body)
const RESPONSE_TIMEOUT_MS = int('RESPONSE_TIMEOUT_MS', 120_000) // que la API arme la respuesta
const HEADERS_TIMEOUT_MS = int('HEADERS_TIMEOUT_MS', 20_000)
const KEEP_ALIVE_TIMEOUT_MS = int('KEEP_ALIVE_TIMEOUT_MS', 65_000) // > timeout de keep-alive del proxy
const SHUTDOWN_TIMEOUT_MS = int('SHUTDOWN_TIMEOUT_MS', 10_000)

// env del Worker: variables de entorno (strings) + env.FILES (+ bases SQLite si DB_ENGINE=sqlite).
let env, DB_ENGINE
try {
  const built = buildEnv(E, { platform: 'node' })
  env = built.env
  DB_ENGINE = built.engine
  for (const w of built.warnings) log('[alas-api] AVISO:', w)
} catch (err) {
  fail(err instanceof ConfigError ? err.message : (err?.stack || err))
}
if (['sqlite', 'pglite'].includes(DB_ENGINE) && E.NODE_ENV === 'production') log(`[alas-api] AVISO: DB_ENGINE=${DB_ENGINE} es solo para desarrollo y pruebas`)

let sqliteDbs = null
if (DB_ENGINE === 'sqlite') {
  const { openSqliteDatabases } = await import('./sqlite-d1.mjs')
  // Mismos bindings que el resto de los motores; si no está, se deducen de las carpetas migrations*.
  let bindings
  try { bindings = (await import(dbIndexUrl)).DB_BINDINGS } catch { /* sin lista */ }
  try {
    sqliteDbs = openSqliteDatabases(SERVICE_ROOT, fromRoot(E.SQLITE_DIR || 'data/sqlite'), bindings)
  } catch (err) {
    fail(`SQLite: ${err.message}`)
  }
  Object.assign(env, sqliteDbs)
}
// Con postgres / pglite, src/index.js reemplaza env.DB, env.DB_FLETE, … por el
// adaptador (withDatabases de src/lib/db/index.js) en cada request.

const worker = (await import(pathToFileURL(path.join(SERVICE_ROOT, 'src', 'index.js')).href)).default
if (typeof worker?.fetch !== 'function') fail('src/index.js no exporta default { fetch }')

// Tareas en segundo plano (ctx.waitUntil): se esperan al apagar.
const { ctx, settle } = createContext(null, { onError: (err) => logError('[alas-api] waitUntil:', err?.stack || err) })

// ── request: node → web ────────────────────────────────────────────────────

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'te', 'trailer', 'upgrade', 'http2-settings'])

// Con TRUST_PROXY=1, el último salto de X-Forwarded-For (lo agrega nuestro proxy;
// lo anterior lo puede inventar el cliente). Si no, la IP del socket.
function clientIp(req) {
  if (TRUST_PROXY) {
    const xff = req.headers['x-forwarded-for']
    if (xff) {
      const ip = cleanIp(String(xff).split(',').map(s => s.trim()).filter(Boolean).pop())
      if (ip) return ip
    }
  }
  return cleanIp(req.socket.remoteAddress)
}

const lastHeaderValue = (v) => String(v || '').split(',').map(s => s.trim()).filter(Boolean).pop() || ''
const HOST_RX = /^(?:[A-Za-z0-9.-]{1,253}|\[[0-9A-Fa-f:.]{2,45}\])(?::\d{1,5})?$/
const fallbackHost = `${net.isIPv6(HOST) ? `[${HOST}]` : HOST}:${PORT}`

// Sin stack: src/index.js lo loguea como error interno y no aporta nada.
class BodyTooLarge extends Error {
  constructor() {
    super(`Solicitud demasiado grande (límite MAX_BODY_MB=${MAX_BODY_BYTES / 1048576})`)
    this.stack = `BodyTooLarge: ${this.message}`
  }
}

// Body en streaming, con límite. Se lee recién cuando el handler lo pide
// (si no lo lee, node descarta el resto y la conexión sigue viva).
function bodyStream(req, state) {
  let it = null
  let received = 0
  return new ReadableStream({
    async pull(controller) {
      it ??= req[Symbol.asyncIterator]()
      const { value, done } = await it.next()
      if (done) return controller.close()
      received += value.length
      if (received > MAX_BODY_BYTES) {
        state.tooLarge = true
        controller.error(new BodyTooLarge())
        return
      }
      controller.enqueue(new Uint8Array(value.buffer, value.byteOffset, value.length))
    },
    async cancel() {
      await it?.return?.()
    },
  }, { highWaterMark: 0 })
}

function toRequest(req, signal, state) {
  const proto = TRUST_PROXY && lastHeaderValue(req.headers['x-forwarded-proto']).toLowerCase() === 'https' ? 'https' : 'http'
  const host = HOST_RX.test(req.headers.host || '') ? req.headers.host : fallbackHost
  // Concatenar (no new URL(req.url, base)): "//otro-host/x" debe quedar como ruta.
  const url = new URL(`${proto}://${host}${req.url}`)

  const headers = new Headers()
  const raw = req.rawHeaders
  for (let i = 0; i < raw.length; i += 2) {
    const name = raw[i].toLowerCase()
    if (HOP_BY_HOP.has(name) || name === 'cf-connecting-ip') continue // la IP la pone el servidor, nunca el cliente
    try { headers.append(raw[i], raw[i + 1]) } catch { /* header inválido: se descarta */ }
  }
  const ip = clientIp(req)
  if (ip) headers.set('CF-Connecting-IP', ip)

  const method = req.method
  const hasBody = method !== 'GET' && method !== 'HEAD' &&
    (req.headers['transfer-encoding'] !== undefined || Number(req.headers['content-length'] || 0) > 0)

  return new Request(url, {
    method,
    headers,
    body: hasBody ? bodyStream(req, state) : null,
    duplex: 'half',
    signal,
  })
}

// ── response: web → node ───────────────────────────────────────────────────

function plainJson(res, status, reason) {
  const body = JSON.stringify({ ok: false, reason })
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(body)
}

async function writeResponse(req, res, response, forceClose) {
  res.statusCode = response.status
  if (response.statusText) res.statusMessage = response.statusText
  for (const [name, value] of response.headers) {
    if (name === 'set-cookie' || HOP_BY_HOP.has(name)) continue
    res.setHeader(name, value)
  }
  const cookies = response.headers.getSetCookie()
  if (cookies.length) res.setHeader('Set-Cookie', cookies)
  if (forceClose) res.setHeader('Connection', 'close')

  const noBody = req.method === 'HEAD' || response.status === 204 || response.status === 304 || !response.body
  if (noBody) {
    if (response.body) response.body.cancel().catch(() => {})
    res.end()
    return
  }
  try {
    await pipeline(Readable.fromWeb(response.body), res)
  } catch (err) {
    // El cliente cortó la conexión a mitad de la respuesta: no es un error del servidor.
    if (!res.destroyed && err?.code !== 'ERR_STREAM_PREMATURE_CLOSE') logError('[alas-api] respuesta:', err?.message || err)
    res.destroy()
  }
}

// ── servidor ───────────────────────────────────────────────────────────────

let shuttingDown = false

function safePath(url) {
  const p = String(url || '').split('?')[0].replace(/[^\x21-\x7e]/g, '?')
  return p.length > 160 ? p.slice(0, 160) + '…' : p
}

async function handle(req, res) {
  const started = performance.now()
  const method = req.method
  res.on('close', () => {
    const ms = Math.round(performance.now() - started)
    log(`${method} ${safePath(req.url)} ${res.headersSent ? res.statusCode : '-'} ${ms}ms${res.writableFinished ? '' : ' (cortado)'}`)
  })

  if (!String(req.url).startsWith('/')) return plainJson(res, 400, 'Ruta inválida')
  const declared = Number(req.headers['content-length'] || 0)
  if (declared > MAX_BODY_BYTES) {
    res.setHeader('Connection', 'close')
    return plainJson(res, 413, 'Solicitud demasiado grande')
  }

  const ac = new AbortController()
  res.on('close', () => { if (!res.writableFinished) ac.abort() })
  const state = { tooLarge: false }

  let request
  try {
    request = toRequest(req, ac.signal, state)
  } catch {
    return plainJson(res, 400, 'Solicitud inválida')
  }

  let timer
  let response
  try {
    response = await Promise.race([
      worker.fetch(request, env, ctx),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { timeout: true })), RESPONSE_TIMEOUT_MS) }),
    ])
  } catch (err) {
    if (res.destroyed) return
    if (state.tooLarge) { res.setHeader('Connection', 'close'); return plainJson(res, 413, 'Solicitud demasiado grande') }
    if (err?.timeout) { ac.abort(); res.setHeader('Connection', 'close'); return plainJson(res, 504, 'La API tardó demasiado. Intentá de nuevo.') }
    logError('[alas-api]', method, safePath(req.url), err?.stack || err)
    return plainJson(res, 500, 'Error interno. Intentá de nuevo.')
  } finally {
    clearTimeout(timer)
  }

  if (res.destroyed) { response?.body?.cancel().catch(() => {}); return }
  if (state.tooLarge) {
    response?.body?.cancel().catch(() => {})
    res.setHeader('Connection', 'close')
    return plainJson(res, 413, 'Solicitud demasiado grande')
  }
  if (!(response instanceof Response)) {
    logError('[alas-api]', method, safePath(req.url), 'el handler no devolvió un Response')
    return plainJson(res, 500, 'Error interno. Intentá de nuevo.')
  }
  await writeResponse(req, res, response, shuttingDown)
}

const server = http.createServer({
  requestTimeout: REQUEST_TIMEOUT_MS,
  headersTimeout: HEADERS_TIMEOUT_MS,
  keepAliveTimeout: KEEP_ALIVE_TIMEOUT_MS,
}, (req, res) => {
  handle(req, res).catch(err => {
    logError('[alas-api] fallo inesperado:', err?.stack || err)
    if (!res.headersSent) plainJson(res, 500, 'Error interno. Intentá de nuevo.')
    else res.destroy()
  })
})

server.on('clientError', (err, socket) => {
  if (!socket.writable) return socket.destroy()
  const status = err?.code === 'HPE_HEADER_OVERFLOW' ? 431 : err?.code === 'ERR_HTTP_REQUEST_TIMEOUT' ? 408 : 400
  socket.end(`HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
})

server.on('error', (err) => {
  fail(err?.code === 'EADDRINUSE' ? `el puerto ${HOST}:${PORT} ya está en uso` : (err?.message || String(err)))
})

server.listen(PORT, HOST, () => {
  const a = server.address()
  log(`[alas-api] escuchando en http://${net.isIPv6(a.address) ? `[${a.address}]` : a.address}:${a.port} · motor ${DB_ENGINE} · proxy ${TRUST_PROXY ? 'confiable (X-Forwarded-For)' : 'no (IP del socket)'}`)
  if (DB_ENGINE !== 'sqlite') checkDatabase()
})

// Prueba de conexión al arrancar (no corta el arranque: la base puede levantar después).
async function checkDatabase() {
  try {
    const { withDatabases, releaseDatabases } = await import(dbIndexUrl)
    const probeCtx = createContext(null).ctx
    const dbEnv = withDatabases(env, probeCtx)
    try {
      const row = await dbEnv.DB.prepare('SELECT 1 AS ok').first()
      log(row?.ok == 1 ? `[alas-api] base (${DB_ENGINE}): conexión OK` : `[alas-api] base (${DB_ENGINE}): respuesta inesperada`)
    } finally {
      if (dbEnv !== env && typeof releaseDatabases === 'function') await releaseDatabases(dbEnv, probeCtx)
    }
  } catch (err) {
    logError(`[alas-api] AVISO base (${DB_ENGINE}): no se pudo conectar todavía:`, err?.code || err?.message || err)
  }
}

// ── apagado ordenado ───────────────────────────────────────────────────────

async function closeDatabases() {
  if (sqliteDbs) await Promise.allSettled(Object.values(sqliteDbs).map(db => db.close()))
  if (DB_ENGINE === 'sqlite') return
  try {
    const mod = await import(dbIndexUrl)
    if (typeof mod.closeAllPools === 'function') await mod.closeAllPools()
  } catch (err) {
    logError(`[alas-api] cerrando la base (${DB_ENGINE}):`, err?.message || err)
  }
}

async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  log(`[alas-api] apagando (${signal})…`)
  setTimeout(() => { logError('[alas-api] apagado forzado'); process.exit(1) }, SHUTDOWN_TIMEOUT_MS + 5000).unref()
  const closed = new Promise(resolve => server.close(resolve))
  server.closeIdleConnections()
  const force = setTimeout(() => server.closeAllConnections(), SHUTDOWN_TIMEOUT_MS)
  force.unref()
  await closed
  clearTimeout(force)
  await settle()
  await closeDatabases()
  log('[alas-api] detenido')
  process.exit(0)
}

for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) {
  try { process.on(sig, () => shutdown(sig)) } catch { /* señal no disponible en esta plataforma */ }
}
process.on('unhandledRejection', (err) => logError('[alas-api] promesa rechazada sin manejar:', err?.stack || err))
process.on('uncaughtException', (err) => { logError('[alas-api] excepción no controlada:', err?.stack || err); process.exit(1) })
