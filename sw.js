// Improve service worker. Scope is this folder only (/Improve/), set by its location.
// Bump VERSION on every deploy so phones pick up the new files.
const VERSION = 'v93';
// The dev preview (/Improve/dev/) keeps its own caches so the two never delete each other's.
const DEV = /\/dev\//.test(self.location.pathname);
const PREFIX = DEV ? 'imp-dev-cache-' : 'imp-cache-'; // only caches with this prefix are ever touched
const CACHE = PREFIX + VERSION;

const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'css/shell.css',
  'css/scenes.css',
  'css/food.css',
  'css/money.css',
  'css/journal.css',
  'assets/css/tokens.css',
  'assets/css/components.css',
  'assets/icons/icons.svg',
  'assets/fonts/fraunces-latin-var.woff2',
  'assets/fonts/nunito-sans-latin-var.woff2',
  'assets/fonts/nunito-latin-var.woff2',
  'assets/app-icons/icon-192.png',
  'assets/app-icons/icon-512.png',
  'assets/app-icons/apple-touch-icon.png',
  'js/app.js',
  'js/dates.js',
  'js/store.js',
  'js/devmode.js',
  'js/defaults.js',
  'js/habits.js',
  'js/migrate.js',
  'js/retire.js', 'js/reset.js',
  'js/ui.js',
  'js/hud.js',
  'js/theme.js',
  'js/screens/today.js',
  'js/screens/home.js',
  'js/screens/profile.js',
  'js/levels.js',
  'js/rewards.js',
  'js/stats.js',
  'js/backup.js',
  'js/screens/food.js',
  'js/screens/water.js',
  'js/scenes/road.js',
  'js/emoji.js',
  'js/food/logic.js',
  'js/food/store.js',
  'js/food/import.js',
  'js/food/autocheck.js',
  'js/food/weight.js',
  'js/auto.js',
  'js/launch.js',
  'js/screens/money.js',
  'js/money/logic.js',
  'js/money/store.js',
  'js/money/autocheck.js',
  'js/screens/journal.js',
  'js/screens/habits.js',
  'js/journal/store.js',
  'js/journal/autocheck.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!url.href.startsWith(self.registration.scope)) return; // never handle other apps' requests

  if (req.mode === 'navigate') {
    const scopePath = new URL(self.registration.scope).pathname;
    if (url.pathname === scopePath || url.pathname === scopePath + 'index.html') {
      // App page: cached copy so it opens offline instantly
      event.respondWith(DEV
        ? fetch(req, { cache: 'no-cache' }).catch(() => caches.open(CACHE).then((c) => c.match('index.html')))
        : caches.match('index.html').then((r) => r || fetch(req)));
    } else {
      // Other pages in the folder (design samples, style guide): network first
      event.respondWith(fetch(req).catch(() => caches.match(req, { ignoreSearch: true })));
    }
    return;
  }

  // Dev preview: always the newest files when online (the redesign changes often); the saved copy is only for offline
  if (DEV) {
    event.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true }))));
    return;
  }

  // Everything else: cache first, then network (and remember it)
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }))
  );
});

// ---- Notifications ----
// The planner (which sent reminders) was removed; the app unregisters this phone from its server on open.
// Any push that still arrives is shown, since iPhone requires every push to show something.
self.addEventListener('push', (e) => {
  let n = {};
  try { n = e.data ? e.data.json() : {}; } catch (_) {}
  e.waitUntil(self.registration.showNotification(n.title || 'Improve', { body: n.body || '', tag: n.tag, icon: 'assets/app-icons/icon-192.png' }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow('./'))));
});
