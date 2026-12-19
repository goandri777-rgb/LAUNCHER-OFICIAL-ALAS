/* Animaciones del módulo (GSAP). Solo presentación: no toca datos ni cálculos.
 *
 * - Entrada de cada apartado: tarjetas, filtros y primeras filas en cascada.
 * - KPI: el número cuenta hasta su valor (desde el valor anterior).
 * - Selectores de botones (Almacén, Hoy/Mañana…): píldora azul que se desliza.
 * - Fila que se despliega, ventana de detalle, aviso y menú: entradas suaves.
 * Con "reducir movimiento" del sistema no anima nada. Si GSAP no cargó, el
 * módulo sigue igual que antes.
 */
(function () {
  'use strict';
  var gsap = window.gsap;
  if (!gsap) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  var calm = function () { return !!(reduce && reduce.matches); };
  var EASE = 'power3.out';
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ── 1. Entrada de apartado (reemplaza al fade de CSS) ─────────────────── */
  var MAX_ROWS = 18;
  var shown = null;
  function enter(root) {
    if (!root || calm()) return;
    // Mismo apartado (cambió un filtro o llegaron datos): solo se renuevan los
    // datos, como hacía el fade de antes; la barra de filtros queda quieta.
    var full = root !== shown;
    shown = root;
    if (!full) {
      var data = $$('.tw, .kpis > *, .rp > *', root).filter(function (el) { return el.offsetParent !== null; });
      if (data.length) gsap.fromTo(data, { autoAlpha: 0.35, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.35, ease: 'power2.out', stagger: 0.02, overwrite: true, clearProps: 'opacity,visibility,transform' });
      syncInks(root);
      return;
    }
    var blocks = $$(':scope > *', root).reduce(function (acc, el) {
      // Las filas de KPI y los paneles de la pantalla TV entran de a uno.
      if (el.classList.contains('kpis') || el.classList.contains('rp') || el.classList.contains('grid2') || el.classList.contains('grid3')) {
        return acc.concat($$(':scope > *', el));
      }
      acc.push(el);
      return acc;
    }, []).filter(function (el) { return el.offsetParent !== null; });
    if (!blocks.length) return;
    gsap.killTweensOf(blocks);
    gsap.fromTo(blocks, { autoAlpha: 0, y: 16 }, {
      autoAlpha: 1, y: 0, duration: 0.5, ease: EASE, stagger: { each: 0.04, from: 'start' },
      clearProps: 'opacity,visibility,transform',
    });
    // Primeras filas de cada tabla visible, en cascada corta.
    $$('.tw table > tbody', root).forEach(function (tb) {
      var rows = $$(':scope > tr:not(.sub-row)', tb).slice(0, MAX_ROWS);
      if (!rows.length) return;
      gsap.fromTo(rows, { autoAlpha: 0, y: 6 }, {
        autoAlpha: 1, y: 0, duration: 0.35, ease: 'power2.out', delay: 0.12, stagger: 0.018,
        clearProps: 'opacity,visibility,transform',
      });
    });
    syncInks(root);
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
  function syncInks(root) { $$('.seg', root || document).forEach(function (s) { placeInk(s, false); }); }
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
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.target.classList && m.target.classList.contains('kpis')) pending.add(m.target);
        m.addedNodes.forEach(function (n) {
          if (n.nodeType === 1 && n.classList.contains('sub-row')) pending.add(n);
        });
      });
      if (!flush) flush = requestAnimationFrame(function () {
        flush = 0;
        pending.forEach(function (n) {
          if (n.classList.contains('kpis')) countKpis(n);
          else if (!calm()) {
            var inner = $$(':scope > td > *', n);
            gsap.fromTo(inner, { autoAlpha: 0, y: -6 }, { autoAlpha: 1, y: 0, duration: 0.32, ease: EASE, clearProps: 'opacity,visibility,transform' });
          }
        });
        pending.clear();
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
    gsap.fromTo(mdl.querySelector('.mbox'), { autoAlpha: 0, y: 20, scale: 0.975 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.42, ease: EASE, clearProps: 'opacity,visibility,transform' });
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
    var tl = gsap.timeline({ defaults: { ease: EASE } });
    var aside = document.querySelector('aside');
    var header = document.querySelector('.mainc > header');
    if (aside) tl.fromTo(aside, { autoAlpha: 0, x: -18 }, { autoAlpha: 1, x: 0, duration: 0.5, clearProps: 'opacity,visibility,transform' }, 0);
    if (aside) tl.fromTo($$('#nav .dp button', aside), { autoAlpha: 0, x: -8 }, { autoAlpha: 1, x: 0, duration: 0.35, stagger: 0.025, clearProps: 'opacity,visibility,transform' }, 0.12);
    if (header) tl.fromTo($$(':scope > *, .acts > *', header).filter(function (el) { return !el.classList.contains('acts') && el.type !== 'file'; }),
      { autoAlpha: 0, y: -8 }, { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.04, clearProps: 'opacity,visibility,transform' }, 0.08);
    tl.add(function () { enter(document.querySelector('section.tab.on')); }, 0.18);
  }
  if (document.readyState === 'complete') intro();
  else window.addEventListener('load', intro, { once: true });
})();
