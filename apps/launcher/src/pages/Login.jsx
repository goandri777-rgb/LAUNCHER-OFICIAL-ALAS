import { useState, useEffect, useRef } from 'react'
import { useNavigate, useLocation, Navigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { User, Lock, LogIn, LoaderCircle, Plus, ArrowLeft, ArrowRight, X } from 'lucide-react'
import gsap from 'gsap'
import { useAuth } from '../lib/AuthContext'
import AuthScene, { useSaludo } from '../components/AuthScene'

const DEMO_MODE = false
const EASE = [0.16, 1, 0.3, 1]

const T = {
  brand:       'var(--brand)',
  brandDark:   '#08486A',
  border:      'rgba(226,232,240,0.9)',
  borderFocus: 'rgb(var(--alas-blue-rgb) / 0.40)',
  text1:       'rgb(var(--alas-ink-rgb))',
  text2:       '#334155',
  text3:       'rgb(var(--alas-slate-rgb))',
  surface:     '#ffffff',
  danger:      '#dc2626',
}

// Entrada de la tarjeta: sube y se asienta.
const pageVariants = {
  hidden:  { opacity: 0, y: 36, scale: 0.94 },
  visible: { opacity: 1, y: 0,  scale: 1,   transition: { duration: 0.7, ease: EASE } },
  exit:    { opacity: 0, y: -12, scale: 0.98, transition: { duration: 0.25, ease: [0.4, 0, 1, 1] } },
}

// Celular: la hoja sube desde el borde de abajo.
const sheetVariants = {
  hidden:  { opacity: 0, y: 70 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.65, ease: EASE } },
  exit:    { opacity: 0, y: 24, transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } },
}

/* Cambio entre vistas (selector ↔ contraseña ↔ formulario). Minimalista: lo
   que se va solo se apaga; el avatar elegido VIAJA de la grilla al centro
   (layoutId) mientras la tarjeta se acomoda a su nuevo tamaño (layout), y lo
   nuevo aparece suave detrás. La envoltura no anima opacidad: apagaría al
   avatar en pleno viaje. */
const LAYOUT_T = { duration: 0.55, ease: EASE }
const viewVariants = {
  hidden:  {},
  visible: {},
  exit:    { opacity: 0, transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } },
}
// Piezas de la vista nueva: aparecen en orden detrás del avatar.
const pieza = {
  hidden:  { opacity: 0, y: 8 },
  visible: (i = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE, delay: 0.2 + i * 0.06 } }),
}

// Cabecera: logo, saludo, título y subtítulo en cascada.
const headVariants = { hidden: {}, visible: { transition: { staggerChildren: 0.08, delayChildren: 0.15 } } }
const headItem = {
  hidden:  { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
}

const gridVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.32 } },
}

// Cada cuenta aparece suave, sin rebote.
const cardItemVariants = {
  hidden:  { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
}

/* Celular o tableta angosta: misma medida que usa el launcher para su vista móvil. */
const MOVIL_QUERY = '(max-width: 820px)'
function useMovil() {
  const [movil, setMovil] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(MOVIL_QUERY).matches)
  useEffect(() => {
    const mq = window.matchMedia?.(MOVIL_QUERY)
    if (!mq) return undefined
    const on = () => setMovil(mq.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  return movil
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

// vistaPrevia: dibujada en el celular simulado del administrador (VistaMovil.jsx), siempre como en el teléfono.
export default function Login({ vistaPrevia = false }) {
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
  // En el celular el acceso va en dos pasos: primero el usuario y, al tocar
  // Continuar, la contraseña. Así no aparece de entrada el campo de clave.
  const anchoMovil = useMovil()
  const movil = vistaPrevia || anchoMovil
  const [paso, setPaso] = useState('usuario')
  const { saludo, fecha } = useSaludo()
  const cardRef = useRef(null)
  // La grilla entra en cascada solo la primera vez; al volver de la contraseña
  // la cuenta elegida regresa volando a su lugar y el resto aparece suave.
  const primeraVez = useRef(true)
  const [volverDe, setVolverDe] = useState(null)
  useEffect(() => { if (showSelectorRef.current) primeraVez.current = false })
  const showSelectorRef = useRef(false)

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
  showSelectorRef.current = showSelector
  const reentrada = !primeraVez.current
  const isLocked = busy || !!lockoutUntil

  return (
    <AuthScene className={movil ? 'is-movil' : ''} seguirTeclado={!vistaPrevia}>
      {/* Celular: la marca y el saludo quedan arriba, sobre la foto, y el
          acceso sube desde abajo como una hoja. Al abrir el teclado la parte de
          arriba se achica y la hoja queda siempre a la vista. */}
      {movil && (
        <motion.div
          className="auth-movil-top"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE, delay: 0.1 } }}
        >
          <img src="/logo.png" alt="ALAS" className="auth-movil-logo" onError={e => { e.target.style.display = 'none' }} />
          <span className="auth-movil-hola"><span className="auth-eyebrow-dot" />{saludo} · {fecha}</span>
        </motion.div>
      )}
      <motion.div
        className="auth-card"
        layout
        variants={movil ? sheetVariants : pageVariants}
        initial="hidden"
        animate="visible"
        exit="exit"
        transition={{ layout: LAYOUT_T }}
        style={movil ? {
          borderRadius: '28px 28px 0 0',
          maxWidth: 'none',
          padding: '26px 20px calc(20px + env(safe-area-inset-bottom, 0px))',
        } : {
          borderRadius: 30,
          maxWidth: showSelector ? 780 : 430,
          padding: showSelector ? 'clamp(30px, 5vw, 52px) clamp(16px, 4.5vw, 48px) clamp(26px, 4vw, 40px)' : 'clamp(30px, 5vw, 44px) clamp(22px, 5vw, 40px)',
        }}
      >
        <div ref={cardRef} style={{ position: 'relative' }}>
        <AnimatePresence mode="popLayout" initial={false}>

        {/* ─── CASO A: Selector de cuentas ─── */}
        {showSelector ? (
          <motion.div key="selector" layout="position" variants={viewVariants} initial="hidden" animate="visible" exit="exit">
            <motion.div
              variants={headVariants}
              initial={reentrada ? { opacity: 0 } : 'hidden'}
              animate={reentrada ? { opacity: 1, transition: { duration: 0.4, ease: EASE, delay: 0.18 } } : 'visible'}
              style={{ textAlign: 'center' }}
            >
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

            <motion.div className="acct-grid" variants={gridVariants} initial={reentrada ? false : 'hidden'} animate="visible">
              {displayedUsers.map(u => {
                const nombre = u.full_name || u.username
                const vuelve = reentrada && volverDe === u.username
                return (
                  <AccountTile
                    key={u.username}
                    reentrada={reentrada}
                    vuelve={vuelve}
                    label={`Entrar como ${nombre}`}
                    onActivate={() => { setSelectedUser(u); setPassword(''); setError('') }}
                    onRemove={(e) => handleRemoveUser(e, u.username)}
                  >
                    <motion.div className="acct-avatar-wrap" layoutId={`av-${u.username}`} transition={LAYOUT_T}>
                      <div className="acct-ring" />
                      <div className="acct-avatar"><span className="acct-initial">{inicial(u)}</span></div>
                    </motion.div>
                    <motion.div
                      initial={vuelve ? { opacity: 0, y: 6 } : false}
                      animate={{ opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE, delay: 0.3 } }}
                    >
                      <p className="acct-name" title={nombre}>{nombre}</p>
                      <span className="acct-role">{roleLabelMap[u.role] || u.role}</span>
                    </motion.div>
                  </AccountTile>
                )
              })}

              <AccountTile
                reentrada={reentrada}
                className="acct-add"
                label="Agregar otra cuenta"
                onActivate={() => { setIsAddingNew(true); setPaso('usuario'); setUsername(''); setPassword(''); setError('') }}
              >
                <div className="acct-avatar-wrap">
                  <div className="acct-avatar"><Plus className="acct-plus" style={{ width: 34, height: 34 }} strokeWidth={2.2} /></div>
                </div>
                <div>
                  <p className="acct-name">Agregar cuenta</p>
                  <span className="acct-role" style={{ background: 'transparent', color: 'rgb(var(--alas-mist-rgb))' }}>Otro usuario</span>
                </div>
              </AccountTile>
            </motion.div>
          </motion.div>
        ) : selectedUser ? (
          /* ─── CASO B: Cuenta elegida, pide solo la contraseña ─── */
          <motion.div
            key={`pw-${selectedUser.username}`}
            layout="position"
            variants={viewVariants} initial="hidden" animate="visible" exit="exit"
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22 }}
          >
            <motion.button
              variants={pieza} custom={0}
              type="button"
              className="auth-back"
              onClick={() => { setVolverDe(selectedUser.username); setSelectedUser(null); setError('') }}
              data-tip="Volver al selector" aria-label="Volver al selector"
            >
              <ArrowLeft style={{ width: 18, height: 18 }} />
            </motion.button>
            <motion.img variants={pieza} custom={0} src="/logo.png" alt="ALAS" className="auth-logo" style={{ height: 24 }} onError={e => { e.target.style.display = 'none' }} />

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
              {/* El mismo avatar de la grilla: llega volando (layoutId). */}
              <motion.div
                className="acct-avatar-wrap is-elegida"
                layoutId={`av-${selectedUser.username}`}
                transition={LAYOUT_T}
                style={{ width: 104, height: 104 }}
              >
                <div className="acct-avatar" style={{ borderRadius: 30, fontSize: 42 }}>
                  <span className="acct-initial">{inicial(selectedUser)}</span>
                </div>
              </motion.div>
              <motion.div variants={pieza} custom={1} style={{ textAlign: 'center' }}>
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
              variants={pieza} custom={2}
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
          <motion.div
            key="form" layout="position" exit="exit" variants={viewVariants}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE, delay: 0.16 } }}
          >
            {displayedUsers.length > 0 && (
              <button
                type="button"
                className="auth-back"
                onClick={() => { setIsAddingNew(false); setPaso('usuario'); setError('') }}
                data-tip="Volver" aria-label="Volver"
              >
                <ArrowLeft style={{ width: 18, height: 18 }} />
              </button>
            )}
            <div style={{ textAlign: 'center', marginBottom: movil ? 22 : 28 }}>
              <img src="/logo.png" alt="ALAS" className="auth-logo" onError={e => { e.target.style.display = 'none' }} />
              <div style={{ marginTop: 20 }}>
                <span className="auth-eyebrow"><span className="auth-eyebrow-dot" />{saludo}</span>
              </div>
              <h1 className="auth-title" style={{ marginTop: 14, fontSize: 28 }}>
                Iniciar <span className="auth-title-accent">sesión</span>
              </h1>
              <p className="auth-sub" style={{ marginTop: 8 }}>{movil ? (paso === 'usuario' ? 'Ingresá tu usuario para continuar' : 'Ahora ingresá tu contraseña') : 'Gestión de logística'}</p>
            </div>

            {DEMO_MODE ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{
                  padding: '12px 14px', borderRadius: 12,
                  background: '#eff6ff', border: '1px solid rgb(var(--alas-blue-rgb) / 0.15)',
                  fontSize: 12.5, color: T.brand, lineHeight: 1.5,
                }}>
                  <strong>Modo demo activo.</strong> No se requiere contraseña.
                </div>
                <button type="button" className="auth-cta" onClick={handleDemo}>
                  <LogIn style={{ width: 16, height: 16 }} /> Entrar al demo
                </button>
              </div>
            ) : movil ? (
              /* Celular, en dos pasos. La contraseña va con el usuario en un
                 campo oculto para que el administrador de claves del teléfono
                 lo reconozca y ofrezca completar. */
              <AnimatePresence mode="wait" initial={false}>
                {paso === 'usuario' ? (
                  <motion.form
                    key="paso-usuario"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!username.trim()) return
                      setError('')
                      setPaso('clave')
                    }}
                    style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
                    initial={{ opacity: 0, x: -18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }}
                    transition={{ duration: 0.28, ease: EASE }}
                  >
                    <LoginField icon={User} type="text" placeholder="Usuario" value={username} onChange={setUsername} enterKeyHint="next" />
                    <ErrorLine lockoutUntil={lockoutUntil} lockoutSeconds={lockoutSeconds} error={error} />
                    <button type="submit" className="auth-cta" disabled={!username.trim()}>
                      Continuar <ArrowRight className="auth-cta-arrow" style={{ width: 16, height: 16 }} />
                    </button>
                  </motion.form>
                ) : (
                  <motion.form
                    key="paso-clave"
                    onSubmit={handleSubmit}
                    style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
                    initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 18 }}
                    transition={{ duration: 0.28, ease: EASE }}
                  >
                    <input className="auth-oculto" type="text" name="username" autoComplete="username" value={username} readOnly tabIndex={-1} aria-hidden="true" />
                    <div className="auth-quien">
                      <span className="auth-quien-av" aria-hidden="true">{inicial({ username })}</span>
                      <span className="auth-quien-nom">{username.trim()}</span>
                      <button
                        type="button"
                        className="auth-quien-cambiar"
                        onClick={() => { setPaso('usuario'); setPassword(''); setError('') }}
                      >
                        Cambiar
                      </button>
                    </div>
                    <LoginField icon={Lock} type="password" placeholder="Contraseña" value={password} onChange={setPassword} autoFocus enterKeyHint="go" />
                    <ErrorLine lockoutUntil={lockoutUntil} lockoutSeconds={lockoutSeconds} error={error} />
                    <button type="submit" className="auth-cta" disabled={isLocked}>
                      {busy
                        ? <><LoaderCircle style={{ width: 16, height: 16, animation: 'spin 1s linear infinite' }} /> Accediendo…</>
                        : <>Iniciar sesión <ArrowRight className="auth-cta-arrow" style={{ width: 16, height: 16 }} /></>}
                    </button>
                  </motion.form>
                )}
              </AnimatePresence>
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
 * Tarjeta de cuenta minimalista: al pasar el mouse el avatar sube apenas, se
 * dibuja un anillo fino separado por un aire blanco y las otras cuentas se
 * atenúan (CSS). El botón de olvidar va AL LADO del principal, no adentro (un
 * botón dentro de otro es HTML inválido y el clic se confundía).
 * reentrada: volviendo de la contraseña; vuelve: es la cuenta que regresa
 * volando (su tarjeta no se apaga, para no apagar al avatar en el viaje).
 */
function AccountTile({ children, className = '', label, onActivate, onRemove, reentrada = false, vuelve = false }) {
  const anim = reentrada
    ? (vuelve ? {} : { initial: { opacity: 0 }, animate: { opacity: 1, transition: { duration: 0.4, ease: EASE, delay: 0.22 } } })
    : { variants: cardItemVariants }
  return (
    <motion.div className={`acct-tile ${className}`} {...anim} whileTap={{ scale: 0.97 }}>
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

function LoginField({ icon: Icon, type, placeholder, value, onChange, autoFocus = false, enterKeyHint }) {
  const [focused, setFocused] = useState(false)
  return (
    <div style={{ position: 'relative' }}>
      <Icon style={{
        position: 'absolute', left: 15, top: '50%', transform: 'translateY(-50%)',
        width: 17, height: 17,
        color: focused ? T.brand : 'rgb(var(--alas-mist-rgb))',
        transition: 'color 150ms ease',
        pointerEvents: 'none',
      }} />
      <input
        type={type}
        required
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        className="auth-input"
        enterKeyHint={enterKeyHint}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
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
          boxShadow: focused ? '0 0 0 4px rgb(var(--alas-sky-rgb) / 0.12)' : 'none',
          transition: 'border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease',
        }}
      />
    </div>
  )
}
