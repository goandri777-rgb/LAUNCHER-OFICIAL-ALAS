/**
 * supabase-config.js — Datos del módulo Inventario
 *
 * Expone window.__inventarioDB = window.Alas.db: el cliente de la plataforma ALAS
 * (alas-client.js, cargado antes en el <head>). Misma forma que supabase-js,
 * contra la API propia (base D1 alas-calendario) con el token del launcher.
 * El nombre del archivo se conserva para no tocar el orden de carga.
 * Sin window.Alas queda null y la app corre en MODO DEMO (localStorage).
 */
(function () {
  'use strict';
  window.__inventarioDB = (window.Alas && window.Alas.db) || null;
  if (!window.__inventarioDB) console.info('[Inventario] Sin plataforma ALAS → MODO DEMO (localStorage).');
})();
