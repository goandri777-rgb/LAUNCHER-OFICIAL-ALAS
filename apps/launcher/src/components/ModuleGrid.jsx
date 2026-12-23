import { motion, useReducedMotion } from 'framer-motion'
import { Lock, HardHat } from 'lucide-react'
import { getModuleIcon } from '../data/icons'

const EASE = [0.22, 1, 0.36, 1]

function stateOf(m) {
  if (m.is_blocked) return 'blocked'
  if (m.is_active === false) return 'inactive'
  return 'active'
}

/**
 * Grilla de tarjetas de módulos, con el mismo lenguaje que la rueda (azul
 * profundo para los que se pueden abrir, vidrio claro para los no disponibles).
 * La usan el celular y las ventanas de escritorio donde la rueda quedaría chica.
 */
export default function ModuleGrid({ modules, onOpen, className = '' }) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.div
      className={`mobile-hub-grid${className ? ` ${className}` : ''}`}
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
  )
}
