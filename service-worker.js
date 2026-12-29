// FarmWise service worker: lets the app and the spray calculator open without signal.
// - The app page is fetched fresh when there is signal (so updates arrive), and the saved copy is used when there is not.
// - Scripts, fonts and icons are served from the saved copy and refreshed in the background.
// - Database and login traffic is never touched here.
const CACHE = 'farmwise-v11';
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './favicon.svg', './favicon-32.png',
  './vendor/fonts.css', './vendor/fonts/inter-latin-400-normal.woff2', './vendor/fonts/inter-latin-600-normal.woff2',
  './vendor/firebase-app-compat.js', './vendor/firebase-auth-compat.js', './vendor/firebase-firestore-compat.js', './vendor/chart.umd.js', './order/portal.js', './order/portal.css'];
const SKIP_HOSTS = ['firestore.googleapis.com', 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com', 'www.googleapis.com',
  'firebaseinstallations.googleapis.com', 'api.openweathermap.org', 'api.open-meteo.com', 'geocoding-api.open-meteo.com',
  'photon.komoot.io', 'maps.googleapis.com', 'places.googleapis.com', 'maps.gstatic.com', 'accounts.google.com', 'gmail.googleapis.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.all(SHELL.map((u) => cache.add(u).catch(() => null)))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

function networkFirst(request, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const useCache = () => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html'));
    const timer = setTimeout(() => {
      useCache().then((hit) => { if (hit && !settled) { settled = true; resolve(hit); } });
    }, timeoutMs);
    fetch(request).then((res) => {
      clearTimeout(timer);
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); }
      if (!settled) { settled = true; resolve(res); }
    }).catch(() => {
      clearTimeout(timer);
      useCache().then((hit) => { if (!settled) { settled = true; resolve(hit || Response.error()); } });
    });
  });
}

function staleWhileRevalidate(request) {
  return caches.open(CACHE).then((cache) => cache.match(request).then((hit) => {
    const fetching = fetch(request).then((res) => { if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone()); return res; }).catch(() => null);
    return hit || fetching.then((res) => res || Response.error());
  }));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (SKIP_HOSTS.indexOf(url.hostname) >= 0) return;
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') return;
  if (req.mode === 'navigate') { event.respondWith(networkFirst(req, 4000)); return; }
  if (url.origin === self.location.origin && /\.(html|json|js)$/.test(url.pathname)) { event.respondWith(networkFirst(req, 4000)); return; }
  event.respondWith(staleWhileRevalidate(req));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => (list.length ? list[0].focus() : self.clients.openWindow('./'))));
});
