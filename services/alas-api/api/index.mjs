// alas-api · función de Vercel (Node.js, Fluid compute).
//
// Firma web estándar que documenta Vercel para Node: `export default { fetch(request) }`.
// vercel.json reescribe TODAS las rutas acá; esto delega en el mismo fetch del Worker
// (src/index.js) con:
//   - env armado desde las variables de entorno del proyecto (server/runtime.mjs)
//   - env.FILES sobre Supabase Storage (server/files-supabase.mjs)
//   - ctx.waitUntil de Vercel
//   - CF-Connecting-IP = IP real del cliente (x-real-ip de Vercel); el que mande el
//     cliente se descarta
// Deploy: ver DEPLOY-VERCEL.md.
import {
  buildEnv, ConfigError, createContext, errorResponse, prepareVercelRequest, resolveVercelWaitUntil,
} from '../server/runtime.mjs'

// Transición: mientras src/index.js importe './client/alas-client.js' (regla "Text" de
// wrangler), este hook lo carga como texto. Con el import a
// './generated/alas-client-text.js' (ver scripts/build-client-text.mjs) ya no hace falta.
// Va antes del import dinámico de src/ para que el hook esté activo al cargarlo.
await import('../server/register.mjs')

let worker = null
let env = null
let initError = null

try {
  const built = buildEnv(process.env, { platform: 'vercel' })
  env = built.env
  for (const w of built.warnings) console.warn('[alas-api] AVISO:', w)
  worker = (await import('../src/index.js')).default
  if (typeof worker?.fetch !== 'function') throw new Error('src/index.js no exporta default { fetch }')
} catch (err) {
  initError = err
  // Solo el mensaje (nombra variables, nunca valores). Se repite en cada request
  // para que aparezca en los logs de Vercel aunque la instancia sea nueva.
  console.error('[alas-api] No arranca:', err instanceof ConfigError ? err.message : (err?.stack || err))
}

const waitUntil = await resolveVercelWaitUntil()

async function handle(request) {
  if (initError) {
    console.error('[alas-api] No arranca:', initError instanceof ConfigError ? initError.message : (initError?.message || initError))
    return errorResponse(503, 'La API no está configurada. Avisá a IT.')
  }
  let req
  try {
    req = prepareVercelRequest(request)
  } catch {
    return errorResponse(400, 'Solicitud inválida')
  }
  const { ctx, settle } = createContext(waitUntil)
  let response
  try {
    response = await worker.fetch(req, env, ctx)
    if (!(response instanceof Response)) throw new Error('el handler no devolvió un Response')
  } catch (err) {
    console.error('[alas-api]', req.method, new URL(req.url).pathname, err?.stack || err)
    response = errorResponse(500, 'Error interno. Intentá de nuevo.')
  }
  // Sin waitUntil de Vercel, las tareas pendientes (p. ej. cerrar conexiones) se
  // esperan antes de responder. Con waitUntil, settle() no tiene nada que esperar.
  await settle()
  return response
}

export default { fetch: handle }
