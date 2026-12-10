// Offline cache so saved trips open without network.
// Network-first and always revalidated (cache: "no-cache"), so a new release reaches phones
// immediately instead of waiting out GitHub Pages' 10-minute browser cache.
const VERSION = "v10";
const CACHE = "wander-" + VERSION;
const ASSETS = ["./", "index.html", "styles.css", "icon.svg", "manifest.webmanifest",
  "js/app.js", "js/store.js", "js/tz.js", "js/ai.js", "js/maps.js", "js/stickers.js", "js/fx.js", "js/i18n.js", "js/currency.js"];

self.addEventListener("install", e => {
  self.skipWaiting(); // take over from an older version right away
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: "reload" })))));
});
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // never cache API calls
  e.respondWith(fetch(url.href, { cache: "no-cache", credentials: "same-origin" }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
