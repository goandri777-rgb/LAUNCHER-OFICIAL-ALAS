import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { api, getStoredSession } from '../lib/api'

// Mantiene el launcher al día aunque la ventana quede abierta por días:
//  1) Sesión vencida (12 h, la fija alas-api): se recarga la página y aparece el login
//     de la versión publicada más reciente.
//  2) Versión nueva publicada (/version.json distinto al de este código):
//     - en el login, o al volver después de un rato sin usar (pestaña oculta o PC
//       suspendida ≥ 15 min), se recarga sola;
//     - mientras alguien trabaja, solo aparece un aviso con "Actualizar", para no
//       cortar algo que esté cargando en un módulo.
//  3) Aviso al servidor cada 2 min (panel admin → Conexiones: quién está conectado y con
//     qué versión). Si el admin pidió "Forzar actualización", avisa 15 s y recarga.
// Las pestañas de módulos abiertas se conservan al recargar (Launcher las restaura).

const BUILD = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'dev'
const TICK_MS = 60 * 1000
const CHECK_EVERY_MS = 5 * 60 * 1000
const AWAY_MS = 15 * 60 * 1000
const BEAT_MS = 2 * 60 * 1000
const FORCED_S = 15
// Una sola recarga automática por versión publicada: evita un bucle si el
// navegador o la CDN todavía sirven el código anterior.
const RELOADED_FOR = 'alas.autoupdate.reloadedFor'
const alreadyTried = (build) => { try { return sessionStorage.getItem(RELOADED_FOR) === build } catch { return false } }

async function publishedBuild() {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return null
    const data = await res.json()
    return typeof data?.build === 'string' ? data.build : null
  } catch {
    return null
  }
}

export default function AutoUpdate() {
  const { profile, loading } = useAuth()
  const [updateReady, setUpdateReady] = useState(false)
  const [forced, setForced] = useState(null) // segundos que faltan para recargar (pedido del admin)
  const st = useRef({ lastTick: Date.now(), lastCheck: 0, hiddenAt: null, reloading: false, ready: false, logged: false, onLogin: false, build: null, lastBeat: 0, since: null, beating: false })
  st.current.logged = !!profile
  st.current.onLogin = !loading && !profile   // pantalla de login (no mientras arranca)
  st.current.ready = updateReady

  useEffect(() => {
    const s = st.current
    const reload = () => {
      if (s.reloading) return
      s.reloading = true
      window.location.reload()
    }

    const tick = async (away = false) => {
      if (s.reloading) return
      const now = Date.now()
      // Un salto grande entre ticks = la PC estuvo suspendida.
      if (now - s.lastTick > AWAY_MS) away = true
      s.lastTick = now

      // 1) Sesión vencida con la pantalla todavía abierta → login nuevo.
      if (s.logged && !getStoredSession()) { reload(); return }

      // 3) Aviso al servidor (y ¿el admin pidió actualizar?).
      if (s.logged && !s.beating && (away || now - s.lastBeat >= BEAT_MS)) {
        s.lastBeat = now; s.beating = true
        api('/auth/heartbeat', { method: 'POST', body: { build: BUILD, since: s.since } })
          .then(({ data }) => {
            if (!data) return
            if (!s.since && data.now) s.since = data.now
            if (data.reload) setForced(f => f ?? FORCED_S)
          })
          .finally(() => { s.beating = false })
      }

      // 2) ¿Hay una versión nueva publicada?
      if (BUILD !== 'dev' && !s.ready && (away || now - s.lastCheck >= CHECK_EVERY_MS)) {
        s.lastCheck = now
        const build = await publishedBuild()
        if (build && build !== BUILD) { s.ready = true; s.build = build; setUpdateReady(true) }
      }
      if (s.ready && (s.onLogin || away) && !alreadyTried(s.build)) {
        try { sessionStorage.setItem(RELOADED_FOR, s.build) } catch {}
        reload()
      }
    }

    const onVisibility = () => {
      if (document.hidden) { s.hiddenAt = Date.now(); return }
      const away = s.hiddenAt !== null && Date.now() - s.hiddenAt >= AWAY_MS
      s.hiddenAt = null
      tick(away)
    }
    const onFocus = () => tick(false)

    const timer = setInterval(() => tick(false), TICK_MS)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', onFocus)
    tick(false)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  // Pedido del admin: cuenta regresiva y recarga.
  useEffect(() => {
    if (forced == null) return
    if (forced <= 0) { window.location.reload(); return }
    const t = setTimeout(() => setForced(f => (f == null ? f : f - 1)), 1000)
    return () => clearTimeout(t)
  }, [forced])

  if (forced != null) {
    return (
      <div role="alertdialog" aria-live="assertive" className="fixed inset-0 z-[10000] grid place-items-center bg-ink-900/30 backdrop-blur-sm">
        <div className="mx-4 w-full max-w-sm rounded-2xl border border-brand-100 bg-white p-6 text-center shadow-2xl">
          <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-800">
            <RefreshCw size={20} strokeWidth={2.2} className="animate-spin" style={{ animationDuration: '2.4s' }} />
          </span>
          <h2 className="text-base font-bold text-ink-900">Actualizando el sistema</h2>
          <p className="mt-1.5 text-sm text-ink-500">El administrador publicó una actualización. Guardá lo que estés cargando: la pantalla se recarga en <b className="text-ink-900">{Math.max(forced, 0)} s</b>.</p>
          <button type="button" onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-brand-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-900">
            Actualizar ahora
          </button>
        </div>
      </div>
    )
  }

  // En el login no se muestra aviso: se recarga sola.
  if (!updateReady || !profile) return null
  return (
    <div
      role="status"
      className="fixed bottom-5 left-1/2 z-[9999] flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-brand-100 bg-white/95 py-2.5 pl-4 pr-2.5 text-sm text-ink-700 shadow-xl backdrop-blur"
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-brand-800">
        <RefreshCw size={15} strokeWidth={2.2} />
      </span>
      <span><b className="font-semibold text-ink-900">Hay una versión nueva del sistema.</b> Guardá lo que estés cargando y actualizá.</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded-xl bg-brand-800 px-3.5 py-1.5 font-semibold text-white transition-colors hover:bg-brand-900"
      >
        Actualizar
      </button>
    </div>
  )
}
