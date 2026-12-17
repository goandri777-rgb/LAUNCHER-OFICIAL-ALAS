/**
 * ALASMotionBridge — alas-transition.js  v1.5
 * Transición estándar del ecosistema ALAS.
 * Estilo "Empuje desde la derecha" — como PowerPoint / iOS navigation.
 *
 * Entrada:  contenido llega DESDE LA DERECHA → se asienta al centro
 * Salida:   contenido vuelve HACIA LA DERECHA → (regresa de donde vino)
 *
 * v1.5 · 60 fps: anima solo opacity + transform con Web Animations (WAAPI),
 *        que corre en el compositor aunque el hilo principal esté ocupado
 *        cargando datos. Se quitó el blur de pantalla completa (costaba una
 *        pasada de GPU por cuadro sobre 1920×1040). Si el navegador no tiene
 *        WAAPI, cae a transiciones CSS con el mismo movimiento.
 *
 * Uso:
 *   ALASTransition.init({ root: '.mi-contenedor' })
 *   ALASTransition.enterProject()
 *   ALASTransition.exitToLauncher(url)
 *
 * Compatible: HTML puro, Vanilla JS, Vite, React.
 * No toca: SSO, Supabase, sesiones, lógica de negocio.
 */
;(function (global) {
  'use strict'

  var _rootSel  = null
  var _anim     = null
  var _setupDue = false   // init() pidió ocultar el root en DOMContentLoaded y todavía no corrió
  var _enterDue = false   // enterProject() llegó antes que ese setup

  // ── Valores del movimiento (estándar ecosistema) ───────────────────────────
  var X_OUT  = 80        // px — distancia horizontal
  var SC_OUT = 0.96      // escala sutil
  var OFF    = 'translateX(' + X_OUT + 'px) scale(' + SC_OUT + ')'
  var ON     = 'translateX(0px) scale(1)'

  // Entrada: derecha → centro (rápida al inicio, desaceleración larga)
  var DUR_IN = 680                                // ms
  var ESE_IN = 'cubic-bezier(0.16, 1, 0.3, 1)'    // ≈ expo.out

  // Salida: centro → derecha (limpia y decidida)
  var DUR_OUT = 420                               // ms
  var ESE_OUT = 'cubic-bezier(0.3, 0, 0.8, 0.15)' // ≈ power3.in

  // ── Helpers ────────────────────────────────────────────────────────────────
  function reduced () {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch (_) { return false }
  }
  function getEl () {
    if (!_rootSel) return null
    if (typeof _rootSel === 'string') return document.querySelector(_rootSel)
    return _rootSel
  }

  // Estado inicial estático (fuera de pantalla), por estilos inline.
  function setOffscreenRight (el) {
    el.style.opacity    = '0'
    el.style.transform  = OFF
    el.style.willChange = 'opacity, transform'
  }

  // Deja opacity:1 en línea (igual que v1.4): algunos módulos tienen en su CSS
  // opacity:0 como respaldo anti-flash del root (p. ej. CajaVenta .layout).
  function settleVisible (el) {
    el.style.transition = ''
    el.style.willChange = ''
    el.style.transform  = ''
    el.style.filter     = ''
    el.style.opacity    = '1'
  }

  function stopCurrent () {
    if (_anim) { try { _anim.cancel() } catch (_) {} _anim = null }
  }

  // Anima opacity/transform. Con WAAPI corre en el compositor; si no, CSS.
  function play (el, from, to, dur, ease, done) {
    stopCurrent()
    if (typeof el.animate === 'function') {
      var a = el.animate([from, to], { duration: dur, easing: ease, fill: 'forwards' })
      _anim = a
      a.onfinish = function () { if (_anim === a) _anim = null; if (done) done(a) }
      return
    }
    el.style.opacity   = String(from.opacity)
    el.style.transform = from.transform
    void el.offsetHeight
    el.style.transition = 'opacity ' + dur + 'ms ' + ease + ', transform ' + dur + 'ms ' + ease
    el.style.opacity   = String(to.opacity)
    el.style.transform = to.transform
    setTimeout(function () { if (done) done(null) }, dur + 40)
  }

  // ── API pública ────────────────────────────────────────────────────────────
  var ALASTransition = {

    init: function (opts) {
      opts     = opts || {}
      _rootSel = opts.root || null

      function setup () {
        _setupDue = false
        var el = getEl()
        if (el && !reduced()) setOffscreenRight(el)
        // Si la entrada ya se pidió (orden init → enterProject → DOMContentLoaded), correrla ahora.
        if (_enterDue) { _enterDue = false; ALASTransition.enterProject() }
      }

      if (document.readyState === 'loading') {
        _setupDue = true
        document.addEventListener('DOMContentLoaded', setup, { once: true })
      } else {
        setup()
      }
      return this
    },

    enterProject: function () {
      // Todavía no se ocultó el root: la entrada corre apenas init() lo haga.
      if (_setupDue) { _enterDue = true; return this }
      var el = getEl()
      if (!el) return this
      if (reduced()) { stopCurrent(); settleVisible(el); return this }
      // Ya entró (o está entrando): igual que antes con GSAP, llamarlo de nuevo no hace nada.
      if (_anim ? _anim.alasEnter : el.style.opacity !== '0') return this

      play(el, { opacity: 0, transform: OFF }, { opacity: 1, transform: ON }, DUR_IN, ESE_IN, function (a) {
        // Primero se fija el estado final en línea y después se suelta la animación:
        // queda opacity 1 / sin transform → sin parpadeo.
        settleVisible(el)
        if (a) a.cancel()
      })
      if (_anim) _anim.alasEnter = true
      return this
    },

    exitToLauncher: function (url) {
      if (!url) {
        if (typeof console !== 'undefined') console.warn('[ALASTransition] exitToLauncher: se requiere una URL')
        return this
      }

      var el = getEl()
      if (!el || reduced()) { window.location.href = url; return this }

      var navigated = false
      function go () { if (navigated) return; navigated = true; window.location.href = url }

      el.style.willChange = 'opacity, transform'
      play(el, { opacity: 1, transform: ON }, { opacity: 0, transform: OFF }, DUR_OUT, ESE_OUT, go)
      // Respaldo: si la pestaña está en background y la animación no termina.
      setTimeout(go, DUR_OUT + 120)
      return this
    }

  }

  global.ALASTransition = ALASTransition
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ALASTransition
  }

}(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this))
