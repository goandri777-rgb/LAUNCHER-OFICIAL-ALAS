import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle, Home, Lock, LogIn, Moon, Plus, RotateCw, Smartphone, Sun, X,
} from 'lucide-react'
import { AuthContext, useAuth } from '../lib/AuthContext'
import { getPrefs, setPref, usePrefs } from '../lib/prefs'
import { cerrarVistaMovil } from '../lib/vistaMovil'
import { MODULE_VIEWS, useModules } from '../hooks/useModules'
import { getModuleIcon } from '../data/icons'
import { ModuleLoader, ROLE_LABEL, applyOrder, loadOrder, saludoDeLaHora } from '../pages/Launcher'
import Login from '../pages/Login'
import { WaveTop } from './LauncherWaves'
import MobileHub from './MobileHub'
import { AjustesDialogo } from './SettingsModal'
import './VistaMovil.css'

/**
 * Vista móvil (29 dic 2026), solo para el administrador: un celular en pantalla para
 * revisar cómo se ve cada parte del sistema en el teléfono, sin tener uno a mano.
 *
 * - Las pantallas del launcher (Inicio, Ajustes, Ingreso) son los mismos componentes,
 *   dibujados adentro de un iframe del ancho del celular: así las medidas de CSS para
 *   celular se activan solas. El launcher entero no se puede meter en un iframe (lo
 *   impide su Content-Security-Policy, y está bien que sea así).
 * - Los módulos son los de verdad: se piden igual que al abrir una pestaña, con el mismo
 *   permiso y su token. Lo que se guarda ahí adentro, se guarda en serio.
 */
const TAMANOS = [
  { id: 'chico', nombre: 'Chico', w: 360, h: 740 },
  { id: 'normal', nombre: 'Normal', w: 390, h: 844 },
  { id: 'grande', nombre: 'Grande', w: 430, h: 932 },
]
const BARRA = 30       // barra de estado del teléfono (hora y batería)
const PESTANAS = 56    // barra de pestañas del launcher (.launcher-workspace-tabs)
const BORDE = 11       // marco del teléfono
const EASE = [0.16, 1, 0.3, 1]
const CARGA_MAX_MS = 12000

const estadoDe = (m) => (m.is_blocked ? 'Sin permiso' : m.is_active === false ? 'En desarrollo' : null)

export default function VistaMovil() {
  const reduce = useReducedMotion()
  const { night } = usePrefs()
  const { profile } = useAuth()
  const { modules, loading, openModule } = useModules()
  const ordenados = useMemo(
    () => (profile?.id && modules.length ? applyOrder(modules, loadOrder(profile.id)) : modules),
    [modules, profile?.id],
  )

  const [tam, setTam] = useState(TAMANOS[1])
  const [pantalla, setPantalla] = useState('inicio')     // 'inicio' | 'ingreso' | clave del módulo
  const [mod, setMod] = useState(null)                   // módulo cargado en el teléfono
  const [vuelta, setVuelta] = useState(0)                // recargar Inicio / Ingreso
  const [ajustes, setAjustes] = useState(false)
  const [aviso, setAviso] = useState('')
  const frameRef = useRef(null)
  const modRef = useRef(null)
  const pedido = useRef(0)
  modRef.current = mod

  useEffect(() => {
    if (!aviso) return undefined
    const t = setTimeout(() => setAviso(''), 3200)
    return () => clearTimeout(t)
  }, [aviso])

  // ── Módulos ───────────────────────────────────────────────────────────
  // El Calendario abre en el mes: es lo que ve un celular (el mapa 3D es para la PC).
  const cargarModulo = useCallback(async (m, vista = 'mes') => {
    const n = ++pedido.current
    setPantalla(m.key)
    setMod({ key: m.key, name: m.name, estado: 'cargando', src: null, vista })
    const r = await openModule(m.key, vista)
    if (n !== pedido.current) return
    if (!r?.ok) { setMod((x) => ({ ...x, estado: 'error', error: r?.reason || 'No se pudo abrir el módulo.' })); return }
    const url = new URL(r.url)
    const sondeo = new URL(url)
    url.searchParams.set('alas_token', r.token)
    setMod((x) => ({ ...x, src: url.toString(), vuelta: n }))
    // Si el servidor no responde, el iframe queda en blanco sin avisar: se toca la dirección, sin el token.
    const corte = new AbortController()
    const t = setTimeout(() => corte.abort(), CARGA_MAX_MS)
    try {
      await fetch(sondeo, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: corte.signal })
    } catch {
      if (n === pedido.current && !corte.signal.aborted) setMod((x) => ({ ...x, estado: 'error', error: 'El módulo no responde. Revisá la conexión.' }))
    } finally { clearTimeout(t) }
  }, [openModule])

  const alModulo = useCallback((tipo, datos) => {
    const m = modRef.current
    if (!m?.src || !frameRef.current?.contentWindow) return
    try { frameRef.current.contentWindow.postMessage({ type: `alas-launcher:${tipo}`, ...datos }, new URL(m.src).origin) } catch { /* navegando */ }
  }, [])
  const avisarEstado = useCallback(() => {
    const p = getPrefs()
    alModulo('active', { active: modRef.current?.key === pantalla })
    // El sonido va como lo tiene el usuario: el ajuste es de todo el equipo, no de esta vista.
    alModulo('prefs', { sound: p.sound, night: p.night })
  }, [alModulo, pantalla])
  useEffect(() => { avisarEstado() }, [avisarEstado, night])

  // Mensajes del módulo del teléfono. Mismas reglas que las pestañas del launcher:
  // solo de este iframe y desde el dominio que se abrió; la respuesta va solo ahí.
  useEffect(() => {
    let renovando = false
    const onMessage = async (e) => {
      const m = modRef.current
      if (!m?.src || !e.data || e.source !== frameRef.current?.contentWindow || e.origin !== new URL(m.src).origin) return
      const { type } = e.data
      if (type === 'alas-module:loader' && ['shown', 'hidden', 'error'].includes(e.data.state)) {
        // La precarga queda arriba hasta que el módulo avisa que terminó de armarse.
        const carga = e.data.state === 'shown'
        const mensaje = carga && typeof e.data.message === 'string' ? e.data.message.trim().slice(0, 120) || null : null
        setMod((x) => (x?.src === m.src ? { ...x, carga, mensaje } : x))
        if (carga) alModulo('loader', { title: m.name })
      }
      else if (type === 'alas-module:view' && (MODULE_VIEWS[m.key] || []).includes(e.data.view) && e.data.view !== m.vista) cargarModulo(m, e.data.view)
      else if (type === 'alas-module:need-token' && !renovando && [].concat(e.data.module).includes(m.key)) {
        renovando = true
        try {
          const r = await openModule(m.key, m.vista)
          if (r?.ok && new URL(r.url).origin === e.origin && modRef.current?.src === m.src) alModulo('token', { module: m.key, token: r.token })
        } finally { renovando = false }
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [alModulo, cargarModulo, openModule])

  // ── Recorrido ─────────────────────────────────────────────────────────
  const ir = useCallback((id) => {
    setAjustes(false)
    if (id === 'inicio' || id === 'ingreso') { setPantalla(id); return }
    if (modRef.current?.key === id && modRef.current.estado !== 'error') { setPantalla(id); return }
    const m = ordenados.find((x) => x.key === id)
    if (m) cargarModulo(m)
  }, [cargarModulo, ordenados])
  // La X de la pestaña: cierra el módulo y, si estaba a la vista, vuelve al Inicio.
  const cerrarModulo = useCallback(() => {
    pedido.current += 1
    setMod(null)
    setPantalla('inicio')
  }, [])
  const recargar = () => {
    setAjustes(false)
    if (mod && pantalla === mod.key) cargarModulo(mod, mod.vista)
    else setVuelta((v) => v + 1)
  }

  const cerrarRef = useRef(null)
  useEffect(() => { cerrarRef.current?.focus() }, [])
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      if (ajustes) setAjustes(false)
      else cerrarVistaMovil()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ajustes])

  // El teléfono entra entero en cualquier pantalla: se achica, pero adentro mide lo mismo.
  const escenaRef = useRef(null)
  const [escala, setEscala] = useState(1)
  const W = tam.w + BORDE * 2, H = tam.h + BORDE * 2
  useLayoutEffect(() => {
    const el = escenaRef.current
    if (!el) return undefined
    const medir = () => setEscala(Math.min(1, (el.clientHeight - 32) / H, (el.clientWidth - 36) / W))
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [H, W])

  const nombrePantalla = pantalla === 'inicio' ? 'Inicio' : pantalla === 'ingreso' ? 'Ingreso' : mod?.name
  const enModulo = !!mod && pantalla === mod.key

  return (
    <motion.div
      className="vm" role="dialog" aria-modal="true" aria-labelledby="vm-titulo"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.22 }}
    >
      <aside className="vm-lado">
        <header className="vm-cab">
          <span className="vm-logo" aria-hidden><Smartphone /></span>
          <div>
            <h2 id="vm-titulo">Vista móvil</h2>
            <p>Así se ve en el celular.</p>
          </div>
        </header>
        <nav className="vm-lista" aria-label="Pantallas">
          <h3>Launcher</h3>
          <Item icon={Home} on={pantalla === 'inicio'} onClick={() => ir('inicio')}>Inicio</Item>
          <Item icon={LogIn} on={pantalla === 'ingreso'} onClick={() => ir('ingreso')}>Ingreso</Item>
          <h3>Módulos</h3>
          {loading && !ordenados.length && <p className="vm-vacio">Cargando módulos…</p>}
          {!loading && !ordenados.length && <p className="vm-vacio">No se pudieron traer los módulos.</p>}
          {ordenados.map((m) => (
            <Item key={m.key} icon={getModuleIcon(m.key)} on={pantalla === m.key} estado={estadoDe(m)} onClick={() => ir(m.key)}>{m.name}</Item>
          ))}
        </nav>
        <p className="vm-nota"><AlertCircle aria-hidden /> Los módulos son los de verdad: lo que cargues o borres acá se guarda.</p>
      </aside>

      <section className="vm-centro">
        <div className="vm-barra">
          <div className="vm-seg" role="radiogroup" aria-label="Tamaño del celular">
            {TAMANOS.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={t === tam} onClick={() => setTam(t)}>
                {t.nombre} <small>{t.w}</small>
              </button>
            ))}
          </div>
          <span className="vm-esp" />
          <button type="button" className="vm-btn" onClick={() => setPref('night', !night)} data-tip="Cambia el Modo noche de este equipo" data-tip-placement="bottom">
            {night ? <Sun aria-hidden /> : <Moon aria-hidden />}<span>{night ? 'Ver de día' : 'Ver de noche'}</span>
          </button>
          <button type="button" className="vm-btn" onClick={recargar}><RotateCw aria-hidden /><span>Recargar</span></button>
          <button ref={cerrarRef} type="button" className="vm-btn vm-btn--x" onClick={cerrarVistaMovil} aria-label="Cerrar la vista móvil"><X aria-hidden /></button>
        </div>

        <div className="vm-escena" ref={escenaRef}>
          <div className="vm-caja" style={{ width: W * escala, height: H * escala }}>
            <motion.div
              className="vm-tel" style={{ width: W, height: H, padding: BORDE, scale: escala, transformOrigin: '0 0' }}
              initial={reduce ? false : { opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}
            >
              <div className={`vm-pantalla${night && pantalla !== 'ingreso' ? ' is-noche' : ''}`}>
                <BarraEstado />
                <div className="vm-vista">
                  <Pantalla key={`${pantalla === 'ingreso' ? 'ingreso' : 'launcher'}-${vuelta}`} noche={night && pantalla !== 'ingreso'} titulo={nombrePantalla}>
                    {pantalla === 'ingreso' ? <Ingreso /> : (
                      <LauncherMovil
                        profile={profile} modules={ordenados} mod={mod} enModulo={enModulo}
                        onInicio={() => ir('inicio')} onModulo={ir} onCerrar={cerrarModulo} onAviso={setAviso}
                        ajustes={ajustes} setAjustes={setAjustes}
                      />
                    )}
                  </Pantalla>
                  {mod && (
                    <div className="vm-modulo" style={{ top: PESTANAS }} hidden={!enModulo}>
                      {mod.src && (
                        <iframe
                          key={mod.vuelta} ref={frameRef} title={mod.name} src={mod.src}
                          onLoad={() => { avisarEstado(); setMod((x) => (x && x.estado !== 'error' ? { ...x, estado: 'listo' } : x)) }}
                          referrerPolicy="no-referrer" allow="clipboard-read; clipboard-write"
                        />
                      )}
                      <AnimatePresence initial={false}>
                        {(mod.estado !== 'listo' || mod.carga) && (
                          <ModuleLoader
                            key="precarga" movil visible={enModulo} reduceMotion={reduce} onRetry={recargar}
                            tab={{
                              title: mod.name, error: mod.error, moduleLoader: mod.carga, moduleMessage: mod.mensaje,
                              status: mod.estado === 'error' ? 'error' : mod.estado === 'listo' ? 'ready' : mod.src ? 'loading' : 'preparing',
                            }}
                          />
                        )}
                      </AnimatePresence>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        </div>
        <p className="vm-pie" aria-live="polite">
          {aviso || <><b>{nombrePantalla}</b> · {tam.w} × {tam.h}{escala < 0.995 ? ` · se muestra al ${Math.round(escala * 100)}%` : ''}</>}
        </p>
      </section>
    </motion.div>
  )
}

function Item({ icon: Icon, on, estado, onClick, children }) {
  return (
    <button type="button" className="vm-item" aria-current={on ? 'true' : undefined} disabled={!!estado} onClick={onClick}>
      <Icon aria-hidden /><span>{children}</span>{estado && <em><Lock aria-hidden />{estado}</em>}
    </button>
  )
}

function BarraEstado() {
  const [hora, setHora] = useState(() => new Date())
  useEffect(() => { const id = setInterval(() => setHora(new Date()), 15000); return () => clearInterval(id) }, [])
  return (
    <div className="vm-estado" style={{ height: BARRA }} aria-hidden="true">
      <span>{hora.getHours()}:{String(hora.getMinutes()).padStart(2, '0')}</span><i className="vm-camara" /><i className="vm-bat" />
    </div>
  )
}

/** Un documento del tamaño del celular, con los estilos del launcher, donde se dibujan sus componentes. */
function Pantalla({ noche, titulo, children }) {
  const ref = useRef(null)
  const [raiz, setRaiz] = useState(null)
  const preparar = () => {
    const doc = ref.current?.contentDocument
    const r = doc?.getElementById('root')
    if (!r || doc.head.childElementCount) return
    const espera = []
    document.querySelectorAll('style, link[rel="stylesheet"]').forEach((n) => {
      const c = doc.importNode(n, true)
      if (c.tagName === 'LINK') {
        c.removeAttribute('onload')
        c.media = 'all'
        // Las tipografías no frenan; los estilos del launcher sí, para no ver la pantalla desarmada.
        if (new URL(c.href, location.href).origin === location.origin) espera.push(new Promise((ok) => { c.onload = ok; c.onerror = ok }))
      }
      doc.head.appendChild(c)
    })
    if (document.documentElement.classList.contains('ac')) doc.documentElement.classList.add('ac')  // mismo cursor ALAS
    Promise.all(espera).then(() => { if (r.isConnected) setRaiz(r) })
  }
  useLayoutEffect(() => {
    const html = raiz?.ownerDocument.documentElement
    if (!html) return
    if (noche) html.dataset.theme = 'night'
    else delete html.dataset.theme
  }, [raiz, noche])
  return (
    <>
      <iframe ref={ref} title={titulo} onLoad={preparar} srcDoc={'<!doctype html><html lang="es"><head></head><body><div id="root"></div></body></html>'} />
      {raiz && createPortal(children, raiz)}
    </>
  )
}

/** El launcher como lo arma Launcher.jsx en el celular: fondo, pestañas y MobileHub. */
function LauncherMovil({ profile, modules, mod, enModulo, onInicio, onModulo, onCerrar, onAviso, ajustes, setAjustes }) {
  const navRef = useRef(null)
  const [marca, setMarca] = useState(null)
  useLayoutEffect(() => {
    const el = navRef.current?.querySelector('[data-activa="true"]')
    if (el) setMarca({ width: el.offsetWidth, transform: `translateX(${el.getBoundingClientRect().left}px)` })
  }, [enModulo, mod?.key])

  // Adentro del teléfono, lo que saldría de la sesión del administrador solo avisa.
  const auth = useAuth()
  const authPrevia = useMemo(
    () => ({ ...auth, openPasswordDialog: () => onAviso('La clave se cambia desde tus Ajustes, fuera de esta vista.') }),
    [auth, onAviso],
  )
  const Icono = mod ? getModuleIcon(mod.key) : null
  return (
    <AuthContext.Provider value={authPrevia}>
      <div className="launcher-background" aria-hidden>
        <div className="launcher-vignette" />
        <div className="alas-aurora alas-aurora-1" />
        <div className="alas-aurora alas-aurora-2" />
        <WaveTop />
      </div>
      <div className="launcher-workspace" style={{ position: 'relative', zIndex: 1 }}>
        <nav ref={navRef} className="launcher-workspace-tabs" aria-label="Pestañas de ALAS">
          <span className="launcher-workspace-tab-indicator" aria-hidden="true" style={marca || undefined} />
          <button type="button" data-activa={!enModulo} className={`launcher-workspace-tab launcher-home-tab${enModulo ? '' : ' is-active'}`} onClick={onInicio}>
            <Home aria-hidden="true" /><span>Inicio</span>
          </button>
          {mod && (
            <div className="launcher-workspace-tab-list">
              <div className={`launcher-workspace-tab-item${enModulo ? ' is-active' : ''}`} data-activa={enModulo}>
                <button type="button" className={`launcher-workspace-tab${enModulo ? ' is-active' : ''}`} onClick={() => onModulo(mod.key)}>
                  <Icono aria-hidden="true" /><span>{mod.name}</span>
                </button>
                <button type="button" className="launcher-workspace-tab-close" aria-label={`Cerrar ${mod.name}`} onClick={onCerrar}><X aria-hidden="true" /></button>
              </div>
            </div>
          )}
          <button type="button" className="launcher-workspace-new" aria-label="Elegir otro módulo" onClick={onInicio}><Plus aria-hidden="true" /></button>
        </nav>
        <div className="launcher-workspace-panel">
          <div className="launcher-home-panel">
            <div className="launcher-workspace-home-content">
              <MobileHub
                profile={profile} modules={modules} saludo={saludoDeLaHora()} roleLabel={ROLE_LABEL[profile?.role] || profile?.role}
                onOpen={onModulo} onSettings={() => setAjustes(true)}
                onSignOut={() => onAviso('En la vista previa no se cierra tu sesión.')}
              />
            </div>
          </div>
        </div>
      </div>
      {ajustes && (
        <AjustesDialogo
          onClose={() => setAjustes(false)}
          actions={{ vistaPrevia: true, onAdmin: (e) => { e.preventDefault(); onAviso('El Panel administrativo se usa desde la PC.') } }}
        />
      )}
    </AuthContext.Provider>
  )
}

/** Pantalla de ingreso, sin sesión: se puede recorrer, pero no entra ni olvida cuentas. */
const AUTH_INGRESO = {
  session: null,
  profile: null,
  startEntry: () => {},
  signIn: async () => ({ error: { status: 0, message: 'Vista previa: acá no se inicia sesión.' } }),
}
function Ingreso() {
  const frenar = (e) => { if (e.target.closest?.('.acct-remove')) { e.preventDefault(); e.stopPropagation() } }
  return (
    <AuthContext.Provider value={AUTH_INGRESO}>
      <div onClickCapture={frenar} style={{ height: '100%' }}><Login vistaPrevia /></div>
    </AuthContext.Provider>
  )
}
