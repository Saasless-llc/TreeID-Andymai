// Service worker template. vite.config.ts fills in the version and file list at build time.
const CACHE = 'tree-id-cd0c62881f8c';
const FILES = ["./","assets/index-B8LMIRN6.js","assets/index-CEsjr2Nh.css","icons/icon-192.png","icons/icon-512.png","index.html","library/manifest.json","library/synthetic/a/bark-1.png","library/synthetic/a/bark-2.png","library/synthetic/a/flowers-1.png","library/synthetic/a/flowers-2.png","library/synthetic/a/fruit-1.png","library/synthetic/a/fruit-2.png","library/synthetic/a/leaves-1.png","library/synthetic/a/leaves-2.png","library/synthetic/b/bark-1.png","library/synthetic/b/bark-2.png","library/synthetic/b/flowers-1.png","library/synthetic/b/flowers-2.png","library/synthetic/b/fruit-1.png","library/synthetic/b/fruit-2.png","library/synthetic/b/leaves-1.png","library/synthetic/b/leaves-2.png","library/synthetic/c/bark-1.png","library/synthetic/c/bark-2.png","library/synthetic/c/flowers-1.png","library/synthetic/c/flowers-2.png","library/synthetic/c/fruit-1.png","library/synthetic/c/fruit-2.png","library/synthetic/c/leaves-1.png","library/synthetic/c/leaves-2.png","library/synthetic/d/bark-1.png","library/synthetic/d/bark-2.png","library/synthetic/d/flowers-1.png","library/synthetic/d/flowers-2.png","library/synthetic/d/fruit-1.png","library/synthetic/d/fruit-2.png","library/synthetic/d/leaves-1.png","library/synthetic/d/leaves-2.png","manifest.webmanifest","manual.html"];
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
