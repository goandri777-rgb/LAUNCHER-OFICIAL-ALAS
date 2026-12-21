import { api } from './api'

// Panel admin sobre alas-api. Todas las rutas exigen rol admin en el servidor.
// Devuelve siempre { data, error } (misma forma que usaba con supabase-js).
const unwrap = async (promise, fallback = null) => {
  const { data, error } = await promise
  if (error) return { data: fallback, error }
  return { data: data?.data ?? fallback, error: null }
}

export const adminApi = {
  listUsers: () => unwrap(api('/admin/users'), []),

  createUser: (username, password, fullName, role) =>
    unwrap(api('/admin/users', { method: 'POST', body: { username, password, fullName, role } })),

  setActive: (userId, value) =>
    unwrap(api(`/admin/users/${userId}/active`, { method: 'POST', body: { value } })),

  setBlocked: (userId, value) =>
    unwrap(api(`/admin/users/${userId}/blocked`, { method: 'POST', body: { value } })),

  // Nuevo: el admin define una contraseña nueva y se cierran las sesiones del usuario.
  resetPassword: (userId, password) =>
    unwrap(api(`/admin/users/${userId}/password`, { method: 'POST', body: { password } })),

  listModules: () => unwrap(api('/admin/modules'), []),

  getUserPermissions: (userId) => unwrap(api(`/admin/users/${userId}/permissions`), []),

  togglePermission: (userId, moduleId, grant) =>
    unwrap(api(`/admin/users/${userId}/permissions/${moduleId}`, { method: grant ? 'PUT' : 'DELETE' })),

  // Alcances dentro de un módulo (hoy: almacenes del Calendario de tareas).
  listScopes: () => unwrap(api('/admin/scopes'), []),

  // { "<alcance>": [valores] } solo de los restringidos; sin clave = puede usar todo.
  getUserScopes: (userId) => unwrap(api(`/admin/users/${userId}/scopes`), {}),

  // value: lista de valores, o null para quitar la restricción (todos).
  setUserScope: (userId, scope, value) =>
    unwrap(api(`/admin/users/${userId}/scopes/${encodeURIComponent(scope)}`, { method: 'PUT', body: { value } })),

  deleteUser: (userId) => unwrap(api(`/admin/users/${userId}`, { method: 'DELETE' })),

  editUser: (userId, updates) =>
    unwrap(api(`/admin/users/${userId}`, {
      method: 'PATCH',
      body: {
        username: updates.username ?? null,
        full_name: updates.full_name ?? null,
        role: updates.role ?? null,
      },
    })),

  updateModule: (id, updates) => unwrap(api(`/admin/modules/${id}`, { method: 'PATCH', body: updates })),

  listLogs: (limit = 100) => unwrap(api(`/admin/logs?limit=${encodeURIComponent(limit)}`), []),

  // Conexiones: devuelve el cuerpo entero ({ data, server_now, reload_all_at, needs_migration }).
  listConnections: async () => {
    const { data, error } = await api('/admin/connections')
    return error ? { data: null, error } : { data, error: null }
  },
  forceReload: (userId) => unwrap(api(`/admin/users/${userId}/reload`, { method: 'POST' })),
  forceReloadAll: () => unwrap(api('/admin/reload-all', { method: 'POST' })),
  logoutUser: (userId) => unwrap(api(`/admin/users/${userId}/logout`, { method: 'POST' })),
}
