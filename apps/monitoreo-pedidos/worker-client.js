(function () {
  'use strict';

  const config = window.ALAS_MP_CONFIG || {};
  const apiBaseUrl = String(config.apiBaseUrl || '').replace(/\/+$/, '');
  const launcherUrl = config.launcherUrl || 'https://launcher-oficial-alas.vercel.app';
  let ready = false;
  let baseline = { decisions: {}, production: {} };
  let saveQueue = Promise.resolve();

  // Límite de Vercel: 4,5 MB por request. Cada parte de la importación se arma por debajo de 3,5 MB.
  const MAX_BODY = 3.5 * 1024 * 1024;
  // Columnas de pedidos (ped) y bloqueados (blk). Las de diccionario son índices en model.dicts.<columna>.
  const ROW_COLS = ['doc', 'ent', 'et', 'pend', 'fF', 'hF', 'cli', 'alm', 'fC', 'hC', 'clase', 'ce', 'mat', 'cant', 'tot', 'vend', 'vint', 'zona', 'peso', 'ft', 'rep', 'cont', 'fac', 'fEt'];
  const BLK_COLS = [...ROW_COLS, 'bl', 'mr'];
  const DICT_COLS = ['cli', 'alm', 'clase', 'mat', 'vend', 'vint', 'zona', 'rep', 'mr'];
  // Lo que el parser calcula pero no se guarda en la base.
  const NOT_UPLOADED = ['ing', 'hcl', 'fblVen', 'fblR'];
  const encoder = new TextEncoder();
  const byteLength = (text) => encoder.encode(text).length;

  // La sesión la maneja alas-client.js (token del launcher, renovación y reintento).
  function reportError(error) {
    const message = error?.message || 'No se pudo guardar en D1.';
    window.dispatchEvent(new CustomEvent('alas-mp-api-error', { detail: message }));
  }

  async function request(path, options = {}) {
    if (!apiBaseUrl) throw new Error('Configura apiBaseUrl en worker-config.js con la dirección del Worker de Cloudflare.');
    const token = window.Alas ? await window.Alas.token() : null;
    if (!token) throw new Error('Abrí Monitoreo de pedidos desde ALAS para iniciar sesión.');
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
        throw new Error('La sesión venció o falta el permiso del módulo en ALAS. Vuelve a abrirlo desde el Launcher.');
      }
      const error = new Error(body.error || `Error HTTP ${response.status}`);
      error.status = response.status;
      error.body = body;
      throw error;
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

  /* ================== importación por partes ================== */

  // Diccionario propio de cada parte: solo los textos que usan sus filas, re-indexados desde 0.
  function partDict() {
    const dicts = {};
    const maps = {};
    return {
      dicts,
      code(key, fullDict, value) {
        const list = dicts[key] || (dicts[key] = []);
        const map = maps[key] || (maps[key] = new Map());
        let index = map.get(value);
        if (index === undefined) {
          index = list.length;
          map.set(value, index);
          const text = fullDict ? fullDict[value] : undefined;
          list.push(text == null ? '' : text);
        }
        return index;
      },
    };
  }

  function rowsPartBody(kind, table, columns, modelDicts, offset, count) {
    const dict = partDict();
    const cols = {};
    const end = offset + count;
    for (const column of columns) {
      const source = table[column];
      if (!source) {
        // Modelos viejos (JSON) sin cantidad facturada, factura ni fecha de etapa.
        if (column === 'cont' || column === 'fEt') cols[column] = new Array(count).fill(null);
        else if (column === 'fac') cols.fac = new Array(count).fill('');
        continue;
      }
      const slice = source.slice(offset, end);
      cols[column] = DICT_COLS.includes(column)
        ? slice.map((value) => dict.code(column, modelDicts[column], value))
        : slice;
    }
    return JSON.stringify({ kind, offset, dicts: dict.dicts, cols });
  }

  // oldEnt: [entrega, tupla] con la codificación del parser; los índices apuntan al diccionario de la parte.
  const OLD_DICT_POS = [[1, 'cli'], [2, 'vend'], [3, 'alm'], [4, 'clase'], [9, 'rep']];
  function oldEntPartBody(entries, modelDicts, from, count) {
    const dict = partDict();
    const out = [];
    for (let k = from; k < from + count; k++) {
      const [numero, tuple] = entries[k];
      const copy = tuple.slice();
      for (const [pos, key] of OLD_DICT_POS) copy[pos] = dict.code(key, modelDicts[key], tuple[pos]);
      copy[12] = (tuple[12] || []).map((item) => {
        const line = item.slice();
        line[0] = dict.code('mat', modelDicts.mat, item[0]);
        return line;
      });
      out.push([numero, copy]);
    }
    return JSON.stringify({ kind: 'oldEnt', dicts: dict.dicts, entries: out });
  }

  // Parte el conjunto en bloques que entren en MAX_BODY (ajusta el tamaño del bloque según lo medido).
  function chunked(total, build, label) {
    const parts = [];
    let size = 4000;
    for (let offset = 0; offset < total;) {
      let count = Math.min(size, total - offset);
      let body = build(offset, count);
      let bytes = byteLength(body);
      while (bytes > MAX_BODY && count > 1) {
        count = Math.max(1, Math.floor(count * (MAX_BODY * 0.9) / bytes));
        body = build(offset, count);
        bytes = byteLength(body);
      }
      if (bytes > MAX_BODY) throw new Error(`Una fila de ${label} supera el tamaño máximo de envío.`);
      parts.push({ label, body, bytes, rows: count });
      offset += count;
      size = Math.max(200, Math.min(20000, Math.floor(count * (MAX_BODY * 0.85) / bytes)));
    }
    return parts;
  }

  function buildImportParts(model) {
    const dicts = model.dicts || {};
    const ped = model.ped || {};
    const blk = model.blk && model.blk.doc ? model.blk : null;
    const oldEntries = Object.entries(model.oldEnt || {});
    const counts = { ped: (ped.doc || []).length, blk: blk ? blk.doc.length : 0, oldEnt: oldEntries.length };
    const base = JSON.stringify({
      kind: 'base',
      fbl: model.fbl || [],
      hist: model.hist || {},
      metas: model.metas || {},
      cli: model.cli || {},
      matDesc: model.matDesc || {},
    });
    const baseBytes = byteLength(base);
    if (baseBytes > MAX_BODY) throw new Error('Los datos generales (clientes, materiales y ventas) superan el tamaño máximo de envío.');
    const parts = [{ label: 'datos generales', body: base, bytes: baseBytes, rows: 0 }];
    parts.push(...chunked(counts.ped, (offset, count) => rowsPartBody('ped', ped, ROW_COLS, dicts, offset, count), 'pedidos'));
    if (blk) parts.push(...chunked(counts.blk, (offset, count) => rowsPartBody('blk', blk, BLK_COLS, dicts, offset, count), 'bloqueados'));
    parts.push(...chunked(counts.oldEnt, (from, count) => oldEntPartBody(oldEntries, dicts, from, count), 'entregas anteriores'));
    return { counts, parts };
  }

  function uploadableModel(model, withOldEnt) {
    const out = {};
    for (const [key, value] of Object.entries(model)) {
      if (NOT_UPLOADED.includes(key)) continue;
      if (key === 'oldEnt' && !withOldEnt) continue;
      out[key] = value;
    }
    return out;
  }

  async function importModel(model, onProgress) {
    const progress = typeof onProgress === 'function' ? onProgress : () => {};
    const { counts, parts } = buildImportParts(model);
    let begin;
    try {
      begin = await request('/api/imports/begin', {
        method: 'POST',
        body: JSON.stringify({
          fileName: model.fileName || '',
          reportDay: model.reportDay,
          warn: model.warn || [],
          counts,
        }),
      });
    } catch (error) {
      if (error.status !== 404 && error.status !== 405) throw error;
      // API anterior: el modelo entero en un solo envío, sin las entregas viejas.
      progress('Guardando en la base (versión anterior de la API)…');
      return request('/api/imports', { method: 'POST', body: JSON.stringify(uploadableModel(model, false)) });
    }
    const importId = begin.importId;
    if (!importId) throw new Error('La base no devolvió el número de importación.');
    const id = encodeURIComponent(importId);
    for (let k = 0; k < parts.length; k++) {
      const part = parts[k];
      progress(`Subiendo a la base… ${part.label} · parte ${k + 1} de ${parts.length} (${Math.round((k / parts.length) * 100)}%)`);
      await request(`/api/imports/${id}/part`, { method: 'POST', body: part.body });
    }
    progress('Activando la nueva carga…');
    return request(`/api/imports/${id}/commit`, { method: 'POST', body: '{}' });
  }

  /* ================== lectura paginada ================== */

  // Las filas llegan con textos en las columnas de diccionario: se vuelven a codificar como índices.
  function recoder(dicts) {
    const maps = {};
    return (key, text) => {
      const list = dicts[key] || (dicts[key] = []);
      const map = maps[key] || (maps[key] = new Map(list.map((value, index) => [value, index])));
      const value = text == null ? '' : String(text);
      let index = map.get(value);
      if (index === undefined) {
        index = list.length;
        map.set(value, index);
        list.push(value);
      }
      return index;
    };
  }

  async function loadRows(set, total, pageSize, columns, code, onProgress, importId) {
    const table = {};
    for (const column of columns) table[column] = [];
    for (let offset = 0; offset < total; offset += pageSize) {
      if (onProgress) onProgress(`Cargando ${set === 'blk' ? 'bloqueados' : 'pedidos'}… ${Math.round((offset / total) * 100)}%`);
      const page = await request(`/api/model/rows?set=${set}&offset=${offset}&limit=${pageSize}${importId ? '&importId=' + encodeURIComponent(importId) : ''}`);
      const rows = page.rows || {};
      const n = (rows.doc || []).length;
      for (const column of columns) {
        const values = rows[column];
        const target = table[column];
        if (DICT_COLS.includes(column)) {
          for (let k = 0; k < n; k++) target.push(code(column, values ? values[k] : ''));
        } else if (values) {
          for (let k = 0; k < n; k++) target.push(values[k]);
        } else {
          for (let k = 0; k < n; k++) target.push(column === 'fac' ? '' : null);
        }
      }
      if (!n) break;
    }
    return table;
  }

  async function loadModel(onProgress) {
    // Si otra persona activa una carga nueva mientras se lee (409), se vuelve a empezar desde la primera página.
    for (let attempt = 0; ; attempt++) {
      try {
        return await loadModelOnce(onProgress);
      } catch (error) {
        if (error.status !== 409 || attempt >= 2) throw error;
      }
    }
  }

  async function loadModelOnce(onProgress) {
    const first = await request('/api/model?paged=1');
    // API anterior: ignora ?paged=1 y devuelve el modelo completo.
    if (!first.counts) return first.model || null;
    const model = first.model;
    if (!model) return null;
    const pageSize = Math.max(1, Math.min(8000, Number(first.pageSize) || 8000));
    const dicts = {};
    for (const key of DICT_COLS) dicts[key] = [];
    const code = recoder(dicts);
    model.ped = await loadRows('ped', Number(first.counts.ped) || 0, pageSize, ROW_COLS, code, onProgress, first.importId);
    model.blk = await loadRows('blk', Number(first.counts.blk) || 0, pageSize, BLK_COLS, code, onProgress, first.importId);
    model.dicts = dicts;
    return model;
  }

  async function lookupEntrega(numero) {
    try {
      const body = await request(`/api/entregas/${encodeURIComponent(String(numero).trim())}`);
      return { entrega: body.entrega || null };
    } catch (error) {
      if (error.status === 404 && error.body && 'entrega' in error.body) return { entrega: null };
      if (error.status === 404 || error.status === 405) return { entrega: null, unsupported: true };
      throw error;
    }
  }

  window.AlasMpApi = {
    async loadStartup(onProgress) {
      const [model, state] = await Promise.all([
        loadModel(onProgress),
        request('/api/state'),
      ]);
      baseline = {
        decisions: copyMap(state.decisions),
        production: copyMap(state.production),
      };
      ready = true;
      return { model, state };
    },
    importModel,
    buildImportParts,
    lookupEntrega,
    persistMap,
    saveHolidays(holidays) {
      if (!ready) return;
      saveQueue = saveQueue.then(() => request('/api/holidays', {
          method: 'PUT',
          body: JSON.stringify({ holidays }),
        })).catch(reportError);
    },
    // Launcher que abrió el módulo (alas-client.js); si no cargó, el de worker-config.js.
    get launcherUrl() {
      return (window.Alas && window.Alas.launcherUrl && window.Alas.launcherUrl()) || launcherUrl;
    },
  };
})();
