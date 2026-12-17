// Archivos de los módulos (p. ej. evidencias de incidencias).
//   POST   /files/:module/:bucket/<ruta>   subir (cuerpo crudo, token de módulo)
//   GET    /files/:module/:bucket/<ruta>   ver (público, como el bucket de Supabase)
//   DELETE /files/:module/:bucket/<ruta>   borrar (token de módulo)
// Se guardan en Workers KV (binding FILES) bajo "<grupo>/<bucket>/<ruta>".
import { HttpError, json } from '../lib/http.js'
import { requireModuleAccess } from '../lib/sso.js'
import { DATA_MODULES } from '../data/registry.js'

const PATH_RX = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}){0,5}$/

function target(env, moduleKey, bucket, rest) {
  const mod = DATA_MODULES[moduleKey]
  const conf = mod?.buckets?.[bucket]
  if (!conf) throw new HttpError(404, 'Archivo no disponible')
  if (!env.FILES) throw new HttpError(500, 'Falta el binding FILES')
  const path = String(rest || '').replace(/^\/+/, '')
  if (!PATH_RX.test(path) || path.includes('..')) throw new HttpError(400, 'Ruta de archivo inválida')
  const group = mod.filesGroup || moduleKey
  return { conf, path, key: `${group}/${bucket}/${path}` }
}

export async function upload(request, env, { module: moduleKey, bucket, rest }) {
  const access = await requireModuleAccess(request, env, moduleKey)
  const { conf, path, key } = target(env, moduleKey, bucket, rest)
  const type = (request.headers.get('Content-Type') || 'application/octet-stream').split(';')[0].trim().toLowerCase()
  if (conf.types && !conf.types.test(type)) throw new HttpError(415, 'Tipo de archivo no permitido')
  const body = await request.arrayBuffer()
  const max = conf.maxBytes || 10 * 1024 * 1024
  if (!body.byteLength) throw new HttpError(400, 'Archivo vacío')
  if (body.byteLength > max) throw new HttpError(413, `El archivo supera ${Math.round(max / 1048576)} MB`)
  const upsert = request.headers.get('x-upsert') === 'true'
  if (!upsert && await env.FILES.get(key, { type: 'stream' }).then(v => { v?.cancel?.(); return !!v })) {
    throw new HttpError(409, 'Ya existe un archivo con ese nombre')
  }
  await env.FILES.put(key, body, {
    metadata: { type, size: body.byteLength, by: access.user.username, at: new Date().toISOString() },
  })
  return json(200, { ok: true, data: { path, fullPath: `${bucket}/${path}` } })
}

export async function serve(request, env, { module: moduleKey, bucket, rest }) {
  const { key } = target(env, moduleKey, bucket, rest)
  const { value, metadata } = await env.FILES.getWithMetadata(key, { type: 'arrayBuffer' })
  if (!value) throw new HttpError(404, 'Archivo no encontrado')
  return new Response(value, {
    headers: {
      'Content-Type': metadata?.type || 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  })
}

export async function remove(request, env, { module: moduleKey, bucket, rest }) {
  await requireModuleAccess(request, env, moduleKey)
  const { path, key } = target(env, moduleKey, bucket, rest)
  await env.FILES.delete(key)
  return json(200, { ok: true, data: [{ name: path }] })
}
