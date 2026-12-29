import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import gsap from 'gsap'
import { Flip } from 'gsap/Flip'
import { AlertCircle, Home, Plus, RotateCw, X } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { MODULE_VIEWS, useModules } from '../hooks/useModules'
import { getModuleIcon } from '../data/icons'
import CircularLauncher, { WHEEL_SPACE } from '../components/CircularLauncher'
import ModuleGrid from '../components/ModuleGrid'
import LauncherHello from '../components/LauncherHello'
import { WaveBottom, WaveTop } from '../components/LauncherWaves'
import CommandPalette from '../components/CommandPalette'
import MobileHub from '../components/MobileHub'
import ProjectsSidebar from '../components/ProjectsSidebar'
import LauncherDespedida from '../components/LauncherDespedida'
import { SOFT_EASE, SOFT_GSAP, useRevealReady } from '../lib/reveal'
import { cargarPanelAdmin, marcarPasoDesdeLauncher } from '../lib/panelAdmin'
import { getPrefs, usePrefs } from '../lib/prefs'
import { useNavigate } from 'react-router-dom'

const EASE = [0.16, 1, 0.3, 1]
gsap.registerPlugin(Flip)

// El saludo cambia con la hora del equipo del usuario.
export function saludoDeLaHora(d = new Date()) {
  const h = d.getHours()
  if (h >= 5  && h < 12) return 'Buen día'
  if (h >= 12 && h < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

export const ROLE_LABEL = {
  admin: 'Administrador',
  supervisor: 'Supervisor',
  operador: 'Operador',
  registro: 'Registro',
  calendario: 'Calendario',
  acuses: 'Acuses',
  'proveedor-bg': 'Proveedor BG',
  invitado: 'Invitado',
}

// Por debajo de esta escala la letra de la rueda queda chica: se muestran tarjetas.
const WHEEL_MIN_SCALE = 0.75

// ¿Entra la rueda en el escenario a una escala legible? Mide igual que la rueda
// (alto del escenario y ancho libre entre el saludo y el panel lateral).
// También da el margen derecho de la grilla para no quedar debajo del panel
// (el panel es fijo a la derecha; offsetWidth no cambia con su animación).
function useWheelFits(stageRef, reserveX, enabled, panelOpen) {
  const [fit, setFit] = useState({ fits: true, gridRight: 32 })
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!enabled || !stage || typeof ResizeObserver === 'undefined') return undefined
    const medir = () => {
      const r = stage.getBoundingClientRect()
      if (!r.width || !r.height) return
      const s = Math.min(1, (r.width - 2 * reserveX) / WHEEL_SPACE, r.height / WHEEL_SPACE)
      const panel = panelOpen ? document.querySelector('.launcher-side-panel') : null
      const panelLeft = panel ? window.innerWidth - panel.offsetWidth : Infinity
      const gridRight = Math.round(Math.max(32, r.right - panelLeft + 24))
      setFit((prev) => (prev.fits === (s >= WHEEL_MIN_SCALE) && prev.gridRight === gridRight
        ? prev
        : { fits: s >= WHEEL_MIN_SCALE, gridRight }))
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(stage)
    return () => ro.disconnect()
  }, [stageRef, reserveX, enabled, panelOpen])
  return fit
}

function useIsMobile(breakpoint = 820) {
  const [isMobile, setIsMobile] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia(`(max-width:${breakpoint}px)`).matches
  ))

  useEffect(() => {
    const query = window.matchMedia(`(max-width:${breakpoint}px)`)
    const update = () => setIsMobile(query.matches)
    query.addEventListener ? query.addEventListener('change', update) : query.addListener(update)
    return () => {
      query.removeEventListener ? query.removeEventListener('change', update) : query.removeListener(update)
    }
  }, [breakpoint])

  return isMobile
}

const orderKey = (userId) => `alas.hub.order.${userId}`
// Misma clave que borra signOut() en lib/AuthContext.jsx al cerrar sesión.
const workspaceSessionKey = (userId) => `alas.workspace.tabs.${userId}`

function loadWorkspaceSession(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(workspaceSessionKey(userId)) ?? 'null')
    if (!Array.isArray(saved?.keys)) return null
    return { keys: saved.keys.filter((key) => typeof key === 'string'), active: saved.active }
  } catch {
    return null
  }
}

function saveWorkspaceSession(userId, session) {
  try {
    localStorage.setItem(workspaceSessionKey(userId), JSON.stringify(session))
  } catch {
    // Sin almacenamiento solo se pierde la restauración, no la navegación.
  }
}

export function loadOrder(userId) {
  try {
    return JSON.parse(localStorage.getItem(orderKey(userId)) ?? 'null')
  } catch {
    return null
  }
}

function saveOrder(userId, keys) {
  try {
    localStorage.setItem(orderKey(userId), JSON.stringify(keys))
  } catch {
    // La navegación no depende del orden visual guardado.
  }
}

function groupByState(modules) {
  const active = modules.filter((module) => !module.is_blocked && module.is_active !== false)
  const blocked = modules.filter((module) => module.is_blocked)
  const inactive = modules.filter((module) => module.is_active === false)
  return [...active, ...blocked, ...inactive]
}

export function applyOrder(modules, savedKeys) {
  if (!savedKeys?.length) return groupByState(modules)
  const moduleByKey = Object.fromEntries(modules.map((module) => [module.key, module]))
  const ordered = savedKeys.filter((key) => moduleByKey[key]).map((key) => moduleByKey[key])
  const remaining = groupByState(modules.filter((module) => !savedKeys.includes(module.key)))
  return [...ordered, ...remaining]
}

// Resorte del indicador de pestaña activa: amortiguación crítica (llega sin
// rebotar) en ~0,4 s. Se integra en pasos chicos para que sea igual a 60 o 144 Hz.
const INDICATOR_STIFFNESS = 300
const INDICATOR_DAMPING = 2 * Math.sqrt(INDICATOR_STIFFNESS)
const TAB_GAP = 4
const SLOW_LOAD_MS = 15000
// Con el loader del módulo a la vista (ya cargó y arma sus datos) se espera
// más, y cada aviso de avance del módulo vuelve a contar desde cero.
const SLOW_MODULE_MS = 45000
// Sondeo de alcance del servidor del módulo (ver probeModuleTab).
const PROBE_TIMEOUT_MS = 12000
const OFFLINE_TEXT = 'Sin conexión a internet. Revisá la red y tocá Reintentar.'
const UNREACHABLE_TEXT = 'No se pudo conectar con el módulo. Revisá la conexión y tocá Reintentar.'

const TAB_STATUS_TEXT = {
  idle: 'Preparando…',
  preparing: 'Verificando acceso…',
  loading: 'Cargando módulo…',
}

// Mismo loader redondo con el logo de ALAS que la entrada al launcher
// (AlasTransitionLoader), en tamaño de pestaña. Entra el centro y después el
// arco; al estar listo el módulo se aleja el centro y luego se disuelve el
// fondo sobre el iframe, que ya está pintado debajo: sin cortes.
const LOADER_VARIANTS = {
  initial: { opacity: 1 },
  enter: { opacity: 1 },
  // Sale un poco después que el loader del módulo (que corre en el iframe y
  // arranca algo más tarde): así el fondo del módulo nunca queda a la vista.
  exit: { opacity: 0, transition: { duration: 0.55, delay: 0.3, ease: [0.37, 0, 0.63, 1] } },
}
const LOADER_STAGE_VARIANTS = {
  initial: { opacity: 0, scale: 0.92, y: 10 },
  enter: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1] } },
  exit: { opacity: 0, scale: 0.97, y: 0, transition: { duration: 0.4, ease: [0.37, 0, 0.63, 1] } },
}
// Módulos con alas-loader.js: su loader (igual a este, con el arco en la misma
// fase) carga debajo. La pestaña se queda arriba, con su fondo, mostrando el
// texto del módulo, hasta que este avisa que terminó (hidden) o falló (error):
// ahí los dos salen juntos y no se ve el fondo del módulo a mitad de camino.

// Fase de la estela y del destello atada al reloj de pared (Date.now()).
// alas-loader.js hace lo mismo dentro del módulo: giran a la par y el relevo no
// se ve. Las entradas (una sola vez) no se tocan; con finishIntro (la pestaña
// volvió a verse) se dan por terminadas.
function syncRingClock(node, finishIntro = false) {
  if (!node?.getAnimations) return
  const now = Date.now()
  for (const anim of node.getAnimations({ subtree: true })) {
    const effect = anim.effect
    const timing = effect?.getComputedTiming?.()
    if (timing && timing.iterations !== Infinity) {
      if (finishIntro) { try { anim.finish() } catch { /* ya terminó */ } }
      continue
    }
    const duration = Number(timing?.duration)
    if (!(duration > 0) || !Number.isFinite(duration)) continue
    const period = duration * (/alternate/.test(effect.getTiming().direction || '') ? 2 : 1)
    try { anim.currentTime = now % period } catch { /* sin sincronizar */ }
  }
}

// movil: encuadre y onda para la pantalla del celular (también la usa VistaMovil.jsx).
export function ModuleLoader({ tab, visible, onRetry, reduceMotion, movil = false }) {
  const [slow, setSlow] = useState(false)
  const ringRef = useRef(null)
  const introRef = useRef(false)
  // Ids propios para los degradados de la onda (puede haber varios cargadores a la vez).
  const waveId = `-loader-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const isError = tab.status === 'error'
  // Iframe cargado pero el módulo sigue con su loader: se muestra su texto.
  const waitingModule = tab.status === 'ready' && Boolean(tab.moduleLoader)

  // En segundo plano las animaciones CSS quedan detenidas: se ponen en hora.
  useLayoutEffect(() => {
    if (!visible) return
    syncRingClock(ringRef.current, introRef.current)
    introRef.current = true
  }, [visible, isError])

  useEffect(() => {
    setSlow(false)
    if (isError) return undefined
    const timer = setTimeout(() => setSlow(true), waitingModule ? SLOW_MODULE_MS : SLOW_LOAD_MS)
    return () => clearTimeout(timer)
  }, [tab.status, isError, waitingModule, tab.moduleMessage])

  // También cuando el módulo se quedó trabado en su propio loader (nunca avisó que terminó).
  const canRetry = isError || (slow && (tab.status === 'loading' || waitingModule))
  const message = isError
    ? (tab.error || 'No se pudo abrir el módulo')
    : slow ? 'Está tardando más de lo normal'
      : waitingModule ? (tab.moduleMessage || TAB_STATUS_TEXT.loading)
        : (TAB_STATUS_TEXT[tab.status] || TAB_STATUS_TEXT.loading)
  const still = reduceMotion ? { initial: false, transition: { duration: 0 } } : {}

  return (
    <motion.div
      className={`launcher-module-loader${isError ? ' is-error' : ''}${movil ? ' is-movil' : ''}`}
      role="status"
      aria-live="polite"
      variants={LOADER_VARIANTS}
      initial="initial"
      animate="enter"
      exit="exit"
      {...still}
    >
      {/* Mismo fondo que la portada: foto aérea del predio y onda azul. Decorativo. */}
      <div className="launcher-module-loader-bg" aria-hidden="true">
        <div className="launcher-module-loader-photo"><img src="/predio-alas.webp" alt="" decoding="async" /></div>
        <WaveBottom idSuffix={waveId} />
      </div>
      <motion.div
        className="launcher-module-loader-stage"
        variants={LOADER_STAGE_VARIANTS}
        {...still}
      >
        <div className="alas-ring-loader" aria-hidden="true" ref={ringRef}>
          <span className="alas-ring-loader-halo" />
          <svg viewBox="0 0 184 184">
            <circle className="alas-ring-loader-track" cx="92" cy="92" r="77" pathLength="100" transform="rotate(-90 92 92)" />
          </svg>
          {!isError && (
            <span className="alas-ring-loader-arc"><span className="alas-ring-loader-comet" /><span className="alas-ring-loader-head" /></span>
          )}
          <div className="alas-ring-loader-hub">
            {isError
              ? <AlertCircle className="alas-ring-loader-alert" />
              : <><img src="/logo-icon-256.png" alt="" draggable="false" /><span className="alas-ring-loader-shine"><i /></span></>}
          </div>
        </div>
        <strong>{tab.title}</strong>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={message}
            initial={reduceMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: [0.37, 0, 0.63, 1] }}
          >
            {message}
          </motion.span>
        </AnimatePresence>
        {canRetry && (
          <motion.button
            type="button"
            onClick={onRetry}
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          >
            <RotateCw aria-hidden="true" />
            Reintentar
          </motion.button>
        )}
      </motion.div>
    </motion.div>
  )
}

export default function Launcher() {
  const { profile, loading: authLoading, signOut, stopEntry } = useAuth()
  const { modules, loading: modulesLoading, openModule } = useModules()
  const isMobile = useIsMobile()
  // Ventanas angostas: el panel lateral se angosta (index.css) y la rueda le deja ese lugar.
  const isNarrow = useIsMobile(1280)
  const reduceMotion = useReducedMotion()
  // Señal única de revelado: la portada entra cuando el loader empieza a irse.
  const revealReady = useRevealReady()

  const [isExiting, setIsExiting] = useState(false)
  // Despedida: 'entra' mientras se muestra "Hasta luego", 'fuera' justo antes del relevo.
  const [despedida, setDespedida] = useState('entra')
  const saliendoRef = useRef(false)
  /* Salir: el launcher se aleja, entra la despedida y el aviso al servidor
     corre en paralelo. La sesión se borra cuando terminan los dos, y el
     guardia lleva directo a "Selecciona tu cuenta" (mismo fondo). */
  const salir = useCallback(() => {
    if (saliendoRef.current) return
    saliendoRef.current = true
    setIsExiting(true)
    const espera = reduceMotion
      ? Promise.resolve()
      : new Promise((r) => setTimeout(r, 1100))
        .then(() => { setDespedida('fuera'); return new Promise((r) => setTimeout(r, 250)) })
    signOut({ despuesDe: espera })
  }, [reduceMotion, signOut])

  /* Ir al Panel de administración: la portada se retira (rueda hacia atrás,
     saludo hacia arriba, panel lateral a la derecha, fondo que se apaga)
     mientras se termina de bajar el panel; recién entonces cambia la ruta y
     el panel arma su propia entrada sobre el mismo celeste. */
  const navigate = useNavigate()
  const yendoAlAdminRef = useRef(false)
  const irAlAdmin = useCallback((e) => {
    stopEntry()
    // Ctrl/Cmd/Shift o botón del medio: que el navegador abra otra pestaña como siempre.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    if (yendoAlAdminRef.current) return
    yendoAlAdminRef.current = true
    const panel = cargarPanelAdmin().catch(() => {})
    const raiz = document.querySelector('.launcher-workspace')
    if (reduceMotion || !raiz) { panel.then(() => navigate('/admin')); return }
    const q = gsap.utils.selector(raiz)
    raiz.style.pointerEvents = 'none'
    const rueda = q('.launcher-orbit-stage')
    const arriba = q('.launcher-hello, .launcher-brand')
    const lateral = q('.launcher-side-panel')
    const movil = q('.mobile-hub')
    // El fondo celeste es el mismo en los dos lados. La foto se apaga; las ondas
    // se achican hasta el tamaño y la opacidad que tienen en el panel, así quedan
    // quietas en el cambio (medidas de index.css, .admin-backdrop). El resplandor
    // desenfocado no se anima: es casi invisible y fundirlo junto con lo demás
    // duplicaba el costo de cada cuadro en equipos sin placa de video.
    const fondo = q('.launcher-photo')
    const vw = window.innerWidth
    const ondas = [
      [document.querySelector('.launcher-background .launcher-wave-top'), Math.min(vw * 0.46, 820), 0.85, '100% 0%'],
      [raiz.querySelector('.launcher-desktop-shell .launcher-wave-bottom'), Math.min(vw * 0.40, 720), 0.8, '0% 100%'],
    ].filter(([el]) => el && el.getBoundingClientRect().width > 0)
    // Varias piezas traen su transición CSS de la entrada (la foto, 1,8 s): sin
    // apagarla, el navegador suavizaría cada cuadro de GSAP y la salida se arrastra.
    gsap.set([...rueda, ...arriba, ...lateral, ...movil, ...fondo, ...ondas.map(([el]) => el)], { transition: 'none' })
    // La foto va en su propia capa mientras se apaga: si no, el navegador la vuelve
    // a pintar entera, con su filtro y sus máscaras, en cada cuadro.
    gsap.set(fondo, { willChange: 'opacity' })
    // Arranca rápido y se apaga suave: el clic se nota en el primer cuadro.
    const tl = gsap.timeline({ defaults: { duration: 0.32, ease: 'power2.out', overwrite: 'auto' } })
    tl.to(rueda, { autoAlpha: 0, scale: 0.94, transformOrigin: '50% 50%' }, 0)
      .to(arriba, { autoAlpha: 0, y: -10 }, 0)
      .to(lateral, { autoAlpha: 0, x: 22 }, 0.02)
      .to(movil, { autoAlpha: 0, y: -8 }, 0)
      .to(fondo, { autoAlpha: 0, duration: 0.3, ease: 'power1.inOut' }, 0)
    ondas.forEach(([el, ancho, opacidad, origen]) => {
      tl.to(el, { scale: ancho / el.getBoundingClientRect().width, opacity: opacidad, transformOrigin: origen, duration: 0.24, ease: 'power2.inOut' }, 0)
    })
    if (ondas.length === 2) marcarPasoDesdeLauncher()
    // La ruta cambia cuando la portada ya casi no se ve: el fondo del panel
    // entra encima de la última parte de la salida, sin un hueco celeste vacío.
    const casiFuera = new Promise((r) => { tl.call(r, null, 0.24) })
    Promise.all([casiFuera, panel]).then(() => navigate('/admin'))
  }, [navigate, reduceMotion, stopEntry])
  const [hubEditMode, setHubEditMode] = useState(false)
  const [pendingOrder, setPendingOrder] = useState(null)
  const [hubOrderVersion, setHubOrderVersion] = useState(0)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const orbitStageRef = useRef(null)
  const wheelReserveX = sidebarOpen ? (isNarrow ? 336 : 372) : 32
  const { fits: wheelFits, gridRight } = useWheelFits(orbitStageRef, wheelReserveX, !isMobile, sidebarOpen)
  // Ordenar se hace arrastrando en la rueda: en ese modo se muestra siempre.
  const showGrid = !wheelFits && !hubEditMode
  const [commandOpen, setCommandOpen] = useState(false)
  const [workspaceTabs, setWorkspaceTabs] = useState([])
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState('home')
  const [outgoingWorkspaceTab, setOutgoingWorkspaceTab] = useState(null)
  const [draggingWorkspaceTab, setDraggingWorkspaceTab] = useState(null)
  const [workspaceNotice, setWorkspaceNotice] = useState(null)
  const tabSequence = useRef(0)
  // Las funciones async (abrir, reintentar) leen estas refs: sus closures
  // quedarían con pestañas viejas después del await.
  const workspaceTabsRef = useRef(workspaceTabs)
  const activeTabRef = useRef(activeWorkspaceTab)
  const reduceMotionRef = useRef(reduceMotion)
  reduceMotionRef.current = reduceMotion
  const workspaceTabDragRef = useRef(null)
  const suppressWorkspaceTabClickUntil = useRef(0)
  const workspaceTabListRef = useRef(null)
  const workspaceTabFlipStateRef = useRef(null)
  const workspaceTabFlipTweenRef = useRef(null)
  const pendingWorkspaceTabEnterRef = useRef(null)
  const enteringWorkspaceTweens = useRef(new Map())
  const workspacePanelTransitionRef = useRef(null)
  const openingModules = useRef(new Set())
  const closingWorkspaceTabs = useRef(new Set())
  const closingWorkspaceTweens = useRef(new Map())
  const workspaceNavRef = useRef(null)
  const workspacePanelRef = useRef(null)
  const newModuleIconRef = useRef(null)
  const indicatorRef = useRef(null)
  const indicatorMotion = useRef({ x: 0, w: 0, vx: 0, vw: 0, ready: false, raf: 0, last: 0, awakeUntil: 0 })

  const commitTabs = useCallback((updater) => {
    const current = workspaceTabsRef.current
    const next = updater(current)
    if (next === current) return
    workspaceTabsRef.current = next
    setWorkspaceTabs(next)
  }, [])

  const updateTab = useCallback((id, patch) => {
    commitTabs((tabs) => {
      const index = tabs.findIndex((tab) => tab.id === id)
      if (index < 0) return tabs
      const tab = tabs[index]
      if (Object.keys(patch).every((key) => tab[key] === patch[key])) return tabs
      const next = [...tabs]
      next[index] = { ...tab, ...patch }
      return next
    })
  }, [commitTabs])

  const isTabAlive = (id) => (
    workspaceTabsRef.current.some((tab) => tab.id === id) && !closingWorkspaceTabs.current.has(id)
  )

  // ── Indicador de pestaña activa ────────────────────────────────────────
  // Una sola superficie clara que viaja entre pestañas. Sigue al destino cada
  // cuadro mientras está despierto, así acompaña sin código extra al reordenar,
  // al cerrar (las vecinas se corren), al abrir (la pestaña crece) y al scroll.
  const measureIndicatorTarget = useCallback(() => {
    const nav = workspaceNavRef.current
    if (!nav) return null
    const navLeft = nav.getBoundingClientRect().left
    const activeId = activeTabRef.current
    if (activeId === 'home') {
      const home = nav.querySelector('.launcher-home-tab')
      if (!home) return null
      const rect = home.getBoundingClientRect()
      return { x: rect.left - navLeft, w: rect.width }
    }
    const list = workspaceTabListRef.current
    const item = list?.querySelector(`[data-workspace-tab-id="${activeId}"]`)
    if (!item) return null
    const rect = item.getBoundingClientRect()
    const listRect = list.getBoundingClientRect()
    // Recortado a la zona visible de la lista: si la pestaña quedó medio
    // escondida por el scroll, la superficie no se sale por debajo de Inicio.
    const left = Math.max(rect.left, listRect.left)
    const right = Math.min(rect.right, listRect.right)
    return { x: left - navLeft, w: Math.max(0, right - left) }
  }, [])

  const stepIndicator = useCallback((now) => {
    const motionState = indicatorMotion.current
    motionState.raf = 0
    const element = indicatorRef.current
    if (!element) return
    const target = measureIndicatorTarget()
    if (target) {
      if (!motionState.ready || reduceMotionRef.current) {
        motionState.x = target.x
        motionState.w = target.w
        motionState.vx = 0
        motionState.vw = 0
        motionState.ready = true
      } else {
        let dt = Math.min(0.064, Math.max(0, (now - motionState.last) / 1000))
        while (dt > 0) {
          const h = Math.min(dt, 1 / 240)
          motionState.vx += (-INDICATOR_STIFFNESS * (motionState.x - target.x) - INDICATOR_DAMPING * motionState.vx) * h
          motionState.vw += (-INDICATOR_STIFFNESS * (motionState.w - target.w) - INDICATOR_DAMPING * motionState.vw) * h
          motionState.x += motionState.vx * h
          motionState.w += motionState.vw * h
          dt -= h
        }
      }
      const settled = Math.abs(motionState.x - target.x) < 0.2
        && Math.abs(motionState.w - target.w) < 0.2
        && Math.abs(motionState.vx) < 3
        && Math.abs(motionState.vw) < 3
      if (settled) {
        motionState.x = target.x
        motionState.w = target.w
        motionState.vx = 0
        motionState.vw = 0
      }
      element.style.transform = `translate3d(${motionState.x.toFixed(2)}px,0,0)`
      element.style.width = `${Math.max(0, motionState.w).toFixed(2)}px`
      element.style.opacity = ''
      motionState.last = now
      if (settled && now >= motionState.awakeUntil) return
    } else {
      element.style.opacity = '0'
      motionState.last = now
      if (now >= motionState.awakeUntil) return
    }
    motionState.raf = requestAnimationFrame(stepIndicator)
  }, [measureIndicatorTarget])

  const kickIndicator = useCallback((awakeMs = 300) => {
    const motionState = indicatorMotion.current
    const now = performance.now()
    motionState.awakeUntil = Math.max(motionState.awakeUntil, now + awakeMs)
    if (!motionState.raf) {
      motionState.last = now
      motionState.raf = requestAnimationFrame(stepIndicator)
    }
  }, [stepIndicator])

  const activateWorkspaceTab = useCallback((nextId) => {
    const current = activeTabRef.current
    if (nextId === current) return
    activeTabRef.current = nextId
    workspacePanelTransitionRef.current?.cancel()
    workspacePanelTransitionRef.current = null
    setOutgoingWorkspaceTab(reduceMotion ? null : current)
    setActiveWorkspaceTab(nextId)
  }, [reduceMotion])

  const captureWorkspaceTabLayout = useCallback(() => {
    const list = workspaceTabListRef.current
    const items = list?.querySelectorAll('.launcher-workspace-tab-item[data-workspace-tab-id]')
    if (!items?.length || reduceMotion) return
    if (workspaceTabFlipTweenRef.current) {
      workspaceTabFlipTweenRef.current.progress(1).kill()
      workspaceTabFlipTweenRef.current = null
    }
    workspaceTabFlipStateRef.current = Flip.getState(items)
  }, [reduceMotion])


  // El indicador se re-sincroniza solo ante cualquier cambio de geometría.
  useEffect(() => {
    const nav = workspaceNavRef.current
    const list = workspaceTabListRef.current
    if (!nav || !list) return undefined
    const onScroll = () => kickIndicator(120)
    list.addEventListener('scroll', onScroll, { passive: true })
    let observer = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => kickIndicator(160))
      observer.observe(nav)
      observer.observe(list)
      const home = nav.querySelector('.launcher-home-tab')
      if (home) observer.observe(home)
    }
    document.fonts?.ready?.then(() => kickIndicator(160))
    kickIndicator(0)
    const motionState = indicatorMotion.current
    return () => {
      list.removeEventListener('scroll', onScroll)
      observer?.disconnect()
      if (motionState.raf) cancelAnimationFrame(motionState.raf)
      motionState.raf = 0
    }
  }, [kickIndicator])

  // Corre la fila hasta que la pestaña activa se vea entera, con su X.
  const mostrarPestanaActiva = useCallback(() => {
    const selectedTab = workspaceNavRef.current?.querySelector('.launcher-workspace-tab.is-active')
    const tabList = selectedTab?.closest('.launcher-workspace-tab-list')
    if (!tabList) return
    const tabItem = selectedTab.closest('.launcher-workspace-tab-item') || selectedTab
    const tabRect = tabItem.getBoundingClientRect()
    const listRect = tabList.getBoundingClientRect()
    const scrollRight = tabRect.right - listRect.right
    const scrollLeft = listRect.left - tabRect.left
    if (scrollRight > 0) {
      tabList.scrollTo({ left: tabList.scrollLeft + scrollRight + 8, behavior: reduceMotion ? 'auto' : 'smooth' })
    } else if (scrollLeft > 0) {
      tabList.scrollTo({ left: Math.max(0, tabList.scrollLeft - scrollLeft - 8), behavior: reduceMotion ? 'auto' : 'smooth' })
    }
  }, [reduceMotion])

  useLayoutEffect(() => {
    kickIndicator(480)
    mostrarPestanaActiva()
  }, [activeWorkspaceTab, kickIndicator, mostrarPestanaActiva])

  // Reordenar (Flip) y abrir (la pestaña crece desde ancho 0 y empuja al "+").
  // Sin cleanup a propósito: un cambio de estado (p. ej. "cargando" → "lista")
  // a mitad de animación no debe cortarla y dejar la pestaña a medio ancho.
  useLayoutEffect(() => {
    const list = workspaceTabListRef.current
    const flipState = workspaceTabFlipStateRef.current
    const enteringId = pendingWorkspaceTabEnterRef.current
    workspaceTabFlipStateRef.current = null
    pendingWorkspaceTabEnterRef.current = null
    kickIndicator(480)
    if (reduceMotion) return

    if (flipState) {
      workspaceTabFlipTweenRef.current = Flip.from(flipState, {
        duration: 0.4,
        ease: SOFT_GSAP,
        absolute: false,
        scale: false,
        prune: true,
      })
    }

    const enteringTab = enteringId
      ? list?.querySelector(`[data-workspace-tab-id="${enteringId}"]`)
      : null
    if (enteringTab) {
      const width = enteringTab.offsetWidth
      enteringTab.classList.add('is-entering')
      const tween = gsap.fromTo(enteringTab,
        { width: 0, autoAlpha: 0, marginRight: -TAB_GAP },
        {
          width,
          autoAlpha: 1,
          marginRight: 0,
          duration: 0.46,
          ease: SOFT_GSAP,
          onComplete: () => {
            enteringWorkspaceTweens.current.delete(enteringId)
            enteringTab.classList.remove('is-entering')
            gsap.set(enteringTab, { clearProps: 'width,opacity,visibility,marginRight' })
            kickIndicator(120)
            // Recién ahora mide su ancho final: antes la X quedaba cortada en el celular.
            mostrarPestanaActiva()
          },
        },
      )
      enteringWorkspaceTweens.current.set(enteringId, tween)
    }
  }, [workspaceTabs, kickIndicator, mostrarPestanaActiva, reduceMotion])

  // ── Cambio de panel, en el compositor ─────────────────────────────────
  // Inicio nunca se oculta con display:none: queda dibujado debajo de los
  // módulos. Antes, al volver, Chrome tenía que redibujar foto + hub completos
  // en un cuadro (70–100 ms en una GT 710). Ahora solo se anima la capa del
  // módulo (iframe), con Web Animations: corre en el compositor, sin tocar el
  // hilo principal ni repintar la portada.
  useLayoutEffect(() => {
    if (outgoingWorkspaceTab === null) return undefined
    const stage = workspacePanelRef.current
    const paneFor = (id) => (id === 'home' || !stage
      ? null
      : stage.querySelector(`.launcher-module-pane[data-workspace-panel-id="${id}"]`))
    const incoming = paneFor(activeWorkspaceTab)
    const outgoing = paneFor(outgoingWorkspaceTab)
    const finish = () => setOutgoingWorkspaceTab(null)
    if (reduceMotion || (!incoming && !outgoing) || typeof Element.prototype.animate !== 'function') {
      finish()
      return undefined
    }

    const animation = incoming
      // Entra un módulo: se funde por encima; lo de abajo queda quieto.
      ? incoming.animate(
        [{ opacity: 0, transform: 'translate3d(0, 6px, 0)' }, { opacity: 1, transform: 'translate3d(0, 0, 0)' }],
        { duration: 480, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' },
      )
      // Vuelve a Inicio: el módulo se desvanece y deja ver la portada ya dibujada.
      : outgoing.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        { duration: 360, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' },
      )
    workspacePanelTransitionRef.current = animation
    animation.onfinish = finish
    return () => {
      animation.onfinish = null
      animation.cancel()
      if (workspacePanelTransitionRef.current === animation) workspacePanelTransitionRef.current = null
    }
  }, [activeWorkspaceTab, outgoingWorkspaceTab, reduceMotion])

  // Algunos módulos calculan su distribución según el alto del iframe. Al
  // volver a una pestaña, ocultar el panel no dispara window.resize dentro del
  // iframe; avisamos después de que el navegador haya aplicado su geometría.
  useEffect(() => {
    if (activeWorkspaceTab === 'home') return undefined
    let secondFrame = 0
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        const panel = Array.from(
          workspacePanelRef.current?.querySelectorAll('.launcher-module-pane[data-workspace-panel-id]') || [],
        ).find((candidate) => candidate.dataset.workspacePanelId === activeWorkspaceTab)
        const frame = panel?.querySelector('iframe')
        frame?.contentWindow?.postMessage({ type: 'alas-launcher:tab-activated' }, '*')
      })
    })
    return () => {
      cancelAnimationFrame(firstFrame)
      if (secondFrame) cancelAnimationFrame(secondFrame)
    }
  }, [activeWorkspaceTab])

  useEffect(() => () => {
    closingWorkspaceTweens.current.forEach((tween) => tween.kill())
    closingWorkspaceTweens.current.clear()
    enteringWorkspaceTweens.current.forEach((tween) => tween.kill())
    enteringWorkspaceTweens.current.clear()
    workspaceTabFlipTweenRef.current?.kill()
    workspacePanelTransitionRef.current?.cancel()
    document.body.classList.remove('launcher-workspace-reordering')
  }, [])

  useEffect(() => {
    if (!workspaceNotice) return undefined
    const timer = setTimeout(() => setWorkspaceNotice(null), 6000)
    return () => clearTimeout(timer)
  }, [workspaceNotice])

  useEffect(() => {
    if (modulesLoading || authLoading) return undefined
    const timer = setTimeout(stopEntry, 400)
    return () => clearTimeout(timer)
  }, [modulesLoading, authLoading, stopEntry])

  const orderedModules = useMemo(() => {
    if (!profile?.id || !modules.length) return modules
    return applyOrder(modules, loadOrder(profile.id))
  }, [modules, profile?.id, hubOrderVersion])

  // Los iframes se dibujan en el orden en que se abrieron, no en el de la barra:
  // si un iframe cambia de lugar en el DOM el navegador lo recarga, y al
  // arrastrar una pestaña se perdía lo que el módulo tenía cargado.
  const workspacePanes = useMemo(() => [...workspaceTabs].sort((a, b) => a.seq - b.seq), [workspaceTabs])

  // Estas funciones no cambian entre renders: la rueda, el panel lateral y el
  // buscador (memo) no se rehacen al cambiar, mover o cerrar una pestaña.
  const handleSaveHubOrder = useCallback(() => {
    if (profile?.id && pendingOrder?.length) {
      saveOrder(profile.id, pendingOrder.map((module) => module.key))
      setHubOrderVersion((version) => version + 1)
    }
    setHubEditMode(false)
    setPendingOrder(null)
  }, [profile?.id, pendingOrder])

  const handleCancelHubOrder = useCallback(() => {
    setHubEditMode(false)
    setPendingOrder(null)
  }, [])

  const handleStartHubEdit = useCallback(() => setHubEditMode(true), [])
  const handleCloseCommand = useCallback(() => setCommandOpen(false), [])
  const handleOpenCommand = useCallback(() => setCommandOpen(true), [])

  const closeWorkspaceTab = useCallback((id, preferredNextId) => {
    const tabs = workspaceTabsRef.current
    const closingIndex = tabs.findIndex((tab) => tab.id === id)
    if (closingIndex < 0) return
    if (activeTabRef.current === id || preferredNextId) {
      const isOpen = (tab) => tab.id !== id && !closingWorkspaceTabs.current.has(tab.id)
      const previousTab = tabs.slice(0, closingIndex).reverse().find(isOpen)
      const nextTab = tabs.slice(closingIndex + 1).find(isOpen)
      activateWorkspaceTab(preferredNextId || previousTab?.id || nextTab?.id || 'home')
    }
    if (closingWorkspaceTabs.current.has(id)) return

    const tabElement = workspaceTabListRef.current?.querySelector(`[data-workspace-tab-id="${id}"]`)
    const finishClose = () => {
      closingWorkspaceTweens.current.delete(id)
      closingWorkspaceTabs.current.delete(id)
      commitTabs((current) => current.filter((tab) => tab.id !== id))
    }

    enteringWorkspaceTweens.current.get(id)?.kill()
    enteringWorkspaceTweens.current.delete(id)
    if (!tabElement || reduceMotion) {
      finishClose()
      return
    }

    // Un solo movimiento: la pestaña se angosta hasta 0 y las vecinas se
    // corren en el mismo tiempo (antes era desvanecer y después acomodar).
    closingWorkspaceTabs.current.add(id)
    tabElement.classList.remove('is-entering')
    tabElement.classList.add('is-closing')
    kickIndicator(520)
    const tween = gsap.to(tabElement, {
      width: 0,
      paddingRight: 0,
      marginRight: -TAB_GAP,
      autoAlpha: 0,
      duration: 0.36,
      ease: 'power2.inOut',
      overwrite: true,
      onComplete: finishClose,
    })
    closingWorkspaceTweens.current.set(id, tween)
  }, [activateWorkspaceTab, commitTabs, kickIndicator, reduceMotion])

  // Pide el token SSO y arma la dirección del módulo. No toca pestañas.
  const requestModuleSource = useCallback(async (key, vista) => {
    try {
      const result = await openModule(key, vista)
      if (!result?.ok) return { ok: false, reason: result?.reason || 'No se pudo abrir el módulo' }
      if (!result.url) return { ok: false, reason: 'El módulo no devolvió una dirección válida' }
      const destination = new URL(result.url)
      if (result.token) destination.searchParams.set('alas_token', result.token)
      return { ...result, ok: true, src: destination.toString() }
    } catch {
      return { ok: false, reason: 'No se pudo preparar el módulo. Revisá la conexión e intentá de nuevo.' }
    }
  }, [openModule])

  // Si el servidor del módulo no responde (sin red, dominio caído), el iframe
  // igual dispara onLoad con la página de error del navegador, en blanco, y la
  // pestaña quedaba vacía sin aviso. Se toca la misma dirección en paralelo, sin
  // el token (no se gasta ni se envía) y en modo no-cors: no se ve el código
  // HTTP, pero la promesa falla justo cuando no hubo respuesta. Si el sondeo
  // solo tarda, no se marca error: para eso está "Está tardando más de lo normal".
  const probeModuleTab = useCallback(async (id, src) => {
    let target
    try {
      target = new URL(src)
      target.search = ''
      target.hash = ''
    } catch { return }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
    try {
      await fetch(target, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: controller.signal })
      return
    } catch {
      if (controller.signal.aborted) return
    } finally {
      clearTimeout(timer)
    }
    const tab = workspaceTabsRef.current.find((item) => item.id === id)
    if (!tab || tab.src !== src) return // ya se reintentó o se cerró
    updateTab(id, {
      status: 'error',
      error: navigator.onLine === false ? OFFLINE_TEXT : UNREACHABLE_TEXT,
      moduleLoader: false,
      moduleMessage: null,
    })
  }, [updateTab])

  // Un módulo embebido cuyo token venció pide uno nuevo (alas-client.js).
  // Solo se responde si el mensaje viene del iframe de una pestaña de ese mismo
  // módulo y desde el dominio que el launcher abrió; la respuesta va solo a ese origen.
  useEffect(() => {
    const pending = new Set()
    const onMessage = async (event) => {
      const data = event.data
      if (!data || data.type !== 'alas-module:need-token') return
      const wanted = (Array.isArray(data.module) ? data.module : [data.module]).filter((m) => typeof m === 'string')
      if (!wanted.length) return
      const frames = workspacePanelRef.current?.querySelectorAll('.launcher-module-pane[data-workspace-panel-id] iframe') || []
      const frame = Array.from(frames).find((candidate) => candidate.contentWindow === event.source)
      if (!frame) return
      const panelId = frame.closest('[data-workspace-panel-id]')?.dataset.workspacePanelId
      const tab = workspaceTabsRef.current.find((item) => item.id === panelId)
      if (!tab?.src || !wanted.includes(tab.moduleKey)) return
      let tabOrigin
      try { tabOrigin = new URL(tab.src).origin } catch { return }
      if (event.origin !== tabOrigin || pending.has(tab.id)) return

      pending.add(tab.id)
      try {
        const result = await openModule(tab.moduleKey, tab.vista ?? undefined)
        if (!result?.ok || !result.token || !result.url) return
        if (new URL(result.url).origin !== tabOrigin) return
        event.source?.postMessage({ type: 'alas-launcher:token', module: tab.moduleKey, token: result.token }, tabOrigin)
      } catch {
        // Sin respuesta: el módulo muestra su aviso de sesión vencida.
      } finally {
        pending.delete(tab.id)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [openModule])

  // Los módulos con alas-loader.js avisan si su loader (idéntico al de la
  // pestaña) está a la vista. Si lo está cuando el iframe termina de cargar, la
  // pestaña solo se funde sobre él (ModuleLoader, relevo). Se le responde con el
  // nombre del módulo para que muestre el mismo título. Mismas reglas que arriba:
  // solo iframes de pestañas propias, desde el dominio abierto y hacia él.
  useEffect(() => {
    const onMessage = (event) => {
      const data = event.data
      if (!data || data.type !== 'alas-module:loader' || !['shown', 'hidden', 'error'].includes(data.state)) return
      const frames = workspacePanelRef.current?.querySelectorAll('.launcher-module-pane[data-workspace-panel-id] iframe') || []
      const frame = Array.from(frames).find((candidate) => candidate.contentWindow === event.source)
      if (!frame) return
      const panelId = frame.closest('[data-workspace-panel-id]')?.dataset.workspacePanelId
      const tab = workspaceTabsRef.current.find((item) => item.id === panelId)
      if (!tab?.src) return
      let tabOrigin
      try { tabOrigin = new URL(tab.src).origin } catch { return }
      if (event.origin !== tabOrigin) return
      const shown = data.state === 'shown'
      const moduleMessage = shown && typeof data.message === 'string' ? data.message.trim().slice(0, 120) || null : null
      updateTab(tab.id, { moduleLoader: shown, moduleMessage })
      if (shown) event.source?.postMessage({ type: 'alas-launcher:loader', title: tab.title }, tabOrigin)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [updateTab])

  // Pestaña a la vista → módulo. Los iframes de pestañas ocultas siguen montados
  // (ocultar el panel no cambia document.hidden adentro), así que se les avisa para
  // que pausen sus sondeos (alas-client.js: Alas.isActive() y evento 'alas:active').
  // Solo hacia el dominio que el launcher abrió en esa pestaña.
  const postModuleActivity = useCallback((frame, tab) => {
    if (!frame?.contentWindow || !tab?.src) return
    let tabOrigin
    try { tabOrigin = new URL(tab.src).origin } catch { return }
    const active = !document.hidden && activeTabRef.current === tab.id
    try {
      frame.contentWindow.postMessage({ type: 'alas-launcher:active', active }, tabOrigin)
      // Ajustes del usuario (Sonido, Modo noche): el módulo los toma al cargar y en cada cambio.
      const { sound, night } = getPrefs()
      frame.contentWindow.postMessage({ type: 'alas-launcher:prefs', sound, night }, tabOrigin)
    } catch {
      // Iframe navegando o ya cerrado: el próximo aviso lo corrige.
    }
  }, [])

  const broadcastModuleActivity = useCallback(() => {
    const frames = workspacePanelRef.current?.querySelectorAll('.launcher-module-pane[data-workspace-panel-id] iframe') || []
    frames.forEach((frame) => {
      const panelId = frame.closest('[data-workspace-panel-id]')?.dataset.workspacePanelId
      postModuleActivity(frame, workspaceTabsRef.current.find((item) => item.id === panelId))
    })
  }, [postModuleActivity])

  useEffect(() => {
    broadcastModuleActivity()
  }, [activeWorkspaceTab, broadcastModuleActivity])

  // Cambió un ajuste en la ventana Ajustes: se avisa a los módulos abiertos.
  const prefs = usePrefs()
  useEffect(() => {
    broadcastModuleActivity()
  }, [prefs, broadcastModuleActivity])

  useEffect(() => {
    document.addEventListener('visibilitychange', broadcastModuleActivity)
    return () => document.removeEventListener('visibilitychange', broadcastModuleActivity)
  }, [broadcastModuleActivity])

  const handleOpenModule = useCallback(async (key) => {
    setCommandOpen(false)
    const existingTab = workspaceTabsRef.current.find((tab) => tab.moduleKey === key)
    if (existingTab) {
      const closingTween = closingWorkspaceTweens.current.get(existingTab.id)
      if (closingTween) {
        closingTween.kill()
        closingWorkspaceTweens.current.delete(existingTab.id)
        closingWorkspaceTabs.current.delete(existingTab.id)
        const tabElement = workspaceTabListRef.current?.querySelector(`[data-workspace-tab-id="${existingTab.id}"]`)
        if (tabElement) {
          tabElement.classList.remove('is-closing')
          gsap.set(tabElement, { clearProps: 'opacity,visibility,transform,width,paddingRight,marginRight' })
        }
      }
      activateWorkspaceTab(existingTab.id)
      return { ok: true, keepLauncherOpen: true }
    }
    if (openingModules.current.has(key)) return { ok: false, reason: 'Este módulo ya se está preparando' }

    // La pestaña aparece al instante, con spinner, mientras se autoriza el
    // acceso: el clic tiene respuesta inmediata aunque el SSO tarde.
    const module = modules.find((item) => item.key === key)
    const seq = ++tabSequence.current
    const id = `module-${seq}`
    const openerId = activeTabRef.current
    openingModules.current.add(key)
    pendingWorkspaceTabEnterRef.current = id
    commitTabs((tabs) => [...tabs, {
      id,
      seq,
      moduleKey: key,
      title: module?.name || key,
      src: null,
      status: 'preparing',
      error: null,
    }])
    activateWorkspaceTab(id)

    try {
      const result = await requestModuleSource(key)
      if (!isTabAlive(id)) return { ok: true, keepLauncherOpen: true }
      if (!result.ok) {
        setWorkspaceNotice({ message: result.reason })
        const openerExists = openerId === 'home' || isTabAlive(openerId)
        closeWorkspaceTab(id, activeTabRef.current === id && openerExists ? openerId : undefined)
        return result
      }
      updateTab(id, { src: result.src, vista: result.vista, status: 'loading', error: null })
      probeModuleTab(id, result.src)
      return { ...result, keepLauncherOpen: true }
    } finally {
      openingModules.current.delete(key)
    }
  }, [activateWorkspaceTab, closeWorkspaceTab, commitTabs, modules, probeModuleTab, requestModuleSource, updateTab])

  // Pide un token nuevo y (re)carga el módulo en la misma pestaña. Sirve para
  // "Reintentar" y para despertar una pestaña restaurada al activarla.
  // `vista`: cambiar de vista (p. ej. Calendario en el mapa o en el mes); sin ella, la que tenía.
  const loadWorkspaceTab = useCallback(async (id, vista) => {
    const tab = workspaceTabsRef.current.find((item) => item.id === id)
    if (!tab || openingModules.current.has(tab.moduleKey)) return
    openingModules.current.add(tab.moduleKey)
    updateTab(id, { src: null, status: 'preparing', error: null, moduleLoader: false, moduleMessage: null })
    try {
      const result = await requestModuleSource(tab.moduleKey, vista ?? tab.vista ?? undefined)
      if (!isTabAlive(id)) return
      if (result.ok) {
        updateTab(id, { src: result.src, vista: result.vista, status: 'loading', error: null })
        probeModuleTab(id, result.src)
      } else updateTab(id, { status: 'error', error: result.reason })
    } finally {
      openingModules.current.delete(tab.moduleKey)
    }
  }, [probeModuleTab, requestModuleSource, updateTab])

  // Un módulo pide cambiar de vista en su misma pestaña (Alas.openView en alas-client.js):
  // el Calendario de tareas en el mapa 3D o en el mes completo. Mismas reglas que el
  // pedido de token: solo el iframe de esa pestaña, desde su dominio y vistas conocidas.
  useEffect(() => {
    const onMessage = (event) => {
      const data = event.data
      if (!data || data.type !== 'alas-module:view' || typeof data.view !== 'string') return
      const frames = workspacePanelRef.current?.querySelectorAll('.launcher-module-pane[data-workspace-panel-id] iframe') || []
      const frame = Array.from(frames).find((candidate) => candidate.contentWindow === event.source)
      if (!frame) return
      const panelId = frame.closest('[data-workspace-panel-id]')?.dataset.workspacePanelId
      const tab = workspaceTabsRef.current.find((item) => item.id === panelId)
      if (!tab?.src || !(MODULE_VIEWS[tab.moduleKey] || []).includes(data.view)) return
      let tabOrigin
      try { tabOrigin = new URL(tab.src).origin } catch { return }
      if (event.origin !== tabOrigin || tab.vista === data.view) return
      loadWorkspaceTab(tab.id, data.view)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [loadWorkspaceTab])

  // ── Restaurar pestañas ─────────────────────────────────────────────────
  // Se guardan solo las claves de los módulos abiertos y cuál estaba activo.
  // Nunca la dirección ni el token: al volver se pide un token nuevo.
  const tabsRestoredRef = useRef(false)
  const [restoredTabsCount, setRestoredTabsCount] = useState(0)

  useEffect(() => {
    if (tabsRestoredRef.current || modulesLoading || authLoading || !profile?.id) return
    tabsRestoredRef.current = true
    const saved = loadWorkspaceSession(profile.id)
    if (!saved?.keys?.length) return
    const openable = new Map(modules
      .filter((module) => !module.is_blocked && module.is_active !== false)
      .map((module) => [module.key, module]))
    const keys = [...new Set(saved.keys)].filter((key) => openable.has(key))
    if (!keys.length || workspaceTabsRef.current.length) return

    // Las pestañas vuelven "dormidas": se ven en la barra, pero el módulo
    // se autoriza y se carga recién cuando se activa (como Chrome).
    const restored = keys.map((key) => {
      const seq = ++tabSequence.current
      return {
        id: `module-${seq}`,
        seq,
        moduleKey: key,
        title: openable.get(key).name || key,
        src: null,
        status: 'idle',
        error: null,
      }
    })
    commitTabs(() => restored)
    const activeTab = restored.find((tab) => tab.moduleKey === saved.active)
    if (activeTab) activateWorkspaceTab(activeTab.id)
    setRestoredTabsCount(restored.length)
  }, [activateWorkspaceTab, authLoading, commitTabs, modules, modulesLoading, profile?.id])

  // Entrada suave de las pestañas restauradas, en cascada.
  useLayoutEffect(() => {
    if (!restoredTabsCount || reduceMotion) return undefined
    const items = workspaceTabListRef.current?.querySelectorAll('.launcher-workspace-tab-item')
    if (!items?.length) return undefined
    const tween = gsap.fromTo(items,
      { autoAlpha: 0, y: 6 },
      {
        autoAlpha: 1,
        y: 0,
        duration: 0.32,
        ease: 'power3.out',
        stagger: 0.045,
        delay: 0.12,
        clearProps: 'opacity,visibility,transform',
        onComplete: () => kickIndicator(120),
      },
    )
    return () => tween.progress(1).kill()
  }, [restoredTabsCount, kickIndicator, reduceMotion])

  useEffect(() => {
    // Saliendo de la sesión no se guarda nada: signOut() borra las pestañas.
    if (!tabsRestoredRef.current || !profile?.id || isExiting) return
    const activeTab = workspaceTabs.find((tab) => tab.id === activeWorkspaceTab)
    saveWorkspaceSession(profile.id, {
      keys: workspaceTabs.map((tab) => tab.moduleKey),
      active: activeTab?.moduleKey || 'home',
    })
  }, [workspaceTabs, activeWorkspaceTab, profile?.id, isExiting])

  // Una pestaña dormida se despierta al activarla.
  useEffect(() => {
    const activeTab = workspaceTabs.find((tab) => tab.id === activeWorkspaceTab)
    if (activeTab?.status === 'idle') loadWorkspaceTab(activeTab.id)
  }, [activeWorkspaceTab, workspaceTabs, loadWorkspaceTab])

  const moveWorkspaceTab = useCallback((draggedId, targetId, afterTarget) => {
    if (draggedId === targetId) return
    const tabs = workspaceTabsRef.current
    const fromIndex = tabs.findIndex((tab) => tab.id === draggedId)
    if (fromIndex < 0) return
    const next = [...tabs]
    const [draggedTab] = next.splice(fromIndex, 1)
    const targetIndex = next.findIndex((tab) => tab.id === targetId)
    if (targetIndex < 0) return
    next.splice(targetIndex + (afterTarget ? 1 : 0), 0, draggedTab)
    if (next.every((tab, index) => tab.id === tabs[index]?.id)) return
    captureWorkspaceTabLayout()
    commitTabs(() => next)
  }, [captureWorkspaceTabLayout, commitTabs])

  const handleWorkspaceTabPointerDown = useCallback((event, id) => {
    if (event.button !== 0 || event.isPrimary === false || closingWorkspaceTabs.current.has(id)) return
    if (workspaceTabDragRef.current?.timer) clearTimeout(workspaceTabDragRef.current.timer)
    const drag = {
      id,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      ready: event.pointerType !== 'touch',
      dragging: false,
      timer: null,
    }
    workspaceTabDragRef.current = drag
    if (!drag.ready) {
      drag.timer = setTimeout(() => {
        if (workspaceTabDragRef.current === drag) drag.ready = true
      }, 240)
    }
  }, [])

  useEffect(() => {
    const onPointerMove = (event) => {
      const drag = workspaceTabDragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      const dx = event.clientX - drag.startX
      const dy = event.clientY - drag.startY

      if (!drag.ready) {
        if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
          clearTimeout(drag.timer)
          workspaceTabDragRef.current = null
        }
        return
      }

      if (!drag.dragging) {
        if (Math.abs(dx) < 5 || Math.abs(dx) < Math.abs(dy) * 1.15) return
        drag.dragging = true
        setDraggingWorkspaceTab(drag.id)
        document.body.classList.add('launcher-workspace-reordering')
      }

      event.preventDefault()
      const list = workspaceTabListRef.current
      if (list) {
        const bounds = list.getBoundingClientRect()
        if (event.clientX < bounds.left + 22) list.scrollLeft -= 14
        else if (event.clientX > bounds.right - 22) list.scrollLeft += 14
      }

      const item = document.elementFromPoint(event.clientX, event.clientY)
        ?.closest('.launcher-workspace-tab-item[data-workspace-tab-id]')
      const targetId = item?.dataset.workspaceTabId
      if (!targetId || targetId === drag.id) return
      const bounds = item.getBoundingClientRect()
      moveWorkspaceTab(drag.id, targetId, event.clientX >= bounds.left + bounds.width / 2)
    }

    const finishPointer = (event) => {
      const drag = workspaceTabDragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      clearTimeout(drag.timer)
      if (drag.dragging) suppressWorkspaceTabClickUntil.current = performance.now() + 350
      workspaceTabDragRef.current = null
      setDraggingWorkspaceTab(null)
      document.body.classList.remove('launcher-workspace-reordering')
    }

    window.addEventListener('pointermove', onPointerMove, { passive: false })
    window.addEventListener('pointerup', finishPointer)
    window.addEventListener('pointercancel', finishPointer)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', finishPointer)
      window.removeEventListener('pointercancel', finishPointer)
      const drag = workspaceTabDragRef.current
      if (drag?.timer) clearTimeout(drag.timer)
      document.body.classList.remove('launcher-workspace-reordering')
    }
  }, [moveWorkspaceTab])

  const handleChooseModule = () => {
    activateWorkspaceTab('home')
    if (reduceMotion || !newModuleIconRef.current) return
    gsap.killTweensOf(newModuleIconRef.current)
    gsap.fromTo(newModuleIconRef.current,
      { rotation: -90, scale: 0.72 },
      { rotation: 0, scale: 1, duration: 0.45, ease: SOFT_GSAP, clearProps: 'transform' },
    )
  }

  const handleModuleFrameLoad = useCallback((event, id) => {
    // Si el sondeo ya marcó error, la página de error del navegador que carga
    // después no lo tapa: queda el aviso con Reintentar.
    if (workspaceTabsRef.current.find((tab) => tab.id === id)?.status === 'error') return
    updateTab(id, { status: 'ready', error: null })
    // Estado inicial de pestaña activa/oculta para el documento recién cargado.
    postModuleActivity(event.currentTarget, workspaceTabsRef.current.find((tab) => tab.id === id))
    // Los módulos ya envían de vuelta al Launcher al cerrar sesión. Si esa
    // navegación ocurre dentro del iframe, detectamos el retorno same-origin
    // y mostramos Inicio en la ventana principal.
    try {
      if (event.currentTarget.contentWindow.location.origin !== window.location.origin) return
      closeWorkspaceTab(id, 'home')
    } catch {
      // El documento del módulo es cross-origin durante su uso normal.
    }
  }, [closeWorkspaceTab, postModuleActivity, updateTab])

  // Clic con la rueda del mouse cierra la pestaña, como en el navegador.
  const handleWorkspaceTabAuxClick = (event, id) => {
    if (event.button !== 1) return
    event.preventDefault()
    closeWorkspaceTab(id)
  }

  // Sin y:0 el contenedor se quedaba 10 px abajo (el valor de 'initial') y el
  // alto 100% terminaba 10 px fuera de la pantalla.
  // Sin blur al salir: en pantalla completa costaba una pasada de GPU por cuadro.
  const exitState = isExiting
    ? { opacity: 0, transform: 'scale(0.985)', filter: 'none' }
    // Sin filter en reposo: hasta blur(0px) obliga a una pasada extra de
    // pantalla completa en la GPU cada vez que algo de la portada se mueve.
    : { opacity: 1, transform: 'none', filter: 'none' }

  const roleLabel = ROLE_LABEL[profile?.role] || profile?.role || '—'

  // Se revisa cada minuto: si el launcher queda abierto, el saludo acompaña la hora.
  const [saludo, setSaludo] = useState(saludoDeLaHora)
  useEffect(() => {
    const id = setInterval(() => setSaludo(saludoDeLaHora()), 60000)
    return () => clearInterval(id)
  }, [])

  const nombreCorto = (profile?.full_name || profile?.username || 'Usuario').trim().split(/[\s-]+/)[0]

  return (
    <>
      <div className="launcher-background" aria-hidden>
        <div className="launcher-vignette" />
        <div className="alas-aurora alas-aurora-1" />
        <div className="alas-aurora alas-aurora-2" />
        <WaveTop />
      </div>

      <div
        className={`launcher-workspace${isExiting ? ' is-leaving' : ''}`}
        style={{ position: 'relative', zIndex: 1 }}
      >
        <nav ref={workspaceNavRef} className={`launcher-workspace-tabs launcher-reveal${revealReady ? ' is-revealed' : ''}`} style={{ '--reveal-y': '-6px', '--reveal-delay': '100ms' }} aria-label="Pestañas de ALAS">
          <span ref={indicatorRef} className="launcher-workspace-tab-indicator" aria-hidden="true" />
          <button
            type="button"
            aria-current={activeWorkspaceTab === 'home' ? 'page' : undefined}
            className={`launcher-workspace-tab launcher-home-tab${activeWorkspaceTab === 'home' ? ' is-active' : ''}`}
            onClick={() => activateWorkspaceTab('home')}
          >
            <Home aria-hidden="true" />
            <span>Inicio</span>
          </button>

          <div ref={workspaceTabListRef} className="launcher-workspace-tab-list">
            {workspaceTabs.map((tab) => {
              const ModuleIcon = getModuleIcon(tab.moduleKey)
              const isActive = activeWorkspaceTab === tab.id
              const isBusy = tab.status === 'preparing' || tab.status === 'loading'
              const statusText = tab.status === 'error'
                ? ' · No se pudo abrir'
                : tab.status === 'idle' ? ' · Se carga al abrirla'
                  : isBusy ? ` · ${TAB_STATUS_TEXT[tab.status]}` : ''
              return (
                <div
                  key={tab.id}
                  data-workspace-tab-id={tab.id}
                  className={`launcher-workspace-tab-item${isActive ? ' is-active' : ''}${tab.status === 'idle' ? ' is-idle' : ''}${draggingWorkspaceTab === tab.id ? ' is-dragging' : ''}`}
                  onMouseDown={(event) => { if (event.button === 1) event.preventDefault() }}
                  onAuxClick={(event) => handleWorkspaceTabAuxClick(event, tab.id)}
                >
                  <button
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    aria-busy={isBusy || undefined}
                    className={`launcher-workspace-tab${isActive ? ' is-active' : ''}`}
                    data-tip={`${tab.title}${statusText}`}
                    data-tip-tone={tab.status === 'error' ? 'danger' : 'neutral'}
                    data-tip-sub="Arrastrá para mover · Rueda del mouse para cerrar"
                    data-tip-placement="bottom"
                    draggable={false}
                    onPointerDown={(event) => handleWorkspaceTabPointerDown(event, tab.id)}
                    onClick={(event) => {
                      if (performance.now() < suppressWorkspaceTabClickUntil.current) {
                        event.preventDefault()
                        return
                      }
                      if (!closingWorkspaceTabs.current.has(tab.id)) activateWorkspaceTab(tab.id)
                    }}
                  >
                    {isBusy ? (
                      <i className="launcher-workspace-tab-spinner" aria-hidden="true" />
                    ) : tab.status === 'error' ? (
                      <AlertCircle className="launcher-workspace-tab-error" aria-hidden="true" />
                    ) : (
                      <ModuleIcon aria-hidden="true" />
                    )}
                    <span>{tab.title}</span>
                  </button>
                  <button
                    type="button"
                    className="launcher-workspace-tab-close"
                    aria-label={`Cerrar ${tab.title}`}
                    data-tip="Cerrar pestaña"
                    data-tip-placement="bottom"
                    onClick={(event) => {
                      if (performance.now() < suppressWorkspaceTabClickUntil.current) {
                        event.preventDefault()
                        event.stopPropagation()
                        return
                      }
                      closeWorkspaceTab(tab.id)
                    }}
                  >
                    <X aria-hidden="true" />
                  </button>
                </div>
              )
            })}
          </div>

          <button
            type="button"
            className="launcher-workspace-new"
            data-tip="Abrir otro módulo"
            data-tip-tone="brand"
            data-tip-placement="bottom"
            aria-label="Elegir otro módulo"
            onClick={handleChooseModule}
          >
            <Plus ref={newModuleIconRef} aria-hidden="true" />
          </button>

        </nav>

        <div ref={workspacePanelRef} className="launcher-workspace-panel">
          <motion.div
            className="launcher-home-panel"
            // contain: layout mantiene este panel como referencia de los hijos position:fixed
            // (antes lo hacía filter: blur(0px), que costaba una pasada extra de GPU).
            style={{ zIndex: 0, contain: 'layout', pointerEvents: activeWorkspaceTab === 'home' ? undefined : 'none' }}
            aria-hidden={activeWorkspaceTab === 'home' ? undefined : true}
            {...(activeWorkspaceTab === 'home' ? {} : { inert: '' })}
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={exitState}
            transition={{
              duration: reduceMotion ? 0 : isExiting ? 0.4 : 0.6,
              ease: isExiting ? [0.4, 0, 0.6, 1] : SOFT_EASE,
            }}
          >
            <div
              className="launcher-workspace-home-content"
              data-workspace-panel-id="home"
              data-workspace-active={activeWorkspaceTab === 'home'}
            >
              {isMobile ? (
                <MobileHub
                  profile={profile}
                  modules={orderedModules}
                  onOpen={handleOpenModule}
                  onSignOut={salir}
                  roleLabel={roleLabel}
                  onAdminNav={irAlAdmin}
                  saludo={saludo}
                />
              ) : (
                <div className={`launcher-desktop-shell${revealReady ? ' is-revealed' : ''}`}>
                  {/* Aerea del predio como fondo. Es decorativa: aria-hidden y sin
                      pointer-events, para que no se cruce con lectores ni con clicks. */}
                  <div className="launcher-photo" aria-hidden>
                    <img src="/predio-alas.webp" alt="" decoding="async" />
                  </div>
                  <WaveBottom />

                  <header className="launcher-brand launcher-reveal" style={{ '--reveal-y': '-6px', '--reveal-delay': '300ms' }}>
                    <img src="/alas_logo.png" alt="ALAS" />
                  </header>

                  <LauncherHello saludo={saludo} nombre={nombreCorto} roleLabel={roleLabel} revealReady={revealReady} />

                  <main
                    ref={orbitStageRef}
                    className={`launcher-orbit-stage${showGrid ? ' is-grid' : ''}`}
                    style={showGrid ? { '--grid-right': `${gridRight}px` } : undefined}
                  >
                    {modulesLoading ? null : modules.length === 0 ? (
                      <motion.div
                        className="launcher-empty-state"
                        initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: reduceMotion ? 0 : 0.45, ease: EASE }}
                      >
                        <strong>Sin módulos asignados</strong>
                        <span>Pedí acceso al administrador.</span>
                      </motion.div>
                    ) : showGrid ? (
                      <ModuleGrid modules={orderedModules} onOpen={handleOpenModule} className="launcher-module-grid" />
                    ) : (
                      <CircularLauncher
                        modules={orderedModules}
                        onOpen={handleOpenModule}
                        editMode={hubEditMode}
                        onOrderChange={setPendingOrder}
                        reserveX={wheelReserveX}
                      />
                    )}
                  </main>

                  <ProjectsSidebar
                    open={sidebarOpen}
                    setOpen={setSidebarOpen}
                    roleLabel={roleLabel}
                    editMode={hubEditMode}
                    onStartEdit={handleStartHubEdit}
                    onSaveEdit={handleSaveHubOrder}
                    onCancelEdit={handleCancelHubOrder}
                    onSignOut={salir}
                    onAdminNav={irAlAdmin}
                  />

                  <CommandPalette
                    open={commandOpen}
                    onClose={handleCloseCommand}
                    onRequestOpen={handleOpenCommand}
                    modules={orderedModules}
                    onOpen={handleOpenModule}
                  />
                </div>
              )}
            </div>
          </motion.div>

          {workspacePanes.map((tab) => (
            <div
              key={tab.id}
              // Oculto con is-parked y no con display:none: el módulo conserva su
              // distribución y al volver no tiene que rearmarla (ver index.css).
              className={`launcher-module-pane${activeWorkspaceTab === tab.id || outgoingWorkspaceTab === tab.id ? '' : ' is-parked'}`}
              data-workspace-panel-id={tab.id}
              data-workspace-active={activeWorkspaceTab === tab.id}
              style={{ zIndex: activeWorkspaceTab === tab.id ? 2 : 1 }}
            >
              {tab.src && (
                <iframe
                  className="launcher-module-frame"
                  title={tab.title}
                  src={tab.src}
                  onLoad={(event) => handleModuleFrameLoad(event, tab.id)}
                  referrerPolicy="no-referrer"
                  allow="clipboard-read; clipboard-write; fullscreen"
                  allowFullScreen
                />
              )}
              <AnimatePresence initial={false}>
                {(tab.status !== 'ready' || tab.moduleLoader) && (
                  <ModuleLoader
                    key="loader"
                    tab={tab}
                    visible={activeWorkspaceTab === tab.id || outgoingWorkspaceTab === tab.id}
                    reduceMotion={reduceMotion}
                    movil={isMobile}
                    onRetry={() => loadWorkspaceTab(tab.id)}
                  />
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>

      <AnimatePresence>
        {workspaceNotice && (
          <motion.div
            className="launcher-launch-notice is-error"
            role="alert"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: reduceMotion ? 0 : 0.2, ease: EASE }}
          >
            <AlertCircle className="launcher-launch-notice-icon" aria-hidden="true" />
            <span>{workspaceNotice.message}</span>
            <button type="button" onClick={() => setWorkspaceNotice(null)} aria-label="Cerrar aviso">
              <X aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {isExiting && <LauncherDespedida nombre={nombreCorto} fase={despedida} />}
    </>
  )
}
