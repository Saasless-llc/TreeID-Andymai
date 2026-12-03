// Service worker template. vite.config.ts fills in the version and file list at build time.
const CACHE = 'tree-id-__VERSION__';
const FILES = __FILES__;
const scope = self.registration.scope;
const urls = FILES.map((f) => new URL(f, scope).href);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(urls))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tree-id-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // Serve the page that was asked for (home, manual.html, ...), not always the home page.
    // Only fall back to the home page when the network is down and the page is not cached.
    event.respondWith(
      caches
        .match(req, { ignoreSearch: true })
        .then((cached) => cached || fetch(req))
        .catch(() => caches.match(scope).then((home) => home || caches.match(new URL('index.html', scope).href))),
    );
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((cached) => cached || fetch(req)));
});
