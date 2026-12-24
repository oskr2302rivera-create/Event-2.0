/* Service worker: la app funciona sin conexión. Usa la red primero y el caché si no hay señal. */
const CACHE = "madeira-eventos-v7";
const SHELL = [
  "index.html", "sync.js", "etapas.html", "plan.html", "montaje.html", "catering.html", "mesas.html", "fotos.html",
  "styles.css", "ui.js", "nav.js", "app.js", "etapas.js", "plan.js", "montaje.js", "catering.js", "mesas.js", "fotos.js",
  "manifest.webmanifest", "assets/icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(event.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(event.request).then((hit) => hit || caches.match("index.html")))
  );
});
