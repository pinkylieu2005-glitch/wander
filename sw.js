// Offline cache so saved trips open without network.
// Network-first. Every request carries a one-off query so it skips both the browser cache and
// GitHub Pages' CDN copy (each kept up to 10 minutes); a new release then reaches phones on the
// next open. Without network, the last copy saved here is used.
const VERSION = "v15";
const CACHE = "wander-" + VERSION;
const ASSETS = ["./", "index.html", "styles.css", "icon.svg", "manifest.webmanifest",
  "js/app.js", "js/store.js", "js/tz.js", "js/ai.js", "js/maps.js", "js/stickers.js", "js/fx.js", "js/i18n.js", "js/currency.js", "js/images.js", "js/stubs.js"];

const fresh = href => { const u = new URL(href); u.searchParams.set("_fresh", Date.now()); return u.href; };

self.addEventListener("install", e => {
  self.skipWaiting(); // take over from an older version right away
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(ASSETS.map(a => {
    const req = new Request(new URL(a, location.href).href);
    return fetch(fresh(req.url), { cache: "no-store" }).then(r => r.ok && c.put(req, r));
  }))));
});
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // never cache API calls
  e.respondWith(fetch(fresh(url.href), { cache: "no-store", credentials: "same-origin" }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
