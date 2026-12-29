import { useEffect, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { ArrowUpRight, KeyRound, LayoutGrid, Moon, Settings2, SlidersHorizontal, Smartphone, SunDim, Volume2, VolumeX, X } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { DIM_LEVELS, closeSettings, setPref, usePrefs, useSettingsDialog } from '../lib/prefs'
import { abrirVistaMovil } from '../lib/vistaMovil'
import './SettingsModal.css'

// Ajustes (24 dic 2026), en cuadrícula. Arriba, la cuenta: Ordenar hub, Panel administrativo
// (solo admin) y Clave, como tarjetas. Abajo, las preferencias de este equipo: fichas que se
// prenden o apagan (toda la ficha se aprieta) y valen para el launcher y los módulos abiertos.
// Colores: variables --dlg-* (día por defecto; night.css las cambia de noche). Estilos en
// SettingsModal.css. Las animaciones mueven solo transform/opacity.
const EASE = [0.16, 1, 0.3, 1]
const SPRING = { type: 'spring', stiffness: 520, damping: 30, mass: 0.7 }

const dialogV = {
  hidden: { opacity: 0, y: 18, scale: 0.96 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.36, ease: EASE, staggerChildren: 0.06, delayChildren: 0.05 } },
  exit: { opacity: 0, y: 10, scale: 0.98, transition: { duration: 0.18, ease: EASE } },
}
const groupV = { hidden: {}, show: { transition: { staggerChildren: 0.045 } } }
const itemV = {
  hidden: { opacity: 0, y: 12, scale: 0.97 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.34, ease: EASE } },
}

// En un teléfono la Vista móvil no suma nada: ya se está viendo.
const esCelular = () => window.matchMedia?.('(max-width: 820px)').matches

export default function SettingsModal() {
  const dialog = useSettingsDialog()
  return <AnimatePresence>{dialog && <AjustesDialogo key="ajustes" actions={dialog} onClose={closeSettings} />}</AnimatePresence>
}

// Con actions.vistaPrevia se dibuja adentro del celular de VistaMovil.jsx.
export function AjustesDialogo({ actions, onClose }) {
  const reduce = useReducedMotion()
  const prefs = usePrefs()
  const { profile, openPasswordDialog } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const closeRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const prev = document.activeElement
    closeRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current() }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      // al cuadro siguiente y sin mover la página: enfocar en el mismo clic obligaba a recalcular
      // estilos mientras arranca la salida hacia el panel o el modal que se abre
      if (prev instanceof HTMLElement) requestAnimationFrame(() => { if (prev.isConnected) prev.focus({ preventScroll: true }) })
    }
  }, [])

  const toggleSound = () => {
    const next = !prefs.sound
    setPref('sound', next)
    // Al encenderlo se escucha cómo suena.
    if (next) window.AlasSound?.play?.('ok')
  }

  const anim = reduce ? {} : { variants: dialogV, initial: 'hidden', animate: 'show', exit: 'exit' }

  return (
    <motion.div
      role="presentation" className="aj-scrim"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.22 }}
    >
      <motion.div role="dialog" aria-modal="true" aria-labelledby="ajustes-title" className="aj-dialog" {...anim}>
        <motion.header className="aj-head" variants={reduce ? undefined : itemV}>
          <span className="aj-logo" aria-hidden><SlidersHorizontal /></span>
          <div className="aj-head-t">
            <h2 id="ajustes-title">Ajustes</h2>
            <p>Tu cuenta y las preferencias de este equipo.</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Cerrar" className="aj-close">
            <X />
          </button>
        </motion.header>

        <Section title="Cuenta" reduce={reduce}>
          <div className="aj-grid aj-grid--acc">
            {actions.onOrderHub && (
              <Action icon={LayoutGrid} title="Ordenar hub" hint="Cambiá el orden de los módulos en la rueda." reduce={reduce}
                onClick={() => { onClose(); actions.onOrderHub() }} />
            )}
            {isAdmin && (
              <Action as={Link} to="/admin" icon={Settings2} title="Panel administrativo" hint="Usuarios, módulos y permisos." reduce={reduce}
                onClick={(e) => { onClose(); actions.onAdmin?.(e) }} />
            )}
            <Action icon={KeyRound} title="Clave" hint="Cambiar mi contraseña." reduce={reduce}
              onClick={() => { onClose(); openPasswordDialog() }} />
            {isAdmin && !actions.vistaPrevia && !esCelular() && (
              <Action icon={Smartphone} title="Vista móvil" hint="Mirá cada pantalla como se ve en el celular." reduce={reduce}
                onClick={() => { onClose(); abrirVistaMovil() }} />
            )}
          </div>
        </Section>

        <Section title="Preferencias de este equipo" reduce={reduce}>
          <div className="aj-grid aj-grid--pref">
            <Tile icon={prefs.sound ? Volume2 : VolumeX} title="Sonido" hint="Un toque suave al apretar botones."
              checked={prefs.sound} onToggle={toggleSound} reduce={reduce} />
            <Tile icon={Moon} title="Modo noche" hint="Pantalla oscura para el turno tarde y noche."
              checked={prefs.night} onToggle={() => setPref('night', !prefs.night)} reduce={reduce} />
            <Tile icon={SunDim} title="Modo tenue" hint="Baja el brillo de todo el sistema para descansar la vista."
              checked={prefs.dim} onToggle={() => setPref('dim', !prefs.dim)} reduce={reduce}>
              <AnimatePresence initial={false}>
                {prefs.dim && (
                  <motion.div
                    key="dim-level" className="aj-dim-wrap"
                    initial={reduce ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={{ duration: reduce ? 0 : 0.26, ease: EASE }}
                  >
                    <DimLevels value={prefs.dimLevel} onChange={(v) => setPref('dimLevel', v)} reduce={reduce} />
                  </motion.div>
                )}
              </AnimatePresence>
            </Tile>
          </div>
        </Section>
      </motion.div>
    </motion.div>
  )
}

function Section({ title, children, reduce }) {
  return (
    <motion.section className="aj-sec" variants={reduce ? undefined : groupV}>
      <motion.h3 className="aj-sec-t" variants={reduce ? undefined : itemV}>{title}</motion.h3>
      {children}
    </motion.section>
  )
}

// Una acción de la cuenta: toda la tarjeta se aprieta.
function Action({ as: Tag = 'button', icon: Icon, title, hint, reduce, ...rest }) {
  return (
    <motion.div variants={reduce ? undefined : itemV} className="aj-cell">
      <Tag {...(Tag === 'button' ? { type: 'button' } : {})} {...rest} className="aj-card aj-action">
        <span className="aj-card-top">
          <span className="aj-chip" aria-hidden><Icon /></span>
          <ArrowUpRight className="aj-arrow" aria-hidden />
        </span>
        <span className="aj-card-title">{title}</span>
        <span className="aj-card-hint">{hint}</span>
      </Tag>
    </motion.div>
  )
}

// Una preferencia: la ficha entera prende o apaga; el interruptor es el control accesible.
function Tile({ icon: Icon, title, hint, checked, onToggle, reduce, children }) {
  const id = `ajuste-${title.toLowerCase().replace(/\s+/g, '-')}`
  return (
    <motion.div variants={reduce ? undefined : itemV} className="aj-cell">
      <div
        className="aj-card aj-tile" data-on={checked ? 'true' : 'false'} data-sound="off"
        onClick={(e) => { if (!e.target.closest('.aj-switch, .aj-dim')) onToggle() }}
      >
        <span className="aj-card-top">
          <span className="aj-chip" aria-hidden>
            <motion.span
              key={checked ? 'on' : 'off'} className="aj-chip-i"
              initial={reduce ? false : { scale: 0.55, rotate: -25, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={reduce ? { duration: 0 } : SPRING}
            ><Icon /></motion.span>
          </span>
          <button
            type="button" role="switch" aria-checked={checked} aria-labelledby={id} onClick={onToggle}
            data-sound="off" className="aj-switch"
          >
            <span className="aj-knob" aria-hidden />
          </button>
        </span>
        <span id={id} className="aj-card-title">{title}</span>
        <span className="aj-card-hint">{hint}</span>
        <span className="aj-state" aria-hidden>{checked ? 'Activado' : 'Apagado'}</span>
        {children}
      </div>
    </motion.div>
  )
}

const DIM_LABEL = { suave: 'Suave', media: 'Media', fuerte: 'Fuerte' }

// Intensidad del Modo tenue: tres opciones, una sola elegida; la marca se desliza entre ellas.
function DimLevels({ value, onChange, reduce }) {
  return (
    <div role="radiogroup" aria-label="Intensidad del modo tenue" className="aj-dim">
      {DIM_LEVELS.map((lvl) => {
        const on = value === lvl
        return (
          <button key={lvl} type="button" role="radio" aria-checked={on} onClick={() => onChange(lvl)} className="aj-dim-b">
            {on && (
              <motion.span layoutId="aj-dim-pill" className="aj-dim-pill" aria-hidden
                transition={reduce ? { duration: 0 } : SPRING} />
            )}
            <span className="aj-dim-l">{DIM_LABEL[lvl]}</span>
          </button>
        )
      })}
    </div>
  )
}
