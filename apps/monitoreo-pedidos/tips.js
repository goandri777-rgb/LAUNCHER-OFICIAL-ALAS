/* Tooltips del módulo (solo presentación: no toca datos ni cálculos).
 *
 * Un único globo, en azul ALAS, con flecha, que aparece al pasar el mouse o con
 * el teclado sobre:
 *  - elementos con data-tip (título), data-tip-sub (detalle) y data-tip-tone
 *    (brand | success | warning | danger);
 *  - elementos con title: el globo reemplaza al cartel gris del navegador
 *    ("A · B · C" se muestra como título A y detalle B, C);
 *  - chips y botones conocidos (Prep, Fáb, Partido, Bloq., Copiar…), con textos
 *    que explican qué significan.
 * En pantallas táctiles no aparece. Con "reducir movimiento" no anima.
 */
(function () {
  'use strict';
  var doc = document;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  var num = function (el) { var m = /(\d+)/.exec(el.textContent || ''); return m ? +m[1] : 0; };
  var plural = function (n, s, p) { return n === 1 ? s : p; };

  /* Textos informativos para chips y botones que no traen su propio tooltip. */
  var AUTO = [
    ['.mini.m-al', function (el) { var n = num(el); return ['Falta preparar · depósito (LDAL)', n + ' ' + plural(n, 'pedido con ítems', 'pedidos con ítems') + ' por preparar y facturar', 'brand']; }],
    ['.mini.m-fa', function (el) {
      var t = (el.textContent || '').trim();
      var late = el.classList.contains('late');
      var sub = /s\/f/.test(t) ? num(el) + ' ' + plural(num(el), 'pedido', 'pedidos') + ' de fábrica sin fecha de producción cargada'
        : 'Fecha estimada de producción: ' + t.replace(/^F[aá]b\s*/i, '') + (/\+$/.test(t) ? ' (y hay ítems sin fecha)' : '');
      return ['Fábrica (LDFA)', sub + (late ? '\nLlega el mismo día de la carga o después' : ''), late ? 'danger' : 'brand'];
    }],
    ['.mini.m-bd', function () { return ['Bloqueado por descuento', 'Lo tiene que autorizar Comercial antes de facturar', 'warning']; }],
    ['.mini.m-sp', function (el) { var n = num(el); return ['Pedido partido', n + ' ' + plural(n, 'pedido con', 'pedidos con') + ' parte facturada y parte pendiente', 'danger']; }],
    ['.mini.m-cr', function () { return ['Bloqueado por crédito', 'Lo tiene que liberar Créditos antes de facturar', 'warning']; }],
    ['.mini.m-dec', function (el) {
      var t = (el.textContent || '').trim();
      return t === 'Listo' ? ['Cliente completo', 'Todo facturado: listo para rutear', 'success'] : ['Decisión registrada', t, 'success'];
    }],
    ['.rpk.wa', function () { return ['Por resolver', 'Clientes incompletos, con una parte ya salida o sin nada listo', 'warning']; }],
    ['.rpk.ok', function () { return ['Completos', 'Todo facturado: listos para rutear', 'success']; }],
    ['.rpk', function () { return ['Clientes de esta ruta', 'Con carga en el período elegido (Hoy, Mañana…)']; }],
    ['.btn.chip[data-ic=copy]', function () { return ['Copiar para Excel', 'Copia lo que se ve, con los filtros aplicados, listo para pegar en Excel']; }],
    ['#prExp', function () { return ['Exportar programación', 'Descarga las fechas de producción cargadas, para respaldo o para compartir']; }],
    ['#prImpB', function () { return ['Importar programación', 'Carga un archivo exportado antes y completa las fechas de producción']; }],
    ['#veOpen', function () { return ['Abrir vendedores', 'Despliega el primer nivel de cada vendedor']; }],
    ['#veOpen2', function () { return ['Abrir hasta zonas', 'Despliega vendedores y sus zonas']; }],
    ['#veClose', function () { return ['Cerrar todo', 'Vuelve a la lista de vendedores plegada']; }],
    ['.btn.more', function () { return ['Mostrar más', 'Agrega más filas a la tabla']; }],
  ];
  var AUTO_SEL = AUTO.map(function (a) { return a[0]; }).join(',');
  var SEL = '[data-tip],[title],' + AUTO_SEL;

  var tip, tTitle, tSub, cur = null, showT = 0, lastHide = 0, anim = null;
  function build() {
    tip = doc.createElement('div');
    tip.className = 'mtip';
    tip.setAttribute('role', 'tooltip');
    tip.id = 'mtip';
    tip.innerHTML = '<div class="mtip-b"><b class="mtip-t"></b><span class="mtip-s"></span></div><i class="mtip-a" aria-hidden="true"></i>';
    doc.body.appendChild(tip);
    tTitle = tip.querySelector('.mtip-t');
    tSub = tip.querySelector('.mtip-s');
  }

  // El cartel gris del navegador se reemplaza: el texto pasa a data-tip-src.
  function adoptTitle(el) {
    var t = el.getAttribute('title');
    if (t == null) return;
    el.removeAttribute('title');
    if (t.trim()) el.setAttribute('data-tip-src', t); else el.removeAttribute('data-tip-src');
  }

  function toneOf(el) {
    var row = el.closest('.cr, tr');
    if (row) {
      if (row.classList.contains('st-YA')) return 'danger';
      if (row.classList.contains('st-INC')) return 'warning';
      if (row.classList.contains('st-OK')) return 'success';
    }
    return '';
  }

  function contentOf(el) {
    if (el.hasAttribute('data-tip')) {
      return [el.getAttribute('data-tip'), el.getAttribute('data-tip-sub') || '', el.getAttribute('data-tip-tone') || ''];
    }
    var src = el.getAttribute('data-tip-src');
    if (src) {
      // Un title igual al texto visible no aporta nada.
      if (src.trim() === (el.textContent || '').trim()) return null;
      var parts = src.split(' · ');
      return [parts[0], parts.slice(1).join('\n'), toneOf(el)];
    }
    for (var i = 0; i < AUTO.length; i++) if (el.matches(AUTO[i][0])) return AUTO[i][1](el);
    return null;
  }

  function place(el) {
    var r = el.getBoundingClientRect();
    var vw = doc.documentElement.clientWidth, vh = doc.documentElement.clientHeight;
    var w = tip.offsetWidth, h = tip.offsetHeight, gap = 10;
    var want = el.getAttribute('data-tip-placement') === 'bottom' ? 'bottom' : 'top';
    var top = want === 'top' ? r.top - h - gap : r.bottom + gap;
    if (want === 'top' && top < 6) { want = 'bottom'; top = r.bottom + gap; }
    else if (want === 'bottom' && top + h > vh - 6) { want = 'top'; top = r.top - h - gap; }
    var cx = r.left + r.width / 2;
    var left = Math.max(8, Math.min(vw - w - 8, cx - w / 2));
    tip.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
    tip.style.setProperty('--ax', Math.max(12, Math.min(w - 12, cx - left)) + 'px');
    tip.setAttribute('data-p', want);
  }

  function show(el) {
    var c = contentOf(el);
    if (!c || !c[0]) return;
    if (!tip) build();
    tTitle.textContent = c[0];
    tSub.textContent = c[1] || '';
    if (c[2]) tip.setAttribute('data-tone', c[2]); else tip.removeAttribute('data-tone');
    tip.classList.add('on');
    place(el);
    el.setAttribute('aria-describedby', 'mtip');
    if (anim) anim.cancel();
    var quick = performance.now() - lastHide < 280;
    if (!(reduce && reduce.matches) && tip.animate) {
      var dy = tip.getAttribute('data-p') === 'top' ? 5 : -5;
      var base = tip.style.transform;
      anim = tip.animate([
        { opacity: 0, transform: base + ' translateY(' + dy + 'px) scale(.96)' },
        { opacity: 1, transform: base },
      ], { duration: quick ? 110 : 190, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'forwards' });
    } else tip.style.opacity = '1';
  }

  function hide() {
    clearTimeout(showT);
    if (cur) cur.removeAttribute('aria-describedby');
    cur = null;
    if (!tip || !tip.classList.contains('on')) return;
    lastHide = performance.now();
    tip.classList.remove('on');
    if (anim) anim.cancel();
    anim = null;
    tip.style.opacity = '0';
  }

  function targetOf(node) {
    var el = node && node.closest ? node.closest(SEL) : null;
    if (!el || el === doc.body || el.closest('.mtip')) return null;
    return el;
  }

  function arm(el, immediate) {
    if (el === cur) return;
    hide();
    adoptTitle(el);
    cur = el;
    var wait = immediate || performance.now() - lastHide < 280 ? 0 : 380;
    showT = setTimeout(function () { if (cur === el && el.isConnected) show(el); }, wait);
  }

  doc.addEventListener('pointerover', function (e) {
    if (e.pointerType === 'touch') return;
    var el = targetOf(e.target);
    if (el) arm(el, false);
    else if (cur && !cur.contains(e.target)) hide();
  }, true);
  doc.addEventListener('pointerout', function (e) {
    if (!cur) return;
    var to = e.relatedTarget;
    if (!to || !cur.contains(to)) {
      var next = targetOf(to);
      if (next !== cur) hide();
    }
  }, true);
  doc.addEventListener('focusin', function (e) {
    var el = targetOf(e.target);
    if (el && el.matches(':focus-visible')) arm(el, true);
  });
  doc.addEventListener('focusout', hide);
  doc.addEventListener('pointerdown', hide, true);
  doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
  window.addEventListener('blur', hide);
})();
