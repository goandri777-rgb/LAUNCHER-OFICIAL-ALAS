import { Navigate, useLocation, Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Lock, ArrowRight } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import AuthScene from '../components/AuthScene'

const EASE = [0.16, 1, 0.3, 1]

// ── Pantalla de carga ─────────────────────────────────────────────────────
export function Splash() {
  return (
    <div className="h-full grid place-items-center">
      <motion.div
        style={{ display: 'flex', gap: 6 }}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      >
        {[0, 1, 2].map(i => (
          <motion.div
            key={i}
            style={{ width: 5, height: 5, borderRadius: '50%', background: '#0B5F8D' }}
            animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1, 0.8] }}
            transition={{ duration: 1.1, delay: i * 0.16, repeat: Infinity }}
          />
        ))}
      </motion.div>
    </div>
  )
}

// ── Pantalla sin sesión ───────────────────────────────────────────────────
const stagger = { hidden: {}, visible: { transition: { staggerChildren: 0.09, delayChildren: 0.2 } } }
const item = { hidden: { opacity: 0, y: 14 }, visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } } }

function NoSession() {
  return (
    <AuthScene>
      <motion.div
        className="auth-card"
        initial={{ opacity: 0, y: 36, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.7, ease: EASE }}
        style={{ maxWidth: 440, padding: 'clamp(34px, 6vw, 48px) clamp(22px, 5vw, 40px)', textAlign: 'center' }}
      >
        <motion.div variants={stagger} initial="hidden" animate="visible">
          {/* Candado con ondas */}
          <motion.div
            className="auth-lock"
            initial={{ scale: 0.5, opacity: 0, rotate: -10 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 240, damping: 16, delay: 0.15 }}
          >
            <span className="auth-lock-wave" />
            <span className="auth-lock-wave" />
            <span className="auth-lock-wave" />
            <span className="auth-lock-core"><Lock className="auth-lock-icon" style={{ width: 36, height: 36 }} strokeWidth={2.2} /></span>
          </motion.div>

          <motion.img
            variants={item}
            src="/logo.png"
            alt="ALAS"
            className="auth-logo"
            style={{ height: 26, marginTop: 42 }}
            onError={e => { e.target.style.display = 'none' }}
          />

          <motion.h2 variants={item} className="auth-title" style={{ marginTop: 16, fontSize: 30 }}>
            Sesión <span className="auth-title-accent">cerrada</span>
          </motion.h2>

          <motion.p variants={item} className="auth-sub" style={{ margin: '12px auto 30px', maxWidth: 300 }}>
            Para usar el Launcher necesitás iniciar sesión con tu cuenta.
          </motion.p>

          <motion.div variants={item}>
            <Link to="/login" className="auth-cta">
              Iniciar sesión <ArrowRight className="auth-cta-arrow" style={{ width: 17, height: 17 }} />
            </Link>
          </motion.div>
        </motion.div>
      </motion.div>
    </AuthScene>
  )
}

// ── AuthGuard ─────────────────────────────────────────────────────────────
export function AuthGuard({ children }) {
  const { session, profile, loading, transitioning, leaving } = useAuth()
  const location = useLocation()

  // Solo bloquear en la carga inicial (sesión desconocida).
  // Si ya hay sesión activa, no blanquear aunque loadProfile esté recargando.
  if (loading && !session) return null

  // Sin sesión: si estamos en transición post-login (startEntry activo),
  // esperar en null en vez de mostrar NoSession — el AppLoader cubre el hueco.
  // Salió con el botón Salir: directo a elegir cuenta (la despedida ya lo anunció).
  if (!session) return transitioning ? null : leaving ? <Navigate to="/login" replace /> : <NoSession />

  // Cuenta bloqueada o inactiva
  if (profile && (profile.is_blocked || profile.is_active === false)) {
    return (
      <div className="h-full grid place-items-center px-6 text-center"
        style={{ background: 'linear-gradient(145deg,#edf1f7,#e6ecf5,#edf2f8)' }}
      >
        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: EASE }}
          style={{
            background: '#fff1f2', border: '1px solid rgba(239,68,68,0.2)',
            borderRadius: 20, padding: '32px 28px', maxWidth: 340,
            fontFamily: '"Inter", system-ui, sans-serif',
          }}
        >
          <p style={{ fontFamily: '"Sora",system-ui', fontWeight: 700, fontSize: 16, color: '#dc2626', margin: '0 0 8px' }}>
            Acceso restringido
          </p>
          <p style={{ fontSize: 13, color: '#64748b', margin: 0, lineHeight: 1.5 }}>
            Tu cuenta está desactivada o bloqueada.
            Contactá al administrador.
          </p>
        </motion.div>
      </div>
    )
  }

  return children
}

// ── AdminGuard ────────────────────────────────────────────────────────────
// admin → acceso total | supervisor → solo lectura | resto → redirige al launcher
export function AdminGuard({ children }) {
  const { profile, loading } = useAuth()
  // Si cargando y aún no hay perfil: mostrar spinner (nunca pantalla en blanco).
  if (loading && !profile) return <Splash />
  if (profile?.role !== 'admin' && profile?.role !== 'supervisor') return <Navigate to="/" replace />
  return children
}
