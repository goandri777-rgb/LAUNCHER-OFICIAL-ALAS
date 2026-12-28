import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import './AutoUpdate.css'
import { useAuth } from '../lib/AuthContext'
import { api, getStoredSession, API_URL } from '../lib/api'

// Mantiene el launcher al día aunque la ventana quede abierta por días:
//  1) Sesión vencida (12 h, la fija alas-api): se recarga la página y aparece el login
//     de la versión publicada más reciente.
//  2) Versión nueva publicada (/version.json distinto al de este código, o un cursor o
//     sonido nuevo en alas-api: /client/version.json distinto al de la carga). Se revisa cada
//     2 min y, además, al volver a la pantalla (foco o pestaña visible, como mucho cada 30 s).
//     El aviso es una pestaña que baja del borde de arriba, con el botón "Actualizar":
//     - en el login, o al volver después de un rato sin usar (pestaña oculta o PC
//       suspendida ≥ 15 min), se recarga sola;
//     - mientras alguien trabaja, solo aparece un aviso con "Actualizar", para no
//       cortar algo que esté cargando en un módulo.
//  3) Aviso al servidor cada 2 min (panel admin → Conexiones: quién está conectado y con
//     qué versión). Si el admin pidió "Forzar actualización", avisa 15 s y recarga.
// Las pestañas de módulos abiertas se conservan al recargar (Launcher las restaura).

const BUILD = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'dev'
// El reloj da una vuelta cada 30 s; cada control mira cuánto pasó desde la última vez (con un
// margen, para que "cada 2 min" no se vaya a 2 min y medio por cómo caen las vueltas).
const TICK_MS = 30 * 1000
const SLACK_MS = 2 * 1000
const CHECK_EVERY_MS = 2 * 60 * 1000
const RECHECK_MS = 30 * 1000   // al volver a la pantalla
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
    if (typeof data?.build !== 'string') return null
    return data.build
  } catch {
    return null
  }
}

// El cursor y el sonido los sirve alas-api aparte del launcher (lib/cursor.js, lib/sound.js):
// una versión nueva de ellos no cambia BUILD. Su huella sale de /client/version.json (28 dic 2026,
// "en la app instalada se traba": la ventana seguía días con el cursor viejo en memoria).
async function publishedClient() {
  if (!API_URL) return null
  try {
    const res = await fetch(`${API_URL}/client/version.json`, { cache: 'no-store' })
    if (!res.ok) return null
    const data = await res.json()
    if (typeof data?.cursor !== 'string' || typeof data?.sound !== 'string') return null
    return data.cursor + '.' + data.sound
  } catch {
    return null
  }
}

export default function AutoUpdate() {
  const { profile, loading } = useAuth()
  const [updateReady, setUpdateReady] = useState(false)
  const [forced, setForced] = useState(null) // segundos que faltan para recargar (pedido del admin)
  const st = useRef({ lastTick: Date.now(), lastCheck: 0, hiddenAt: null, reloading: false, ready: false, logged: false, onLogin: false, build: null, client: null, lastBeat: 0, since: null, beating: false })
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

    const tick = async (away = false, back = false) => {
      if (s.reloading) return
      const now = Date.now()
      // Un salto grande entre ticks = la PC estuvo suspendida.
      if (now - s.lastTick > AWAY_MS) away = true
      s.lastTick = now

      // 1) Sesión vencida con la pantalla todavía abierta → login nuevo.
      if (s.logged && !getStoredSession()) { reload(); return }

      // 3) Aviso al servidor (y ¿el admin pidió actualizar?).
      if (s.logged && !s.beating && (away || now - s.lastBeat >= BEAT_MS - SLACK_MS)) {
        s.lastBeat = now; s.beating = true
        api('/auth/heartbeat', { method: 'POST', body: { build: BUILD, since: s.since } })
          .then(({ data }) => {
            if (!data) return
            if (!s.since && data.now) s.since = data.now
            if (data.reload) setForced(f => f ?? FORCED_S)
          })
          .finally(() => { s.beating = false })
      }

      // 2) ¿Hay una versión nueva publicada? (con el aviso ya puesto se sigue mirando: si sale
      //    otra más nueva, esa es la que se intenta recargar).
      const every = back ? RECHECK_MS : CHECK_EVERY_MS
      if (BUILD !== 'dev' && (away || now - s.lastCheck >= every - SLACK_MS)) {
        s.lastCheck = now
        const [pub, cli] = await Promise.all([publishedBuild(), publishedClient()])
        // La primera huella que se ve es la del cursor y el sonido que cargó esta pantalla.
        if (cli && !s.client) s.client = cli
        const nuevo = (pub && pub !== BUILD) || (cli && cli !== s.client)
        const clave = (pub || BUILD) + '|' + (cli || s.client || '')
        if (nuevo && clave !== s.build) {
          s.ready = true; s.build = clave
          setUpdateReady(true)
        }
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
      tick(away, true)
    }
    const onFocus = () => tick(false, true)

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
    const restante = Math.max(forced, 0)
    const R = 50, C = 2 * Math.PI * R
    return (
      <div key="au-forzado" role="alertdialog" aria-live="assertive" aria-label="Actualizando el sistema" className="au-overlay">
        <div className="au-card">
          {/* Cuenta regresiva en un anillo que se vacía segundo a segundo. */}
          <div className="au-ring">
            <svg viewBox="0 0 112 112" width="112" height="112" aria-hidden="true">
              <defs>
                <linearGradient id="au-grad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#38bdf8" /><stop offset="1" stopColor="#0B5F8D" />
                </linearGradient>
              </defs>
              <circle className="au-ring-track" cx="56" cy="56" r={R} fill="none" strokeWidth="8" />
              <circle
                className="au-ring-bar" cx="56" cy="56" r={R} fill="none" strokeWidth="8" strokeLinecap="round"
                strokeDasharray={C} strokeDashoffset={C * (1 - restante / FORCED_S)}
              />
            </svg>
            <div className="au-ring-num">
              <div>
                <span key={restante} className="au-num-pop">{restante}</span>
                <small>segundos</small>
              </div>
            </div>
          </div>
          <h2 className="au-card-title">Actualizando el sistema</h2>
          <p className="au-card-sub">
            El administrador publicó una actualización. Guardá lo que estés cargando: la pantalla se recarga sola.
          </p>
          <button type="button" className="au-card-btn" onClick={() => window.location.reload()}>
            <RefreshCw size={17} strokeWidth={2.4} /> Actualizar ahora
          </button>
        </div>
      </div>
    )
  }

  // En el login no se muestra aviso: se recarga sola.
  if (!updateReady || !profile) return null
  // Mismo lenguaje que el saludo de la portada (LauncherHello): Sora, la última palabra en negrita y cada
  // palabra sube desde atrás de su propia máscara, una detrás de otra (28 dic 2026, pedido del usuario).
  const palabras = ['Nueva', 'versión', 'del', 'sistema', 'disponible']
  return (
    <div key="au-aviso" role="status" className="au-toast">
      {/* Esquinas curvas que unen la pestaña con el borde de arriba, y un hilo de luz abajo. */}
      <span className="au-ear au-ear--l" aria-hidden="true" />
      <span className="au-ear au-ear--r" aria-hidden="true" />
      <span className="au-line" aria-hidden="true" />
      <span className="au-dot" aria-hidden="true" />
      <p className="au-title" aria-label="Nueva versión del sistema disponible">
        {palabras.map((w, i) => (
          <span key={w} className="au-w" aria-hidden="true">
            <span className={i === palabras.length - 1 ? 'au-w-in au-w-b' : 'au-w-in'} style={{ '--i': i }}>{w}</span>
          </span>
        ))}
      </p>
      <button type="button" className="au-btn" aria-label="Actualizar" onClick={() => window.location.reload()}>
        <RefreshCw size={14} strokeWidth={2.5} /><span className="au-btn-txt">Actualizar</span>
      </button>
    </div>
  )
}
