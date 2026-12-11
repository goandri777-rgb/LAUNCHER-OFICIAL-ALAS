/**
 * module-switch.js — Selector "Items Borrados | Productividad" (arriba al centro)
 *
 * - Se muestra solo cuando la app está abierta (#appMain visible) y se oculta al salir.
 * - "Productividad" carga picking/index.html en un iframe a pantalla completa.
 *   Al ser el mismo origen, Picking toma la sesión SSO de Items Borrados.
 * - El iframe se crea la primera vez que se abre y se conserva (no recarga al volver).
 */
(function () {
  'use strict';

  var KEY = 'ib.moduleSwitch.mode';
  var PICKING_SRC = 'picking/index.html';

  var sw, pill, pane, frame, mode = 'items';

  function readMode() {
    try { return sessionStorage.getItem(KEY) === 'picking' ? 'picking' : 'items'; }
    catch (e) { return 'items'; }
  }
  function saveMode(m) {
    try { sessionStorage.setItem(KEY, m); } catch (e) { /* sin storage: no pasa nada */ }
  }

  /* Ubica el selector en el centro del espacio libre de la topbar de Items Borrados.
     La topbar sigue maquetada debajo del panel de Productividad, así que la posición
     es la misma en los dos modos (no salta al cambiar). */
  function place() {
    if (!sw.classList.contains('is-on')) return;
    var bar   = document.querySelector('#appMain .topbar');
    var left  = bar && bar.querySelector('.topbar-left');
    var right = bar && bar.querySelector('.topbar-right');
    if (!bar || !left || !right) return;
    var rb = bar.getBoundingClientRect();
    if (!rb.width) return;
    var l = left.getBoundingClientRect().right;
    var r = right.getBoundingClientRect().left;
    var gap = r - l;

    // Tres niveles según el espacio: íconos+texto → solo texto → solo íconos
    sw.classList.remove('is-textonly', 'is-compact');
    if (sw.offsetWidth + 24 > gap) {
      sw.classList.add('is-textonly');
      if (sw.offsetWidth + 16 > gap) {
        sw.classList.remove('is-textonly');
        sw.classList.add('is-compact');
      }
    }

    sw.style.left = Math.round(l + gap / 2) + 'px';
    sw.style.top  = Math.round(rb.top + rb.height / 2) + 'px';
    movePill();
  }

  function movePill() {
    var btn = sw.querySelector('[data-mod="' + mode + '"]');
    if (!btn) return;
    pill.style.width = btn.offsetWidth + 'px';
    pill.style.transform = 'translateX(' + btn.offsetLeft + 'px)';
  }

  var paneAnim = null;

  function setMode(m, opts) {
    opts = opts || {};
    mode = m;
    saveMode(m);

    sw.querySelectorAll('.module-switch__btn').forEach(function (b) {
      b.setAttribute('aria-selected', b.getAttribute('data-mod') === m ? 'true' : 'false');
    });
    movePill();

    if (m === 'picking') {
      if (!frame.getAttribute('src')) frame.setAttribute('src', PICKING_SRC);
      pane.classList.add('is-on');
      // WAAPI: el fundido corre en el compositor aunque el iframe esté parseando su JS.
      if (paneAnim) { paneAnim.cancel(); paneAnim = null; }
      pane.style.opacity = '1';
      if (!opts.instant && pane.animate) {
        paneAnim = pane.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' });
      }
    } else if (pane.classList.contains('is-on')) {
      if (paneAnim) { paneAnim.cancel(); paneAnim = null; }
      if (!opts.instant && pane.animate) {
        var out = pane.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'cubic-bezier(0.32, 0, 0.67, 0)', fill: 'forwards' });
        paneAnim = out;
        out.onfinish = function () {
          if (mode === 'items') pane.classList.remove('is-on');
          out.cancel(); if (paneAnim === out) paneAnim = null;
        };
      } else {
        pane.classList.remove('is-on');
      }
    }
  }

  function appVisible() {
    var app = document.getElementById('appMain');
    return !!app && app.style.display !== 'none' && getComputedStyle(app).display !== 'none';
  }

  function sync() {
    if (appVisible()) {
      if (!sw.classList.contains('is-on')) {
        sw.classList.add('is-on', 'no-anim');
        place();
        setMode(readMode(), { instant: true });
        requestAnimationFrame(function () { sw.classList.remove('no-anim'); });
      }
    } else {
      // Logout / sesión cerrada: ocultar todo y volver a Items Borrados
      sw.classList.remove('is-on');
      pane.classList.remove('is-on');
      mode = 'items';
    }
  }

  function init() {
    sw    = document.getElementById('moduleSwitch');
    pane  = document.getElementById('pickingPane');
    frame = document.getElementById('pickingFrame');
    if (!sw || !pane || !frame) return;
    pill = sw.querySelector('.module-switch__pill');

    sw.addEventListener('click', function (e) {
      var btn = e.target.closest('.module-switch__btn');
      if (!btn) return;
      var m = btn.getAttribute('data-mod');
      if (m !== mode) setMode(m);
    });

    // Flechas izquierda/derecha entre las dos opciones
    sw.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      var next = mode === 'items' ? 'picking' : 'items';
      setMode(next);
      var b = sw.querySelector('[data-mod="' + next + '"]');
      if (b) b.focus();
    });

    window.addEventListener('resize', place);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
    // El título de la topbar cambia según la vista (Dashboard, Items, ...): reubicar
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(place);
      document.querySelectorAll('#appMain .topbar, #appMain .topbar-left, #appMain .topbar-right')
        .forEach(function (el) { ro.observe(el); });
    }

    var app = document.getElementById('appMain');
    if (app) new MutationObserver(sync).observe(app, { attributes: true, attributeFilter: ['style', 'class'] });
    sync();
  }

  // Modo TV de Picking (pantalla completa del iframe): el selector no debe quedar flotando.
  // Si el iframe es el elemento en fullscreen, el selector ya no se ve; esto cubre el caso
  // de fullscreen de la página entera.
  document.addEventListener('fullscreenchange', function () {
    if (!sw) return;
    sw.style.visibility = document.fullscreenElement ? 'hidden' : '';
  });

  // Permite que el contenedor sincronice el selector interno cuando Picking está embebido.
  window.ibModuleSwitch = { setMode: function (m) { if (sw) setMode(m); } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
