import { useEffect, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { ChevronRight, KeyRound, LayoutGrid, Moon, Settings2, SlidersHorizontal, SunDim, Volume2, VolumeX, X } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { DIM_LEVELS, closeSettings, setPref, usePrefs, useSettingsDialog } from '../lib/prefs'

// Ajustes (24 dic 2026). Arriba, la cuenta: Ordenar hub, Panel administrativo (solo admin)
// y Clave. Abajo, las preferencias de este equipo: casillas que se activan o desactivan y
// valen para el launcher y para todos los módulos abiertos.
// Los colores salen de variables --dlg-* (modo día por defecto; night.css las cambia de noche).
const EASE = [0.16, 1, 0.3, 1]
const T = {
  brand: 'var(--brand)', brandDark: '#08486A',
  accent: 'var(--dlg-accent, var(--brand))',
  bg: 'var(--dlg-bg, #fff)',
  text1: 'var(--dlg-text, rgb(var(--alas-ink-rgb)))', text3: 'var(--dlg-text-3, rgb(var(--alas-slate-rgb)))',
  chip: 'var(--dlg-chip, rgb(var(--alas-blue-rgb) / 0.10))',
  shadow: 'var(--dlg-shadow, 0 24px 60px rgb(var(--alas-ink-rgb) / 0.22), 0 0 0 1px rgb(var(--alas-ink-rgb) / 0.04))',
  scrim: 'var(--dlg-scrim, rgb(var(--alas-ink-rgb) / 0.42))',
}

export default function SettingsModal() {
  const dialog = useSettingsDialog()
  return <AnimatePresence>{dialog && <Dialog key="ajustes" actions={dialog} />}</AnimatePresence>
}

function Dialog({ actions }) {
  const reduce = useReducedMotion()
  const prefs = usePrefs()
  const { profile, openPasswordDialog } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const closeRef = useRef(null)

  useEffect(() => {
    const prev = document.activeElement
    closeRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') closeSettings() }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (prev instanceof HTMLElement) prev.focus()
    }
  }, [])

  const toggleNight = () => setPref('night', !prefs.night)

  const toggleSound = () => {
    const next = !prefs.sound
    setPref('sound', next)
    // Al encenderlo se escucha cómo suena.
    if (next) window.AlasSound?.play?.('ok')
  }

  return (
    <motion.div
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) closeSettings() }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.2 }}
      style={{
        position: 'fixed', inset: 0, zIndex: 9000, display: 'grid', placeItems: 'center', padding: 16,
        background: T.scrim, backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)',
      }}
    >
      <motion.div
        role="dialog" aria-modal="true" aria-labelledby="ajustes-title"
        initial={reduce ? false : { opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
        transition={{ duration: reduce ? 0 : 0.32, ease: EASE }}
        style={{
          width: '100%', maxWidth: 400, boxSizing: 'border-box', position: 'relative',
          background: T.bg, borderRadius: 18, padding: '24px 22px 18px',
          boxShadow: T.shadow,
          fontFamily: '"Inter", system-ui, sans-serif', color: T.text1,
        }}
      >
        <button ref={closeRef} type="button" onClick={closeSettings} aria-label="Cerrar" style={iconBtn}>
          <X style={{ width: 16, height: 16 }} />
        </button>

        <div style={{
          width: 42, height: 42, borderRadius: 12, display: 'grid', placeItems: 'center', marginBottom: 12,
          background: `linear-gradient(135deg, ${T.brand}, ${T.brandDark})`, color: '#fff',
        }}>
          <SlidersHorizontal style={{ width: 19, height: 19 }} />
        </div>
        <h2 id="ajustes-title" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Ajustes</h2>

        <Section title="Cuenta">
          {actions.onOrderHub && (
            <Action icon={LayoutGrid} title="Ordenar hub" hint="Cambiá el orden de los módulos en la rueda."
              onClick={() => { closeSettings(); actions.onOrderHub() }} />
          )}
          {isAdmin && (
            <Action as={Link} to="/admin" icon={Settings2} title="Panel administrativo" hint="Usuarios, módulos y permisos."
              onClick={(e) => { closeSettings(); actions.onAdmin?.(e) }} />
          )}
          <Action icon={KeyRound} title="Clave" hint="Cambiar mi contraseña."
            onClick={() => { closeSettings(); openPasswordDialog() }} />
        </Section>

        <Section title="Preferencias de este equipo">
          <Row
            icon={prefs.sound ? Volume2 : VolumeX}
            title="Sonido"
            hint="Un toque suave al apretar botones."
            checked={prefs.sound}
            onToggle={toggleSound}
          />
          <Row
            icon={Moon}
            title="Modo noche"
            hint="Pantalla oscura para el turno tarde y noche."
            checked={prefs.night}
            onToggle={toggleNight}
          />
          <Row
            icon={SunDim}
            title="Modo tenue"
            hint="Baja el brillo de todo el sistema para descansar la vista."
            checked={prefs.dim}
            onToggle={() => setPref('dim', !prefs.dim)}
          />
          <AnimatePresence initial={false}>
            {prefs.dim && (
              <motion.div
                key="dim-level"
                initial={reduce ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={{ duration: reduce ? 0 : 0.24, ease: EASE }}
                style={{ overflow: 'hidden' }}
              >
                <DimLevels value={prefs.dimLevel} onChange={(v) => setPref('dimLevel', v)} />
              </motion.div>
            )}
          </AnimatePresence>
        </Section>
      </motion.div>
    </motion.div>
  )
}

function Section({ title, children }) {
  return (
    <section style={{ marginTop: 16 }}>
      <h3 style={{
        margin: '0 0 2px', fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: T.text3,
      }}>{title}</h3>
      <div>{children}</div>
    </section>
  )
}

function Badge({ icon: Icon, on = true }) {
  return (
    <span aria-hidden style={{
      width: 34, height: 34, flex: '0 0 auto', borderRadius: 10, display: 'grid', placeItems: 'center',
      background: on ? T.chip : 'rgb(var(--alas-slate-rgb) / 0.10)',
      color: on ? T.accent : T.text3, transition: 'background-color 180ms ease, color 180ms ease',
    }}>
      <Icon style={{ width: 17, height: 17 }} />
    </span>
  )
}

// Una acción de la cuenta: toda la fila se aprieta.
function Action({ as: Tag = 'button', icon, title, hint, ...rest }) {
  return (
    <Tag
      {...(Tag === 'button' ? { type: 'button' } : {})}
      {...rest}
      className="ajustes-action"
      style={{
        display: 'flex', alignItems: 'center', gap: 12, width: '100%', boxSizing: 'border-box',
        padding: '10px 8px', margin: '0 -8px', borderRadius: 12, border: 0, background: 'transparent',
        color: T.text1, textAlign: 'left', textDecoration: 'none', fontFamily: 'inherit',
        cursor: 'var(--alas-cursor-hand, pointer)',
      }}
    >
      <Badge icon={icon} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 650 }}>{title}</span>
        <span style={{ display: 'block', fontSize: 12.5, color: T.text3, marginTop: 2 }}>{hint}</span>
      </span>
      <ChevronRight aria-hidden style={{ width: 16, height: 16, color: T.text3 }} />
    </Tag>
  )
}

const DIM_LABEL = { suave: 'Suave', media: 'Media', fuerte: 'Fuerte' }

// Intensidad del Modo tenue: tres opciones, una sola elegida.
function DimLevels({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Intensidad del modo tenue" style={{
      display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, margin: '0 0 8px 46px', padding: 3,
      borderRadius: 11, background: 'var(--dlg-field, rgb(var(--alas-slate-rgb) / 0.08))',
    }}>
      {DIM_LEVELS.map((lvl) => {
        const on = value === lvl
        return (
          <button
            key={lvl} type="button" role="radio" aria-checked={on} onClick={() => onChange(lvl)}
            style={{
              height: 30, border: 0, borderRadius: 8, fontFamily: 'inherit', fontSize: 12.5, fontWeight: on ? 700 : 600,
              color: on ? '#fff' : T.text3, background: on ? T.brand : 'transparent',
              boxShadow: on ? '0 2px 8px rgb(var(--alas-blue-rgb) / 0.30)' : 'none',
              cursor: 'var(--alas-cursor-hand, pointer)', transition: 'background-color 180ms ease, color 180ms ease',
            }}
          >{DIM_LABEL[lvl]}</button>
        )
      })}
    </div>
  )
}

function Row({ icon, title, hint, checked, onToggle }) {
  const id = `ajuste-${title.toLowerCase().replace(/\s+/g, '-')}`
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0' }}>
      <Badge icon={icon} on={checked} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div id={id} style={{ fontSize: 14, fontWeight: 650 }}>{title}</div>
        <div style={{ fontSize: 12.5, color: T.text3, marginTop: 2 }}>{hint}</div>
      </div>
      <button
        type="button" role="switch" aria-checked={checked} aria-labelledby={id} onClick={onToggle}
        data-sound="off"
        style={{
          position: 'relative', width: 44, height: 26, flex: '0 0 auto', borderRadius: 13, border: 0, padding: 0,
          background: checked ? T.brand : 'rgb(var(--alas-slate-rgb) / 0.30)',
          cursor: 'var(--alas-cursor-hand, pointer)', transition: 'background-color 200ms ease',
        }}
      >
        <span aria-hidden style={{
          position: 'absolute', top: 3, left: 3, width: 20, height: 20, borderRadius: 10, background: '#fff',
          boxShadow: '0 1px 3px rgb(var(--alas-ink-rgb) / 0.25)',
          transform: checked ? 'translateX(18px)' : 'translateX(0)',
          transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }} />
      </button>
    </div>
  )
}

const iconBtn = {
  position: 'absolute', top: 14, right: 14, width: 30, height: 30, borderRadius: 9, border: 0,
  display: 'grid', placeItems: 'center', background: 'var(--dlg-field, rgb(var(--alas-slate-rgb) / 0.08))', color: T.text3, cursor: 'pointer',
}
