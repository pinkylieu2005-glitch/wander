// Photo storage for ticket stubs. Photos are too large for localStorage (about 5 MB in total),
// so they live in IndexedDB as downscaled JPEG blobs. Records refer to them as "idb:<id>".

const DB = "wander-images", STORE = "images";
let _db = null;
function db() {
  return _db ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => { _db = null; rej(r.error); };
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode), s = t.objectStore(STORE);
    const req = fn(s);
    t.oncomplete = () => res(req?.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
}

const urls = new Map();
export const idOf = ref => (typeof ref === "string" && ref.startsWith("idb:") ? ref.slice(4) : "");

/** Downscale a picked photo (longest side 1400px) and store it. Returns "idb:<id>". */
export async function addPhoto(file) {
  const bmp = await createImageBitmap(file).catch(() => loadViaImg(file));
  const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.84));
  const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  await tx("readwrite", s => s.put(blob, id));
  return "idb:" + id;
}
function loadViaImg(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img); img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

/** Object URL for a stored photo ("" if missing). */
export async function urlFor(ref) {
  const id = idOf(ref);
  if (!id) return ref || "";
  if (urls.has(id)) return urls.get(id);
  const blob = await tx("readonly", s => s.get(id)).catch(() => null);
  const u = blob ? URL.createObjectURL(blob) : "";
  if (u) urls.set(id, u);
  return u;
}

export async function removePhoto(ref) {
  const id = idOf(ref);
  if (!id) return;
  await tx("readwrite", s => s.delete(id)).catch(() => {});
  if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
}

/** Fill <img data-img="idb:…"> elements under root once their photo is loaded. */
export function hydrate(root = document) {
  root.querySelectorAll("img[data-img]:not([src])").forEach(async img => {
    const u = await urlFor(img.dataset.img);
    if (u) img.src = u; else img.remove();
  });
}

/* ---- Backup: photos travel inside the exported JSON as data URLs ---- */
const toDataURL = blob => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
export async function exportPhotos(refs) {
  const out = {};
  for (const ref of new Set(refs)) {
    const id = idOf(ref); if (!id) continue;
    const blob = await tx("readonly", s => s.get(id)).catch(() => null);
    if (blob) out[id] = await toDataURL(blob);
  }
  return out;
}
export async function importPhotos(map = {}) {
  for (const [id, dataUrl] of Object.entries(map)) {
    const blob = await (await fetch(dataUrl)).blob();
    await tx("readwrite", s => s.put(blob, id));
  }
}
