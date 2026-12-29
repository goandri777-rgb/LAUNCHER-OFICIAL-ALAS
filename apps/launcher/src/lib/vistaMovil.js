// Vista móvil del administrador (VistaMovil.jsx): abierta o cerrada. Se abre desde Ajustes.
import { useSyncExternalStore } from 'react'

let abierta = false
const oyentes = new Set()
const poner = (v) => { if (abierta !== v) { abierta = v; oyentes.forEach((fn) => fn()) } }

export const abrirVistaMovil = () => poner(true)
export const cerrarVistaMovil = () => poner(false)

const suscribir = (fn) => { oyentes.add(fn); return () => oyentes.delete(fn) }
const leer = () => abierta
export function useVistaMovil() { return useSyncExternalStore(suscribir, leer, leer) }
