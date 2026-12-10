// Local storage layer. Kept behind this small API so it can later be swapped
// for Firebase (multi-device / commercial version) without touching the UI.

const TRIPS = "wander.trips";
const SETTINGS = "wander.settings";

const DEFAULT_SETTINGS = {
  claudeKey: "",
  model: "claude-opus-5-5",
  mapsKey: "",
  travelMode: "DRIVING",
};

export function getSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS) || "{}") }; }
  catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) {
  localStorage.setItem(SETTINGS, JSON.stringify({ ...getSettings(), ...s }));
}

export function listTrips() {
  try { return JSON.parse(localStorage.getItem(TRIPS) || "[]"); }
  catch { return []; }
}
function writeTrips(trips) { localStorage.setItem(TRIPS, JSON.stringify(trips)); }

export function getTrip(id) { return listTrips().find(t => t.id === id) || null; }

export function saveTrip(trip) {
  const trips = listTrips();
  trip.updatedAt = Date.now();
  const i = trips.findIndex(t => t.id === trip.id);
  if (i >= 0) trips[i] = trip; else trips.unshift(trip);
  writeTrips(trips);
  return trip;
}
export function deleteTrip(id) { writeTrips(listTrips().filter(t => t.id !== id)); }

/* ---- Ticket stubs ----
   TicketStub: { id, tripId, itineraryItemId, title, city, date, serialNumber, note,
     imageUrl ("idb:<id>" or ""), crop {x, y, z}, colorTheme, isCover, createdAt,
     tripTitle (kept so the stub still reads well if its trip is deleted), lat, lng } */
const STUBS = "wander.stubs";
export function listStubs() {
  try { return JSON.parse(localStorage.getItem(STUBS) || "[]"); }
  catch { return []; }
}
function writeStubs(list) { localStorage.setItem(STUBS, JSON.stringify(list)); }
export function saveStub(stub) {
  const list = listStubs();
  const i = list.findIndex(s => s.id === stub.id);
  if (i >= 0) list[i] = stub; else list.unshift(stub);
  writeStubs(list);
  return stub;
}
export function deleteStub(id) { writeStubs(listStubs().filter(s => s.id !== id)); }
export const stubForItem = itemId => listStubs().find(s => s.itineraryItemId === itemId) || null;
/** Mark one stub as its trip's cover (and clear the others of that trip). */
export function setCoverStub(stub) {
  writeStubs(listStubs().map(s => s.tripId === stub.tripId ? { ...s, isCover: s.id === stub.id } : s));
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** The active version (timetable) of a trip. */
export function activeVersion(trip) {
  return trip.versions.find(v => v.id === trip.activeVersionId) || trip.versions[0];
}
