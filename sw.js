/* Bump the cache version whenever a release changes any game asset. */
const CACHE = "typing-arena-v1.0.0";
const PREFIX = "typing-arena-";
const ASSETS = [
  "./", "./index.html", "./style.css", "./arena.css", "./script.js",
  "./passages.js", "./game-engine.js", "./arena-data.js", "./arena.js",
  "./favicon.ico", "./favicon.svg", "./apple-touch-icon.png"
];
self.addEventListener("install", (event) => {
  // A failed download leaves the currently active worker in place.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("fetch", (event) => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (!url.href.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try { return await fetch(request); }
    catch {
      if (request.mode === "navigate") return (await cache.match("./index.html")) || Response.error();
      return Response.error();
    }
  })());
});
