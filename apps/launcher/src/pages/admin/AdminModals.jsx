import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, Check, Clock, Link2, Trash2, UserCog, UserPlus } from 'lucide-react'
import { adminApi } from '../../lib/adminApi'
import { getModuleIcon } from '../../data/icons'
import { C, EASE, SPRING, ROLES, normalizeUsernameInput } from '../AdminPanel.styles'
import { Overlay, ModalCard, ModalHead, Field, Input, PrimaryBtn, GhostBtn, ErrorNote, RolePill, StatusPill, Avatar } from './AdminUi'

const MIN_PASSWORD = 8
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
    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', paddingTop: 4 }}>
      <GhostBtn onClick={onClose} disabled={busy}>Cancelar</GhostBtn>
      {danger ? (
        <motion.button type="button" onClick={label.onClick} disabled={busy}
          whileHover={busy ? {} : { scale: 1.03, y: -2 }} whileTap={busy ? {} : { scale: 0.96 }} transition={SPRING}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 22px', borderRadius: 12, background: busy ? 'rgba(239,68,68,0.35)' : 'linear-gradient(135deg,#ef4444,#dc2626)', border: 'none', color: '#fff', fontSize: 13.5, fontWeight: 600, fontFamily: '"JetBrains Mono",monospace', cursor: busy ? 'not-allowed' : 'pointer', boxShadow: busy ? 'none' : '0 4px 16px rgba(239,68,68,0.28)', letterSpacing: '-0.01em' }}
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
  const exclusiveModuleKey = { calendario: 'calendario', acuses: 'calendario', 'proveedor-bg': 'estibadores-bg' }[user.role] || null
  const visibleModules = exclusiveModuleKey ? modules.filter(m => m.key === exclusiveModuleKey) : modules

  const load = () => {
    setLoading(true); setLoadError('')
    adminApi.getUserPermissions(user.id).then(({ data, error }) => {
      if (error) { setLoadError(error.message || 'No se pudieron cargar los permisos'); setLoading(false); return }
      setGranted(new Set((data || []).map(p => p.module_id)))
      setLoading(false)
    })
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
    <Overlay onClose={onClose}>
      <ModalCard width={580}>
        <ModalHead title="Permisos de acceso" sub={user.full_name || user.username || user.email} onClose={onClose} />
        <UserStrip user={user} />

        <div style={{ marginTop: 20 }}>
          {loading ? (
            <div style={{ padding: '32px 0', textAlign: 'center', color: C.text4, fontSize: 13 }}>Cargando módulos…</div>
          ) : loadError ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '24px 0' }}>
              <ErrorNote>{loadError}</ErrorNote>
              <GhostBtn onClick={load}>Reintentar</GhostBtn>
            </div>
          ) : visibleModules.length === 0 ? (
            <div style={{ padding: '24px 0', textAlign: 'center', color: C.text4, fontSize: 13 }}>No hay módulos disponibles</div>
          ) : (
            <motion.div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 320, overflowY: 'auto' }}
              initial="h" animate="s" variants={{ h: {}, s: { transition: { staggerChildren: 0.04 } } }}
            >
              {visibleModules.map(m => {
                const on = exclusiveModuleKey === m.key || granted.has(m.id)
                const busy = saving === m.id
                const Icon = getModuleIcon(m.key)
                return (
                  <motion.button type="button" key={m.id}
                    disabled={!!exclusiveModuleKey}
                    variants={{ h: { opacity: 0, y: 6 }, s: { opacity: 1, y: 0, transition: { duration: 0.25, ease: EASE } } }}
                    whileHover={exclusiveModuleKey ? {} : { scale: 1.01 }} whileTap={exclusiveModuleKey ? {} : { scale: 0.99 }} transition={SPRING}
                    onClick={() => !exclusiveModuleKey && !busy && toggle(m)}
                    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', borderRadius: 11, background: on ? '#f0f7ff' : C.surface, border: `1px solid ${on ? 'rgba(11,95,141,0.22)' : C.border}`, cursor: exclusiveModuleKey ? 'default' : busy ? 'wait' : 'pointer', transition: 'background 150ms ease,border-color 150ms ease', fontFamily: '"Inter",system-ui,sans-serif', opacity: busy ? 0.5 : 1 }}
                  >
                    <div style={{ width: 32, height: 32, borderRadius: 9, background: on ? C.brandLight : '#f8fafc', border: `1px solid ${on ? 'rgba(11,95,141,0.15)' : C.border}`, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                      <Icon style={{ width: 14, height: 14, color: on ? C.brand : C.text4 }} />
                    </div>
                    <span style={{ flex: 1, fontSize: 13, color: C.text1, fontWeight: on ? 600 : 400, textAlign: 'left' }}>{m.name}</span>
                    <span style={{ width: 38, height: 22, borderRadius: 99, background: on ? C.brand : 'rgba(203,213,225,0.6)', position: 'relative', flexShrink: 0, transition: 'background 220ms ease', display: 'block' }}>
                      <span style={{ position: 'absolute', top: 3, left: on ? 19 : 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,0.18)', transition: 'left 220ms ease', display: 'block' }} />
                    </span>
                  </motion.button>
                )
              })}
            </motion.div>
          )}
          {exclusiveModuleKey && !loading && !loadError && (
            <p style={{ fontSize: 11, color: C.text4, margin: '12px 0 0' }}>El rol {user.role} tiene acceso exclusivo a un módulo; el permiso lo fija el servidor.</p>
          )}
        </div>
      </ModalCard>
    </Overlay>
  )
}

// ─── editar módulo ────────────────────────────────────────────────────────────
export function EditModuleModal({ module: mod, onClose, onSaved, notify }) {
  const [name, setName] = useState(mod.name || '')
  const [url, setUrl] = useState(mod.url || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const Icon = getModuleIcon(mod.key)

  const normalizeUrl = raw => {
    const u = raw.trim()
    if (!u) return u
    if (/^https?:\/\//i.test(u)) return u
    return 'https://' + u
  }

  const save = async () => {
    if (busy) return
    setErr('')
    const updates = {}
    if (!name.trim()) { setErr('El nombre del módulo no puede quedar vacío.'); return }
    if (name.trim() !== mod.name) updates.name = name.trim()
    const cleanUrl = normalizeUrl(url)
    if (cleanUrl && !/^https?:\/\/[^\s]+\.[^\s]+/i.test(cleanUrl)) { setErr('La URL no parece válida. Debe empezar con https://'); return }
    if (cleanUrl !== (mod.url || '')) updates.url = cleanUrl
    if (!Object.keys(updates).length) { onClose(); return }
    setBusy(true)
    const { error } = await adminApi.updateModule(mod.id, updates)
    setBusy(false)
    if (error) { setErr(error.message || 'Error al guardar'); return }
    onSaved()
  }

  return (
    <Overlay onClose={onClose}>
      <ModalCard width={480}>
        <ModalHead title="Editar módulo" onClose={onClose} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', borderRadius: 12, marginBottom: 24, background: C.surfaceHov, border: `1px solid ${C.border}` }}>
          <div style={{ width: 40, height: 40, borderRadius: 11, background: C.brandLight, border: '1px solid rgba(11,95,141,0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
            <Icon style={{ width: 18, height: 18, color: C.brand }} />
          </div>
          <div>
            <p style={{ fontSize: 14, fontWeight: 600, color: C.text1, margin: 0 }}>{mod.name}</p>
            <code style={{ fontSize: 11, color: C.text3, background: '#f1f5f9', padding: '1px 6px', borderRadius: 5, border: `1px solid ${C.border}` }}>{mod.key}</code>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Field label="Nombre del módulo"><Input value={name} onChange={setName} /></Field>
          <Field label="URL de destino" hint="URL que se abre al hacer clic en el módulo desde el Launcher.">
            <div style={{ position: 'relative' }}>
              <Link2 style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', width: 13, height: 13, color: C.text4, pointerEvents: 'none' }} />
              <input type="text" value={url} placeholder="https://..." onChange={e => setUrl(e.target.value)}
                style={{ width: '100%', borderRadius: 10, background: C.surface, border: `1px solid ${C.border}`, padding: '9px 12px 9px 32px', fontSize: 12, color: C.text1, outline: 'none', fontFamily: '"JetBrains Mono","Fira Code",monospace', boxSizing: 'border-box', transition: 'border-color 150ms ease' }}
                onFocus={e => e.target.style.borderColor = C.borderFocus}
                onBlur={e => e.target.style.borderColor = C.border}
              />
            </div>
          </Field>
          <ErrorNote>{err}</ErrorNote>
          <ModalActions busy={busy} onClose={onClose} label={{ text: 'Guardar cambios', onClick: save }} busyLabel="Guardando…" icon={Check} />
        </div>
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
    <Overlay onClose={onClose}>
      <ModalCard width={440}>
        <ModalHead title="Nuevo usuario" sub="Crea la cuenta con acceso al Launcher" onClose={onClose} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
        </div>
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
    <Overlay onClose={onClose}>
      <ModalCard width={440}>
        <ModalHead title="Editar usuario" sub={user.full_name || user.email} onClose={onClose} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
        </div>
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
    <Overlay onClose={onClose}>
      <ModalCard width={440}>
        <ModalHead title="Eliminar usuario" sub="Esta acción es permanente e irreversible" onClose={onClose} />
        <UserStrip user={user} />

        <div style={{ display: 'flex', gap: 10, padding: '12px 14px', borderRadius: 10, margin: '20px 0', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.18)' }}>
          <AlertTriangle style={{ width: 15, height: 15, color: C.red, flexShrink: 0, marginTop: 1 }} />
          <p style={{ fontSize: 12, color: '#b91c1c', margin: 0, lineHeight: 1.5 }}>
            Se eliminarán la cuenta, todos sus permisos y su acceso al sistema. Los registros de actividad se conservarán sin identificación de usuario.
          </p>
        </div>

        <ErrorNote>{err}</ErrorNote>
        <div style={{ marginTop: err ? 16 : 0 }}>
          <ModalActions busy={busy} onClose={onClose} danger label={{ text: 'Eliminar usuario', onClick: confirm }} busyLabel="Eliminando…" />
        </div>
      </ModalCard>
    </Overlay>
  )
}

// ─── restablecer contraseña (vista directa desde la tabla) ───────────────────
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
    <Overlay onClose={onClose}>
      <ModalCard width={420}>
        <ModalHead title="Nueva contraseña" sub={user.full_name || user.username || user.email} onClose={onClose} />
        <div style={{ display: 'flex', gap: 10, padding: '10px 14px', borderRadius: 10, marginBottom: 18, background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.28)' }}>
          <Clock style={{ width: 15, height: 15, color: '#b45309', flexShrink: 0, marginTop: 1 }} />
          <p style={{ fontSize: 12, color: '#92400e', margin: 0, lineHeight: 1.5 }}>
            Al cambiarla se cierran las sesiones abiertas de este usuario.
          </p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Field label="Nueva contraseña" hint={`Mínimo ${MIN_PASSWORD} caracteres.`}>
            <Input type="password" value={password} onChange={v => { setPassword(v); setErr('') }} placeholder="Nueva contraseña" />
          </Field>
          <ErrorNote>{err}</ErrorNote>
          <ModalActions busy={busy} onClose={onClose} label={{ text: 'Cambiar contraseña', onClick: submit }} busyLabel="Cambiando…" icon={UserCog} />
        </div>
      </ModalCard>
    </Overlay>
  )
}


