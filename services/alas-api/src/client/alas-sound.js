/* Sonido ALAS (24 dic 2026, pedido del usuario: "un sonido estándar minimalista para todo cuando se aprieta algo").
 * Una sola copia para el launcher y todos los módulos, servida por alas-api en /client/alas-sound.js
 * (la carga alas-client.js; el launcher la carga en src/lib/sound.js).
 *
 * - Sin archivos: los sonidos se arman en el navegador (Web Audio), cortos y bajitos.
 *     tap     botones y enlaces
 *     select  pestañas, opciones, casillas
 *     ok      guardado / listo           error   algo salió mal
 *     notify  aviso
 * - Suena al apretar (pointerdown) botones, enlaces y controles, y con Enter/Espacio sobre ellos.
 *   No suena al escribir, desplazarse, arrastrar ni sobre un <canvas> (el mapa 3D).
 * - Se apaga con data-sound="off" en un elemento (todo lo de adentro queda en silencio)
 *   o en el <script> que carga alas-client.js (todo el módulo).
 * - Arranca siempre encendido. Se apaga con la casilla "Sonido" de Ajustes del launcher
 *   (pedido del usuario, 24 dic 2026). Dentro de un módulo el launcher lo avisa con
 *   postMessage ('alas-launcher:prefs', ver alas-client.js); se recuerda en localStorage.
 *
 *   AlasSound.play('ok')          un sonido a mano
 *   AlasSound.enabled()           ¿está encendido?
 *   AlasSound.setEnabled(false)   apagar (avisa con el evento window 'alas:sound', detail.on)
 */
(function () {
  'use strict';
  if (window.AlasSound) return;

  var VOLUME = 0.55;          // volumen general (los sonidos ya son suaves)
  var MIN_GAP_MS = 45;        // no se apilan sonidos de dos toques seguidos
  var KEY = 'alas.sound';     // 'off' = apagado; cualquier otra cosa (o nada) = encendido
  var on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch (e) {}

  var ctx = null, master = null, last = 0;
  function audio() {
    if (ctx) { if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} } return ctx; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = VOLUME;
      // un pasabajos suave: quita el filo digital del oscilador
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 5200; lp.Q.value = 0.4;
      master.connect(lp); lp.connect(ctx.destination);
    } catch (e) { ctx = null; }
    return ctx;
  }

  // un tono: frecuencia de inicio → final, ataque corto y caída exponencial
  function tone(a, t0, o) {
    var osc = a.createOscillator(), g = a.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t0);
    if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(o.f1, t0 + (o.glide || o.dur * 0.6));
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.gain, t0 + (o.attack || 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + o.dur + 0.02);
  }

  var SOUNDS = {
    tap: function (a, t) { tone(a, t, { f0: 1250, f1: 820, dur: 0.045, gain: 0.07, glide: 0.025 }); },
    select: function (a, t) { tone(a, t, { f0: 980, f1: 720, dur: 0.05, gain: 0.06, glide: 0.03 }); },
    ok: function (a, t) {
      tone(a, t, { f0: 660, dur: 0.09, gain: 0.05, attack: 0.004 });
      tone(a, t + 0.075, { f0: 990, dur: 0.14, gain: 0.05, attack: 0.004 });
    },
    error: function (a, t) { tone(a, t, { type: 'triangle', f0: 300, f1: 210, dur: 0.18, gain: 0.07, attack: 0.004, glide: 0.16 }); },
    notify: function (a, t) {
      tone(a, t, { f0: 880, dur: 0.16, gain: 0.045, attack: 0.004 });
      tone(a, t + 0.11, { f0: 1320, dur: 0.24, gain: 0.04, attack: 0.004 });
    },
  };

  function play(name) {
    if (!on || !SOUNDS[name]) return false;
    var now = Date.now();
    if (now - last < MIN_GAP_MS) return false;
    var a = audio(); if (!a) return false;
    last = now;
    try { SOUNDS[name](a, a.currentTime + 0.005); } catch (e) { return false; }
    return true;
  }

  /* ── qué suena al apretar ── */
  var SELECT = '[role=tab],[role=radio],[role=option],[role=checkbox],[role=switch],[role=menuitemradio],[role=menuitemcheckbox],input[type=checkbox],input[type=radio],select';
  var PRESS = 'button,a[href],summary,label[for],[role=button],[role=link],[role=menuitem],input[type=button],input[type=submit],input[type=reset],' + SELECT;
  function soundFor(target) {
    if (!target || !target.closest) return null;
    var el = target.closest(PRESS);
    if (!el) return null;
    if (el.closest('[data-sound="off"]')) return null;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('fieldset[disabled]')) return null;
    return el.matches(SELECT) ? 'select' : 'tap';
  }
  document.addEventListener('pointerdown', function (e) {
    if (!on || e.button > 0 || !e.isPrimary) return;
    if (e.target && e.target.tagName === 'CANVAS') return;
    var s = soundFor(e.target);
    if (s) play(s);
  }, true);
  document.addEventListener('keydown', function (e) {
    if (!on || e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    var el = document.activeElement;
    if (!el || el === document.body || el.isContentEditable) return;
    var tag = el.tagName;
    if (tag === 'TEXTAREA' || (tag === 'INPUT' && !/^(button|submit|reset|checkbox|radio)$/i.test(el.type))) return;
    var s = soundFor(el);
    if (s) play(s);
  }, true);

  function setEnabled(v) {
    v = !!v;
    try { localStorage.setItem(KEY, v ? 'on' : 'off'); } catch (e) {}
    if (v === on) return;
    on = v;
    try { window.dispatchEvent(new CustomEvent('alas:sound', { detail: { on: on } })); } catch (e) {}
  }

  window.AlasSound = { play: play, enabled: function () { return on; }, setEnabled: setEnabled };
})();
