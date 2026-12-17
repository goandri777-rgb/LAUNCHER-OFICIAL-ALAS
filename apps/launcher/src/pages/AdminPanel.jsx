import { useEffect, useState, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowLeft, UserPlus, LayoutGrid, ListTree, AlertTriangle } from 'lucide-react'
import { adminApi } from '../lib/adminApi'
import { useAuth } from '../lib/AuthContext'
import {
  C, EASE, ROLES, normText,
} from './AdminPanel.styles'
import { PrimaryBtn } from './admin/AdminUi'
import AdminBoardView from './admin/AdminBoardView'
import AdminDirectoryView from './admin/AdminDirectoryView'
import {
  PermissionsModal, EditModuleModal, CreateUserModal, EditUserModal,
  DeleteUserModal, ResetPasswordModal,
} from './admin/AdminModals'

const VIEW_KEY = 'alas.admin.view'

function readInitialView() {
  try {
    return localStorage.getItem(VIEW_KEY) === 'directory' ? 'directory' : 'board'
  } catch { return 'board' }
}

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

  const [view, setView] = useState(readInitialView)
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

  const [toast, setToast] = useState(null) // { msg, type: 'ok' | 'error' }
  const toastTimer = useRef(null)

  const notify = (msg, type = 'ok') => {
    clearTimeout(toastTimer.current)
    setToast({ msg, type })
    toastTimer.current = setTimeout(() => setToast(null), type === 'error' ? 4200 : 2800)
  }
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  const changeView = v => {
    setView(v)
    try { localStorage.setItem(VIEW_KEY, v) } catch { }
  }

  const loadAll = useCallback(async () => {
    setLoading(true)
    const [u, m, l] = await Promise.all([
      adminApi.listUsers(),
      adminApi.listModules(),
      adminApi.listLogs(8),
    ])
    const errs = [u.error, m.error, l.error].filter(Boolean)
    if (!u.error) setUsers(u.data || [])
    if (!m.error) setModules(m.data || [])
    if (!l.error) setLogs(l.data || [])
    setError(errs.length ? (errs[0].message || 'No se pudieron cargar los datos del panel') : '')
    setLoading(false)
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

  const active = users.filter(u => u.is_active && !u.is_blocked).length
  const blocked = users.filter(u => u.is_blocked).length
  const activeMods = modules.filter(m => m.is_active).length
  const emailToName = Object.fromEntries(users.map(u => [u.email, u.full_name || u.username || u.email]))

  // ── Buscador + filtros ──
  const terms = normText(q).split(/\s+/).filter(Boolean)
  const estadoDe = u => u.is_blocked ? 'bloqueados' : (u.is_active ? 'activos' : 'inactivos')
  const coincide = u => {
    const h = normText([u.full_name, u.username, u.email].filter(Boolean).join(' '))
    return terms.every(t => h.includes(t))
  }
  const vistos = users.filter(u => (!terms.length || coincide(u)) && (!fEst || estadoDe(u) === fEst) && (!fRol || u.role === fRol))
  const hayFiltro = !!(terms.length || fEst || fRol)
  const limpiar = () => { setQ(''); setFEst(null); setFRol(null) }
  const rolesPresentes = ROLES.filter(r => users.some(u => u.role === r))
  const toggleEst = v => setFEst(p => p === v ? null : v)

  const shared = {
    users, modules, logs, loading, error, onRetry: loadAll,
    vistos, terms, hayFiltro, fEst, fRol, setFRol, toggleEst, q, setQ, limpiar,
    rolesPresentes, active, blocked, activeMods, emailToName,
    isReadOnly, currentUserId, busyIds,
    onToggleActive: toggleActive, onToggleBlocked: toggleBlocked, onToggleModule: toggleModule,
    onPermissions: setSelected, onEditUser: setEditingUser, onResetPassword: setResetUser,
    onDeleteUser: setDeletingUser, onEditModule: setEditing,
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -5, scale: 0.995, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
      transition={{ duration: 0.26, ease: EASE }}
      style={{ minHeight: '100%', display: 'flex', flexDirection: 'column', fontFamily: '"Inter",system-ui,sans-serif', color: C.text1, background: C.bg }}
    >
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <motion.header
        initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.26, ease: EASE }}
        className="admin-header"
        style={{
          background: C.glass, backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
          borderBottom: `1px solid ${C.border}`,
          boxShadow: '0 4px 20px rgba(0, 0, 0, 0.15)',
          display: 'grid', gridTemplateColumns: 'auto 1fr auto',
          alignItems: 'center', gap: 16,
          padding: '10px 28px',
          position: 'sticky', top: 0, zIndex: 20,
        }}
      >
        <Link to="/" aria-label="Volver al launcher"
          style={{ display: 'grid', placeItems: 'center', width: 34, height: 34, borderRadius: 10, background: 'rgba(11, 95, 141, 0.05)', border: `1px solid ${C.border}`, color: C.text3, textDecoration: 'none', flexShrink: 0, boxShadow: '0 1px 3px rgba(0,0,0,0.03)', transition: 'all 150ms ease' }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = C.borderHov; e.currentTarget.style.color = C.brand; e.currentTarget.style.background = C.brandLight }}
          onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.text3; e.currentTarget.style.background = 'rgba(11, 95, 141, 0.05)' }}
        >
          <ArrowLeft style={{ width: 15, height: 15 }} />
        </Link>

        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontFamily: '"Sora",system-ui,sans-serif', fontWeight: 800, fontSize: 15, color: C.text1, letterSpacing: '-0.03em', margin: 0 }}>
            Panel de administración
          </h1>
          <p style={{ fontSize: 10.5, color: C.text4, margin: '1px 0 0', fontFamily: '"JetBrains Mono",monospace' }}>
            {users.length} USUARIOS // {modules.length} MODULOS
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Selector de vista */}
          <div role="tablist" aria-label="Vista del panel"
            style={{ position: 'relative', display: 'inline-flex', padding: 3, borderRadius: 11, background: 'rgba(11,95,141,0.06)', border: `1px solid ${C.border}` }}>
            {[
              { id: 'board', label: 'Tablero', icon: LayoutGrid },
              { id: 'directory', label: 'Directorio', icon: ListTree },
            ].map(({ id, label, icon: Icon }) => {
              const on = view === id
              return (
                <button key={id} type="button" role="tab" aria-selected={on} onClick={() => changeView(id)}
                  style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 9, border: 'none', background: 'transparent', color: on ? C.brand : C.text3, fontSize: 11.5, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', zIndex: 1, transition: 'color 160ms ease' }}>
                  {on && (
                    <motion.span layoutId="admin-view-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      style={{ position: 'absolute', inset: 0, borderRadius: 9, background: '#fff', boxShadow: '0 1px 4px rgba(15,23,42,0.12)', zIndex: -1 }} />
                  )}
                  <Icon style={{ width: 13, height: 13 }} />{label}
                </button>
              )
            })}
          </div>

          {isReadOnly ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 99, background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.28)', color: '#b45309', fontSize: 11, fontWeight: 600, fontFamily: '"JetBrains Mono",monospace', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
              SOLO LECTURA
            </span>
          ) : (
            <PrimaryBtn onClick={() => setShowCreate(true)} icon={UserPlus}>Nuevo usuario</PrimaryBtn>
          )}
        </div>
      </motion.header>

      {/* ── Content ────────────────────────────────────────────────────────── */}
      <div className="admin-content" style={{ flex: 1, padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={view}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE }}
            style={{ display: 'flex', flexDirection: 'column', gap: 20 }}
          >
            {view === 'board'
              ? <AdminBoardView {...shared} />
              : <AdminDirectoryView {...shared} />}
          </motion.div>
        </AnimatePresence>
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
            initial={{ opacity: 0, y: 16, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.95 }}
            transition={{ duration: 0.22, ease: EASE }}
            style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', background: C.surface, border: `1px solid ${toast.type === 'error' ? 'rgba(239,68,68,0.3)' : C.border}`, borderRadius: 12, padding: '9px 20px', fontSize: 13, fontWeight: 500, color: toast.type === 'error' ? '#b91c1c' : C.text1, boxShadow: '0 8px 24px rgba(15,23,42,0.12)', fontFamily: '"Inter",system-ui,sans-serif', zIndex: 9999, maxWidth: 'min(520px, calc(100vw - 32px))', display: 'flex', alignItems: 'center', gap: 8 }}
          >
            {toast.type === 'error'
              ? <AlertTriangle style={{ width: 14, height: 14, color: C.red, flexShrink: 0 }} />
              : <span style={{ width: 7, height: 7, borderRadius: '50%', background: C.green, flexShrink: 0 }} />}
            <span>{toast.msg}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
