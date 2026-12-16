/* Only public map resources belong in persistent browser storage. */
const PUBLIC_MAP_CACHE = 'tecplay-public-map-v1';
const PUBLIC_MAP_FILES = [
  '/brazil-map.svg',
  '/vendor/maplibre-4.7.1/maplibre-gl.js',
  '/vendor/maplibre-4.7.1/maplibre-gl.css',
  '/vendor/maplibre-4.7.1/liberty-style.json'
];
const MAP_TILE_LIMIT = 128;

function publicMapResource(request, origin) {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  if (url.origin === origin) return !url.search && PUBLIC_MAP_FILES.includes(url.pathname);
  return url.protocol === 'https:' && url.hostname === 'tiles.openfreemap.org'
    && request.credentials !== 'include'
    && /^\/(?:planet\/|fonts\/|sprites\/|natural_earth\/)/.test(url.pathname);
}
async function cachedPublicMapResource(request) {
  const cache = await caches.open(PUBLIC_MAP_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type !== 'opaque') {
    try {
      await cache.put(request, response.clone());
      if (new URL(request.url).origin !== self.location.origin) {
        const keys = await cache.keys();
        const remote = keys.filter(key => new URL(key.url).origin !== self.location.origin);
        for (const key of remote.slice(0, Math.max(0, remote.length - MAP_TILE_LIMIT))) await cache.delete(key);
      }
    } catch (_) { /* Storage may be unavailable or full. */ }
  }
  return response;
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await Promise.all(PUBLIC_MAP_FILES.map(async file => {
      try { await cachedPublicMapResource(new Request(new URL(file, self.location.origin), { credentials: 'omit' })); } catch (_) {}
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('tecplay-public-map-') && key !== PUBLIC_MAP_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (publicMapResource(event.request, self.location.origin)) {
    event.respondWith(cachedPublicMapResource(event.request).catch(() => fetch(event.request)));
  }
});
