(function () {
  'use strict';

  const config = window.ALAS_MP_CONFIG || {};
  const apiBaseUrl = String(config.apiBaseUrl || '').replace(/\/+$/, '');
  const launcherUrl = config.launcherUrl || 'https://launcher-tawny.vercel.app';
  const TOKEN_KEY = 'alas.mp.sso.token';
  let token = '';
  let ready = false;
  let baseline = { decisions: {}, production: {} };
  let saveQueue = Promise.resolve();

  try {
    const params = new URLSearchParams(window.location.search);
    const incomingToken = params.get('alas_token');
    if (incomingToken) {
      token = incomingToken;
      sessionStorage.setItem(TOKEN_KEY, token);
      params.delete('alas_token');
      const cleanSearch = params.toString() ? `?${params}` : '';
      history.replaceState({}, '', `${location.pathname}${cleanSearch}${location.hash}`);
    } else {
      token = sessionStorage.getItem(TOKEN_KEY) || '';
    }
  } catch (_) {}

  function reportError(error) {
    const message = error?.message || 'No se pudo guardar en D1.';
    window.dispatchEvent(new CustomEvent('alas-mp-api-error', { detail: message }));
  }

  async function request(path, options = {}) {
    if (!apiBaseUrl) throw new Error('Configura apiBaseUrl en worker-config.js con la dirección del Worker de Cloudflare.');
    if (!token) throw new Error('Abre Monitoreo de pedidos desde ALAS para iniciar sesión.');
    const response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    let body;
    try { body = await response.json(); } catch (_) { body = {}; }
    if (!response.ok) {
      if (response.status === 401) {
        try { sessionStorage.removeItem(TOKEN_KEY); } catch (_) {}
        throw new Error('La sesión venció o falta el permiso del módulo en ALAS. Vuelve a abrirlo desde el Launcher.');
      }
      throw new Error(body.error || `Error HTTP ${response.status}`);
    }
    return body;
  }

  function copyMap(value) {
    return value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : {};
  }

  function sameValue(left, right) {
    return JSON.stringify(left) === JSON.stringify(right);
  }

  async function persistMap(storageKey, nextValue) {
    if (!ready) return;
    const isDecisions = storageKey === 'alas-env-dec';
    const kind = isDecisions ? 'decisions' : 'production';
    const next = copyMap(nextValue);
    saveQueue = saveQueue.then(async () => {
      const base = baseline[kind] || {};
      const queuedUpserts = Object.entries(next)
        .filter(([key, value]) => !sameValue(base[key], value))
        .map(([key, value]) => ({ key, value }));
      const queuedDeletes = Object.keys(base).filter((key) => !(key in next));
      if (!queuedUpserts.length && !queuedDeletes.length) return;
      await request('/api/state/changes', {
        method: 'POST',
        body: JSON.stringify(isDecisions
          ? { upsertDecisions: queuedUpserts, deleteDecisions: queuedDeletes }
          : { upsertProduction: queuedUpserts, deleteProduction: queuedDeletes }),
      });
      const updated = copyMap(baseline[kind]);
      for (const { key, value } of queuedUpserts) updated[key] = value;
      for (const key of queuedDeletes) delete updated[key];
      baseline[kind] = updated;
    }).catch(reportError);
  }

  window.AlasMpApi = {
    async loadStartup() {
      const [modelResult, state] = await Promise.all([
        request('/api/model'),
        request('/api/state'),
      ]);
      baseline = {
        decisions: copyMap(state.decisions),
        production: copyMap(state.production),
      };
      ready = true;
      return { model: modelResult.model, state };
    },
    importModel(model) {
      return request('/api/imports', { method: 'POST', body: JSON.stringify(model) });
    },
    persistMap,
    saveHolidays(holidays) {
      if (!ready) return;
      saveQueue = saveQueue.then(() => request('/api/holidays', {
          method: 'PUT',
          body: JSON.stringify({ holidays }),
        })).catch(reportError);
    },
    launcherUrl,
  };
})();
