// `env.FILES` sobre Supabase Storage (API REST, sin SDK). Misma API de Workers KV
// que usa src/ (routes/files.js, data/modules/calendario-rpc.js):
//   get(key, { type })               → null | string | ArrayBuffer | ReadableStream | objeto (json)
//   getWithMetadata(key, { type })   → { value, metadata } (ambos null si no existe)
//   put(key, body, { metadata })     → body: string | ArrayBuffer | vista | Blob | ReadableStream
//   delete(key)                      → idempotente
//
// Configuración (solo del lado servidor):
//   SUPABASE_URL               https://<ref>.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY  clave secreta (service_role o sb_secret_…). NUNCA en el
//                              frontend ni en el repo; este módulo no la loguea ni la
//                              incluye en mensajes de error.
//   SUPABASE_BUCKET            bucket PRIVADO (default 'alas-files')
//
// Metadata: decisión
//   - El Content-Type va en el propio objeto (header content-type al subir), así una
//     descarga ya trae el tipo correcto.
//   - La metadata de KV completa ({ type, size, by, at }) va como metadata de usuario
//     del objeto (header x-metadata = JSON en base64, igual que supabase-js). Queda
//     guardada ATÓMICAMENTE con el archivo: no hay un .meta.json aparte que pueda
//     quedar desincronizado (subida a medias, borrado parcial) ni ensuciar el bucket.
//   - getWithMetadata descarga el objeto y, en paralelo, lee /object/info (metadata de
//     usuario). Si /info falla, la metadata se arma con content-type y content-length
//     de la descarga (es lo único que usa routes/files.js para servir).
//
// Claves: mismas reglas que el almacén en disco (assertFilesKey): sin '..', sin rutas
// absolutas, sin barras invertidas, segmentos [A-Za-z0-9._-].
import { Buffer } from 'node:buffer'
import { assertFilesKey, FilesKeyError, MAX_METADATA_BYTES } from './files-store.mjs'

const DEFAULT_BUCKET = 'alas-files'
const BUCKET_RX = /^[a-z0-9][a-z0-9._-]{1,62}$/
const MIME_RX = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/i
const DEFAULT_TIMEOUT_MS = 30_000

export class StorageError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'StorageError'
    this.status = status
  }
}

// Texto de error de Supabase sin datos sensibles (nunca headers ni la clave).
async function describeError(res) {
  let detail = ''
  try {
    const body = await res.text()
    try {
      const j = JSON.parse(body)
      detail = [j.error, j.message].filter(Boolean).join(': ')
    } catch { detail = body }
  } catch { /* sin cuerpo */ }
  return String(detail).replace(/\s+/g, ' ').slice(0, 200)
}

// Supabase Storage respondió (según la versión) 404 o 400 con statusCode "404".
async function isNotFound(res) {
  if (res.status === 404) return true
  if (res.status !== 400) return false
  try {
    const j = await res.clone().json()
    return String(j?.statusCode) === '404' || /not.?found/i.test(`${j?.error} ${j?.message}`)
  } catch { return false }
}

function toBody(body) {
  if (body == null) throw new TypeError('put: falta el contenido')
  if (typeof body === 'string') return { data: body, size: Buffer.byteLength(body) }
  if (body instanceof ArrayBuffer) return { data: new Uint8Array(body), size: body.byteLength }
  if (ArrayBuffer.isView(body)) return { data: new Uint8Array(body.buffer, body.byteOffset, body.byteLength), size: body.byteLength }
  if (typeof Blob !== 'undefined' && body instanceof Blob) return { data: body, size: body.size }
  if (typeof body.getReader === 'function') return { data: body, size: null, stream: true }
  throw new TypeError('put: tipo de contenido no soportado')
}

export function createSupabaseFilesStore({
  url,
  serviceKey,
  bucket = DEFAULT_BUCKET,
  fetch: fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  let base
  try { base = new URL(String(url || '')) } catch { throw new Error('SUPABASE_URL inválida') }
  if (base.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
    throw new Error('SUPABASE_URL debe ser https')
  }
  if (!serviceKey || typeof serviceKey !== 'string') throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY')
  bucket = String(bucket || DEFAULT_BUCKET)
  if (!BUCKET_RX.test(bucket)) throw new Error('SUPABASE_BUCKET inválido')
  if (typeof fetchImpl !== 'function') throw new Error('fetch no disponible')

  const storageBase = `${base.origin}${base.pathname.replace(/\/+$/, '')}/storage/v1`
  // La clave va solo en estos headers; no se expone en ningún otro lado.
  const authHeaders = () => ({ apikey: serviceKey, Authorization: `Bearer ${serviceKey}` })

  const objectPath = (key) => assertFilesKey(key).map(encodeURIComponent).join('/')
  const objectUrl = (key) => `${storageBase}/object/${encodeURIComponent(bucket)}/${objectPath(key)}`
  const infoUrl = (key) => `${storageBase}/object/info/${encodeURIComponent(bucket)}/${objectPath(key)}`

  async function call(target, init = {}, what) {
    const signal = init.signal ?? AbortSignal.timeout(timeoutMs)
    let res
    try {
      res = await fetchImpl(target, { ...init, signal, headers: { ...authHeaders(), ...init.headers } })
    } catch (err) {
      // Sin la URL completa ni headers en el mensaje.
      throw new StorageError(`Supabase Storage (${what}): ${err?.name === 'TimeoutError' ? 'tiempo de espera agotado' : 'sin conexión'}`, 0)
    }
    return res
  }

  async function fail(res, what) {
    throw new StorageError(`Supabase Storage (${what}) respondió ${res.status}: ${await describeError(res)}`, res.status)
  }

  async function readAs(res, type) {
    type = type || 'text'
    if (type === 'stream') return res.body ?? new Blob([]).stream()
    if (type === 'arrayBuffer') return res.arrayBuffer()
    if (type === 'text') return res.text()
    if (type === 'json') return res.json()
    await res.body?.cancel().catch(() => {})
    throw new TypeError(`Tipo no soportado: ${type}`)
  }

  // Descarga; null si no existe.
  async function download(key, what) {
    const res = await call(objectUrl(key), { method: 'GET' }, what)
    if (res.ok) return res
    if (await isNotFound(res)) { await res.body?.cancel().catch(() => {}); return null }
    return fail(res, what)
  }

  async function userMetadata(key) {
    try {
      const res = await call(infoUrl(key), { method: 'GET' }, 'info')
      if (!res.ok) { await res.body?.cancel().catch(() => {}); return null }
      const info = await res.json()
      const meta = info?.metadata ?? info?.user_metadata ?? info?.userMetadata
      return meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : null
    } catch { return null }
  }

  const typeOf = (opts) => (typeof opts === 'string' ? opts : opts?.type)

  return {
    kind: 'supabase',
    bucket,

    async get(key, opts) {
      const res = await download(key, 'get')
      return res ? readAs(res, typeOf(opts)) : null
    },

    async getWithMetadata(key, opts) {
      const [res, meta] = await Promise.all([download(key, 'get'), userMetadata(key).catch(() => null)])
      if (!res) return { value: null, metadata: null }
      const headerType = (res.headers.get('content-type') || '').split(';')[0].trim() || null
      const len = Number(res.headers.get('content-length'))
      const fallback = headerType ? { type: headerType, ...(Number.isFinite(len) && len >= 0 ? { size: len } : {}) } : null
      const metadata = meta ? { ...(headerType ? { type: headerType } : {}), ...meta } : fallback
      return { value: await readAs(res, typeOf(opts)), metadata }
    },

    async put(key, body, opts = {}) {
      const target = objectUrl(key) // valida la clave antes de leer el body
      const { data, stream } = toBody(body)
      const headers = { 'x-upsert': 'true', 'cache-control': 'max-age=3600' }
      const metadata = opts.metadata
      let contentType = 'application/octet-stream'
      if (metadata !== undefined && metadata !== null) {
        const json = JSON.stringify(metadata)
        if (Buffer.byteLength(json) > MAX_METADATA_BYTES) throw new TypeError('put: metadata supera 1024 bytes')
        headers['x-metadata'] = Buffer.from(json).toString('base64')
        if (typeof metadata.type === 'string' && MIME_RX.test(metadata.type)) contentType = metadata.type.toLowerCase()
      } else if (typeof body === 'string') {
        contentType = 'text/plain;charset=UTF-8'
      }
      headers['content-type'] = contentType
      const res = await call(target, { method: 'POST', headers, body: data, ...(stream ? { duplex: 'half' } : {}) }, 'put')
      if (!res.ok) return fail(res, 'put')
      await res.body?.cancel().catch(() => {})
    },

    async delete(key) {
      const path = assertFilesKey(key).join('/')
      // Borrado por lote: no da error si el objeto no existe (idempotente, como KV).
      const res = await call(`${storageBase}/object/${encodeURIComponent(bucket)}`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prefixes: [path] }),
      }, 'delete')
      if (!res.ok && !(await isNotFound(res))) return fail(res, 'delete')
      await res.body?.cancel().catch(() => {})
    },
  }
}

export { FilesKeyError }
