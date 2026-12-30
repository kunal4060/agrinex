// Cache only AgriNex public assets, never account requests or data from other apps.
const VERSION = 'agrinex-field-3.0.0';
const CORE = [
  './',
  'index.html',
  'app.css',
  'icons.js',
  'app.js',
  'market.js',
  'account.js',
  'services.js',
  'dashboard.js',
  'i18n.js',
  'assets/mark.svg',
  'assets/dm.woff2',
  'assets/deva.woff2',
  'assets/fraunces.woff2',
  'assets/tools.webp',
  'assets/field.webp',
  'assets/field-small.webp',
  'assets/market.webp',
  'assets/packs.webp',
  'manifest.webmanifest',
];
const paths = new Set(CORE.map((path) => new URL(path, self.registration.scope).href));
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(CORE))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => (k === 'agrinex-v2' || k.startsWith('agrinex-field-')) && k !== VERSION)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !paths.has(e.request.url)) return;
  e.respondWith(
    fetch(e.request).then(
      async (r) => {
        if (r.ok) {
          const c = await caches.open(VERSION);
          await c.put(e.request, r.clone()).catch(() => {});
        }
        return r;
      },
      () => caches.match(e.request),
    ),
  );
});
