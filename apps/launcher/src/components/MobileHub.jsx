import { motion, useReducedMotion } from 'framer-motion'
import { LogOut, SlidersHorizontal } from 'lucide-react'
import ModuleCarousel from './ModuleCarousel'
import { WaveBottom } from './LauncherWaves'
import { openSettings } from '../lib/prefs'

const EASE = [0.22, 1, 0.36, 1]

/**
 * Vista móvil del launcher: logo y acciones arriba, el saludo y los módulos en
 * tarjetas que se deslizan con el dedo (ModuleCarousel). Reemplaza al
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
      {/* Aérea del predio, como en la portada de la PC. Decorativa. */}
      <div className="mobile-hub-fondo" aria-hidden="true"><i /><WaveBottom idSuffix="-movil" /></div>
      <motion.header className="mobile-hub-header" {...enter(0)}>
        <span className="mobile-hub-logo"><img src="/logo-icon-256.png" alt="ALAS" /></span>
        <h1 className="mobile-hub-hello">{saludo ? <>{saludo}, </> : null}<b>{nombre}</b></h1>
        <div className="mobile-hub-actions">
          {/* Panel administrativo y Clave viven adentro de Ajustes. */}
          <button type="button" onClick={onSettings || (() => openSettings({ onAdmin: onAdminNav }))} aria-label="Ajustes" className="mobile-hub-action">
            <SlidersHorizontal aria-hidden="true" />
          </button>
          <button type="button" onClick={onSignOut} aria-label="Cerrar sesión" className="mobile-hub-action">
            <LogOut aria-hidden="true" />
          </button>
        </div>
      </motion.header>

      <motion.div className="mobile-hub-scroll" {...enter(0.08)}>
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
