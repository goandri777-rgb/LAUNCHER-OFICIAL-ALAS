// Reemplazo en disco del Workers KV `env.FILES` (archivos de los módulos).
//
// Misma API que usa src/ (routes/files.js, data/modules/calendario-rpc.js):
//   get(key, { type })               → null | string | ArrayBuffer | ReadableStream | objeto (json)
//   getWithMetadata(key, { type })   → { value, metadata } (ambos null si no existe)
//   put(key, body, { metadata })     → body: string | ArrayBuffer | vista | Blob | ReadableStream
//   delete(key)
//   list({ prefix, limit, cursor })  → { keys: [{ name, metadata }], list_complete, cursor }
//
// Cada clave "a/b/c.jpg" es el archivo FILES_DIR/a/b/c.jpg y su metadata va al
// lado, en c.jpg.meta.json. Las escrituras son atómicas (temporal en
// FILES_DIR/.tmp + rename). Claves validadas: nada puede escribir fuera de FILES_DIR.
// expiration/expirationTtl de KV no se usan en src/ y se ignoran.
import { promises as fsp, createWriteStream, mkdirSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { randomBytes } from 'node:crypto'
import path from 'node:path'

const META_SUFFIX = '.meta.json'
const TMP_DIR = '.tmp'
const MAX_KEY_BYTES = 512        // límite de KV
const MAX_METADATA_BYTES = 1024  // límite de KV
// Un segmento: empieza con letra o dígito; letras, dígitos, punto, guion y guion bajo.
const SEGMENT_RX = /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/
// Nombres reservados de Windows (con cualquier extensión).
const WIN_RESERVED_RX = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i

export class FilesKeyError extends TypeError {}

// Valida una clave "a/b/c.jpg" y devuelve sus segmentos. La comparten el almacén en
// disco y el de Supabase Storage (server/files-supabase.mjs): mismas claves en los dos.
// Rechaza: vacía, demasiado larga, "..", rutas absolutas ("/x", "C:x"), barras
// invertidas, segmentos vacíos u ocultos, nombres reservados de Windows y *.meta.json.
export function assertFilesKey(key) {
  if (typeof key !== 'string' || !key) throw new FilesKeyError('Clave de archivo vacía')
  if (Buffer.byteLength(key) > MAX_KEY_BYTES) throw new FilesKeyError('Clave de archivo demasiado larga')
  const segments = key.split('/')
  for (const s of segments) {
    if (!SEGMENT_RX.test(s) || s.includes('..') || s.endsWith('.') || WIN_RESERVED_RX.test(s)) {
      throw new FilesKeyError('Clave de archivo inválida')
    }
  }
  if (segments[segments.length - 1].toLowerCase().endsWith(META_SUFFIX)) throw new FilesKeyError('Clave de archivo inválida')
  return segments
}

export { MAX_METADATA_BYTES }

export function createFilesStore(rootDir) {
  const root = path.resolve(rootDir)
  const tmpRoot = path.join(root, TMP_DIR)
  mkdirSync(tmpRoot, { recursive: true })
  const rootPrefix = root.endsWith(path.sep) ? root : root + path.sep

  // Clave → ruta absoluta dentro de root (o error).
  function resolveKey(key) {
    const segments = assertFilesKey(key)
    const file = path.resolve(root, ...segments)
    if (!file.startsWith(rootPrefix)) throw new FilesKeyError('Clave de archivo inválida')
    return file
  }

  async function readMeta(file) {
    try {
      const raw = JSON.parse(await fsp.readFile(file + META_SUFFIX, 'utf8'))
      return raw && typeof raw === 'object' && 'metadata' in raw ? raw.metadata ?? null : null
    } catch (err) {
      if (err?.code === 'ENOENT') return null
      throw err
    }
  }

  // Abre el archivo; null si no existe (o si la clave es una carpeta).
  async function openFile(file) {
    try {
      const handle = await fsp.open(file, 'r')
      const st = await handle.stat()
      if (!st.isFile()) { await handle.close(); return null }
      return handle
    } catch (err) {
      if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR' || err?.code === 'EISDIR') return null
      throw err
    }
  }

  async function readValue(file, type) {
    type = type || 'text'
    const handle = await openFile(file)
    if (!handle) return null
    if (type === 'stream') {
      // El fd se cierra al terminar o al cancelar el stream.
      return Readable.toWeb(handle.createReadStream())
    }
    try {
      const buf = await handle.readFile()
      if (type === 'arrayBuffer') return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
      const text = buf.toString('utf8')
      if (type === 'text') return text
      if (type === 'json') return JSON.parse(text)
      throw new TypeError(`Tipo no soportado: ${type}`)
    } finally {
      await handle.close()
    }
  }

  const typeOf = (opts) => (typeof opts === 'string' ? opts : opts?.type)

  function tmpPath() {
    return path.join(tmpRoot, `${Date.now().toString(36)}-${randomBytes(8).toString('hex')}.tmp`)
  }

  // rename con reintentos: en Windows falla con EPERM/EBUSY si alguien está leyendo el destino.
  async function renameRetry(from, to) {
    for (let i = 0; ; i++) {
      try { return await fsp.rename(from, to) } catch (err) {
        if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(err?.code)) throw err
        await new Promise(r => setTimeout(r, 25 * (i + 1)))
      }
    }
  }

  async function writeBody(tmp, body) {
    if (body == null) throw new TypeError('put: falta el contenido')
    if (typeof body === 'string') return fsp.writeFile(tmp, body, { flag: 'wx' })
    if (body instanceof ArrayBuffer) return fsp.writeFile(tmp, new Uint8Array(body), { flag: 'wx' })
    if (ArrayBuffer.isView(body)) return fsp.writeFile(tmp, new Uint8Array(body.buffer, body.byteOffset, body.byteLength), { flag: 'wx' })
    if (typeof Blob !== 'undefined' && body instanceof Blob) return fsp.writeFile(tmp, new Uint8Array(await body.arrayBuffer()), { flag: 'wx' })
    if (typeof body.getReader === 'function') {
      return pipeline(Readable.fromWeb(body), createWriteStream(tmp, { flags: 'wx' }))
    }
    throw new TypeError('put: tipo de contenido no soportado')
  }

  async function removeIfExists(file) {
    try { await fsp.unlink(file) } catch (err) { if (err?.code !== 'ENOENT' && err?.code !== 'ENOTDIR') throw err }
  }

  return {
    async get(key, opts) {
      return readValue(resolveKey(key), typeOf(opts))
    },

    async getWithMetadata(key, opts) {
      const file = resolveKey(key)
      const value = await readValue(file, typeOf(opts))
      if (value === null) return { value: null, metadata: null }
      return { value, metadata: await readMeta(file) }
    },

    async put(key, body, opts = {}) {
      const file = resolveKey(key)
      let metaJson = null
      if (opts.metadata !== undefined && opts.metadata !== null) {
        metaJson = JSON.stringify({ metadata: opts.metadata })
        if (Buffer.byteLength(JSON.stringify(opts.metadata)) > MAX_METADATA_BYTES) throw new TypeError('put: metadata supera 1024 bytes')
      }
      await fsp.mkdir(path.dirname(file), { recursive: true })
      const tmpData = tmpPath()
      const tmpMeta = metaJson ? tmpPath() : null
      try {
        await writeBody(tmpData, body)
        if (tmpMeta) await fsp.writeFile(tmpMeta, metaJson, { flag: 'wx' })
        await renameRetry(tmpData, file)
        if (tmpMeta) await renameRetry(tmpMeta, file + META_SUFFIX)
        else await removeIfExists(file + META_SUFFIX)
      } catch (err) {
        await removeIfExists(tmpData).catch(() => {})
        if (tmpMeta) await removeIfExists(tmpMeta).catch(() => {})
        throw err
      }
    },

    async delete(key) {
      const file = resolveKey(key)
      await removeIfExists(file)
      await removeIfExists(file + META_SUFFIX)
    },

    async list({ prefix = '', limit = 1000, cursor } = {}) {
      limit = Math.min(Math.max(Number(limit) || 1000, 1), 1000)
      const names = []
      async function walk(dir, rel) {
        let entries
        try { entries = await fsp.readdir(dir, { withFileTypes: true }) } catch (err) { if (err?.code === 'ENOENT') return; throw err }
        for (const e of entries) {
          if (!rel && e.name === TMP_DIR) continue
          const name = rel ? `${rel}/${e.name}` : e.name
          if (e.isDirectory()) await walk(path.join(dir, e.name), name)
          else if (e.isFile() && !e.name.endsWith(META_SUFFIX) && name.startsWith(prefix)) names.push(name)
        }
      }
      await walk(root, '')
      names.sort()
      const start = cursor ? names.findIndex(n => n > cursor) : 0
      const page = start < 0 ? [] : names.slice(start, start + limit)
      const complete = start < 0 || start + limit >= names.length
      const keys = []
      for (const name of page) keys.push({ name, metadata: (await readMeta(path.join(root, ...name.split('/')))) ?? undefined })
      return { keys, list_complete: complete, cursor: complete ? undefined : page[page.length - 1] }
    },
  }
}
