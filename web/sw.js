/* Task String service worker: lets the app open with no connection to the PC.
 * App files are served from the cache first (instant, works offline) and refreshed
 * in the background. Sync calls (/api/...) always go to the network. */
const CACHE = 'taskbridge-v1.10.0';
const SHELL = [
  '/', '/style.css', '/look.js', '/fonts/lexend.woff2', '/app.js', '/parser.js', '/free.js', '/voice.js', '/vendor/qrcode.js',
  '/icons/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/phone' || url.pathname === '/ca.crt'
      || url.pathname === '/manifest.webmanifest') return;

  // Any page navigation (/, /?pair=..., /?add=1) gets the app shell.
  const key = req.mode === 'navigate' ? '/' : url.pathname;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(key);
      const network = fetch(req.mode === 'navigate' ? '/' : req)
        .then((res) => {
          if (res && res.ok) cache.put(key, res.clone());
          return res;
        })
        .catch(() => null);
      if (cached) {
        e.waitUntil(network);
        return cached;
      }
      const res = await network;
      return res || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    })
  );
});
