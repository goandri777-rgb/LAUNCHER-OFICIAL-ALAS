// Caché en memoria de la autenticación (por instancia: un isolate del Worker o un
// proceso Node/Vercel). Evita releer users/sessions/permissions/modules en cada
// request: en los sondeos de los módulos eso era casi todo el egreso de la base.
//
// Reglas:
//   - TTL corto (AUTH_CACHE_TTL_MS = 30 s) y tamaño acotado (se descarta lo más viejo).
//   - Solo se guardan resultados positivos (sesión válida, usuario habilitado).
//   - Logout, cambio de clave y cambios del panel admin invalidan al usuario afectado
//     EN ESTA INSTANCIA, así que acá la revocación es inmediata. Otras instancias
//     (otro isolate de Cloudflare u otra función de Vercel) no se enteran: ahí la
//     revocación tarda como máximo el TTL (30 s).
//   - Los valores se devuelven como copias: nadie puede modificar lo guardado.

export const AUTH_CACHE_TTL_MS = 30 * 1000

export class TtlCache {
  constructor({ max = 1000, ttlMs = AUTH_CACHE_TTL_MS, now = () => Date.now() } = {}) {
    this.max = max
    this.ttlMs = ttlMs
    this.now = now
    this.map = new Map()
  }

  get(key) {
    const hit = this.map.get(key)
    if (!hit) return undefined
    if (hit.expires <= this.now()) {
      this.map.delete(key)
      return undefined
    }
    return hit.value
  }

  set(key, value) {
    this.map.delete(key) // reinsertar: queda como el más nuevo
    this.map.set(key, { value, expires: this.now() + this.ttlMs })
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value)
    return value
  }

  delete(key) { this.map.delete(key) }

  deleteWhere(fn) {
    for (const [key, hit] of this.map) if (fn(hit.value, key)) this.map.delete(key)
  }

  clear() { this.map.clear() }

  get size() { return this.map.size }
}

// Catálogo de módulos (10 filas): para permisos y para CORS de las rutas de módulo.
const modulesCache = new TtlCache({ max: 1 })
// Sesión del launcher: sid → fila de sesión + usuario (columnas de AUTH_USER_COLS).
const sessionCache = new TtlCache({ max: 2000 })
// Usuario de un token de módulo: userId → fila (columnas de AUTH_USER_COLS).
const userCache = new TtlCache({ max: 2000 })
// Permisos explícitos: userId → ids de módulo.
const grantsCache = new TtlCache({ max: 2000 })

const copyRow = (row) => (row ? { ...row } : row)
const copyRows = (rows) => rows.map(copyRow)

// Lecturas con caché. `load` se llama solo si no hay dato vigente.
export async function cachedModules(load) {
  let rows = modulesCache.get('all')
  if (!rows) rows = modulesCache.set('all', copyRows(await load()))
  return copyRows(rows)
}

export async function cachedSession(sid, load) {
  let row = sessionCache.get(sid)
  if (!row) {
    row = await load()
    if (!row) return null
    sessionCache.set(sid, copyRow(row))
  }
  return copyRow(row)
}

export async function cachedUser(userId, load) {
  const key = String(userId)
  let row = userCache.get(key)
  if (!row) {
    row = await load()
    if (!row) return null
    userCache.set(key, copyRow(row))
  }
  return copyRow(row)
}

export async function cachedGrants(userId, load) {
  const key = String(userId)
  let ids = grantsCache.get(key)
  if (!ids) ids = grantsCache.set(key, [...await load()])
  return new Set(ids)
}

// Alcances por usuario (lib/scopes.js): userId → { alcance: [valores] }.
const scopesCache = new TtlCache({ max: 2000 })
export async function cachedScopes(userId, load) {
  const key = String(userId)
  let v = scopesCache.get(key)
  if (!v) v = scopesCache.set(key, await load())
  return JSON.parse(JSON.stringify(v))
}

// ---- Invalidación (misma instancia; en las demás aplica el TTL) ----

export function invalidateSession(sid) {
  if (sid) sessionCache.delete(sid)
}

export function invalidateUser(userId) {
  if (userId == null) return
  const id = String(userId)
  userCache.delete(id)
  grantsCache.delete(id)
  scopesCache.delete(id)
  sessionCache.deleteWhere(row => String(row.id) === id)
}

export function invalidateModules() {
  modulesCache.clear()
}

export function clearAuthCache() {
  modulesCache.clear()
  sessionCache.clear()
  userCache.clear()
  grantsCache.clear()
  scopesCache.clear()
}
