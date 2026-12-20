// Makes the app work offline. When online it always gets the newest files (so updates arrive by themselves);
// when offline it uses the saved copies.
const CACHE = 'holdon-v10';
const VENDOR_CACHE = 'holdon-vendor-1'; // Google's camera tool (big, never changes): kept between updates
const FILES = [
  './js/weight.js',
  './js/streak.js',
  './js/rest.js',
  './js/profile.js',
  './js/camera.js',
  './js/qr.js',
  './privacy.html',
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/auth.js',
  './js/firebase-config.js',
  './js/habits.js',
  './js/store.js',
  './js/training.js',
  './js/ui.js',
  './js/wheel.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== VENDOR_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then((r) => { clearTimeout(t); resolve(r); }, (e) => { clearTimeout(t); reject(e); });
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google's camera tool (about 19 MB): download once, then always use the saved copy
  if (url.origin === self.location.origin && url.pathname.includes('/vendor/')) {
    e.respondWith((async () => {
      const cache = await caches.open(VENDOR_CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  // The app's own files: newest from the internet, saved copy when offline
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        // 'no-cache' = always ask GitHub if there is a newer file (the phone's normal browser memory
        // could otherwise hand back an old copy for up to 10 minutes)
        const res = await withTimeout(fetch(req, { cache: 'no-cache' }), 8000);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
        return Response.error();
      }
    })());
    return;
  }

  // Google login code (never changes for one version): keep a copy so login screens load offline
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
  }
});
