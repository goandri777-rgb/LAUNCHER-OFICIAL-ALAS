import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import gsap from 'gsap'
import { ArrowRight, HardHat, Lock } from 'lucide-react'
import { getModuleIcon } from '../data/icons'

/**
 * Módulos en el celular: una fila de tarjetas que se desliza con el dedo.
 *
 * - El deslizamiento es el del propio teléfono (scroll con encastre): sigue al dedo
 *   1:1, tiene impulso y no depende de JavaScript, así que no se traba.
 * - Tocar la del frente abre el módulo; tocar una de costado la trae al frente.
 * - El tamaño y la luz de cada tarjeta salen de su posición, por CSS
 *   (animation-timeline). Donde no existe, quedan todas iguales y funciona igual.
 * - Con mouse (Vista móvil del administrador) se arrastra.
 */
const ESTADO = {
  blocked:  { chip: 'Sin permiso',   ayuda: 'Pedí acceso al administrador' },
  inactive: { chip: 'En desarrollo', ayuda: 'Todavía no está habilitado' },
}

function stateOf(m) {
  if (m.is_blocked) return 'blocked'
  if (m.is_active === false) return 'inactive'
  return 'active'
}

const IDX_KEY = 'alas.hub.carrusel'
const TAP_PX = 8          // menos que esto es un clic, no un arrastre
const MAX_PUNTOS = 10     // con más módulos los puntos no entran: va el número

function leerIndice(n) {
  try {
    const v = Number(sessionStorage.getItem(IDX_KEY))
    return Number.isFinite(v) ? Math.max(0, Math.min(n - 1, Math.round(v))) : 0
  } catch { return 0 }
}

export default function ModuleCarousel({ modules, onOpen }) {
  const reduce = useReducedMotion()
  const n = modules.length
  const [index, setIndex] = useState(() => leerIndice(n))
  const pistaRef = useRef(null)
  const idx = useRef(index)
  const paso = useRef(0)             // distancia entre dos tarjetas
  const raf = useRef(0)
  const drag = useRef(null)
  const arrastro = useRef(false)
  const tween = useRef(null)
  const destino = useRef(null)       // adónde va mientras se mueve sola
  const dedo = useRef(false)
  const quieta = useRef(0)

  const marcar = useCallback((i) => {
    if (i === idx.current) return
    idx.current = i
    setIndex(i)
    try { sessionStorage.setItem(IDX_KEY, String(i)) } catch { /* sin guardar */ }
  }, [])

  // Mide la separación y vuelve a poner al frente la misma tarjeta (al girar el teléfono, por ejemplo).
  useLayoutEffect(() => {
    const el = pistaRef.current
    if (!el) return undefined
    const medir = () => {
      const [a, b] = el.children
      if (!a?.offsetWidth) return
      paso.current = b ? b.offsetLeft - a.offsetLeft : a.offsetWidth
      const i = Math.min(idx.current, n - 1)
      el.scrollLeft = i * paso.current
      marcar(i)
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [n, marcar])

  const soltarTween = useCallback(() => {
    tween.current?.kill()
    tween.current = null
    destino.current = null
    if (pistaRef.current) pistaRef.current.style.scrollSnapType = ''
  }, [])
  useEffect(() => () => { tween.current?.kill(); cancelAnimationFrame(raf.current); clearTimeout(quieta.current) }, [])

  // Resguardo: si el teléfono deja la fila a medio camino, se acomoda en la más cercana.
  const alQuedarQuieta = () => {
    clearTimeout(quieta.current)
    quieta.current = setTimeout(() => {
      const el = pistaRef.current
      if (!el?.clientWidth || !paso.current || dedo.current || drag.current || tween.current) return
      const i = Math.max(0, Math.min(n - 1, Math.round(el.scrollLeft / paso.current)))
      const tope = el.scrollWidth - el.clientWidth
      if (Math.abs(el.scrollLeft - Math.min(tope, i * paso.current)) > 3) irA(i)
    }, 220)
  }
  const onDedo = (e) => { dedo.current = e.touches.length > 0; if (!dedo.current) alQuedarQuieta() }

  const onScroll = () => {
    alQuedarQuieta()
    if (raf.current) return
    raf.current = requestAnimationFrame(() => {
      raf.current = 0
      const el = pistaRef.current
      if (!el?.clientWidth || !paso.current) return
      marcar(Math.max(0, Math.min(n - 1, Math.round(el.scrollLeft / paso.current))))
    })
  }

  const irA = (i) => {
    const el = pistaRef.current
    if (!el) return
    const left = Math.max(0, Math.min(n - 1, i)) * paso.current
    soltarTween()
    if (reduce) { el.scrollLeft = left; return }
    destino.current = Math.max(0, Math.min(n - 1, i))
    // Sin encastre mientras se mueve, para que no tironee contra la animación.
    el.style.scrollSnapType = 'none'
    tween.current = gsap.to(el, { scrollLeft: left, duration: 0.5, ease: 'power3.out', onComplete: soltarTween })
  }

  // ── Arrastre con mouse (con el dedo lo resuelve el teléfono) ───────────
  const onPointerDown = (e) => {
    arrastro.current = false
    if (tween.current) soltarTween()
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    drag.current = { id: e.pointerId, x0: e.clientX, s0: pistaRef.current.scrollLeft, i0: idx.current, ult: [[e.timeStamp, e.clientX]], activo: false }
  }
  const onPointerMove = (e) => {
    const d = drag.current, el = pistaRef.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x0
    if (!d.activo) {
      if (Math.abs(dx) < TAP_PX) return
      d.activo = true
      arrastro.current = true
      el.style.scrollSnapType = 'none'
      try { el.setPointerCapture(e.pointerId) } catch { /* sin captura */ }
    }
    el.scrollLeft = d.s0 - dx
    d.ult.push([e.timeStamp, e.clientX])
    if (d.ult.length > 5) d.ult.shift()
  }
  const onPointerUp = (e) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (!d.activo) return
    const [t0, x0] = d.ult[0], [t1, x1] = d.ult[d.ult.length - 1]
    const v = t1 > t0 ? (x1 - x0) / (t1 - t0) : 0           // px por ms
    const dest = Math.round((pistaRef.current.scrollLeft - v * 160) / paso.current)
    irA(Math.max(d.i0 - 2, Math.min(d.i0 + 2, dest)))
  }

  const onCardClick = (i, m) => {
    if (arrastro.current) { arrastro.current = false; return }
    if (i !== idx.current) { irA(i); return }
    if (stateOf(m) === 'active') onOpen(m.key)
  }

  const onKeyDown = (e) => {
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    if (!d) return
    e.preventDefault()
    const i = Math.max(0, Math.min(n - 1, (destino.current ?? idx.current) + d))
    irA(i)
    pistaRef.current?.children[i]?.firstElementChild?.focus({ preventScroll: true })
  }

  if (!n) return null

  return (
    <div className="mcar">
      <ul
        ref={pistaRef}
        className="mcar-pista"
        aria-label="Módulos"
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        onTouchStart={onDedo}
        onTouchEnd={onDedo}
        onTouchCancel={onDedo}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {modules.map((m, i) => {
          const est = stateOf(m)
          const Icon = est === 'inactive' ? HardHat : getModuleIcon(m.key)
          const info = ESTADO[est]
          return (
            <li key={m.key} className="mcar-item">
              <button
                type="button"
                className={`mcar-card st-${est}`}
                aria-label={info ? `${m.name}. ${info.chip}. ${info.ayuda}` : `Abrir ${m.name}`}
                aria-disabled={info ? true : undefined}
                onClick={() => onCardClick(i, m)}
              >
                <span className="mcar-agua" aria-hidden="true"><Icon /></span>
                <span className="mcar-arriba">
                  <span className="mcar-ico" aria-hidden="true"><Icon /></span>
                  {info && <span className="mcar-chip"><Lock aria-hidden="true" />{info.chip}</span>}
                </span>
                {/* El separador queda pegado a la palabra anterior: nunca arranca un renglón. */}
                <span className="mcar-nombre">{m.name.replace(/ ([·–-]) /g, '\u00a0$1 ')}</span>
                {info
                  ? <span className="mcar-ayuda">{info.ayuda}</span>
                  : <span className="mcar-abrir">Abrir <ArrowRight aria-hidden="true" /></span>}
              </button>
            </li>
          )
        })}
      </ul>

      {n > 1 && (n > MAX_PUNTOS ? (
        <p className="mcar-pos">{index + 1} de {n}</p>
      ) : (
        <nav className="mcar-dots" aria-label="Ir a un módulo">
          {modules.map((m, i) => (
            <button
              key={m.key}
              type="button"
              className={`mcar-dot${i === index ? ' on' : ''}`}
              onClick={() => irA(i)}
              aria-label={m.name}
              aria-current={i === index ? 'true' : undefined}
            />
          ))}
        </nav>
      ))}
    </div>
  )
}
