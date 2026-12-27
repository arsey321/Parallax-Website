// Parallax kiosk service worker — caches the app so it runs fully
// offline after the first online visit. Bump CACHE on each release.
const CACHE = 'parallax-kiosk-v4';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.add('./'))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  // The kiosk is one page. Always open it from './': some hosts redirect
  // /kiosk/index.html, and browsers refuse a saved redirect when offline.
  const wanted = event.request.mode === 'navigate' ? './' : event.request;
  event.respondWith(
    caches.match(wanted, { ignoreSearch: true }).then((hit) =>
      hit ||
      fetch(event.request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(event.request, copy));
        }
        return res;
      })
    )
  );
});
