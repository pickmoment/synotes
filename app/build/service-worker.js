const scope = self.registration.scope;
const cachePrefix = `synotes-shell:${encodeURIComponent(scope)}:`;
const cacheName = `${cachePrefix}${version}`;
const index = new URL('index.html', scope).href;
const assets = new Set(
  files.map((file) => {
    const path = file.split('/').map(encodeURIComponent).join('/');
    return new URL(path, scope).href;
  }),
);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll([...assets].map((url) => new Request(url, { cache: 'reload' })));
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = request.mode === 'navigate' && request.url === scope ? index : request.url;
  if (!assets.has(url)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(url)) ?? fetch(request);
    })(),
  );
});
