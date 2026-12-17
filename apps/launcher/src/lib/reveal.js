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
