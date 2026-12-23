// Alcances por usuario dentro de un módulo: p. ej. qué almacenes del Calendario de
// tareas puede usar. Se guardan en core.user_scopes (una fila por usuario y alcance,
// valor JSON con la lista habilitada).
//
//   Sin fila = sin restricción: ve y usa todo, como antes de que esto existiera.
//
// La restricción la hace cumplir el servidor (routes/data.js con `rowScope` en la
// tabla, y las rpc que tocan esas filas); la pantalla solo esconde lo que no se puede usar.
import { HttpError } from './http.js'
import { cachedScopes } from './auth-cache.js'

export const SCOPES = {
  'calendario-almacenes': {
    module: 'calendario',
    // También decide a qué almacenes puede entrar en el mapa de Waretrack (apps/waretrack/src/data/tareas.ts).
    label: 'Almacenes (Calendario de tareas y mapa de Waretrack)',
    values: ['Depósito Central', 'Fábrica', 'Depósito Luque Sanber'],
  },
}

export function scopeDef(scope) {
  const def = SCOPES[scope]
  if (!def) throw new HttpError(400, 'Alcance desconocido')
  return def
}

/* Lista válida (subconjunto del catálogo, sin repetidos, en el orden del catálogo).
   null o la lista completa = sin restricción. Vacía no se admite: el usuario no
   podría usar el módulo (para eso se le quita el permiso del módulo). */
export function normalizeScopeValue(scope, value) {
  const def = scopeDef(scope)
  if (value === null || value === undefined) return null
  if (!Array.isArray(value) || value.length > 50) throw new HttpError(400, 'Valor inválido')
  const want = new Set(value.map(v => String(v)))
  for (const v of want) if (!def.values.includes(v)) throw new HttpError(400, `Valor desconocido: ${v}`)
  const list = def.values.filter(v => want.has(v))
  if (!list.length) throw new HttpError(400, 'Elegí al menos uno')
  return list.length === def.values.length ? null : list
}

function parseList(text) {
  try { const v = JSON.parse(text); return Array.isArray(v) ? v.map(String) : null } catch { return null }
}

// Antes de aplicar la migración la tabla no existe: entonces no hay restricciones.
const missingTable = (e) => /user_scopes/.test(String(e?.message || '')) && /no such table|does not exist|relation/i.test(String(e?.message || ''))

export async function loadUserScopes(env, userId) {
  return cachedScopes(userId, async () => {
    try {
      const { results } = await env.DB.prepare('SELECT scope, value FROM user_scopes WHERE user_id = ?').bind(userId).all()
      const out = {}
      for (const r of results || []) { const l = parseList(r.value); if (l) out[r.scope] = l }
      return out
    } catch (e) {
      if (missingTable(e)) return {}
      throw e
    }
  })
}

/* Lista habilitada para el usuario del acceso, o null si no tiene restricción. */
export async function allowedFor(env, access, scope) {
  const def = scopeDef(scope)
  const all = await loadUserScopes(env, access.user.id)
  const list = all[scope]
  if (!list) return null
  const valid = def.values.filter(v => list.includes(v))
  return valid.length && valid.length < def.values.length ? valid : null
}

export { missingTable as isMissingScopesTable }
