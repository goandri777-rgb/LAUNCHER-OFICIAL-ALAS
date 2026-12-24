// Tokens SSO de módulo: emisión, verificación y renovación.
import { signToken, verifyTokenSignature, assertSecret } from './crypto.js'
import { loadModuleAccess, AUTH_USER_COLS } from './auth.js'
import { cachedUser } from './auth-cache.js'
import { HttpError, bool } from './http.js'

export const SSO_TTL_MS = 60 * 60 * 1000
export const SSO_ISSUER = 'alas-launcher'
export const SSO_AUDIENCE = 'alas-modules'
const CLOCK_SKEW_MS = 30 * 1000

// Módulos que comparten despliegue (y token): el token de uno sirve para el otro.
export const MODULE_GROUPS = [
  ['calendario', 'inventario'],
  ['personal', 'estibadores-bg'],
]
export const moduleScope = (key) => MODULE_GROUPS.find(g => g.includes(key)) || [key]

// Préstamos entre módulos: el token de un módulo puede usar solo estas tablas
// (con estas operaciones) y funciones de otro módulo, y solo si el usuario tiene
// permiso sobre los dos. Waretrack muestra las tareas del Calendario de tareas en
// el mapa y tiene su propia sección Calendario para cargarlas, editarlas y
// borrarlas (23 dic 2026); los almacenes habilitados (rowScope) se siguen
// aplicando igual. Reordenar (reorder_tareas) queda solo en el Calendario.
export const MODULE_SHARES = {
  waretrack: {
    calendario: { tables: { tareas: ['select', 'version', 'insert', 'update', 'delete'] }, rpc: ['mis_almacenes'] },
  },
}
const shareOf = (tokenModule, moduleKey) => MODULE_SHARES[tokenModule]?.[moduleKey] || null
// Vistas de un módulo servidas por otra app (24 dic 2026, pedido del usuario: el mapa
// 3D vive adentro del Calendario de tareas, no es un módulo aparte). Se abre con
// el permiso y el token del módulo (calendario), en la dirección de la otra app
// (Waretrack). No hace falta activar ni dar permiso de Waretrack.
export const MODULE_VIEWS = {
  calendario: { mapa: 'waretrack' },
}
export const viewTarget = (moduleKey, vista) => (vista && MODULE_VIEWS[moduleKey]?.[vista]) || null
// Módulos cuyo token puede llegar a moduleKey (su grupo, los que le piden prestado
// y las apps de sus vistas).
export const modulesReaching = (moduleKey) => [
  ...moduleScope(moduleKey),
  ...Object.keys(MODULE_SHARES).filter(k => MODULE_SHARES[k][moduleKey]),
  ...Object.values(MODULE_VIEWS[moduleKey] || {}),
]

// Carpeta publicada de cada módulo en el dominio de módulos (apps/launcher/scripts/bundle-modules.mjs).
// Entrada de cada módulo dentro de /modulos/. Calendario es la misma app que
// Inventario pero en modo "solo calendario" (ver apps/inventario/src/lib/vista.ts).
const MODULE_ENTRY = { calendario: 'inventario/calendario?vista=calendario', 'estibadores-bg': 'personal/' }

// Dirección del módulo: la cargada en el panel admin o, si está vacía,
// MODULES_BASE_URL/modulos/<carpeta>/ (todos los módulos en un solo proyecto).
export function moduleUrl(env, mod) {
  if (mod?.url) return mod.url
  const base = String(env.MODULES_BASE_URL || '').replace(/\/+$/, '')
  if (!base || !mod?.key) return ''
  return `${base}/modulos/${MODULE_ENTRY[mod.key] || mod.key + '/'}`
}

// El token queda atado al módulo abierto (campo mod): no sirve para otros módulos
// aunque el usuario también tenga permiso sobre ellos.
export async function issueModuleToken(env, user, usable, moduleKey) {
  assertSecret('SSO_SECRET', env.SSO_SECRET)
  const iat = Date.now()
  return signToken({
    userId: user.id,
    name: user.full_name || user.username,
    email: user.username,
    role: user.role,
    permissions: usable.map(m => m.key),
    mod: moduleKey,
    iss: SSO_ISSUER,
    aud: SSO_AUDIENCE,
    jti: crypto.randomUUID(),
    iat,
    exp: iat + SSO_TTL_MS,
  }, env.SSO_SECRET)
}

// Valida firma y vigencia, y relee usuario y permisos de la base. Usuario, permisos
// y catálogo quedan en caché por instancia hasta 30 s (lib/auth-cache.js): los
// cambios del admin la invalidan en esta instancia; en otras se ven en <= 30 s.
// Devuelve null si el token no sirve (nunca lanza por un token malo).
export async function checkModuleToken(env, token) {
  assertSecret('SSO_SECRET', env.SSO_SECRET)
  const payload = await verifyTokenSignature(String(token ?? ''), env.SSO_SECRET)
  const now = Date.now()
  if (
    !payload || payload.iss !== SSO_ISSUER || payload.aud !== SSO_AUDIENCE || !payload.userId
    || typeof payload.mod !== 'string' || !payload.mod
    || !Number.isFinite(payload.iat) || !Number.isFinite(payload.exp)
    || payload.iat > now + CLOCK_SKEW_MS || payload.exp <= now || payload.exp - payload.iat > SSO_TTL_MS
  ) {
    return null
  }
  const user = await cachedUser(payload.userId, () => env.DB.prepare(`SELECT ${AUTH_USER_COLS} FROM users WHERE id = ?`)
    .bind(payload.userId).first())
  if (!user || !bool(user.is_active) || bool(user.is_blocked)) return null
  const { usable } = await loadModuleAccess(env, user)
  return { payload, user, usable, scope: moduleScope(payload.mod) }
}

// Para rutas de datos: exige Bearer con token de módulo y permiso sobre moduleKey.
// `use` dice qué se pide ({ table } o { rpc }); sin él no hay préstamo posible
// (p. ej. archivos): el token tiene que ser del grupo del módulo. Con una tabla
// prestada, access.lentOps lista las operaciones permitidas (ver assertLentOp).
export async function requireModuleAccess(request, env, moduleKey, use = null) {
  const match = (request.headers.get('Authorization') || '').match(/^Bearer\s+(\S+)$/i)
  if (!match) throw new HttpError(401, 'Abrí este módulo desde el launcher')
  const access = await checkModuleToken(env, match[1])
  if (!access) throw new HttpError(401, 'La sesión del módulo venció. Volvé a abrirlo desde el launcher.')
  if (!access.scope.includes(moduleKey)) {
    const share = shareOf(access.payload.mod, moduleKey)
    const lent = !share || !use ? null
      : use.table ? share.tables?.[use.table] || null
      : (share.rpc || []).includes(use.rpc) ? [] : null
    if (!lent) throw new HttpError(403, 'Esta sesión es de otro módulo. Abrilo desde el launcher.')
    if (!access.usable.some(m => m.key === access.payload.mod)) throw new HttpError(403, 'No tenés permiso para este módulo')
    if (use.table) access.lentOps = lent
  }
  if (!access.usable.some(m => m.key === moduleKey)) throw new HttpError(403, 'No tenés permiso para este módulo')
  return access
}

// Tabla prestada: solo las operaciones listadas en MODULE_SHARES.
export function assertLentOp(access, op) {
  if (access.lentOps && !access.lentOps.includes(op)) {
    throw new HttpError(403, 'Desde este módulo solo se pueden ver estos datos', { code: '42501' })
  }
}
