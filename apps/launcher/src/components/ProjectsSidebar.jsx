import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, Reorder, useReducedMotion } from 'framer-motion'
import gsap from 'gsap'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  GripVertical,
  KeyRound,
  LayoutGrid,
  LogOut,
  Plus,
  Settings2,
  X,
} from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { api } from '../lib/api'
import { SOFT_EASE, useRevealReady } from '../lib/reveal'

const EASE = [0.16, 1, 0.3, 1]
// Sin tiempo real: se refresca cada tanto y al volver a la pestaña.
const POLL_MS = 60000

const STATUS = [
  { value: 'trabajando', label: 'Trabajando', color: '#34d399' },
  { value: 'en-pruebas', label: 'En pruebas', color: '#fbbf24' },
  { value: 'pausado', label: 'Pausado', color: 'rgb(var(--alas-mist-rgb))' },
]

const statusData = (value) => STATUS.find((status) => status.value === value) || STATUS[0]

// Contador de proyectos: sube desde el último valor mostrado. El número lo
// escribe GSAP en un span que React no toca; el lector de pantalla lee el
// valor final del texto oculto.
function CountUp({ value, start, delay = 0, reduceMotion }) {
  const numberRef = useRef(null)
  const shown = useRef(0)

  useLayoutEffect(() => {
    const el = numberRef.current
    if (!el) return undefined
    if (value == null) { el.textContent = '…'; return undefined }
    if (!start) { el.textContent = String(shown.current); return undefined }
    if (reduceMotion || shown.current === value) {
      shown.current = value
      el.textContent = String(value)
      return undefined
    }
    const counter = { v: shown.current }
    const tween = gsap.to(counter, {
      v: value,
      duration: Math.min(1.2, 0.5 + Math.abs(value - shown.current) * 0.08),
      delay,
      ease: 'power2.out',
      onUpdate: () => { el.textContent = String(Math.round(counter.v)) },
    })
    return () => {
      tween.kill()
      shown.current = value
      el.textContent = String(value)
    }
  }, [value, start]) // eslint-disable-line

  return (
    <b>
      <span ref={numberRef} aria-hidden="true" />
      <span className="sr-only">{value == null ? 'Cargando' : `${value} proyectos`}</span>
    </b>
  )
}

export default function ProjectsSidebar({
  open,
  setOpen,
  roleLabel,
  editMode,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onSignOut,
  onAdminNav,
}) {
  const { profile, openPasswordDialog } = useAuth()
  const reduceMotion = useReducedMotion()
  // El panel entra último en la coreografía de la portada; después, abrir y
  // cerrar usa el deslizamiento normal.
  const ready = useRevealReady()
  const introDone = useRef(false)
  const isAdmin = profile?.role === 'admin'

  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [newStatus, setNewStatus] = useState('trabajando')
  const [saveError, setSaveError] = useState('')
  // Mientras el panel se desliza no lleva backdrop-filter (ver .is-moving).
  const [moving, setMoving] = useState(false)
  const nameInputRef = useRef(null)
  const reorderTimer = useRef(null)

  const fetchProjects = useCallback(async () => {
    const { data, error } = await api('/sidebar-projects')
    if (!error && data?.data) setProjects(data.data)
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchProjects()
    const poll = setInterval(() => { if (document.visibilityState === 'visible') fetchProjects() }, POLL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') fetchProjects() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(poll)
      clearTimeout(reorderTimer.current)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [fetchProjects])

  const openAdding = () => {
    setSaveError('')
    setAdding(true)
    setTimeout(() => nameInputRef.current?.focus(), 80)
  }

  const handleAdd = async () => {
    const cleanName = newName.trim()
    if (!cleanName || !isAdmin) return

    setSaveError('')
    const maxPosition = projects.length
      ? Math.max(...projects.map((project) => Number(project.position) || 0)) + 1
      : 0
    const { data, error } = await api('/sidebar-projects', {
      method: 'POST',
      body: { name: cleanName, status: newStatus, position: maxPosition },
    })

    if (error) {
      setSaveError(error.message)
      return
    }

    setProjects((current) => [...current, data.data[0]])
    setNewName('')
    setNewStatus('trabajando')
    setAdding(false)
  }

  const handleDelete = async (id) => {
    if (!isAdmin) return
    const previous = projects
    setProjects((current) => current.filter((project) => project.id !== id))
    const { error } = await api(`/sidebar-projects/${id}`, { method: 'DELETE' })
    if (error) setProjects(previous)
  }

  const handleCycleStatus = async (id) => {
    if (!isAdmin) return
    const project = projects.find((item) => item.id === id)
    if (!project) return
    const currentIndex = STATUS.findIndex((status) => status.value === project.status)
    const nextStatus = STATUS[(currentIndex + 1) % STATUS.length]
    setProjects((current) => current.map((item) => (
      item.id === id ? { ...item, status: nextStatus.value } : item
    )))
    const { error } = await api(`/sidebar-projects/${id}`, { method: 'PATCH', body: { status: nextStatus.value } })
    if (error) fetchProjects()
  }

  // Reorder dispara en cada movimiento del arrastre: se guarda una sola vez al soltar.
  const handleReorder = useCallback((newOrder) => {
    if (!isAdmin) return
    setProjects(newOrder)
    clearTimeout(reorderTimer.current)
    reorderTimer.current = setTimeout(async () => {
      const { error } = await api('/sidebar-projects/reorder', { method: 'POST', body: { ids: newOrder.map((p) => p.id) } })
      if (error) fetchProjects()
    }, 400)
  }, [isAdmin, fetchProjects])

  const initial = (profile?.full_name || profile?.username || 'U').charAt(0).toUpperCase()

  return (
    <>
      <AnimatePresence>
        {!open && (
          <motion.button
            type="button"
            className="launcher-panel-trigger"
            // transform como texto: Framer lo delega al compositor (WAAPI).
            initial={reduceMotion ? false : { opacity: 0, transform: 'translate3d(10px, 0, 0) scale(0.94)' }}
            animate={ready ? { opacity: 1, transform: 'translate3d(0px, 0, 0) scale(1)' } : { opacity: 0, transform: 'translate3d(10px, 0, 0) scale(0.94)' }}
            exit={{ opacity: 0, transform: 'translate3d(10px, 0, 0) scale(0.96)' }}
            transition={{ duration: reduceMotion ? 0 : 0.45, ease: SOFT_EASE, delay: reduceMotion || introDone.current ? 0 : 0.85 }}
            onAnimationComplete={() => { if (ready) introDone.current = true }}
            onClick={() => setOpen(true)}
            aria-label="Abrir panel de operaciones"
            data-tip="Panel de operaciones"
            data-tip-placement="left"
          >
            <ChevronLeft aria-hidden />
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <motion.aside
            className={`launcher-side-panel${moving ? ' is-moving' : ''}`}
            onAnimationStart={() => { if (!reduceMotion) setMoving(true) }}
            initial={reduceMotion ? false : { transform: `translate3d(${introDone.current ? 370 : 32}px, 0, 0)`, opacity: 0 }}
            animate={ready ? { transform: 'translate3d(0px, 0, 0)', opacity: 1 } : { transform: 'translate3d(32px, 0, 0)', opacity: 0 }}
            exit={{ transform: 'translate3d(370px, 0, 0)', opacity: 0, transition: { duration: reduceMotion ? 0 : 0.42, ease: [0.4, 0, 0.6, 1] } }}
            transition={reduceMotion
              ? { duration: 0 }
              : introDone.current
                ? { duration: 0.55, ease: SOFT_EASE }
                : { duration: 1.05, ease: SOFT_EASE, delay: 0.85 }}
            onAnimationComplete={() => {
              setMoving(false)
              if (ready) introDone.current = true
            }}
            aria-label="Panel de operaciones"
          >
            <div className="side-panel-profile">
              <div className="side-panel-top">
              <AnimatePresence mode="wait" initial={false}>
                {editMode ? (
                  <motion.div
                    key="editing"
                    className="side-panel-edit-actions"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                  >
                    <button type="button" onClick={onCancelEdit}><X aria-hidden />Cancelar</button>
                    <button type="button" className="primary" onClick={onSaveEdit}><Check aria-hidden />Guardar</button>
                  </motion.div>
                ) : (
                  <motion.button
                    key="order"
                    type="button"
                    className="side-panel-order"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={onStartEdit}
                  >
                    <LayoutGrid aria-hidden /> Ordenar hub
                  </motion.button>
                )}
              </AnimatePresence>
              <button
                type="button"
                className="side-panel-close"
                onClick={() => setOpen(false)}
                aria-label="Cerrar panel"
                data-tip="Ocultar panel"
                data-tip-placement="left"
              >
                <ChevronRight aria-hidden />
              </button>
              </div>

              <div className="side-panel-account-actions">
                {isAdmin && (
                  <Link to="/admin" onClick={onAdminNav}>
                    <Settings2 aria-hidden /> Admin
                  </Link>
                )}
                <button type="button" onClick={openPasswordDialog} data-tip="Cambiar mi contraseña">
                  <KeyRound aria-hidden /> Clave
                </button>
                <button type="button" onClick={onSignOut}>
                  <LogOut aria-hidden /> Salir
                </button>
              </div>
            </div>

            <div className="side-panel-divider" />

            <section className="side-panel-projects">
              <header>
                <span><FolderOpen aria-hidden /> Proyectos</span>
                <CountUp
                  value={loading ? null : projects.length}
                  start={ready}
                  delay={introDone.current ? 0 : 1.15}
                  reduceMotion={reduceMotion}
                />
              </header>

              {/* Las tarjetas entran en cascada recién con el revelado (is-ready);
                  en la entrada esperan a que el panel termine de llegar. */}
              <div
                className={`side-panel-project-list${ready ? ' is-ready' : ''}`}
                style={{ '--card-delay': introDone.current ? '0ms' : '1000ms' }}
              >
                {!loading && projects.length === 0 && !adding && (
                  <div className="side-panel-empty">
                    <p>Sin proyectos aún.</p>
                    {isAdmin && <button type="button" onClick={openAdding}>Añadir el primero</button>}
                  </div>
                )}

                {loading && (
                  <div className="side-panel-skeletons" aria-label="Cargando proyectos">
                    <i /><i /><i />
                  </div>
                )}

                {!loading && projects.length > 0 && (
                  <Reorder.Group axis="y" values={projects} onReorder={handleReorder}>
                    {projects.map((project, index) => {
                      const status = statusData(project.status)
                      return (
                        <Reorder.Item
                          key={project.id}
                          value={project}
                          dragListener={isAdmin}
                          className={`side-panel-project${isAdmin ? ' is-draggable' : ''}`}
                          whileDrag={isAdmin ? { scale: 1.025, zIndex: 20 } : undefined}
                          style={{ '--i': Math.min(index, 8) }}
                        >
                          <span className="side-panel-project-icon" aria-hidden="true"><FolderOpen /></span>
                          <div>
                            {isAdmin && <GripVertical aria-hidden />}
                            <strong data-tip={project.name} data-tip-overflow>{project.name}</strong>
                            {isAdmin && (
                              <button
                                type="button"
                                onPointerDown={(event) => event.stopPropagation()}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  handleDelete(project.id)
                                }}
                                aria-label={`Eliminar ${project.name}`}
                                data-tip="Eliminar proyecto"
                                data-tip-tone="danger"
                              >
                                <X aria-hidden />
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            className="side-panel-status"
                            disabled={!isAdmin}
                            onPointerDown={(event) => event.stopPropagation()}
                            onClick={() => handleCycleStatus(project.id)}
                            style={{ '--project-status': status.color }}
                          >
                            <i /> {status.label}
                          </button>
                        </Reorder.Item>
                      )
                    })}
                  </Reorder.Group>
                )}

                <AnimatePresence>
                  {adding && isAdmin && (
                    <motion.div
                      className="side-panel-add-form"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                    >
                      <input
                        ref={nameInputRef}
                        value={newName}
                        onChange={(event) => {
                          setNewName(event.target.value)
                          setSaveError('')
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') handleAdd()
                          if (event.key === 'Escape') setAdding(false)
                        }}
                        placeholder="Nombre del proyecto…"
                        aria-label="Nombre del proyecto"
                      />
                      <div className="side-panel-status-options">
                        {STATUS.map((status) => (
                          <button
                            type="button"
                            key={status.value}
                            className={newStatus === status.value ? 'selected' : ''}
                            onClick={() => setNewStatus(status.value)}
                          >
                            {status.label}
                          </button>
                        ))}
                      </div>
                      {saveError && <p>{saveError}</p>}
                      <div className="side-panel-form-actions">
                        <button type="button" className="primary" disabled={!newName.trim()} onClick={handleAdd}>
                          <Check aria-hidden /> Añadir
                        </button>
                        <button type="button" onClick={() => setAdding(false)} aria-label="Cancelar" data-tip="Cancelar">
                          <X aria-hidden />
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </section>

            {isAdmin && !adding && (
              <footer className="side-panel-footer">
                <button type="button" onClick={openAdding}><Plus aria-hidden /> Nuevo proyecto</button>
              </footer>
            )}
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  )
}
