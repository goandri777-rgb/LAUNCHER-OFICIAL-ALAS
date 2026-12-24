import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, Eye, EyeOff, KeyRound, LoaderCircle, LogOut, X } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'

// Cambio de contraseña del propio usuario.
// - Desde el menú: se puede cerrar.
// - Con clave provisoria (must_change_password): no se cierra; solo cambiarla o salir.
const EASE = [0.16, 1, 0.3, 1]
const MIN = 4
// Colores de variables --dlg-* (night.css las cambia en Modo noche); el valor de fábrica es el de día.
const T = {
  brand: 'var(--brand)', brandDark: '#08486A', accent: 'var(--dlg-accent, var(--brand))',
  bg: 'var(--dlg-bg, #fff)', field: 'var(--dlg-field, #fff)',
  border: 'var(--dlg-line, rgba(226,232,240,0.9))', borderFocus: 'rgb(var(--alas-blue-rgb) / 0.40)',
  text1: 'var(--dlg-text, rgb(var(--alas-ink-rgb)))', text2: 'var(--dlg-text-2, #334155)', text3: 'var(--dlg-text-3, rgb(var(--alas-slate-rgb)))',
  danger: 'var(--dlg-danger, #dc2626)', ok: 'var(--dlg-ok, #059669)',
}

export default function ChangePasswordModal() {
  const { profile, passwordDialogOpen, closePasswordDialog, changePassword, signOut } = useAuth()
  const forced = Boolean(profile?.must_change_password)
  const open = Boolean(profile) && (forced || passwordDialogOpen)
  return (
    <AnimatePresence>
      {open && (
        <Dialog
          key="pw"
          forced={forced}
          username={profile.username}
          onClose={closePasswordDialog}
          onSubmit={changePassword}
          onSignOut={signOut}
        />
      )}
    </AnimatePresence>
  )
}

function Dialog({ forced, username, onClose, onSubmit, onSignOut }) {
  const reduce = useReducedMotion()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const firstRef = useRef(null)

  useEffect(() => { firstRef.current?.focus() }, [])
  useEffect(() => {
    if (forced) return undefined
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [forced, busy, onClose])

  const rules = [
    { ok: next.length >= MIN, text: `Al menos ${MIN} caracteres` },
    { ok: next.length > 0 && next !== current, text: 'Distinta de la actual' },
    { ok: next.length > 0 && !next.toLowerCase().includes(String(username || '').toLowerCase()), text: 'Que no contenga tu usuario' },
    { ok: repeat.length > 0 && repeat === next, text: 'Las dos nuevas coinciden' },
  ]
  const valid = current.length > 0 && rules.every(r => r.ok)

  async function submit(e) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setError('')
    const { error: err } = await onSubmit(current, next)
    setBusy(false)
    if (err) { setError(err.message || 'No se pudo cambiar la contraseña'); return }
    setDone(true)
    setTimeout(onClose, 1200)
  }

  return (
    <motion.div
      role="presentation"
      onMouseDown={(e) => { if (!forced && !busy && e.target === e.currentTarget) onClose() }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.2 }}
      style={{
        position: 'fixed', inset: 0, zIndex: 9000, display: 'grid', placeItems: 'center', padding: 16,
        background: 'var(--dlg-scrim, rgb(var(--alas-ink-rgb) / 0.42))', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)',
      }}
    >
      <motion.form
        role="dialog" aria-modal="true" aria-labelledby="pw-title"
        onSubmit={submit}
        initial={reduce ? false : { opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
        transition={{ duration: reduce ? 0 : 0.32, ease: EASE }}
        style={{
          width: '100%', maxWidth: 400, boxSizing: 'border-box', position: 'relative',
          background: T.bg, borderRadius: 18, padding: '24px 22px 20px',
          boxShadow: 'var(--dlg-shadow, 0 24px 60px rgb(var(--alas-ink-rgb) / 0.22), 0 0 0 1px rgb(var(--alas-ink-rgb) / 0.04))',
          fontFamily: '"Inter", system-ui, sans-serif', color: T.text1,
        }}
      >
        {!forced && (
          <button type="button" onClick={onClose} disabled={busy} aria-label="Cerrar" style={iconBtn}>
            <X style={{ width: 16, height: 16 }} />
          </button>
        )}

        <div style={{
          width: 42, height: 42, borderRadius: 12, display: 'grid', placeItems: 'center', marginBottom: 12,
          background: `linear-gradient(135deg, ${T.brand}, ${T.brandDark})`, color: '#fff',
        }}>
          <KeyRound style={{ width: 19, height: 19 }} />
        </div>
        <h2 id="pw-title" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
          {forced ? 'Creá tu contraseña' : 'Cambiar mi contraseña'}
        </h2>
        <p style={{ margin: '6px 0 16px', fontSize: 13, lineHeight: 1.45, color: T.text3 }}>
          {forced
            ? 'Entraste con una clave provisoria. Elegí una contraseña propia para seguir; la provisoria deja de funcionar.'
            : 'Al cambiarla se cierran tus sesiones abiertas en otros equipos.'}
        </p>

        {done ? (
          <div role="status" style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderRadius: 11,
            background: 'rgba(5,150,105,0.08)', color: T.ok, fontSize: 13.5, fontWeight: 600,
          }}>
            <Check style={{ width: 16, height: 16 }} /> Contraseña actualizada
          </div>
        ) : (
          <>
            <div style={{ display: 'grid', gap: 10 }}>
              <Field label={forced ? 'Clave provisoria' : 'Contraseña actual'} value={current} onChange={setCurrent}
                show={show} inputRef={firstRef} autoComplete="current-password" />
              <Field label="Contraseña nueva" value={next} onChange={setNext} show={show} autoComplete="new-password" />
              <Field label="Repetí la contraseña nueva" value={repeat} onChange={setRepeat} show={show} autoComplete="new-password" />
            </div>

            <button type="button" onClick={() => setShow(s => !s)} style={{
              marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 6, padding: 0, border: 0,
              background: 'none', color: T.accent, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
            }}>
              {show ? <EyeOff style={{ width: 14, height: 14 }} /> : <Eye style={{ width: 14, height: 14 }} />}
              {show ? 'Ocultar' : 'Mostrar'} contraseñas
            </button>

            <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'grid', gap: 4 }}>
              {rules.map(r => (
                <li key={r.text} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: r.ok ? T.ok : T.text3 }}>
                  <span aria-hidden style={{
                    width: 14, height: 14, borderRadius: 7, display: 'grid', placeItems: 'center',
                    background: r.ok ? 'rgba(5,150,105,0.12)' : 'rgb(var(--alas-slate-rgb) / 0.12)',
                  }}>
                    {r.ok ? <Check style={{ width: 10, height: 10 }} /> : <i style={{ width: 4, height: 4, borderRadius: 2, background: 'currentColor' }} />}
                  </span>
                  {r.text}
                </li>
              ))}
            </ul>

            {error && (
              <p role="alert" style={{ margin: '12px 0 0', fontSize: 12.5, color: T.danger, fontWeight: 500 }}>{error}</p>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
              {forced ? (
                <button type="button" onClick={onSignOut} disabled={busy} style={secondaryBtn}>
                  <LogOut style={{ width: 14, height: 14 }} /> Salir
                </button>
              ) : (
                <button type="button" onClick={onClose} disabled={busy} style={secondaryBtn}>Cancelar</button>
              )}
              <button type="submit" disabled={!valid || busy} style={{
                ...primaryBtn,
                opacity: !valid || busy ? 0.55 : 1,
                cursor: !valid || busy ? 'not-allowed' : 'pointer',
              }}>
                {busy
                  ? <><LoaderCircle style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} /> Guardando…</>
                  : 'Guardar contraseña'}
              </button>
            </div>
          </>
        )}
      </motion.form>
    </motion.div>
  )
}

function Field({ label, value, onChange, show, inputRef, autoComplete }) {
  const [focused, setFocused] = useState(false)
  return (
    <label style={{ display: 'grid', gap: 5 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: T.text2 }}>{label}</span>
      <input
        ref={inputRef}
        type={show ? 'text' : 'password'}
        value={value}
        maxLength={128}
        autoComplete={autoComplete}
        onChange={e => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          width: '100%', boxSizing: 'border-box', borderRadius: 11, padding: '10px 12px',
          border: `1px solid ${focused ? T.borderFocus : T.border}`, background: T.field,
          fontSize: 13.5, color: T.text1, outline: 'none', fontFamily: 'inherit',
          boxShadow: focused ? '0 0 0 3px rgb(var(--alas-blue-rgb) / 0.08)' : 'none',
          transition: 'border-color 150ms ease, box-shadow 150ms ease',
        }}
      />
    </label>
  )
}

const iconBtn = {
  position: 'absolute', top: 14, right: 14, width: 30, height: 30, borderRadius: 9, border: 0,
  display: 'grid', placeItems: 'center', background: 'var(--dlg-chip, rgb(var(--alas-slate-rgb) / 0.08))', color: T.text3, cursor: 'pointer',
}
const secondaryBtn = {
  flex: '0 0 auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  padding: '11px 16px', borderRadius: 11, border: `1px solid ${T.border}`, background: T.field,
  color: T.text2, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: '"Inter", system-ui, sans-serif',
}
const primaryBtn = {
  flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  padding: '11px 16px', borderRadius: 11, border: 0, color: '#fff', fontSize: 13, fontWeight: 600,
  background: `linear-gradient(135deg, ${T.brand}, ${T.brandDark})`, fontFamily: '"Inter", system-ui, sans-serif',
}
