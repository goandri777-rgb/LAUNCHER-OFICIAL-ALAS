/*!
 * alas-client.js — cliente de la plataforma ALAS para los módulos.
 * Lo sirve alas-api en /client/alas-client.js (una sola copia para todos).
 *
 *   <script src="https://<alas-api>/client/alas-client.js"
 *           data-module="flete"
 *           data-launcher="https://launcher-oficial-alas.vercel.app"></script>
 *
 * - Sesión: toma ?alas_token= del launcher, lo verifica, lo guarda, lo renueva
 *   antes de que venza y, si venció, se lo pide al launcher (iframe).
 * - Datos: Alas.db imita supabase-js → Alas.db.from('tabla').select().eq()...
 * - Compatibilidad: expone window.AlasAuthClient y alas.sso.session como el
 *   alas-auth-client.js anterior.
 */
(function () {
  'use strict';
  if (window.Alas) return;

  var script = document.currentScript;
  var API = new URL(script.src).origin;
  var MODULE = (script.dataset.module || '').trim();
  var LAUNCHER = (script.dataset.launcher || '').trim();
  var LAUNCHER_ORIGIN = LAUNCHER ? new URL(LAUNCHER).origin : null;
  var STORE_KEY = 'alas.module.' + MODULE;
  var REFRESH_MARGIN_MS = 15 * 60 * 1000;
  var REQUEST_TIMEOUT_MS = 15000;
  var inFrame = window.parent !== window;

  if (!MODULE) console.error('[ALAS] Falta data-module en el <script> de alas-client.js');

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
    if (!LAUNCHER) return;
    try { (inFrame ? window.top : window).location.href = LAUNCHER; } catch (e) { window.location.href = LAUNCHER; }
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

  /* ── Pedir token al launcher (módulo dentro del iframe) ────── */
  var pendingAsk = null;
  function askLauncher() {
    if (!inFrame || !LAUNCHER_ORIGIN) return Promise.resolve(false);
    if (pendingAsk) return pendingAsk;
    pendingAsk = new Promise(function (resolve) {
      var finished = false;
      function onMessage(e) {
        if (e.source !== window.parent || e.origin !== LAUNCHER_ORIGIN) return;
        if (!e.data || e.data.type !== 'alas-launcher:token' || typeof e.data.token !== 'string') return;
        finished = true;
        window.removeEventListener('message', onMessage);
        verify(e.data.token).then(function (p) {
          if (p) { save(e.data.token, p); resolve(true); } else resolve(false);
        });
      }
      window.addEventListener('message', onMessage);
      window.parent.postMessage({ type: 'alas-module:need-token', module: MODULE }, LAUNCHER_ORIGIN);
      setTimeout(function () {
        if (!finished) { window.removeEventListener('message', onMessage); resolve(false); }
      }, 10000);
    }).then(function (ok) { pendingAsk = null; return ok; });
    return pendingAsk;
  }

  function showNoSession() {
    if (!inFrame && LAUNCHER) { window.location.replace(LAUNCHER); return; }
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

  function parseOr(expr) {
    // "col.op.valor,col.op.valor" (sintaxis PostgREST). like/ilike: * → %
    return String(expr).split(',').map(function (part) {
      var m = part.trim().match(/^([a-zA-Z0-9_]+)\.(eq|neq|gt|gte|lt|lte|like|ilike|is)\.(.*)$/);
      if (!m) throw new Error('Filtro or no soportado: ' + part);
      var v = m[3];
      if (m[2] === 'like' || m[2] === 'ilike') v = v.replace(/\*/g, '%');
      if (m[2] === 'is') v = v === 'null' ? null : v === 'true' ? true : v === 'false' ? false : v;
      return { col: m[1], op: m[2], value: v };
    });
  }

  function Query(table) {
    this.table = table;
    this.body = { op: 'select', filters: [], order: [] };
    this.mode = null; // 'single' | 'maybeSingle'
  }
  var Q = Query.prototype;
  Q.select = function (cols) {
    this.body.columns = cols || '*';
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
  ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is'].forEach(function (op) {
    Q[op] = function (col, value) { this.body.filters.push({ col: col, op: op, value: value }); return this; };
  });
  Q['in'] = function (col, values) { this.body.filters.push({ col: col, op: 'in', value: Array.from(values || []) }); return this; };
  Q.match = function (obj) { for (var k in obj) this.eq(k, obj[k]); return this; };
  Q.not = function (col, op, value) {
    if (op === 'is' && value === null) { this.body.filters.push({ col: col, op: 'not_is', value: null }); return this; }
    throw new Error('not() solo soporta is.null');
  };
  Q.or = function (expr) { this.body.filters.push({ or: parseOr(expr) }); return this; };
  Q.order = function (col, opts) {
    var self = this;
    String(col).split(',').forEach(function (c) {
      c = c.trim(); if (!c) return;
      var desc = /\.desc$/.test(c);
      c = c.replace(/\.(asc|desc)$/, '');
      self.body.order.push({
        col: c,
        ascending: opts && opts.ascending === false ? false : !desc,
        nullsFirst: opts && typeof opts.nullsFirst === 'boolean' ? opts.nullsFirst : undefined,
      });
    });
    return this;
  };
  Q.limit = function (n) { this.body.limit = n; return this; };
  Q.range = function (from, to) { this.body.offset = from; this.body.limit = to - from + 1; return this; };
  Q.single = function () { this.mode = 'single'; return this; };
  Q.maybeSingle = function () { this.mode = 'maybeSingle'; return this; };

  Q.execute = function () {
    var self = this;
    var path = '/data/' + encodeURIComponent(MODULE) + '/' + encodeURIComponent(self.table);
    var send = function (token) { return post(path, self.body, token); };
    return usableToken().then(function (token) {
      if (!token) return { status: 401, data: { ok: false, reason: 'Sin sesión del módulo. Abrilo desde el launcher.' } };
      return send(token).then(function (r) {
        if (r.status !== 401) return r;
        // Token revocado o vencido: un reintento con uno nuevo del launcher.
        clear();
        return askLauncher().then(function (ok) { return ok ? send(state.token) : r; });
      });
    }).then(function (r) {
      if (r.status === 401 && !state.token) showNoSession();
      if (!r.data || r.data.ok === false || r.status >= 400 || r.status === 0) {
        return { data: null, error: err((r.data && r.data.reason) || ('Error ' + r.status), r.status), status: r.status };
      }
      var rows = r.data.data;
      if (self.mode && Array.isArray(rows)) {
        if (rows.length > 1 || (self.mode === 'single' && rows.length === 0)) {
          return { data: null, error: err('Se esperaba una sola fila y llegaron ' + rows.length, 406, 'PGRST116'), status: 406 };
        }
        rows = rows.length ? rows[0] : null;
      }
      return { data: rows, error: null, status: r.status };
    });
  };
  Q.then = function (onOk, onErr) { return this.execute().then(onOk, onErr); };
  Q['catch'] = function (onErr) { return this.execute()['catch'](onErr); };

  var db = {
    from: function (table) { return new Query(table); },
    rpc: function () { return Promise.resolve({ data: null, error: err('rpc no disponible en alas-api', 501) }); },
    channel: function () {
      var ch = { on: function () { return ch; }, subscribe: function () { return ch; }, unsubscribe: function () {} };
      return ch;
    },
    removeChannel: function () {},
  };

  window.Alas = {
    apiUrl: API,
    module: MODULE,
    ready: ready,
    db: db,
    user: function () { return state.payload; },
    token: usableToken,
    logout: function () { clear(); goLauncher(); },
  };
})();
