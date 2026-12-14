// Tim's Travels service worker: keeps the app itself on the device so it opens with no signal,
// and keeps map pictures already seen. Bump CACHE to ship an update.
// The apps on jlblan2.github.io share one cache store: only ever delete our own 'timstravels-v' caches.
const CACHE = 'timstravels-v3';
const TILES = 'timstiles';
const MAX_TILES = 3000;
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './disclaimer.js',
  './manifest.json',
  './js/app.js',
  './js/coords.js',
  './js/geocode.js',
  './js/geo.js',
  './js/topics.js',
  './js/services.js',
  './js/catalog.js',
  './js/db.js',
  './js/topicedit.js',
  './js/visits.js',
  './vendor/leaflet/leaflet.js',
  './vendor/leaflet/leaflet.css',
  './vendor/leaflet/images/marker-icon.png',
  './vendor/leaflet/images/marker-icon-2x.png',
  './vendor/leaflet/images/marker-shadow.png',
  './vendor/leaflet/images/layers.png',
  './vendor/leaflet/images/layers-2x.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './Tims%20Travels%20Users%20Manual.pdf',   // so the manual opens with no signal
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('timstravels-v') && k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

let puts = 0;
async function trimTiles(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]);   // oldest first
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.hostname === 'server.arcgisonline.com' && url.pathname.includes('/tile/')) {
    event.respondWith(caches.open(TILES).then((cache) => cache.match(event.request).then((hit) => hit ||
      fetch(event.request).then((resp) => {
        if (resp.ok) {
          cache.put(event.request, resp.clone());
          if (++puts % 200 === 0) trimTiles(cache).catch(() => {});
        }
        return resp;
      }))));
    return;
  }
  if (url.origin !== self.location.origin) return;   // routes, places and addresses always go to the network
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => cached || fetch(event.request).then((resp) => {
      if (resp.ok) { const copy = resp.clone(); caches.open(CACHE).then((cache) => cache.put(event.request, copy)); }
      return resp;
    }))
  );
});
