const SHELL = 'autoroute-shell-v1';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.add('/')).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  // Only page loads of this app: the network first, the saved page if there is none.
  if (request.mode !== 'navigate' || new URL(request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(request).catch(() => caches.match('/')));
});
