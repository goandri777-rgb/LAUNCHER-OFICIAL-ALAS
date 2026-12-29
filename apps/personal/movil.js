/* ALAS · Personal en el celular (29 dic 2026). Lo comparten las cuatro apps
   (Vacaciones, FOX, BG y Horarios) y trabaja junto con movil.css.
   Solo agrega rótulos para la pantalla angosta: el nombre corto de cada botón
   (data-corto) y el título de la columna en cada celda (data-l), para mostrar las
   tablas como tarjetas. No toca valores, cálculos ni guardado. En la PC no hace nada. */
(function () {
  if (!window.matchMedia || !window.MutationObserver) return;
  var app = (location.pathname.match(/\/(fox|horarios|bg|vacaciones)\//) || [])[1] || 'vacaciones';
  document.documentElement.classList.add('app-' + app);
  var CORTO = {
    'Estibadores FOX': 'FOX', 'Estibadores BG': 'BG', 'Horarios Fábrica': 'Horarios',
    'Planilla diaria': 'Planilla', 'Planilla del día': 'Planilla', 'Planilla de pagos': 'Pagos',
    'Resumen del período': 'Resumen', 'Equipo de fábrica': 'Equipo', 'Configuración': 'Ajustes',
    'Saldos del personal': 'Saldos', 'Ausencias por día': 'Ausencias'
  };
  var TABLAS = {
    fox: '#sheetT,#viewSummary [data-pane="sum"] table,#viewPeople table',
    horarios: '#tbl table', bg: '#nom table,#cfg table,#liq table,.ktable,.kd-t', vacaciones: '.ptable'
  }[app];
  var mq = window.matchMedia('(max-width:640px)'), obs = null, pedido = 0;
  var cada = function (l, f) { Array.prototype.forEach.call(l, f); };
  function corto(b, t) { t = (t || '').trim(); if (t && !b.dataset.corto) b.dataset.corto = CORTO[t] || t; }
  function rotular() {
    pedido = 0;
    cada(document.querySelectorAll('.alas-mod'), function (b) { corto(b, b.getAttribute('aria-label')); });
    cada(document.querySelectorAll('.alas-seg button,.vtabs button'), function (b) {
      var t = ''; cada(b.childNodes, function (n) { if (n.nodeType === 3) t += n.nodeValue; }); corto(b, t);
    });
    cada(document.querySelectorAll(TABLAS), function (t) {
      var th = t.tHead && t.tHead.rows[0]; if (!th) return;
      t.classList.add('m-fichas');
      var tit = [];
      cada(th.cells, function (c) { var x = c.firstElementChild && c.querySelector('small,.ar') ? c.cloneNode(true) : c; if (x !== c) cada(x.querySelectorAll('small,.ar'), function (s) { s.remove(); }); for (var k = 0; k < (c.colSpan || 1); k++) tit.push(x.textContent.trim()); });
      cada(t.rows, function (f) {
        if (f === th || f.dataset.rot) return; f.dataset.rot = '1';
        var i = 0;
        cada(f.cells, function (c) {
          var n = c.colSpan || 1, v = c.textContent.trim();
          if (n === 1 && tit[i]) c.dataset.l = tit[i];
          if (!c.children.length && (v === '' || v === '—')) c.classList.add('m-vacia');
          i += n;
        });
      });
    });
  }
  function pedir() { if (!pedido) pedido = requestAnimationFrame(rotular); }
  function aplicar() {
    if (mq.matches && !obs) { obs = new MutationObserver(pedir); obs.observe(document.body, { childList: true, subtree: true }); pedir(); }
    else if (!mq.matches && obs) { obs.disconnect(); obs = null; }
  }
  if (mq.addEventListener) mq.addEventListener('change', aplicar); else if (mq.addListener) mq.addListener(aplicar);
  aplicar();
})();
