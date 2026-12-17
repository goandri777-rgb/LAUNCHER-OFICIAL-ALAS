import { useEffect, useState, useCallback, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'

// ── DEMO MODE ──────────────────────────────────────────────────────────────
// IMPORTANTE: Cambiar a false en producción para usar usuarios reales de Supabase.
const DEMO_MODE = false

// URLs de los módulos por entorno.
// Desarrollo: localhost. Producción: reemplazar con URLs de Vercel/dominio real.
// En producción con DEMO_MODE=false, la URL viene del RPC `open_module` de Supabase.
const IS_DEV = import.meta.env.DEV
const RPC_TIMEOUT_MS = 8000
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
const DEMO_MODULES = [
  { key: 'calendario', name: 'Calendario · Incidencias · Acuses', url: IS_DEV ? 'http://localhost:8080' : import.meta.env.VITE_URL_CALENDARIO || '', is_active: true, is_blocked: false },
  { key: 'borrados',   name: 'Items Borrados',        url: IS_DEV ? 'http://localhost:4000'  : import.meta.env.VITE_URL_BORRADOS     || '', is_active: true, is_blocked: false },
  { key: 'pedidos',    name: 'Pedidos Caja Venta',    url: IS_DEV ? 'http://localhost:3000'  : import.meta.env.VITE_URL_PEDIDOS      || '', is_active: true, is_blocked: false },
  { key: 'inventario', name: 'Inventario',            url: IS_DEV ? ''                       : import.meta.env.VITE_URL_INVENTARIO   || '', is_active: true, is_blocked: false },
  { key: 'flete',      name: 'Calculadora de Flete', url: IS_DEV ? ''                       : import.meta.env.VITE_URL_FLETE        || '', is_active: false, is_blocked: false },
]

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
// ──────────────────────────────────────────────────────────────────────────

// Obtiene SOLO los módulos que el usuario puede abrir.
// La lógica vive en una función SQL (SECURITY DEFINER) que reverifica permisos
// en el servidor: el cliente nunca recibe URLs de módulos no autorizados.
export function useModules() {
  const { profile, session } = useAuth()

  const [modules, setModules] = useState(DEMO_MODE ? DEMO_MODULES : [])
  const [loading, setLoading] = useState(!DEMO_MODE)
  const visibleModules = useMemo(
    () => filterModulesForRole(modules, profile?.role),
    [modules, profile?.role],
  )

  const fetchModules = useCallback(async () => {
    setLoading(true)
    try {
      // Busca en paralelo: módulos permitidos + catálogo sin URLs.
      // Si los RPCs no responden en RPC_TIMEOUT_MS, se aborta y el loader se libera.
      const rpcResult = await Promise.race([
        Promise.all([
          supabase.rpc('get_allowed_modules'),
          supabase.rpc('get_module_catalog'),
        ]),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('RPC timeout')), RPC_TIMEOUT_MS)
        ),
      ])

      const [{ data: allowed, error }, { data: allMods }] = rpcResult

      if (error) {
        if (import.meta.env.DEV) console.error('[ALAS] Error cargando módulos:', error.message)
        setModules([])
      } else {
        const allowedMap = Object.fromEntries((allowed || []).map(m => [m.key, m]))

        // Si pudimos leer la tabla de módulos: mostrar todos, marcar sin permiso como bloqueados
        // Si no (RLS): caer al comportamiento anterior (solo permitidos)
        const combined = allMods?.length
          ? allMods.map(m => {
              if (!m.is_active) return { ...m, url: '', is_blocked: false }  // globalmente desactivado → Trabajando
              if (m.is_blocked) return { ...m, url: '', is_blocked: true }   // globalmente bloqueado
              if (allowedMap[m.key]) return allowedMap[m.key]                // activo + tiene permiso → datos completos
              return { ...m, url: '', is_blocked: true }                     // activo + sin permiso → bloqueado
            })
          : (allowed || [])

        setModules(combined)
      }
    } catch (err) {
      if (import.meta.env.DEV) console.warn('[ALAS] Timeout/error cargando módulos:', err.message)
      setModules([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!DEMO_MODE) fetchModules()
  }, [fetchModules])

  // Obtiene una URL autorizada y un token emitido por Supabase para el iframe.
  const openModule = useCallback(async (moduleKey) => {
    const exclusiveModuleKey = getExclusiveModuleKey(profile?.role)
    if (exclusiveModuleKey && moduleKey !== exclusiveModuleKey) {
      return { ok: false, reason: 'Este rol solo puede abrir su módulo asignado' }
    }

    if (!session) {
      if (import.meta.env.DEV) console.warn('[ALAS SSO] openModule bloqueado: sin sesión activa.')
      return { ok: false, reason: 'Sin sesión activa' }
    }

    try {
      let destUrl
      let tokenStr = ''

      if (DEMO_MODE) {
        const mod = modules.find(m => m.key === moduleKey)
        if (!mod?.url) return { ok: false, reason: 'URL del módulo no configurada' }
        destUrl = getModuleEntryUrl(mod.url, moduleKey)
      } else {
        const { data, error } = await supabase.functions.invoke('issue-sso-token', {
          body: { moduleKey },
        })
        if (error || !data?.ok || !data?.url || !data?.token) {
          if (import.meta.env.DEV && error) console.warn('[ALAS SSO] No se pudo autorizar el módulo:', error.message)
          return { ok: false, reason: data?.reason || error?.message || 'No autorizado' }
        }
        destUrl = getModuleEntryUrl(data.url, moduleKey)
        tokenStr = data.token
      }

      const destination = new URL(destUrl)
      const isLocalDevelopment = import.meta.env.DEV && ['localhost', '127.0.0.1'].includes(destination.hostname)
      if (destination.protocol !== 'https:' && !(isLocalDevelopment && destination.protocol === 'http:')) {
        return { ok: false, reason: 'La dirección del módulo no es segura' }
      }

      return { ok: true, url: destination.toString(), token: tokenStr, keepLauncherOpen: true }
    } catch (error) {
      if (import.meta.env.DEV) console.error('[ALAS SSO] Error preparando módulo:', error)
      return { ok: false, reason: 'No se pudo abrir el módulo. Revisá la conexión e intentá de nuevo.' }
    }
  }, [modules, profile, session])

  return { modules: visibleModules, loading, openModule, refresh: fetchModules }
}
