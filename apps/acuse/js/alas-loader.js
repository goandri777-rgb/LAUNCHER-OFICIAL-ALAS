/**
 * alas-loader.js — loader redondo canónico de ALAS para los módulos (vanilla, sin dependencias).
 *
 * Es el mismo loader que el launcher muestra en la pestaña mientras abre el
 * módulo (ModuleLoader en apps/launcher/src/pages/Launcher.jsx): mismo hub con
 * el logo, misma pista y estela, mismos textos y tiempos; es el loader de inicio
 * del launcher a escala. Necesita alas-loader.css.
 *
 * Relevo launcher → módulo sin salto:
 *  - La estela gira con el reloj de pared (Date.now()), igual que en el launcher:
 *    los dos loaders están en la misma fase y se pueden fundir sin que se note.
 *  - Embebido en el launcher (padre de otro origen), la primera aparición no
 *    anima la entrada: el launcher ya la mostró y este queda debajo, quieto.
 *  - Avisa al launcher ('alas-module:loader', shown | hidden | error, con el
 *    texto actual) para que la pestaña del launcher siga a la vista, con su
 *    fondo, mientras el módulo carga, y se vaya junto con este. Con error la
 *    pestaña se aparta y queda a la vista el aviso del módulo. Al salir de la
 *    página avisa hidden, para que la pestaña no quede tapando. Toma el nombre
 *    del módulo que el launcher le responde ('alas-launcher:loader').
 *
 * Uso (lo antes posible, primera línea del <body>):
 *   <link rel="stylesheet" href="alas-loader.css">            (en el <head>)
 *   <script src="alas-loader.js" data-auto data-title="Nombre del módulo"></script>
 *
 *   ALASLoader.show('Verificando sesión…')   muestra (o cambia el texto si ya está)
 *   ALASLoader.hide()                        salida en dos tiempos; devuelve una Promise
 *   ALASLoader.error('No se pudo…', { title, action: 'Reintentar', onAction, actionId })
 *   ALASLoader.setTitle('Otro nombre')
 *   ALASLoader.isVisible()
 *
 * Fuente única: apps/launcher/public/alas-loader.js. Cada módulo lleva su copia.
 */
;(function (global) {
  'use strict'

  if (!global || !global.document || global.ALASLoader) return

  var doc = global.document
  var script = doc.currentScript
  var data = (script && script.dataset) || {}

  var DEFAULT_MESSAGE = 'Cargando módulo…'
  var EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)'
  var EASE_IN_OUT = 'cubic-bezier(0.37, 0, 0.63, 1)'

  // Logo de ALAS (logo-icon-256.png del launcher) embebido: se dibuja en el
  // mismo cuadro que el loader, sin esperar otra descarga.
  var LOGO = 'data:image/png;base64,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'

  var ARC = '<span class="alas-loader-arc"><span class="alas-loader-comet"></span><span class="alas-loader-head"></span></span>'
  var ALERT = '<svg class="alas-loader-alert" viewBox="0 0 24 24" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>'
  var RETRY = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>'

  var el = null
  var stage, ring, hub, titleEl, msgEl, btnEl
  var state = 'hidden' // shown | leaving | hidden
  var firstShow = true
  var isError = false
  var moduleTitle = cleanTitle(data.title || doc.documentElement.getAttribute('data-alas-title') || doc.title)
  var exitAnims = []
  var exitWaiters = []
  var exitTimer = 0
  var msgOut = null
  var msgNext = null

  function reduced () {
    try { return global.matchMedia('(prefers-reduced-motion: reduce)').matches } catch (e) { return false }
  }

  function canAnimate (node) { return !!(node && typeof node.animate === 'function') && !reduced() }

  function cleanTitle (text) {
    var t = String(text || '').split(/\s+[—|·–-]\s+/)[0].trim()
    return t.slice(0, 80)
  }

  // Padre de otro origen = el launcher (los módulos se publican en otro dominio).
  function insideLauncher () {
    if (global.parent === global) return false
    try { return !global.parent.document } catch (e) { return true }
  }

  function notifyParent (value, message) {
    if (global.parent === global) return
    var text = message != null ? String(message) : (msgEl ? (msgNext || msgEl.textContent || '') : '')
    try { global.parent.postMessage({ type: 'alas-module:loader', state: value, message: text.slice(0, 120) }, '*') } catch (e) { /* sin padre */ }
  }

  function build () {
    if (el) return
    el = doc.createElement('div')
    el.className = 'alas-loader'
    el.id = 'alas-loader'
    el.setAttribute('role', 'status')
    el.setAttribute('aria-live', 'polite')
    el.hidden = true
    el.innerHTML =
      '<div class="alas-loader-stage">' +
        '<div class="alas-loader-ring" aria-hidden="true">' +
          '<span class="alas-loader-halo"></span>' +
          '<svg viewBox="0 0 184 184"><circle class="alas-loader-track" cx="92" cy="92" r="77" pathLength="100" transform="rotate(-90 92 92)"/></svg>' +
          '<div class="alas-loader-hub"></div>' +
        '</div>' +
        '<strong class="alas-loader-title"></strong>' +
        '<span class="alas-loader-msg"></span>' +
      '</div>'
    stage = el.firstChild
    ring = stage.firstChild
    hub = ring.querySelector('.alas-loader-hub')
    titleEl = stage.childNodes[1]
    msgEl = stage.childNodes[2]
    setHub(false)
    titleEl.textContent = moduleTitle
  }

  // Antes del <body> (script en el <head>) cuelga del <html>: igual se ve, es fixed.
  function mount () {
    if (!el.parentNode) (doc.body || doc.documentElement).appendChild(el)
  }

  function setHub (error) {
    if (error) {
      hub.innerHTML = ALERT
      var arc = ring.querySelector('.alas-loader-arc')
      if (arc) ring.removeChild(arc)
    } else {
      hub.innerHTML = '<img alt="" draggable="false"><span class="alas-loader-shine"><i></i></span>'
      hub.firstChild.src = LOGO
      if (!ring.querySelector('.alas-loader-arc')) hub.insertAdjacentHTML('beforebegin', ARC)
    }
  }

  // Fase de la estela y del destello atada al reloj de pared: igual en el
  // launcher y en el módulo. Las entradas (una sola vez) no se tocan, salvo con
  // finishIntro (la pestaña volvió a verse): ahí se dan por terminadas.
  function syncRing (finishIntro) {
    if (!ring || typeof ring.getAnimations !== 'function') return
    var perf = global.performance
    // Se fija el inicio en la línea de tiempo del documento (misma base que
    // performance.now()): la fase queda atada al reloj de pared aunque el hilo
    // esté ocupado cargando el módulo o la animación todavía no haya arrancado.
    var tl = doc.timeline && doc.timeline.currentTime != null ? Number(doc.timeline.currentTime) : perf && perf.now()
    var offset = perf ? Date.now() - perf.now() : 0
    ring.getAnimations({ subtree: true }).forEach(function (anim) {
      var effect = anim.effect
      if (!effect || typeof effect.getTiming !== 'function') return
      var timing = effect.getComputedTiming ? effect.getComputedTiming() : effect.getTiming()
      if (timing.iterations !== Infinity) {
        if (finishIntro === true) { try { anim.finish() } catch (e) { /* ya terminó */ } }
        return
      }
      var duration = Number(timing.duration)
      if (!(duration > 0) || !isFinite(duration)) return
      var period = duration * (/alternate/.test(effect.getTiming().direction || '') ? 2 : 1)
      try {
        if (perf && tl != null) anim.startTime = tl - ((tl + offset) % period)
        else anim.currentTime = Date.now() % period
      } catch (e) { /* navegador viejo: queda sin sincronizar */ }
    })
  }

  function setMessage (text, animate) {
    var next = text == null || text === '' ? DEFAULT_MESSAGE : String(text)
    // El launcher muestra el mismo texto en su pestaña mientras tapa al módulo.
    if (state === 'shown' && !isError) notifyParent('shown', next)
    if (!animate || !canAnimate(msgEl)) {
      if (msgOut) { msgOut.cancel(); msgOut = null }
      msgNext = null
      msgEl.textContent = next
      return
    }
    if (msgOut) { msgNext = next; return }
    if (msgEl.textContent === next) return
    msgNext = next
    // Igual que el launcher: el texto viejo sube y se va, el nuevo entra desde abajo.
    msgOut = msgEl.animate(
      [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-4px)' }],
      { duration: 220, easing: EASE_IN_OUT, fill: 'forwards' }
    )
    msgOut.onfinish = function () {
      msgEl.textContent = msgNext
      msgNext = null
      msgEl.animate(
        [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 220, easing: EASE_IN_OUT }
      )
      if (msgOut) msgOut.cancel()
      msgOut = null
    }
  }

  function setTitle (text) {
    var t = String(text == null ? '' : text).trim().slice(0, 80)
    if (!t) return api
    moduleTitle = t
    build()
    if (!isError || !titleEl.getAttribute('data-error-title')) titleEl.textContent = t
    return api
  }

  function clearExit () {
    clearTimeout(exitTimer)
    exitAnims.forEach(function (a) { try { a.cancel() } catch (e) { /* ya terminó */ } })
    exitAnims = []
  }

  function finishWaiters () {
    var waiters = exitWaiters
    exitWaiters = []
    waiters.forEach(function (resolve) { resolve() })
  }

  function finishExit () {
    if (state !== 'leaving') return
    state = 'hidden'
    clearExit()
    el.hidden = true
    el.style.pointerEvents = ''
    finishWaiters()
  }

  // quiet: no avisar "shown" al launcher (error() avisa "error" enseguida).
  function appear (quiet) {
    if (state === 'shown') return false
    var wasLeaving = state === 'leaving'
    clearExit()
    if (wasLeaving) finishWaiters()
    el.hidden = false
    el.style.pointerEvents = ''
    mount()
    state = 'shown'
    // Dentro del launcher, la primera vez queda quieto debajo del loader de la pestaña.
    var intro = !(firstShow && insideLauncher())
    firstShow = false
    // Entrada del anillo (pista que se dibuja, estela que se enciende) por CSS.
    if (intro && !reduced()) el.classList.add('is-intro')
    else el.classList.remove('is-intro')
    if (intro && canAnimate(stage)) {
      stage.animate(
        [{ opacity: 0, transform: 'translateY(10px) scale(0.92)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }],
        { duration: 600, easing: EASE_OUT }
      )
    }
    syncRing()
    if (!quiet) notifyParent('shown')
    return true
  }

  function show (message, opts) {
    if (message && typeof message === 'object') { opts = message; message = opts.message }
    opts = opts || {}
    build()
    if (opts.title != null) setTitle(opts.title)
    var wasError = isError
    if (isError) {
      isError = false
      el.classList.remove('is-error')
      setHub(false)
      titleEl.removeAttribute('data-error-title')
      titleEl.textContent = moduleTitle
      if (btnEl) { btnEl.remove(); btnEl = null }
    }
    var visible = state === 'shown'
    setMessage(message, visible)
    if (!appear() && wasError) syncRing()
    return api
  }

  function error (message, opts) {
    opts = opts || {}
    build()
    var visible = state === 'shown'
    isError = true
    el.classList.add('is-error')
    setHub(true)
    if (opts.title) {
      titleEl.setAttribute('data-error-title', '1')
      titleEl.textContent = String(opts.title).slice(0, 120)
    } else {
      titleEl.removeAttribute('data-error-title')
      titleEl.textContent = moduleTitle
    }
    setMessage(message || 'No se pudo abrir el módulo', visible)
    if (visible) notifyParent('error')
    if (btnEl) { btnEl.remove(); btnEl = null }
    if (opts.action) {
      btnEl = doc.createElement('button')
      btnEl.type = 'button'
      btnEl.className = 'alas-loader-btn'
      if (opts.actionId) btnEl.id = opts.actionId
      var retry = opts.icon === 'retry' || (opts.icon == null && /reintent/i.test(opts.action))
      btnEl.innerHTML = retry ? RETRY : ''
      btnEl.appendChild(doc.createTextNode(String(opts.action)))
      // onclick (no addEventListener): quien tenga el botón por id puede reemplazar la acción.
      btnEl.onclick = function (event) {
        if (typeof opts.onAction === 'function') opts.onAction(event)
        else if (opts.href) global.location.href = opts.href
      }
      stage.appendChild(btnEl)
      if (visible && canAnimate(btnEl)) {
        btnEl.animate(
          [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }],
          { duration: 300, easing: EASE_OUT }
        )
      }
    }
    if (!appear(true)) return api
    notifyParent('error')
    return api
  }

  function hide () {
    if (!el || state === 'hidden') return Promise.resolve()
    var done = new Promise(function (resolve) { exitWaiters.push(resolve) })
    if (state === 'leaving') return done
    state = 'leaving'
    notifyParent('hidden')
    el.style.pointerEvents = 'none'
    if (!canAnimate(el)) { finishExit(); return done }
    // Dos tiempos, como la pestaña del launcher: se aleja el centro y después
    // se disuelve el fondo sobre el módulo, que ya está dibujado debajo.
    exitAnims = [
      stage.animate(
        [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.97)' }],
        { duration: 400, easing: EASE_IN_OUT, fill: 'forwards' }
      ),
      el.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        { duration: 550, delay: 120, easing: EASE_IN_OUT, fill: 'forwards' }
      )
    ]
    exitAnims[1].onfinish = finishExit
    // Respaldo: con la pestaña en segundo plano el evento puede demorar.
    exitTimer = setTimeout(finishExit, 900)
    return done
  }

  // El launcher responde con el nombre del módulo tal como lo muestra en la
  // pestaña, y avisa cuando la pestaña vuelve a verse (display:none reinicia
  // las animaciones: se vuelve a poner el arco en fase).
  global.addEventListener('message', function (event) {
    var msg = event.data
    if (event.source !== global.parent || !msg) return
    if (msg.type === 'alas-launcher:loader' && typeof msg.title === 'string') setTitle(msg.title)
    else if (msg.type === 'alas-launcher:tab-activated' && state === 'shown') syncRing(true)
  })

  // Si el módulo navega a otra página con el loader a la vista, la pestaña del
  // launcher no tiene que quedar esperando un aviso que no va a llegar.
  global.addEventListener('pagehide', function () {
    if (state === 'shown') notifyParent('hidden')
  })

  var api = {
    show: show,
    hide: hide,
    error: error,
    setTitle: setTitle,
    isVisible: function () { return state === 'shown' },
    syncRing: syncRing
  }
  global.ALASLoader = api

  if (script && script.hasAttribute('data-auto')) show(data.message)
}(typeof window !== 'undefined' ? window : this))
