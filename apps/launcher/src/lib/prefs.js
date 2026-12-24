// Ajustes del usuario en este equipo (24 dic 2026). Se guardan en localStorage del launcher
// y el launcher se los avisa a cada módulo abierto con postMessage ('alas-launcher:prefs').
// - sound: el "tic" al apretar (alas-sound.js). Arranca encendido.
import { useSyncExternalStore } from 'react'

const KEYS = { sound: 'alas.sound' }
const listeners = new Set()
// null = cerrada; si no, las acciones que ofrece quien la abrió ({ onOrderHub, onAdmin }).
let dialog = null

function read() {
  let sound = true
  try { sound = localStorage.getItem(KEYS.sound) !== 'off' } catch { /* sin storage: encendido */ }
  return { sound }
}
let current = read()

function emit() { listeners.forEach((fn) => fn()) }

export function getPrefs() { return current }

export function setPref(name, value) {
  if (!(name in KEYS)) return
  const next = { ...current, [name]: Boolean(value) }
  try { localStorage.setItem(KEYS[name], value ? 'on' : 'off') } catch { /* igual se aplica en esta sesión */ }
  current = next
  if (name === 'sound') window.AlasSound?.setEnabled?.(next.sound)
  emit()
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
    if (e.key !== KEYS.sound) return
    current = read()
    window.AlasSound?.setEnabled?.(current.sound)
    emit()
  })
}
