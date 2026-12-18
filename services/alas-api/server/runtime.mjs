// Lógica común para correr el Worker (src/index.js) fuera de Cloudflare:
// la usan la función de Vercel (api/index.mjs) y el servidor Node (server/node.mjs).
//
//   buildEnv(process.env, { platform })  → env del Worker (variables + env.FILES), validado
//   createContext(waitUntil?)            → ctx { waitUntil } por request
//   prepareVercelRequest(request)        → ruta original + CF-Connecting-IP real
//   withClientIp(request, ip)            → borra el CF-Connecting-IP del cliente y pone el real
//
// La base la elige src/lib/db (withDatabases(env, ctx)) según DB_ENGINE:
//   postgres → DATABASE_URL (Supabase, producción) · pglite → desarrollo local
//   sqlite   → server/sqlite-d1.mjs (solo servidor Node, respaldo de pruebas)
import net from 'node:net'
import path from 'node:path'
import { Buffer } from 'node:buffer'
import { fileURLToPath } from 'node:url'
import { createFilesStore } from './files-store.mjs'
import { createSupabaseFilesStore } from './files-supabase.mjs'

export const SERVICE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export class ConfigError extends Error {
  constructor(message) { super(message); this.name = 'ConfigError' }
}

const ENGINES = {
  vercel: ['postgres'],                       // serverless: nada en disco local
  node: ['pglite', 'postgres', 'sqlite'],
}
const DEFAULT_ENGINE = { vercel: 'postgres', node: 'pglite' }

// Variables que solo usa este runtime: no pasan al env del Worker.
const RUNTIME_ONLY = ['SUPABASE_SERVICE_ROLE_KEY']

export const isTrue = (v) => ['1', 'true', 'yes', 'si', 'sí'].includes(String(v ?? '').trim().toLowerCase())

// ── env ────────────────────────────────────────────────────────────────────

// Devuelve { env, engine, warnings }. Lanza ConfigError con un mensaje que nombra la
// variable que falta, NUNCA su valor.
export function buildEnv(source = process.env, {
  platform = 'node',
  serviceRoot = SERVICE_ROOT,
  fetch: fetchImpl, // solo pruebas: fetch simulado para Supabase Storage
} = {}) {
  if (!ENGINES[platform]) throw new ConfigError(`plataforma desconocida: ${platform}`)
  const E = source
  const warnings = []
  const str = (name) => (E[name] === undefined || E[name] === null ? '' : String(E[name]).trim())

  // Secretos de sesión y SSO: siempre obligatorios (también en desarrollo).
  for (const name of ['AUTH_SECRET', 'SSO_SECRET']) {
    if (!E[name] || Buffer.byteLength(String(E[name])) < 32) {
      throw new ConfigError(`falta ${name} (mínimo 32 bytes; generalo con: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")`)
    }
  }
  if (String(E.AUTH_SECRET) === String(E.SSO_SECRET)) throw new ConfigError('AUTH_SECRET y SSO_SECRET deben ser distintos')

  const engine = (str('DB_ENGINE') || DEFAULT_ENGINE[platform]).toLowerCase()
  if (!ENGINES[platform].includes(engine)) {
    throw new ConfigError(platform === 'vercel'
      ? `DB_ENGINE="${engine}" no sirve en Vercel (el disco es efímero): usá "postgres"`
      : `DB_ENGINE debe ser uno de: ${ENGINES[platform].join(', ')}`)
  }
  if (engine === 'postgres') {
    const raw = str('DATABASE_URL')
    if (!raw) throw new ConfigError('falta DATABASE_URL (cadena del pooler de Supabase en modo transacción, puerto 6543)')
    let u
    try { u = new URL(raw) } catch { throw new ConfigError('DATABASE_URL no es una URL válida') }
    if (!['postgres:', 'postgresql:'].includes(u.protocol)) throw new ConfigError('DATABASE_URL debe empezar con postgresql://')
    // Avisos sin la URL (lleva la contraseña): solo host genérico y puerto.
    if (platform === 'vercel' && /^db\.[^.]+\.supabase\.co$/i.test(u.hostname)) {
      warnings.push('DATABASE_URL apunta a la conexión directa de Supabase (solo IPv6): desde Vercel usá el pooler en modo transacción (puerto 6543). Ver DEPLOY-VERCEL.md')
    } else if (platform === 'vercel' && /pooler\.supabase\.com$/i.test(u.hostname) && u.port !== '6543' && !E.DATABASE_POOL_MODE) {
      warnings.push(`DATABASE_URL usa el pooler en el puerto ${u.port || '5432'} (modo sesión, ~15 clientes en el plan gratis): para Vercel se recomienda el modo transacción (6543)`)
    }
  }

  if (!str('ALLOWED_ORIGINS')) warnings.push('ALLOWED_ORIGINS vacío: el launcher no va a poder llamar a la API')
  if (platform === 'vercel' && isTrue(E.ALLOW_LOCAL_MODULES) && str('VERCEL_ENV') === 'production') {
    warnings.push('ALLOW_LOCAL_MODULES=true en producción: solo debería usarse en pruebas locales')
  }

  // env del Worker: variables (strings). Defaults como en wrangler.jsonc.
  const env = { ALLOW_LOCAL_MODULES: 'false' }
  for (const [k, v] of Object.entries(E)) {
    if (v === undefined || RUNTIME_ONLY.includes(k)) continue
    env[k] = String(v)
  }
  env.DB_ENGINE = engine

  // Archivos: Supabase Storage si está configurado; si no, disco (solo Node).
  const supabaseUrl = str('SUPABASE_URL')
  if (supabaseUrl) {
    try {
      env.FILES = createSupabaseFilesStore({
        url: supabaseUrl,
        serviceKey: str('SUPABASE_SERVICE_ROLE_KEY'),
        bucket: str('SUPABASE_BUCKET') || undefined,
        ...(fetchImpl ? { fetch: fetchImpl } : {}),
      })
    } catch (err) {
      throw new ConfigError(`Storage: ${err.message}`)
    }
  } else if (platform === 'node') {
    env.FILES = createFilesStore(path.resolve(serviceRoot, str('FILES_DIR') || 'data/files'))
  } else {
    warnings.push('falta SUPABASE_URL: las rutas /files/* van a responder 500 hasta configurarlo')
  }
  if (supabaseUrl && !str('SUPABASE_SERVICE_ROLE_KEY')) throw new ConfigError('falta SUPABASE_SERVICE_ROLE_KEY')

  if (engine === 'pglite' && !env.PGLITE_DIR) env.PGLITE_DIR = path.resolve(serviceRoot, 'data/pglite')

  return { env, engine, warnings }
}

// ── ctx.waitUntil ──────────────────────────────────────────────────────────

// Con `waitUntil` de la plataforma (Vercel), las tareas siguen después de responder.
// Sin él, quedan anotadas y `settle()` las espera (Vercel: antes de devolver la
// respuesta; Node: al apagar).
export function createContext(platformWaitUntil, { onError = (err) => console.error('[alas-api] waitUntil:', err?.stack || err) } = {}) {
  const pending = new Set()
  const external = typeof platformWaitUntil === 'function'
  const ctx = {
    waitUntil(p) {
      const tracked = Promise.resolve(p).catch(onError)
      if (external) {
        try { platformWaitUntil(tracked); return } catch { /* fuera de un request de Vercel: se espera acá */ }
      }
      pending.add(tracked)
      tracked.finally(() => pending.delete(tracked))
    },
    passThroughOnException() {},
  }
  return { ctx, external, pending, settle: () => Promise.allSettled([...pending]).then(() => {}) }
}

// waitUntil de Vercel: @vercel/functions si está instalado; si no, el contexto de
// request que expone el runtime de Vercel (es lo mismo que hace ese paquete).
export async function resolveVercelWaitUntil() {
  try {
    const mod = await import('@vercel/functions')
    if (typeof mod.waitUntil === 'function') return mod.waitUntil
  } catch { /* paquete no instalado */ }
  const ctxSymbol = Symbol.for('@vercel/request-context')
  return (p) => {
    const fn = globalThis[ctxSymbol]?.get?.()?.waitUntil
    if (typeof fn !== 'function') throw new Error('sin contexto de Vercel')
    return fn(p)
  }
}

// ── IP real ────────────────────────────────────────────────────────────────

// IP sin puerto ni prefijo IPv4-mapped; null si no es una IP válida.
export function cleanIp(raw) {
  let s = String(raw ?? '').trim()
  if (!s) return null
  let m
  if ((m = /^\[([^\]]+)\](?::\d+)?$/.exec(s))) s = m[1]
  else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(s)) s = s.slice(0, s.lastIndexOf(':'))
  if (/^::ffff:/i.test(s) && net.isIPv4(s.slice(7))) s = s.slice(7)
  return net.isIP(s) ? s : null
}

// Vercel pisa x-real-ip / x-forwarded-for con la IP del cliente (no reenvía la que
// mande el cliente): son confiables SOLO cuando el request viene de Vercel.
export function vercelClientIp(headers) {
  const first = (v) => String(v || '').split(',')[0]
  return cleanIp(headers.get('x-real-ip')) ||
    cleanIp(first(headers.get('x-forwarded-for'))) ||
    cleanIp(first(headers.get('x-vercel-forwarded-for')))
}

// Copia del request sin el CF-Connecting-IP del cliente y con la IP real (si hay).
// El código de src/ lee la IP de ese header (como en Cloudflare).
export function withClientIp(request, ip, url) {
  const headers = new Headers(request.headers)
  headers.delete('cf-connecting-ip')
  if (ip) headers.set('CF-Connecting-IP', ip)
  const hasBody = request.body !== null && request.method !== 'GET' && request.method !== 'HEAD'
  return new Request(url ?? request.url, {
    method: request.method,
    headers,
    body: hasBody ? request.body : null,
    duplex: 'half',
    signal: request.signal,
    redirect: 'manual',
  })
}

// ── Vercel ─────────────────────────────────────────────────────────────────

export const PATH_PARAM = '__alas_path'
const FUNCTION_PATH_RX = /^\/api(?:\/index(?:\.mjs)?)?\/?$/

// vercel.json reescribe todo a /api?__alas_path=/<ruta>. Si el runtime entrega la URL
// original (lo normal), se usa esa; si entrega la del destino (/api), se reconstruye
// con el parámetro. El parámetro nunca llega al Worker.
export function originalUrl(requestUrl) {
  const url = new URL(requestUrl)
  const fromParam = url.searchParams.get(PATH_PARAM)
  if (fromParam !== null) {
    url.searchParams.delete(PATH_PARAM)
    if (FUNCTION_PATH_RX.test(url.pathname)) {
      const p = '/' + fromParam.replace(/^\/+/, '')
      url.pathname = p
    }
  }
  return url.toString()
}

export function prepareVercelRequest(request) {
  return withClientIp(request, vercelClientIp(request.headers), originalUrl(request.url))
}

// Respuesta JSON mínima para errores del runtime (sin detalles internos).
export function errorResponse(status, reason) {
  return new Response(JSON.stringify({ ok: false, reason }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}
