const prefix = 'eiunes-hand-v';
const version = prefix + '2.1';
const shell = [
  './', './index.html', './parts.js', './studio.js', './local-style.js', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(shell)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== version)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(version);
      return cache.match('./index.html');
    }));
  } else {
    event.respondWith(caches.open(version).then(async cache =>
      (await cache.match(request)) || fetch(request)));
  }
});
