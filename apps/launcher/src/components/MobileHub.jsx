import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { LogOut, Settings2, Lock, HardHat, KeyRound } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { getModuleIcon } from '../data/icons'

const EASE = [0.22, 1, 0.36, 1]

function stateOf(m) {
  if (m.is_blocked) return 'blocked'
  if (m.is_active === false) return 'inactive'
  return 'active'
}

/**
 * Vista móvil del launcher: saludo + acciones arriba y grilla de módulos con
 * el mismo lenguaje que la rueda de escritorio (azul profundo para los que se
 * pueden abrir, vidrio claro para los no disponibles). Reemplaza al
 * CircularLauncher, que en pantallas chicas queda incómodo.
 */
export default function MobileHub({ profile, modules, onOpen, onSignOut, canAdmin, roleLabel, onAdminNav, saludo }) {
  const { openPasswordDialog } = useAuth()
  const reduceMotion = useReducedMotion()
  const nombre = (profile?.full_name || profile?.username || 'Usuario').trim().split(/[\s-]+/)[0]
  const enter = (delay = 0) => (reduceMotion
    ? { initial: false }
    : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, ease: EASE, delay } })

  return (
    <div className="mobile-hub">
      <motion.header className="mobile-hub-header" {...enter(0)}>
        <div className="mobile-hub-hello">
          <h1>{saludo ? <>{saludo}, </> : null}<b>{nombre}</b></h1>
          <small><i aria-hidden="true" />{roleLabel || '—'}</small>
        </div>
        <div className="mobile-hub-actions">
          {canAdmin && (
            <Link to="/admin" onClick={onAdminNav} aria-label="Admin" className="mobile-hub-action">
              <Settings2 aria-hidden="true" />
            </Link>
          )}
          <button type="button" onClick={openPasswordDialog} aria-label="Cambiar mi contraseña" className="mobile-hub-action">
            <KeyRound aria-hidden="true" />
          </button>
          <button type="button" onClick={onSignOut} aria-label="Cerrar sesión" className="mobile-hub-action is-danger">
            <LogOut aria-hidden="true" />
          </button>
        </div>
      </motion.header>

      <motion.div className="mobile-hub-brand" {...enter(0.06)}>
        <img src="/alas_logo.png" alt="ALAS" />
        <span>Gestión de logística</span>
      </motion.div>

      <div className="mobile-hub-scroll">
        {modules.length === 0 ? (
          <div className="mobile-hub-empty">
            <p>Sin módulos asignados.</p>
            <p>Pedí acceso al administrador.</p>
          </div>
        ) : (
          <motion.div
            className="mobile-hub-grid"
            initial={reduceMotion ? false : 'hidden'}
            animate="visible"
            variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.05, delayChildren: 0.1 } } }}
          >
            {modules.map((m) => {
              const st = stateOf(m)
              const Icon = st === 'inactive' ? HardHat : getModuleIcon(m.key)
              const disabled = st !== 'active'
              return (
                <motion.button
                  key={m.key}
                  type="button"
                  className={`mobile-hub-card is-${st}`}
                  variants={{ hidden: { opacity: 0, y: 14, scale: 0.97 }, visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.45, ease: EASE } } }}
                  whileTap={disabled ? undefined : { scale: 0.97 }}
                  onClick={() => { if (!disabled) onOpen(m.key) }}
                  disabled={disabled}
                  aria-label={disabled ? `${m.name}: ${st === 'blocked' ? 'sin permiso' : 'en desarrollo'}` : `Abrir ${m.name}`}
                >
                  <span className="mobile-hub-card-icon">
                    <Icon aria-hidden="true" />
                    {st === 'blocked' && <span className="mobile-hub-card-lock"><Lock aria-hidden="true" /></span>}
                  </span>
                  <span className="mobile-hub-card-name">{m.name}</span>
                  {st === 'active'
                    ? <span className="mobile-hub-card-dash" aria-hidden="true" />
                    : <span className="mobile-hub-card-chip">{st === 'blocked' ? 'Sin permiso' : 'En desarrollo'}</span>}
                </motion.button>
              )
            })}
          </motion.div>
        )}
      </div>
    </div>
  )
}
