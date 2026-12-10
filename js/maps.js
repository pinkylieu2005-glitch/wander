import { lang } from "./i18n.js";
const MSG = { noKey: { "zh-Hant": "未設定 Google Maps key", "zh-Hans": "尚未设置 Google Maps key", en: "No Google Maps key set" }, load: { "zh-Hant": "載入 Google Maps 失敗", "zh-Hans": "加载 Google Maps 失败", en: "Couldn't load Google Maps" } };
// Google Maps JS API: real place data, drive times, popular places nearby.
import { getSettings } from "./store.js";

let loading = null;
export function hasMaps() { return !!getSettings().mapsKey; }

function load() {
  if (window.google?.maps?.importLibrary) return Promise.resolve();
  if (loading) return loading;
  const key = getSettings().mapsKey;
  if (!key) return Promise.reject(new Error(MSG.noKey[lang]));
  loading = new Promise((resolve, reject) => {
    window.__wanderMapsReady = resolve;
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&language=zh-HK&callback=__wanderMapsReady`;
    s.async = true;
    s.onerror = () => { loading = null; reject(new Error(MSG.load[lang])); };
    document.head.appendChild(s);
  });
  return loading;
}

const FIELDS = ["displayName", "location", "formattedAddress", "rating", "userRatingCount", "googleMapsURI"];
const plain = p => ({
  name: p.displayName, address: p.formattedAddress, rating: p.rating ?? null, ratings: p.userRatingCount ?? null,
  lat: p.location?.lat(), lng: p.location?.lng(), mapsUrl: p.googleMapsURI || "",
});

/** Find a single place by text. */
export async function findPlace(query) {
  await load();
  const { Place } = await google.maps.importLibrary("places");
  const { places } = await Place.searchByText({ textQuery: query, fields: FIELDS, maxResultCount: 1 });
  return places?.[0] ? plain(places[0]) : null;
}

/** Popular places near a point. kind: "sight" | "food". */
export async function nearbyPopular(lat, lng, kind = "sight", radius = 3000) {
  await load();
  const { Place, SearchNearbyRankPreference } = await google.maps.importLibrary("places");
  const { places } = await Place.searchNearby({
    fields: FIELDS,
    locationRestriction: { center: { lat, lng }, radius },
    includedPrimaryTypes: kind === "food" ? ["restaurant"] : ["tourist_attraction", "museum", "park"],
    maxResultCount: 12,
    rankPreference: SearchNearbyRankPreference.POPULARITY,
  });
  return (places || []).map(plain);
}

/** Travel time between two points. Returns { minutes, km } or null. */
export async function travelTime(a, b, mode = "DRIVING") {
  await load();
  const { Route } = await google.maps.importLibrary("routes");
  const { routes } = await Route.computeRoutes({
    origin: { lat: a.lat, lng: a.lng },
    destination: { lat: b.lat, lng: b.lng },
    travelMode: mode,
    fields: ["durationMillis", "distanceMeters"],
  });
  const r = routes?.[0];
  if (!r) return null;
  const ms = r.durationMillis ?? (r.duration?.seconds ? r.duration.seconds * 1000 : null);
  return { minutes: ms != null ? Math.round(ms / 60000) : null, km: r.distanceMeters != null ? +(r.distanceMeters / 1000).toFixed(1) : null };
}

/**
 * Enrich a day's items with real coordinates + travel times.
 * `start` is the stay (or null). Mutates items. Reports progress via cb.
 */
export async function enrichDay(items, { destination, start, mode, onProgress } = {}) {
  let prev = start?.lat ? start : null;
  for (const it of items) {
    if (it.type === "flight") { prev = null; continue; }
    if (it.lat == null && it.title) {
      try {
        const p = await findPlace(`${it.titleLocal || it.title} ${destination}`);
        if (p) Object.assign(it, { lat: p.lat, lng: p.lng, address: it.address || p.address, rating: p.rating, ratings: p.ratings, mapsUrl: p.mapsUrl });
      } catch { /* keep AI data */ }
    }
    if (prev && it.lat != null) {
      try {
        const t = await travelTime(prev, it, mode);
        if (t?.minutes != null) it.travel = { mode, minutes: t.minutes, km: t.km, source: "maps" };
      } catch { /* keep AI estimate */ }
    }
    if (it.lat != null) prev = it;
    onProgress?.();
  }
}
