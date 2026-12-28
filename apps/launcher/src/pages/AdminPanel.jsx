import { useEffect, useState, useCallback, useMemo, useRef, useDeferredValue, startTransition } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import gsap from 'gsap'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowLeft, UserPlus, AlertTriangle, Users, Activity } from 'lucide-react'
import { adminApi } from '../lib/adminApi'
import { useAuth } from '../lib/AuthContext'
import { C, EASE, ROLES, normText, sinWaapi } from './AdminPanel.styles'
import { PrimaryBtn } from './admin/AdminUi'
import { WaveBottom, WaveTop } from '../components/LauncherWaves'
import AdminDirectoryView from './admin/AdminDirectoryView'
import AdminConnectionsView from './admin/AdminConnectionsView'
import { Numero, useCascada, useEntradaPanel } from './admin/AdminEntrada'
import {
  PermissionsModal, EditModuleModal, CreateUserModal, EditUserModal,
  DeleteUserModal, ResetPasswordModal,
} from './admin/AdminModals'

// ══════════════════════════════════════════════════════════════════════════════
export default function AdminPanel() {
  const { profile } = useAuth()
  const isReadOnly = profile?.role !== 'admin'
  const currentUserId = profile?.id

  const [users, setUsers] = useState([])
  const [modules, setModules] = useState([])
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [selected, setSelected] = useState(null)
  const [editing, setEditing] = useState(null)
  const [editingUser, setEditingUser] = useState(null)
  const [deletingUser, setDeletingUser] = useState(null)
  const [resetUser, setResetUser] = useState(null)
  const [showCreate, setShowCreate] = useState(false)
  const [q, setQ] = useState('')
  const [fEst, setFEst] = useState(null)   // null | 'activos' | 'inactivos' | 'bloqueados'
  const [fRol, setFRol] = useState(null)   // null | rol
  const [busyIds, setBusyIds] = useState(() => new Set())
  const [vista, setVista] = useState('usuarios') // 'usuarios' | 'conexiones'

  const [toast, setToast] = useState(null) // { msg, type: 'ok' | 'error' }
  const toastTimer = useRef(null)

  const raizRef = useRef(null)
  useEntradaPanel(raizRef)
  useCascada(raizRef)

  // Volver al launcher: el panel se retira (contenido hacia abajo, fondo que se
  // apaga) y recién entonces cambia la ruta; la portada arma su propia entrada.
  const navigate = useNavigate()
  const volviendoRef = useRef(false)
  const volver = (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    const raiz = raizRef.current
    if (volviendoRef.current) return
    volviendoRef.current = true
    if (!raiz || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { navigate('/'); return }
    raiz.style.pointerEvents = 'none'
    const q = gsap.utils.selector(raiz)
    gsap.timeline({ defaults: { duration: 0.3, ease: 'power2.in', overwrite: 'auto' }, onComplete: () => navigate('/') })
      .to(q('.admin-header'), { autoAlpha: 0, y: -10 }, 0)
      .to(q('.admin-content'), { autoAlpha: 0, y: 10 }, 0)
      .to(q('.admin-backdrop'), { autoAlpha: 0, duration: 0.36, ease: 'power1.in' }, 0)
  }

  const notify = (msg, type = 'ok') => {
    clearTimeout(toastTimer.current)
    setToast({ msg, type })
    toastTimer.current = setTimeout(() => setToast(null), type === 'error' ? 4200 : 2800)
  }
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  const loadAll = useCallback(async () => {
    setLoading(true)
    const [u, m, l] = await Promise.all([
      adminApi.listUsers(),
      adminApi.listModules(),
      adminApi.listLogs(8),
    ])
    const errs = [u.error, m.error, l.error].filter(Boolean)
    // En una transición: React arma las tarjetas de a pedacitos, sin congelar la entrada del panel.
    startTransition(() => {
      if (!u.error) setUsers(u.data || [])
      if (!m.error) setModules(m.data || [])
      if (!l.error) setLogs(l.data || [])
      setError(errs.length ? (errs[0].message || 'No se pudieron cargar los datos del panel') : '')
      setLoading(false)
    })
  }, [])

  const loadUsers = useCallback(async () => { const { data, error: e } = await adminApi.listUsers(); if (!e) setUsers(data || []) }, [])
  const loadModules = useCallback(async () => { const { data, error: e } = await adminApi.listModules(); if (!e) setModules(data || []) }, [])
  const loadLogs = useCallback(async () => { const { data, error: e } = await adminApi.listLogs(8); if (!e) setLogs(data || []) }, [])

  useEffect(() => { loadAll() }, [loadAll])

  // Ejecuta una acción con estado ocupado + manejo real de errores (sin avisar éxito si falló).
  const runAction = async (id, action, okMsg, after) => {
    if (busyIds.has(id)) return
    setBusyIds(prev => new Set(prev).add(id))
    const { error: e } = await action()
    setBusyIds(prev => { const n = new Set(prev); n.delete(id); return n })
    if (e) { notify(e.message || 'No se pudo completar la acción', 'error'); return }
    notify(okMsg)
    after?.()
  }

  const toggleActive = u => runAction(
    u.id,
    () => adminApi.setActive(u.id, !u.is_active),
    u.is_active ? 'Usuario desactivado' : 'Usuario activado',
    () => { loadUsers(); loadLogs() },
  )
  const toggleBlocked = u => runAction(
    u.id,
    () => adminApi.setBlocked(u.id, !u.is_blocked),
    u.is_blocked ? 'Usuario desbloqueado' : 'Usuario bloqueado',
    () => { loadUsers(); loadLogs() },
  )
  const toggleModule = m => runAction(
    m.id,
    () => adminApi.updateModule(m.id, { is_active: !m.is_active }),
    m.is_active ? `"${m.name}" desactivado` : `"${m.name}" activado`,
    loadModules,
  )

  // Acciones de las tarjetas: el objeto no cambia entre renders (así el memo de
  // UserCard sirve) y siempre llama a la versión vigente de cada función.
  const alternar = useRef(null)
  alternar.current = { toggleActive, toggleBlocked }
  const acciones = useMemo(() => ({
    onToggleActive: (u) => alternar.current.toggleActive(u),
    onToggleBlocked: (u) => alternar.current.toggleBlocked(u),
    onPermissions: setSelected, onEditUser: setEditingUser,
    onResetPassword: setResetUser, onDeleteUser: setDeletingUser,
  }), [])

  const active = users.filter(u => u.is_active && !u.is_blocked).length
  const blocked = users.filter(u => u.is_blocked).length
  const activeMods = modules.filter(m => m.is_active).length
  const emailToName = Object.fromEntries(users.map(u => [u.email, u.full_name || u.username || u.email]))

  // ── Buscador + filtros ──
  // useDeferredValue mantiene el input fluido: el filtrado pesado se recalcula
  // en un render de menor prioridad mientras se sigue tipeando.
  const deferredQ = useDeferredValue(q)
  const terms = normText(deferredQ).split(/\s+/).filter(Boolean)
  const estadoDe = u => u.is_blocked ? 'bloqueados' : (u.is_active ? 'activos' : 'inactivos')
  const coincide = u => {
    const h = normText([u.full_name, u.username, u.email].filter(Boolean).join(' '))
    return terms.every(t => h.includes(t))
  }
  const vistos = users.filter(u => (!terms.length || coincide(u)) && (!fEst || estadoDe(u) === fEst) && (!fRol || u.role === fRol))
  const hayFiltro = !!(terms.length || fEst || fRol)
  const limpiar = () => { setQ(''); setFEst(null); setFRol(null) }
  const rolesPresentes = ROLES.filter(r => users.some(u => u.role === r))
  const toggleEst = v => (v == null ? setFEst(null) : setFEst(p => p === v ? null : v))

  const shared = {
    users, modules, logs, loading, error, onRetry: loadAll,
    vistos, terms, hayFiltro, fEst, fRol, setFRol, toggleEst, q, setQ, limpiar,
    rolesPresentes, active, blocked, activeMods, emailToName,
    isReadOnly, currentUserId, busyIds,
    acciones, onToggleModule: toggleModule, onEditModule: setEditing,
  }

  return (
    // La entrada la arma GSAP (useEntradaPanel + useCascada): el contenedor no
    // se desvanece entero, así el fondo celeste nunca queda en blanco.
    <div
      ref={raizRef}
      style={{ position: 'relative', minHeight: '100%', display: 'flex', flexDirection: 'column', fontFamily: '"Inter",system-ui,sans-serif', color: C.text1, isolation: 'isolate' }}
    >
      {/* Mismo fondo que la portada del launcher: celeste claro, la aérea del
          predio muy lavada y las ondas azules en las esquinas. Decorativo. */}
      <div className="admin-backdrop" aria-hidden="true">
        <div className="admin-backdrop-photo"><img src="/predio-alas.webp" alt="" decoding="async" /></div>
        <WaveTop />
        <WaveBottom />
      </div>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header
        className="admin-header"
        style={{
          // Sin desenfoque de fondo (28 dic 2026): el encabezado se mueve al entrar y al salir, y en PCs sin
          // placa de video el desenfoque se recalculaba en cada cuadro. Sobre la foto tan lavada, casi opaco se ve igual.
          background: 'rgba(255, 255, 255, 0.9)',
          borderBottom: `1px solid ${C.border}`,
          boxShadow: '0 6px 24px rgb(var(--alas-blue-rgb) / 0.08)',
          display: 'grid', gridTemplateColumns: 'auto 1fr auto',
          alignItems: 'center', gap: 16,
          padding: '10px 28px',
          position: 'sticky', top: 0, zIndex: 20,
        }}
      >
        <Link to="/" onClick={volver} aria-label="Volver al launcher"
          style={{ display: 'grid', placeItems: 'center', width: 34, height: 34, borderRadius: 10, background: 'rgb(var(--alas-blue-rgb) / 0.05)', border: `1px solid ${C.border}`, color: C.text3, textDecoration: 'none', flexShrink: 0, boxShadow: '0 1px 3px rgba(0,0,0,0.03)', transition: 'all 150ms ease' }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = C.borderHov; e.currentTarget.style.color = C.brand; e.currentTarget.style.background = C.brandLight }}
          onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.text3; e.currentTarget.style.background = 'rgb(var(--alas-blue-rgb) / 0.05)' }}
        >
          <ArrowLeft style={{ width: 15, height: 15 }} />
        </Link>

        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontFamily: '"Sora",system-ui,sans-serif', fontWeight: 800, fontSize: 15, color: C.text1, letterSpacing: '-0.03em', margin: 0 }}>
            Panel de administración
          </h1>
          <p style={{ fontSize: 11, fontWeight: 500, color: C.text4, margin: '1px 0 0', fontVariantNumeric: 'tabular-nums' }}>
            <Numero value={users.length} /> {users.length === 1 ? 'usuario' : 'usuarios'} · <Numero value={modules.length} /> {modules.length === 1 ? 'módulo' : 'módulos'}
          </p>
        </div>

        <img className="admin-header-logo" src="/alas_logo.png" alt="ALAS" draggable="false" />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, minWidth: 150 }}>
          {isReadOnly ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 99, background: 'rgb(var(--alas-amber-rgb) / 0.10)', border: '1px solid rgb(var(--alas-amber-rgb) / 0.28)', color: '#b45309', fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
              SOLO LECTURA
            </span>
          ) : (
            <PrimaryBtn onClick={() => setShowCreate(true)} icon={UserPlus}>Nuevo usuario</PrimaryBtn>
          )}
        </div>
      </header>

      {/* ── Content ────────────────────────────────────────────────────────── */}
      <div className="admin-content" style={{ position: 'relative', zIndex: 1, flex: 1, padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div role="tablist" aria-label="Secciones del panel" data-entra="arriba" style={{ display: 'inline-flex', alignSelf: 'flex-start', padding: 4, borderRadius: 12, background: 'rgba(255,255,255,0.78)', border: `1px solid ${C.border}`, boxShadow: '0 6px 18px rgb(var(--alas-blue-rgb) / 0.08)' }}>
          {[{ id: 'usuarios', label: 'Usuarios', icon: Users }, { id: 'conexiones', label: 'Conexiones', icon: Activity }].map(({ id, label, icon: Icon }) => {
            const on = vista === id
            return (
              <button type="button" role="tab" key={id} aria-selected={on} onClick={() => setVista(id)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 7, height: 34, padding: '0 16px', borderRadius: 9, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, fontFamily: 'inherit', background: on ? `linear-gradient(135deg,${C.brand},${C.brandDark})` : 'transparent', color: on ? '#fff' : C.text3, boxShadow: on ? '0 4px 12px rgb(var(--alas-blue-rgb) / 0.25)' : 'none', transition: 'all 160ms ease' }}>
                <Icon style={{ width: 14, height: 14 }} />{label}
              </button>
            )
          })}
        </div>
        {vista === 'usuarios'
          ? <AdminDirectoryView {...shared} />
          : <AdminConnectionsView isReadOnly={isReadOnly} currentUserId={currentUserId} notify={notify} />}
      </div>

      {/* Modals */}
      <AnimatePresence>
        {selected && <PermissionsModal user={selected} modules={modules} onClose={() => setSelected(null)} notify={notify} />}
      </AnimatePresence>
      <AnimatePresence>
        {editing && <EditModuleModal module={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); loadModules(); notify('Módulo actualizado') }} notify={notify} />}
      </AnimatePresence>
      <AnimatePresence>
        {editingUser && <EditUserModal user={editingUser} onClose={() => setEditingUser(null)} onSaved={() => { setEditingUser(null); loadUsers(); loadLogs() }} notify={notify} />}
      </AnimatePresence>
      <AnimatePresence>
        {deletingUser && <DeleteUserModal user={deletingUser} onClose={() => setDeletingUser(null)} onDeleted={() => { setDeletingUser(null); loadUsers(); loadLogs() }} notify={notify} />}
      </AnimatePresence>
      <AnimatePresence>
        {resetUser && <ResetPasswordModal user={resetUser} onClose={() => setResetUser(null)} onDone={() => { setResetUser(null); loadLogs() }} notify={notify} />}
      </AnimatePresence>
      <AnimatePresence>
        {showCreate && <CreateUserModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); loadUsers(); loadLogs(); notify('Usuario creado') }} notify={notify} />}
      </AnimatePresence>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div role={toast.type === 'error' ? 'alert' : 'status'}
            initial={{ opacity: 0, y: 16, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.95 }} onUpdate={sinWaapi}
            transition={{ duration: 0.22, ease: EASE }}
            style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', background: C.surface, border: `1px solid ${toast.type === 'error' ? 'rgb(var(--alas-red-rgb) / 0.3)' : C.border}`, borderRadius: 12, padding: '9px 20px', fontSize: 13, fontWeight: 500, color: toast.type === 'error' ? '#b91c1c' : C.text1, boxShadow: '0 8px 24px rgb(var(--alas-ink-rgb) / 0.12)', fontFamily: '"Inter",system-ui,sans-serif', zIndex: 9999, maxWidth: 'min(520px, calc(100vw - 32px))', display: 'flex', alignItems: 'center', gap: 8 }}
          >
            {toast.type === 'error'
              ? <AlertTriangle style={{ width: 14, height: 14, color: C.red, flexShrink: 0 }} />
              : <span style={{ width: 7, height: 7, borderRadius: '50%', background: C.green, flexShrink: 0 }} />}
            <span>{toast.msg}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
