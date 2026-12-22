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

  global.ALASVista = { T: T, entrar: entrar, cambiar: cambiar, dir: dir, esqueleto: esqueleto, ocupado: ocupado, version: '3.0' }
})(typeof window !== 'undefined' ? window : this)
