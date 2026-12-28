import { memo, useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import gsap from 'gsap'
import { CustomEase } from 'gsap/CustomEase'
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin'
import { getModuleIcon } from '../data/icons'
import { Lock, HardHat } from 'lucide-react'
import { alLlegar, esperaTraspaso, useRevealReady } from '../lib/reveal'

gsap.registerPlugin(CustomEase, DrawSVGPlugin)

// Curva de la portada: arranca firme y frena largo, sin rebote. La misma en
// GSAP (CustomEase) y en Web Animations (cubic-bezier), para que todo asiente igual.
const WHEEL_EASE = CustomEase.create('alasWheel', 'M0,0 C0.22,1 0.36,1 1,1')
const WHEEL_EASE_CSS = 'cubic-bezier(0.22, 1, 0.36, 1)'
const REVEAL_EASING = 'cubic-bezier(0.33, 1, 0.68, 1)'

// ── Helpers ───────────────────────────────────────────────────────────────
function getState(m) {
  if (m.is_blocked)          return 'blocked'
  if (m.is_active === false) return 'inactive'
  return 'active'
}

// ── Geometría de la rueda ─────────────────────────────────────────────────
const SIZE   = 700
const CX     = SIZE / 2
const CY     = SIZE / 2
const R_OUT  = 300   // borde exterior de los segmentos
const R_IN   = 126   // borde interior (deja el aro alrededor del hub)
const GAP    = 12    // hueco entre segmentos, constante a lo largo del radio
const CORNER = 16    // radio de las esquinas redondeadas
const HUB_R  = 104
const HALO_R = 326   // anillo luminoso que se dibuja al entrar
// Lado del cuadrado que necesita la rueda a tamaño completo (anillo + margen).
export const WHEEL_SPACE = 2 * (HALO_R + 12)
const RC     = (R_IN + R_OUT) / 2 + 2 // radio donde va el contenido
const PAD    = 34    // margen de cada capa para la sombra y el hover
const CAPAS_SOMBRA = [0, 1, 2, 3, 4, 5, 6, 7] // trazos de la sombra en capas (index.css)
const HOVER_PUSH = 7 // px que el segmento sale hacia afuera con el mouse

const slotAngle = (i, n) => (i / n) * 2 * Math.PI - Math.PI / 2
const normAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a))

// Segmento de corona circular con esquinas redondeadas y hueco paralelo
// (los bordes rectos quedan a GAP/2 de la línea radial, no convergen al centro).
function buildSegment(i, n) {
  const theta = slotAngle(i, n)
  const half  = Math.PI / n
  const a0 = theta - half
  const a1 = theta + half
  const h  = GAP / 2
  const innerArc = 2 * R_IN * Math.sin(Math.min(half, Math.PI / 2)) - GAP
  const c  = Math.max(4, Math.min(CORNER, innerArc / 2.6, (R_OUT - R_IN) / 3))
  const big = a1 - a0 - 2 * Math.asin((h + c) / (R_OUT - c)) > Math.PI ? 1 : 0
  const bigIn = a1 - a0 - 2 * Math.asin((h + c) / (R_IN + c)) > Math.PI ? 1 : 0

  const rot = (a, x, y) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
  const pol = (a, r) => [Math.cos(a) * r, Math.sin(a) * r]

  const dO = Math.sqrt((R_OUT - c) ** 2 - (h + c) ** 2)
  const dI = Math.sqrt((R_IN + c) ** 2 - (h + c) ** 2)
  const phi0 = a0 + Math.asin((h + c) / (R_OUT - c))
  const phi1 = a1 - Math.asin((h + c) / (R_OUT - c))
  const psi0 = a0 + Math.asin((h + c) / (R_IN + c))
  const psi1 = a1 - Math.asin((h + c) / (R_IN + c))

  const pts = {
    Li0: rot(a0, dI, h),  Lo0: rot(a0, dO, h),  Po0: pol(phi0, R_OUT), Po1: pol(phi1, R_OUT),
    Lo1: rot(a1, dO, -h), Li1: rot(a1, dI, -h), Pi1: pol(psi1, R_IN),  Pi0: pol(psi0, R_IN),
  }

  // Caja que contiene al segmento (más margen para sombra y hover).
  const xs = [], ys = []
  Object.values(pts).forEach(([x, y]) => { xs.push(x); ys.push(y) })
  for (let k = 0; k <= 24; k++) {
    const a = phi0 + ((phi1 - phi0) * k) / 24
    xs.push(Math.cos(a) * R_OUT); ys.push(Math.sin(a) * R_OUT)
  }
  const minX = Math.floor(CX + Math.min(...xs) - PAD)
  const minY = Math.floor(CY + Math.min(...ys) - PAD)
  const maxX = Math.ceil(CX + Math.max(...xs) + PAD)
  const maxY = Math.ceil(CY + Math.max(...ys) + PAD)

  const path = (ox, oy) => {
    const p = (key) => `${(CX + pts[key][0] - ox).toFixed(2)} ${(CY + pts[key][1] - oy).toFixed(2)}`
    return [
      `M${p('Li0')}`, `L${p('Lo0')}`,
      `A${c} ${c} 0 0 1 ${p('Po0')}`,
      `A${R_OUT} ${R_OUT} 0 ${big} 1 ${p('Po1')}`,
      `A${c} ${c} 0 0 1 ${p('Lo1')}`,
      `L${p('Li1')}`,
      `A${c} ${c} 0 0 1 ${p('Pi1')}`,
      `A${R_IN} ${R_IN} 0 ${bigIn} 0 ${p('Pi0')}`,
      `A${c} ${c} 0 0 1 ${p('Li0')}`, 'Z',
    ].join(' ')
  }

  // Ancho útil para el texto: la cuerda a la altura del contenido.
  const chord = 2 * RC * Math.sin(Math.min(half, Math.PI / 2)) - GAP - 28
  return {
    theta,
    box: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
    d: path(0, 0),            // en coordenadas de la rueda (para el SVG)
    dLocal: path(minX, minY), // en coordenadas de la capa (para el clip del botón)
    content: { x: CX + Math.cos(theta) * RC - minX, y: CY + Math.sin(theta) * RC - minY },
    contentW: Math.max(84, Math.min(168, chord)),
  }
}

function CircularLauncher({ modules, onOpen, editMode = false, onOrderChange, reserveX = 0 }) {
  // Entra con la coreografía de la portada, cuando el loader empieza a irse.
  const revealReady = useRevealReady()
  const [busyKey,    setBusyKey]    = useState(null)
  const [hubAlert,   setHubAlert]   = useState(null)
  const [editOrder,  setEditOrder]  = useState([])
  const [dragVisual, setDragVisual] = useState(null) // { dragKey, targetSlot }
  const alertTimer       = useRef(null)
  const nodeByKey        = useRef({})
  const dragRef          = useRef(null)
  const editModeDidMount = useRef(false)
  const wasBusy          = useRef(false)

  const triggerHubAlert = useCallback((msg) => {
    clearTimeout(alertTimer.current)
    setHubAlert(msg)
    alertTimer.current = setTimeout(() => setHubAlert(null), 2000)
  }, [])

  useEffect(() => () => clearTimeout(alertTimer.current), [])

  const rootRef    = useRef(null)
  const hubRef     = useRef(null)
  const glowRef    = useRef(null)
  const haloRef    = useRef(null)
  const nodeRefs   = useRef([])
  const systemRef  = useRef(null)
  const pointerFx  = useRef({})

  const displayModules = editMode ? (editOrder.length ? editOrder : modules) : modules
  const n = displayModules.length
  const segments = useMemo(() => Array.from({ length: n }, (_, i) => buildSegment(i, n)), [n])
  const labelSize = n <= 6 ? 15.5 : n <= 8 ? 13.5 : 12.5

  // ── 1. Entrada — el anillo se dibuja y los segmentos se abren en abanico ──
  // Segmentos, hub y halo corren con Web Animations (compositor: opacity y
  // transform), así no tironean aunque React esté trabajando. Solo el trazo del
  // anillo usa GSAP (DrawSVG): es un círculo, repintarlo cuesta nada.
  useLayoutEffect(() => {
    const system = systemRef.current
    if (!modules.length || !system) return undefined

    if (!revealReady) {
      system.style.opacity = '0'
      return () => { system.style.opacity = '' }
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    if (typeof system.animate !== 'function') return undefined

    const animations = []
    const run = (el, keyframes, delay, duration, easing = REVEAL_EASING) => {
      if (!el) return
      animations.push(el.animate(keyframes, { delay: delay * 1000, duration: duration * 1000, easing, fill: 'backwards' }))
    }
    const hub = hubRef.current
    // Si el loader trae su disco hasta acá, el centro queda oculto hasta que llega
    // y entonces aparece de una (el disco se funde encima). Sin fundido general:
    // dejaría el centro a medio transparentar justo en el traspaso.
    const conTraspaso = esperaTraspaso() && !!hub
    let cancelarTraspaso = null
    if (conTraspaso) {
      hub.style.opacity = '0'
      cancelarTraspaso = alLlegar(() => {
        hub.style.opacity = ''
        const copy = hub.querySelector('.alas-wheel-hub-copy')
        if (copy) animations.push(copy.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { delay: 120, duration: 420, easing: REVEAL_EASING, fill: 'backwards' }))
      })
    } else {
      run(system, [{ opacity: 0 }, { opacity: 1 }], 0.2, 0.9)
      run(hub, [{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }], 0.3, 1.1, WHEEL_EASE_CSS)
    }
    run(glowRef.current, [{ opacity: 0, transform: 'scale(0.92)' }, { opacity: 1, transform: 'none' }], 0.25, 1.4)
    // GSAP guarda en caché la transformación que lee la primera vez. Si la lee
    // a mitad de la entrada (giro y escala de Web Animations), el hover deja el
    // segmento torcido: se inicializa en identidad antes de animar.
    gsap.set(nodeRefs.current.filter(Boolean), { x: 0, y: 0, rotation: 0, scale: 1 })
    nodeRefs.current.forEach((node, i) => {
      run(node, [
        { opacity: 0, transform: 'rotate(-16deg) scale(0.8)' },
        { opacity: 1, transform: 'none' },
      ], 0.5 + i * 0.07, 1.0, WHEEL_EASE_CSS)
    })

    let ring = null
    const halo = haloRef.current
    if (halo) {
      ring = gsap.fromTo(halo, { drawSVG: '0% 0%' }, {
        drawSVG: '0% 100%', duration: 1.7, delay: 0.45, ease: WHEEL_EASE,
      })
    }
    return () => {
      if (cancelarTraspaso) { cancelarTraspaso(); hub.style.opacity = '' }
      animations.forEach((animation) => animation.cancel())
      if (ring) { ring.kill(); gsap.set(halo, { clearProps: 'strokeDasharray,strokeDashoffset' }) }
    }
  }, [modules.length, revealReady]) // eslint-disable-line

  // ── 2. Ocupado — el módulo elegido queda al frente, el resto se aquieta ──
  useEffect(() => {
    if (busyKey) {
      wasBusy.current = true
      nodeRefs.current.forEach((el, i) => {
        if (!el) return
        gsap.to(el, {
          autoAlpha: modules[i]?.key === busyKey ? 1 : 0.35,
          duration: 0.5, ease: WHEEL_EASE, overwrite: 'auto',
        })
      })
      return
    }
    if (!wasBusy.current) return
    wasBusy.current = false
    gsap.to(nodeRefs.current.filter(Boolean), {
      autoAlpha: 1, duration: 0.4, ease: WHEEL_EASE, overwrite: 'auto',
    })
  }, [busyKey, modules])

  // ── Modo edición — arrastrar un segmento alrededor de la rueda ───────────
  useEffect(() => {
    if (!editModeDidMount.current) {
      editModeDidMount.current = true
      return
    }
    if (editMode) setEditOrder([...modules])
    dragRef.current = null
    setDragVisual(null)
    nodeRefs.current.filter(Boolean).forEach(el => {
      gsap.killTweensOf(el)
      gsap.to(el, { x: 0, y: 0, scale: 1, rotation: 0, autoAlpha: 1, duration: 0.3, ease: WHEEL_EASE })
      const content = el.querySelector('[data-seg-content]')
      if (content) { gsap.killTweensOf(content); gsap.set(content, { clearProps: 'transform' }) }
    })
  }, [editMode]) // eslint-disable-line

  useEffect(() => {
    if (editMode && onOrderChange && editOrder.length) onOrderChange(editOrder)
  }, [editOrder]) // eslint-disable-line

  const pointerAngle = (e) => {
    const r = rootRef.current.getBoundingClientRect()
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2))
  }

  const handleEditDragStart = useCallback((e, key) => {
    e.stopPropagation()
    const slotIdx = editOrder.findIndex(m => m.key === key)
    const el = nodeByKey.current[key]
    if (!el || slotIdx < 0) return
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* sin captura */ }
    const angle = pointerAngle(e)
    dragRef.current = {
      key, startSlot: slotIdx, targetSlot: slotIdx, lastAngle: angle, rot: 0, el,
      content: el.querySelector('[data-seg-content]'),
    }
    gsap.to(el, { scale: 1.035, duration: 0.2, ease: WHEEL_EASE, overwrite: 'auto' })
  }, [editOrder])

  // El segmento gira alrededor del centro siguiendo al puntero; su contenido
  // contrarrota para que el texto siga derecho.
  const handleEditDragMove = useCallback((e) => {
    const dr = dragRef.current
    if (!dr) return
    const count = editOrder.length
    const angle = pointerAngle(e)
    dr.rot += normAngle(angle - dr.lastAngle)
    dr.lastAngle = angle
    const deg = (dr.rot * 180) / Math.PI
    gsap.set(dr.el, { rotation: deg })
    if (dr.content) gsap.set(dr.content, { rotation: -deg })
    const step = (2 * Math.PI) / count
    const nearest = (((dr.startSlot + Math.round(dr.rot / step)) % count) + count) % count
    if (nearest !== dr.targetSlot) {
      dr.targetSlot = nearest
      setDragVisual({ dragKey: dr.key, targetSlot: nearest })
    }
  }, [editOrder])

  const handleEditDragEnd = useCallback(() => {
    const dr = dragRef.current
    if (!dr) return
    dragRef.current = null
    const count = editOrder.length
    const stepDeg = 360 / count

    if (dr.targetSlot !== dr.startSlot) {
      const newOrder = [...editOrder]
      const dragged   = newOrder[dr.startSlot]
      const displaced = newOrder[dr.targetSlot]
      newOrder[dr.startSlot] = displaced
      newOrder[dr.targetSlot] = dragged

      const draggedTo = Math.round(dr.rot / ((2 * Math.PI) / count)) * stepDeg
      let back = (((dr.startSlot - dr.targetSlot) % count) + count) % count
      if (back > count / 2) back -= count
      const displacedTo = back * stepDeg
      const dispEl = nodeByKey.current[displaced.key]
      const dispContent = dispEl?.querySelector('[data-seg-content]')

      let done = 0
      const onDone = () => {
        if (++done < 2) return
        // Primero cortar los tweens del contenido: si terminan después de este
        // callback volverían a escribir la rotación.
        const pieces = [dr.el, dispEl, dr.content, dispContent].filter(Boolean)
        gsap.killTweensOf(pieces)
        gsap.set(pieces, { clearProps: 'transform' })
        setEditOrder(newOrder)
        setDragVisual(null)
      }
      gsap.to(dr.el, { rotation: draggedTo, scale: 1, duration: 0.45, ease: WHEEL_EASE, onComplete: onDone })
      if (dr.content) gsap.to(dr.content, { rotation: -draggedTo, duration: 0.45, ease: WHEEL_EASE })
      if (dispEl) {
        gsap.to(dispEl, { rotation: displacedTo, duration: 0.45, ease: WHEEL_EASE, onComplete: onDone })
        if (dispContent) gsap.to(dispContent, { rotation: -displacedTo, duration: 0.45, ease: WHEEL_EASE })
      } else { onDone() }
    } else {
      gsap.to(dr.el, { rotation: 0, scale: 1, duration: 0.36, ease: WHEEL_EASE })
      if (dr.content) gsap.to(dr.content, { rotation: 0, duration: 0.36, ease: WHEEL_EASE })
      setDragVisual(null)
    }
  }, [editOrder])

  // ── Hover — el segmento sale apenas hacia afuera y un brillo sigue al puntero ──
  const animateModuleHover = useCallback((moduleIndex, module, on) => {
    if (getState(module) !== 'active') return
    const nodeEl = nodeRefs.current[moduleIndex]
    if (!nodeEl) return
    const theta = segments[moduleIndex]?.theta ?? 0
    gsap.set(nodeEl, { zIndex: on ? 32 : 20 })
    // Neón de la rayita (CSS [data-hover]; atributo propio: React no lo pisa).
    nodeEl.toggleAttribute('data-hover', on)
    // Solo se desplaza (sin escala) y a píxel entero; force3D 'auto' usa la GPU
    // durante el movimiento y al terminar vuelve a 2D: el texto queda nítido.
    gsap.to(nodeEl, {
      x: on ? Math.round(Math.cos(theta) * HOVER_PUSH) : 0,
      y: on ? Math.round(Math.sin(theta) * HOVER_PUSH) : 0,
      rotation: 0,
      scale: 1,
      duration: on ? 0.5 : 0.42,
      ease: WHEEL_EASE,
      overwrite: 'auto',
      force3D: 'auto',
    })
    const overlayEl = nodeEl.querySelector('[data-hover-overlay]')
    const glowEl = nodeEl.querySelector('[data-hover-glow]')
    if (overlayEl) gsap.to(overlayEl, { opacity: on ? 1 : 0, duration: on ? 0.32 : 0.36, ease: 'power2.out', overwrite: 'auto' })
    if (glowEl) gsap.to(glowEl, { opacity: on ? 1 : 0, duration: on ? 0.4 : 0.36, ease: 'power2.out', overwrite: 'auto' })
  }, [segments])

  // Brillo que sigue al puntero: quickTo reutiliza un solo tween por eje.
  const handleGlowMove = useCallback((e, key) => {
    const node = nodeByKey.current[key]
    const glow = node?.querySelector('[data-hover-glow]')
    if (!glow) return
    let fx = pointerFx.current[key]
    if (!fx || fx.el !== glow) {
      fx = pointerFx.current[key] = {
        el: glow,
        // Con el brillo apagado por diseño (display:none) no hay nada que mover.
        off: getComputedStyle(glow).display === 'none',
        x: gsap.quickTo(glow, 'x', { duration: 0.5, ease: 'power3.out' }),
        y: gsap.quickTo(glow, 'y', { duration: 0.5, ease: 'power3.out' }),
      }
    }
    if (fx.off) return
    const r = node.getBoundingClientRect()
    const scale = r.width / node.offsetWidth || 1
    fx.x((e.clientX - r.left) / scale)
    fx.y((e.clientY - r.top) / scale)
  }, [])

  const handleClick = async (m) => {
    const state = getState(m)
    const idx = modules.findIndex(mod => mod.key === m.key)
    const contentEl = nodeRefs.current[idx]?.querySelector('[data-seg-content]')
    if (state === 'blocked') {
      if (contentEl) {
        gsap.killTweensOf(contentEl, 'x')
        gsap.to(contentEl, {
          keyframes: { x: [0, -5, 4, -2, 0], easeEach: 'power1.inOut' },
          duration: 0.34, ease: 'none', clearProps: 'x',
        })
      }
      triggerHubAlert('Sin permiso')
      return
    }
    if (state !== 'active') return
    const nodeEl = nodeRefs.current[idx]
    if (nodeEl) {
      gsap.timeline()
        .to(nodeEl, { scale: 0.985, duration: 0.12, ease: 'power1.out', force3D: 'auto' })
        .to(nodeEl, { scale: 1, duration: 0.45, ease: WHEEL_EASE, force3D: 'auto' })
    }
    setBusyKey(m.key)
    try {
      const result = await onOpen(m.key)
      if (!result?.ok || result?.keepLauncherOpen) setBusyKey(null)
    } catch (error) {
      setBusyKey(null)
      throw error
    }
  }

  // Escala según el espacio real: alto del escenario y ancho libre entre el
  // saludo y el panel lateral (reserveX por lado).
  const NECESARIO = WHEEL_SPACE
  const [ajuste, setAjuste] = useState(1)
  useLayoutEffect(() => {
    const caja = rootRef.current?.parentElement
    if (!caja || typeof ResizeObserver === 'undefined') return undefined
    const medir = () => {
      const r = caja.getBoundingClientRect()
      if (!r.width || !r.height) return
      const s = Math.min(1, (r.width - 2 * reserveX) / NECESARIO, r.height / NECESARIO)
      setAjuste(Math.max(0.5, Math.round(s * 1000) / 1000))
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(caja)
    return () => ro.disconnect()
  }, [reserveX]) // eslint-disable-line

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div
      ref={rootRef}
      className={`alas-wheel select-none${editMode ? ' is-editing' : ''}`}
      style={{ width: SIZE, height: SIZE, transform: `translate(-50%, -50%) scale(${ajuste})`, '--wheel-k': ajuste }}
      onPointerMove={editMode ? handleEditDragMove : undefined}
      onPointerUp={editMode ? handleEditDragEnd : undefined}
      onPointerCancel={editMode ? handleEditDragEnd : undefined}
    >
      {/* Degradés compartidos, en coordenadas de la rueda: la luz es una sola
          para todos los segmentos, como si fueran un mismo disco de vidrio. */}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id="alas-wheel-fill" gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={R_OUT}>
            <stop offset={R_IN / R_OUT} stopColor="#0A527B" />
            <stop offset="1" stopColor="#0B5F8D" />
          </radialGradient>
          <linearGradient id="alas-wheel-sheen" gradientUnits="userSpaceOnUse" x1="0" y1={CY - R_OUT} x2="0" y2={CY + R_OUT}>
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.17" />
            <stop offset="0.32" stopColor="#ffffff" stopOpacity="0.05" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="alas-wheel-rim" gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={R_OUT}>
            <stop offset="0.88" stopColor="#7cc6ff" stopOpacity="0" />
            <stop offset="1" stopColor="#7cc6ff" stopOpacity="0.42" />
          </radialGradient>
          <radialGradient id="alas-wheel-pale" gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={R_OUT}>
            <stop offset={R_IN / R_OUT} stopColor="#f7fafc" stopOpacity="0.96" />
            <stop offset="1" stopColor="#e2ecf4" stopOpacity="0.94" />
          </radialGradient>
        </defs>
      </svg>

      <div ref={systemRef} className="alas-wheel-system">
        {/* Resplandor de fondo y anillo luminoso (estáticos tras la entrada) */}
        <div ref={glowRef} className="alas-wheel-glow" aria-hidden="true" />
        <svg className="alas-wheel-halo" width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <circle cx={CX} cy={CY} r={R_OUT + 13} className="alas-wheel-halo-inner" />
          <circle
            ref={haloRef}
            cx={CX} cy={CY} r={HALO_R}
            className="alas-wheel-halo-ring"
            transform={`rotate(-90 ${CX} ${CY})`}
          />
        </svg>

        {/* ── Segmentos ─────────────────────────────────────────────── */}
        {displayModules.map((m, i) => {
          const seg = segments[i]
          if (!seg) return null
          const state      = getState(m)
          const Icon       = getModuleIcon(m.key)
          const isBusy     = !editMode && busyKey === m.key
          const isActive   = state === 'active'
          const isDragging = editMode && dragVisual?.dragKey === m.key
          const isTarget   = editMode && dragVisual && dragVisual.targetSlot === i && !isDragging

          return (
            <div
              key={m.key}
              ref={el => { nodeRefs.current[i] = el; nodeByKey.current[m.key] = el }}
              className={`alas-wheel-seg is-${state}${isDragging ? ' is-dragging' : ''}${isTarget ? ' is-target' : ''}${isBusy ? ' is-busy' : ''}`}
              style={{
                left: seg.box.x, top: seg.box.y, width: seg.box.w, height: seg.box.h,
                transformOrigin: `${CX - seg.box.x}px ${CY - seg.box.y}px`,
                zIndex: isDragging ? 50 : 20,
              }}
            >
              <svg
                className="alas-wheel-seg-art"
                width={seg.box.w} height={seg.box.h}
                viewBox={`${seg.box.x} ${seg.box.y} ${seg.box.w} ${seg.box.h}`}
                aria-hidden="true"
              >
                {/* Sombra en capas (sin filtro): un drop-shadow por sector costaba ~330 ms de
                    pintado en placas chicas al entrar a la portada. Ocho trazos que se abren
                    y se apagan imitan el desenfoque; luz solo la usa el modo noche. */}
                <g className="alas-wheel-seg-luz">{CAPAS_SOMBRA.map(k => <path key={k} d={seg.d} />)}</g>
                <g className="alas-wheel-seg-sombra">{CAPAS_SOMBRA.map(k => <path key={k} d={seg.d} />)}</g>
                <path d={seg.d} className="alas-wheel-seg-fill" />
                <path d={seg.d} className="alas-wheel-seg-edge" />
                <path d={seg.d} className="alas-wheel-seg-mark" />
              </svg>

              <button
                type="button"
                className="alas-wheel-seg-hit"
                style={{ clipPath: `path('${seg.dLocal}')`, cursor: editMode ? (isDragging ? 'grabbing' : 'grab') : undefined }}
                onClick={() => !editMode && handleClick(m)}
                onPointerEnter={() => !editMode && isActive && !isBusy && animateModuleHover(i, m, true)}
                onPointerLeave={() => !editMode && animateModuleHover(i, m, false)}
                onPointerMove={!editMode && isActive ? (e => handleGlowMove(e, m.key)) : undefined}
                onPointerDown={editMode ? (e => handleEditDragStart(e, m.key)) : undefined}
                aria-label={isActive ? `Abrir ${m.name} en una pestaña de ALAS` : `${m.name}: ${state === 'blocked' ? 'sin permiso' : 'en desarrollo'}`}
                disabled={!editMode && (state === 'inactive' || isBusy)}
              >
                {isActive && <span data-hover-overlay className="alas-wheel-seg-overlay" />}
                {isActive && <span data-hover-glow className="alas-wheel-seg-glow" />}

                {/* Afuera centra (translate CSS); adentro es lo único que GSAP
                    gira o sacude, así nunca pisa el centrado. */}
                <span
                  className="alas-wheel-seg-content"
                  style={{ left: seg.content.x, top: seg.content.y, width: seg.contentW, '--seg-label': `${labelSize}px`, '--seg-lines': n > 6 ? 3 : 2 }}
                >
                <span data-seg-content className="alas-wheel-seg-inner">
                  <span className="alas-wheel-seg-icon">
                    {isBusy ? (
                      <i className="alas-wheel-seg-spinner" aria-hidden="true" />
                    ) : state === 'inactive' ? (
                      <HardHat aria-hidden="true" />
                    ) : (
                      <Icon aria-hidden="true" />
                    )}
                    {state === 'blocked' && <span className="alas-wheel-seg-lock"><Lock aria-hidden="true" /></span>}
                  </span>
                  <span className="alas-wheel-seg-label">{m.name}</span>
                  {isActive
                    ? <span className="alas-wheel-seg-dash" aria-hidden="true" />
                    : <span className="alas-wheel-seg-chip">{state === 'blocked' ? 'Sin permiso' : 'En desarrollo'}</span>}
                </span>
                </span>
              </button>
            </div>
          )
        })}

        {/* ── Hub central ──────────────────────────────────────────── */}
        <div ref={hubRef} className="alas-wheel-hub" style={{ width: HUB_R * 2, height: HUB_R * 2 }}>
          <span className="alas-wheel-hub-breath" aria-hidden="true" />
          <span className="alas-wheel-hub-face" aria-hidden="true" />
          {/* Logo como en la versión anterior: marca de agua del triángulo ALAS */}
          <img className="alas-wheel-hub-mark" src="/logo-icon-256.png" alt="" aria-hidden="true" draggable="false" />
          {/* Resplandor que cruza el centro cada 7 s (CSS, solo transform/opacity). */}
          <span className="alas-wheel-hub-shine" aria-hidden="true"><i /></span>
          <div className="alas-wheel-hub-copy">
            <div className="alas-wheel-hub-status">
              <AnimatePresence mode="wait" initial={false}>
                {editMode ? (
                  <motion.div key="edit" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }}>
                    <p className="alas-wheel-hub-title is-edit">Editando</p>
                    <p className="alas-wheel-hub-sub">arrastrá los módulos</p>
                  </motion.div>
                ) : busyKey ? (
                  <motion.div key="busy" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }} aria-hidden="true">
                    <i className="alas-wheel-hub-spinner" />
                  </motion.div>
                ) : hubAlert ? (
                  <motion.div key="alert" role="status" initial={{ opacity: 0, y: 4, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.96 }} transition={{ duration: 0.15 }}>
                    <p className="alas-wheel-hub-title is-alert">{hubAlert}</p>
                  </motion.div>
                ) : (
                  <motion.div key="idle" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={{ duration: 0.18 }}>
                    <p className="alas-wheel-hub-title">Gestión de</p>
                    <p className="alas-wheel-hub-title">Logística</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default memo(CircularLauncher)
