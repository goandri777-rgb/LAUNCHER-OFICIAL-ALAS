import { motion } from 'framer-motion'
import { AlertTriangle, Ban, CheckCircle2, KeyRound, Pencil, RefreshCw, ShieldCheck, ShieldX, Trash2, PauseCircle, PlayCircle, Search, X } from 'lucide-react'
import { getModuleIcon } from '../../data/icons'
import { C, EASE, SPRING, ROLES, roleMap, formatDate } from '../AdminPanel.styles'
import { Card, CardHeader, StatusPill, RolePill, Avatar, IconBtn } from './AdminUi'

// Vista de directorio: filtros + tarjetas por rol + columna lateral de módulos y actividad.
export default function AdminDirectoryView({
  users, vistos, modules, logs, loading, error, onRetry,
  isReadOnly, currentUserId, busyIds,
  onToggleActive, onToggleBlocked, onToggleModule, onPermissions, onEditUser, onResetPassword, onDeleteUser, onEditModule,
  activeMods, emailToName,
  q, setQ, fRol, setFRol, fEst, toggleEst, hayFiltro, limpiar,
}) {
  return (
    <>
      {error && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
          style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 16px', borderRadius: 12, background: '#fff1f2', border: '1px solid rgba(239,68,68,0.25)', color: '#b91c1c', fontSize: 12.5 }}>
          <AlertTriangle style={{ width: 15, height: 15, flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{error}</span>
          <button type="button" onClick={onRetry} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 11px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.3)', background: '#fff', color: '#b91c1c', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}>
            <RefreshCw style={{ width: 12, height: 12 }} /> Reintentar
          </button>
        </motion.div>
      )}

      <div className="admin-directory-grid">
        {/* Directorio de usuarios: filtros + tarjetas con barra lateral de color por rol */}
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* ── Barra de filtros ── */}
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE }}>
            <Card style={{ overflow: 'visible' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', flexWrap: 'wrap' }}>
                {/* Buscador */}
                <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 0 }}>
                  <Search style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', width: 14, height: 14, color: C.text4, pointerEvents: 'none' }} />
                  <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre…" aria-label="Buscar por nombre"
                    style={{ width: '100%', height: 38, borderRadius: 10, border: `1px solid ${C.border}`, background: C.surfaceHov, color: C.text1, fontSize: 13, fontFamily: 'inherit', padding: '0 34px 0 34px', outline: 'none', boxSizing: 'border-box', transition: 'border-color 160ms ease, background 160ms ease' }}
                    onFocus={e => { e.currentTarget.style.borderColor = C.brand; e.currentTarget.style.background = '#fff' }}
                    onBlur={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.background = C.surfaceHov }} />
                  {q && (
                    <button type="button" onClick={() => setQ('')} aria-label="Limpiar búsqueda"
                      style={{ position: 'absolute', right: 9, top: '50%', transform: 'translateY(-50%)', width: 20, height: 20, borderRadius: 99, border: 'none', background: C.border, color: C.text3, cursor: 'pointer', display: 'grid', placeItems: 'center', padding: 0 }}>
                      <X style={{ width: 11, height: 11 }} />
                    </button>
                  )}
                </div>

                {/* Estado */}
                <div role="group" aria-label="Filtrar por estado" style={{ display: 'inline-flex', padding: 3, borderRadius: 10, background: 'rgba(11,95,141,0.06)', border: `1px solid ${C.border}` }}>
                  {[
                    { id: null, label: 'Todos' },
                    { id: 'activos', label: 'Activos' },
                    { id: 'bloqueados', label: 'Bloqueados' },
                    { id: 'inactivos', label: 'Inactivos' },
                  ].map(({ id, label }) => {
                    const on = (id === null && fEst === null) || fEst === id
                    return (
                      <button type="button" key={label}
                        onClick={() => id === null ? toggleEst(null) : toggleEst(id)}
                        style={{ position: 'relative', padding: '6px 12px', borderRadius: 8, border: 'none', background: on ? '#fff' : 'transparent', color: on ? C.brand : C.text3, fontSize: 12, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', boxShadow: on ? '0 1px 4px rgba(15,23,42,0.1)' : 'none', transition: 'all 150ms ease' }}>
                        {label}
                      </button>
                    )
                  })}
                </div>

              </div>

              {/* Filtro por rol: control unido y centrado con todas las opciones */}
              <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 16px', borderTop: `1px solid ${C.border}` }}>
                <div role="group" aria-label="Filtrar por rol"
                  style={{ display: 'inline-flex', alignItems: 'stretch', padding: 4, borderRadius: 13, background: 'rgba(11,95,141,0.05)', border: `1px solid ${C.border}`, boxShadow: 'inset 0 1px 2px rgba(11,95,141,0.06)', flexWrap: 'wrap', justifyContent: 'center', maxWidth: '100%' }}>
                  <button type="button" onClick={() => setFRol(null)}
                    style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 7, height: 34, padding: '0 14px', borderRadius: 9, border: 'none', background: fRol === null ? '#fff' : 'transparent', color: fRol === null ? C.brand : C.text3, fontSize: 12, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', boxShadow: fRol === null ? '0 1px 4px rgba(15,23,42,0.12)' : 'none', transition: 'all 160ms ease' }}>
                    Todos
                    <span style={{ minWidth: 20, height: 20, padding: '0 6px', borderRadius: 99, display: 'inline-grid', placeItems: 'center', background: fRol === null ? C.brand : 'rgba(11,95,141,0.08)', color: fRol === null ? '#fff' : C.text3, fontSize: 10.5, fontWeight: 700 }}>{users.length}</span>
                  </button>

                  {ROLES.map(r => {
                    const rm = roleMap[r] || roleMap.operador
                    const count = users.filter(u => u.role === r).length
                    if (count === 0 && fRol !== r) return null
                    const on = fRol === r
                    return (
                      <button type="button" key={r}
                        onClick={() => setFRol(p => p === r ? null : r)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 7, height: 34, padding: '0 12px', borderRadius: 9, border: 'none',
                          background: on ? rm.fg : 'transparent', color: on ? '#fff' : C.text2,
                          fontSize: 12, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
                          boxShadow: on ? `0 2px 8px ${rm.border}` : 'none', transition: 'all 160ms ease' }}>
                        <span style={{ width: 7, height: 7, borderRadius: 99, background: on ? '#fff' : rm.fg, flexShrink: 0, transition: 'background 160ms ease' }} />
                        {rm.label}
                        <span style={{ minWidth: 20, height: 20, padding: '0 6px', borderRadius: 99, display: 'inline-grid', placeItems: 'center',
                          background: on ? 'rgba(255,255,255,0.24)' : rm.bg, color: on ? '#fff' : rm.fg, fontSize: 10.5, fontWeight: 700 }}>
                          {count}
                        </span>
                      </button>
                    )
                  })}

                  {hayFiltro && (
                    <button type="button" onClick={limpiar}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, height: 34, padding: '0 12px', marginLeft: 4, borderRadius: 9, cursor: 'pointer', fontSize: 12, fontWeight: 600, fontFamily: 'inherit', border: 'none', background: 'transparent', color: C.text3 }}>
                      <X style={{ width: 12, height: 12 }} /> Limpiar
                    </button>
                  )}
                </div>
              </div>
            </Card>
          </motion.div>

          {/* Contador de resultados */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '0 2px' }}>
            <span style={{ fontSize: 12, color: C.text3 }}>
              {hayFiltro ? <><b style={{ color: C.text1 }}>{vistos.length}</b> de {users.length} usuarios</> : <><b style={{ color: C.text1 }}>{users.length}</b> usuarios</>}
            </span>
          </div>

          {vistos.length === 0 ? (
            <Card>
              <div style={{ padding: '40px 20px', textAlign: 'center', color: C.text4, fontSize: 13 }}>
                {loading ? 'Cargando usuarios…' : hayFiltro ? 'Ningún usuario coincide con el filtro' : 'Sin usuarios registrados'}
              </div>
            </Card>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {ROLES.filter(r => vistos.some(u => u.role === r)).map((role) => {
                const rm = roleMap[role] || roleMap.operador
                const grupo = vistos
                  .filter(u => u.role === role)
                  .sort((a, b) => (a.full_name || a.username || a.email || '').localeCompare(b.full_name || b.username || b.email || ''))
                return (
                  <motion.section key={role}
                    layout
                    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, ease: EASE }}
                    aria-label={`Usuarios con rol ${rm.label}`}
                  >
                    {/* Encabezado de sección por rol */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, padding: '0 2px' }}>
                      <span style={{ width: 8, height: 8, borderRadius: 99, background: rm.fg, flexShrink: 0 }} />
                      <h2 style={{ fontSize: 11, fontWeight: 700, color: rm.fg, letterSpacing: '0.07em', textTransform: 'uppercase', margin: 0, fontFamily: '"JetBrains Mono",monospace' }}>
                        {rm.label}
                      </h2>
                      <span style={{ fontSize: 11, fontWeight: 700, color: rm.fg, background: rm.bg, border: `1px solid ${rm.border}`, borderRadius: 99, padding: '1px 8px' }}>
                        {grupo.length}
                      </span>
                      <span style={{ flex: 1, height: 1, background: `linear-gradient(90deg, ${rm.border}, transparent)` }} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 14 }}>
                      {grupo.map((u, i) => {
                        const st = u.is_blocked ? 'blocked' : u.is_active ? 'active' : 'inactive'
                        const busy = busyIds.has(u.id)
                        const isSelf = u.id === currentUserId
                        return (
                          <motion.div key={u.id}
                            layout
                            initial={{ opacity: 0, y: 18, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={{ duration: 0.36, delay: Math.min(i, 8) * 0.045, ease: EASE }}
                            whileHover={{ y: -4 }}
                          >
                            <Card style={{ position: 'relative', overflow: 'hidden', opacity: busy ? 0.55 : 1, height: '100%', display: 'flex', flexDirection: 'column' }}>
                              {/* barra de color por rol */}
                              <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: rm.fg }} />
                              <div style={{ padding: '16px 16px 12px 20px', display: 'flex', alignItems: 'center', gap: 12 }}>
                                <motion.div whileHover={{ rotate: -6, scale: 1.08 }} transition={SPRING}>
                                  <Avatar user={u} size={42} radius={12} />
                                </motion.div>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontSize: 13.5, fontWeight: 700, color: C.text1, fontFamily: '"Sora",system-ui', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {u.full_name || '—'}{isSelf && <span style={{ fontWeight: 500, color: C.brand, fontSize: 10.5 }}> (vos)</span>}
                                  </div>
                                  <div style={{ fontSize: 11, color: C.text3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.username || u.email || '—'}</div>
                                </div>
                              </div>
                              <div style={{ padding: '0 16px 12px 20px', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                <RolePill role={u.role} />
                                <StatusPill status={st} />
                              </div>
                              <div style={{ marginTop: 'auto', padding: '9px 16px 9px 20px', borderTop: `1px solid ${C.border}`, background: 'rgba(11,95,141,0.02)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                                <span style={{ fontSize: 10.5, color: C.text4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {formatDate(u.last_login)}
                                </span>
                                {!isReadOnly && (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 0, flexShrink: 0 }}>
                                    <IconBtn title="Módulos y permisos" onClick={() => onPermissions(u)} icon={ShieldCheck} disabled={busy} />
                                    <IconBtn title="Editar usuario" onClick={() => onEditUser(u)} icon={Pencil} disabled={busy} />
                                    <IconBtn title="Cambiar contraseña" onClick={() => onResetPassword(u)} icon={KeyRound} disabled={busy} />
                                    <IconBtn title={isSelf ? 'No podés desactivar tu propia cuenta' : (u.is_active ? 'Desactivar' : 'Activar')}
                                      onClick={() => onToggleActive(u)} icon={u.is_active ? ShieldX : CheckCircle2} variant={u.is_active ? 'ghost' : 'success'}
                                      disabled={busy || isSelf} />
                                    <IconBtn title={isSelf ? 'No podés bloquear tu propia cuenta' : (u.is_blocked ? 'Desbloquear' : 'Bloquear')}
                                      onClick={() => onToggleBlocked(u)} icon={u.is_blocked ? CheckCircle2 : Ban} variant={u.is_blocked ? 'success' : 'danger'}
                                      disabled={busy || isSelf} />
                                    {u.role !== 'admin' && (
                                      <IconBtn title="Eliminar usuario" onClick={() => onDeleteUser(u)} icon={Trash2} variant="danger" disabled={busy} />
                                    )}
                                  </div>
                                )}
                              </div>
                            </Card>
                          </motion.div>
                        )
                      })}
                    </div>
                  </motion.section>
                )
              })}
            </div>
          )}
        </div>

        {/* Columna lateral: módulos + actividad */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
          <motion.div initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.15, ease: EASE }}>
            <Card>
              <CardHeader title="Módulos" sub="Activá o desactivá la visibilidad en el launcher" right={
                <span style={{ fontSize: 11, color: C.text4, background: C.surfaceHov, padding: '3px 9px', borderRadius: 99, border: `1px solid ${C.border}` }}>
                  {activeMods}/{modules.length}
                </span>}
              />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10, padding: 14 }}>
                {modules.map((m, i) => {
                  const Icon = getModuleIcon(m.key)
                  const busy = busyIds.has(m.id)
                  return (
                    <motion.div key={m.id}
                      initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.28, delay: 0.2 + i * 0.03, ease: EASE }}
                      whileHover={{ y: -2 }}
                      style={{
                        border: `1px solid ${m.is_active ? 'rgba(11,95,141,0.2)' : C.border}`,
                        borderRadius: 12, padding: 12, background: m.is_active ? 'rgba(11,95,141,0.04)' : '#fafafa',
                        display: 'flex', flexDirection: 'column', gap: 8, opacity: busy ? 0.55 : (m.is_active ? 1 : 0.78),
                        transition: 'border-color .18s, background .18s, opacity .18s',
                      }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <div style={{ width: 30, height: 30, borderRadius: 9, background: m.is_active ? C.brandLight : '#f1f5f9', border: `1px solid ${m.is_active ? 'rgba(11,95,141,0.15)' : C.border}`, display: 'grid', placeItems: 'center' }}>
                          <Icon style={{ width: 15, height: 15, color: m.is_active ? C.brand : C.text4 }} />
                        </div>
                        {!isReadOnly && (
                          <div style={{ display: 'flex', gap: 0 }}>
                            <IconBtn title="Editar módulo" onClick={() => onEditModule(m)} icon={Pencil} disabled={busy} />
                            <IconBtn title={m.is_active ? 'Desactivar' : 'Activar'} onClick={() => onToggleModule(m)}
                              icon={m.is_active ? PauseCircle : PlayCircle} variant={m.is_active ? 'danger' : 'success'} disabled={busy} />
                          </div>
                        )}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: m.is_active ? C.text1 : C.text4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</div>
                        <div style={{ fontSize: 10, color: C.text4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.is_active ? 'Activo' : 'Desactivado'}</div>
                      </div>
                    </motion.div>
                  )
                })}
              </div>
            </Card>
          </motion.div>

          <motion.div initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.22, ease: EASE }}>
            <Card>
              <CardHeader title="Actividad reciente" />
              <div style={{ padding: '14px 18px', maxHeight: 420, overflowY: 'auto' }}>
                {logs.length === 0 && <div style={{ padding: '16px 0', textAlign: 'center', color: C.text4, fontSize: 13 }}>{loading ? 'Cargando actividad…' : 'Sin actividad'}</div>}
                <div style={{ position: 'relative', paddingLeft: 18 }}>
                  {/* línea vertical de la línea de tiempo */}
                  {logs.length > 1 && <span style={{ position: 'absolute', left: 5, top: 6, bottom: 6, width: 2, background: C.border, borderRadius: 2 }} />}
                  {logs.map((l, i) => (
                    <motion.div key={l.id ?? i}
                      initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.3, delay: 0.28 + i * 0.04, ease: EASE }}
                      style={{ position: 'relative', paddingBottom: i < logs.length - 1 ? 14 : 0 }}
                    >
                      <span style={{ position: 'absolute', left: -18, top: 4, width: 12, height: 12, borderRadius: '50%', background: '#fff', border: `2px solid ${C.brand}` }} />
                      <div style={{ fontSize: 12, fontWeight: 600, color: C.text1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {emailToName[l.email] || l.email || '—'}
                      </div>
                      <div style={{ fontSize: 11, color: C.text2, marginTop: 1 }}>{String(l.action || '').replace(/_/g, ' ')}</div>
                      <div style={{ fontSize: 10.5, color: C.text4, marginTop: 1 }}>
                        {l.module_name ? `${l.module_name} · ` : ''}{formatDate(l.created_at, false)}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            </Card>
          </motion.div>
        </div>
      </div>
    </>
  )
}
