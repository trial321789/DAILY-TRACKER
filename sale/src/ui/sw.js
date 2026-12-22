/**
 * Offline app shell.
 * ═══════════════════════════════════════════════════════════════════
 * Registered only in the browser build (the Capacitor app already
 * bundles its assets). The cache name carries the app version injected
 * by tools/build-web.mjs, so every release starts from a clean cache.
 *
 *   - navigations: network first, cached index.html as the fallback
 *   - other GETs:  stale-while-revalidate (cache now, refresh behind)
 */

const VERSION = '__APP_VERSION__';
const CACHE = `lifeos-shell-${VERSION}`;

// Files that must be there for the shell to boot.
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

// Present in the bundled build, absent in the unbundled preview.
const OPTIONAL = ['./assets/app.js', './assets/tokens.css'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL);
      await Promise.all(OPTIONAL.map((url) => cache.add(url).catch(() => {})));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          const cache = await caches.open(CACHE);
          cache.put('./index.html', response.clone());
          return response;
        } catch (_) {
          return (await caches.match('./index.html')) || Response.error();
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => null);

      return hit || (await network) || Response.error();
    })()
  );
});
