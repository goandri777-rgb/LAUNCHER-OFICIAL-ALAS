/* ALAS · Monitoreo en el celular (29 dic 2026). Trabaja con movil.css y solo actúa en
   pantallas angostas: arma el menú de abajo con "Más", pliega los filtros de cada vista y
   copia el título de cada columna en su celda (data-l) para mostrar las tablas como fichas.
   No toca datos, cálculos ni guardado. En la PC no hace nada. */
(function () {
  if (!window.matchMedia || !window.MutationObserver) return;
  var mq = window.matchMedia('(max-width:640px)');
  var CORTO = { tv: 'Cargas', ru: 'Rutas', cl: 'Clientes', sp: 'Partidos', ve: 'Vendedores', pc: 'Por cliente', pm: 'Materiales', sc: 'Escanear', bl: 'Bloqueados', pr: 'Producción', re: 'Repartos', rp: 'Repartidores', pl: 'Plan' };
  var FIJOS = { tv: 1, cl: 1, sc: 1, re: 1 };
  var cada = function (l, f) { Array.prototype.forEach.call(l, f); };
  var aside = document.querySelector('aside'), dp = document.querySelector('#nav .dp'), h1 = document.querySelector('header h1');
  if (!aside || !dp || !h1) return;
  var obs = null, pedido = 0, armado = false, mas, velo;

  function abrir(si) { aside.classList.toggle('m-abierto', si); velo.classList.toggle('on', si); mas.setAttribute('aria-expanded', String(si)); }
  function nombre(b) { var l = b.querySelector('.nav-btn__lbl'); return l ? l.textContent.trim() : ''; }
  function marcar() {
    var b = dp.querySelector('button.on[data-t]'); if (!b) return;
    var t = b.dataset.t === 'tv' ? 'Cargas del día' : nombre(b);
    if (h1.dataset.sec !== t) h1.dataset.sec = t;
    mas.classList.toggle('on', !FIJOS[b.dataset.t]);
  }
  function armar() {
    if (armado) return; armado = true;
    cada(dp.querySelectorAll('button[data-t]'), function (b) { b.dataset.corto = CORTO[b.dataset.t] || nombre(b); if (FIJOS[b.dataset.t]) b.classList.add('m-fijo'); });
    mas = document.createElement('button'); mas.type = 'button'; mas.className = 'm-mas m-fijo'; mas.dataset.corto = 'Más';
    mas.setAttribute('aria-label', 'Más secciones'); mas.setAttribute('aria-expanded', 'false');
    mas.innerHTML = '<span class="nav-btn__ico"><svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1.6"/><rect x="14" y="4" width="6" height="6" rx="1.6"/><rect x="4" y="14" width="6" height="6" rx="1.6"/><path d="M17 14v6M14 17h6"/></svg></span>';
    dp.appendChild(mas);
    velo = document.createElement('div'); velo.className = 'm-velo'; aside.parentNode.insertBefore(velo, aside);
    mas.addEventListener('click', function (e) { e.stopPropagation(); abrir(!aside.classList.contains('m-abierto')); });
    velo.addEventListener('click', function () { abrir(false); });
    aside.addEventListener('click', function (e) { if (e.target.closest('[data-t],.sb-upd')) { abrir(false); if (mq.matches && e.target.closest('[data-t]')) window.scrollTo(0, 0); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') abrir(false); });
    new MutationObserver(marcar).observe(dp, { subtree: true, attributes: true, attributeFilter: ['class'] }); marcar();
    cada(document.querySelectorAll('.filters'), function (f) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'm-fil'; b.setAttribute('aria-expanded', 'false');
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg><span>Más filtros</span><b hidden></b>';
      f.parentNode.insertBefore(b, f.nextSibling);
      b.addEventListener('click', function () { var si = f.classList.toggle('m-on'); b.setAttribute('aria-expanded', String(si)); b.children[1].textContent = si ? 'Ocultar filtros' : 'Más filtros'; });
      var contar = function () {
        var n = f.querySelectorAll('.msb.act,.fck input:checked').length;
        cada(f.querySelectorAll('select'), function (s) { if (s.selectedIndex > 0) n++; });
        cada(f.querySelectorAll('input[type=date]'), function (s) { if (s.value) n++; });
        var c = b.lastElementChild; c.hidden = !n; if (c.textContent !== String(n)) c.textContent = n;
      };
      f.addEventListener('change', function () { setTimeout(contar, 0); }); f.addEventListener('click', function () { setTimeout(contar, 0); });
      new MutationObserver(contar).observe(f, { childList: true });
    });
  }
  function rotular() {
    pedido = 0;
    cada(document.querySelectorAll('main table,#mTb'), function (t) {
      var th = t.tHead && t.tHead.rows[0]; if (!th) return;
      if (!t.classList.contains('m-fichas')) t.classList.add('m-fichas');
      var tit = null;
      cada(t.rows, function (f) {
        if (f === th || f.dataset.rot || f.closest('table') !== t) return; f.dataset.rot = '1';
        if (!tit) { tit = []; cada(th.cells, function (c) { for (var k = 0; k < (c.colSpan || 1); k++) tit.push(c.textContent.replace(/[▲▼↑↓]/g, '').trim()); }); }
        var i = 0;
        cada(f.cells, function (c) {
          var n = c.colSpan || 1, v = c.textContent.trim();
          if (n === 1 && tit[i]) c.dataset.l = tit[i];
          if ((v === '' || v === '·' || v === '—') && !c.querySelector('input,select,button,svg,i[style]')) c.classList.add('m-vacia');
          if (c.querySelector('.tog') && v.length < 3) c.classList.add('m-tog');
          if (c.querySelector('ul,select,input,.vbar')) c.classList.add('m-ancha');
          i += n;
        });
      });
    });
  }
  function pedir() { if (!pedido) pedido = requestAnimationFrame(rotular); }
  function aplicar() {
    if (mq.matches && !obs) { armar(); obs = new MutationObserver(pedir); obs.observe(document.body, { childList: true, subtree: true }); pedir(); }
    else if (!mq.matches && obs) { obs.disconnect(); obs = null; abrir(false); }
  }
  if (mq.addEventListener) mq.addEventListener('change', aplicar); else if (mq.addListener) mq.addListener(aplicar);
  aplicar();
})();
