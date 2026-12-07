// SignSetu service worker: precache the whole app (incl. MediaPipe WASM + models)
// so it works offline after the first visit. The file list is written at build
// time by scripts/precache.mjs into /precache.json.
const PREFIX = "signsetu-";
const RUNTIME = PREFIX + "runtime";

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const res = await fetch("/precache.json", { cache: "no-store" });
    const { version, files } = await res.json();
    const cache = await caches.open(PREFIX + version);
    await cache.addAll(files);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const res = await fetch("/precache.json", { cache: "no-store" }).catch(() => null);
    const keep = res && res.ok ? PREFIX + (await res.json()).version : null;
    if (keep) {
      for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== keep && k !== RUNTIME) await caches.delete(k);
    }
    await self.clients.claim();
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
  if (url.pathname === "/precache.json" || url.pathname === "/sw.js") return;
  event.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && res.type === "basic") (await caches.open(RUNTIME)).put(req, res.clone());
    return res;
  })());
});
