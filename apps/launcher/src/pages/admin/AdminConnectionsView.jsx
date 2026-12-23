import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, LogOut, RefreshCw, RotateCw, Search, X } from 'lucide-react'
import { adminApi } from '../../lib/adminApi'
import { C, EASE, formatDate, normText, sinWaapi } from '../AdminPanel.styles'
import { Avatar, Card, CardHeader, GhostBtn, IconBtn, ModalBody, ModalCard, ModalHead, Overlay, PrimaryBtn, RolePill, Th } from './AdminUi'

// Conexiones: quién tiene el launcher abierto, con qué versión, quién nunca entró
// al sistema nuevo, y acciones para forzar la actualización o cerrar la sesión.
// El launcher avisa cada ~2 min (components/AutoUpdate.jsx → POST /auth/heartbeat).

const ONLINE_MS = 5 * 60 * 1000
const REFRESH_MS = 30 * 1000

const ESTADOS = {
  online: { label: 'Conectado', bg: 'rgb(var(--alas-green-rgb) / 0.07)', fg: '#0f766e', border: 'rgb(var(--alas-green-rgb) / 0.22)', dot: 'rgb(var(--alas-green-rgb))' },
  open:   { label: 'Sesión abierta, sin señal', bg: 'rgb(var(--alas-blue-rgb) / 0.06)', fg: 'var(--brand)', border: 'rgb(var(--alas-blue-rgb) / 0.18)', dot: '#60a5fa' },
  closed: { label: 'Sin sesión', bg: 'rgb(var(--alas-mist-rgb) / 0.08)', fg: '#475569', border: 'rgb(var(--alas-mist-rgb) / 0.22)', dot: 'rgb(var(--alas-mist-rgb))' },
  never:  { label: 'Nunca entró al sistema nuevo', bg: 'rgb(var(--alas-amber-rgb) / 0.09)', fg: '#b45309', border: 'rgb(var(--alas-amber-rgb) / 0.28)', dot: 'rgb(var(--alas-amber-rgb))' },
}
const VERSION = {
  ok:  { label: 'Al día', fg: '#0f766e', bg: 'rgb(var(--alas-green-rgb) / 0.07)', border: 'rgb(var(--alas-green-rgb) / 0.22)' },
  old: { label: 'Desactualizado', fg: '#b45309', bg: 'rgb(var(--alas-amber-rgb) / 0.09)', border: 'rgb(var(--alas-amber-rgb) / 0.28)' },
}

function Pill({ s, dot = true }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px', borderRadius: 99, fontSize: 11, fontWeight: 600, background: s.bg, color: s.fg, border: `1px solid ${s.border}`, whiteSpace: 'nowrap' }}>
      {dot && s.dot && <span style={{ width: 6, height: 6, borderRadius: '50%', background: s.dot, flexShrink: 0 }} />}
      {s.label}
    </span>
  )
}

function hace(iso, nowMs) {
  if (!iso) return '—'
  const s = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 1000))
  if (s < 60) return 'recién'
  const m = Math.round(s / 60)
  if (m < 60) return `hace ${m} min`
  const h = Math.round(m / 60)
  if (h < 24) return `hace ${h} h`
  return formatDate(iso)
}

async function publishedBuild() {
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    return r.ok ? (await r.json())?.build || null : null
  } catch { return null }
}

export default function AdminConnectionsView({ isReadOnly, currentUserId, notify }) {
  const [res, setRes] = useState(null)
  const [build, setBuild] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [filtro, setFiltro] = useState(null)
  const [q, setQ] = useState('')
  const [confirm, setConfirm] = useState(null) // { kind: 'all' | 'reload' | 'logout', user? }
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [c, b] = await Promise.all([adminApi.listConnections(), publishedBuild()])
    if (c.error) setError(c.error.status === 403 ? 'Solo un administrador puede ver las conexiones.' : (c.error.message || 'No se pudieron cargar las conexiones'))
    else { setRes(c.data); setError('') }
    setBuild(b)
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, REFRESH_MS)
    return () => clearInterval(t)
  }, [load])

  const nowMs = res?.server_now ? new Date(res.server_now).getTime() : Date.now()
  const filas = useMemo(() => (res?.data || []).filter(u => u.is_active && !u.is_blocked).map(u => {
    const visto = u.last_seen_at ? new Date(u.last_seen_at).getTime() : 0
    const estado = !u.last_login ? 'never' : (visto && nowMs - visto <= ONLINE_MS) ? 'online' : u.open_sessions > 0 ? 'open' : 'closed'
    const version = !u.client_build ? null : (build && u.client_build === build ? 'ok' : (build ? 'old' : null))
    const pedido = [u.reload_requested_at, res?.reload_all_at].filter(Boolean).sort().pop() || null
    // Solo un launcher que ya avisa (versión con Conexiones) recibe el pedido.
    const pendiente = !!(pedido && u.client_build && u.open_sessions > 0 && u.last_seen_at < pedido)
    const sinAviso = u.open_sessions > 0 && !u.client_build
    return { ...u, estado, version, pendiente, sinAviso }
  }), [res, build, nowMs])

  const cuenta = k => filas.filter(f => (k === 'old' ? f.version === 'old' : f.estado === k)).length
  const terms = normText(q).split(/\s+/).filter(Boolean)
  const vistas = filas
    .filter(f => !filtro || (filtro === 'old' ? f.version === 'old' : f.estado === filtro))
    .filter(f => !terms.length || terms.every(t => normText(`${f.full_name || ''} ${f.username}`).includes(t)))
    .sort((a, b) => ['online', 'open', 'closed', 'never'].indexOf(a.estado) - ['online', 'open', 'closed', 'never'].indexOf(b.estado) || String(a.full_name || a.username).localeCompare(String(b.full_name || b.username)))

  const ejecutar = async () => {
    if (!confirm || busy) return
    setBusy(true)
    const { kind, user } = confirm
    const r = kind === 'all' ? await adminApi.forceReloadAll()
      : kind === 'reload' ? await adminApi.forceReload(user.id)
      : await adminApi.logoutUser(user.id)
    setBusy(false)
    if (r.error) { notify(r.error.message || 'No se pudo completar la acción', 'error'); return }
    setConfirm(null)
    notify(kind === 'all' ? 'Listo: todos los launchers abiertos se actualizan en los próximos 2 minutos'
      : kind === 'reload' ? `Listo: el launcher de ${user.full_name || user.username} se actualiza en los próximos 2 minutos`
      : `Sesión de ${user.full_name || user.username} cerrada`)
    load()
  }

  const chips = [
    { id: null, label: 'Todos', n: filas.length },
    { id: 'online', label: 'Conectados', n: cuenta('online') },
    { id: 'old', label: 'Desactualizados', n: cuenta('old') },
    { id: 'open', label: 'Sin señal', n: cuenta('open') },
    { id: 'never', label: 'Nunca entraron', n: cuenta('never') },
  ]

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} onUpdate={sinWaapi} transition={{ duration: 0.3, ease: EASE }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {res?.needs_migration && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 16px', borderRadius: 12, background: 'rgb(var(--alas-amber-rgb) / 0.08)', border: '1px solid rgb(var(--alas-amber-rgb) / 0.3)', color: '#92400e', fontSize: 12.5 }}>
          <AlertTriangle style={{ width: 15, height: 15, flexShrink: 0 }} />
          Falta activar Conexiones en la base: por ahora se ve quién entró y quién nunca entró, pero no la versión ni la última señal.
        </div>
      )}
      {error && (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 16px', borderRadius: 12, background: '#fff1f2', border: '1px solid rgb(var(--alas-red-rgb) / 0.25)', color: '#b91c1c', fontSize: 12.5 }}>
          <AlertTriangle style={{ width: 15, height: 15, flexShrink: 0 }} /> {error}
        </div>
      )}

      <Card style={{ overflow: 'visible' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 220px', minWidth: 0 }}>
            <Search style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', width: 14, height: 14, color: C.text4, pointerEvents: 'none' }} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre…" aria-label="Buscar por nombre"
              style={{ width: '100%', height: 38, borderRadius: 10, border: `1px solid ${C.border}`, background: C.surfaceHov, color: C.text1, fontSize: 13, fontFamily: 'inherit', padding: '0 34px', outline: 'none', boxSizing: 'border-box' }} />
            {q && (
              <button type="button" onClick={() => setQ('')} aria-label="Limpiar búsqueda"
                style={{ position: 'absolute', right: 9, top: '50%', transform: 'translateY(-50%)', width: 20, height: 20, borderRadius: 99, border: 'none', background: C.border, color: C.text3, cursor: 'pointer', display: 'grid', placeItems: 'center', padding: 0 }}>
                <X style={{ width: 11, height: 11 }} />
              </button>
            )}
          </div>
          <div role="group" aria-label="Filtrar" style={{ display: 'inline-flex', flexWrap: 'wrap', padding: 3, borderRadius: 10, background: 'rgb(var(--alas-blue-rgb) / 0.06)', border: `1px solid ${C.border}` }}>
            {chips.map(ch => {
              const on = filtro === ch.id
              return (
                <button type="button" key={ch.label} onClick={() => setFiltro(ch.id)} aria-pressed={on}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 30, padding: '0 11px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, fontFamily: 'inherit', background: on ? '#fff' : 'transparent', color: on ? C.brand : C.text3, boxShadow: on ? '0 1px 4px rgb(var(--alas-blue-rgb) / 0.16)' : 'none', transition: 'all 150ms ease' }}>
                  {ch.label}
                  <span style={{ fontSize: 11, fontWeight: 700, fontVariantNumeric: 'tabular-nums', padding: '1px 6px', borderRadius: 99, background: on ? C.brandLight : 'rgb(var(--alas-mist-rgb) / 0.16)', color: on ? C.brand : C.text3 }}>{ch.n}</span>
                </button>
              )
            })}
          </div>
          <IconBtn title="Refrescar" icon={RefreshCw} onClick={load} />
          {!isReadOnly && (
            <PrimaryBtn icon={RotateCw} onClick={() => setConfirm({ kind: 'all' })} disabled={!!res?.needs_migration}>Actualizar a todos</PrimaryBtn>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Conexiones del launcher"
          sub={`Se actualiza cada 30 s · versión publicada: ${build ? build.slice(0, 7) : '—'}`} />
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 860 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${C.border}` }}>
                <th style={{ width: 18 }} /><Th>Usuario</Th><Th>Estado</Th><Th>Última señal</Th><Th>Versión</Th><Th>Último ingreso</Th><Th right>Acciones</Th>
              </tr>
            </thead>
            <tbody>
              {loading && !res && (
                <tr><td colSpan={7} style={{ padding: 28, textAlign: 'center', color: C.text4 }}>Cargando conexiones…</td></tr>
              )}
              {!loading && !vistas.length && (
                <tr><td colSpan={7} style={{ padding: 28, textAlign: 'center', color: C.text4 }}>No hay usuarios con ese filtro.</td></tr>
              )}
              {vistas.map(u => (
                <tr key={u.id} style={{ borderBottom: `1px solid ${C.border}` }}>
                  <td />
                  <td style={{ padding: '10px 8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <Avatar user={u} size={30} radius={9} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, color: C.text1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.full_name || u.username}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                          <span style={{ fontSize: 11, color: C.text4, fontFamily: '"JetBrains Mono",monospace' }}>{u.username}</span>
                          <RolePill role={u.role} />
                        </div>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '10px 8px' }}><Pill s={ESTADOS[u.estado]} /></td>
                  <td style={{ padding: '10px 8px', color: C.text2, whiteSpace: 'nowrap' }}>{hace(u.last_seen_at, nowMs)}</td>
                  <td style={{ padding: '10px 8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {u.version ? <Pill s={VERSION[u.version]} dot={false} />
                        : u.sinAviso ? <Pill s={{ label: 'Versión anterior', fg: '#b45309', bg: 'rgb(var(--alas-amber-rgb) / 0.09)', border: 'rgb(var(--alas-amber-rgb) / 0.28)' }} dot={false} />
                        : <span style={{ color: C.text4 }}>—</span>}
                      {u.sinAviso && <span data-tip="Su launcher es anterior a Conexiones: no recibe la orden. Pedile que apriete Ctrl + F5 una vez." style={{ fontSize: 11, fontWeight: 600, color: '#b45309', whiteSpace: 'nowrap' }}>pedile Ctrl + F5</span>}
                      {u.pendiente && <span data-tip="En su pantalla aparece 'Actualizando el sistema' con 15 s de aviso, en su próximo aviso (máx. 2 min)" style={{ fontSize: 11, fontWeight: 600, color: C.brand, whiteSpace: 'nowrap' }}>actualización en camino</span>}
                    </div>
                  </td>
                  <td style={{ padding: '10px 8px', color: C.text3, whiteSpace: 'nowrap' }}>{u.last_login ? formatDate(u.last_login) : 'Nunca'}</td>
                  <td style={{ padding: '10px 8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
                      {!isReadOnly && (
                        <>
                          <IconBtn title="Forzar actualización" icon={RotateCw}
                            disabled={!!res?.needs_migration || u.open_sessions === 0}
                            onClick={() => setConfirm({ kind: 'reload', user: u })} />
                          <IconBtn title="Cerrar sesión" icon={LogOut} variant="danger"
                            disabled={u.open_sessions === 0 || u.id === currentUserId}
                            onClick={() => setConfirm({ kind: 'logout', user: u })} />
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p style={{ margin: 0, padding: '10px 18px 14px', fontSize: 11, color: C.text4, lineHeight: 1.5 }}>
          "Nunca entró al sistema nuevo" = todavía no inició sesión en el launcher nuevo: si trabaja, lo hace en el sistema viejo.
          "Sin señal" = tiene sesión pero su launcher no avisó en los últimos 5 min (ventana cerrada o PC apagada). "Versión anterior" = su launcher es de antes de Conexiones: no recibe "Actualizar a todos" hasta que recargue una vez (Ctrl + F5).
        </p>
      </Card>

      <AnimatePresence>
        {confirm && (
          <Overlay>
            <ModalCard width={460}>
              <ModalHead icon={confirm.kind === 'logout' ? LogOut : RotateCw} onClose={() => setConfirm(null)}
                title={confirm.kind === 'all' ? 'Actualizar a todos' : confirm.kind === 'reload' ? 'Forzar actualización' : 'Cerrar sesión'}
                sub={confirm.user ? (confirm.user.full_name || confirm.user.username) : 'Todos los launchers abiertos'} />
              <ModalBody>
                <p style={{ margin: 0, fontSize: 13, color: C.text2, lineHeight: 1.55 }}>
                  {confirm.kind === 'all' && 'Cada launcher abierto se recarga con la última versión en los próximos 2 minutos. Antes ve un aviso de 15 segundos para guardar lo que esté cargando.'}
                  {confirm.kind === 'reload' && 'Su launcher se recarga con la última versión en los próximos 2 minutos. Antes ve un aviso de 15 segundos para guardar lo que esté cargando.'}
                  {confirm.kind === 'logout' && 'Se cierran todas sus sesiones. En su pantalla aparece "Sesión cerrada" y tiene que volver a iniciar sesión. Lo que no haya guardado se puede perder.'}
                </p>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <GhostBtn onClick={() => setConfirm(null)} disabled={busy}>Cancelar</GhostBtn>
                  <PrimaryBtn onClick={ejecutar} disabled={busy} icon={confirm.kind === 'logout' ? LogOut : RotateCw}>
                    {busy ? 'Enviando…' : confirm.kind === 'logout' ? 'Cerrar sesión' : 'Actualizar'}
                  </PrimaryBtn>
                </div>
              </ModalBody>
            </ModalCard>
          </Overlay>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
