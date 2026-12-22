/*
 * Escenario de las pantallas de acceso (Selecciona tu cuenta, Iniciar sesión,
 * Sesión cerrada): fondo azul profundo con la foto del predio en movimiento
 * lento, luces tipo aurora y una malla de puntos.
 *
 * Rendimiento: todo lo que se mueve anima solo transform/opacity (lo resuelve
 * la GPU, 60 fps). La tarjeta no usa backdrop-filter: con el fondo animado
 * debajo obligaría a re-desenfocar cada cuadro. Con "reducir movimiento" del
 * sistema el fondo queda quieto.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './AuthScene.css'

/** Pone las animaciones lentas del fondo en la fase del reloj de pared: así
 *  dos escenarios montados uno detrás del otro (la despedida del launcher y
 *  "Selecciona tu cuenta") muestran el mismo cuadro y el relevo no salta. */
function useFondoEnFase(ref) {
  useLayoutEffect(() => {
    const node = ref.current
    if (!node?.getAnimations) return
    const now = Date.now()
    for (const anim of node.getAnimations({ subtree: true })) {
      const effect = anim.effect
      const duration = Number(effect?.getComputedTiming?.().duration)
      if (!(duration > 0) || !Number.isFinite(duration)) continue
      const period = duration * (/alternate/.test(effect.getTiming().direction || '') ? 2 : 1)
      try { anim.currentTime = now % period } catch { /* sin sincronizar */ }
    }
  }, [ref])
}

export default function AuthScene({ children, className = '' }) {
  const bgRef = useRef(null)
  useFondoEnFase(bgRef)
  return (
    <div className={`auth-scene${className ? ` ${className}` : ''}`}>
      <div className="auth-scene-bg" aria-hidden="true" ref={bgRef}>
        <div className="auth-photo"><img src="/predio-alas.webp" alt="" decoding="async" /></div>
        <div className="auth-aurora auth-aurora-1" />
        <div className="auth-aurora auth-aurora-2" />
        <div className="auth-aurora auth-aurora-3" />
        <div className="auth-dots" />
        <div className="auth-vignette" />
      </div>
      <div className="auth-scene-content">{children}</div>
    </div>
  )
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** Saludo según la hora de la PC y fecha/hora en vivo (se refresca cada 20 s). */
export function useSaludo() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 20000)
    return () => clearInterval(id)
  }, [])
  const h = now.getHours()
  const saludo = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
  const hora = `${String(h).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const fecha = `${DIAS[now.getDay()]} ${now.getDate()} de ${MESES[now.getMonth()]}`
  return { saludo, hora, fecha }
}
