/**
 * Service Worker – Bike Taxi Earnings Calculator
 * Caches app shell for full offline support
 */

const CACHE_NAME = 'biketaxi-v1';
const CACHE_URLS = [
  './',
  './index.html',
  './app.js',
  './manifest.json',
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then(cached => {
      return cached || fetch(event.request).catch(() => {
        // If network fails and no cache, return minimal offline page
        if (event.request.headers.get('Accept')?.includes('text/html')) {
          return caches.match('./index.html');
        }
      });
    })
  );
});
