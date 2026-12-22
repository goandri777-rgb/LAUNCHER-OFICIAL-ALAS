import { useState, useEffect, useRef } from 'react'
import { useNavigate, useLocation, Navigate } from 'react-router-dom'
import { motion, AnimatePresence, useMotionValue, useSpring, useReducedMotion } from 'framer-motion'
import { User, Lock, LogIn, LoaderCircle, Plus, ArrowLeft, ArrowRight, X } from 'lucide-react'
import gsap from 'gsap'
import { useAuth } from '../lib/AuthContext'
import AuthScene, { useSaludo } from '../components/AuthScene'

const DEMO_MODE = false
const EASE = [0.16, 1, 0.3, 1]

const T = {
  brand:       '#0B5F8D',
  brandDark:   '#08486A',
  border:      'rgba(226,232,240,0.9)',
  borderFocus: 'rgba(11,95,141,0.40)',
  text1:       '#0f172a',
  text2:       '#334155',
  text3:       '#64748b',
  surface:     '#ffffff',
  danger:      '#dc2626',
}

// Entrada de la tarjeta: sube y se asienta.
const pageVariants = {
  hidden:  { opacity: 0, y: 36, scale: 0.94 },
  visible: { opacity: 1, y: 0,  scale: 1,   transition: { duration: 0.7, ease: EASE } },
  exit:    { opacity: 0, y: -12, scale: 0.98, transition: { duration: 0.25, ease: [0.4, 0, 1, 1] } },
}

// Cambio entre vistas (selector ↔ contraseña ↔ formulario).
const viewVariants = {
  hidden:  { opacity: 0, x: 28 },
  visible: { opacity: 1, x: 0,  transition: { duration: 0.42, ease: EASE } },
  exit:    { opacity: 0, x: -28, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } },
}

// Cabecera: logo, saludo, título y subtítulo en cascada.
const headVariants = { hidden: {}, visible: { transition: { staggerChildren: 0.08, delayChildren: 0.15 } } }
const headItem = {
  hidden:  { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
}

const gridVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.09, delayChildren: 0.4 } },
}

// Cada cuenta aparece con un resorte (rebote corto).
const cardItemVariants = {
  hidden:  { opacity: 0, y: 34, scale: 0.8 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 260, damping: 19 } },
}

const roleLabelMap = {
  admin:      'Administrador',
  supervisor: 'Supervisor',
  operador:   'Operador',
  registro:   'Registro',
  calendario: 'Calendario',
  acuses:     'Acuses',
  'proveedor-bg': 'Proveedor BG',
  invitado:   'Invitado',
}

export default function Login() {
  const { signIn, loginAsDemo, session, startEntry } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()


  const [rememberedUsers, setRememberedUsers] = useState(() => {
    try {
      const savedList = localStorage.getItem('alas.rememberedUsers')
      if (savedList) {
        return JSON.parse(savedList)
      }
      const savedSingle = localStorage.getItem('alas.lastUser')
      if (savedSingle) {
        const parsed = JSON.parse(savedSingle)
        if (parsed && parsed.username) {
          const list = [parsed]
          localStorage.setItem('alas.rememberedUsers', JSON.stringify(list))
          return list
        }
      }
      return []
    } catch (_) {
      return []
    }
  })

  const [selectedUser, setSelectedUser] = useState(null)
  const [isAddingNew, setIsAddingNew] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error,    setError]    = useState('')
  const [busy,     setBusy]     = useState(false)
  const { saludo, fecha } = useSaludo()
  const cardRef = useRef(null)

  const [failedAttempts, setFailedAttempts] = useState(0)
  const [lockoutUntil,   setLockoutUntil]   = useState(null)
  const [lockoutSeconds, setLockoutSeconds] = useState(0)

  useEffect(() => {
    if (!lockoutUntil) return
    const id = setInterval(() => {
      const rem = Math.ceil((lockoutUntil - Date.now()) / 1000)
      if (rem <= 0) {
        setLockoutUntil(null)
        setFailedAttempts(0)
        setLockoutSeconds(0)
      } else {
        setLockoutSeconds(rem)
      }
    }, 500)
    return () => clearInterval(id)
  }, [lockoutUntil])


  // Ya tiene sesión activa → redirigir a inicio
  if (session) return <Navigate to="/" replace />

  const to = location.state?.from?.pathname || '/'

  // Submit del formulario completo (nuevo usuario)
  const handleSubmit = async (e) => {
    e.preventDefault()
    if (lockoutUntil) return
    setError('')
    setBusy(true)

    const shake = () => {
      gsap.killTweensOf(cardRef.current)
      gsap.to(cardRef.current, { keyframes: { x: [0, -6, 5, -3, 0], easeEach: 'power1.inOut' }, duration: 0.36, ease: 'none', clearProps: 'x' })
    }

    const registerFailure = () => {
      const next = failedAttempts + 1
      setFailedAttempts(next)
      if (next >= 5) {
        setLockoutUntil(Date.now() + 30000)
        setLockoutSeconds(30)
      }
    }

    const { error } = await signIn(username.trim(), password)
    setBusy(false)
    if (error) {
      registerFailure()
      // 401 = credenciales; otros (429 límite, 403 cuenta deshabilitada, red) muestran el motivo real.
      setError(error.status === 401 ? 'Usuario o contraseña incorrectos.' : error.message)
      shake()
      return
    }

    setFailedAttempts(0)
    setLockoutUntil(null)
    startEntry()
    navigate(to, { replace: true })
  }

  // Submit del formulario con usuario seleccionado
  const handleSelectedUserSubmit = async (e) => {
    e.preventDefault()
    if (lockoutUntil) return
    setError('')
    setBusy(true)

    const shake = () => {
      gsap.killTweensOf(cardRef.current)
      gsap.to(cardRef.current, { keyframes: { x: [0, -6, 5, -3, 0], easeEach: 'power1.inOut' }, duration: 0.36, ease: 'none', clearProps: 'x' })
    }

    const registerFailure = () => {
      const next = failedAttempts + 1
      setFailedAttempts(next)
      if (next >= 5) {
        setLockoutUntil(Date.now() + 30000)
        setLockoutSeconds(30)
      }
    }

    const { error } = await signIn(selectedUser.username, password)
    setBusy(false)
    if (error) {
      registerFailure()
      setError(error.status === 401 ? 'Usuario o contraseña incorrectos.' : error.message)
      shake()
      return
    }

    setFailedAttempts(0)
    setLockoutUntil(null)
    startEntry()
    navigate(to, { replace: true })
  }

  // Quitar usuario de la lista recordada
  const handleRemoveUser = (e, userToRemove) => {
    e.stopPropagation()
    const updated = rememberedUsers.filter(u => u.username !== userToRemove)
    localStorage.setItem('alas.rememberedUsers', JSON.stringify(updated))
    setRememberedUsers(updated)
    if (selectedUser?.username === userToRemove) {
      setSelectedUser(null)
    }
  }

  const handleDemo = () => {
    if (loginAsDemo) {
      loginAsDemo()
      navigate(to, { replace: true })
    }
  }



  // Decidir qué vista del login mostrar
  const displayedUsers = rememberedUsers
  const showSelector = displayedUsers.length > 0 && !selectedUser && !isAddingNew
  const isLocked = busy || !!lockoutUntil

  return (
    <AuthScene>
      <motion.div
        className="auth-card"
        variants={pageVariants}
        initial="hidden"
        animate="visible"
        exit="exit"
        style={{
          maxWidth: showSelector ? 780 : 430,
          padding: showSelector ? 'clamp(30px, 5vw, 52px) clamp(16px, 4.5vw, 48px) clamp(26px, 4vw, 40px)' : 'clamp(30px, 5vw, 44px) clamp(22px, 5vw, 40px)',
        }}
      >
        <div ref={cardRef}>
        <AnimatePresence mode="wait" initial={false}>

        {/* ─── CASO A: Selector de cuentas ─── */}
        {showSelector ? (
          <motion.div key="selector" variants={viewVariants} initial="hidden" animate="visible" exit="exit">
            <motion.div variants={headVariants} initial="hidden" animate="visible" style={{ textAlign: 'center' }}>
              <motion.img
                variants={headItem}
                src="/logo.png"
                alt="ALAS"
                className="auth-logo"
                onError={e => { e.target.style.display = 'none' }}
              />
              <motion.div variants={headItem} style={{ marginTop: 22 }}>
                <span className="auth-eyebrow"><span className="auth-eyebrow-dot" />{saludo} · {fecha}</span>
              </motion.div>
              <motion.h1 variants={headItem} className="auth-title" style={{ marginTop: 16 }}>
                Selecciona <span className="auth-title-accent">tu cuenta</span>
              </motion.h1>
              <motion.p variants={headItem} className="auth-sub">
                Gestión de logística · Tocá tu perfil para continuar
              </motion.p>
            </motion.div>

            <motion.div className="acct-grid" variants={gridVariants} initial="hidden" animate="visible">
              {displayedUsers.map(u => {
                const nombre = u.full_name || u.username
                return (
                  <AccountTile
                    key={u.username}
                    label={`Entrar como ${nombre}`}
                    onActivate={() => { setSelectedUser(u); setPassword(''); setError('') }}
                    onRemove={(e) => handleRemoveUser(e, u.username)}
                  >
                    <div className="acct-avatar-wrap">
                      <div className="acct-ring" />
                      <div className="acct-avatar"><span className="acct-initial">{inicial(u)}</span></div>
                    </div>
                    <div>
                      <p className="acct-name" title={nombre}>{nombre}</p>
                      <span className="acct-role">{roleLabelMap[u.role] || u.role}</span>
                      <div className="acct-go">Entrar <ArrowRight style={{ width: 13, height: 13 }} /></div>
                    </div>
                  </AccountTile>
                )
              })}

              <AccountTile
                className="acct-add"
                label="Agregar otra cuenta"
                onActivate={() => { setIsAddingNew(true); setUsername(''); setPassword(''); setError('') }}
              >
                <div className="acct-avatar-wrap">
                  <div className="acct-avatar"><Plus className="acct-plus" style={{ width: 34, height: 34 }} strokeWidth={2.2} /></div>
                </div>
                <div>
                  <p className="acct-name">Agregar cuenta</p>
                  <span className="acct-role" style={{ background: 'transparent', color: '#94a3b8' }}>Otro usuario</span>
                </div>
              </AccountTile>
            </motion.div>
          </motion.div>
        ) : selectedUser ? (
          /* ─── CASO B: Cuenta elegida, pide solo la contraseña ─── */
          <motion.div
            key={`pw-${selectedUser.username}`}
            variants={viewVariants} initial="hidden" animate="visible" exit="exit"
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22 }}
          >
            <button
              type="button"
              className="auth-back"
              onClick={() => { setSelectedUser(null); setError('') }}
              data-tip="Volver al selector" aria-label="Volver al selector"
            >
              <ArrowLeft style={{ width: 18, height: 18 }} />
            </button>
            <img src="/logo.png" alt="ALAS" className="auth-logo" style={{ height: 24 }} onError={e => { e.target.style.display = 'none' }} />

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
              <motion.div
                className="acct-avatar-wrap"
                style={{ width: 104, height: 104 }}
                initial={{ scale: 0.55, opacity: 0, rotate: -8 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.05 }}
              >
                <div className="acct-ring is-on" style={{ borderRadius: 34 }} />
                <div className="acct-avatar" style={{ borderRadius: 30, fontSize: 42 }}>
                  <span className="acct-initial">{inicial(selectedUser)}</span>
                </div>
              </motion.div>
              <motion.div
                style={{ textAlign: 'center' }}
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: EASE, delay: 0.15 }}
              >
                <p style={{ fontSize: 13, color: T.text3, margin: '0 0 2px', fontWeight: 600 }}>{saludo},</p>
                <h2 style={{
                  fontFamily: '"Sora", system-ui, sans-serif',
                  fontWeight: 800, fontSize: 22, color: T.text1, margin: 0, letterSpacing: '-0.03em',
                }}>
                  {selectedUser.full_name || selectedUser.username}
                </h2>
                <span className="acct-role">{roleLabelMap[selectedUser.role] || selectedUser.role}</span>
              </motion.div>
            </div>

            <motion.form
              onSubmit={handleSelectedUserSubmit}
              style={{ display: 'flex', flexDirection: 'column', gap: 14, width: '100%' }}
              initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: EASE, delay: 0.22 }}
            >
              <LoginField icon={Lock} type="password" placeholder="Contraseña" value={password} onChange={setPassword} autoFocus />
              <ErrorLine lockoutUntil={lockoutUntil} lockoutSeconds={lockoutSeconds} error={error} />
              <button type="submit" className="auth-cta" disabled={isLocked}>
                {busy
                  ? <><LoaderCircle style={{ width: 16, height: 16, animation: 'spin 1s linear infinite' }} /> Accediendo…</>
                  : <>Acceder <ArrowRight className="auth-cta-arrow" style={{ width: 16, height: 16 }} /></>}
              </button>
            </motion.form>
          </motion.div>
        ) : (
          /* ─── CASO C: Login completo (usuario + contraseña) ─── */
          <motion.div key="form" variants={viewVariants} initial="hidden" animate="visible" exit="exit">
            {displayedUsers.length > 0 && (
              <button
                type="button"
                className="auth-back"
                onClick={() => { setIsAddingNew(false); setError('') }}
                data-tip="Volver" aria-label="Volver"
              >
                <ArrowLeft style={{ width: 18, height: 18 }} />
              </button>
            )}
            <div style={{ textAlign: 'center', marginBottom: 28 }}>
              <img src="/logo.png" alt="ALAS" className="auth-logo" onError={e => { e.target.style.display = 'none' }} />
              <div style={{ marginTop: 20 }}>
                <span className="auth-eyebrow"><span className="auth-eyebrow-dot" />{saludo}</span>
              </div>
              <h1 className="auth-title" style={{ marginTop: 14, fontSize: 28 }}>
                Iniciar <span className="auth-title-accent">sesión</span>
              </h1>
              <p className="auth-sub" style={{ marginTop: 8 }}>Gestión de logística</p>
            </div>

            {DEMO_MODE ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{
                  padding: '12px 14px', borderRadius: 12,
                  background: '#eff6ff', border: '1px solid rgba(11,95,141,0.15)',
                  fontSize: 12.5, color: T.brand, lineHeight: 1.5,
                }}>
                  <strong>Modo demo activo.</strong> No se requiere contraseña.
                </div>
                <button type="button" className="auth-cta" onClick={handleDemo}>
                  <LogIn style={{ width: 16, height: 16 }} /> Entrar al demo
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <LoginField icon={User} type="text" placeholder="Usuario" value={username} onChange={setUsername} autoFocus />
                <LoginField icon={Lock} type="password" placeholder="Contraseña" value={password} onChange={setPassword} />
                <ErrorLine lockoutUntil={lockoutUntil} lockoutSeconds={lockoutSeconds} error={error} />
                <button type="submit" className="auth-cta" disabled={isLocked}>
                  {busy
                    ? <><LoaderCircle style={{ width: 16, height: 16, animation: 'spin 1s linear infinite' }} /> Accediendo…</>
                    : <>Iniciar sesión <ArrowRight className="auth-cta-arrow" style={{ width: 16, height: 16 }} /></>}
                </button>
              </form>
            )}
          </motion.div>
        )}

        </AnimatePresence>
        </div>
      </motion.div>
    </AuthScene>
  )
}

const inicial = (u) => (u.full_name || u.username || 'U').trim().charAt(0).toUpperCase()

function ErrorLine({ lockoutUntil, lockoutSeconds, error }) {
  const msg = lockoutUntil
    ? <>Demasiados intentos. Esperá <strong>{lockoutSeconds}s</strong> para continuar.</>
    : error || null
  return (
    <AnimatePresence initial={false}>
      {msg && (
        <motion.p
          key="err"
          role="alert"
          initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          style={{
            fontSize: 13, color: T.danger, margin: 0, textAlign: 'center',
            background: '#fef2f2', border: '1px solid rgba(220,38,38,0.15)', borderRadius: 12, padding: '9px 12px',
          }}
        >
          {msg}
        </motion.p>
      )}
    </AnimatePresence>
  )
}

/**
 * Tarjeta de cuenta con inclinación 3D que sigue al mouse (resorte). Solo con
 * mouse y sin "reducir movimiento"; en pantallas táctiles queda plana.
 * El botón de olvidar va AL LADO del botón principal, no adentro (un botón
 * dentro de otro es HTML inválido y el clic se confundía).
 */
function AccountTile({ children, className = '', label, onActivate, onRemove }) {
  const reduce = useReducedMotion()
  const rx = useMotionValue(0)
  const ry = useMotionValue(0)
  const rotateX = useSpring(rx, { stiffness: 220, damping: 20 })
  const rotateY = useSpring(ry, { stiffness: 220, damping: 20 })

  const onMove = (e) => {
    if (reduce || e.pointerType !== 'mouse') return
    const r = e.currentTarget.getBoundingClientRect()
    ry.set(((e.clientX - r.left) / r.width - 0.5) * 18)
    rx.set(-((e.clientY - r.top) / r.height - 0.5) * 18)
  }
  const reset = () => { rx.set(0); ry.set(0) }

  return (
    <motion.div
      className={`acct-tile ${className}`}
      variants={cardItemVariants}
      style={{ rotateX, rotateY }}
      onPointerMove={onMove}
      onPointerLeave={reset}
      whileTap={{ scale: 0.95 }}
    >
      <button type="button" className="acct-btn" onClick={onActivate} aria-label={label}>
        {children}
      </button>
      {onRemove && (
        <button
          type="button"
          className="acct-remove"
          onClick={onRemove}
          data-tip="Olvidar cuenta" data-tip-tone="danger" aria-label="Olvidar cuenta"
        >
          <X style={{ width: 13, height: 13 }} />
        </button>
      )}
    </motion.div>
  )
}

function LoginField({ icon: Icon, type, placeholder, value, onChange, autoFocus = false }) {
  const [focused, setFocused] = useState(false)
  return (
    <div style={{ position: 'relative' }}>
      <Icon style={{
        position: 'absolute', left: 15, top: '50%', transform: 'translateY(-50%)',
        width: 17, height: 17,
        color: focused ? T.brand : '#94a3b8',
        transition: 'color 150ms ease',
        pointerEvents: 'none',
      }} />
      <input
        type={type}
        required
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        autoComplete={type === 'password' ? 'current-password' : 'username'}
        value={value}
        onChange={e => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          width: '100%', boxSizing: 'border-box',
          borderRadius: 14, padding: '14px 14px 14px 44px',
          border: `1px solid ${focused ? T.borderFocus : T.border}`,
          background: focused ? T.surface : '#f8fafc', fontSize: 15, color: T.text1,
          outline: 'none', fontFamily: '"Inter", system-ui, sans-serif',
          boxShadow: focused ? '0 0 0 4px rgba(20,120,184,0.12)' : 'none',
          transition: 'border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease',
        }}
      />
    </div>
  )
}
