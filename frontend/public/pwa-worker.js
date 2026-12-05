/* Only the public offline screen is stored. Navigations and APIs stay live. */
const CACHE = 'mlkino-panel-offline-v1';
const FALLBACK = '/panel/pwa/offline.html';

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([FALLBACK, '/panel/pwa/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    if (event.request.method === 'GET' && url.origin === self.location.origin && url.pathname === '/panel/pwa/icon-192.png') {
        event.respondWith(caches.match(url.pathname).then(hit => hit || fetch(event.request)));
        return;
    }
    if (event.request.method !== 'GET' || event.request.mode !== 'navigate' || url.origin !== self.location.origin ||
        !url.pathname.startsWith("/panel/")) return;
    event.respondWith(fetch(event.request).catch(async () => (await caches.match(FALLBACK)) || Response.error()));
});
