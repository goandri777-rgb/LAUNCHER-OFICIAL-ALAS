import { forwardRef, useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { avisarLlegada, marcarLoader } from '../lib/reveal'

// Pantalla de carga de ALAS. La pieza (clases .alas-ldr-*) vive en index.html:
// en el arranque ya está pintada desde el primer cuadro, antes que React, y acá
// solo se adopta. Si vuelve a hacer falta (después de iniciar sesión) se dibuja
// la misma pieza con React. La entrada es CSS; la salida, GSAP:
//   · con la rueda de módulos detrás, el disco viaja a su centro y se convierte
//     en él, mientras el arco se abre y el fondo se disuelve;
//   · sin rueda (login, grilla, móvil), un fundido suave en dos capas.
const ARC_R = 114
const SIZE = 272
const C = (2 * Math.PI * ARC_R).toFixed(2)

export default function AlasTransitionLoader({ active, label = 'Abriendo módulo', haciaRueda = false }) {
  // La pantalla de arranque de index.html, mientras no se haya retirado.
  const bootRef = useRef(typeof document !== 'undefined' ? document.getElementById('alas-boot') : null)
  const [render, setRender] = useState(active)
  const shellRef = useRef(null)

  // Entrada: al activarse, montar de inmediato.
  useEffect(() => {
    if (active) { setRender(true); marcarLoader(true) }
  }, [active])

  // Si el arranque terminó sin llegar a mostrarse el loader, se retira la pieza.
  useEffect(() => {
    if (render || !bootRef.current) return
    bootRef.current.remove()
    bootRef.current = null
  }, [render])

  // Salida: al desactivarse (aún montado), animar y desmontar al terminar.
  useEffect(() => {
    if (active || !render) return undefined
    const el = bootRef.current || shellRef.current
    const terminar = () => {
      avisarLlegada()
      marcarLoader(false)
      if (bootRef.current) { bootRef.current.remove(); bootRef.current = null }
      setRender(false)
    }
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { terminar(); return undefined }

    if (bootRef.current) el.setAttribute('aria-label', label)
    const tl = salida(el, haciaRueda, terminar)
    return () => tl.kill()
  }, [active, render]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!render || bootRef.current) return null
  return <LoaderStage ref={shellRef} label={label} />
}

function salida(shell, haciaRueda, onFin) {
  const q = (s) => shell.querySelector(s)
  const bg = q('[data-ldr-bg]')
  const stage = q('[data-ldr-stage]')
  const ring = q('[data-ldr-ring]')
  const core = q('[data-ldr-core]')
  const logo = q('[data-ldr-logo]')
  const hub = haciaRueda ? document.querySelector('.alas-wheel-hub') : null
  const destino = hub && hub.getBoundingClientRect()
  const tl = gsap.timeline({ onComplete: onFin })

  // La entrada CSS ya terminó (mínimo 1,4 s en pantalla): se quita para que no
  // pise los valores que escribe GSAP. Sus valores finales son los de reposo.
  ;[stage, ring, core].forEach((n) => { if (n) n.style.animation = 'none' })

  if (!destino || destino.width < 8 || !core) {
    avisarLlegada()
    if (stage) tl.to(stage, { autoAlpha: 0, scale: 0.97, duration: 0.5, ease: 'power1.inOut' }, 0)
    tl.to(bg || shell, { autoAlpha: 0, duration: 0.85, ease: 'sine.inOut' }, 0.12)
    return tl
  }

  // El disco sigue al centro de la rueda cuadro a cuadro: si la portada todavía
  // se está acomodando, llega igual al lugar justo.
  const inicio = core.getBoundingClientRect()
  const cx0 = inicio.left + inicio.width / 2
  const cy0 = inicio.top + inicio.height / 2
  const viaje = { p: 0 }
  const VIAJE = 0.72
  gsap.set(core, { transformOrigin: '50% 50%', force3D: true })
  tl.to(viaje, {
    p: 1, duration: VIAJE, ease: 'power3.inOut',
    onUpdate: () => {
      const r = hub.getBoundingClientRect()
      const k = viaje.p
      gsap.set(core, {
        x: (r.left + r.width / 2 - cx0) * k,
        y: (r.top + r.height / 2 - cy0) * k,
        scale: 1 + (r.width / inicio.width - 1) * k,
      })
    },
  }, 0)
  // El arco se abre hacia los segmentos y se apaga: la rueda ocupa su lugar.
  if (ring) tl.to(ring, { autoAlpha: 0, scale: 1.6, duration: 0.55, ease: 'power2.out', transformOrigin: '50% 50%' }, 0)
  // El logo pasa a marca de agua, como el del centro de la rueda.
  if (logo) tl.to(logo, { opacity: 0.07, duration: 0.6, ease: 'power1.inOut' }, 0.1)
  tl.to(bg, { autoAlpha: 0, duration: 0.7, ease: 'sine.inOut' }, 0.06)
  // Llegó: la rueda muestra su centro y el disco del loader se funde encima.
  tl.call(avisarLlegada, null, VIAJE)
  tl.to(core, { autoAlpha: 0, duration: 0.22, ease: 'power1.out' }, VIAJE)
  return tl
}

const LoaderStage = forwardRef(function LoaderStage({ label }, ref) {
  return (
    <div ref={ref} className="alas-ldr" role="status" aria-live="polite" aria-label={label}>
      <div className="alas-ldr-bg" data-ldr-bg />
      <div className="alas-ldr-stage" data-ldr-stage>
        <div className="alas-ldr-ring" data-ldr-ring aria-hidden="true">
          <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={ARC_R} fill="none" stroke="rgba(11,95,141,0.09)" strokeWidth="1.5" />
          </svg>
          <svg className="alas-ldr-arc" width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={ARC_R} fill="none" stroke="#0B5F8D" strokeWidth="2.5" strokeLinecap="round" style={{ strokeDasharray: C }} />
          </svg>
        </div>
        <div className="alas-ldr-core" data-ldr-core aria-hidden="true">
          <span className="alas-ldr-face" />
          <img className="alas-ldr-logo" data-ldr-logo src="/logo-icon-256.png" alt="" width="119" height="95" draggable="false" />
        </div>
      </div>
    </div>
  )
})
