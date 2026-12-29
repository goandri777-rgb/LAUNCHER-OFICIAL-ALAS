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

/** Celular: sigue la parte visible de la pantalla. Cuando sale el teclado,
 *  --vvh es la altura que queda libre y --vvtop cuánto corrió el iPhone la
 *  página; así la hoja de acceso queda entera arriba del teclado. Devuelve si
 *  el teclado está abierto (la parte visible se achicó bastante). */
function useParteVisible(activo) {
  const [teclado, setTeclado] = useState(false)
  useEffect(() => {
    const vv = window.visualViewport
    if (!activo || !vv) return undefined
    const root = document.documentElement
    let alto = Math.max(vv.height, window.innerHeight)
    let raf = 0
    const medir = () => {
      raf = 0
      alto = Math.max(alto, window.innerHeight)
      root.style.setProperty('--vvh', `${Math.round(vv.height)}px`)
      root.style.setProperty('--vvtop', `${Math.round(vv.offsetTop)}px`)
      setTeclado(vv.height < alto * 0.78)
    }
    const pedir = () => { if (!raf) raf = requestAnimationFrame(medir) }
    medir()
    vv.addEventListener('resize', pedir)
    vv.addEventListener('scroll', pedir)
    return () => {
      cancelAnimationFrame(raf)
      vv.removeEventListener('resize', pedir)
      vv.removeEventListener('scroll', pedir)
      root.style.removeProperty('--vvh')
      root.style.removeProperty('--vvtop')
    }
  }, [activo])
  return teclado
}

export default function AuthScene({ children, className = '', seguirTeclado = true }) {
  const bgRef = useRef(null)
  useFondoEnFase(bgRef)
  const movil = /(^|\s)is-movil(\s|$)/.test(className)
  const teclado = useParteVisible(movil && seguirTeclado)
  return (
    <div className={`auth-scene${className ? ` ${className}` : ''}${movil && teclado ? ' is-teclado' : ''}`}>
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
