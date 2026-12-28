/**
 * alas-vista.js — ALAS Motion Kit v3 (vanilla, sin dependencias).
 *
 * Un solo movimiento para todo el sistema. Cuatro niveles:
 *   1. Entre módulos ......... lo hace el launcher (pestañas + alas-loader).
 *   2. Entre apartados ....... ALASVista.entrar(vista, { dir })
 *                              El apartado nuevo entra desde el lado del botón
 *                              tocado y sus bloques aparecen en cascada.
 *   3. Entre filtros ......... ALASVista.cambiar(contenedor, () => pintar(), { dir })
 *                              Lo viejo se aparta hacia un lado, lo nuevo entra
 *                              del otro.
 *   4. Precargas ............. ALASVista.esqueleto({ tipo, filas })  → HTML
 *                              ALASVista.ocupado(boton, true|false)
 *
 * dir: 1 = adelante (entra desde la derecha), -1 = atrás, 0 = sin lado (sube).
 * ALASVista.dir(orden, desde, hacia) lo calcula con la posición en una lista.
 *
 * Reglas: solo anima opacity + transform con Web Animations (corre en el
 * compositor aunque el hilo principal esté ocupado pintando la tabla); nada de
 * blur ni sombras animadas (PCs con placas viejas). Respeta "reducir
 * movimiento". Si el navegador no tiene WAAPI, no anima: nunca rompe.
 *
 * Fuente única: shared/alas-vista.js. El empaquetado del launcher
 * (apps/launcher/scripts/bundle-modules.mjs) lo copia a cada módulo.
 * Los mismos números están en apps/inventario/src/lib/alasVista.ts (React).
 */
;(function (global) {
  'use strict'
  if (!global || !global.document || global.ALASVista) return
  var doc = global.document

  // ── Tokens (iguales a shared/alas-motion.css y a alasVista.ts) ────────────
  var T = {
    ENTRADA: 420,                              // ms · apartado / contenido nuevo
    SALIDA: 170,                               // ms · lo viejo se aparta
    ESCALON: 40,                               // ms · entre bloques en cascada
    MAX_ESCALON: 8,                            // bloques que escalonan (el resto entra junto)
    LADO_APARTADO: 32,                         // px · desplazamiento entre apartados
    LADO_FILTRO: 44,                           // px · desplazamiento entre filtros
    SUBE: 10,                                  // px · cuando no hay lado
    EASE: 'cubic-bezier(0.16, 1, 0.3, 1)',     // expo.out · entradas
    EASE_IN: 'cubic-bezier(0.4, 0, 1, 1)',     // salidas
  }

  function quieto () {
    try { return global.matchMedia('(prefers-reduced-motion: reduce)').matches } catch (e) { return false }
  }
  function puede (el) { return !!(el && typeof el.animate === 'function') && !quieto() }

  var vivas = typeof WeakMap === 'function' ? new WeakMap() : null
  function cortar (el) {
    var a = vivas && vivas.get(el)
    if (a) { a.forEach(function (x) { try { x.cancel() } catch (e) { /* ya terminó */ } }); vivas.delete(el) }
  }
  function guardar (el, lista) { if (vivas) vivas.set(el, lista) }

  /** Bloques a escalonar: hijos directos; si hay un único envoltorio, baja un nivel. */
  function bloques (el) {
    var host = el
    for (var i = 0; i < 2 && host.children.length === 1; i++) host = host.children[0]
    var out = []
    for (var j = 0; j < host.children.length; j++) {
      var c = host.children[j]
      if (c.tagName === 'SCRIPT' || c.tagName === 'STYLE' || c.tagName === 'TEMPLATE' || c.hidden) continue
      out.push(c)
    }
    return out.length ? out : [el]
  }

  function desde (dir, lado) {
    return dir ? 'translate3d(' + (dir * lado) + 'px,0,0)' : 'translate3d(0,' + T.SUBE + 'px,0)'
  }

  /** Nivel 2 — el apartado `el` ya está pintado: entra con dirección y en cascada. */
  function entrar (el, opts) {
    if (!puede(el)) return
    opts = opts || {}
    var dir = opts.dir || 0
    var lado = opts.lado || T.LADO_APARTADO
    cortar(el)
    var lista = bloques(el).map(function (b, i) {
      return b.animate(
        [{ opacity: 0, transform: desde(dir, lado) }, { opacity: 1, transform: 'translate3d(0,0,0)' }],
        { duration: T.ENTRADA, easing: T.EASE, delay: Math.min(i, T.MAX_ESCALON) * T.ESCALON, fill: 'backwards' }
      )
    })
    guardar(el, lista)
  }

  /**
   * Nivel 3 — cambia el contenido de `el` con salida y entrada.
   * Saca una copia visual de lo viejo (sin eventos ni ids), llama a
   * actualizar() para pintar lo nuevo y anima las dos capas a la vez:
   * la respuesta al clic es inmediata, no espera a que termine la salida.
   */
  function cambiar (el, actualizar, opts) {
    opts = opts || {}
    if (!puede(el)) { actualizar(); return }
    var dir = opts.dir || 0
    var lado = opts.lado || T.LADO_FILTRO
    var previa = el.querySelector(':scope > [data-alas-fantasma]')
    if (previa) previa.remove()
    var copia = doc.createElement('div')
    copia.setAttribute('data-alas-fantasma', '')
    copia.setAttribute('aria-hidden', 'true')
    copia.setAttribute('inert', '')
    copia.innerHTML = el.innerHTML
    copia.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id') })
    var w = el.clientWidth
    actualizar()
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative'
    copia.style.cssText = 'position:absolute;top:0;left:0;width:' + w + 'px;pointer-events:none;z-index:1;'
    el.insertBefore(copia, el.firstChild)
    var fuera = copia.animate(
      [{ opacity: 1, transform: 'translate3d(0,0,0)' }, { opacity: 0, transform: dir ? 'translate3d(' + (-dir * lado * 0.8) + 'px,0,0)' : 'scale(0.97)' }],
      { duration: T.SALIDA + 60, easing: T.EASE_IN, fill: 'forwards' }
    )
    fuera.onfinish = fuera.oncancel = function () { copia.remove() }
    var nuevos = bloques(el).filter(function (b) { return b !== copia })
    nuevos.forEach(function (b, i) {
      b.animate(
        [{ opacity: 0, transform: desde(dir, lado) }, { opacity: 1, transform: 'translate3d(0,0,0)' }],
        { duration: T.ENTRADA, easing: T.EASE, delay: 60 + Math.min(i, T.MAX_ESCALON) * (T.ESCALON / 2), fill: 'backwards' }
      )
    })
  }

  // ── Cascada: entradas escalonadas sin leer el estilo de cada elemento ─────
  // (28 dic 2026, "60 fps estables"). GSAP lee el estilo calculado de cada
  // elemento antes de animarlo; con muchas filas o tarjetas eso obliga al
  // navegador a recalcular la página una vez por elemento y traba el cambio de
  // vista. Acá se mide todo junto (una sola vez) y se anima con Web Animations:
  // solo lo que se ve, solo transparencia y transform, sin estilos en línea.

  // Curvas de GSAP con la misma forma (linear() punto por punto si el navegador
  // la tiene; si no, la cubic-bezier más parecida).
  var CURVAS = {}
  var FORMAS = {
    none: function (t) { return t },
    linear: function (t) { return t },
    'power1.out': function (t) { return 1 - Math.pow(1 - t, 2) },
    'power2.out': function (t) { return 1 - Math.pow(1 - t, 3) },
    'power3.out': function (t) { return 1 - Math.pow(1 - t, 4) },
    'power4.out': function (t) { return 1 - Math.pow(1 - t, 5) },
    'expo.out': function (t) { return t === 1 ? 1 : 1 - Math.pow(2, -10 * t) },
    'sine.out': function (t) { return Math.sin((t * Math.PI) / 2) },
    'circ.out': function (t) { return Math.sqrt(1 - Math.pow(t - 1, 2)) },
    'power1.inout': function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2 },
    'power2.inout': function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2 },
  }
  var PARECIDA = { 'power1.out': 'cubic-bezier(0.25,0.46,0.45,0.94)', 'power2.out': 'cubic-bezier(0.215,0.61,0.355,1)', 'power3.out': 'cubic-bezier(0.165,0.84,0.44,1)', 'power4.out': 'cubic-bezier(0.23,1,0.32,1)', 'expo.out': 'cubic-bezier(0.19,1,0.22,1)', 'sine.out': 'cubic-bezier(0.39,0.575,0.565,1)', 'circ.out': 'cubic-bezier(0.075,0.82,0.165,1)', 'power1.inout': 'cubic-bezier(0.455,0.03,0.515,0.955)', 'power2.inout': 'cubic-bezier(0.645,0.045,0.355,1)', none: 'linear', linear: 'linear' }
  // global.CSS: más abajo hay una variable CSS (los estilos del kit) que tapa la del navegador
  var conLinear = (function () { try { var C = global.CSS; return !!(C && C.supports && C.supports('animation-timing-function', 'linear(0, 1)')) } catch (e) { return false } })()
  function curva (nombre) {
    var n = String(nombre || 'power1.out').toLowerCase().replace(/\s+/g, '')
    if (CURVAS[n]) return CURVAS[n]
    var base = n.replace(/\(.*\)$/, ''), f, parecida
    if (base.indexOf('.') < 0 && base !== 'none' && base !== 'linear') base += '.out'
    if (base === 'back.out') {
      var m = n.match(/\(([\d.]+)\)/), s = m ? parseFloat(m[1]) : 1.70158
      f = function (t) { var u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u }
      parecida = 'cubic-bezier(0.34,' + (1 + s * 0.33).toFixed(2) + ',0.64,1)'
    } else {
      f = FORMAS[base]; parecida = PARECIDA[base]
      if (!f) { f = FORMAS['power1.out']; parecida = PARECIDA['power1.out'] }
    }
    var out = parecida
    if (conLinear && base !== 'none' && base !== 'linear') {
      var pts = []
      for (var i = 0; i <= 40; i++) pts.push(+f(i / 40).toFixed(4))
      out = 'linear(' + pts.join(', ') + ')'
    }
    CURVAS[n] = out
    return out
  }

  function lista (t) {
    if (!t) return []
    if (typeof t === 'string') { try { return [].slice.call(doc.querySelectorAll(t)) } catch (e) { return [] } }
    if (t.nodeType === 1) return [t]
    if (typeof t.length === 'number') return [].slice.call(t).filter(function (e) { return e && e.nodeType === 1 })
    return []
  }
  function px (v) { return typeof v === 'number' ? v + 'px' : String(v) }

  /**
   * Hace entrar `objetivos` desde `inicio` ({ opacity, x, y, scale, scaleX, scaleY, transformOrigin }) hasta como están en la página.
   * opts: { duration (s, 0.5), delay (s), stagger (s | { each | amount, from: 'end'|'center' }), ease (nombre GSAP), onComplete }
   * En listas largas (más de 12) lo que está fuera de la pantalla no se anima (ya queda en su lugar);
   * con pocos elementos no se mide nada: medir obliga a calcular la página entera. Devuelve { kill, then }.
   */
  function cascada (objetivos, inicio, opts) {
    opts = opts || {}; inicio = inicio || {}
    var els = lista(objetivos), anims = []
    var listo = new Promise(function (res) {
      if (!els.length || !puede(els[0])) { res(); return }
      // 1) leer todo junto (un solo cálculo de página), y solo si la lista es larga
      var alto = global.innerHeight, ancho = global.innerWidth
      var vis = els.length <= 12 ? els.map(function () { return true }) : els.map(function (el) {
        var r = el.getBoundingClientRect()
        return (r.width || r.height) && r.bottom > -40 && r.top < alto + 40 && r.right > -40 && r.left < ancho + 40
      })
      // 2) escribir: solo animaciones (ni estilos en línea ni lecturas)
      var n = els.length, st = opts.stagger, cada = 0, desdeDonde = 'start'
      if (typeof st === 'number') cada = st
      else if (st && typeof st === 'object') { desdeDonde = st.from || 'start'; cada = st.each != null ? +st.each : st.amount != null ? +st.amount / Math.max(1, n - 1) : 0 }
      var dur = Math.max(0, (opts.duration != null ? +opts.duration : 0.5) * 1000), espera = (+opts.delay || 0) * 1000, easing = curva(opts.ease)
      var op = inicio.opacity, x = inicio.x || 0, y = inicio.y || 0, sc = inicio.scale != null ? +inicio.scale : 1
      var sx = inicio.scaleX != null ? +inicio.scaleX : 1, sy = inicio.scaleY != null ? +inicio.scaleY : 1, origen = inicio.transformOrigin
      var mueve = !!(x || y || sc !== 1 || sx !== 1 || sy !== 1), funde = op != null && +op !== 1
      els.forEach(function (el, i) {
        if (!vis[i]) return
        var idx = desdeDonde === 'end' ? n - 1 - i : desdeDonde === 'center' ? Math.abs(i - (n - 1) / 2) : i
        var t = { duration: dur, delay: espera + idx * cada * 1000, easing: easing, fill: 'backwards' }
        cortar(el)
        var propias = []
        // opacidad: un solo cuadro clave al inicio; el final es el valor de la página
        if (funde) propias.push(el.animate([{ opacity: +op, offset: 0 }], t))
        // transform sumado al que ya tenga el elemento (centrados con translate, etc.)
        if (mueve) propias.push(el.animate([{ transform: 'translate(' + px(x) + ',' + px(y) + ') scale(' + (sc * sx) + ',' + (sc * sy) + ')' }, { transform: 'translate(0px,0px) scale(1,1)' }], { duration: t.duration, delay: t.delay, easing: t.easing, fill: 'backwards', composite: 'add' }))
        // barras que crecen desde un costado: el origen solo mientras dura (al final la escala es 1 y no importa)
        if (mueve && origen) propias.push(el.animate([{ transformOrigin: origen }, { transformOrigin: origen }], { duration: t.duration, delay: t.delay, fill: 'backwards' }))
        if (propias.length) { guardar(el, propias); anims.push.apply(anims, propias) }
      })
      if (!anims.length) { res(); return }
      Promise.all(anims.map(function (a) { return a.finished.catch(function () {}) })).then(function () { res() })
    })
    if (typeof opts.onComplete === 'function') listo.then(function () { try { opts.onComplete() } catch (e) { setTimeout(function () { throw e }) } })
    return {
      kill: function () { anims.forEach(function (a) { try { a.cancel() } catch (e) { /* ya terminó */ } }); return this },
      then: function (a, b) { return listo.then(a, b) },
    }
  }

  /**
   * Pasa a cascada() las entradas escalonadas simples de GSAP de esta página:
   * gsap.from / gsap.fromTo sobre 2 o más elementos que solo tocan opacity, x, y y scale
   * (y terminan en su estado normal). Todo lo demás (colores, alto, sombras, un solo
   * elemento, timelines, repeat...) sigue con GSAP sin cambios. Cada módulo lo enciende
   * una vez: ALASVista.acelerarGsap().
   */
  function acelerarGsap (g) {
    g = g || global.gsap
    if (!g || g.__alasAcelerado) return false
    var from0 = g.from, fromTo0 = g.fromTo, kill0 = g.killTweensOf
    var VALE = { opacity: 1, x: 1, y: 1, scale: 1, scaleX: 1, scaleY: 1, transformOrigin: 1, duration: 1, delay: 1, stagger: 1, ease: 1, clearProps: 1, overwrite: 1, onComplete: 1, immediateRender: 1, force3D: 1 }
    function apto (v) {
      if (!v || typeof v !== 'object') return false
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k) && !VALE[k]) return false
      if (v.ease != null && typeof v.ease !== 'string') return false
      if (v.stagger != null && typeof v.stagger !== 'number' && typeof v.stagger !== 'object') return false
      if (v.stagger && typeof v.stagger === 'object' && (v.stagger.grid || typeof v.stagger.each === 'function' || v.stagger.ease)) return false
      var num = function (k) { return v[k] == null || typeof v[k] === 'number' }
      if (v.transformOrigin != null && typeof v.transformOrigin !== 'string') return false
      return num('opacity') && num('scale') && num('scaleX') && num('scaleY') && (v.x == null || typeof v.x === 'number' || /^-?[\d.]+px$/.test(v.x)) && (v.y == null || typeof v.y === 'number' || /^-?[\d.]+px$/.test(v.y))
    }
    function normal (v) { return (v.opacity == null || v.opacity === 1) && !parseFloat(v.x || 0) && !parseFloat(v.y || 0) && (v.scale == null || v.scale === 1) && (v.scaleX == null || v.scaleX === 1) && (v.scaleY == null || v.scaleY === 1) }
    function pasar (t, inicio, v) {
      var els = lista(t)
      if (els.length < 2) return null
      return cascada(els, { opacity: inicio.opacity, x: inicio.x, y: inicio.y, scale: inicio.scale, scaleX: inicio.scaleX, scaleY: inicio.scaleY, transformOrigin: inicio.transformOrigin || v.transformOrigin }, { duration: v.duration, delay: v.delay, stagger: v.stagger, ease: v.ease, onComplete: v.onComplete })
    }
    g.from = function (t, v) { if (arguments.length === 2 && apto(v)) { var r = pasar(t, v, v); if (r) return r } return from0.apply(this, arguments) }
    g.fromTo = function (t, a, v) { if (arguments.length === 3 && apto(a) && apto(v) && normal(v)) { var r = pasar(t, a, v); if (r) return r } return fromTo0.apply(this, arguments) }
    g.killTweensOf = function (t) { lista(t).forEach(cortar); return kill0.apply(this, arguments) }
    g.__alasAcelerado = true
    return true
  }

  /** Dirección según la posición en una lista (orden de los botones). */
  function dir (orden, a, b) {
    var i = orden.indexOf(a), j = orden.indexOf(b)
    if (i < 0 || j < 0 || i === j) return 0
    return j > i ? 1 : -1
  }

  // ── Nivel 4: precargas ────────────────────────────────────────────────────
  var CSS = '' +
    '.alas-skel{position:relative;overflow:hidden;border-radius:10px;background:rgba(20,120,184,.08)}' +
    '.alas-skel::after{content:"";position:absolute;inset:0;transform:translateX(-100%);' +
      'background:linear-gradient(90deg,transparent,rgba(255,255,255,.65),transparent);' +
      'animation:alas-skel-brillo 1.4s cubic-bezier(0.65,0.05,0.36,1) infinite}' +
    '@keyframes alas-skel-brillo{to{transform:translateX(100%)}}' +
    '.alas-skel-grupo{display:flex;flex-direction:column;gap:10px;padding:4px 0}' +
    '.alas-skel-fila{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.6);border:1px solid rgba(20,120,184,.08)}' +
    '.alas-skel-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}' +
    '.alas-skel-tarjetas{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}' +
    '.alas-skel-fila:nth-child(2) .alas-skel::after,.alas-skel-kpis>:nth-child(2)::after{animation-delay:.12s}' +
    '.alas-skel-fila:nth-child(3) .alas-skel::after,.alas-skel-kpis>:nth-child(3)::after{animation-delay:.24s}' +
    '.alas-skel-fila:nth-child(4) .alas-skel::after,.alas-skel-kpis>:nth-child(4)::after{animation-delay:.36s}' +
    '.alas-skel-fila:nth-child(5) .alas-skel::after{animation-delay:.48s}' +
    '.alas-ocupado{position:relative;pointer-events:none;color:transparent!important}' +
    '.alas-ocupado>*{visibility:hidden}' +
    '.alas-ocupado::after{content:"";position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;' +
      'border-radius:50%;border:2.5px solid currentColor;border-color:rgba(255,255,255,.35);border-top-color:#fff;' +
      'animation:alas-ocupado-gira .7s linear infinite}' +
    '.alas-ocupado.alas-ocupado--claro::after{border-color:rgba(20,120,184,.25);border-top-color:#1478b8}' +
    '@keyframes alas-ocupado-gira{to{transform:rotate(360deg)}}' +
    '[data-alas-fantasma],[data-alas-fantasma] *{animation:none!important;transition:none!important}' +
    '@media (prefers-reduced-motion:reduce){.alas-skel::after{animation:none}.alas-ocupado::after{animation-duration:1.6s}}'
  function estilos () {
    if (doc.getElementById('alas-vista-css')) return
    var s = doc.createElement('style')
    s.id = 'alas-vista-css'
    s.textContent = CSS
    ;(doc.head || doc.documentElement).appendChild(s)
  }
  estilos()

  function barra (ancho, alto) { return '<span class="alas-skel" style="display:block;width:' + ancho + ';height:' + (alto || 12) + 'px"></span>' }

  /** HTML de esqueleto con la forma del contenido: 'tabla' | 'tarjetas' | 'kpis'. */
  function esqueleto (opts) {
    opts = opts || {}
    var n = opts.filas || 5
    var tipo = opts.tipo || 'tabla'
    var i, h = ''
    var anchos = ['62%', '48%', '70%', '55%', '40%', '66%']
    if (tipo === 'kpis') {
      for (i = 0; i < (opts.filas || 4); i++) h += '<span class="alas-skel" style="display:block;height:84px;border-radius:16px"></span>'
      return '<div class="alas-skel-kpis" role="status" aria-label="Cargando">' + h + '</div>'
    }
    if (tipo === 'tarjetas') {
      for (i = 0; i < n; i++) h += '<span class="alas-skel" style="display:block;height:120px;border-radius:16px"></span>'
      return '<div class="alas-skel-tarjetas" role="status" aria-label="Cargando">' + h + '</div>'
    }
    for (i = 0; i < n; i++) {
      h += '<div class="alas-skel-fila">' +
        '<span class="alas-skel" style="width:34px;height:34px;border-radius:10px;flex:none"></span>' +
        '<span style="flex:1;display:flex;flex-direction:column;gap:7px">' + barra(anchos[i % anchos.length], 12) + barra('30%', 9) + '</span>' +
        '<span class="alas-skel" style="width:72px;height:24px;border-radius:999px;flex:none"></span></div>'
    }
    return '<div class="alas-skel-grupo" role="status" aria-label="Cargando">' + h + '</div>'
  }

  /** Mini anillo dentro de un botón mientras guarda. claro: para botones blancos. */
  function ocupado (btn, si, claro) {
    if (!btn) return
    btn.classList.toggle('alas-ocupado', !!si)
    btn.classList.toggle('alas-ocupado--claro', !!(si && claro))
    if (si) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy')
  }

  global.ALASVista = { T: T, entrar: entrar, cambiar: cambiar, cascada: cascada, acelerarGsap: acelerarGsap, curva: curva, dir: dir, esqueleto: esqueleto, ocupado: ocupado, version: '3.1' }
})(typeof window !== 'undefined' ? window : this)
