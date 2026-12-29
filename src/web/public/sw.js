const cacheName = "clawd-room";
const pageFiles = [
  "/",
  "/main.js",
  "/style.css",
  "/fonts/fonts.css",
  "/fonts/pixelify-sans-500-700-latin.woff2",
  "/fonts/atkinson-hyperlegible-400-latin.woff2",
  "/fonts/atkinson-hyperlegible-700-latin.woff2",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(pageFiles)));
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Uses the saved page files when the server cannot be reached.
// Tailscale answers with a 5xx error itself when the server behind it is off.
async function fromNetworkFirst(request) {
  const cache = await caches.open(cacheName);
  const findSaved = () => cache.match(request, { ignoreSearch: true });
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response.status < 500 ? response : ((await findSaved()) ?? response);
  } catch (error) {
    const saved = await findSaved();
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { method, url } = event.request;
  const { origin, pathname } = new URL(url);
  if (method !== "GET" || origin !== self.location.origin || pathname === "/events") return;
  event.respondWith(fromNetworkFirst(event.request));
});
