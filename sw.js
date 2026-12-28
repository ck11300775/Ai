/* Private AI offline app-shell cache. Model weights are cached separately by WebLLM. */
const SHELL_CACHE = 'private-ai-shell-v3';
const RUNTIME_CACHE = 'private-ai-runtime-v3';
const SHELL = ['./', './index.html'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('private-ai-') && ![SHELL_CACHE, RUNTIME_CACHE].includes(k)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Same-origin app shell: cache-first so the interface can open without a connection.
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(req, {ignoreSearch: true});
      if (cached) return cached;
      try {
        const response = await fetch(req);
        if (response && response.ok) cache.put(req, response.clone());
        return response;
      } catch (e) {
        return (await cache.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  // Runtime ESM/WASM assets: cache successful CORS responses after the first online load.
  // WebLLM's large model artifacts use its own IndexedDB cache backend.
  if (['cdn.jsdelivr.net', 'raw.githubusercontent.com', 'huggingface.co'].includes(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(RUNTIME_CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const response = await fetch(req);
        if (response && response.ok && response.type !== 'opaque') {
          try { await cache.put(req, response.clone()); } catch (_) {}
        }
        return response;
      } catch (e) {
        return (await cache.match(req)) || Response.error();
      }
    })());
  }
});
