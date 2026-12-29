import { Suspense, lazy, useEffect, useState } from 'react'
import { AnimatePresence, MotionConfig } from 'framer-motion'
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/AuthContext'
import { AuthGuard, AdminGuard, Splash } from './guards/Guards'
import Login from './pages/Login'
import Launcher from './pages/Launcher'
import AlasTransitionLoader from './components/AlasTransitionLoader'
import TooltipLayer from './components/TooltipLayer'
import ChangePasswordModal from './components/ChangePasswordModal'
import SettingsModal from './components/SettingsModal'
import DimLayer from './components/DimLayer'
import { themeForPath } from './lib/prefs'
import { cerrarVistaMovil, useVistaMovil } from './lib/vistaMovil'
import AutoUpdate from './components/AutoUpdate'
import { useRevealReady } from './lib/reveal'
import { cargarPanelAdmin, panelAdminListo } from './lib/panelAdmin'

// El Panel de administración se descarga aparte, solo para quien lo usa.
// Una vez descargado se muestra directo: React.lazy igual suspendería un
// instante y se vería la pantalla de carga antes del panel.
const RELOAD_KEY = 'alas.chunkReload'
const AdminPanel = lazy(() => cargarPanelAdmin()
  .then((mod) => { sessionStorage.removeItem(RELOAD_KEY); return mod })
  .catch((error) => {
    // Después de publicar una versión nueva, el archivo viejo ya no existe:
    // se recarga la página una sola vez para traer la versión actual.
    if (!sessionStorage.getItem(RELOAD_KEY)) {
      sessionStorage.setItem(RELOAD_KEY, '1')
      window.location.reload()
      return new Promise(() => {})
    }
    console.error(error)
    return { default: AdminPanelUnavailable }
  }))

// Si ni recargando se pudo bajar el panel (sin conexión), se avisa en vez de quedar en blanco.
function AdminPanelUnavailable() {
  return (
    <div className="h-full grid place-items-center" style={{ padding: 24, textAlign: 'center' }}>
      <div>
        <p style={{ fontSize: 15, fontWeight: 700, color: 'rgb(var(--alas-navy-rgb))', margin: 0 }}>No se pudo abrir el Panel de administración.</p>
        <p style={{ fontSize: 13.5, color: 'var(--text-2)', margin: '6px 0 16px' }}>Revisá la conexión y volvé a intentar.</p>
        <button type="button" onClick={() => { sessionStorage.removeItem(RELOAD_KEY); window.location.reload() }}
          style={{ height: 38, padding: '0 16px', borderRadius: 10, border: 0, background: 'var(--brand)', color: '#fff', fontWeight: 700, cursor: 'pointer', marginRight: 8 }}>
          Reintentar
        </button>
        <Link to="/" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--brand)' }}>Volver al inicio</Link>
      </div>
    </div>
  )
}

// A quien puede entrar al panel se le baja de antemano, sin apuro, para que abra al instante.
function PrefetchAdminPanel() {
  const { profile } = useAuth()
  const canOpen = profile?.role === 'admin' || profile?.role === 'supervisor'
  useEffect(() => {
    if (!canOpen) return undefined
    const timer = setTimeout(() => { cargarPanelAdmin().catch(() => {}) }, 4000)
    return () => clearTimeout(timer)
  }, [canOpen])
  return null
}

// Vista móvil (Ajustes, solo administrador): se descarga recién cuando se abre.
const VistaMovil = lazy(() => import('./components/VistaMovil').catch((error) => {
  console.error(error)
  return { default: () => { useEffect(() => { cerrarVistaMovil() }, []); return null } }
}))
function VistaMovilHost() {
  const abierta = useVistaMovil()
  const { profile } = useAuth()
  const puede = profile?.role === 'admin'
  useEffect(() => { if (abierta && !puede) cerrarVistaMovil() }, [abierta, puede])
  return <Suspense fallback={null}><AnimatePresence>{abierta && puede && <VistaMovil key="vm" />}</AnimatePresence></Suspense>
}

function AdminPanelRoute() {
  // Se decide al entrar y no cambia: pasar de uno a otro volvería a montar el panel.
  const [Listo] = useState(panelAdminListo)
  if (Listo) return <Listo />
  return (
    <Suspense fallback={<Splash />}>
      <AdminPanel />
    </Suspense>
  )
}

function AppLoader() {
  const { appBooting } = useAuth()
  // Misma señal que usa la portada para su coreografía de entrada.
  const ready = useRevealReady()

  const label = appBooting ? "Iniciando sistema" : "Iniciando panel"
  // Al salir, el disco del loader se convierte en el centro de la rueda de módulos.
  return <AlasTransitionLoader active={!ready} label={label} haciaRueda />
}

// Sin AnimatePresence en Routes: evita que el Routes saliente reciba la nueva
// location y renderice la página destino durante la animación de salida,
// causando doble render (dos AdminPanel simultáneos → pantalla vacía/corrupta).
// Cada página maneja su propia animación de entrada via Framer Motion initial/animate.
// Modo noche solo donde ya tiene su versión oscura (ver lib/prefs.js).
function ThemeScope() {
  const { pathname } = useLocation()
  useEffect(() => { themeForPath(pathname) }, [pathname])
  return null
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <AuthGuard>
            <Launcher />
          </AuthGuard>
        }
      />
      <Route
        path="/admin"
        element={
          <AuthGuard>
            <AdminGuard>
              <AdminPanelRoute />
            </AdminGuard>
          </AuthGuard>
        }
      />
    </Routes>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <BrowserRouter>
          <ThemeScope />
          <AppLoader />
          <AppRoutes />
          <PrefetchAdminPanel />
          <TooltipLayer />
          <ChangePasswordModal />
          <SettingsModal />
          <VistaMovilHost />
          <AutoUpdate />
          <DimLayer />
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  )
}
