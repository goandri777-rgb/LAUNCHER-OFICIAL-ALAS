import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, Check, Clock, KeyRound, Pencil, Search, ShieldCheck, Trash2, UserCog, UserPlus } from 'lucide-react'
import { adminApi } from '../../lib/adminApi'
import { getModuleIcon } from '../../data/icons'
import { C, EASE, SPRING, ROLES, normalizeUsernameInput } from '../AdminPanel.styles'
import { Overlay, ModalCard, ModalHead, ModalBody, Field, Input, PrimaryBtn, GhostBtn, ErrorNote, RolePill, StatusPill, Avatar } from './AdminUi'

const MIN_PASSWORD = 4
const userStatusOf = u => u.is_blocked ? 'blocked' : u.is_active ? 'active' : 'inactive'

function UserStrip({ user }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderRadius: 12, flexShrink: 0, background: C.surfaceHov, border: `1px solid ${C.border}` }}>
      <Avatar user={user} size={36} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.text1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.full_name || '—'}</div>
        <div style={{ fontSize: 11, color: C.text3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.username || user.email}</div>
      </div>
      <RolePill role={user.role} />
      <StatusPill status={userStatusOf(user)} />
    </div>
  )
}

function ModalActions({ busy, onClose, label, busyLabel, icon: Icon, danger }) {
  return (
    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 8, marginTop: 4 }}>
      <GhostBtn onClick={onClose} disabled={busy}>Cancelar</GhostBtn>
      {danger ? (
        <motion.button type="button" onClick={label.onClick} disabled={busy}
          whileHover={busy ? {} : { scale: 1.03, y: -2 }} whileTap={busy ? {} : { scale: 0.96 }} transition={SPRING}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 22px', borderRadius: 12, background: busy ? 'rgb(var(--alas-red-rgb) / 0.35)' : 'linear-gradient(135deg,rgb(var(--alas-red-rgb)),#dc2626)', border: 'none', color: '#fff', fontSize: 13.5, fontWeight: 700, cursor: busy ? 'not-allowed' : 'pointer', boxShadow: busy ? 'none' : '0 4px 16px rgb(var(--alas-red-rgb) / 0.28)', letterSpacing: '-0.01em' }}
        ><Trash2 style={{ width: 14, height: 14 }} />{busy ? busyLabel : label.text}</motion.button>
      ) : (
        <PrimaryBtn onClick={label.onClick} disabled={busy} icon={Icon}>{busy ? busyLabel : label.text}</PrimaryBtn>
      )}
    </div>
  )
}

// ─── permisos ─────────────────────────────────────────────────────────────────
export function PermissionsModal({ user, modules, onClose, notify }) {
  const [granted, setGranted] = useState(new Set())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(null)
  const [filter, setFilter] = useState('')
  const [scopeCatalog, setScopeCatalog] = useState([])
  const [userScopes, setUserScopes] = useState({})
  const [savingScope, setSavingScope] = useState(null)
  const exclusiveModuleKey = { calendario: 'calendario', acuses: 'calendario', 'proveedor-bg': 'estibadores-bg' }[user.role] || null
  const visibleModules = exclusiveModuleKey ? modules.filter(m => m.key === exclusiveModuleKey) : modules
  const isOn = m => exclusiveModuleKey === m.key || granted.has(m.id)
  const shownModules = visibleModules.filter(m => !filter.trim() || m.name.toLowerCase().includes(filter.trim().toLowerCase()))

  const load = () => {
    setLoading(true); setLoadError('')
    Promise.all([adminApi.getUserPermissions(user.id), adminApi.listScopes(), adminApi.getUserScopes(user.id)]).then(([perms, cat, sc]) => {
      if (perms.error) { setLoadError(perms.error.message || 'No se pudieron cargar los permisos'); setLoading(false); return }
      setGranted(new Set((perms.data || []).map(p => p.module_id)))
      // Si el servidor todavía no tiene alcances, simplemente no se muestran.
      setScopeCatalog(cat.error ? [] : (cat.data || []))
      setUserScopes(sc.error ? {} : (sc.data || {}))
      setLoading(false)
    })
  }

  // Tildar / destildar un valor del alcance (ej. un almacén). Se guarda al instante.
  const toggleScopeValue = async (def, value) => {
    if (savingScope) return
    const current = userScopes[def.scope] || def.values
    const next = current.includes(value) ? current.filter(v => v !== value) : [...current, value]
    if (next.length === 0) { notify('Tiene que quedar al menos un almacén habilitado', 'error'); return }
    const ordered = def.values.filter(v => next.includes(v))
    const all = ordered.length === def.values.length
    setSavingScope(def.scope + '|' + value)
    const { error } = await adminApi.setUserScope(user.id, def.scope, all ? null : ordered)
    setSavingScope(null)
    if (error) { notify(error.message || 'No se pudo guardar', 'error'); return }
    setUserScopes(prev => { const n = { ...prev }; if (all) delete n[def.scope]; else n[def.scope] = ordered; return n })
    notify(current.includes(value) ? `"${value}" deshabilitado` : `"${value}" habilitado`)
  }
  useEffect(load, [user.id])

  const toggle = async mod => {
    if (saving) return
    setSaving(mod.id)
    const grant = !granted.has(mod.id)
    const { error } = await adminApi.togglePermission(user.id, mod.id, grant)
    setSaving(null)
    if (error) { notify(error.message || 'No se pudo cambiar el permiso', 'error'); return }
    setGranted(prev => { const n = new Set(prev); grant ? n.add(mod.id) : n.delete(mod.id); return n })
    notify(grant ? `Acceso a "${mod.name}" otorgado` : `Acceso a "${mod.name}" revocado`)
  }

  return (
    <Overlay>
      <ModalCard width={600}>
        <ModalHead icon={ShieldCheck} title="Permisos de acceso" sub={user.full_name || user.username || user.email} onClose={onClose} />
        <ModalBody>
          <UserStrip user={user} />

          {!loading && !loadError && visibleModules.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {/* Resumen: cuántos módulos tiene habilitados */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 99, background: C.brandLight, border: '1px solid rgb(var(--alas-blue-rgb) / 0.18)', whiteSpace: 'nowrap' }}>
                <span style={{ width: 6, height: 6, borderRadius: 99, background: C.brand }} />
                <span style={{ fontSize: 11.5, fontWeight: 600, color: C.brand }}>
                  {visibleModules.filter(isOn).length} de {visibleModules.length} habilitados
                </span>
              </div>
              {/* Buscador de módulos */}
              <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                <Search style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 13, height: 13, color: C.text4, pointerEvents: 'none' }} />
                <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filtrar módulos…" aria-label="Filtrar módulos"
                  style={{ width: '100%', height: 32, borderRadius: 9, border: `1px solid ${C.border}`, background: C.surfaceHov, color: C.text1, fontSize: 12.5, fontFamily: 'inherit', padding: '0 10px 0 30px', outline: 'none', boxSizing: 'border-box' }}
                  onFocus={e => { e.currentTarget.style.borderColor = C.brand; e.currentTarget.style.background = '#fff' }}
                  onBlur={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.background = C.surfaceHov }} />
              </div>
            </div>
          )}

          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0' }}>
              {[0, 1, 2, 3].map(i => (
                <div key={i} style={{ height: 56, borderRadius: 12, background: 'linear-gradient(90deg, rgb(var(--alas-blue-rgb) / 0.05) 25%, rgb(var(--alas-blue-rgb) / 0.11) 37%, rgb(var(--alas-blue-rgb) / 0.05) 63%)', animation: `alas-skel 1.2s ease-in-out infinite`, animationDelay: `${i * 0.08}s` }} />
              ))}
            </div>
          ) : loadError ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '24px 0' }}>
              <ErrorNote>{loadError}</ErrorNote>
              <GhostBtn onClick={load}>Reintentar</GhostBtn>
            </div>
          ) : shownModules.length === 0 ? (
            <div style={{ padding: '28px 0', textAlign: 'center', color: C.text4, fontSize: 13 }}>
              {visibleModules.length === 0 ? 'No hay módulos disponibles' : 'Ningún módulo coincide con el filtro'}
            </div>
          ) : (
            <motion.div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 340, overflowY: 'auto', paddingRight: 6, marginRight: -6 }}
              initial="h" animate="s" variants={{ h: {}, s: { transition: { staggerChildren: 0.035 } } }}
            >
              {shownModules.map(m => {
                const on = isOn(m)
                const busy = saving === m.id
                const locked = !!exclusiveModuleKey
                const Icon = getModuleIcon(m.key)
                const scopeDefs = on ? scopeCatalog.filter(s => s.module === m.key) : []
                return (
                  <div key={m.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
                  <motion.button type="button"
                    disabled={locked}
                    variants={{ h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0, transition: { duration: 0.24, ease: EASE } } }}
                    whileHover={locked ? {} : { y: -1 }} whileTap={locked ? {} : { scale: 0.985 }} transition={SPRING}
                    onClick={() => !locked && !busy && toggle(m)}
                    style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 13, padding: '12px 14px', borderRadius: 13,
                      background: on ? 'linear-gradient(180deg, #f4f9ff, #edf5fc)' : '#ffffff',
                      border: `1px solid ${on ? 'rgb(var(--alas-blue-rgb) / 0.28)' : C.border}`,
                      boxShadow: on ? '0 2px 8px rgb(var(--alas-blue-rgb) / 0.08)' : '0 1px 2px rgb(var(--alas-ink-rgb) / 0.03)',
                      cursor: locked ? 'default' : busy ? 'wait' : 'pointer', transition: 'background 180ms ease, border-color 180ms ease, box-shadow 180ms ease',
                      fontFamily: '"Inter",system-ui,sans-serif', opacity: busy ? 0.55 : 1, textAlign: 'left' }}
                  >
                    {/* barra lateral de estado */}
                    <span style={{ position: 'absolute', left: 0, top: 10, bottom: 10, width: 3, borderRadius: 3, background: on ? C.brand : 'transparent', transition: 'background 180ms ease' }} />
                    <div style={{ width: 38, height: 38, borderRadius: 10, background: on ? `linear-gradient(135deg, ${C.brand}, ${C.brandDark})` : '#f4f7fa', border: `1px solid ${on ? 'transparent' : C.border}`, display: 'grid', placeItems: 'center', flexShrink: 0, transition: 'background 200ms ease, border-color 200ms ease' }}>
                      <Icon style={{ width: 16, height: 16, color: on ? '#fff' : C.text4 }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, color: C.text1, fontWeight: on ? 600 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</div>
                      <div style={{ fontSize: 11, color: on ? C.brand : C.text4, fontWeight: 500, marginTop: 1 }}>
                        {locked ? 'Acceso fijado por el rol' : on ? 'Acceso habilitado' : 'Sin acceso'}
                      </div>
                    </div>
                    <span style={{ width: 44, height: 24, borderRadius: 99, background: on ? C.brand : 'rgb(var(--alas-mist-rgb) / 0.35)', position: 'relative', flexShrink: 0, transition: 'background 220ms ease', display: 'block', boxShadow: on ? 'inset 0 1px 3px rgba(0,0,0,0.15)' : 'inset 0 1px 2px rgba(0,0,0,0.08)' }}>
                      <span style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,0.22)', transition: 'left 240ms cubic-bezier(0.16,1,0.3,1)', display: 'block' }} />
                    </span>
                  </motion.button>
                  {scopeDefs.map(def => {
                    const sel = userScopes[def.scope] || def.values
                    return (
                      <motion.div key={def.scope}
                        initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: EASE }}
                        style={{ marginLeft: 22, padding: '10px 12px', borderRadius: 11, background: '#f8fbfe', border: `1px dashed rgb(var(--alas-blue-rgb) / 0.25)` }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 600, color: C.text2 }}>Almacenes que puede usar</span>
                          <span style={{ fontSize: 11, fontWeight: 600, color: sel.length === def.values.length ? C.brand : '#b45309' }}>
                            {sel.length === def.values.length ? 'Todos' : `${sel.length} de ${def.values.length}`}
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {def.values.map(v => {
                            const checked = sel.includes(v)
                            const vBusy = savingScope === def.scope + '|' + v
                            return (
                              <button type="button" key={v} role="checkbox" aria-checked={checked}
                                onClick={() => toggleScopeValue(def, v)} disabled={!!savingScope}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 11px 6px 8px', borderRadius: 9,
                                  background: checked ? '#ffffff' : 'transparent', border: `1px solid ${checked ? 'rgb(var(--alas-blue-rgb) / 0.35)' : C.border}`,
                                  boxShadow: checked ? '0 1px 3px rgb(var(--alas-blue-rgb) / 0.10)' : 'none',
                                  color: checked ? C.text1 : C.text4, fontSize: 12, fontWeight: checked ? 600 : 500, fontFamily: 'inherit',
                                  cursor: savingScope ? 'wait' : 'pointer', opacity: vBusy ? 0.55 : 1, transition: 'all 160ms ease' }}>
                                <span style={{ width: 15, height: 15, borderRadius: 4, display: 'grid', placeItems: 'center', flexShrink: 0,
                                  background: checked ? C.brand : '#fff', border: `1.5px solid ${checked ? C.brand : 'rgb(var(--alas-mist-rgb) / 0.7)'}`, transition: 'all 160ms ease' }}>
                                  {checked && <Check style={{ width: 11, height: 11, color: '#fff', strokeWidth: 3 }} />}
                                </span>
                                {v}
                              </button>
                            )
                          })}
                        </div>
                      </motion.div>
                    )
                  })}
                  </div>
                )
              })}
            </motion.div>
          )}
          {exclusiveModuleKey && !loading && !loadError && (
            <p style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: C.text3, margin: 0, padding: '8px 12px', borderRadius: 9, background: 'rgb(var(--alas-amber-rgb) / 0.08)', border: '1px solid rgb(var(--alas-amber-rgb) / 0.22)' }}>
              <Clock style={{ width: 13, height: 13, color: '#b45309', flexShrink: 0 }} />
              El rol {user.role} tiene acceso exclusivo a un módulo; el permiso lo fija el servidor.
            </p>
          )}
        </ModalBody>
      </ModalCard>
    </Overlay>
  )
}

// ─── editar módulo (solo nombre: la URL no se edita desde acá) ────────────────
export function EditModuleModal({ module: mod, onClose, onSaved, notify }) {
  const [name, setName] = useState(mod.name || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const Icon = getModuleIcon(mod.key)

  const save = async () => {
    if (busy) return
    setErr('')
    const cleanName = name.trim()
    if (!cleanName) { setErr('El nombre del módulo no puede quedar vacío.'); return }
    if (cleanName === mod.name) { onClose(); return }
    setBusy(true)
    const { error } = await adminApi.updateModule(mod.id, { name: cleanName })
    setBusy(false)
    if (error) { setErr(error.message || 'Error al guardar'); return }
    onSaved()
  }

  return (
    <Overlay>
      <ModalCard width={460}>
        <ModalHead icon={Pencil} title="Editar módulo" sub={mod.name} onClose={onClose} />
        <ModalBody>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', borderRadius: 12, background: C.surfaceHov, border: `1px solid ${C.border}` }}>
            <div style={{ width: 40, height: 40, borderRadius: 11, background: C.brandLight, border: '1px solid rgb(var(--alas-blue-rgb) / 0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <Icon style={{ width: 18, height: 18, color: C.brand }} />
            </div>
            <div style={{ minWidth: 0 }}>
              <p style={{ fontSize: 13.5, fontWeight: 600, color: C.text1, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{mod.name}</p>
              <code style={{ fontSize: 11, color: C.text3, background: '#f1f5f9', padding: '1px 6px', borderRadius: 5, border: `1px solid ${C.border}` }}>{mod.key}</code>
            </div>
          </div>

          <Field label="Nombre del módulo" hint="Es el nombre que se ve en el Launcher.">
            <Input value={name} onChange={v => { setName(v); setErr('') }} placeholder="Nombre del módulo" />
          </Field>
          <ErrorNote>{err}</ErrorNote>
          <ModalActions busy={busy} onClose={onClose} label={{ text: 'Guardar cambios', onClick: save }} busyLabel="Guardando…" icon={Check} />
        </ModalBody>
      </ModalCard>
    </Overlay>
  )
}

// ─── crear usuario ────────────────────────────────────────────────────────────
export function CreateUserModal({ onClose, onCreated, notify }) {
  const [form, setForm] = useState({ username: '', password: '', fullName: '', role: 'operador' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const submit = async () => {
    if (busy) return
    setErr('')
    const username = normalizeUsernameInput(form.username)
    if (username.length < 3) { setErr('Usuario inválido: usá al menos 3 caracteres (letras, números, . _ -).'); return }
    if (form.password.length < MIN_PASSWORD) { setErr(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`); return }
    setBusy(true)
    const { error } = await adminApi.createUser(username, form.password, form.fullName.trim(), form.role)
    setBusy(false)
    if (error) { setErr(error.message || 'No se pudo crear el usuario'); return }
    onCreated()
  }

  return (
    <Overlay>
      <ModalCard width={440}>
        <ModalHead icon={UserPlus} title="Nuevo usuario" sub="Crea la cuenta con acceso al Launcher" onClose={onClose} />
        <ModalBody>
          {/* Al tipear se muestra tal cual: el recorte solo se aplica al crear. */}
          <Field label="Usuario" hint="Solo minúsculas, números, punto, guion y guion bajo.">
            <Input value={form.username} onChange={v => { setForm({ ...form, username: v }); setErr('') }}
              onBlur={v => setForm(f => ({ ...f, username: normalizeUsernameInput(v) }))}
              placeholder="miguel_casco" mono />
          </Field>
          <Field label="Nombre completo"><Input value={form.fullName} onChange={v => setForm({ ...form, fullName: v })} placeholder="Ej. Juan Pérez" /></Field>
          <Field label="Contraseña" hint={`Mínimo ${MIN_PASSWORD} caracteres.`}>
            <Input type="password" value={form.password} onChange={v => setForm({ ...form, password: v })} placeholder="Contraseña" />
          </Field>
          <Field label="Rol">
            <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}
              style={{ width: '100%', borderRadius: 10, background: '#ffffff', border: `1px solid ${C.border}`, padding: '9px 12px', fontSize: 13, color: C.text1, outline: 'none', fontFamily: '"Inter",system-ui,sans-serif', boxSizing: 'border-box' }}
            >
              {ROLES.map(r => <option key={r} value={r}>{r === 'proveedor-bg' ? 'Proveedor BG' : r}</option>)}
            </select>
          </Field>
          <ErrorNote>{err}</ErrorNote>
          <ModalActions busy={busy} onClose={onClose} label={{ text: 'Crear usuario', onClick: submit }} busyLabel="Creando…" icon={UserPlus} />
        </ModalBody>
      </ModalCard>
    </Overlay>
  )
}

// ─── editar usuario ───────────────────────────────────────────────────────────
export function EditUserModal({ user, onClose, onSaved, notify }) {
  const [username, setUsername] = useState(user.username || '')
  const [fullName, setFullName] = useState(user.full_name || '')
  const [role, setRole] = useState(user.role || 'operador')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const save = async () => {
    if (busy) return
    setErr('')
    if (password && password.length < MIN_PASSWORD) { setErr(`La contraseña nueva debe tener al menos ${MIN_PASSWORD} caracteres.`); return }
    const updates = {}
    const cleanUsername = normalizeUsernameInput(username)
    if (!cleanUsername) { setErr('El usuario no puede quedar vacío.'); return }
    if (cleanUsername !== user.username) updates.username = cleanUsername
    // El nombre completo ahora sí puede borrarse (se envía '' si quedó vacío).
    if (fullName.trim() !== (user.full_name || '')) updates.full_name = fullName.trim()
    if (role !== user.role) updates.role = role
    if (!Object.keys(updates).length && !password) { onClose(); return }

    setBusy(true)
    if (Object.keys(updates).length) {
      const { error } = await adminApi.editUser(user.id, updates)
      if (error) { setBusy(false); setErr(error.message || 'Error al guardar'); return }
    }
    if (password) {
      const { error } = await adminApi.resetPassword(user.id, password)
      if (error) { setBusy(false); setErr(error.message || 'No se pudo cambiar la contraseña'); return }
    }
    setBusy(false)
    notify(password ? 'Usuario actualizado · contraseña cambiada' : 'Usuario actualizado')
    onSaved()
  }

  return (
    <Overlay>
      <ModalCard width={440}>
        <ModalHead icon={UserCog} title="Editar usuario" sub={user.full_name || user.email} onClose={onClose} />
        <ModalBody>
          <Field label="Usuario" hint="Solo minúsculas, números, punto, guion y guion bajo.">
            <Input value={username} onChange={v => { setUsername(v); setErr('') }}
              onBlur={v => setUsername(normalizeUsernameInput(v))}
              placeholder="Usuario de acceso" mono />
          </Field>
          <Field label="Nombre completo">
            <Input value={fullName} onChange={setFullName} placeholder="Nombre completo" />
          </Field>
          <Field label="Rol">
            <select value={role} onChange={e => setRole(e.target.value)}
              style={{ width: '100%', borderRadius: 10, background: '#ffffff', border: `1px solid ${C.border}`, padding: '9px 12px', fontSize: 13, color: C.text1, outline: 'none', fontFamily: '"Inter",system-ui,sans-serif', boxSizing: 'border-box' }}
            >
              {ROLES.map(r => <option key={r} value={r}>{r === 'proveedor-bg' ? 'Proveedor BG' : r}</option>)}
            </select>
          </Field>
          <Field label="Nueva contraseña (opcional)" hint={`Dejalo vacío para no cambiarla. Mínimo ${MIN_PASSWORD} caracteres.`}>
            <Input type="password" value={password} onChange={v => { setPassword(v); setErr('') }} placeholder="Dejar vacío para no cambiarla" />
          </Field>
          <ErrorNote>{err}</ErrorNote>
          <ModalActions busy={busy} onClose={onClose} label={{ text: 'Guardar cambios', onClick: save }} busyLabel="Guardando…" icon={Check} />
        </ModalBody>
      </ModalCard>
    </Overlay>
  )
}

// ─── eliminar usuario ─────────────────────────────────────────────────────────
export function DeleteUserModal({ user, onClose, onDeleted, notify }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const confirm = async () => {
    if (busy) return
    setErr(''); setBusy(true)
    const { error } = await adminApi.deleteUser(user.id)
    setBusy(false)
    if (error) { setErr(error.message || 'Error al eliminar'); return }
    notify('Usuario eliminado')
    onDeleted()
  }

  return (
    <Overlay>
      <ModalCard width={440}>
        <ModalHead icon={Trash2} title="Eliminar usuario" sub="Esta acción es permanente e irreversible" onClose={onClose} />
        <ModalBody>
          <UserStrip user={user} />

          <div style={{ display: 'flex', gap: 10, padding: '12px 14px', borderRadius: 10, background: 'rgb(var(--alas-red-rgb) / 0.06)', border: '1px solid rgb(var(--alas-red-rgb) / 0.18)' }}>
            <AlertTriangle style={{ width: 15, height: 15, color: C.red, flexShrink: 0, marginTop: 1 }} />
            <p style={{ fontSize: 12, color: '#b91c1c', margin: 0, lineHeight: 1.5 }}>
              Se eliminarán la cuenta, todos sus permisos y su acceso al sistema. Los registros de actividad se conservarán sin identificación de usuario.
            </p>
          </div>

          <ErrorNote>{err}</ErrorNote>
          <ModalActions busy={busy} onClose={onClose} danger label={{ text: 'Eliminar usuario', onClick: confirm }} busyLabel="Eliminando…" />
        </ModalBody>
      </ModalCard>
    </Overlay>
  )
}

// ─── restablecer contraseña (vista directa desde el directorio) ───────────────
export function ResetPasswordModal({ user, onClose, onDone, notify }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const submit = async () => {
    if (busy) return
    setErr('')
    if (password.length < MIN_PASSWORD) { setErr(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`); return }
    setBusy(true)
    const { error } = await adminApi.resetPassword(user.id, password)
    setBusy(false)
    if (error) { setErr(error.message || 'No se pudo cambiar la contraseña'); return }
    notify(`Contraseña de ${user.full_name || user.username || user.email} cambiada`)
    onDone()
  }

  return (
    <Overlay>
      <ModalCard width={420}>
        <ModalHead icon={KeyRound} title="Nueva contraseña" sub={user.full_name || user.username || user.email} onClose={onClose} />
        <ModalBody>
          <div style={{ display: 'flex', gap: 10, padding: '10px 14px', borderRadius: 10, background: 'rgb(var(--alas-amber-rgb) / 0.08)', border: '1px solid rgb(var(--alas-amber-rgb) / 0.28)' }}>
            <Clock style={{ width: 15, height: 15, color: '#b45309', flexShrink: 0, marginTop: 1 }} />
            <p style={{ fontSize: 12, color: '#92400e', margin: 0, lineHeight: 1.5 }}>
              Al cambiarla se cierran las sesiones abiertas de este usuario.
            </p>
          </div>
          <Field label="Nueva contraseña" hint={`Mínimo ${MIN_PASSWORD} caracteres.`}>
            <Input type="password" value={password} onChange={v => { setPassword(v); setErr('') }} placeholder="Nueva contraseña" />
          </Field>
          <ErrorNote>{err}</ErrorNote>
          <ModalActions busy={busy} onClose={onClose} label={{ text: 'Cambiar contraseña', onClick: submit }} busyLabel="Cambiando…" icon={UserCog} />
        </ModalBody>
      </ModalCard>
    </Overlay>
  )
}
