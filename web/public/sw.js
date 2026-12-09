// SignSetu service worker: precache the whole app (incl. MediaPipe WASM + models)
// so it works offline after the first visit. scripts/precache.mjs writes the build's
// version and file list INTO this file at build time, so every new build changes
// these bytes, the browser installs the new worker, and old caches are deleted.
const PRECACHE = /*__PRECACHE__*/ { version: "dev", files: [] };
const PREFIX = "signsetu-";
const CACHE = PREFIX + PRECACHE.version;
const RUNTIME = PREFIX + "runtime-" + PRECACHE.version;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // cache: "reload" bypasses the HTTP cache so we never store a stale copy
    await cache.addAll(PRECACHE.files.map((f) => new Request(f, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE && k !== RUNTIME) await caches.delete(k);
    await self.clients.claim();
    const clients = await self.clients.matchAll();
    clients.forEach((c) => c.postMessage({ type: "offline-ready", version: PRECACHE.version }));
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    // network first for pages, so updates arrive; cached shell when offline
    event.respondWith(fetch(req).catch(async () => (await caches.match(req)) || (await caches.match("/index.html")) || Response.error()));
    return;
  }
  if (url.pathname === "/sw.js") return;
  event.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && res.type === "basic") (await caches.open(RUNTIME)).put(req, res.clone());
    return res;
  })());
});
