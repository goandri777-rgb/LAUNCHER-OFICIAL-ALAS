/* ============================================================================
 * calendario-inventarios.js — Apartado "Calendario de inventarios"
 * Vista Calendario (58%) + Lista (42%). Vanilla, azul/blanco, GSAP.
 * Arranca en modo demo (datos de ejemplo); con window.Alas usa la base del servidor.
 * Se expone como window.CalendarioInv.render(rootEl).
 * ========================================================================== */
(function () {
  'use strict';
  var G = function () { return window.gsap; };

  /* ── Íconos (lucide) ─────────────────────────────────────────────────── */
  var ICO = {
    cal: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    warehouse: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21V8l9-4 9 4v13"/><path d="M3 21h18M7 21v-6h10v6M7 12h10"/></svg>',
    factory: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M2 21h20M4 21V11l5 3V11l5 3V8l5 3v10"/><path d="M8 21v-4h3v4"/></svg>',
    building: '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7h.01M13 7h.01M9 11h.01M13 11h.01M9 15h.01M13 15h.01M9 21v-4h4v4"/></svg>',
    plus: '<svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
    left: '<svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    right: '<svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
    search: '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>',
    user: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg>',
    clock: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    box: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8"/></svg>',
    pin: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-5.2 7-11a7 7 0 10-14 0c0 5.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    x: '<svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    chevronD: '<svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    grip: '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="18" r="1"/></svg>',
    list: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
    circle: '<svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>',
    play: '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M10 8l6 4-6 4z"/></svg>',
    check: '<svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg>',
    alert: '<svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>',
    trash: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2m2 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6"/><path d="M10 11v6M14 11v6"/></svg>',
    refresh: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></svg>',
    edit: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    calEmpty: '<svg fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M9 15l6 4M15 15l-6 4"/></svg>',
    chk: '<svg fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>',
    tag: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><circle cx="7" cy="7" r="1.2"/></svg>',
    download: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
    upload: '<svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>',
  };

  /* ── Seleccionador PRO (custom select animado) ───────────────────────── */
  function mountSelect(container, opts, initial, cfg) {
    cfg = cfg || {};
    var value = initial || '', open = false;
    container.classList.add('ci-sel');
    container.innerHTML = '<button type="button" class="ci-sel__btn"><span class="ci-sel__val"></span><span class="ci-sel__cv">' + ICO.chevronD + '</span></button><div class="ci-sel__menu" hidden></div>';
    var btn = container.querySelector('.ci-sel__btn'), valEl = container.querySelector('.ci-sel__val'), menu = container.querySelector('.ci-sel__menu');
    function paintVal() { if (value) { valEl.textContent = value; valEl.classList.remove('ci-sel__val--ph'); } else { valEl.textContent = cfg.placeholder || 'Elegí…'; valEl.classList.add('ci-sel__val--ph'); } }
    function renderMenu() {
      menu.innerHTML = opts.map(function (o) { return '<button type="button" class="ci-sel__opt' + (o === value ? ' on' : '') + '" data-v="' + esc(o) + '">' + esc(o) + (o === value ? ICO.chk : '') + '</button>'; }).join('');
      menu.querySelectorAll('[data-v]').forEach(function (b) { b.addEventListener('mousedown', function (e) { e.preventDefault(); value = b.getAttribute('data-v'); paintVal(); if (cfg.onChange) cfg.onChange(value); close(); }); });
    }
    function onDoc(e) { if (!container.contains(e.target)) close(); }
    function onEsc(e) { if (e.key === 'Escape') close(); }
    function openM() {
      renderMenu(); menu.hidden = false; open = true; container.classList.add('open');
      document.addEventListener('mousedown', onDoc, true); document.addEventListener('keydown', onEsc, true);
      if (G() && !reduce()) { G().fromTo(menu, { opacity: 0, y: -6, scale: .97 }, { opacity: 1, y: 0, scale: 1, duration: .2, ease: 'back.out(2)', transformOrigin: 'top center' }); G().fromTo(menu.querySelectorAll('.ci-sel__opt'), { opacity: 0, y: 5 }, { opacity: 1, y: 0, duration: .18, stagger: .025, ease: 'power2.out', delay: .03 }); }
    }
    function close() { menu.hidden = true; open = false; container.classList.remove('open'); document.removeEventListener('mousedown', onDoc, true); document.removeEventListener('keydown', onEsc, true); }
    btn.addEventListener('click', function (e) { e.stopPropagation(); open ? close() : openM(); });
    paintVal();
    return { getValue: function () { return value; } };
  }

  /* ── Config ──────────────────────────────────────────────────────────── */
  var DEPOSITOS = ['Depósito Central', 'Fábrica', 'Depósito Luque Sanber'];
  var DEP_ICO = [ICO.warehouse, ICO.factory, ICO.building];
  var SECTORES = ['Picking', 'Reserva', 'Recepción', 'Devoluciones', 'Expedición'];
  var TIPOS = ['Cíclico', 'General', 'Puntual', 'Rotativo'];
  var MOTIVOS = ['Averiado', 'Vencido', 'Extraviado', 'Error de carga SAP', 'Devolución pendiente', 'Robo/Merma', 'Otro'];
  var EST = {
    programado: { label: 'Programado', short: 'Prog.', ico: ICO.circle },
    en_proceso: { label: 'Contando', short: 'Cont.', ico: ICO.play },
    realizado: { label: 'Realizado', short: 'Hecho', ico: ICO.check },
    pendiente: { label: 'Pendiente', short: 'Pend.', ico: ICO.alert },
  };
  // Interior del badge de estado: "Contando" con puntos animados; resto ícono + label.
  function estBadgeInner(k) {
    if (k === 'en_proceso') return '<span class="ci-cnt-dots" aria-hidden="true"><i></i><i></i><i></i></span>Contando';
    return EST[k].ico + EST[k].label;
  }
  // Helpers de resumen de materiales (reutilizados en la lista inline y en el modal de conteo)
  function diffPill(d) { if (d == null) return '<span class="ci-dpill nd">Sin contar</span>'; if (d === 0) return '<span class="ci-dpill ok">' + ICO.chk + 'Coincide</span>'; if (d > 0) return '<span class="ci-dpill sob">+' + d + ' Sobra</span>'; return '<span class="ci-dpill fal">' + d + ' Faltante</span>'; }
  function matSumTable(items) {
    var rec = items.some(function (it) { return it.contado2 != null; });
    var head = rec
      ? '<tr><th>#</th><th>Material</th><th>SAP</th><th>1er conteo</th><th>2do conteo</th><th>Diferencia</th><th>Recuento</th></tr>'
      : '<tr><th>#</th><th>Material</th><th>SAP</th><th>Contado</th><th>Diferencia</th><th>Motivo</th></tr>';
    return '<table class="ci-st"><thead>' + head + '</thead><tbody>' +
      items.map(function (it, i) {
        var base = '<td class="c">' + (i + 1) + '</td>' +
          '<td><span class="ci-st__cod">' + esc(it.codigo) + '</span> <span class="ci-st__desc">' + esc(it.descripcion || '') + '</span></td>' +
          '<td class="c">' + (it.sap == null ? '—' : it.sap) + '</td>';
        if (rec) {
          var mismatch = it.contado != null && it.contado2 != null && it.contado !== it.contado2;
          var recCell = (it.contado == null || it.contado2 == null) ? '<span class="ci-st__rec nd">—</span>'
            : (mismatch ? '<span class="ci-st__rec ne">≠ Revisar</span>' : '<span class="ci-st__rec ok">' + ICO.chk + '</span>');
          return '<tr' + (mismatch ? ' class="rec-ne"' : '') + '>' + base +
            '<td class="c">' + (it.contado == null ? '—' : it.contado) + '</td>' +
            '<td class="c"><b>' + (it.contado2 == null ? '—' : it.contado2) + '</b></td>' +
            '<td>' + diffPill(it.diff) + '</td><td>' + recCell + '</td></tr>';
        }
        return '<tr>' + base + '<td class="c">' + (it.contado == null ? '—' : it.contado) + '</td>' +
          '<td>' + diffPill(it.diff) + '</td><td class="ci-st__mot">' + esc(it.motivo || '—') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  // ok = cantidad de materiales que coinciden; sob/fal = total de UNIDADES que sobran/faltan.
  function progInfo(items) { var c = 0, ok = 0, sob = 0, fal = 0; items.forEach(function (it) { if (it.diff != null) { c++; if (it.diff === 0) ok++; else if (it.diff > 0) sob += it.diff; else fal += -it.diff; } }); var t = items.length; return { c: c, ok: ok, sob: sob, fal: fal, t: t, pct: t ? Math.round(c / t * 100) : 0 }; }
  // Chips de conteo: sólo aparecen cuando hay resultados; verde = "Coincide".
  function sumChips(ok, sob, fal) {
    var h = '';
    if (ok > 0) h += '<span class="ok">' + ICO.chk + 'Coincide</span>';
    if (sob > 0) h += '<span class="sob">+' + sob + ' Sobra</span>';
    if (fal > 0) h += '<span class="fal">' + fal + ' Faltante</span>';
    return h || '<span class="nd">Sin contar aún</span>';
  }

  /* ── Lectura del Excel de SAP (compartida por crear + actualizar) ─────── */
  function sapNormH(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); }
  function sapFindCol(headers, keys) {
    var hs = headers.map(sapNormH);
    for (var k = 0; k < keys.length; k++) { var idx = hs.indexOf(keys[k]); if (idx >= 0) return idx; }
    for (var i = 0; i < hs.length; i++) for (var j = 0; j < keys.length; j++) { if (hs[i].indexOf(keys[j]) >= 0) return i; }
    return -1;
  }
  function sapToNum(v) { if (v == null || v === '') return null; if (typeof v === 'number') return v; var n = parseFloat(String(v).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isNaN(n) ? null : n; }
  function sapMapAoa(aoa) {
    if (!aoa || !aoa.length) return [];
    var headers = aoa[0] || [];
    var c = { cod: sapFindCol(headers, ['material']), desc: sapFindCol(headers, ['texto breve', 'descripcion', 'texto']), centro: sapFindCol(headers, ['centro']), alm: sapFindCol(headers, ['almacen']), sap: sapFindCol(headers, ['libre util', 'libre']), um: sapFindCol(headers, ['unidad medida', 'unidad']), val: sapFindCol(headers, ['valor libre', 'valor']) };
    var out = [];
    for (var r = 1; r < aoa.length; r++) {
      var row = aoa[r]; if (!row) continue;
      var cod = c.cod >= 0 ? String(row[c.cod] == null ? '' : row[c.cod]).trim() : '';
      if (!cod) continue;
      out.push({
        codigo: cod,
        descripcion: c.desc >= 0 ? String(row[c.desc] == null ? '' : row[c.desc]).trim() : '',
        um: c.um >= 0 ? (String(row[c.um] == null ? '' : row[c.um]).trim() || 'UN') : 'UN',
        sap: c.sap >= 0 ? sapToNum(row[c.sap]) : null,
        valor: c.val >= 0 ? sapToNum(row[c.val]) : null,
        centro: c.centro >= 0 ? String(row[c.centro] == null ? '' : row[c.centro]).trim() : '',
        almacen: c.alm >= 0 ? String(row[c.alm] == null ? '' : row[c.alm]).trim() : '',
      });
    }
    return out;
  }
  function readSapExcel(file) {
    return new Promise(function (res, rej) {
      if (typeof XLSX === 'undefined') return rej(new Error('xlsx'));
      var reader = new FileReader();
      reader.onload = function (e) { try { var wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' }); var ws = wb.Sheets[wb.SheetNames[0]]; res(sapMapAoa(XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }))); } catch (ex) { rej(ex); } };
      reader.onerror = function () { rej(new Error('read')); };
      reader.readAsArrayBuffer(file);
    });
  }
  // Fusiona la carga SAP nueva sobre los ítems existentes (actualiza cantidades,
  // agrega nuevos, conserva lo ya contado recalculando la diferencia).
  function mergeSapItems(existing, incoming) {
    var byCod = {}; existing.forEach(function (it) { byCod[it.codigo] = it; });
    var upd = 0, add = 0;
    incoming.forEach(function (nw) {
      var ex = byCod[nw.codigo];
      if (ex) {
        ex.sap = nw.sap; ex.valor = nw.valor; ex.centro = nw.centro; ex.almacen = nw.almacen;
        if (!ex.descripcion) ex.descripcion = nw.descripcion; if (!ex.um) ex.um = nw.um;
        if (ex.contado != null && ex.sap != null) ex.diff = ex.contado - ex.sap; else if (ex.contado == null) ex.diff = null;
        upd++;
      } else {
        existing.push({ codigo: nw.codigo, descripcion: nw.descripcion, um: nw.um, sap: nw.sap, valor: nw.valor, centro: nw.centro, almacen: nw.almacen, contado: null, diff: null, motivo: '', nota: '' });
        add++;
      }
    });
    return { upd: upd, add: add };
  }
  var EST_KEYS = ['programado', 'en_proceso', 'realizado'];
  var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  var DOW = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'];

  /* ── Helpers ─────────────────────────────────────────────────────────── */
  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayISO() { return iso(new Date()); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function el(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; }
  function fmtDayLong(isoStr) { var d = new Date(isoStr + 'T00:00:00'); return d.toLocaleDateString('es-PY', { weekday: 'long', day: '2-digit', month: 'long' }); }
  function reduce() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  /* ── Datos demo ──────────────────────────────────────────────────────── */
  var RESP = ['Carlos Gómez', 'David Espinola', 'Elias Cabrera', 'Jonathan Peralta', 'Lisandro López'];
  var seq = 1;
  function sampleItems() {
    var src = window.MERCADERIAS_DEMO || [];
    var n = 2 + Math.floor(Math.random() * 4), a = [], used = {};
    for (var i = 0; i < n && src.length; i++) {
      var m = src[Math.floor(Math.random() * src.length)];
      if (!m || used[m.codigo]) continue; used[m.codigo] = 1;
      a.push({ codigo: m.codigo, descripcion: m.descripcion, um: m.um || 'UN' });
    }
    return a;
  }
  function mk(off, hora, nombre, dep, sector, estado, prio, resp, _skus, diffs) {
    var d = new Date(); d.setDate(d.getDate() + off);
    return {
      id: seq, codigo: 'INV-' + pad(1000 + seq++), fecha: iso(d), hora: hora, nombre: nombre, deposito: dep,
      sector: sector, tipo: TIPOS[(seq) % TIPOS.length], ubicacion: 'Rack ' + sector.slice(0, 1) + pad((seq * 3) % 40) + ' – ' + sector.slice(0, 1) + pad((seq * 3 % 40) + 20),
      estado: estado, prioridad: prio, responsable: resp, items: sampleItems(), observacion: '', diffs: !!diffs, orden: null,
    };
  }
  var DATA = [
    mk(0, '09:00', 'Inventario cíclico Picking', 0, 'Picking', 'programado', 'ALTA', 'Carlos Gómez', 128, false),
    mk(0, '14:00', 'Conteo Reserva', 0, 'Reserva', 'en_proceso', 'NORMAL', 'Elias Cabrera', 340, false),
    mk(0, '16:30', 'Control Expedición', 0, 'Expedición', 'programado', 'NORMAL', 'David Espinola', 56, false),
    mk(2, '08:30', 'Inventario general Recepción', 0, 'Recepción', 'programado', 'NORMAL', 'Jonathan Peralta', 210, false),
    mk(-1, '17:00', 'Conteo rotativo Devoluciones', 0, 'Devoluciones', 'realizado', 'BAJA', 'Lisandro López', 74, true),
    mk(4, '10:30', 'Inventario Picking sector B', 0, 'Picking', 'programado', 'ALTA', 'Carlos Gómez', 156, false),
    mk(1, '09:30', 'Conteo cíclico Fábrica', 1, 'Reserva', 'programado', 'NORMAL', 'David Espinola', 420, false),
    mk(1, '15:00', 'Control materia prima', 1, 'Recepción', 'en_proceso', 'ALTA', 'Jonathan Peralta', 88, false),
    mk(-2, '11:00', 'Inventario insumos', 1, 'Picking', 'realizado', 'NORMAL', 'Elias Cabrera', 132, false),
    mk(3, '13:00', 'Conteo Luque Picking', 2, 'Picking', 'programado', 'NORMAL', 'Lisandro López', 98, false),
    mk(0, '10:00', 'Control Luque Reserva', 2, 'Reserva', 'programado', 'ALTA', 'Carlos Gómez', 64, false),
  ];

  /* ── Estado de la vista ──────────────────────────────────────────────── */
  var S = { root: null, depIdx: 0, cur: (function () { var d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; })(),
    sel: null, fEstado: 'all', fResp: '', fMarca: '', respOpen: false, drag: null, over: null };
  var tipEl = null;

  function deposito() { return DEPOSITOS[S.depIdx]; }
  function monthRows() {
    var y = S.cur.y, m = S.cur.m;
    return DATA.filter(function (x) { var d = new Date(x.fecha + 'T00:00:00'); return d.getFullYear() === y && d.getMonth() === m; });
  }
  function depMonthRows() { var dep = deposito(); return monthRows().filter(function (x) { return x.deposito === dep; }); }
  function depCount(i) {
    var dep = DEPOSITOS[i];
    return monthRows().filter(function (x) { return x.deposito === dep; }).length;
  }
  function listRows() {
    var rows = depMonthRows().slice();
    if (S.sel) rows = rows.filter(function (x) { return x.fecha === S.sel; });
    if (S.fEstado !== 'all') rows = rows.filter(function (x) { return x.estado === S.fEstado; });
    if (S.fResp) rows = rows.filter(function (x) { return x.responsable === S.fResp; });
    if (S.fMarca) rows = rows.filter(function (x) { return (x.tipo || '') === S.fMarca; });
    // Orden por estado: lo que se está contando arriba, lo realizado siempre al fondo.
    var RANK = { en_proceso: 0, programado: 1, pendiente: 2, realizado: 3 };
    return rows.sort(function (a, b) {
      var ra = RANK[a.estado] == null ? 2 : RANK[a.estado], rb = RANK[b.estado] == null ? 2 : RANK[b.estado];
      if (ra !== rb) return ra - rb;
      var oa = a.orden == null ? 1e9 : a.orden, ob = b.orden == null ? 1e9 : b.orden;
      if (oa !== ob) return oa - ob;
      return a.fecha === b.fecha ? (a.hora || '99').localeCompare(b.hora || '99') : a.fecha.localeCompare(b.fecha);
    });
  }
  function respList() {
    var set = {}; depMonthRows().forEach(function (x) { if (x.responsable) set[x.responsable] = 1; });
    return Object.keys(set).sort();
  }
  function marcaFilterList() {
    var set = {}; depMonthRows().forEach(function (x) { if (x.tipo) set[x.tipo] = 1; });
    return Object.keys(set).sort();
  }

  /* ── Capa de datos (window.Alas.db; si no hay cliente → demo en memoria) ─────── */
  function DB() { return window.__inventarioDB || null; }
  var REMOTE = !!DB();
  function userName() { try { return (window.AlasAuthClient && window.AlasAuthClient.getCurrentUser && window.AlasAuthClient.getCurrentUser()) || 'Operador'; } catch (_) { return 'Operador'; } }
  function mapRow(r, its) {
    return {
      id: r.id, codigo: 'INV-' + (1000 + r.id), fecha: String(r.fecha).slice(0, 10), hora: r.hora ? String(r.hora).slice(0, 5) : '',
      nombre: 'Inventario ' + (r.marca || r.sector || ''), deposito: r.deposito, sector: r.sector, tipo: r.marca || 'General',
      ubicacion: r.ubicacion || '', estado: r.estado || 'programado', prioridad: r.prioridad || 'NORMAL', responsable: r.responsable || '', conteo_nro: r.conteo_nro || 1,
      items: (its || []).map(function (it) { return { id: it.id, codigo: it.codigo, descripcion: it.descripcion || '', um: it.um || 'UN', sap: it.sap, contado: it.contado, contado2: it.contado2, diff: it.diff, motivo: it.motivo || '', nota: it.nota || '', valor: it.valor, centro: it.centro || '', almacen: it.almacen || '' }; }),
      observacion: r.observacion || '', diffs: !!r.diffs, orden: r.orden,
    };
  }
  function dbLoad(fromISO, toISO) {
    var db = DB(); if (!db) return Promise.resolve(null);
    return db.from('inventarios').select('*').gte('fecha', fromISO).lte('fecha', toISO).order('orden', { nullsFirst: false }).order('fecha')
      .then(function (inv) {
        if (inv.error) { console.error('[inv] load', inv.error); return []; }
        var rows = inv.data || []; if (!rows.length) return [];
        return db.from('inventario_items').select('*').in('inventario_id', rows.map(function (r) { return r.id; }))
          .then(function (its) {
            var by = {}; (its.data || []).forEach(function (it) { (by[it.inventario_id] = by[it.inventario_id] || []).push(it); });
            return rows.map(function (r) { return mapRow(r, by[r.id]); });
          });
      });
  }
  function dbCreate(obj) {
    var db = DB(); if (!db) return Promise.resolve(null);
    var ins = { fecha: obj.fecha, hora: obj.hora || null, deposito: obj.deposito, sector: obj.sector, marca: obj.tipo, prioridad: obj.prioridad, responsable: obj.responsable || null, ubicacion: obj.ubicacion || null, estado: obj.estado || 'programado', observacion: obj.observacion || null, orden: obj.orden, diffs: !!obj.diffs, usuario: userName() };
    return db.from('inventarios').insert(ins).select().single().then(function (r) {
      if (r.error) { console.error('[inv] create', r.error); return null; }
      var id = r.data.id;
      if (obj.items && obj.items.length) return db.from('inventario_items').insert(obj.items.map(function (it) { return { inventario_id: id, codigo: it.codigo, descripcion: it.descripcion || null, um: it.um || 'UN', sap: it.sap == null ? null : it.sap, valor: it.valor == null ? null : it.valor, centro: it.centro || null, almacen: it.almacen || null }; })).then(function () { return id; });
      return id;
    });
  }
  function dbUpdate(id, patch) { var db = DB(); if (!db) return; db.from('inventarios').update(patch).eq('id', id).then(function (r) { if (r && r.error) console.error('[inv] update', r.error); }); }
  function dbDelete(id) { var db = DB(); if (!db) return Promise.resolve(false); return db.from('inventarios').delete().eq('id', id).then(function (r) { if (r && r.error) { console.error('[inv] delete', r.error); return false; } return true; }); }
  function dbSaveConteo(id, itemsArr, estado, diffs, conteoNro) {
    var db = DB(); if (!db) return;
    db.from('inventario_items').delete().eq('inventario_id', id).then(function () {
      if (itemsArr.length) db.from('inventario_items').insert(itemsArr.map(function (it) { return { inventario_id: id, codigo: it.codigo, descripcion: it.descripcion || null, um: it.um || 'UN', sap: it.sap == null ? null : it.sap, contado: it.contado == null ? null : it.contado, contado2: it.contado2 == null ? null : it.contado2, diff: it.diff == null ? null : it.diff, motivo: it.motivo || null, nota: it.nota || null, valor: it.valor == null ? null : it.valor, centro: it.centro || null, almacen: it.almacen || null }; })).then(function () {});
    });
    var patch = { estado: estado, diffs: !!diffs };
    if (conteoNro != null) patch.conteo_nro = conteoNro;
    db.from('inventarios').update(patch).eq('id', id).then(function () {});
  }
  function refresh(animate) {
    if (!REMOTE) { paintSeg(); paintKpis(); paintCalendar(animate); paintList(animate); return; }
    var cells = monthCells();
    dbLoad(iso(cells[0]), iso(cells[cells.length - 1])).then(function (rows) {
      if (rows) DATA = rows;
      paintSeg(); paintKpis(); paintCalendar(animate); paintList(animate);
    });
  }

  /* ── Render principal ────────────────────────────────────────────────── */
  function render(root) {
    S.root = root;
    root.innerHTML = '';
    var view = el('<div class="ci-root m-list"></div>');
    view.appendChild(buildHeader());
    view.appendChild(buildMTabs());
    var body = el('<div class="ci-body"></div>');
    body.appendChild(buildCalPanel());
    body.appendChild(buildListPanel());
    view.appendChild(body);
    root.appendChild(view);
    wire(); wirePress();
    if (REMOTE) DATA = [];
    paintSeg(); paintKpis(); paintCalendar(false); paintList(false);
    entrance();
    refresh(false);
  }

  function buildHeader() {
    var h = el('<div class="ci-head"></div>');
    h.innerHTML =
      '<div class="ci-head__brand"><span class="ci-head__ic">' + ICO.cal + '</span>' +
      '<div><h1 class="ci-head__ttl">Calendario de inventarios</h1><p class="ci-head__sub">Planificación y control por depósito</p></div></div>' +
      '<div class="ci-head__spacer"></div>' +
      '<div class="ci-seg" id="ciSeg"></div>' +
      '<div class="ci-head__spacer"></div>' +
      '<button class="ci-btn-exp" id="ciExport">' + ICO.download + ' Exportar Excel</button>' +
      '<button class="ci-btn-new" id="ciNew">' + ICO.plus + ' Nuevo inventario</button>';
    return h;
  }
  function buildKpis() {
    return el('<div class="ci-kpis" id="ciKpis"></div>');
  }
  // Barra de pestañas SOLO móvil: alterna entre Lista (conteo) y Calendario.
  function buildMTabs() {
    var t = el('<div class="ci-mtabs" role="tablist"></div>');
    t.innerHTML =
      '<button class="ci-mtab on" data-mv="list" type="button">' + ICO.list + '<span>Lista</span></button>' +
      '<button class="ci-mtab" data-mv="cal" type="button">' + ICO.cal + '<span>Calendario</span></button>';
    t.querySelectorAll('[data-mv]').forEach(function (b) { b.addEventListener('click', function () { setMView(b.getAttribute('data-mv')); }); });
    return t;
  }
  function isMobile() { try { return window.matchMedia('(max-width:720px)').matches; } catch (e) { return false; } }
  function setMView(v) {
    if (!S.root) return;
    var root = S.root.querySelector('.ci-root'); if (!root) return;
    root.classList.toggle('m-cal', v === 'cal');
    root.classList.toggle('m-list', v !== 'cal');
    root.querySelectorAll('.ci-mtab').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-mv') === (v === 'cal' ? 'cal' : 'list')); });
    var panel = root.querySelector(v === 'cal' ? '.ci-panel--cal' : '.ci-panel--list');
    if (panel && G() && !reduce()) G().fromTo(panel, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .28, ease: 'power2.out', clearProps: 'all' });
  }
  function buildCalPanel() {
    var p = el('<div class="ci-panel ci-panel--cal"></div>');
    p.innerHTML =
      '<div class="ci-phead">' +
        '<button class="ci-phead__btn" id="ciPrev" aria-label="Mes anterior">' + ICO.left + '</button>' +
        '<button class="ci-phead__btn" id="ciNext" aria-label="Mes siguiente">' + ICO.right + '</button>' +
        '<span class="ci-phead__ttl" id="ciMonth"></span>' +
        '<button class="ci-phead__hoy" id="ciHoy">Hoy</button>' +
      '</div>' +
      '<div class="ci-cal">' +
        '<div class="ci-dow">' + DOW.map(function (d) { return '<span>' + d + '</span>'; }).join('') + '</div>' +
        '<div class="ci-grid" id="ciGrid"></div>' +
      '</div>';
    return p;
  }
  function buildListPanel() {
    var p = el('<div class="ci-panel ci-panel--list"></div>');
    p.innerHTML =
      '<div class="ci-phead">' +
        '<span class="ci-phead__ico">' + ICO.list + '</span>' +
        '<div class="ci-phead__meta"><div class="t" id="ciListTtl">Inventarios</div><div class="s" id="ciListSub"></div></div>' +
        '<button class="ci-phead__mes" id="ciVerMes" hidden>' + ICO.cal + ' Ver el mes</button>' +
      '</div>' +
      '<div class="ci-filters">' +
        '<div class="ci-estados" id="ciEstados"></div>' +
        '<div class="ci-resp" id="ciResp"><button class="ci-resp__btn" id="ciRespBtn">' + ICO.user + '<span id="ciRespLbl">Responsable</span>' + '<span class="cv">' + ICO.chevronD + '</span></button></div>' +
        '<div class="ci-resp" id="ciMarcaF"><button class="ci-resp__btn" id="ciMarcaBtn">' + ICO.tag + '<span id="ciMarcaLbl">Marca</span>' + '<span class="cv">' + ICO.chevronD + '</span></button></div>' +
        '<button class="ci-clear" id="ciClear" hidden>' + ICO.x + ' Limpiar</button>' +
      '</div>' +
      '<div class="ci-list" id="ciList"></div>';
    return p;
  }

  /* ── Pintado ─────────────────────────────────────────────────────────── */
  function paintSeg() {
    var seg = S.root.querySelector('#ciSeg'); if (!seg) return;
    seg.innerHTML = DEPOSITOS.map(function (d, i) {
      return '<button class="ci-seg__btn' + (i === S.depIdx ? ' on' : '') + '" data-dep="' + i + '" title="' + esc(d) + ' — ' + depCount(i) + ' inventarios en ' + MESES[S.cur.m] + '">' +
        '<span class="ci-seg__ic">' + DEP_ICO[i] + '</span>' +
        '<span class="ci-seg__col"><span class="ci-seg__lbl">' + esc(d) + '</span><span class="ci-seg__n">' + depCount(i) + '</span></span>' +
      '</button>';
    }).join('');
    seg.querySelectorAll('[data-dep]').forEach(function (b) {
      b.addEventListener('click', function () { setDep(+b.getAttribute('data-dep')); });
    });
  }
  function paintKpis() {
    var box = S.root.querySelector('#ciKpis'); if (!box) return;
    var rows = depMonthRows();
    var by = { programado: 0, en_proceso: 0, realizado: 0, pendiente: 0 };
    rows.forEach(function (x) { by[x.estado] = (by[x.estado] || 0) + 1; });
    var total = rows.length, cumpl = total ? Math.round(by.realizado / total * 100) : 0;
    box.innerHTML =
      '<div class="ci-kpi"><span class="ci-kpi__n">' + total + '</span><span class="ci-kpi__l">Inventarios</span></div><span class="ci-kpi__sep"></span>' +
      '<div class="ci-kpi ci-kpi--real"><span class="ci-kpi__n">' + by.realizado + '</span><span class="ci-kpi__l">Realizados</span></div>' +
      '<div class="ci-kpi ci-kpi--proc"><span class="ci-kpi__n">' + by.en_proceso + '</span><span class="ci-kpi__l">Contando</span></div>' +
      '<div class="ci-kpi ci-kpi--prog"><span class="ci-kpi__n">' + by.programado + '</span><span class="ci-kpi__l">Programados</span></div>' +
      '<span class="ci-kpi__sep"></span><div class="ci-kpi"><span class="ci-kpi__n">' + cumpl + '%</span><span class="ci-kpi__l">Cumplimiento</span></div>';
  }

  function monthCells() {
    var y = S.cur.y, m = S.cur.m;
    var first = new Date(y, m, 1);
    var startOff = (first.getDay() + 6) % 7;
    var dim = new Date(y, m + 1, 0).getDate();
    var total = Math.ceil((startOff + dim) / 7) * 7;
    var start = new Date(y, m, 1 - startOff);
    var out = [];
    for (var i = 0; i < total; i++) { var d = new Date(start); d.setDate(start.getDate() + i); out.push(d); }
    return out;
  }
  function paintCalendar(animate) {
    var mo = S.root.querySelector('#ciMonth'); if (mo) mo.textContent = MESES[S.cur.m] + ' ' + S.cur.y;
    var grid = S.root.querySelector('#ciGrid'); if (!grid) return;
    var cells = monthCells();
    grid.style.gridTemplateRows = 'repeat(' + (cells.length / 7) + ', minmax(0,1fr))';
    var dep = deposito(), tISO = todayISO();
    var byDate = {}; depMonthRows().forEach(function (x) { (byDate[x.fecha] = byDate[x.fecha] || []).push(x); });
    grid.innerHTML = '';
    cells.forEach(function (d) {
      var isoS = iso(d), inMonth = d.getMonth() === S.cur.m, wknd = (d.getDay() === 0 || d.getDay() === 6);
      var evs = (byDate[isoS] || []).slice().sort(function (a, b) { return (a.hora || '99').localeCompare(b.hora || '99'); });
      var shown = evs.slice(0, 3);
      var cell = el('<div class="ci-cell' + (inMonth ? '' : ' out') + (wknd && inMonth ? ' wknd' : '') + (isoS === tISO ? ' today' : '') + (isoS === S.sel ? ' sel' : '') + '" data-iso="' + isoS + '"></div>');
      var evHtml = shown.map(function (x) {
        var lbl = (x.tipo && x.tipo !== 'General') ? x.tipo : (x.sector || x.nombre);
        return '<div class="ci-ev st-' + x.estado + '" draggable="true" data-id="' + x.id + '" title="' + esc(x.nombre + (x.sector ? ' · ' + x.sector : '')) + '">' +
          '<span class="ci-ev__bar"></span><span class="ci-ev__h">' + esc(x.hora) + '</span><span class="ci-ev__t">' + esc(lbl) + '</span></div>';
      }).join('');
      cell.innerHTML =
        '<div class="ci-cell__top"><span class="ci-cell__d">' + d.getDate() + '</span></div>' +
        '<div class="ci-cell__events">' + evHtml + (evs.length > shown.length ? '<div class="ci-more">+' + (evs.length - shown.length) + ' más</div>' : '') + '</div>';
      grid.appendChild(cell);
    });
    wireCalendar();
    if (animate && G() && !reduce()) G().from(grid.querySelectorAll('.ci-cell'), { opacity: 0, scale: .94, y: 6, duration: .32, stagger: .004, ease: 'power2.out', clearProps: 'all' });
  }

  function paintList(animate) {
    var listTtl = S.root.querySelector('#ciListTtl'), sub = S.root.querySelector('#ciListSub'), verMes = S.root.querySelector('#ciVerMes');
    if (listTtl) listTtl.textContent = S.sel ? ('Inventarios del ' + fmtDayLong(S.sel).replace(/^\w/, function (c) { return c.toUpperCase(); })) : ('Inventarios de ' + MESES[S.cur.m]);
    var rows = listRows();
    if (sub) sub.textContent = rows.length + ' inventario' + (rows.length === 1 ? '' : 's') + ' · ' + deposito();
    if (verMes) verMes.hidden = !S.sel;
    // filtros
    paintEstados(); paintRespBtn(); paintMarcaBtn();
    var clr = S.root.querySelector('#ciClear'); if (clr) clr.hidden = !(S.fEstado !== 'all' || S.fResp || S.fMarca);
    var list = S.root.querySelector('#ciList'); if (!list) return;
    if (!rows.length) {
      list.innerHTML =
        '<div class="ci-empty"><span class="ci-empty__ic">' + ICO.calEmpty + '</span>' +
        '<div><h4>Sin inventarios</h4><p>' + (S.fEstado !== 'all' || S.fResp || S.fMarca ? 'Probá con otros filtros.' : ('No hay inventarios ' + (S.sel ? 'este día' : 'este mes') + ' en ' + deposito() + '.')) + '</p></div>' +
        '<button class="ci-mbtn primary" id="ciEmptyNew">' + ICO.plus + ' Nuevo inventario</button></div>';
      var b = list.querySelector('#ciEmptyNew'); if (b) b.addEventListener('click', function () { openModal(S.sel || todayISO()); });
      if (animate && G() && !reduce()) G().from(list.querySelector('.ci-empty').children, { opacity: 0, y: 12, scale: .96, duration: .4, stagger: .07, ease: 'back.out(1.6)', clearProps: 'all' });
      return;
    }
    list.innerHTML = rows.map(function (x, i) { return rowHtml(x, i); }).join('');
    wireList();
    if (animate && G() && !reduce()) G().from(list.querySelectorAll('.ci-row'), { opacity: 0, y: 6, duration: .3, stagger: { amount: 0.32 }, ease: 'power2.out', clearProps: 'all' });
  }
  function rowHtml(x, i) {
    var d = new Date(x.fecha + 'T00:00:00');
    var flags = '';
    var pf = progInfo(x.items || []);
    if (pf.fal > 0 || pf.sob > 0) flags += '<span class="ci-flag diff">Con diferencias</span>';
    else if (pf.t > 0 && pf.c === pf.t) flags += '<span class="ci-flag ok">' + ICO.chk + 'Sin diferencias</span>';
    if ((x.conteo_nro || 1) >= 2) flags += '<span class="ci-flag rec">2do conteo</span>';
    if (x.prioridad === 'ALTA') flags += '<span class="ci-flag alta">Alta prioridad</span>';
    return '<div class="ci-rowwrap" data-id="' + x.id + '">' +
      '<div class="ci-row st-' + x.estado + '" data-id="' + x.id + '" data-rowid="' + x.id + '" draggable="true">' +
      '<span class="ci-row__bar"></span>' +
      '<span class="ci-row__grip">' + ICO.grip + '</span>' +
      '<span class="ci-row__n">' + (i + 1) + '</span>' +
      '<div class="ci-row__date"><span class="d">' + d.getDate() + '</span><span class="m">' + MESES[d.getMonth()].slice(0, 3) + '</span></div>' +
      '<div class="ci-row__main"><div class="ci-row__ttl">' + esc(x.nombre) + (flags ? '<span class="ci-row__flags">' + flags + '</span>' : '') + '</div>' +
      '<div class="ci-row__meta">' +
        '<span class="ci-pill">' + ICO.clock + '<span>' + esc(x.hora) + '</span></span>' +
        '<span class="ci-pill">' + ICO.user + '<span>' + esc(x.responsable || '—') + '</span></span>' +
        '<span class="ci-pill">' + ICO.box + '<span>' + esc(x.sector) + ' · ' + (x.items ? x.items.length : 0) + ' ítems</span></span>' +
      '</div></div>' +
      '<span class="ci-badge-st st-' + x.estado + '">' + estBadgeInner(x.estado) + '</span>' +
      '<span class="ci-row__chev">' + ICO.chevronD + '</span>' +
      '</div>' +
      '<div class="ci-row-exp" hidden></div>' +
    '</div>';
  }
  function expInnerHtml(x) {
    var items = x.items || [];
    var p = progInfo(items);
    var updBtn = '<button type="button" class="ci-mbtn ghost ci-exp-upd">' + ICO.upload + ' Actualizar Excel SAP</button>';
    var delBtn = '<button type="button" class="ci-mbtn danger ci-exp-del">' + ICO.trash + ' Eliminar</button>';
    var verBtn = '<button type="button" class="ci-mbtn primary ci-exp-ver">' + ICO.list + ' Ver detalles</button>';
    var actions = '<div class="ci-exp-actions">' + delBtn + '<span class="ci-exp-actions__sp"></span>' + updBtn + verBtn + '</div>';
    if (!items.length) return '<div class="ci-exp-in">' +
      actions +
      '<div class="ci-items__empty" style="padding:12px 0">Sin materiales cargados en este inventario. Actualizá con el Excel de SAP.</div>' +
    '</div>';
    return '<div class="ci-exp-in">' +
      actions +
      '<div class="ci-cnt-head"><h4>Resumen de materiales</h4><div class="ci-cnt-sum">' + sumChips(p.ok, p.sob, p.fal) + '</div></div>' +
      '<div class="ci-prog"><div class="ci-prog__bar"><i style="width:' + p.pct + '%"></i></div><span class="ci-prog__txt">' + p.c + ' de ' + p.t + ' contados · ' + p.pct + '%</span></div>' +
      '<div class="ci-sumtable">' + matSumTable(items) + '</div>' +
    '</div>';
  }
  function paintEstados() {
    var box = S.root.querySelector('#ciEstados'); if (!box) return;
    var opts = [{ k: 'all', l: 'Todos', t: 'Todos' }].concat(EST_KEYS.map(function (k) { return { k: k, l: EST[k].label, t: EST[k].label }; }));
    box.innerHTML = opts.map(function (o) { return '<button class="' + (S.fEstado === o.k ? 'on e-' + o.k : '') + '" data-est="' + o.k + '" title="' + o.t + '">' + o.l + '</button>'; }).join('');
    box.querySelectorAll('[data-est]').forEach(function (b) { b.addEventListener('click', function () { S.fEstado = b.getAttribute('data-est'); paintList(true); }); });
  }
  function paintRespBtn() {
    var lbl = S.root.querySelector('#ciRespLbl'), btn = S.root.querySelector('#ciRespBtn');
    if (lbl) lbl.textContent = S.fResp || 'Responsable';
    if (btn) btn.classList.toggle('on', !!S.fResp);
  }
  function paintMarcaBtn() {
    var lbl = S.root.querySelector('#ciMarcaLbl'), btn = S.root.querySelector('#ciMarcaBtn');
    if (lbl) lbl.textContent = S.fMarca || 'Marca';
    if (btn) btn.classList.toggle('on', !!S.fMarca);
  }

  /* ── Interacciones ───────────────────────────────────────────────────── */
  function setDep(i) {
    if (i === S.depIdx) return; S.depIdx = i; S.sel = null; S.fResp = '';
    paintSeg(); paintKpis(); paintList(true);
    var grid = S.root.querySelector('#ciGrid');
    if (G() && !reduce()) {
      if (grid) G().fromTo(grid, { opacity: .5 }, { opacity: 1, duration: .25, ease: 'power2.out' });
      var act = S.root.querySelector('.ci-seg__btn.on');
      if (act) {
        G().fromTo(act, { scale: .92 }, { scale: 1, duration: .38, ease: 'back.out(3)', clearProps: 'transform' });
        var ic = act.querySelector('.ci-seg__ic svg'); if (ic) G().fromTo(ic, { scale: .4, rotate: -12 }, { scale: 1, rotate: 0, duration: .45, ease: 'back.out(4)' });
        var n = act.querySelector('.ci-seg__n'); if (n) G().fromTo(n, { scale: 1.45, opacity: .3 }, { scale: 1, opacity: 1, duration: .42, ease: 'back.out(2)' });
      }
    }
    paintCalendar(true);
  }
  function goMonth(delta) {
    var d = new Date(S.cur.y, S.cur.m + delta, 1); S.cur = { y: d.getFullYear(), m: d.getMonth() }; S.sel = null; S.fResp = '';
    refresh(true);
    var mo = S.root.querySelector('#ciMonth'); if (mo && G() && !reduce()) G().fromTo(mo, { opacity: 0, x: 8 }, { opacity: 1, x: 0, duration: .3, ease: 'power2.out' });
  }
  function goToday() { var d = new Date(); S.cur = { y: d.getFullYear(), m: d.getMonth() }; S.sel = null; refresh(true); }
  function selectDay(isoS) {
    S.sel = (S.sel === isoS ? null : isoS);
    paintCalendar(false); paintList(true);
    if (S.sel) { var c = S.root.querySelector('.ci-cell[data-iso="' + S.sel + '"]'); if (c && G() && !reduce()) G().fromTo(c, { scale: .94 }, { scale: 1, duration: .38, ease: 'back.out(2.4)' }); }
    // En móvil, al elegir un día pasamos a la Lista para ver/hacer los conteos de esa fecha.
    if (S.sel && isMobile()) setMView('list');
  }

  function wire() {
    var root = S.root;
    root.querySelector('#ciNew').addEventListener('click', function () { openModal(S.sel || todayISO()); });
    root.querySelector('#ciExport').addEventListener('click', exportExcel);
    root.querySelector('#ciPrev').addEventListener('click', function () { goMonth(-1); });
    root.querySelector('#ciNext').addEventListener('click', function () { goMonth(1); });
    root.querySelector('#ciHoy').addEventListener('click', goToday);
    root.querySelector('#ciVerMes').addEventListener('click', function () { S.sel = null; paintCalendar(false); paintList(true); });
    root.querySelector('#ciClear').addEventListener('click', function () { S.fEstado = 'all'; S.fResp = ''; S.fMarca = ''; paintList(true); });
    // dropdown responsable
    root.querySelector('#ciRespBtn').addEventListener('click', function (e) { e.stopPropagation(); toggleResp(); });
    // dropdown marca
    root.querySelector('#ciMarcaBtn').addEventListener('click', function (e) { e.stopPropagation(); toggleMarcaF(); });
  }
  function toggleResp() {
    var rwrap = S.root.querySelector('#ciResp');
    if (rwrap.classList.contains('open')) { closeResp(); return; }
    var opts = respList();
    var menu = el('<div class="ci-resp__menu"></div>');
    menu.innerHTML =
      '<button class="ci-resp__opt' + (!S.fResp ? ' on' : '') + '" data-r=""><span class="ci-resp__av">' + ICO.user + '</span>Todos</button>' +
      opts.map(function (r) { return '<button class="ci-resp__opt' + (S.fResp === r ? ' on' : '') + '" data-r="' + esc(r) + '"><span class="ci-resp__av">' + esc(r.charAt(0).toUpperCase()) + '</span>' + esc(r) + '</button>'; }).join('');
    rwrap.appendChild(menu); rwrap.classList.add('open');
    menu.querySelectorAll('[data-r]').forEach(function (b) { b.addEventListener('click', function () { S.fResp = b.getAttribute('data-r'); closeResp(); paintList(true); }); });
    if (G() && !reduce()) G().fromTo(menu, { opacity: 0, y: -6, scale: .97 }, { opacity: 1, y: 0, scale: 1, duration: .2, ease: 'back.out(2)', transformOrigin: 'top right' });
    setTimeout(function () { document.addEventListener('mousedown', onDocResp, true); document.addEventListener('keydown', onEscResp, true); }, 0);
  }
  function onDocResp(e) { var w = S.root && S.root.querySelector('#ciResp'); if (w && !w.contains(e.target)) closeResp(); }
  function onEscResp(e) { if (e.key === 'Escape') closeResp(); }
  function closeResp() {
    var w = S.root && S.root.querySelector('#ciResp'); if (!w) return;
    var m = w.querySelector('.ci-resp__menu'); if (m) m.remove(); w.classList.remove('open');
    document.removeEventListener('mousedown', onDocResp, true); document.removeEventListener('keydown', onEscResp, true);
  }
  function toggleMarcaF() {
    var wrap = S.root.querySelector('#ciMarcaF');
    if (wrap.classList.contains('open')) { closeMarcaF(); return; }
    var opts = marcaFilterList();
    var menu = el('<div class="ci-resp__menu"></div>');
    menu.innerHTML =
      '<button class="ci-resp__opt' + (!S.fMarca ? ' on' : '') + '" data-m=""><span class="ci-resp__av">' + ICO.tag + '</span>Todas</button>' +
      (opts.length ? opts.map(function (r) { return '<button class="ci-resp__opt' + (S.fMarca === r ? ' on' : '') + '" data-m="' + esc(r) + '"><span class="ci-resp__av">' + esc(r.charAt(0).toUpperCase()) + '</span>' + esc(r) + '</button>'; }).join('') : '<div class="ci-res__empty">Sin marcas este mes</div>');
    wrap.appendChild(menu); wrap.classList.add('open');
    menu.querySelectorAll('[data-m]').forEach(function (b) { b.addEventListener('click', function () { S.fMarca = b.getAttribute('data-m'); closeMarcaF(); paintList(true); }); });
    if (G() && !reduce()) G().fromTo(menu, { opacity: 0, y: -6, scale: .97 }, { opacity: 1, y: 0, scale: 1, duration: .2, ease: 'back.out(2)', transformOrigin: 'top right' });
    setTimeout(function () { document.addEventListener('mousedown', onDocMarcaF, true); document.addEventListener('keydown', onEscMarcaF, true); }, 0);
  }
  function onDocMarcaF(e) { var w = S.root && S.root.querySelector('#ciMarcaF'); if (w && !w.contains(e.target)) closeMarcaF(); }
  function onEscMarcaF(e) { if (e.key === 'Escape') closeMarcaF(); }
  function closeMarcaF() {
    var w = S.root && S.root.querySelector('#ciMarcaF'); if (!w) return;
    var m = w.querySelector('.ci-resp__menu'); if (m) m.remove(); w.classList.remove('open');
    document.removeEventListener('mousedown', onDocMarcaF, true); document.removeEventListener('keydown', onEscMarcaF, true);
  }

  function wireCalendar() {
    var grid = S.root.querySelector('#ciGrid');
    grid.querySelectorAll('.ci-cell').forEach(function (cell) {
      var isoS = cell.getAttribute('data-iso');
      // Click en la fecha → filtra la lista a ese día (toggle). El tooltip sigue en hover
      // y el arrastrar-para-reprogramar se mantiene.
      cell.addEventListener('click', function () { hideTip(); selectDay(isoS); });
      cell.addEventListener('dragover', function (e) { if (S.drag != null) { e.preventDefault(); cell.classList.add('over'); } });
      cell.addEventListener('dragleave', function () { cell.classList.remove('over'); });
      cell.addEventListener('drop', function (e) { e.preventDefault(); cell.classList.remove('over'); var id = +e.dataTransfer.getData('text/plain'); if (id) reschedule(id, isoS); S.drag = null; });
      cell.querySelectorAll('.ci-ev').forEach(function (ev) {
        var id = +ev.getAttribute('data-id');
        ev.addEventListener('mouseenter', function () { showTip(id, ev.getBoundingClientRect()); });
        ev.addEventListener('mouseleave', hideTip);
        ev.addEventListener('dragstart', function (e) { S.drag = id; hideTip(); e.dataTransfer.setData('text/plain', String(id)); e.dataTransfer.effectAllowed = 'move'; });
        ev.addEventListener('dragend', function () { S.drag = null; });
      });
    });
  }
  function collapseRow(wrap) {
    if (!wrap || !wrap.classList.contains('open')) return;
    var exp = wrap.querySelector('.ci-row-exp'); if (!exp) return;
    wrap.classList.remove('open');
    if (G() && !reduce()) {
      var inner = exp.querySelector('.ci-exp-in');
      var tl = G().timeline({ onComplete: function () { exp.hidden = true; exp.style.height = ''; exp.style.opacity = ''; exp.innerHTML = ''; } });
      if (inner) tl.to(inner.children, { opacity: 0, y: -6, duration: .16, stagger: { amount: .08, from: 'end' }, ease: 'power2.in' }, 0);
      tl.to(exp, { height: 0, duration: .34, ease: 'expo.inOut' }, .05);
    } else { exp.hidden = true; exp.innerHTML = ''; }
  }
  function expandRow(wrap) {
    var id = +wrap.getAttribute('data-id');
    var x = DATA.find(function (t) { return t.id === id; });
    var exp = wrap.querySelector('.ci-row-exp'); if (!exp || !x) return;
    exp.innerHTML = expInnerHtml(x);
    exp.hidden = false;
    wrap.classList.add('open');
    // "Ver detalles" → abre el modal en la vista de Resumen.
    var ver = exp.querySelector('.ci-exp-ver');
    if (ver) ver.addEventListener('click', function (e) { e.stopPropagation(); openDetail(id); });
    // "Actualizar Excel SAP" → recarga el Excel y refresca las cantidades.
    var upd = exp.querySelector('.ci-exp-upd');
    if (upd) upd.addEventListener('click', function (e) { e.stopPropagation(); openUpdateExcel(id); });
    // "Eliminar" → confirmación PRO.
    var del = exp.querySelector('.ci-exp-del');
    if (del) del.addEventListener('click', function (e) { e.stopPropagation(); openConfirmDelete(id); });
    if (G() && !reduce()) {
      G().set(exp, { height: 'auto', opacity: 1 });
      var h = exp.offsetHeight;
      var tl = G().timeline();
      tl.fromTo(exp, { height: 0 }, { height: h, duration: .44, ease: 'expo.out', onComplete: function () { exp.style.height = 'auto'; } }, 0);
      tl.from(exp.querySelectorAll('.ci-exp-in > *'), { opacity: 0, y: 10, duration: .34, stagger: { amount: .26 }, ease: 'power3.out', clearProps: 'all' }, .1);
    }
  }
  function toggleRow(wrap) {
    if (wrap.classList.contains('open')) { collapseRow(wrap); return; }
    // acordeón: cierra cualquier otra fila abierta
    var list = S.root.querySelector('#ciList');
    if (list) list.querySelectorAll('.ci-rowwrap.open').forEach(collapseRow);
    expandRow(wrap);
  }
  function wireList() {
    var list = S.root.querySelector('#ciList');
    list.querySelectorAll('.ci-rowwrap').forEach(function (wrap) {
      var row = wrap.querySelector('.ci-row');
      var id = +wrap.getAttribute('data-id');
      row.addEventListener('click', function (e) {
        if (e.target.closest('.ci-row__grip')) return; // el grip es solo para arrastrar
        toggleRow(wrap);
      });
      row.addEventListener('dragstart', function (e) { S.drag = id; e.dataTransfer.setData('text/plain', String(id)); e.dataTransfer.effectAllowed = 'move'; row.classList.add('drag'); collapseRow(wrap); });
      row.addEventListener('dragend', function () { S.drag = null; row.classList.remove('drag'); });
      row.addEventListener('dragover', function (e) { if (S.drag != null && S.drag !== id) { e.preventDefault(); row.classList.add('over'); } });
      row.addEventListener('dragleave', function () { row.classList.remove('over'); });
      row.addEventListener('drop', function (e) { e.preventDefault(); row.classList.remove('over'); var from = +e.dataTransfer.getData('text/plain'); if (from) reorder(from, id); S.drag = null; });
    });
  }

  function reschedule(id, isoS) {
    var x = DATA.find(function (t) { return t.id === id; }); if (!x || x.fecha === isoS) return;
    x.fecha = isoS;
    if (REMOTE) dbUpdate(id, { fecha: isoS });
    paintSeg(); paintKpis(); paintCalendar(false); paintList(false);
    var cell = S.root.querySelector('.ci-cell[data-iso="' + isoS + '"]');
    if (cell && G() && !reduce()) G().fromTo(cell, { scale: .9 }, { scale: 1, duration: .4, ease: 'back.out(2.2)' });
  }
  function reorder(fromId, targetId) {
    if (fromId === targetId) return;
    var cur = listRows();
    var fi = cur.findIndex(function (t) { return t.id === fromId; }), ti = cur.findIndex(function (t) { return t.id === targetId; });
    if (fi < 0 || ti < 0) return;
    var moved = cur.splice(fi, 1)[0]; cur.splice(ti, 0, moved);
    cur.forEach(function (t, i) { var o = DATA.find(function (z) { return z.id === t.id; }); if (o) o.orden = i; if (REMOTE) dbUpdate(t.id, { orden: i }); });
    paintList(false);
    var row = S.root.querySelector('.ci-row[data-rowid="' + fromId + '"]');
    if (row && G() && !reduce()) G().fromTo(row, { backgroundColor: 'rgba(8,119,175,.16)' }, { backgroundColor: 'rgba(255,255,255,0)', duration: .6, ease: 'power2.out', clearProps: 'background-color' });
  }

  /* ── Tooltip ─────────────────────────────────────────────────────────── */
  function showTip(id, rect) {
    var x = DATA.find(function (t) { return t.id === id; }); if (!x) return;
    hideTip();
    tipEl = el('<div class="ci-tip"></div>');
    tipEl.innerHTML =
      '<div class="ci-tip__h"><div class="t">' + esc(x.tipo) + '</div><div class="s">' + esc(x.hora) + ' · ' + esc(x.sector) + '</div></div>' +
      '<div class="ci-tip__b">' +
        '<div class="ci-tip__row">' + ICO.box + '<span>' + esc(x.nombre) + '</span></div>' +
        '<div class="ci-tip__row">' + ICO.pin + '<span>' + esc(x.ubicacion) + '</span></div>' +
        '<div class="ci-tip__row">' + ICO.user + '<span>Responsable: <b>' + esc(x.responsable || '—') + '</b></span></div>' +
        '<div class="ci-tip__row">' + ICO.box + '<span><b>' + (x.items ? x.items.length : 0) + '</b> ítems a contar</span></div>' +
        '<span class="ci-tip__st st-' + x.estado + '">' + estBadgeInner(x.estado) + '</span>' +
      '</div>';
    document.body.appendChild(tipEl);
    var W = 250, left = Math.max(8, Math.min(rect.left + rect.width / 2 - W / 2, window.innerWidth - W - 8));
    var below = rect.top < 260;
    tipEl.style.left = left + 'px';
    if (below) tipEl.style.top = (rect.bottom + 8) + 'px'; else tipEl.style.bottom = (window.innerHeight - rect.top + 8) + 'px';
    if (G() && !reduce()) G().fromTo(tipEl, { opacity: 0, y: 6, scale: .98 }, { opacity: 1, y: 0, scale: 1, duration: .18, ease: 'power2.out' });
  }
  function hideTip() {
    if (!tipEl) return; var t = tipEl; tipEl = null;
    if (G() && !reduce()) G().to(t, { opacity: 0, duration: .12, ease: 'power2.in', onComplete: function () { t.remove(); } }); else t.remove();
  }

  /* ── Modal crear (wizard 2 pasos) ────────────────────────────────────── */
  function openModal(fechaDef) {
    var ov = el('<div class="ci-ov"></div>');
    ov.innerHTML =
      '<div class="ci-modal" role="dialog" aria-modal="true">' +
        '<div class="ci-modal__h"><h3>Programar inventario</h3>' +
          '<div class="ci-steps">' +
            '<div class="ci-steps__i on" id="st1"><span class="ci-steps__n">1</span><span class="ci-steps__l">Datos</span></div>' +
            '<span class="ci-steps__bar"></span>' +
            '<div class="ci-steps__i" id="st2"><span class="ci-steps__n">2</span><span class="ci-steps__l">Mercaderías</span></div>' +
          '</div>' +
          '<button class="ci-modal__x" aria-label="Cerrar">' + ICO.x + '</button></div>' +
        '<div class="ci-modal__b">' +
          '<div class="ci-step" id="step1">' +
            '<div class="ci-grid3"><div class="ci-field"><label>Fecha *</label><input id="mFecha" type="date" value="' + fechaDef + '"></div>' +
            '<div class="ci-field"><label>Hora</label><input id="mHora" type="time" value="' + nowHM() + '"></div>' +
            '<div class="ci-field"><label>Depósito</label><div class="ci-dep-badge">' + DEP_ICO[S.depIdx] + '<span>' + esc(DEPOSITOS[S.depIdx]) + '</span></div></div></div>' +
            '<div class="ci-grid2"><div class="ci-field"><label>Sector</label><div id="mSector"></div></div>' +
            '<div class="ci-field"><label>Prioridad</label><div id="mPrio"></div></div></div>' +
            '<div class="ci-grid2"><div class="ci-field"><label>Responsable</label><input id="mResp" placeholder="Nombre del responsable"></div>' +
            '<div class="ci-field"><label>Ubicación</label><input id="mUbic" placeholder="Rack A01 – A20"></div></div>' +
            '<div class="ci-field"><label>Observación</label><textarea id="mObs" placeholder="Detalle del inventario…"></textarea></div>' +
          '</div>' +
          '<div class="ci-step" id="step2" hidden>' +
            '<div class="ci-step2-head"><h4>' + ICO.box + ' Materiales del inventario (SAP)</h4><span class="ci-items__count" id="mItemsCount" hidden></span></div>' +
            '<div class="ci-field"><label>Marca del inventario</label>' +
              '<div class="ci-combo" id="mMarcaCombo"><span class="ci-combo__ic">' + ICO.tag + '</span>' +
                '<input id="mMarca" placeholder="Elegí una marca o escribí una nueva…" autocomplete="off">' +
                '<span class="ci-combo__cv">' + ICO.chevronD + '</span>' +
                '<div class="ci-combo__menu" id="mMarcaMenu" hidden></div>' +
              '</div>' +
            '</div>' +
            '<div class="ci-imp" id="mImp">' +
              '<input type="file" id="mFile" accept=".xlsx,.xls,.csv" hidden>' +
              '<div class="ci-imp__drop" id="mDrop">' +
                '<span class="ci-imp__ic">' + ICO.upload + '</span>' +
                '<div class="ci-imp__txt"><b>Importá el Excel de SAP</b><span>Arrastrá el archivo acá o hacé clic para elegirlo · .xlsx</span></div>' +
                '<button type="button" class="ci-mbtn primary" id="mPick">' + ICO.upload + ' Elegir archivo</button>' +
              '</div>' +
              '<div class="ci-imp__prog" id="mProg" hidden>' +
                '<div class="ci-imp__pring"><svg viewBox="0 0 64 64"><circle class="bg" cx="32" cy="32" r="28"/><circle class="fg" id="mProgArc" cx="32" cy="32" r="28"/></svg><span class="ci-imp__ppct" id="mProgPct">0%</span></div>' +
                '<div class="ci-imp__pmeta"><b id="mProgName">Leyendo archivo…</b><span id="mProgSub">Procesando materiales</span></div>' +
              '</div>' +
              '<div class="ci-imp__done" id="mImpDone" hidden><span class="ci-imp__ic ok">' + ICO.chk + '</span><div class="ci-imp__txt"><b id="mImpFile">archivo.xlsx</b><span id="mImpStat">0 materiales</span></div><button type="button" class="ci-mbtn ghost" id="mReimp">' + ICO.upload + ' Cambiar archivo</button></div>' +
            '</div>' +
            '<div class="ci-items__list" id="mItemsList"></div>' +
            '<div class="ci-items__empty" id="mItemsEmpty" hidden>Todavía no importaste ningún material.</div>' +
          '</div>' +
        '</div>' +
        '<div class="ci-modal__f">' +
          '<button class="ci-mbtn ghost" id="mBack" style="margin-right:auto" hidden>' + ICO.left + ' Atrás</button>' +
          '<button class="ci-mbtn ghost" id="mCancel">Cancelar</button>' +
          '<button class="ci-mbtn primary" id="mNext">Siguiente ' + ICO.right + '</button>' +
          '<button class="ci-mbtn primary" id="mSave" hidden>' + ICO.plus + ' Programar</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);
    var selSector = mountSelect(ov.querySelector('#mSector'), SECTORES, SECTORES[0]);
    var selPrio = mountSelect(ov.querySelector('#mPrio'), ['NORMAL', 'ALTA', 'BAJA'], 'NORMAL');
    var depSel = S.depIdx;

    // ── Navegación de pasos ──
    var step = 1;
    function goStep(n) {
      step = n;
      ov.querySelector('#step1').hidden = n !== 1;
      ov.querySelector('#step2').hidden = n !== 2;
      ov.querySelector('#mBack').hidden = n === 1;
      ov.querySelector('#mNext').hidden = n === 2;
      var sv = ov.querySelector('#mSave'); sv.hidden = n === 1; sv.disabled = items.length === 0;
      var i1 = ov.querySelector('#st1'), i2 = ov.querySelector('#st2');
      i1.classList.toggle('on', n === 1); i2.classList.toggle('on', n === 2);
      var n1 = i1.querySelector('.ci-steps__n');
      if (n > 1) {
        i1.classList.add('done');
        if (n1.getAttribute('data-done') !== '1') {
          n1.setAttribute('data-done', '1'); n1.innerHTML = ICO.chk;
          if (G() && !reduce()) { var sv = n1.querySelector('svg'); if (sv) G().fromTo(sv, { scale: 0, rotate: -120 }, { scale: 1, rotate: 0, duration: .45, ease: 'back.out(3.5)' }); G().fromTo(i1, { scale: .9 }, { scale: 1, duration: .3, ease: 'back.out(3)' }); }
        }
      } else {
        i1.classList.remove('done');
        if (n1.getAttribute('data-done') === '1') { n1.setAttribute('data-done', ''); n1.textContent = '1'; }
      }
      var panel = ov.querySelector(n === 1 ? '#step1' : '#step2');
      if (G() && !reduce()) {
        G().fromTo(panel, { opacity: 0, x: n === 2 ? 22 : -22 }, { opacity: 1, x: 0, duration: .32, ease: 'power3.out', clearProps: 'all' });
        var kids = panel.querySelectorAll(':scope > .ci-field, :scope > .ci-grid2, :scope > .ci-grid3, :scope > .ci-step2-head, :scope > .ci-items__list');
        G().fromTo(kids, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .28, stagger: .045, ease: 'power2.out', delay: .06, clearProps: 'all' });
      }
      if (n === 2) setTimeout(function () { var f = ov.querySelector('#mPick'); if (f && !items.length) f.focus(); }, 90);
    }
    ov.querySelector('#mNext').addEventListener('click', function () { goStep(2); });
    ov.querySelector('#mBack').addEventListener('click', function () { goStep(1); });

    // ── Carga de materiales por Excel de SAP ──
    var items = [];
    var itList = ov.querySelector('#mItemsList'), itEmpty = ov.querySelector('#mItemsEmpty'), itCount = ov.querySelector('#mItemsCount');
    function renderItems() {
      itEmpty.hidden = items.length > 0;
      itCount.hidden = !items.length;
      itCount.textContent = items.length + (items.length === 1 ? ' material' : ' materiales');
      itList.innerHTML = items.map(function (it, i) {
        return '<div class="ci-selrow" data-i="' + i + '" title="' + esc(it.descripcion || '') + '">' +
          '<span class="ci-selrow__n">' + (i + 1) + '</span>' +
          '<span class="ci-selrow__cod">' + esc(it.codigo) + '</span>' +
          '<span class="ci-selrow__desc">' + esc(it.descripcion || '') + '</span>' +
          '<span class="ci-selrow__sap">SAP ' + (it.sap == null ? '—' : it.sap) + '</span>' +
          '<span class="ci-selrow__um">' + esc(it.um || 'UN') + '</span>' +
          '<button type="button" class="ci-selrow__x" data-del="' + i + '" aria-label="Quitar">' + ICO.x + '</button>' +
        '</div>';
      }).join('');
      itList.querySelectorAll('[data-del]').forEach(function (b) {
        b.addEventListener('click', function (e) { e.stopPropagation(); var row = b.closest('.ci-selrow'); var idx = +b.getAttribute('data-del');
          if (row && G() && !reduce()) { G().to(row, { opacity: 0, x: 16, height: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0, duration: .22, ease: 'power2.in', onComplete: function () { items.splice(idx, 1); renderItems(); } }); }
          else { items.splice(idx, 1); renderItems(); }
        });
      });
      var sv = ov.querySelector('#mSave');
      if (sv) { var was = sv.disabled; sv.disabled = items.length === 0; if (was && !sv.disabled && G() && !reduce()) G().fromTo(sv, { scale: .85 }, { scale: 1, duration: .32, ease: 'back.out(3)' }); }
    }

    // ── Marca: elegir existente o crear una nueva ──
    var marcaVal = '';
    var mkInput = ov.querySelector('#mMarca'), mkCombo = ov.querySelector('#mMarcaCombo'), mkMenu = ov.querySelector('#mMarcaMenu');
    function distinctMarcas() {
      var set = {};
      DATA.forEach(function (d) { var t = (d.tipo || '').trim(); if (t && t.toLowerCase() !== 'general') set[t] = 1; });
      try { (getMarcasReal() || []).forEach(function (o) { if (o && o.name) set[o.name] = 1; }); } catch (e) {}
      return Object.keys(set).sort(function (a, b) { return a.localeCompare(b); });
    }
    function renderMk() {
      var term = mkInput.value.trim(), tl = term.toLowerCase();
      var all = distinctMarcas();
      // Excluye el valor exacto ya escrito (para no mostrar una opción "duplicada" de lo tipeado).
      var matches = all.filter(function (m) { return m.toLowerCase().indexOf(tl) >= 0 && m.toLowerCase() !== tl; });
      var exact = all.some(function (m) { return m.toLowerCase() === tl; });
      var h = '';
      if (term && !exact) h += '<button type="button" class="ci-combo__opt ci-combo__create" data-v="' + esc(term) + '">' + ICO.plus + 'Crear «<b>' + esc(term) + '</b>»</button>';
      h += matches.map(function (m) { return '<button type="button" class="ci-combo__opt' + (m === marcaVal ? ' on' : '') + '" data-v="' + esc(m) + '"><span class="ci-combo__av">' + esc(m.charAt(0).toUpperCase()) + '</span>' + esc(m) + '</button>'; }).join('');
      if (!h) { closeMk(); return false; } // nada nuevo que ofrecer → no mostrar el menú
      mkMenu.innerHTML = h;
      mkMenu.querySelectorAll('[data-v]').forEach(function (b) { b.addEventListener('mousedown', function (e) { e.preventDefault(); pickMk(b.getAttribute('data-v')); }); });
      return true;
    }
    function openMk() { if (!mkMenu.hidden) return; if (!renderMk()) return; mkMenu.hidden = false; mkCombo.classList.add('open'); if (G() && !reduce()) G().fromTo(mkMenu, { opacity: 0, y: -6 }, { opacity: 1, y: 0, duration: .18, ease: 'power2.out' }); }
    function closeMk() { mkMenu.hidden = true; mkCombo.classList.remove('open'); }
    function pickMk(v) { marcaVal = v; mkInput.value = v; mkCombo.classList.remove('invalid'); closeMk(); }
    // Validación: la marca es obligatoria antes de importar / programar.
    function requireMarca() {
      if (marcaVal.trim()) { mkCombo.classList.remove('invalid'); return true; }
      mkCombo.classList.add('invalid');
      if (G() && !reduce()) G().fromTo(mkCombo, { x: -7 }, { x: 0, duration: .5, ease: 'elastic.out(1,0.4)' });
      flashOk('Falta la marca', 'Elegí o creá la marca del inventario antes de importar', false);
      try { mkInput.focus(); } catch (e) {}
      return false;
    }
    mkInput.addEventListener('focus', openMk);
    mkInput.addEventListener('input', function () { marcaVal = mkInput.value.trim(); if (marcaVal) mkCombo.classList.remove('invalid'); if (mkMenu.hidden) openMk(); else if (!renderMk()) { /* cerrado */ } });
    mkInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); marcaVal = mkInput.value.trim(); closeMk(); } else if (e.key === 'Escape') { closeMk(); } });
    mkInput.addEventListener('blur', function () { marcaVal = mkInput.value.trim(); setTimeout(closeMk, 140); });

    // ── Loader de importación 0→100% PRO ──
    var fileInput = ov.querySelector('#mFile'), drop = ov.querySelector('#mDrop'), prog = ov.querySelector('#mProg'), doneBox = ov.querySelector('#mImpDone');
    var RC = 2 * Math.PI * 28;
    function setProg(p) {
      var arc = ov.querySelector('#mProgArc'); if (arc) { arc.style.strokeDasharray = RC; arc.style.strokeDashoffset = RC * (1 - p); }
      var pct = ov.querySelector('#mProgPct'); if (pct) pct.textContent = Math.round(p * 100) + '%';
    }
    function runImport(file) {
      if (!file) return;
      if (!requireMarca()) return;  // la marca es obligatoria antes de importar
      if (typeof XLSX === 'undefined') { flashOk('Falta la librería', 'No se pudo cargar el lector de Excel', false); return; }
      drop.hidden = true; doneBox.hidden = true; prog.hidden = false; setProg(0);
      ov.querySelector('#mProgName').textContent = file.name;
      ov.querySelector('#mProgSub').textContent = 'Leyendo el archivo de SAP…';
      var parsed = null, err = null;
      readSapExcel(file).then(function (its) { parsed = its; }).catch(function (ex) { err = ex; });
      function finish() {
        var tries = 0;
        (function waitParse() {
          if (parsed == null && err == null && tries < 120) { tries++; return setTimeout(waitParse, 16); }
          setProg(1);
          if (err || !parsed || !parsed.length) {
            prog.hidden = true; drop.hidden = false;
            flashOk('No se pudo importar', err ? 'Archivo inválido o dañado' : 'No se encontraron materiales en el Excel', false);
            return;
          }
          items = parsed;
          ov.querySelector('#mImpFile').textContent = file.name;
          ov.querySelector('#mImpStat').textContent = items.length + ' material' + (items.length === 1 ? '' : 'es') + ' · SAP cargado';
          prog.hidden = true; doneBox.hidden = false;
          if (G() && !reduce()) G().fromTo(doneBox, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .3, ease: 'power2.out' });
          renderItems();
          if (G() && !reduce()) G().from(itList.querySelectorAll('.ci-selrow'), { opacity: 0, y: 8, duration: .28, stagger: { amount: .5 }, ease: 'power2.out', clearProps: 'all' });
        })();
      }
      if (G() && !reduce()) { var o = { v: 0 }; G().to(o, { v: 1, duration: 1.1, ease: 'power1.inOut', onUpdate: function () { setProg(o.v); }, onComplete: finish }); }
      else { setProg(1); finish(); }
    }
    ov.querySelector('#mPick').addEventListener('click', function (e) { e.stopPropagation(); if (!requireMarca()) return; fileInput.click(); });
    drop.addEventListener('click', function () { if (!requireMarca()) return; fileInput.click(); });
    fileInput.addEventListener('change', function () { if (fileInput.files && fileInput.files[0]) runImport(fileInput.files[0]); });
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('drag'); }); });
    ['dragleave', 'dragend'].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove('drag'); }); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('drag'); var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) runImport(f); });
    ov.querySelector('#mReimp').addEventListener('click', function () { doneBox.hidden = true; drop.hidden = false; fileInput.value = ''; items = []; renderItems(); });

    function close() { if (G() && !reduce()) { G().to(ov.querySelector('.ci-modal'), { opacity: 0, y: 10, scale: .97, duration: .16 }); G().to(ov, { opacity: 0, duration: .18, onComplete: function () { ov.remove(); } }); } else ov.remove(); }
    ov.querySelector('.ci-modal__x').addEventListener('click', close);
    ov.querySelector('#mCancel').addEventListener('click', close);
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) close(); });
    ov.querySelector('#mSave').addEventListener('click', function () {
      if (!requireMarca()) return;          // la marca es obligatoria
      var sector = selSector.getValue();
      var mc = marcaVal.trim();
      var marcaLbl = mc || sector;
      var obj = {
        fecha: ov.querySelector('#mFecha').value || todayISO(), hora: ov.querySelector('#mHora').value || '09:00',
        deposito: DEPOSITOS[depSel], sector: sector, tipo: mc || 'General',
        ubicacion: ov.querySelector('#mUbic').value.trim(), estado: 'programado', prioridad: selPrio.getValue(),
        responsable: ov.querySelector('#mResp').value.trim(), items: items.slice(), observacion: ov.querySelector('#mObs').value.trim(), diffs: false, orden: null,
      };
      S.depIdx = depSel;
      var okSub = marcaLbl + ' · ' + DEPOSITOS[depSel] + ' · ' + items.length + ' material' + (items.length === 1 ? '' : 'es');
      if (REMOTE) {
        var btn = ov.querySelector('#mSave'); if (btn) { btn.disabled = true; }
        dbCreate(obj).then(function (id) {
          if (!id) { if (btn) btn.disabled = false; flashOk('No se pudo guardar', 'El servidor no respondió. Probá de nuevo', false); return; }
          close(); flashOk('Inventario programado', okSub); refresh(true);
        }).catch(function () { if (btn) btn.disabled = false; flashOk('Error al guardar', 'Revisá la conexión con el servidor', false); });
      }
      else {
        obj.id = seq; obj.codigo = 'INV-' + pad(1000 + seq++); obj.nombre = 'Inventario ' + marcaLbl;
        DATA.push(obj); close(); flashOk('Inventario programado', okSub); paintSeg(); paintKpis(); paintCalendar(true); paintList(true);
      }
    });
    if (G() && !reduce()) {
      G().fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .18 });
      G().fromTo(ov.querySelector('.ci-modal'), { opacity: 0, y: 20, scale: .96 }, { opacity: 1, y: 0, scale: 1, duration: .32, ease: 'power3.out' });
      G().from(ov.querySelectorAll('#step1 > .ci-field, #step1 > .ci-grid2, #step1 > .ci-grid3'), { opacity: 0, y: 10, duration: .3, stagger: .04, ease: 'power2.out', delay: .12, clearProps: 'all' });
    }
  }
  function nowHM() { var d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  /* ── Editar datos de un inventario (incluida la marca) ───────────────── */
  function openEditData(id, onSaved) {
    var x = DATA.find(function (t) { return t.id === id; }); if (!x) return;
    var ov = el('<div class="ci-ov"></div>');
    ov.innerHTML =
      '<div class="ci-modal" role="dialog" aria-modal="true" style="width:min(640px,100%);min-height:auto">' +
        '<div class="ci-modal__h"><h3>Editar datos</h3><button class="ci-modal__x" aria-label="Cerrar">' + ICO.x + '</button></div>' +
        '<div class="ci-modal__b">' +
          '<div class="ci-grid3">' +
            '<div class="ci-field"><label>Fecha *</label><input id="eFecha" type="date" value="' + esc(x.fecha) + '"></div>' +
            '<div class="ci-field"><label>Hora</label><input id="eHora" type="time" value="' + esc(x.hora || '') + '"></div>' +
            '<div class="ci-field"><label>Prioridad</label><div id="ePrio"></div></div>' +
          '</div>' +
          '<div class="ci-grid2">' +
            '<div class="ci-field"><label>Depósito</label><div id="eDep"></div></div>' +
            '<div class="ci-field"><label>Sector</label><div id="eSector"></div></div>' +
          '</div>' +
          '<div class="ci-field"><label>Marca del inventario *</label><input id="eMarca" value="' + esc(x.tipo && x.tipo !== 'General' ? x.tipo : '') + '" placeholder="Marca del inventario" autocomplete="off"></div>' +
          '<div class="ci-grid2">' +
            '<div class="ci-field"><label>Responsable</label><input id="eResp" value="' + esc(x.responsable || '') + '" placeholder="Nombre del responsable"></div>' +
            '<div class="ci-field"><label>Ubicación</label><input id="eUbic" value="' + esc(x.ubicacion || '') + '" placeholder="Rack A01 – A20"></div>' +
          '</div>' +
          '<div class="ci-field"><label>Observación</label><textarea id="eObs" placeholder="Detalle del inventario…">' + esc(x.observacion || '') + '</textarea></div>' +
        '</div>' +
        '<div class="ci-modal__f"><button class="ci-mbtn ghost" id="eCancel">Cancelar</button><button class="ci-mbtn primary" id="eSave">' + ICO.chk + ' Guardar cambios</button></div>' +
      '</div>';
    document.body.appendChild(ov);
    var selPrio = mountSelect(ov.querySelector('#ePrio'), ['NORMAL', 'ALTA', 'BAJA'], x.prioridad || 'NORMAL');
    var selDep = mountSelect(ov.querySelector('#eDep'), DEPOSITOS, x.deposito || DEPOSITOS[0]);
    var selSec = mountSelect(ov.querySelector('#eSector'), SECTORES, x.sector || SECTORES[0]);
    function close() { if (G() && !reduce()) { G().to(ov.querySelector('.ci-modal'), { opacity: 0, y: 10, scale: .97, duration: .16 }); G().to(ov, { opacity: 0, duration: .18, onComplete: function () { ov.remove(); } }); } else ov.remove(); }
    ov.querySelector('.ci-modal__x').addEventListener('click', close);
    ov.querySelector('#eCancel').addEventListener('click', close);
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) close(); });
    var mi = ov.querySelector('#eMarca');
    mi.addEventListener('input', function () { mi.classList.remove('invalid'); });
    ov.querySelector('#eSave').addEventListener('click', function () {
      var marca = mi.value.trim();
      if (!marca) { mi.classList.add('invalid'); if (G() && !reduce()) G().fromTo(mi, { x: -6 }, { x: 0, duration: .5, ease: 'elastic.out(1,0.4)' }); flashOk('Falta la marca', 'La marca del inventario es obligatoria', false); mi.focus(); return; }
      x.fecha = ov.querySelector('#eFecha').value || x.fecha;
      x.hora = ov.querySelector('#eHora').value || '';
      x.prioridad = selPrio.getValue();
      x.deposito = selDep.getValue();
      x.sector = selSec.getValue();
      x.tipo = marca;
      x.responsable = ov.querySelector('#eResp').value.trim();
      x.ubicacion = ov.querySelector('#eUbic').value.trim();
      x.observacion = ov.querySelector('#eObs').value.trim();
      x.nombre = 'Inventario ' + (x.tipo || x.sector);
      if (REMOTE) dbUpdate(x.id, { fecha: x.fecha, hora: x.hora || null, deposito: x.deposito, sector: x.sector, marca: x.tipo, prioridad: x.prioridad, responsable: x.responsable || null, ubicacion: x.ubicacion || null, observacion: x.observacion || null });
      close();
      flashOk('Datos actualizados', x.nombre);
      paintSeg(); paintKpis(); paintCalendar(false); paintList(true);
      if (onSaved) onSaved();
    });
    if (G() && !reduce()) {
      G().fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .16 });
      G().fromTo(ov.querySelector('.ci-modal'), { opacity: 0, y: 18, scale: .96 }, { opacity: 1, y: 0, scale: 1, duration: .3, ease: 'power3.out' });
      G().from(ov.querySelectorAll('.ci-modal__b .ci-field, .ci-modal__b .ci-grid2, .ci-modal__b .ci-grid3'), { opacity: 0, y: 8, duration: .28, stagger: .04, ease: 'power2.out', delay: .1, clearProps: 'all' });
    }
  }

  /* ── Actualizar un inventario recargando el Excel de SAP ─────────────── */
  function openUpdateExcel(id) {
    var x = DATA.find(function (t) { return t.id === id; }); if (!x) return;
    var ov = el('<div class="ci-ov"></div>');
    ov.innerHTML =
      '<div class="ci-modal" role="dialog" aria-modal="true" style="width:min(560px,100%)">' +
        '<div class="ci-modal__h"><h3>Actualizar desde SAP</h3><button class="ci-modal__x" aria-label="Cerrar">' + ICO.x + '</button></div>' +
        '<div class="ci-modal__b">' +
          '<p class="ci-upd-lead">Volvé a cargar el Excel de SAP para <b>' + esc(x.nombre) + '</b>. Se actualizan las cantidades de SAP y se conserva lo ya contado.</p>' +
          '<div class="ci-imp">' +
            '<input type="file" id="uFile" accept=".xlsx,.xls,.csv" hidden>' +
            '<div class="ci-imp__drop" id="uDrop">' +
              '<span class="ci-imp__ic">' + ICO.upload + '</span>' +
              '<div class="ci-imp__txt"><b>Importá el Excel de SAP</b><span>Arrastrá el archivo acá o hacé clic para elegirlo · .xlsx</span></div>' +
              '<button type="button" class="ci-mbtn primary" id="uPick">' + ICO.upload + ' Elegir archivo</button>' +
            '</div>' +
            '<div class="ci-imp__prog" id="uProg" hidden>' +
              '<div class="ci-imp__pring"><svg viewBox="0 0 64 64"><circle class="bg" cx="32" cy="32" r="28"/><circle class="fg" id="uProgArc" cx="32" cy="32" r="28"/></svg><span class="ci-imp__ppct" id="uProgPct">0%</span></div>' +
              '<div class="ci-imp__pmeta"><b id="uProgName">Leyendo archivo…</b><span id="uProgSub">Actualizando materiales</span></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="ci-modal__f"><button class="ci-mbtn ghost" id="uCancel">Cancelar</button></div>' +
      '</div>';
    document.body.appendChild(ov);
    var fileInput = ov.querySelector('#uFile'), drop = ov.querySelector('#uDrop'), prog = ov.querySelector('#uProg');
    var RC = 2 * Math.PI * 28;
    function setProg(p) { var arc = ov.querySelector('#uProgArc'); if (arc) { arc.style.strokeDasharray = RC; arc.style.strokeDashoffset = RC * (1 - p); } var pct = ov.querySelector('#uProgPct'); if (pct) pct.textContent = Math.round(p * 100) + '%'; }
    function close() { if (G() && !reduce()) { G().to(ov.querySelector('.ci-modal'), { opacity: 0, y: 10, scale: .97, duration: .16 }); G().to(ov, { opacity: 0, duration: .18, onComplete: function () { ov.remove(); } }); } else ov.remove(); }
    ov.querySelector('.ci-modal__x').addEventListener('click', close);
    ov.querySelector('#uCancel').addEventListener('click', close);
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) close(); });
    function runUpdate(file) {
      if (!file) return;
      if (typeof XLSX === 'undefined') { flashOk('Falta la librería', 'No se pudo cargar el lector de Excel', false); return; }
      drop.hidden = true; prog.hidden = false; setProg(0);
      ov.querySelector('#uProgName').textContent = file.name;
      var parsed = null, err = null;
      readSapExcel(file).then(function (its) { parsed = its; }).catch(function (ex) { err = ex; });
      function finish() {
        var tries = 0;
        (function waitParse() {
          if (parsed == null && err == null && tries < 120) { tries++; return setTimeout(waitParse, 16); }
          setProg(1);
          if (err || !parsed || !parsed.length) { prog.hidden = true; drop.hidden = false; flashOk('No se pudo importar', err ? 'Archivo inválido o dañado' : 'No se encontraron materiales', false); return; }
          x.items = (x.items || []).map(function (i) { return typeof i === 'string' ? { codigo: i, descripcion: '', um: 'UN' } : i; });
          var res = mergeSapItems(x.items, parsed);
          x.diffs = x.items.some(function (it) { return it.diff != null && it.diff !== 0; });
          if (REMOTE) dbSaveConteo(x.id, x.items, x.estado, x.diffs);
          close();
          flashOk('SAP actualizado', res.upd + ' actualizado' + (res.upd === 1 ? '' : 's') + (res.add ? ' · ' + res.add + ' nuevo' + (res.add === 1 ? '' : 's') : ''));
          paintKpis(); paintCalendar(false); paintList(true);
        })();
      }
      if (G() && !reduce()) { var o = { v: 0 }; G().to(o, { v: 1, duration: 1.1, ease: 'power1.inOut', onUpdate: function () { setProg(o.v); }, onComplete: finish }); }
      else { setProg(1); finish(); }
    }
    ov.querySelector('#uPick').addEventListener('click', function (e) { e.stopPropagation(); fileInput.click(); });
    drop.addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () { if (fileInput.files && fileInput.files[0]) runUpdate(fileInput.files[0]); });
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('drag'); }); });
    ['dragleave', 'dragend'].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove('drag'); }); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('drag'); var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) runUpdate(f); });
    if (G() && !reduce()) { G().fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .18 }); G().fromTo(ov.querySelector('.ci-modal'), { opacity: 0, y: 20, scale: .96 }, { opacity: 1, y: 0, scale: 1, duration: .32, ease: 'power3.out' }); }
  }

  /* ── Confirmación PRO para eliminar un inventario ────────────────────── */
  function openConfirmDelete(id) {
    var x = DATA.find(function (t) { return t.id === id; }); if (!x) return;
    var ov = el('<div class="ci-ov ci-ov--confirm"></div>');
    ov.innerHTML =
      '<div class="ci-confirm" role="alertdialog" aria-modal="true">' +
        '<div class="ci-confirm__ic">' + ICO.trash + '</div>' +
        '<h3 class="ci-confirm__ttl">¿Eliminar este inventario?</h3>' +
        '<p class="ci-confirm__txt">Vas a eliminar <b>' + esc(x.nombre) + '</b> del ' + esc(x.fecha) + ' · ' + esc(x.deposito || '') + '.<br>Se borran también sus <b>' + (x.items ? x.items.length : 0) + '</b> materiales y su conteo. Esta acción no se puede deshacer.</p>' +
        '<div class="ci-confirm__f">' +
          '<button class="ci-mbtn ghost" id="cfCancel">Cancelar</button>' +
          '<button class="ci-mbtn danger" id="cfOk">' + ICO.trash + ' Sí, eliminar</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);
    var card = ov.querySelector('.ci-confirm');
    function close(cb) {
      if (G() && !reduce()) { G().to(card, { opacity: 0, y: 10, scale: .96, duration: .16, ease: 'power2.in' }); G().to(ov, { opacity: 0, duration: .18, onComplete: function () { ov.remove(); if (cb) cb(); } }); }
      else { ov.remove(); if (cb) cb(); }
    }
    ov.querySelector('#cfCancel').addEventListener('click', function () { close(); });
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) close(); });
    document.addEventListener('keydown', function esc2(e) { if (e.key === 'Escape') { document.removeEventListener('keydown', esc2); close(); } });
    ov.querySelector('#cfOk').addEventListener('click', function () {
      var btn = ov.querySelector('#cfOk'); btn.disabled = true;
      function done() {
        var wrap = S.root.querySelector('.ci-rowwrap[data-id="' + id + '"]');
        var i = DATA.findIndex(function (t) { return t.id === id; }); if (i >= 0) DATA.splice(i, 1);
        close(function () {
          if (wrap && G() && !reduce()) { G().to(wrap, { opacity: 0, x: 24, height: 0, marginBottom: 0, duration: .28, ease: 'power2.in', onComplete: function () { paintSeg(); paintKpis(); paintCalendar(false); paintList(true); } }); }
          else { paintSeg(); paintKpis(); paintCalendar(false); paintList(true); }
          flashOk('Inventario eliminado', x.nombre);
        });
      }
      if (REMOTE) dbDelete(id).then(function (ok) { if (!ok) { btn.disabled = false; flashOk('No se pudo eliminar', 'Revisá la conexión con el servidor', false); return; } done(); });
      else done();
    });
    if (G() && !reduce()) {
      G().fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .16 });
      G().fromTo(card, { opacity: 0, y: 18, scale: .92 }, { opacity: 1, y: 0, scale: 1, duration: .34, ease: 'back.out(1.8)' });
      var ic = ov.querySelector('.ci-confirm__ic'); if (ic) G().fromTo(ic, { scale: 0, rotate: -30 }, { scale: 1, rotate: 0, duration: .5, ease: 'back.out(3)', delay: .08 });
    }
  }

  // Flash de éxito centrado con check azul PRO (rápido y fluido).
  function flashOk(msg, sub, ok) {
    if (ok === undefined) ok = true;
    var path = ok ? 'M15 27l7 7 15-16' : 'M18 18l16 16M34 18L18 34';
    var ov = el('<div class="ci-flash' + (ok ? '' : ' ci-flash--err') + '"><div class="ci-flash__card">' +
      '<div class="ci-flash__badge"><svg viewBox="0 0 52 52"><circle class="ci-flash__ring" cx="26" cy="26" r="24"/><path class="ci-flash__tick" d="' + path + '"/></svg></div>' +
      '<div class="ci-flash__txt">' + esc(msg || 'Inventario programado') + '</div>' +
      (sub ? '<div class="ci-flash__sub">' + esc(sub) + '</div>' : '') +
      '</div></div>');
    document.body.appendChild(ov);
    if (!G() || reduce()) { setTimeout(function () { ov.remove(); }, 900); return; }
    var card = ov.querySelector('.ci-flash__card'), tick = ov.querySelector('.ci-flash__tick');
    var L = tick.getTotalLength ? tick.getTotalLength() : 40;
    G().set(tick, { strokeDasharray: L, strokeDashoffset: L });
    var tl = G().timeline({ onComplete: function () { ov.remove(); } });
    tl.fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .12, ease: 'power2.out' });
    tl.fromTo(card, { scale: .6, y: 12 }, { scale: 1, y: 0, duration: .34, ease: 'back.out(2.4)' }, 0);
    tl.to(tick, { strokeDashoffset: 0, duration: .3, ease: 'power2.out' }, .13);
    tl.to(card, { scale: 1.05, duration: .12, yoyo: true, repeat: 1, ease: 'power1.inOut' }, .42);
    tl.to(ov, { opacity: 0, duration: .22, ease: 'power2.in' }, '+=' + (ok ? 0.55 : 1.4));
  }
  /* ── Exportar a Excel (.xls HTML estilado, sin librería) ─────────────── */
  function exportExcel() {
    var mesLbl = MESES[S.cur.m] + ' ' + S.cur.y;
    var rows = monthRows().slice().sort(function (a, b) { return a.fecha === b.fecha ? (a.hora || '99').localeCompare(b.hora || '99') : a.fecha.localeCompare(b.fecha); });
    if (!rows.length) { flashOk('Sin inventarios', 'No hay datos para exportar en ' + mesLbl, false); return; }
    var estLbl = { programado: 'Programado', en_proceso: 'En proceso', realizado: 'Realizado', pendiente: 'Pendiente' };
    var by = { programado: 0, en_proceso: 0, realizado: 0, pendiente: 0 };
    rows.forEach(function (r) { by[r.estado] = (by[r.estado] || 0) + 1; });
    var incid = 0, sob = 0, fal = 0;
    rows.forEach(function (r) { (r.items || []).forEach(function (it) { if (it.diff != null && it.diff !== 0) { incid++; if (it.diff > 0) sob++; else fal++; } }); });
    var cumpl = rows.length ? Math.round(by.realizado / rows.length * 100) : 0;
    var byDate = {}, order = [];
    rows.forEach(function (r) { if (!byDate[r.fecha]) { byDate[r.fecha] = { inv: 0, real: 0, pend: 0, inc: 0, dep: {} }; order.push(r.fecha); } var d = byDate[r.fecha]; d.inv++; if (r.estado === 'realizado') d.real++; else d.pend++; (r.items || []).forEach(function (it) { if (it.diff != null && it.diff !== 0) d.inc++; }); });
    var HB = 'background:#0B5F8D;color:#ffffff;font-weight:bold;padding:6px 9px;border:1px solid #0a5680;';
    var TD = 'padding:5px 9px;border:1px solid #e4ecf3;';
    var kpiC = 'padding:10px 14px;border:1px solid #cfe0ee;text-align:center;background:#f7fbff;';
    function estColor(e) { return e === 'realizado' ? '#127a4b' : e === 'en_proceso' ? '#a9740c' : e === 'pendiente' ? '#c0392b' : '#0b5f8d'; }
    function diffCell(d) { if (d == null) return '<td style="' + TD + 'color:#8a99a8">—</td>'; if (d === 0) return '<td style="' + TD + 'background:#e9f7ef;color:#127a4b;font-weight:bold">0 · Coincide</td>'; if (d > 0) return '<td style="' + TD + 'background:#eef5fc;color:#0b5f8d;font-weight:bold">+' + d + ' · Sobra</td>'; return '<td style="' + TD + 'background:#fdeded;color:#c0392b;font-weight:bold">' + d + ' · Faltante</td>'; }
    var h = '';
    h += '<h2 style="font-family:Arial;color:#0B5F8D;margin:0 0 2px">ALAS · Calendario de Inventarios</h2>';
    h += '<div style="font-family:Arial;font-size:12px;color:#475569;margin-bottom:12px">' + esc(mesLbl) + ' · Generado ' + new Date().toLocaleString('es-PY') + '</div>';
    h += '<table style="border-collapse:collapse;font-family:Arial;font-size:12px;margin-bottom:16px"><tr>'
      + '<td style="' + kpiC + '"><span style="font-size:18px;font-weight:bold">' + rows.length + '</span><br>Inventarios</td>'
      + '<td style="' + kpiC + 'color:#127a4b"><span style="font-size:18px;font-weight:bold">' + by.realizado + '</span><br>Realizados</td>'
      + '<td style="' + kpiC + 'color:#a9740c"><span style="font-size:18px;font-weight:bold">' + by.en_proceso + '</span><br>En proceso</td>'
      + '<td style="' + kpiC + 'color:#0b5f8d"><span style="font-size:18px;font-weight:bold">' + by.programado + '</span><br>Programados</td>'
      + '<td style="' + kpiC + '"><span style="font-size:18px;font-weight:bold">' + cumpl + '%</span><br>Cumplimiento</td>'
      + '<td style="' + kpiC + 'color:#c0392b"><span style="font-size:18px;font-weight:bold">' + incid + '</span><br>Incidencias</td>'
      + '</tr></table>';
    h += '<h3 style="font-family:Arial;color:#0B5F8D;margin:0 0 4px">Resumen por fecha</h3>';
    h += '<table style="border-collapse:collapse;font-family:Arial;font-size:12px;margin-bottom:18px"><tr>'
      + '<th style="' + HB + '">Fecha</th><th style="' + HB + '">Inventarios</th><th style="' + HB + '">Realizados</th><th style="' + HB + '">Pendientes</th><th style="' + HB + '">Incidencias</th></tr>';
    order.forEach(function (f) { var d = byDate[f]; h += '<tr><td style="' + TD + '">' + f + '</td><td style="' + TD + 'text-align:center">' + d.inv + '</td><td style="' + TD + 'text-align:center">' + d.real + '</td><td style="' + TD + 'text-align:center">' + d.pend + '</td><td style="' + TD + 'text-align:center;color:#c0392b;font-weight:bold">' + d.inc + '</td></tr>'; });
    h += '</table>';
    h += '<h3 style="font-family:Arial;color:#0B5F8D;margin:0 0 4px">Detalle de conteo</h3>';
    h += '<table style="border-collapse:collapse;font-family:Arial;font-size:11px"><tr>'
      + ['Fecha', 'Hora', 'Inventario', 'Depósito', 'Sector', 'Marca', 'Responsable', 'Estado', 'Material', 'Descripción', 'SAP', 'Contado', 'Diferencia', 'Motivo', 'Nota'].map(function (x) { return '<th style="' + HB + '">' + x + '</th>'; }).join('') + '</tr>';
    rows.forEach(function (r) {
      var head = '<td style="' + TD + '">' + r.fecha + '</td><td style="' + TD + '">' + esc(r.hora || '') + '</td><td style="' + TD + '">' + esc(r.codigo) + '</td><td style="' + TD + '">' + esc(r.deposito || '') + '</td><td style="' + TD + '">' + esc(r.sector || '') + '</td><td style="' + TD + '">' + esc(r.tipo || '') + '</td><td style="' + TD + '">' + esc(r.responsable || '') + '</td><td style="' + TD + 'color:' + estColor(r.estado) + ';font-weight:bold">' + (estLbl[r.estado] || r.estado) + '</td>';
      var its = r.items || [];
      if (!its.length) { h += '<tr>' + head + '<td style="' + TD + '" colspan="7">Sin materiales cargados</td></tr>'; return; }
      its.forEach(function (it) {
        h += '<tr>' + head + '<td style="' + TD + '">' + esc(it.codigo) + '</td><td style="' + TD + '">' + esc(it.descripcion || '') + '</td><td style="' + TD + 'text-align:right">' + (it.sap == null ? '' : it.sap) + '</td><td style="' + TD + 'text-align:right">' + (it.contado == null ? '' : it.contado) + '</td>' + diffCell(it.diff) + '<td style="' + TD + '">' + esc(it.motivo || '') + '</td><td style="' + TD + '">' + esc(it.nota || '') + '</td></tr>';
      });
    });
    h += '</table>';
    var full = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body>' + h + '</body></html>';
    var blob = new Blob(['﻿' + full], { type: 'application/vnd.ms-excel' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = 'Inventarios_' + MESES[S.cur.m] + '_' + S.cur.y + '.xls';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 120);
    flashOk('Excel exportado', mesLbl + ' · ' + rows.length + ' inventarios · ' + incid + ' incidencias');
  }

  // "Marca / familia": el Excel no tiene columna Marca → agrupamos por la 1ª palabra de la descripción.
  function familyOf(d) { return String(d || '').trim().split(/\s+/)[0].toUpperCase(); }
  var _marcas = null;
  function getMarcas() {
    if (_marcas) return _marcas;
    var c = {}; (window.MERCADERIAS_DEMO || []).forEach(function (m) { var f = familyOf(m.descripcion); if (f) c[f] = (c[f] || 0) + 1; });
    _marcas = Object.keys(c).map(function (k) { return { name: k, n: c[k] }; }).sort(function (a, b) { return b.n - a.n; });
    return _marcas;
  }
  // Marcas REALES detectadas en el catálogo (campo marca), con cantidad.
  var _marcasReal = null;
  function getMarcasReal() {
    if (_marcasReal) return _marcasReal;
    var c = {}; (window.MERCADERIAS_DEMO || []).forEach(function (m) { if (m.marca) c[m.marca] = (c[m.marca] || 0) + 1; });
    _marcasReal = Object.keys(c).map(function (k) { return { name: k, n: c[k] }; }).sort(function (a, b) { return b.n - a.n; });
    return _marcasReal;
  }

  /* ── Detalle + Conteo ────────────────────────────────────────────────── */
  function openDetail(id, start) {
    var x = DATA.find(function (t) { return t.id === id; }); if (!x) return;
    var itemsArr = (x.items || []).map(function (i) { return typeof i === 'string' ? { codigo: i, descripcion: '', um: 'UN' } : i; });
    x.items = itemsArr; // normaliza
    var activeCount = x.conteo_nro || 1;           // 1 = primer conteo, 2 = recuento
    function itVal(it) { return activeCount === 2 ? it.contado2 : it.contado; }
    function hasRecount() { return activeCount >= 2 || itemsArr.some(function (it) { return it.contado2 != null; }); }
    var ov = el('<div class="ci-ov"></div>');
    function drow(k, v) { return '<div class="ci-detail-row"><span class="k">' + k + '</span><span class="v">' + esc(v) + '</span></div>'; }
    function gridHtml() {
      return drow('Código', x.codigo) + drow('Depósito', x.deposito) + drow('Sector', x.sector) + drow('Fecha', x.fecha) +
        drow('Hora', x.hora) + drow('Responsable', x.responsable || '—') + drow('Marca/familia', x.tipo) + drow('Prioridad', x.prioridad);
    }
    function cntCard(it, i) {
      var lbl = activeCount === 2 ? '2do conteo' : 'Contado';
      return '<div class="ci-cnt" data-i="' + i + '">' +
        '<div class="ci-cnt__mat"><span class="ci-cnt__cod">' + esc(it.codigo) + '</span><span class="ci-cnt__desc">' + esc(it.descripcion || '') + '</span></div>' +
        '<div class="ci-cnt__grid">' +
          '<div class="ci-cnt__f"><label>Figura en SAP</label><input type="number" min="0" class="cnt-sap" value="' + (it.sap == null ? '' : it.sap) + '" placeholder="0"></div>' +
          '<div class="ci-cnt__f"><label>' + lbl + '</label><input type="number" min="0" class="cnt-cont" value="' + (itVal(it) == null ? '' : itVal(it)) + '" placeholder="0"></div>' +
          '<div class="ci-diff"><span class="ci-diff__n">—</span><span class="ci-diff__l">Sin datos</span></div>' +
        '</div>' +
        '<div class="ci-cnt__motivo" hidden><div class="cnt-mot"></div><input class="cnt-nota" placeholder="Nota (opcional)" value="' + esc(it.nota || '') + '"></div>' +
      '</div>';
    }
    function diffPill(d) { if (d == null) return '<span class="ci-dpill nd">Sin contar</span>'; if (d === 0) return '<span class="ci-dpill ok">' + ICO.chk + 'Coincide</span>'; if (d > 0) return '<span class="ci-dpill sob">+' + d + ' Sobra</span>'; return '<span class="ci-dpill fal">' + d + ' Faltante</span>'; }
    function sumTableHtml() {
      var rec = hasRecount();
      var head = rec
        ? '<tr><th>#</th><th>Material</th><th>SAP</th><th>1er conteo</th><th>2do conteo</th><th>Diferencia</th><th>Recuento</th></tr>'
        : '<tr><th>#</th><th>Material</th><th>SAP</th><th>Contado</th><th>Diferencia</th><th>Motivo</th></tr>';
      return '<table class="ci-st"><thead>' + head + '</thead><tbody>' +
        itemsArr.map(function (it, i) {
          var base = '<td class="c">' + (i + 1) + '</td>' +
            '<td><span class="ci-st__cod">' + esc(it.codigo) + '</span> <span class="ci-st__desc">' + esc(it.descripcion || '') + '</span></td>' +
            '<td class="c">' + (it.sap == null ? '—' : it.sap) + '</td>';
          if (rec) {
            var mismatch = it.contado != null && it.contado2 != null && it.contado !== it.contado2;
            var recCell = (it.contado == null || it.contado2 == null) ? '<span class="ci-st__rec nd">—</span>'
              : (mismatch ? '<span class="ci-st__rec ne">≠ Revisar</span>' : '<span class="ci-st__rec ok">' + ICO.chk + '</span>');
            return '<tr' + (mismatch ? ' class="rec-ne"' : '') + '>' + base +
              '<td class="c">' + (it.contado == null ? '—' : it.contado) + '</td>' +
              '<td class="c"><b>' + (it.contado2 == null ? '—' : it.contado2) + '</b></td>' +
              '<td>' + diffPill(it.diff) + '</td><td>' + recCell + '</td></tr>';
          }
          return '<tr>' + base + '<td class="c">' + (it.contado == null ? '—' : it.contado) + '</td>' +
            '<td>' + diffPill(it.diff) + '</td><td class="ci-st__mot">' + esc(it.motivo || '—') + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
    var resumenHtml = itemsArr.length
      ? '<div class="ci-cnt-head"><h4>Resumen de materiales</h4><div class="ci-cnt-sum" id="dSumR"></div></div>' +
        '<div class="ci-prog"><div class="ci-prog__bar"><i id="dProgFill"></i></div><span class="ci-prog__txt" id="dProgTxt"></span></div>' +
        '<div class="ci-sumtable">' + sumTableHtml() + '</div>'
      : '<div class="ci-items__empty" style="padding:16px 0">Este inventario no tiene materiales cargados. Editá el inventario para agregarlos.</div>';
    var contarLbl = ICO.list + ' Ver conteo';
    ov.innerHTML =
      '<div class="ci-modal" role="dialog" aria-modal="true" style="width:min(840px,100%)">' +
        '<div class="ci-modal__h"><h3>' + esc(x.nombre) + '</h3><button class="ci-modal__x" aria-label="Cerrar">' + ICO.x + '</button></div>' +
        '<div class="ci-modal__b">' +
          '<div class="ci-detail-top">' +
            '<div class="ci-stsel" id="dStSel"><button type="button" class="ci-badge-st st-' + x.estado + ' ci-stsel__btn" id="dStBtn">' + estBadgeInner(x.estado) + '<span class="ci-stsel__cv">' + ICO.chevronD + '</span></button><div class="ci-stsel__menu" id="dStMenu" hidden></div></div>' +
            '<button type="button" class="ci-mbtn ghost" id="dEdit">' + ICO.edit + ' Editar datos</button>' +
          '</div>' +
          '<div id="dResumen">' +
            '<div class="ci-grid2" id="dGrid" style="gap:0 18px;margin-bottom:14px">' + gridHtml() + '</div>' + resumenHtml +
          '</div>' +
          '<div id="dTrabajo" hidden>' +
            '<div class="ci-cnt-head"><h4>Conteo</h4><div class="ci-cnt-sum" id="dSum"></div></div>' +
            '<div class="ci-cnt-search"><span class="ci-cnt-search__ic">' + ICO.search + '</span><input id="dCntSearch" placeholder="Buscar material por código o descripción…" autocomplete="off"><button type="button" class="ci-cnt-search__x" id="dCntClear" hidden aria-label="Limpiar">' + ICO.x + '</button><span class="ci-cnt-search__n" id="dCntFound"></span></div>' +
            '<div class="ci-cnt-list" id="dCntList"></div>' +
            '<div class="ci-cnt-nores" id="dCntNoRes" hidden>Sin materiales que coincidan con la búsqueda.</div>' +
          '</div>' +
        '</div>' +
        '<div class="ci-modal__f">' +
          '<button class="ci-mbtn ghost" id="dBack" style="margin-right:auto" hidden>' + ICO.left + ' Resumen</button>' +
          '<button class="ci-mbtn ghost" id="dClose">Cerrar</button>' +
          (itemsArr.length ? '<button class="ci-mbtn recount" id="dRecount" hidden>' + ICO.refresh + ' Hacer 2do conteo</button>' : '') +
          (itemsArr.length ? '<button class="ci-mbtn primary" id="dContar">' + contarLbl + '</button>' : '') +
          (itemsArr.length ? '<button class="ci-mbtn primary" id="dGuardar" hidden>' + ICO.chk + ' Guardar conteo</button>' : '') +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);

    function renderResumen() {
      var ok = 0, sob = 0, fal = 0, cont = 0;
      itemsArr.forEach(function (it) { if (it.diff != null) { cont++; if (it.diff === 0) ok++; else if (it.diff > 0) sob += it.diff; else fal += -it.diff; } });
      var sr = ov.querySelector('#dSumR'); if (sr) sr.innerHTML = sumChips(ok, sob, fal);
      var pct = itemsArr.length ? Math.round(cont / itemsArr.length * 100) : 0;
      var pf = ov.querySelector('#dProgFill'), pt = ov.querySelector('#dProgTxt');
      if (pf) { if (G() && !reduce()) G().to(pf, { width: pct + '%', duration: .5, ease: 'power2.out' }); else pf.style.width = pct + '%'; }
      if (pt) pt.textContent = cont + ' de ' + itemsArr.length + ' contados · ' + pct + '%';
      var tb = ov.querySelector('.ci-sumtable'); if (tb) tb.innerHTML = sumTableHtml();
    }

    // ── Vistas: Resumen ↔ Trabajo ──
    function goView(v) {
      ov.querySelector('#dResumen').hidden = v !== 'resumen';
      ov.querySelector('#dTrabajo').hidden = v !== 'trabajo';
      ov.querySelector('#dBack').hidden = v !== 'trabajo';
      var g = ov.querySelector('#dGuardar'); if (g) g.hidden = v !== 'trabajo';
      var c = ov.querySelector('#dContar'); if (c) c.hidden = v !== 'resumen';
      var rc = ov.querySelector('#dRecount'); if (rc) rc.hidden = !(v === 'resumen' && x.estado === 'realizado' && activeCount === 1);
      var hd = ov.querySelector('#dTrabajo .ci-cnt-head h4'); if (hd) hd.textContent = activeCount === 2 ? '2do conteo (recuento)' : 'Conteo';
      if (v === 'resumen') renderResumen();
      var panel = ov.querySelector(v === 'resumen' ? '#dResumen' : '#dTrabajo');
      if (G() && !reduce()) G().fromTo(panel, { opacity: 0, x: v === 'trabajo' ? 20 : -20 }, { opacity: 1, x: 0, duration: .3, ease: 'power3.out', clearProps: 'all' });
    }

    // ── Conteo: cálculo en vivo ──
    function updateSummary() {
      var ok = 0, sob = 0, fal = 0;
      itemsArr.forEach(function (it) { if (it.diff == null) return; if (it.diff === 0) ok++; else if (it.diff > 0) sob += it.diff; else fal += -it.diff; });
      x.diffs = (sob + fal) > 0;
      var sum = ov.querySelector('#dSum');
      if (sum) sum.innerHTML = sumChips(ok, sob, fal);
    }
    function bindCard(card) {
      var i = +card.getAttribute('data-i'), it = itemsArr[i];
      var sapI = card.querySelector('.cnt-sap'), conI = card.querySelector('.cnt-cont'), mot = card.querySelector('.ci-cnt__motivo');
      var dEl = card.querySelector('.ci-diff'), nEl = dEl.querySelector('.ci-diff__n'), lEl = dEl.querySelector('.ci-diff__l');
      var motMounted = false;
      function mountMot() { // el dropdown de motivo se crea sólo cuando hace falta (perf con muchos ítems)
        if (motMounted) return; motMounted = true;
        mountSelect(mot.querySelector('.cnt-mot'), MOTIVOS, it.motivo || '', { placeholder: 'Motivo…', onChange: function (v) { it.motivo = v; } });
        mot.querySelector('.cnt-nota').addEventListener('input', function (e) { it.nota = e.target.value; });
      }
      function recompute(anim) {
        var s = parseFloat(sapI.value), c = parseFloat(conI.value);
        it.sap = isNaN(s) ? null : s;
        var cv = isNaN(c) ? null : c;
        if (activeCount === 2) it.contado2 = cv; else it.contado = cv;   // 2do conteo = definitivo
        card.classList.remove('d-ok', 'd-sob', 'd-fal'); dEl.classList.remove('ok', 'sob', 'fal');
        if (it.sap == null || cv == null) { it.diff = null; nEl.textContent = '—'; lEl.textContent = 'Sin datos'; mot.hidden = true; }
        else {
          var d = cv - it.sap; it.diff = d;
          if (d === 0) { dEl.classList.add('ok'); card.classList.add('d-ok'); nEl.textContent = '0'; lEl.textContent = 'Coincide'; mot.hidden = true; }
          else if (d > 0) { dEl.classList.add('sob'); card.classList.add('d-sob'); nEl.textContent = '+' + d; lEl.textContent = 'Sobra'; mot.hidden = false; mountMot(); }
          else { dEl.classList.add('fal'); card.classList.add('d-fal'); nEl.textContent = String(d); lEl.textContent = 'Faltante'; mot.hidden = false; mountMot(); }
          if (anim && G() && !reduce()) G().fromTo(dEl, { scale: .8 }, { scale: 1, duration: .3, ease: 'back.out(3)' });
        }
        updateSummary();
      }
      sapI.addEventListener('input', function () { recompute(true); });
      conI.addEventListener('input', function () { recompute(true); });
      if (it.motivo) mountMot();
      recompute(false);
    }
    // Las tarjetas de conteo se construyen recién al entrar a la vista de conteo (lazy),
    // para que abrir "Ver detalles" (Resumen) sea instantáneo aunque haya 120+ materiales.
    var trabajoBuilt = false;
    function buildTrabajo() {
      if (trabajoBuilt) return; trabajoBuilt = true;
      var list = ov.querySelector('#dCntList');
      list.innerHTML = itemsArr.map(cntCard).join('');
      list.querySelectorAll('.ci-cnt').forEach(bindCard);
    }

    // ── Selector de estado (cambiar estado desde el detalle) ──
    function setBadge(k) { var btn = ov.querySelector('#dStBtn'); if (btn) { btn.className = 'ci-badge-st st-' + k + ' ci-stsel__btn'; btn.innerHTML = estBadgeInner(k) + '<span class="ci-stsel__cv">' + ICO.chevronD + '</span>'; if (G() && !reduce()) G().fromTo(btn, { scale: .85 }, { scale: 1, duration: .35, ease: 'back.out(3)' }); } }
    function onDocSt(e) { var s = ov.querySelector('#dStSel'); if (s && !s.contains(e.target)) closeStMenu(); }
    function closeStMenu() { var m = ov.querySelector('#dStMenu'); if (m) m.hidden = true; var s = ov.querySelector('#dStSel'); if (s) s.classList.remove('open'); document.removeEventListener('mousedown', onDocSt, true); }
    function openStMenu() {
      var menu = ov.querySelector('#dStMenu');
      menu.innerHTML = EST_KEYS.map(function (k) { return '<button type="button" class="ci-stsel__opt e-' + k + (k === x.estado ? ' on' : '') + '" data-k="' + k + '"><span class="ci-stsel__dot"></span><span>' + EST[k].label + '</span>' + (k === x.estado ? ICO.chk : '') + '</button>'; }).join('');
      menu.querySelectorAll('[data-k]').forEach(function (b) { b.addEventListener('click', function () { applyEstado(b.getAttribute('data-k')); }); });
      menu.hidden = false; ov.querySelector('#dStSel').classList.add('open');
      if (G() && !reduce()) G().fromTo(menu, { opacity: 0, y: -6, scale: .98 }, { opacity: 1, y: 0, scale: 1, duration: .2, ease: 'back.out(2)', transformOrigin: 'top left' });
      setTimeout(function () { document.addEventListener('mousedown', onDocSt, true); }, 0);
    }
    function applyEstado(k) {
      if (k === x.estado) { closeStMenu(); return; }
      x.estado = k; x.diffs = itemsArr.some(function (it) { return it.diff != null && it.diff !== 0; });
      if (REMOTE) dbUpdate(x.id, { estado: k, diffs: x.diffs });
      setBadge(k); closeStMenu();
      paintKpis(); paintCalendar(false); paintList(true);
    }
    ov.querySelector('#dStBtn').addEventListener('click', function (e) { e.stopPropagation(); var m = ov.querySelector('#dStMenu'); if (m.hidden) openStMenu(); else closeStMenu(); });
    // "Editar datos" → editar los datos del inventario (incluida la marca).
    var edb = ov.querySelector('#dEdit');
    if (edb) edb.addEventListener('click', function () {
      openEditData(id, function () {
        var g = ov.querySelector('#dGrid'); if (g) g.innerHTML = gridHtml();
        var h3 = ov.querySelector('.ci-modal__h h3'); if (h3) h3.textContent = x.nombre;
        if (G() && !reduce() && g) G().from(g.querySelectorAll('.ci-detail-row'), { opacity: 0, y: 6, duration: .26, stagger: { amount: .2 }, ease: 'power2.out', clearProps: 'all' });
      });
    });

    // ── Buscador de materiales en la vista de conteo ──
    var cntSearch = ov.querySelector('#dCntSearch'), cntClear = ov.querySelector('#dCntClear'), cntFound = ov.querySelector('#dCntFound'), cntNoRes = ov.querySelector('#dCntNoRes');
    function filterCnt() {
      var term = cntSearch.value.trim().toLowerCase();
      cntClear.hidden = !term;
      var shown = 0;
      ov.querySelectorAll('#dCntList .ci-cnt').forEach(function (card) {
        var it = itemsArr[+card.getAttribute('data-i')] || {};
        var hit = !term || ((it.codigo || '') + ' ' + (it.descripcion || '')).toLowerCase().indexOf(term) >= 0;
        card.hidden = !hit; if (hit) shown++;
      });
      cntNoRes.hidden = shown > 0;
      cntFound.textContent = term ? (shown + ' de ' + itemsArr.length) : '';
    }
    cntSearch.addEventListener('input', filterCnt);
    cntClear.addEventListener('click', function () { cntSearch.value = ''; filterCnt(); cntSearch.focus(); });
    cntSearch.addEventListener('keydown', function (e) { if (e.key === 'Escape' && cntSearch.value) { e.stopPropagation(); cntSearch.value = ''; filterCnt(); } });

    function close() { if (G() && !reduce()) { G().to(ov, { opacity: 0, duration: .16, onComplete: function () { ov.remove(); } }); } else ov.remove(); }
    ov.querySelector('.ci-modal__x').addEventListener('click', close);
    ov.querySelector('#dClose').addEventListener('click', close);
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) close(); });
    // "Contar materiales" → pasa a Contando (si no está Realizado) y abre la vista de trabajo.
    function goTrabajo(animItems) {
      if (x.estado !== 'realizado') {
        x.estado = 'en_proceso';
        if (REMOTE) dbUpdate(x.id, { estado: 'en_proceso' });
        setBadge('en_proceso');
        paintKpis(); paintCalendar(false); paintList(true);
      }
      buildTrabajo();
      goView('trabajo');
      if (animItems && G() && !reduce()) { var first = Array.prototype.slice.call(ov.querySelectorAll('#dTrabajo .ci-cnt'), 0, 16); G().from(first, { opacity: 0, y: 10, duration: .3, stagger: { amount: 0.28 }, ease: 'power2.out', delay: .06, clearProps: 'all' }); }
      setTimeout(function () { var f = ov.querySelector('.cnt-sap'); if (f) f.focus(); }, 90);
    }
    var cb = ov.querySelector('#dContar');
    if (cb) cb.addEventListener('click', function () { goTrabajo(true); });
    ov.querySelector('#dBack').addEventListener('click', function () { goView('resumen'); });
    var gb = ov.querySelector('#dGuardar');
    if (gb) gb.addEventListener('click', function () {
      var counted = itemsArr.filter(function (it) { return it.diff != null; }).length;
      var complete = counted === itemsArr.length && itemsArr.length;
      // Todo contado → Realizado; algo contado → Contando; nada → queda como está.
      if (complete) x.estado = 'realizado'; else if (counted > 0) x.estado = 'en_proceso';
      if (REMOTE) dbSaveConteo(x.id, itemsArr, x.estado, x.diffs, x.conteo_nro);
      paintKpis(); paintCalendar(false); paintList(true);
      if (complete && activeCount === 1) {
        // Primer conteo terminado → ofrecer el 2do conteo sin cerrar el modal.
        setBadge('realizado'); goView('resumen');
        flashOk('Conteo completo', 'Ya podés hacer un 2do conteo (recuento)');
      } else {
        close();
        flashOk(complete ? (activeCount === 2 ? 'Recuento completo' : 'Conteo completo') : 'Conteo guardado', counted + '/' + itemsArr.length + ' materiales contados');
      }
    });
    // ── Hacer 2do conteo (recuento a ciegas) ──
    function startRecount() {
      activeCount = 2; x.conteo_nro = 2; x.estado = 'en_proceso';
      itemsArr.forEach(function (it) { it.contado2 = null; it.diff = null; it.motivo = ''; it.nota = ''; });
      if (REMOTE) dbSaveConteo(x.id, itemsArr, 'en_proceso', false, 2);
      setBadge('en_proceso');
      trabajoBuilt = false; var l = ov.querySelector('#dCntList'); if (l) l.innerHTML = '';
      paintKpis(); paintCalendar(false); paintList(true);
      goTrabajo(true);
      flashOk('2do conteo iniciado', 'Recuento a ciegas · volvé a contar');
    }
    var rcb = ov.querySelector('#dRecount');
    if (rcb) { rcb.addEventListener('click', startRecount); rcb.hidden = !(x.estado === 'realizado' && activeCount === 1); }
    renderResumen();
    if (G() && !reduce()) {
      G().fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .16 });
      G().fromTo(ov.querySelector('.ci-modal'), { opacity: 0, y: 18, scale: .96 }, { opacity: 1, y: 0, scale: 1, duration: .3, ease: 'power3.out' });
      if (start !== 'trabajo') {
        G().from(ov.querySelectorAll('#dResumen .ci-detail-row'), { opacity: 0, y: 6, duration: .26, stagger: { amount: 0.22 }, ease: 'power2.out', delay: .1, clearProps: 'all' });
        // Tabla de materiales: fade del contenedor (no fila por fila) para que sea fluido con 120+ ítems.
        var st = ov.querySelector('.ci-sumtable'); if (st) G().from(st, { opacity: 0, y: 10, duration: .3, ease: 'power2.out', delay: .2, clearProps: 'all' });
      }
    }
    // Salto directo a la vista de conteo (desde "Ver conteo" del acordeón de la lista).
    if (start === 'trabajo' && itemsArr.length) goTrabajo(true);
  }

  /* ── Feedback GSAP de click en TODOS los botones (delegado, una sola vez) ── */
  function wirePress() {
    if (window.__ciPressWired) return; window.__ciPressWired = true;
    var SEL = '.ci-btn-new,.ci-btn-exp,.ci-mbtn,.ci-phead__btn,.ci-phead__hoy,.ci-phead__mes,.ci-seg__btn,.ci-cell__add,.ci-estados button,.ci-resp__btn,.ci-mfilt__btn,.ci-clear,.ci-selrow__x,.ci-marca-chip__x,.ci-sel__btn,.ci-modal__x,.ci-res,.ci-sel__opt,.ci-resp__opt,.ci-cnt__f input';
    function pick(t) { return t && t.closest ? t.closest(SEL) : null; }
    function inScope(el) { return el && (el.closest('.ci-root') || el.closest('.ci-ov') || el.closest('.ci-tip')); }
    document.addEventListener('pointerdown', function (e) {
      var b = pick(e.target); if (!b || !inScope(b) || b.disabled) return;
      if (G() && !reduce()) G().to(b, { scale: 0.95, duration: 0.09, ease: 'power2.out', overwrite: true });
    }, true);
    function up(e) {
      var b = pick(e.target); if (!b || !inScope(b)) return;
      if (G() && !reduce()) G().to(b, { scale: 1, duration: 0.24, ease: 'back.out(3)', overwrite: true, clearProps: 'transform' });
    }
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
  }

  /* ── Entrada GSAP ────────────────────────────────────────────────────── */
  function entrance() {
    if (!G() || reduce()) return;
    var r = S.root;
    var K = window.ALASVista && window.ALASVista.cascada ? window.ALASVista : null;
    if (K) {
      // Kit: sin leer el estilo de cada elemento (lo que trababa el cambio de pestaña).
      var pan = r.querySelectorAll('.ci-body .ci-panel');
      K.cascada(r.querySelector('.ci-head'), { opacity: 0, y: -8 }, { duration: .4, ease: 'power2.out' });
      K.cascada(r.querySelectorAll('.ci-seg__btn'), { opacity: 0, y: -6 }, { duration: .35, stagger: .06, ease: 'power2.out', delay: .05 });
      K.cascada(pan[0], { opacity: 0, x: -10 }, { duration: .45, ease: 'power3.out', delay: .08 });
      K.cascada(pan[1], { opacity: 0, x: 10 }, { duration: .45, ease: 'power3.out', delay: .12 });
      K.cascada(r.querySelector('.ci-btn-new'), { opacity: 0, scale: .8 }, { duration: .4, ease: 'back.out(2.5)', delay: .28 });
      return;
    }
    G().from(r.querySelector('.ci-head'), { opacity: 0, y: -8, duration: .4, ease: 'power2.out', clearProps: 'all' });
    G().from(r.querySelectorAll('.ci-seg__btn'), { opacity: 0, y: -6, duration: .35, stagger: .06, ease: 'power2.out', clearProps: 'all', delay: .05 });
    G().from(r.querySelectorAll('.ci-body .ci-panel')[0], { opacity: 0, x: -10, duration: .45, ease: 'power3.out', clearProps: 'all', delay: .08 });
    G().from(r.querySelectorAll('.ci-body .ci-panel')[1], { opacity: 0, x: 10, duration: .45, ease: 'power3.out', clearProps: 'all', delay: .12 });
    G().from(r.querySelector('.ci-btn-new'), { opacity: 0, scale: .8, duration: .4, ease: 'back.out(2.5)', clearProps: 'all', delay: .28 });
  }

  window.CalendarioInv = { render: render };
})();
