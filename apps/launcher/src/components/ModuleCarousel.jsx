import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import gsap from 'gsap'
import { ArrowRight, ChevronLeft, ChevronRight, HardHat, Lock } from 'lucide-react'
import { getModuleIcon } from '../data/icons'

/**
 * Carrusel 3D de módulos para el celular, con el mismo lenguaje que
 * "Transportistas" de la Calculadora de flete: la tarjeta del frente derecha y
 * las de los costados giradas hacia atrás, asomando por los bordes.
 *
 * - Se arrastra con el dedo 1:1 y al soltar se acomoda en la más cercana
 *   (con el impulso del gesto). Se puede agarrar en pleno movimiento.
 * - Tocar la del frente abre el módulo; tocar una de costado la trae al frente.
 * - Solo se animan transform y opacity: lo resuelve la placa, no el procesador.
 * - Con "reducir movimiento" cambia de tarjeta sin animación.
 */

const ESTADO = {
  active:   { sub: 'Disponible',    ayuda: 'Se abre en su propia pestaña' },
  blocked:  { sub: 'Sin permiso',   ayuda: 'Pedí acceso al administrador' },
  inactive: { sub: 'En desarrollo', ayuda: 'Todavía no está habilitado' },
}

function stateOf(m) {
  if (m.is_blocked) return 'blocked'
  if (m.is_active === false) return 'inactive'
  return 'active'
}

const IDX_KEY = 'alas.hub.carrusel'
const TAP_PX = 8           // menos que esto es un toque, no un arrastre
const ROT = 37             // giro de las de costado (igual que Transportistas)

function leerIndice(n) {
  try {
    const v = Number(sessionStorage.getItem(IDX_KEY))
    return Number.isFinite(v) ? Math.max(0, Math.min(n - 1, v)) : 0
  } catch { return 0 }
}

export default function ModuleCarousel({ modules, onOpen }) {
  const reduce = useReducedMotion()
  const n = modules.length
  const [index, setIndex] = useState(() => leerIndice(n))
  const stageRef = useRef(null)
  const cardsRef = useRef([])
  const st = useRef({ p: index, w: 300 })        // posición continua y ancho de tarjeta
  const tween = useRef(null)
  const drag = useRef(null)
  const arrastro = useRef(false)

  // Coloca cada tarjeta según la posición continua p (no según el índice):
  // así el arrastre y el acomodo son el mismo dibujo, sin saltos.
  const aplicar = useCallback((p) => {
    const w = st.current.w
    const S1 = w * 0.66, S2 = w * 0.1
    cardsRef.current.forEach((el, i) => {
      if (!el) return
      const off = i - p, a = Math.abs(off), s = off < 0 ? -1 : 1
      let x, rot, z, sc
      if (a <= 1) { x = s * a * S1; rot = -s * a * ROT; z = -a * 170; sc = 1 - a * 0.16 }
      else { x = s * (S1 + (a - 1) * S2); rot = -s * ROT; z = -170 - (a - 1) * 90; sc = Math.max(0.6, 0.84 - (a - 1) * 0.055) }
      const op = a > 3.2 ? 0 : a > 2.2 ? 3.2 - a : 1
      // La del frente, quieta, va sin transform: dentro del 3D el texto se ve blando.
      el.style.transform = a < 0.001 ? 'none' : `translate3d(${x.toFixed(1)}px,0,${z.toFixed(1)}px) rotateY(${rot.toFixed(2)}deg) scale(${sc.toFixed(4)})`
      el.style.opacity = String(op)
      el.style.zIndex = String(100 - Math.round(a * 10))
      el.style.visibility = a > 3.3 ? 'hidden' : 'visible'
    })
  }, [])

  const medir = useCallback(() => {
    const el = cardsRef.current.find(Boolean)
    if (el) st.current.w = el.offsetWidth || st.current.w
  }, [])

  useLayoutEffect(() => {
    medir()
    aplicar(st.current.p)
    const ro = new ResizeObserver(() => { medir(); aplicar(st.current.p) })
    if (stageRef.current) ro.observe(stageRef.current)
    return () => ro.disconnect()
  }, [n, medir, aplicar])

  // Si cambia la cantidad de módulos, el índice queda dentro del rango.
  useEffect(() => {
    if (index > n - 1) irA(Math.max(0, n - 1), false)
  }, [n]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => tween.current?.kill(), [])

  const irA = useCallback((i, animar = true) => {
    const dest = Math.max(0, Math.min(n - 1, i))
    setIndex(dest)
    try { sessionStorage.setItem(IDX_KEY, String(dest)) } catch { /* sin guardar */ }
    tween.current?.kill()
    if (!animar || reduce) { st.current.p = dest; aplicar(dest); return }
    tween.current = gsap.to(st.current, {
      p: dest,
      duration: 0.6,
      ease: 'power3.out',
      onUpdate: () => aplicar(st.current.p),
    })
  }, [n, reduce, aplicar])

  // ── Arrastre ──────────────────────────────────────────────────────────
  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return
    tween.current?.kill()                       // se agarra en pleno movimiento
    drag.current = { id: e.pointerId, x0: e.clientX, p0: st.current.p, ult: [[e.timeStamp, e.clientX]], activo: false }
    arrastro.current = false
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x0
    if (!d.activo) {
      if (Math.abs(dx) < TAP_PX) return
      d.activo = true
      arrastro.current = true
      try { stageRef.current?.setPointerCapture(e.pointerId) } catch { /* sin captura */ }
    }
    const S1 = st.current.w * 0.66
    let p = d.p0 - dx / S1
    // Fuera de los extremos se estira con resistencia, como en el celular.
    if (p < 0) p = -(1 - 1 / (1 - p * 0.9)) / 0.9 * 0.55
    if (p > n - 1) { const o = p - (n - 1); p = n - 1 + (1 - 1 / (1 + o * 0.9)) / 0.9 * 0.55 }
    st.current.p = p
    aplicar(p)
    d.ult.push([e.timeStamp, e.clientX])
    if (d.ult.length > 5) d.ult.shift()
  }
  const soltar = (e) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (!d.activo) {
      // Fue un toque: si había un giro a medias, que termine donde iba.
      if (Math.abs(st.current.p - index) > 0.001) irA(index)
      return
    }
    const [t0, x0] = d.ult[0], [t1, x1] = d.ult[d.ult.length - 1]
    const v = t1 > t0 ? (x1 - x0) / (t1 - t0) : 0            // px por ms
    const S1 = st.current.w * 0.66
    const proy = st.current.p - (v * 120) / S1                 // adónde iría con el impulso
    const dest = Math.max(index - 2, Math.min(index + 2, Math.round(proy)))
    irA(dest)
  }

  const onCardClick = (i, m) => (e) => {
    if (arrastro.current) { arrastro.current = false; e.preventDefault(); return }
    if (i !== index) { irA(i); return }
    if (stateOf(m) === 'active') onOpen(m.key)
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); irA(index - 1) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); irA(index + 1) }
  }

  if (!n) return null

  return (
    <div className="mcar" onKeyDown={onKeyDown}>
      <div
        className="mcar-view"
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={soltar}
        onPointerCancel={soltar}
      >
        <div className="mcar-stage">
          {modules.map((m, i) => {
            const est = stateOf(m)
            const Icon = est === 'inactive' ? HardHat : getModuleIcon(m.key)
            const activa = i === index
            return (
              <article
                key={m.key}
                ref={(el) => { cardsRef.current[i] = el }}
                className={`mcar-card st-${est}${activa ? ' is-active' : ''}`}
                onClick={onCardClick(i, m)}
                aria-hidden={activa ? undefined : true}
              >
                <header className="mcar-hd">
                  <span className="mcar-hdico"><Icon aria-hidden="true" /></span>
                  <div className="mcar-hdmeta">
                    <h2 className="mcar-hdname">{m.name}</h2>
                    <span className="mcar-hdsub">{ESTADO[est].sub}</span>
                  </div>
                </header>
                <div className="mcar-body">
                  <span className="mcar-big" aria-hidden="true">
                    <Icon />
                    {est === 'blocked' && <span className="mcar-lock"><Lock /></span>}
                  </span>
                  <p className="mcar-help">{ESTADO[est].ayuda}</p>
                </div>
                <footer className="mcar-foot">
                  {est === 'active' ? (
                    <button
                      type="button"
                      className="mcar-open"
                      tabIndex={activa ? 0 : -1}
                      aria-label={`Abrir ${m.name}`}
                    >
                      Abrir módulo <ArrowRight aria-hidden="true" />
                    </button>
                  ) : (
                    <span className="mcar-chip"><Lock aria-hidden="true" /> No disponible</span>
                  )}
                </footer>
              </article>
            )
          })}
        </div>
      </div>

      <nav className="mcar-nav" aria-label="Módulos">
        <button type="button" className="mcar-arrow" onClick={() => irA(index - 1)} disabled={index === 0} aria-label="Módulo anterior">
          <ChevronLeft aria-hidden="true" />
        </button>
        <div className="mcar-dots">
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
        </div>
        <span className="mcar-pos" aria-live="polite">{index + 1} / {n}</span>
        <button type="button" className="mcar-arrow" onClick={() => irA(index + 1)} disabled={index === n - 1} aria-label="Módulo siguiente">
          <ChevronRight aria-hidden="true" />
        </button>
      </nav>
    </div>
  )
}
