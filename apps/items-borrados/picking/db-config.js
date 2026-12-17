/**
 * db-config.js — Datos del módulo Productividad Picking.
 * Usa la misma base que Items Borrados (alas-api en Cloudflare, D1 alas-borrados)
 * a través de alas-client.js, cargado antes en index.html (data-module="borrados").
 * Alas.db imita la API de supabase-js que usa picking-api.js.
 */
(function () {
  'use strict';

  if (!window.Alas || !window.Alas.db) {
    console.warn('[Picking] alas-client.js no cargó: sin acceso a datos.');
    window.__pickingDB = null;
    return;
  }
  window.__pickingDB = window.Alas.db;
})();
