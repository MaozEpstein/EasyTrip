// What this worker does:
//  - the app itself (pages, scripts, fonts) is kept as it is used, so it opens with no signal;
//  - the map, the photos and the map drawing of a downloaded trip are answered from the offline cache
//    ("easytrip-offline-v1"), which the page fills when the person taps "download trip" (src/lib/offline.ts).
const SHELL = 'autoroute-shell-v2';
const OFFLINE = 'easytrip-offline-v1';
const SHELL_MAX = 160;
const MAP_HOST = 'tiles.openfreemap.org';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.add('/')).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL && k !== OFFLINE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function keep(cacheName, request, response) {
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  if (cacheName === SHELL) {
    // Old builds leave their files behind: the oldest go first.
    const keys = await cache.keys();
    for (const k of keys.slice(0, Math.max(0, keys.length - SHELL_MAX))) await cache.delete(k);
  }
}

/** The saved answer when there is one, else the network (and, if asked, keep what it said). */
async function cacheFirst(request, store) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (store && res.ok) void keep(store, request, res.clone());
  return res;
}

/** The network while it answers; the saved copy when it does not. A saved copy is refreshed, a new one is not started. */
async function networkFirst(request, store, always) {
  try {
    const res = await fetch(request);
    if (res.ok && (always || (await caches.match(request)))) void keep(store, request, res.clone());
    return res;
  } catch (err) {
    const hit = await caches.match(request);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    // The page of the app: the network first, and the last one seen when there is none.
    e.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && url.pathname === '/') void keep(SHELL, '/', res.clone());
          return res;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/')) return;
    // Built files carry a hash in their name, so a saved one is never stale.
    if (/^\/(assets|vendor)\//.test(url.pathname) || /\.(png|svg|jpg|webmanifest)$/.test(url.pathname)) e.respondWith(cacheFirst(request, SHELL));
    return;
  }

  if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(cacheFirst(request, SHELL));
    return;
  }

  if (url.hostname === MAP_HOST) {
    // The drawing rules and the list of tiles can change: the network first. Tiles, signs and letters do not.
    const live = url.pathname.startsWith('/styles/') || url.pathname === '/planet';
    e.respondWith(live ? networkFirst(request, OFFLINE, false) : cacheFirst(request, null));
    return;
  }

  // Photos of places: the saved one when the trip was downloaded.
  if (request.destination === 'image') e.respondWith(cacheFirst(request, null).catch(() => fetch(request)));
});
