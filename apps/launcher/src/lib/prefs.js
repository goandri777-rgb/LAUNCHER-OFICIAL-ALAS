// Ajustes del usuario en este equipo (24 dic 2026). Se guardan en localStorage del launcher
// y el launcher se los avisa a cada módulo abierto con postMessage ('alas-launcher:prefs').
// - sound: el "tic" al apretar (alas-sound.js). Arranca encendido.
// - night: Modo noche (night.css, html[data-theme="night"]). Arranca apagado.
// - dim / dimLevel: Modo tenue (DimLayer en App.jsx): baja el brillo de todo, módulos incluidos.
import { useSyncExternalStore } from 'react'

const KEYS = { sound: 'alas.sound', night: 'alas.night', dim: 'alas.dim', dimLevel: 'alas.dim.level' }
const DEFAULTS = { sound: true, night: false, dim: false, dimLevel: 'media' }
export const DIM_LEVELS = ['suave', 'media', 'fuerte']
const listeners = new Set()
// null = cerrada; si no, las acciones que ofrece quien la abrió ({ onOrderHub, onAdmin }).
let dialog = null

function read() {
  const out = { ...DEFAULTS }
  try {
    for (const k of Object.keys(KEYS)) {
      const v = localStorage.getItem(KEYS[k])
      if (k === 'dimLevel') { if (DIM_LEVELS.includes(v)) out[k] = v; continue }
      if (v === 'on') out[k] = true
      else if (v === 'off') out[k] = false
    }
  } catch { /* sin storage: valores de fábrica */ }
  return out
}
let current = read()

function emit() { listeners.forEach((fn) => fn()) }

// El Panel administrativo y el ingreso todavía no tienen versión de noche: ahí se ven de día
// aunque la casilla esté marcada (ThemeScope en App.jsx avisa en cada cambio de página).
const DAY_ONLY = /^\/(admin|login)(\/|$)/
let dayOnly = typeof location !== 'undefined' && DAY_ONLY.test(location.pathname)
export function themeForPath(pathname) {
  const v = DAY_ONLY.test(pathname || '')
  if (v === dayOnly) return
  dayOnly = v
  applyTheme(current.night)
}

// Pinta el tema en <html>. Se llama al arrancar (antes de dibujar, sin destello) y al cambiar.
function applyTheme(wanted) {
  if (typeof document === 'undefined') return
  const night = wanted && !dayOnly
  const html = document.documentElement
  if (night) html.dataset.theme = 'night'
  else delete html.dataset.theme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', night ? '#081626' : '#0B5F8D')
}
applyTheme(current.night)

export function getPrefs() { return current }

export function setPref(name, value) {
  if (!(name in KEYS)) return
  if (name === 'dimLevel' && !DIM_LEVELS.includes(value)) return
  const v = name === 'dimLevel' ? value : Boolean(value)
  const next = { ...current, [name]: v }
  if (next[name] === current[name]) return
  try { localStorage.setItem(KEYS[name], name === 'dimLevel' ? v : (v ? 'on' : 'off')) } catch { /* igual se aplica en esta sesión */ }
  const commit = () => {
    current = next
    if (name === 'sound') window.AlasSound?.setEnabled?.(next.sound)
    if (name === 'night') applyTheme(next.night)
    emit()
  }
  // Día ↔ noche con un fundido corto de toda la pantalla (night.css), si el navegador lo tiene.
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (name === 'night' && !dayOnly && document.startViewTransition && !reduce) {
    document.startViewTransition(commit)
  } else commit()
}

function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) }

export function usePrefs() { return useSyncExternalStore(subscribe, getPrefs, getPrefs) }

// La ventana de Ajustes se abre desde el panel lateral o el inicio en celular. Adentro están
// también Ordenar hub, Panel administrativo y Clave (pedido del usuario, 24 dic 2026).
export function openSettings(actions = {}) { dialog = { ...actions }; emit() }
export function closeSettings() { dialog = null; emit() }
const getDialog = () => dialog
export function useSettingsDialog() { return useSyncExternalStore(subscribe, getDialog, getDialog) }

// Otra pestaña del navegador cambió un ajuste: se toma acá también.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!Object.values(KEYS).includes(e.key)) return
    current = read()
    window.AlasSound?.setEnabled?.(current.sound)
    applyTheme(current.night)
    emit()
  })
}
