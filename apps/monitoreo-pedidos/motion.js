/* Animaciones del módulo (GSAP). Solo presentación: no toca datos ni cálculos.
 *
 * - Entrada de cada apartado: tarjetas, filtros y primeras filas en cascada.
 * - KPI: el número cuenta hasta su valor (desde el valor anterior).
 * - Selectores de botones (Almacén, Hoy/Mañana…): píldora azul que se desliza.
 * - Fila que se despliega, ventana de detalle, aviso y menú: entradas suaves.
 * Con "reducir movimiento" del sistema no anima nada. Si GSAP no cargó, el
 * módulo sigue igual que antes.
 */
/* KPI con importes completos: si el número no entra en la tarjeta, la letra se
 * achica lo justo (nunca se corta ni se abrevia). Funciona aunque GSAP no cargue. */
(function () {
  'use strict';
  // Solo el apartado visible, y en tres pasadas (borrar, medir, ajustar) para que el
  // navegador recalcule la página una sola vez y no una por cada KPI.
  function fitAll() {
    var els = Array.prototype.slice.call(document.querySelectorAll('section.tab.on .kpi .v'));
    els.forEach(function (el) { if (el.style.fontSize) el.style.fontSize = ''; });
    var m = els.map(function (el) {
      var cw = el.clientWidth, sw = el.scrollWidth;
      return cw && sw > cw ? { el: el, k: cw / sw, fs: parseFloat(getComputedStyle(el).fontSize) || 24 } : null;
    });
    m.forEach(function (x) { if (x) x.el.style.fontSize = Math.max(13, Math.floor(x.fs * x.k * 10) / 10) + 'px'; });
  }
  var raf = 0;
  function later() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; fitAll(); }); }
  window.alasFitKpis = fitAll;
  function start() {
    var main = document.querySelector('main') || document.body;
    // Solo cambios de estructura o de pestaña visible; el conteo animado del número
    // (que cambia el texto de .v) no vuelve a medir, así la letra no salta.
    // Cambios de texto (números que cuentan, relojes) no cuentan: solo elementos nuevos
    // o el cambio de apartado / de KPI visible.
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var mu = list[i], tg = mu.target;
        if (mu.type === 'attributes') {
          if (tg.classList && (tg.classList.contains('tab') || tg.classList.contains('kpis'))) { later(); return; }
          continue;
        }
        for (var k = 0; k < mu.addedNodes.length; k++) if (mu.addedNodes[k].nodeType === 1) { later(); return; }
      }
    }).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', later);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
    later();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();

(function () {
  'use strict';
  var gsap = window.gsap;
  if (!gsap) return;
  /* Las entradas en cascada van por el kit (WAAPI, una sola lectura de la
   * página) en vez de que GSAP lea el estilo de cada elemento. */
  var KIT = window.ALASVista && ALASVista.cascada ? ALASVista : null;
  if (KIT && KIT.acelerarGsap) KIT.acelerarGsap(gsap);
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  var calm = function () { return !!(reduce && reduce.matches); };
  var EASE = 'power3.out';
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* Barras de avance: cada tramo crece desde 0 hasta su valor, uno tras otro;
   * la barra grande termina con un brillo que la recorre. */
  var BAR_SEL = '.big, .rpb, .vbar, .pb';
  var MAX_BARS = 24;
  function onScreen(el) { var r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; }
  var shownEl = function (el) { return !!el && !el.closest('section.tab:not(.on)') && el.offsetParent !== null; };
  // Fluidez: primero se MIDE todo (qué se ve) y recién después se ANIMA. Si se
  // alterna medir y mover elemento por elemento, el navegador recalcula la página
  // entera cada vez, y con tablas grandes eso traba el cambio de apartado.
  function visibleBars(list) {
    var out = [];
    for (var i = 0; i < list.length && out.length < MAX_BARS * 2; i++) {
      var bar = list[i];
      if (shownEl(bar) && onScreen(bar)) out.push(bar);
    }
    return out;
  }
  function animateBars(list, delay, force, checked) {
    var n = 0;
    // Solo las barras que están a la vista: las demás ya quedan en su valor.
    (checked ? list : visibleBars(list)).forEach(function (bar) {
      // Cada juego de tramos se anima una vez (los tramos son nuevos en cada cálculo);
      // al volver a un apartado (force) se repite.
      var segs = $$(':scope > i', bar);
      if (!segs.length || (segs[0]._anim && !force)) return;
      segs[0]._anim = true;
      if (++n > MAX_BARS) return;
      var d = (delay || 0) + Math.min(n, 12) * 0.03;
      // Cada barra se destapa de izquierda a derecha con un recorte (clip-path): solo se
      // vuelve a dibujar la barra. Estirarla (scaleX) dentro de una lista con scroll
      // obligaba a recalcular la lista entera.
      var big = bar.classList.contains('big');
      gsap.fromTo(bar, { clipPath: 'inset(0% 100% 0% 0% round 999px)' }, {
        clipPath: 'inset(0% 0% 0% 0% round 999px)', duration: big ? 1.15 : 0.85, ease: big ? 'power3.out' : 'expo.out',
        delay: d, overwrite: true, clearProps: 'clipPath',
      });
      if (big) {
        var sh = bar.querySelector(':scope > .bar-shine');
        if (!sh) { sh = document.createElement('span'); sh.className = 'bar-shine'; sh.setAttribute('aria-hidden', 'true'); bar.appendChild(sh); }
        gsap.fromTo(sh, { xPercent: -110, autoAlpha: 0 }, {
          keyframes: [{ autoAlpha: 1, duration: 0.2 }, { xPercent: 470, duration: 1.1, ease: 'power2.inOut' }, { autoAlpha: 0, duration: 0.2 }],
          delay: d + 0.8,
        });
      }
    });
  }
  function barsIn(root) { return $$(BAR_SEL, root); }

  /* Texto con un importe (ej. "Importe de la carga: 18.016.455.170 Gs"): cuenta hasta el valor. */
  var lastTxt = {};
  var NUM1 = /(\d{1,3}(?:\.\d{3})+|\d+)/;
  function countText(el) {
    if (!el || el._counting || calm()) return;
    var txt = el.textContent, m = NUM1.exec(txt);
    if (!m) return;
    var to = Number(m[1].replace(/\./g, '')), from = lastTxt[el.id] == null ? 0 : lastTxt[el.id];
    lastTxt[el.id] = to;
    if (from === to) return;
    var pre = txt.slice(0, m.index), post = txt.slice(m.index + m[1].length), o = { v: from };
    el._counting = true; // sus propios cambios de texto no vuelven a disparar el conteo
    gsap.to(o, {
      v: to, duration: 1.1, ease: 'power2.out', overwrite: true,
      onUpdate: function () { el.textContent = pre + String(Math.round(o.v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + post; },
      onComplete: function () { el.textContent = txt; setTimeout(function () { el._counting = false; }, 0); },
    });
  }

  /* Pantalla TV: paneles por ruta en cascada y sus primeras filas de clientes. */
  function animatePanels(box, delay, checked) {
    if (!box || (!checked && !shownEl(box))) return;
    box._animAt = performance.now();
    var panels = $$(':scope > .rpn', box);
    if (!panels.length) return;
    gsap.fromTo(panels, { opacity: 0, y: 22, scale: 0.985 }, {
      opacity: 1, y: 0, scale: 1, duration: 0.7, ease: 'expo.out', delay: delay || 0, stagger: 0.06, overwrite: true,
      clearProps: 'opacity,transform',
    });
    panels.forEach(function (pn, i) {
      var rows = $$('.rpl .cr', pn).slice(0, 6);
      // Solo opacidad: mover filas dentro de una lista con scroll la obliga a recalcularse.
      if (rows.length) gsap.fromTo(rows, { opacity: 0 }, {
        opacity: 1, duration: 0.35, ease: 'power2.out', delay: (delay || 0) + 0.12 + i * 0.04, stagger: 0.035,
        clearProps: 'opacity',
      });
    });
  }

  /* ── 1. Entrada de apartado (reemplaza al fade de CSS) ─────────────────── */
  var MAX_ROWS = 18;
  // Filas de una tabla. Cualquier cambio de estilo en una fila (tr) obliga al navegador
  // a reacomodar la tabla entera en cada cuadro: en tablas chicas no se nota y las
  // filas entran de a una; en las grandes se anima el contenedor de la tabla como un
  // solo bloque, que lo mueve la placa de video sin recalcular nada.
  var BIG_TABLE = 40;
  function animateRows(tb, delay, withHead, checked) {
    if (!tb || (!checked && !shownEl(tb))) return;
    tb._animAt = performance.now();
    if (tb.rows.length > BIG_TABLE) {
      var tw = tb.closest('.tw');
      if (tw) gsap.fromTo(tw, { opacity: 0.25, y: 8 }, { opacity: 1, y: 0, duration: 0.4, ease: EASE, delay: delay || 0, overwrite: true, force3D: true, clearProps: 'opacity,transform' });
      return;
    }
    var rows = $$(':scope > tr:not(.sub-row)', tb).slice(0, MAX_ROWS);
    if (rows.length) {
      gsap.fromTo(rows, { opacity: 0 }, {
        opacity: 1, duration: 0.38, ease: 'power2.out', delay: delay || 0, stagger: 0.022, overwrite: true,
        clearProps: 'opacity',
      });
    }
    var head = withHead && tb.parentElement && tb.parentElement.tHead;
    if (head) gsap.fromTo(head, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power2.out', delay: Math.max(0, (delay || 0) - 0.06), clearProps: 'opacity' });
  }
  var shown = null;
  function enter(root) {
    if (!root || calm()) return;
    // Mismo apartado (cambió un filtro o llegaron datos): solo se renuevan los
    // datos, como hacía el fade de antes; la barra de filtros queda quieta.
    var full = root !== shown;
    shown = root;
    // 1) Medir (una sola vez): qué paneles, barras, tablas y selectores se ven.
    var boxes = $$('.rp', root).filter(shownEl);
    var bars = visibleBars(barsIn(root));
    var tbs = $$('.tw table > tbody', root).filter(shownEl);
    var inks = readInks(root);
    if (!full) {
      var data = $$('.kpis > *', root).filter(shownEl);
      // 2) Animar.
      applyInks(inks);
      boxes.forEach(function (bx) { animatePanels(bx, 0, true); });
      animateBars(bars, 0.05, false, true);
      if (data.length) gsap.fromTo(data, { opacity: 0.35, y: 6 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out', stagger: 0.02, overwrite: true, clearProps: 'opacity,transform' });
      // Las tablas no parpadean enteras: solo sus filas vuelven a entrar en cascada.
      tbs.forEach(function (tb) { animateRows(tb, 0, false, true); });
      return;
    }
    var blocks = $$(':scope > *', root).reduce(function (acc, el) {
      // Las filas de KPI y los paneles de la pantalla TV entran de a uno.
      if (el.classList.contains('rp')) return acc;
      if (el.classList.contains('kpis') || el.classList.contains('grid2') || el.classList.contains('grid3')) {
        return acc.concat($$(':scope > *', el));
      }
      acc.push(el);
      return acc;
    }, []).filter(shownEl);
    // 2) Animar.
    applyInks(inks);
    if (!blocks.length) return;
    gsap.killTweensOf(blocks);
    gsap.fromTo(blocks, { opacity: 0, y: 12 }, {
      opacity: 1, y: 0, duration: 0.42, ease: EASE, stagger: { each: 0.03, from: 'start' },
      clearProps: 'opacity,transform',
    });
    boxes.forEach(function (bx) { animatePanels(bx, 0.12, true); });
    animateBars(bars, 0.16, true, true);
    // Cabecera azul y primeras filas de cada tabla visible, en cascada corta.
    tbs.forEach(function (tb) { animateRows(tb, 0.1, true, true); });
  }
  // fadeIn() del módulo se llama al cambiar de apartado y al recalcular.
  window.fadeIn = function (root) { enter(root || document.querySelector('section.tab.on')); };

  /* ── 2. KPI que cuentan ───────────────────────────────────────────────── */
  var lastVal = {};
  var NUM = /^(\D*?)(\d{1,3}(?:\.\d{3})+|\d+)(\s*\D[^\d]*)?$/;
  function countKpis(container) {
    var key = container.id || '';
    $$('.kpi .v', container).forEach(function (el, i) {
      if (el.childElementCount) return;
      var txt = el.textContent.trim();
      var m = NUM.exec(txt);
      if (!m || txt.indexOf(',') >= 0) return;
      var to = Number(m[2].replace(/\./g, ''));
      var k = key + ':' + i;
      var from = lastVal[k] == null ? 0 : lastVal[k];
      lastVal[k] = to;
      if (from === to || calm()) return;
      var dots = m[2].indexOf('.') >= 0;
      var o = { v: from };
      gsap.to(o, {
        v: to, duration: Math.min(1.1, 0.5 + Math.log10(Math.abs(to - from) + 1) * 0.12), ease: 'power2.out',
        onUpdate: function () {
          var n = String(Math.round(o.v));
          el.textContent = m[1] + (dots ? n.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : n) + (m[3] || '');
        },
        onComplete: function () { el.textContent = txt; },
      });
    });
  }

  /* ── 3. Píldora deslizante en los selectores de botones ────────────────── */
  function inkFor(seg) {
    var ink = seg.querySelector(':scope > .seg-ink');
    if (!ink) {
      ink = document.createElement('span');
      ink.className = 'seg-ink';
      ink.setAttribute('aria-hidden', 'true');
      seg.insertBefore(ink, seg.firstChild);
      seg.classList.add('has-ink');
    }
    return ink;
  }
  function placeInk(seg, animate) {
    var on = seg.querySelector('button.on');
    var ink = inkFor(seg);
    if (!on || !on.offsetWidth) { gsap.set(ink, { autoAlpha: 0 }); return; }
    var props = { x: on.offsetLeft, y: on.offsetTop, width: on.offsetWidth, height: on.offsetHeight, autoAlpha: 1 };
    if (animate && !calm() && ink._placed) gsap.to(ink, Object.assign({ duration: 0.42, ease: 'power3.out', overwrite: true }, props));
    else gsap.set(ink, props);
    ink._placed = true;
  }
  // Igual que placeInk(.., false) pero en dos pasadas: medir todos los selectores y después ubicar.
  function readInks(root) {
    return $$('.seg', root || document).map(function (seg) {
      var on = seg.querySelector('button.on');
      return { ink: inkFor(seg), on: !!(on && on.offsetWidth), x: on && on.offsetLeft, y: on && on.offsetTop, w: on && on.offsetWidth, h: on && on.offsetHeight };
    });
  }
  function applyInks(list) {
    list.forEach(function (s) {
      if (!s.on) { gsap.set(s.ink, { autoAlpha: 0 }); return; }
      gsap.set(s.ink, { x: s.x, y: s.y, width: s.w, height: s.h, autoAlpha: 1 });
      s.ink._placed = true;
    });
  }
  function syncInks(root) { applyInks(readInks(root)); }
  $$('.seg').forEach(function (seg) {
    placeInk(seg, false);
    new MutationObserver(function () { placeInk(seg, true); })
      .observe(seg, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  var rz;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { syncInks(); }, 120); });

  /* ── 4. Filas que se despliegan, KPI y menús que aparecen ──────────────── */
  var main = document.querySelector('main');
  if (main) {
    var pending = new Set();
    var flush = 0;
    var bodies = new Set(), boxes = new Set(), bars = new Set(), txts = new Set();
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.target.classList && m.target.classList.contains('kpis')) pending.add(m.target);
        if (m.target.id === 'tvBarT') txts.add(m.target);
        m.addedNodes.forEach(function (n) {
          if (n.nodeType !== 1) return;
          if (n.tagName === 'I' && n.parentElement && n.parentElement.matches(BAR_SEL)) bars.add(n.parentElement);
          else if (n.querySelectorAll) $$(BAR_SEL, n).forEach(function (b) { bars.add(b); });
          if (n.classList.contains('sub-row')) { pending.add(n); return; }
          if (n.classList.contains('rpn') && n.parentElement) { boxes.add(n.parentElement); return; }
          var tbs = n.tagName === 'TBODY' ? [n] : n.tagName === 'TR' ? [n.parentElement] : $$('tbody', n);
          tbs.forEach(function (tb) { if (tb && tb.closest('.tw') && !tb.closest('.sub-row')) bodies.add(tb); });
        });
      });
      if (!flush) flush = requestAnimationFrame(function () {
        flush = 0;
        // Medir primero (qué tablas, paneles y barras se ven) y animar después.
        var tbV = [], bxV = [], now = performance.now();
        bodies.forEach(function (tb) { if (!(tb._animAt && now - tb._animAt < 400) && shownEl(tb)) tbV.push(tb); });
        boxes.forEach(function (bx) { if (!(bx._animAt && now - bx._animAt < 400) && shownEl(bx)) bxV.push(bx); });
        var barV = calm() ? [] : visibleBars(Array.from(bars));
        bodies.clear(); boxes.clear(); bars.clear();
        pending.forEach(function (n) {
          if (n.classList.contains('kpis')) countKpis(n);
          else if (!calm()) {
            var inner = $$(':scope > td > *', n);
            gsap.fromTo(inner, { opacity: 0, y: -6 }, { opacity: 1, y: 0, duration: 0.32, ease: EASE, clearProps: 'opacity,transform' });
          }
        });
        pending.clear();
        // Si la entrada del apartado ya las animó recién, no se repite.
        if (!calm()) {
          tbV.forEach(function (tb) { animateRows(tb, 0, false, true); });
          bxV.forEach(function (bx) { animatePanels(bx, 0, true); });
          animateBars(barV, 0.05, false, true);
        }
        txts.forEach(countText);
        txts.clear();
      });
    }).observe(main, { childList: true, subtree: true });
  }

  /* ── 5. Ventana de detalle, aviso y carga ──────────────────────────────── */
  function onClassAdded(el, cls, fn) {
    if (!el) return;
    var had = el.classList.contains(cls);
    new MutationObserver(function () {
      var has = el.classList.contains(cls);
      if (has && !had) fn();
      had = has;
    }).observe(el, { attributes: true, attributeFilter: ['class'] });
  }
  var mdl = document.getElementById('mdl');
  onClassAdded(mdl, 'on', function () {
    if (calm()) return;
    gsap.fromTo(mdl, { backgroundColor: 'rgba(0,0,0,0)' }, { backgroundColor: 'rgba(0,0,0,0.6)', duration: 0.25, ease: 'power1.out', clearProps: 'backgroundColor' });
    gsap.fromTo(mdl.querySelector('.mbox'), { opacity: 0, y: 20, scale: 0.975 }, { opacity: 1, y: 0, scale: 1, duration: 0.42, ease: EASE, clearProps: 'opacity,transform' });
  });
  // Al activar el Modo TV (pantalla completa) todo el tablero entra de nuevo, en cascada.
  onClassAdded(document.body, 'tv', function () {
    if (calm()) return;
    shown = null;
    setTimeout(function () { enter(document.getElementById('t-tv')); }, 80);
  });
  var toast = document.getElementById('toast');
  onClassAdded(toast, 'on', function () {
    if (calm()) return;
    gsap.fromTo(toast, { xPercent: -50, y: 16, scale: 0.94 }, { xPercent: -50, y: 0, scale: 1, duration: 0.45, ease: 'back.out(2)' });
  });

  /* ── 6. Menú lateral: el ícono responde al clic ─────────────────────────── */
  var nav = document.getElementById('nav');
  if (nav) nav.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || calm()) return;
    var ic = b.querySelector('.nav-btn__ico');
    if (ic) gsap.fromTo(ic, { scale: 0.78 }, { scale: 1, duration: 0.45, ease: 'back.out(3)', clearProps: 'transform' });
  });
  var upd = document.getElementById('btnUpd');
  if (upd) upd.addEventListener('click', function () {
    if (calm()) return;
    var svg = upd.querySelector('svg');
    if (svg) gsap.fromTo(svg, { rotate: 0 }, { rotate: -360, duration: 0.7, ease: 'power2.inOut', clearProps: 'transform' });
  });

  /* ── 7. Entrada inicial ─────────────────────────────────────────────────── */
  function intro() {
    if (calm()) return;
    var aside = document.querySelector('aside');
    var header = document.querySelector('.mainc > header');
    var cabeza = header ? $$(':scope > *, .acts > *', header).filter(function (el) { return !el.classList.contains('acts') && el.type !== 'file'; }) : [];
    if (KIT) {
      if (aside) KIT.cascada([aside], { opacity: 0, x: -18 }, { duration: 0.5, ease: EASE });
      if (aside) KIT.cascada($$('#nav .dp button', aside), { opacity: 0, x: -8 }, { duration: 0.35, delay: 0.12, stagger: 0.025, ease: EASE });
      if (cabeza.length) KIT.cascada(cabeza, { opacity: 0, y: -8 }, { duration: 0.4, delay: 0.08, stagger: 0.04, ease: EASE });
      setTimeout(function () { enter(document.querySelector('section.tab.on')); }, 180);
      return;
    }
    var tl = gsap.timeline({ defaults: { ease: EASE } });
    if (aside) tl.fromTo(aside, { opacity: 0, x: -18 }, { opacity: 1, x: 0, duration: 0.5, clearProps: 'opacity,transform' }, 0);
    if (aside) tl.fromTo($$('#nav .dp button', aside), { opacity: 0, x: -8 }, { opacity: 1, x: 0, duration: 0.35, stagger: 0.025, clearProps: 'opacity,transform' }, 0.12);
    if (cabeza.length) tl.fromTo(cabeza,
      { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.04, clearProps: 'opacity,transform' }, 0.08);
    tl.add(function () { enter(document.querySelector('section.tab.on')); }, 0.18);
  }
  if (document.readyState === 'complete') intro();
  else window.addEventListener('load', intro, { once: true });
})();
