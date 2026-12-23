import { useEffect, useState } from 'react'
import { useAuth } from './AuthContext'

// Pausa entre "datos listos" y "el loader empieza a salir": deja que React
// monte el hub antes de revelarlo.
export const REVEAL_DELAY_MS = 500

// Curvas suaves compartidas por toda la portada. Ease-out cúbico: arranca sin
// tirón y frena largo, sin rebote.
export const SOFT_EASE = [0.33, 1, 0.68, 1]
export const SOFT_GSAP = 'power2.out'

// Momento único de revelado: el loader empieza a desvanecerse y la portada
// arranca su coreografía al mismo tiempo. Antes cada pieza animaba al montarse,
// detrás del loader, y al levantarlo aparecía todo de golpe.
export function useRevealReady() {
  const { appBooting, transitioning } = useAuth()
  const loading = appBooting || transitioning
  const [ready, setReady] = useState(() => !loading)

  useEffect(() => {
    if (loading) {
      setReady(false)
      return undefined
    }
    const timer = setTimeout(() => setReady(true), REVEAL_DELAY_MS)
    return () => clearTimeout(timer)
  }, [loading])

  return ready
}

// ── Traspaso: el disco del loader se convierte en el centro de la rueda ────
// Mientras el loader está en pantalla, la rueda deja su centro oculto; el loader
// lleva su disco hasta ese lugar y avisa al llegar: la rueda muestra el suyo en
// el mismo cuadro y el del loader se desvanece encima. Sin rueda (móvil, grilla,
// login) el loader sale con un fundido y avisa igual.
const traspaso = {
  enPantalla: typeof document !== 'undefined' && !!document.getElementById('alas-boot'),
  llego: false,
  avisos: new Set(),
}

export function marcarLoader(enPantalla) {
  traspaso.enPantalla = enPantalla
  if (enPantalla) traspaso.llego = false
}

/** ¿Hay un loader que todavía va a traer su disco al centro de la rueda? */
export const esperaTraspaso = () => traspaso.enPantalla && !traspaso.llego

export function avisarLlegada() {
  traspaso.llego = true
  traspaso.avisos.forEach((fn) => fn())
  traspaso.avisos.clear()
}

/** Corre fn cuando el disco llega (o ya, si no hay traspaso). Devuelve cómo cancelarlo. */
export function alLlegar(fn) {
  if (!esperaTraspaso()) { fn(); return () => {} }
  traspaso.avisos.add(fn)
  return () => traspaso.avisos.delete(fn)
}
