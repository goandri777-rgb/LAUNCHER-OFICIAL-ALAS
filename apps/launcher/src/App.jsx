import { MotionConfig } from 'framer-motion'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/AuthContext'
import { AuthGuard, AdminGuard } from './guards/Guards'
import Login from './pages/Login'
import Launcher from './pages/Launcher'
import AdminPanel from './pages/AdminPanel'
import AlasTransitionLoader from './components/AlasTransitionLoader'
import TooltipLayer from './components/TooltipLayer'
import ChangePasswordModal from './components/ChangePasswordModal'
import AutoUpdate from './components/AutoUpdate'
import { useRevealReady } from './lib/reveal'

function AppLoader() {
  const { appBooting } = useAuth()
  // Misma señal que usa la portada para su coreografía de entrada.
  const ready = useRevealReady()

  const label = appBooting ? "Iniciando sistema" : "Iniciando panel"
  return <AlasTransitionLoader active={!ready} label={label} />
}

// Sin AnimatePresence en Routes: evita que el Routes saliente reciba la nueva
// location y renderice la página destino durante la animación de salida,
// causando doble render (dos AdminPanel simultáneos → pantalla vacía/corrupta).
// Cada página maneja su propia animación de entrada via Framer Motion initial/animate.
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
              <AdminPanel />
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
          <AppLoader />
          <AppRoutes />
          <TooltipLayer />
          <ChangePasswordModal />
          <AutoUpdate />
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  )
}
