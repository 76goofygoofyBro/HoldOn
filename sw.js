// Makes the app work offline. When online it always gets the newest files (so updates arrive by themselves);
// when offline it uses the saved copies.
const CACHE = 'holdon-v17';
const VENDOR_CACHE = 'holdon-vendor-1'; // Google's camera tool (big, never changes): kept between updates
const REMINDER_CACHE = 'holdon-reminder'; // what the daily reminder needs (see js/reminder.js)
const FILES = [
  './js/online.js',
  './js/week.js',
  './js/i18n.js',
  './js/i18n-da.js',
  './js/i18n-de.js',
  './js/reminder.js',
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
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== VENDOR_CACHE && k !== REMINDER_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/* ---------- Daily reminder (Android wakes this up about once a day) ---------- */

const DAY_MS = 24 * 60 * 60 * 1000;

function dayKey(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The reminder text. Exported for tests through self.__reminderText. */
const REMINDER_TEXTS = {
  en: {
    texts: [
      'Time to train! 💪 Even 10 push-ups count.',
      "Spin the wheel for today's challenge. 🎡",
      'A few minutes of training makes today a win. 🔥',
    ],
    held: (days, name) => `You've held on ${days} day${days === 1 ? '' : 's'} without ${name}! Keep going. 🔥`,
  },
  da: {
    texts: [
      'Tid til at træne! 💪 Selv 10 armbøjninger tæller.',
      'Drej hjulet og få dagens udfordring. 🎡',
      'Et par minutters træning gør i dag til en sejr. 🔥',
    ],
    held: (days, name) => `Du har holdt ud i ${days} ${days === 1 ? 'dag' : 'dage'} uden ${name}! Bliv ved. 🔥`,
  },
  de: {
    texts: [
      'Zeit zum Trainieren! 💪 Schon 10 Liegestütze zählen.',
      'Dreh das Rad für die Aufgabe des Tages. 🎡',
      'Ein paar Minuten Training machen heute zu einem Sieg. 🔥',
    ],
    held: (days, name) => `Du hältst schon ${days} ${days === 1 ? 'Tag' : 'Tage'} ohne ${name} durch! Mach weiter. 🔥`,
  },
};

function reminderText(info, now) {
  const L = REMINDER_TEXTS[info.lang] || REMINDER_TEXTS.en;
  const habit = (info.habits || []).reduce((best, h) => (!best || h.startedAt < best.startedAt ? h : best), null);
  const days = habit ? Math.floor((now - habit.startedAt) / DAY_MS) : 0;
  const n = Math.floor(now / DAY_MS);
  if (habit && days >= 1 && n % 2 === 0) return L.held(days, info.lang === 'de' ? habit.name : habit.name.toLowerCase());
  return L.texts[n % L.texts.length];
}
self.__reminderText = reminderText;

async function remind(now = Date.now(), force = false) {
  const cache = await caches.open(REMINDER_CACHE);
  const url = new URL('./reminder-info', self.registration.scope).href;
  const res = await cache.match(url);
  if (!res) return 'no info';
  const info = await res.json();
  if (!info.on) return 'off';
  const today = dayKey(now);
  if (!force) {
    if (info.lastShown === today) return 'already today';
    if (info.lastTrained === today) return 'trained today';
    const h = new Date(now).getHours();
    if (h < 9 || h >= 21) return 'night';
  }
  await self.registration.showNotification('HoldOn', {
    body: reminderText(info, now),
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: 'holdon-daily',
  });
  info.lastShown = today;
  await cache.put(url, new Response(JSON.stringify(info), { headers: { 'Content-Type': 'application/json' } }));
  return 'shown';
}
self.__remind = remind;

self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'holdon-reminder') e.waitUntil(remind());
});

// Tapping the reminder opens HoldOn (or brings it to the front)
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const mine = wins.find((w) => w.url.startsWith(self.registration.scope));
    if (mine) return mine.focus();
    return self.clients.openWindow(self.registration.scope);
  })());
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
