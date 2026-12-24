import { useEffect, useState, useCallback, useMemo } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/AuthContext'

const EXCLUSIVE_ROLE_MODULE = {
  calendario: 'calendario',
  acuses: 'calendario',
  'proveedor-bg': 'estibadores-bg',
}
/* Vacio a proposito. Forzar la ruta de entrada hacia un apartado concreto le
   quitaba la decision a la app: el modulo calendario abria siempre en
   /calendario, aunque ese apartado ya no este en su barra lateral. La app
   resuelve el destino por rol en HomeRedirect y lo corrige con
   SectionRouteGuard, asi que desde aca alcanza con abrir la raiz. */
const MODULE_ENTRY_PATH = {}

function getExclusiveModuleKey(role) {
  return EXCLUSIVE_ROLE_MODULE[String(role || '').toLowerCase()] || null
}

function getModuleEntryUrl(rawUrl, moduleKey) {
  const pathname = MODULE_ENTRY_PATH[moduleKey]
  if (!pathname) return rawUrl
  try {
    const url = new URL(rawUrl)
    url.pathname = pathname
    return url.toString()
  } catch {
    return rawUrl
  }
}

function filterModulesForRole(list, role) {
  const exclusiveModuleKey = getExclusiveModuleKey(role)
  if (!exclusiveModuleKey) return list
  return list.filter(m => m.key === exclusiveModuleKey)
}

/* El mapa 3D (app Waretrack) vive adentro del Calendario de tareas (pedido del
   usuario, 24 dic 2026: "en Calendario de tareas tenemos que implementar, no uno
   aparte"). En la PC el botón del Calendario abre el mapa (vista "mapa"); en el
   celular o la tableta, el calendario de siempre (el 3D es pesado ahí). Adentro,
   "Ver mes completo" y "Ver mapa" cambian de vista en la misma pestaña.
   Waretrack no tiene botón propio: alcanza con el permiso del Calendario. */
export const hideWaretrack = (list) => list.filter(m => m.key !== 'waretrack')
/** Vista con la que abre un módulo si no se pide otra. */
export const defaultView = (moduleKey, onTouchDevice) => (moduleKey === 'calendario' && !onTouchDevice ? 'mapa' : null)
export const MODULE_VIEWS = { calendario: ['mapa', 'mes'] }

const TOUCH_QUERY = '(pointer: coarse) and (max-width: 1100px)'
function useTouchDevice() {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia?.(TOUCH_QUERY).matches
  const [touch, setTouch] = useState(get)
  useEffect(() => {
    const mq = window.matchMedia?.(TOUCH_QUERY)
    if (!mq) return undefined
    const on = () => setTouch(mq.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  return touch
}

// Módulos del usuario. alas-api reverifica permisos en el servidor: el catálogo
// llega sin URLs y la URL solo se entrega al abrir, junto con el token SSO.
export function useModules() {
  const { profile, session } = useAuth()

  const [modules, setModules] = useState([])
  const [loading, setLoading] = useState(true)
  const touchDevice = useTouchDevice()
  const visibleModules = useMemo(
    () => hideWaretrack(filterModulesForRole(modules, profile?.role)),
    [modules, profile?.role],
  )

  const fetchModules = useCallback(async () => {
    setLoading(true)
    try {
      const { data, error } = await api('/modules')
      if (error) {
        if (import.meta.env.DEV) console.error('[ALAS] Error cargando módulos:', error.message)
        setModules([])
        return
      }
      const allowedMap = Object.fromEntries((data.allowed || []).map(m => [m.key, m]))
      // Todos los del catálogo; los que no se pueden abrir quedan bloqueados.
      const combined = (data.catalog || []).map(m => {
        if (!m.is_active) return { ...m, url: '', is_blocked: false }  // desactivado → "Trabajando"
        if (m.is_blocked) return { ...m, url: '', is_blocked: true }   // bloqueado globalmente
        if (allowedMap[m.key]) return allowedMap[m.key]                // activo + con permiso
        return { ...m, url: '', is_blocked: true }                     // activo + sin permiso
      })
      setModules(combined)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (session) fetchModules()
  }, [fetchModules, session])

  // Pide la URL autorizada y el token SSO para el iframe.
  // vista: 'mapa' | 'mes' (MODULE_VIEWS); sin pedirla, la de defaultView. 'mes' = la app de siempre.
  const openModule = useCallback(async (moduleKey, vista) => {
    const exclusiveModuleKey = getExclusiveModuleKey(profile?.role)
    if (exclusiveModuleKey && moduleKey !== exclusiveModuleKey) {
      return { ok: false, reason: 'Este rol solo puede abrir su módulo asignado' }
    }
    if (!session) return { ok: false, reason: 'Sin sesión activa' }

    try {
      const view = vista ?? defaultView(moduleKey, touchDevice)
      const body = view && view !== 'mes' ? { moduleKey, vista: view } : { moduleKey }
      const { data, error } = await api('/modules/open', { method: 'POST', body })
      if (error || !data?.url || !data?.token) {
        return { ok: false, reason: error?.message || 'No autorizado' }
      }
      const destination = new URL(getModuleEntryUrl(data.url, moduleKey))
      const isLocalDevelopment = import.meta.env.DEV && ['localhost', '127.0.0.1'].includes(destination.hostname)
      if (destination.protocol !== 'https:' && !(isLocalDevelopment && destination.protocol === 'http:')) {
        return { ok: false, reason: 'La dirección del módulo no es segura' }
      }
      return { ok: true, url: destination.toString(), token: data.token, keepLauncherOpen: true, vista: view || null }
    } catch (error) {
      if (import.meta.env.DEV) console.error('[ALAS SSO] Error preparando módulo:', error)
      return { ok: false, reason: 'No se pudo abrir el módulo. Revisá la conexión e intentá de nuevo.' }
    }
  }, [profile, session, touchDevice])

  return { modules: visibleModules, loading, openModule, refresh: fetchModules }
}
