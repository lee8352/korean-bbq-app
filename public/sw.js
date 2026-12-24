/* ARISU 1099 service worker — network-first for app code/shell (instant PWA updates), never caches /api/*. */
const VERSION = 'arisu-v11';
const SHELL = [
  './',
  './index.html',
  './css/theme.css?v=11',
  './js/app.js?v=11',
  './js/cart.js',
  './js/checkout.js',
  './js/config.js',
  './js/util.js',
  './data/menu.js',
  './manifest.webmanifest',
  './assets/banner-wide.webp',
  './assets/arisu-qr.svg',
  './assets/icons/icon-192.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isCodeOrDoc(req, url) {
  return (
    req.mode === 'navigate' ||
    url.pathname === '/' ||
    /\.(html|js|css|webmanifest)$/i.test(url.pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Strictly never intercept non-GET, cross-origin, or /api/* requests
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  // HTML, JS, CSS, menu data & manifest: network-first so installed PWAs always get fresh deploys immediately
  if (isCodeOrDoc(req, url)) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return (await caches.match('./index.html')) || (await caches.match('/index.html'));
          }
          return Response.error();
        })
    );
    return;
  }

  // Static images/icons: stale-while-revalidate for instant rendering
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req);
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            cache.put(req, res.clone());
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
