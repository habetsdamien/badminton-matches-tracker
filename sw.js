/* Badminton — suivi de matchs
   Service worker : cache-first pour un fonctionnement hors-ligne complet.
   Pensez à incrémenter CACHE_VERSION après une modification des fichiers. */

const CACHE_VERSION = 'v1';
const CACHE_NAME = `bt-matches-${CACHE_VERSION}`;

const STATIC_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;

      // Toute navigation hors-ligne retombe sur l'application mise en cache.
      if (request.mode === 'navigate') {
        return caches.match('./index.html').then((fallback) => fallback || fetch(request));
      }

      return fetch(request);
    })
  );
});
