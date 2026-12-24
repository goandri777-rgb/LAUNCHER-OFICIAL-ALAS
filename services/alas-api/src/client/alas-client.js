/*!
 * alas-client.js — cliente de la plataforma ALAS para los módulos.
 * Lo sirve alas-api en /client/alas-client.js (una sola copia para todos).
 *
 *   <script src="https://<alas-api>/client/alas-client.js"
 *           data-module="flete"
 *           data-launcher="https://launcher-tawny.vercel.app,https://launcher-oficial-alas.vercel.app"></script>
 *
 * - data-launcher: uno o más launchers permitidos (separados por comas o
 *   espacios; con uno solo funciona como antes). Dentro del iframe solo se
 *   aceptan mensajes del launcher padre si su origen está en la lista, y el
 *   pedido de token solo se entrega a orígenes de la lista.
 * - "Volver al launcher" (Alas.launcherUrl()): el launcher que abrió el módulo
 *   (padre del iframe o referrer, si está en la lista); si no se sabe, el último
 *   que lo abrió en este navegador; si tampoco, DEFAULT_LAUNCHER (abajo) si está
 *   en la lista; y si no, el primero de la lista.
 *
 * - Sesión: toma ?alas_token= del launcher, lo verifica, lo guarda, lo renueva
 *   antes de que venza y, si venció, se lo pide al launcher (iframe).
 * - Datos: Alas.db imita supabase-js → Alas.db.from('tabla').select().eq()...
 * - Cursor ALAS: en una PC con mouse carga /client/alas-cursor.js (flecha y mano
 *   animadas, el mismo del launcher). data-cursor="off" en este <script> lo deja afuera.
 * - Sonido ALAS: carga /client/alas-sound.js (un "tic" corto al apretar botones, el
 *   mismo del launcher). data-sound="off" en este <script> lo deja afuera.
 * - Ajustes del usuario: el launcher avisa con 'alas-launcher:prefs' ({ sound, night }) lo
 *   que el usuario eligió en Ajustes; se aplica y se recuerda para la próxima carga.
 *   Modo noche: <html data-alas-theme="night"> y evento window 'alas:theme' (detail.night);
 *   cada módulo pinta su versión oscura con ese atributo. Alas.theme() → 'night' | 'day'.
 * - Compatibilidad: expone window.AlasAuthClient y alas.sso.session como el
 *   alas-auth-client.js anterior.
 * - Pestaña activa: el launcher deja montados los iframes de las pestañas que no
 *   se ven (display:none no cambia document.hidden). Avisa con postMessage
 *   'alas-launcher:active'. Los sondeos deben preguntar antes de cada consulta:
 *     if (window.Alas?.isActive?.() !== false) { ...consultar... }
 *   y escuchar window 'alas:active' (detail.active) para refrescar al volver.
 * - Vistas: Alas.canOpenView() / Alas.openView('mapa' | 'mes') le piden al launcher
 *   que cambie la pestaña a otra vista del mismo módulo (el Calendario de tareas en
 *   el mapa 3D o en el mes completo). Fuera del launcher no hacen nada.
 */
(function () {
  'use strict';
  if (window.Alas) return;

  var script = document.currentScript;
  var API = new URL(script.src).origin;
  // data-module admite una lista ("inventario,calendario"): una misma app que se
  // abre desde varios botones del launcher usa la clave que el usuario tenga.
  var MODULES = (script.dataset.module || '').split(',').map(function (m) { return m.trim(); }).filter(Boolean);
  var MODULE = MODULES[0] || '';
  // Launcher por defecto para links y redirecciones cuando no se sabe desde cuál
  // se abrió el módulo. launcher-oficial-alas sirve antes y después del corte
  // (el proyecto nuevo conserva ese dominio); launcher-tawny es el launcher viejo
  // hasta el corte. Después del corte se puede cambiar por
  // 'https://launcher-tawny.vercel.app' (no hace falta el mismo día).
  var DEFAULT_LAUNCHER = 'https://launcher-oficial-alas.vercel.app';
  var LAST_LAUNCHER_KEY = 'alas.launcher.origin';
  function originOf(u) { try { return new URL(u).origin; } catch (e) { return null; } }
  var LAUNCHERS = [];
  (script.dataset.launcher || '').split(/[\s,]+/).forEach(function (u) {
    var o = u && originOf(u);
    if (o && o !== 'null' && !LAUNCHERS.some(function (l) { return l.origin === o; })) LAUNCHERS.push({ url: u, origin: o });
  });
  function listed(origin) {
    for (var i = 0; i < LAUNCHERS.length; i++) if (LAUNCHERS[i].origin === origin) return LAUNCHERS[i];
    return null;
  }
  var STORE_KEY = 'alas.module.' + MODULE;
  var REFRESH_MARGIN_MS = 15 * 60 * 1000;
  var REQUEST_TIMEOUT_MS = 15000;
  var inFrame = window.parent !== window;

  if (!MODULE) console.error('[ALAS] Falta data-module en el <script> de alas-client.js');

  /* ── Launcher que abrió el módulo ───────────────────────────── */
  // Origen del launcher padre (iframe). Se conoce por ancestorOrigins (Chrome,
  // Edge, Safari) o por el primer mensaje válido del padre; hasta entonces el
  // pedido de token se manda a cada origen de la lista (postMessage solo lo
  // entrega al que coincide con el padre real).
  var parentOrigin = null;
  function rememberLauncher(origin) {
    if (!listed(origin)) return;
    if (inFrame) parentOrigin = origin;
    try { localStorage.setItem(LAST_LAUNCHER_KEY, origin); } catch (e) {}
  }
  (function detectOpener() {
    var candidates = [];
    try { if (inFrame && window.location.ancestorOrigins && window.location.ancestorOrigins.length) candidates.push(window.location.ancestorOrigins[0]); } catch (e) {}
    try { if (document.referrer) candidates.push(originOf(document.referrer)); } catch (e) {}
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i] && listed(candidates[i])) { rememberLauncher(candidates[i]); return; }
    }
  })();
  // Mensaje del launcher padre: del iframe padre y desde un origen permitido.
  function fromLauncher(e) {
    if (!inFrame || e.source !== window.parent || !listed(e.origin)) return false;
    if (parentOrigin && e.origin !== parentOrigin) return false;
    return true;
  }
  function launcherUrl() {
    var hit = (parentOrigin && listed(parentOrigin)) || null;
    if (!hit) { try { hit = listed(localStorage.getItem(LAST_LAUNCHER_KEY)); } catch (e) {} }
    if (!hit) hit = listed(originOf(DEFAULT_LAUNCHER));
    if (!hit) hit = LAUNCHERS[0] || null;
    return hit ? hit.url : '';
  }

  var state = { token: null, payload: null };
  var refreshTimer = null;

  /* ── Almacenamiento ─────────────────────────────────────────── */
  function loadStored() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (s && s.token && s.payload && s.payload.exp > Date.now() + 5000) return s;
    } catch (e) {}
    return null;
  }
  function save(token, payload) {
    state = { token: token, payload: payload };
    var perms = (payload && payload.permissions) || [];
    MODULE = MODULES.filter(function (m) { return perms.indexOf(m) !== -1; })[0] || MODULES[0] || '';
    if (window.Alas) window.Alas.module = MODULE;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
    exposeLegacy(payload);
    schedule();
  }
  function clear() {
    state = { token: null, payload: null };
    clearTimeout(refreshTimer);
    try {
      localStorage.removeItem(STORE_KEY);
      localStorage.removeItem('alas.sso.session');
      sessionStorage.removeItem('cri_user');
    } catch (e) {}
  }

  /* ── Compatibilidad con alas-auth-client.js ─────────────────── */
  function goLauncher() {
    var url = launcherUrl();
    if (!url) return;
    try { (inFrame ? window.top : window).location.href = url; } catch (e) { window.location.href = url; }
  }
  function exposeLegacy(p) {
    try {
      localStorage.setItem('alas.sso.session', JSON.stringify(p));
      sessionStorage.setItem('cri_user', JSON.stringify({
        user: { nombre: p.name || p.email || 'Operador', rol: p.role || 'visor', id: p.userId, email: p.email },
        exp: Date.now() + 8 * 60 * 60 * 1000,
      }));
      localStorage.setItem('alas.current_user', JSON.stringify({ name: p.name || p.email, role: p.role }));
    } catch (e) {}
    window.AlasAuthClient = {
      isAuthenticated: true,
      user: p,
      getCurrentUser: function () { return p.name || p.email || 'Operador'; },
      getRole: function () { return p.role; },
      hasPermission: function (key) { return Array.isArray(p.permissions) && p.permissions.indexOf(key) !== -1; },
      logout: function () { clear(); goLauncher(); },
    };
  }

  /* ── HTTP ───────────────────────────────────────────────────── */
  function post(path, body, token) {
    var ctrl = new AbortController();
    var t = setTimeout(function () { ctrl.abort(); }, REQUEST_TIMEOUT_MS);
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(API + path, { method: 'POST', headers: headers, body: JSON.stringify(body), signal: ctrl.signal })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) { return { status: res.status, data: data }; });
      })
      .catch(function (e) {
        return { status: 0, data: { ok: false, reason: e && e.name === 'AbortError' ? 'El servidor no respondió a tiempo' : 'Sin conexión con el servidor' } };
      })
      .finally(function () { clearTimeout(t); });
  }

  function verify(token) {
    return post('/sso/verify', { token: token }).then(function (r) { return r.data && r.data.valid ? r.data.payload : null; });
  }

  function refresh() {
    if (!state.token) return Promise.resolve(false);
    return post('/sso/refresh', { token: state.token }).then(function (r) {
      if (r.data && r.data.valid && r.data.token) { save(r.data.token, r.data.payload); return true; }
      return false;
    });
  }

  function schedule() {
    clearTimeout(refreshTimer);
    if (!state.payload) return;
    var wait = Math.max(10000, state.payload.exp - Date.now() - REFRESH_MARGIN_MS);
    refreshTimer = setTimeout(function () {
      refresh().then(function (ok) { if (!ok) askLauncher(); });
    }, wait);
  }

  /* ── Pestaña activa (launcher) ──────────────────────────────── */
  // Activo = el launcher no dijo que la pestaña está oculta y el documento se ve.
  // Sin launcher (módulo abierto suelto) solo cuenta document.hidden.
  var launcherActive = true;
  var activeListeners = [];
  function isActive() { return launcherActive && document.visibilityState !== 'hidden'; }
  var lastActive = isActive();
  function emitActive() {
    var now = isActive();
    if (now === lastActive) return;
    lastActive = now;
    activeListeners.slice().forEach(function (fn) {
      try { fn(now); } catch (e) { console.error('[ALAS] onActiveChange', e); }
    });
    try { window.dispatchEvent(new CustomEvent('alas:active', { detail: { active: now } })); } catch (e) {}
  }
  function onActiveChange(fn) {
    if (typeof fn !== 'function') return function () {};
    activeListeners.push(fn);
    return function () { activeListeners = activeListeners.filter(function (f) { return f !== fn; }); };
  }
  // Mismas reglas que el token: solo del launcher que contiene a este iframe.
  // Ajustes del launcher (Sonido, Modo noche): se aplican ahora y quedan para la próxima carga.
  function applyTheme(night) {
    var html = document.documentElement;
    if (!html) return;
    var was = html.getAttribute('data-alas-theme') === 'night';
    if (night) html.setAttribute('data-alas-theme', 'night'); else html.removeAttribute('data-alas-theme');
    if (was !== night) {
      try { window.dispatchEvent(new CustomEvent('alas:theme', { detail: { night: night } })); } catch (err) {}
    }
  }
  try { applyTheme(localStorage.getItem('alas.night') === 'on'); } catch (err) {}
  window.addEventListener('message', function (e) {
    if (!fromLauncher(e) || !e.data || e.data.type !== 'alas-launcher:prefs') return;
    if (typeof e.data.sound === 'boolean') {
      try { localStorage.setItem('alas.sound', e.data.sound ? 'on' : 'off'); } catch (err) {}
      if (window.AlasSound) window.AlasSound.setEnabled(e.data.sound);
    }
    if (typeof e.data.night === 'boolean') {
      try { localStorage.setItem('alas.night', e.data.night ? 'on' : 'off'); } catch (err) {}
      applyTheme(e.data.night);
    }
  });
  window.addEventListener('message', function (e) {
    if (!fromLauncher(e)) return;
    if (!e.data || e.data.type !== 'alas-launcher:active' || typeof e.data.active !== 'boolean') return;
    rememberLauncher(e.origin);
    launcherActive = e.data.active;
    emitActive();
  });
  document.addEventListener('visibilitychange', emitActive);

  /* ── Pedir token al launcher (módulo dentro del iframe) ────── */
  var pendingAsk = null;
  function askLauncher() {
    if (!inFrame || !LAUNCHERS.length) return Promise.resolve(false);
    if (pendingAsk) return pendingAsk;
    pendingAsk = new Promise(function (resolve) {
      var finished = false;
      function onMessage(e) {
        if (!fromLauncher(e)) return;
        if (!e.data || e.data.type !== 'alas-launcher:token' || typeof e.data.token !== 'string') return;
        rememberLauncher(e.origin);
        finished = true;
        window.removeEventListener('message', onMessage);
        verify(e.data.token).then(function (p) {
          if (p) { save(e.data.token, p); resolve(true); } else resolve(false);
        });
      }
      window.addEventListener('message', onMessage);
      // Solo a orígenes de la lista: si el padre es otro, el navegador no lo entrega.
      (parentOrigin ? [parentOrigin] : LAUNCHERS.map(function (l) { return l.origin; })).forEach(function (origin) {
        try { window.parent.postMessage({ type: 'alas-module:need-token', module: MODULES }, origin); } catch (e) {}
      });
      setTimeout(function () {
        if (!finished) { window.removeEventListener('message', onMessage); resolve(false); }
      }, 10000);
    }).then(function (ok) { pendingAsk = null; return ok; });
    return pendingAsk;
  }

  function showNoSession() {
    if (!inFrame && launcherUrl()) { window.location.replace(launcherUrl()); return; }
    var show = function () {
      if (document.getElementById('alas-no-session')) return;
      var d = document.createElement('div');
      d.id = 'alas-no-session';
      d.setAttribute('role', 'alert');
      d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:rgba(15,23,42,.55);font:500 15px/1.5 Inter,system-ui,sans-serif';
      d.innerHTML = '<div style="background:#fff;color:#0f172a;padding:24px 28px;border-radius:14px;max-width:360px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.25)">' +
        '<b style="display:block;font-size:17px;margin-bottom:6px">La sesión del módulo venció</b>' +
        'Cerrá esta pestaña y volvé a abrir el módulo desde el launcher.</div>';
      document.body.appendChild(d);
    };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }

  /* ── Inicio ─────────────────────────────────────────────────── */
  function init() {
    var params = new URLSearchParams(window.location.search);
    var raw = params.get('alas_token');
    var fromUrl = Promise.resolve(false);
    if (raw) {
      params.delete('alas_token');
      var qs = params.toString();
      window.history.replaceState(window.history.state, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
      fromUrl = verify(raw).then(function (p) { if (p) { save(raw, p); return true; } return false; });
    }
    return fromUrl.then(function (ok) {
      if (ok) return true;
      var stored = loadStored();
      if (stored) {
        save(stored.token, stored.payload);
        if (stored.payload.exp - Date.now() < REFRESH_MARGIN_MS) return refresh().then(function () { return true; });
        return true;
      }
      return askLauncher();
    }).then(function (ok) {
      if (!ok) { window.AlasAuthClient = { isAuthenticated: false }; showNoSession(); }
      return ok;
    });
  }

  var ready = init().catch(function (e) {
    console.error('[ALAS] Error iniciando sesión del módulo:', e);
    window.AlasAuthClient = { isAuthenticated: false };
    return false;
  });
  window.__alasAuthReady = ready;

  // Devuelve un token usable o null (renueva o pide al launcher si hace falta).
  function usableToken() {
    return ready.then(function () {
      if (state.token && state.payload && state.payload.exp > Date.now() + 5000) return state.token;
      return (state.token ? refresh() : Promise.resolve(false))
        .then(function (ok) { return ok || askLauncher(); })
        .then(function (ok) { return ok ? state.token : null; });
    });
  }

  /* ── Alas.db: subconjunto de supabase-js ────────────────────── */
  function err(message, status, code) { return { message: message, status: status || 0, code: code || null, details: null, hint: null }; }

  // Separa por comas fuera de paréntesis: "a.eq.1,b.in.(x,y)" → 2 partes.
  function splitTop(s) {
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out.map(function (x) { return x.trim(); }).filter(Boolean);
  }
  // "(a,b,c)" o "a,b" o array → array de valores (quita comillas dobles).
  function listOf(v) {
    if (Array.isArray(v)) return v;
    return splitTop(String(v).replace(/^\(/, '').replace(/\)$/, '')).map(function (x) { return x.replace(/^"(.*)"$/, '$1'); });
  }
  function scalar(op, v) {
    if (op === 'like' || op === 'ilike') return String(v).replace(/\*/g, '%');
    if (op === 'is') return v === 'null' ? null : v === 'true' ? true : v === 'false' ? false : v;
    return v;
  }
  function parseOr(expr) {
    // Sintaxis PostgREST: "col.op.valor,col.not.op.valor,col.in.(a,b)". like/ilike: * → %
    return splitTop(String(expr)).map(function (part) {
      var m = part.match(/^([a-zA-Z0-9_]+)\.(not\.)?(eq|neq|gt|gte|lt|lte|like|ilike|is|in)\.(.*)$/);
      if (!m) throw new Error('Filtro or no soportado: ' + part);
      return notFilter(m[1], m[3], m[3] === 'in' ? listOf(m[4]) : scalar(m[3], m[4]), !!m[2]);
    });
  }
  function notFilter(col, op, value, negate) {
    if (!negate) return { col: col, op: op, value: op === 'in' ? listOf(value) : value };
    if (op === 'is') return { col: col, op: 'not_is', value: value };
    if (op === 'in') return { col: col, op: 'not_in', value: listOf(value) };
    if (op === 'eq') return { col: col, op: 'neq', value: value };
    if (op === 'neq') return { col: col, op: 'eq', value: value };
    if (op === 'like' || op === 'ilike') return { col: col, op: 'not_' + op, value: scalar(op, value) };
    if (op === 'gt') return { col: col, op: 'lte', value: value };
    if (op === 'gte') return { col: col, op: 'lt', value: value };
    if (op === 'lt') return { col: col, op: 'gte', value: value };
    if (op === 'lte') return { col: col, op: 'gt', value: value };
    throw new Error('not() no soporta ' + op);
  }

  function Query(table) {
    this.table = table;
    this.body = { op: 'select', filters: [], order: [] };
    this.mode = null; // 'single' | 'maybeSingle'
  }
  var Q = Query.prototype;
  Q.select = function (cols, opts) {
    this.body.columns = (cols || '*').replace(/\s+/g, ' ');
    if (opts && opts.count) this.body.count = opts.count;
    if (opts && opts.head) this.body.head = true;
    if (this.body.op !== 'select') this.body.returning = true;
    return this;
  };
  Q.insert = function (values) { this.body.op = 'insert'; this.body.values = values; return this; };
  Q.upsert = function (values, opts) {
    this.body.op = 'upsert'; this.body.values = values;
    if (opts && opts.onConflict) this.body.onConflict = opts.onConflict;
    if (opts && opts.ignoreDuplicates) this.body.ignoreDuplicates = true;
    return this;
  };
  Q.update = function (values) { this.body.op = 'update'; this.body.values = values; return this; };
  Q['delete'] = function () { this.body.op = 'delete'; return this; };
  ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'is'].forEach(function (op) {
    Q[op] = function (col, value) { this.body.filters.push({ col: col, op: op, value: value }); return this; };
  });
  ['like', 'ilike'].forEach(function (op) {
    Q[op] = function (col, value) { this.body.filters.push({ col: col, op: op, value: scalar(op, value) }); return this; };
  });
  Q['in'] = function (col, values) { this.body.filters.push({ col: col, op: 'in', value: Array.from(values || []) }); return this; };
  Q.match = function (obj) { for (var k in obj) this.eq(k, obj[k]); return this; };
  Q.not = function (col, op, value) { this.body.filters.push(notFilter(col, op, value, true)); return this; };
  Q.filter = function (col, op, value) {
    var neg = /^not\./.test(op);
    this.body.filters.push(notFilter(col, op.replace(/^not\./, ''), op.replace(/^not\./, '') === 'in' ? listOf(value) : scalar(op.replace(/^not\./, ''), value), neg));
    return this;
  };
  Q.or = function (expr) { this.body.filters.push({ or: parseOr(expr) }); return this; };
  Q.order = function (col, opts) {
    var self = this;
    String(col).split(',').forEach(function (c) {
      c = c.trim(); if (!c) return;
      var parts = c.split('.');
      var name = parts.shift();
      var desc = parts.indexOf('desc') !== -1;
      var nulls = parts.indexOf('nullsfirst') !== -1 ? true : parts.indexOf('nullslast') !== -1 ? false : undefined;
      self.body.order.push({
        col: name,
        ascending: opts && opts.ascending === false ? false : !desc,
        nullsFirst: opts && typeof opts.nullsFirst === 'boolean' ? opts.nullsFirst : nulls,
      });
    });
    return this;
  };
  Q.limit = function (n) { this.body.limit = n; return this; };
  Q.range = function (from, to) { this.body.offset = from; this.body.limit = to - from + 1; return this; };
  Q.single = function () { this.mode = 'single'; return this; };
  Q.maybeSingle = function () { this.mode = 'maybeSingle'; return this; };
  Q.abortSignal = function () { return this; };
  Q.returns = function () { return this; };
  Q.throwOnError = function () { this.throws = true; return this; };

  // Llamada autenticada del módulo: token vigente y, ante un 401, un reintento
  // con un token nuevo pedido al launcher (token revocado o vencido).
  function withToken(send) {
    return usableToken().then(function (token) {
      if (!token) return { status: 401, data: { ok: false, reason: 'Sin sesión del módulo. Abrilo desde el launcher.' } };
      return send(token).then(function (r) {
        if (r.status !== 401) return r;
        clear();
        return askLauncher().then(function (ok) { return ok ? send(state.token) : r; });
      });
    }).then(function (r) {
      if (r.status === 401 && !state.token) showNoSession();
      return r;
    });
  }
  function callModule(path, body) {
    return withToken(function (token) { return post(path, body, token); });
  }
  function failed(r) { return !r.data || r.data.ok === false || r.status >= 400 || r.status === 0; }
  function failure(r) {
    var d = r.data || {};
    return { data: null, error: err(d.reason || ('Error ' + r.status), r.status, d.code), status: r.status, count: null };
  }

  Q.execute = function () {
    var self = this;
    var path = '/data/' + encodeURIComponent(MODULE) + '/' + encodeURIComponent(self.table);
    return callModule(path, self.body).then(function (r) {
      if (failed(r)) return failure(r);
      var count = r.data.count === undefined ? null : r.data.count;
      var rows = r.data.data;
      if (self.mode && Array.isArray(rows)) {
        if (rows.length > 1 || (self.mode === 'single' && rows.length === 0)) {
          return { data: null, error: err('Se esperaba una sola fila y llegaron ' + rows.length, 406, 'PGRST116'), status: 406, count: count };
        }
        rows = rows.length ? rows[0] : null;
      }
      return { data: rows, error: null, status: r.status, count: count };
    }).then(function (res) {
      if (self.throws && res.error) throw res.error;
      return res;
    });
  };
  Q.then = function (onOk, onErr) { return this.execute().then(onOk, onErr); };
  Q['catch'] = function (onErr) { return this.execute()['catch'](onErr); };
  Q['finally'] = function (fn) { return this.execute()['finally'](fn); };

  /* ── Canales: "tiempo real" por consulta periódica de versiones ──
     channel(x).on('postgres_changes', { event, table }, cb).subscribe()
     llama cb cuando otra persona (o esta) cambia la tabla. El payload no trae
     la fila: las pantallas que la necesitan vuelven a consultar.          */
  var POLL_MS = 10000;
  function Channel(name) { this.name = name; this.handlers = []; this.timer = null; this.versions = {}; this.onVis = null; }
  Channel.prototype.on = function (type, filter, cb) {
    if (type === 'postgres_changes' && filter && filter.table && typeof cb === 'function') {
      this.handlers.push({ table: filter.table, event: String(filter.event || '*').toUpperCase(), cb: cb });
    }
    return this;
  };
  Channel.prototype.poll = function () {
    var self = this;
    if (!isActive()) return;
    var tables = this.handlers.map(function (h) { return h.table; }).filter(function (t, i, a) { return a.indexOf(t) === i; });
    tables.forEach(function (table) {
      callModule('/data/' + encodeURIComponent(MODULE) + '/' + encodeURIComponent(table), { op: 'version' }).then(function (r) {
        if (failed(r)) return;
        var v = r.data.data && r.data.data.version;
        var prev = self.versions[table];
        self.versions[table] = v;
        if (prev === undefined || prev === v) return;
        self.handlers.forEach(function (h) {
          if (h.table !== table) return;
          try {
            h.cb({ eventType: h.event === '*' ? 'UPDATE' : h.event, schema: 'public', table: table, new: {}, old: {}, commit_timestamp: new Date().toISOString(), errors: null });
          } catch (e) { console.error('[ALAS] canal ' + self.name, e); }
        });
      });
    });
  };
  Channel.prototype.subscribe = function (statusCb) {
    var self = this;
    if (!this.timer) {
      this.poll();
      this.timer = setInterval(function () { self.poll(); }, POLL_MS);
      // Al volver a estar activa (pestaña del launcher o del navegador) consulta enseguida.
      this.onVis = onActiveChange(function (active) { if (active) self.poll(); });
    }
    if (typeof statusCb === 'function') setTimeout(function () { statusCb('SUBSCRIBED'); }, 0);
    return this;
  };
  Channel.prototype.unsubscribe = function () {
    clearInterval(this.timer); this.timer = null;
    if (this.onVis) { this.onVis(); this.onVis = null; }
    channels = channels.filter(function (c) { return c !== this; }, this);
    return Promise.resolve('ok');
  };
  var channels = [];

  /* ── Archivos: storage.from(bucket) ─────────────────────────── */
  function filePath(bucket, path) {
    return '/files/' + encodeURIComponent(MODULE) + '/' + encodeURIComponent(bucket) + '/' + String(path).split('/').map(encodeURIComponent).join('/');
  }
  function Bucket(name) { this.name = name; }
  Bucket.prototype.upload = function (path, file, opts) {
    var p = filePath(this.name, path);
    var type = (opts && opts.contentType) || (file && file.type) || 'application/octet-stream';
    return withToken(function (token) {
      var headers = { Authorization: 'Bearer ' + token, 'Content-Type': type };
      if (opts && opts.upsert) headers['x-upsert'] = 'true';
      return fetch(API + p, { method: 'POST', headers: headers, body: file }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) { return { status: res.status, data: data }; });
      }).catch(function () { return { status: 0, data: { ok: false, reason: 'Sin conexión con el servidor' } }; });
    }).then(function (r) { return failed(r) ? failure(r) : { data: r.data.data, error: null }; });
  };
  Bucket.prototype.getPublicUrl = function (path) { return { data: { publicUrl: API + filePath(this.name, path) } }; };
  Bucket.prototype.createSignedUrl = function (path) { return Promise.resolve({ data: { signedUrl: API + filePath(this.name, path) }, error: null }); };
  Bucket.prototype.download = function (path) {
    return fetch(API + filePath(this.name, path)).then(function (res) {
      if (!res.ok) return { data: null, error: err('No se pudo descargar el archivo', res.status) };
      return res.blob().then(function (b) { return { data: b, error: null }; });
    }).catch(function () { return { data: null, error: err('Sin conexión con el servidor', 0) }; });
  };
  Bucket.prototype.remove = function (paths) {
    var self = this;
    return Promise.all((paths || []).map(function (path) {
      return withToken(function (token) {
        return fetch(API + filePath(self.name, path), { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } })
          .then(function (res) { return res.json().catch(function () { return {}; }).then(function (data) { return { status: res.status, data: data }; }); })
          .catch(function () { return { status: 0, data: { ok: false, reason: 'Sin conexión con el servidor' } }; });
      });
    })).then(function (rs) {
      var bad = rs.filter(failed)[0];
      return bad ? failure(bad) : { data: (paths || []).map(function (p) { return { name: p }; }), error: null };
    });
  };

  var db = {
    from: function (table) { return new Query(table); },
    // Funciones propias del módulo (ver rpc en services/alas-api/src/data/modules).
    rpc: function (fn, args) {
      var path = '/rpc/' + encodeURIComponent(MODULE) + '/' + encodeURIComponent(fn);
      return callModule(path, { args: args || {} }).then(function (r) {
        if (failed(r)) return failure(r);
        return { data: r.data.data, error: null, status: r.status };
      });
    },
    channel: function (name) { var ch = new Channel(name); channels.push(ch); return ch; },
    removeChannel: function (ch) { return ch && ch.unsubscribe ? ch.unsubscribe() : Promise.resolve('ok'); },
    removeAllChannels: function () { return Promise.all(channels.slice().map(function (c) { return c.unsubscribe(); })); },
    getChannels: function () { return channels.slice(); },
    storage: { from: function (bucket) { return new Bucket(bucket); } },
    // Compatibilidad: la sesión la maneja el launcher.
    auth: {
      getSession: function () { return Promise.resolve({ data: { session: null }, error: null }); },
      getUser: function () { return Promise.resolve({ data: { user: null }, error: null }); },
      onAuthStateChange: function () { return { data: { subscription: { unsubscribe: function () {} } } }; },
      signOut: function () { clear(); return Promise.resolve({ error: null }); },
    },
  };

  window.Alas = {
    apiUrl: API,
    module: MODULE,
    ready: ready,
    db: db,
    user: function () { return state.payload; },
    token: usableToken,
    // Dirección del launcher para "volver" o redirigir (ver data-launcher arriba).
    launcherUrl: launcherUrl,
    // false si la pestaña del launcher está oculta o el documento no se ve.
    isActive: isActive,
    // fn(active) en cada cambio; devuelve la función para dejar de escuchar.
    onActiveChange: onActiveChange,
    // 'night' si el usuario eligió Modo noche en Ajustes del launcher; si no, 'day'.
    theme: function () { return document.documentElement.getAttribute('data-alas-theme') === 'night' ? 'night' : 'day'; },
    // API propia del módulo (/m/<módulo>/...): fetch con token y reintento.
    api: function (path, options) {
      options = options || {};
      return withToken(function (token) {
        var headers = Object.assign({ Authorization: 'Bearer ' + token }, options.headers || {});
        if (options.body !== undefined && typeof options.body !== 'string' && !(options.body instanceof Blob)) {
          headers['Content-Type'] = 'application/json';
          options = Object.assign({}, options, { body: JSON.stringify(options.body) });
        }
        return fetch(API + path, Object.assign({}, options, { headers: headers })).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) { return { status: res.status, data: data, ok: res.ok }; });
        }).catch(function () { return { status: 0, ok: false, data: { ok: false, reason: 'Sin conexión con el servidor' } }; });
      });
    },
    logout: function () { clear(); goLauncher(); },
    // ¿Se puede pedir otra vista? Solo dentro de una pestaña del launcher.
    canOpenView: function () { return inFrame && LAUNCHERS.length > 0; },
    // Pide al launcher cambiar esta pestaña a otra vista (lo valida el launcher:
    // solo el iframe de su propia pestaña y vistas conocidas).
    openView: function (view) {
      if (!inFrame || !LAUNCHERS.length || typeof view !== 'string') return false;
      (parentOrigin ? [parentOrigin] : LAUNCHERS.map(function (l) { return l.origin; })).forEach(function (origin) {
        try { window.parent.postMessage({ type: 'alas-module:view', module: MODULES, view: view }, origin); } catch (e) {}
      });
      return true;
    },
  };

  /* ── Cursor ALAS: una sola copia para todos los módulos (ver alas-cursor.js) ── */
  try {
    var fineMouse = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (fineMouse && script.dataset.cursor !== 'off' && !window.AlasCursor) {
      var cursorJs = document.createElement('script');
      cursorJs.src = API + '/client/alas-cursor.js';
      cursorJs.async = true;
      (document.head || document.documentElement).appendChild(cursorJs);
    }
  } catch (e) { /* sin cursor propio: queda el del sistema */ }

  /* ── Sonido ALAS: una sola copia para todos los módulos (ver alas-sound.js) ── */
  try {
    if (script.dataset.sound !== 'off' && !window.AlasSound) {
      var soundJs = document.createElement('script');
      soundJs.src = API + '/client/alas-sound.js';
      soundJs.async = true;
      (document.head || document.documentElement).appendChild(soundJs);
    }
  } catch (e) { /* sin sonido */ }
})();
