/* ALAS · Inventario en el celular (29 dic 2026), junto con movil.css.
   Copia el título de cada columna en la celda (data-l) para mostrar las tablas
   como fichas. No toca valores ni guardado. En la PC no hace nada. */
(function () {
  if (!window.matchMedia || !window.MutationObserver) return;
  var mq = window.matchMedia('(max-width:640px)'), obs = null, pedido = 0;
  var cada = function (l, f) { Array.prototype.forEach.call(l, f); };
  function rotular() {
    pedido = 0;
    cada(document.querySelectorAll('.inv-table,.ci-st'), function (t) {
      var th = t.tHead && t.tHead.rows[0]; if (!th) return;
      t.classList.add('m-fichas');
      cada(t.rows, function (f) {
        if (f === th || f.dataset.rot) return; f.dataset.rot = '1';
        if (f.cells.length !== th.cells.length) return;
        cada(f.cells, function (c, i) {
          var l = th.cells[i].textContent.trim(), v = c.textContent.trim();
          if (l) c.dataset.l = l;
          if ((v === '' || v === '—') && !c.querySelector('button,input,svg')) c.classList.add('m-vacia');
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
