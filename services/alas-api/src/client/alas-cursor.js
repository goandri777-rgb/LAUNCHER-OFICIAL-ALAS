/*!
 * alas-cursor.js — cursor ALAS para el launcher y todos los módulos: flecha y manito animadas.
 * Lo sirve alas-api en /client/alas-cursor.js. Lo carga solo alas-client.js (todos los módulos) y el launcher.
 *
 * Diseño: CURSOR-ALAS.html (pedido del usuario, 23 dic 2026). Misma figura, tiempos y curvas; en vez de GSAP trae un
 * motor de animación chico propio, así ningún módulo tiene que cargar GSAP para tenerlo.
 *
 *   Control:  AlasCursor.start() · AlasCursor.stop() · AlasCursor.loading(true | false)
 *             AlasCursor.hint('link' | 'grab' | null): para lo que se dibuja en un <canvas> (p. ej. el mapa 3D),
 *             que el cursor no puede leer: con el mouse sobre un canvas usa ese modo.
 *   Marcas:   data-cursor="link" | "grab" | "text" | "none" (para lo que no es botón ni enlace)
 *   Sin él:   <script src=".../alas-client.js" data-cursor="off"> no lo carga.
 *
 * La mano es una sola figura con dedos: se anima su largo, y con eso pasa de señalar a abrirse o cerrarse.
 * Va en un lienzo chico dibujado por CPU (en placas viejas los trazos por GPU traban la primera vez) y solo se redibuja
 * mientras algo se anima. Quieto (casi siempre) no se ve el lienzo: se saca una foto del dibujo y se usa como cursor
 * del SISTEMA, que se mueve sin ningún retraso aunque la página esté ocupada; el lienzo vuelve solo mientras dura una
 * animación (mano que se abre, aro del clic, carga, sacudida). En campos de texto queda la barrita del sistema.
 * La foto de la flecha va en <html> UNA vez; la de la mano, solo en el botón o enlace de abajo (28 dic 2026): cambiar el
 * cursor de <html> recalcula el estilo de toda la página (se hereda) y con tablas grandes trababa 50–220 ms cada vez.
 * Al salir de un botón la flecha del sistema vuelve al instante (sin animarla: eso obligaba a tocar <html>).
 * No se activa en pantallas táctiles.
 * Con "reducir movimiento" cambia de flecha a mano sin animación.
 */
(function () {
  'use strict';
  if (window.AlasCursor || typeof document === 'undefined') return;
  var me = document.currentScript, root = document.documentElement;
  var S = 88, X = 36, Y = 32, INK = '#0B4A75', GRAY = '#93A1AD'; // lado del lienzo y lugar de la punta adentro
  var SEL = {
    no: ':disabled,[aria-disabled="true"]',
    text: 'textarea,[contenteditable=""],[contenteditable="true"],[data-cursor="text"],input:not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=image])',
    grab: '[data-cursor="grab"],[draggable="true"]',
    link: 'a[href],button,summary,select,label[for],[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=switch],[role=checkbox],input,[data-cursor="link"]'
  };
  // html.ac lleva el cursor (none, o la foto como estilo propio de <html>) y todo lo demás lo hereda: cambiarlo no recalcula la página
  var CSS = 'html.ac{cursor:none!important}html.ac *{cursor:inherit!important}' +
    'html.ac :where(' + SEL.text + '),html.ac :where(' + SEL.text + ') *{cursor:text!important}' +
    'html.ac :where([data-cursor="none"]),html.ac :where([data-cursor="none"]) *{cursor:default!important}' +
    '.ac-c{position:fixed;left:0;top:0;width:' + S + 'px;height:' + S + 'px;margin:' + (-Y) + 'px 0 0 ' + (-X) + 'px;z-index:2147483647;pointer-events:none;will-change:transform}' +
    '@media print{.ac-c{display:none}}';

  /* Dedos: altura de la punta de índice, medio, anular y meñique; pulgar; y corrimiento de toda la mano. */
  var POSE = {
    point: { i: 0, m: 8, r: 8.8, p: 10.2, tx: -5.4, ty: 12.4, ox: 0, oy: 0 },
    open: { i: 1.6, m: 0, r: 0.9, p: 4, tx: -7, ty: 11, ox: -5, oy: -11 },
    fist: { i: 8.4, m: 7.8, r: 8.4, p: 9.8, tx: -3.6, ty: 13.4, ox: -5, oy: -13 }
  };
  // todo lo que se anima
  var A = { arrow: 1, hand: 0, gray: 0, press: 0, shake: 0, wave: 1, load: 0, spin: 0, i: 8.4, m: 8, r: 8.8, p: 10.2, tx: -4, ty: 13, ox: 0, oy: 0 };
  var REST = { arrow: 1, hand: 0, gray: 0, press: 0, shake: 0, wave: 1, load: 0 };

  /* ── motor de animación (lo que usaba de GSAP: to, fromTo, keyframes, repetir y sobrescribir) ── */
  var EASE = {
    none: function (p) { return p; },
    'power1.out': function (p) { return 1 - (1 - p) * (1 - p); },
    'power2.out': function (p) { return 1 - Math.pow(1 - p, 3); },
    'power3.out': function (p) { return 1 - Math.pow(1 - p, 4); },
    'power2.in': function (p) { return p * p * p; }
  };
  function back(s) { return function (p) { p -= 1; return p * p * ((s + 1) * p + s) + 1; }; }
  function elastic(a, per) { // igual que elastic.out(a, per) de GSAP
    var p1 = a >= 1 ? a : 1, p2 = (per || 0.3) / (a < 1 ? a : 1), p3 = p2 / (2 * Math.PI) * (Math.asin(1 / p1) || 0);
    p2 = 2 * Math.PI / p2;
    return function (p) { return p === 1 ? 1 : p1 * Math.pow(2, -10 * p) * Math.sin((p - p3) * p2) + 1; };
  }
  var tweens = [], spinning = false, raf = 0, last = 0, calm = false;
  function now() { return (window.performance && performance.now()) || Date.now(); }
  function drop(keys, except) { // sobrescribir: lo que empieza a mover una propiedad se la saca a las demás animaciones en curso
    for (var j = 0; j < tweens.length; j++) { var o = tweens[j]; if (o === except || !o.started) continue; for (var k in keys) delete o.to[k]; }
  }
  /** v: valores finales (o lista de pasos con seq: true); o: { duration, delay, ease } en segundos, como GSAP */
  function to(v, o) {
    var dur = calm ? 0 : (o.duration || 0), delay = o.delay || 0, tw = { to: {}, from: {}, seq: !!o.seq, t0: now() + delay * 1000, dur: dur * 1000, ease: o.ease || EASE.none, started: false };
    for (var k in v) if (k in A) tw.to[k] = v[k];
    // lo pedido antes que todavía espera su retardo queda viejo: gana siempre lo último que se pidió
    for (var j = 0; j < tweens.length; j++) if (!tweens[j].started) for (var k1 in tw.to) delete tweens[j].to[k1];
    if (!tw.dur && !delay) { drop(tw.to, null); for (var k2 in tw.to) A[k2] = tw.seq ? tw.to[k2][tw.to[k2].length - 1] : tw.to[k2]; mark(); return; }
    tweens.push(tw); loop();
  }
  function step(t) {
    var any = false;
    for (var j = tweens.length - 1; j >= 0; j--) {
      var o = tweens[j]; if (t < o.t0) { any = true; continue; }
      if (!o.started) { o.started = true; drop(o.to, o); for (var k in o.to) o.from[k] = A[k]; }
      var p = o.dur ? Math.min(1, (t - o.t0) / o.dur) : 1, e = o.ease(p);
      for (var k3 in o.to) {
        var x = o.to[k3];
        if (o.seq) { var n = x.length - 1, f = p * n, i = Math.min(n - 1, Math.floor(f)); A[k3] = x[i] + (x[i + 1] - x[i]) * (f - i); }
        else A[k3] = o.from[k3] + (x - o.from[k3]) * e;
      }
      any = true; if (p >= 1) tweens.splice(j, 1);
    }
    return any;
  }
  function loop() { if (!raf) { last = now(); raf = requestAnimationFrame(frame); } }
  function frame(t) {
    raf = 0; t = now(); var dt = (t - last) / 1000; last = t;
    var anim = step(t);
    if (spinning) { A.spin += dt * 2 * Math.PI / 0.9; anim = true; }
    if (seen) { sync(anim); if (shownC) paint(false); }
    if (anim) raf = requestAnimationFrame(frame);
  }
  function mark() { loop(); }
  function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  var C0 = hex(INK), C1 = hex(GRAY);
  function inkColor(k) { return 'rgb(' + C0.map(function (c, i) { return Math.round(c + (C1[i] - c) * k); }).join(',') + ')'; }

  /* ── dibujo ── */
  var c, g, d = 1, on = false, seen = false, down = false, busy = false, mode = 'arrow', target = null, light = false, hint = null;
  var at = { x: 0, y: 0 };
  var ARROW, PALM;
  function paths() { ARROW = new Path2D('M0 0V16.2L4.3 12.3 11.7 12Z'); PALM = new Path2D('M-2.1 11.5H13.3V16C13.3 21.4 10.2 24.6 5.9 24.6 2.2 24.6 -.2 23 -2.3 19.8Z'); }
  function arrow(k) {
    g.save(); var s = (0.6 + 0.4 * k) * (1 - A.press * 0.12); g.scale(s, s); g.rotate(-(1 - k) * 0.35); g.globalAlpha = Math.min(1, k * 1.6); g.lineJoin = 'round';
    var col = inkColor(A.gray);
    g.save(); g.shadowColor = 'rgba(6,32,50,.32)'; g.shadowBlur = 3 * d; g.shadowOffsetY = d; g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke(ARROW); g.restore();
    g.fillStyle = g.strokeStyle = col; g.lineWidth = 1.2; g.stroke(ARROW); g.fill(ARROW); g.restore();
  }
  function hand(k) {
    var P = A.press, tips = [[0, A.i + P * 2.4], [3.9, A.m], [7.7, A.r], [11.3, A.p]], w = 4.2;
    g.save(); g.translate(A.ox, A.oy); var s = (0.62 + 0.38 * k) * (1 - P * 0.06); g.scale(s, s); g.rotate((1 - k) * 0.38); g.globalAlpha = Math.min(1, Math.max(0, k) * 1.8); g.lineCap = g.lineJoin = 'round';
    function part(extra, col) {
      g.strokeStyle = g.fillStyle = col; g.lineWidth = extra || 0.01; g.stroke(PALM); g.fill(PALM); g.lineWidth = w + extra;
      for (var j = 0; j < tips.length; j++) { g.beginPath(); g.moveTo(tips[j][0], 15); g.lineTo(tips[j][0], Math.min(14.9, tips[j][1] + w / 2)); g.stroke(); }
      g.beginPath(); g.moveTo(0.2, 19); g.lineTo(A.tx, A.ty + w / 2); g.stroke();
    }
    g.save(); g.shadowColor = 'rgba(6,32,50,.32)'; g.shadowBlur = 3 * d; g.shadowOffsetY = d; part(3, '#fff'); g.restore(); part(3, '#fff'); part(0, INK);
    g.strokeStyle = 'rgba(255,255,255,.62)'; g.lineWidth = 0.9;
    for (var i = 0; i < 3; i++) { var x = (tips[i][0] + tips[i + 1][0]) / 2, y = Math.max(tips[i][1], tips[i + 1][1]) + 1.7; g.beginPath(); g.moveTo(x, y); g.lineTo(x, Math.max(y + 0.1, 15)); g.stroke(); }
    g.restore();
  }
  /** all: también la figura (para la foto). Si no, con la flecha ya puesta como cursor del sistema solo van el aro y la carga. */
  function paint(all) {
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, S, S); g.translate(X + A.shake, Y); g.lineCap = 'round';
    if (A.wave < 1) { g.globalAlpha = (1 - A.wave) * 0.9; g.strokeStyle = light ? '#fff' : '#1478B8'; g.lineWidth = 1.8 * (1 - A.wave * 0.5); g.beginPath(); g.arc(0, 1, 3 + A.wave * 19, 0, 7); g.stroke(); g.globalAlpha = 1; }
    if (all || !bodyNative) { if (A.arrow > 0.02) arrow(A.arrow); if (A.hand > 0.02) hand(A.hand); }
    if (A.load > 0.02) {
      var r = 5 * A.load, x = 20, y = 21; g.globalAlpha = A.load; g.lineWidth = 4.4; g.strokeStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
      g.lineWidth = 2; g.strokeStyle = '#BFD6E6'; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.strokeStyle = '#1478B8'; g.beginPath(); g.arc(x, y, r, A.spin, A.spin + 1.9); g.stroke(); g.globalAlpha = 1;
    }
  }

  /* ── quieto: la misma figura como cursor del sistema ── */
  var shots = {}, nShots = 0, noShots = false;
  var rootV = null, scope = null, scopeV = '', scopeP = '', shownC = false, bodyNative = false, probe = null;
  var KEYS = ['arrow', 'hand', 'gray', 'press', 'i', 'm', 'r', 'p', 'tx', 'ty', 'ox', 'oy'];
  /** Dibuja el estado actual en un lienzo aparte a escala r y mide dónde quedó tinta (en px de pantalla). */
  function render(r) {
    var w = S * r, cv = document.createElement('canvas'); cv.width = cv.height = w;
    var x = cv.getContext('2d', { willReadFrequently: true }), g0 = g, d0 = d; g = x; d = r;
    try { paint(true); } finally { g = g0; d = d0; }
    var px = x.getImageData(0, 0, w, w).data, x0 = w, y0 = w, x1 = -1, y1 = -1;
    for (var yy = 0; yy < w; yy++) for (var xx = 0; xx < w; xx++) if (px[(yy * w + xx) * 4 + 3] > 2) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
    return x1 < 0 ? null : { cv: cv, r: r, l: Math.floor(x0 / r), t: Math.floor(y0 / r), rr: Math.ceil((x1 + 1) / r), b: Math.ceil((y1 + 1) / r) };
  }
  /** La foto recortada, normal y nítida (pantallas con escala), como valores de `cursor` del más nuevo al más viejo. */
  function shot() {
    var hi = Math.min(3, Math.ceil(d)), list = [render(1)]; if (!list[0]) return null; if (hi > 1) list.push(render(hi));
    var l = X, t = Y, rr = X + 1, b = Y + 1; // la punta siempre queda adentro
    for (var j = 0; j < list.length; j++) { var o = list[j]; if (!o) continue; l = Math.min(l, o.l); t = Math.min(t, o.t); rr = Math.max(rr, o.rr); b = Math.max(b, o.b); }
    var w = rr - l, h = b - t; if (Math.max(w, h) > 48) return null;
    if (hi > 1 && Math.max(w, h) * hi > 128) list.length = 1; // los navegadores no muestran cursores de más de 128 px
    var urls = [];
    for (var k = 0; k < list.length; k++) {
      var q = list[k]; if (!q) continue; var out = document.createElement('canvas'); out.width = w * q.r; out.height = h * q.r;
      // lienzo por CPU: convertirlo a imagen no espera a la placa de video (trababa ~50 ms la primera vez)
      out.getContext('2d', { willReadFrequently: true }).drawImage(q.cv, l * q.r, t * q.r, w * q.r, h * q.r, 0, 0, w * q.r, h * q.r); urls.push([out.toDataURL('image/png'), q.r]);
    }
    var hs = ' ' + (X - l) + ' ' + (Y - t) + ',default', one = 'url("' + urls[0][0] + '")' + hs;
    var set = urls.map(function (u) { return 'url("' + u[0] + '") ' + u[1] + 'x'; }).join(',');
    return { css: urls.length > 1 ? ['image-set(' + set + ')' + hs, '-webkit-image-set(' + set + ')' + hs, one] : [one], urls: urls, ok: false };
  }
  /** Antes de usar una foto nueva se carga, así no aparece la flecha de Windows un instante. */
  function preload(s) {
    var n = s.urls.length;
    s.urls.forEach(function (u) { var im = new Image(); im.onload = im.onerror = function () { if (--n) return; s.ok = true; if (on && seen) mark(); }; im.src = u[0]; });
  }
  /** Valor de `cursor` con la foto del estado actual, o null (sin figura, todavía cargando o el navegador no lo acepta). */
  function photo(key) {
    if (noShots) return null; var s = shots[key];
    if (s === undefined) {
      try { s = shot(); } catch (e) { noShots = true; return null; }
      if (++nShots > 40) { shots = {}; nShots = 1; } shots[key] = s; if (s) preload(s);
    }
    if (!s || !s.ok) return null;
    if (s.v === undefined) { // la primera forma que el navegador acepta; se prueba en un elemento suelto (no recalcula la página)
      probe = probe || document.createElement('i'); s.v = null;
      for (var j = 0; j < s.css.length && !s.v; j++) { probe.style.setProperty('cursor', s.css[j]); if (probe.style.getPropertyValue('cursor')) s.v = s.css[j]; probe.style.removeProperty('cursor'); }
      if (!s.v) noShots = true;
    }
    return s.v;
  }
  /** La flecha quieta (siempre la misma): la que va en <html>. */
  function arrowPhoto() { var s = {}, k; for (k in A) s[k] = A[k]; Object.assign(A, REST); try { return photo('a' + d); } finally { Object.assign(A, s); } }
  /** La figura actual (mano, flecha gris): los dedos cuentan solo si se ve la mano. */
  function handPhoto() { var key = 'h' + d; for (var j = 0; j < KEYS.length && (j < 4 || A.hand > 0.02); j++) key += ',' + Math.round(A[KEYS[j]] * 100); return photo(key); }
  function setRoot(v) { if (v === rootV) return; rootV = v; if (v) root.style.setProperty('cursor', v, 'important'); else root.style.removeProperty('cursor'); }
  /** El cursor del botón o enlace de abajo; lo que el elemento tenía en su estilo propio se devuelve al salir. */
  function unscope() { if (!scope) return; if (scopeV) scope.style.setProperty('cursor', scopeV, scopeP); else scope.style.removeProperty('cursor'); scope = null; }
  function scoped(el, v) {
    if (scope !== el) { unscope(); scope = el; scopeV = el.style.getPropertyValue('cursor'); scopeP = el.style.getPropertyPriority('cursor'); }
    if (el.style.getPropertyValue('cursor') !== v || el.style.getPropertyPriority('cursor') !== 'important') el.style.setProperty('cursor', v, 'important');
  }
  function canvasOn(v) { if (v === shownC) return; shownC = v; if (v) place(); c.style.visibility = v ? 'visible' : 'hidden'; }
  /** Pone cada cosa donde va. anim: hay una animación en curso (se ve el lienzo). */
  function sync(anim) {
    if (mode === 'wait') { unscope(); setRoot(null); bodyNative = false; return canvasOn(true); } // la carga gira: solo el lienzo
    var ra = arrowPhoto(); setRoot(ra);
    if ((mode === 'link' || mode === 'grab' || mode === 'no') && target && target.isConnected) {
      var h = anim ? null : handPhoto(); bodyNative = false;
      scoped(target, h || 'none'); return canvasOn(!h);
    }
    unscope(); bodyNative = !!ra; canvasOn(anim || !ra); // flecha del sistema; el lienzo, solo para el aro del clic o la carga que se va
  }

  /* ── qué hay debajo del mouse ── */
  function read(el) {
    if (!el || !el.closest || el.tagName === 'IFRAME' || el.closest('[data-cursor="none"]')) return ['off', null];
    if (busy) return ['wait', null]; var n = el.closest(SEL.no); if (n) return ['no', n]; if (el.closest(SEL.text)) return ['off', null];
    if (hint && el.tagName === 'CANVAS') return [hint, el];
    var t = el.closest(SEL.grab); if (t) return ['grab', t]; t = el.closest(SEL.link); return t ? ['link', t] : ['arrow', null];
  }
  /** El aro del clic va claro sobre lo oscuro: lo dice el color del texto del elemento (se mira solo al hacer clic). */
  function isDark(el) { var k = getComputedStyle(el).color.match(/[\d.]+/g) || [0, 0, 0]; return k[0] * 0.3 + k[1] * 0.59 + k[2] * 0.11 > 150; }
  function look(el) {
    if (down && mode === 'grab') return; var r = read(el), k = r[0], t = r[1];
    var moved = t !== target; target = t; if (k === mode) { if (moved) mark(); return; } var was = mode; mode = k; // de un botón a otro: la mano se muda
    var h = k === 'link' || k === 'grab';
    if (h) { // la mano entra cerrada y extiende los dedos
      if (was !== 'link' && was !== 'grab' && A.hand < 0.05) { Object.assign(A, POSE.fist); A.ox = k === 'grab' ? -5 : 0; A.oy = k === 'grab' ? -11 : 0; }
      to({ arrow: 0 }, { duration: 0.07 }); to({ hand: 1 }, { duration: 0.32, ease: back(1.9), delay: calm || A.hand > 0.05 ? 0 : 0.05 });
      to(down && k === 'grab' ? POSE.fist : POSE[k === 'grab' ? 'open' : 'point'], { duration: 0.42, ease: back(1.7), delay: calm ? 0 : 0.06 });
    } else if (k === 'no' || k === 'wait' || noShots || !rootV) {
      var from = A.hand > 0.05; to({ hand: 0 }, { duration: 0.08 });
      to({ arrow: k === 'off' ? 0 : 1 }, { duration: k === 'off' ? 0.12 : 0.32, ease: k === 'off' ? EASE['power2.in'] : back(1.9), delay: from && k !== 'off' && !calm ? 0.05 : 0 });
    } else to({ hand: 0, arrow: k === 'off' ? 0 : 1, gray: 0, press: 0 }, { duration: 0 }); // flecha del sistema (ya puesta en <html>): al instante
    var gy = k === 'no' ? 1 : 0, ld = k === 'wait' ? 1 : 0; // solo si cambia: una animación vacía igual mostraría el lienzo
    if (A.gray !== gy) to({ gray: gy }, { duration: 0.2, ease: EASE['power1.out'] }); if (A.load !== ld) to({ load: ld }, { duration: 0.28, ease: ld ? back(2) : EASE['power2.in'] });
    spinning = k === 'wait'; mark();
  }

  function real(e) { return (e.composedPath && e.composedPath()[0]) || e.target; }
  function place() { c.style.transform = 'translate(' + at.x + 'px,' + at.y + 'px)'; }
  function move(e) {
    if (e.pointerType !== 'mouse') return hide(true); at.x = e.clientX; at.y = e.clientY; if (shownC) place(); // con el cursor del sistema no hay nada que mover
    if (!seen) { seen = true; root.classList.add('ac'); look(real(e)); mark(); }
  }
  function over(e) { if (e.pointerType === 'mouse' && seen) look(real(e)); }
  function press(e) {
    if (e.pointerType !== 'mouse' || e.button || !seen) return; down = true;
    if (mode === 'no') { if (!calm) to({ shake: [0, -4, 3.5, -2, 1, 0] }, { duration: 0.36, seq: true }); return; }
    if (mode === 'grab') to(POSE.fist, { duration: 0.2, ease: EASE['power3.out'] });
    else if (!bodyNative || (mode !== 'arrow' && mode !== 'off')) to({ press: 1 }, { duration: 0.1, ease: EASE['power2.out'] }); // la flecha del sistema no se achica
  }
  function release(e) {
    if (!down) return; down = false; if (A.press > 0) to({ press: 0 }, { duration: 0.5, ease: elastic(1.1, 0.45) }); if (mode === 'grab') to(POSE.open, { duration: 0.36, ease: back(1.8) });
    if (seen && !calm && e.type === 'pointerup' && (mode === 'link' || mode === 'arrow')) { light = !!target && isDark(target); A.wave = 0; to({ wave: 1 }, { duration: 0.5, ease: EASE['power3.out'] }); }
    if (seen) look(document.elementFromPoint(at.x, at.y));
  }
  /** full: también saca el cursor de la página (táctil, stop). Al salir de la ventana (o entrar a un módulo) solo se
   *  esconde el lienzo: sacar y volver a poner el cursor de <html> recalculaba toda la página en cada cruce. */
  function hide(full) { if (!c) return; seen = false; canvasOn(false); if (full) { unscope(); setRoot(null); root.classList.remove('ac'); } }
  function leave(e) { if (!e.relatedTarget) hide(false); }
  var sc = 0;
  // al desplazar se mira qué quedó debajo recién cuando para (no en cada cuadro: eso trababa el desplazamiento)
  function scrolled() { if (!seen) return; clearTimeout(sc); sc = setTimeout(function () { sc = 0; if (seen) look(document.elementFromPoint(at.x, at.y)); }, 90); }
  function size() { var n = Math.min(3, window.devicePixelRatio || 1); if (n !== d || !c.width || c.width !== S * n) { d = n; c.width = c.height = S * d; mark(); } }
  var fine = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)'), less = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  function setCalm() { calm = !!(less && less.matches); }
  var EV = [['pointermove', move], ['pointerover', over], ['pointerdown', press], ['pointerup', release], ['pointercancel', release], ['dragend', release], ['scroll', scrolled], ['pointerout', leave], ['resize', size]];
  function refresh() { if (on && seen) look(document.elementFromPoint(at.x, at.y)); }
  var api = window.AlasCursor = {
    start: function () {
      if (on || !fine || !fine.matches || typeof Path2D === 'undefined') return api;
      if (!c) {
        paths(); var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        c = document.createElement('canvas'); c.className = 'ac-c'; c.setAttribute('aria-hidden', 'true'); c.style.visibility = 'hidden';
        g = c.getContext('2d', { willReadFrequently: true }); document.body.appendChild(c);
      }
      size(); on = true; setCalm(); EV.forEach(function (x) { addEventListener(x[0], x[1], { capture: true, passive: true }); });
      if (less && less.addEventListener) less.addEventListener('change', setCalm); return api;
    },
    stop: function () {
      if (!on) return api; hide(true); on = down = false; tweens = []; spinning = false; Object.assign(A, REST); mode = 'arrow'; target = null;
      EV.forEach(function (x) { removeEventListener(x[0], x[1], { capture: true }); }); if (less && less.removeEventListener) less.removeEventListener('change', setCalm); return api;
    },
    loading: function (x) { busy = !!x; refresh(); return api; },
    hint: function (k) { k = k === 'link' || k === 'grab' ? k : null; if (k === hint) return api; hint = k; refresh(); return api; },
    get active() { return on; }
  };
  if (!me || !me.hasAttribute || !me.hasAttribute('data-manual')) { if (document.body) api.start(); else addEventListener('DOMContentLoaded', api.start, { once: true }); }
})();
