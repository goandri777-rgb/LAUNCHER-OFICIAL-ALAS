/* ============================================================
 * app.js — Pedidos en tiempo y forma (OTIF) · ALAS
 * ------------------------------------------------------------
 * Shell del ecosistema + pantalla Resumen (estilo Facturación /
 * Estadísticas de Flete) con animaciones GSAP.
 * Datos: vista otif_v_pedidos (1 fila por pedido) + config.
 * Carga: el admin sube el Excel de SAP tal cual (otif-import.js).
 * ============================================================ */
(function () {
  'use strict';

  /* ── Helpers ── */
  function q(s, r) { return (r || document).querySelector(s); }
  function qa(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var nf = function (n, d) { return (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('es-PY', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); };
  var pf = function (n, d) { return (n == null || isNaN(n)) ? '—' : nf(n, d == null ? 1 : d) + '%'; };
  var gs = function (n) { return 'Gs. ' + nf(Math.round(n || 0)); };   // montos completos, sin abreviar
  // Tiempo en HORARIO LABORAL, en palabras: 1 día = 1 jornada (L–V 07:15–17:00, sáb 07:15–11:30).
  // 0,03 → '18 min' · 0,43 → '4 h 12 min' · 2,38 → '2 días 4 h'
  function tiempo(j, corto) {
    if (j == null || isNaN(j)) return '—';
    var J = (CALC && CALC.jornada) || 585, m = Math.round(Math.abs(j) * J), sg = j < 0 ? '-' : '';
    if (m < 1) return corto ? '0 min' : 'menos de 1 min';
    if (m < 60) return sg + m + ' min';
    if (m < J) { var h = Math.floor(m / 60), mm = m % 60; return sg + h + ' h' + (mm ? ' ' + mm + ' min' : ''); }
    var d = Math.floor(m / J), r = Math.round((m - d * J) / 60);
    if (r * 60 >= J) { d++; r = 0; }
    return sg + d + (corto ? ' d' : (d === 1 ? ' día' : ' días')) + (r ? ' ' + r + ' h' : '');
  }
  function horarioTxt() {
    var d = (CFG && CFG.calendario && CFG.calendario.dias) || [], hm = function (m) { return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
    var lv = d[1], sa = d[6];
    return (lv ? 'L–V ' + hm(lv[0]) + '–' + hm(lv[1]) : '') + (sa ? ', sáb ' + hm(sa[0]) + '–' + hm(sa[1]) : '');
  }
  function plazo(v) { return v == null ? '—' : nf(v, v % 1 ? 1 : 0) + (v === 1 ? ' día' : ' días'); }
  var jd = function (n) { return tiempo(n); };
  var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  var GS = !!window.gsap;

  function animCount(node, to, fmtFn, dur) {
    if (!node) return;
    if (!GS || to == null || isNaN(to)) { node.textContent = fmtFn(to); return; }
    if (node._ct) node._ct.kill();
    var o = { v: 0 };
    node._ct = gsap.to(o, { v: to, duration: dur || 1, ease: 'power2.out', onUpdate: function () { node.textContent = fmtFn(o.v); }, onComplete: function () { node.textContent = fmtFn(to); } });
  }
  var _toast = null;
  function toast(msg, err) {
    if (_toast) { var v = _toast; _toast = null; if (window.gsap) gsap.to(v, { opacity: 0, y: -10, duration: .18, ease: 'power1.in', onComplete: function () { v.remove(); } }); else v.remove(); }
    var ico = err ? '<path d="M12 8v5M12 16.5h.01"/><circle cx="12" cy="12" r="9"/>' : '<path d="M5 12.5l4.2 4.2L19 7"/>';
    var t = el('<div class="ntf' + (err ? ' ntf--err' : '') + '" role="status"><span class="ntf__i"><svg fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">' + ico + '</svg></span><span class="ntf__t">' + esc(msg) + '</span><i class="ntf__bar"></i></div>');
    document.body.appendChild(t); _toast = t;
    var dur = 2.8;
    if (!window.gsap) { setTimeout(function () { t.remove(); }, dur * 1000); return; }
    gsap.fromTo(t, { opacity: 0, y: -18, scale: .96 }, { opacity: 1, y: 0, scale: 1, duration: .45, ease: 'back.out(1.8)' });
    gsap.fromTo(q('.ntf__i', t), { scale: 0, rotation: -40 }, { scale: 1, rotation: 0, duration: .45, delay: .1, ease: 'back.out(2.6)' });
    gsap.fromTo(q('.ntf__bar', t), { scaleX: 1 }, { scaleX: 0, duration: dur, ease: 'none', transformOrigin: '0% 50%' });
    gsap.to(t, { opacity: 0, y: -12, scale: .97, duration: .3, delay: dur, ease: 'power2.in', onComplete: function () { t.remove(); if (_toast === t) _toast = null; } });
  }

  // Barra minimalista 0→100 % en el centro mientras se recalcula (tarea asíncrona con avance)
  function conProgreso(titulo, tarea) {
    var body = q('#otBody');
    var rc = body ? body.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    var ov = el('<div class="pg-ov"><div class="pg-c"><div class="pg-h"><span>' + esc(titulo) + '</span><b><em>0</em>%</b></div><div class="pg-bar"><i><s></s></i></div></div></div>');
    ov.style.left = rc.left + 'px'; ov.style.top = Math.max(rc.top, 0) + 'px'; ov.style.width = rc.width + 'px'; ov.style.height = Math.min(rc.height, innerHeight - Math.max(rc.top, 0)) + 'px';
    document.body.appendChild(ov);
    var bar = q('.pg-bar i', ov), num = q('.pg-h em', ov), st = { v: 0 }, tw = null, brillo = null;
    var pintar = function () { bar.style.width = st.v.toFixed(2) + '%'; num.textContent = Math.round(st.v); };
    var ir = function (p, d) { if (!window.gsap) { st.v = p; pintar(); return; } if (tw) tw.kill(); tw = gsap.to(st, { v: Math.max(st.v, p), duration: d || .25, ease: 'power2.out', onUpdate: pintar }); };
    if (window.gsap) {
      if (body) gsap.to(body, { opacity: .3, filter: 'blur(2px)', duration: .2, ease: 'power1.out' });
      gsap.fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .2 });
      gsap.fromTo(q('.pg-c', ov), { opacity: 0, y: 12, scale: .96 }, { opacity: 1, y: 0, scale: 1, duration: .4, ease: 'back.out(1.8)' });
      brillo = gsap.fromTo(q('.pg-bar s', ov), { xPercent: -120 }, { xPercent: 320, duration: 1.2, ease: 'power1.inOut', repeat: -1 });
    }
    var t0 = performance.now();
    return Promise.resolve().then(function () { return tarea(function (fr) { ir(fr * 96); }); }).then(function () {
      return new Promise(function (ok) { setTimeout(ok, Math.max(0, 450 - (performance.now() - t0))); });
    }).then(function () {
      ir(100, .3);
      return new Promise(function (ok) { setTimeout(ok, 320); });
    }).then(function () {
      if (!window.gsap) { ov.remove(); return; }
      gsap.to(q('.pg-c', ov), { opacity: 0, y: -8, scale: .98, duration: .22, ease: 'power2.in' });
      gsap.to(ov, { opacity: 0, duration: .25, delay: .05, onComplete: function () { if (brillo) brillo.kill(); ov.remove(); } });
      if (body) gsap.fromTo(body, { opacity: .3, filter: 'blur(2px)' }, { opacity: 1, filter: 'blur(0px)', duration: .4, ease: 'power2.out', clearProps: 'opacity,filter' });
    });
  }

  // Cambio de filtro: anillo de carga sobre el contenido mientras se recalcula; después entra la página nueva
  var _filtrando = false;
  function conCarga(fn) {
    var body = q('#otBody');
    if (!body || !window.gsap) { fn(); return; }
    if (_filtrando) { fn(); return; }
    _filtrando = true;
    var rc = body.getBoundingClientRect();
    var ov = el('<div class="fl-ov"><div class="fl-spin"><svg viewBox="0 0 48 48"><circle class="bg" cx="24" cy="24" r="19"/><circle class="fg" cx="24" cy="24" r="19"/></svg></div></div>');
    ov.style.left = rc.left + 'px'; ov.style.top = Math.max(rc.top, 0) + 'px'; ov.style.width = rc.width + 'px'; ov.style.height = Math.min(rc.height, window.innerHeight - Math.max(rc.top, 0)) + 'px';
    document.body.appendChild(ov);
    var giro = gsap.to(q('svg', ov), { rotation: 360, duration: .9, ease: 'none', repeat: -1, transformOrigin: '50% 50%' });
    gsap.fromTo(q('.fg', ov), { strokeDashoffset: 100 }, { strokeDashoffset: 30, duration: .9, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    gsap.to(body, { opacity: .35, filter: 'blur(1.5px)', duration: .18, ease: 'power1.out' });
    gsap.fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .18 });
    gsap.fromTo(q('.fl-spin', ov), { scale: .6 }, { scale: 1, duration: .35, ease: 'back.out(2.2)' });
    var t0 = performance.now();
    // dos cuadros para que el anillo se pinte antes del cálculo
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      try { fn(); } catch (e) { console.error(e); }
      var espera = Math.max(0, 380 - (performance.now() - t0));
      setTimeout(function () {
        gsap.to(q('.fl-spin', ov), { scale: .6, opacity: 0, duration: .2, ease: 'power2.in' });
        gsap.to(ov, { opacity: 0, duration: .25, delay: .05, onComplete: function () { giro.kill(); ov.remove(); _filtrando = false; } });
        gsap.fromTo(body, { opacity: .35, filter: 'blur(1.5px)' }, { opacity: 1, filter: 'blur(0px)', duration: .35, ease: 'power2.out', clearProps: 'opacity,filter' });
      }, espera);
    }); });
  }

  var IC = {
    upload: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>',
    refresh: '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></svg>',
    grid: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/></svg>',
    deposito: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V9.5l7-4 7 4V21"/><path d="M9 21v-6h6v6"/><path d="M9 11.5h6"/></svg>',
    fabrica: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M4 21V11l5 3V11l5 3V8l5 3v10"/><path d="M8 21v-4h3v4"/></svg>',
    empty: '<svg fill="none" stroke="currentColor" stroke-width="1.4" viewBox="0 0 24 24"><path d="M3 3v18h18"/><path d="M7 14l3-3 3 2 4-6"/></svg>',
    soon: '<svg fill="none" stroke="currentColor" stroke-width="1.4" viewBox="0 0 24 24" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    clock: '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2"/></svg>'
  };

  /* ── Íconos de etapas, motivos y zonas ── */
  var SV = function (p) { return '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>'; };
  var STG_ICO = {
    lib: SV('<rect x="5" y="3.5" width="14" height="18" rx="2"/><path d="M9 3.5h6v3H9zM9 11h6M9 15h4"/>'),
    pre: SV('<path d="M3.5 8L12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="M3.5 8L12 12.5 20.5 8M12 12.5v8"/>'),
    fac: SV('<path d="M6 2.5h12v19l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
    tra: SV('<path d="M2.5 6.5h11v9h-11zM13.5 9.5h4l3 3v3h-7z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>'),
    rep: SV('<path d="M3.5 11L12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M9.5 15l2 2 3.5-4"/>')
  };
  var ZONA_ICO = {
    Capital: SV('<path d="M3 21h18M5 21V8l5-3v16M10 21V3l9 4v14"/><path d="M13 9h3M13 13h3M13 17h3"/>'),
    Interior: SV('<path d="M4 20L9 4M20 20L15 4M12 6v2M12 11v2M12 16v2"/>')
  };
  function motivoIco(m) {
    var t = String(m || '').toLowerCase();
    if (/cuenta/.test(t)) return SV('<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6.5 15h4"/>');
    if (/stock/.test(t)) return SV('<path d="M3.5 8L12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="M9 10l6 6M15 10l-6 6"/>');
    if (/retirad/.test(t)) return SV('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>');
    if (/facturad/.test(t)) return SV('<path d="M6 2.5h12v19l-3-2-3 2-3-2-3 2z"/><path d="M9 9h6M9 13h6"/>');
    if (/desiste/.test(t)) return SV('<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16.5 9.5l4 4M20.5 9.5l-4 4"/>');
    if (/mal cargado|error/.test(t)) return SV('<path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/><path d="M12 9v4M12 17h.01"/>');
    if (/borrar/.test(t)) return SV('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>');
    if (/duplicad/.test(t)) return SV('<rect x="8" y="8" width="12.5" height="12.5" rx="2"/><path d="M15.5 8V5a1.5 1.5 0 00-1.5-1.5H5A1.5 1.5 0 003.5 5v9A1.5 1.5 0 005 15.5h3"/>');
    return SV('<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.5a2.5 2.5 0 015 .5c0 1.7-2.5 2-2.5 3.5M12 17h.01"/>');
  }
  // Estado respecto de la meta: en meta / cerca (hasta 10 pts abajo) / lejos
  function estadoMeta(p, meta) {
    if (p == null || isNaN(p)) return { c: 'na', t: 'Sin datos' };
    if (p >= meta) return { c: 'ok', t: 'Cumple la meta' };
    if (p >= meta - 10) return { c: 'warn', t: 'Cerca de la meta' };
    return { c: 'bad', t: 'Por debajo de la meta' };
  }
  function chipEstado(p, meta) { var e = estadoMeta(p, meta); return '<span class="st-meta ' + e.c + '"><i></i>' + e.t + ' <small>' + pf(meta, 0) + '</small></span>'; }
  var IC_META = '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>';
  function chipFaltan(f, meta, corto) { return f === 0 ? '<span class="meta ok">' + IC_META + 'Meta alcanzada</span>' : '<span class="meta gap" title="' + nf(f) + ' pedidos para alcanzar el ' + pf(meta, 0) + '">' + IC_META + '<b>' + nf(f) + '</b>' + (corto ? ' para el ' : ' pedidos para alcanzar el ') + pf(meta, 0) + '</span>'; }

  /* ── Estado ── */
  var DB = window.__otifDB;
  var CFG = null, CALC = null, IMPORTS = [], MONTHS = [], CUR = null;
  var ROWS = [], EVS = [], MOTIVOS = [], SIN_CERRAR = [];
  var SCOPE = 'tot', VIEW = 'resumen';
  var TRAMOS = [
    ['lib', 'Liberación del pedido', 'carga → entrega creada', '#9FC9EC'],
    ['pre', 'Preparación', 'entrega creada → control', '#5FA3DD'],
    ['fac', 'Facturación', 'control → factura', '#2F7FC6'],
    ['tra', 'Espera de transporte', 'factura → asignación de transporte', '#0B5F8D'],
    ['rep', 'Reparto', 'transporte → entrega al cliente', '#0A4578']
  ];

  // SAP corta los motivos de rechazo a 20 caracteres
  var MOTIVO_TXT = {
    'Cliente desiste de l': 'Cliente desiste de la compra', 'Facturado en otro Pe': 'Facturado en otro pedido',
    'Error código de clie': 'Error en código de cliente', 'Borrar uno o más ite': 'Borrar uno o más ítems'
  };
  function motivoTxt(m) { return m ? (MOTIVO_TXT[m] || m) : 'Sin motivo en SAP (pendiente)'; }

  function isAdmin() { var c = window.AlasAuthClient, r = c && c.getRole ? String(c.getRole() || '').toLowerCase() : ''; return r === 'admin' || r === 'supervisor'; }
  function userName() { var c = window.AlasAuthClient; return c && c.getCurrentUser ? c.getCurrentUser() : null; }

  /* ── Datos ── */
  function rangoMes(ym) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7), ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
    return [ym + '-01T00:00:00-03:00', ny + '-' + pad(nm) + '-01T00:00:00-03:00'];
  }
  function mesesEntre(d1, d2) {
    var out = [], y = +d1.slice(0, 4), m = +d1.slice(5, 7), y2 = +d2.slice(0, 4), m2 = +d2.slice(5, 7);
    while (y < y2 || (y === y2 && m <= m2)) { out.push(y + '-' + pad(m)); m++; if (m > 12) { m = 1; y++; } }
    return out;
  }
  // Trae todas las filas de a 1000 (límite de Supabase), 4 páginas en paralelo y en orden
  async function paginar(build, alPag) {
    var out = [], PAGE = 1000, PAR = 4;
    var pagina = function (off, intento) {
      intento = intento || 0;
      return build().range(off, off + PAGE - 1).then(function (r) {
        if (r.error) {
          var reintentar = intento < 3 && (r.error.code === '57014' || !r.error.code || /fetch|network|timeout/i.test(r.error.message || ''));
          if (reintentar) return new Promise(function (ok) { setTimeout(ok, 400 * (intento + 1)); }).then(function () { return pagina(off, intento + 1); });
          throw r.error;
        }
        if (alPag) alPag((r.data || []).length);
        return r.data || [];
      });
    };
    var primera = await pagina(0);
    out = primera;
    if (primera.length < PAGE) return out;
    for (var off = PAGE; ; off += PAGE * PAR) {
      var lote = [];
      for (var k = 0; k < PAR; k++) lote.push(pagina(off + k * PAGE));
      var res = await Promise.all(lote), corta = false;
      for (var j = 0; j < res.length && !corta; j++) { out = out.concat(res[j]); if (res[j].length < PAGE) corta = true; }
      if (corta) break;
    }
    return out;
  }
  // Pedidos de la vista para [d1, d2) en tramos de 1 día (4 en paralelo), en orden de fecha y pedido
  async function pedidosRango(d1, d2, alPag) {
    if (COLS_PRI) {
      try { return await pedidosRangoCols(d1, d2, alPag, COLS + ',ts_entrega_primera'); }
      catch (e) {
        // La vista todavía no tiene la columna (falta correr otif_views.sql): se sigue sin "1ª entrega"
        if (e && (e.code === '42703' || /ts_entrega_primera/.test(e.message || ''))) { COLS_PRI = false; console.warn('[OTIF] Falta ts_entrega_primera en otif_v_pedidos: correr otif_views.sql'); }
        else throw e;
      }
    }
    return pedidosRangoCols(d1, d2, alPag, COLS);
  }
  async function pedidosRangoCols(d1, d2, alPag, cols) {
    var dias = [], a = new Date(d1), b = new Date(d2);
    for (var t = a.getTime(); t < b.getTime(); t += 86400000) dias.push([new Date(t).toISOString(), new Date(Math.min(t + 86400000, b.getTime())).toISOString()]);
    var partes = new Array(dias.length);
    for (var i = 0; i < dias.length; i += 4) {
      await Promise.all(dias.slice(i, i + 4).map(function (d, k) {
        return paginar(function () { return DB.from('otif_v_pedidos').select(cols).gte('fecha_carga', d[0]).lt('fecha_carga', d[1]).order('doc_vtas'); }, alPag)
          .then(function (rows) { partes[i + k] = rows; });
      }));
    }
    return [].concat.apply([], partes);
  }
  // Olvida meses de la memoria (todos si no se indica): se vuelven a pedir a la base
  function limpiarMeses(lista) {
    if (!lista) { MCACHE = {}; TCACHE = {}; INFL = {}; GEN++; return; }
    lista.forEach(function (ym) { delete MCACHE[ym]; delete TCACHE[ym]; });
    if (lista.some(function (ym) { return INFL[ym]; })) { INFL = {}; GEN++; }
  }
  async function cargarBase() {
    var c = await DB.from('otif_config').select('data').eq('id', 1).maybeSingle();
    if (c.error) throw c.error;
    CFG = (c.data && c.data.data) || {};
    CALC = OtifCalc.crear(cfgEfectiva());
    var im = await DB.from('otif_importaciones').select('cargado_en,cargado_por,carga_desde,carga_hasta,archivo,pedidos,pedidos_nuevos,filas').order('cargado_en', { ascending: false });
    if (im.error) throw im.error;
    IMPORTS = im.data || [];
    // Lo que ya está en memoria se re-evalúa con la configuración vigente (sin volver a pedirlo)
    TCACHE = {}; if (typeof MATCACHE !== 'undefined') MATCACHE = {}; if (typeof LTCACHE !== 'undefined') LTCACHE = {};
    Object.keys(MCACHE).forEach(function (ym) { var c = MCACHE[ym]; c.evs = c.rows.map(CALC.evaluar).filter(Boolean); TCACHE[ym] = c.evs; });
    var set = new Set();
    IMPORTS.forEach(function (i) { if (i.carga_desde && i.carga_hasta) mesesEntre(i.carga_desde, i.carga_hasta).forEach(function (m) { set.add(m); }); });
    MONTHS = Array.from(set).sort();
    if (!CUR || MONTHS.indexOf(CUR) < 0) CUR = MONTHS[MONTHS.length - 1] || null;
  }
  var COLS = 'n_prod,doc_vtas,fecha_carga,clase_doc,cond_exp,region_cod,region_nombre,departamento,zona,cliente_cod,cliente_nombre,vendedor_cod,vendedor_nombre,n_lineas,n_completas,n_sin_entrega,monto_pedido,n_entregas,n_entregadas,n_no_entregado,almacen,ts_factura,ts_creacion,ts_control,ts_empaque,ts_transporte,ts_entrega,ult_etapa';
  var COLS_PRI = true;   // se apaga solo si la vista no trae ts_entrega_primera
  // Caché por mes: { rows, mot, evs }. Se llena en la precarga inicial; cargarBase la vacía.
  var MCACHE = {}, INFL = {}, GEN = 0;
  async function cargarMes(alProg) {
    if (!CUR) { ROWS = []; MOTIVOS = []; EVS = []; return; }
    if (TODOS) { await precargarTodo(alProg ? function (fr) { alProg(fr); } : null); armarTodos(); return; }
    var c = await traerMes(CUR, alProg);
    ROWS = c.rows; MOTIVOS = c.mot; EVS = c.evs;
  }
  function traerMes(ym, alProg) {
    if (MCACHE[ym]) { if (alProg) alProg(1); return Promise.resolve(MCACHE[ym]); }
    if (INFL[ym]) { if (alProg) INFL[ym].subs.push(alProg); return INFL[ym].p; }
    var subs = alProg ? [alProg] : [], gen = GEN;
    var avisa = function (x) { subs.forEach(function (fn) { try { fn(x); } catch (e) {} }); };
    var p = traerMesRed(ym, avisa).then(function (c) {
      if (gen === GEN) { MCACHE[ym] = c; TCACHE[ym] = c.evs; delete INFL[ym]; }
      avisa(1); return c;
    }, function (e) { if (gen === GEN) delete INFL[ym]; throw e; });
    INFL[ym] = { p: p, subs: subs };
    return p;
  }
  async function traerMesRed(ym, alProg) {
    var r = rangoMes(ym);
    var qPed = function (sel, o) { return DB.from('otif_v_pedidos').select(sel, o).gte('fecha_carga', r[0]).lt('fecha_carga', r[1]); };
    // Progreso: 85 % pedidos (filas recibidas / conteo del mes) + 15 % líneas con faltante
    var hechas = 0, paginas = 0, total = null, fPed = 0;
    var avisar = function (n) {
      hechas += n; paginas++;
      fPed = total ? Math.min(1, hechas / total) : 1 - Math.pow(.93, paginas);
      if (alProg) alProg(Math.min(.99, fPed * .85));
    };
    qPed('doc_vtas', { count: 'exact', head: true }).then(function (c) { if (c.count != null) total = Math.max(1, c.count); }).catch(function () {});
    var peds = await pedidosRango(r[0], r[1], avisar);
    // Antes: join otif_lineas ⨝ otif_pedidos filtrando por fecha → con 450.000 líneas se cortaba por tiempo (57014)
    var docs = peds.filter(function (p) { return +p.n_sin_entrega > 0; }).map(function (p) { return p.doc_vtas; });
    var LOTE = 120, lotes = [];
    for (var i = 0; i < docs.length; i += LOTE) lotes.push(docs.slice(i, i + LOTE));
    var hechosL = 0, mot = new Array(lotes.length);
    for (var j = 0; j < lotes.length; j += 4) {
      await Promise.all(lotes.slice(j, j + 4).map(function (lt, k) {
        return paginar(function () { return DB.from('otif_lineas').select('doc_vtas,motivo_rechazo,cant_pedida,precio,desc_pct').in('doc_vtas', lt).is('entrega', null).order('doc_vtas').order('pos'); })
          .then(function (rows) { mot[j + k] = rows; hechosL++; if (alProg) alProg(Math.min(.99, .85 + .15 * hechosL / lotes.length)); });
      }));
    }
    return { rows: peds, mot: [].concat.apply([], mot), evs: peds.map(CALC.evaluar).filter(Boolean) };
  }
  // Precarga de todos los meses (el elegido primero), 2 a la vez. alProg(fracción, meses listos, total)
  function precargarFondo() {
    var g = GEN;
    setTimeout(function () { if (g === GEN) precargarTodo().catch(function (e) { console.warn('[OTIF] precarga de fondo incompleta', e); }); }, 600);
  }
  async function precargarTodo(alProg) {
    var lista = MONTHS.filter(function (m) { return !MCACHE[m]; }).sort(function (a, b) { return a === CUR ? -1 : b === CUR ? 1 : a < b ? 1 : -1; });
    var N = lista.length, fr = {}, listos = 0;
    var avisar = function () { var t = 0; lista.forEach(function (m) { t += fr[m] || 0; }); if (alProg) alProg(N ? t / N : 1, listos, N); };
    var cola = lista.slice(), fallos = [];
    var obrero = function () {
      var ym = cola.shift(); if (!ym) return Promise.resolve();
      return traerMes(ym, function (x) { fr[ym] = Math.max(fr[ym] || 0, x); avisar(); })
        .then(function () { fr[ym] = 1; listos++; avisar(); }, function (e) { fallos.push(ym); listos++; avisar(); console.warn('[OTIF] no se pudo precargar', ym, e); })
        .then(obrero);
    };
    await Promise.all([obrero(), obrero(), obrero()]);
    return fallos;
  }

  // Etapas del pedido: las 7 de la línea de tiempo de la ficha (entregado = todas sus entregas llegaron)
  var ETAPAS = ['Pedido cargado', 'Entrega creada', 'Control', 'Empaque', 'Factura', 'Sale en transporte', 'Entregado al cliente'];
  function etapasDe(p) {
    var ok = [!!p.fecha_carga, !!p.ts_creacion, !!p.ts_control, !!p.ts_empaque, !!p.ts_factura, !!p.ts_transporte, +p.n_entregas > 0 && +p.n_entregadas >= +p.n_entregas];
    var n = ok.filter(Boolean).length, faltan = ETAPAS.filter(function (e, i) { return !ok[i]; });
    return { n: n, ok: ok, faltan: faltan };
  }
  function etapasCelda(p) {
    var e = etapasDe(p), cls = e.n === 7 ? 'ok' : e.n >= 5 ? 'warn' : 'bad';
    var tit = e.n === 7 ? 'Pasó las 7 etapas' : 'Falta: ' + e.faltan.join(', ');
    return '<td class="r et-c" title="' + esc(tit) + '"><span class="et-n ' + cls + '">' + e.n + '/7</span></td>';
  }
  function animarEtapas(cont) {
    if (!GS || !cont) return;
    var filas = qa('.et-n', cont).slice(0, 22);
    gsap.fromTo(filas, { opacity: 0, scale: .7 }, { opacity: 1, scale: 1, duration: .4, stagger: .03, delay: .2, ease: 'back.out(2.4)', clearProps: 'transform,opacity' });
  }
  /* Opciones globales (barra superior): "Con autorización" y "Producción" */
  var OPC = (function () { try { var v = JSON.parse(localStorage.getItem('otif_opc') || '{}'); return { autor: !!v.autor, prod: !!v.prod, sc: v.sc !== false, pri: v.pri !== false, fac: !!v.fac }; } catch (e) { return { autor: false, prod: false, sc: true, pri: true, fac: false }; } })();
  // pri: el plazo se mide hasta la PRIMERA entrega al cliente; el saldo que llega después cuenta como incompleto
  function cfgEfectiva() { return Object.assign({}, CFG || {}, { medir_desde: OPC.autor ? 'carga' : 'creacion', sin_cerrar_a_tiempo: OPC.sc, medir_hasta: OPC.pri ? 'primera' : 'ultima', facturado_a_tiempo: OPC.fac }); }
  function guardarOpc() { try { localStorage.setItem('otif_opc', JSON.stringify(OPC)); } catch (e) {} }
  // Recalcula todo lo que está en memoria con la regla nueva (sin volver a pedir datos)
  function reevaluarTodo() {
    CALC = OtifCalc.crear(cfgEfectiva());
    TCACHE = {}; if (typeof LTCACHE !== 'undefined') LTCACHE = {};
    Object.keys(MCACHE).forEach(function (ym) { var c = MCACHE[ym]; c.evs = c.rows.map(CALC.evaluar).filter(Boolean); TCACHE[ym] = c.evs; });
    EVS = (MCACHE[CUR] ? MCACHE[CUR].evs : ROWS.map(CALC.evaluar).filter(Boolean));
    if (TODOS) armarTodos();
  }
  function reevaluarPorPartes(alProg) {
    CALC = OtifCalc.crear(cfgEfectiva());
    TCACHE = {}; if (typeof LTCACHE !== 'undefined') LTCACHE = {};
    var meses = Object.keys(MCACHE).sort(function (a, b) { return a === CUR ? -1 : b === CUR ? 1 : 0; });
    var total = meses.reduce(function (a, ym) { return a + MCACHE[ym].rows.length; }, 0) || 1, hechos = 0;
    return new Promise(function (ok) {
      var mi = 0, ri = 0, buf = [];
      var paso = function () {
        var t0 = performance.now();
        while (mi < meses.length && performance.now() - t0 < 28) {
          var c = MCACHE[meses[mi]], rows = c.rows, fin = Math.min(rows.length, ri + 1500);
          for (; ri < fin; ri++) { var e = CALC.evaluar(rows[ri]); if (e) buf.push(e); }
          if (ri >= rows.length) { c.evs = buf; TCACHE[meses[mi]] = buf; buf = []; mi++; ri = 0; }
        }
        var listos = 0; for (var k2 = 0; k2 < mi; k2++) listos += MCACHE[meses[k2]].rows.length;
        if (alProg) alProg(Math.min(1, (listos + ri) / total));
        if (mi < meses.length) requestAnimationFrame(paso);
        else { EVS = MCACHE[CUR] ? MCACHE[CUR].evs : ROWS.map(CALC.evaluar).filter(Boolean); if (TODOS) armarTodos(); ok(); }
      };
      requestAnimationFrame(paso);
    });
  }
  function enScope(o) {
    if (OPC.prod && !(+o.p.n_prod > 0)) return false;   // Producción: pedidos con artículos terminados en FA / FAA
    if (SCOPE === 'fer') return o.p.almacen === 'LDAL';
    if (SCOPE === 'hie') return o.p.almacen === 'LDFA';
    return true;
  }
  function diaPY(iso) { var t = CALC.aMin(iso); return new Date(t * 60000).toISOString().slice(0, 10); }

  /* ── Toolbar ──
     [título]          [Total · Ferretería · Hierros]          [mes ▾] [última actualización] [↻]  */
  var TODOS = false;   // "Todos" en el selector de mes: se suman todos los meses cargados
  function periodoLbl() { return TODOS ? 'Todos los meses' : mesLbl(CUR); }
  function armarTodos() {
    var e = [], r = [], m = [];
    MONTHS.forEach(function (ym) { var c = MCACHE[ym]; if (c) { e = e.concat(c.evs); r = r.concat(c.rows); m = m.concat(c.mot); } });
    EVS = e; ROWS = r; MOTIVOS = m;
  }
  function mesLbl(ym) { return ym ? MESES[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4) : '—'; }
  var SCOPES = [['tot', 'Total', 'grid', '#0B4F8A'], ['fer', 'Ferretería', 'deposito', '#0E7490'], ['hie', 'Hierros', 'fabrica', '#475569']];
  var IC_CAL = '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/></svg>';
  var IC_CHEV = '<svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  function toolbarHtml() {
    var last = IMPORTS[0], chip = '';
    if (last && last.cargado_en) {
      var d = new Date(last.cargado_en);
      chip = '<span class="upd-chip" title="Último Excel cargado' + (last.cargado_por ? ' por ' + esc(last.cargado_por) : '') + '">' + IC.clock + '<span>Última actualización</span> <b>' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' · ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + '</b></span>';
    }
    return '<div class="tb3">' +
      '<div class="tbd-title"><h2 id="tbTitle">Pedidos en tiempo y forma</h2><span class="sub" id="tbSub"></span></div>' +
      '<div class="tb3__mid" id="scopeSlot"><div class="seg3" id="scopeSeg" role="tablist" aria-label="Almacén"><span class="seg3__pill"></span>' +
        SCOPES.map(function (s) { return '<button type="button" class="seg3__btn' + (SCOPE === s[0] ? ' on' : '') + '" data-s="' + s[0] + '" style="--c:' + s[3] + '">' + IC[s[2]] + '<span>' + s[1] + '</span></button>'; }).join('') +
      '</div>' +
      '<button type="button" class="opc-btn" id="opcBtn" aria-haspopup="dialog">' + SV('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>') + '<span>Filtros</span><b class="opc-btn__n" id="opcBtnN">' + opcActivas() + '</b></button>' +
      '</div>' +
      '<div class="tb3__right">' +
        '<div class="mpick" id="mPick"><button type="button" class="mpick__btn" id="mPickBtn" aria-haspopup="true" aria-expanded="false">' + IC_CAL + '<span id="mnCur">' + esc(periodoLbl()) + '</span>' + IC_CHEV + '</button></div>' +
        chip +
        '<button class="refresh-btn" id="btnRefresh" type="button" title="Refrescar datos">' + IC.refresh + '</button>' +
      '</div></div>';
  }
  /* ── Filtros del reporte: un botón en la barra abre este modal; se eligen varias opciones y se aplican juntas ── */
  var OPC_DEF = [
    ['autor', 'Con autorización', 'Mide desde que se carga el pedido (incluye la espera de autorización), no desde que se crea la entrega.', 'Cuándo empieza el reloj'],
    ['pri', '1ª entrega', 'El plazo se mide hasta la primera entrega al cliente. Lo que llega después cuenta como incompleto, no como tarde.', 'Cuándo termina el reloj'],
    ['sc', 'Sin cerrar a tiempo', 'Salieron en transporte pero sin entrega registrada en SAP: se toman entregados a tiempo.', 'Pedidos sin cerrar en SAP'],
    ['fac', 'Facturados a tiempo', 'Facturados que todavía no registran salida en transporte: se toman entregados a tiempo.', 'Pedidos sin cerrar en SAP'],
    ['prod', 'Producción', 'Solo pedidos con artículos de producción (FA / FAA).', 'Qué pedidos se muestran']
  ];
  function opcActivas() { return OPC_DEF.filter(function (d) { return OPC[d[0]]; }).length; }
  function abrirFiltros() {
    if (q('#opcModal')) return;
    var grupos = [], htmlOpc = '';
    OPC_DEF.forEach(function (d) {
      if (grupos.indexOf(d[3]) < 0) { grupos.push(d[3]); htmlOpc += '<div class="fm-g">' + esc(d[3]) + '</div>'; }
      htmlOpc += '<label class="fm-o"><input type="checkbox" data-k="' + d[0] + '"' + (OPC[d[0]] ? ' checked' : '') + '><span class="fm-sw"><i></i></span><span class="fm-t"><b>' + esc(d[1]) + '</b><small>' + esc(d[2]) + '</small></span></label>';
    });
    var m = el('<div class="fm-bg" id="opcModal" role="dialog" aria-modal="true" aria-labelledby="fmTit"><div class="fm">' +
      '<div class="fm-h"><div><h3 id="fmTit">Filtros del reporte</h3><small>Cambian cómo se cuentan los pedidos en todas las pantallas</small></div><button type="button" class="fm-x" aria-label="Cerrar">' + SV('<path d="M18 6L6 18M6 6l12 12"/>') + '</button></div>' +
      '<div class="fm-b">' + htmlOpc + '</div>' +
      '<div class="fm-f"><button type="button" class="btn btn--sm" id="fmCancel">Cancelar</button><button type="button" class="btn btn--sm btn--primary" id="fmOk">Aplicar</button></div></div></div>');
    document.body.appendChild(m);
    var cerrar = function () {
      document.removeEventListener('keydown', esc_);
      if (GS) gsap.to(m, { opacity: 0, duration: .18, onComplete: function () { m.remove(); } }); else m.remove();
    };
    var esc_ = function (e) { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', esc_);
    m.addEventListener('click', function (e) { if (e.target === m) cerrar(); });
    q('.fm-x', m).addEventListener('click', cerrar);
    q('#fmCancel', m).addEventListener('click', cerrar);
    q('#fmOk', m).addEventListener('click', function () {
      var nuevo = {}; qa('input[data-k]', m).forEach(function (i) { nuevo[i.dataset.k] = i.checked; });
      cerrar(); aplicarOpc(nuevo);
    });
    if (GS) { gsap.fromTo(m, { opacity: 0 }, { opacity: 1, duration: .2 }); gsap.fromTo(q('.fm', m), { y: 18, scale: .97 }, { y: 0, scale: 1, duration: .35, ease: 'back.out(1.6)', clearProps: 'transform' }); }
    var p = q('input[data-k]', m); if (p) p.focus();
  }
  function aplicarOpc(nuevo) {
    var cambio = OPC_DEF.filter(function (d) { return !!OPC[d[0]] !== !!nuevo[d[0]]; }).map(function (d) { return d[0]; });
    if (!cambio.length) return;
    cambio.forEach(function (k) { OPC[k] = !!nuevo[k]; }); guardarOpc();
    var n = q('#opcBtnN'); if (n) { n.textContent = opcActivas(); if (GS) gsap.fromTo(n, { scale: .5 }, { scale: 1, duration: .4, ease: 'back.out(3)', clearProps: 'transform' }); }
    var msg = cambio.map(function (k) { var d = OPC_DEF.filter(function (x) { return x[0] === k; })[0]; return d[1] + (OPC[k] ? ' activado' : ' desactivado'); }).join(' · ');
    var recalc = cambio.some(function (k) { return k !== 'prod'; });
    if (recalc) {
      var ob = q('#opcBtn'); if (ob) ob.disabled = true;
      conProgreso('Recalculando los pedidos', function (prog) { return reevaluarPorPartes(prog).then(function () { renderPagina(false); }); }).then(function () { var b2 = q('#opcBtn'); if (b2) b2.disabled = false; });
    } else conCarga(function () { renderPagina(false); });
    toast(msg);
  }
  function moverPillScope(animar) {
    var seg = q('#scopeSeg'); if (!seg) return;
    var b = q('[data-s="' + SCOPE + '"]', seg), pill = q('.seg3__pill', seg), col = (SCOPES.filter(function (s) { return s[0] === SCOPE; })[0] || SCOPES[0])[3];
    qa('.seg3__btn', seg).forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
    var to = { x: b.offsetLeft - 4, width: b.offsetWidth, backgroundColor: col };
    if (GS && animar) gsap.to(pill, { x: to.x, width: to.width, backgroundColor: col, duration: .45, ease: 'back.out(1.5)' });
    else { pill.style.transform = 'translateX(' + to.x + 'px)'; pill.style.width = to.width + 'px'; pill.style.backgroundColor = col; }
  }
  function wireToolbar() {
    q('#btnRefresh').addEventListener('click', refrescar);
    q('#mPickBtn').addEventListener('click', function (e) { e.stopPropagation(); toggleMeses(); });
    qa('#scopeSeg .seg3__btn').forEach(function (bt) {
      bt.addEventListener('click', function () {
        if (SCOPE === bt.dataset.s) return;
        SCOPE = bt.dataset.s;
        moverPillScope(true);
        if (GS) { var ic = bt.querySelector('svg'); if (ic) gsap.fromTo(ic, { rotate: -18, scale: .7 }, { rotate: 0, scale: 1, duration: .5, ease: 'back.out(2.6)', clearProps: 'transform' }); }
        conCarga(function () { renderPagina(false); });
      });
    });
    requestAnimationFrame(function () { moverPillScope(false); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { moverPillScope(false); });
    var ob = q('#opcBtn'); if (ob) ob.addEventListener('click', abrirFiltros);
  }

  /* ── Selector de mes: grilla con los 12 meses del año ──
     Los meses con datos se pueden elegir; el resto queda apagado. */
  var MP_ANIO = null;
  function cerrarMeses() {
    var pop = q('#mPick .mpick__pop'); if (!pop) return;
    q('#mPickBtn').setAttribute('aria-expanded', 'false'); q('#mPick').classList.remove('open');
    document.removeEventListener('click', fueraMeses); document.removeEventListener('keydown', escMeses);
    if (GS) gsap.to(pop, { opacity: 0, y: -6, scale: .97, duration: .16, ease: 'power1.in', onComplete: function () { pop.remove(); } }); else pop.remove();
  }
  function fueraMeses(e) { var mp = q('#mPick'); if (mp && !mp.contains(e.target)) cerrarMeses(); }
  function escMeses(e) { if (e.key === 'Escape') cerrarMeses(); }
  function toggleMeses() {
    if (q('#mPick .mpick__pop')) { cerrarMeses(); return; }
    MP_ANIO = CUR ? +CUR.slice(0, 4) : new Date().getFullYear();
    var pop = el('<div class="mpick__pop" role="dialog" aria-label="Elegir mes"><div class="mpick__hd"><button type="button" class="mpick__yr" data-d="-1" aria-label="Año anterior">‹</button><b id="mpAnio"></b><button type="button" class="mpick__yr" data-d="1" aria-label="Año siguiente">›</button></div><div class="mpick__grid" id="mpGrid"></div><button type="button" class="mpick__all' + (TODOS ? ' on' : '') + '" id="mpTodos">Todos los meses</button><div class="mpick__ft"><i></i>con datos</div></div>');
    q('#mPick').appendChild(pop); q('#mPick').classList.add('open'); q('#mPickBtn').setAttribute('aria-expanded', 'true');
    qa('.mpick__yr', pop).forEach(function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); MP_ANIO += +b.dataset.d; pintarMeses(+b.dataset.d); }); });
    pintarMeses(0);
    q('#mpTodos', pop).addEventListener('click', function (e) {
      e.stopPropagation();
      if (TODOS) { cerrarMeses(); return; }
      qa('.mpick__m', pop).forEach(function (x) { x.classList.remove('on'); }); this.classList.add('on');
      if (GS) gsap.fromTo(this, { scale: .95 }, { scale: 1, duration: .35, ease: 'back.out(2.5)' });
      setTimeout(function () { cerrarMeses(); irTodos(); }, 160);
    });
    if (GS) gsap.fromTo(pop, { opacity: 0, y: -8, scale: .96, transformOrigin: '50% 0%' }, { opacity: 1, y: 0, scale: 1, duration: .32, ease: 'back.out(1.6)' });
    setTimeout(function () { document.addEventListener('click', fueraMeses); document.addEventListener('keydown', escMeses); }, 0);
  }
  function pintarMeses(dir) {
    var grid = q('#mpGrid'); if (!grid) return;
    var anios = MONTHS.map(function (m) { return +m.slice(0, 4); }), aMin = Math.min.apply(null, anios.concat([MP_ANIO])), aMax = Math.max.apply(null, anios.concat([MP_ANIO]));
    q('#mpAnio').textContent = MP_ANIO;
    qa('.mpick__yr').forEach(function (b) { b.disabled = (+b.dataset.d < 0 && MP_ANIO <= aMin) || (+b.dataset.d > 0 && MP_ANIO >= aMax); });
    grid.innerHTML = MESES.map(function (n, i) {
      var ym = MP_ANIO + '-' + pad(i + 1), has = MONTHS.indexOf(ym) >= 0;
      return '<button type="button" class="mpick__m' + (has ? ' has' : '') + (ym === CUR && !TODOS ? ' on' : '') + '" data-ym="' + ym + '"' + (has ? '' : ' disabled') + '>' + n + '</button>';
    }).join('');
    qa('.mpick__m.has', grid).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        if (b.dataset.ym === CUR && !TODOS) { cerrarMeses(); return; }
        qa('.mpick__m', grid).forEach(function (x) { x.classList.toggle('on', x === b); });
        if (GS) gsap.fromTo(b, { scale: .9 }, { scale: 1, duration: .35, ease: 'back.out(2.5)' });
        var ym = b.dataset.ym, d = ym > CUR ? 1 : -1;
        setTimeout(function () { cerrarMeses(); irMes(ym, d); }, 160);
      });
    });
    if (GS) gsap.from(qa('.mpick__m', grid), { opacity: 0, x: dir ? dir * 10 : 0, y: dir ? 0 : 4, duration: .26, stagger: .018, ease: 'power2.out', clearProps: 'transform,opacity' });
  }

  /* ── Shell ── */
  function renderShell() {
    var st = q('#stage');
    if (!MONTHS.length && VIEW !== 'cargar') {
      st.innerHTML = '<div class="tb3"><div class="tbd-title"><h2>Pedidos en tiempo y forma</h2><span class="sub">Todavía no hay datos cargados</span></div></div>' +
        '<div class="empty">' + IC.empty + '<h3>Todavía no hay una base cargada</h3><p>' + (isAdmin() ? 'Entrá a <b>Actualizar datos</b> (en la barra lateral) para subir el Excel de pedidos de SAP.' : 'Pedile a un administrador que cargue el Excel de pedidos.') + '</p>' +
        (isAdmin() ? '<button class="btn btn--primary" type="button" id="btnIrCargar" style="margin-top:16px">' + IC.upload + ' Actualizar datos</button>' : '') + '</div>';
      var b = q('#btnIrCargar'); if (b) b.addEventListener('click', function () { ir('cargar'); });
      return;
    }
    st.innerHTML = toolbarHtml() + '<div class="ot" id="otBody"></div>';
    wireToolbar();
    if (GS) {
      gsap.from('#stage .tb3 > *', { opacity: 0, y: -8, duration: .38, stagger: .06, ease: 'power2.out', clearProps: 'transform,opacity' });
    }
    renderPagina(true);
  }

  function renderPagina(entrada) {
    var body = q('#otBody'); if (!body) return;
    var sinFiltros = VIEW === 'parametros' || VIEW === 'cargar';
    var scopeSlot = q('#scopeSlot'); if (scopeSlot) scopeSlot.style.visibility = sinFiltros ? 'hidden' : '';
    var mp = q('#mPick'); if (mp) mp.style.display = sinFiltros ? 'none' : '';
    if (VIEW === 'resumen') renderResumen(body, entrada);
    else if (VIEW === 'detalle') renderDetalle(body, entrada);
    else if (VIEW === 'zonas') renderZonas(body, entrada);
    else if (VIEW === 'mesames') renderMesames(body, entrada);
    else if (VIEW === 'vendedores') renderVendedores(body, entrada);
    else if (VIEW === 'repartidores') renderRepartidores(body, entrada);
    else if (VIEW === 'tiempos') renderTiempos(body, entrada);
    else if (VIEW === 'parametros') renderParametros(body, entrada);
    else if (VIEW === 'cargar') renderCargar(body, entrada);
    else if (VIEW === 'kpi') renderKpi(body, entrada);
    else renderPronto(body);
    setTimeout(function () { mejorarFiltros(body); revelarAlBajar(); }, 60);
  }

  function renderPronto(body) {
    var nom = { tiempos: 'Tiempos de entrega', zonas: 'Zonas', vendedores: 'Vendedores y clientes', detalle: 'Detalle de pedidos', parametros: 'Plazos y calendario' }[VIEW] || '';
    q('#tbTitle').textContent = nom; q('#tbSub').textContent = '';
    body.innerHTML = '<div class="ot-soon">' + IC.soon + '<h3>' + esc(nom) + '</h3><p>Esta pantalla se arma después de aprobar el Resumen, con el mismo estilo.</p></div>';
    if (GS) gsap.from(body.firstChild, { opacity: 0, y: 12, duration: .4, ease: 'power2.out', clearProps: 'transform,opacity' });
  }

  /* ════════════════════════════════════════════════════════════
     RESUMEN
     ════════════════════════════════════════════════════════════ */
  function semColor(p) { var meta = +CFG.meta_otif || 85; return p == null ? '#cbd5e1' : p >= meta ? '#16a34a' : p >= meta - 10 ? '#d97706' : '#dc2626'; }

  function spark(vals, labels, meta, tot, idx) {
    var W = 720, H = 92, n = vals.length, max = 100, min = Math.max(0, Math.min.apply(null, vals.concat([meta])) - 10);
    var X = tot ? function (i) { return sparkX(idx[i], tot); } : function (i) { return n < 2 ? W / 2 : 10 + (i / (n - 1)) * (W - 20); };
    var Y = function (v) { return H - 10 - ((v - min) / (max - min || 1)) * (H - 24); };
    var pts = vals.map(function (v, i) { return [X(i), Y(v)]; });
    var line = 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' L ');
    var area = line + ' L ' + X(n - 1).toFixed(1) + ' ' + H + ' L ' + X(0).toFixed(1) + ' ' + H + ' Z';
    var avg = vals.reduce(function (a, v) { return a + v; }, 0) / (n || 1);
    var dots = pts.map(function (p, i) {
      var last = i === n - 1;
      return '<circle class="gspark__dot" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (last ? 5 : 3.4) + '" fill="' + (last ? '#fff' : 'rgba(255,255,255,.75)') + '"' + (last ? ' stroke="#9FD3FF" stroke-width="3"' : '') + '><title>' + esc(labels[i]) + ' · ' + pf(vals[i]) + '</title></circle>';
    }).join('');
    return '<svg class="gspark" viewBox="0 0 ' + W + ' ' + H + '">' +
      '<defs><linearGradient id="otSpG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9FD3FF" stop-opacity=".42"/><stop offset="1" stop-color="#9FD3FF" stop-opacity="0"/></linearGradient></defs>' +
      '<path class="gspark__area" d="' + area + '" fill="url(#otSpG)"/>' +
      '<line class="gspark__meta" x1="4" y1="' + Y(meta).toFixed(1) + '" x2="' + (W - 4) + '" y2="' + Y(meta).toFixed(1) + '"><title>Meta ' + pf(meta, 0) + '</title></line>' +
      '<line class="gspark__avg" x1="4" y1="' + Y(avg).toFixed(1) + '" x2="' + (W - 4) + '" y2="' + Y(avg).toFixed(1) + '"><title>Promedio · ' + pf(avg) + '</title></line>' +
      '<path class="gspark__line" d="' + line + '" fill="none" stroke="#CFE8FF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' + dots + '</svg>';
  }

  function sparkX(i, tot) { return 28 + (i / (tot - 1)) * 664; }   // mismo eje que spark (viewBox 720)

  /* Indicador del Resumen: qué porcentaje muestran el anillo, la barra y la evolución mensual */
  var IND_DEF = [['ot', 'A tiempo', '#0B5F8D'], ['inf', 'Completos', '#16a34a'], ['otif', 'En tiempo y forma', '#0A4578']];
  var IND = (function () { try { var v = localStorage.getItem('otif_ind'); return v === 'ot' || v === 'inf' ? v : 'otif'; } catch (e) { return 'otif'; } })();
  function indLbl() { return IND_DEF.filter(function (d) { return d[0] === IND; })[0][1]; }
  function indPct(g) { return IND === 'ot' ? g.pOt : IND === 'inf' ? g.pIn : g.pOtif; }
  function indN(g) { return IND === 'ot' ? g.ot : IND === 'inf' ? g.inf : g.otif; }
  function indFaltan(g, meta) { if (!g.evaluados) return null; return Math.max(0, Math.ceil(meta / 100 * g.evaluados - 1e-9) - indN(g)); }
  function indBarHtml() {
    return '<div class="ind-bar"><div class="seg3 seg3--ind" id="indSeg" role="tablist" aria-label="Indicador"><span class="seg3__pill"></span>' +
      IND_DEF.map(function (d) { return '<button type="button" class="seg3__btn' + (IND === d[0] ? ' on' : '') + '" data-ind="' + d[0] + '" style="--c:' + d[2] + '" role="tab" aria-selected="' + (IND === d[0]) + '">' + d[1] + '</button>'; }).join('') + '</div></div>';
  }
  function moverPillInd(animar) {
    var seg = q('#indSeg'); if (!seg) return;
    var b = q('[data-ind="' + IND + '"]', seg), pill = q('.seg3__pill', seg), col = IND_DEF.filter(function (d) { return d[0] === IND; })[0][2];
    qa('.seg3__btn', seg).forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
    if (GS && animar) gsap.to(pill, { x: b.offsetLeft - 4, width: b.offsetWidth, backgroundColor: col, duration: .45, ease: 'back.out(1.5)' });
    else { pill.style.transform = 'translateX(' + (b.offsetLeft - 4) + 'px)'; pill.style.width = b.offsetWidth + 'px'; pill.style.backgroundColor = col; }
  }
  function wireInd(body) {
    qa('#indSeg .seg3__btn', body).forEach(function (bt) {
      bt.addEventListener('click', function () {
        if (IND === bt.dataset.ind) return;
        IND = bt.dataset.ind; try { localStorage.setItem('otif_ind', IND); } catch (e) {}
        moverPillInd(true);
        setTimeout(function () { renderPagina(false); }, GS ? 180 : 0);
      });
    });
    requestAnimationFrame(function () { moverPillInd(false); });
  }

  function renderResumen(body, entrada) {
    var evs = EVS.filter(enScope), g = CALC.resumen(evs), meta = +CFG.meta_otif || 85;
    var scopeTxt = { tot: 'Total', fer: 'Ferretería', hie: 'Hierros' }[SCOPE];
    q('#tbTitle').textContent = 'Pedidos en tiempo y forma';
    q('#tbSub').textContent = 'Cumplimiento de entregas · ' + periodoLbl() + ' · ' + scopeTxt;

    // pedidos con chofer pero sin registro (etapa 04)
    var sinCerrar = evs.filter(function (o) { return (o.estado === 'sin_registro' || o.supuesto); });
    var parciales = sinCerrar.filter(function (o) { return o.p.n_entregadas > 0; }).length;
    var conChofer = sinCerrar.filter(function (o) { return o.p.ult_etapa === 4; }).length;
    SIN_CERRAR = sinCerrar;
    var sinDesp = evs.filter(function (o) { return o.estado === 'sin_despacho'; });
    var montoSinDesp = sinDesp.reduce(function (a, o) { return a + (+o.p.monto_pedido || 0); }, 0);

    // motivos (líneas no entregadas) del scope
    var docs = new Map(); evs.forEach(function (o) { docs.set(o.p.doc_vtas, o); });
    var mot = new Map(), lineasFalt = 0;
    MOTIVOS.forEach(function (l) {
      if (!docs.has(l.doc_vtas)) return;
      lineasFalt++;
      var k = motivoTxt(l.motivo_rechazo);
      if (!mot.has(k)) mot.set(k, { n: 0, monto: 0, ped: new Set() });
      var m = mot.get(k); m.n++; m.monto += (+l.cant_pedida || 0) * (+l.precio || 0) * (1 - (+l.desc_pct || 0) / 100); m.ped.add(l.doc_vtas);
    });
    var motL = Array.from(mot.entries()).map(function (e) { return { k: e[0], n: e[1].n, monto: e[1].monto, ped: e[1].ped.size }; }).sort(function (a, b) { return b.n - a.n; });
    var motTop = sinDesp.length ? (function () { var c = new Map(); MOTIVOS.forEach(function (l) { var o = docs.get(l.doc_vtas); if (o && o.estado === 'sin_despacho') { var k = motivoTxt(l.motivo_rechazo); c.set(k, (c.get(k) || 0) + 1); } }); var b = null; c.forEach(function (v, k) { if (!b || v > b[1]) b = [k, v]; }); return b ? b[0] : '—'; })() : '—';

    // zonas y departamentos
    var zonas = CALC.agrupar(evs, function (p) { return p.zona; }).filter(function (z) { return z.evaluados; }).sort(function (a, b) { return a.clave < b.clave ? -1 : 1; });
    var deps = CALC.agrupar(evs, function (p) { return p.departamento; }).filter(function (d) { return d.evaluados >= 5; }).sort(function (a, b) { return b.evaluados - a.evaluados; }).slice(0, 10);

    // tramos
    var gT = TZ ? CALC.resumen(evs.filter(enTZ)) : g, tm = gT.tramosMed, tMax = null;
    TRAMOS.forEach(function (t) { var v = tm[t[0]]; if (v != null && (tMax == null || v > tm[tMax])) tMax = t[0]; });
    var tSum = TRAMOS.reduce(function (a, t) { return a + (tm[t[0]] || 0); }, 0) || 1;
    var horasJ = (CALC.jornada || 585) / 60;

    var C = 2 * Math.PI * 74, pI = indPct(g), pOtif = pI || 0;
    var mkAng = (meta / 100) * 2 * Math.PI, mkX1 = 86 + 64 * Math.cos(mkAng), mkY1 = 86 + 64 * Math.sin(mkAng), mkX2 = 86 + 84 * Math.cos(mkAng), mkY2 = 86 + 84 * Math.sin(mkAng);

    body.innerHTML =
      indBarHtml() +
      '<div class="ot-top">' +
        '<div class="ot-blue st-' + estadoMeta(pI, meta).c + '" id="cardOtif">' +
          '<div class="ot-lbl">Nivel de cumplimiento · ' + esc(periodoLbl()) + chipEstado(pI, meta) + (indFaltan(g, meta) == null ? '' : chipFaltan(indFaltan(g, meta), meta)) + '</div>' +
          '<div class="ot-hero__body">' +
            '<div class="ot-gauge"><svg viewBox="0 0 172 172"><circle class="bg" cx="86" cy="86" r="74"/><circle class="fg" id="gFg" cx="86" cy="86" r="74" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + C.toFixed(1) + '"/>' +
              '<line class="mk" x1="' + mkX1.toFixed(1) + '" y1="' + mkY1.toFixed(1) + '" x2="' + mkX2.toFixed(1) + '" y2="' + mkY2.toFixed(1) + '"><title>Meta ' + pf(meta, 0) + '</title></line></svg>' +
              '<div class="ot-gauge__c"><div class="ot-gauge__v" id="gPct">0%</div><div class="ot-gauge__l">' + esc(indLbl()) + '</div></div></div>' +
            mezclaHtml(evs) +
            '</div>' +
          '<div class="ot-foot">' +
            '<div class="ot-st"><b id="sEv">0</b><span>Pedidos evaluados</span></div>' +
            '<div class="ot-st"><b>' + jd(g.cicloMed) + '</b><span>Tiempo habitual</span></div>' +
            '<div class="ot-st wide"><b class="num">' + gs(g.monto) + '</b><span>Monto pedido</span></div>' +
            '<div class="ot-st"><b>' + nf(g.total) + '</b><span>Pedidos del mes</span></div>' +
          '</div>' +
        '</div>' +
        evoHtml(meta) +
      '</div>' +

      '<div class="ot-tiles">' +
        tile('#0B5F8D', 'A tiempo', '<span id="tOt">0%</span>' + faltaChip(g.evaluados - g.ot, 'fuera de plazo') + splitBar(g.ot, g.evaluados), nf(g.ot) + ' de ' + nf(g.evaluados) + ' pedidos llegaron en plazo', 'kpi-ot', 'Ver pedidos') +
        tile('#16a34a', 'Completos', '<span id="tIn">0%</span>' + faltaChip(g.evaluados - g.inf, 'incompletos') + splitBar(g.inf, g.evaluados), nf(g.inf) + ' de ' + nf(g.evaluados) + ' pedidos sin faltantes', 'kpi-inf', 'Ver pedidos') +
        tile('#d97706', 'Entregas sin cerrar', '<span id="tSr">0</span><small>pedidos</small>', 'Salieron y falta registrar la entrega', 'kpi-sc', 'Ver pedidos') +
        tile('#dc2626', 'Sin despachar', '<span id="tSd">0</span><small>pedidos</small>', 'Nunca salieron del depósito', 'kpi-sd', 'Ver pedidos') +
      '</div>' +

      '<div class="ot-grid2">' +
        '<div class="ot-card" id="cardTramos"><div class="ot-card__h"><h3>¿Dónde se demora el pedido?</h3>' +
            '<div class="zn-sort rt-zona" id="rtZona">' + [['', 'Todas'], ['Capital', 'Capital'], ['Interior', 'Interior']].map(function (z) { return '<button type="button" data-z="' + z[0] + '"' + (TZ === z[0] ? ' class="on"' : '') + '>' + z[1] + '</button>'; }).join('') + '</div></div>' +
          '<div class="rt-sub" id="rtSub">' + rtSubTxt(gT) + '</div>' +
          '<div class="rt"><div class="rt-line"><span></span></div>' + TRAMOS.map(function (t) { var v = tm[t[0]], mx = t[0] === tMax; return '<div class="rt-n' + (mx ? ' is-max' : '') + '" data-etapa="' + t[0] + '" role="button" tabindex="0" title="Ver los pedidos de ' + esc(t[1].toLowerCase()) + ' (' + esc(t[2]) + ')"><i class="rt-go">' + SV('<path d="M7 17L17 7M9 7h8v8"/>') + '</i><div class="rt-i">' + STG_ICO[t[0]] + '</div><b>' + esc(t[1]) + '</b><span>' + jd(v) + '</span>' + (mx ? '<em>Cuello de botella</em>' : '') + '</div>'; }).join('') + '</div>' +
          '<div class="cfg-wrap">' + btnConfigHorario() + '</div>' +
        '</div>' +
        '<div class="ot-card" id="cardMotivos"><div class="ot-card__h"><h3>Motivos de no entrega</h3><small>los más frecuentes</small></div>' +
          (motL.length ? '<div class="ot-bars ot-bars--mot">' + motL.slice(0, 5).map(function (m) { var mx = motL[0].n || 1; return barRow(m.k, m.ped + ' pedidos', m.n / mx * 100, '#0B5F8D', nf(m.n), null, motivoIco(m.k)); }).join('') + '</div>' : '<div class="ot-soon" style="padding:24px">Sin artículos no entregados en este filtro.</div>') +
        '</div>' +
      '</div>';

    ['ot', 'inf', 'sc', 'sd'].forEach(function (k) {
      var t = q('#kpi-' + k); if (!t) return;
      t.addEventListener('click', function () { abrirKpi(k); });
      t.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirKpi(k); } });
    });
    wireConfigHorario(body);
    wireEtapas(body, 'resumen');
    qa('#rtZona button').forEach(function (b) {
      b.addEventListener('click', function () {
        if (TZ === b.dataset.z) return;
        TZ = b.dataset.z;
        qa('#rtZona button').forEach(function (x) { x.classList.toggle('on', x === b); });
        repintarTramos(evs, true);
      });
    });
    wireInd(body);
    animarResumen(g, pOtif, C, false, entrada);
    animarLado(entrada);
  }

  // Reparto de los pedidos evaluados: cumplen las dos cosas / solo una / ninguna
  function repartoEval(evs) {
    var eva = evs.filter(function (o) { return o.estado === 'evaluado'; });
    var m = { ok: 0, inc: 0, tarde: 0, ambos: 0, noEnt: 0, N: eva.length };
    eva.forEach(function (o) { if (o.otif) m.ok++; else if (o.noEnt) m.noEnt++; else if (!o.ot && !o.inf) m.ambos++; else if (!o.ot) m.tarde++; else m.inc++; });
    return m;
  }
  // KPI principal (derecha del anillo): "de cada 100 pedidos" en 100 puntos
  function mezclaHtml(evs) {
    var g = CALC.resumen(evs), N = g.evaluados || 1, meta = +CFG.meta_otif || 85, ok = indN(g), p = ok / N * 100;
    var faltan = Math.max(0, Math.ceil(meta / 100 * N - 1e-9) - ok);
    return '<div class="mz3">' +
      '<div class="mz3-h"><span>' + esc(indLbl()) + '</span><b id="mzPct" data-p="' + p + '">0%</b></div>' +
      '<div class="mz3-bar"><span id="mzBar" data-w="' + Math.min(100, p).toFixed(1) + '"></span><em style="left:' + meta + '%"><i>Meta ' + pf(meta, 0) + '</i></em></div>' +
      '<div class="mz3-f"><span><b>' + nf(ok) + '</b> de ' + nf(g.evaluados) + ' pedidos</span><span class="gap">' + (faltan ? 'Faltan <b>' + nf(faltan) + '</b> para el ' + pf(meta, 0) : 'Meta cumplida') + '</span></div>' +
    '</div>';
  }
  // Tarjetas al lado: A tiempo y Completos, breves
  function ladoHtml(evs, g, meta) {
    var card = function (id, tit, sub, idV, idB, n, de, pie) {
      return '<div class="ot-blue alt ld2" id="' + id + '">' +
        '<div class="ot-lbl">' + tit + '</div>' +
        '<b class="ld2-v" id="' + idV + '">0%</b>' +
        '<span class="ld2-s">' + sub + '</span>' +
        '<div class="ld2-bar"><span id="' + idB + '"></span><em style="left:' + meta + '%"></em></div>' +
        '<div class="ld2-f"><span><b>' + nf(n) + '</b> de ' + nf(de) + '</span><span class="bad">' + pie + '</span></div>' +
      '</div>';
    };
    return '<div class="ld-wrap">' +
      card('cardOt', 'A tiempo', 'llegaron dentro del plazo', 'mOt', 'bOt', g.ot, g.evaluados, nf(g.evaluados - g.ot) + ' tarde') +
      card('cardIn', 'Completos', 'llegaron sin faltantes', 'mIn', 'bIn', g.inf, g.evaluados, nf(g.evaluados - g.inf) + ' con faltantes') +
    '</div>';
  }
  /* Resumen: evolución mensual con el % de cada mes (enero a diciembre) */
  function evoHtml(meta) {
    var Y = (CUR || '').slice(0, 4), ref = TODOS ? null : CUR;
    var meses = MESES.map(function (m, i) {
      var ym = Y + '-' + pad(i + 1), ev = TCACHE[ym] || (ym === CUR && !TODOS ? EVS : null);
      if (!ev) return { i: i, ym: ym, p: null };
      var g = CALC.resumen(ev.filter(enScope));
      return { i: i, ym: ym, p: g.evaluados ? indPct(g) : null, n: g.evaluados };
    });
    var con = meses.filter(function (x) { return x.p != null; });
    var prom = con.length ? con.reduce(function (a, x) { return a + x.p; }, 0) / con.length : null;
    var mejor = con.slice().sort(function (a, b) { return b.p - a.p; })[0], peor = con.slice().sort(function (a, b) { return a.p - b.p; })[0];
    var mn = con.length ? Math.min.apply(null, con.map(function (x) { return x.p; })) : 40;
    var lo = Math.max(0, Math.floor((mn - 12) / 5) * 5), Yp = function (v) { return Math.max(0, Math.min(100, (v - lo) / (100 - lo) * 100)); };
    return '<div class="ot-blue alt evo" id="cardEvo">' +
      '<span hidden><b id="mOt"></b><b id="mIn"></b><i id="bOt"></i><i id="bIn"></i></span>' +
      '<div class="evo-h"><div class="ot-lbl">Evolución mensual · ' + esc(indLbl()) + ' · ' + Y + '</div><span class="evo-m"><i></i>Meta ' + pf(meta, 0) + '</span></div>' +
      (function () {
        var W = 720, H = 190, L = 14, R = 14, T = 30, B = 26, cw = (W - L - R) / 11;
        var X = function (i) { return L + cw * i; }, Yv = function (v) { return T + (H - T - B) * (1 - (v - lo) / (100 - lo)); };
        var pts = con.map(function (x) { return [X(x.i), Yv(x.p), x]; });
        var d = pts.map(function (p, k) { return (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
        var area = pts.length ? d + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + (H - B) + ' L' + pts[0][0].toFixed(1) + ' ' + (H - B) + ' Z' : '';
        return '<div class="evo-ch2"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="evo-svg">' +
          '<defs><linearGradient id="evoG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9FD3FF" stop-opacity=".45"/><stop offset="1" stop-color="#9FD3FF" stop-opacity="0"/></linearGradient></defs>' +
          '<line class="evo-ml" x1="' + L + '" x2="' + (W - R) + '" y1="' + Yv(meta).toFixed(1) + '" y2="' + Yv(meta).toFixed(1) + '"/>' +
          (pts.length > 1 ? '<path class="evo-area" d="' + area + '" fill="url(#evoG)"/><path class="evo-line" d="' + d + '"/>' : '') +
          '</svg>' +
          '<div class="evo-lbls">' + pts.map(function (p) {
            var cur = p[2].ym === ref, ok = p[2].p >= meta, pos = 'left:' + (p[0] / W * 100).toFixed(2) + '%;top:' + (p[1] / H * 100).toFixed(2) + '%';
            return '<a class="evo-pt' + (cur ? ' cur' : '') + (ok ? ' ok' : '') + '" data-ym="' + p[2].ym + '" style="' + pos + '" title="' + MESES[p[2].i] + ' · ' + pf(p[2].p) + ' · ' + nf(p[2].n) + ' pedidos"><i class="dot"></i><b data-p="' + p[2].p + '">' + Math.round(p[2].p) + '%</b></a>';
          }).join('') + '</div>' +
          '<div class="evo-x">' + MESES.map(function (m, i) { var x = meses[i]; return '<span class="' + (x.p == null ? 'vacio' : '') + (x.ym === ref ? ' cur' : '') + '" style="left:' + (X(i) / W * 100).toFixed(2) + '%">' + m.slice(0, 3) + '</span>'; }).join('') + '</div>' +
        '</div>';
      })() +
      '<div class="evo-f">' +
        '<div><b>' + pf(prom) + '</b><span>Promedio</span></div>' +
        '<div><b>' + (mejor ? MESES[mejor.i] + ' · ' + pf(mejor.p) : '—') + '</b><span>Mejor mes</span></div>' +
        '<div><b>' + (peor ? MESES[peor.i] + ' · ' + pf(peor.p) : '—') + '</b><span>Peor mes</span></div>' +
      '</div></div>';
  }
  function animarEvo(entrada) {
    var c = q('#cardEvo'); if (!c) return;
    qa('.evo-pt', c).forEach(function (g2) { g2.addEventListener('click', function () { var ym = g2.dataset.ym; if (ym === CUR && !TODOS) return; irMes(ym, ym > CUR ? 1 : -1); }); });
    if (!GS || entrada === false) return;
    var ln = q('.evo-line', c);
    if (ln && ln.getTotalLength) { var Ln = ln.getTotalLength(); gsap.fromTo(ln, { strokeDasharray: Ln, strokeDashoffset: Ln }, { strokeDashoffset: 0, duration: 1.3, delay: .3, ease: 'power2.inOut', onComplete: function () { ln.style.strokeDasharray = ''; ln.style.strokeDashoffset = ''; } }); }
    gsap.from(q('.evo-area', c), { opacity: 0, duration: .8, delay: .8, ease: 'power1.out' });
    gsap.from(qa('.evo-pt .dot', c), { scale: 0, duration: .4, stagger: .1, delay: .45, ease: 'back.out(2.6)', clearProps: 'transform' });
    qa('.evo-lbls b', c).forEach(function (b, i) { var o = { v: 0 }, fin = +b.dataset.p; gsap.fromTo(b, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .4, delay: .55 + i * .1, ease: 'power2.out' }); gsap.to(o, { v: fin, duration: .8, delay: .5 + i * .1, ease: 'power2.out', onUpdate: function () { b.textContent = Math.round(o.v) + '%'; } }); });
    gsap.from(q('.evo-ml', c), { attr: { x2: 14 }, duration: .9, delay: .2, ease: 'power2.inOut' });
    gsap.from(qa('.evo-f > div', c), { opacity: 0, y: 8, duration: .4, stagger: .08, delay: .7, ease: 'power3.out', clearProps: 'transform,opacity' });
  }

  function animarLado(entrada) {
    animarEvo(entrada);
    var bar = q('#mzBar'), v = q('#mzPct');
    if (bar) bar.style.width = bar.dataset.w + '%';
    if (v) animCount(v, parseFloat(v.dataset.p), function (x) { return pf(x); }, GS && entrada !== false ? 1.2 : .01);
    if (!GS || entrada === false) return;
    if (bar) gsap.fromTo(bar, { width: '0%' }, { width: bar.dataset.w + '%', duration: 1.2, delay: .3, ease: 'power3.out' });
    gsap.from(qa('.mz3-h, .mz3-f'), { opacity: 0, y: 8, duration: .45, stagger: .1, delay: .2, ease: 'power3.out', clearProps: 'transform,opacity' });
    gsap.from(q('.mz3-bar em'), { opacity: 0, y: -6, duration: .4, delay: 1.1, ease: 'back.out(2.4)', clearProps: 'transform,opacity' });
    gsap.from(qa('.ld2'), { opacity: 0, y: 16, scale: .97, duration: .55, stagger: .1, delay: .1, ease: 'power3.out', clearProps: 'transform,opacity' });
    gsap.from(qa('.ld2-f'), { opacity: 0, y: 6, duration: .4, stagger: .1, delay: .7, ease: 'power2.out', clearProps: 'transform,opacity' });
  }



  /* Resumen: dos tarjetas que explican cómo se arma el porcentaje */
  function explicaHtml(evs, g, meta) {
    var eva = evs.filter(function (o) { return o.estado === 'evaluado'; }), N = eva.length || 1;
    var m = { ok: 0, inc: 0, tarde: 0, ambos: 0, noEnt: 0 };
    eva.forEach(function (o) { if (o.otif) m.ok++; else if (o.noEnt) m.noEnt++; else if (!o.ot && !o.inf) m.ambos++; else if (!o.ot) m.tarde++; else m.inc++; });
    var sinCerrar = evs.filter(function (o) { return (o.estado === 'sin_registro' || o.supuesto); }).length, sinDesp = evs.filter(function (o) { return o.estado === 'sin_despacho'; }).length;
    var slaN = 0, slaS = 0; eva.forEach(function (o) { slaS += o.sla; slaN++; });
    var celda = function (cls, n, t1, t2) { return '<div class="ex-c ' + cls + '"><b data-n="' + n + '">' + nf(n) + '</b><span>' + t1 + '</span><small>' + pf(n / N * 100, 1) + (t2 ? ' · ' + t2 : '') + '</small></div>'; };
    var ICO = {
      reloj: SV('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/>'), caja: SV('<path d="M3.5 8L12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="M3.5 8L12 12.5 20.5 8M12 12.5v8"/>'),
      fuera: SV('<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>')
    };
    return '<div class="ex-wrap" id="cardExplica">' +
      // 1 · la cuenta: a tiempo × completo
      '<div class="ot-blue alt ex-card">' +
        '<div class="ot-lbl">¿Cómo se llega al ' + pf(g.pOtif) + '?</div>' +
        '<div class="ex-eq"><span class="ex-pill"><i>' + ICO.reloj + '</i>A tiempo</span><em>+</em><span class="ex-pill"><i>' + ICO.caja + '</i>Completo</span><em>=</em><span class="ex-pill ex-pill--ok">En tiempo y forma</span></div>' +
        '<div class="ex-grid">' +
          '<div class="ex-hd"></div><div class="ex-hd">Completo</div><div class="ex-hd">Incompleto</div>' +
          '<div class="ex-rh">A tiempo</div>' + celda('ok', m.ok, 'en tiempo y forma', 'cuentan') + celda('inc', m.inc, 'llegaron con faltantes') +
          '<div class="ex-rh">Tarde</div>' + celda('tarde', m.tarde, 'llegaron tarde') + celda('ambos', m.ambos, 'tarde e incompletos') +
        '</div>' +
        '<div class="ex-foot">Solo cuenta la casilla verde · ' + nf(N) + ' pedidos evaluados' + (m.noEnt ? ' · ' + nf(m.noEnt) + ' no entregados (etapa 06) también fallan' : '') + '</div>' +
      '</div>' +
      // 2 · las reglas
      '<div class="ot-blue alt ex-card">' +
        '<div class="ot-lbl">¿Qué se mide en cada pedido?</div>' +
        '<div class="ex-rules">' +
          '<div class="ex-r"><i>' + ICO.reloj + '</i><div><b>A tiempo</b><span>' + (OPC.autor ? 'Desde que se <u>carga el pedido</u>' : 'Desde que se <u>crea la entrega</u>') + (OPC.pri ? ' hasta la <u>primera entrega</u> al cliente (lo que llega después cuenta como incompleto)' : ' hasta la última entrega al cliente') + ', en horario laboral, dentro del plazo de su departamento o zona' + (slaN ? ' (promedio ' + plazo(Math.round(slaS / slaN * 10) / 10) + ')' : '') + '.</span></div><strong>' + pf(g.pOt) + '</strong></div>' +
          '<div class="ex-r"><i>' + ICO.caja + '</i><div><b>Completo</b><span>Todas las líneas entregadas y facturadas con la cantidad pedida. Un solo artículo que falte lo deja incompleto.</span></div><strong>' + pf(g.pIn) + '</strong></div>' +
          '<div class="ex-r ex-r--out"><i>' + ICO.fuera + '</i><div><b>Fuera de la cuenta</b><span>Todavía no se pueden juzgar: ' + nf(sinCerrar) + ' con entregas sin cerrar en SAP y ' + nf(sinDesp) + ' sin despachar.</span></div><strong>' + nf(sinCerrar + sinDesp) + '</strong></div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }
  function animarExplica(entrada) {
    var box = q('#cardExplica'); if (!box || !GS || entrada === false) return;
    gsap.from(qa('.ex-pill, .ex-eq em', box), { opacity: 0, y: 8, scale: .9, duration: .4, stagger: .07, delay: .25, ease: 'back.out(2)', clearProps: 'transform,opacity' });
    gsap.from(qa('.ex-c', box), { opacity: 0, scale: .9, duration: .45, stagger: .08, delay: .5, ease: 'back.out(1.8)', clearProps: 'transform,opacity' });
    qa('.ex-c b', box).forEach(function (b, i) { var n = +b.dataset.n; animCount(b, n, function (v) { return nf(Math.round(v)); }, 1); });
    gsap.from(qa('.ex-r', box), { opacity: 0, x: 12, duration: .45, stagger: .1, delay: .35, ease: 'power3.out', clearProps: 'transform,opacity' });
    gsap.fromTo(q('.ex-c.ok', box), { boxShadow: '0 0 0 0 rgba(74,222,128,.6)' }, { boxShadow: '0 0 0 8px rgba(74,222,128,0)', duration: 1.2, delay: 1, ease: 'power2.out', clearProps: 'boxShadow' });
  }

  function faltaChip(n, txt) { return '<em class="tl-miss" title="' + nf(n) + ' ' + txt + '"><i>' + SV('<path d="M18 6L6 18M6 6l12 12"/>') + '</i><b>' + nf(n) + '</b> ' + txt + '</em>'; }
  function splitBar(ok, tot) { var p = tot ? ok / tot * 100 : 0; return '<span class="tl-split"><span class="ok" data-w="' + p.toFixed(1) + '" style="width:' + p.toFixed(1) + '%"></span><span class="no" data-w="' + (100 - p).toFixed(1) + '" style="width:' + (100 - p).toFixed(1) + '%"></span></span>'; }
  function tile(color, lbl, valHtml, foot, id, accion) {
    return '<div class="ot-tile' + (id ? ' is-click' : '') + '"' + (id ? ' id="' + id + '" role="button" tabindex="0"' : '') + ' style="--c:' + color + '"><div class="ot-tile__h"><i></i>' + esc(lbl) + (accion ? '<span class="ot-tile__go">' + esc(accion) + '<i>' + SV('<path d="M5 12h14M13 6l6 6-6 6"/>') + '</i></span>' : '') + '</div><div class="ot-tile__v">' + valHtml + '</div>' +
      (typeof foot === 'string' ? '<div class="ot-tile__s">' + esc(foot) + '</div></div>' : '<div class="ot-tile__f">' + foot.map(function (f) { return '<div' + (f[2] ? ' class="wide"' : '') + '><b' + (f[2] ? ' class="num"' : '') + ' title="' + esc(String(f[0]).replace(/<[^>]+>/g, '')) + '">' + f[0] + '</b><span>' + esc(f[1]) + '</span></div>'; }).join('') + '</div></div>');
  }
  function barRow(name, sub, pct, color, valTxt, meta, ico) {
    return '<div class="ot-bar' + (ico ? ' has-ico' : '') + '"><div class="ot-bar__n" title="' + esc(name) + '">' + (ico ? '<span class="ot-bar__ico">' + ico + '</span>' : '') + '<span class="ot-bar__tx">' + esc(name) + '<small>' + esc(sub) + '</small></span></div>' +
      '<div class="ot-bar__t"><span data-w="' + Math.max(0, Math.min(100, pct || 0)).toFixed(1) + '" style="background:' + color + '"></span>' + (meta != null ? '<em style="left:' + meta + '%"></em>' : '') + '</div>' +
      '<div class="ot-bar__v" style="color:' + color + '">' + valTxt + '</div></div>';
  }

  function animarResumen(g, pOtif, C, hayTrend, entrada) {
    var off = C * (1 - Math.min(pOtif, 100) / 100);
    var setW = function (sel, w) { var n = q(sel); if (n) n.style.width = w + '%'; };
    if (!GS) {
      q('#gFg').setAttribute('stroke-dashoffset', off);
      q('#gPct').textContent = pf(indPct(g)); q('#mOt').textContent = pf(g.pOt); q('#mIn').textContent = pf(g.pIn);
      [['#sEv', nf(g.evaluados)], ['#tOt', pf(g.pOt)], ['#tIn', pf(g.pIn)], ['#tSr', nf(g.sin_registro)], ['#tSd', nf(g.sin_despacho)]].forEach(function (x) { var n = q(x[0]); if (n) n.textContent = x[1]; });
      var u = q('#tUlt'); if (u) u.textContent = pf(parseFloat(u.dataset.v));
      setW('#bOt', g.pOt || 0); setW('#bIn', g.pIn || 0);
      qa('.ot-bar__t span').forEach(function (s) { s.style.width = s.dataset.w + '%'; });
      return;
    }
    var tl = gsap.timeline();
    // entrada de tarjetas (escalonada)
    tl.from('#otBody .ot-blue, #otBody .ot-tile, #otBody .ot-card', { opacity: 0, y: entrada ? 18 : 10, duration: .5, stagger: .06, ease: 'power3.out', clearProps: 'transform,opacity' }, 0);
    // anillo OTIF
    tl.fromTo('#gFg', { attr: { 'stroke-dashoffset': C } }, { attr: { 'stroke-dashoffset': off }, duration: 1.3, ease: 'power2.out' }, .15);
    tl.from('.ot-gauge', { scale: .88, duration: .6, ease: 'back.out(1.6)', clearProps: 'transform' }, .1);
    animCount(q('#gPct'), indPct(g), function (v) { return pf(v); }, 1.3);
    animCount(q('#mOt'), g.pOt, function (v) { return pf(v); }, 1.1);
    animCount(q('#mIn'), g.pIn, function (v) { return pf(v); }, 1.1);
    animCount(q('#sEv'), g.evaluados, function (v) { return nf(v); }, 1);
    animCount(q('#tOt'), g.pOt, function (v) { return pf(v); }, 1.1);
    animCount(q('#tIn'), g.pIn, function (v) { return pf(v); }, 1.1);
    animCount(q('#tSr'), g.sin_registro, function (v) { return nf(v); }, 1);
    qa('.tl-split span').forEach(function (sp) { sp.style.width = sp.dataset.w + '%'; }); if (GS && entrada !== false) { gsap.fromTo(qa('.tl-split .ok'), { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: 1, delay: .4, ease: 'expo.out', clearProps: 'transform' }); gsap.from(qa('.tl-miss'), { opacity: 0, x: 10, scale: .9, duration: .45, stagger: .1, delay: .8, ease: 'back.out(2.2)', clearProps: 'transform,opacity' }); }
    animCount(q('#tSd'), g.sin_despacho, function (v) { return nf(v); }, 1);
    tl.fromTo('#bOt', { width: '0%' }, { width: (g.pOt || 0) + '%', duration: 1.1, ease: 'power2.out' }, .25);
    tl.fromTo('#bIn', { width: '0%' }, { width: (g.pIn || 0) + '%', duration: 1.1, ease: 'power2.out' }, .32);
    // flujo del proceso + barras
    tl.fromTo('#cardTramos .rt-line span', { width: '0%' }, { width: '100%', duration: 1.1, ease: 'power2.inOut' }, .35);
    tl.from('#cardTramos .rt-i', { scale: 0, rotate: -20, duration: .45, stagger: .16, ease: 'back.out(2.2)', clearProps: 'transform' }, .4);
    tl.from('#cardTramos .rt-n b, #cardTramos .rt-n span, #cardTramos .rt-n em', { opacity: 0, y: 6, duration: .3, stagger: .05, ease: 'power2.out', clearProps: 'transform,opacity' }, .55);
    tl.from('#cardMotivos .ot-bar__ico', { scale: 0, duration: .4, stagger: .06, ease: 'back.out(2.4)', clearProps: 'transform' }, .45);
    // Festejo: si el OTIF llegó a la meta, el anillo late
    if (indPct(g) != null && indPct(g) >= (+CFG.meta_otif || 85)) tl.fromTo('.ot-gauge', { scale: 1 }, { scale: 1.06, duration: .22, yoyo: true, repeat: 3, ease: 'power1.inOut', clearProps: 'transform' }, 1.5);
    qa('.ot-bar__t span').forEach(function (s, i) { gsap.fromTo(s, { width: '0%' }, { width: s.dataset.w + '%', duration: .9, delay: .4 + i * .035, ease: 'power3.out' }); });
  }

  /* ════════════════════════════════════════════════════════════
     ENTREGAS SIN CERRAR — pedidos con alguna entrega que no llegó a
     la etapa 5 (culminado y entregado). Lista para que logística
     las cierre en SAP. Se abre desde la tarjeta naranja.
     ════════════════════════════════════════════════════════════ */
  function fechaHora(iso) {
    if (!iso) return '—';
    var t = CALC.aMin(iso), d = new Date(t * 60000);
    return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  }
  function diasDesde(iso) { if (!iso) return null; return Math.floor((Date.now() - Date.parse(iso)) / 86400000); }
  function etapaChip(e) {
    var n = e.ult_etapa, t = e.etapa_desc || 'Sin etapa';
    var cls = n === 4 ? 'c04' : n === 6 ? 'c06' : 'cxx';
    return '<span class="ot-chip ' + cls + '">' + esc(t.replace(/^0?(\d)\s*-\s*/, '0$1 · ').replace('REGISTRAR ENTRE', 'REGISTRAR ENTREGA').replace('NO ENTREGADO/PE', 'NO ENTREGADO')) + '</span>';
  }
  async function abrirSinCerrar() {
    var peds = SIN_CERRAR.slice(), byDoc = new Map();
    peds.forEach(function (o) { byDoc.set(o.p.doc_vtas, o.p); });
    var bd = el('<div class="modal-bd open ot-modal"><div class="modal-box">' +
      '<div class="modal-hd"><div><h3>Entregas sin cerrar</h3><div class="ot-modal__sub">' + nf(peds.length) + ' pedidos de ' + esc(periodoLbl()) + ' con entregas que no llegaron a la etapa 5 (culminado y entregado)</div></div>' +
        '<button class="modal-x" type="button" aria-label="Cerrar"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button></div>' +
      '<div class="ot-modal__bar"><div class="ot-search"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg><input type="text" placeholder="Buscar pedido, entrega, cliente o chofer…" /></div>' +
        '<span class="ot-count"></span><button class="btn btn--sm" type="button" data-x>' + IC.upload.replace('M17 8l-5-5-5 5M12 3v12', 'M7 10l5 5 5-5M12 15V3') + ' Exportar Excel</button></div>' +
      '<div class="ot-modal__body"><div class="ot-loading" style="padding:50px 20px"><div class="ot-loading__ring"></div><b>Buscando entregas…</b></div></div>' +
      '</div></div>');
    document.body.appendChild(bd);
    var box = q('.modal-box', bd), body = q('.ot-modal__body', bd), inp = q('input', bd), cnt = q('.ot-count', bd), filas = [];
    function cerrar() {
      if (!GS) { bd.remove(); return; }
      gsap.to(box, { opacity: 0, y: 14, scale: .97, duration: .22, ease: 'power2.in' });
      gsap.to(bd, { opacity: 0, duration: .26, delay: .04, onComplete: function () { bd.remove(); } });
    }
    q('.modal-x', bd).addEventListener('click', cerrar);
    bd.addEventListener('click', function (e) { if (e.target === bd) cerrar(); });
    document.addEventListener('keydown', function esc_(e) { if (e.key === 'Escape') { cerrar(); document.removeEventListener('keydown', esc_); } });
    if (GS) { gsap.fromTo(bd, { opacity: 0 }, { opacity: 1, duration: .25 }); gsap.fromTo(box, { opacity: 0, y: 22, scale: .96 }, { opacity: 1, y: 0, scale: 1, duration: .45, ease: 'back.out(1.5)', clearProps: 'transform,opacity' }); }

    try {
      var docs = Array.from(byDoc.keys()), ents = [];
      for (var i = 0; i < docs.length; i += 150) {
        var r = await DB.from('otif_entregas').select('entrega,doc_vtas,almacen,ult_etapa,etapa_desc,ts_transporte,transporte,usuario_transp,nro_manifiesto,ts_entrega').in('doc_vtas', docs.slice(i, i + 150));
        if (r.error) throw r.error;
        ents = ents.concat(r.data);
      }
      filas = ents.filter(function (e) { return e.ult_etapa !== 5; }).map(function (e) {
        var p = byDoc.get(e.doc_vtas) || {};
        return { e: e, p: p, parcial: p.n_entregadas > 0 };
      }).sort(function (a, b) { return (a.e.ts_transporte || '9') < (b.e.ts_transporte || '9') ? -1 : 1; });
    } catch (err) { console.error(err); body.innerHTML = '<div class="ot-soon" style="padding:40px">No se pudieron traer las entregas.</div>'; return; }

    function pintar(f) {
      var t = (f || '').toLowerCase().trim();
      var vis = !t ? filas : filas.filter(function (x) { return [x.e.entrega, x.e.doc_vtas, x.p.cliente_nombre, x.e.usuario_transp, x.e.transporte].join(' ').toLowerCase().indexOf(t) >= 0; });
      cnt.textContent = nf(vis.length) + ' entregas';
      if (!vis.length) { body.innerHTML = '<div class="ot-soon" style="padding:40px">Sin resultados.</div>'; return; }
      body.innerHTML = '<table class="ot-tbl"><thead><tr><th>Entrega</th><th>Pedido</th><th>Cliente</th><th>Alm.</th><th>Etapa</th><th>Chofer</th><th>Transporte</th><th>Salió</th><th class="r">Hace</th></tr></thead><tbody>' +
        vis.slice(0, 400).map(function (x) {
          var d = diasDesde(x.e.ts_transporte);
          return '<tr><td class="b">' + esc(x.e.entrega) + '</td><td>' + esc(x.e.doc_vtas) + (x.parcial ? ' <span class="ot-chip cpar" title="El pedido tiene otras entregas ya registradas">parcial</span>' : '') + '</td>' +
            '<td class="cli" title="' + esc(x.p.cliente_nombre) + '">' + esc(x.p.cliente_nombre || x.p.cliente_cod || '—') + '</td><td>' + esc(x.e.almacen || '—') + '</td><td>' + etapaChip(x.e) + '</td>' +
            '<td>' + esc(x.e.usuario_transp || '—') + '</td><td class="tr" title="' + esc(x.e.transporte || '') + '">' + esc(x.e.transporte || '—') + '</td><td>' + fechaHora(x.e.ts_transporte) + '</td><td class="r">' + (d == null ? '—' : nf(d) + ' d') + '</td></tr>';
        }).join('') + '</tbody></table>' + (vis.length > 400 ? '<div class="ot-more">Se muestran 400 de ' + nf(vis.length) + '. Usá el buscador o exportá a Excel para ver todo.</div>' : '');
      if (GS) gsap.from(qa('tbody tr', body).slice(0, 22), { opacity: 0, x: -8, duration: .28, stagger: .02, ease: 'power2.out', clearProps: 'transform,opacity' });
    }
    pintar('');
    var tmr; inp.addEventListener('input', function () { clearTimeout(tmr); tmr = setTimeout(function () { pintar(inp.value); }, 160); });
    mejorarFiltros(bd);
    setTimeout(function () { inp.focus(); }, 350);

    q('[data-x]', bd).addEventListener('click', async function () {
      try {
        var X = await cargarXLSX();
        var aoa = [['Entrega', 'Pedido', 'Cliente', 'Almacén', 'Etapa', 'Chofer', 'Transporte', 'Manifiesto', 'Salió (fecha y hora)', 'Días desde que salió', 'Pedido con entrega parcial']];
        filas.forEach(function (x) { aoa.push([x.e.entrega, x.e.doc_vtas, x.p.cliente_nombre || x.p.cliente_cod || '', x.e.almacen || '', x.e.etapa_desc || '', x.e.usuario_transp || '', x.e.transporte || '', x.e.nro_manifiesto || '', fechaHora(x.e.ts_transporte), diasDesde(x.e.ts_transporte), x.parcial ? 'Sí' : 'No']); });
        var wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet(aoa);
        ws['!cols'] = [12, 12, 34, 8, 24, 14, 28, 14, 18, 10, 12].map(function (w) { return { wch: w }; });
        X.utils.book_append_sheet(wb, ws, 'Sin cerrar');
        X.writeFile(wb, 'entregas_sin_cerrar_' + CUR + '.xlsx');
        toast('Excel descargado');
      } catch (err) { console.error(err); toast('No se pudo exportar', true); }
    });
  }

  /* ════════════════════════════════════════════════════════════
     TENDENCIA — Día / Semana / Mes (botones en la tarjeta azul)
     Día = días del mes elegido · Semana = últimas 10 semanas ·
     Mes = enero a diciembre del año del mes elegido. Agrupa por fecha de carga del pedido.
     Los meses anteriores se traen solo cuando se piden (caché).
     ════════════════════════════════════════════════════════════ */
  var TMODE = 'mes', TCACHE = {};   // por defecto: tendencia mensual (pedido del usuario)
  var MES_AB = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  function lunesDe(dia) {   // 'YYYY-MM-DD' → lunes de esa semana
    var d = new Date(dia + 'T00:00:00Z'), w = (d.getUTCDay() + 6) % 7;
    return new Date(d.getTime() - w * 86400000).toISOString().slice(0, 10);
  }
  function mesMas(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + pad(m + 1); }
  async function evsDeMeses(yms) {
    var pend = yms.filter(function (ym) { return ym !== CUR && MONTHS.indexOf(ym) >= 0 && !TCACHE[ym]; });
    for (var i = 0; i < pend.length; i += 2) {
      await Promise.all(pend.slice(i, i + 2).map(function (ym) {
        return traerMes(ym);
      }));
    }
    var out = [];
    yms.forEach(function (ym) { if (TCACHE[ym]) out = out.concat(TCACHE[ym]); else if (ym === CUR && !TODOS) out = out.concat(EVS); });
    return out;
  }
  function mesesDelModo(m) {
    if (m === 'mes') { var y = CUR.slice(0, 4); return MESES.map(function (x, i) { return y + '-' + pad(i + 1); }); }
    if (m === 'semana') return [-2, -1, 0].map(function (n) { return mesMas(CUR, n); });
    return [CUR];
  }
  function serie(evs, m) {
    var grp = new Map(), finMes = rangoMes(CUR)[1].slice(0, 10);
    evs.forEach(function (o) {
      if (o.estado !== 'evaluado' || !enScope(o)) return;
      var d = diaPY(o.p.fecha_carga);
      if (m === 'mes' ? d.slice(0, 4) !== CUR.slice(0, 4) : d >= finMes) return;
      var k = m === 'mes' ? d.slice(0, 7) : m === 'semana' ? lunesDe(d) : d;
      if (!grp.has(k)) grp.set(k, [0, 0]);
      var x = grp.get(k); x[0]++; if (o.otif) x[1]++;
    });
    var minN = m === 'dia' ? 10 : 20;
    var ks = Array.from(grp.keys()).filter(function (k) { return grp.get(k)[0] >= minN; }).sort();
    if (m === 'semana') ks = ks.slice(-10);
    return ks.map(function (k) {
      var x = grp.get(k), corto, largo;
      if (m === 'mes') { corto = MESES[+k.slice(5, 7) - 1] + (k.slice(0, 4) !== CUR.slice(0, 4) ? ' ' + k.slice(0, 4) : ''); largo = mesLbl(k); }   // nombre completo, sin abreviar
      else if (m === 'semana') { var fin = new Date(Date.parse(k + 'T00:00:00Z') + 6 * 86400000).toISOString().slice(0, 10); corto = k.slice(8) + '/' + k.slice(5, 7); largo = k.slice(8) + '/' + k.slice(5, 7) + '–' + fin.slice(8) + '/' + fin.slice(5, 7); }
      else { corto = k.slice(8) + '/' + k.slice(5, 7); largo = corto; }
      return { k: k, v: x[1] / x[0] * 100, n: x[0], corto: corto, largo: largo };
    });
  }
  var TXT = {
    dia: { tit: 'Evolución diaria', uno: 'día', unos: 'días', prom: 'Promedio diario', mejor: 'Mejor día', peor: 'Peor día' },
    semana: { tit: 'Evolución semanal', uno: 'semana', unos: 'semanas', prom: 'Promedio semanal', mejor: 'Mejor semana', peor: 'Peor semana' },
    mes: { tit: 'Evolución mensual', uno: 'mes', unos: 'meses', prom: 'Promedio mensual', mejor: 'Mejor mes', peor: 'Peor mes' }
  };
  function moverPill(animar) {
    var seg = q('#trSeg'); if (!seg) return;
    var b = q('[data-m="' + TMODE + '"]', seg), pill = q('.ot-seg__pill', seg);
    qa('button', seg).forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
    var to = { x: b.offsetLeft - 3, width: b.offsetWidth };
    if (GS && animar) gsap.to(pill, { x: to.x, width: to.width, duration: .42, ease: 'back.out(1.6)' });
    else { pill.style.transform = 'translateX(' + to.x + 'px)'; pill.style.width = to.width + 'px'; }
  }
  function montarTendencia(meta) {
    var seg = q('#trSeg'); if (!seg) return;
    qa('button', seg).forEach(function (b) {
      b.addEventListener('click', function () { if (TMODE === b.dataset.m) return; TMODE = b.dataset.m; moverPill(true); pintarTendencia(meta, true); });
    });
    requestAnimationFrame(function () { moverPill(false); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { moverPill(false); });
    pintarTendencia(meta, false);
  }
  async function pintarTendencia(meta, cambio, completo) {
    var inner = q('#trInner'), tt = TXT[TMODE];
    if (!inner) return;
    q('#trTitle').textContent = tt.tit + ' · ' + (TMODE === 'mes' ? 'enero a diciembre ' + CUR.slice(0, 4) : TMODE === 'semana' ? 'últimas semanas' : periodoLbl());
    var yms = mesesDelModo(TMODE), faltan = yms.some(function (ym) { return ym !== CUR && MONTHS.indexOf(ym) >= 0 && !TCACHE[ym]; });
    var token = (pintarTendencia._t = (pintarTendencia._t || 0) + 1);
    if (GS && cambio) {
      await new Promise(function (r) { gsap.to(inner, { opacity: 0, y: 6, duration: .16, ease: 'power1.in', onComplete: r }); });
    }
    var evs;
    if (faltan) {
      // Se dibuja ya con los meses que están en memoria; cuando llega el resto (precarga), se redibuja
      evs = []; yms.forEach(function (ym) { if (TCACHE[ym]) evs = evs.concat(TCACHE[ym]); else if (ym === CUR && !TODOS) evs = evs.concat(EVS); });
      evsDeMeses(yms).then(function () {
        if (token === pintarTendencia._t && q('#trInner') === inner) pintarTendencia(meta, false, true);
      }).catch(function (e) { console.error(e); if (token === pintarTendencia._t) toast('No se pudo traer la tendencia', true); });
    } else {
      try { evs = await evsDeMeses(yms); } catch (e) { console.error(e); toast('No se pudo traer la tendencia', true); evs = EVS; }
    }
    if (token !== pintarTendencia._t) return;     // el usuario ya eligió otro modo
    var s = serie(evs, TMODE), n = s.length, vals = s.map(function (x) { return x.v; });
    var hay = n >= 2, ult = n ? s[n - 1] : null, ant = hay ? s[n - 2] : null;
    var delta = hay ? ult.v - ant.v : null, cls = delta == null ? 'flat' : delta > .5 ? 'up' : delta < -.5 ? 'down' : 'flat';
    var iMax = n ? vals.indexOf(Math.max.apply(null, vals)) : -1, iMin = n ? vals.indexOf(Math.min.apply(null, vals)) : -1;
    var prom = n ? vals.reduce(function (a, v) { return a + v; }, 0) / n : null;
    var paso = n > 12 ? Math.ceil(n / 10) : 1;
    var detalle = !ult ? '' : TMODE === 'mes' ? esc(ult.largo) + (hay ? ' · ' + (delta >= 0 ? '+' : '') + nf(delta, 1) + ' pts vs ' + esc(ant.largo) : '')
      : TMODE === 'semana' ? 'semana ' + esc(ult.largo) + (hay ? ' · ' + (delta >= 0 ? '+' : '') + nf(delta, 1) + ' pts vs la anterior' : '')
      : 'último día (' + esc(ult.corto) + ')' + (hay ? ' · ' + (delta >= 0 ? '+' : '') + nf(delta, 1) + ' pts vs ' + esc(ant.corto) : '');
    inner.innerHTML =
      '<div class="ot-trend__big">' + (ult ? '<i class="' + cls + '">' + (cls === 'up' ? '▲' : cls === 'down' ? '▼' : '●') + '</i><span id="tUlt">' + pf(ult.v) + '</span><small>' + detalle + '</small>' : '<span class="ot-trend__none">Sin datos suficientes</span>') + '</div>' +
      '<div class="ot-trend__ch">' + (hay
        ? (TMODE === 'mes'
          ? (function () {
              var idx = s.map(function (x) { return +x.k.slice(5, 7) - 1; }), con = {}; idx.forEach(function (i) { con[i] = 1; });
              var cur = +CUR.slice(5, 7) - 1;
              return spark(vals, s.map(function (x) { return x.largo + ' · ' + nf(x.n) + ' ped.'; }), meta, 12, idx) +
                '<div class="gspark__x gspark__x--anio">' + MESES.map(function (m, i) {
                  var p = sparkX(i, 12) / 720 * 100;
                  return '<span class="' + (i === cur ? 'on' : con[i] ? '' : 'off') + '" style="left:' + p.toFixed(2) + '%" title="' + m + '">' + MES_AB[i] + '</span>';
                }).join('') + '</div>';
            })()
          : spark(vals, s.map(function (x) { return x.largo + ' · ' + nf(x.n) + ' ped.'; }), meta) + '<div class="gspark__x">' + s.map(function (x, i) { return '<span' + (i === n - 1 ? ' class="on"' : '') + (i % paso && i !== n - 1 ? ' style="visibility:hidden"' : '') + '>' + esc(x.corto) + '</span>'; }).join('') + '</div>')
        : '<div class="ot-trend__msg">' + (faltan ? 'Preparando los demás ' + tt.unos + '…' : (n === 1 ? 'Hay un solo ' + tt.uno + ' con datos. ' : '') + 'Cargá más ' + tt.unos + ' para ver la tendencia.') + '</div>') + '</div>' +
      '<div class="ot-foot">' +
        '<div class="ot-st"><b>' + pf(prom) + '</b><span>' + tt.prom + '</span></div>' +
        '<div class="ot-st"><b>' + (n ? esc(s[iMax].corto) + ' · ' + pf(vals[iMax]) : '—') + '</b><span>' + tt.mejor + '</span></div>' +
        '<div class="ot-st"><b>' + (n ? esc(s[iMin].corto) + ' · ' + pf(vals[iMin]) : '—') + '</b><span>' + tt.peor + '</span></div>' +
      '</div>';
    if (faltan) inner.insertAdjacentHTML('beforeend', '<div class="ot-trend__load"><span></span>Cargando meses…</div>');
    if (!GS) { inner.style.opacity = 1; return; }
    if (completo) {   // llegaron los meses que faltaban: transición suave, sin repetir toda la entrada
      gsap.fromTo(inner, { opacity: .55 }, { opacity: 1, duration: .45, ease: 'power2.out' });
      var ln = q('.gspark__line', inner);
      if (ln && ln.getTotalLength) { var L2 = ln.getTotalLength(); gsap.fromTo(ln, { strokeDasharray: L2, strokeDashoffset: L2 }, { strokeDashoffset: 0, duration: .9, ease: 'power2.inOut', onComplete: function () { ln.style.strokeDasharray = ''; ln.style.strokeDashoffset = ''; } }); }
      gsap.from(qa('.gspark__dot', inner), { scale: 0, transformOrigin: '50% 50%', duration: .32, stagger: .04, delay: .15, ease: 'back.out(2.5)' });
      if (ult) { var tu = q('#tUlt'); if (tu) tu.textContent = pf(ult.v); }
      return;
    }
    gsap.fromTo(inner, { opacity: cambio ? 0 : 1, y: cambio ? 6 : 0 }, { opacity: 1, y: 0, duration: .3, ease: 'power2.out', clearProps: 'transform' });
    var line = q('.gspark__line', inner);
    if (line && line.getTotalLength) {
      var L = line.getTotalLength();
      gsap.fromTo(line, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: cambio ? .9 : 1.2, delay: cambio ? .05 : .3, ease: 'power2.inOut', onComplete: function () { line.style.strokeDasharray = ''; line.style.strokeDashoffset = ''; } });
      gsap.from(q('.gspark__area', inner), { opacity: 0, duration: .7, delay: cambio ? .2 : .6, ease: 'power1.out' });
      gsap.from(qa('.gspark__dot', inner), { scale: 0, transformOrigin: '50% 50%', duration: .38, stagger: Math.min(.07, .6 / n), delay: cambio ? .2 : .55, ease: 'back.out(2.5)' });
    }
    if (ult) animCount(q('#tUlt'), ult.v, function (x) { return pf(x); }, cambio ? .8 : 1.2);
  }

  /* ════════════════════════════════════════════════════════════
     ZONAS (minimalista) — Capital / Interior + departamentos ordenados por
     los pedidos que les faltan para llegar a la meta.
     ════════════════════════════════════════════════════════════ */
  var ZN = { orden: 'faltan', abierto: null, lente: 'red', sel: null, dtab: 'dist' };
  function ajustarAltoZonas() {
    var lay = q('.zn-layout'), st = q('#stage'); if (!lay || !st) return;
    if (window.innerWidth <= 1180) { lay.classList.remove('fit'); lay.style.height = ''; return; }
    lay.classList.add('fit');
    var top = lay.getBoundingClientRect().top - st.getBoundingClientRect().top + st.scrollTop;
    var pb = parseFloat(getComputedStyle(st).paddingBottom) || 0, bb = parseFloat(getComputedStyle(q('#otBody') || st).paddingBottom) || 0;
    lay.style.height = Math.max(460, st.clientHeight - top - pb - bb - 4) + 'px';
  }
  window.addEventListener('resize', function () { if (VIEW === 'zonas') ajustarAltoZonas(); });
  function renderZonas(body, entrada) {
    var evs = EVS.filter(enScope), meta = +CFG.meta_otif || 85, tot = CALC.resumen(evs);
    q('#tbTitle').textContent = 'Cumplimiento por zona';
    q('#tbSub').textContent = 'Entregas según destino · ' + periodoLbl() + ' · ' + ({ tot: 'Total', fer: 'Ferretería', hie: 'Hierros' }[SCOPE]);
    var zonas = CALC.agrupar(evs, function (p) { return p.zona; }).filter(function (z) { return z.evaluados; }).sort(function (a, b) { return a.clave < b.clave ? -1 : 1; });
    var deps = CALC.agrupar(evs, function (p) { return p.departamento; }).filter(function (d) { return d.evaluados; });
    var zonaDe = {}; evs.forEach(function (o) { zonaDe[o.p.departamento] = o.p.zona; });
    deps.forEach(function (d) { d.faltan = faltanParaMeta(d, meta); d.zona = zonaDe[d.clave]; });
    var slaProm = function (lista) { var s = 0, n = 0; lista.forEach(function (o) { if (o.estado === 'evaluado') { s += o.sla; n++; } }); return n ? s / n : null; };
    var mapApi = null;
    ZN._evs = evs; ZN._meta = meta; ZN._zonaDe = zonaDe; ZN._slaProm = slaProm; ZN.dist = null; ZN._pendDist = null;

    var ICO_DEP = SV('<path d="M9 4L3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>'), ICO_PIN = SV('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>');
    function zonaCard(z, op) {
      op = op || {};
      var f = faltanParaMeta(z, meta), lista = op.lista || evs.filter(function (o) { return o.p.zona === z.clave; });
      var cap = op.clase ? op.clase === 'cap' : z.clave === 'Capital';
      return '<div class="ot-blue zn-card ' + (cap ? 'zn-cap' : 'zn-int') + ' st-' + estadoMeta(z.pOtif, meta).c + (op.zona ? ' zn-card--z" data-zona="' + esc(z.clave) + '" role="button" tabindex="0" title="Ver solo los departamentos de ' + esc(z.clave) + '"' : '"') + '>' +
        '<div class="zn-top"><span class="zn-tag"><span class="zn-ico">' + (op.ico || ZONA_ICO[z.clave] || ZONA_ICO.Interior) + '</span><b>' + esc(op.titulo || z.clave) + '</b></span>' +
          '<div class="ot-lbl zn-chips">' + chipEstado(z.pOtif, meta) + (f == null ? '' : chipFaltan(f, meta, true)) + '</div></div>' +
        '<div class="zn-big"><span data-p="' + z.pOtif + '">0%</span><small>en tiempo y forma</small></div>' +
        '<div class="zn-meter"><span data-w="' + Math.min(100, z.pOtif || 0).toFixed(1) + '"></span><em style="left:' + meta + '%"><i>' + pf(meta, 0) + '</i></em></div>' +
        '<div class="ot-foot">' +
          '<div class="ot-st"><b>' + nf(z.evaluados) + '</b><span>Pedidos</span></div>' +
          '<div class="ot-st"><b>' + tiempo(z.cicloMed) + '</b><span>Tiempo habitual</span></div>' +
          '<div class="ot-st"><b>' + plazo(slaProm(lista)) + '</b><span>Plazo</span></div>' +
        '</div></div>';
    }
    body.innerHTML =
      // Diseño en dos columnas: [Capital · Interior · ranking] | [mapa fijo a la derecha]
      '<div class="zn-layout zn-solo">' +
        '<div class="zn-right">' +
          '<div class="zn-stack zn-stack--top zn-stack--duo" id="znDuo">' + zonas.map(function (z) { return zonaCard(z, { zona: true }); }).join('') + '</div>' +
          '<div class="ot-card zn-map" id="znMap"><div class="ot-card__h"><h3>Mapa de cumplimiento</h3><div class="zn-sort" id="znLente"><button type="button" data-l="red">Red logística</button><button type="button" data-l="cumpl">Cumplimiento</button><button type="button" data-l="vol">Volumen</button><button type="button" data-l="falt">Faltantes</button></div></div>' +
            '<div class="zn-map__wrap"><div class="zn-map__box" id="znMapBox"></div><div class="zn-dlist" id="znDList"></div></div><div class="pm-scale" id="znMapLeg"></div></div>' +
        '</div>' +
      '</div>';

    function fila(d, sub) {
      var c = semColor(d.pOtif);
      return '<div class="zn-row' + (sub ? ' sub' : '') + '"' + (sub ? ' data-city="' + esc(d.clave) + '" role="button" tabindex="0" title="Ver quiénes vendieron en ' + esc(tCase(d.clave)) + '"' : ' data-dep="' + esc(d.clave) + '" role="button" tabindex="0"') + '>' +
        (sub ? '<div class="zn-name zn-name--c"><i class="zn-cico">' + SV('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>') + '</i><span>' + esc(tCase(d.clave)) + '<small>' + nf(d.evaluados) + ' pedidos</small></span></div>'
             : '<div class="zn-name zn-name--d"><i class="zn-dico">' + SV('<path d="M9 4L3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>') + '</i><span>' + esc(d.clave) + '<small>' + nf(d.evaluados) + ' pedidos</small></span></div>') +
        '<div class="zn-bar"><div class="ot-bar__t"><span data-w="' + Math.min(100, d.pOtif || 0).toFixed(1) + '" style="background:' + c + '"></span><em style="left:' + meta + '%"></em></div><b style="color:' + c + '">' + pf(d.pOtif) + '<small class="zn-dif">' + (d.pOtif >= meta ? '+' : '−') + nf(Math.abs(d.pOtif - meta), 1) + ' pts</small></b></div>' +
        '<div class="r">' + (d.faltan === 0 ? '<span class="st-chip ok">En meta</span>' : nf(d.faltan)) + '</div>' +
        '<div class="zn-chev">' + (sub ? '<span class="zn-vgo">' + SV('<path d="M9 6l6 6-6 6"/>') + '</span>' : '<svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>') + '</div></div>';
    }
    function ordenar() {
      var k = ZN.orden;
      deps.sort(function (a, b) { return k === 'otif' ? (a.pOtif - b.pOtif) : k === 'otifD' ? (b.pOtif - a.pOtif) : k === 'pedidos' ? (b.evaluados - a.evaluados) : (b.faltan - a.faltan || b.evaluados - a.evaluados); });
      qa('#znSort button').forEach(function (b) { b.classList.toggle('on', b.dataset.o === k); });
    }
    function pintarFilas(animar) {
      if (!q('#znRows')) return;
      ordenar();
      var fsel = ZN.deps && ZN.deps.length > 1 ? ZN.deps : null, visibles = fsel ? deps.filter(function (d) { return fsel.indexOf(d.clave) >= 0; }) : deps;
      ZN._listaFiltrada = !!fsel;
      var fi = q('#znFInfo');
      if (fi) {
        fi.hidden = !fsel;
        fi.innerHTML = fsel ? '<span>' + SV('<path d="M4 5h16l-6 7.5V19l-4 1.5v-8z"/>') + 'Mostrando <b>' + nf(visibles.length) + '</b> de ' + nf(deps.length) + ' departamentos</span><button type="button" id="znFTodos">Ver todos</button>' : '';
        var vt = q('#znFTodos'); if (vt) vt.addEventListener('click', function () { if (mapApi && mapApi.filtro) mapApi.filtro([]); else { ZN.deps = []; pintarFilas(true); } });
      }
      q('#znRows').innerHTML = visibles.map(function (d) { return '<div class="zn-grp' + (ZN.abierto === d.clave ? ' open' : '') + '">' + fila(d, false) + '<div class="zn-sub"></div></div>'; }).join('');
      crecer(qa('#znRows .zn-bar span'), { anim: animar !== false, delay: .1, stagger: .025 });
      if (GS && animar !== false) { gsap.fromTo(qa('#znRows .zn-row').slice(0, 14), { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .5, stagger: .04, ease: 'power3.out', clearProps: 'transform,opacity' }); gsap.from(qa('#znRows .zn-dico').slice(0, 14), { scale: 0, rotation: -20, duration: .45, stagger: .04, delay: .1, ease: 'back.out(2.4)', clearProps: 'transform' }); }
      qa('#znRows .zn-row[data-dep]').forEach(function (r) {
        r.addEventListener('mouseenter', function () { if (mapApi) mapApi.foco(r.dataset.dep); });
        r.addEventListener('mouseleave', function () { if (mapApi) mapApi.foco(null); });
        var go = function () {
          var dep = r.dataset.dep, abierto = r.parentNode.classList.contains('open');
          toggleDep(r.parentNode, dep);
          if (mapApi && mapApi.filtro) { ZN._desdeLista = true; mapApi.filtro(abierto ? [] : [dep]); }
        };
        r.addEventListener('click', go); r.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      });
      if (ZN.abierto) { var g = qa('#znRows .zn-grp').filter(function (x) { return x.classList.contains('open'); })[0]; if (g) llenarSub(g, ZN.abierto, false); }
    }
    function llenarSub(grp, dep, animar) {
      var subs = CALC.agrupar(evs.filter(function (o) { return o.p.departamento === dep; }), function (p) { return p.region_nombre || p.region_cod || '—'; })
        .filter(function (c) { return c.evaluados; }).sort(function (a, b) { return b.evaluados - a.evaluados; });
      subs.forEach(function (c) { c.faltan = faltanParaMeta(c, meta); });
      var box = q('.zn-sub', grp), evDep = evs.filter(function (o) { return o.p.departamento === dep; });
      box.innerHTML = '<div class="zn-subh"><span>Ciudades de <b>' + esc(dep) + '</b> · ' + nf(subs.length) + '</span><button type="button" class="zn-vbtn">' + SV('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.6a3.5 3.5 0 010 6.8M18.5 14.8c1.7.8 2.8 2.6 3 5.2"/>') + 'Vendedores de ' + esc(dep) + '<em class="zn-vbtn__n">' + nf(new Set(evDep.map(function (o) { return o.p.vendedor_nombre || o.p.vendedor_cod; }).filter(Boolean)).size) + '</em></button></div>' +
        subs.map(function (c) { return fila(c, true); }).join('');
      q('.zn-vbtn', box).addEventListener('click', function (e) { e.stopPropagation(); abrirVendedores(dep, 'Departamento · ' + (zonaDe[dep] || ''), evDep, { dep: dep }); });
      var marcarGeo = function () {
        qa('.zn-row[data-city]', box).forEach(function (r) {
          var m = window.OtifGeo && OtifGeo.distritoDe(r.dataset.city, dep);
          r.dataset.geo = m ? m.dep + '|' + m.n : '';
          var nm = q('.zn-name--c span', r);
          if (nm && !m && !q('.zn-nogeo', nm)) nm.insertAdjacentHTML('beforeend', '<em class="zn-nogeo" title="Esta localidad de SAP no coincide con un distrito oficial: no se ubica en el mapa">sin ubicar</em>');
        });
      };
      if (window.OtifGeo) { if (OtifGeo.listo()) marcarGeo(); else OtifGeo.cargar().then(marcarGeo).catch(function () {}); }
      qa('.zn-row[data-city]', box).forEach(function (r) {
        var vend = function () { var c = r.dataset.city; irDetalleCon(evDep.filter(function (o) { return (o.p.region_nombre || o.p.region_cod || '—') === c; }), tCase(c), dep); return; abrirVendedores(tCase(c), dep + ' · ' + (zonaDe[dep] || ''), evDep.filter(function (o) { return (o.p.region_nombre || o.p.region_cod || '—') === c; }), { dep: dep, city: c }); };

        var go = function () { var g = r.dataset.geo; if (g && mapApi && mapApi.distrito) { var p = g.split('|'); mapApi.distrito(p[1], p[0]); } else vend(); };
        r.addEventListener('mouseenter', function () { var g = r.dataset.geo; if (g && mapApi && mapApi.focoDist) mapApi.focoDist(g.split('|')[1]); });
        r.addEventListener('mouseleave', function () { if (mapApi && mapApi.focoDist) mapApi.focoDist(null); });
        r.addEventListener('click', go); r.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      });
      var barras = qa('.zn-bar span', box);
      if (!GS || animar === false) { barras.forEach(function (s) { s.style.width = s.dataset.w + '%'; }); box.style.height = 'auto'; return; }
      gsap.killTweensOf(box); box.style.height = 'auto';
      gsap.fromTo(box, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: .5, ease: 'expo.out', clearProps: 'clipPath' });
      var vis = qa('.zn-subh, .zn-row', box).slice(0, 10);       // solo lo que se ve se anima
      gsap.fromTo(vis, { opacity: 0, y: -10 }, { opacity: 1, y: 0, duration: .42, stagger: .035, delay: .05, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from(qa('.zn-cico', box).slice(0, 9), { scale: 0, duration: .4, stagger: .035, delay: .12, ease: 'back.out(2.6)', clearProps: 'transform' });
      crecer(barras.slice(9), { anim: false });
      crecer(barras.slice(0, 9), { delay: .15, stagger: .03, dur: .6 });
    }
    function enfocarFila(fila0) {
      var rows = q('#znRows'); if (!rows || !fila0) return;
      var t = rows.scrollTop + (fila0.getBoundingClientRect().top - rows.getBoundingClientRect().top);
      if (Math.abs(t - rows.scrollTop) < 3) return;
      if (GS) gsap.to(rows, { scrollTop: t, duration: .55, ease: 'power3.inOut', overwrite: true }); else rows.scrollTop = t;
    }
    function toggleDep(grp, dep) {
      var abierto = grp.classList.contains('open'), rows = q('#znRows'), fila0 = q('.zn-row', grp);
      var antes = fila0.getBoundingClientRect().top;
      var fijar = function () { var d = fila0.getBoundingClientRect().top - antes; if (Math.abs(d) > .5) rows.scrollTop += d; };   // ancla la fila tocada
      qa('#znRows .zn-grp.open').forEach(function (g) {
        if (g === grp) return;
        g.classList.remove('open'); var b = q('.zn-sub', g);
        var arriba = g.compareDocumentPosition(grp) & Node.DOCUMENT_POSITION_FOLLOWING;
        if (GS) { gsap.killTweensOf(b); b.style.height = '0'; b.innerHTML = ''; if (arriba) fijar(); }
        else { b.innerHTML = ''; b.style.height = '0'; if (arriba) fijar(); }
      });
      if (abierto) {
        grp.classList.remove('open'); ZN.abierto = null; var b2 = q('.zn-sub', grp);
        if (GS) { gsap.killTweensOf(b2); gsap.to(b2, { clipPath: 'inset(0 0 100% 0)', duration: .28, ease: 'power3.in', onComplete: function () { b2.style.height = '0'; b2.innerHTML = ''; gsap.set(b2, { clearProps: 'clipPath' }); } }); } else { b2.innerHTML = ''; b2.style.height = '0'; }
      } else {
        grp.classList.add('open'); ZN.abierto = dep; llenarSub(grp, dep, true);
        // si la fila quedó muy abajo, se acerca suave al inicio de la tabla para ver sus ciudades
        setTimeout(function () { enfocarFila(fila0); }, GS ? 300 : 0);
      }
    }
    qa('#znSort button').forEach(function (b) {
      b.addEventListener('click', function () {
        if (ZN.orden === b.dataset.o) return;
        ZN.orden = b.dataset.o;
        var antes = {};
        qa('#znRows .zn-grp').forEach(function (g) { antes[q('.zn-row', g).dataset.dep] = g.getBoundingClientRect().top; });
        pintarFilas(false);
        if (!GS) return;
        qa('#znRows .zn-grp').forEach(function (g, i) {
          var k = q('.zn-row', g).dataset.dep, dy = (antes[k] || 0) - g.getBoundingClientRect().top;
          if (Math.abs(dy) > 1) gsap.from(g, { y: dy, duration: .7, delay: Math.min(i, 12) * .015, ease: 'expo.inOut', force3D: true, clearProps: 'transform' });
        });
      });
    });
    ZN._alFiltrar = function () {
      var l = ZN.deps || [];
      if (ZN._desdeLista) { ZN._desdeLista = false; if (ZN._listaFiltrada && l.length <= 1) pintarFilas(false); return; }
      if (l.length <= 1) {
        if (ZN._listaFiltrada) pintarFilas(false);
        var ab = qa('#znRows .zn-grp.open')[0];
        if (l.length === 1) {
          var rr = qa('#znRows .zn-row[data-dep]').filter(function (x) { return x.dataset.dep === l[0]; })[0];
          if (rr && !rr.parentNode.classList.contains('open')) toggleDep(rr.parentNode, l[0]); else if (rr) enfocarFila(rr);
        } else if (ab) toggleDep(ab, q('.zn-row', ab).dataset.dep);
        return;
      }
      if (ZN.abierto && l.length && l.indexOf(ZN.abierto) < 0) ZN.abierto = null;
      var abrir = l.length ? l[l.length - 1] : null;   // se despliega el último elegido
      if (abrir) ZN.abierto = null;
      pintarFilas(true);
      if (abrir) { var r = q('#znRows .zn-row[data-dep="' + abrir + '"]'); if (r) toggleDep(r.parentNode, abrir); }
      if (!l.length) return;
      var rows = q('#znRows'); if (!rows) return;
      if (GS) gsap.to(rows, { scrollTop: 0, duration: .5, ease: 'power3.inOut' }); else rows.scrollTop = 0;
      var st = q('#stage'); if (st && st.scrollTop > 0) { if (GS) gsap.to(st, { scrollTop: 0, duration: .5, ease: 'power3.inOut' }); else st.scrollTop = 0; }
      if (GS) gsap.fromTo('#znFInfo', { backgroundColor: '#CFE4FA' }, { backgroundColor: '#EEF5FC', duration: 1.2, ease: 'power1.out', clearProps: 'backgroundColor' });
    };
    // ── Indicadores superiores sincronizados con el mapa: país → zonas; departamento → depto + su zona; distrito → distrito + depto
    var duoNivel = 'pais';
    function animarDuo(cards, entrar) {
      cards.forEach(function (c, i) {
        var n = q('[data-p]', c), m = q('.zn-meter span', c);
        if (GS) gsap.from(q('.zn-ico', c), { scale: 0, rotate: -25, duration: .5, delay: .1 + i * .1, ease: 'back.out(2.4)', clearProps: 'transform' });
        animCount(n, parseFloat(n.dataset.p), function (v) { return pf(v); }, entrar ? 1.1 : .8);
        crecer([m], { dur: entrar ? 1.1 : .8, delay: .15 + i * .1 });
      });
    }
    function enlazarZonas() {
      qa('#znDuo .zn-card--z').forEach(function (c) {
        var go = function () { var z = c.dataset.zona, l = deps.filter(function (d) { return d.zona === z; }).map(function (d) { return d.clave; }); if (mapApi && mapApi.filtro) mapApi.filtro(l); };
        c.addEventListener('click', go); c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      });
    }
    ZN._alDrill = function (dep, dist) {
      var duo = q('#znDuo'); if (!duo) return;
      var nivel = dist ? 'dist:' + dist.nombre : dep ? 'dep:' + dep : 'pais';
      if (nivel === duoNivel) return; duoNivel = nivel;
      var html;
      if (dist) {
        var gd = deps.filter(function (d) { return d.clave === dep; })[0];
        html = zonaCard(dist.g, { titulo: tCase(dist.nombre), ico: ICO_PIN, clase: 'cap', lista: dist.evs }) +
          (gd ? zonaCard(gd, { titulo: dep, ico: ICO_DEP, clase: 'int', lista: evs.filter(function (o) { return o.p.departamento === dep; }) }) : '');
      } else if (dep) {
        var gd2 = deps.filter(function (d) { return d.clave === dep; })[0], z = gd2 && zonas.filter(function (x) { return x.clave === gd2.zona; })[0];
        html = gd2 ? zonaCard(gd2, { titulo: dep, ico: ICO_DEP, clase: 'cap', lista: evs.filter(function (o) { return o.p.departamento === dep; }) }) + (z ? zonaCard(z, { zona: true }) : '') : null;
      }
      if (!html) html = zonas.map(function (z2) { return zonaCard(z2, { zona: true }); }).join('');
      var poner = function () { duo.innerHTML = html; enlazarZonas(); var cs = qa('.zn-card', duo); animarDuo(cs, false); if (GS) gsap.fromTo(cs, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: .4, stagger: .07, ease: 'power3.out', clearProps: 'transform,opacity' }); };
      if (GS) gsap.to(qa('.zn-card', duo), { opacity: 0, y: -8, duration: .18, stagger: .04, ease: 'power1.in', onComplete: poner, overwrite: true }); else poner();
    };
    enlazarZonas();
    ajustarAltoZonas();
    pintarFilas(entrada);
    setTimeout(function () { if (!q('#znMapBox') || VIEW !== 'zonas') return; mapApi = pintarMapa(deps, meta, entrada, function (dep) {
      var r = qa('#znRows .zn-row[data-dep]').filter(function (x) { return x.dataset.dep === dep; })[0];
      if (!r) return;
      if (!r.parentNode.classList.contains('open')) toggleDep(r.parentNode, dep);
      var rows = q('#znRows'), top = r.getBoundingClientRect().top - rows.getBoundingClientRect().top + rows.scrollTop - 8;
      if (GS) gsap.to(rows, { scrollTop: top, duration: .6, ease: 'power2.inOut' }); else rows.scrollTop = top;
      if (GS) gsap.fromTo(r, { backgroundColor: '#dbeafe' }, { backgroundColor: 'rgba(0,0,0,0)', duration: 1.4, delay: .4, ease: 'power1.out', clearProps: 'backgroundColor' });
    }); }, GS && entrada !== false ? 380 : 0);   // el mapa se dibuja cuando termina la entrada de la página

    // animación de las tarjetas de zona
    animarDuo(qa('#znDuo .zn-card'), true);
    if (GS && entrada !== false) {
      gsap.from('.zn-card', { opacity: 0, y: 18, duration: .5, stagger: .08, ease: 'power3.out', clearProps: 'transform,opacity' });
    }
  }

  /* ════════════════════════════════════════════════════════════
     VENDEDORES Y CLIENTES (minimalista)
     Nombre · barra % en tiempo y forma · faltan para la meta.
     Tocar una fila abre el Detalle filtrado.
     ════════════════════════════════════════════════════════════ */
  var VC = { tipo: 'vend', orden: 'faltan', q: '', limit: 25 };
  /* ════════════════════════════════════════════════════════════
     REPARTIDORES — por usuario de transporte de SAP (otif_entregas.usuario_transp)
     Reparto = salida en transporte → entrega al cliente de CADA entrega,
     comparado con el plazo del pedido. Config: CFG.repartidores
     { USUARIO: { n: 'Nombre', on: true|false } } (se guarda en otif_config).
     ════════════════════════════════════════════════════════════ */
  var REP = { orden: 'ent', q: '' }, ENTCACHE = {};
  // Transportadoras, retiros y traslados: arrancan fuera del reporte (se pueden tildar)
  var REP_NO = { JCEX: 1, TSI: 1, RUTA10: 1, 'RUTA 10': 1, RUTA3: 1, 'RUTA 3': 1, OCCEXPRES: 1, LNE: 1, EMPAQRETI: 1, CLIENTES: 1, ATLDEPDB: 1 };
  function repCfg(u) { var c = (CFG.repartidores || {})[u]; return { n: c && c.n ? c.n : '', on: c ? c.on !== false : !REP_NO[u], z: c && c.z ? c.z : '' }; }
  function repNombre(u) { var c = repCfg(u); return c.n || u; }
  async function entregasMes(ym, alProg) {
    if (ENTCACHE[ym]) return ENTCACHE[ym];
    var c = MCACHE[ym]; if (!c) return [];
    var docs = c.rows.map(function (p) { return p.doc_vtas; }), lotes = [], out = [], hechos = 0;
    for (var i = 0; i < docs.length; i += 150) lotes.push(docs.slice(i, i + 150));
    for (var j = 0; j < lotes.length; j += 6) {
      var r = await Promise.all(lotes.slice(j, j + 6).map(function (lt) { return paginar(function () { return DB.from('otif_entregas').select('entrega,doc_vtas,usuario_transp,ts_transporte,ts_entrega,ult_etapa').in('doc_vtas', lt).order('entrega'); }); }));
      r.forEach(function (x) { out = out.concat(x); }); hechos += r.length;
      if (alProg) alProg(hechos / lotes.length);
    }
    ENTCACHE[ym] = out; return out;
  }
  function renderRepartidores(body, entrada) {
    var meta = +CFG.meta_otif || 85;
    q('#tbTitle').textContent = 'Repartidores';
    q('#tbSub').textContent = 'Reparto por usuario de transporte · ' + periodoLbl() + ' · ' + ({ tot: 'Total', fer: 'Ferretería', hie: 'Hierros' }[SCOPE]);
    var meses = TODOS ? MONTHS.slice() : [CUR];
    var falta = meses.filter(function (m) { return !ENTCACHE[m]; });
    if (falta.length) {
      var R = 26, C2 = (2 * Math.PI * R).toFixed(1);
      body.innerHTML = '<div class="rp-load"><div class="rp-load__c"><svg viewBox="0 0 64 64"><circle class="bg" cx="32" cy="32" r="' + R + '"/><circle class="fg" id="rpRing" cx="32" cy="32" r="' + R + '" stroke-dasharray="' + C2 + '" stroke-dashoffset="' + C2 + '"/></svg><b id="rpW">0%</b></div><span>Cargando repartidores</span></div>';
      if (GS) gsap.from('.rp-load', { opacity: 0, scale: .9, duration: .4, ease: 'back.out(1.8)' });
      var rpSt = { v: 0 }, rpTw = null, rpIr = function (p) { if (!GS) { rpSt.v = p; pintaR(); return; } if (rpTw) rpTw.kill(); rpTw = gsap.to(rpSt, { v: p, duration: .35, ease: 'power2.out', onUpdate: pintaR }); };
      var pintaR = function () { var w = q('#rpW'), r = q('#rpRing'); if (w) w.textContent = Math.round(rpSt.v) + '%'; if (r) r.setAttribute('stroke-dashoffset', (C2 * (1 - rpSt.v / 100)).toFixed(1)); };
      (async function () {
        for (var k = 0; k < falta.length; k++) {
          await entregasMes(falta[k], function (fr) { rpIr((k + fr) / falta.length * 100); });
          if (VIEW !== 'repartidores') return;
        }
        renderRepartidores(body, entrada);
      })().catch(function (e) { console.error(e); body.innerHTML = '<div class="empty">' + IC.empty + '<h3>No se pudieron traer las entregas</h3></div>'; });
      return;
    }
    // pedidos del período (en el alcance) → entregas por usuario
    var porDoc = {}; EVS.forEach(function (o) { if (enScope(o)) porDoc[o.p.doc_vtas] = o; });
    var U = {}, todos = {};
    meses.forEach(function (ym) {
      ENTCACHE[ym].forEach(function (e) {
        var o = porDoc[e.doc_vtas], u = e.usuario_transp; if (!o || !u) return;
        todos[u] = (todos[u] || 0) + 1;
        if (!repCfg(u).on) return;
        var x = U[u] = U[u] || { u: u, n: 0, ent: 0, ok: 0, rep: [], sc: 0, ne: 0, cap: 0, ped: {} };
        x.n++; x.ped[e.doc_vtas] = 1; if (o.p.zona === 'Capital') x.cap++;
        if (e.ult_etapa === 6) x.ne++;
        if (e.ts_entrega && e.ts_transporte && e.ts_entrega >= e.ts_transporte) {
          var j = CALC.jornadas(CALC.aMin(e.ts_transporte), CALC.aMin(e.ts_entrega)); x.ent++; x.rep.push(j); if (j <= o.sla + 1e-9) x.ok++;
        } else if (!e.ts_entrega && e.ult_etapa !== 6) x.sc++;
      });
    });
    REP._todos = todos;
    var lista = Object.keys(U).map(function (k) {
      var x = U[k]; x.p = x.ent ? x.ok / x.ent * 100 : null; x.med = mediana(x.rep); x.nom = repNombre(k);
      x.comp = 0; x.inc = 0;
      Object.keys(x.ped).forEach(function (d) { var o = porDoc[d]; if (!o || o.estado !== 'evaluado' || o.noEnt) return; if (o.inf) x.comp++; else x.inc++; });
      x.pc = x.comp + x.inc ? x.comp / (x.comp + x.inc) * 100 : null;
      return x;
    }).filter(function (x) { return x.n; });
    var tot = lista.reduce(function (a, x) { a.n += x.n; a.ent += x.ent; a.ok += x.ok; a.sc += x.sc; a.ne += x.ne; a.comp += x.comp; a.inc += x.inc; return a; }, { n: 0, ent: 0, ok: 0, sc: 0, ne: 0, comp: 0, inc: 0 });
    var pComp = tot.comp + tot.inc ? tot.comp / (tot.comp + tot.inc) * 100 : null;
    var pTot = tot.ent ? tot.ok / tot.ent * 100 : null, sinCfg = Object.keys(todos).filter(function (u) { return !(CFG.repartidores || {})[u]; }).length;
    var kpi = function (ic, t, v, sub) { return '<div class="mm-k"><span class="mm-k__i">' + ic + '</span><div><small>' + t + '</small><b>' + v + '</b><em>' + sub + '</em></div></div>'; };
    body.innerHTML =
      '<div class="ot-card rp-card">' +
        '<div class="rp-bar"><div class="rg-leg"><span><i class="ok"></i>Completos</span><span><i class="no"></i>Incompletos</span></div><div class="zn-sort" id="rpOrd"><button type="button" data-o="ent">Más pedidos</button><button type="button" data-o="comp">Menor % completos</button><button type="button" data-o="plazo">Menor % a tiempo</button><button type="button" data-o="sc">Más sin cerrar</button><button type="button" data-o="tiempo">Más lentos</button></div>' +
          '<div class="ot-search vc-q"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg><input type="text" id="rpQ" placeholder="Buscar repartidor…" value="' + esc(REP.q) + '"/></div>' +
          (true ? '<button type="button" class="rp-cfg" id="rpCfg">' + SV('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>') + 'Configurar repartidores' + (sinCfg ? '<em>' + nf(sinCfg) + ' nuevos</em>' : '') + '</button>' : '') +
        '</div>' +
        '<div id="rpRows"></div>' +
      '</div>';
    function pintar(animar) {
      var qq = REP.q.toLowerCase().trim();
      var l = lista.filter(function (x) { return !qq || (x.nom + ' ' + x.u).toLowerCase().indexOf(qq) >= 0; });
      var o = REP.orden;
      l.sort(function (a, b) { return o === 'ent' ? (b.comp + b.inc) - (a.comp + a.inc) : o === 'sc' ? b.sc - a.sc : o === 'comp' ? ((a.pc == null ? 999 : a.pc) - (b.pc == null ? 999 : b.pc)) || b.n - a.n : o === 'tiempo' ? (b.med || 0) - (a.med || 0) : ((a.p == null ? 999 : a.p) - (b.p == null ? 999 : b.p)) || b.n - a.n; });
      qa('#rpOrd button').forEach(function (b) { b.classList.toggle('on', b.dataset.o === o); });
      // Ranking horizontal por zona: nombre completo, barra apilada por volumen y métricas en columnas
      var graf = function (zona, arr, cls) {
        var t = arr.reduce(function (a2, x) { a2.ok += x.ok; a2.ent += x.ent; a2.c += x.comp; a2.i += x.inc; a2.n += x.n; a2.sc += x.sc; return a2; }, { ok: 0, ent: 0, c: 0, i: 0, n: 0, sc: 0 });
        var pt = t.ent ? t.ok / t.ent * 100 : null, pc2 = t.c + t.i ? t.c / (t.c + t.i) * 100 : null;
        var head = '<div class="rg-h"><div class="rg-t">' + (ZONA_ICO[zona] || '') + '<b>' + zona + '</b><span>' + nf(arr.length) + ' repartidores</span></div>' +
          '<div class="rg-k"><div><b>' + nf(t.c + t.i) + '</b><span>pedidos</span></div><div><b class="ok">' + pf(pc2, 0) + '</b><span>completos</span></div><div><b>' + pf(pt, 0) + '</b><span>a tiempo</span></div><div><b class="sc">' + nf(t.sc) + '</b><span>sin cerrar</span></div></div></div>';
        if (!arr.length) return '<div class="rg rh ' + cls + '">' + head + '<div class="tp-wait">Sin repartidores en ' + zona + '.</div></div>';
        var mx = Math.max.apply(null, arr.map(function (x) { return x.comp + x.inc; })) || 1;
        return '<div class="rg rh ' + cls + '">' + head +
          '<div class="rh-hd"><span>#</span><span>Repartidor</span><span>Pedidos · completos / incompletos</span><span class="r">Completos</span><span class="r">A tiempo</span><span class="r">Sin cerrar</span></div>' +
          '<div class="rh-list">' + arr.map(function (x, ix) {
            var tot2 = x.comp + x.inc, w = tot2 / mx * 100, wc = tot2 ? x.comp / tot2 * 100 : 0;
            return '<div class="rh-r rg-c" data-u="' + esc(x.u) + '" tabindex="0" role="button">' +
              '<i class="rg-pos' + (ix < 3 ? ' top' : '') + '">' + (ix + 1) + '</i>' +
              '<span class="rh-n" title="' + esc(x.nom) + ' · ' + esc(x.u) + '">' + esc(x.nom) + '</span>' +
              '<span class="rh-b"><span class="rh-bt" style="width:' + w.toFixed(1) + '%"><span class="ok" style="width:' + wc.toFixed(1) + '%"></span><span class="no" style="width:' + (100 - wc).toFixed(1) + '%"></span></span><b>' + nf(tot2) + '</b></span>' +
              '<span class="r rh-pc" style="color:' + semColor(x.pc) + '">' + (x.pc == null ? '—' : pf(x.pc, 0)) + '</span>' +
              '<span class="r rh-pt" style="color:' + semColor(x.p) + '">' + (x.p == null ? '—' : pf(x.p, 0)) + '</span>' +
              '<span class="r">' + (x.sc ? '<span class="rp-sc">' + nf(x.sc) + '</span>' : '<span class="rp-0">—</span>') + '</span></div>';
          }).join('') + '</div></div>';
      };
      var esCap = function (x) { var z = repCfg(x.u).z; return z ? z === 'Capital' : x.cap / x.n >= .5; };
      var cap = l.filter(esCap), inte = l.filter(function (x) { return !esCap(x); });
      q('#rpRows').innerHTML = l.length ? graf('Capital', cap, 'cap') + graf('Interior', inte, 'int')
        : '<div class="tp-wait">' + (lista.length ? 'Ningún repartidor coincide con la búsqueda.' : 'No hay repartidores tildados con entregas en este período. Configuralos con el botón de arriba.') + '</div>';
      // ficha al pasar el mouse
      var tip = q('#rpTip'); if (!tip) { tip = el('<div class="mm-tip" id="rpTip" hidden></div>'); body.appendChild(tip); }
      qa('#rpRows .rg-c').forEach(function (c2) {
        var x = U[c2.dataset.u];
        c2.addEventListener('mouseenter', function () {
          tip.innerHTML = '<b>' + esc(x.nom) + ' <em>' + esc(x.u) + '</em></b>' +
            '<div><span>Pedidos</span><strong>' + nf(x.comp + x.inc) + '</strong></div>' +
            '<div><span>Completos</span><strong class="up">' + nf(x.comp) + ' · ' + pf(x.pc, 0) + '</strong></div>' +
            '<div><span>Incompletos</span><strong class="down">' + nf(x.inc) + '</strong></div>' +
            '<div><span>A tiempo</span><strong>' + pf(x.p, 1) + '</strong></div>' +
            '<div><span>Tiempo habitual</span><strong>' + tiempo(x.med, true) + '</strong></div>' +
            '<div><span>Sin cerrar</span><strong>' + nf(x.sc) + '</strong></div>';
          tip.hidden = false; if (GS) gsap.fromTo(tip, { opacity: 0, y: 4 }, { opacity: 1, y: 0, duration: .16 });
        });
        c2.addEventListener('mousemove', function (e) { var r = body.getBoundingClientRect(), w = tip.offsetWidth || 200, xx = e.clientX - r.left + 14; if (xx + w > r.width - 6) xx = e.clientX - r.left - w - 14; tip.style.left = xx + 'px'; tip.style.top = (e.clientY - r.top + body.scrollTop - 10) + 'px'; });
        c2.addEventListener('mouseleave', function () { tip.hidden = true; });
      });
      if (GS && animar !== false) {
        gsap.from(qa('#rpRows .rg'), { opacity: 0, y: 14, duration: .45, stagger: .12, ease: 'power3.out', clearProps: 'transform,opacity' });
        gsap.fromTo(qa('#rpRows .rh-bt'), { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: .8, stagger: .025, delay: .15, ease: 'expo.out', clearProps: 'transform' });
        gsap.from(qa('#rpRows .rh-r'), { opacity: 0, x: -10, duration: .35, stagger: .02, delay: .05, ease: 'power3.out', clearProps: 'transform,opacity' });
        gsap.from(qa('#rpRows .rh-b b, #rpRows .rh-pc, #rpRows .rh-pt'), { opacity: 0, duration: .35, stagger: .01, delay: .55, ease: 'power1.out', clearProps: 'opacity' });
        gsap.from(qa('#rpRows .rg-pos'), { scale: 0, duration: .4, stagger: .03, delay: .6, ease: 'back.out(2.6)', clearProps: 'transform' });
        gsap.from(qa('#rpRows .rg-k > div'), { opacity: 0, y: 6, duration: .35, stagger: .05, delay: .2, ease: 'power2.out', clearProps: 'transform,opacity' });
      }
      qa('#rpRows .rg-c').forEach(function (r) {
        r.addEventListener('click', function () {
          var x = U[r.dataset.u]; DET.q = ''; DET.estado = DET.zona = DET.depto = DET.vend = DET.cond = DET.ciu = ''; DET.limit = 200;
          DET.marca = { docs: x.ped, n: Object.keys(x.ped).length, lugar: 'el repartidor ' + x.nom, vend: '', nuevo: true, soloMarca: true }; ir('detalle');
        });
      });
    }
    ajustarRep();
    pintar(entrada);
    qa('#rpOrd button').forEach(function (b) { b.addEventListener('click', function () { if (REP.orden === b.dataset.o) return; REP.orden = b.dataset.o; pintar(true); }); });
    q('#rpQ').addEventListener('input', function () { REP.q = this.value; pintar(false); });
    var bc = q('#rpCfg'); if (bc) bc.addEventListener('click', function () { configRepartidores(body); });
    qa('.mm-k [data-p]', body).forEach(function (kv) { animCount(kv, +kv.dataset.p, function (v) { return pf(v); }, 1.1); });
    if (GS && entrada !== false) {
      gsap.from('.rp-card', { opacity: 0, y: 18, duration: .5, delay: .15, ease: 'power3.out', clearProps: 'transform,opacity' });
    }
  }
  // Configuración: todos los usuarios con entregas, nombre editable y casilla "entra al reporte"
  function ajustarRep() {
    var card = q('.rp-card'), st = q('#stage'); if (!card || !st || window.innerWidth <= 1100) { if (card) card.style.height = ''; return; }
    var top = card.getBoundingClientRect().top - st.getBoundingClientRect().top + st.scrollTop;
    var pb = parseFloat(getComputedStyle(st).paddingBottom) || 0, bb = parseFloat(getComputedStyle(q('#otBody') || st).paddingBottom) || 0;
    card.style.height = Math.max(520, st.clientHeight - top - pb - bb - 6) + 'px';
  }
  window.addEventListener('resize', function () { if (VIEW === 'repartidores') ajustarRep(); });
  function configRepartidores(body) {
    var todos = REP._todos || {}, cfg = JSON.parse(JSON.stringify(CFG.repartidores || {}));
    Object.keys(cfg).forEach(function (u) { if (!(u in todos)) todos[u] = 0; });
    var us = Object.keys(todos).sort(function (a, b) { return todos[b] - todos[a]; });
    var bd = el('<div class="modal-bd open rp-modal"><div class="modal-box">' +
      '<div class="modal-hd"><div><h3>Configurar repartidores</h3><div class="ot-modal__sub">Nombre, si entra al reporte y su zona · ' + nf(us.length) + ' usuarios de transporte en ' + esc(periodoLbl()) + '</div></div><button class="modal-x" type="button" aria-label="Cerrar"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button></div>' +
      '<div class="rpc-bar"><div class="ot-search"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg><input type="text" placeholder="Buscar usuario o nombre…"/></div><button type="button" class="rpc-all" data-v="1">Tildar todos</button><button type="button" class="rpc-all" data-v="0">Destildar todos</button></div>' +
      '<div class="rpc-list">' + us.map(function (u) {
        var c = cfg[u] || {}, on = u in cfg ? c.on !== false : !REP_NO[u], z = c.z || '';
        return '<label class="rpc-r" data-u="' + esc(u) + '"><span class="opc__i"><input type="checkbox"' + (on ? ' checked' : '') + '><span class="opc__b"><i></i></span></span><span class="rpc-u"><b>' + esc(u) + '</b><small>' + nf(todos[u]) + ' entregas</small></span><input type="text" class="rpc-n" placeholder="Nombre del repartidor" value="' + esc(c.n || '') + '"/>' +
          '<span class="rpc-z" role="radiogroup" aria-label="Zona">' + [['', 'Auto'], ['Capital', 'Capital'], ['Interior', 'Interior']].map(function (o) { return '<button type="button" data-z="' + o[0] + '" class="' + (z === o[0] ? 'on' : '') + '" title="' + (o[0] ? 'Siempre en ' + o[1] : 'Según dónde entregó más') + '">' + o[1] + '</button>'; }).join('') + '</span>' + (u in cfg ? '' : '<em class="rpc-new">nuevo</em>') + '</label>';
      }).join('') + '</div>' +
      '<div class="rpc-ft"><span id="rpcCnt"></span><button type="button" class="btn" id="rpcCancel">Cancelar</button><button type="button" class="btn btn--primary" id="rpcOk">Guardar</button></div>' +
    '</div></div>');
    document.body.appendChild(bd);
    var box = q('.modal-box', bd), list = q('.rpc-list', bd);
    var contar = function () { q('#rpcCnt', bd).textContent = qa('.rpc-r input[type=checkbox]:checked', bd).length + ' en el reporte'; };
    contar();
    list.addEventListener('change', contar);
    list.addEventListener('click', function (e) {
      var b = e.target.closest('.rpc-z button'); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      qa('button', b.parentNode).forEach(function (x) { x.classList.toggle('on', x === b); });
      if (GS) gsap.fromTo(b, { scale: .9 }, { scale: 1, duration: .3, ease: 'back.out(2.6)', clearProps: 'transform' });
    });
    q('.ot-search input', bd).addEventListener('input', function () { var t = this.value.toLowerCase(); qa('.rpc-r', bd).forEach(function (r) { r.style.display = (r.dataset.u + ' ' + q('.rpc-n', r).value).toLowerCase().indexOf(t) >= 0 ? '' : 'none'; }); });
    qa('.rpc-all', bd).forEach(function (b) { b.addEventListener('click', function () { qa('.rpc-r', bd).forEach(function (r) { if (r.style.display !== 'none') q('input[type=checkbox]', r).checked = b.dataset.v === '1'; }); contar(); }); });
    var cerrar = function () { if (GS) { gsap.to(box, { opacity: 0, y: 12, scale: .98, duration: .2, ease: 'power2.in' }); gsap.to(bd, { opacity: 0, duration: .22, onComplete: function () { bd.remove(); } }); } else bd.remove(); };
    q('.modal-x', bd).addEventListener('click', cerrar); q('#rpcCancel', bd).addEventListener('click', cerrar);
    q('#rpcOk', bd).addEventListener('click', async function () {
      var btn = this; btn.disabled = true; btn.textContent = 'Guardando…';
      var nuevo = {}; qa('.rpc-r', bd).forEach(function (r) { var n = q('.rpc-n', r).value.trim(); var zb = q('.rpc-z button.on', r); nuevo[r.dataset.u] = { n: n, on: q('input[type=checkbox]', r).checked, z: zb ? zb.dataset.z : '' }; });
      Object.keys(cfg).forEach(function (u) { if (!(u in nuevo)) nuevo[u] = cfg[u]; });
      var data = Object.assign({}, CFG, { repartidores: nuevo });
      try {
        var r = await DB.from('otif_config').update({ data: data, actualizado_en: new Date().toISOString(), actualizado_por: userName() }).eq('id', 1);
        if (r.error) throw r.error;
        CFG = data; cerrar(); toast('Repartidores guardados'); renderRepartidores(body, false);
      } catch (e) { console.error(e); toast('No se pudo guardar', true); btn.disabled = false; btn.textContent = 'Guardar'; }
    });
    if (GS) { gsap.fromTo(box, { opacity: 0, y: 16, scale: .97 }, { opacity: 1, y: 0, scale: 1, duration: .35, ease: 'back.out(1.6)' }); gsap.from(qa('.rpc-r', bd).slice(0, 14), { opacity: 0, x: -8, duration: .3, stagger: .02, delay: .1, ease: 'power2.out', clearProps: 'transform,opacity' }); }
  }

  function renderVendedores(body, entrada) {
    var evs = EVS.filter(enScope), meta = +CFG.meta_otif || 85;
    q('#tbTitle').textContent = 'Vendedores y clientes';
    q('#tbSub').textContent = 'Cumplimiento por cartera · ' + periodoLbl() + ' · ' + ({ tot: 'Total', fer: 'Ferretería', hie: 'Hierros' }[SCOPE]);
    body.innerHTML =
      '<div class="ot-card vc-card">' +
        '<div class="vc-bar"><div class="zn-sort" id="vcTipo"><button type="button" data-t="vend">Vendedores</button><button type="button" data-t="cli">Clientes</button></div>' +
          '<div class="ot-search vc-q"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg><input type="text" id="vcQ" placeholder="Buscar…" value="' + esc(VC.q) + '"/></div>' +
          '<div class="ord"><span class="ord__l">Ordenar por</span><div class="zn-sort" id="vcOrden"><button type="button" data-o="faltan" title="Primero los que más pedidos necesitan recuperar para llegar a la meta">Más pedidos faltantes</button><button type="button" data-o="otif" title="Primero los de porcentaje más bajo">Menor cumplimiento</button></div></div></div>' +
        '<div class="zn-head vc-head"><span id="vcCol">Vendedor</span><span>% en tiempo y forma</span><span class="r">Faltan p/ ' + pf(meta, 0) + '</span><span></span></div>' +
        '<div id="vcRows"></div>' +
        '<div class="ot-legend"><span><i style="background:#16a34a"></i>En meta</span><span><i style="background:#d97706"></i>Cerca</span><span><i style="background:#dc2626"></i>Lejos</span><span>· Solo personas con 5 pedidos evaluados o más</span></div>' +
      '</div>';
    function pintar(animar) {
      var key = VC.tipo === 'vend' ? function (p) { return p.vendedor_nombre || p.vendedor_cod; } : function (p) { return p.cliente_nombre || p.cliente_cod; };
      var grupos = CALC.agrupar(evs, key).filter(function (g) { return g.evaluados >= 5; });
      grupos.forEach(function (g) { g.faltan = faltanParaMeta(g, meta); });
      var t = VC.q.toLowerCase().trim();
      if (t) grupos = grupos.filter(function (g) { return String(g.clave).toLowerCase().indexOf(t) >= 0; });
      grupos.sort(function (a, b) { return VC.orden === 'otif' ? a.pOtif - b.pOtif : (b.faltan - a.faltan || b.evaluados - a.evaluados); });
      qa('#vcTipo button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === VC.tipo); });
      qa('#vcOrden button').forEach(function (b) { b.classList.toggle('on', b.dataset.o === VC.orden); });
      q('#vcCol').textContent = VC.tipo === 'vend' ? 'Vendedor' : 'Cliente';
      var vis = grupos.slice(0, VC.limit);
      q('#vcRows').innerHTML = !grupos.length ? '<div class="ot-soon" style="padding:40px">Sin resultados.</div>' :
        vis.map(function (g) {
          var c = semColor(g.pOtif);
          return '<div class="zn-row vc-row" data-k="' + esc(g.clave) + '" role="button" tabindex="0" title="Ver sus pedidos">' +
            '<div class="zn-name">' + esc(g.clave) + '<small>' + nf(g.evaluados) + ' pedidos</small></div>' +
            '<div class="zn-bar"><div class="ot-bar__t"><span data-w="' + Math.min(100, g.pOtif || 0).toFixed(1) + '" style="background:' + c + '"></span><em style="left:' + meta + '%"></em></div><b style="color:' + c + '">' + pf(g.pOtif) + '</b></div>' +
            '<div class="r">' + (g.faltan === 0 ? '<span class="st-chip ok">En meta</span>' : nf(g.faltan)) + '</div>' +
            '<div class="zn-chev"><svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></div></div>';
        }).join('') + (grupos.length > vis.length ? '<div class="det-more"><button class="btn btn--sm" type="button" id="vcMas">Mostrar más</button><span>' + nf(vis.length) + ' de ' + nf(grupos.length) + '</span></div>' : '');
      qa('#vcRows .zn-bar span').forEach(function (s, i) { if (GS && animar !== false) gsap.fromTo(s, { width: '0%' }, { width: s.dataset.w + '%', duration: .8, delay: .05 + Math.min(i, 20) * .03, ease: 'power3.out' }); else s.style.width = s.dataset.w + '%'; });
      if (GS && animar !== false) gsap.from(qa('#vcRows .zn-row').slice(0, 20), { opacity: 0, x: -10, duration: .3, stagger: .025, ease: 'power2.out', clearProps: 'transform,opacity' });
      qa('#vcRows .vc-row').forEach(function (r) {
        var go = function () {
          DET.q = DET.estado = DET.zona = DET.depto = DET.vend = DET.cond = DET.ciu = ''; DET.limit = 200; DET.marca = null;
          if (VC.tipo === 'vend') DET.vend = r.dataset.k; else DET.q = r.dataset.k;
          ir('detalle');
        };
        r.addEventListener('click', go); r.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
      });
      var mas = q('#vcMas'); if (mas) mas.addEventListener('click', function () { VC.limit += 25; pintar(false); });
    }
    qa('#vcTipo button').forEach(function (b) { b.addEventListener('click', function () { if (VC.tipo === b.dataset.t) return; VC.tipo = b.dataset.t; VC.limit = 25; VC.q = ''; q('#vcQ').value = ''; pintar(true); }); });
    qa('#vcOrden button').forEach(function (b) { b.addEventListener('click', function () { if (VC.orden === b.dataset.o) return; VC.orden = b.dataset.o; pintar(true); }); });
    var tmr; q('#vcQ').addEventListener('input', function (e) { clearTimeout(tmr); tmr = setTimeout(function () { VC.q = e.target.value; VC.limit = 25; pintar(false); }, 180); });
    pintar(entrada);
    if (GS && entrada !== false) gsap.from('.vc-card', { opacity: 0, y: 16, duration: .45, ease: 'power3.out', clearProps: 'transform,opacity' });
  }

  /* ════════════════════════════════════════════════════════════
     TIEMPOS DEL PROCESO (minimalista)
     Cada etapa: tiempo típico + "los más lentos" (1 de cada 10).
     Y cuánto tardan los pedidos en llegar, en tramos simples.
     ════════════════════════════════════════════════════════════ */
  function mediana(a) { if (!a.length) return null; var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }

  /* ── Tiempos: ¿qué impide llegar a la meta? ──
     Cada pedido evaluado que NO está en tiempo y forma cae en una sola causa:
     no entregado (06) · solo tarde · solo incompleto · tarde e incompleto.
     De los tarde se busca la etapa que más se pasó de su tiempo habitual
     (comparada con los pedidos que sí llegaron a tiempo). */
  // Tiempos: una sola franja que responde "¿por qué no llegamos al 85 %?"
  function causasHtml(evs) {
    var meta = +CFG.meta_otif || 85, eva = evs.filter(function (o) { return o.estado === 'evaluado'; }), N = eva.length;
    if (!N) return '';
    var ok = eva.filter(function (o) { return o.otif; }).length, pct = ok / N * 100, faltan = Math.max(0, Math.ceil(meta / 100 * N - 1e-9) - ok);
    var c = { inc: 0, tarde: 0, ambos: 0, noEnt: 0 };
    eva.forEach(function (o) { if (o.otif) return; if (o.noEnt) c.noEnt++; else if (!o.ot && !o.inf) c.ambos++; else if (!o.ot) c.tarde++; else c.inc++; });
    var fallas = N - ok || 1;
    var CAUS = [['inc', 'Incompletos', '#8B5CF6'], ['tarde', 'Fuera de plazo', '#F59E0B'], ['ambos', 'Tarde e incompletos', '#DC2626'], ['noEnt', 'No entregados', '#64748B']]
      .filter(function (x) { return c[x[0]]; }).sort(function (x, y) { return c[y[0]] - c[x[0]]; });
    return '<div class="ot-card cz2" id="tpCausas">' +
      '<div class="cz2-l"><span class="cz2-t">¿Por qué no llegamos al ' + pf(meta, 0) + '?</span>' +
        '<div class="cz2-v"><b data-p="' + pct + '">' + pf(pct) + '</b><em>faltan <strong>' + nf(faltan) + '</strong> pedidos</em></div></div>' +
      '<div class="cz2-r">' +
        '<div class="cz2-bar">' + CAUS.map(function (x) { return '<span style="background:' + x[2] + ';width:' + (c[x[0]] / fallas * 100).toFixed(2) + '%"></span>'; }).join('') + '</div>' +
        '<div class="cz2-it">' + CAUS.map(function (x) {
          return '<div><i style="background:' + x[2] + '"></i><span>' + x[1] + '</span><b>' + nf(c[x[0]]) + '</b><em title="Si se corrigieran, el porcentaje subiría a ' + pf(pct + c[x[0]] / N * 100) + '">+' + nf(c[x[0]] / N * 100, 1) + ' pts</em></div>';
        }).join('') + '</div>' +
      '</div></div>';
  }
  function animarCausas(entrada) {
    var box = q('#tpCausas'); if (!box) return;
    var v = q('.cz2-v b', box); if (v) animCount(v, parseFloat(v.dataset.p), function (x) { return pf(x); }, GS && entrada !== false ? 1.1 : .01);
    if (!GS || entrada === false) return;
    gsap.from(qa('.cz2-bar span', box), { scaleX: 0, transformOrigin: '0% 50%', duration: .7, stagger: .1, delay: .2, ease: 'expo.out', clearProps: 'transform' });
    gsap.from(qa('.cz2-it > div', box), { opacity: 0, y: 8, duration: .4, stagger: .07, delay: .35, ease: 'power3.out', clearProps: 'transform,opacity' });
  }

  /* ── Tiempos: etapa más lenta de cada mes (mapa de calor) ──
     Tramos = los mismos pasos de la línea de tiempo de la ficha del pedido. */
  var LT_TRAMOS = [
    ['c1', 'Pedido cargado → Entrega creada', 'fecha_carga', 'ts_creacion', 'lib'],
    ['c2', 'Entrega creada → Control', 'ts_creacion', 'ts_control', 'pre'],
    ['c3', 'Control → Empaque', 'ts_control', 'ts_empaque', 'pre'],
    ['c4', 'Empaque → Factura', 'ts_empaque', 'ts_factura', 'fac'],
    ['c5', 'Factura → Sale en transporte', 'ts_factura', 'ts_transporte', 'tra'],
    ['c6', 'Sale en transporte → Entregado', 'ts_transporte', 'ts_entrega', 'rep']
  ];
  var LTCACHE = {};
  function tramosLinea(evs, key) {
    if (key && LTCACHE[key]) return LTCACHE[key];
    var out = {}; LT_TRAMOS.forEach(function (t) { out[t[0]] = []; });
    evs.forEach(function (o) {
      if (o.estado !== 'evaluado') return;
      var p = o.p;
      LT_TRAMOS.forEach(function (t) {
        var a = p[t[2]], b = p[t[3]]; if (!a || !b || b < a) return;
        if (t[0] === 'c6' && !(+p.n_entregas > 0 && +p.n_entregadas >= +p.n_entregas)) return;   // entregado = todas sus entregas
        var j = CALC.jornadas(CALC.aMin(a), CALC.aMin(b)); if (j != null) out[t[0]].push(j);
      });
    });
    var med = {}; LT_TRAMOS.forEach(function (t) { med[t[0]] = mediana(out[t[0]]); });
    if (key) LTCACHE[key] = med;
    return med;
  }
  function pintarEtapasMes(entrada) {
    var host = q('#tpMesB'); if (!host) return;
    var Y = CUR.slice(0, 4), yms = MESES.map(function (m, i) { return Y + '-' + pad(i + 1); }).filter(function (ym) { return MONTHS.indexOf(ym) >= 0; });
    var falta = yms.some(function (ym) { return ym !== CUR && !TCACHE[ym]; });
    if (falta) { evsDeMeses(yms).then(function () { if (VIEW === 'tiempos') pintarEtapasMes(entrada); }).catch(function (e) { console.error(e); host.innerHTML = '<div class="tp-wait">No se pudieron traer los meses.</div>'; }); return; }
    var TR = LT_TRAMOS;
    var cols = yms.map(function (ym) {
      var ev = (TCACHE[ym] || (ym === CUR && !TODOS ? EVS : [])).filter(enScope);
      var v = tramosLinea(ev, ym + '|' + SCOPE + '|' + ev.length + '|' + OPC.prod);
      var lento = TR.reduce(function (m, t) { return v[t[0]] != null && (!m || v[t[0]] > v[m]) ? t[0] : m; }, null);
      return { ym: ym, v: v, lento: lento, n: ev.length };
    }).filter(function (c) { return c.n; });
    if (!cols.length) { host.innerHTML = '<div class="tp-wait">Sin datos.</div>'; return; }
    var maxT = {}; TR.forEach(function (t) { maxT[t[0]] = Math.max.apply(null, cols.map(function (c) { return c.v[t[0]] || 0; })) || 1; });
    var nombre = {}, ico = {}; TR.forEach(function (t) { nombre[t[0]] = t[1]; ico[t[0]] = STG_ICO[t[4]]; });
    var corto = { c1: 'Liberación', c2: 'Control', c3: 'Empaque', c4: 'Factura', c5: 'Esp. transporte', c6: 'Reparto' };
    var cuenta = {}; cols.forEach(function (c) { if (c.lento) cuenta[c.lento] = (cuenta[c.lento] || 0) + 1; });
    var masVeces = Object.keys(cuenta).sort(function (a, b) { return cuenta[b] - cuenta[a]; })[0];
    host.innerHTML =
      (masVeces ? '<div class="tm-sum"><span class="tm-sum__i">' + ico[masVeces] + '</span><div><b>' + esc(nombre[masVeces]) + '</b> es la etapa más lenta en <b>' + cuenta[masVeces] + ' de ' + cols.length + '</b> meses de ' + Y + '</div></div>' : '') +
      '<div class="tm-wrap"><table class="tm"><thead><tr><th>Etapa</th>' + cols.map(function (c) { return '<th' + (c.ym === CUR ? ' class="cur"' : '') + '>' + MESES[+c.ym.slice(5, 7) - 1].slice(0, 3) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        TR.map(function (t) {
          return '<tr><td class="tm-n"><span class="tp-ico">' + ico[t[0]] + '</span>' + esc(t[1]) + '</td>' + cols.map(function (c) {
            var v = c.v[t[0]], a = v == null ? 0 : .08 + .55 * (v / maxT[t[0]]), es = c.lento === t[0];
            return '<td class="' + (es ? 'max' : '') + (c.ym === CUR ? ' cur' : '') + '" style="--a:' + a.toFixed(2) + '" title="' + esc(nombre[t[0]]) + ' · ' + MESES[+c.ym.slice(5, 7) - 1] + ': ' + (v == null ? 'sin datos' : tiempo(v)) + (es ? ' · la etapa más lenta del mes' : '') + '"><span>' + (v == null ? '—' : tiempo(v, true)) + '</span></td>';
          }).join('') + '</tr>';
        }).join('') +
        '<tr class="tm-foot"><td>Más lenta</td>' + cols.map(function (c) { return '<td' + (c.ym === CUR ? ' class="cur"' : '') + '>' + (c.lento ? '<em>' + esc(corto[c.lento]) + '</em>' : '—') + '</td>'; }).join('') + '</tr>' +
      '</tbody></table></div>';
    if (GS && entrada !== false) {
      gsap.from(qa('.tm td span, .tm-foot em', host), { opacity: 0, scale: .85, duration: .35, stagger: { each: .008, grid: 'auto', from: 'start' }, ease: 'power2.out', clearProps: 'transform,opacity' });
      gsap.from(qa('.tm td.max', host), { scale: .85, duration: .45, stagger: .04, delay: .3, ease: 'back.out(2.4)', clearProps: 'transform' });
      gsap.from(q('.tm-sum', host), { opacity: 0, y: 8, duration: .4, ease: 'power3.out', clearProps: 'transform,opacity' });
    }
  }

  /* ── Tiempos: materiales que más tardan (líneas de los pedidos del mes) ── */
  var MATCACHE = {};
  async function pintarMateriales(evs, entrada) {
    var host = q('#tpMatB'); if (!host) return;
    if (TODOS) { host.innerHTML = '<div class="tp-wait">Elegí un mes en el selector de arriba para ver los artículos que más tardan.</div>'; return; }
    var key = CUR, eva = evs.filter(function (o) { return o.estado === 'evaluado' && o.ciclo != null; });
    try {
      if (!MATCACHE[key]) {
        // líneas de todos los pedidos del mes, por número de pedido (lotes de 150, 6 a la vez)
        var docs = (CUR ? EVS : []).map(function (o) { return o.p.doc_vtas; }), lotes = [];
        for (var i = 0; i < docs.length; i += 150) lotes.push(docs.slice(i, i + 150));
        var lin = [], hechos = 0;
        for (var j = 0; j < lotes.length; j += 6) {
          var r = await Promise.all(lotes.slice(j, j + 6).map(function (lt) { return paginar(function () { return DB.from('otif_lineas').select('doc_vtas,material').in('doc_vtas', lt).order('doc_vtas').order('pos'); }); }));
          r.forEach(function (x) { lin = lin.concat(x); }); hechos += r.length;
          var pc0 = hechos / lotes.length * 100, rg = q('#mtRing'), pn = q('#mtPct');
          if (rg) { if (GS) gsap.to(rg, { attr: { 'stroke-dashoffset': 163.4 * (1 - pc0 / 100) }, duration: .35, ease: 'power2.out' }); else rg.setAttribute('stroke-dashoffset', 163.4 * (1 - pc0 / 100)); }
          if (pn) pn.textContent = Math.round(pc0) + '%';
          if (VIEW !== 'tiempos' || CUR !== key) return;
        }
        var mats = Array.from(new Set(lin.map(function (l) { return l.material; }).filter(Boolean))), desc = {};
        for (var k = 0; k < mats.length; k += 200) {
          var d = await DB.from('otif_materiales').select('material,descripcion').in('material', mats.slice(k, k + 200));
          (d.data || []).forEach(function (m) { desc[m.material] = m.descripcion; });
        }
        MATCACHE[key] = { lin: lin, desc: desc };
      }
      if (VIEW !== 'tiempos' || !q('#tpMatB')) return;
      var c = MATCACHE[key], porDoc = {};
      eva.forEach(function (o) { porDoc[o.p.doc_vtas] = o; });
      var M = {};
      c.lin.forEach(function (l) {
        var o = porDoc[l.doc_vtas]; if (!o || !l.material) return;
        var m = M[l.material] = M[l.material] || { mat: l.material, docs: {}, t: [], tarde: 0 };
        if (m.docs[l.doc_vtas]) return; m.docs[l.doc_vtas] = 1;
        m.t.push(o.ciclo); if (!o.ot) m.tarde++;
      });
      var MIN = 8, lista = Object.keys(M).map(function (k2) { var m = M[k2]; m.n = m.t.length; m.med = mediana(m.t); m.pTarde = m.n ? m.tarde / m.n * 100 : 0; return m; })
        .filter(function (m) { return m.n >= MIN; }).sort(function (a, b) { return b.med - a.med; }).slice(0, 10);
      var gen = mediana(eva.map(function (o) { return o.ciclo; })) || 0, maxM = lista.length ? lista[0].med : 1;
      if (!lista.length) { host.innerHTML = '<div class="tp-wait">No hay artículos con al menos ' + MIN + ' pedidos entregados este mes.</div>'; return; }
      var maxX = Math.max.apply(null, lista.map(function (m) { return m.med / gen; })) || 1;
      host.innerHTML = '<div class="mt-sum"><span>Habitual de todos los pedidos <b>' + esc(tiempo(gen, true)) + '</b></span><span>Artículos con ' + MIN + '+ pedidos</span></div>' +
        '<div class="mt-grid">' + lista.map(function (m, i) {
          var dsc = c.desc[m.mat] || m.mat, x = m.med / gen, cls = m.pTarde >= 40 ? 'bad' : m.pTarde >= 20 ? 'warn' : 'ok';
          return '<div class="mt-row mt-card' + (i < 3 ? ' top' : '') + '" data-mat="' + esc(m.mat) + '" title="' + esc(dsc) + ' · ' + esc(m.mat) + '" role="button" tabindex="0">' +
            '<div class="mt-card__h"><i class="mt-pos' + (i < 3 ? ' top' : '') + '">' + (i + 1) + '</i><span class="mt-p ' + cls + '">' + pf(m.pTarde, 0) + ' fuera de plazo</span></div>' +
            '<b class="mt-card__n">' + esc(dsc) + '</b><small class="mt-card__c">' + esc(m.mat) + '</small>' +
            '<div class="mt-card__v"><b data-m="' + m.med + '">' + tiempo(m.med, true) + '</b><em>' + (x >= 1.05 ? nf(x, 1) + '× el habitual' : 'como el habitual') + '</em></div>' +
            '<div class="mt-card__bar"><span data-w="' + (x / maxX * 100).toFixed(1) + '"></span><i style="left:' + (1 / maxX * 100).toFixed(1) + '%"></i></div>' +
            '<div class="mt-card__f"><span><b>' + nf(m.n) + '</b> pedidos</span></div></div>';
        }).join('') + '</div>';
      var lo = q('.mt-load'); if (lo) lo.remove();
      crecer(qa('.mt-card__bar span', host), { anim: GS && entrada !== false, delay: .25, stagger: .05, dur: .9 });
      if (GS) {
        gsap.fromTo(qa('.mt-card', host), { opacity: 0, y: 16, scale: .96 }, { opacity: 1, y: 0, scale: 1, duration: .5, stagger: .05, ease: 'back.out(1.6)', clearProps: 'transform,opacity' });
        gsap.from(qa('.mt-card .mt-pos.top', host), { scale: 0, rotation: -30, duration: .5, stagger: .08, delay: .3, ease: 'back.out(2.6)', clearProps: 'transform' });
        gsap.from(q('.mt-sum', host), { opacity: 0, y: -6, duration: .4, ease: 'power2.out', clearProps: 'transform,opacity' });
      }
      qa('.mt-row', host).forEach(function (r2) { r2.addEventListener('click', function () { DET.q = ''; DET.estado = DET.zona = DET.depto = DET.vend = DET.cond = DET.ciu = ''; DET.limit = 200; var m = M[r2.dataset.mat]; DET.marca = { docs: m.docs, n: Object.keys(m.docs).length, lugar: c.desc[m.mat] || m.mat, vend: 'todos los vendedores', nuevo: true, soloMarca: true }; ir('detalle'); }); });
    } catch (e) { console.error(e); host.innerHTML = '<div class="tp-wait">No se pudieron traer los artículos.</div>'; }
  }
  function p90(a) { if (!a.length) return null; var b = a.slice().sort(function (x, y) { return x - y; }); return b[Math.min(b.length - 1, Math.floor(b.length * .9))]; }
  /* ════════════════════════════════════════════════════════════
     MES A MES — cumplimiento de cada mes del año (enero a diciembre)
     Mismas fórmulas que el resto del tablero (CALC.resumen por mes).
     ════════════════════════════════════════════════════════════ */
  var MM_LOOPS = [];
  function renderMesames(body, entrada) {
    MM_LOOPS.forEach(function (t) { t.kill(); }); MM_LOOPS = [];
    var meta = +CFG.meta_otif || 85, Y = (CUR || '').slice(0, 4);
    var scopeTxt = { tot: 'Total', fer: 'Ferretería', hie: 'Hierros' }[SCOPE];
    q('#tbTitle').textContent = 'Mes a mes';
    q('#tbSub').textContent = 'Cumplimiento del año ' + Y + ' · ' + scopeTxt;
    var yms = MESES.map(function (m, i) { return Y + '-' + pad(i + 1); });
    var faltan = yms.some(function (ym) { return ym !== CUR && MONTHS.indexOf(ym) >= 0 && !TCACHE[ym]; });
    if (faltan) {
      body.innerHTML = '<div class="ot-loading"><div class="ot-loading__ring"></div><b>Preparando el año</b><span>Trayendo los meses cargados…</span></div>';
      evsDeMeses(yms).then(function () { if (VIEW === 'mesames') renderMesames(body, entrada); }).catch(function (e) { console.error(e); toast('No se pudieron traer los meses', true); });
      return;
    }
    // hasta qué día hay datos (para marcar el mes en curso)
    var hasta = IMPORTS.reduce(function (a, i) { return i.carga_hasta && i.carga_hasta > a ? i.carga_hasta : a; }, '');
    var filas = yms.map(function (ym, i) {
      var evs = (TCACHE[ym] || (ym === CUR && !TODOS ? EVS : [])).filter(enScope);
      if (!evs.length || MONTHS.indexOf(ym) < 0) return { ym: ym, i: i, vacio: true };
      var g = CALC.resumen(evs); g.faltan = faltanParaMeta(g, meta);
      var finMes = new Date(Date.UTC(+Y, i + 1, 0)).toISOString().slice(0, 10);
      g.ym = ym; g.i = i; g.enCurso = hasta && hasta.slice(0, 7) === ym && hasta < finMes; g.hastaDia = g.enCurso ? +hasta.slice(8, 10) : null;
      return g;
    });
    var con = filas.filter(function (x) { return !x.vacio && x.evaluados; });
    var acumN = 0, acumOk = 0;
    filas.forEach(function (x, k) {
      if (x.vacio || !x.evaluados) return;
      acumN += x.evaluados; acumOk += x.otif; x.acum = acumN ? acumOk / acumN * 100 : null;
      var ant = null; for (var j = k - 1; j >= 0; j--) if (!filas[j].vacio && filas[j].evaluados) { ant = filas[j]; break; }
      x.dif = ant ? x.pOtif - ant.pOtif : null;
      x.var = ant && ant.pOtif ? (x.pOtif - ant.pOtif) / ant.pOtif * 100 : null; x.antP = ant ? ant.pOtif : null;
    });
    var anio = con.length ? CALC.resumen([].concat.apply([], yms.map(function (ym) { return (TCACHE[ym] || (ym === CUR && !TODOS ? EVS : [])).filter(enScope); }))) : null;
    var cerr = con.filter(function (x) { return !x.enCurso; });
    var mejor = (cerr.length ? cerr : con).slice().sort(function (a, b) { return b.pOtif - a.pOtif; })[0];
    var peor = (cerr.length ? cerr : con).slice().sort(function (a, b) { return a.pOtif - b.pOtif; })[0];
    var enMeta = cerr.filter(function (x) { return x.pOtif >= meta; }).length;
    var ICO = {
      ok: SV('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.5 9"/>'), box: SV('<path d="M3.5 8L12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="M3.5 8L12 12.5 20.5 8M12 12.5v8"/>'),
      up: SV('<path d="M4 17l6-6 4 4 6-7"/><path d="M14 8h6v6"/>'), cal: IC_CAL
    };
    var kpi = function (ic, t, v, sub) { return '<div class="mm-k"><span class="mm-k__i">' + ic + '</span><div><small>' + t + '</small><b>' + v + '</b><em>' + sub + '</em></div></div>'; };
    if (!con.length) { body.innerHTML = '<div class="empty">' + IC.empty + '<h3>Sin datos en ' + Y + '</h3><p>Cargá los Excel de los meses para ver la evolución del año.</p></div>'; return; }
    body.innerHTML =
      '<div class="mm-kpis">' +
        kpi(ICO.ok, 'Cumplimiento del año', '<span data-p="' + anio.pOtif + '">' + pf(anio.pOtif) + '</span>', nf(anio.otif) + ' de ' + nf(anio.evaluados) + ' pedidos') +
        kpi(ICO.box, 'Pedidos evaluados', nf(anio.evaluados), nf(con.length) + ' mes' + (con.length === 1 ? '' : 'es') + ' con datos') +
        kpi(ICO.up, 'Mejor mes', esc(MESES[mejor.i]) + ' · ' + pf(mejor.pOtif), 'Peor: ' + esc(MESES[peor.i]) + ' · ' + pf(peor.pOtif)) +
        kpi(ICO.cal, 'Meses en meta', nf(enMeta) + ' de ' + nf(cerr.length), 'meta ' + pf(meta, 0) + ' · meses cerrados') +
      '</div>' +
      '<div class="mm-charts">' +
        '<div class="ot-card mm-c"><div class="mm-c__h"><h3>Cumplimiento mensual</h3><div class="mm-leg"><span><i class="b"></i>' + Y + '</span><span><i class="m"></i>Meta ' + pf(meta, 0) + '</span><span><i class="p"></i>En curso</span></div></div><div class="mm-c__b" id="mmBar"></div></div>' +
        '<div class="ot-card mm-c"><div class="mm-c__h"><h3>Pedidos por mes</h3><div class="mm-leg"><span><i class="b"></i>En tiempo y forma</span><span><i class="n"></i>Fuera de meta</span></div></div><div class="mm-c__b" id="mmVol"></div></div>' +
      '</div>' +
      '<div class="ot-card mm-t"><div class="mm-c__h"><h3>Mes a mes</h3><span class="mm-hint"><i></i>alcanzó la meta del mes</span></div>' +
        '<table class="mm-tbl"><thead><tr><th>Mes</th><th class="r">Pedidos</th><th class="r">En tiempo y forma</th><th class="r">Var. vs mes ant.</th><th class="r">Faltan p/ ' + pf(meta, 0) + '</th><th>Cumplimiento</th><th class="r">Tiempo habitual</th><th class="r">Acumulado ' + Y + '</th></tr></thead><tbody>' +
        filas.map(function (x) {
          if (x.vacio) return '<tr class="vacio"><td>' + MESES[x.i] + '</td><td class="r" colspan="7">sin datos cargados</td></tr>';
          var c = semColor(x.pOtif), d = x.dif;
          return '<tr data-ym="' + x.ym + '"' + (x.enCurso ? ' class="cur"' : '') + ' tabindex="0" title="Ver el día por día de ' + MESES[x.i] + '">' +
            '<td><b>' + MESES[x.i] + '</b>' + (x.enCurso ? ' <span class="mm-cur">en curso</span>' : '') + (x.pOtif >= meta && !x.enCurso ? ' <i class="mm-ok"></i>' : '') + '</td>' +
            '<td class="r">' + nf(x.evaluados) + '</td>' +
            '<td class="r">' + nf(x.otif) + '</td>' +
            '<td class="r">' + (x.var == null ? '<span class="mm-d">—</span>' : '<span class="mm-d ' + (x.var >= .05 ? 'up' : x.var <= -.05 ? 'down' : '') + '" title="De ' + pf(x.antP) + ' a ' + pf(x.pOtif) + ' (' + (d >= 0 ? '+' : '−') + nf(Math.abs(d), 1) + ' puntos)">' + (x.var >= 0 ? '+' : '−') + nf(Math.abs(x.var), 1) + '%</span>') + (x.enCurso ? '<small class="mm-al">al día ' + x.hastaDia + '</small>' : '') + '</td>' +
            '<td class="r">' + (x.faltan ? nf(x.faltan) : '<span class="st-chip ok">En meta</span>') + '</td>' +
            '<td><div class="mm-bar"><div class="mm-bar__t"><span data-w="' + Math.min(100, x.pOtif || 0).toFixed(1) + '" style="background:' + (x.enCurso ? '#0B4F8A' : c) + '"></span><em style="left:' + meta + '%"></em></div><b style="color:' + (x.enCurso ? '#0B4F8A' : c) + '">' + pf(x.pOtif) + '</b></div></td>' +
            '<td class="r">' + tiempo(x.cicloMed, true) + '</td>' +
            '<td class="r"><b>' + pf(x.acum) + '</b></td></tr>';
        }).join('') + '</tbody></table></div>';

    // ── gráficos SVG (12 meses fijos) ──
    var tip = el('<div class="mm-tip" hidden></div>'); body.appendChild(tip);
    var tX = GS ? gsap.quickTo(tip, 'left', { duration: .22, ease: 'power3.out' }) : null, tY = GS ? gsap.quickTo(tip, 'top', { duration: .22, ease: 'power3.out' }) : null;
    function moverTip(e) { var r = body.getBoundingClientRect(), w = tip.offsetWidth || 200; var x = e.clientX - r.left + 14; if (x + w > r.width - 6) x = e.clientX - r.left - w - 14; var y = e.clientY - r.top + body.scrollTop - 10; if (tX) { tX(x); tY(y); } else { tip.style.left = x + 'px'; tip.style.top = y + 'px'; } }
    function fichaMes(x) {
      return '<b>' + MESES[x.i] + ' ' + Y + (x.enCurso ? ' <em>en curso · al día ' + x.hastaDia + '</em>' : '') + '</b>' +
        '<div><span>En tiempo y forma</span><strong style="color:' + semColor(x.pOtif) + '">' + pf(x.pOtif) + '</strong></div>' +
        '<div><span>Pedidos</span><strong>' + nf(x.evaluados) + '</strong></div>' +
        '<div><span>' + (x.faltan ? 'Faltan p/ ' + pf(meta, 0) : 'Meta') + '</span><strong>' + (x.faltan ? nf(x.faltan) : 'cumplida') + '</strong></div>' +
        (x.var != null ? '<div><span>vs mes anterior</span><strong class="' + (x.var >= 0 ? 'up' : 'down') + '">' + (x.var >= 0 ? '▲ +' : '▼ −') + nf(Math.abs(x.var), 1) + '%</strong></div>' : '');
    }
    function grafico(id, tipo) {
      var host = q('#' + id); if (!host) return;
      var W = 640, H = 230, L = 40, R = 10, T = 14, B = 26, cw = (W - L - R) / 12, bw = Math.min(30, cw * .56);
      var maxV = tipo === 'pct' ? 100 : Math.max.apply(null, con.map(function (x) { return x.evaluados; })) * 1.12;
      var minV = tipo === 'pct' ? Math.max(0, Math.floor((Math.min.apply(null, con.map(function (x) { return x.pOtif; }).concat([meta])) - 15) / 10) * 10) : 0;
      var Yp = function (v) { return T + (H - T - B) * (1 - (v - minV) / (maxV - minV || 1)); };
      var ticks = tipo === 'pct' ? [minV, (minV + 100) / 2, 100] : [0, maxV / 2, maxV].map(function (v) { return Math.round(v / 100) * 100; });
      var g = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="mm-svg">' +
        '<defs><linearGradient id="mmG' + id + '" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#5FA3DD"/><stop offset="1" stop-color="#0B4F8A"/></linearGradient></defs>' +
        ticks.map(function (t) { return '<line class="mm-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Yp(t).toFixed(1) + '" y2="' + Yp(t).toFixed(1) + '"/><text class="mm-yl" x="' + (L - 6) + '" y="' + (Yp(t) + 3).toFixed(1) + '">' + (tipo === 'pct' ? t + '%' : nf(t)) + '</text>'; }).join('');
      filas.forEach(function (x, i) {
        var cx = L + cw * i + cw / 2;
        g += '<text class="mm-xl" x="' + cx.toFixed(1) + '" y="' + (H - 8) + '">' + MESES[i].slice(0, 3).toUpperCase() + '</text>';
        if (x.vacio || !x.evaluados) return;
        if (tipo === 'pct') {
          var y = Yp(x.pOtif), h = Yp(minV) - y;
          g += '<rect class="mm-b' + (x.enCurso ? ' cur' : '') + '" data-i="' + i + '" x="' + (cx - bw / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, h).toFixed(1) + '" rx="6" fill="' + (x.enCurso ? 'rgba(20,102,176,.12)' : 'url(#mmG' + id + ')') + '"/>' +
            '<text class="mm-v" x="' + cx.toFixed(1) + '" y="' + (y - 6).toFixed(1) + '">' + Math.round(x.pOtif) + '%</text>';
        } else {
          var yT = Yp(x.evaluados), yO = Yp(x.otif), base = Yp(0);
          g += '<g class="mm-st" data-i="' + i + '"><rect class="mm-b n" x="' + (cx - bw / 2).toFixed(1) + '" y="' + yT.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, base - yT).toFixed(1) + '" rx="6"/>' +
            '<rect class="mm-b o" x="' + (cx - bw / 2).toFixed(1) + '" y="' + yO.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, base - yO).toFixed(1) + '" rx="6" fill="url(#mmG' + id + ')"/></g>' +
            '<text class="mm-v" x="' + cx.toFixed(1) + '" y="' + (yT - 6).toFixed(1) + '">' + nf(x.evaluados) + '</text>';
        }
      });
      if (tipo === 'pct') g += '<line class="mm-meta" x1="' + L + '" x2="' + (W - R) + '" y1="' + Yp(meta).toFixed(1) + '" y2="' + Yp(meta).toFixed(1) + '"/><text class="mm-metal" x="' + (W - R) + '" y="' + (Yp(meta) - 5).toFixed(1) + '">meta ' + pf(meta, 0) + '</text>';
      // zonas de hover por mes
      filas.forEach(function (x, i) { if (!x.vacio && x.evaluados) g += '<rect class="mm-hit" data-i="' + i + '" x="' + (L + cw * i).toFixed(1) + '" y="' + T + '" width="' + cw.toFixed(1) + '" height="' + (H - T - B) + '"/>'; });
      host.innerHTML = g + '</svg>';
      var svg = q('svg', host);
      qa('.mm-hit', svg).forEach(function (h) {
        var x = filas[+h.dataset.i];
        h.addEventListener('mouseenter', function (e) { svg.classList.add('hov'); qa('[data-i="' + h.dataset.i + '"]:not(.mm-hit)', svg).forEach(function (b) { b.classList.add('on'); }); tip.innerHTML = fichaMes(x); tip.hidden = false; moverTip(e); if (GS) gsap.fromTo(tip, { opacity: 0, y: 4 }, { opacity: 1, y: 0, duration: .16, ease: 'power2.out' }); });
        h.addEventListener('mousemove', moverTip);
        h.addEventListener('mouseleave', function () { svg.classList.remove('hov'); qa('.on', svg).forEach(function (b) { b.classList.remove('on'); }); tip.hidden = true; });
        h.addEventListener('click', function () { irAlMes(x.ym); });
      });
      if (GS && entrada !== false) {
        var base = Yp(minV), d0 = .25;
        if (tipo === 'pct') {
          gsap.fromTo(qa('.mm-b', svg), { scaleY: 0, transformOrigin: '50% ' + base + 'px' }, { scaleY: 1, duration: .9, stagger: .06, delay: d0, ease: 'expo.out', clearProps: 'transform' });
        } else {
          gsap.fromTo(qa('.mm-b.n', svg), { scaleY: 0, transformOrigin: '50% ' + base + 'px' }, { scaleY: 1, duration: .8, stagger: .06, delay: d0, ease: 'expo.out', clearProps: 'transform' });
          gsap.fromTo(qa('.mm-b.o', svg), { scaleY: 0, transformOrigin: '50% ' + base + 'px' }, { scaleY: 1, duration: .8, stagger: .06, delay: d0 + .25, ease: 'expo.out', clearProps: 'transform' });
        }
        // valores: aparecen sobre cada barra y cuentan hasta su número
        qa('.mm-v', svg).forEach(function (t, k) {
          var txt = t.textContent, pc = /%$/.test(txt), fin = parseFloat(txt.replace(/\./g, '').replace(',', '.')) || 0, o = { v: 0 };
          gsap.fromTo(t, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .4, delay: d0 + .3 + k * .06, ease: 'power2.out' });
          gsap.to(o, { v: fin, duration: .8, delay: d0 + .2 + k * .06, ease: 'power2.out', onUpdate: function () { t.textContent = pc ? Math.round(o.v) + '%' : nf(Math.round(o.v)); } });
        });
        gsap.from(qa('.mm-xl', svg), { opacity: 0, y: 4, duration: .3, stagger: .025, delay: .1, ease: 'power1.out' });
        gsap.from(qa('.mm-grid, .mm-yl', svg), { opacity: 0, duration: .5, delay: .05, ease: 'power1.out' });
        var ml = q('.mm-meta', svg);
        if (ml) { var LL = (W - R) - L; gsap.fromTo(ml, { strokeDasharray: LL, strokeDashoffset: LL }, { strokeDashoffset: 0, duration: 1, delay: d0 + .5, ease: 'power2.inOut', onComplete: function () { ml.style.strokeDasharray = ''; ml.style.strokeDashoffset = ''; } }); gsap.from(q('.mm-metal', svg), { opacity: 0, x: 8, duration: .4, delay: d0 + 1.2, ease: 'power2.out' }); }
      }
      // mes en curso: el borde punteado "camina" (sutil, indica que todavía suma pedidos)
      var cur = q('.mm-b.cur', svg); if (GS && cur) { var tw = gsap.to(cur, { strokeDashoffset: -14, duration: 1.2, ease: 'none', repeat: -1 }); MM_LOOPS.push(tw); }
      // hover: la barra se eleva un poco
      qa('.mm-hit', svg).forEach(function (h) {
        var bs = qa('[data-i="' + h.dataset.i + '"]:not(.mm-hit)', svg);
        h.addEventListener('mouseenter', function () { if (GS) gsap.to(bs, { y: -3, duration: .2, ease: 'power2.out', overwrite: 'auto' }); });
        h.addEventListener('mouseleave', function () { if (GS) gsap.to(bs, { y: 0, duration: .25, ease: 'power2.out', overwrite: 'auto' }); });
      });
    }
    function irAlMes(ym) { if (ym === CUR && !TODOS) { ir('resumen'); return; } TODOS = false; CUR = ym; cargarMes().then(function () { renderShell(); ir('resumen'); }); }
    grafico('mmBar', 'pct'); grafico('mmVol', 'vol');
    // Clic en un mes: se despliega el día por día debajo de la fila
    var DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
    function diaHtml(ym) {
      var evs = (TCACHE[ym] || (ym === CUR && !TODOS ? EVS : [])).filter(enScope), g = {};
      evs.forEach(function (o) { if (o.estado !== 'evaluado') return; var d = diaPY(o.p.fecha_carga); var x = g[d] = g[d] || { n: 0, ok: 0 }; x.n++; if (o.otif) x.ok++; });
      var dias = Object.keys(g).sort();
      if (!dias.length) return '<div class="tp-wait">Sin pedidos evaluados en este mes.</div>';
      var mxN = Math.max.apply(null, dias.map(function (d) { return g[d].n; }));
      var lst = dias.map(function (d) { var x = g[d]; x.p = x.ok / x.n * 100; x.d = d; return x; });
      var mejor = lst.slice().sort(function (a, b) { return b.p - a.p; })[0], peor = lst.slice().sort(function (a, b) { return a.p - b.p; })[0], enMeta = lst.filter(function (x) { return x.p >= meta; }).length;
      return '<div class="md-h"><span><b>' + nf(lst.length) + '</b> días con pedidos</span><span>Mejor día <b class="ok">' + mejor.d.slice(8) + '/' + mejor.d.slice(5, 7) + ' · ' + pf(mejor.p, 0) + '</b></span><span>Peor día <b class="no">' + peor.d.slice(8) + '/' + peor.d.slice(5, 7) + ' · ' + pf(peor.p, 0) + '</b></span><span><b>' + nf(enMeta) + '</b> días en meta</span></div>' +
        '<div class="md-ch"><i class="md-meta" style="bottom:' + meta + '%"><em>' + pf(meta, 0) + '</em></i>' + lst.map(function (x) {
          var wd = new Date(x.d + 'T12:00:00Z').getUTCDay();
          return '<div class="md-c' + (wd === 6 ? ' sab' : '') + '" title="' + DIAS[wd] + ' ' + x.d.slice(8) + '/' + x.d.slice(5, 7) + ' · ' + pf(x.p) + ' en tiempo y forma · ' + nf(x.ok) + ' de ' + nf(x.n) + ' pedidos">' +
            '<b style="color:' + semColor(x.p) + '">' + Math.round(x.p) + '</b>' +
            '<span class="md-b" style="height:' + x.p.toFixed(1) + '%;background:' + semColor(x.p) + '"></span>' +
            '<span class="md-n" style="width:' + Math.max(18, x.n / mxN * 100).toFixed(0) + '%"></span>' +
            '<em>' + x.d.slice(8) + '</em><small>' + DIAS[wd] + '</small></div>';
        }).join('') + '</div>';
    }
    function cerrarDia(tr2, cb) {
      var box = q('.md-box', tr2); tr2.previousElementSibling.classList.remove('open');
      if (!GS) { tr2.remove(); if (cb) cb(); return; }
      gsap.to(box, { height: 0, opacity: 0, duration: .35, ease: 'power3.inOut', onComplete: function () { tr2.remove(); if (cb) cb(); } });
    }
    qa('.mm-tbl tr[data-ym]').forEach(function (tr) {
      var go = function () {
        var abierta = tr.nextElementSibling && tr.nextElementSibling.classList.contains('md-row');
        var otra = q('.mm-tbl tr.md-row');
        if (otra) cerrarDia(otra);
        if (abierta) return;
        tr.classList.add('open');
        var row = el('<table><tbody><tr class="md-row"><td colspan="8"><div class="md-box">' + diaHtml(tr.dataset.ym) + '</div></td></tr></tbody></table>').querySelector('tr');
        tr.parentNode.insertBefore(row, tr.nextSibling);
        var box = q('.md-box', row), gob = q('.md-go', row);
        if (!GS) return;
        gsap.fromTo(box, { height: 0, opacity: 0 }, { height: 'auto', opacity: 1, duration: .5, ease: 'expo.out' });
        gsap.fromTo(qa('.md-b', row), { scaleY: 0, transformOrigin: '50% 100%' }, { scaleY: 1, duration: .6, stagger: .02, delay: .15, ease: 'expo.out', clearProps: 'transform' });
        gsap.from(qa('.md-c b, .md-h > *', row), { opacity: 0, y: 6, duration: .3, stagger: .012, delay: .3, ease: 'power2.out', clearProps: 'transform,opacity' });
        gsap.from(q('.md-meta', row), { scaleX: 0, transformOrigin: '0% 50%', duration: .7, delay: .35, ease: 'power2.inOut', clearProps: 'transform' });
        setTimeout(function () { var r = row.getBoundingClientRect(); if (r.bottom > innerHeight) row.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 350);
      };
      tr.addEventListener('click', go); tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
    });
    var barras = qa('.mm-bar__t span', body);
    crecer(barras, { anim: GS && entrada !== false, delay: .55, stagger: .045, dur: 1 });
    animCount(q('.mm-k [data-p]', body), anio.pOtif, function (v) { return pf(v); }, 1.1);
    if (GS && entrada !== false) {
      var tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.from(qa('.mm-k', body), { opacity: 0, y: 18, scale: .97, duration: .5, stagger: .07, clearProps: 'transform,opacity' })
        .from(qa('.mm-k__i', body), { scale: 0, rotation: -20, duration: .5, stagger: .07, ease: 'back.out(2.4)', clearProps: 'transform' }, '<.1')
        .from(qa('.mm-k b', body), { opacity: 0, x: -8, duration: .4, stagger: .07, clearProps: 'transform,opacity' }, '<.05')
        .from(qa('.mm-c', body), { opacity: 0, y: 20, duration: .55, stagger: .1, clearProps: 'transform,opacity' }, .1)
        .from(q('.mm-t', body), { opacity: 0, y: 20, duration: .55, clearProps: 'transform,opacity' }, .25)
        .from(qa('.mm-tbl thead th', body), { opacity: 0, y: -4, duration: .3, stagger: .02, clearProps: 'transform,opacity' }, .4)
        .from(qa('.mm-tbl tbody tr', body), { opacity: 0, x: -12, duration: .4, stagger: .035, clearProps: 'transform,opacity' }, .45)
        .from(qa('.mm-d', body), { scale: .6, opacity: 0, duration: .35, stagger: .035, ease: 'back.out(2.6)', clearProps: 'transform,opacity' }, .6)
        .from(qa('.mm-cur, .mm-ok', body), { scale: 0, duration: .4, stagger: .05, ease: 'back.out(3)', clearProps: 'transform' }, .9);
      // pedidos evaluados del año también cuenta
      var kb = qa('.mm-k b', body)[1]; if (kb) animCount(kb, anio.evaluados, function (v) { return nf(Math.round(v)); }, 1.1);
    } else if (GS) {
      gsap.fromTo(qa('.mm-k, .mm-c, .mm-t', body), { opacity: .4 }, { opacity: 1, duration: .35, stagger: .03, ease: 'power1.out', clearProps: 'opacity' });
    }
    // fila: al pasar el mouse la barra de cumplimiento se ilumina
    qa('.mm-tbl tr[data-ym]', body).forEach(function (tr) {
      var b = q('.mm-bar__t span', tr);
      tr.addEventListener('mouseenter', function () { if (GS && b) gsap.to(b, { filter: 'brightness(1.15)', boxShadow: '0 0 10px rgba(20,102,176,.35)', duration: .2 }); });
      tr.addEventListener('mouseleave', function () { if (GS && b) gsap.to(b, { filter: 'brightness(1)', boxShadow: '0 0 0 rgba(0,0,0,0)', duration: .3 }); });
    });
  }

  /* ── Cálculo de la meta: los pedidos del mes repartidos por estado, con las cuentas a la vista ──
     Cada número es un botón que abre el Detalle de pedidos con exactamente esos pedidos. */
  function calcMeta(evs) {
    var L = { todos: evs, sindesp: [], sinreg: [], otif: [], incompleto: [], sincerrar: [], sinsalida: [], tarde: [], tarde_inc: [], noent: [] };
    evs.forEach(function (o) {
      if (o.estado === 'sin_despacho') L.sindesp.push(o);
      else if (o.estado === 'sin_registro') L.sinreg.push(o);      // salió sin entrega registrada y no se toma a tiempo: no se evalúa
      else L[estadoDe(o)].push(o);                                  // evaluados (los "sin cerrar" acá son los que se dan a tiempo)
    });
    L.eval = [].concat(L.otif, L.incompleto, L.sincerrar, L.sinsalida, L.tarde, L.tarde_inc, L.noent);
    L.ot = [].concat(L.otif, L.incompleto, L.sincerrar, L.sinsalida);
    L.fuera = [].concat(L.tarde, L.tarde_inc, L.noent);
    L.otifAll = L.eval.filter(function (o) { return o.otif; });                 // a tiempo y completos
    L.otInc = L.eval.filter(function (o) { return o.ot && !o.inf; });          // a tiempo, pero faltaron artículos
    return L;
  }
  var MC_LBL = { todos: 'Todos los pedidos del mes', sindesp: 'Sin despachar', sinreg: 'Salieron sin entrega registrada', sincerrar: 'Sin cerrar (se toman a tiempo)', sinsalida: 'Facturados sin salida (se toman a tiempo)', eval: 'Pedidos evaluados', ot: 'A tiempo', fuera: 'Fuera de plazo', otifAll: 'En tiempo y forma', otInc: 'A tiempo pero incompletos' };
  // "¿Por qué no llegamos a la meta?": 2 números contra la meta + los evaluados en 3 grupos
  function htmlCalcMeta(L, meta) {
    var N = L.eval.length, pc = function (n) { return N ? n / N * 100 : null; };
    var nec = Math.ceil(meta / 100 * N - 1e-9), falt = function (n) { return Math.max(0, nec - n); };
    var k = function (t, key) {
      var c = L[key].length, p = pc(c), f = falt(c), ok = p != null && p >= meta;
      return '<button type="button" class="mc-k ' + (ok ? 'ok' : 'bad') + '" data-calc="' + key + '"><span class="mc-k__t">' + t + '</span>' +
        '<span class="mc-k__v">' + pf(p) + '</span><span class="mc-k__g">' + (ok ? 'Meta cumplida' : 'Faltan <b>' + nf(f) + '</b> pedidos') + '</span></button>';
    };
    // el estado de envío con más pedidos fuera de plazo
    var porCond = {}; L.fuera.forEach(function (o) { var c = o.p.cond_exp || '—'; (porCond[c] = porCond[c] || []).push(o); });
    var top = Object.keys(porCond).sort(function (a, b) { return porCond[b].length - porCond[a].length; })[0];
    MC_COND = porCond;
    var fila = function (key, color, txt, extra) {
      var c = L[key].length;
      return '<div class="mc-row"><button type="button" class="mc-row__b" data-calc="' + key + '"' + (c ? '' : ' disabled') + '><i style="background:' + color + '"></i><b>' + nf(c) + '</b><span>' + txt + '</span>' +
        '<em><s style="background:' + color + '" data-w="' + (N ? c / N * 100 : 0).toFixed(1) + '"></s></em><strong>' + pf(pc(c)) + '</strong></button>' + (extra || '') + '</div>';
    };
    var inc = L.otInc.length, tar = L.fuera.length, otifF = falt(L.otifAll.length);
    var frase = !otifF ? 'Este mes se cumple la meta en tiempo y forma.'
      : inc >= tar ? 'Lo que más pesa son los <b>incompletos</b>: llegaron a tiempo, pero les faltaron artículos.'
      : 'Lo que más pesa son los pedidos que llegaron <b>fuera de plazo</b>.';
    var q2 = function (key) { return '<button type="button" class="mc-q" data-calc="' + key + '">' + nf(L[key].length) + '</button>'; };
    return '<div class="ot-card mc" id="tpCalc"><div class="ot-card__h"><h3>¿Por qué no llegamos a la meta? · ' + esc(periodoLbl()) + '</h3><small>meta ' + pf(meta, 0) + ' · tocá un número para ver los pedidos</small></div>' +
      '<div class="mc-top">' + k('A tiempo', 'ot') + k('En tiempo y forma', 'otifAll') + '</div>' +
      '<div class="mc-de">De los ' + q2('eval') + ' pedidos evaluados:</div>' +
      fila('otifAll', '#16a34a', 'llegaron a tiempo y completos') +
      fila('otInc', '#8B5CF6', 'llegaron a tiempo, pero incompletos') +
      fila('fuera', '#DC2626', 'llegaron fuera de plazo', top ? '<button type="button" class="mc-sub" data-cond="' + esc(top) + '">más en ' + esc(top) + ' · ' + esc(COND_TXT[top] || 'Sin definir') + ': <b>' + nf(porCond[top].length) + '</b></button>' : '') +
      '<p class="mc-frase">' + frase + '</p>' +
      '<details class="mc-calc"><summary>Cómo se calcula</summary><ul>' +
        '<li><b>A tiempo</b> = (' + q2('otifAll') + ' + ' + q2('otInc') + ') ÷ ' + q2('eval') + ' = ' + pf(pc(L.ot.length)) + '</li>' +
        '<li><b>En tiempo y forma</b> = ' + q2('otifAll') + ' ÷ ' + q2('eval') + ' = ' + pf(pc(L.otifAll.length)) + '</li>' +
        '<li><b>Meta</b>: ' + pf(meta, 0) + ' de ' + nf(N) + ' = ' + nf(nec) + ' pedidos.</li>' +
        '<li><b>Evaluados</b> = ' + q2('todos') + ' del mes − ' + q2('sindesp') + ' sin despachar' + (L.sinreg.length ? ' − ' + q2('sinreg') + ' sin salida o sin entrega registrada' : '') + '.</li>' +
        (L.sincerrar.length ? '<li>' + q2('sincerrar') + ' salieron sin entrega registrada en SAP y se cuentan a tiempo (opción "Sin cerrar a tiempo").</li>' : '') +
        (L.sinsalida.length ? '<li>' + q2('sinsalida') + ' están facturados pero todavía sin salida en transporte y se cuentan a tiempo (opción "Facturados a tiempo").</li>' : '') +
      '</ul></details>' +
    '</div>';
  }
  var MC_COND = {};
  function verEnDetalle(lista, lbl) {
    var docs = {}; lista.forEach(function (o) { docs[o.p.doc_vtas] = 1; });
    DET.q = ''; DET.estado = DET.zona = DET.depto = DET.vend = DET.cond = DET.ciu = ''; DET.limit = 200; DET.marca = null;
    DET.solo = { docs: docs, n: Object.keys(docs).length, lbl: lbl };
    ir('detalle');
  }
  function wireCalcMeta(root, L) {
    qa('#tpCalc [data-calc]', root).forEach(function (b) {
      b.addEventListener('click', function () { var k = b.dataset.calc; if (L[k] && L[k].length) verEnDetalle(L[k], MC_LBL[k]); });
    });
    qa('#tpCalc [data-cond]', root).forEach(function (b) {
      b.addEventListener('click', function () { var c = b.dataset.cond; verEnDetalle(MC_COND[c] || [], 'Fuera de plazo · ' + c + ' ' + (COND_TXT[c] || 'Sin definir')); });
    });
  }

  /* Línea de tiempo del mes: tiempo habitual (mediana) entre cada hito y la etapa que más demora */
  var TLM_HITOS = ['Pedido cargado', 'Entrega creada', 'Control', 'Factura', 'Sale en transporte', 'Entregado al cliente'];
  function tlMesHtml(filas, tMax) {
    var ico = [STG_ICO.lib, STG_ICO.pre, SV('<path d="M9 11l2.5 2.5L16 9"/><rect x="4" y="4" width="16" height="16" rx="3"/>'), STG_ICO.fac, STG_ICO.tra, SV('<path d="M20 6L9 17l-5-5"/>')];
    var tot = filas.reduce(function (a, f) { return a + (f.med || 0); }, 0);
    var pc = function (f) { return tot ? (f.med || 0) / tot * 100 : 0; };
    var nodo = function (i) { return '<div class="tlm-n' + (i === 5 ? ' fin' : '') + '"><i>' + ico[i] + '</i><b>' + TLM_HITOS[i] + '</b></div>'; };
    var html = nodo(0);
    filas.forEach(function (f, i) {
      var mx = f === tMax;
      html += '<div class="tlm-s' + (mx ? ' is-max' : '') + '" data-etapa="' + f.t[0] + '" role="button" tabindex="0" title="' + esc(f.t[1] + ' (' + f.t[2] + ') · ver sus pedidos') + '">' +
        '<span class="tlm-s__c">' + (f.med == null ? 'sin datos' : '+' + tiempo(f.med, true)) + '</span>' +
        '<span class="tlm-s__l"><i></i></span>' +
        '<span class="tlm-s__t">' + esc(f.t[1]) + '<small>' + (mx ? 'la que más demora' : f.lento != null ? 'hasta ' + tiempo(f.lento, true) : '') + '</small></span></div>' + nodo(i + 1);
    });
    var call = tMax && tot ? '<div class="tlm-call" data-etapa="' + tMax.t[0] + '" role="button" tabindex="0"><span class="tlm-call__i">' + STG_ICO[tMax.t[0]] + '</span><span>Lo que más demora es <b>' + esc(tMax.t[1].toLowerCase()) + '</b> (' + esc(tMax.t[2]) + '): <b>' + tiempo(tMax.med) + '</b>, el <b>' + pf(pc(tMax), 0) + '</b> del recorrido de un pedido.</span><em>Ver pedidos ' + SV('<path d="M9 6l6 6-6 6"/>') + '</em></div>' : '';
    var mix = '<div class="tlm-mix">' + filas.map(function (f) {
      var w = pc(f); return '<span data-etapa="' + f.t[0] + '" data-w="' + w.toFixed(1) + '" class="' + (f === tMax ? 'is-max' : '') + '" style="--c:' + f.t[3] + '" title="' + esc(f.t[1]) + ': ' + pf(w, 0) + '">' + (w >= 9 ? pf(w, 0) : '') + '</span>';
    }).join('') + '</div>';
    return '<div class="ot-card tlm-card" id="tpEtapas"><div class="ot-card__h"><h3>¿En qué etapa se tarda más?</h3><small>tiempo habitual de un pedido · ' + esc(periodoLbl()) + ' · tocá una etapa para ver sus pedidos</small></div>' +
      call + '<div class="tlm">' + html + '</div>' +
      '<div class="tlm-mixh">Cómo se reparte el tiempo</div>' + mix +
      '<div class="cfg-wrap">' + btnConfigHorario() + '</div></div>';
  }

  function renderTiempos(body, entrada) {
    var evs = EVS.filter(enScope), g = CALC.resumen(evs);
    var metaT = +CFG.meta_otif || 85, LC = calcMeta(evs);
    q('#tbTitle').textContent = 'Tiempos de entrega';
    q('#tbSub').textContent = 'Medido en horario laboral · ' + periodoLbl() + ' · ' + ({ tot: 'Total', fer: 'Ferretería', hie: 'Hierros' }[SCOPE]);
    var filas = TRAMOS.map(function (t) { var a = g.tramos[t[0]] || []; return { t: t, med: g.tramosMed[t[0]], lento: p90(a) }; });
    var tMax = filas.reduce(function (m, f) { return f.med != null && (!m || f.med > m.med) ? f : m; }, null);
    body.innerHTML =
      '<div class="tp-page">' +
      htmlCalcMeta(LC, metaT) +
      tlMesHtml(filas, tMax) +
      '<div class="ot-card tp-mat" id="tpMat"><div class="ot-card__h"><h3>Artículos que más tardan en entregarse</h3><small id="tpMatS">' + esc(periodoLbl()) + '</small></div><div id="tpMatB">' + '<div class="rp-load mt-load"><div class="rp-load__c"><svg viewBox="0 0 64 64"><circle class="bg" cx="32" cy="32" r="26"/><circle class="fg" id="mtRing" cx="32" cy="32" r="26" stroke-dasharray="163.4" stroke-dashoffset="163.4"/></svg><b id="mtPct">0%</b></div><span>Analizando artículos</span></div>' + '</div></div>' +
      '</div>';
    wireConfigHorario(body);
    wireEtapas(body, 'tiempos');
    wireCalcMeta(body, LC);
    pintarMateriales(evs, entrada);

    var bars = qa('#tpEtapas .tlm-mix span, #tpCalc .mc-row s');
    bars.forEach(function (s, i) { if (GS && entrada !== false) gsap.fromTo(s, { width: '0%' }, { width: s.dataset.w + '%', duration: .9, delay: .1 + i * .04, ease: 'power3.out' }); else s.style.width = s.dataset.w + '%'; });
    if (GS && entrada !== false) {
      gsap.from('#tpCalc .mc-k, #tpCalc .mc-row', { opacity: 0, y: 10, duration: .4, stagger: .05, delay: .1, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from('#tpEtapas', { opacity: 0, y: 16, duration: .45, delay: .15, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from('#tpEtapas .tlm-n, #tpEtapas .tlm-s', { opacity: 0, y: 10, duration: .35, stagger: .05, delay: .25, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.fromTo('#tpEtapas .tlm-s__l i', { scaleX: 0 }, { scaleX: 1, transformOrigin: '0 50%', duration: .5, stagger: .07, delay: .35, ease: 'power2.out', clearProps: 'transform' });
      gsap.from('#tpEtapas .tlm-call', { opacity: 0, y: -6, duration: .4, delay: .7, ease: 'power3.out', clearProps: 'transform,opacity' });
    }
  }

  /* ════════════════════════════════════════════════════════════
     PLAZOS Y FERIADOS — configuración (solo admin edita)
     Guarda en otif_config y recalcula todo el tablero.
     ════════════════════════════════════════════════════════════ */
  function renderParametros(body, entrada) {
    var adm = isAdmin(), c = JSON.parse(JSON.stringify(CFG || {}));
    c.sla_zona = c.sla_zona || {}; c.sla_departamento = c.sla_departamento || {}; c.feriados = c.feriados || [];
    c.calendario = c.calendario || { dias: [null, [435, 1020], [435, 1020], [435, 1020], [435, 1020], [435, 1020], [435, 690]] };
    var orig = JSON.stringify(c);
    q('#tbTitle').textContent = 'Plazos y calendario';
    q('#tbSub').textContent = adm ? 'Parámetros de medición · se aplican a todo el equipo' : 'Solo lectura · lo edita un administrador';
    var hm = function (m) { return m == null ? '' : pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
    var aMinHM = function (s) { var p = String(s || '').split(':'); return p.length === 2 && p[0] !== '' ? (+p[0]) * 60 + (+p[1]) : null; };
    var dis = adm ? '' : ' disabled';
    var DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    var MES3 = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
    var zonaDep = {}; EVS.forEach(function (o) { if (o.p.departamento && o.p.zona) zonaDep[o.p.departamento] = o.p.zona; });
    var deps = Object.keys(Object.assign({}, zonaDep, c.sla_departamento)).filter(Boolean).sort(function (a, b) { return a.localeCompare(b, 'es'); });
    var zonaDe = function (d) { return zonaDep[d] || (/^(asunci|central)/i.test(d) ? 'Capital' : 'Interior'); };
    var usaZona = function (d) { return !(parseFloat(c.sla_departamento[d]) > 0); };
    var meta = +c.meta_otif || 85, R = 54, CR = 2 * Math.PI * R;
    var hoyOtif = CALC.resumen(EVS).pOtif;
    var hoyISO = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
    var lv = c.calendario.dias[1] || [435, 1020], sa = c.calendario.dias[6];

    function stepper(attr, val, step, min, max) {
      return '<div class="stp"><button type="button" class="stp-b" data-d="-' + step + '"' + dis + ' aria-label="Menos">−</button>' +
        '<input type="number" ' + attr + ' value="' + val + '" step="' + step + '" min="' + min + '" max="' + max + '"' + dis + '/>' +
        '<button type="button" class="stp-b" data-d="' + step + '"' + dis + ' aria-label="Más">+</button></div>';
    }
    function franja(id, rango, etiqueta, sub) {
      var on = !!rango, l = on ? rango[0] / 1440 * 100 : 0, w = on ? (rango[1] - rango[0]) / 1440 * 100 : 0;
      return '<div class="pf-tl' + (on ? '' : ' off') + '" id="' + id + '">' +
        '<div class="pf-tl__n"><b>' + etiqueta + '</b><small>' + sub + '</small></div>' +
        '<div class="pf-tl__track"><span class="pf-tl__fill" data-l="' + l.toFixed(2) + '" data-w="' + w.toFixed(2) + '"></span>' +
          '<i style="left:25%"></i><i style="left:50%"></i><i style="left:75%"></i></div>' +
        '<div class="pf-tl__in"><input type="time" data-tl="' + id + '" data-p="0" value="' + (on ? hm(rango[0]) : '') + '"' + dis + '/><em>a</em><input type="time" data-tl="' + id + '" data-p="1" value="' + (on ? hm(rango[1]) : '') + '"' + dis + '/></div>' +
      '</div>';
    }
    function feriados() {
      var lista = c.feriados.slice().sort();
      if (!lista.length) return '<div class="pf-fer-empty">Sin feriados cargados.</div>';
      var prox = lista.filter(function (f) { return f >= hoyISO; })[0];
      return lista.map(function (f) {
        var d = new Date(f + 'T12:00:00Z'), pas = f < hoyISO;
        return '<div class="pf-fd' + (pas ? ' pas' : '') + (f === prox ? ' prox' : '') + '"><div class="pf-fd__cal"><span>' + MES3[d.getUTCMonth()] + '</span><b>' + f.slice(8) + '</b></div>' +
          '<div class="pf-fd__t"><b>' + DIAS[d.getUTCDay()] + '</b><small>' + (f === prox ? 'Próximo feriado' : f.slice(0, 4)) + '</small></div>' +
          (adm ? '<button type="button" class="pf-fd__x" data-del="' + f + '" aria-label="Quitar">' + SV('<path d="M18 6L6 18M6 6l12 12"/>') + '</button>' : '') + '</div>';
      }).join('');
    }

    body.innerHTML =
      '<div class="pf2">' +
        '<div class="ot-blue pf-meta">' +
          '<div class="ot-lbl">Meta de cumplimiento</div>' +
          '<div class="pf-meta__body">' +
            '<div class="pf-ring"><svg viewBox="0 0 128 128"><circle class="bg" cx="64" cy="64" r="' + R + '"/><circle class="fg" id="pfRing" cx="64" cy="64" r="' + R + '" stroke-dasharray="' + CR.toFixed(1) + '" stroke-dashoffset="' + CR.toFixed(1) + '"/></svg><div class="pf-ring__c"><b id="pfMetaTxt">' + meta + '%</b></div></div>' +
            '<div class="pf-meta__r"><p>de los pedidos tienen que llegar <b>a tiempo y completos</b></p>' + stepper('id="pfMeta"', meta, 1, 50, 100) +
              '<span class="pf-meta__hoy">Hoy: <b>' + pf(hoyOtif) + '</b> · ' + (hoyOtif != null && hoyOtif >= meta ? 'en meta' : 'faltan ' + nf(Math.max(0, meta - (hoyOtif || 0)), 1) + ' pts') + '</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="ot-card pf-hor"><div class="ot-card__h"><h3>Horario laboral</h3><small>los tiempos se cuentan solo en esta franja · 1 jornada = 1 día</small></div>' +
          franja('tlLv', lv, 'Lunes a viernes', 'jornada principal') +
          franja('tlSa', sa, 'Sábado', 'dejá vacío si no se trabaja') +
          '<div class="pf-tl off"><div class="pf-tl__n"><b>Domingo y feriados</b><small>no laborables</small></div><div class="pf-tl__track"></div><div class="pf-tl__in"><span class="cfg-tag">No laborable</span></div></div>' +
          '<div class="pf-tl__axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>24 h</span></div>' +
        '</div>' +
        '<div class="ot-card pf-zon"><div class="ot-card__h"><h3>Plazo por zona</h3><small>días hábiles</small></div>' +
          ['Capital', 'Interior'].map(function (z) { return '<div class="pf-z" data-box><span class="pf-z__ico">' + (ZONA_ICO[z] || '') + '</span><div class="pf-z__t"><b>' + z + '</b><small>plazo de entrega</small></div>' + stepper('data-zona="' + z + '"', c.sla_zona[z] || '', .5, .5, 30) + '</div>'; }).join('') +
          '<div class="pf-note2">' + SV('<circle cx="12" cy="12" r="8.5"/><path d="M12 8v4M12 16h.01"/>') + '<span>Retira el cliente / salón (' + esc((c.condiciones_retiro || ['08', '09']).join(', ')) + '): el plazo termina en la factura.</span></div>' +
        '</div>' +
        '<div class="ot-card pf-dep"><div class="ot-card__h"><h3>Plazo por departamento</h3><small>días hábiles · tiene prioridad sobre la zona, salvo los que usan el plazo de su zona</small></div>' +
          '<div class="pf-dgrid">' + deps.map(function (d) {
            var z = zonaDe(d), uz = usaZona(d);
            return '<div class="pf-d' + (uz ? ' z' : '') + '" data-box data-z="' + esc(z) + '"><div class="pf-d__t"><b>' + esc(d) + '</b>' +
              '<button type="button" class="pf-zbtn"' + dis + ' title="Usar el plazo de la zona ' + esc(z) + '"><i></i><span>Plazo de ' + esc(z) + '</span></button></div>' +
              stepper('data-dep="' + esc(d) + '"', uz ? (c.sla_zona[z] || '') : c.sla_departamento[d], .5, .5, 30) + '</div>';
          }).join('') + '</div>' +
        '</div>' +
        '<div class="ot-card pf-fer2"><div class="ot-card__h"><h3>Feriados</h3><small id="pfFerCnt">' + nf(c.feriados.length) + ' cargados · no cuentan como día laboral</small></div>' +
          (adm ? '<div class="pf-add2"><input type="date" id="pfFerD"/><button class="btn btn--primary btn--sm" type="button" id="pfFerAdd">' + SV('<path d="M12 5v14M5 12h14"/>') + ' Agregar feriado</button></div>' : '') +
          '<div class="pf-fgrid" id="pfFerList">' + feriados() + '</div>' +
        '</div>' +
      '</div>' +
      (adm ? '<div class="pf-bar" id="pfBar" hidden><div class="pf-bar__in"><span>' + SV('<circle cx="12" cy="12" r="8.5"/><path d="M12 8v4M12 16h.01"/>') + 'Tenés cambios sin guardar</span><button type="button" class="btn" id="pfDescartar">Descartar</button><button type="button" class="btn pf-bar__ok" id="pfGuardar">Guardar cambios</button></div></div>' : '');

    // ── dibujo / animaciones ──
    function anillo(v, anim) {
      var off = CR * (1 - Math.min(v, 100) / 100);
      if (GS && anim) gsap.to('#pfRing', { attr: { 'stroke-dashoffset': off }, duration: anim === 'rapido' ? .35 : 1.1, ease: 'power2.out' });
      else q('#pfRing').setAttribute('stroke-dashoffset', off);
    }
    function pintarFranja(id, anim) {
      var row = q('#' + id); if (!row) return;
      var ins = qa('input', row), a = aMinHM(ins[0].value), b = aMinHM(ins[1].value), fill = q('.pf-tl__fill', row);
      var ok = a != null && b != null && b > a;
      row.classList.toggle('off', !ok);
      var to = { left: (ok ? a / 1440 * 100 : 0) + '%', width: (ok ? (b - a) / 1440 * 100 : 0) + '%' };
      if (GS && anim) gsap.to(fill, Object.assign({ duration: .45, ease: 'power3.out' }, to)); else { fill.style.left = to.left; fill.style.width = to.width; }
    }
    if (GS && entrada !== false) {
      gsap.from('.pf2 > *', { opacity: 0, y: 16, duration: .45, stagger: .07, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from('.pf-d', { opacity: 0, scale: .94, duration: .3, stagger: .025, delay: .25, ease: 'back.out(1.6)', clearProps: 'transform,opacity' });
      gsap.from('.pf-fd', { opacity: 0, y: 8, duration: .3, stagger: .03, delay: .35, ease: 'power2.out', clearProps: 'transform,opacity' });
      gsap.from('.pf-z__ico', { scale: 0, rotate: -20, duration: .5, stagger: .1, delay: .2, ease: 'back.out(2.4)', clearProps: 'transform' });
      qa('.pf-tl__fill').forEach(function (f, i) { gsap.fromTo(f, { left: f.dataset.l + '%', width: '0%' }, { width: f.dataset.w + '%', duration: .9, delay: .3 + i * .12, ease: 'power3.out' }); });
      animCount(q('#pfMetaTxt'), meta, function (v) { return Math.round(v) + '%'; }, 1.1);
      anillo(meta, true);
    } else { qa('.pf-tl__fill').forEach(function (f) { f.style.left = f.dataset.l + '%'; f.style.width = f.dataset.w + '%'; }); anillo(meta, false); }
    if (!adm) return;

    // ── edición ──
    function leer() {
      var x = JSON.parse(JSON.stringify(c));
      x.meta_otif = parseFloat(q('#pfMeta').value);
      var lvI = qa('#tlLv input'), saI = qa('#tlSa input');
      var a = [aMinHM(lvI[0].value), aMinHM(lvI[1].value)], s = [aMinHM(saI[0].value), aMinHM(saI[1].value)];
      x.calendario.dias = [null, a, a, a, a, a, (s[0] != null && s[1] != null && s[1] > s[0]) ? s : null];
      qa('[data-zona]').forEach(function (i) { var v = parseFloat(i.value); if (v > 0) x.sla_zona[i.dataset.zona] = v; });
      qa('[data-dep]').forEach(function (i) { var box = i.closest('[data-box]'), v = parseFloat(i.value); if (box.classList.contains('z')) delete x.sla_departamento[i.dataset.dep]; else if (v > 0) x.sla_departamento[i.dataset.dep] = v; });
      x.feriados = c.feriados.slice().sort();
      return x;
    }
    var bar = q('#pfBar');
    function revisar() {
      var sucio = JSON.stringify(Object.assign({}, leer(), { feriados: c.feriados.slice().sort() })) !== JSON.stringify(Object.assign({}, JSON.parse(orig), { feriados: JSON.parse(orig).feriados.slice().sort() }));
      // marcar las cajas que cambiaron
      var o = JSON.parse(orig);
      qa('[data-zona]').forEach(function (i) { i.closest('[data-box]').classList.toggle('chg', parseFloat(i.value) !== +o.sla_zona[i.dataset.zona]); });
      qa('[data-dep]').forEach(function (i) { var box = i.closest('[data-box]'), antes = parseFloat(o.sla_departamento[i.dataset.dep]) > 0; box.classList.toggle('chg', box.classList.contains('z') ? antes : (!antes || parseFloat(i.value) !== +o.sla_departamento[i.dataset.dep])); });
      if (sucio && bar.hidden) { bar.hidden = false; if (GS) gsap.fromTo(bar, { y: 80, opacity: 0 }, { y: 0, opacity: 1, duration: .45, ease: 'back.out(1.5)' }); }
      else if (!sucio && !bar.hidden) { if (GS) gsap.to(bar, { y: 80, opacity: 0, duration: .25, ease: 'power2.in', onComplete: function () { bar.hidden = true; } }); else bar.hidden = true; }
    }
    qa('.stp').forEach(function (s) {
      var inp = q('input', s);
      qa('.stp-b', s).forEach(function (b) {
        b.addEventListener('click', function () {
          var st = parseFloat(b.dataset.d), mn = parseFloat(inp.min), mx = parseFloat(inp.max);
          var v = Math.round(((parseFloat(inp.value) || 0) + st) * 10) / 10;
          inp.value = Math.max(mn, Math.min(mx, v));
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          if (GS) gsap.fromTo(inp, { scale: st > 0 ? 1.15 : .85 }, { scale: 1, duration: .35, ease: 'back.out(2.6)', clearProps: 'transform' });
        });
      });
    });
    q('#pfMeta').addEventListener('input', function () {
      var v = Math.max(50, Math.min(100, parseFloat(this.value) || 0));
      q('#pfMetaTxt').textContent = Math.round(v) + '%'; anillo(v, 'rapido');
    });
    qa('[data-tl]').forEach(function (i) { i.addEventListener('input', function () { pintarFranja(i.dataset.tl, true); }); });
    function bloquear(box, si) { qa('input, .stp-b', box).forEach(function (n) { n.disabled = si; }); }
    qa('.pf-d.z').forEach(function (box) { bloquear(box, true); });
    function zonaVal(z) { var i = q('[data-zona="' + z + '"]'); return i ? i.value : ''; }
    qa('.pf-zbtn').forEach(function (b) {
      b.addEventListener('click', function () {
        var box = b.closest('.pf-d'), inp = q('input', box), z = box.dataset.z, a = !box.classList.contains('z');
        if (a) { box.dataset.prev = inp.value; inp.value = zonaVal(z); }
        else { inp.value = box.dataset.prev && box.dataset.prev !== zonaVal(z) ? box.dataset.prev : zonaVal(z); }
        box.classList.toggle('z', a); bloquear(box, a);
        if (GS) gsap.fromTo(q('.stp', box), { scale: .94 }, { scale: 1, duration: .35, ease: 'back.out(2.4)', clearProps: 'transform' });
        revisar();
      });
    });
    qa('[data-zona]').forEach(function (zi) { zi.addEventListener('input', function () { qa('.pf-d.z[data-z="' + zi.dataset.zona + '"] input').forEach(function (i) { i.value = zi.value; }); }); });
    qa('.pf2 input').forEach(function (i) { i.addEventListener('input', revisar); });
    function wireFer() {
      qa('#pfFerList [data-del]').forEach(function (b) {
        b.addEventListener('click', function () {
          var card = b.closest('.pf-fd');
          var quitar = function () { c.feriados = c.feriados.filter(function (f) { return f !== b.dataset.del; }); redibujarFer(); revisar(); };
          if (GS) gsap.to(card, { opacity: 0, scale: .85, duration: .22, ease: 'power2.in', onComplete: quitar }); else quitar();
        });
      });
    }
    function redibujarFer(nuevo) {
      q('#pfFerList').innerHTML = feriados(); q('#pfFerCnt').textContent = nf(c.feriados.length) + ' cargados · no cuentan como día laboral';
      wireFer();
      if (nuevo && GS) { var n = qa('#pfFerList .pf-fd').filter(function (x) { return q('[data-del="' + nuevo + '"]', x); })[0]; if (n) gsap.fromTo(n, { scale: .7, opacity: 0 }, { scale: 1, opacity: 1, duration: .45, ease: 'back.out(2.2)', clearProps: 'transform,opacity' }); }
    }
    wireFer();
    q('#pfFerAdd').addEventListener('click', function () {
      var v = q('#pfFerD').value; if (!v) { toast('Elegí una fecha', true); return; }
      if (c.feriados.indexOf(v) >= 0) { toast('Ese feriado ya está cargado', true); return; }
      c.feriados.push(v); q('#pfFerD').value = ''; redibujarFer(v); revisar();
    });
    q('#pfDescartar').addEventListener('click', function () { renderParametros(body, false); mejorarFiltros(body); toast('Cambios descartados'); });
    q('#pfGuardar').addEventListener('click', async function () {
      var btn = this, x = leer();
      if (!(x.meta_otif >= 50 && x.meta_otif <= 100)) { toast('La meta tiene que estar entre 50 y 100', true); return; }
      var a = x.calendario.dias[1];
      if (a[0] == null || a[1] == null || a[1] <= a[0]) { toast('Revisá el horario de lunes a viernes', true); return; }
      btn.disabled = true; btn.textContent = 'Guardando…';
      try {
        var r = await DB.from('otif_config').update({ data: x, actualizado_en: new Date().toISOString(), actualizado_por: userName() }).eq('id', 1);
        if (r.error) throw r.error;
        await cargarBase(); await cargarMes();
        toast('Cambios guardados · tablero recalculado');
        renderShell();
      } catch (e) { console.error(e); toast('No se pudo guardar', true); btn.disabled = false; btn.textContent = 'Guardar cambios'; }
    });
  }


  /* ════════════════════════════════════════════════════════════
     ACTUALIZAR BASE — apartado propio (solo admin)
     Arrastrar / elegir el Excel de SAP · historial de cargas.
     ════════════════════════════════════════════════════════════ */
  function renderCargar(body, entrada) {
    q('#tbTitle').textContent = 'Actualizar datos';
    q('#tbSub').textContent = 'Cargá el reporte de pedidos de SAP tal como se exporta';
    if (!isAdmin()) { body.innerHTML = '<div class="ot-soon">' + IC.upload + '<h3>Solo administradores</h3><p>Pedile a un administrador que cargue el Excel.</p></div>'; return; }
    var f2 = function (d) { return d ? d.slice(8) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '—'; };
    var hist = IMPORTS.slice(0, 8).map(function (i) {
      var d = new Date(i.cargado_en);
      return '<div class="up-h"><div class="up-h__ico">' + IC.upload + '</div><div class="up-h__t"><b>' + esc(i.archivo || 'Excel') + '</b><small>' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + (i.cargado_por ? ' · ' + esc(i.cargado_por) : '') + '</small></div>' +
        '<div class="up-h__p">' + f2(i.carga_desde) + ' → ' + f2(i.carga_hasta) + '</div><div class="up-h__n"><b>' + nf(i.pedidos) + '</b><small>' + (i.pedidos_nuevos ? nf(i.pedidos_nuevos) + ' nuevos' : 'sin nuevos') + '</small></div></div>';
    }).join('');
    body.innerHTML =
      '<div class="up-wrap">' +
        '<label class="up-drop" id="upDrop" tabindex="0" role="button" aria-label="Elegir el Excel de SAP">' +
          '<span class="up-drop__ico">' + IC.upload + '</span>' +
          '<b>Arrastrá el Excel acá</b>' +
          '<span>o tocá para elegirlo · .xlsx del reporte de pedidos de SAP</span>' +
          '<span class="btn btn--primary up-drop__btn">Elegir archivo</span>' +
        '</label>' +
        '<div class="up-rules">' +
          '<div><i>✓</i><span>Cada pedido y posición se guarda <b>una sola vez</b>: volver a subir un Excel actualiza, no duplica.</span></div>' +
          '<div><i>✓</i><span>Si el Excel <b>ya estaba cargado</b>, te avisa antes de seguir.</span></div>' +
          '<div><i>✓</i><span>Las <b>filas repetidas</b> dentro del Excel se toman una sola vez.</span></div>' +
        '</div>' +
        '<div class="ot-card up-hist"><div class="ot-card__h"><h3>Historial de cargas</h3><small>' + nf(IMPORTS.length) + ' en total</small></div>' + (hist || '<div class="ot-soon" style="padding:24px">Todavía no se cargó ningún Excel.</div>') + '</div>' +
      '</div>';
    var drop = q('#upDrop');
    drop.addEventListener('click', function (e) { e.preventDefault(); q('#fileBase').click(); });
    drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); q('#fileBase').click(); } });
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-over'); }); });
    ['dragleave', 'dragend'].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove('is-over'); }); });
    drop.addEventListener('drop', function (e) {
      e.preventDefault(); drop.classList.remove('is-over');
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      if (!/\.xlsx?$/i.test(f.name)) { toast('Tiene que ser un Excel (.xlsx)', true); return; }
      subirExcel(f);
    });
    if (GS && entrada !== false) {
      gsap.from('#upDrop', { opacity: 0, y: 16, scale: .98, duration: .5, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from('#upDrop .up-drop__ico', { scale: .6, rotate: -12, duration: .6, delay: .15, ease: 'back.out(2.2)', clearProps: 'transform' });
      gsap.from('.up-rules > div', { opacity: 0, x: -8, duration: .3, stagger: .07, delay: .2, ease: 'power2.out', clearProps: 'transform,opacity' });
      gsap.from('.up-hist', { opacity: 0, y: 14, duration: .45, delay: .25, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from('.up-h', { opacity: 0, y: 6, duration: .28, stagger: .04, delay: .35, ease: 'power2.out', clearProps: 'transform,opacity' });
    }
  }

  /* Al terminar de cargar: transición al Resumen */
  function irAlResumen() {
    VIEW = 'resumen'; setNav('resumen');
    var st = q('#stage');
    if (!GS) { renderShell(); return; }
    gsap.to(st, { opacity: 0, y: 12, duration: .26, ease: 'power2.in', onComplete: function () {
      renderShell();
      gsap.fromTo(st, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: .5, ease: 'power3.out', clearProps: 'transform,opacity,filter' });
    } });
  }

  /* ── Mapa de Paraguay pintado por semáforo (Zonas) ── */
  // Escala gradual para el mapa: rojo oscuro (lejos) → naranja → ámbar → verde (en meta)
  function mapColor(p, meta) {
    if (p == null || isNaN(p)) return '#e2e8f0';
    var stops = [[meta - 45, [127, 29, 29]], [meta - 25, [220, 38, 38]], [meta - 10, [249, 115, 22]], [meta - 3, [234, 179, 8]], [meta, [22, 163, 74]]];
    if (p <= stops[0][0]) return 'rgb(' + stops[0][1] + ')';
    if (p >= meta) return 'rgb(' + stops[4][1] + ')';
    for (var i = 1; i < stops.length; i++) if (p <= stops[i][0]) {
      var a = stops[i - 1], b = stops[i], t = (p - a[0]) / (b[0] - a[0]);
      return 'rgb(' + a[1].map(function (v, j) { return Math.round(v + (b[1][j] - v) * t); }).join(',') + ')';
    }
    return 'rgb(' + stops[4][1] + ')';
  }
  function pintarMapa(deps, meta, entrada, alTocar) {
    var box = q('#znMapBox'), M = window.PY_MAPA;
    if (!box || !M) { var c0 = q('#znMap'); if (c0) c0.remove(); return null; }
    var by = {}; deps.forEach(function (d) { by[d.clave] = d; });
    var maxN = Math.max.apply(null, deps.map(function (d) { return d.evaluados; })) || 1;
    function volColor(n) {
      if (!n) return '#e2e8f0';
      var t = Math.sqrt(n / maxN), a = [207, 226, 246], b = [11, 79, 138];
      return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(',') + ')';
    }
    var maxF = Math.max.apply(null, deps.map(function (d) { return d.faltan || 0; })) || 1;
    // Faltantes: de rosa pálido (pocos) a rojo profundo (muchos); en meta = verde suave
    function faltColor(fa, mx) {
      if (fa == null) return '#e2e8f0'; if (!fa) return '#BBF7D0';
      var t = Math.sqrt(fa / (mx || maxF)), a = [254, 215, 215], b = [153, 27, 27];
      return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(',') + ')';
    }
    function colorG(x, mxN, mxF) { if (!x) return '#e2e8f0'; return ZN.lente === 'vol' ? volColorM(x.evaluados, mxN || maxN) : ZN.lente === 'falt' ? faltColor(x.faltan, mxF || maxF) : mapColor(x.pOtif, meta); }
    function textoG(x) { if (!x) return ''; return ZN.lente === 'vol' ? nf(x.evaluados) : ZN.lente === 'falt' ? (x.faltan ? nf(x.faltan) : '✓') : Math.round(x.pOtif) + '%'; }
    function volColorM(n, mx) { if (!n) return '#e2e8f0'; var t = Math.sqrt(n / mx), a = [207, 226, 246], b = [11, 79, 138]; return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(',') + ')'; }
    function colorDe(k) { return colorG(by[k]); }
    function textoDe(k) { return textoG(by[k]); }
    // Etiquetas: una por departamento con datos (el Chaco, una sola sobre Pdte. Hayes)
    var etiquetas = [], vistos = {};
    M.deptos.forEach(function (d) {
      if (!by[d.k] || vistos[d.k]) return;
      if (d.k === 'Chaco' && d.n !== 'Presidente Hayes') return;
      vistos[d.k] = 1;
      etiquetas.push({ k: d.k, x: d.k === 'Asuncion' ? d.cx - 30 : d.cx, y: d.k === 'Asuncion' ? d.cy - 26 : d.cy + 8, a: d.k === 'Asuncion' ? 'end' : 'middle' });
    });
    var asu = M.deptos.filter(function (d) { return d.k === 'Asuncion'; })[0];
    box.innerHTML = '<svg viewBox="-10 -10 ' + (M.w + 20) + ' ' + (M.h + 20) + '" role="img" aria-label="Mapa de cumplimiento por departamento">' +
      '<defs><filter id="pmSh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="#0f172a" flood-opacity=".28"/></filter>' +
        '<pattern id="pmDots" width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill="#F4F8FC"/><circle cx="4.5" cy="4.5" r="1.7" fill="#9DBBD9"/></pattern>' +
        '<filter id="pmGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter></defs>' +
      '<g class="pm-g">' + M.deptos.map(function (d) {
        return '<path class="pm-d' + (by[d.k] ? ' has' : '') + '" data-k="' + esc(d.k) + '" d="' + d.d + '" fill="#e2e8f0"/>';
      }).join('') +
      (asu ? '<circle class="pm-d pm-asu' + (by.Asuncion ? ' has' : '') + '" data-k="Asuncion" cx="' + asu.cx + '" cy="' + asu.cy + '" r="15" fill="#e2e8f0"/>' : '') + '</g>' +
      '<g class="pm-o"></g>' + '<g class="pm-net"></g>' +
      '<g class="pm-l">' + etiquetas.map(function (e) { return '<text class="pm-t" data-k="' + esc(e.k) + '" x="' + e.x + '" y="' + e.y + '" text-anchor="' + e.a + '">' + textoDe(e.k) + '</text>'; }).join('') + '</g>' +
      '</svg>';
    var svg = q('svg', box), det = q('#znDet');
    var orden = deps.slice().sort(function (a, b) { return b.faltan - a.faltan || b.evaluados - a.evaluados; });
    var sel = ZN.sel && by[ZN.sel] ? ZN.sel : (orden[0] ? orden[0].clave : null);

    function leyenda() {
      var lg = q('#znMapLeg'); if (!lg) return;
      lg.innerHTML = ZN.lente === 'red'
        ? '<span style="background:linear-gradient(90deg,' + [meta - 45, meta - 25, meta - 10, meta - 3, meta].map(function (v) { return mapColor(v, meta); }).join(',') + ')"></span><div><small>' + pf(meta - 45, 0) + ' o menos</small><small>Meta ' + pf(meta, 0) + '</small></div>'
        : ZN.lente === 'falt'
        ? '<span style="background:linear-gradient(90deg,#BBF7D0,' + faltColor(1, 100) + ',' + faltColor(100, 100) + ')"></span><div><small>En meta</small><small>Más pedidos faltantes para el ' + pf(meta, 0) + '</small></div>'
        : ZN.lente === 'vol'
        ? '<span style="background:linear-gradient(90deg,' + volColor(1) + ',' + volColor(maxN) + ')"></span><div><small>Pocos pedidos</small><small>Muchos pedidos</small></div>'
        : '<span style="background:linear-gradient(90deg,' + [meta - 45, meta - 25, meta - 10, meta - 3, meta].map(function (v) { return mapColor(v, meta); }).join(',') + ')"></span><div><small>' + pf(meta - 45, 0) + ' o menos</small><small>Meta ' + pf(meta, 0) + '</small></div>';
    }
    var fichaK = null, fichaSel = null;
    function ficha(k, esSel, suave) {
      var x = by[k]; if (!det || !x) return;
      if (fichaK === k && fichaSel === !!esSel) return;
      fichaK = k; fichaSel = !!esSel;
      var nombre = k === 'Chaco' ? 'Chaco' : (M.deptos.filter(function (d) { return d.k === k; })[0] || {}).n || k;
      var col = mapColor(x.pOtif, meta), mayor = orden[0] && orden[0].clave === k;
      det.innerHTML =
        '<div class="md-n"><i style="background:' + col + '"></i><div><b>' + esc(nombre) + '</b><small>' + (esSel && mayor ? 'Donde más se puede mejorar' : esc(x.zona || '')) + '</small></div></div>' +
        '<div class="md-k"><b style="color:' + col + '" id="mdPct">' + pf(x.pOtif) + '</b><small>en tiempo y forma</small></div>' +
        '<div class="md-s"><b>' + nf(x.evaluados) + '</b><small>pedidos</small></div>' +
        '<div class="md-s"><b>' + (x.faltan ? nf(x.faltan) : '✓') + '</b><small>' + (x.faltan ? 'faltan para el ' + pf(meta, 0) : 'en meta') + '</small></div>' +
        '<div class="md-s"><b>' + tiempo(x.cicloMed, true) + '</b><small>tiempo habitual</small></div>';
      if (GS) {
        if (suave) gsap.fromTo(det.children, { opacity: .35 }, { opacity: 1, duration: .18, ease: 'power1.out', clearProps: 'opacity' });
        else {
          gsap.fromTo(det.children, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .28, stagger: .035, ease: 'power2.out', clearProps: 'transform,opacity' });
          animCount(q('#mdPct'), x.pOtif, function (v) { return pf(v); }, .55);
        }
      }
    }
    function foco(k, apagar) {
      svg.classList.toggle('foco', !!k && apagar !== false);
      qa('.pm-d', svg).forEach(function (p) { p.classList.toggle('on', p.dataset.k === k); });
      var capa = q('.pm-o', svg);
      capa.innerHTML = k && !(typeof DR !== 'undefined' && DR && DR.k) ? qa('.pm-d[data-k="' + k + '"]', svg).map(function (p) { var c = p.cloneNode(false); c.removeAttribute('data-k'); c.setAttribute('class', 'pm-hl'); c.setAttribute('fill', colorDe(k)); var g = p.cloneNode(false); g.removeAttribute('data-k'); g.setAttribute('class', 'pm-glow'); g.setAttribute('fill', 'none'); return g.outerHTML + c.outerHTML; }).join('') : '';
      if (GS && k) { gsap.fromTo(qa('.pm-hl', capa), { scale: 1 }, { scale: 1.035, transformOrigin: '50% 50%', duration: .32, ease: 'power3.out' }); gsap.fromTo(qa('.pm-glow', capa), { opacity: 0, scale: 1 }, { opacity: 1, scale: 1.035, transformOrigin: '50% 50%', duration: .32, ease: 'power3.out' }); }
      qa('.pm-t', svg).forEach(function (t) { t.classList.toggle('on', t.dataset.k === k); });
      qa('#znRows .zn-row[data-dep]').forEach(function (r) { r.classList.toggle('hl', r.dataset.dep === k); });
    }
    function volver() { foco(sel, false); ficha(sel, true); }   // seleccionado: solo borde, sin apagar al resto

    var card = q('#znMap'), tip = el('<div class="pm-tip pm-tip--full" hidden></div>');
    card.appendChild(tip);
    var tipX = GS ? gsap.quickTo(tip, 'left', { duration: .25, ease: 'power3.out', modifiers: { left: function (v) { return Math.round(parseFloat(v)) + 'px'; } } }) : null, tipY = GS ? gsap.quickTo(tip, 'top', { duration: .25, ease: 'power3.out', modifiers: { top: function (v) { return Math.round(parseFloat(v)) + 'px'; } } }) : null;
    var tSalir = null, actual = null;
    function entrar(k) {
      clearTimeout(tSalir);
      if (actual === k) return;
      actual = k; foco(k); ficha(k, false, true);
      var x = by[k], nombre = k === 'Chaco' ? 'Chaco' : (M.deptos.filter(function (d) { return d.k === k; })[0] || {}).n || k;
      var col = mapColor(x.pOtif, meta), mayor = orden[0] && orden[0].clave === k, stT = estadoMeta(x.pOtif, meta);
      tip.innerHTML =
        '<div class="pt-h"><i style="background:' + col + '"></i><div><b>' + esc(nombre) + '</b><small>' + (mayor ? 'Donde más se puede mejorar' : esc(x.zona || '')) + '</small></div></div>' +
        '<div class="pt-k"><b style="color:' + col + '">' + pf(x.pOtif) + '</b><small>en tiempo y forma</small></div>' +
        '<div class="pt-s">' +
          '<span><b>' + nf(x.evaluados) + '</b><small>pedidos</small></span>' +
          '<span><b>' + (x.faltan ? nf(x.faltan) : '✓') + '</b><small>' + (x.faltan ? 'faltan para el ' + pf(meta, 0) : 'en meta') + '</small></span>' +
          '<span><b>' + tiempo(x.cicloMed, true) + '</b><small>tiempo habitual</small></span>' +
        '</div>' +
        '<em class="st-meta ' + stT.c + '"><i></i>' + stT.t + '</em>';
      if (tip.hidden) { tip.hidden = false; if (GS) gsap.fromTo(tip, { opacity: 0, scale: .92 }, { opacity: 1, scale: 1, duration: .18, ease: 'power2.out', clearProps: 'transform' }); }
    }
    function salir() {
      clearTimeout(tSalir);
      tSalir = setTimeout(function () { actual = null; volver(); if (GS) gsap.to(tip, { opacity: 0, duration: .15, onComplete: function () { tip.hidden = true; } }); else tip.hidden = true; }, 120);
    }
    box.addEventListener('mousemove', function (e) {
      var r = card.getBoundingClientRect(), tw = tip.offsetWidth || 180, th = tip.offsetHeight || 80, cx = e.clientX - r.left, cy = e.clientY - r.top;
      var x = cx + 16 + tw > r.width - 8 ? cx - tw - 16 : cx + 16, y = cy + 16 + th > r.height - 8 ? cy - th - 16 : cy + 16;
      x = Math.max(8, x); y = Math.max(8, y);
      x = Math.round(x); y = Math.round(y); if (tipX) { tipX(x); tipY(y); } else { tip.style.left = x + 'px'; tip.style.top = y + 'px'; }
    });
    qa('.pm-d', svg).forEach(function (el2) {
      var k = el2.dataset.k;
      el2.addEventListener('mouseenter', function () { if (by[k]) entrar(k); });
      el2.addEventListener('mouseleave', salir);
      var el = el2;
      if (by[k]) el.addEventListener('click', function () {
        sel = ZN.sel = k;
        if (GS) gsap.fromTo(qa('.pm-d[data-k="' + k + '"]', svg), { scale: 1 }, { scale: 1.035, transformOrigin: '50% 50%', duration: .16, yoyo: true, repeat: 1, ease: 'power1.inOut', clearProps: 'transform' });
        var l = ZN.deps || [];
        if (!(l.length === 1 && l[0] === k)) { ZN.deps = [k]; aplicarFiltro(true, true); }
      });
    });
    /* ── Vista "Red logística": silueta punteada, nodo central y arcos de distribución ──
       Nodo central = depósito de Asunción (punto de salida del reparto). Cada arco une el
       nodo con un departamento con pedidos: grosor = pedidos, color = cumplimiento. */
    var NET = { tw: [] };
    function centroDe(k) { var d = M.deptos.filter(function (x) { return x.k === k && (k !== 'Chaco' || x.n === 'Presidente Hayes'); })[0] || M.deptos.filter(function (x) { return x.k === k; })[0]; return d ? [d.cx, d.cy] : null; }
    function finRed() { if (!NET) return; NET.tw.forEach(function (t) { t.progress(1); t.kill(); }); NET.tw = []; }   // deja la entrada en su estado final
    function pintarRed(anim) {
      finRed();
      var capa = q('.pm-net', svg); if (!capa) return;
      var on = ZN.lente === 'red';
      svg.classList.toggle('net', on);
      capa.classList.remove('flow');
      if (!on) { capa.innerHTML = ''; return; }
      var O = centroDe('Asuncion') || [600, 782], mxN = maxN || 1;
      var lst = deps.filter(function (d) { return d.clave !== 'Asuncion' && centroDe(d.clave); }).sort(function (a, b) { return a.evaluados - b.evaluados; });
      capa.innerHTML = lst.map(function (d) {
        var p = centroDe(d.clave), dx = p[0] - O[0], dy = p[1] - O[1], L = Math.hypot(dx, dy) || 1, h = Math.min(140, L * .3);
        var cx = (O[0] + p[0]) / 2 + dy / L * h * (dx < 0 ? -1 : 1), cy = (O[1] + p[1]) / 2 - Math.abs(dx / L) * h - h * .35;
        var w = 1.4 + 5 * Math.sqrt(d.evaluados / mxN), col = mapColor(d.pOtif, meta);
        var D = 'M' + O[0] + ' ' + O[1] + ' Q' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + p[0] + ' ' + p[1];
        return '<g class="pn-a" data-k="' + esc(d.clave) + '" data-ang="' + Math.atan2(dy, dx).toFixed(3) + '">' +
          '<path class="pn-glow" d="' + D + '" stroke="' + col + '" stroke-width="' + (w + 7).toFixed(1) + '"/>' +
          '<path class="pn-l" d="' + D + '" stroke="' + col + '" stroke-width="' + w.toFixed(1) + '"/>' +
          '<path class="pn-f" d="' + D + '" stroke-width="' + Math.max(1.6, w * .55).toFixed(1) + '"/>' +
          '<circle class="pn-pulse" cx="' + p[0] + '" cy="' + p[1] + '" r="' + (5 + w).toFixed(1) + '" stroke="' + col + '"/>' +
          '<circle class="pn-n" cx="' + p[0] + '" cy="' + p[1] + '" r="' + (3.5 + w * .45).toFixed(1) + '" fill="' + col + '"/>' +
          '<g class="pn-pin" transform="translate(' + p[0] + ' ' + p[1] + ')"><g class="pn-pin__i"><g transform="translate(-19.2 -35.2) scale(1.6)"><path class="pn-pin__p" d="M12 22s-7.5-7.1-7.5-12.6a7.5 7.5 0 0115 0C19.5 14.9 12 22 12 22z" fill="' + col + '"/><circle cx="12" cy="9.4" r="2.8" fill="#fff"/></g></g></g></g>';
      }).join('') +
        '<g class="pn-hub" transform="translate(' + O[0] + ' ' + O[1] + ')"><g class="pn-hub__in"><circle class="pn-hub__r" r="30"/><circle class="pn-hub__r b" r="30"/><circle class="pn-hub__c" r="22"/><image href="logo-icon.png" x="-12" y="-12" width="24" height="24"/></g></g>';
      var arcs = qa('.pn-a', capa);
      arcs.forEach(function (g2, i) {
        var k = g2.dataset.k; g2.addEventListener('mouseenter', function () { entrar(k); }); g2.addEventListener('mouseleave', salir);
        g2.addEventListener('click', function () { if (by[k]) { ZN.deps = [k]; aplicarFiltro(true, true); } });
        var fl = q('.pn-f', g2), L2 = fl.getTotalLength();
        fl.style.strokeDasharray = '16 ' + (L2 + 16).toFixed(1);
        fl.style.setProperty('--o', (-L2).toFixed(1) + 'px');
        fl.style.animationDuration = (1.4 + L2 / 240).toFixed(2) + 's';
        fl.style.animationDelay = (-(i * .37 % 2.2)).toFixed(2) + 's';
        q('.pn-pulse', g2).style.animationDelay = ((i % 6) * .4).toFixed(2) + 's';
      });
      var filtrado = ZN.deps && ZN.deps.length;
      if (!GS || !anim) { capa.classList.add('flow'); return; }
      // como la intro: el depósito aparece, las rutas salen una tras otra en barrido y en cada llegada cae el pin con su %
      var ord = arcs.slice().sort(function (a, b) { return a.dataset.ang - b.dataset.ang; }), paso = .13, t0 = .45, fin = t0;
      var lab = function (k) { return filtrado ? null : q('.pm-t[data-k="' + CSS.escape(k) + '"]', svg); };
      NET.tw.push(gsap.from(q('.pn-hub__in', capa), { scale: 0, rotation: -60, transformOrigin: 'center', transformBox: 'fill-box', duration: .7, ease: 'back.out(2)' }));
      var la = lab('Asuncion'); if (la) NET.tw.push(gsap.fromTo(la, { opacity: 0 }, { opacity: 1, duration: .35, delay: .35, ease: 'power1.out' }));
      ord.forEach(function (g2, i) {
        var ln = q('.pn-l', g2), gl = q('.pn-glow', g2), L3 = ln.getTotalLength(), d0 = t0 + i * paso, dur = .5 + L3 / 900, llega = d0 + dur - .05;
        var pin = q('.pn-pin__i', g2), pu = q('.pn-pulse', g2), lb = lab(g2.dataset.k);
        fin = Math.max(fin, llega + .6);
        NET.tw.push(gsap.fromTo([ln, gl], { strokeDasharray: L3 + ' ' + L3, strokeDashoffset: L3 }, { strokeDashoffset: 0, duration: dur, delay: d0, ease: 'power2.inOut', onComplete: function () { ln.style.strokeDasharray = ''; gl.style.strokeDasharray = ''; } }));
        NET.tw.push(gsap.fromTo(q('.pn-n', g2), { opacity: 0 }, { opacity: 1, duration: .3, delay: llega, ease: 'power1.out' }));
        NET.tw.push(gsap.fromTo(pin, { opacity: 0 }, { opacity: 1, duration: .35, delay: llega, ease: 'power1.out' }));
        var r0 = +pu.getAttribute('r'); NET.tw.push(gsap.fromTo(pu, { attr: { r: r0 * .5 }, opacity: .75 }, { attr: { r: r0 * 3 }, opacity: 0, duration: 1, delay: llega, ease: 'power2.out', onComplete: function () { pu.setAttribute('r', r0); pu.style.opacity = ''; } }));
        if (lb) NET.tw.push(gsap.fromTo(lb, { opacity: 0 }, { opacity: 1, duration: .35, delay: llega + .12, ease: 'power1.out' }));
      });
      NET.tw.push(gsap.delayedCall(fin, function () { if (capa.isConnected) capa.classList.add('flow'); }));
    }

    // Lente: Cumplimiento / Red / Volumen / Faltantes
    qa('#znLente button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.l === (ZN.lente || 'cumpl'));
      b.addEventListener('click', function () {
        if ((ZN.lente || 'cumpl') === b.dataset.l) return;
        ZN.lente = b.dataset.l;
        qa('#znLente button').forEach(function (x) { x.classList.toggle('on', x === b); });
        qa('.pm-d', svg).forEach(function (p, i) { var c = colorDe(p.dataset.k); if (GS) gsap.to(p, { attr: { fill: c }, duration: .55, delay: i * .015, ease: 'power2.inOut' }); else p.setAttribute('fill', c); });
        pintarRelieve(true);
        ZN.orden = { red: 'faltan', cumpl: 'otifD', vol: 'pedidos', falt: 'faltan' }[ZN.lente] || ZN.orden; marcarOrd();
        refrescarLista(true);
        if (DR.k) repintarDistritos(true);
        pintarRed(true);
        setTimeout(volver, 560);   // el realce toma el color de la nueva vista
        qa('.pm-t', svg).forEach(function (t) {
          if (!GS || ZN.lente === 'red') { t.textContent = textoDe(t.dataset.k); return; }
          gsap.to(t, { opacity: 0, duration: .15, onComplete: function () { t.textContent = textoDe(t.dataset.k); gsap.to(t, { opacity: 1, duration: .25 }); } });
        });
        leyenda();
      });
    });
    leyenda();

    /* ── Relieve 3D: color del departamento, más oscuro (vía CSS) ── */
    function oscuro(c) {   // mismo color, 42% más oscuro (sin filtros CSS: más fluido)
      var m = String(c).match(/\d+/g); if (String(c)[0] === '#') { var h = c.slice(1); m = [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
      return m ? 'rgb(' + m.slice(0, 3).map(function (v) { return Math.round(v * .58); }).join(',') + ')' : c;
    }
    function pintarRelieve(anim) {
      qa('.pm-ext [data-k]', svg).forEach(function (p) { var c = oscuro(by[p.dataset.k] ? colorDe(p.dataset.k) : '#cbd5e1'); if (GS && anim) gsap.to(p, { attr: { fill: c }, duration: .55, ease: 'power2.inOut' }); else p.setAttribute('fill', c); });
    }
    pintarRelieve(false);

    /* ── Filtro de departamentos: muestra solo los elegidos y acerca el mapa ── */
    var VB0 = [-10, -10, M.w + 20, M.h + 20], ZOOM = 1, VBN = VB0.slice();
    function nombreDe(k) { return k === 'Chaco' ? 'Chaco' : (M.deptos.filter(function (d) { return d.k === k; })[0] || {}).n || k; }
    function aplicarFiltro(anim, usuario) {
      if (typeof NET !== 'undefined' && NET) finRed();
      var set = ZN.deps && ZN.deps.length ? ZN.deps.filter(function (k) { return by[k]; }) : null;
      var vis = function (k) { return !set || set.indexOf(k) >= 0; };
      // piezas: solo se animan las que cambian de estado (una sola animación para todas)
      var mostrar = [], ocultar = [];
      qa('[data-k]:not(.pm-t)', svg).forEach(function (n) {
        var v = vis(n.dataset.k), antes = n.dataset.v !== '0';
        n.style.pointerEvents = v ? '' : 'none'; n.dataset.v = v ? '1' : '0';
        if (v !== antes) (v ? mostrar : ocultar).push(n);
      });
      var etiq = qa('.pm-t', svg);
      if (GS && anim) {
        if (ocultar.length) gsap.to(ocultar, { opacity: 0, duration: .35, ease: 'power2.in', overwrite: true });
        if (mostrar.length) gsap.to(mostrar, { opacity: 1, duration: .4, delay: .2, ease: 'power2.out', overwrite: true });
        gsap.to(etiq, { opacity: 0, duration: .15, ease: 'power1.in', overwrite: true });   // las etiquetas se apagan durante el zoom
      } else {
        ocultar.forEach(function (n) { n.style.opacity = 0; }); mostrar.forEach(function (n) { n.style.opacity = 1; });
        etiq.forEach(function (t) { t.style.opacity = vis(t.dataset.k) ? 1 : 0; });
      }
      // encuadre: caja de los elegidos (+ el relieve), con el mismo formato del mapa
      var vb = VB0.slice();
      if (set) {
        var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
        qa('.pm-g [data-k]', svg).forEach(function (p) { if (!vis(p.dataset.k)) return; var b = p.getBBox(); x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.width); y2 = Math.max(y2, b.y + b.height); });
        if (x1 < Infinity) {
          var arCaja = box.clientHeight ? box.clientWidth / box.clientHeight : 1;
          var pad = set.length === 1 ? 18 : 40, w = x2 - x1 + pad * 2, h = y2 - y1 + pad * 2 + 20, ar = set.length === 1 ? Math.max(VB0[2] / VB0[3], Math.min(arCaja, 2.2)) : VB0[2] / VB0[3];
          if (w / h > ar) h = w / ar; else w = h * ar;
          w = Math.max(w, set.length === 1 ? 150 : 260); h = w / ar;
          var cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 + 8;
          vb = [cx - w / 2, cy - h / 2, w, h];
        }
      }
      ZOOM = vb[2] / VB0[2]; VBN = vb.slice();
      var str = vb.map(function (v) { return v.toFixed(1); }).join(' ');
      if (set && set.indexOf(sel) < 0) { var mejor = orden.filter(function (d) { return set.indexOf(d.clave) >= 0; })[0]; if (mejor) sel = ZN.sel = mejor.clave; }
      pintarBotonFiltro();
      var alTerminar = function () {
        svg.style.setProperty('--z', ZOOM);   // tamaño de etiquetas: una sola vez, al final
        volver();
        var ve = etiq.filter(function (t) { return vis(t.dataset.k); });
        etiq.forEach(function (t) { if (!vis(t.dataset.k)) t.style.opacity = 0; });
        if (GS && anim) gsap.fromTo(ve, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .3, stagger: .03, ease: 'power2.out', overwrite: true, clearProps: 'transform' }); else ve.forEach(function (t) { t.style.opacity = 1; });
        if (usuario && ZN._alFiltrar) requestAnimationFrame(function () { ZN._alFiltrar(); });
        if (set && set.length === 1) mostrarDistritos(set[0]); else quitarDistritos();
      };
      if (!(set && set.length === 1)) quitarDistritos(true);
      if (GS && anim) {
        zoomFlip(vb, .75, .05, alTerminar);
      } else { svg.setAttribute('viewBox', str); alTerminar(); }
    }
    var fw = q('#znMFilW');
    var dl = q('#znDList'), LISTA = deps.slice();
    function ordenLista() {   // mismo orden que tenía el ranking por departamento
      var k = ZN.orden;
      LISTA.sort(function (a, b) { return k === 'otif' ? ((a.pOtif || 0) - (b.pOtif || 0)) : k === 'otifD' ? ((b.pOtif || 0) - (a.pOtif || 0)) : k === 'pedidos' ? (b.evaluados - a.evaluados) : ((b.faltan || 0) - (a.faltan || 0) || b.evaluados - a.evaluados); });
    }
    function marcarOrd() { qa('#znOrd button').forEach(function (b) { b.classList.toggle('on', b.dataset.o === ZN.orden); }); }
    var ORD = [['faltan', 'Faltantes'], ['otif', 'Menor %'], ['otifD', 'Mayor %'], ['pedidos', 'Volumen']];
    function itemDep(d) {
      var c = colorDe(d.clave), cm = semColor(d.pOtif);
      return '<button type="button" class="zn-di zn-di--r" data-dk="' + esc(d.clave) + '"><i style="background:' + c + '"></i>' +
        '<span>' + esc(nombreDe(d.clave)) + '<small>' + nf(d.evaluados) + (d.evaluados === 1 ? ' pedido · ' : ' pedidos · ') + (d.faltan ? 'faltan ' + nf(d.faltan) : 'en meta') + '</small></span>' +
        '<b style="color:' + c + '">' + valItem(d) + '</b>' +
        '<s class="zn-di__bar"><u style="width:' + Math.min(100, d.pOtif || 0).toFixed(1) + '%;background:' + cm + '"></u><em style="left:' + meta + '%"></em></s></button>';
    }
    function valItem(d) { return textoG(d); }
    function refrescarLista(anim) {
      if (!dl || !q('.zn-dl-all', dl)) return;
      var cont = q('.zn-dl-b', dl), antes = {};
      qa('.zn-di', cont).forEach(function (bt) { antes[bt.dataset.dk] = bt.getBoundingClientRect().top; });
      ordenLista();
      LISTA.forEach(function (d) {
        var bt = q('.zn-di[data-dk="' + d.clave + '"]', cont); if (!bt) return;
        var c = colorDe(d.clave), bv = q('b', bt);
        q('i', bt).style.background = c; bv.style.color = c; bv.textContent = valItem(d);
        cont.appendChild(bt);
      });
      if (!GS || !anim) return;
      qa('.zn-di', cont).forEach(function (bt, i) {
        var dy = (antes[bt.dataset.dk] || 0) - bt.getBoundingClientRect().top;
        if (Math.abs(dy) > 1) gsap.from(bt, { y: dy, duration: .6, delay: i * .015, ease: 'power3.inOut', clearProps: 'transform' });
      });
      gsap.fromTo(qa('.zn-di b', cont), { opacity: 0 }, { opacity: 1, duration: .35, stagger: .015, ease: 'power1.out', clearProps: 'opacity' });
    }
    ordenLista();
    function pintarBotonFiltro() {   // (ahora: lista fija a la derecha del mapa)
      if (!dl) return;
      var e2 = ZN.deps || [];
      if (!q('.zn-dl-all', dl)) {
        ordenLista();
        dl.innerHTML = '<div class="zn-dl-h"><span>Departamentos · ' + nf(LISTA.length) + '</span><button type="button" class="zn-dl-all">Todos</button></div>' +
          '<div class="zn-dl-ord" id="znOrd">' + ORD.map(function (o) { return '<button type="button" data-o="' + o[0] + '"' + (ZN.orden === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div>' +
          '<div class="zn-dl-b">' + LISTA.map(itemDep).join('') + '</div>';
        qa('#znOrd button', dl).forEach(function (b) { b.addEventListener('click', function () { if (ZN.orden === b.dataset.o) return; ZN.orden = b.dataset.o; marcarOrd(); refrescarLista(true); }); });
        if (GS) gsap.from(qa('.zn-di__bar u', dl).slice(0, 16), { width: 0, duration: .8, stagger: .03, delay: .3, ease: 'power3.out' });
        qa('.zn-di', dl).forEach(function (bt) {
          var k = bt.dataset.dk;
          bt.addEventListener('click', function () {
            var l = ZN.deps || [];
            ZN.dtab = 'dist'; ZN.deps = l.length === 1 && l[0] === k ? [] : [k]; aplicarFiltro(true, true);
            if (GS) gsap.fromTo(bt, { scale: .95 }, { scale: 1, duration: .35, ease: 'back.out(2.6)', clearProps: 'transform' });
          });
          bt.addEventListener('mouseenter', function () { if (!ZN.deps || !ZN.deps.length || ZN.deps.indexOf(k) >= 0) { entrar(k); tip.hidden = true; } });
          bt.addEventListener('mouseleave', salirSinTip);
        });
        q('.zn-dl-all', dl).addEventListener('click', function () { ZN.deps = []; aplicarFiltro(true, true); });
        if (GS) gsap.from(q('.zn-dl-b', dl), { opacity: 0, x: 12, duration: .45, delay: .25, ease: 'power3.out', clearProps: 'transform,opacity' });
      }
      qa('.zn-di', dl).forEach(function (bt) { bt.classList.toggle('on', e2.indexOf(bt.dataset.dk) >= 0); });
      dl.classList.toggle('filtra', e2.length > 0);
      q('.zn-dl-all', dl).classList.toggle('on', !e2.length);
    }
    function salirSinTip() { salir(); }
    function abrirFiltro(e) {
      e.stopPropagation();
      var vieja = q('.dd-pop', fw); if (vieja) { vieja._cerrar(); return; }
      var lista = deps.slice().sort(function (a, b) { return b.evaluados - a.evaluados; });
      var pop = el('<div class="dd-pop dd-pop--m zn-mfil-pop"><div class="dd-hd"><b>Departamentos</b><span class="dd-cnt"></span></div>' +
        '<div class="dd-q">' + SV('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>') + '<input type="text" placeholder="Buscar departamento…"/></div>' +
        '<div class="dd-list"></div><div class="dd-ft"><button type="button" class="dd-clr">Ver todos</button><button type="button" class="dd-ok">Listo</button></div></div>');
      fw.appendChild(pop);
      q('.zn-mfil', fw).classList.add('open');
      var list = q('.dd-list', pop), inp = q('input', pop), cnt = q('.dd-cnt', pop);
      function elegidos() { return (ZN.deps || []).slice(); }
      function contar() { var n = elegidos().length; cnt.textContent = n ? n + (n === 1 ? ' elegido' : ' elegidos') : 'Todos'; cnt.classList.toggle('on', n > 0); }
      function pintar(t) {
        t = (t || '').toLowerCase().trim(); var e2 = elegidos();
        list.innerHTML = lista.filter(function (d) { return !t || nombreDe(d.clave).toLowerCase().indexOf(t) >= 0; }).map(function (d) {
          var on = e2.indexOf(d.clave) >= 0;
          return '<button type="button" class="dd-o' + (on ? ' on' : '') + '" data-v="' + esc(d.clave) + '"><i class="dd-ck">' + SV('<path d="M20 6L9 17l-5-5"/>') + '</i><i class="zn-mfil-dot" style="background:' + mapColor(d.pOtif, meta) + '"></i><span>' + esc(nombreDe(d.clave)) + '</span><em>' + nf(d.evaluados) + '</em></button>';
        }).join('');
        qa('.dd-o', list).forEach(function (b2) {
          b2.addEventListener('click', function () {
            var l = elegidos(), i = l.indexOf(b2.dataset.v);
            if (i >= 0) l.splice(i, 1); else l.push(b2.dataset.v);
            ZN.deps = l; b2.classList.toggle('on', i < 0);
            if (GS) gsap.fromTo(q('.dd-ck', b2), { scale: .5 }, { scale: 1, duration: .3, ease: 'back.out(3)', clearProps: 'transform' });
            contar(); aplicarFiltro(true);
          });
        });
      }
      function cerrar() {
        document.removeEventListener('click', fuera);
        q('.zn-mfil', fw).classList.remove('open'); pop._cerrar = null;
        if (GS) gsap.to(pop, { opacity: 0, y: -6, scale: .98, duration: .14, ease: 'power1.in', onComplete: function () { pop.remove(); } }); else pop.remove();
      }
      function fuera(ev) { if (!pop.contains(ev.target)) cerrar(); }
      pop._cerrar = cerrar;
      pop.addEventListener('click', function (ev) { ev.stopPropagation(); });
      q('.dd-clr', pop).addEventListener('click', function () { ZN.deps = []; pintar(inp.value); contar(); aplicarFiltro(true); });
      q('.dd-ok', pop).addEventListener('click', cerrar);
      inp.addEventListener('input', function () { pintar(inp.value); });
      pintar(''); contar(); setTimeout(function () { inp.focus(); }, 30);
      if (GS) { gsap.fromTo(pop, { opacity: 0, y: -8, scale: .97, transformOrigin: '100% 0%' }, { opacity: 1, y: 0, scale: 1, duration: .26, ease: 'back.out(1.6)', clearProps: 'transform' }); gsap.from(qa('.dd-o', list).slice(0, 12), { opacity: 0, x: -6, duration: .2, stagger: .015, ease: 'power2.out', clearProps: 'transform,opacity' }); }
      setTimeout(function () { document.addEventListener('click', fuera); }, 0);
    }
    pintarBotonFiltro();

    // Entrada: los departamentos se pintan del peor al mejor
    var pathsPorK = {}; qa('.pm-d', svg).forEach(function (p) { (pathsPorK[p.dataset.k] = pathsPorK[p.dataset.k] || []).push(p); });
    var orden2 = deps.slice().sort(function (a, b) { return a.pOtif - b.pOtif; }).map(function (d) { return d.clave; });
    qa('.pm-d:not(.has)', svg).forEach(function (p) { p.setAttribute('fill', '#e2e8f0'); });
    if (GS && entrada !== false) {
      // colores finales de una vez; la caja del mapa entra como una sola capa (la mueve la placa de video)
      qa('.pm-d', svg).forEach(function (p) { p.setAttribute('fill', colorDe(p.dataset.k)); });
      gsap.fromTo(box, { opacity: 0, scale: .97, clipPath: 'circle(18% at 62% 62%)' }, { opacity: 1, scale: 1, clipPath: 'circle(85% at 62% 62%)', duration: .85, ease: 'power3.out', force3D: true, clearProps: 'transform,opacity,clipPath,willChange', onStart: function () { box.style.willChange = 'transform,opacity'; } });
      gsap.from(qa('.pm-t', svg), { opacity: 0, duration: .35, stagger: .025, delay: .45, ease: 'power1.out', clearProps: 'opacity' });
    } else {
      qa('.pm-d', svg).forEach(function (p) { p.setAttribute('fill', colorDe(p.dataset.k)); });
    }
    setTimeout(function () { if (ZN.deps && ZN.deps.length) aplicarFiltro(true); else volver(); pintarRed(true); }, GS && entrada !== false ? 650 : 0);
    /* ═══ Nivel 2/3: distritos del departamento y detalle de un distrito ═══ */
    var DR = { k: null, g: null, grupos: {}, evs: {}, maxN: 1, maxF: 1, pend: null };
    var NS = 'http://www.w3.org/2000/svg';
    var crumb = el('<div class="pm-crumb" hidden></div>'); box.appendChild(crumb);
    var dtiles = el('<div class="pm-dtiles" hidden></div>'); box.appendChild(dtiles);
    function tilesMapa(n) {
      var x = n && DR.grupos[n];
      if (!x) { if (!dtiles.hidden) { if (GS) gsap.to(dtiles, { opacity: 0, y: -6, duration: .18, ease: 'power1.in', onComplete: function () { dtiles.hidden = true; } }); else dtiles.hidden = true; } return; }
      dtiles.innerHTML =
        '<div class="zd-tile"><i>' + SV('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>') + '</i><div><b>' + nf(x.evaluados) + '</b><small>Pedidos</small></div></div>' +
        '<div class="zd-tile' + (x.faltan ? ' warn' : ' ok') + '"><i>' + SV('<circle cx="12" cy="12" r="9"/><path d="M12 7v5M12 16h.01"/>') + '</i><div><b>' + (x.faltan ? nf(x.faltan) : '✓') + '</b><small>' + (x.faltan ? 'Faltan para el ' + pf(meta, 0) : 'En meta') + '</small></div></div>' +
        '<div class="zd-tile"><i>' + SV('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/>') + '</i><div><b>' + tiempo(x.cicloMed, true) + '</b><small>Tiempo habitual</small></div></div>';
      var era = dtiles.hidden; dtiles.hidden = false;
      if (GS) { if (era) gsap.fromTo(dtiles, { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: .32, ease: 'power3.out', clearProps: 'transform' }); else gsap.set(dtiles, { opacity: 1 }); gsap.from(qa('.zd-tile', dtiles), { opacity: 0, y: -4, duration: .26, stagger: .05, ease: 'power2.out', clearProps: 'transform,opacity' }); }
    }
    function pintarCrumb() {
      crumb.hidden = true; return;   // pedido: sin migas sobre el mapa
      if (!DR.k) { crumb.hidden = true; return; }
      crumb.innerHTML = '<button type="button" data-c="pais">' + SV('<path d="M15 18l-6-6 6-6"/>') + 'Paraguay</button><i>›</i>' +
        (ZN.dist ? '<button type="button" data-c="dep">' + esc(nombreDe(DR.k)) + '</button><i>›</i><b>' + esc(tCase(ZN.dist)) + '</b>' : '<b>' + esc(nombreDe(DR.k)) + '</b>');
      if (crumb.hidden) { crumb.hidden = false; if (GS) gsap.fromTo(crumb, { opacity: 0, y: -6 }, { opacity: 1, y: 0, duration: .3, ease: 'power2.out' }); }
      qa('button', crumb).forEach(function (b) { b.addEventListener('click', function () { if (b.dataset.c === 'pais') { ZN.deps = []; aplicarFiltro(true, true); } else salirDistrito(); }); });
    }
    function geoDe(o) { if (o._geo === undefined) o._geo = window.OtifGeo ? OtifGeo.distritoDe(o.p.region_nombre || '', o.p.departamento) : null; return o._geo; }
    function mostrarDistritos(k) {
      if (!window.OtifGeo) return;
      if (DR.k === k && DR.g && !ZN._pendDist) return;
      OtifGeo.cargar().then(function (D) {
        if ((ZN.deps || []).length !== 1 || ZN.deps[0] !== k) return;      // el usuario ya cambió
        var lista = (D || {})[k] || [], evsAll = (ZN._evs || []);
        var porN = {}, pendLoc = {}, pendN = 0;
        evsAll.forEach(function (o) {
          var m = geoDe(o);
          if (m && m.dep === k) (porN[m.n] = porN[m.n] || []).push(o);
          else if (!m && o.p.departamento === k) { pendN++; var ln = o.p.region_nombre || o.p.region_cod || '—'; pendLoc[ln] = (pendLoc[ln] || 0) + 1; }
        });
        DR.grupos = {}; DR.evs = porN;
        Object.keys(porN).forEach(function (n) { var g = CALC.resumen(porN[n]); g.clave = n; g.faltan = faltanParaMeta(g, meta); if (g.evaluados) DR.grupos[n] = g; });
        var gl = Object.keys(DR.grupos).map(function (n) { return DR.grupos[n]; });
        DR.maxN = Math.max.apply(null, gl.map(function (g) { return g.evaluados; }).concat([1]));
        DR.maxF = Math.max.apply(null, gl.map(function (g) { return g.faltan || 0; }).concat([1]));
        DR.pend = { n: pendN, loc: Object.keys(pendLoc).sort(function (a, b) { return pendLoc[b] - pendLoc[a]; }).map(function (l) { return [l, pendLoc[l]]; }) };
        quitarCapa();
        DR.k = k;
        var g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'pm-dist');
        g.innerHTML = lista.map(function (d) { var x = DR.grupos[d.n]; return '<path class="pm-ds' + (x ? ' has' : '') + '" data-n="' + esc(d.n) + '" d="' + d.d + '" fill="' + (x ? colorG(x, DR.maxN, DR.maxF) : '#EEF2F7') + '"/>'; }).join('') +
          '<g class="pm-dl">' + lista.filter(function (d) { return DR.grupos[d.n]; }).map(function (d) {
            var top = Object.keys(DR.grupos).sort(function (a, b) { return DR.grupos[b].evaluados - DR.grupos[a].evaluados; }).slice(0, 7).indexOf(d.n) >= 0;
            return '<text class="pm-dt' + (top ? ' top' : '') + '" data-n="' + esc(d.n) + '" x="' + d.cx + '" y="' + d.cy + '"><tspan class="pm-dt__v" x="' + d.cx + '" dy="0">' + textoG(DR.grupos[d.n]) + '</tspan><tspan class="pm-dt__n" x="' + d.cx + '" dy="1.25em">' + esc(tCase(d.n)) + '</tspan></text>';
          }).join('') + '</g>';
        var mxD = Math.max.apply(null, Object.keys(DR.grupos).map(function (n) { return DR.grupos[n].evaluados; }).concat([1]));
        g.insertAdjacentHTML('beforeend', '<g class="pm-mk">' + lista.filter(function (d) { return DR.grupos[d.n]; }).map(function (d) {
          var x = DR.grupos[d.n], r = 3 + 4 * Math.sqrt(x.evaluados / mxD);
          return '<g class="pm-m" data-n="' + esc(d.n) + '" transform="translate(' + d.cx + ' ' + d.cy + ')"><circle class="pm-m__p" style="--mr:' + (r + 3).toFixed(1) + '" stroke="' + mapColor(x.pOtif, meta) + '"/><circle class="pm-m__c" style="--mr:' + r.toFixed(1) + '" fill="' + mapColor(x.pOtif, meta) + '"/></g>';
        }).join('') + '</g>');
        g.appendChild(q('.pm-dl', g));                // las etiquetas van encima de los puntos
        q('.pm-o', svg).innerHTML = '';                 // sin realce del departamento encima de sus distritos
        var ref = q('.pm-l', svg); svg.insertBefore(g, ref);
        DR.g = g; svg.classList.add('drill');
        qa('.pm-m', g).forEach(function (m) {
          var n = m.dataset.n;
          m.addEventListener('mouseenter', function () { entrarDist(n); }); m.addEventListener('mouseleave', salirDist);
          m.addEventListener('click', function (e) { e.stopPropagation(); seleccionarDistrito(n); });
        });
        if (GS) gsap.from(qa('.pm-m__c', g), { scale: 0, transformOrigin: 'center', transformBox: 'fill-box', duration: .45, stagger: .02, delay: .35, ease: 'back.out(2.6)', clearProps: 'transform' });
        qa('.pm-ds', g).forEach(function (p) {
          var n = p.dataset.n;
          p.addEventListener('mouseenter', function () { if (DR.grupos[n]) entrarDist(n); });
          p.addEventListener('mouseleave', salirDist);
          if (DR.grupos[n]) p.addEventListener('click', function () { seleccionarDistrito(n); });
        });
        // una sola capa que aparece (más liviano que animar cada distrito)
        // sin fundido de la capa: cambiar la opacidad dentro del SVG obliga a repintar todo el mapa en cada cuadro
        if (GS) { var dlab = q('.pm-dl', g); gsap.fromTo(dlab, { opacity: 0 }, { opacity: 1, duration: .25, ease: 'power1.out', clearProps: 'opacity' }); }
        pintarCrumb();
        requestAnimationFrame(function () { despejarDist(); panelDistritos(true); requestAnimationFrame(function () { if (ZN._alDrill) ZN._alDrill(k, null); }); });
        if (ZN._pendDist) { var pd = ZN._pendDist; ZN._pendDist = null; setTimeout(function () { seleccionarDistrito(pd); }, GS ? 350 : 0); }
      }).catch(function (e) { console.warn('[OTIF] distritos', e); });
    }
    function despejarDist() {
      if (!DR.g) return;
      var ts = qa('.pm-dt', DR.g); if (!ts.length) return;
      ts.forEach(function (t) { t.classList.remove('off'); });
            var pri = function (t) { var n = t.dataset.n; return (n === ZN.dist ? 1e9 : 0) + ((DR.grupos[n] || {}).evaluados || 0); };
      var puestas = [], pad = 3;
      var choca = function (a, b) { return a.left < b.right + pad && a.right + pad > b.left && a.top < b.bottom + pad && a.bottom + pad > b.top; };
      ts.slice().sort(function (a, b) { return pri(b) - pri(a); }).forEach(function (t) {
        var r = t.getBoundingClientRect(); if (!r.width) return;
        var mal = puestas.some(function (p) { return choca(p, r); });
        if (mal && t.dataset.n !== ZN.dist) { t.classList.add('off'); return; }
        puestas.push(r);
      });
      // cada distrito muestra su etiqueta o su punto, nunca los dos
      var off = {}; ts.forEach(function (t) { if (t.classList.contains('off')) off[t.dataset.n] = 1; });
      qa('.pm-m', DR.g).forEach(function (m) { m.classList.toggle('lab', !off[m.dataset.n]); });
    }
    function quitarCapa() { if (DR.g) { DR.g.remove(); DR.g = null; } svg.classList.remove('drill', 'dfoco'); }
    function quitarDistritos(soloCapa) {
      if (!DR.k) return;
      var g = DR.g; DR.g = null; DR.k = null; ZN.dist = null; tilesMapa(null);
      var mc1 = q('#znMap'); if (mc1) mc1.classList.remove('dist-on');
      svg.classList.remove('drill', 'dfoco');
      if (g) { if (GS) gsap.to(g, { opacity: 0, duration: .25, ease: 'power1.in', onComplete: function () { g.remove(); } }); else g.remove(); }
      pintarCrumb();
      if (dl) { dl.innerHTML = ''; pintarBotonFiltro(); }
      if (ZN._alDrill) ZN._alDrill(null, null);
    }
    function repintarDistritos(anim) {
      if (!DR.g) return;
      qa('.pm-ds.has', DR.g).forEach(function (p) { var c = colorG(DR.grupos[p.dataset.n], DR.maxN, DR.maxF); if (GS && anim) gsap.to(p, { attr: { fill: c }, duration: .5, ease: 'power2.inOut' }); else p.setAttribute('fill', c); });
      qa('.pm-dt__v', DR.g).forEach(function (t) { t.textContent = textoG(DR.grupos[t.parentNode.dataset.n]); });
      if (ZN.dist) { panelDetalle(ZN.dist, false); tilesMapa(ZN.dist); } else panelDistritos(false);
      requestAnimationFrame(despejarDist);
    }
    function fichaHtml(nombre, sub, x) {
      var col = mapColor(x.pOtif, meta), stT = estadoMeta(x.pOtif, meta);
      return '<div class="pt-h"><i style="background:' + col + '"></i><div><b>' + esc(nombre) + '</b><small>' + esc(sub) + '</small></div></div>' +
        '<div class="pt-k"><b style="color:' + col + '">' + pf(x.pOtif) + '</b><small>en tiempo y forma</small></div>' +
        '<div class="pt-s"><span><b>' + nf(x.evaluados) + '</b><small>pedidos</small></span><span><b>' + (x.faltan ? nf(x.faltan) : '✓') + '</b><small>' + (x.faltan ? 'faltan para el ' + pf(meta, 0) : 'en meta') + '</small></span><span><b>' + tiempo(x.cicloMed, true) + '</b><small>tiempo habitual</small></span></div>' +
        '<em class="st-meta ' + stT.c + '"><i></i>' + stT.t + '</em>';
    }
    var actualD = null;
    function entrarDist(n) {
      clearTimeout(tSalir);
      if (actualD === n) return; actualD = n;
      if (DR.g) { DR.g.classList.add('hov'); qa('.pm-ds', DR.g).forEach(function (p) { p.classList.toggle('on', p.dataset.n === n); }); qa('.pm-dt', DR.g).forEach(function (t) { t.classList.toggle('on', t.dataset.n === n); }); }
      qa('.zn-dd', dl).forEach(function (b) { b.classList.toggle('hl', b.dataset.n === n); });
      tip.hidden = true;
    }
    function salirDist() {
      clearTimeout(tSalir);
      tSalir = setTimeout(function () {
        actualD = null;
        if (DR.g) { DR.g.classList.remove('hov'); qa('.pm-ds', DR.g).forEach(function (p) { p.classList.toggle('on', p.dataset.n === ZN.dist); }); qa('.pm-dt', DR.g).forEach(function (t) { t.classList.toggle('on', t.dataset.n === ZN.dist); }); }
        qa('.zn-dd', dl).forEach(function (b) { b.classList.remove('hl'); });
        if (GS) gsap.to(tip, { opacity: 0, duration: .15, onComplete: function () { tip.hidden = true; } }); else tip.hidden = true;
      }, 120);
    }
    // Mueve la cámara del mapa de su viewBox actual a "vb" sin redibujar el SVG en cada cuadro
    var _flip = null;
    function zoomFlip(vb, dur, delay, alFin) {
      var mapa = svg.closest('.zn-map__box');
      if (_flip) { _flip.progress(1); _flip = null; }
      if (typeof ZL !== 'undefined' && ZL && ZL.loop) { cancelAnimationFrame(ZL.loop); ZL.loop = 0; ZL.obj = null; clearTimeout(ZL.t); }
      var cur = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);
      var rw = svg.clientWidth || svg.getBoundingClientRect().width, rh = svg.clientHeight || svg.getBoundingClientRect().height;
      var fijar = function () { svg.setAttribute('viewBox', vb.map(function (v) { return v.toFixed(1); }).join(' ')); };
      if (!GS || cur.length !== 4 || !rw || !rh) { fijar(); if (alFin) alFin(); return; }
      var k0 = Math.min(rw / cur[2], rh / cur[3]), k1 = Math.min(rw / vb[2], rh / vb[3]), sc = k1 / k0;
      var dx = (vb[0] + vb[2] / 2 - (cur[0] + cur[2] / 2)) * k0, dy = (vb[1] + vb[3] / 2 - (cur[1] + cur[3] / 2)) * k0;
      if (Math.abs(sc - 1) < .002 && Math.abs(dx) < .5 && Math.abs(dy) < .5) { fijar(); if (alFin) alFin(); return; }
      mapa.classList.add('zooming');
      svg.style.willChange = 'transform'; svg.style.transformOrigin = '50% 50%';
      _flip = gsap.fromTo(svg, { x: 0, y: 0, scale: 1 }, { x: -dx * sc, y: -dy * sc, scale: sc, duration: dur, delay: delay || 0, ease: 'power3.inOut', force3D: true,
        onComplete: function () {
          _flip = null;
          fijar(); gsap.set(svg, { clearProps: 'transform' }); svg.style.willChange = '';
          mapa.classList.remove('zooming');
          if (alFin) alFin();
        } });
    }
    function zoomA(vb, alFin) {
      var str = vb.map(function (v) { return v.toFixed(1); }).join(' '), mapa = svg.closest('.zn-map__box');
      ZOOM = vb[2] / VB0[2]; VBN = vb.slice();
      var fin = function () { svg.style.setProperty('--z', ZOOM); requestAnimationFrame(despejarDist); if (alFin) alFin(); };
      zoomFlip(vb, .75, 0, fin);
    }
    /* ── Navegación del mapa: zoom suave hacia el cursor (rueda o pellizco), arrastre con límites,
       doble clic para acercar y botones. Al soltar, el zoom decide el nivel (país / departamento / distrito). ── */
    var ZL = { t: null, drag: null, sinClick: false, raf: 0, pend: null, obj: null, loop: 0, cx: null, cy: null };
    function vbAct() { var v = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number); return v.length === 4 && v.every(isFinite) ? v : VB0.slice(); }
    function escribirVB(v) { svg.setAttribute('viewBox', v.map(function (x) { return x.toFixed(2); }).join(' ')); svg.style.setProperty('--z', v[2] / VB0[2]); }
    function ponerVB(v) { ZL.pend = v; if (ZL.raf) return; ZL.raf = requestAnimationFrame(function () { ZL.raf = 0; if (ZL.pend) escribirVB(ZL.pend); }); }
    function escala(cur) { var r = svg.getBoundingClientRect(); var k = Math.min(r.width / cur[2], r.height / cur[3]) || 1; return { k: k, x: r.left + (r.width - cur[2] * k) / 2, y: r.top + (r.height - cur[3] * k) / 2 }; }
    function acotar(v) {             // tamaño entre 28 u. y 1,25 país; el centro no sale del mapa
      var w = Math.max(28, Math.min(VB0[2] * 1.25, v[2])), h = v[3] * (w / v[2]);
      var cx = v[0] + v[2] / 2, cy = v[1] + v[3] / 2;
      cx = Math.max(VB0[0], Math.min(VB0[0] + VB0[2], cx)); cy = Math.max(VB0[1], Math.min(VB0[1] + VB0[3], cy));
      return [cx - w / 2, cy - h / 2, w, h];
    }
    function pararZoom() { if (ZL.loop) cancelAnimationFrame(ZL.loop); ZL.loop = 0; ZL.obj = null; clearTimeout(ZL.t); }
    function irSuave(nv) {           // la cámara se desliza hacia el objetivo (sin saltos entre pasos de la rueda)
      if (_flip) _flip.progress(1);
      ZL.obj = acotar(nv); clearTimeout(ZL.t);
      if (!GS) { escribirVB(ZL.obj); ZL.obj = null; ZL.t = setTimeout(alSoltar, 160); return; }
      if (ZL.loop) return;
      var paso = function () {
        var c = vbAct(), o = ZL.obj; if (!o) { ZL.loop = 0; return; }
        var listo = true, n = c.map(function (v, i) { var d = o[i] - v; if (Math.abs(d) > o[2] * .002) listo = false; return v + d * .24; });
        escribirVB(listo ? o : n);
        if (listo) { ZL.loop = 0; ZL.obj = null; ZL.t = setTimeout(alSoltar, 160); return; }
        ZL.loop = requestAnimationFrame(paso);
      };
      ZL.loop = requestAnimationFrame(paso);
    }
    function zoomEn(f, cx, cy) {
      var base = ZL.obj || vbAct(), e = escala(base);
      var ux = cx == null ? base[0] + base[2] / 2 : base[0] + (cx - e.x) / e.k, uy = cy == null ? base[1] + base[3] / 2 : base[1] + (cy - e.y) / e.k;
      var w = Math.max(28, Math.min(VB0[2] * 1.25, base[2] * f)), fr = w / base[2];
      irSuave([ux - (ux - base[0]) * fr, uy - (uy - base[1]) * fr, w, base[3] * fr]);
    }
    // ciudad (distrito con datos) bajo el cursor; si no hay, la más cercana al cursor o al centro
    function distritoBajo(cur, cercana) {
      if (!DR.g) return null;
      var n0 = ZL.cx != null ? document.elementsFromPoint(ZL.cx, ZL.cy).map(function (x) { return x.closest && (x.closest('.pm-ds.has') || x.closest('.pm-m')); }).filter(Boolean)[0] : null;
      if (n0 && DR.grupos[n0.dataset.n]) return n0.dataset.n;
      if (!cercana) return null;
      var sr = svg.getBoundingClientRect(), px = ZL.cx != null ? ZL.cx : sr.left + sr.width / 2, py = ZL.cy != null ? ZL.cy : sr.top + sr.height / 2, mejor = null, dm = Infinity;
      qa('.pm-m', DR.g).forEach(function (m) { var b = q('.pm-m__c', m).getBoundingClientRect(), d = Math.hypot(b.left + b.width / 2 - px, b.top + b.height / 2 - py); if (d < dm && DR.grupos[m.dataset.n]) { dm = d; mejor = m.dataset.n; } });
      return mejor;
    }
    function alSoltar() {          // fin del gesto: despeje de etiquetas y cambio de nivel
      ZL.pend = null;
      var cur = vbAct(); ZOOM = cur[2] / VB0[2]; svg.style.setProperty('--z', ZOOM);
      requestAnimationFrame(despejarDist);
      var r = cur[2] / VBN[2];
      var acerca = ZL.dir < 0; ZL.dir = 0;
      if (ZN.dist) {
        if (r > 1.8) { salirDistrito(); return; }
        if (acerca) { var otro = distritoBajo(cur, false); if (otro && otro !== ZN.dist) seleccionarDistrito(otro); }   // acercando sobre una ciudad vecina: pasa a esa
        return;
      }
      if (DR.k) {
        if (r > 1.8) { ZN.dtab = 'dist'; ZN.deps = []; aplicarFiltro(true, true); return; }
        if (r < .5 && acerca) { var dn = distritoBajo(cur, true); if (dn) seleccionarDistrito(dn); }   // acercando dentro del departamento: entra a la ciudad
        return;
      }
      var set = ZN.deps && ZN.deps.length ? ZN.deps : null;
      if (set && set.length > 1) { if (r > 1.8) { ZN.deps = []; aplicarFiltro(true, true); } return; }
      if (r < .42) {               // acercándose a una zona: entra al departamento bajo el cursor (o al del centro)
        var mejor = null, dm = Infinity, bajo = ZL.cx != null ? document.elementsFromPoint(ZL.cx, ZL.cy).filter(function (n) { return n.classList && n.classList.contains('pm-d') && by[n.dataset.k]; })[0] : null;
        if (bajo) mejor = bajo.dataset.k;
        var e2 = escala(cur), cx = ZL.cx != null ? cur[0] + (ZL.cx - e2.x) / e2.k : cur[0] + cur[2] / 2, cy = ZL.cy != null ? cur[1] + (ZL.cy - e2.y) / e2.k : cur[1] + cur[3] / 2;
        if (!mejor) M.deptos.forEach(function (d) { if (!by[d.k]) return; var dd = Math.hypot(d.cx - cx, d.cy - cy); if (dd < dm) { dm = dd; mejor = d.k; } });
        ZL.cx = ZL.cy = null;
        if (mejor) { ZN.dtab = 'dist'; ZN.deps = [mejor]; aplicarFiltro(true, true); }
      }
    }
    box.addEventListener('wheel', function (e) {
      e.preventDefault(); tip.hidden = true; ZL.cx = e.clientX; ZL.cy = e.clientY;
      var dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      dy = Math.max(-120, Math.min(120, dy));
      ZL.dir = dy < 0 ? -1 : 1;
      zoomEn(Math.exp(dy * (e.ctrlKey ? .012 : .0026)), e.clientX, e.clientY);   // ctrl = pellizco del touchpad
    }, { passive: false });
    box.addEventListener('dblclick', function (e) {
      if (e.target.closest('.pm-zc')) return;
      e.preventDefault(); ZL.cx = e.clientX; ZL.cy = e.clientY; ZL.dir = -1; zoomEn(1 / 1.8, e.clientX, e.clientY);
    });
    box.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || e.target.closest('.pm-zc')) return;
      if (_flip) _flip.progress(1);
      ZL.drag = { x: e.clientX, y: e.clientY, vb: null, id: e.pointerId, mov: false };
    });
    box.addEventListener('pointermove', function (e) {
      var d = ZL.drag; if (!d) return;
      var dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.mov) { if (Math.hypot(dx, dy) < 5) return; d.mov = true; pararZoom(); d.vb = vbAct(); box.classList.add('drag'); tip.hidden = true; try { box.setPointerCapture(d.id); } catch (er) {} }
      var k = escala(d.vb).k;
      ponerVB(acotar([d.vb[0] - dx / k, d.vb[1] - dy / k, d.vb[2], d.vb[3]]));
    });
    var soltar = function () { var d = ZL.drag; ZL.drag = null; if (!d || !d.mov) return; box.classList.remove('drag'); ZL.sinClick = true; setTimeout(function () { ZL.sinClick = false; }, 0); requestAnimationFrame(despejarDist); };
    box.addEventListener('pointerup', soltar); box.addEventListener('pointercancel', soltar);
    box.addEventListener('click', function (e) { if (ZL.sinClick) { e.stopPropagation(); e.preventDefault(); } }, true);   // arrastrar no es tocar
    var zc = el('<div class="pm-zc" role="group" aria-label="Zoom del mapa">' +
      '<button type="button" data-z="in" title="Acercar">' + SV('<path d="M12 5v14M5 12h14"/>') + '</button>' +
      '<button type="button" data-z="out" title="Alejar">' + SV('<path d="M5 12h14"/>') + '</button>' +
      '<button type="button" data-z="fit" title="Encuadrar">' + SV('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>') + '</button></div>');
    box.appendChild(zc);
    zc.addEventListener('dblclick', function (e) { e.stopPropagation(); });
    qa('button', zc).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation(); var z = b.dataset.z; ZL.cx = ZL.cy = null; ZL.dir = z === 'in' ? -1 : 1;
        if (z === 'fit') irSuave(VBN.slice()); else zoomEn(z === 'in' ? 1 / 1.6 : 1.6, null, null);
      });
    });
    function seleccionarDistrito(n) {
      if (!DR.g || !DR.grupos[n]) return;
      ZN.dist = n;
      var p = q('.pm-ds[data-n="' + CSS.escape(n) + '"]', DR.g), b = p.getBBox(), ar = Math.max(VB0[2] / VB0[3], Math.min(box.clientHeight ? box.clientWidth / box.clientHeight : 1, 2.2));
      var w = Math.max(b.width, b.height * ar) * 1.9, h; w = Math.max(w, 110); h = w / ar;
      zoomA([b.x + b.width / 2 - w / 2, b.y + b.height / 2 - h / 2, w, h]);
      svg.classList.add('dfoco');
      qa('.pm-ds', DR.g).forEach(function (x) { x.classList.toggle('sel', x.dataset.n === n); x.classList.toggle('on', x.dataset.n === n); });
      qa('.pm-m', DR.g).forEach(function (m) { m.classList.toggle('sel', m.dataset.n === n); });
      if (NET.sel) NET.sel.kill();
      qa('.pm-dt', DR.g).forEach(function (t) { t.classList.toggle('on', t.dataset.n === n); });
      if (GS) gsap.fromTo(p, { opacity: .6 }, { opacity: 1, duration: .5, ease: 'power2.out', clearProps: 'opacity' });
      panelDetalle(n, true);
      tilesMapa(n);
      pintarCrumb();
      if (ZN._alDrill) ZN._alDrill(DR.k, { nombre: n, g: DR.grupos[n], evs: DR.evs[n] });
    }
    function salirDistrito() {
      ZN.dist = null; svg.classList.remove('dfoco');
      if (DR.g) { qa('.pm-ds', DR.g).forEach(function (x) { x.classList.remove('sel', 'on'); }); qa('.pm-dt', DR.g).forEach(function (t) { t.classList.remove('on'); }); }
      tilesMapa(null);
      aplicarFiltro(true);       // vuelve al encuadre del departamento
      setTimeout(despejarDist, GS ? 900 : 0);
      panelDistritos(true); pintarCrumb();
      if (ZN._alDrill) ZN._alDrill(DR.k, null);
    }
    function vendHtml(lista) {
      var vend = CALC.agrupar(lista, function (p) { return p.vendedor_nombre || p.vendedor_cod || '—'; }).filter(function (v) { return v.evaluados; }).sort(function (a, b) { return b.evaluados - a.evaluados; });
      return { n: vend.length, html: vend.map(function (v, i) {
        var c2 = semColor(v.pOtif);
        return '<div class="zd-v"><i class="zd-v__n' + (i < 3 ? ' top' : '') + '">' + (i + 1) + '</i><div class="zd-v__r"><span title="' + esc(tCase(v.clave)) + '">' + esc(tCase(v.clave)) + '</span><em>' + nf(v.evaluados) + (v.evaluados === 1 ? ' pedido' : ' pedidos') + '</em><b style="color:' + c2 + '">' + pf(v.pOtif, 0) + '</b>' +
          '<button type="button" class="zd-go" data-v="' + esc(v.clave) + '" title="Ver los pedidos de ' + esc(tCase(v.clave)) + '">Ver detalles' + SV('<path d="M9 6l6 6-6 6"/>') + '</button></div>' +
          '<div class="zd-v__b"><span data-w="' + Math.min(100, v.pOtif || 0).toFixed(1) + '" style="background:' + c2 + '"></span></div></div>';
      }).join('') };
    }
    function ciudadesDe(lista) { var c = {}; lista.forEach(function (o) { if (o.p.region_nombre) c[o.p.region_nombre] = 1; }); return Object.keys(c).join(MSEP); }
    function irPedidos(f) { irDetalleFiltro({ zona: (ZN._zonaDe || {})[DR.k] || '', depto: DR.k, ciu: f.ciu || '', vend: f.vend || '' }); }
    function wireVend(root, ciu) {
      qa('.zd-go', root).forEach(function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); irPedidos({ ciu: ciu, vend: b.dataset.v }); }); });
    }
    function panelDistritos(anim) {
      var mc0 = q('#znMap'); if (mc0) mc0.classList.remove('dist-on');
      if (!dl || !DR.k) return;
      var fa = ZN.lente === 'falt', vol = ZN.lente === 'vol', tab = ZN.dtab === 'vend' ? 'vend' : 'dist';
      var gl = Object.keys(DR.grupos).map(function (n) { return DR.grupos[n]; }).sort(function (a, b) { return vol ? b.evaluados - a.evaluados : fa ? (b.faltan || 0) - (a.faltan || 0) : (b.pOtif - a.pOtif); });
      var x = by[DR.k] || {}, col = mapColor(x.pOtif, meta), st = estadoMeta(x.pOtif, meta);
      var evDep = (ZN._evs || []).filter(function (o) { return o.p.departamento === DR.k; }), V = vendHtml(evDep);
      var BK = SV('<path d="M15 18l-6-6 6-6"/>');
      dl.innerHTML = '<div class="zn-dl-h"><span>Departamento · ' + esc(x.zona || '') + '</span><button type="button" class="zn-dl-back">' + BK + 'País</button></div>' +
        '<div class="zn-det">' +
          '<div class="zd-hero zd-hero--dep" style="--c:' + col + '">' +
            '<div class="zd-hero__top"><b class="zd-name">' + esc(nombreDe(DR.k)) + '</b><span class="zd-st ' + st.c + '"><i></i>' + st.t + '</span></div>' +
            '<div class="zd-pct"><span>' + pf(x.pOtif) + '</span><small>en tiempo y forma</small></div>' +
            '<div class="zd-meter"><span data-w="' + Math.min(100, x.pOtif || 0).toFixed(1) + '"></span><em style="left:' + meta + '%"><i>' + pf(meta, 0) + '</i></em></div>' +
            '<div class="zd-mini"><span><b>' + nf(x.evaluados) + '</b> pedidos</span><span>' + (x.faltan ? '<b>' + nf(x.faltan) + '</b> faltan para el ' + pf(meta, 0) : '<b>✓</b> en meta') + '</span></div>' +
          '</div>' +
          '<div class="zd-tabs" id="zdTabs"><button type="button" data-t="dist"' + (tab === 'dist' ? ' class="on"' : '') + '>Distritos<em>' + nf(gl.length) + '</em></button><button type="button" data-t="vend"' + (tab === 'vend' ? ' class="on"' : '') + '>Vendedores<em>' + nf(V.n) + '</em></button></div>' +
          (tab === 'vend' ? '<div class="zd-vend">' + V.html + '</div>' :
          '<div class="zn-dl-b">' + gl.map(function (g) { var c = colorG(g, DR.maxN, DR.maxF); return '<button type="button" class="zn-di zn-dd" data-n="' + esc(g.clave) + '"><i style="background:' + c + '"></i><span>' + esc(tCase(g.clave)) + '<small>' + nf(g.evaluados) + (g.evaluados === 1 ? ' pedido · ' : ' pedidos · ') + (g.faltan ? 'faltan ' + nf(g.faltan) : 'en meta') + '</small></span><b style="color:' + (vol ? '#0B4F8A' : fa ? '#B91C1C' : c) + '">' + textoG(g) + '</b></button>'; }).join('') +
            (DR.pend && DR.pend.n ? '<div class="zn-pend" title="' + esc(DR.pend.loc.slice(0, 12).map(function (l) { return tCase(l[0]) + ' (' + l[1] + ')'; }).join(', ')) + '"><b>' + nf(DR.pend.n) + '</b> pedidos en ' + nf(DR.pend.loc.length) + ' localidad' + (DR.pend.loc.length === 1 ? '' : 'es') + ' sin ubicar en el mapa</div>' : '') + '</div>') +
          '<button type="button" class="zn-det__go">Todos los pedidos de ' + esc(nombreDe(DR.k)) + SV('<path d="M9 6l6 6-6 6"/>') + '</button>' +
        '</div>';
      dl.classList.remove('filtra');
      q('.zn-dl-back', dl).addEventListener('click', function () { ZN.dtab = 'dist'; ZN.deps = []; aplicarFiltro(true, true); });
      q('.zn-det__go', dl).addEventListener('click', function () { irPedidos({}); });
      qa('#zdTabs button', dl).forEach(function (b) { b.addEventListener('click', function () { if (ZN.dtab === b.dataset.t) return; ZN.dtab = b.dataset.t; panelDistritos(true); }); });
      wireVend(dl, '');
      qa('.zn-dd', dl).forEach(function (b) {
        b.addEventListener('mouseenter', function () { entrarDist(b.dataset.n); tip.hidden = true; });
        b.addEventListener('mouseleave', salirDist);
        b.addEventListener('click', function () { seleccionarDistrito(b.dataset.n); });
      });
      var barras = [q('.zd-meter span', dl)].concat(qa('.zd-v__b span', dl));
      crecer(barras.slice(13), { anim: false });
      crecer(barras.slice(0, 13), { anim: !!(GS && anim), dur: .8, delay: .1, stagger: .04 });
      if (GS && anim) gsap.from(qa('.zn-dl-h, .zd-hero, .zd-tabs, .zn-det__go', dl).concat(qa('.zn-dd, .zd-v', dl).slice(0, 14)), { opacity: 0, y: 8, duration: .32, stagger: .025, ease: 'power2.out', clearProps: 'transform,opacity' });
    }
    function panelDetalle(n, anim) {
      if (!dl) return;
      var mc = q('#znMap'); if (mc) mc.classList.add('dist-on');
      var x = DR.grupos[n], lista = DR.evs[n] || [], col = mapColor(x.pOtif, meta), st = estadoMeta(x.pOtif, meta);
      var V = vendHtml(lista), ciu = ciudadesDe(lista);
      var locs = {}; lista.forEach(function (o) { var l = o.p.region_nombre || o.p.region_cod; if (l) locs[l] = (locs[l] || 0) + 1; });
      var ICO = {
        ped: SV('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>'),
        fal: SV('<circle cx="12" cy="12" r="9"/><path d="M12 7v5M12 16h.01"/>'),
        tie: SV('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/>')
      };
      dl.innerHTML = '<div class="zn-dl-h"><span>Distrito · ' + esc(nombreDe(DR.k)) + '</span><button type="button" class="zn-dl-back">' + SV('<path d="M15 18l-6-6 6-6"/>') + 'Volver</button></div>' +
        '<div class="zn-det">' +
          '<div class="zd-hero" style="--c:' + col + '">' +
            '<div class="zd-hero__top"><b class="zd-name">' + esc(tCase(n)) + '</b><span class="zd-st ' + st.c + '"><i></i>' + st.t + '</span></div>' +
            '<div class="zd-pct"><span>' + pf(x.pOtif) + '</span><small>en tiempo y forma</small></div>' +
            '<div class="zd-meter"><span data-w="' + Math.min(100, x.pOtif || 0).toFixed(1) + '"></span><em style="left:' + meta + '%"><i>' + pf(meta, 0) + '</i></em></div>' +
          '</div>' +
          '<div class="zd-sec"><span>Vendedores</span><em>' + nf(V.n) + '</em></div>' +
          '<div class="zd-vend">' + V.html + '</div>' +
          '<button type="button" class="zn-det__go">Todos los pedidos de ' + esc(tCase(n)) + SV('<path d="M9 6l6 6-6 6"/>') + '</button>' +
        '</div>';
      q('.zn-dl-back', dl).addEventListener('click', salirDistrito);
      q('.zn-det__go', dl).addEventListener('click', function () { irPedidos({ ciu: ciu }); });
      wireVend(dl, ciu);
      var barras = [q('.zd-meter span', dl)].concat(qa('.zd-v__b span', dl).slice(0, 12));
      crecer(qa('.zd-v__b span', dl).slice(12), { anim: false });
      if (GS && anim) {
        gsap.from(qa('.zn-dl-h, .zd-hero, .zd-sec, .zn-det__go', dl).concat(qa('.zd-v', dl).slice(0, 10)), { opacity: 0, y: 8, duration: .34, stagger: .035, ease: 'power2.out', clearProps: 'transform,opacity' });
        animCount(q('.zd-pct span', dl), x.pOtif, function (v) { return pf(v); }, .8);
      }
      crecer(barras, { anim: !!(GS && anim), dur: .8, delay: .15, stagger: .05 });
    }

    return {
      focoDist: function (n) { if (!DR.g) return; if (n && DR.grupos[n]) { entrarDist(n); tip.hidden = true; } else if (!n) salirDist(); },
      distrito: function (n, dep) {
        var l = ZN.deps || [];
        if (l.length === 1 && l[0] === dep && DR.k === dep && DR.g) seleccionarDistrito(n);
        else { ZN._pendDist = n; ZN.deps = [dep]; aplicarFiltro(true, true); }
      },
      filtro: function (l) { ZN.deps = l; aplicarFiltro(true, true); },
      foco: function (k) {
        clearTimeout(tSalir);
        if (k) { actual = k; foco(k); ficha(k, false, true); }
        else tSalir = setTimeout(function () { actual = null; volver(); }, 120);
      }
    };
  }

  /* ════════════════════════════════════════════════════════════
     APARTADO DE CADA KPI — se entra desde el chip "Ver pedidos" de
     las tarjetas del Resumen. Pestañas + buscador + lista + Volver.
     ════════════════════════════════════════════════════════════ */
  var KPI = { k: 'ot', tab: null, q: '', limit: 150 };
  var KPIS = {
    ot: { t: 'A tiempo', c: '#0B5F8D', ico: 'clock', d: 'Pedidos entregados dentro del plazo pactado',
      pct: function (g) { return g.pOt; }, val: function (g) { return pf(g.pOt); }, sub: function (g) { return nf(g.ot) + ' de ' + nf(g.evaluados) + ' pedidos'; },
      tabs: [['si', 'A tiempo', function (o) { return o.estado === 'evaluado' && o.ot; }], ['no', 'Fuera de plazo', function (o) { return o.estado === 'evaluado' && !o.ot; }]] },
    inf: { t: 'Completos', c: '#16a34a', ico: 'check', d: 'Pedidos entregados sin faltantes',
      pct: function (g) { return g.pIn; }, val: function (g) { return pf(g.pIn); }, sub: function (g) { return nf(g.inf) + ' de ' + nf(g.evaluados) + ' pedidos'; },
      tabs: [['si', 'Completos', function (o) { return o.estado === 'evaluado' && o.inf; }], ['no', 'Con faltantes', function (o) { return o.estado === 'evaluado' && !o.inf; }]] },
    sc: { t: 'Entregas sin cerrar', c: '#d97706', ico: 'truck', d: 'Salieron del depósito y falta registrar la entrega en SAP',
      pct: function (g) { return g.total ? g.sin_registro / g.total * 100 : 0; }, val: function (g) { return nf(g.sin_registro); }, sub: function (g) { return 'pedidos · ' + pf(g.total ? g.sin_registro / g.total * 100 : null) + ' del total'; },
      tabs: [['todos', 'Todas', function (o) { return (o.estado === 'sin_registro' || o.supuesto); }], ['chofer', 'En chofer (04)', function (o) { return (o.estado === 'sin_registro' || o.supuesto) && o.p.ult_etapa === 4; }], ['parcial', 'Entrega parcial', function (o) { return (o.estado === 'sin_registro' || o.supuesto) && o.p.n_entregadas > 0; }]] },
    sd: { t: 'Sin despachar', c: '#dc2626', ico: 'box', d: 'Pedidos que nunca salieron del depósito',
      pct: function (g) { return g.total ? g.sin_despacho / g.total * 100 : 0; }, val: function (g) { return nf(g.sin_despacho); }, sub: function (g) { return 'pedidos · ' + pf(g.total ? g.sin_despacho / g.total * 100 : null) + ' del total'; },
      tabs: [['todos', 'Todos', function (o) { return o.estado === 'sin_despacho'; }]] }
  };
  var KPI_ICO = {
    clock: SV('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    check: SV('<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>'),
    truck: STG_ICO.tra,
    box: SV('<path d="M3.5 8L12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="M9 10l6 6M15 10l-6 6"/>')
  };
  var IC_BACK = SV('<path d="M15 18l-6-6 6-6"/>');

  var TZ = '';   // zona elegida en "¿Dónde se demora el pedido?" ('' = todas)
  function enTZ(o) { return !TZ || o.p.zona === TZ; }
  function rtSubTxt(gx) { return 'tiempo habitual ' + (TZ ? 'de ' + TZ : 'de todas las zonas') + ' · ' + nf(gx.tramos.rep.length) + ' pedidos con reparto · tocá una etapa para ver sus pedidos'; }
  function repintarTramos(evs, anim) {
    var gx = CALC.resumen(evs.filter(enTZ)), tm = gx.tramosMed, tMax = null;
    TRAMOS.forEach(function (t) { var v = tm[t[0]]; if (v != null && (tMax == null || v > tm[tMax])) tMax = t[0]; });
    var sub = q('#rtSub'); if (sub) sub.textContent = rtSubTxt(gx);
    qa('#cardTramos .rt-n').forEach(function (n) {
      var k = n.dataset.etapa, mx = k === tMax, sp = q('span', n), em = q('em', n);
      var cambiar = function () {
        sp.textContent = jd(tm[k]);
        n.classList.toggle('is-max', mx);
        if (mx && !em) { em = el('<em>Cuello de botella</em>'); n.appendChild(em); } else if (!mx && em) { em.remove(); em = null; }
      };
      if (GS && anim) gsap.to(sp, { opacity: 0, y: -5, duration: .14, ease: 'power1.in', onComplete: function () { cambiar(); gsap.fromTo(sp, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .3, ease: 'power2.out', clearProps: 'transform,opacity' }); if (mx && em) gsap.fromTo(em, { scale: .6, opacity: 0 }, { scale: 1, opacity: 1, duration: .35, ease: 'back.out(2.4)', clearProps: 'transform,opacity' }); } });
      else cambiar();
    });
  }
  function wireEtapas(root, desde) {
    qa('[data-etapa]', root).forEach(function (n) {
      var go = function () { abrirKpi('etapa', n.dataset.etapa, desde); };
      n.addEventListener('click', go);
      n.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
  }
  // Apartado de una etapa: sus pedidos, del más demorado al más rápido
  function defEtapa(g, k) {
    var t = TRAMOS.filter(function (x) { return x[0] === k; })[0] || TRAMOS[0];
    var tMax = null; TRAMOS.forEach(function (x) { var v = g.tramosMed[x[0]]; if (v != null && (tMax == null || v > g.tramosMed[tMax])) tMax = x[0]; });
    var med = g.tramosMed[t[0]], n = (g.tramos[t[0]] || []).length;
    return { t: t[1], lbl: t[1] + (t[0] === tMax ? ' · cuello de botella' : ''), c: t[0] === tMax ? '#dc2626' : '#0B5F8D', icoHtml: STG_ICO[t[0]], etapa: t[0], med: med,
      d: 'De ' + t[2] + '. Ordenado del más demorado al más rápido.',
      pct: function () { return null; }, val: function () { return tiempo(med); }, sub: function () { return 'tiempo habitual · ' + nf(n) + ' pedidos pasaron por esta etapa'; },
      tabs: TRAMOS.map(function (x) { return [x[0], x[1], function (o) { return o.tramos && o.tramos[x[0]] != null; }]; }) };
  }
  function abrirKpi(k, tab, desde) {
    KPI.k = k; KPI.tab = tab || null; KPI.q = ''; KPI.limit = 150; KPI.from = desde || 'resumen';
    var body = q('#otBody');
    VIEW = 'kpi';
    if (!GS || !body) { renderPagina(true); return; }
    gsap.to(body, { opacity: 0, x: -28, duration: .22, ease: 'power2.in', onComplete: function () {
      q('#stage').scrollTop = 0; renderPagina(true);
      gsap.fromTo(body, { opacity: 0, x: 36 }, { opacity: 1, x: 0, duration: .42, ease: 'power3.out', clearProps: 'transform,opacity' });
    } });
  }
  function volverDeKpi() {
    var body = q('#otBody');
    VIEW = KPI.from || 'resumen'; setNav(VIEW);
    if (!GS || !body) { renderPagina(true); return; }
    gsap.to(body, { opacity: 0, x: 28, duration: .22, ease: 'power2.in', onComplete: function () {
      q('#stage').scrollTop = 0; renderPagina(true);
      gsap.fromTo(body, { opacity: 0, x: -36 }, { opacity: 1, x: 0, duration: .42, ease: 'power3.out', clearProps: 'transform,opacity' });
    } });
  }

  // Destino del pedido: Transportadora = condición de envío 02 (Terminal / encomiendas: Transportadora Alas, Occidental, Ruta 10…)
  var DEST = [['', 'Todos'], ['cap', 'Capital'], ['int', 'Interior'], ['tra', 'Transportadora']];
  function enDest(o, d) { if (!d) return true; var tra = o.p.cond_exp === '02'; return d === 'tra' ? tra : !tra && o.p.zona === (d === 'cap' ? 'Capital' : 'Interior'); }
  function renderKpi(body, entrada) {
    var ES = KPI.k === 'etapa', evsAll = EVS.filter(enScope).filter(function (o) { return !ES || enTZ(o); });
    var evs = evsAll.filter(function (o) { return enDest(o, KPI.dest || ''); }), g = CALC.resumen(evs), meta = +CFG.meta_otif || 85;
    if (ES && !KPI.tab) KPI.tab = 'rep';
    var def = ES ? defEtapa(g, KPI.tab) : (KPIS[KPI.k] || KPIS.ot);
    if (!KPI.tab) KPI.tab = def.tabs[def.tabs.length > 1 && (KPI.k === 'ot' || KPI.k === 'inf') ? 1 : 0][0];   // de entrada: lo que hay que mirar (fuera de plazo / con faltantes)
    q('#tbTitle').textContent = def.t;
    q('#tbTitle').textContent = ES ? 'Pedidos por etapa' + (TZ ? ' · ' + TZ : '') : def.t;
    q('#tbSub').textContent = (ES ? 'Tiempo de cada pedido en la etapa · ' : 'Pedidos del indicador · ') + periodoLbl() + ' · ' + ({ tot: 'Total', fer: 'Ferretería', hie: 'Hierros' }[SCOPE]);
    var conteo = def.tabs.map(function (t) { return evs.filter(t[2]).length; });
    body.innerHTML =
      '<div class="kp">' +
        '<div class="kp-head" style="--c:' + def.c + '">' +
          '<button type="button" class="kp-back" id="kpBack">' + IC_BACK + '<span>Volver</span></button><span class="kp-sep"></span>' +
          '<div class="kp-ico" id="kpIco">' + (def.icoHtml || KPI_ICO[def.ico]) + '</div>' +
          '<div class="kp-v"><span id="kpLbl">' + esc(def.lbl || def.t) + '</span><b id="kpVal">' + def.val(g) + '</b></div>' +
          '<div class="kp-meter' + (ES ? ' no-t' : '') + '">' + (ES ? '' : '<div class="kp-meter__t"><i data-w="' + Math.max(0, Math.min(100, def.pct(g) || 0)).toFixed(1) + '"></i></div>') + '<small id="kpSub">' + esc(def.sub(g)) + '</small></div>' +
          '<p class="kp-d" id="kpD">' + esc(def.d) + '</p>' +
        '</div>' +
        '<div class="ot-card kp-card">' +
          '<div class="kp-bar">' +
            '<div class="kp-ctr">' +
            (def.tabs.length > 1 ? '<div class="zn-sort kp-tabs' + (ES ? ' kp-tabs--et' : '') + '" id="kpTabs">' + def.tabs.map(function (t, i) { return '<button type="button" data-t="' + t[0] + '"' + (KPI.tab === t[0] ? ' class="on"' : '') + '>' + esc(t[1]) + '<em>' + nf(conteo[i]) + '</em></button>'; }).join('') + '</div>' : '') +
            (def.tabs.length > 1 ? '<i class="kp-sep"></i>' : '') + '<div class="seg-d" id="kpDest"><span class="seg-d__pill"></span>' + DEST.map(function (d) { return '<button type="button" data-d="' + d[0] + '"' + ((KPI.dest || '') === d[0] ? ' class="on"' : '') + '>' + d[1] + '<em>' + nf(evsAll.filter(function (o) { return enDest(o, d[0]); }).length) + '</em></button>'; }).join('') + '</div></div>' +
            '<div class="ot-search kp-q"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg><input type="text" id="kpQ" placeholder="Buscar pedido, cliente o vendedor…" value="' + esc(KPI.q) + '"/></div>' +
            '<button class="btn btn--sm btn--primary" type="button" id="kpExport">' + IC.upload.replace('M17 8l-5-5-5 5M12 3v12', 'M7 10l5 5 5-5M12 15V3') + ' Excel</button>' +
          '</div>' +
          '<div class="det-tblwrap kp-tbl" id="kpTabla"></div>' +
        '</div>' +
      '</div>';
    var pillD = function (anim) {
      var seg = q('#kpDest'); if (!seg) return; var b = q('button.on', seg) || q('button', seg), pill = q('.seg-d__pill', seg);
      var to = { x: b.offsetLeft, width: b.offsetWidth };
      if (GS && anim) gsap.to(pill, { x: to.x, width: to.width, duration: .4, ease: 'back.out(1.5)' }); else { pill.style.transform = 'translateX(' + to.x + 'px)'; pill.style.width = to.width + 'px'; }
    };
    requestAnimationFrame(function () { pillD(false); });
    qa('#kpDest button').forEach(function (b) {
      b.addEventListener('click', function () {
        if ((KPI.dest || '') === b.dataset.d) return;
        KPI.dest = b.dataset.d; KPI.limit = 150;
        qa('#kpDest button').forEach(function (x) { x.classList.toggle('on', x === b); }); pillD(true);
        setTimeout(function () { conCarga(function () { renderPagina(false); }); }, GS ? 260 : 0);
      });
    });
    function lista() {
      var tab = def.tabs.filter(function (t) { return t[0] === KPI.tab; })[0] || def.tabs[0], tq = KPI.q.toLowerCase().trim();
      return evs.filter(tab[2]).filter(function (o) { return !tq || [o.p.doc_vtas, o.p.cliente_nombre, o.p.vendedor_nombre, o.p.region_nombre].join(' ').toLowerCase().indexOf(tq) >= 0; })
        .sort(ES ? function (a, b) { return b.tramos[def.etapa] - a.tramos[def.etapa]; } : function (a, b) { return (b.ciclo == null ? -1 : b.ciclo - b.sla) - (a.ciclo == null ? -1 : a.ciclo - a.sla) || (a.p.fecha_carga < b.p.fecha_carga ? -1 : 1); });
    }
    function pintar(animar) {
      var f = lista(), vis = f.slice(0, KPI.limit);
      EXPORT_DET = f;
      q('#kpTabla').innerHTML = !f.length ? '<div class="ot-soon" style="padding:50px">No hay pedidos en esta pestaña.</div>' :
        '<table class="ot-tbl det-tbl"><thead><tr><th>Pedido</th><th>Carga</th><th>Cliente</th><th>Vendedor</th><th>Destino</th><th class="r">' + (ES ? 'En esta etapa' : 'Artículos') + '</th>' + (ES ? '' : '<th class="r">Etapas</th>') + '<th class="r">Tiempo / plazo</th><th>Estado</th></tr></thead><tbody>' +
        vis.map(function (o) {
          var tE = ES ? o.tramos[def.etapa] : null, mE = def.med || 0;
          var p = o.p, tarde = o.ciclo != null && o.ciclo > o.sla;
          return '<tr data-doc="' + esc(p.doc_vtas) + '" tabindex="0"' + '><td class="b">' + esc(p.doc_vtas) + '</td><td>' + fechaHora(p.fecha_carga) + '</td>' +
            '<td class="cli" title="' + esc(p.cliente_nombre) + '">' + esc(p.cliente_nombre || p.cliente_cod || '—') + '</td><td class="ven">' + esc(p.vendedor_nombre || '—') + '</td>' +
            '<td class="des">' + esc(p.region_nombre || p.departamento) + '<small>' + esc(p.departamento) + '</small></td>' +
            (ES ? '<td class="r"><span class="et-t ' + (tE > mE * 2 ? 'bad' : tE > mE ? 'warn' : 'ok') + '">' + tiempo(tE, true) + '</span></td>'
                : '<td class="r' + (p.n_completas < p.n_lineas ? ' warnt' : '') + '">' + nf(p.n_completas) + '/' + nf(p.n_lineas) + '</td>' + etapasCelda(p)) +
            '<td class="r"><b class="' + (tarde ? 'badt' : '') + '">' + (o.ciclo == null ? '—' : tiempo(o.ciclo, true)) + '</b><small> de ' + plazo(o.sla) + '</small></td>' +
            '<td>' + estadoChip(o) + '</td></tr>';
        }).join('') + '</tbody></table>' +
        (f.length > vis.length ? '<div class="det-more"><button class="btn btn--sm" type="button" id="kpMas">Mostrar más</button><span>' + nf(vis.length) + ' de ' + nf(f.length) + '</span></div>' : '<div class="det-more"><span>' + nf(f.length) + ' pedidos</span></div>');
      qa('#kpTabla tbody tr').forEach(function (tr) {
        var go = function () { var o = f.filter(function (x) { return x.p.doc_vtas === tr.dataset.doc; })[0]; if (o) abrirPedido(o); };
        tr.addEventListener('click', go); tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
      });
      var m = q('#kpMas'); if (m) m.addEventListener('click', function () { KPI.limit += 150; pintar(false); });
      if (GS && animar !== false) { gsap.from(qa('#kpTabla tbody tr').slice(0, 20), { opacity: 0, y: 8, duration: .28, stagger: .02, ease: 'power2.out', clearProps: 'transform,opacity' }); animarEtapas(q('#kpTabla')); }
    }
    q('#kpBack').addEventListener('click', volverDeKpi);
    var mt = q('.kp-meter__t i'); if (mt) { if (GS) gsap.fromTo(mt, { width: '0%' }, { width: mt.dataset.w + '%', duration: 1, delay: .25, ease: 'power3.out' }); else mt.style.width = mt.dataset.w + '%'; }
    if (GS && !ES) { var kv = q('#kpVal'), pv = def.pct(g); if (kv && (KPI.k === 'ot' || KPI.k === 'inf')) animCount(kv, pv, function (v) { return pf(v); }, .9); else if (kv) { var nv = KPI.k === 'sc' ? g.sin_registro : g.sin_despacho; animCount(kv, nv, function (v) { return nf(v); }, .9); } }
    qa('#kpTabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        if (KPI.tab === b.dataset.t) return;
        KPI.tab = b.dataset.t; KPI.limit = 150;
        qa('#kpTabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
        if (ES) {
          def = defEtapa(g, KPI.tab);
          var head = q('.kp-head'), cambiar = function () {
            head.style.setProperty('--c', def.c);
            q('#kpIco').innerHTML = def.icoHtml; q('#kpLbl').textContent = def.lbl; q('#kpVal').textContent = def.val(g); q('#kpSub').textContent = def.sub(g); q('#kpD').textContent = def.d;
          };
          if (GS) {
            gsap.to('#kpIco, .kp-v, .kp-meter, .kp-d', { opacity: 0, y: -6, duration: .14, ease: 'power1.in', onComplete: function () {
              cambiar();
              gsap.fromTo('#kpIco', { scale: .4, rotate: -20 }, { scale: 1, rotate: 0, opacity: 1, y: 0, duration: .45, ease: 'back.out(2.4)', clearProps: 'transform,opacity' });
              gsap.fromTo('.kp-v, .kp-meter, .kp-d', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .28, stagger: .04, ease: 'power2.out', clearProps: 'transform,opacity' });
            } });
          } else cambiar();
        }
        if (GS) gsap.to('#kpTabla', { opacity: 0, y: 6, duration: .14, ease: 'power1.in', onComplete: function () { pintar(true); gsap.to('#kpTabla', { opacity: 1, y: 0, duration: .25, clearProps: 'transform,opacity' }); } });
        else pintar(true);
      });
    });
    var tmr; q('#kpQ').addEventListener('input', function (e) { clearTimeout(tmr); tmr = setTimeout(function () { KPI.q = e.target.value; KPI.limit = 150; pintar(false); }, 180); });
    q('#kpExport').addEventListener('click', exportarDetalle);
    pintar(entrada);
    if (GS && entrada !== false) {
      gsap.from('.kp-head', { opacity: 0, y: 12, duration: .45, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from('.kp-head > *', { opacity: 0, x: -10, duration: .35, stagger: .05, delay: .08, ease: 'power2.out', clearProps: 'transform,opacity' });
      gsap.from('.kp-ico', { scale: 0, rotate: -25, duration: .55, delay: .15, ease: 'back.out(2.4)', clearProps: 'transform' });
      gsap.from('.kp-card', { opacity: 0, y: 16, duration: .45, delay: .12, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from('#kpTabs button', { opacity: 0, y: -6, duration: .3, stagger: .05, delay: .2, ease: 'power2.out', clearProps: 'transform,opacity' });
    }
  }

  /* ════════════════════════════════════════════════════════════
     MODAL "Configuración del horario" (reemplaza el texto
     "1 día = jornada laboral…"). Admin edita; el resto solo ve.
     ════════════════════════════════════════════════════════════ */
  function btnConfigHorario() {
    return '<button type="button" class="cfg-btn" data-cfg-horario>' + SV('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"/>') + '<span class="cfg-t"><b>Configuración del horario</b><small>' + esc(horarioTxt()) + '</small></span><span class="cfg-arr">' + SV('<path d="M9 6l6 6-6 6"/>') + '</span></button>';
  }
  function wireConfigHorario(root) { qa('[data-cfg-horario]', root || document).forEach(function (b) { b.addEventListener('click', abrirConfigHorario); }); }
  function abrirConfigHorario() {
    var adm = isAdmin(), dias = (CFG.calendario && CFG.calendario.dias) || [], lv = dias[1] || [435, 1020], sa = dias[6];
    var hm = function (m) { return m == null ? '' : pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
    var aMinHM = function (s) { var p = String(s || '').split(':'); return p.length === 2 && p[0] !== '' ? (+p[0]) * 60 + (+p[1]) : null; };
    var dis = adm ? '' : ' disabled';
    var bd = el('<div class="modal-bd open cfg-modal"><div class="modal-box">' +
      '<div class="cfg-hd"><div class="cfg-hd__ico">' + SV('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>') + '</div><div><h3>Horario laboral</h3><p>Los tiempos se cuentan solo dentro de este horario. Una jornada completa equivale a <b>1 día</b>.</p></div>' +
        '<button class="modal-x" type="button" aria-label="Cerrar"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button></div>' +
      '<div class="cfg-body">' +
        '<div class="cfg-row"><div><b>Lunes a viernes</b><small>jornada principal</small></div><input type="time" id="cfgLvI" value="' + hm(lv[0]) + '"' + dis + '/><i>a</i><input type="time" id="cfgLvF" value="' + hm(lv[1]) + '"' + dis + '/></div>' +
        '<div class="cfg-row"><div><b>Sábado</b><small>dejá vacío si no se trabaja</small></div><input type="time" id="cfgSaI" value="' + hm(sa && sa[0]) + '"' + dis + '/><i>a</i><input type="time" id="cfgSaF" value="' + hm(sa && sa[1]) + '"' + dis + '/></div>' +
        '<div class="cfg-row cfg-row--muted"><div><b>Domingo y feriados</b><small>' + nf((CFG.feriados || []).length) + ' feriados cargados</small></div><span class="cfg-tag">No laborable</span></div>' +
        (adm ? '' : '<div class="cfg-note">Solo un administrador puede modificar el horario.</div>') +
      '</div>' +
      '<div class="cfg-ft"><button class="btn" type="button" data-fer>Editar feriados</button><span></span>' +
        (adm ? '<button class="btn" type="button" data-x>Cancelar</button><button class="btn btn--primary" type="button" data-ok>Guardar</button>' : '<button class="btn btn--primary" type="button" data-x>Entendido</button>') +
      '</div></div></div>');
    document.body.appendChild(bd);
    var box = q('.modal-box', bd);
    function cerrar(cb) {
      if (!GS) { bd.remove(); if (cb) cb(); return; }
      gsap.to(box, { opacity: 0, y: 14, scale: .96, duration: .2, ease: 'power2.in' });
      gsap.to(bd, { opacity: 0, duration: .24, delay: .04, onComplete: function () { bd.remove(); if (cb) cb(); } });
    }
    if (GS) {
      gsap.fromTo(bd, { opacity: 0 }, { opacity: 1, duration: .22 });
      gsap.fromTo(box, { opacity: 0, y: 24, scale: .95 }, { opacity: 1, y: 0, scale: 1, duration: .45, ease: 'back.out(1.6)', clearProps: 'transform,opacity' });
      gsap.from(qa('.cfg-row', bd), { opacity: 0, x: -10, duration: .3, stagger: .06, delay: .15, ease: 'power2.out', clearProps: 'transform,opacity' });
      gsap.from(q('.cfg-hd__ico', bd), { scale: 0, rotate: -30, duration: .5, delay: .1, ease: 'back.out(2.4)', clearProps: 'transform' });
    }
    q('.modal-x', bd).addEventListener('click', function () { cerrar(); });
    bd.addEventListener('click', function (e) { if (e.target === bd) cerrar(); });
    qa('[data-x]', bd).forEach(function (b) { b.addEventListener('click', function () { cerrar(); }); });
    q('[data-fer]', bd).addEventListener('click', function () { cerrar(function () { ir('parametros'); }); });
    var ok = q('[data-ok]', bd);
    if (ok) ok.addEventListener('click', async function () {
      var a = [aMinHM(q('#cfgLvI', bd).value), aMinHM(q('#cfgLvF', bd).value)], s = [aMinHM(q('#cfgSaI', bd).value), aMinHM(q('#cfgSaF', bd).value)];
      if (a[0] == null || a[1] == null || a[1] <= a[0]) { toast('Revisá el horario de lunes a viernes', true); return; }
      var c = JSON.parse(JSON.stringify(CFG));
      c.calendario = c.calendario || {};
      c.calendario.dias = [null, a, a, a, a, a, (s[0] != null && s[1] != null && s[1] > s[0]) ? s : null];
      ok.disabled = true; ok.textContent = 'Guardando…';
      try {
        var r = await DB.from('otif_config').update({ data: c, actualizado_en: new Date().toISOString(), actualizado_por: userName() }).eq('id', 1);
        if (r.error) throw r.error;
        await cargarBase(); await cargarMes();
        cerrar(function () { toast('Horario guardado · tiempos recalculados'); renderShell(); });
      } catch (e) { console.error(e); toast('No se pudo guardar', true); ok.disabled = false; ok.textContent = 'Guardar'; }
    });
  }

  /* ════════════════════════════════════════════════════════════
     MODAL "¿Quiénes vendieron aquí?" — vendedores de un departamento
     o ciudad, con participación y % en tiempo y forma.
     ════════════════════════════════════════════════════════════ */
  function tCase(s) { return String(s == null ? '' : s).toLowerCase().replace(/(^|[\s\-.(\/])([a-záéíóúñü])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  function iniciales(n) { var p = String(n || '?').replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ ]/g, ' ').split(/\s+/).filter(Boolean); return ((p[0] || '?')[0] + ((p[1] || '')[0] || '')).toUpperCase(); }
  // Ir al Detalle con los filtros ya puestos (se ven arriba como filtros y chips)
  function irDetalleFiltro(f) {
    DET.q = ''; DET.estado = DET.cond = ''; DET.zona = f.zona || ''; DET.depto = f.depto || ''; DET.ciu = f.ciu || ''; DET.vend = f.vend || '';
    DET.limit = 200; DET.marca = null;
    ir('detalle');
  }
  function irDetalleCon(lista, lugar, dep) {
    var docs = {}; lista.forEach(function (o) { docs[o.p.doc_vtas] = 1; });
    DET.q = ''; DET.estado = DET.zona = DET.vend = DET.cond = DET.ciu = ''; DET.depto = dep || ''; DET.limit = 200;
    DET.marca = { docs: docs, n: Object.keys(docs).length, lugar: lugar, vend: '', nuevo: true, soloMarca: true, de: true };
    ir('detalle');
  }
  function abrirVendedores(tit, sub, lista, filtro) {
    var meta = +CFG.meta_otif || 85, g = CALC.resumen(lista), VQ = '';
    var vs = CALC.agrupar(lista, function (p) { return p.vendedor_nombre || p.vendedor_cod; }).filter(function (v) { return v.total; })
      .sort(function (a, b) { return b.total - a.total || (b.pOtif || 0) - (a.pOtif || 0); });
    var est = estadoMeta(g.pOtif, meta), X = '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';
    var bd = el('<div class="modal-bd open vz-modal"><div class="modal-box">' +
      '<div class="vz-hd">' +
        '<div class="vz-ico">' + SV(filtro.city ? '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>' : '<path d="M9 4L3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>') + '</div>' +
        '<div class="vz-t"><span>¿Quiénes vendieron en…?</span><h3>' + esc(tit) + '</h3><small>' + esc(sub) + ' · ' + esc(periodoLbl()) + '</small></div>' +
        '<div class="vz-ks">' +
          '<div class="vz-k"><b id="vzP">' + pf(g.pOtif) + '</b><span>en tiempo y forma</span><em class="st-meta ' + est.c + '"><i></i>' + esc(est.t) + '</em></div>' +
          '<div class="vz-k"><b>' + nf(g.total) + '</b><span>pedidos</span></div>' +
          '<div class="vz-k"><b>' + nf(vs.length) + '</b><span>vendedores</span></div>' +
        '</div>' +
        '<button class="modal-x vz-x" type="button" aria-label="Cerrar">' + X + '</button>' +
      '</div>' +
      '<div class="vz-bar"><div class="ot-search vz-q"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg><input type="text" placeholder="Buscar vendedor…"/></div>' +
        '<span class="vz-hint">' + SV('<path d="M9 6l6 6-6 6"/>') + 'Tocá un vendedor para ver sus pedidos</span></div>' +
      '<div class="vz-body"><table class="ot-tbl vz-tbl"><thead><tr><th class="c">#</th><th>Vendedor</th><th class="r">Pedidos</th><th>Participación</th><th>En tiempo y forma</th><th class="r">A tiempo</th><th class="r">Completos</th></tr></thead><tbody></tbody></table></div>' +
    '</div></div>');
    document.body.appendChild(bd);
    var box = q('.modal-box', bd), tb = q('tbody', bd);
    function pintar(animar) {
      var tq = VQ.toLowerCase().trim(), f = vs.filter(function (v) { return !tq || String(v.clave).toLowerCase().indexOf(tq) >= 0; });
      tb.innerHTML = !f.length ? '<tr><td colspan="7" class="vz-empty">Ningún vendedor coincide con la búsqueda.</td></tr>' : f.map(function (v) {
        var rk = vs.indexOf(v) + 1, part = g.total ? v.total / g.total * 100 : 0, c = semColor(v.pOtif);
        return '<tr data-v="' + esc(v.clave) + '" tabindex="0">' +
          '<td class="c"><span class="vz-rk' + (rk <= 3 ? ' top' : '') + '">' + rk + '</span></td>' +
          '<td><div class="vz-v"><span class="vz-av">' + esc(iniciales(v.clave)) + '</span><b>' + esc(v.clave) + '</b></div></td>' +
          '<td class="r b">' + nf(v.total) + '</td>' +
          '<td><div class="vz-cell"><div class="vz-b"><i class="part" data-w="' + part.toFixed(1) + '"></i></div><span>' + pf(part) + '</span></div></td>' +
          '<td><div class="vz-cell"><div class="vz-b"><i data-w="' + Math.min(100, v.pOtif || 0).toFixed(1) + '" style="background:' + c + '"></i><em style="left:' + meta + '%"></em></div><span style="color:' + c + '">' + (v.evaluados ? pf(v.pOtif) : '—') + '</span></div></td>' +
          '<td class="r">' + (v.evaluados ? pf(v.pOt) : '—') + '</td><td class="r">' + (v.evaluados ? pf(v.pIn) : '—') + '</td></tr>';
      }).join('');
      var bars = qa('.vz-b i', tb), vis = bars.slice(0, 24);
      crecer(bars.slice(24), { anim: false });
      crecer(vis, { anim: animar !== false, delay: .3, stagger: .012 });
      if (GS && animar !== false) gsap.from(qa('tr', tb).slice(0, 12), { opacity: 0, y: 8, duration: .32, stagger: .03, delay: .2, ease: 'power2.out', clearProps: 'transform,opacity' });
      qa('tr[data-v]', tb).forEach(function (tr) {
        var go = function () {
          cerrar(function () {
            DET.q = filtro.city || ''; DET.estado = ''; DET.zona = ''; DET.cond = ''; DET.depto = filtro.dep || ''; DET.vend = tr.dataset.v; DET.limit = 200;
            var docs = {}; lista.forEach(function (o) { if ((o.p.vendedor_nombre || o.p.vendedor_cod) === tr.dataset.v) docs[o.p.doc_vtas] = 1; });
            DET.marca = { docs: docs, n: Object.keys(docs).length, lugar: tit, vend: tr.dataset.v, nuevo: true };
            ir('detalle');
          });
        };
        tr.addEventListener('click', go); tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
      });
    }
    function cerrar(cb) {
      if (!GS) { bd.remove(); if (cb) cb(); return; }
      gsap.to(box, { opacity: 0, y: 16, scale: .96, duration: .2, ease: 'power2.in' });
      gsap.to(bd, { opacity: 0, duration: .24, delay: .04, onComplete: function () { bd.remove(); if (cb) cb(); } });
    }
    q('.vz-x', bd).addEventListener('click', function () { cerrar(); });   // solo se sale con la X
    var tmr; q('.vz-q input', bd).addEventListener('input', function (e) { clearTimeout(tmr); tmr = setTimeout(function () { VQ = e.target.value; pintar(false); }, 150); });
    pintar(true);
    if (GS) {
      gsap.fromTo(bd, { opacity: 0 }, { opacity: 1, duration: .22 });
      gsap.fromTo(box, { opacity: 0, y: 26, scale: .95 }, { opacity: 1, y: 0, scale: 1, duration: .48, ease: 'back.out(1.5)', clearProps: 'transform,opacity' });
      gsap.from(q('.vz-ico', bd), { scale: 0, rotate: -25, duration: .5, delay: .12, ease: 'back.out(2.4)', clearProps: 'transform' });
      gsap.from(qa('.vz-k', bd), { opacity: 0, y: 8, duration: .32, stagger: .06, delay: .16, ease: 'power2.out', clearProps: 'transform,opacity' });
      if (g.pOtif != null) animCount(q('#vzP', bd), g.pOtif, function (v) { return pf(v); }, .8);
    }
    mejorarFiltros(bd);
  }

  function crecer(els, o) {
    o = o || {}; els = [].slice.call(els || []); if (!els.length) return;
    els.forEach(function (b) { b.style.width = b.dataset.w + '%'; });
    if (!GS || o.anim === false) return;
    gsap.fromTo(els, { scaleX: 0 }, { scaleX: 1, transformOrigin: '0% 50%', duration: o.dur || .8, delay: o.delay || 0, stagger: o.stagger || 0, ease: 'power3.out', clearProps: 'transform', overwrite: true });
  }

  /* ── Brecha a la meta (Resumen) ── */
  function faltanParaMeta(g, meta) {
    if (!g.evaluados) return null;
    return Math.max(0, Math.ceil(meta / 100 * g.evaluados - 1e-9) - g.otif);
  }
  function gapHtml(g, meta) {
    var f = faltanParaMeta(g, meta);
    if (f == null) return '';
    return chipFaltan(f, meta);
  }

  /* ════════════════════════════════════════════════════════════
     DETALLE DE PEDIDOS — tabla filtrable + panel con la línea de tiempo
     ════════════════════════════════════════════════════════════ */
  var DET = { q: '', estado: '', zona: '', depto: '', ciu: '', vend: '', cond: '', sort: 'fecha', dir: 1, limit: 200, marca: null, solo: null };   // solo: {docs, n, lbl} = mostrar solo esos pedidos (viene del Cálculo de la meta)
  var ESTADOS = [
    ['otif', 'En tiempo y forma', 'ok'],
    ['tarde', 'Fuera de plazo', 'bad'],
    ['incompleto', 'Incompleto', 'warn'],
    ['tarde_inc', 'Fuera de plazo e incompleto', 'bad'],
    ['noent', 'No entregado (06)', 'bad'],
    ['sincerrar', 'Sin cerrar', 'warn'],
    ['sinsalida', 'Facturado sin salida', 'warn'],
    ['sindesp', 'Sin despachar', 'mute']
  ];
  var COND_TXT = { '01': 'Entrega capital', '14': 'Entrega interior', '08': 'Salón (espera)', '09': 'Retira el cliente', '02': 'Terminal / encomiendas', '26': 'Herrería', '27': 'Zona Chaco', '29': 'Empresas', '10': 'Sin definir', '13': 'Sin definir' };
  function estadoDe(o) {
    if (o.estado === 'sin_despacho') return 'sindesp';
    if (o.facturado) return 'sinsalida';
    if ((o.estado === 'sin_registro' || o.supuesto)) return 'sincerrar';
    if (o.noEnt) return 'noent';
    if (o.otif) return 'otif';
    if (!o.ot && !o.inf) return 'tarde_inc';
    return o.ot ? 'incompleto' : 'tarde';
  }
  function estadoChip(o) {
    var k = estadoDe(o), e = ESTADOS.filter(function (x) { return x[0] === k; })[0];
    var extra = (k === 'tarde' || k === 'tarde_inc') && o.ciclo != null ? ' +' + tiempo(o.ciclo - o.sla, true) : '';
    return '<span class="st-chip ' + e[2] + '">' + esc(e[1]) + extra + '</span>';
  }
  function filtrarDetalle(evs) {
    var t = DET.q.toLowerCase().trim();
    return evs.filter(function (o) {
      var p = o.p;
      if (DET.solo && !DET.solo.docs[p.doc_vtas]) return false;
      if (DET.estado && !coincide(DET.estado, estadoDe(o))) return false;
      if (DET.zona && !coincide(DET.zona, p.zona)) return false;
      if (DET.depto && !coincide(DET.depto, p.departamento)) return false;
      if (DET.ciu && !coincide(DET.ciu, p.region_nombre)) return false;
      if (DET.vend && !coincide(DET.vend, p.vendedor_nombre)) return false;
      if (DET.cond && !coincide(DET.cond, p.cond_exp)) return false;
      if (t && [p.doc_vtas, p.cliente_nombre, p.cliente_cod, p.vendedor_nombre, p.region_nombre].join(' ').toLowerCase().indexOf(t) < 0) return false;
      return true;
    });
  }
  var ORDEN = {
    pedido: function (o) { return o.p.doc_vtas; },
    fecha: function (o) { return o.p.fecha_carga; },
    cliente: function (o) { return (o.p.cliente_nombre || '').toLowerCase(); },
    vendedor: function (o) { return (o.p.vendedor_nombre || '').toLowerCase(); },
    destino: function (o) { return (o.p.departamento || '') + (o.p.region_nombre || ''); },
    ciclo: function (o) { return o.ciclo == null ? Infinity : o.ciclo; },      // tiempo real (sin dato, al final)
    plazo: function (o) { return o.sla == null ? Infinity : o.sla; },
    alm: function (o) { return o.p.almacen || ''; },
    entregas: function (o) { return (o.p.n_entregas || 0) * 1000 + (o.p.n_entregadas || 0); },
    articulos: function (o) { return (o.p.n_lineas || 0) * 1000 + (o.p.n_completas || 0); },
    estado: function (o) { return ESTADOS.map(function (x) { return x[0]; }).indexOf(estadoDe(o)); }
  };
  function opciones(evs, fn, fmt) {
    var m = new Map();
    evs.forEach(function (o) { var v = fn(o.p); if (v) m.set(v, (m.get(v) || 0) + 1); });
    return Array.from(m.entries()).sort(function (a, b) { return b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'es'); })
      .map(function (e) { return [e[0], (fmt ? fmt(e[0]) : e[0]) + ' (' + nf(e[1]) + ')']; });
  }
  // Varios valores en un mismo filtro se guardan unidos por MSEP
  var MSEP = '||';
  function coincide(filtro, v) { if (!filtro) return true; return filtro.indexOf(MSEP) < 0 ? filtro === v : filtro.split(MSEP).indexOf(v) >= 0; }
  function valorFiltro(sel) { return sel._multi && sel._multi.length ? sel._multi.join(MSEP) : sel.value; }
  function selectHtml(id, lbl, opts, val) {
    var multi = val && val.indexOf(MSEP) >= 0;
    return '<label class="det-fld"><span>' + esc(lbl) + '</span><select id="' + id + '" data-lbl="' + esc(lbl) + '"' + (multi ? ' data-multi="' + esc(val) + '"' : '') + '><option value="">Todos</option>' +
      opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === val ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
  }

  function renderDetalle(body, entrada) {
    var evs = EVS.filter(enScope), meta = +CFG.meta_otif || 85;
    q('#tbTitle').textContent = 'Detalle de pedidos';
    q('#tbSub').textContent = 'Seguimiento pedido por pedido · ' + periodoLbl() + ' · ' + ({ tot: 'Total', fer: 'Ferretería', hie: 'Hierros' }[SCOPE]);
    body.innerHTML =
      '<div class="det-filters" id="detFilters">' +
        '<div class="ot-search det-q"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg><input type="text" id="detQ" placeholder="Buscar pedido, cliente, vendedor o ciudad…" value="' + esc(DET.q) + '"/></div>' +
        selectHtml('detEstado', 'Estado', (function () { var c = {}; evs.forEach(function (o) { var k = estadoDe(o); c[k] = (c[k] || 0) + 1; }); return ESTADOS.filter(function (e) { return c[e[0]]; }).sort(function (a, b) { return c[b[0]] - c[a[0]]; }).map(function (e) { return [e[0], e[1] + ' (' + nf(c[e[0]]) + ')']; }); })(), DET.estado) +
        selectHtml('detZona', 'Zona', opciones(evs, function (p) { return p.zona; }), DET.zona) +
        selectHtml('detDepto', 'Departamento', opciones(evs, function (p) { return p.departamento; }), DET.depto) +
        selectHtml('detCiu', 'Ciudad', opciones(evs, function (p) { return p.region_nombre; }, tCase), DET.ciu) +
        selectHtml('detVend', 'Vendedor', opciones(evs, function (p) { return p.vendedor_nombre; }), DET.vend) +
        selectHtml('detCond', 'Condición de envío', opciones(evs, function (p) { return p.cond_exp; }, function (c) { return c + ' · ' + (COND_TXT[c] || 'Sin definir'); }), DET.cond) +
        '<div class="det-actions"><button class="btn btn--sm" type="button" id="detLimpiar">Limpiar</button><button class="btn btn--sm btn--primary" type="button" id="detExport">' + IC.upload.replace('M17 8l-5-5-5 5M12 3v12', 'M7 10l5 5 5-5M12 15V3') + ' Excel</button></div>' +
      '</div>' +
      '<div class="det-chips" id="detChips"></div>' +
      '<div id="detSolo"></div>' +
      '<div class="ot-blue det-kpis" id="detKpis"></div>' +
      '<div class="ot-card det-card"><div class="det-tblwrap" id="detTabla"></div></div>';

    function pintar(animar) {
      var f = filtrarDetalle(evs), g = CALC.resumen(f);
      // Pedidos elegidos desde el Cálculo de la meta (Tiempos de entrega)
      var sb = q('#detSolo');
      if (sb) {
        sb.innerHTML = DET.solo ? '<div class="det-marca det-solo"><i>' + SV('<path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/>') + '</i><span>Mostrando solo <b>' + nf(DET.solo.n) + '</b> pedido' + (DET.solo.n === 1 ? '' : 's') + ': <b>' + esc(DET.solo.lbl) + '</b></span><button type="button" id="detSoloX">Ver todos</button></div>' : '';
        var sx = q('#detSoloX'); if (sx) sx.addEventListener('click', function () { DET.solo = null; pintar(false); });
      }
      // KPIs del filtro
      var faltan = faltanParaMeta(g, meta);
      var est = estadoMeta(g.pOtif, meta);
      q('#detKpis').innerHTML =
        kpi('box', 'Pedidos', '<span data-n="' + g.total + '">0</span>', nf(g.evaluados) + ' evaluados', null) +
        kpi('check', 'En tiempo y forma', '<span data-p="' + (g.pOtif == null ? '' : g.pOtif) + '">—</span>', faltan == null ? '—' : '<em class="st-meta ' + est.c + '"><i></i>' + (faltan === 0 ? 'Meta ' + pf(meta, 0) + ' cumplida' : nf(faltan) + ' para el ' + pf(meta, 0)) + '</em>', g.pOtif, true) +
        kpi('clock', 'A tiempo', '<span data-p="' + (g.pOt == null ? '' : g.pOt) + '">—</span>', nf(g.ot) + ' pedidos', g.pOt) +
        kpi('ok', 'Completos', '<span data-p="' + (g.pIn == null ? '' : g.pIn) + '">—</span>', nf(g.inf) + ' pedidos', g.pIn) +
        kpi('time', 'Tiempo habitual', jd(g.cicloMed), 'carga → entrega', null);
      qa('#detKpis .dk-bar i').forEach(function (b) { if (GS) gsap.fromTo(b, { width: '0%' }, { width: b.dataset.w + '%', duration: .9, ease: 'power3.out' }); else b.style.width = b.dataset.w + '%'; });
      pintarChips();
      qa('#detKpis [data-n]').forEach(function (n) { animCount(n, +n.dataset.n, function (v) { return nf(v); }, .6); });
      qa('#detKpis [data-p]').forEach(function (n) { if (n.dataset.p === '') { n.textContent = '—'; return; } animCount(n, +n.dataset.p, function (v) { return pf(v); }, .7); });
      // orden
      var key = ORDEN[DET.sort] || ORDEN.fecha;
      f.sort(function (a, b) { var x = key(a), y = key(b); if (x === Infinity || y === Infinity) return x === y ? 0 : x === Infinity ? 1 : -1; return (x < y ? -1 : x > y ? 1 : 0) * DET.dir; });   // sin dato, siempre al final
      var flechas = function (k) { return '<i class="srt' + (DET.sort === k ? (DET.dir > 0 ? ' asc' : ' desc') : '') + '"><b></b><b></b></i>'; };
      var th = function (k, t, cls) { return '<th class="sortable' + (cls ? ' ' + cls : '') + (DET.sort === k ? ' on' : '') + '" data-k="' + k + '"><span class="srt-k">' + t + flechas(k) + '</span></th>'; };
      var thDoble = '<th class="r srt-2"><span class="srt-k' + (DET.sort === 'ciclo' ? ' on' : '') + '" data-k="ciclo" title="Ordenar por tiempo">Tiempo' + flechas('ciclo') + '</span><em>/</em><span class="srt-k' + (DET.sort === 'plazo' ? ' on' : '') + '" data-k="plazo" title="Ordenar por plazo">Plazo' + flechas('plazo') + '</span></th>';
      var MK = DET.marca && DET.marca.n ? DET.marca.docs : null;
      if (MK) { var si = [], no = []; f.forEach(function (o) { (MK[o.p.doc_vtas] ? si : no).push(o); }); f = si.concat(no); }
      var vis = f.slice(0, DET.limit);
      q('#detTabla').innerHTML = !f.length ? '<div class="ot-soon" style="padding:50px">No hay pedidos con estos filtros.</div>' :
        '<table class="ot-tbl det-tbl"><thead><tr>' + th('pedido', 'Pedido') + th('fecha', 'Carga') + th('cliente', 'Cliente') + th('vendedor', 'Vendedor') + th('destino', 'Destino') +
          th('alm', 'Alm.') + th('entregas', 'Entregas', 'r') + th('articulos', 'Artículos', 'r') + '<th class="r">Etapas</th>' + thDoble + th('estado', 'Estado') + '</tr></thead><tbody>' +
        vis.map(function (o) {
          var p = o.p, tarde = o.ciclo != null && o.ciclo > o.sla;
          return '<tr data-doc="' + esc(p.doc_vtas) + '" tabindex="0"' + (MK && MK[p.doc_vtas] ? ' class="det-hl"' : '') + '><td class="b">' + esc(p.doc_vtas) + '</td><td>' + fechaHora(p.fecha_carga) + '</td>' +
            '<td class="cli" title="' + esc(p.cliente_nombre) + '">' + esc(p.cliente_nombre || p.cliente_cod || '—') + '</td>' +
            '<td class="ven" title="' + esc(p.vendedor_nombre) + '">' + esc(p.vendedor_nombre || '—') + '</td>' +
            '<td class="des" title="' + esc((p.region_nombre || '') + ' · ' + p.departamento) + '">' + esc(p.region_nombre || p.departamento) + '<small>' + esc(p.departamento) + '</small></td>' +
            '<td>' + esc(p.almacen || '—') + '</td>' +
            '<td class="r">' + nf(p.n_entregadas) + '/' + nf(p.n_entregas) + '</td>' +
            '<td class="r' + (p.n_completas < p.n_lineas ? ' warnt' : '') + '">' + nf(p.n_completas) + '/' + nf(p.n_lineas) + '</td>' + etapasCelda(p) +
            '<td class="r"><b class="' + (tarde ? 'badt' : '') + '">' + (o.ciclo == null ? '—' : tiempo(o.ciclo, true)) + '</b><small> de ' + plazo(o.sla) + '</small></td>' +
            '<td>' + estadoChip(o) + '</td></tr>';
        }).join('') + '</tbody></table>' +
        (f.length > vis.length ? '<div class="det-more"><button class="btn btn--sm" type="button" id="detMas">Mostrar 200 más</button><span>Mostrando ' + nf(vis.length) + ' de ' + nf(f.length) + '</span></div>' : '<div class="det-more"><span>' + nf(f.length) + ' pedidos</span></div>');
      qa('#detTabla [data-k]').forEach(function (h) {
        h.addEventListener('click', function (e) { e.stopPropagation(); var k = h.dataset.k; if (DET.sort === k) DET.dir = -DET.dir; else { DET.sort = k; DET.dir = 1; } pintar(false);
          var nuevo = q('#detTabla [data-k="' + k + '"] .srt'); if (GS && nuevo) gsap.fromTo(nuevo, { scale: .6 }, { scale: 1, duration: .3, ease: 'back.out(2.6)', clearProps: 'transform' }); });
      });
      qa('#detTabla tbody tr').forEach(function (tr) {
        var go = function () { var o = f.filter(function (x) { return x.p.doc_vtas === tr.dataset.doc; })[0]; if (o) abrirPedido(o); };
        tr.addEventListener('click', go);
        tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
      });
      var mas = q('#detMas'); if (mas) mas.addEventListener('click', function () { DET.limit += 200; pintar(false); });
      if (GS && animar !== false) { gsap.from(qa('#detTabla tbody tr').slice(0, 24), { opacity: 0, x: -8, duration: .3, stagger: .018, ease: 'power2.out', clearProps: 'transform,opacity' }); animarEtapas(q('#detTabla')); }
      // aviso + destello de las filas resaltadas (solo la primera vez que se llega)
      var tbl = q('#detTabla .det-tbl'), av = q('#detMarca');
      if (MK && tbl) {
        if (!av) { av = el('<div class="det-marca" id="detMarca"></div>'); q('#detTabla').insertBefore(av, tbl); }
        av.innerHTML = '<i>' + SV('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>') + '</i><span>Resaltados <b>' + nf(DET.marca.n) + '</b> pedido' + (DET.marca.n === 1 ? '' : 's') + (DET.marca.de ? ' de <b>' + esc(DET.marca.lugar) + '</b>' : DET.marca.soloMarca ? ' con <b>' + esc(DET.marca.lugar) + '</b>' : ' de <b>' + esc(tCase(DET.marca.vend)) + '</b> en <b>' + esc(DET.marca.lugar) + '</b>') + '</span><button type="button" id="detMarcaX">Quitar resaltado</button>';
        q('#detMarcaX').addEventListener('click', function () { DET.marca = null; pintar(false); });
        if (DET.marca.nuevo) {
          DET.marca.nuevo = false;
          var hl = qa('#detTabla tr.det-hl');
          if (GS && hl.length) {
            gsap.fromTo(av, { opacity: 0, y: -10, scale: .98 }, { opacity: 1, y: 0, scale: 1, duration: .5, delay: .2, ease: 'back.out(1.8)', clearProps: 'transform' });
            gsap.fromTo(q('i', av), { scale: 0, rotation: -30 }, { scale: 1, rotation: 0, duration: .5, delay: .35, ease: 'back.out(2.6)', clearProps: 'transform' });
            var vis = hl.slice(0, 16);
            gsap.fromTo(vis, { '--hl': 0 }, { '--hl': 1, duration: .6, stagger: .045, delay: .45, ease: 'power3.out' });
            gsap.fromTo(vis, { backgroundColor: '#BFDBFE' }, { backgroundColor: '#EEF5FC', duration: 1.4, stagger: .045, delay: .6, ease: 'power2.out', clearProps: 'backgroundColor' });
            gsap.from(qa('#detTabla tbody tr:not(.det-hl)').slice(0, 10), { opacity: .25, duration: .8, delay: .5, ease: 'power1.out', clearProps: 'opacity' });
          }
          if (hl[0]) setTimeout(function () { hl[0].scrollIntoView({ block: 'center', behavior: GS ? 'smooth' : 'auto' }); hl[0].focus({ preventScroll: true }); }, GS ? 500 : 0);
        }
      } else if (av) av.remove();
      EXPORT_DET = f;
    }
    var DK_ICO = {
      box: SV('<path d="M3.5 8L12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="M3.5 8L12 12.5 20.5 8M12 12.5v8"/>'),
      check: SV('<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>'),
      clock: SV('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
      ok: SV('<path d="M20 6L9 17l-5-5"/>'),
      time: SV('<path d="M5 22h14M5 2h14M17 22v-4.2a2 2 0 00-.6-1.4L12 12l-4.4 4.4a2 2 0 00-.6 1.4V22M7 2v4.2a2 2 0 00.6 1.4L12 12l4.4-4.4a2 2 0 00.6-1.4V2"/>')
    };
    // ico, etiqueta, valor, pie (texto o html), % para la barrita (null = sin barra), destacado
    function kpi(ico, l, v, pie, pct, dest) {
      var chipArriba = dest && String(pie).indexOf('<em') === 0;
      return '<div class="det-kpi' + (dest ? ' dest' : '') + '"><div class="dk-h"><i class="dk-ico">' + DK_ICO[ico] + '</i><span>' + esc(l) + '</span>' + (chipArriba ? pie : '') + '</div><b>' + v + '</b>' +
        (pct != null ? '<div class="dk-bar"><i data-w="' + Math.max(0, Math.min(100, pct)).toFixed(1) + '"></i>' + (dest ? '<em style="left:' + meta + '%"></em>' : '') + '</div>' : '') +
        (chipArriba ? '' : '<small>' + (String(pie).indexOf('<em') === 0 ? pie : esc(pie)) + '</small>') + '</div>';
    }
    // Chips de filtros activos (cada uno se quita con su ×)
    var CHIP_DEF = [['q', 'Buscar', '#detQ'], ['estado', 'Estado', '#detEstado'], ['zona', 'Zona', '#detZona'], ['depto', 'Departamento', '#detDepto'], ['ciu', 'Ciudad', '#detCiu'], ['vend', 'Vendedor', '#detVend'], ['cond', 'Condición', '#detCond']];
    function pintarChips() {
      var box = q('#detChips'); if (!box) return;
      var act = CHIP_DEF.filter(function (c) { return DET[c[0]]; });
      var previos = qa('.dc', box).map(function (x) { return x.dataset.k; });
      box.innerHTML = act.length ? act.map(function (c) {
        var el2 = q(c[2]), txt = DET[c[0]];
        if (el2 && el2.tagName === 'SELECT') {
          var nombres = String(DET[c[0]]).split(MSEP).map(function (v) { var o = Array.prototype.filter.call(el2.options, function (x) { return x.value === v; })[0]; return o ? o.text.replace(/\s*\(\d[\d.]*\)$/, '') : v; });
          txt = nombres.length > 2 ? nombres.slice(0, 2).join(', ') + ' +' + (nombres.length - 2) : nombres.join(', ');
        }
        return '<span class="dc" data-k="' + c[0] + '"><b>' + c[1] + ':</b> ' + esc(c[0] === 'q' ? '“' + txt + '”' : txt) + '<button type="button" aria-label="Quitar filtro">' + SV('<path d="M18 6L6 18M6 6l12 12"/>') + '</button></span>';
      }).join('') + (act.length > 1 ? '<button type="button" class="dc-all">Limpiar todo</button>' : '') : '';
      box.classList.toggle('on', act.length > 0);
      if (GS) gsap.from(qa('.dc', box).filter(function (x) { return previos.indexOf(x.dataset.k) < 0; }), { scale: .6, opacity: 0, duration: .32, ease: 'back.out(2.2)', clearProps: 'transform,opacity' });
      qa('.dc button', box).forEach(function (b) {
        b.addEventListener('click', function () {
          var k = b.parentNode.dataset.k, c = CHIP_DEF.filter(function (x) { return x[0] === k; })[0], inp = q(c[2]);
          var quitar = function () {
            if (!inp) return;
            inp.value = ''; inp._multi = null;
            inp.dispatchEvent(new Event(inp.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
            if (k === 'q') { DET.q = ''; DET.limit = 200; pintar(); }
          };
          if (GS) gsap.to(b.parentNode, { scale: .6, opacity: 0, duration: .18, ease: 'power2.in', onComplete: quitar }); else quitar();
        });
      });
      var all = q('.dc-all', box); if (all) all.addEventListener('click', function () { var lb = q('#detLimpiar'); if (lb) lb.click(); });
    }

    var tmr;
    q('#detQ').addEventListener('input', function (e) { clearTimeout(tmr); tmr = setTimeout(function () { DET.q = e.target.value; DET.limit = 200; pintar(); }, 180); });
    [['detEstado', 'estado'], ['detZona', 'zona'], ['detDepto', 'depto'], ['detCiu', 'ciu'], ['detVend', 'vend'], ['detCond', 'cond']].forEach(function (x) {
      q('#' + x[0]).addEventListener('change', function (e) { DET[x[1]] = valorFiltro(e.target); DET.limit = 200; e.target.classList.toggle('on', !!DET[x[1]]); pintar(); });
      if (DET[x[1]]) q('#' + x[0]).classList.add('on');
    });
    q('#detLimpiar').addEventListener('click', function () { DET.q = DET.estado = DET.zona = DET.depto = DET.vend = DET.cond = DET.ciu = ''; DET.limit = 200; DET.marca = null; DET.solo = null; renderDetalle(body, false); mejorarFiltros(body); });
    q('#detExport').addEventListener('click', exportarDetalle);
    pintar();
    if (GS && entrada !== false) {
      gsap.from('#detFilters', { opacity: 0, y: 10, duration: .4, ease: 'power2.out', clearProps: 'transform,opacity' });
      gsap.from('#detKpis', { opacity: 0, y: 14, duration: .45, delay: .05, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from('#detKpis .det-kpi', { opacity: 0, y: 10, duration: .38, stagger: .06, delay: .12, ease: 'power2.out', clearProps: 'transform,opacity' });
      gsap.from('#detKpis .dk-ico', { scale: 0, rotate: -20, duration: .45, stagger: .06, delay: .2, ease: 'back.out(2.4)', clearProps: 'transform' });
      gsap.from('.det-card', { opacity: 0, y: 16, duration: .45, delay: .12, ease: 'power3.out', clearProps: 'transform,opacity' });
    }
  }
  var EXPORT_DET = [];
  async function exportarDetalle() {
    try {
      var X = await cargarXLSX();
      var aoa = [['Pedido', 'Fecha carga', 'Cliente', 'Vendedor', 'Ciudad', 'Departamento', 'Zona', 'Almacén', 'Condición envío', 'Entregas registradas', 'Entregas', 'Artículos completos', 'Artículos', 'Tiempo (días hábiles)', 'Plazo (días hábiles)', 'A tiempo', 'Completo', 'Estado', 'Monto pedido (Gs)']];
      EXPORT_DET.forEach(function (o) {
        var p = o.p, e = ESTADOS.filter(function (x) { return x[0] === estadoDe(o); })[0];
        aoa.push([p.doc_vtas, fechaHora(p.fecha_carga), p.cliente_nombre || p.cliente_cod || '', p.vendedor_nombre || '', p.region_nombre || '', p.departamento, p.zona, p.almacen || '', p.cond_exp || '',
          p.n_entregadas, p.n_entregas, p.n_completas, p.n_lineas, o.ciclo == null ? '' : Math.round(o.ciclo * 100) / 100, o.sla,
          o.estado === 'evaluado' ? (o.ot ? 'Sí' : 'No') : '', o.estado === 'sin_despacho' ? '' : (o.inf ? 'Sí' : 'No'), e[1], +p.monto_pedido || 0]);
      });
      var wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [12, 12, 32, 22, 18, 14, 9, 8, 9, 10, 8, 10, 8, 10, 10, 8, 9, 24, 14].map(function (w) { return { wch: w }; });
      X.utils.book_append_sheet(wb, ws, 'Pedidos');
      X.writeFile(wb, 'pedidos_otif_' + CUR + '.xlsx');
      toast('Excel descargado · ' + nf(EXPORT_DET.length) + ' pedidos');
    } catch (err) { console.error(err); toast('No se pudo exportar', true); }
  }

  /* ── Panel lateral del pedido: línea de tiempo + entregas + artículos ── */
  async function abrirPedido(o) {
    var p = o.p;
    var bd = el('<div class="dw-bd"><aside class="dw" role="dialog" aria-label="Pedido ' + esc(p.doc_vtas) + '">' +
      '<div class="dw-hd"><div class="dw-hd__t"><div class="dw-k">Pedido</div><h3>' + esc(p.doc_vtas) + '</h3><div class="dw-cli">' + esc(p.cliente_nombre || p.cliente_cod || '') + '</div></div>' +
        '<div class="dw-kpis">' +
          '<div><span>Tiempo total</span><b class="' + (o.ciclo == null ? '' : o.ot ? 'ok' : 'bad') + '">' + (o.ciclo == null ? '—' : tiempo(o.ciclo, true)) + '</b></div>' +
          '<div><span>Plazo</span><b>' + plazo(o.sla) + '</b></div>' +
          '<div><span>Artículos</span><b>' + nf(p.n_completas) + '/' + nf(p.n_lineas) + '</b></div>' +
          '<div><span>Monto</span><b>' + gs(p.monto_pedido) + '</b></div>' +
        '</div>' +
        '<button class="modal-x" type="button" aria-label="Cerrar"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button></div>' +
      '<div class="dw-body"><div class="dw-top">' + estadoChip(o) +
        '<span class="dw-tag">' + SV('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>') + esc(tCase(p.region_nombre || p.departamento)) + ' · ' + esc(p.zona) + '</span>' +
        '<span class="dw-tag">' + SV('<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.7 3.6-5.6 7-5.6s6.2 1.9 7 5.6"/>') + esc(p.vendedor_nombre || '—') + '</span>' +
        '<span class="dw-tag">' + STG_ICO.tra + 'Cond. ' + esc(p.cond_exp || '—') + ' · ' + esc(COND_TXT[p.cond_exp] || '') + '</span></div>' +
        (o.ciclo != null ? '<div class="dw-plazo"><div class="dw-plazo__hd"><span>Ciclo carga → ' + (o.retiro ? 'factura (retira el cliente)' : o.primera ? '1ª entrega (el resto llegó después)' : 'entrega') + '</span><b class="' + (o.ot ? 'okt' : 'badt') + '">' + tiempo(o.ciclo) + '</b></div>' +
          '<div class="dw-plazo__bar"><span style="background:' + (o.ot ? '#16a34a' : '#dc2626') + '" data-w="' + Math.min(100, o.ciclo / Math.max(o.sla * 1.6, o.ciclo) * 100).toFixed(1) + '"></span><em style="left:' + (o.sla / Math.max(o.sla * 1.6, o.ciclo) * 100).toFixed(1) + '%"><i>Plazo ' + plazo(o.sla) + '</i></em></div></div>' : '') +
        '<section class="dw-card"><div class="dw-sec">' + SV('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>') + 'Línea de tiempo</div><div class="tl" id="dwTl"><div class="ot-loading" style="padding:24px"><div class="ot-loading__ring"></div></div></div></section>' +
        '<section class="dw-card"><div class="dw-sec">' + STG_ICO.tra + 'Entregas</div><div id="dwEnt"></div></section>' +
        '<section class="dw-card"><div class="dw-sec">' + STG_ICO.pre + 'Artículos</div><div id="dwLin"></div></section>' +
      '</div></aside></div>');
    document.body.appendChild(bd);
    var dw = q('.dw', bd);
    function cerrar() {
      if (!GS) { bd.remove(); return; }
      gsap.to(dw, { x: 40, opacity: 0, scale: .985, duration: .22, ease: 'power2.in', overwrite: true });
      gsap.to(bd, { opacity: 0, duration: .24, ease: 'power1.in', onComplete: function () { bd.remove(); } });
    }
    q('.modal-x', bd).addEventListener('click', cerrar);
    bd.addEventListener('click', function (e) { if (e.target === bd) cerrar(); });
    document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { cerrar(); document.removeEventListener('keydown', k); } });
    if (GS) {
      gsap.fromTo(bd, { opacity: 0 }, { opacity: 1, duration: .22, ease: 'power1.out' });
      gsap.fromTo(dw, { x: 48, opacity: 0, scale: .985 }, { x: 0, opacity: 1, scale: 1, duration: .45, ease: 'expo.out', clearProps: 'transform,opacity' });
      gsap.from(qa('.dw-kpis > div', bd), { opacity: 0, y: 8, duration: .35, stagger: .06, delay: .2, ease: 'power2.out', clearProps: 'transform,opacity' });
      gsap.from(qa('.dw-card', bd), { opacity: 0, y: 14, duration: .4, stagger: .08, delay: .3, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from(qa('.dw-top > *', bd), { opacity: 0, y: 6, duration: .3, stagger: .05, delay: .25, ease: 'power2.out', clearProps: 'transform,opacity' });
      var pb = q('.dw-plazo__bar span', bd); if (pb) gsap.fromTo(pb, { width: '0%' }, { width: pb.dataset.w + '%', duration: .9, delay: .35, ease: 'power3.out' });
    } else { var pb2 = q('.dw-plazo__bar span', bd); if (pb2) pb2.style.width = pb2.dataset.w + '%'; }

    try {
      var r = await Promise.all([
        DB.from('otif_entregas').select('entrega,almacen,ult_etapa,etapa_desc,ts_creacion,ts_control,ts_empaque,ts_factura,nro_factura,ts_transporte,transporte,usuario_transp,ts_entrega,usuario_entrega').eq('doc_vtas', p.doc_vtas).order('entrega'),
        DB.from('otif_lineas').select('pos,entrega,material,unidad,cant_pedida,cant_entregada,cant_facturada,motivo_rechazo').eq('doc_vtas', p.doc_vtas).order('pos')
      ]);
      if (r[0].error) throw r[0].error; if (r[1].error) throw r[1].error;
      var ents = r[0].data, lins = r[1].data;
      var mats = Array.from(new Set(lins.map(function (l) { return l.material; }).filter(Boolean)));
      var desc = new Map();
      if (mats.length) { var md = await DB.from('otif_materiales').select('material,descripcion').in('material', mats); if (!md.error) md.data.forEach(function (m) { desc.set(m.material, m.descripcion); }); }

      // línea de tiempo (primera vez que ocurre cada etapa; entrega = la última)
      var minOf = function (k) { var v = ents.map(function (e) { return e[k]; }).filter(Boolean).sort(); return v[0] || null; };
      var maxOf = function (k) { var v = ents.map(function (e) { return e[k]; }).filter(Boolean).sort(); return v.length === ents.length && v.length ? v[v.length - 1] : null; };
      // Con "1ª entrega" el último hito es la PRIMERA llegada (la que mide el plazo); si no, la última
      var priEnt = !!(o && o.primera), ultEnt = maxOf('ts_entrega'), finEnt = priEnt ? minOf('ts_entrega') : ultEnt;
      var hitos = [['Pedido cargado', p.fecha_carga], ['Entrega creada', minOf('ts_creacion')], ['Control', minOf('ts_control')], ['Empaque', minOf('ts_empaque')], ['Factura', minOf('ts_factura')], ['Sale en transporte', minOf('ts_transporte')], [priEnt ? '1ª entrega al cliente' : 'Entregado al cliente', finEnt]];
      var prev = null;
      var TL_ICO = [STG_ICO.lib, STG_ICO.pre, SV('<path d="M9 11l2.5 2.5L16 9"/><rect x="4" y="4" width="16" height="16" rx="3"/>'), SV('<path d="M3.5 8L12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="M3.5 8L12 12.5 20.5 8M8 5.8l8.5 4.6"/>'), STG_ICO.fac, STG_ICO.tra, SV('<path d="M20 6L9 17l-5-5"/>')];
      var ultimo = -1; hitos.forEach(function (h, i) { if (h[1]) ultimo = i; });
      var el2 = q('#dwTl', bd); el2.className = 'tl2 tl3';
      el2.innerHTML = hitos.map(function (h, i) {
        var dlt = '';
        if (h[1] && prev) {
          var j = CALC.jornadas(CALC.aMin(prev), CALC.aMin(h[1]));
          // Solo el tramo transporte → entrega muestra el plazo del pedido (mismo SLA de Capital/Interior/departamento)
          if (i === 6 && hitos[5][1] && o && o.sla != null) {
            // Reparto = salida → llegada de la MISMA entrega. Con varias entregas, se toma el viaje más largo
            // (antes: primera salida → última llegada, que sumaba la espera de las entregas que salieron después)
            var viajes = ents.filter(function (e) { return e.ts_transporte && e.ts_entrega && (!priEnt || e.ts_entrega === finEnt); }).map(function (e) { return { e: e.entrega, j: CALC.jornadas(CALC.aMin(e.ts_transporte), CALC.aMin(e.ts_entrega)) }; });
            var largo = viajes.sort(function (a2, b2) { return b2.j - a2.j; })[0];
            var jr = largo ? largo.j : j, fuera = jr > o.sla + 1e-9;
            var tit = (viajes.length > 1 ? viajes.length + ' entregas · viaje más largo ' + tiempo(jr, true) + ' (entrega ' + largo.e + ')' : 'Reparto: ' + tiempo(jr, true)) + ' · plazo del pedido ' + plazo(o.sla) + ' (' + (o.p.zona || '') + (o.p.departamento ? ' · ' + o.p.departamento : '') + ')';
            dlt = '<span class="tl-d tl-d--sla ' + (fuera ? 'bad' : 'ok') + '" title="' + esc(tit) + '">+' + tiempo(jr, true) + '<em>plazo ' + plazo(o.sla) + '</em></span>';
          } else dlt = '<span class="tl-d">+' + tiempo(j, true) + '</span>';
        }
        if (h[1]) prev = h[1];
        var est = h[1] ? (i === hitos.length - 1 ? ' on fin' : ' on') : (i < ultimo ? ' skip' : '');
        var sub = h[1] ? fechaHora(h[1]) : i < ultimo ? '<span title="La etapa no quedó registrada en SAP">Sin registro</span>' : 'Pendiente';
        return '<div class="tl2-it' + est + (i < ultimo ? ' pasa' : '') + (i > 0 && i <= ultimo ? ' llega' : '') + '"><div class="tl2-ic">' + TL_ICO[i] + '</div><div class="tl2-tx"><b>' + esc(h[0]) + '</b><small>' + sub + '</small></div>' + dlt + '</div>';
      }).join('');
      // Pedido en varias entregas: deja a la vista cuándo llegó la primera y cuándo la última
      var llegadas = ents.filter(function (e) { return e.ts_entrega; }).sort(function (a2, b2) { return a2.ts_entrega < b2.ts_entrega ? -1 : 1; });
      if (llegadas.length > 1 && llegadas[0].ts_entrega !== llegadas[llegadas.length - 1].ts_entrega) {
        var ul = llegadas[llegadas.length - 1];
        el2.insertAdjacentHTML('afterend', '<div class="tl-nota">' + SV('<circle cx="12" cy="12" r="8.5"/><path d="M12 8v4M12 16h.01"/>') + '<span><b>' + llegadas.length + ' entregas.</b> La 1ª llegó el ' + fechaHora(llegadas[0].ts_entrega) + '; la última (' + esc(ul.entrega) + (ul.ts_creacion ? ', creada el ' + fechaHora(ul.ts_creacion) : '') + ') el ' + fechaHora(ul.ts_entrega) + '. ' +
          (priEnt ? 'El plazo se mide con la 1ª; lo que llegó después cuenta como incompleto.' : 'El plazo se mide con la última.') + '</span></div>');
      }
      q('#dwEnt', bd).innerHTML = '<table class="ot-tbl dw-tbl"><thead><tr><th>Entrega</th><th>Alm.</th><th>Etapa</th><th>Chofer</th><th>Entregado</th></tr></thead><tbody>' +
        ents.map(function (e) { return '<tr><td class="b">' + esc(e.entrega) + '</td><td>' + esc(e.almacen || '—') + '</td><td>' + etapaChip(e) + '</td><td>' + esc(e.usuario_transp || '—') + '</td><td>' + fechaHora(e.ts_entrega) + '</td></tr>'; }).join('') +
        (ents.length ? '' : '<tr><td colspan="5" class="mute">Ninguna entrega: el pedido no se despachó.</td></tr>') + '</tbody></table>';
      q('#dwLin', bd).innerHTML = '<table class="ot-tbl dw-tbl"><thead><tr><th>Pos</th><th>Artículo</th><th class="r">Pedido</th><th class="r">Fact.</th><th class="c">Entregado</th></tr></thead><tbody>' +
        lins.map(function (l) {
          var ok = l.entrega && l.cant_facturada >= l.cant_pedida;
          return '<tr><td>' + l.pos + '</td><td class="art" title="' + esc(desc.get(l.material) || '') + '"><b>' + esc(desc.get(l.material) || l.material) + '</b><small>' + esc(l.material) + (!l.entrega ? ' · ' + esc(motivoTxt(l.motivo_rechazo)) : '') + '</small></td>' +
            '<td class="r">' + nf(l.cant_pedida, l.cant_pedida % 1 ? 2 : 0) + '</td><td class="r">' + nf(l.cant_facturada, l.cant_facturada % 1 ? 2 : 0) + '</td><td class="c">' + (ok
              ? '<span class="ent-ok" title="Entregado completo">' + SV('<path d="M20 6L9 17l-5-5"/>') + '</span>'
              : '<span class="ent-no" title="' + (l.cant_facturada > 0 ? 'Entrega parcial' : 'No entregado') + '">' + SV('<path d="M18 6L6 18M6 6l12 12"/>') + '</span>' + (l.cant_facturada > 0 ? '<small class="ent-f">faltan ' + nf(l.cant_pedida - l.cant_facturada, (l.cant_pedida - l.cant_facturada) % 1 ? 2 : 0) + '</small>' : '')) + '</td></tr>';
        }).join('') + '</tbody></table>';
      if (GS) {
        gsap.from(qa('.tl2-it', bd), { opacity: 0, x: -10, duration: .35, stagger: .06, ease: 'power2.out', clearProps: 'transform,opacity' });
        gsap.from(qa('.tl2-it.on .tl2-ic', bd), { scale: .4, duration: .45, stagger: .06, delay: .1, ease: 'back.out(2.2)', clearProps: 'transform' });
        gsap.from(qa('.ent-ok, .ent-no', bd).slice(0, 40), { scale: 0, duration: .35, stagger: .02, delay: .35, ease: 'back.out(2.4)', clearProps: 'transform' });
        gsap.from(qa('#dwEnt tbody tr, #dwLin tbody tr', bd).slice(0, 30), { opacity: 0, y: 6, duration: .28, stagger: .02, delay: .2, ease: 'power2.out', clearProps: 'transform,opacity' });
      }
    } catch (err) { console.error(err); q('#dwTl', bd).innerHTML = '<div class="ot-soon" style="padding:20px">No se pudo traer el detalle.</div>'; }
  }

  /* ── Navegación ── */
  function setNav(v) {
    qa('[data-nav]').forEach(function (b) {
      var on = b.dataset.nav === v, was = b.classList.contains('is-active');
      b.classList.toggle('is-active', on);
      if (on && !was && GS) { var ic = b.querySelector('.nav-btn__ico'); if (ic) gsap.fromTo(ic, { scale: .7 }, { scale: 1, duration: .4, ease: 'back.out(2.2)', clearProps: 'transform' }); }
    });
  }
  function ir(v) {
    var cambio = VIEW !== v;
    if (VIEW === 'detalle' && v !== 'detalle') { DET.marca = null; DET.solo = null; }
    // Al volver a Zonas desde otro apartado: arranca limpia (país completo, sin selección ni vista especial)
    if (v === 'zonas' && cambio) { ZN.deps = []; ZN.dist = null; ZN._pendDist = null; ZN.abierto = null; ZN.sel = null; ZN.lente = 'red'; ZN.orden = 'faltan'; ZN.dtab = 'dist'; }
    VIEW = v; setNav(v);
    var body = q('#otBody');
    if (!body) { renderShell(); return; }
    if (!GS || !cambio) { renderPagina(true); return; }
    gsap.killTweensOf(body);
    gsap.to(body, { opacity: 0, y: 8, duration: .18, ease: 'power2.in', onComplete: function () {
      q('#stage').scrollTop = 0;
      renderPagina(true);
      gsap.fromTo(body, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .4, ease: 'power3.out', clearProps: 'transform,opacity' });
    } });
  }

  /* ── Filtros y buscadores con diseño unificado ──
     · Opciones (.zn-sort): pastilla blanca que se desliza al elegir.
     · Buscadores (.ot-search): botón × para borrar, con animación.
     · Listas del Detalle: resaltado al cambiar y "Limpiar (n)". */
  function moverSegPill(c, animar) {
    if (!c) return;
    var pill = q('.zn-sort__pill', c);
    if (!pill) { c.insertAdjacentHTML('afterbegin', '<span class="zn-sort__pill"></span>'); pill = q('.zn-sort__pill', c); animar = false; }
    var b = q('button.on', c);
    if (!b) { pill.style.opacity = 0; return; }
    var to = { x: b.offsetLeft - 3, width: b.offsetWidth, opacity: 1 };
    if (GS && animar) gsap.to(pill, { x: to.x, width: to.width, opacity: 1, duration: .42, ease: 'back.out(1.5)' });
    else { pill.style.transform = 'translateX(' + to.x + 'px)'; pill.style.width = to.width + 'px'; pill.style.opacity = 1; }
  }
  function mejorarFiltros(root) {
    root = root || document;
    qa('.zn-sort', root).forEach(function (c) { moverSegPill(c, false); });
    qa('.ot-search', root).forEach(function (box) {
      if (box.dataset.ok) return; box.dataset.ok = '1';
      var inp = q('input', box); if (!inp) return;
      var x = el('<button type="button" class="ot-search__x" aria-label="Borrar búsqueda" hidden>' + SV('<path d="M18 6L6 18M6 6l12 12"/>') + '</button>');
      box.appendChild(x);
      var sync = function () {
        var tiene = !!inp.value;
        if (tiene && x.hidden) { x.hidden = false; if (GS) gsap.fromTo(x, { scale: .4, opacity: 0 }, { scale: 1, opacity: 1, duration: .3, ease: 'back.out(2.6)' }); }
        else if (!tiene && !x.hidden) { if (GS) gsap.to(x, { scale: .4, opacity: 0, duration: .15, onComplete: function () { x.hidden = true; } }); else x.hidden = true; }
        box.classList.toggle('has', tiene);
      };
      inp.addEventListener('input', sync);
      x.addEventListener('click', function () { inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.focus(); if (GS) gsap.fromTo(box, { x: -4 }, { x: 0, duration: .4, ease: 'elastic.out(1,.4)', clearProps: 'transform' }); });
      sync();
    });
    qa('.det-fld select', root).forEach(ddMejorar);
    var df = q('#detFilters', root);
    if (df) contarFiltros(df);
  }
  /* ── Desplegable con buscador (reemplaza visualmente al <select> nativo,
        que sigue por detrás: los filtros existentes no cambian) ── */
  function ddMejorar(sel) {
    if (sel.dataset.dd) return; sel.dataset.dd = '1';
    sel.classList.add('dd-native');
    if (sel.dataset.multi) sel._multi = sel.dataset.multi.split(MSEP);
    var lbl = sel.dataset.lbl || '';
    var btn = el('<button type="button" class="dd-btn" aria-haspopup="listbox"><span></span><em class="dd-n" hidden></em>' + SV('<path d="M6 9l6 6 6-6"/>') + '</button>');
    sel.parentNode.insertBefore(btn, sel.nextSibling);
    var OPTS = Array.prototype.slice.call(sel.options).filter(function (o) { return o.value; }).map(function (o) { var m = o.text.match(/\((\d[\d.]*)\)$/); return { v: o.value, t: o.text.replace(/\s*\(\d[\d.]*\)$/, ''), n: m ? m[1] : '' }; });
    function elegidos() { var v = valorFiltro(sel); return v ? v.split(MSEP) : []; }
    function nombre(v) { var o = OPTS.filter(function (x) { return x.v === v; })[0]; return o ? o.t : v; }
    function sync() {
      var e = elegidos(), sp = q('span', btn), n = q('.dd-n', btn);
      sp.textContent = !e.length ? 'Todos' : nombre(e[0]);
      n.hidden = e.length < 2; n.textContent = '+' + (e.length - 1);
      btn.classList.toggle('on', e.length > 0);
      btn.title = e.length ? e.map(nombre).join(', ') : 'Todos';
    }
    function aplicar(lista) {
      sel._multi = lista.length > 1 ? lista.slice() : null;
      sel.value = lista.length === 1 ? lista[0] : '';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    sync();
    sel.addEventListener('change', sync);
    btn.addEventListener('click', function (e) {
      e.stopPropagation(); e.preventDefault();
      var abierto = q('.dd-pop', sel.parentNode);
      qa('.dd-pop').forEach(function (p) { p._cerrar && p._cerrar(); });
      if (abierto) return;
      var conBuscar = OPTS.length > 6;
      var pop = el('<div class="dd-pop dd-pop--m" role="listbox" aria-multiselectable="true">' +
        '<div class="dd-hd"><b>' + esc(lbl) + '</b><span class="dd-cnt"></span></div>' +
        (conBuscar ? '<div class="dd-q">' + SV('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>') + '<input type="text" placeholder="Buscar ' + esc(lbl.toLowerCase()) + '…"/></div>' : '') +
        '<div class="dd-list"></div><div class="dd-empty" hidden>Sin resultados</div>' +
        '<div class="dd-ft"><button type="button" class="dd-clr">Limpiar</button><button type="button" class="dd-ok">Listo</button></div></div>');
      sel.parentNode.appendChild(pop);
      pop.addEventListener('click', function (ev) { ev.stopPropagation(); ev.preventDefault(); });   // que el <label> no reenvíe clics
      btn.classList.add('open'); btn.setAttribute('aria-expanded', 'true');
      var list = q('.dd-list', pop), inp = q('input', pop), vacio = q('.dd-empty', pop), cnt = q('.dd-cnt', pop);
      function contar() { var n = elegidos().length; cnt.textContent = n ? n + (n === 1 ? ' elegido' : ' elegidos') : 'Todos'; cnt.classList.toggle('on', n > 0); }
      function pintar(t) {
        t = (t || '').toLowerCase().trim();
        var sel2 = elegidos(), vis = OPTS.filter(function (o) { return !t || o.t.toLowerCase().indexOf(t) >= 0; });
        list.innerHTML = vis.map(function (o) { var on = sel2.indexOf(o.v) >= 0; return '<button type="button" class="dd-o' + (on ? ' on' : '') + '" data-v="' + esc(o.v) + '" role="option" aria-selected="' + on + '"><i class="dd-ck">' + SV('<path d="M20 6L9 17l-5-5"/>') + '</i><span>' + esc(o.t) + '</span>' + (o.n ? '<em>' + o.n + '</em>' : '') + '</button>'; }).join('');
        vacio.hidden = vis.length > 0;
        qa('.dd-o', list).forEach(function (b2) {
          b2.addEventListener('click', function () {
            var l = elegidos(), i = l.indexOf(b2.dataset.v);
            if (i >= 0) l.splice(i, 1); else l.push(b2.dataset.v);
            b2.classList.toggle('on', i < 0); b2.setAttribute('aria-selected', i < 0);
            if (GS) gsap.fromTo(q('.dd-ck', b2), { scale: .5 }, { scale: 1, duration: .3, ease: 'back.out(3)', clearProps: 'transform' });
            aplicar(l); contar();
          });
        });
      }
      function cerrar() {
        document.removeEventListener('click', fuera); document.removeEventListener('keydown', tecla);
        btn.classList.remove('open'); btn.setAttribute('aria-expanded', 'false');
        pop._cerrar = null;
        if (GS) gsap.to(pop, { opacity: 0, y: -6, scale: .98, duration: .14, ease: 'power1.in', onComplete: function () { pop.remove(); } }); else pop.remove();
      }
      function fuera(ev) { if (!pop.contains(ev.target) && ev.target !== btn && !btn.contains(ev.target)) cerrar(); }
      function tecla(ev) {
        if (ev.key === 'Escape') cerrar();
        if (ev.key === 'Enter' && inp && document.activeElement === inp) { var f2 = q('.dd-o', list); if (f2) f2.click(); }
      }
      q('.dd-clr', pop).addEventListener('click', function () { aplicar([]); pintar(inp ? inp.value : ''); contar(); });
      q('.dd-ok', pop).addEventListener('click', cerrar);
      pop._cerrar = cerrar;
      pintar(''); contar();
      if (inp) { inp.addEventListener('input', function () { pintar(inp.value); }); setTimeout(function () { inp.focus(); }, 30); }
      if (GS) {
        gsap.fromTo(pop, { opacity: 0, y: -8, scale: .97, transformOrigin: '50% 0%' }, { opacity: 1, y: 0, scale: 1, duration: .26, ease: 'back.out(1.6)', clearProps: 'transform' });
        gsap.from(qa('.dd-o', list).slice(0, 12), { opacity: 0, x: -6, duration: .2, stagger: .015, ease: 'power2.out', clearProps: 'transform,opacity' });
      }
      setTimeout(function () { document.addEventListener('click', fuera); document.addEventListener('keydown', tecla); }, 0);
    });
  }

  function contarFiltros(df) {
    var n = qa('select', df).filter(function (s2) { return valorFiltro(s2); }).length + (q('#detQ', df) && q('#detQ', df).value ? 1 : 0);
    var b = q('#detLimpiar', df); if (!b) return;
    b.textContent = n ? 'Limpiar (' + n + ')' : 'Limpiar';
    b.classList.toggle('has', !!n);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.zn-sort button');
    if (b) setTimeout(function () { moverSegPill(b.parentNode, true); }, 0);
  });
  document.addEventListener('change', function (e) {
    var sel = e.target.closest && e.target.closest('.det-fld select');
    if (!sel) return;
    var df = q('#detFilters'); if (df) contarFiltros(df);
  });
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'detQ') { var df = q('#detFilters'); if (df) contarFiltros(df); } });
  window.addEventListener('resize', function () { qa('.zn-sort').forEach(function (c) { moverSegPill(c, false); }); });

  /* Aparición al bajar: lo que está fuera de la vista se anima cuando llega */
  var _revealObs = null;
  function revelarAlBajar() {
    if (!GS || !window.IntersectionObserver) return;
    var st = q('#stage'); if (!st) return;
    if (_revealObs) _revealObs.disconnect();
    var limite = st.getBoundingClientRect().bottom;
    var els = qa('#otBody .ot-card, #otBody .ot-tile, #otBody .ot-blue').filter(function (e) { return e.getBoundingClientRect().top > limite - 20; });
    if (!els.length) return;
    _revealObs = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) {
        if (!en.isIntersecting) return;
        _revealObs.unobserve(en.target);
        gsap.to(en.target, { opacity: 1, y: 0, duration: .6, ease: 'power3.out', clearProps: 'transform,opacity' });
        crecer(qa('[data-w]', en.target), { delay: .1, stagger: .03 });
      });
    }, { root: st, threshold: .12 });
    els.forEach(function (e) { gsap.killTweensOf(e); gsap.set(e, { opacity: 0, y: 28 }); _revealObs.observe(e); });
  }

  async function irTodos() {
    TODOS = true;
    var cur = q('#mnCur'); if (cur) { cur.textContent = periodoLbl(); if (GS) gsap.fromTo(cur, { y: 8, opacity: .2 }, { y: 0, opacity: 1, duration: .3, ease: 'power2.out', clearProps: 'transform,opacity' }); }
    var faltan = MONTHS.some(function (m) { return !MCACHE[m]; });
    if (!faltan) { conCarga(function () { armarTodos(); renderShell(); }); return; }
    var ld = loaderMes('Todos los meses');
    try { await cargarMes(ld.ir); await ld.fin(); renderShell(); ld.salir(); }
    catch (e) { console.error(e); ld.salir(); toast('No se pudieron cargar todos los meses', true); }
  }
  async function irMes(ym, dir) {
    TODOS = false;
    CUR = ym; DET.solo = null;   // los pedidos elegidos eran de otro mes
    var cur = q('#mnCur'); if (cur) { cur.textContent = periodoLbl(); if (GS) gsap.fromTo(cur, { y: dir > 0 ? 8 : -8, opacity: .2 }, { y: 0, opacity: 1, duration: .3, ease: 'power2.out', clearProps: 'transform,opacity' }); }
    if (MCACHE[ym]) { await cargarMes(); renderShell(); return; }
    var ld = loaderMes(mesLbl(ym));
    try { await cargarMes(ld.ir); await ld.fin(); renderShell(); ld.salir(); }
    catch (e) { console.error(e); ld.salir(); toast('No se pudo cargar el mes', true); }
  }

  /* Loader redondo al cambiar de mes: anillo azul 0→100 % sobre el contenido */
  function loaderMes(lbl) {
    var R = 46, C = 2 * Math.PI * R, t0 = Date.now(), host = q('#otBody') || document.body, rc = host.getBoundingClientRect();
    var ov = el('<div class="mload" role="status" aria-live="polite"><div class="mload__c">' +
      '<div class="mload__ring"><svg viewBox="0 0 112 112"><circle class="halo" cx="56" cy="56" r="54"/><circle class="bg" cx="56" cy="56" r="' + R + '"/><circle class="fg" cx="56" cy="56" r="' + R + '" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + C.toFixed(2) + '"/></svg>' +
      '<div class="mload__pct"><span>0</span><small>%</small></div></div>' +
      '<div class="mload__t">Cargando pedidos</div><div class="mload__s">' + esc(lbl) + '</div></div></div>');
    ov.style.left = rc.left + 'px'; ov.style.top = rc.top + 'px'; ov.style.width = rc.width + 'px'; ov.style.height = rc.height + 'px';
    document.body.appendChild(ov);
    var card = q('.mload__c', ov), fg = q('.fg', ov), num = q('.mload__pct span', ov), halo = q('.halo', ov), st = { v: 0 }, obj = 0, tw = null, giro = null;
    var dibujar = function () { fg.setAttribute('stroke-dashoffset', (C * (1 - st.v / 100)).toFixed(2)); num.textContent = Math.round(st.v); };
    var ir = function (p, dur) {
      obj = Math.max(obj, Math.min(100, p));
      if (!GS) { st.v = obj; dibujar(); return; }
      if (tw) tw.kill();
      tw = gsap.to(st, { v: obj, duration: dur || .45, ease: 'power2.out', onUpdate: dibujar });
    };
    if (GS) {
      gsap.fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .22, ease: 'power1.out' });
      gsap.fromTo(card, { opacity: 0, scale: .82, y: 10 }, { opacity: 1, scale: 1, y: 0, duration: .45, ease: 'back.out(1.8)' });
      gsap.set(halo, { transformOrigin: '50% 50%' });
      giro = gsap.to(halo, { rotation: 360, duration: 6, ease: 'none', repeat: -1 });
      gsap.from(qa('.mload__t, .mload__s', ov), { opacity: 0, y: 6, duration: .3, stagger: .06, delay: .12, ease: 'power2.out' });
      tw = gsap.to(st, { v: 12, duration: .9, ease: 'power1.out', onUpdate: dibujar }); obj = 12;   // arranca solo mientras llega la primera página
    }
    return {
      ir: function (f) { ir(12 + f * 84); },
      // Completa a 100 % (con un mínimo visible para que no parpadee) y hace el "pulso" final
      fin: function () {
        return new Promise(function (ok) {
          var resta = Math.max(0, 520 - (Date.now() - t0));
          setTimeout(function () {
            if (!GS) { st.v = 100; dibujar(); ok(); return; }
            if (tw) tw.kill(); obj = 100;
            tw = gsap.to(st, { v: 100, duration: .35, ease: 'power2.inOut', onUpdate: dibujar, onComplete: function () {
              gsap.fromTo(q('.mload__ring', ov), { scale: 1 }, { scale: 1.07, duration: .14, yoyo: true, repeat: 1, ease: 'power1.inOut', onComplete: ok });
            } });
          }, resta);
        });
      },
      salir: function () {
        if (!GS) { ov.remove(); return; }
        gsap.to(card, { opacity: 0, scale: .9, duration: .28, ease: 'power2.in' });
        gsap.to(ov, { opacity: 0, duration: .32, delay: .06, ease: 'power1.in', onComplete: function () { if (giro) giro.kill(); if (tw) tw.kill(); ov.remove(); } });
      }
    };
  }

  async function refrescar() {
    var btn = q('#btnRefresh'), icon = btn && btn.querySelector('svg'), spin = null;
    if (btn) btn.classList.add('is-busy');
    if (GS && icon) { gsap.set(icon, { transformOrigin: '50% 50%' }); spin = gsap.to(icon, { rotation: '+=360', duration: .8, ease: 'none', repeat: -1 }); }
    try {
      limpiarMeses();
      await Promise.all([cargarBase().then(cargarMes), new Promise(function (r) { setTimeout(r, 600); })]);
      if (spin) spin.kill(); renderShell(); toast('Datos actualizados'); precargarFondo();
    } catch (e) { console.error(e); if (spin) spin.kill(); if (btn) btn.classList.remove('is-busy'); toast('No se pudo refrescar', true); }
  }

  /* ════════════════════════════════════════════════════════════
     ACTUALIZAR BASE (Excel de SAP)
     Pantalla de carga minimalista azul: anillo fino con brillo,
     % continuo (GSAP persigue el objetivo), pasos que se tildan,
     cierre con check + resumen. El Excel se lee en un Web Worker
     para que la animación no se trabe.
     ════════════════════════════════════════════════════════════ */
  var SVG_OK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';
  var ICO_XLS = '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M8 13l4 5M12 13l-4 5"/></svg>';
  var PASOS = ['Leyendo el Excel', 'Procesando pedidos', 'Guardando en la nube', 'Actualizando el tablero'];

  function pantallaCarga(nombreArchivo) {
    var R = 70, C = 2 * Math.PI * R;
    var ov = el('<div class="ld-ov"><div class="ld-card">' +
      '<div class="ld-file">' + ICO_XLS + '<span>' + esc(nombreArchivo) + '</span></div>' +
      '<div class="ld-ring"><svg viewBox="0 0 156 156"><circle class="halo" cx="78" cy="78" r="76"/><circle class="bg" cx="78" cy="78" r="' + R + '"/><circle class="fg" cx="78" cy="78" r="' + R + '" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + C.toFixed(2) + '"/></svg>' +
        '<div class="ld-pct"><span>0</span><small>%</small></div>' +
        '<svg class="ld-ok" viewBox="0 0 156 156"><circle cx="78" cy="78" r="58"/><path d="M52 80 l18 18 l36 -40"/></svg></div>' +
      '<div class="ld-title">Actualizando la base</div>' +
      '<div class="ld-msg">Preparando…</div>' +
      '<div class="ld-steps">' + PASOS.map(function (p) { return '<div class="ld-step"><span class="ld-step__i">' + SVG_OK + '</span><span class="ld-step__t">' + p + '</span><span class="ld-step__n"></span></div>'; }).join('') + '</div>' +
      '</div></div>');
    document.body.appendChild(ov);
    var card = q('.ld-card', ov), fg = q('.fg', ov), num = q('.ld-pct span', ov), msgEl = q('.ld-msg', ov), steps = qa('.ld-step', ov);
    var st = { v: 0 }, objetivo = 0, tw = null;

    function dibujar() { fg.setAttribute('stroke-dashoffset', (C * (1 - st.v / 100)).toFixed(2)); num.textContent = Math.round(st.v); }
    // Avanza suave hacia el objetivo (nunca retrocede)
    function ir(p, dur, ease) {
      objetivo = Math.max(objetivo, Math.min(100, p));
      if (!GS) { st.v = objetivo; dibujar(); return; }
      if (tw) tw.kill();
      tw = gsap.to(st, { v: objetivo, duration: dur || .7, ease: ease || 'power2.out', onUpdate: dibujar });
    }
    function mensaje(t) {
      if (msgEl.textContent === t) return;
      if (!GS) { msgEl.textContent = t; return; }
      gsap.to(msgEl, { opacity: 0, y: -4, duration: .14, ease: 'power1.in', onComplete: function () { msgEl.textContent = t; gsap.fromTo(msgEl, { opacity: 0, y: 5 }, { opacity: 1, y: 0, duration: .24, ease: 'power2.out' }); } });
    }
    function paso(i, extra) {
      steps.forEach(function (s, k) {
        var was = s.classList.contains('is-ok');
        s.classList.toggle('is-ok', k < i);
        s.classList.toggle('is-on', k === i);
        if (k < i && !was && GS) {
          var ic = q('.ld-step__i', s), pth = q('path', s), L = 24;
          gsap.fromTo(ic, { scale: .6 }, { scale: 1, duration: .45, ease: 'back.out(2.6)', clearProps: 'transform' });
          gsap.fromTo(pth, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: .35, delay: .08, ease: 'power2.out' });
        }
      });
      if (extra != null && steps[i]) q('.ld-step__n', steps[i]).textContent = extra;
    }

    // Entrada
    if (GS) {
      gsap.fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .3, ease: 'power1.out' });
      gsap.fromTo(card, { opacity: 0, y: 26, scale: .95 }, { opacity: 1, y: 0, scale: 1, duration: .55, ease: 'back.out(1.5)', clearProps: 'transform,opacity' });
      gsap.from(steps, { opacity: 0, x: -10, duration: .35, stagger: .06, delay: .2, ease: 'power2.out', clearProps: 'transform,opacity' });
      gsap.from(q('.ld-ring', ov), { scale: .85, opacity: 0, duration: .6, delay: .08, ease: 'back.out(1.6)', clearProps: 'transform,opacity' });
    }

    function cerrar(cb) {
      if (!GS) { ov.remove(); if (cb) cb(); return; }
      gsap.to(card, { opacity: 0, y: 14, scale: .96, duration: .32, ease: 'power2.in' });
      gsap.to(ov, { opacity: 0, duration: .36, delay: .06, ease: 'power1.in', onComplete: function () { ov.remove(); if (cb) cb(); } });
    }
    function botones(html, onClick) {
      var b = el(html); card.appendChild(b);
      if (GS) gsap.from(b, { opacity: 0, y: 8, duration: .35, delay: .35, ease: 'power2.out', clearProps: 'transform,opacity' });
      b.addEventListener('click', onClick);
    }
    function sello(fail) {
      var okSvg = q('.ld-ok', ov), pth = q('.ld-ok path', ov);
      if (fail) { card.classList.add('is-fail'); pth.setAttribute('d', 'M58 58 L98 98 M98 58 L58 98'); }
      if (!GS) { okSvg.style.opacity = 1; q('.ld-pct', ov).style.opacity = 0; return; }
      var L = pth.getTotalLength ? pth.getTotalLength() : 90;
      gsap.to(q('.ld-pct', ov), { opacity: 0, scale: .7, duration: .25, ease: 'power2.in' });
      gsap.fromTo(okSvg, { opacity: 0, scale: .4, transformOrigin: '50% 50%' }, { opacity: 1, scale: 1, duration: .55, ease: 'back.out(1.9)', delay: .12 });
      gsap.fromTo(pth, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: .45, delay: .4, ease: 'power2.out' });
      gsap.fromTo(card, { scale: 1 }, { scale: 1.025, duration: .18, yoyo: true, repeat: 1, delay: .5, ease: 'power1.inOut', clearProps: 'transform' });
    }

    return {
      ir: ir, mensaje: mensaje, paso: paso,
      // Pregunta en la misma tarjeta (ej. "este Excel ya está cargado"). Devuelve true/false.
      preguntar: function (titulo, texto, si, no) {
        if (tw) tw.kill();
        var tit = q('.ld-title', ov), viejo = tit.textContent;
        tit.textContent = titulo; mensaje(texto);
        var box = el('<div class="ld-ask"><button class="ld-btn" type="button" data-r="1">' + esc(si) + '</button><button class="ld-btn ld-btn--ghost" type="button" data-r="0">' + esc(no) + '</button></div>');
        card.appendChild(box);
        if (GS) { gsap.from(box.children, { opacity: 0, y: 8, duration: .3, stagger: .06, ease: 'power2.out', clearProps: 'transform,opacity' }); gsap.fromTo(card, { x: -6 }, { x: 0, duration: .5, ease: 'elastic.out(1,.4)', clearProps: 'transform' }); }
        return new Promise(function (res) {
          qa('button', box).forEach(function (b) { b.addEventListener('click', function () { var r = b.dataset.r === '1'; box.remove(); tit.textContent = viejo; res(r); }); });
        });
      },
      cerrar: function (cb) { cerrar(cb); },
      // espera "viva": el anillo sigue avanzando despacio mientras se trabaja
      gotear: function (hasta, seg) { ir(hasta, seg, 'power1.out'); },
      ok: function (filas, alCerrar) {
        paso(PASOS.length);
        ir(100, .5, 'power2.inOut');
        setTimeout(function () {
          sello(false);
          q('.ld-title', ov).textContent = 'Base actualizada';
          mensaje('Ya está disponible para todo el equipo');
          var sum = el('<div class="ld-sum">' + filas.map(function (r) { return '<div class="row"><span>' + esc(r[0]) + '</span><b' + (r[2] ? ' class="new"' : '') + '>' + esc(r[1]) + '</b></div>'; }).join('') + '</div>');
          var stepsBox = q('.ld-steps', ov);
          if (GS) {
            gsap.to(stepsBox, { opacity: 0, height: 0, marginTop: 0, duration: .35, ease: 'power2.inOut', onComplete: function () { stepsBox.remove(); } });
            card.appendChild(sum);
            gsap.from(qa('.row', sum), { opacity: 0, y: 8, duration: .32, stagger: .07, delay: .3, ease: 'power2.out', clearProps: 'transform,opacity' });
            gsap.from(sum, { opacity: 0, duration: .3, delay: .25 });
          } else { stepsBox.remove(); card.appendChild(sum); }
          botones('<button class="ld-btn" type="button">Ver el Resumen actualizado</button>', function () { cerrar(alCerrar); });
        }, 560);
      },
      fail: function (texto) {
        if (tw) tw.kill();
        steps.forEach(function (s) { s.classList.remove('is-on'); });
        sello(true);
        q('.ld-title', ov).textContent = 'No se pudo cargar';
        mensaje(texto);
        botones('<button class="ld-btn ld-btn--ghost" type="button">Cerrar</button>', function () { cerrar(); });
      }
    };
  }

  function adaptador() {
    return {
      insertImport: async function (row) { var r = await DB.from('otif_importaciones').insert(row).select('id').single(); if (r.error) throw r.error; return r.data; },
      existentes: async function (t, col, keys) { var r = await DB.from(t).select(col).in(col, keys); if (r.error) throw r.error; return r.data.map(function (x) { return x[col]; }); },
      upsert: async function (t, rows, oc, ignorar) { var r = await DB.from(t).upsert(rows, { onConflict: oc, ignoreDuplicates: !!ignorar, returning: 'minimal' }); if (r.error) throw r.error; }
    };
  }

  // Lee y procesa el Excel en un Web Worker (fluido). Si el navegador no
  // permite workers, cae a hacerlo en la página.
  function procesarEnWorker(buf, alFase, alProg) {
    return new Promise(function (resolve, reject) {
      var w;
      try { w = new Worker('otif-worker.js'); } catch (e) { reject(e); return; }
      w.onmessage = function (e) {
        var m = e.data;
        if (m.t === 'fase') alFase(m.fase);
        else if (m.t === 'prog') { if (alProg) alProg(m.p); }
        else if (m.t === 'fin') { w.terminate(); resolve(m.res); }
        else if (m.t === 'error') { w.terminate(); reject(new Error(m.msg)); }
      };
      w.onerror = function (e) { w.terminate(); reject(new Error(e.message || 'Error leyendo el Excel')); };
      w.postMessage({ buf: buf }, [buf]);
    });
  }
  function cargarXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
      s.onload = function () { res(window.XLSX); }; s.onerror = function () { rej(new Error('No se pudo cargar el lector de Excel')); };
      document.head.appendChild(s);
    });
  }

  async function subirExcel(file) {
    var ui = pantallaCarga(file.name);
    var espera = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    try {
      await espera(420);                                   // que termine la entrada
      ui.paso(0); ui.mensaje('Abriendo ' + (file.size > 1048576 ? nf(file.size / 1048576, 1) + ' MB' : nf(file.size / 1024) + ' KB') + '…');
      var buf = await file.arrayBuffer();
      ui.ir(4);
      var res;
      try {
        res = await procesarEnWorker(buf.slice(0), function (fase) {
          if (fase === 'leer') { ui.mensaje('Leyendo filas del Excel…'); }
          if (fase === 'procesar') { ui.paso(1); ui.mensaje('Agrupando pedidos, entregas y artículos…'); ui.gotear(24, 4); }
        }, function (p) { ui.ir(4 + p * 18, .5); });
      } catch (eW) {
        console.warn('[OTIF] Worker no disponible, proceso en la página:', eW);
        ui.mensaje('Leyendo filas del Excel…');
        if (window.OtifXlsx && OtifXlsx.soportado()) {
          var lt = await OtifXlsx.leerFilas(file, { columnas: OtifImport.COLUMNAS, alProgreso: function (p) { ui.ir(4 + p * 18, .5); } });
          ui.paso(1); await espera(40);
          res = lt.ok ? OtifImport.parsearFilas(lt.filas, lt.columnas) : { ok: false, error: lt.error };
        } else {
          var X = await cargarXLSX(); await espera(40);
          var wb = X.read(buf, { type: 'array' });
          ui.paso(1); await espera(40);
          res = OtifImport.parsear(X, wb);
        }
      }
      if (!res.ok) { ui.fail(res.error); return; }
      ui.paso(1, nf(res.meta.pedidos) + ' pedidos');
      ui.ir(26);
      // Validación: ¿este Excel ya se cargó? (mismo período, misma cantidad y todos los pedidos ya existen)
      ui.mensaje('Comparando con lo ya cargado…');
      var ya = await OtifImport.contarExistentes(adaptador(), res);
      var previo = IMPORTS.filter(function (i) { return i.carga_desde === res.meta.carga_desde && i.carga_hasta === res.meta.carga_hasta && +i.pedidos === res.meta.pedidos; })[0];
      if (ya === res.meta.pedidos && previo) {
        var dp = new Date(previo.cargado_en);
        var seguir = await ui.preguntar('Este Excel ya está cargado',
          'Se cargó el ' + pad(dp.getDate()) + '/' + pad(dp.getMonth() + 1) + ' a las ' + pad(dp.getHours()) + ':' + pad(dp.getMinutes()) + (previo.cargado_por ? ' (' + previo.cargado_por + ')' : '') + '. Sus ' + nf(ya) + ' pedidos ya están en el tablero; no se va a duplicar nada.',
          'Actualizar igual', 'Cancelar');
        if (!seguir) { ui.cerrar(); return; }
      }
      await espera(200);
      ui.paso(2);
      var out = await OtifImport.subir(adaptador(), res, { archivo: file.name, usuario: userName(), ya: ya }, function (p, t) {
        ui.ir(26 + p * .66, .6);
        if (t) ui.mensaje(t);
      });
      ui.paso(3); ui.mensaje('Recalculando indicadores…');
      var refrescoOk = true;
      try {
        CUR = res.meta.carga_hasta.slice(0, 7);
        limpiarMeses(mesesEntre(res.meta.carga_desde, res.meta.carga_hasta));
        mesesEntre(res.meta.carga_desde, res.meta.carga_hasta).forEach(function (m) { delete ENTCACHE[m]; });
        await cargarBase(); CUR = res.meta.carga_hasta.slice(0, 7);
        ui.ir(96, 1.2);
        await cargarMes();
        precargarFondo();
      } catch (eR) { console.warn('[OTIF] Guardado OK, falló el refresco del tablero:', eR); refrescoOk = false; }
      var f = function (d) { return d ? d.slice(8) + '/' + d.slice(5, 7) : '—'; };
      ui.ok([
        ['Pedidos en el Excel', nf(res.meta.pedidos)],
        ['Pedidos nuevos', nf(out.nuevos), true],
        ['Pedidos actualizados', nf(out.actualizados)],
        ['Período (fecha de carga)', f(res.meta.carga_desde) + ' → ' + f(res.meta.carga_hasta) + '/' + res.meta.carga_hasta.slice(0, 4)]
      ].concat(res.meta.repetidas ? [['Filas repetidas en el Excel (tomadas una vez)', nf(res.meta.repetidas)]] : [])
       .concat(refrescoOk ? [] : [['Tablero', 'datos guardados · recargá la página para verlos']]), refrescoOk ? irAlResumen : function () { location.reload(); });
    } catch (e) {
      console.error(e);
      ui.fail('Error al guardar: ' + (e && e.message ? e.message : e) + '. Probá de nuevo: lo que ya se guardó no se duplica.');
    }
  }

  /* ── Init ── */
  /* Pantalla de inicio: logo + OTIF + "Pedidos en tiempo y forma" y una barra 0→100 %.
     Precarga todos los meses; animaciones GSAP (entrada escalonada, barra con brillo, cierre). */
  // Mapa de Paraguay en puntos (PY_MAPA) con arcos de reparto desde el depósito (Asunción)
  var PIN = '<path d="M12 22s-7.5-7.1-7.5-12.6a7.5 7.5 0 0115 0C19.5 14.9 12 22 12 22z"/><circle cx="12" cy="9.4" r="2.8"/>';
  var PY_DEST = ['Central', 'Cordillera', 'Paraguari', 'Neembucu', 'Misiones', 'Itapua', 'Caazapa', 'Guaira', 'Alto Parana', 'Caaguazu', 'Canindeyu', 'San Pedro', 'Amambay', 'Concepcion'];
  function mapaFondo() {
    var M = window.PY_MAPA; if (!M || !M.deptos) return '';
    var dep = M.deptos.filter(function (d) { return d.k === 'Asuncion'; })[0] || { cx: 600, cy: 782 };
    var O = [dep.cx, dep.cy], siluetas = M.deptos.map(function (d) { return '<path d="' + d.d + '"/>'; }).join('');
    var dests = [];
    PY_DEST.forEach(function (k) { var d = M.deptos.filter(function (x) { return x.k === k; })[0]; if (d) dests.push([d.cx, d.cy]); });
    M.deptos.filter(function (x) { return x.k === 'Chaco'; }).forEach(function (d) { dests.push([d.cx, d.cy]); });
    var arcos = dests.map(function (p) {
      var dx = p[0] - O[0], dy = p[1] - O[1], L = Math.hypot(dx, dy) || 1, h = Math.min(120, L * .28);
      var cx = (O[0] + p[0]) / 2 - dy / L * h, cy = (O[1] + p[1]) / 2 + dx / L * h * (dx < 0 ? -1 : 1);
      if (cy > Math.min(O[1], p[1])) cy = Math.min(O[1], p[1]) - h * .6;   // siempre arqueado hacia arriba
      return 'M' + O[0] + ' ' + O[1] + ' Q' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + p[0] + ' ' + p[1];
    });
    return '<div class="pl-py"><svg class="pl-py__svg" viewBox="-20 -20 1040 1120" aria-hidden="true">' +
      '<defs><pattern id="plDots" width="11" height="11" patternUnits="userSpaceOnUse"><circle cx="5.5" cy="5.5" r="2.1"/></pattern>' +
        '<clipPath id="plClip">' + siluetas + '</clipPath>' +
        '<linearGradient id="plArc" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1466B0" stop-opacity=".25"/><stop offset="1" stop-color="#1466B0"/></linearGradient></defs>' +
      '<g class="pl-py__land"><rect x="-20" y="-20" width="1040" height="1120" fill="url(#plDots)" clip-path="url(#plClip)"/></g>' +
      '<g class="pl-py__deps">' + siluetas + '</g>' +
      '<g class="pl-py__arcs">' + arcos.map(function (d) { return '<path d="' + d + '"/>'; }).join('') + '</g>' +
      '<g class="pl-py__dest">' + dests.map(function (p) {
        return '<g transform="translate(' + p[0] + ' ' + p[1] + ')"><circle class="pl-py__pulse" r="8"/><circle class="pl-py__dot" r="4"/><g class="pl-py__pin" transform="translate(-14.4 -31.5) scale(1.2)">' + PIN + '</g></g>';
      }).join('') + '</g>' +
      '<g class="pl-py__hub" transform="translate(' + O[0] + ' ' + O[1] + ')"><circle class="pl-py__hubring" r="34"/><circle class="pl-py__hubring pl-py__hubring--2" r="34"/>' +
        '<circle class="pl-py__hubdot" r="34"/><image href="logo-icon.png" x="-20" y="-20" width="40" height="40" preserveAspectRatio="xMidYMid meet"/></g>' +
      '</svg></div>';
  }
  // Arcos que salen del depósito uno tras otro; al llegar cae el pin y late. En bucle.
  function animarRuta(ov) {
    var py = q('.pl-py', ov); if (!py) return { kill: function () {} };
    var arcs = qa('.pl-py__arcs path', ov), dest = qa('.pl-py__dest > g', ov), hub = qa('.pl-py__hubring', ov), hubG = q('.pl-py__hub', ov);
    var lens = arcs.map(function (p) { return p.getTotalLength(); });
    var pins = dest.map(function (g) { return q('.pl-py__pin', g); }), pul = dest.map(function (g) { return q('.pl-py__pulse', g); }), dots = dest.map(function (g) { return q('.pl-py__dot', g); });
    gsap.from(py, { opacity: 0, x: 30, duration: .9, delay: .2, ease: 'power3.out', clearProps: 'transform' });
    gsap.from(q('.pl-py__land', ov), { opacity: 0, scale: .96, transformOrigin: '50% 50%', duration: 1.1, delay: .25, ease: 'power2.out' });
    gsap.from(hubG, { scale: 0, rotation: -30, transformOrigin: '50% 50%', duration: .8, delay: .5, ease: 'back.out(2)' });
    var hubTw = gsap.fromTo(hub, { scale: 1, opacity: .5, transformOrigin: '50% 50%' }, { scale: 2.4, opacity: 0, duration: 2, ease: 'power2.out', repeat: -1, stagger: { each: 1, repeat: -1 } });
    var tl = gsap.timeline({ repeat: -1, delay: .9, repeatDelay: .2 });
    arcs.forEach(function (p, k) { tl.set(p, { strokeDasharray: lens[k], strokeDashoffset: lens[k], opacity: 1 }, 0); });
    tl.set(pins, { opacity: 0, y: -12, transformOrigin: '50% 100%' }, 0).set(dots, { scale: 0, transformOrigin: '50% 50%', opacity: 1 }, 0).set(pul, { opacity: 0, transformOrigin: '50% 50%' }, 0);
    arcs.forEach(function (p, k) {
      var t = k * .32, dur = .55 + lens[k] / 900;
      tl.to(p, { strokeDashoffset: 0, duration: dur, ease: 'power2.inOut' }, t)
        .to(dots[k], { scale: 1, duration: .25, ease: 'back.out(3)' }, t + dur - .05)
        .to(pins[k], { opacity: 1, y: 0, duration: .5, ease: 'bounce.out' }, t + dur - .05)
        .fromTo(pul[k], { scale: .5, opacity: .6 }, { scale: 3, opacity: 0, duration: 1, ease: 'power2.out' }, t + dur - .05);
    });
    tl.to({}, { duration: 1.4 }).to(arcs.concat(pins, dots), { opacity: 0, duration: .6, ease: 'power1.inOut' });
    return { kill: function () { tl.kill(); hubTw.kill(); } };
  }
  function precargaInicio() {
    var t0 = Date.now(), host = q('#stage'), rc = host.getBoundingClientRect();
    host.innerHTML = '';
    var ov = el('<div class="pl-ov pl-ov--map pl-ov--py" role="status" aria-live="polite"><div class="pl-stage">' + mapaFondo() + '<div class="pl-card pl-hero">' +
      '<h1 class="pl-h"><span class="pl-h__a">Preparando</span> <span class="pl-h__b">OTIF</span></h1>' +
      '<div class="pl-tag"><i></i>Pedidos en tiempo y forma</div>' +
      '<div class="pl-prog"><div class="pl-row"><span class="pl-sub" id="plSub">Conectando…</span><span class="pl-num"><b id="plPct">0</b><small>%</small></span></div>' +
        '<div class="pl-bar"><i id="plBar"><b></b></i></div></div>' +
      '</div></div></div>');
    if (rc.width > 300) { ov.style.left = rc.left + 'px'; ov.style.top = rc.top + 'px'; ov.style.width = rc.width + 'px'; ov.style.height = rc.height + 'px'; }
    document.body.appendChild(ov);
    var card = q('.pl-card', ov), num = q('#plPct', ov), sub = q('#plSub', ov), bar = q('#plBar', ov);
    var st = { v: 0 }, obj = 0, tw = null, loops = [];
    var dibujar = function () { num.textContent = Math.round(st.v); bar.style.width = st.v.toFixed(2) + '%'; };
    var ir = function (p, dur) {
      obj = Math.max(obj, Math.min(100, p));
      if (!GS) { st.v = obj; dibujar(); return; }
      if (tw) tw.kill();
      tw = gsap.to(st, { v: obj, duration: dur || .6, ease: 'power2.out', onUpdate: dibujar });
    };
    var texto = function (t) {
      if (sub.textContent === t) return;
      if (!GS) { sub.textContent = t; return; }
      gsap.to(sub, { opacity: 0, y: -4, duration: .14, ease: 'power1.in', onComplete: function () { sub.textContent = t; gsap.fromTo(sub, { opacity: 0, y: 5 }, { opacity: 1, y: 0, duration: .24, ease: 'power2.out' }); } });
    };
    if (GS) {
      gsap.fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .3, ease: 'power1.out' });
      gsap.set(card, { opacity: 1 });
      gsap.from(q('.pl-h__a', ov), { opacity: 0, y: 26, duration: .8, delay: .1, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from(q('.pl-h__b', ov), { opacity: 0, y: 26, duration: .8, delay: .22, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from(q('.pl-tag', ov), { opacity: 0, x: -10, duration: .55, delay: .42, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from(q('.pl-tag i', ov), { scale: 0, duration: .4, delay: .55, ease: 'back.out(3)', clearProps: 'transform' });
      loops.push(gsap.to(q('.pl-tag i', ov), { boxShadow: '0 0 0 6px rgba(34,197,94,0)', duration: 1.4, ease: 'power1.out', repeat: -1, startAt: { boxShadow: '0 0 0 0 rgba(34,197,94,.45)' } }));
      gsap.from(q('.pl-prog', ov), { opacity: 0, y: 12, duration: .6, delay: .6, ease: 'power3.out', clearProps: 'transform,opacity' });
      gsap.from(q('.pl-bar', ov), { scaleX: 0, transformOrigin: '0 50%', duration: .8, delay: .65, ease: 'power3.inOut', clearProps: 'transform' });
      loops.push(gsap.fromTo(q('.pl-bar b', ov), { xPercent: -120 }, { xPercent: 340, duration: 1.6, ease: 'power1.inOut', repeat: -1, repeatDelay: .25 }));
      ir(4, 1.2);
      loops.push(animarRuta(ov));
    }
    var cerrar = function (cb) {
      if (!GS) { ov.remove(); if (cb) cb(); return; }
      gsap.to(card, { opacity: 0, y: -14, duration: .34, ease: 'power2.in' });
      gsap.to(ov, { opacity: 0, duration: .36, delay: .08, ease: 'power1.in', onComplete: function () { loops.forEach(function (l) { l.kill(); }); ov.remove(); if (cb) cb(); } });
    };
    return {
      base: function () { ir(10); texto('Cargando pedidos…'); },
      ir: function (fr, listos, n) { ir(10 + fr * 88); texto(n ? 'Cargando pedidos · ' + listos + ' de ' + n + ' meses' : 'Cargando pedidos…'); },
      fin: function () {
        return new Promise(function (ok) {
          setTimeout(function () {
            texto('Listo');
            if (!GS) { st.v = 100; dibujar(); cerrar(ok); return; }
            if (tw) tw.kill(); obj = 100;
            gsap.to(st, { v: 100, duration: .45, ease: 'power2.inOut', onUpdate: dibujar, onComplete: function () {
              card.classList.add('is-done');
              gsap.timeline({ onComplete: function () { setTimeout(function () { cerrar(); ok(); }, 160); } })
                .fromTo(q('.pl-num', ov), { scale: 1 }, { scale: 1.12, duration: .16, yoyo: true, repeat: 1, ease: 'power1.inOut' })
                .fromTo(q('.pl-bar', ov), { boxShadow: '0 0 0 rgba(159,211,255,0)' }, { boxShadow: '0 0 18px rgba(159,211,255,.9)', duration: .25, yoyo: true, repeat: 1, ease: 'power1.inOut' }, 0);
            } });
          }, Math.max(0, 700 - (Date.now() - t0)));
        });
      },
      cerrar: function () { cerrar(); }
    };
  }

  window.__initOtif = async function () {
    var nc = q('#navCargar'); if (nc && !isAdmin()) nc.remove();
    qa('[data-nav]').forEach(function (b) { b.addEventListener('click', function () { ir(b.dataset.nav); }); });
    q('#fileBase').addEventListener('change', function (e) { var f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) subirExcel(f); });
    if (!DB) { q('#stage').innerHTML = '<div class="empty">' + IC.empty + '<h3>Sin conexión</h3><p>No se pudo conectar con la base de datos.</p></div>'; return; }
    var pl = precargaInicio();
    try {
      await cargarBase();
      pl.base();
      var fallos = await precargarTodo(function (fr, listos, n) { pl.ir(fr, listos, n); });
      await cargarMes();                       // el mes elegido ya está en memoria (si falló, se reintenta acá)
      await pl.fin();
      renderShell();
      if (fallos && fallos.length) precargarFondo();   // reintenta en segundo plano los meses que fallaron
    }
    catch (e) { console.error(e); pl.cerrar(); q('#stage').innerHTML = '<div class="empty">' + IC.empty + '<h3>No se pudieron cargar los datos</h3><p>' + esc(e && e.message ? e.message : e) + '</p></div>'; }
  };
})();
