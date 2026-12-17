import { useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Clock, Eye, EyeOff, Pencil, RefreshCw, Search, Trash2, UserCog, Users, Boxes, ShieldCheck, Ban, ShieldX, Eye as EyeIcon, KeyRound, X } from 'lucide-react'
import { getModuleIcon } from '../../data/icons'
import { C, EASE, ROLES, roleMap, formatDate, normalizeAction } from '../AdminPanel.styles'
import { Card, CardHeader, Th, IconBtn, StatusPill, RolePill, ActionPill, Hl, Avatar } from './AdminUi'

function UrlCell({ url }) {
  const [vis, setVis] = useState(false)
  if (!url) return <span style={{ color: C.text4, fontSize: 11, fontStyle: 'italic' }}>Sin URL</span>
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 11, color: C.text2, fontFamily: vis ? '"JetBrains Mono",monospace' : '"Inter",system-ui', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 150 }}>
        {vis ? url : '••••••••••••••'}
      </span>
      <button type="button" onClick={() => setVis(v => !v)} aria-label={vis ? 'Ocultar URL' : 'Mostrar URL'}
        style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.text4, padding: 2, flexShrink: 0, display: 'grid', placeItems: 'center' }}>
        {vis ? <EyeOff style={{ width: 11, height: 11 }} /> : <Eye style={{ width: 11, height: 11 }} />}
      </button>
    </div>
  )
}

function StatCard({ icon: Icon, label, value, accent, delay = 0, onClick, active = false, progress }) {
  const a = {
    blue: { bg: 'rgba(59, 130, 246, 0.12)', icon: C.brand, ring: 'rgba(59, 130, 246, 0.25)' },
    green: { bg: 'rgba(16, 185, 129, 0.12)', icon: '#10b981', ring: 'rgba(16, 185, 129, 0.25)' },
    amber: { bg: 'rgba(245, 158, 11, 0.12)', icon: '#f59e0b', ring: 'rgba(245, 158, 11, 0.25)' },
    purple: { bg: 'rgba(168, 85, 247, 0.12)', icon: '#a855f7', ring: 'rgba(168, 85, 247, 0.25)' },
  }[accent] || {}
  const clickable = typeof onClick === 'function'

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={clickable ? { y: -3 } : undefined}
      whileTap={clickable ? { scale: 0.98 } : undefined}
      onClick={onClick}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={clickable ? (e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }) : undefined}
      transition={{ duration: 0.42, delay, ease: EASE }}
      style={{ position: 'relative', overflow: 'hidden', background: C.surface, border: `1px solid ${active ? a.icon : C.border}`, borderRadius: 16, padding: '18px 20px', boxShadow: active ? `0 0 0 3px ${a.bg}, 0 6px 18px rgba(15,23,42,0.08)` : '0 1px 3px rgba(15,23,42,0.05)', cursor: clickable ? 'pointer' : 'default', transition: 'border-color .18s, box-shadow .18s', display: 'flex', alignItems: 'center', gap: 16 }}
    >
      <div style={{ width: 46, height: 46, borderRadius: 13, flexShrink: 0, background: a.bg, border: `1px solid ${a.ring}`, display: 'grid', placeItems: 'center' }}>
        <Icon style={{ width: 20, height: 20, color: a.icon }} />
      </div>
      <div style={{ minWidth: 0 }}>
        <p style={{ fontSize: 26, fontWeight: 800, color: C.text1, margin: 0, fontFamily: '"Sora",system-ui,sans-serif', letterSpacing: '-0.04em', lineHeight: 1 }}>{value}</p>
        <p style={{ fontSize: 12, color: C.text3, margin: '4px 0 0', fontFamily: '"Inter",system-ui', fontWeight: 400 }}>{label}</p>
      </div>
      {typeof progress === 'number' && (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, background: 'rgba(148,163,184,0.14)' }}>
          <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, Math.max(0, progress))}%` }} transition={{ duration: 0.9, delay: delay + 0.15, ease: EASE }}
            style={{ height: '100%', background: a.icon, borderRadius: 3 }} />
        </div>
      )}
    </motion.div>
  )
}

// Vista clásica: stats + tabla de usuarios agrupada + módulos + actividad.
export default function AdminBoardView({
  users, modules, logs, loading, error, onRetry,
  vistos, terms, hayFiltro, fEst, fRol, setFRol, toggleEst, q, setQ, limpiar,
  rolesPresentes, active, blocked, activeMods, emailToName,
  isReadOnly, currentUserId,
  busyIds, onToggleActive, onToggleBlocked, onToggleModule,
  onPermissions, onEditUser, onResetPassword, onDeleteUser, onEditModule,
}) {
  return (
    <>
      {error && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} layout
          style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 16px', borderRadius: 12, background: '#fff1f2', border: '1px solid rgba(239,68,68,0.25)', color: '#b91c1c', fontSize: 12.5 }}>
          <AlertTriangle style={{ width: 15, height: 15, flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{error}</span>
          <button type="button" onClick={onRetry} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 11px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.3)', background: '#fff', color: '#b91c1c', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}>
            <RefreshCw style={{ width: 12, height: 12 }} /> Reintentar
          </button>
        </motion.div>
      )}

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 14, minWidth: 0 }}>
        <StatCard icon={Users} label="Total usuarios" value={users.length} accent="blue" delay={0} onClick={() => { setFRol(null); setFEst(null) }} active={fEst === null} />
        <StatCard icon={CheckCircle2} label="Usuarios activos" value={active} accent="green" delay={0.07} onClick={() => toggleEst('activos')} active={fEst === 'activos'} progress={users.length ? active / users.length * 100 : 0} />
        <StatCard icon={Boxes} label="Módulos activos" value={`${activeMods}/${modules.length}`} accent="purple" delay={0.14} progress={modules.length ? activeMods / modules.length * 100 : 0} />
        <StatCard icon={AlertTriangle} label="Bloqueados" value={blocked} accent="amber" delay={0.21} onClick={() => toggleEst('bloqueados')} active={fEst === 'bloqueados'} />
      </div>

      {/* Main grid */}
      <div className="admin-board-grid">

        {/* Usuarios */}
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42, delay: 0.26, ease: EASE }} style={{ minWidth: 0 }}>
          <Card>
            <CardHeader title="Usuarios" right={
              <span style={{ fontSize: 11, color: hayFiltro ? C.brand : C.text4, background: hayFiltro ? C.brandLight : C.surfaceHov, padding: '3px 9px', borderRadius: 99, border: `1px solid ${hayFiltro ? 'transparent' : C.border}`, fontWeight: hayFiltro ? 700 : 400 }}>
                {hayFiltro ? `${vistos.length} de ${users.length}` : `${users.length} total`}
              </span>
            } />

            {/* Buscador + filtro por rol */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderBottom: `1px solid ${C.border}`, flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: '1 1 230px', minWidth: 0 }}>
                <Search style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 14, height: 14, color: C.text4, pointerEvents: 'none' }} />
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre, usuario o email…" aria-label="Buscar usuario"
                  style={{ width: '100%', height: 34, borderRadius: 9, border: `1px solid ${C.border}`, background: C.surfaceHov, color: C.text1, fontSize: 12.5, fontFamily: 'inherit', padding: '0 30px 0 31px', outline: 'none', boxSizing: 'border-box' }}
                  onFocus={e => { e.currentTarget.style.borderColor = C.brand; e.currentTarget.style.background = C.surface }}
                  onBlur={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.background = C.surfaceHov }} />
                {q && (
                  <button type="button" onClick={() => setQ('')} data-tip="Limpiar búsqueda" aria-label="Limpiar búsqueda"
                    style={{ position: 'absolute', right: 7, top: '50%', transform: 'translateY(-50%)', width: 19, height: 19, borderRadius: 99, border: 'none', background: C.border, color: C.text3, cursor: 'pointer', display: 'grid', placeItems: 'center', padding: 0 }}>
                    <X style={{ width: 11, height: 11 }} />
                  </button>
                )}
              </div>
              {rolesPresentes.map(r => {
                const on = fRol === r, rm = roleMap[r] || roleMap.operador
                return (
                  <button type="button" key={r} onClick={() => setFRol(p => p === r ? null : r)}
                    style={{
                      height: 28, padding: '0 11px', borderRadius: 8, cursor: 'pointer', fontSize: 11, fontWeight: 700, letterSpacing: '0.02em', textTransform: 'uppercase', fontFamily: 'inherit',
                      border: `1px solid ${on ? 'transparent' : C.border}`, background: on ? rm.fg : 'transparent', color: on ? '#fff' : C.text3, transition: 'background .16s, color .16s, border-color .16s'
                    }}>
                    {r}
                  </button>
                )
              })}
              {hayFiltro && (
                <button type="button" onClick={limpiar}
                  style={{ height: 28, padding: '0 11px', borderRadius: 8, cursor: 'pointer', fontSize: 11, fontWeight: 700, fontFamily: 'inherit', border: `1px solid ${C.border}`, background: 'transparent', color: C.text4 }}>
                  Limpiar
                </button>
              )}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed', minWidth: 660, '--border': C.border }}>
                <colgroup>
                  <col style={{ width: '26%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '37%' }} />
                </colgroup>
                <thead style={{ borderBottom: `1px solid ${C.border}` }}>
                  <tr>
                    <Th>Usuario</Th><Th>Rol</Th><Th>Estado</Th><Th>Permisos</Th><Th right>Acciones</Th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const sorted = [...vistos].sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role))
                    const rows = []
                    let lastRole = null
                    let rowIdx = 0
                    sorted.forEach(u => {
                      const st = u.is_blocked ? 'blocked' : u.is_active ? 'active' : 'inactive'
                      const r = roleMap[u.role] || roleMap.operador
                      const busy = busyIds.has(u.id)
                      const isSelf = u.id === currentUserId
                      if (u.role !== lastRole) {
                        lastRole = u.role
                        rows.push(
                          <tr key={`group-${u.role}`}>
                            <td colSpan={5} style={{ padding: '6px 8px 4px', background: C.surfaceHov, borderBottom: `1px solid ${C.border}`, borderTop: rows.length ? `1px solid ${C.border}` : 'none' }}>
                              <span style={{ fontSize: 10, fontWeight: 700, color: r.fg, letterSpacing: '0.07em', textTransform: 'uppercase' }}>{r.label}</span>
                              <span style={{ fontSize: 10, color: C.text4, marginLeft: 6 }}>{sorted.filter(x => x.role === u.role).length}</span>
                            </td>
                          </tr>
                        )
                      }
                      rows.push(
                        <tr key={u.id} className="alas-tr" style={{ animationDelay: `${Math.min(rowIdx++, 7) * 0.055}s`, opacity: busy ? 0.55 : undefined }}>
                          <td style={{ padding: '9px 6px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              <Avatar user={u} size={26} radius={8} />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 600, color: C.text1, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  <Hl text={u.full_name || '—'} terms={terms} />{isSelf && <span style={{ fontWeight: 500, color: C.brand, fontSize: 10.5 }}> (vos)</span>}
                                </div>
                                <div style={{ fontSize: 10, color: C.text4, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  <Hl text={u.username || u.email || ''} terms={terms} />
                                  {(u.username || u.email) ? ' · ' : ''}
                                  {formatDate(u.last_login)}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '9px 6px' }}><RolePill role={u.role} /></td>
                          <td style={{ padding: '9px 6px', position: 'relative' }}><StatusPill status={st} /></td>
                          <td style={{ padding: '9px 6px' }}>
                            {!isReadOnly && (
                              <button type="button" onClick={() => onPermissions(u)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 8, background: 'transparent', border: `1px solid ${C.border}`, color: C.text3, fontSize: 11, fontWeight: 500, cursor: 'pointer', transition: 'all 150ms ease', whiteSpace: 'nowrap' }}
                                onMouseEnter={e => { e.currentTarget.style.borderColor = C.borderHov; e.currentTarget.style.color = C.brand; e.currentTarget.style.background = C.brandLight }}
                                onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.text3; e.currentTarget.style.background = 'transparent' }}
                              ><ShieldCheck style={{ width: 11, height: 11 }} /> Módulos</button>
                            )}
                          </td>
                          <td style={{ padding: '9px 6px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 2 }}>
                              {!isReadOnly && <>
                                <IconBtn title="Editar usuario" onClick={() => onEditUser(u)} icon={UserCog} disabled={busy} />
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
                              </>}
                            </div>
                          </td>
                        </tr>
                      )
                    })
                    return rows
                  })()}
                  {!loading && vistos.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ padding: '36px 20px', textAlign: 'center', color: C.text4, fontSize: 13, borderBottom: 'none' }}>
                        {loading ? 'Cargando usuarios…' : hayFiltro ? 'Ningún usuario coincide con el filtro' : 'Sin usuarios registrados'}
                      </td>
                    </tr>
                  )}
                  {loading && users.length === 0 && (
                    <tr><td colSpan={5} style={{ padding: '36px 20px', textAlign: 'center', color: C.text4, fontSize: 13 }}>Cargando usuarios…</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </motion.div>

        {/* Módulos */}
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42, delay: 0.32, ease: EASE }} style={{ minWidth: 0 }}>
          <Card>
            <CardHeader title="Módulos" right={
              <span style={{ fontSize: 11, color: C.text4, background: C.surfaceHov, padding: '3px 9px', borderRadius: 99, border: `1px solid ${C.border}` }}>
                {activeMods}/{modules.length} activos
              </span>
            } />
            <div>
              {modules.map((m, i) => {
                const Icon = getModuleIcon(m.key)
                const busy = busyIds.has(m.id)
                return (
                  <motion.div key={m.id}
                    initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.3, delay: 0.36 + i * 0.05, ease: EASE }}
                    whileHover={{ backgroundColor: C.surfaceHov }}
                    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 18px', borderBottom: i < modules.length - 1 ? `1px solid ${C.border}` : 'none', transition: 'background 120ms ease', opacity: busy ? 0.55 : undefined }}
                  >
                    <div style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0, background: m.is_active ? C.brandLight : '#f1f5f9', border: `1px solid ${m.is_active ? 'rgba(11,95,141,0.15)' : C.border}`, display: 'grid', placeItems: 'center', transition: 'background 200ms ease' }}>
                      <Icon style={{ width: 14, height: 14, color: m.is_active ? C.brand : C.text4 }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: m.is_active ? C.text1 : C.text4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</div>
                      <UrlCell url={m.url} />
                    </div>
                    {!isReadOnly && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                        <IconBtn title="Editar módulo" onClick={() => onEditModule(m)} icon={Pencil} disabled={busy} />
                        <IconBtn title={m.is_active ? 'Desactivar' : 'Activar'} onClick={() => onToggleModule(m)} icon={m.is_active ? EyeOff : EyeIcon} variant={m.is_active ? 'danger' : 'success'} disabled={busy} />
                      </div>
                    )}
                  </motion.div>
                )
              })}
              {modules.length === 0 && <div style={{ padding: '24px 18px', textAlign: 'center', color: C.text4, fontSize: 13 }}>{loading ? 'Cargando módulos…' : 'Sin módulos'}</div>}
            </div>
          </Card>
        </motion.div>

        {/* Actividad */}
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42, delay: 0.38, ease: EASE }} style={{ minWidth: 0 }}>
          <Card>
            <CardHeader title="Actividad reciente" />
            <div>
              {logs.map((l, i) => (
                <motion.div key={l.id ?? i}
                  initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.28, delay: 0.42 + i * 0.04, ease: EASE }}
                  whileHover={{ backgroundColor: C.surfaceHov }}
                  style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 18px', borderBottom: i < logs.length - 1 ? `1px solid ${C.border}` : 'none', transition: 'background 120ms ease' }}
                >
                  <div style={{ width: 28, height: 28, borderRadius: 8, flexShrink: 0, background: '#f8fafc', border: `1px solid ${C.border}`, display: 'grid', placeItems: 'center', marginTop: 1 }}>
                    <Clock style={{ width: 12, height: 12, color: C.text4 }} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: C.text1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>{emailToName[l.email] || l.email || '—'}</span>
                      <ActionPill action={normalizeAction(l.action)} />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {l.module_name && <span style={{ fontSize: 11, color: C.text3 }}>{l.module_name}</span>}
                      {l.module_name && <span style={{ color: C.border }}>·</span>}
                      <span style={{ fontSize: 11, color: C.text4 }}>{formatDate(l.created_at, false)}</span>
                    </div>
                  </div>
                </motion.div>
              ))}
              {logs.length === 0 && <div style={{ padding: '24px 18px', textAlign: 'center', color: C.text4, fontSize: 13 }}>{loading ? 'Cargando actividad…' : 'Sin actividad'}</div>}
            </div>
          </Card>
        </motion.div>
      </div>
    </>
  )
}


