// Keeps browser Python available when the connection drops. Caches public runtime files only.
const files = [
  "/practice.js",
  "/python/pyodide.mjs",
  "/python/pyodide.asm.mjs",
  "/python/pyodide.asm.wasm",
  "/python/python_stdlib.zip",
  "/python/pyodide-lock.json",
];
const cache = () => caches.open("practice");

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(cache().then((c) => c.addAll(files)));
});
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  if (!files.includes(new URL(event.request.url).pathname)) return;
  event.respondWith(
    fetch(event.request)
      .then(async (response) => {
        if (response.ok)
          await (await cache()).put(event.request, response.clone());
        return response;
      })
      .catch(async (error) => {
        const stored = await (await cache()).match(event.request);
        if (stored) return stored;
        throw error;
      }),
  );
});
