// Minimal offline cache so saved trips open without network.
const CACHE = "wander-v5";
const ASSETS = ["./", "index.html", "styles.css", "icon.svg", "manifest.webmanifest",
  "js/app.js", "js/store.js", "js/tz.js", "js/ai.js", "js/maps.js", "js/stickers.js", "js/fx.js", "js/i18n.js"];

self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // never cache API calls
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request)));
});
