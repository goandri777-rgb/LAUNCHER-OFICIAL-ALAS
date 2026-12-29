import { motion, useReducedMotion } from 'framer-motion'
import { LogOut, SlidersHorizontal } from 'lucide-react'
import ModuleCarousel from './ModuleCarousel'
import { openSettings } from '../lib/prefs'

const EASE = [0.22, 1, 0.36, 1]

/**
 * Vista móvil del launcher: saludo + acciones arriba y los módulos en un
 * carrusel 3D como el de Transportistas (Calculadora de flete). Reemplaza al
 * CircularLauncher, que en pantallas chicas queda incómodo.
 */
export default function MobileHub({ profile, modules, onOpen, onSignOut, roleLabel, onAdminNav, onSettings, saludo }) {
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
          {/* Panel administrativo y Clave viven adentro de Ajustes. */}
          <button type="button" onClick={onSettings || (() => openSettings({ onAdmin: onAdminNav }))} aria-label="Ajustes" className="mobile-hub-action">
            <SlidersHorizontal aria-hidden="true" />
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

      <motion.div className="mobile-hub-scroll" {...enter(0.12)}>
        {modules.length === 0 ? (
          <div className="mobile-hub-empty">
            <p>Sin módulos asignados.</p>
            <p>Pedí acceso al administrador.</p>
          </div>
        ) : (
          <ModuleCarousel modules={modules} onOpen={onOpen} />
        )}
      </motion.div>
    </div>
  )
}
