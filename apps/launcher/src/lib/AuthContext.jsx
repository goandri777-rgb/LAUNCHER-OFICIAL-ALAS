import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { api, getStoredSession, storeSession, clearStoredSession, SESSION_EXPIRED_EVENT } from './api'

// Contexto global de sesión + perfil (rol, estado activo/bloqueado).
// La sesión la emite alas-api; el perfil se relee del servidor en cada arranque.
export const AuthContext = createContext(null)

function rememberUser(profile) {
  try {
    if (!profile?.username) return
    const list = JSON.parse(localStorage.getItem('alas.rememberedUsers') || '[]')
    const entry = { username: profile.username, full_name: profile.full_name || profile.username, role: profile.role || 'operador' }
    const idx = list.findIndex(u => u.username === entry.username)
    if (idx >= 0) list[idx] = entry
    else list.push(entry)
    localStorage.setItem('alas.rememberedUsers', JSON.stringify(list))
    // Expone usuario activo para ui-protection.js (banner de consola)
    localStorage.setItem('alas.current_user', JSON.stringify({ name: entry.full_name, role: entry.role }))
  } catch (e) {
    console.error('[ALAS] Error al guardar perfil en localStorage:', e)
  }
}

function clearLocalUser() {
  try {
    localStorage.removeItem('alas.sso.session')
    localStorage.removeItem('alas.current_user')
  } catch (_) {}
}

export function AuthProvider({ children }) {
  const [session,       setSession]       = useState(() => getStoredSession())
  const [profile,       setProfile]       = useState(null)
  const [loading,       setLoading]       = useState(true)
  const [appBooting,    setAppBooting]    = useState(true)
  const [transitioning, setTransitioning] = useState(false)
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false)
  // Salida voluntaria (botón Salir): se va a "Selecciona tu cuenta", no a "Sesión cerrada".
  const [leaving, setLeaving] = useState(false)
  const transitionTimer = useRef(null)
  const entryStartTime = useRef(0)
  const bcRef = useRef(null)

  const startEntry = useCallback(() => {
    entryStartTime.current = Date.now()
    setTransitioning(true)
  }, [])

  const stopEntry = useCallback(() => {
    const remaining = Math.max(0, 1400 - (Date.now() - entryStartTime.current))
    clearTimeout(transitionTimer.current)
    transitionTimer.current = setTimeout(() => setTransitioning(false), remaining)
  }, [])

  const dropSession = useCallback(() => {
    clearStoredSession()
    clearLocalUser()
    setSession(null)
    setProfile(null)
    setPasswordDialogOpen(false)
  }, [])

  // Relee el perfil desde la API (rol y estado vigentes).
  const loadProfile = useCallback(async () => {
    if (!getStoredSession()) {
      setProfile(null)
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const { data, error } = await api('/auth/me')
      if (error) {
        if (error.status === 401 || error.status === 403) dropSession()
        else console.error('[ALAS] Error cargando perfil:', error.message)
        setProfile(null)
      } else {
        setProfile(data.profile)
        rememberUser(data.profile)
      }
    } finally {
      setLoading(false)
    }
  }, [dropSession])

  // Arranque: mínimo 1400 ms de splash; tope de seguridad a los 10 s.
  useEffect(() => {
    const minTimer = new Promise(resolve => setTimeout(resolve, 1400))
    const safetyTimer = new Promise(resolve => setTimeout(resolve, 10000))
    Promise.race([Promise.all([loadProfile(), minTimer]), safetyTimer])
      .finally(() => setAppBooting(false))
  }, [loadProfile])

  // La API avisa cuando el token venció o fue revocado.
  useEffect(() => {
    const onExpired = () => { clearLocalUser(); setSession(null); setProfile(null) }
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
  }, [])

  // BroadcastChannel — sincroniza logout entre pestañas del mismo origen.
  useEffect(() => {
    try {
      const bc = new BroadcastChannel('alas-session')
      bcRef.current = bc
      bc.onmessage = (e) => { if (e.data === 'logout') dropSession() }
      return () => bc.close()
    } catch (_) {}
  }, [dropSession])

  const signIn = async (username, password) => {
    const { data, error } = await api('/auth/login', {
      method: 'POST',
      auth: false,
      body: { username: String(username || '').trim(), password },
    })
    if (error) return { error }
    const next = storeSession(data)
    setLeaving(false)
    // Setear sesión y perfil de inmediato para que AuthGuard no muestre NoSession.
    setSession(next)
    setProfile(data.profile)
    rememberUser(data.profile)
    setLoading(false)
    return { error: null }
  }

  /** despuesDe: promesa opcional (la animación de despedida). El aviso al
   *  servidor sale en el acto y corre en paralelo; la sesión local se borra
   *  cuando terminan los dos, así la pantalla nunca queda a medio camino. */
  const signOut = async ({ despuesDe } = {}) => {
    setLeaving(true)
    // Cerrar sesión cierra también las pestañas de módulos: al volver a entrar
    // el launcher arranca solo con Inicio. (Si la sesión vence sola, se conservan.)
    const tabsKey = profile?.id ? `alas.workspace.tabs.${profile.id}` : null
    const dropTabs = () => { try { if (tabsKey) localStorage.removeItem(tabsKey) } catch (_) {} }
    dropTabs()
    try { if (bcRef.current) bcRef.current.postMessage('logout') } catch (_) {}
    // Revoca la sesión en el servidor antes de borrar el token local.
    const aviso = api('/auth/logout', { method: 'POST' }).catch(() => {})
    // Tope de 4 s: si el servidor no responde, igual se sale.
    await Promise.all([Promise.race([aviso, new Promise(r => setTimeout(r, 4000))]), despuesDe])
    dropSession()
    dropTabs() // por si una pestaña terminó de cargar mientras se cerraba la sesión
  }

  // El propio usuario cambia su contraseña; el servidor cierra sus otras sesiones.
  const changePassword = async (currentPassword, newPassword) => {
    const { data, error } = await api('/auth/password', {
      method: 'POST',
      body: { current_password: currentPassword, new_password: newPassword },
    })
    if (error) return { error }
    setProfile(data.profile)
    return { error: null }
  }

  const value = {
    session, profile, loading, appBooting, transitioning, leaving,
    startEntry, stopEntry, signIn, signOut,
    loginAsDemo: () => {},
    reloadProfile: loadProfile,
    changePassword,
    passwordDialogOpen,
    openPasswordDialog: () => setPasswordDialogOpen(true),
    closePasswordDialog: () => setPasswordDialogOpen(false),
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
