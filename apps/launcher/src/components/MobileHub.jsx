import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { LogOut, Settings2, KeyRound } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import ModuleGrid from './ModuleGrid'

const EASE = [0.22, 1, 0.36, 1]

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
          <ModuleGrid modules={modules} onOpen={onOpen} />
        )}
      </div>
    </div>
  )
}
