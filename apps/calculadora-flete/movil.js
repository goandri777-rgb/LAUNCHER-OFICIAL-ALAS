/* ALAS · celular (29 dic 2026): en pantallas angostas las tablas se muestran como
   tarjetas (movil.css). Acá solo se copia el título de cada columna en su celda
   (data-l) para que la tarjeta pueda rotular el dato. No toca valores ni cálculos;
   en la PC no hace nada. */
(function () {
  if (!window.matchMedia || !window.MutationObserver) return;
  var mq = window.matchMedia('(max-width:640px)');
  var TABLAS = '.gstat-tbl,.sal-tbl,.rrd-tbl,.ci-btbl,.zt-tbl,.fac-ledger,.facd-tbl,.msl-tbl,#clientesTable';
  var obs = null, pedido = 0;
  function rotular() {
    pedido = 0;
    document.querySelectorAll(TABLAS).forEach(function (t) {
      var th = t.tHead && t.tHead.rows[0];
      if (!th) return;
      var titulos = [];
      Array.prototype.forEach.call(th.cells, function (c) { for (var k = 0; k < (c.colSpan || 1); k++) titulos.push(c.textContent.trim()); });
      Array.prototype.forEach.call(t.rows, function (f) {
        if (f === th || f.dataset.rot) return;
        f.dataset.rot = '1';
        var i = 0;
        Array.prototype.forEach.call(f.cells, function (c) { var n = c.colSpan || 1; if (n === 1 && titulos[i]) c.dataset.l = titulos[i]; i += n; });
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
