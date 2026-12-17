import { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import gsap from 'gsap'
import { getModuleIcon } from '../data/icons'
import { Lock, HardHat } from 'lucide-react'
import { useRevealReady } from '../lib/reveal'

// ── Helpers ───────────────────────────────────────────────────────────────
function getState(m) {
  if (m.is_blocked)          return 'blocked'
  if (m.is_active === false) return 'inactive'
  return 'active'
}
function polar(i, n, r) {
  const a = (i / n) * 2 * Math.PI - Math.PI / 2
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, angle: a }
}

// ── Layout ────────────────────────────────────────────────────────────────
const SIZE     = 680
const CX       = SIZE / 2
const CY       = SIZE / 2
const ORBIT_R  = 258
const HUB_R    = 96
const L_START  = HUB_R + 14
const L_END    = ORBIT_R - 48
const NODE_W   = 120
const BTN_SIZE = 88

// ── Motion ────────────────────────────────────────────────────────────────
// Curvas suaves: arrancan sin tirón y frenan largo, sin rebote.
const SETTLE_EASE = 'power2.out'
// Opacidad de reposo de las conexiones; el hover las lleva a 1.
const LINE_REST_OPACITY = 0.8
const LINE_W = 1.5
// Misma curva que la portada (ease-out cúbico), en formato CSS para WAAPI.
const REVEAL_EASING = 'cubic-bezier(0.33, 1, 0.68, 1)'

// ── Design tokens ─────────────────────────────────────────────────────────
const C = {
  brand:      '#0B5F8D',
  brandDark:  '#08486A',
  border:     'rgba(226,232,240,0.85)',
  borderHov:  'rgba(11,95,141,0.25)',
  text1:      '#1e293b',
  text2:      '#475569',
  text3:      '#94a3b8',
  surface:    '#ffffff',
  surfaceHov: '#f0f7ff',
  danger:     '#ef4444',
}

function lineBaseColor(state) {
  if (state === 'blocked')  return 'rgba(239, 68, 68, 0.35)'
  if (state === 'inactive') return 'rgba(37, 99, 235, 0.22)'
  return 'rgba(11, 95, 141, 0.4)'
}

function nodeStyles(state, hov) {
  const base = {
    borderRadius: '50%', width: BTN_SIZE, height: BTN_SIZE,
    transition: 'none',
    transformOrigin: '50% 50%',
    backfaceVisibility: 'hidden',
    willChange: 'transform, opacity',
  }
  if (state === 'inactive') return {
    ...base,
    // Sin backdrop-filter: con fondos casi opacos el desenfoque no se ve y
    // en GPUs modestas cuesta una pasada extra por botón en cada cuadro.
    background: 'rgba(248, 250, 252, 0.9)',
    border: '1px solid rgba(13, 82, 119, 0.18)',
    boxShadow: '0 4px 16px rgba(13, 82, 119, 0.05)',
    opacity: 0.88,
    cursor: 'not-allowed',
  }
  if (state === 'blocked') return {
    ...base,
    background: 'rgba(255,255,255,0.92)',
    border: '1px solid rgba(13,82,119,0.26)',
    boxShadow: '0 5px 16px rgba(13,82,119,0.08)',
    cursor: 'pointer',
    opacity: 0.78,
  }
  return {
    ...base,
    background: 'rgba(255,255,255,0.96)',
    border: '1.5px solid #0D5277',
    boxShadow: '0 9px 25px rgba(13,82,119,0.18), inset 0 2px 8px rgba(13,82,119,0.04)',
    cursor: 'pointer',
  }
}
function iconColor(state, hov) {
  if (state === 'inactive') return C.text3
  if (state === 'blocked')  return hov ? C.danger : 'rgba(239,68,68,0.70)'
  return hov ? C.brand : '#475569'
}
function labelColor(state, hov) {
  if (state === 'inactive') return C.text3
  if (state === 'blocked')  return 'rgba(239,68,68,0.65)'
  return hov ? C.brand : C.text2
}
// dotStyle removed - replaced by inline pulsing component

export default function CircularLauncher({ modules, onOpen, editMode = false, onOrderChange }) {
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

  // Limpieza del timer al desmontar
  useEffect(() => () => clearTimeout(alertTimer.current), [])

  // ── Refs for GSAP ────────────────────────────────────────────────────────
  const hubRef      = useRef(null)
  const orbitRef    = useRef(null)
  const lineBaseRefs = useRef([])   // solid base lines
  const nodeRefs    = useRef([])    // module node wrappers
  const buttonRefs  = useRef([])    // module button surfaces
  const systemRef   = useRef(null)

  // ── 1. Entrada — una sola composición, sin giros ni rebotes ──────────────
  // El sistema aparece, las conexiones crecen desde el centro y los módulos
  // asientan en cascada. Después de la entrada no queda nada en bucle.
  // Corre en el compositor (Web Animations sobre opacity/transform): no
  // depende del hilo principal, así que no tironea aunque React o los datos
  // estén trabajando al mismo tiempo. Antes era un timeline GSAP que escribía
  // estilos cuadro a cuadro desde JavaScript.
  // useLayoutEffect: dispara antes del paint — evita flash de launcher
  // mientras el loader todavía está activo.
  useLayoutEffect(() => {
    const system = systemRef.current
    if (!modules.length || !system) return undefined

    // ── Mientras el loader siga cubriendo la pantalla, mantener oculto ──
    if (!revealReady) {
      system.style.opacity = '0'
      return () => { system.style.opacity = '' }
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined
    if (typeof system.animate !== 'function') return undefined

    // fill 'backwards': cada pieza queda en su estado inicial durante su
    // demora y, al terminar, vuelve a sus estilos normales (sin dejar nada
    // pegado que choque con los tweens de hover/ocupado/edición).
    const animations = []
    const run = (el, keyframes, delay, duration) => {
      if (!el) return
      animations.push(el.animate(keyframes, { delay: delay * 1000, duration: duration * 1000, easing: REVEAL_EASING, fill: 'backwards' }))
    }
    run(system, [{ opacity: 0, transform: 'scale(0.975)' }, { opacity: 1, transform: 'none' }], 0.25, 1.1)
    run(hubRef.current, [{ opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'none' }], 0.3, 1.1)
    run(orbitRef.current, [{ opacity: 0 }, { opacity: 1 }], 0.4, 1.4)
    lineBaseRefs.current.forEach((line, i) => {
      if (!line) return
      const rotate = `rotate(${line.dataset.angle}rad)`
      run(line, [{ transform: `${rotate} scaleX(0)` }, { transform: `${rotate} scaleX(1)` }], 0.55 + i * 0.08, 0.9)
    })
    nodeRefs.current.forEach((node, i) => {
      run(node, [{ opacity: 0, transform: 'translate3d(0, 12px, 0) scale(0.96)' }, { opacity: 1, transform: 'none' }], 0.65 + i * 0.08, 0.95)
    })
    return () => animations.forEach((animation) => animation.cancel())
  }, [modules.length, revealReady]) // eslint-disable-line



  // ── 2. Ocupado — el módulo elegido queda al frente, el resto se aquieta ──
  useEffect(() => {
    if (busyKey) {
      wasBusy.current = true
      nodeRefs.current.forEach((el, i) => {
        if (!el) return
        gsap.to(el, {
          autoAlpha: modules[i]?.key === busyKey ? 1 : 0.35,
          duration: 0.5, ease: SETTLE_EASE, overwrite: 'auto',
        })
      })
      lineBaseRefs.current.forEach((el, i) => {
        if (!el) return
        gsap.to(el, {
          opacity: modules[i]?.key === busyKey ? 1 : 0.15,
          duration: 0.5, ease: SETTLE_EASE, overwrite: 'auto',
        })
      })
      return
    }
    // Solo resetear si realmente hubo un estado busy previo: en el mount
    // inicial no hay que tocar los tweens de la entrada.
    if (!wasBusy.current) return
    wasBusy.current = false
    gsap.to(nodeRefs.current.filter(Boolean), {
      autoAlpha: 1, duration: 0.4, ease: SETTLE_EASE, overwrite: 'auto',
    })
    gsap.to(lineBaseRefs.current.filter(Boolean), {
      opacity: LINE_REST_OPACITY, duration: 0.4, ease: SETTLE_EASE, overwrite: 'auto',
    })
  }, [busyKey, modules])

  // ── Modo edición — arrastrar para intercambiar ───────────────────────────
  // Sin bamboleo: el borde ámbar ya indica que se puede mover.
  useEffect(() => {
    // Saltear el mount inicial: editMode=false en mount mataría los tweens
    // de la entrada con gsap.killTweensOf, dejando los nodos invisibles.
    if (!editModeDidMount.current) {
      editModeDidMount.current = true
      return
    }
    if (editMode) setEditOrder([...modules])
    dragRef.current = null
    setDragVisual(null)
    nodeRefs.current.filter(Boolean).forEach(el => {
      gsap.killTweensOf(el)
      gsap.to(el, { x: 0, y: 0, scale: 1, autoAlpha: 1, duration: 0.25, ease: SETTLE_EASE })
    })
  }, [editMode]) // eslint-disable-line

  useEffect(() => {
    if (editMode && onOrderChange && editOrder.length) onOrderChange(editOrder)
  }, [editOrder]) // eslint-disable-line

  const handleEditDragStart = useCallback((e, key) => {
    e.stopPropagation()
    const slotIdx = editOrder.findIndex(m => m.key === key)
    const el = nodeByKey.current[key]
    if (!el || slotIdx < 0) return
    dragRef.current = { key, startSlot: slotIdx, targetSlot: slotIdx, pStartX: e.clientX, pStartY: e.clientY, el }
    gsap.to(el, { scale: 1.06, duration: 0.18, ease: SETTLE_EASE, overwrite: 'auto' })
  }, [editOrder])

  const handleEditDragMove = useCallback((e) => {
    if (!dragRef.current) return
    const dr = dragRef.current
    const n = editOrder.length
    const dx = e.clientX - dr.pStartX
    const dy = e.clientY - dr.pStartY
    gsap.set(dr.el, { x: dx, y: dy })

    const sp = polar(dr.startSlot, n, ORBIT_R)
    const cx = sp.x + dx, cy = sp.y + dy
    let nearest = dr.startSlot, minDist = Infinity
    for (let j = 0; j < n; j++) {
      const p = polar(j, n, ORBIT_R)
      const d = Math.hypot(cx - p.x, cy - p.y)
      if (d < minDist) { minDist = d; nearest = j }
    }
    if (nearest !== dr.targetSlot) {
      dr.targetSlot = nearest
      setDragVisual({ dragKey: dr.key, targetSlot: nearest })
    }
  }, [editOrder])

  const handleEditDragEnd = useCallback(() => {
    if (!dragRef.current) return
    const dr = dragRef.current
    const n = editOrder.length

    if (dr.targetSlot !== dr.startSlot) {
      const newOrder = [...editOrder]
      const dragged   = newOrder[dr.startSlot]
      const displaced = newOrder[dr.targetSlot]
      newOrder[dr.startSlot] = displaced
      newOrder[dr.targetSlot] = dragged

      const posS = polar(dr.startSlot, n, ORBIT_R)
      const posT = polar(dr.targetSlot, n, ORBIT_R)
      const dispEl = nodeByKey.current[displaced.key]

      let done = 0
      const onDone = () => {
        if (++done < 2) return
        gsap.set(dr.el, { clearProps: 'x,y,scale' })
        if (dispEl) gsap.set(dispEl, { clearProps: 'x,y' })
        setEditOrder(newOrder)
        dragRef.current = null
        setDragVisual(null)
      }

      gsap.to(dr.el, { x: posT.x - posS.x, y: posT.y - posS.y, scale: 1, duration: 0.4, ease: SETTLE_EASE, onComplete: onDone })
      if (dispEl) {
        gsap.to(dispEl, { x: posS.x - posT.x, y: posS.y - posT.y, duration: 0.4, ease: SETTLE_EASE, onComplete: onDone })
      } else { onDone() }
    } else {
      gsap.to(dr.el, { x: 0, y: 0, scale: 1, duration: 0.32, ease: SETTLE_EASE })
      dragRef.current = null
      setDragVisual(null)
    }
  }, [editOrder])

  // ── Hover — leve elevación, anillo de marca y la conexión se enciende ────
  const animateModuleHover = useCallback((moduleIndex, module, on) => {
    if (getState(module) !== 'active') return

    const buttonEl = buttonRefs.current[moduleIndex]
    const nodeEl   = nodeRefs.current[moduleIndex]
    if (nodeEl) gsap.set(nodeEl, { zIndex: on ? 32 : 20 })
    if (!buttonEl) return

    // Transform del botón: composited, sin paint.
    gsap.to(buttonEl, {
      scale: on ? 1.05 : 1,
      y: on ? -2 : 0,
      duration: on ? 0.42 : 0.36,
      ease: SETTLE_EASE,
      overwrite: 'auto',
      force3D: true,
    })

    // Overlay de hover: solo opacity (compositor), cero paint por cuadro.
    const overlayEl = buttonEl.querySelector('[data-hover-overlay]')
    if (overlayEl) {
      gsap.to(overlayEl, { opacity: on ? 1 : 0, duration: on ? 0.36 : 0.3, ease: 'power2.out', overwrite: 'auto' })
    }

    // Colores icon/label: CSS transition, un paint al cambiar.
    const iconEl  = nodeEl?.querySelector('[data-module-icon]')
    const labelEl = nodeEl?.querySelector('[data-module-label]')
    if (iconEl)  iconEl.style.color  = on ? C.brand : '#475569'
    if (labelEl) labelEl.style.color = on ? C.brand : C.text2

    const lineBaseEl = lineBaseRefs.current[moduleIndex]
    if (lineBaseEl) {
      gsap.to(lineBaseEl, { opacity: on ? 1 : LINE_REST_OPACITY, duration: 0.36, ease: 'power2.out', overwrite: 'auto' })
    }
  }, [])

  const handleClick = async (m) => {
    const state = getState(m)
    const idx = modules.findIndex(mod => mod.key === m.key)
    const buttonEl = buttonRefs.current[idx]
    if (state === 'blocked') {
      if (buttonEl) {
        // Negación corta y amortiguada, sin rebote elástico.
        gsap.killTweensOf(buttonEl, 'x')
        gsap.to(buttonEl, {
          keyframes: { x: [0, -5, 4, -2, 0], easeEach: 'power1.inOut' },
          duration: 0.34,
          ease: 'none',
          clearProps: 'x',
        })
      }
      triggerHubAlert('Sin permiso')
      return
    }
    if (state !== 'active') return
    if (buttonEl) {
      gsap.timeline({ overwrite: 'auto' })
        .to(buttonEl, { scale: 0.97, duration: 0.12, ease: 'power1.out' })
        .to(buttonEl, { scale: 1.05, duration: 0.45, ease: SETTLE_EASE })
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

  // El hub tenía tamaño fijo y sólo se achicaba por ancho en un breakpoint.
  // Lo que en realidad lo recorta es el ALTO: con 8 módulos, a 1280x720 los
  // nodos de abajo se salían. Acá se mide el espacio real y se escala por el
  // lado que falte. Las etiquetas sobresalen del círculo, por eso NECESARIO_ALTO
  // es mayor que SIZE.
  const NECESARIO_ANCHO = SIZE + 48
  const NECESARIO_ALTO  = SIZE + 132
  const ajusteRef = useRef(null)
  const [ajuste, setAjuste] = useState(1)
  useLayoutEffect(() => {
    const caja = ajusteRef.current?.parentElement
    if (!caja || typeof ResizeObserver === 'undefined') return
    const medir = () => {
      const r = caja.getBoundingClientRect()
      if (!r.width || !r.height) return
      const s = Math.min(1, r.width / NECESARIO_ANCHO, r.height / NECESARIO_ALTO)
      setAjuste(Math.max(0.5, Math.round(s * 1000) / 1000))
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(caja)
    return () => ro.disconnect()
  }, [])

  // ── Render ────────────────────────────────────────────────────────────────
  const displayModules = editMode ? (editOrder.length ? editOrder : modules) : modules

  return (
    <div
      ref={ajusteRef}
      className="grid place-items-center select-none"
      style={{ position: 'absolute', left: '50%', top: '50%', width: SIZE, height: SIZE, transform: `translate(-50%, -50%) scale(${ajuste})`, transformOrigin: 'center center', transition: 'transform 220ms ease' }}
      onPointerMove={editMode ? handleEditDragMove : undefined}
      onPointerUp={editMode ? handleEditDragEnd : undefined}
      onPointerLeave={editMode ? handleEditDragEnd : undefined}
    >
      {/* System wrapper */}
      <div
        ref={systemRef}
        className="grid place-items-center"
        style={{ position: 'absolute', inset: 0, willChange: 'transform, opacity' }}
      >

      {/* ── Órbita: su propia capa, así su fundido no repinta nada más ── */}
      <svg
        ref={orbitRef}
        className="absolute inset-0 pointer-events-none overflow-visible"
        width={SIZE} height={SIZE}
        style={{ willChange: 'opacity' }}
        aria-hidden="true"
      >
        <circle
          cx={CX} cy={CY} r={ORBIT_R}
          fill="none"
          stroke="rgba(203,213,225,0.5)"
          strokeWidth="1"
          strokeDasharray="3 16"
        />
      </svg>

      {/* Target slot ring — edit mode drag feedback */}
      {editMode && dragVisual && dragVisual.targetSlot !== editOrder.findIndex(m => m.key === dragVisual.dragKey) && (() => {
        const n = displayModules.length
        const pos = polar(dragVisual.targetSlot, n, ORBIT_R)
        return (
          <svg className="absolute inset-0 pointer-events-none overflow-visible" width={SIZE} height={SIZE} aria-hidden="true">
            <circle
              cx={CX + pos.x} cy={CY + pos.y} r={BTN_SIZE / 2 + 10}
              fill="rgba(11,95,141,0.07)"
              stroke="rgba(11,95,141,0.50)"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
          </svg>
        )
      })()}

      {/* ── Conexiones ───────────────────────────────────────────────────
          Cada una es una capa propia (div girado). Crecer en la entrada
          (scaleX) y encenderse en hover (opacity) lo resuelve el compositor,
          sin repintar el SVG entero en cada cuadro como antes. */}
      {displayModules.map((m, i) => {
        const { angle } = polar(i, displayModules.length, ORBIT_R)
        const state = getState(m)
        return (
          <div
            key={`line-${m.key}`}
            ref={el => { lineBaseRefs.current[i] = el }}
            data-angle={angle}
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: CX + Math.cos(angle) * L_START,
              top: CY + Math.sin(angle) * L_START - LINE_W / 2,
              width: L_END - L_START,
              height: LINE_W,
              borderRadius: LINE_W,
              background: lineBaseColor(state),
              transform: `rotate(${angle}rad)`,
              transformOrigin: '0 50%',
              opacity: LINE_REST_OPACITY,
              pointerEvents: 'none',
              willChange: 'transform, opacity',
            }}
          />
        )
      })}

      {/* ── Hub central ──────────────────────────────────────────────── */}
      {/* GSAP maneja solo la entrada; después queda quieto */}
      <div
        ref={hubRef}
        className="absolute z-10 rounded-full grid place-items-center cursor-default"
        style={{
          width: HUB_R * 2, height: HUB_R * 2,
          willChange: 'transform, opacity',
        }}
      >
        {/* Hub surface */}
        <div className="absolute inset-0 rounded-full" style={{
          background: 'linear-gradient(160deg, #ffffff, #eef4fb)',
          border: '1px solid rgba(255,255,255,0.90)',
          boxShadow: '0 18px 48px -16px rgba(30,42,71,0.34), 0 4px 20px rgba(11,95,141,0.07), inset 0 2px 0 #fff',
        }} />

        {/* Halo suave y quieto */}
        <div className="absolute rounded-full pointer-events-none" style={{
          inset: -2,
          boxShadow: '0 6px 28px rgba(11,95,141,0.13), 0 2px 8px rgba(15,23,42,0.06), 0 0 0 5px rgba(11,95,141,0.035)',
          opacity: 0.7,
        }} />

        {/* Specular */}
        <div className="absolute inset-0 rounded-full overflow-hidden pointer-events-none">
          <div style={{
            position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)',
            width: '55%', height: '1px',
            background: 'linear-gradient(to right, transparent, rgba(255,255,255,1), transparent)',
          }} />
        </div>

        {/* Logo de marca de agua */}
        <img
          src="/logo-icon-256.png"
          alt="" aria-hidden
          style={{
            position: 'absolute', width: '62%', height: 'auto',
            opacity: 0.07, filter: 'grayscale(1) brightness(0)',
            pointerEvents: 'none', userSelect: 'none',
          }}
        />

        {/* Hub text */}
        <div className="relative z-10 text-center px-5" style={{ lineHeight: 1.3, minHeight: 28 }}>
          <AnimatePresence mode="wait">
            {editMode ? (
              <motion.div key="edit"
                initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.2 }}
              >
                <p style={{ fontFamily: '"Sora", system-ui, sans-serif', fontWeight: 700, fontSize: '12px', letterSpacing: '0.12em', textTransform: 'uppercase', color: C.brand, margin: 0 }}>
                  EDITANDO
                </p>
                <p style={{ fontFamily: '"Inter", system-ui, sans-serif', fontSize: '11px', color: C.text3, margin: '4px 0 0', letterSpacing: '0.01em' }}>
                  arrastrá módulos
                </p>
              </motion.div>
            ) : busyKey ? (
              <motion.div
                key="busy"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.18 }}
                aria-hidden="true"
                style={{
                  width: 38,
                  height: 22,
                  display: 'grid',
                  placeItems: 'center',
                  margin: '0 auto',
                }}
              >
                <div
                  className="animate-spin"
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    border: '2px solid rgba(11,95,141,0.14)',
                    borderTopColor: '#0B5F8D',
                  }}
                />
              </motion.div>
            ) : hubAlert ? (
              <motion.div
                key="alert"
                initial={{ opacity: 0, y: 5, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -5, scale: 0.95 }}
                transition={{ duration: 0.15 }}
              >
                <p style={{
                  fontFamily: '"Sora", system-ui, sans-serif',
                  fontWeight: 700, fontSize: '10px',
                  letterSpacing: '0.08em', textTransform: 'uppercase',
                  color: '#dc2626',
                  margin: 0,
                }}>{hubAlert}</p>
              </motion.div>
            ) : (
              <motion.div
                key="idle"
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 5 }}
                transition={{ duration: 0.18 }}
              >
                {['Gestión de', 'Logística'].map(line => (
                  <p key={line} style={{
                    fontFamily: '"Sora", system-ui, sans-serif',
                    fontWeight: 600, fontSize: '10px',
                    letterSpacing: '0.16em', textTransform: 'uppercase',
                    color: '#64748b',
                    margin: 0,
                  }}>{line}</p>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* ── Módulos ──────────────────────────────────────────────────── */}
      {displayModules.map((m, i) => {
        const { x, y } = polar(i, displayModules.length, ORBIT_R)
        const state      = getState(m)
        const Icon       = getModuleIcon(m.key)
        const isBusy     = !editMode && busyKey === m.key
        const isHov      = false
        const isActive   = state === 'active'
        const isDragging = editMode && dragVisual?.dragKey === m.key
        const isTarget   = editMode && dragVisual && dragVisual.targetSlot === i && !isDragging

        return (
          <div
            key={m.key}
            ref={el => { nodeRefs.current[i] = el; nodeByKey.current[m.key] = el }}
            className="absolute z-20 flex flex-col items-center"
            style={{
              left: `calc(50% + ${x - NODE_W / 2}px)`,
              top:  `calc(50% + ${y - BTN_SIZE / 2 - 8}px)`,
              width: NODE_W,
              height: BTN_SIZE + 56,
              paddingTop: 8,
              boxSizing: 'border-box',
              gap: 8,
              zIndex: isDragging ? 50 : 20,
              willChange: 'transform, opacity',
              cursor: editMode ? (isDragging ? 'grabbing' : 'grab') : undefined,
            }}
            onPointerEnter={() => !editMode && isActive && !isBusy && animateModuleHover(i, m, true)}
            onPointerLeave={() => !editMode && animateModuleHover(i, m, false)}
            onPointerDown={editMode ? (e => handleEditDragStart(e, m.key)) : undefined}
            data-tip={editMode || isBusy ? undefined : isActive ? 'Abrir en una pestaña' : state === 'blocked' ? 'Sin permiso de acceso' : 'En desarrollo'}
          >
            {/* Button surface: GSAP animates hover zoom without moving the hitbox */}
            <button
              ref={el => { buttonRefs.current[i] = el }}
              onClick={() => !editMode && handleClick(m)}
              aria-label={isActive ? `Abrir ${m.name} en una pestaña de ALAS` : `${m.name}: ${state === 'blocked' ? 'sin permiso' : 'en desarrollo'}`}
              disabled={!editMode && (state === 'inactive' || isBusy)}
              className="relative grid place-items-center flex-shrink-0"
              style={{
                ...nodeStyles(state, isHov),
                ...(editMode && !isTarget && !isDragging ? {
                  background:  'rgba(255,251,235,0.88)',
                  border:      '1px solid rgba(245,158,11,0.45)',
                  boxShadow:   '0 0 0 1.5px rgba(245,158,11,0.30), 0 6px 20px rgba(245,158,11,0.10), inset 0 1px 0 rgba(255,255,255,0.9)',
                } : {}),
                ...(isTarget ? {
                  background:  'rgba(240,247,255,0.92)',
                  border:      '1px solid rgba(11,95,141,0.40)',
                  boxShadow:   '0 0 0 2.5px rgba(11,95,141,0.55), 0 8px 24px rgba(11,95,141,0.18)',
                } : {}),
                ...(isDragging ? {
                  background:  'rgba(255,251,235,0.97)',
                  border:      '1px solid rgba(245,158,11,0.65)',
                  boxShadow:   '0 0 0 2px rgba(245,158,11,0.50), 0 20px 52px rgba(245,158,11,0.22), 0 4px 14px rgba(245,158,11,0.14)',
                } : {}),
              }}
            >
              {/* Hover overlay — visual hover baked in, solo opacity cambia (compositor) */}
              {state === 'active' && (
                <div
                  data-hover-overlay
                  style={{
                    position: 'absolute', inset: 0, borderRadius: '50%',
                    background: '#f0f7ff',
                    boxShadow: '0 16px 36px rgba(11,95,141,0.15), 0 0 0 2px #0B5F8D, 0 0 0 5px rgba(11,95,141,0.08)',
                    opacity: 0,
                    pointerEvents: 'none',
                    willChange: 'opacity',
                  }}
                />
              )}
              {/* Punto de estado */}
              <div style={{
                position: 'absolute', top: 8, right: 8,
                width: 6, height: 6,
                pointerEvents: 'none',
              }}>
                <span style={{
                  position: 'absolute', inset: 0,
                  borderRadius: '50%',
                  background: state === 'active' ? '#10b981' : state === 'inactive' ? '#2563EB' : '#ef4444',
                  boxShadow: state === 'active'
                    ? '0 0 5px rgba(16, 185, 129, 0.45)'
                    : state === 'inactive'
                    ? '0 0 5px rgba(37, 99, 235, 0.45)'
                    : '0 0 5px rgba(239, 68, 68, 0.4)',
                  pointerEvents: 'none',
                }} />
              </div>

              {/* Ícono */}
              <div style={{
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
              }}>
                {state === 'inactive' ? (
                  <>
                    <HardHat data-module-icon style={{
                      width: 24, height: 24,
                      color: '#2563EB',
                      flexShrink: 0,
                    }} />
                    <span style={{
                      fontSize: '8.5px',
                      fontWeight: 600,
                      letterSpacing: '0.06em',
                      color: '#2563EB',
                      fontFamily: '"Inter", system-ui, sans-serif',
                      textTransform: 'uppercase',
                      opacity: 0.85,
                    }}>Trabajando...</span>
                  </>
                ) : (
                  <Icon data-module-icon style={{
                    width: 26, height: 26,
                    color: iconColor(state, isHov),
                    transition: 'color 220ms ease',
                    flexShrink: 0,
                    filter: state === 'blocked' ? 'grayscale(100%) opacity(0.35)' : 'none',
                  }} />
                )}
              </div>

              {/* Locked overlay lock icon */}
              {state === 'blocked' && (
                <div style={{
                  position: 'absolute', bottom: 5, right: 5,
                  width: 17, height: 17, borderRadius: '50%',
                  background: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  display: 'grid', placeItems: 'center',
                }}>
                  <Lock style={{ width: 8, height: 8, color: '#ef4444' }} />
                </div>
              )}

              {/* Busy spinner */}
              {isBusy && (
                <div className="absolute inset-0 grid place-items-center" style={{
                  borderRadius: '50%',
                  background: 'rgba(255,255,255,0.94)',
                }}>
                  <div className="animate-spin rounded-full border-2" style={{
                    width: 16, height: 16,
                    borderColor: 'rgba(11,95,141,0.15)',
                    borderTopColor: '#0B5F8D',
                  }} />
                </div>
              )}
            </button>



            {/* Label */}
            <span data-module-label style={{
              fontSize: '11.5px', fontWeight: 500, letterSpacing: '-0.01em',
              fontFamily: '"Inter", system-ui, sans-serif',
              color: labelColor(state, isHov),
              transition: 'color 220ms ease',
              textAlign: 'center', whiteSpace: 'normal', lineHeight: 1.35,
              width: NODE_W,
              display: '-webkit-box',
              WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}>
              {m.name}
            </span>
          </div>
        )
      })}

      </div>{/* /systemRef */}
    </div>
  )
}
