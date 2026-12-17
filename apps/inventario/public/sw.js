/* Service worker mínimo — instalable + offline básico.
   Estrategia: navegaciones network-first (para tomar siempre el último
   deploy) con fallback al index cacheado; assets con hash cache-first.
   Todas las rutas salen de donde vive el SW: sirve igual en la raíz que en
   /modulos/inventario/ (no toca nada de otros módulos del mismo dominio). */
const CACHE = 'inc-v3'; // v3: rutas relativas a la subcarpeta
const BASE = new URL('./', self.location).href; // p. ej. https://x/modulos/inventario/
const BASE_PATH = new URL(BASE).pathname;
const INDEX = new URL('index.html', BASE).href;
const APP_SHELL = [BASE, INDEX];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP_SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // no interferir con alas-api/CDN
  if (!url.pathname.startsWith(BASE_PATH)) return; // fuera de este módulo, ni lo miramos

  // Navegaciones: red primero, cae al index cacheado sin conexión
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          caches.open(CACHE).then((c) => c.put(BASE, res.clone())).catch(() => {});
          return res;
        })
        .catch(() => caches.match(BASE).then((r) => r || caches.match(INDEX))),
    );
    return;
  }

  // Assets con hash (inmutables): cache primero
  if (url.pathname.startsWith(BASE_PATH + 'assets/')) {
    event.respondWith(
      caches.match(req).then((hit) =>
        hit ||
        fetch(req).then((res) => {
          caches.open(CACHE).then((c) => c.put(req, res.clone())).catch(() => {});
          return res;
        }),
      ),
    );
  }
});
