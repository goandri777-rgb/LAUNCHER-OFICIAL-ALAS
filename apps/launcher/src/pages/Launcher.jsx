import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import gsap from 'gsap'
import { AlertCircle, Home, Plus, X } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { useModules } from '../hooks/useModules'
import { getModuleIcon } from '../data/icons'
import CircularLauncher from '../components/CircularLauncher'
import CommandPalette from '../components/CommandPalette'
import MobileHub from '../components/MobileHub'
import ProjectsSidebar from '../components/ProjectsSidebar'

const EASE = [0.16, 1, 0.3, 1]

// El saludo cambia con la hora del equipo del usuario.
function saludoDeLaHora(d = new Date()) {
  const h = d.getHours()
  if (h >= 5  && h < 12) return 'Buen día'
  if (h >= 12 && h < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

const ROLE_LABEL = {
  admin: 'Administrador',
  supervisor: 'Supervisor',
  operador: 'Operador',
  registro: 'Registro',
  calendario: 'Calendario',
  acuses: 'Acuses',
  invitado: 'Invitado',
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

function loadOrder(userId) {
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

function applyOrder(modules, savedKeys) {
  if (!savedKeys?.length) return groupByState(modules)
  const moduleByKey = Object.fromEntries(modules.map((module) => [module.key, module]))
  const ordered = savedKeys.filter((key) => moduleByKey[key]).map((key) => moduleByKey[key])
  const remaining = groupByState(modules.filter((module) => !savedKeys.includes(module.key)))
  return [...ordered, ...remaining]
}

export default function Launcher() {
  const { profile, loading: authLoading, signOut, stopEntry } = useAuth()
  const { modules, loading: modulesLoading, openModule } = useModules()
  const isMobile = useIsMobile()
  const reduceMotion = useReducedMotion()

  const [isExiting, setIsExiting] = useState(false)
  const [pendingOpenCount, setPendingOpenCount] = useState(0)
  const [hubEditMode, setHubEditMode] = useState(false)
  const [pendingOrder, setPendingOrder] = useState(null)
  const [hubOrderVersion, setHubOrderVersion] = useState(0)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [commandOpen, setCommandOpen] = useState(false)
  const [workspaceTabs, setWorkspaceTabs] = useState([])
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState('home')
  const [draggingWorkspaceTab, setDraggingWorkspaceTab] = useState(null)
  const [workspaceNotice, setWorkspaceNotice] = useState(null)
  const tabSequence = useRef(0)
  const workspaceTabDragRef = useRef(null)
  const suppressWorkspaceTabClickUntil = useRef(0)
  const workspaceTabListRef = useRef(null)
  const openingModules = useRef(new Set())
  const closingWorkspaceTabs = useRef(new Set())
  const closingWorkspaceTweens = useRef(new Map())
  const workspaceNavRef = useRef(null)
  const workspacePanelRef = useRef(null)
  const newModuleIconRef = useRef(null)

  useLayoutEffect(() => {
    const nav = workspaceNavRef.current
    if (!nav || reduceMotion) return undefined
    const tween = gsap.fromTo(nav,
      { y: -8, autoAlpha: 0 },
      { y: 0, autoAlpha: 1, duration: 0.34, ease: 'power3.out', clearProps: 'transform,opacity,visibility' },
    )
    return () => tween.revert()
  }, [reduceMotion])

  useLayoutEffect(() => {
    const selectedTab = workspaceNavRef.current?.querySelector('.launcher-workspace-tab.is-active')
    if (!selectedTab) return undefined

    const tabList = selectedTab.closest('.launcher-workspace-tab-list')
    const tabItem = selectedTab.closest('.launcher-workspace-tab-item') || selectedTab
    if (tabList) {
      const tabRect = tabItem.getBoundingClientRect()
      const listRect = tabList.getBoundingClientRect()
      const scrollRight = tabRect.right - listRect.right
      const scrollLeft = listRect.left - tabRect.left
      if (scrollRight > 0) {
        tabList.scrollTo({ left: tabList.scrollLeft + scrollRight + 8, behavior: reduceMotion ? 'auto' : 'smooth' })
      } else if (scrollLeft > 0) {
        tabList.scrollTo({ left: Math.max(0, tabList.scrollLeft - scrollLeft - 8), behavior: reduceMotion ? 'auto' : 'smooth' })
      }
    }

    if (reduceMotion) return undefined
    const tween = gsap.fromTo(selectedTab,
      { y: 3, scale: 0.99 },
      { y: 0, scale: 1, duration: 0.22, ease: 'power2.out', clearProps: 'transform' },
    )
    return () => tween.revert()
  }, [activeWorkspaceTab, reduceMotion])

  useLayoutEffect(() => {
    const activeContent = workspacePanelRef.current?.querySelector('[data-workspace-active="true"]')
    if (!activeContent || reduceMotion) return undefined
    const tween = gsap.fromTo(activeContent,
      { autoAlpha: 0, y: 7 },
      {
        autoAlpha: 1,
        y: 0,
        duration: 0.3,
        ease: 'power3.out',
        clearProps: 'opacity,visibility,transform',
      },
    )
    return () => tween.revert()
  }, [activeWorkspaceTab, reduceMotion])

  useEffect(() => () => {
    closingWorkspaceTweens.current.forEach((tween) => tween.kill())
    closingWorkspaceTweens.current.clear()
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

  const handleSaveHubOrder = () => {
    if (profile?.id && pendingOrder?.length) {
      saveOrder(profile.id, pendingOrder.map((module) => module.key))
      setHubOrderVersion((version) => version + 1)
    }
    setHubEditMode(false)
    setPendingOrder(null)
  }

  const handleCancelHubOrder = () => {
    setHubEditMode(false)
    setPendingOrder(null)
  }

  const handleOpenModule = useCallback(async (key) => {
    setCommandOpen(false)
    const existingTab = workspaceTabs.find((tab) => tab.moduleKey === key)
    if (existingTab) {
      const closingTween = closingWorkspaceTweens.current.get(existingTab.id)
      if (closingTween) {
        closingTween.kill()
        closingWorkspaceTweens.current.delete(existingTab.id)
        closingWorkspaceTabs.current.delete(existingTab.id)
        const tabElement = workspaceNavRef.current?.querySelector(`[data-workspace-tab-id="${existingTab.id}"]`)
        if (tabElement) gsap.set(tabElement, { clearProps: 'opacity,visibility,transform' })
      }
      setActiveWorkspaceTab(existingTab.id)
      return { ok: true, keepLauncherOpen: true }
    }
    if (openingModules.current.has(key)) return { ok: false, reason: 'Este módulo ya se está preparando' }

    openingModules.current.add(key)
    setPendingOpenCount((count) => count + 1)
    try {
      const result = await openModule(key)
      if (!result?.ok) {
        const reason = result?.reason || 'No se pudo abrir el módulo'
        setWorkspaceNotice({ message: reason })
        return result || { ok: false, reason }
      }
      if (!result.url) {
        const reason = 'El módulo no devolvió una dirección válida'
        setWorkspaceNotice({ message: reason })
        return { ok: false, reason }
      }

      const module = modules.find((item) => item.key === key)
      const destination = new URL(result.url)
      if (result.token) destination.searchParams.set('alas_token', result.token)
      const id = `module-${++tabSequence.current}`
      setWorkspaceTabs((tabs) => [...tabs, {
        id,
        moduleKey: key,
        title: module?.name || key,
        src: destination.toString(),
      }])
      setActiveWorkspaceTab(id)
      return { ...result, keepLauncherOpen: true }
    } catch {
      const reason = 'No se pudo preparar el módulo. Revisá la conexión e intentá de nuevo.'
      setWorkspaceNotice({ message: reason })
      return { ok: false, reason }
    } finally {
      openingModules.current.delete(key)
      setPendingOpenCount((count) => Math.max(0, count - 1))
    }
  }, [modules, openModule, workspaceTabs])

  const closeWorkspaceTab = useCallback((id) => {
    const closingIndex = workspaceTabs.findIndex((tab) => tab.id === id)
    if (activeWorkspaceTab === id) {
      const nextTab = workspaceTabs[closingIndex - 1] || workspaceTabs[closingIndex + 1]
      setActiveWorkspaceTab(nextTab?.id || 'home')
    }
    if (closingWorkspaceTabs.current.has(id)) return

    const tabElement = workspaceNavRef.current?.querySelector(`[data-workspace-tab-id="${id}"]`)
    const finishClose = () => {
      closingWorkspaceTweens.current.delete(id)
      closingWorkspaceTabs.current.delete(id)
      setWorkspaceTabs((tabs) => tabs.filter((tab) => tab.id !== id))
    }

    if (!tabElement || reduceMotion) {
      finishClose()
      return
    }

    closingWorkspaceTabs.current.add(id)
    const tween = gsap.to(tabElement, {
      autoAlpha: 0,
      scaleX: 0.92,
      transformOrigin: 'left center',
      duration: 0.17,
      ease: 'power2.in',
      onComplete: finishClose,
    })
    closingWorkspaceTweens.current.set(id, tween)
  }, [activeWorkspaceTab, reduceMotion, workspaceTabs])

  const moveWorkspaceTab = useCallback((draggedId, targetId, afterTarget) => {
    if (draggedId === targetId) return
    setWorkspaceTabs((tabs) => {
      const fromIndex = tabs.findIndex((tab) => tab.id === draggedId)
      if (fromIndex < 0) return tabs
      const next = [...tabs]
      const [draggedTab] = next.splice(fromIndex, 1)
      const targetIndex = next.findIndex((tab) => tab.id === targetId)
      if (targetIndex < 0) return tabs
      next.splice(targetIndex + (afterTarget ? 1 : 0), 0, draggedTab)
      if (next.every((tab, index) => tab.id === tabs[index]?.id)) return tabs
      return next
    })
  }, [])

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
        setActiveWorkspaceTab(drag.id)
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
    setActiveWorkspaceTab('home')
    if (reduceMotion || !newModuleIconRef.current) return
    gsap.killTweensOf(newModuleIconRef.current)
    gsap.fromTo(newModuleIconRef.current,
      { rotation: -90, scale: 0.72 },
      { rotation: 0, scale: 1, duration: 0.34, ease: 'back.out(1.7)', clearProps: 'transform' },
    )
  }

  const handleModuleFrameLoad = useCallback((event, id) => {
    // Los módulos ya envían de vuelta al Launcher al cerrar sesión. Si esa
    // navegación ocurre dentro del iframe, detectamos el retorno same-origin
    // y mostramos Inicio en la ventana principal.
    try {
      if (event.currentTarget.contentWindow.location.origin !== window.location.origin) return
      setWorkspaceTabs((tabs) => tabs.filter((tab) => tab.id !== id))
      setActiveWorkspaceTab('home')
    } catch {
      // El documento del módulo es cross-origin durante su uso normal.
    }
  }, [])

  // Sin y:0 el contenedor se quedaba 10 px abajo (el valor de 'initial') y el
  // alto 100% terminaba 10 px fuera de la pantalla.
  const exitState = isExiting
    ? { opacity: 0, y: 0, scale: 0.965, filter: 'blur(8px)' }
    : { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }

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
      </div>

      <div
        className="launcher-workspace"
        style={{ position: 'relative', zIndex: 1 }}
      >
        <nav ref={workspaceNavRef} className="launcher-workspace-tabs" aria-label="Pestañas de ALAS">
          <button
            type="button"
            aria-current={activeWorkspaceTab === 'home' ? 'page' : undefined}
            className={`launcher-workspace-tab launcher-home-tab${activeWorkspaceTab === 'home' ? ' is-active' : ''}`}
            onClick={() => setActiveWorkspaceTab('home')}
          >
            <Home aria-hidden="true" />
            <span>Inicio</span>
          </button>

          <div ref={workspaceTabListRef} className="launcher-workspace-tab-list">
            {workspaceTabs.map((tab) => {
              const ModuleIcon = getModuleIcon(tab.moduleKey)
              const isActive = activeWorkspaceTab === tab.id
              return (
                <motion.div
                  key={tab.id}
                  data-workspace-tab-id={tab.id}
                  layout="position"
                  transition={{ layout: { type: 'spring', stiffness: 520, damping: 38, mass: 0.7 } }}
                  className={`launcher-workspace-tab-item${isActive ? ' is-active' : ''}${draggingWorkspaceTab === tab.id ? ' is-dragging' : ''}`}
                >
                  <button
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    className={`launcher-workspace-tab${isActive ? ' is-active' : ''}`}
                    title={`${tab.title} · Mantén y arrastra para reordenar`}
                    draggable={false}
                    onPointerDown={(event) => handleWorkspaceTabPointerDown(event, tab.id)}
                    onClick={(event) => {
                      if (performance.now() < suppressWorkspaceTabClickUntil.current) {
                        event.preventDefault()
                        return
                      }
                      if (!closingWorkspaceTabs.current.has(tab.id)) setActiveWorkspaceTab(tab.id)
                    }}
                  >
                    <ModuleIcon aria-hidden="true" />
                    <span>{tab.title}</span>
                  </button>
                  <button
                    type="button"
                    className="launcher-workspace-tab-close"
                    aria-label={`Cerrar ${tab.title}`}
                    title={`Cerrar ${tab.title}`}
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
                </motion.div>
              )
            })}
          </div>

          <button
            type="button"
            className="launcher-workspace-new"
            title="Elegir otro módulo"
            aria-label="Elegir otro módulo"
            onClick={handleChooseModule}
          >
            <Plus ref={newModuleIconRef} aria-hidden="true" />
          </button>

        </nav>

        <div ref={workspacePanelRef} className="launcher-workspace-panel">
          <motion.div
            className="launcher-home-panel"
            style={{ display: activeWorkspaceTab === 'home' ? 'block' : 'none' }}
            initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.985 }}
            animate={exitState}
            transition={{
              duration: reduceMotion ? 0 : isExiting ? 0.26 : 0.48,
              ease: isExiting ? [0.4, 0, 1, 1] : EASE,
            }}
            onAnimationComplete={() => {
              if (isExiting) signOut()
            }}
          >
            <div
              className="launcher-workspace-home-content"
              data-workspace-active={activeWorkspaceTab === 'home'}
            >
              {isMobile ? (
                <MobileHub
                  profile={profile}
                  modules={orderedModules}
                  onOpen={handleOpenModule}
                  onSignOut={() => setIsExiting(true)}
                  canAdmin={profile?.role === 'admin'}
                  roleLabel={roleLabel}
                  onAdminNav={stopEntry}
                />
              ) : (
                <div className="launcher-desktop-shell">
                  {/* Aerea del predio como fondo. Es decorativa: aria-hidden y sin
                      pointer-events, para que no se cruce con lectores ni con clicks. */}
                  <div className="launcher-photo" aria-hidden>
                    <img src="/predio-alas.webp" alt="" decoding="async" />
                  </div>

                  <motion.header
                    className="launcher-brand"
                    initial={reduceMotion ? false : { opacity: 0, y: -18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.7, ease: EASE, delay: reduceMotion ? 0 : 0.08 }}
                  >
                    <img src="/alas_logo.png" alt="ALAS" />
                  </motion.header>

                  <motion.div
                    className="launcher-hello"
                    initial={reduceMotion ? false : { opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.7, ease: EASE, delay: reduceMotion ? 0 : 0.16 }}
                  >
                    <h1 className="launcher-hello-title">
                      <span>{saludo},</span> <b>{nombreCorto}</b>
                    </h1>
                    <small className="launcher-hello-role"><i aria-hidden />{roleLabel}</small>
                  </motion.div>

                  <main className="launcher-orbit-stage">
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
                    ) : (
                      <CircularLauncher
                        modules={orderedModules}
                        onOpen={handleOpenModule}
                        editMode={hubEditMode}
                        onOrderChange={setPendingOrder}
                      />
                    )}
                  </main>

                  <ProjectsSidebar
                    open={sidebarOpen}
                    setOpen={setSidebarOpen}
                    roleLabel={roleLabel}
                    editMode={hubEditMode}
                    onStartEdit={() => setHubEditMode(true)}
                    onSaveEdit={handleSaveHubOrder}
                    onCancelEdit={handleCancelHubOrder}
                    onSignOut={() => setIsExiting(true)}
                    onAdminNav={stopEntry}
                  />

                  <CommandPalette
                    open={commandOpen}
                    onClose={() => setCommandOpen(false)}
                    onRequestOpen={() => setCommandOpen(true)}
                    modules={orderedModules}
                    onOpen={handleOpenModule}
                  />
                </div>
              )}
            </div>
          </motion.div>

          {workspaceTabs.map((tab) => (
            <iframe
              key={tab.id}
              className="launcher-module-frame"
              data-workspace-active={activeWorkspaceTab === tab.id}
              title={tab.title}
              src={tab.src}
              onLoad={(event) => handleModuleFrameLoad(event, tab.id)}
              style={{ display: activeWorkspaceTab === tab.id ? 'block' : 'none' }}
              referrerPolicy="no-referrer"
              allow="clipboard-read; clipboard-write; fullscreen"
              allowFullScreen
            />
          ))}
        </div>
      </div>

      <AnimatePresence>
        {pendingOpenCount > 0 && (
          <motion.div
            className="launcher-workspace-loading"
            role="status"
            initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: reduceMotion ? 0 : 0.2, ease: EASE }}
          >
            Preparando módulo…
          </motion.div>
        )}
      </AnimatePresence>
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
    </>
  )
}
