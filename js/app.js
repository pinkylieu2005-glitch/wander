import * as store from "./store.js";
import * as tz from "./tz.js";
import * as ai from "./ai.js";
import * as maps from "./maps.js";
import { stickers, tripSticker, typeIcon } from "./stickers.js";
import { moveTabPill, attachGlow } from "./fx.js";
import { t, lang, setLang, LANGS, intlLocale } from "./i18n.js";
import { COMMON, currencyName, dayCurrency, tripCurrencies } from "./currency.js";
import * as images from "./images.js";
import { STUB_COLORS, stubHTML, newSerial, stubsImage } from "./stubs.js";

/* ================= helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const view = $("#view");
const sheet = $("#sheet");

function toast(msg, ms = 2600) {
  const el = $("#toast"); el.textContent = msg; el.classList.add("show");
  clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove("show"), ms);
}
const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M6 14l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M6 10l6 6 6-6"/></svg>',
  del: '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 16V5M7 10l5-5 5 5M5 19h14"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/></svg>',
  plane: '<svg viewBox="0 0 24 24"><path d="M3 13l18-7-5 15-4-6z"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/></svg>',
};
const modeIcon = m => ({ DRIVING: "🚗", TRANSIT: "🚇", WALKING: "🚶" }[m] || (/行|步|walk/i.test(m || "") ? "🚶" : /鐵|铁|地鐵|巴士|bus|train|transit|公共/i.test(m || "") ? "🚇" : "🚗"));
const num = n => Number(n || 0).toLocaleString(intlLocale(), { maximumFractionDigits: 2 });
const money = (p, c) => p > 0 ? `${c || ""} ${num(p)}`.trim() : t("free");
const typeLabel = k => t("type_" + k);
const dayOpt = (d, i) => { const l = tz.dayLabel(d); return `Day ${i + 1} · ${l.md} ${l.wd}`; };

/** Display name of a timetable version, e.g. "標準版 2" — follows the UI language. */
/* ---- Trip text translation ----
   AI-written trip text stays in the language it was written in. Translations are kept per app
   language in trip.tr[lang] (source text → translated text), so switching language back is instant
   and the original is never overwritten. */
const HAS_CJK = /[\u3400-\u9fff]/;
const txFor = trip => s => (s && trip?.tr?.[lang]?.[s]) || s;
let tx = s => s;              // translator for the trip currently on screen
function tripTexts(trip) {
  const out = new Set([trip.destination]);
  for (const v of trip.versions || []) {
    for (const x of v.tips || []) out.add(x);
    for (const d of v.days || []) {
      out.add(d.theme);
      for (const it of d.items || []) { out.add(it.title); out.add(it.description); out.add(it.ticket?.note); }
    }
  }
  for (const e of trip.expenses || []) out.add(e.note);
  for (const st of trip.stays || []) out.add(st.name);
  return [...out].filter(x => x && String(x).trim());
}
/** Texts not yet shown in the current app language. */
function untranslated(trip) {
  const done = trip.tr?.[lang] || {};
  const from = trip.contentLang || "zh-Hant";
  return tripTexts(trip).filter(s => !done[s] && (lang === "en" ? HAS_CJK.test(s) : from !== lang));
}
async function translateTrip(trip, btn) {
  const todo = untranslated(trip);
  if (!todo.length) return;
  btn.disabled = true; btn.textContent = t("translating");
  try {
    const map = await ai.translateStrings(todo);
    trip.tr = trip.tr || {};
    trip.tr[lang] = { ...(trip.tr[lang] || {}), ...map };
    for (const s of todo) if (!trip.tr[lang][s]) trip.tr[lang][s] = s; // nothing to change → remember that
    store.saveTrip(trip); toast(t("t_translated"));
    renderTrip(); attachGlow(view);
  } catch (err) { toast(err.message, 4500); btn.disabled = false; btn.textContent = t("translate_btn"); }
}
/** Keep the original text if the user saved the translation unchanged. */
const keepSrc = (orig, shown, value) => (value === shown ? orig : value);

function versionName(trip, v) {
  const same = trip.versions.filter(x => x.pace === v.pace);
  const n = same.indexOf(v) + 1;
  return v.pace ? t("ver_" + v.pace) + (n > 1 ? ` ${n}` : "") : v.name;
}

/* ================= routing ================= */
const state = { route: "home", tripId: null, day: 0, newForm: null };

function go(hash) { if (location.hash !== "#" + hash) location.hash = hash; else render(); }
window.addEventListener("hashchange", render);

function applyChrome() {
  document.title = t("appName");
  $$(".tab").forEach(tab => {
    const label = t("tab_" + tab.dataset.route);
    tab.querySelector("span").textContent = label;
    tab.setAttribute("aria-label", label);
  });
  $("#tabbar").setAttribute("aria-label", t("appName"));
}

function render() {
  const [route, id] = (location.hash.slice(1) || "home").split("/");
  state.route = route;
  if (route === "trip" || route === "money") {
    const tid = id || state.tripId || store.listTrips()[0]?.id;
    if (tid !== state.tripId) state.day = 0;
    state.tripId = tid;
  }
  closeSheet();
  applyChrome();
  view.classList.remove("enter"); void view.offsetWidth; view.classList.add("enter");
  if (route === "album" && id) state.albumMode = id;
  ({ home: renderHome, new: renderNew, trip: renderTrip, money: renderMoney, settings: renderSettings, me: renderMe, album: renderAlbum }[route] || renderHome)();
  // Me, the stub album and Settings all live under the Me tab.
  const tabRoute = ["me", "album", "settings"].includes(route) ? "me" : route;
  $$(".tab").forEach(tab => tab.classList.toggle("active", tab.dataset.route === tabRoute));
  // Labels can change width when the language changes, so wait a frame before placing the pill.
  requestAnimationFrame(() => moveTabPill($("#tabPill"), $(`.tab[data-route="${tabRoute}"]`) || $(".tab")));
  attachGlow(view);
  window.scrollTo({ top: 0 });
  if (route === "trip") focusPlan();
}

$$(".tab").forEach(tab => tab.addEventListener("click", () => {
  const r = tab.dataset.route;
  go((r === "trip" || r === "money") && state.tripId ? `${r}/${state.tripId}` : r);
}));
new MutationObserver(() => images.hydrate(document)).observe(document.body, { childList: true, subtree: true });
window.addEventListener("resize", () => moveTabPill($("#tabPill"), $(".tab.active"), { instant: true }));

/* ================= Home ================= */
function renderHome() {
  const trips = store.listTrips();
  const s = store.getSettings();
  view.innerHTML = `
    <div class="lang-bar" role="group" aria-label="${esc(t("lang_label"))}">
      <span class="lang-ic" aria-hidden="true">${ICON.globe}</span>
      ${LANGS.map(l => `<button class="chip sm" data-lang="${l.id}" aria-pressed="${l.id === lang}" lang="${l.id}">${l.label}</button>`).join("")}
    </div>
    <header class="hero">
      <div>
        <p class="muted small">${esc(t("appName"))}</p>
        <h1>${esc(t("home_h1a"))}<br><span>${esc(t("home_h1b"))}</span></h1>
      </div>
      ${stickers.plane}
    </header>
    ${!s.claudeKey ? `<div class="notice" style="margin-bottom:14px">${t("home_needKey")}</div>` : ""}
    <button class="card glow trip-card" style="width:100%;text-align:left;border:1px solid var(--glass-line)" data-go="new">
      <div class="trip-art">${stickers.map}</div>
      <div class="grow">
        <h3>${esc(t("home_newTitle"))}</h3>
        <p class="muted small">${esc(t("home_newDesc"))}</p>
      </div>
    </button>
    <div class="section-title"><h2>${esc(t("home_myTrips"))}</h2><span class="tiny">${esc(t("count_trips", { n: trips.length }))}</span></div>
    ${trips.length ? trips.map(trip => {
      const end = tz.addDays(trip.startDate, trip.days - 1);
      return `<div class="card glow trip-card" data-trip="${esc(trip.id)}" role="button" tabindex="0">
        <div class="trip-art">${(() => { const c = store.listStubs().find(x => x.tripId === trip.id && x.isCover && x.imageUrl); return c ? `<img class="trip-cover" alt="" data-img="${esc(c.imageUrl)}">` : tripSticker(trip.id); })()}</div>
        <div class="grow">
          <h3>${esc(txFor(trip)(trip.destination))}</h3>
          <p class="muted small">${esc(trip.startDate)} → ${esc(end)} · ${esc(t("days_n", { n: trip.days }))}</p>
          <div class="row wrap" style="margin-top:6px">
            <span class="badge">${esc(tz.tzLabel(trip.timezone))}</span>
            ${trip.versions.length > 1 ? `<span class="badge sage">${esc(t("versions_n", { n: trip.versions.length }))}</span>` : ""}
          </div>
        </div>
      </div>`;
    }).join("") : `<div class="card empty">${stickers.suitcase}<h3>${esc(t("home_empty"))}</h3><p class="muted small">${esc(t("home_emptyDesc"))}</p></div>`}
  `;
  $$("[data-lang]", view).forEach(b => b.onclick = () => { setLang(b.dataset.lang); render(); });
  $$("[data-go]", view).forEach(b => b.onclick = () => go(b.dataset.go));
  $$("[data-trip]", view).forEach(c => {
    const open = () => go(`trip/${c.dataset.trip}`);
    c.onclick = open; c.onkeydown = e => { if (e.key === "Enter") open(); };
  });
}

/* ================= New trip ================= */
const INTERESTS = ["food", "culture", "nature", "photo", "shopping", "art", "family", "onsen", "night"];

function blankForm() {
  return {
    destination: "", country: "", timezone: "", startDate: tz.addDays(new Date().toISOString().slice(0, 10), 30), days: 4,
    travelers: 2, pace: "standard", travelMode: store.getSettings().travelMode, interests: ["food", "photo"],
    wishlist: "", notes: "", flights: [], stays: [], files: [],
  };
}

function renderNew() {
  const f = state.newForm || (state.newForm = blankForm());
  view.innerHTML = `
    <header class="hero">
      <div><p class="muted small">${esc(t("new_kicker"))}</p><h1>${esc(t("new_h1a"))}<span>${esc(t("new_h1b"))}</span>${esc(t("new_h1c"))}</h1></div>
      ${stickers.ticket}
    </header>

    <div class="card stack">
      <h3>${esc(t("new_haveDocs"))}</h3>
      <p class="muted small">${esc(t("new_docsDesc"))}</p>
      <div class="drop" id="drop">
        <input type="file" id="fileIn" multiple accept="${ai.ACCEPT}" hidden>
        <button class="btn sm" id="pick">${ICON.upload} ${esc(t("pick_files"))}</button>
        <p class="tiny" style="margin-top:8px">${esc(t("or_drag"))}</p>
        <div class="files" id="fileList"></div>
      </div>
      <button class="btn block" id="readFiles" ${f.files.length ? "" : "hidden"}>${ICON.spark} ${esc(t("read_fill"))}</button>
      <div id="extracted"></div>
    </div>

    <div class="card stack" style="margin-top:14px">
      <label class="field"><span>${esc(t("f_dest"))}</span><input class="input" id="dest" placeholder="${esc(t("f_dest_ph"))}" value="${esc(f.destination)}"></label>
      <div class="grid2">
        <label class="field"><span>${esc(t("f_start"))}</span><input class="input" type="date" id="start" value="${esc(f.startDate)}"></label>
        <label class="field"><span>${esc(t("f_days"))}</span><input class="input" type="number" id="days" min="1" max="21" value="${f.days}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span>${esc(t("f_people"))}</span><input class="input" type="number" id="trav" min="1" max="20" value="${f.travelers}"></label>
        <label class="field"><span>${esc(t("f_mode"))}</span>
          <select class="input" id="mode">${["DRIVING", "TRANSIT", "WALKING"].map(m => `<option value="${m}" ${f.travelMode === m ? "selected" : ""}>${esc(t("mode_" + m))}</option>`).join("")}</select></label>
      </div>
      <div><p class="small muted" style="margin:0 0 6px 4px">${esc(t("f_pace"))}</p>
        <div class="chips" id="pace">
          ${["relaxed", "standard", "packed"].map(v => `<button class="chip" data-v="${v}" aria-pressed="${f.pace === v}">${esc(t("pace_" + v))}</button>`).join("")}
        </div></div>
      <div><p class="small muted" style="margin:0 0 6px 4px">${esc(t("f_interests"))}</p>
        <div class="chips" id="ints">${INTERESTS.map(k => `<button class="chip" data-int="${k}" aria-pressed="${f.interests.includes(k)}">${esc(t("int_" + k))}</button>`).join("")}</div></div>
      <label class="field"><span>${esc(t("f_wish"))}</span><textarea class="input" id="wish" placeholder="${esc(t("f_wish_ph"))}">${esc(f.wishlist)}</textarea></label>
      <label class="field"><span>${esc(t("f_notes"))}</span><textarea class="input" id="notes" placeholder="${esc(t("f_notes_ph"))}">${esc(f.notes)}</textarea></label>
      <button class="btn primary block" id="gen">${ICON.spark} ${esc(t("gen_btn"))}</button>
    </div>
  `;

  const sync = () => {
    f.destination = $("#dest").value.trim(); f.startDate = $("#start").value;
    f.days = Math.min(21, Math.max(1, +$("#days").value || 1)); f.travelers = +$("#trav").value || 1;
    f.travelMode = $("#mode").value; f.wishlist = $("#wish").value; f.notes = $("#notes").value;
  };
  ["#dest", "#start", "#days", "#trav", "#mode", "#wish", "#notes"].forEach(s => $(s).addEventListener("change", sync));

  $$("#pace .chip").forEach(c => c.onclick = () => { f.pace = c.dataset.v; $$("#pace .chip").forEach(x => x.setAttribute("aria-pressed", x === c)); });
  $$("#ints .chip").forEach(c => c.onclick = () => {
    const on = c.getAttribute("aria-pressed") !== "true"; c.setAttribute("aria-pressed", on);
    const k = c.dataset.int;
    f.interests = on ? [...f.interests, k] : f.interests.filter(i => i !== k);
  });

  const drawFiles = () => {
    $("#fileList").innerHTML = f.files.map((file, i) => `<div class="file"><span>${ai.fileEmoji(file.name)}</span><span class="name">${esc(file.name)}</span><button class="icon-btn" data-rm="${i}" aria-label="${esc(t("a_remove"))}">${ICON.x}</button></div>`).join("");
    $$("[data-rm]").forEach(b => b.onclick = () => { f.files.splice(+b.dataset.rm, 1); drawFiles(); });
    $("#readFiles").hidden = !f.files.length;
  };
  const addFiles = list => { f.files.push(...list); drawFiles(); };
  $("#pick").onclick = () => $("#fileIn").click();
  $("#fileIn").onchange = e => addFiles([...e.target.files]);
  const drop = $("#drop");
  drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove("over"); addFiles([...e.dataTransfer.files]); };
  drawFiles();
  drawExtracted(f);

  $("#readFiles").onclick = async () => {
    sync();
    const btn = $("#readFiles"); btn.disabled = true; btn.textContent = t("reading_docs");
    try {
      const r = await ai.extractTripInfo(f.files, f.destination);
      if (r.destination) f.destination = r.destination;
      if (r.country) f.country = r.country;
      if (r.timezone && tz.isValidTz(r.timezone)) f.timezone = r.timezone;
      if (/^\d{4}-\d{2}-\d{2}$/.test(r.startDate)) f.startDate = r.startDate;
      if (r.days > 0) f.days = Math.min(21, r.days);
      f.flights = r.flights || []; f.stays = r.stays || [];
      if (r.wishlist?.length) f.wishlist = [f.wishlist, ...r.wishlist].filter(Boolean).join("\n");
      if (r.notes) f.notes = [f.notes, r.notes].filter(Boolean).join("\n");
      toast(t("t_readDone"));
      renderNew();
    } catch (e) { toast(e.message, 4500); btn.disabled = false; btn.innerHTML = `${ICON.spark} ${esc(t("read_fill"))}`; }
  };

  $("#gen").onclick = async () => {
    sync();
    if (!f.destination) { toast(t("t_needDest")); $("#dest").focus(); return; }
    if (!f.startDate) { toast(t("t_needStart")); return; }
    const trip = {
      id: store.uid(), createdAt: Date.now(),
      destination: f.destination, country: f.country, timezone: f.timezone || "",
      startDate: f.startDate, days: f.days, travelers: f.travelers, travelMode: f.travelMode,
      // Interests are sent to the AI as words in the current language.
      interests: f.interests.map(k => INTERESTS.includes(k) ? t("int_" + k) : k), pace: f.pace,
      wishlist: f.wishlist.split("\n").map(s => s.trim()).filter(Boolean), notes: f.notes,
      flights: f.flights, stays: f.stays.map(s => ({ ...s, id: store.uid() })), versions: [], activeVersionId: null,
    };
    await createVersion(trip, f.pace, f.files, () => { state.newForm = null; });
  };
}

function drawExtracted(f) {
  const box = $("#extracted"); if (!box) return;
  if (!f.flights.length && !f.stays.length) { box.innerHTML = ""; return; }
  box.innerHTML = `
    ${f.flights.map(fl => `<div class="file">✈️ <span class="name">${esc(fl.airline)} ${esc(fl.flightNumber)} · ${esc(fl.fromAirport)} ${esc(fl.departDate)} ${esc(fl.departTime)} → ${esc(fl.toAirport)} ${esc(fl.arriveTime)}</span></div>`).join("")}
    ${f.stays.map(s => `<div class="file">🛏️ <span class="name">${esc(s.name)} · ${esc(s.checkInDate)} → ${esc(s.checkOutDate)}</span></div>`).join("")}`;
}

/* ================= Generation ================= */
function showLoading(title) {
  const lines = t("load_lines");
  view.innerHTML = `<div class="loading">${stickers.suitcase}<h2>${esc(title)}</h2><p class="muted" id="loadLine">${esc(lines[0])}</p><p class="tiny" style="margin-top:12px">${esc(t("load_note"))}</p></div>`;
  let i = 0;
  return setInterval(() => { const el = $("#loadLine"); if (el) el.textContent = lines[++i % lines.length]; }, 2600);
}

function normalizeVersion(r, pace, trip) {
  return {
    id: store.uid(), pace, createdAt: Date.now(), name: t("ver_" + pace),
    tips: r.tips || [],
    days: Array.from({ length: trip.days }, (_, d) => {
      const date = tz.addDays(trip.startDate, d);
      const src = r.days.find(x => x.date === date) || r.days[d] || { items: [], theme: "" };
      return {
        date, theme: src.theme || "",
        items: (src.items || []).map(it => ({
          id: store.uid(), time: /^\d{1,2}:\d{2}$/.test(it.time) ? it.time.padStart(5, "0") : "09:00",
          type: it.type, title: it.title, titleLocal: it.titleLocal, area: it.area, address: it.address,
          description: it.description, durationMin: it.durationMin || 60,
          ticket: { price: it.ticketPrice || 0, currency: it.ticketCurrency || r.currency || "", note: it.ticketNote || "" },
          travel: it.travelMinutesFromPrev ? { mode: it.travelModeFromPrev, minutes: it.travelMinutesFromPrev, km: it.travelKmFromPrev, source: "ai" } : null,
        })).sort((a, b) => a.time.localeCompare(b.time)),
      };
    }),
  };
}

async function createVersion(trip, pace, files = [], onDone) {
  const timer = showLoading(t("load_title", { dest: trip.destination, n: trip.days }));
  try {
    const r = await ai.generateItinerary(trip, { pace, extraFiles: files });
    if (r.timezone && tz.isValidTz(r.timezone)) trip.timezone = r.timezone;
    if (!trip.timezone) trip.timezone = tz.deviceTz();
    trip.currency = r.currency || trip.currency;
    const v = normalizeVersion(r, pace, trip);
    if (!trip.versions?.length) trip.contentLang = lang;
    trip.versions.push(v); trip.activeVersionId = v.id;
    store.saveTrip(trip);
    onDone?.();
    clearInterval(timer);
    state.day = 0;
    go(`trip/${trip.id}`);
    if (maps.hasMaps()) enrichVersion(trip.id, v.id);
  } catch (e) {
    clearInterval(timer);
    view.innerHTML = `<div class="card empty">${stickers.map}<h3>${esc(t("gen_fail"))}</h3><p class="muted small">${esc(e.message)}</p><div class="row" style="justify-content:center;margin-top:16px"><button class="btn" id="back">${esc(t("back"))}</button></div></div>`;
    $("#back").onclick = () => history.length > 1 ? history.back() : go("home");
  }
}

/** Use Google Maps to fix coordinates + real travel times for every day. */
async function enrichVersion(tripId, versionId) {
  const trip = store.getTrip(tripId); if (!trip) return;
  const v = trip.versions.find(x => x.id === versionId); if (!v) return;
  toast(t("maps_fixing"), 4000);
  try {
    for (const [i, day] of v.days.entries()) {
      const stay = stayForDate(trip, day.date);
      if (stay && stay.lat == null && stay.name) {
        const p = await maps.findPlace(`${stay.name} ${stay.address || trip.destination}`).catch(() => null);
        if (p) Object.assign(stay, { lat: p.lat, lng: p.lng, address: stay.address || p.address });
      }
      await maps.enrichDay(day.items, { destination: trip.destination, start: stay, mode: trip.travelMode });
      store.saveTrip(trip);
      if (state.route === "trip" && state.tripId === tripId && state.day === i) renderTrip();
    }
    toast(t("maps_done"));
    if (state.route === "trip" && state.tripId === tripId) renderTrip();
  } catch (e) { toast(t("maps_fail") + e.message, 4500); }
}

function stayForDate(trip, date) {
  const stays = trip.stays || [];
  const dated = stays.filter(s => s.checkInDate && s.checkOutDate);
  // Only fall back to "the first stay" when no stay has dates at all.
  if (dated.length) return dated.find(s => date >= s.checkInDate && date < s.checkOutDate) || null;
  return stays[0] || null;
}

/* ================= Trip view ================= */
function renderTrip() {
  const trip = state.tripId && store.getTrip(state.tripId);
  if (!trip) {
    view.innerHTML = `<div class="card empty">${stickers.suitcase}<h3>${esc(t("no_trip"))}</h3><p class="muted small">${esc(t("no_trip_desc"))}</p><div class="row" style="justify-content:center;margin-top:16px"><button class="btn primary" id="n">${esc(t("home_newTitle"))}</button></div></div>`;
    $("#n").onclick = () => go("new"); return;
  }
  tx = txFor(trip);
  stubbed = new Set(store.listStubs().filter(x => x.tripId === trip.id).map(x => x.itineraryItemId));
  const pending = untranslated(trip).length;
  const v = store.activeVersion(trip);
  const zone = trip.timezone || tz.deviceTz();
  state.day = Math.min(state.day, v.days.length - 1);
  const day = v.days[state.day];
  const end = tz.addDays(trip.startDate, trip.days - 1);
  const stay = stayForDate(trip, day.date);

  view.innerHTML = `
    <div class="row spread" style="margin-bottom:10px">
      <button class="icon-btn" id="home" aria-label="${esc(t("aria_home"))}">${ICON.back}</button>
      <div class="row">
        <button class="btn sm" id="fs">${ICON.plane} ${esc(t("btn_fs"))}</button>
        <button class="btn sm" id="imp">${ICON.upload} ${esc(t("btn_upload"))}</button>
      </div>
    </div>
    <div class="trip-head">
      <div>
        <h1>${esc(tx(trip.destination))}</h1>
        <p class="muted small">${esc(trip.startDate)} → ${esc(end)} · ${esc(t("days_n", { n: trip.days }))} · ${esc(t("people_n", { n: trip.travelers || 2 }))}</p>
      </div>
      <div class="clock" aria-label="${esc(t("aria_clock"))}">
        <div class="t" id="clock">${tz.fmtTime(new Date(), zone)}</div>
        <div class="tiny">${esc(t("local"))} ${esc(tz.tzLabel(zone))}</div>
      </div>
    </div>
    ${pending ? `<div class="notice row spread" style="margin-top:12px;gap:10px"><span class="small">🌐 ${esc(t("translate_note"))}</span><button class="btn sm primary" id="trBtn">${esc(t("translate_btn"))}</button></div>` : ""}
    <div class="tz-note" style="margin-top:12px">🕒 <span>${t("tz_note", { diff: esc(tz.diffText(zone)) })}</span></div>

    <div class="section-title" style="margin-top:20px"><h3>${esc(t("versions"))}</h3><button class="btn sm ghost" id="newVer">${ICON.plus} ${esc(t("another_ver"))}</button></div>
    <div class="versions">${trip.versions.map(x => `<button class="chip" data-ver="${x.id}" aria-pressed="${x.id === v.id}">${esc(versionName(trip, x))}</button>`).join("")}</div>

    <div class="row spread" style="margin:18px 2px 6px">
      <span class="tiny">${esc(t("days_info", { n: v.days.length, d: state.day + 1 }))}</span>
      <button class="btn sm ghost" id="dayMode" aria-pressed="${!!state.dayGrid}">${esc(state.dayGrid ? t("one_row") : t("show_all_days"))}</button>
    </div>
    <div class="day-nav ${state.dayGrid ? "grid" : ""}">
      ${state.dayGrid ? "" : `<button class="icon-btn" id="dayPrev" aria-label="${esc(t("prev_day"))}" ${state.day === 0 ? "disabled" : ""}>${ICON.back}</button>`}
      <div class="day-tabs ${state.dayGrid ? "grid" : ""}" id="dayTabs" role="tablist">
        ${v.days.map((d, i) => { const l = tz.dayLabel(d.date); return `<button class="day-tab ${i === state.day ? "active" : ""}" data-day="${i}" role="tab" aria-selected="${i === state.day}"><b>Day ${i + 1}</b><small>${l.md} ${esc(l.wd)}</small></button>`; }).join("")}
      </div>
      ${state.dayGrid ? "" : `<button class="icon-btn" id="dayNext" aria-label="${esc(t("next_day"))}" ${state.day === v.days.length - 1 ? "disabled" : ""} style="transform:scaleX(-1)">${ICON.back}</button>`}
    </div>

    <div class="row spread" style="margin:6px 2px 12px">
      <div class="grow"><h2>${esc(tx(day.theme) || t("day_n", { n: state.day + 1 }))}</h2>
      ${stay ? `<p class="tiny">${esc(t("staying", { name: tx(stay.name) }))}</p>` : ""}</div>
      <button class="btn sm primary" id="add">${ICON.plus} ${esc(t("add"))}</button>
    </div>

    <div class="timeline" id="tl">${day.items.length ? day.items.map((it, i) => itemHTML(it, i, day.items.length)).join("") :
      `<div class="card empty"><p class="muted">${esc(t("day_empty"))}</p></div>`}</div>

    ${stay ? `<button class="btn block" style="margin-top:16px" id="nearby">${ICON.pin} ${esc(t("nearby_of", { name: tx(stay.name) }))}</button>` : ""}
    ${maps.hasMaps() ? `<button class="btn block ghost" style="margin-top:8px" id="fix">${esc(t("maps_redo"))}</button>` : ""}

    ${v.tips?.length ? `<div class="card" style="margin-top:20px"><h3>${esc(t("tips"))}</h3><ul class="small muted" style="margin:8px 0 0;padding-left:20px">${v.tips.map(x => `<li>${esc(tx(x))}</li>`).join("")}</ul></div>` : ""}

    <div class="row" style="margin-top:22px;justify-content:center">
      <button class="btn sm ghost" id="delVer">${esc(t("del_ver"))}</button>
      <button class="btn sm ghost" id="delTrip" style="color:var(--coral)">${esc(t("del_trip"))}</button>
    </div>
  `;

  clearInterval(renderTrip._clock);
  renderTrip._clock = setInterval(() => { const c = $("#clock"); if (c) c.textContent = tz.fmtTime(new Date(), zone); else clearInterval(renderTrip._clock); }, 15000);

  $("#home").onclick = () => go("home");
  $("#trBtn") && ($("#trBtn").onclick = e => translateTrip(trip, e.currentTarget));
  const pickDay = i => { state.day = Math.max(0, Math.min(v.days.length - 1, i)); renderTrip(); attachGlow(view); };
  $$("[data-day]").forEach(b => b.onclick = () => pickDay(+b.dataset.day));
  $("#dayPrev") && ($("#dayPrev").onclick = () => pickDay(state.day - 1));
  $("#dayNext") && ($("#dayNext").onclick = () => pickDay(state.day + 1));
  $("#dayMode").onclick = () => { state.dayGrid = !state.dayGrid; renderTrip(); attachGlow(view); };
  const strip = $("#dayTabs");
  if (!state.dayGrid) {
    // Mouse wheel scrolls the strip sideways; keep the chosen day in view.
    strip.addEventListener("wheel", e => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { strip.scrollLeft += e.deltaY; e.preventDefault(); }
    }, { passive: false });
    const act = $(".day-tab.active", strip);
    if (act) strip.scrollLeft = act.offsetLeft - strip.clientWidth / 2 + act.offsetWidth / 2;
  }
  $$("[data-ver]").forEach(b => b.onclick = () => { trip.activeVersionId = b.dataset.ver; store.saveTrip(trip); renderTrip(); attachGlow(view); });
  $("#newVer").onclick = () => versionSheet(trip);
  $("#add").onclick = () => itemSheet(trip, null);
  $("#fs").onclick = () => flightsStaysSheet(trip);
  $("#imp").onclick = () => importSheet(trip);
  $("#nearby") && ($("#nearby").onclick = () => nearbySheet(trip, stay));
  $("#fix") && ($("#fix").onclick = () => enrichVersion(trip.id, v.id));
  $("#delVer").onclick = () => {
    if (trip.versions.length < 2) { toast(t("t_keepOne")); return; }
    if (!confirm(t("c_delVer", { name: versionName(trip, v) }))) return;
    trip.versions = trip.versions.filter(x => x.id !== v.id); trip.activeVersionId = trip.versions[0].id;
    store.saveTrip(trip); renderTrip();
  };
  $("#delTrip").onclick = () => {
    if (!confirm(t("c_delTrip", { name: trip.destination }))) return;
    store.deleteTrip(trip.id); state.tripId = null; go("home");
  };
  $$("[data-act]").forEach(b => b.onclick = () => {
    const i = +b.dataset.i, items = day.items;
    const act = b.dataset.act;
    if (act === "edit") return itemSheet(trip, items[i]);
    if (act === "stub") return stubSheet(trip, items[i], day);
    if (act === "cost") {
      const it = items[i], n = trip.travelers || 1, cat = itemCat(it.type);
      const each = it.ticket?.price || 0;
      return expenseSheet(trip, null, {
        date: day.date, cat, currency: it.ticket?.currency || trip.currency || "",
        amount: each ? (cat === "ticket" ? each * n : each) : "",
        note: it.title + (cat === "ticket" && each && n > 1 ? ` x${n}` : ""),
      });
    }
    if (act === "near") return nearbySheet(trip, { name: items[i].title, address: items[i].address, lat: items[i].lat, lng: items[i].lng });
    if (act === "del") { if (!confirm(t("c_delItem", { name: items[i].title }))) return; items.splice(i, 1); }
    if (act === "up" && i > 0) swapTimes(items, i, i - 1);
    if (act === "down" && i < items.length - 1) swapTimes(items, i, i + 1);
    store.saveTrip(trip); renderTrip(); attachGlow(view);
  });
}

function swapTimes(items, a, b) {
  const tmp = items[a].time; items[a].time = items[b].time; items[b].time = tmp;
  [items[a], items[b]] = [items[b], items[a]];
}

let stubbed = new Set();   // itinerary item ids that already have a ticket stub
function itemHTML(it, i, n) {
  const endT = tz.addMinutes(it.time, it.durationMin || 0);
  let leg = "";
  if (it.travel?.minutes && it.type !== "flight") {
    leg = `<div class="leg"><div class="line"></div><div class="info">${modeIcon(it.travel.mode)} <span>${esc(tz.minutesText(it.travel.minutes))}${it.travel.km ? ` · ${it.travel.km} km` : ""}</span><span class="src">${esc(it.travel.source === "maps" ? t("src_maps") : t("src_ai"))}</span></div></div>`;
  }
  let flightLine = "";
  if (it.type === "flight" && it.flight) {
    const f = it.flight;
    if (f.departDate && f.departTime && tz.isValidTz(f.fromTimezone || "")) {
      flightLine = `<p class="tiny">${esc(t("flight_line", { from: f.fromAirport, dt: f.departTime, tz: tz.tzLabel(f.fromTimezone), to: f.toAirport, at: f.arriveTime }))}</p>`;
    }
  }
  return `${leg}
  <div class="item">
    <div class="time">${esc(it.time)}<small>${esc(t("until", { t: endT }))}</small></div>
    <div class="card glow" data-item-id="${esc(it.id || "")}">
      <button class="stamp-btn ${stubbed.has(it.id) ? "on" : ""}" data-act="stub" data-i="${i}" aria-label="${esc(stubbed.has(it.id) ? t("a_stub_on") : t("a_stub"))}" title="${esc(stubbed.has(it.id) ? t("a_stub_on") : t("a_stub"))}">${ICON_STAMP}</button>
      <div class="item-top">
        <div class="item-icon ${esc(it.type)}">${typeIcon[it.type] || "📍"}</div>
        <div class="grow">
          <h3>${esc(tx(it.title))}</h3>
          ${it.titleLocal && it.titleLocal !== it.title ? `<p class="tiny">${esc(it.titleLocal)}</p>` : ""}
          ${flightLine}
        </div>
      </div>
      <div class="meta">
        <span class="badge sage">${esc(typeLabel(it.type || "sight"))}</span>
        ${it.durationMin ? `<span class="badge">${esc(t("stay_suggest", { t: tz.minutesText(it.durationMin) }))}</span>` : ""}
        ${["sight", "custom"].includes(it.type) || it.ticket?.price > 0 ? `<span class="badge mustard">🎟 ${esc(money(it.ticket?.price, it.ticket?.currency))}</span>` : ""}
        ${it.rating ? `<span class="badge peach">★ ${it.rating}${it.ratings ? ` (${num(it.ratings)})` : ""}</span>` : ""}
      </div>
      ${it.description ? `<p class="desc">${esc(tx(it.description))}</p>` : ""}
      ${it.ticket?.note ? `<p class="tiny" style="margin-top:4px">${esc(tx(it.ticket.note))}</p>` : ""}
      ${it.photos?.length ? `<div class="item-photos">${it.photos.slice(0, 3).map(p => `<img alt="" data-img="${esc(p)}">`).join("")}</div>` : ""}
      ${it.address ? `<p class="tiny" style="margin-top:4px">📍 ${it.mapsUrl ? `<a href="${esc(it.mapsUrl)}" target="_blank" rel="noopener">${esc(it.address)}</a>` : esc(it.address)}</p>` : ""}
      <div class="actions">
        <button class="icon-btn" data-act="edit" data-i="${i}" aria-label="${esc(t("a_edit"))}">${ICON.edit}</button>
        <button class="icon-btn" data-act="up" data-i="${i}" aria-label="${esc(t("a_up"))}" ${i === 0 ? "disabled" : ""}>${ICON.up}</button>
        <button class="icon-btn" data-act="down" data-i="${i}" aria-label="${esc(t("a_down"))}" ${i === n - 1 ? "disabled" : ""}>${ICON.down}</button>
        ${["stay", "sight"].includes(it.type) ? `<button class="icon-btn" data-act="near" data-i="${i}" aria-label="${esc(t("a_near"))}">${ICON.pin}</button>` : ""}
        <button class="icon-btn" data-act="cost" data-i="${i}" aria-label="${esc(t("a_cost"))}" title="${esc(t("a_cost"))}">💰</button>
        <button class="icon-btn" data-act="del" data-i="${i}" aria-label="${esc(t("a_del"))}" style="margin-left:auto">${ICON.del}</button>
      </div>
    </div>
  </div>`;
}

/* ================= Sheets ================= */
function openSheet(html) {
  sheet.innerHTML = `<div class="sheet-body" role="dialog" aria-modal="true">${html}</div>`;
  sheet.hidden = false;
  sheet.onclick = e => { if (e.target === sheet) closeSheet(); };
  $$("[data-close]", sheet).forEach(b => b.onclick = closeSheet);
  attachGlow(sheet);
  return $(".sheet-body", sheet);
}
let reloadAfterSheet = null; // set when a new version arrives while a sheet is open
function closeSheet() { sheet.hidden = true; sheet.innerHTML = ""; if (reloadAfterSheet) reloadAfterSheet(); }
document.addEventListener("keydown", e => { if (e.key === "Escape" && !sheet.hidden) closeSheet(); });

const sheetHead = title => `<div class="row spread" style="margin-bottom:16px"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="${esc(t("a_close"))}">${ICON.x}</button></div>`;

function curDay(trip) { return store.activeVersion(trip).days[state.day]; }

function itemSheet(trip, item) {
  const day = curDay(trip);
  const last = day.items[day.items.length - 1];
  const it = item || { type: "custom", time: last ? tz.addMinutes(last.time, (last.durationMin || 60) + 20) : "10:00", durationMin: 60, ticket: { price: 0, currency: trip.currency || "" } };
  const body = openSheet(`${sheetHead(item ? t("edit_item") : t("add_item"))}
    <div class="stack">
      <label class="field"><span>${esc(t("f_name"))}</span><input class="input" id="t" value="${esc(tx(it.title))}" placeholder="${esc(t("f_name_ph"))}"></label>
      <div class="grid2">
        <label class="field"><span>${esc(t("f_time"))}</span><input class="input" type="time" id="tm" value="${esc(it.time)}"></label>
        <label class="field"><span>${esc(t("f_dur"))}</span><input class="input" type="number" id="du" min="0" step="5" value="${it.durationMin ?? 60}"></label>
      </div>
      <label class="field"><span>${esc(t("f_type"))}</span><select class="input" id="ty">${Object.keys(typeIcon).map(k => `<option value="${k}" ${it.type === k ? "selected" : ""}>${typeIcon[k]} ${esc(typeLabel(k))}</option>`).join("")}</select></label>
      <div class="grid2">
        <label class="field"><span>${esc(t("f_price"))}</span><input class="input" type="number" id="pr" min="0" step="any" value="${it.ticket?.price || 0}"></label>
        <label class="field"><span>${esc(t("f_cur"))}</span><input class="input" id="cu" value="${esc(it.ticket?.currency || trip.currency || "")}" placeholder="JPY"></label>
      </div>
      <label class="field"><span>${esc(t("f_travel"))}</span><input class="input" type="number" id="tr" min="0" value="${it.travel?.minutes ?? ""}"></label>
      <label class="field"><span>${esc(t("f_addr"))}</span><input class="input" id="ad" value="${esc(it.address)}"></label>
      <label class="field"><span>${esc(t("f_note"))}</span><textarea class="input" id="de">${esc(tx(it.description))}</textarea></label>
      <button class="btn primary block" id="save">${esc(t("save"))}</button>
    </div>`);
  $("#save", body).onclick = () => {
    const title = keepSrc(it.title, tx(it.title), $("#t", body).value.trim());
    if (!title) { toast(t("t_needName")); return; }
    Object.assign(it, {
      title, time: $("#tm", body).value || "09:00", durationMin: +$("#du", body).value || 0, type: $("#ty", body).value,
      ticket: { ...(it.ticket || {}), price: +$("#pr", body).value || 0, currency: $("#cu", body).value.trim() },
      address: $("#ad", body).value.trim(), description: keepSrc(it.description, tx(it.description || ""), $("#de", body).value.trim()),
    });
    const tr = $("#tr", body).value;
    it.travel = tr ? { mode: it.travel?.mode || trip.travelMode, minutes: +tr, km: it.travel?.km, source: it.travel?.minutes === +tr ? it.travel.source : "manual" } : null;
    if (!item) { it.id = store.uid(); day.items.push(it); }
    day.items.sort((a, b) => a.time.localeCompare(b.time));
    store.saveTrip(trip); closeSheet(); renderTrip(); attachGlow(view);
    toast(item ? t("t_updated") : t("t_added"));
  };
}

function versionSheet(trip) {
  const body = openSheet(`${sheetHead(t("ver_sheet"))}
    <p class="muted small">${esc(t("ver_desc"))}</p>
    <div class="stack" style="margin-top:14px">
      ${["relaxed", "standard", "packed"].map(p =>
        `<button class="card glow tight" style="width:100%;text-align:left;border:1px solid var(--glass-line)" data-p="${p}"><h3>${esc(t("pace_" + p).split(" ")[0])} ${esc(t("ver_" + p))}</h3><p class="muted small">${esc(t("ver_" + p + "_d"))}</p></button>`).join("")}
    </div>`);
  $$("[data-p]", body).forEach(b => b.onclick = () => { closeSheet(); createVersion(trip, b.dataset.p); });
}

function importSheet(trip) {
  const files = [];
  const body = openSheet(`${sheetHead(t("imp_title"))}
    <p class="muted small">${esc(t("imp_desc"))}</p>
    <div class="drop" style="margin-top:14px">
      <input type="file" id="fi" multiple accept="${ai.ACCEPT}" hidden>
      <button class="btn sm" id="pk">${ICON.upload} ${esc(t("pick_files"))}</button>
      <div class="files" id="fl"></div>
    </div>
    <button class="btn primary block" id="go" style="margin-top:14px" disabled>${esc(t("imp_go"))}</button>
    <div id="res"></div>`);
  const draw = () => { $("#fl", body).innerHTML = files.map(f => `<div class="file">${ai.fileEmoji(f.name)} <span class="name">${esc(f.name)}</span></div>`).join(""); $("#go", body).disabled = !files.length; };
  $("#pk", body).onclick = () => $("#fi", body).click();
  $("#fi", body).onchange = e => { files.push(...e.target.files); draw(); };
  $("#go", body).onclick = async () => {
    const b = $("#go", body); b.disabled = true; b.textContent = t("reading");
    try {
      const r = await ai.extractTripInfo(files, trip.destination);
      trip.flights = [...(trip.flights || []), ...(r.flights || [])];
      trip.stays = [...(trip.stays || []), ...(r.stays || []).map(s => ({ ...s, id: store.uid() }))];
      trip.wishlist = [...new Set([...(trip.wishlist || []), ...(r.wishlist || [])])];
      store.saveTrip(trip);
      $("#res", body).innerHTML = `<div class="card tight" style="margin-top:14px">
        <p>${esc(t("imp_done", { f: r.flights?.length || 0, s: r.stays?.length || 0, w: r.wishlist?.length || 0 }))}</p>
        <p class="muted small" style="margin-top:6px">${esc(t("imp_regen_q"))}</p>
        <div class="row" style="margin-top:12px"><button class="btn primary sm" id="regen">${esc(t("regen"))}</button><button class="btn sm" data-close>${esc(t("later"))}</button></div></div>`;
      $("#regen", body).onclick = () => { closeSheet(); createVersion(trip, trip.pace || "standard", files); };
      $$("[data-close]", body).forEach(x => x.onclick = () => { closeSheet(); renderTrip(); });
    } catch (e) { toast(e.message, 4500); b.disabled = false; b.textContent = t("imp_go"); }
  };
}

function flightsStaysSheet(trip) {
  const zone = trip.timezone;
  const body = openSheet(`${sheetHead(t("fs_title"))}
    <h3>${esc(t("flights"))}</h3>
    <div class="stack" style="margin-top:10px">${(trip.flights || []).map((f, i) => {
      let dep = `${esc(f.departDate)} ${esc(f.departTime)}`;
      if (tz.isValidTz(f.fromTimezone || "") && f.departDate && f.departTime) {
        const inst = tz.wallToDate(f.departDate, f.departTime, f.fromTimezone);
        dep += ` (${esc(tz.tzLabel(f.fromTimezone))}) ${esc(t("eq_dest", { t: tz.fmtDateTime(inst, zone) }))}`;
      }
      return `<div class="card tight solid"><div class="row spread"><b>${esc(f.airline)} ${esc(f.flightNumber)}</b><button class="icon-btn" data-rf="${i}" aria-label="${esc(t("a_del"))}">${ICON.del}</button></div>
        <p class="small">${esc(f.fromAirport)} → ${esc(f.toAirport)}</p><p class="tiny">${esc(t("depart"))} ${dep}</p><p class="tiny">${esc(t("arrive"))} ${esc(f.arriveDate)} ${esc(f.arriveTime)}${esc(t("local_paren"))}</p></div>`;
    }).join("") || `<p class="tiny">${esc(t("no_flights"))}</p>`}</div>
    <details style="margin-top:10px"><summary class="small">${esc(t("add_flight_m"))}</summary>
      <div class="stack" style="margin-top:10px">
        <div class="grid2"><input class="input" id="fa" placeholder="${esc(t("ph_airline"))}"><input class="input" id="fn" placeholder="${esc(t("ph_flightno"))}"></div>
        <div class="grid2"><input class="input" id="ff" placeholder="${esc(t("ph_from"))}"><input class="input" id="ft" placeholder="${esc(t("ph_to"))}"></div>
        <label class="field"><span>${esc(t("f_dep_local"))}</span><div class="grid2"><input class="input" type="date" id="fdd"><input class="input" type="time" id="fdt"></div></label>
        <label class="field"><span>${esc(t("f_dep_tz"))}</span><input class="input" id="ftz" value="${esc(tz.deviceTz())}"></label>
        <label class="field"><span>${esc(t("f_arr_local"))}</span><div class="grid2"><input class="input" type="date" id="fad"><input class="input" type="time" id="fat"></div></label>
        <button class="btn block" id="addF">${esc(t("add_flight"))}</button>
      </div></details>

    <h3 style="margin-top:22px">${esc(t("stays"))}</h3>
    <div class="stack" style="margin-top:10px">${(trip.stays || []).map((s, i) => `<div class="card tight solid"><div class="row spread"><b>${esc(s.name)}</b><button class="icon-btn" data-rs="${i}" aria-label="${esc(t("a_del"))}">${ICON.del}</button></div>
      <p class="tiny">${esc(s.address)}</p><p class="tiny">${esc(t("checkin_out", { a: `${s.checkInDate || ""} ${s.checkInTime || ""}`.trim(), b: `${s.checkOutDate || ""} ${s.checkOutTime || ""}`.trim() }))}</p>
      <button class="btn sm" style="margin-top:8px" data-ns="${i}">${ICON.pin} ${esc(t("nearby_btn"))}</button></div>`).join("") || `<p class="tiny">${esc(t("no_stays"))}</p>`}</div>
    <details style="margin-top:10px"><summary class="small">${esc(t("add_stay_m"))}</summary>
      <div class="stack" style="margin-top:10px">
        <input class="input" id="sn" placeholder="${esc(t("ph_stay"))}">
        <input class="input" id="sa" placeholder="${esc(t("ph_addr"))}">
        <label class="field"><span>${esc(t("f_inout"))}</span><div class="grid2"><input class="input" type="date" id="si" value="${esc(trip.startDate)}"><input class="input" type="date" id="so" value="${esc(tz.addDays(trip.startDate, trip.days - 1))}"></div></label>
        <button class="btn block" id="addS">${esc(t("add_stay"))}</button>
      </div></details>
    <p class="tiny" style="margin-top:18px">${esc(t("fs_hint"))}</p>`);

  $$("[data-rf]", body).forEach(b => b.onclick = () => { trip.flights.splice(+b.dataset.rf, 1); store.saveTrip(trip); flightsStaysSheet(trip); });
  $$("[data-rs]", body).forEach(b => b.onclick = () => { trip.stays.splice(+b.dataset.rs, 1); store.saveTrip(trip); flightsStaysSheet(trip); });
  $$("[data-ns]", body).forEach(b => b.onclick = () => nearbySheet(trip, trip.stays[+b.dataset.ns]));
  $("#addF", body).onclick = () => {
    const ftz = $("#ftz", body).value.trim();
    if (!tz.isValidTz(ftz)) { toast(t("t_badTz")); return; }
    trip.flights = trip.flights || [];
    trip.flights.push({ airline: $("#fa", body).value, flightNumber: $("#fn", body).value, fromAirport: $("#ff", body).value, toAirport: $("#ft", body).value,
      departDate: $("#fdd", body).value, departTime: $("#fdt", body).value, fromTimezone: ftz, arriveDate: $("#fad", body).value, arriveTime: $("#fat", body).value, toTimezone: zone });
    store.saveTrip(trip); toast(t("t_flightAdded")); flightsStaysSheet(trip);
  };
  $("#addS", body).onclick = () => {
    const name = $("#sn", body).value.trim(); if (!name) { toast(t("t_needStay")); return; }
    trip.stays = trip.stays || [];
    trip.stays.push({ id: store.uid(), name, kind: "other", address: $("#sa", body).value.trim(), checkInDate: $("#si", body).value, checkInTime: "15:00", checkOutDate: $("#so", body).value, checkOutTime: "11:00" });
    store.saveTrip(trip); toast(t("t_stayAdded")); flightsStaysSheet(trip);
  };
}

async function nearbySheet(trip, place, kind = "sight") {
  const body = openSheet(`${sheetHead(t("nb_title"))}
    <p class="muted small">${esc(t("nb_within", { name: place.name }))}</p>
    <div class="chips" style="margin:12px 0"><button class="chip" data-k="sight" aria-pressed="${kind === "sight"}">${esc(t("nb_sight"))}</button><button class="chip" data-k="food" aria-pressed="${kind === "food"}">${esc(t("nb_food"))}</button></div>
    <div id="nl"><div class="loading">${stickers.map}<p class="muted">${esc(t("searching"))}</p></div></div>`);
  $$("[data-k]", body).forEach(b => b.onclick = () => nearbySheet(trip, place, b.dataset.k));

  let list = [];
  try {
    if (maps.hasMaps()) {
      let { lat, lng } = place;
      if (lat == null) { const p = await maps.findPlace(`${place.name} ${place.address || trip.destination}`); if (p) ({ lat, lng } = p); }
      if (lat == null) throw new Error(t("nb_noloc"));
      list = (await maps.nearbyPopular(lat, lng, kind)).map(p => ({ title: p.name, address: p.address, rating: p.rating, ratings: p.ratings, lat: p.lat, lng: p.lng, mapsUrl: p.mapsUrl, src: "maps" }));
    } else {
      list = (await ai.suggestNearby(trip, place, kind)).map(p => ({ ...p, src: "ai" }));
    }
  } catch (e) { $("#nl", body) && ($("#nl", body).innerHTML = `<p class="notice">${esc(e.message)}</p>`); return; }
  if (!$("#nl", body)) return;
  const v = store.activeVersion(trip);
  $("#nl", body).innerHTML = (list.length ? list.map((p, i) => `<div class="card tight solid" style="margin-bottom:10px">
      <div class="row spread"><b>${esc(p.title)}</b>${p.rating ? `<span class="badge peach">★ ${p.rating}${p.ratings ? ` (${num(p.ratings)})` : ""}</span>` : ""}</div>
      ${p.titleLocal ? `<p class="tiny">${esc(p.titleLocal)}</p>` : ""}
      ${p.description ? `<p class="small muted" style="margin-top:4px">${esc(p.description)}</p>` : ""}
      ${p.address ? `<p class="tiny" style="margin-top:4px">📍 ${esc(p.address)}</p>` : ""}
      <div class="row" style="margin-top:10px"><select class="input" style="min-height:38px;padding:6px 12px" data-d="${i}">${v.days.map((d, di) => `<option value="${di}" ${di === state.day ? "selected" : ""}>Day ${di + 1}</option>`).join("")}</select><button class="btn sm primary" data-a="${i}">${esc(t("add"))}</button></div>
    </div>`).join("") : `<p class="muted">${esc(t("nb_none"))}</p>`) + `<p class="tiny">${esc(maps.hasMaps() ? t("nb_src_maps") : t("nb_src_ai"))}</p>`;
  $$("[data-a]", body).forEach(b => b.onclick = () => {
    const p = list[+b.dataset.a]; const di = +$(`[data-d="${b.dataset.a}"]`, body).value;
    const day = v.days[di]; const last = day.items[day.items.length - 1];
    day.items.push({ id: store.uid(), type: kind, title: p.title, titleLocal: p.titleLocal || "", address: p.address || "", description: p.description || "",
      time: last ? tz.addMinutes(last.time, (last.durationMin || 60) + 20) : "10:00", durationMin: p.durationMin || (kind === "food" ? 75 : 60),
      ticket: { price: p.ticketPrice || 0, currency: p.ticketCurrency || trip.currency || "" }, rating: p.rating, ratings: p.ratings, lat: p.lat, lng: p.lng, mapsUrl: p.mapsUrl,
      travel: p.distanceKm ? { mode: trip.travelMode, minutes: null, km: p.distanceKm, source: "ai" } : null });
    day.items.sort((a, c) => a.time.localeCompare(c.time));
    store.saveTrip(trip); toast(t("t_addedDay", { n: di + 1 }));
    if (state.route === "trip") { state.day = di; renderTrip(); attachGlow(view); }
  });
}

/* ================= Expenses ================= */
const CATS = { flight: "✈️", stay: "🛏️", ticket: "🎟️", food: "🍜", misc: "🧾" };
const catName = k => t("cat_" + k);
const itemCat = type => ({ flight: "flight", stay: "stay", food: "food", sight: "ticket" }[type] || "misc");

/** Currency <select>: this trip's currencies first, then common ones, then "other" (free text). */
function currencyField(trip, value) {
  const mine = tripCurrencies(trip);
  const common = COMMON.filter(c => !mine.includes(c));
  const known = [...mine, ...COMMON];
  const other = value && !known.includes(value);
  const opt = c => `<option value="${c}" ${c === value ? "selected" : ""}>${c} · ${esc(currencyName(c))}</option>`;
  return `<select class="input" id="cuSel">
      ${mine.length ? `<optgroup label="${esc(t("cur_trip"))}">${mine.map(opt).join("")}</optgroup>` : ""}
      <optgroup label="${esc(t("cur_common"))}">${common.map(opt).join("")}</optgroup>
      <option value="__other" ${other ? "selected" : ""}>${esc(t("cur_other"))}</option>
    </select>
    <input class="input" id="cuOther" maxlength="3" autocapitalize="characters" placeholder="${esc(t("cur_other_ph"))}" value="${other ? esc(value) : ""}" ${other ? "" : "hidden"} style="margin-top:8px">`;
}
function readCurrency(body) {
  const v = $("#cuSel", body).value;
  return v === "__other" ? $("#cuOther", body).value.trim().toUpperCase() : v;
}
const fmtMoney = (n, cur) => `${cur ? cur + " " : ""}${num(n)}`;

/** Sum expenses per currency (no conversion — amounts in different currencies stay apart). */
function sumByCurrency(list) {
  const out = {};
  for (const e of list) out[e.currency || ""] = (out[e.currency || ""] || 0) + (+e.amount || 0);
  return out;
}

function moneyHero() {
  return `<header class="hero"><div><p class="muted small">${esc(t("money_kicker"))}</p><h1>${esc(t("money_h1a"))}<span>${esc(t("money_h1b"))}</span></h1></div>${stickers.ticket}</header>`;
}

function renderMoney() {
  const trips = store.listTrips();
  const trip = state.tripId && store.getTrip(state.tripId);
  if (!trip) {
    view.innerHTML = `${moneyHero()}<div class="card empty">${stickers.suitcase}<h3>${esc(t("money_noTrip"))}</h3><p class="muted small">${esc(t("money_noTripD"))}</p></div>`;
    return;
  }
  tx = txFor(trip);
  const exps = trip.expenses || [];
  const dates = Array.from({ length: trip.days }, (_, i) => tz.addDays(trip.startDate, i));
  const filter = state.moneyDay ?? "all";
  const shown = filter === "all" ? exps : exps.filter(e => e.date === filter);

  // Summary uses the most-used currency; other currencies are listed separately.
  const totals = sumByCurrency(shown);
  const curs = Object.keys(totals).sort((a, b) => totals[b] - totals[a]);
  const main = curs[0] ?? (trip.currency || "");
  const mainList = shown.filter(e => (e.currency || "") === main);
  const mainTotal = totals[main] || 0;
  const catSum = Object.fromEntries(Object.keys(CATS).map(k => [k, mainList.filter(e => e.cat === k).reduce((s, e) => s + (+e.amount || 0), 0)]));

  const byDate = {};
  for (const e of shown) (byDate[e.date] ||= []).push(e);
  const order = Object.keys(byDate).sort();

  view.innerHTML = `
    ${moneyHero()}
    ${trips.length > 1 ? `<label class="field" style="margin-bottom:12px"><span>${esc(t("f_trip"))}</span><select class="input" id="tripSel">${trips.map(x => `<option value="${esc(x.id)}" ${x.id === trip.id ? "selected" : ""}>${esc(txFor(x)(x.destination))} (${esc(x.startDate)})</option>`).join("")}</select></label>` : ""}

    <div class="card glow">
      <p class="tiny">${filter === "all" ? `${esc(tx(trip.destination))} · ${esc(t("whole_trip"))}` : esc(dayOpt(filter, dates.indexOf(filter)))}</p>
      <div class="total">${esc(fmtMoney(mainTotal, main))}</div>
      ${curs.length > 1 ? `<p class="tiny" style="margin-top:4px">${esc(t("also"))}${curs.slice(1).map(c => esc(fmtMoney(totals[c], c))).join(", ")}</p>` : ""}
      <div class="cat-bar" aria-hidden="true">${mainTotal ? Object.keys(CATS).map(k => catSum[k] ? `<span class="c-${k}" style="width:${(catSum[k] / mainTotal) * 100}%"></span>` : "").join("") : ""}</div>
      <div class="cat-legend">${Object.entries(CATS).map(([k, ic]) => `<div><span class="dot c-${k}"></span>${ic} ${esc(catName(k))}<span class="amt">${esc(num(catSum[k]))}</span></div>`).join("")}</div>
    </div>

    <div class="row spread wrap money-tools" style="margin-top:18px">
      <select class="input" id="dayF">
        <option value="all">${esc(t("all_days"))}</option>
        ${dates.map((d, i) => `<option value="${d}" ${filter === d ? "selected" : ""}>${esc(dayOpt(d, i))}</option>`).join("")}
      </select>
      <div class="row"><button class="btn sm" id="scanExp">📷 ${esc(t("scan_btn"))}</button><button class="btn primary sm" id="addExp">${ICON.plus} ${esc(t("add_exp"))}</button></div>
    </div>

    ${order.length ? order.map(d => {
      const list = byDate[d].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      const i = dates.indexOf(d); const l = tz.dayLabel(d);
      const dayTotals = sumByCurrency(list);
      return `<div class="exp-day">
        <div class="exp-day-head"><h3>${i >= 0 ? `Day ${i + 1} · ` : ""}${l.md} ${esc(l.wd)}</h3><span class="small muted">${Object.entries(dayTotals).map(([c, n]) => esc(fmtMoney(n, c))).join(" + ")}</span></div>
        <div class="card" style="padding:4px 0">${list.map(e => `<div class="exp" role="button" tabindex="0" data-exp="${esc(e.id)}">
          <div class="ic ${e.cat}">${CATS[e.cat] || "🧾"}</div>
          <div class="grow"><b>${esc(tx(e.note) || catName(e.cat))}</b><p class="tiny">${esc(catName(e.cat))}</p></div>
          <span class="amt">${esc(fmtMoney(e.amount, e.currency))}</span>
        </div>`).join("")}</div>
      </div>`;
    }).join("") : `<div class="card empty" style="margin-top:16px"><p class="muted">${esc(t(filter === "all" ? "exp_none_all" : "exp_none_day"))}${esc(t("exp_start"))}</p></div>`}
  `;
  $("#tripSel") && ($("#tripSel").onchange = e => { state.moneyDay = "all"; go(`money/${e.target.value}`); });
  $("#dayF").onchange = e => { state.moneyDay = e.target.value; renderMoney(); attachGlow(view); };
  $("#addExp").onclick = () => expenseSheet(trip, null, { date: filter !== "all" ? filter : todayInTrip(trip) });
  $("#scanExp").onclick = () => scanSheet(trip);
  $$("[data-exp]", view).forEach(r => {
    const open = () => expenseSheet(trip, exps.find(e => e.id === r.dataset.exp));
    r.onclick = open; r.onkeydown = e => { if (e.key === "Enter") open(); };
  });
}

/** Today's date at the destination if it falls within the trip, else day 1. */
function todayInTrip(trip) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: trip.timezone || tz.deviceTz() }).format(new Date());
  const last = tz.addDays(trip.startDate, trip.days - 1);
  return today >= trip.startDate && today <= last ? today : trip.startDate;
}

function expenseSheet(trip, exp, preset = {}) {
  const e = exp || { cat: "food", amount: "", currency: "", note: "", date: trip.startDate, ...preset };
  if (!e.currency) e.currency = dayCurrency(trip, e.date) || trip.currency || "";
  let curTouched = !!exp || !!preset.currency;   // auto-follow the chosen day until the user picks one
  const dates = Array.from({ length: trip.days }, (_, i) => tz.addDays(trip.startDate, i));
  let cat = e.cat;
  const body = openSheet(`${sheetHead(exp ? t("exp_edit") : t("exp_new"))}
    <div class="stack">
      <div class="chips" id="cats">${Object.entries(CATS).map(([k, ic]) => `<button class="chip" data-c="${k}" aria-pressed="${cat === k}">${ic} ${esc(catName(k))}</button>`).join("")}</div>
      <div class="grid2">
        <label class="field"><span>${esc(t("f_amount"))}</span><input class="input" type="number" inputmode="decimal" min="0" step="any" id="am" value="${esc(e.amount)}" placeholder="0"></label>
        <label class="field"><span>${esc(t("f_cur"))}</span>${currencyField(trip, e.currency)}</label>
      </div>
      <p class="tiny" id="curHint" ${curTouched ? "hidden" : ""}>💱 ${esc(t("cur_auto"))}</p>
      <label class="field"><span>${esc(t("f_date"))}</span><select class="input" id="dt">${dates.map((d, i) => `<option value="${d}" ${e.date === d ? "selected" : ""}>${esc(dayOpt(d, i))}</option>`).join("")}</select></label>
      <label class="field"><span>${esc(t("f_note"))}</span><input class="input" id="nt" value="${esc(e.note)}" placeholder="${esc(t("exp_note_ph"))}"></label>
      <button class="btn primary block" id="save">${esc(t("save"))}</button>
      ${exp ? `<button class="btn block ghost" id="del" style="color:var(--coral)">${esc(t("exp_del"))}</button>` : ""}
    </div>`);
  $$("[data-c]", body).forEach(b => b.onclick = () => { cat = b.dataset.c; $$("[data-c]", body).forEach(x => x.setAttribute("aria-pressed", x === b)); });
  setTimeout(() => $("#am", body)?.focus(), 50);
  $("#cuSel", body).onchange = ev => { curTouched = true; $("#curHint", body).hidden = true; $("#cuOther", body).hidden = ev.target.value !== "__other"; };
  $("#dt", body).onchange = ev => {
    if (curTouched) return;
    const c = dayCurrency(trip, ev.target.value);
    if (c && [...$("#cuSel", body).options].some(o => o.value === c)) $("#cuSel", body).value = c;
  };
  const refresh = () => { closeSheet(); if (state.route === "money") { renderMoney(); attachGlow(view); } };
  $("#save", body).onclick = () => {
    const amount = parseFloat($("#am", body).value);
    if (!(amount >= 0)) { toast(t("t_needAmt")); return; }
    const currency = readCurrency(body);
    if (!/^[A-Z]{3}$/.test(currency)) { toast(t("t_badCur")); return; }
    Object.assign(e, { cat, amount, currency, date: $("#dt", body).value, note: $("#nt", body).value.trim() });
    trip.expenses = trip.expenses || [];
    if (!exp) { e.id = store.uid(); e.createdAt = Date.now(); trip.expenses.push(e); }
    store.saveTrip(trip); toast(exp ? t("t_updated") : t("t_recorded", { m: fmtMoney(amount, e.currency) })); refresh();
  };
  $("#del", body) && ($("#del", body).onclick = () => {
    if (!confirm(t("c_delExp"))) return;
    trip.expenses = trip.expenses.filter(x => x.id !== exp.id); store.saveTrip(trip); refresh();
  });
}

/** Scan receipts / tickets with AI, review, then add as expenses. */
function scanSheet(trip) {
  const files = [];
  const dates = Array.from({ length: trip.days }, (_, i) => tz.addDays(trip.startDate, i));
  const body = openSheet(`${sheetHead(t("scan_title"))}
    <p class="muted small">${esc(t("scan_desc"))}</p>
    <div class="drop" style="margin-top:14px">
      <input type="file" id="sf" multiple accept="image/*,.pdf" hidden>
      <button class="btn sm" id="sp">📷 ${esc(t("scan_pick"))}</button>
      <div class="files" id="sl"></div>
    </div>
    <button class="btn primary block" id="sg" style="margin-top:14px" disabled>${esc(t("scan_go"))}</button>
    <div id="sr"></div>`);
  const draw = () => { $("#sl", body).innerHTML = files.map(f => `<div class="file">${ai.fileEmoji(f.name)} <span class="name">${esc(f.name)}</span></div>`).join(""); $("#sg", body).disabled = !files.length; };
  $("#sp", body).onclick = () => $("#sf", body).click();
  $("#sf", body).onchange = ev => { files.push(...ev.target.files); ev.target.value = ""; draw(); };
  $("#sg", body).onclick = async () => {
    const b = $("#sg", body); b.disabled = true; b.textContent = t("scanning");
    try {
      const dayCurrencies = Object.fromEntries(dates.map(d => [d, dayCurrency(trip, d)]));
      const found = (await ai.scanReceipts(files, trip, { dates, dayCurrencies }))
        .filter(x => x.amount > 0)
        .map(x => {
          const inTrip = dates.includes(x.date);
          const date = inTrip ? x.date : dates[0];
          const currency = /^[A-Z]{3}$/.test((x.currency || "").toUpperCase()) ? x.currency.toUpperCase() : dayCurrency(trip, date);
          return { cat: CATS[x.cat] ? x.cat : "misc", amount: x.amount, currency, date, note: x.note || "", moved: !inTrip };
        });
      b.textContent = t("scan_go"); b.disabled = false;
      if (!found.length) { $("#sr", body).innerHTML = `<p class="notice" style="margin-top:14px">${esc(t("scan_none"))}</p>`; return; }
      $("#sr", body).innerHTML = `<div class="card tight solid" style="margin-top:14px;padding:4px 0">
          <p class="tiny" style="padding:8px 14px 0">${esc(t("scan_found", { n: found.length }))}</p>
          ${found.map((x, i) => {
            const di = dates.indexOf(x.date);
            return `<label class="exp" style="cursor:pointer">
              <input type="checkbox" data-pick="${i}" checked style="width:20px;height:20px;flex:none">
              <div class="ic ${x.cat}">${CATS[x.cat]}</div>
              <div class="grow"><b>${esc(x.note || catName(x.cat))}</b>
                <p class="tiny">${esc(catName(x.cat))} · ${esc(dayOpt(x.date, di))}${x.moved ? " · " + esc(t("scan_outside")) : ""}</p></div>
              <span class="amt">${esc(fmtMoney(x.amount, x.currency))}</span>
            </label>`;
          }).join("")}
        </div>
        <button class="btn primary block" id="sa" style="margin-top:12px">${esc(t("scan_add", { n: found.length }))}</button>`;
      const picks = () => $$("[data-pick]", body).filter(c => c.checked).map(c => found[+c.dataset.pick]);
      $$("[data-pick]", body).forEach(c => c.onchange = () => { const n = picks().length; $("#sa", body).textContent = t("scan_add", { n }); $("#sa", body).disabled = !n; });
      $("#sa", body).onclick = () => {
        const chosen = picks();
        trip.expenses = trip.expenses || [];
        for (const x of chosen) trip.expenses.push({ id: store.uid(), createdAt: Date.now(), cat: x.cat, amount: x.amount, currency: x.currency, date: x.date, note: x.note });
        store.saveTrip(trip); closeSheet(); toast(t("t_scanAdded", { n: chosen.length }));
        if (state.route === "money") { renderMoney(); attachGlow(view); }
      };
    } catch (err) { toast(err.message, 4500); b.disabled = false; b.textContent = t("scan_go"); }
  };
}

/* ================= Ticket stubs ================= */
/** Animations are off when the system asks for reduced motion or the user turned them off in Me. */
const motionOff = () => !!store.getSettings().reduceMotion || matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = ms => new Promise(r => setTimeout(r, ms));
/** Short haptic tick where supported (only after the user has interacted, as browsers require). */
const buzz = ms => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms); };
/** Never let a paused animation (e.g. a background tab) hold up the app. */
const settle = (anim, ms) => Promise.race([anim.finished.catch(() => {}), wait(ms)]);
const ICON_STAMP = '<svg viewBox="0 0 24 24"><path d="M9 3h6l-1 6h3a2 2 0 0 1 2 2v3H5v-3a2 2 0 0 1 2-2h3zM5 17h14M7 21h10"/></svg>';
const ICON_CHEV = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';

/** City shown on a stub: the item's area, else the first place name in the trip destination. */
function cityGuess(trip, it) {
  const T = txFor(trip);
  const area = (it.area || "").trim();
  if (area) return T(area) === area ? area : T(area);
  return T(trip.destination).split(/[（(，,、·/|]/)[0].trim();
}

/** Where an itinerary item lives: { version, dayIndex } or null. */
function findItem(trip, itemId) {
  for (const v of trip.versions || []) {
    const di = (v.days || []).findIndex(d => (d.items || []).some(it => it.id === itemId));
    if (di >= 0) return { version: v, dayIndex: di, item: v.days[di].items.find(it => it.id === itemId) };
  }
  return null;
}

/** "Make a memory" sheet: live preview, photo picker, framing, details, colour, stamp. */
function stubSheet(trip, it, day) {
  if (!it.id) { it.id = store.uid(); store.saveTrip(trip); }
  const existing = store.stubForItem(it.id);
  const T = txFor(trip);
  const s = existing ? { ...existing, crop: { x: 50, y: 50, z: 1, ...(existing.crop || {}) } } : {
    id: store.uid(), tripId: trip.id, itineraryItemId: it.id,
    title: T(trip.destination), city: cityGuess(trip, it), date: day.date, serialNumber: newSerial(),
    note: T(it.title), imageUrl: it.photos?.[0] || "", crop: { x: 50, y: 50, z: 1 }, colorTheme: "ivory",
    isCover: false, createdAt: Date.now(), tripTitle: T(trip.destination), lat: it.lat ?? null, lng: it.lng ?? null,
  };
  const photos = () => [...new Set([...(it.photos || []), ...(s.imageUrl ? [s.imageUrl] : [])])];
  // Photos removed in this sheet. A stored photo is deleted for good only once no saved stub and no plan uses it
  // (a saved stub may still show it until the user taps Update).
  const removed = new Set();
  const cleanupPhotos = () => {
    const inUse = new Set([
      ...store.listStubs().map(x => x.imageUrl),
      ...store.listTrips().flatMap(tr => tr.versions.flatMap(v => v.days.flatMap(d => d.items.flatMap(x => x.photos || [])))),
    ]);
    for (const ref of removed) if (!inUse.has(ref)) { images.removePhoto(ref); removed.delete(ref); }
  };
  let adjusting = false;

  const body = openSheet(`
    <div class="row spread" style="margin-bottom:12px">
      <div><p class="stub-sheet-kick">${esc(t("stub_kicker"))}</p><h2>${esc(existing ? t("stub_edit") : t("stub_make"))}</h2></div>
      <button class="icon-btn" data-close aria-label="${esc(t("a_close"))}">${ICON.x}</button>
    </div>
    <div class="stub-preview" id="pv"></div>
    <div class="stub-adjust" id="adj" hidden>
      <p class="tiny">${esc(t("stub_drag"))}</p>
      <label class="row" style="gap:10px"><span class="small">${esc(t("stub_zoom"))}</span><input type="range" id="zm" min="1" max="3" step="0.05" value="${s.crop.z}" style="flex:1"></label>
    </div>
    <h3 class="stub-label">${esc(t("stub_photos"))}</h3>
    <div class="photo-row" id="ph"></div>
    <input type="file" id="pf" accept="image/*" multiple hidden>
    <h3 class="stub-label">${esc(t("stub_form"))}</h3>
    <div class="stack">
      <div class="grid2">
        <label class="field"><span>${esc(t("f_stub_title"))}</span><input class="input" id="sT" value="${esc(s.title)}"></label>
        <label class="field"><span>${esc(t("f_stub_city"))}</span><input class="input" id="sC" value="${esc(s.city)}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span>${esc(t("f_stub_date"))}</span><input class="input" type="date" id="sD" value="${esc(s.date)}"></label>
        <label class="field"><span>${esc(t("f_stub_serial"))}</span><input class="input" id="sS" inputmode="numeric" maxlength="12" value="${esc(s.serialNumber)}"></label>
      </div>
      <label class="field"><span>${esc(t("f_stub_note"))}</span><input class="input" id="sN" value="${esc(s.note)}"></label>
    </div>
    <h3 class="stub-label">${esc(t("stub_color"))}</h3>
    <div class="swatches" role="radiogroup" aria-label="${esc(t("stub_color"))}">
      ${Object.entries(STUB_COLORS).map(([k, c]) => `<button class="swatch" role="radio" data-color="${k}" aria-checked="${s.colorTheme === k}" aria-label="${esc(t("color_" + k))}" title="${esc(t("color_" + k))}" style="--sw:${c}"></button>`).join("")}
    </div>
    <button class="btn stamp block" id="sv" style="margin-top:18px">${ICON_STAMP} ${esc(existing ? t("stub_update") : t("stub_save"))}</button>`);

  const pv = $("#pv", body);
  const drawPreview = async () => {
    const src = s.imageUrl ? await images.urlFor(s.imageUrl) : "";
    pv.innerHTML = stubHTML(s, { src, placeholder: typeIcon[it.type] || "🎫", cls: existing ? "" : "unstamped" }) +
      (s.imageUrl ? `<button class="adjust-btn" id="adjB" aria-pressed="${adjusting}">✂︎ ${esc(adjusting ? t("stub_adjust_done") : t("stub_adjust"))}</button>` : "");
    pv.classList.toggle("adjusting", adjusting);
    $("#adjB", pv) && ($("#adjB", pv).onclick = () => { adjusting = !adjusting; $("#adj", body).hidden = !adjusting; drawPreview(); });
    bindDrag();
  };
  // Drag the photo to move the framing (updates the <img> directly for smooth dragging).
  const bindDrag = () => {
    const box = $(".stub-photo", pv), img = $(".stub-photo img", pv);
    if (!box || !img) return;
    box.onpointerdown = e => {
      if (!adjusting) return;
      e.preventDefault(); box.setPointerCapture(e.pointerId);
      const r = box.getBoundingClientRect(), start = { x: e.clientX, y: e.clientY, cx: s.crop.x, cy: s.crop.y };
      box.onpointermove = m => {
        s.crop.x = Math.max(0, Math.min(100, start.cx - (m.clientX - start.x) / r.width * 100 / s.crop.z));
        s.crop.y = Math.max(0, Math.min(100, start.cy - (m.clientY - start.y) / r.height * 100 / s.crop.z));
        img.style.objectPosition = `${s.crop.x}% ${s.crop.y}%`; img.style.transformOrigin = `${s.crop.x}% ${s.crop.y}%`;
      };
      box.onpointerup = box.onpointercancel = () => { box.onpointermove = null; };
    };
  };
  $("#zm", body).oninput = e => { s.crop.z = +e.target.value; const img = $(".stub-photo img", pv); if (img) img.style.transform = `scale(${s.crop.z})`; };

  const drawPhotos = () => {
    $("#ph", body).innerHTML = `
      <button class="ph-tile none" data-ph="" aria-pressed="${!s.imageUrl}">${esc(t("stub_no_photo"))}</button>
      ${photos().map(ref => `<div class="ph-wrap">
        <button class="ph-tile" data-ph="${esc(ref)}" aria-pressed="${s.imageUrl === ref}"><img alt="" data-img="${esc(ref)}"></button>
        <button class="ph-del" data-del="${esc(ref)}" aria-label="${esc(t("a_delPhoto"))}" title="${esc(t("a_delPhoto"))}">${ICON.x}</button>
      </div>`).join("")}
      <button class="ph-tile add" id="phAdd">${ICON.plus}<span>${esc(t("stub_add_photo"))}</span></button>`;
    images.hydrate($("#ph", body));
    $$("[data-del]", body).forEach(b => b.onclick = () => {
      if (!confirm(t("c_delPhoto"))) return;
      const ref = b.dataset.del;
      it.photos = (it.photos || []).filter(p => p !== ref);
      removed.add(ref);
      if (s.imageUrl === ref) { s.imageUrl = it.photos[0] || ""; s.crop = { x: 50, y: 50, z: 1 }; $("#zm", body).value = 1; }
      if (!s.imageUrl) { adjusting = false; $("#adj", body).hidden = true; }
      store.saveTrip(trip);
      cleanupPhotos();
      drawPhotos(); drawPreview();
    });
    $$("[data-ph]", body).forEach(b => b.onclick = () => {
      s.imageUrl = b.dataset.ph; s.crop = { x: 50, y: 50, z: 1 }; $("#zm", body).value = 1;
      if (!s.imageUrl) { adjusting = false; $("#adj", body).hidden = true; }
      drawPhotos(); drawPreview();
    });
    $("#phAdd", body).onclick = () => $("#pf", body).click();
  };
  $("#pf", body).onchange = async e => {
    const files = [...e.target.files]; e.target.value = "";
    for (const f of files) {
      try {
        const ref = await images.addPhoto(f);
        it.photos = [...(it.photos || []), ref];
        s.imageUrl = ref; s.crop = { x: 50, y: 50, z: 1 };
      } catch { toast(t("t_photo_fail")); }
    }
    store.saveTrip(trip);
    drawPhotos(); drawPreview();
  };
  const bindText = (id, key) => { $(id, body).oninput = e => { s[key] = e.target.value; drawPreview(); }; };
  bindText("#sT", "title"); bindText("#sC", "city"); bindText("#sD", "date"); bindText("#sS", "serialNumber"); bindText("#sN", "note");
  $$("[data-color]", body).forEach(b => b.onclick = () => {
    s.colorTheme = b.dataset.color;
    $$("[data-color]", body).forEach(x => x.setAttribute("aria-checked", x === b));
    $(".stub", pv)?.style.setProperty("--stub", STUB_COLORS[s.colorTheme]);
  });

  $("#sv", body).onclick = async () => {
    $("#sv", body).disabled = true;
    s.serialNumber = (s.serialNumber || "").trim() || newSerial();
    store.saveStub(s);
    cleanupPhotos();
    if (!existing && !motionOff()) await stampAndFly(pv);
    else closeSheet();
    toast(existing ? t("t_stub_updated") : t("t_stub_saved"));
    if (state.route === "trip") { renderTrip(); attachGlow(view); }
  };
  drawPhotos(); drawPreview();
}

/** Stamp lands on the preview, the stub tears off and flies into the Me tab. */
async function stampAndFly(pv) {
  const stub = $(".stub", pv);
  stub.classList.remove("unstamped"); stub.classList.add("stamping");
  buzz(18);
  await wait(480);
  const r = stub.getBoundingClientRect();
  const fly = stub.cloneNode(true);
  fly.classList.add("stub-fly");
  Object.assign(fly.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
  document.body.appendChild(fly);
  closeSheet();
  const icon = $('.tab[data-route="me"] svg') || $('.tab[data-route="me"]');
  const ir = icon.getBoundingClientRect();
  const dx = ir.left + ir.width / 2 - (r.left + r.width / 2), dy = ir.top + ir.height / 2 - (r.top + r.height / 2);
  const anim = fly.animate([
    { transform: "translate(0,0) rotate(0) scale(1)", opacity: 1 },
    { transform: "translate(6px,-18px) rotate(-6deg) scale(1.02)", opacity: 1, offset: .22 },
    { transform: `translate(${dx}px,${dy}px) rotate(-24deg) scale(.06)`, opacity: .5 },
  ], { duration: 820, easing: "cubic-bezier(.55,.05,.7,.2)" });
  await settle(anim, 1100);
  fly.remove();
  const tab = $('.tab[data-route="me"]');
  tab.classList.remove("bump"); void tab.offsetWidth; tab.classList.add("bump");
}

/** Album → trip: select, flip out, open the trip at that plan, then let it breathe. */
async function openStubTrip(stub, el) {
  const trip = store.getTrip(stub.tripId);
  if (!trip) { toast(t("t_trip_gone")); return; }
  const where = findItem(trip, stub.itineraryItemId);
  if (!motionOff() && el) {
    el.classList.add("picked");
    await wait(170);
    const r = el.getBoundingClientRect();
    const fly = el.cloneNode(true);
    fly.classList.add("stub-fly"); fly.classList.remove("picked");
    Object.assign(fly.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
    document.body.appendChild(fly);
    el.style.visibility = "hidden";
    fly.animate([
      { transform: "perspective(700px) rotateY(0) translate(0,0) scale(1)", opacity: 1 },
      { transform: "perspective(700px) rotateY(-180deg) translate(-30px,-60px) scale(1.15)", opacity: 0 },
    ], { duration: 520, easing: "cubic-bezier(.4,0,.2,1)" });
    setTimeout(() => fly.remove(), 700);
    await wait(260);
  }
  state.tripId = trip.id;
  if (where) {
    trip.activeVersionId = where.version.id; store.saveTrip(trip);
    state.day = where.dayIndex; state.focusItem = stub.itineraryItemId;
  } else {
    const di = (store.activeVersion(trip).days || []).findIndex(d => d.date === stub.date);
    state.day = Math.max(0, di); toast(t("t_item_gone"));
  }
  state.dayGrid = false;
  go(`trip/${trip.id}`);
}

/** Scroll the focused plan into view and pulse it for 1.5s. */
function focusPlan() {
  const id = state.focusItem; state.focusItem = null;
  if (!id) return;
  requestAnimationFrame(() => {
    const card = $(`[data-item-id="${CSS.escape(id)}"]`);
    if (!card) return;
    card.scrollIntoView({ block: "center", behavior: motionOff() ? "auto" : "smooth" });
    if (motionOff()) return;
    card.classList.remove("breathe"); void card.offsetWidth; card.classList.add("breathe");
    setTimeout(() => card.classList.remove("breathe"), 1600);
  });
}

/** Press-and-hold (or right-click / context-menu key) opens the menu; a normal tap opens the trip. */
function bindStubPress(el, stub) {
  let timer = null, fired = false, x = 0, y = 0;
  el.addEventListener("pointerdown", e => {
    fired = false; x = e.clientX; y = e.clientY;
    timer = setTimeout(() => { fired = true; buzz(12); stubMenu(stub); }, 520);
  });
  el.addEventListener("pointermove", e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) clearTimeout(timer); });
  ["pointerup", "pointercancel", "pointerleave"].forEach(n => el.addEventListener(n, () => clearTimeout(timer)));
  el.addEventListener("click", e => { if (fired) { e.preventDefault(); return; } openStubTrip(stub, el); });
  el.addEventListener("contextmenu", e => { e.preventDefault(); clearTimeout(timer); fired = true; stubMenu(stub); });
  el.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openStubTrip(stub, el); }
    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); stubMenu(stub); }
  });
}

function stubMenu(stub) {
  const body = openSheet(`${sheetHead(t("album"))}
    <div class="stub-menu-preview">${stubHTML(stub)}</div>
    <div class="stack" style="margin-top:14px">
      <button class="btn block" id="mLong">🧾 ${esc(t("lp_share"))}</button>
      <button class="btn block" id="mOne">🖼️ ${esc(t("lp_share_one"))}</button>
      <button class="btn block" id="mCover" ${stub.isCover ? "disabled" : ""}>⭐ ${esc(t("lp_cover"))}</button>
      <button class="btn block ghost" id="mDel" style="color:var(--coral)">${ICON.del} ${esc(t("lp_del"))}</button>
    </div>`);
  images.hydrate(body);
  const sameTrip = () => store.listStubs().filter(s => s.tripId === stub.tripId).sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));
  $("#mLong", body).onclick = () => {
    const list = sameTrip(), trip = store.getTrip(stub.tripId);
    const dates = list.map(s => s.date).filter(Boolean).sort();
    shareImage(list, { heading: trip ? txFor(trip)(trip.destination) : stub.tripTitle, sub: `${dates[0] || ""} → ${dates[dates.length - 1] || ""} · ${t("stub_count", { n: list.length })}` });
  };
  $("#mOne", body).onclick = () => shareImage([stub]);
  $("#mCover", body).onclick = () => { store.setCoverStub(stub); closeSheet(); toast(t("t_cover")); rerenderStubPages(); };
  $("#mDel", body).onclick = () => {
    if (!confirm(t("c_delStub"))) return;
    store.deleteStub(stub.id); closeSheet(); toast(t("t_stubDel")); rerenderStubPages();
  };
}
function rerenderStubPages() {
  if (state.route === "album") renderAlbum(); else if (state.route === "me") renderMe(); else if (state.route === "trip") renderTrip();
  attachGlow(view);
}

/** Render stubs to a PNG and offer share / download. */
async function shareImage(list, opts = {}) {
  const body = openSheet(`${sheetHead(t("share_title"))}<div class="loading-mini">…</div>`);
  let blob;
  try { blob = await stubsImage(list, opts); } catch { blob = null; }
  if (!blob) { closeSheet(); toast(t("t_share_fail")); return; }
  const url = URL.createObjectURL(blob);
  const file = new File([blob], `wander-stub-${Date.now()}.png`, { type: "image/png" });
  const canShare = !!navigator.canShare?.({ files: [file] });
  body.innerHTML = `${sheetHead(t("share_title"))}
    <img class="share-img" src="${url}" alt="">
    <p class="tiny" style="margin:8px 0 12px">${esc(t("share_hint"))}</p>
    <div class="row">
      ${canShare ? `<button class="btn primary" id="shS">${esc(t("share_title"))}</button>` : ""}
      <a class="btn" id="shD" href="${url}" download="${file.name}">${esc(t("share_save"))}</a>
    </div>`;
  $$("[data-close]", body).forEach(b => b.onclick = closeSheet);
  $("#shS", body) && ($("#shS", body).onclick = () => navigator.share({ files: [file] }).catch(() => {}));
}

/* ---- Me ---- */
function stubStats(list = store.listStubs()) {
  return {
    n: list.length,
    trips: new Set(list.map(s => s.tripId)).size,
    cities: new Set(list.map(s => (s.city || "").trim().toLowerCase()).filter(Boolean)).size,
  };
}
function renderMe() {
  const s = store.getSettings();
  const trips = store.listTrips();
  const stubs = store.listStubs().sort((a, b) => b.createdAt - a.createdAt);
  const st = stubStats(stubs);
  const days = trips.reduce((a, x) => a + (+x.days || 0), 0);
  const name = s.nickname || t("nickname_ph");
  view.innerHTML = `
    <header class="hero"><div><p class="muted small">${esc(t("me_kicker"))}</p><h1>${esc(t("me_h1a"))}<span>${esc(t("me_h1b"))}</span></h1></div>${stickers.camera}</header>
    <section class="card glow passport">
      <div class="pp-avatar" aria-hidden="true">${esc([...name][0] || "旅")}</div>
      <div class="grow">
        <p class="pp-label">${esc(t("passport"))} · WANDER</p>
        <label class="pp-name"><span class="sr">${esc(t("nickname"))}</span><input id="nick" value="${esc(s.nickname || "")}" placeholder="${esc(t("nickname_ph"))}" maxlength="24"></label>
        <div class="pp-stats">
          <div><b>${trips.length}</b><span>${esc(t("st_trips"))}</span></div>
          <div><b>${days}</b><span>${esc(t("st_days"))}</span></div>
          <div><b>${st.cities}</b><span>${esc(t("st_cities"))}</span></div>
          <div><b>${st.n}</b><span>${esc(t("st_stubs"))}</span></div>
        </div>
      </div>
    </section>

    <button class="card glow album-entry" id="toAlbum" aria-label="${esc(t("album_open"))}">
      <div class="row spread"><h3>🎫 ${esc(t("album"))}</h3><span class="chev">${ICON_CHEV}</span></div>
      <p class="muted small">${esc(t("album_sum", { n: st.n, t: st.trips }))}</p>
      ${stubs.length ? `<div class="mini-row">${stubs.slice(0, 8).map(x => stubHTML(x, { cls: "mini" })).join("")}</div>`
        : `<p class="tiny" style="margin-top:8px">${esc(t("album_empty"))}</p>`}
    </button>

    <div class="card me-list">
      <button class="me-row" id="toSettings"><span class="me-ic">⚙️</span><span class="grow"><b>${esc(t("me_settings"))}</b><small>${esc(t("me_settings_d"))}</small></span><span class="chev">${ICON_CHEV}</span></button>
      <label class="me-row"><span class="me-ic">🌀</span><span class="grow"><b>${esc(t("me_motion"))}</b><small>${esc(t("me_motion_d"))}</small></span>
        <input type="checkbox" class="switch" id="rm" ${s.reduceMotion ? "checked" : ""}></label>
    </div>
    <p class="tiny" style="text-align:center;margin-top:18px">Wander ${APP_VERSION}</p>`;
  $("#nick").onchange = e => store.saveSettings({ nickname: e.target.value.trim() });
  $("#toAlbum").onclick = () => go("album/time");
  $("#toSettings").onclick = () => go("settings");
  $("#rm").onchange = e => { store.saveSettings({ reduceMotion: e.target.checked }); };
}

/* ---- Stub album ---- */
function renderAlbum() {
  const mode = ["time", "trip", "map"].includes(state.albumMode) ? state.albumMode : "time";
  const stubs = store.listStubs();
  const st = stubStats(stubs);
  const trips = store.listTrips();
  const tabs = ["time", "trip", "map"].map(m => `<button class="chip" role="tab" data-mode="${m}" aria-selected="${m === mode}" aria-pressed="${m === mode}">${esc(t("view_" + m))}</button>`).join("");
  const grid = list => `<div class="stub-grid">${list.map(s => stubHTML(s, { attrs: `data-stub="${esc(s.id)}" tabindex="0" role="button" aria-label="${esc(`${s.city} ${s.date} ${s.note}`)}"` })).join("")}</div>`;
  const byDate = (a, b) => (b.date || "").localeCompare(a.date || "") || b.createdAt - a.createdAt;
  let content = "";
  if (!stubs.length) {
    content = `<div class="card empty" style="margin-top:16px">${stickers.suitcase}<p class="muted">${esc(t("album_empty"))}</p>
      ${trips.length ? `<div class="row" style="justify-content:center;margin-top:12px"><button class="btn" id="demo">${esc(t("album_demo"))}</button></div>` : ""}</div>`;
  } else if (mode === "time") {
    const groups = {};
    for (const s of [...stubs].sort(byDate)) (groups[s.date || ""] ||= []).push(s);
    const fmt = new Intl.DateTimeFormat(intlLocale(), { month: "long", day: "numeric" });
    content = Object.entries(groups).map(([d, list]) => `<section class="album-group">
      <div class="album-head"><h3>${d ? esc(fmt.format(new Date(d + "T12:00:00"))) : "—"} <small>${esc(d.slice(0, 4))}</small></h3><span class="tiny">${esc(t("stub_count", { n: list.length }))}</span></div>
      ${grid(list)}</section>`).join("");
  } else if (mode === "trip") {
    const groups = {};
    for (const s of [...stubs].sort(byDate)) (groups[s.tripId] ||= []).push(s);
    content = Object.entries(groups).map(([tid, list]) => {
      const trip = trips.find(x => x.id === tid);
      const title = trip ? txFor(trip)(trip.destination) : (list[0].tripTitle || "—");
      const range = trip ? `${trip.startDate} → ${tz.addDays(trip.startDate, trip.days - 1)}` : "";
      return `<details class="album-group trip-group" open>
        <summary class="album-head"><h3>${esc(title)}</h3><span class="tiny">${esc(range)} · ${esc(t("stub_count", { n: list.length }))}</span></summary>
        ${grid(list)}</details>`;
    }).join("");
  } else {
    const city = state.albumCity || "";
    const cities = {};
    for (const s of stubs) { const k = (s.city || "—").trim(); (cities[k] ||= []).push(s); }
    const shown = city ? (cities[city] || []) : stubs;
    content = `${stubMap(stubs, city)}
      <p class="tiny" style="margin:10px 2px">${esc(t("map_note"))}</p>
      <div class="chips wrap" style="margin-bottom:12px">
        <button class="chip" data-city="" aria-pressed="${!city}">${esc(t("map_all"))}</button>
        ${Object.entries(cities).map(([c, l]) => `<button class="chip" data-city="${esc(c)}" aria-pressed="${c === city}">📍 ${esc(c)} · ${l.length}</button>`).join("")}
      </div>
      ${grid([...shown].sort(byDate))}`;
  }
  view.innerHTML = `
    <div class="row spread" style="margin-bottom:10px">
      <button class="icon-btn" id="back" aria-label="${esc(t("back"))}">${ICON.back}</button>
      <h1 class="album-title">${esc(t("album"))}</h1><span style="width:44px"></span>
    </div>
    <div class="chips album-tabs" role="tablist">${tabs}</div>
    <p class="album-stats">${esc(t("album_stats", { n: st.n, t: st.trips, c: st.cities }))}</p>
    ${stubs.length ? `<p class="tiny" style="margin:-4px 2px 10px">${esc(t("stub_long_hint"))}</p>` : ""}
    <div class="album-paper">${content}</div>`;
  $("#back").onclick = () => go("me");
  $$("[data-mode]").forEach(b => b.onclick = () => { state.albumMode = b.dataset.mode; go("album/" + b.dataset.mode); });
  $$("[data-city]").forEach(b => b.onclick = () => { state.albumCity = b.dataset.city; renderAlbum(); });
  $$("[data-pin]").forEach(p => p.onclick = () => { state.albumCity = p.dataset.pin; renderAlbum(); });
  $$("[data-stub]").forEach(el => { const s = stubs.find(x => x.id === el.dataset.stub); if (s) bindStubPress(el, s); });
  $("#demo") && ($("#demo").onclick = () => makeDemoStubs(trips[0]));
}

/** A small hand-drawn style map: pins placed by latitude/longitude, joined in date order. */
function stubMap(stubs, active) {
  const pts = stubs.filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lng));
  if (!pts.length) return "";
  const W = 340, H = 200, P = 28;
  const lats = pts.map(p => p.lat), lngs = pts.map(p => p.lng);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2, k = Math.cos(midLat * Math.PI / 180);
  const minX = Math.min(...lngs) * k, maxX = Math.max(...lngs) * k, minY = Math.min(...lats), maxY = Math.max(...lats);
  const span = Math.max(maxX - minX, maxY - minY, 0.02);
  const sc = Math.min((W - P * 2) / span, (H - P * 2) / span);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const X = s => W / 2 + (s.lng * k - cx) * sc, Y = s => H / 2 - (s.lat - cy) * sc;
  const ordered = [...pts].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const byCity = {};
  for (const p of pts) (byCity[(p.city || "—").trim()] ||= p);
  // Only label pins that are not crowded by an already-labelled pin (the active city is always labelled).
  const labelled = [];
  const showLabel = (c, p) => {
    const x = X(p), y = Y(p);
    if (c !== active && labelled.some(q => Math.abs(q.x - x) < 70 && Math.abs(q.y - y) < 14)) return false;
    labelled.push({ x, y }); return true;
  };
  const cityList = Object.entries(byCity).sort(([a], [b]) => (b === active) - (a === active));
  return `<svg class="stub-map" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t("view_map"))}">
    <polyline points="${ordered.map(p => `${X(p).toFixed(1)},${Y(p).toFixed(1)}`).join(" ")}" class="route"/>
    ${pts.map(p => `<circle cx="${X(p).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="3.2" class="dot"/>`).join("")}
    ${cityList.map(([c, p]) => `<g class="pin ${c === active ? "on" : ""}" data-pin="${esc(c)}" tabindex="0" role="button" aria-label="${esc(c)}">
      <circle cx="${X(p).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="7"/>${showLabel(c, p) ? `<text x="${(X(p) + 10).toFixed(1)}" y="${(Y(p) + 4).toFixed(1)}">${esc(c)}</text>` : ""}</g>`).join("")}
  </svg>`;
}

/** Sample stubs from an existing trip so the album can be tried right away. */
function makeDemoStubs(trip) {
  if (!trip) return;
  const v = store.activeVersion(trip);
  const colors = Object.keys(STUB_COLORS);
  const T = txFor(trip);
  let n = 0;
  for (const [di, d] of v.days.entries()) {
    const it = d.items.find(x => ["sight", "food"].includes(x.type) && !store.stubForItem(x.id));
    if (!it) continue;
    if (!it.id) it.id = store.uid();
    store.saveStub({
      id: store.uid(), tripId: trip.id, itineraryItemId: it.id, title: T(trip.destination), city: cityGuess(trip, it),
      date: d.date, serialNumber: newSerial(), note: T(it.title), imageUrl: it.photos?.[0] || "", crop: { x: 50, y: 50, z: 1 },
      colorTheme: colors[di % colors.length], isCover: false, createdAt: Date.now() + di, tripTitle: T(trip.destination),
      lat: it.lat ?? null, lng: it.lng ?? null,
    });
    if (++n >= 6) break;
  }
  store.saveTrip(trip);
  toast(t("t_demo", { n }));
  renderAlbum(); attachGlow(view);
}

/* ================= Settings ================= */
function renderSettings() {
  const s = store.getSettings();
  view.innerHTML = `
    <div class="row" style="margin-bottom:10px"><button class="icon-btn" id="back" aria-label="${esc(t("back"))}">${ICON.back}</button></div>
    <header class="hero"><div><p class="muted small">${esc(t("set_kicker"))}</p><h1>${esc(t("set_h1a"))}<span>${esc(t("set_h1b"))}</span></h1></div>${stickers.camera}</header>
    <div class="card stack">
      <h3>🤖 Claude AI</h3>
      <label class="field"><span>Claude API key</span><input class="input" type="password" id="ck" autocomplete="off" value="${esc(s.claudeKey)}" placeholder="sk-ant-…"></label>
      <p class="tiny">${esc(t("set_keyNote"))}</p>
      <label class="field"><span>${esc(t("f_model"))}</span><select class="input" id="md">
        <option value="claude-opus-5-5" ${s.model === "claude-opus-5-5" ? "selected" : ""}>${esc(t("m_opus"))}</option>
        <option value="claude-sonnet-5-5" ${s.model === "claude-sonnet-5-5" ? "selected" : ""}>${esc(t("m_sonnet"))}</option>
        <option value="claude-haiku-5-5" ${s.model === "claude-haiku-5-5" ? "selected" : ""}>${esc(t("m_haiku"))}</option>
      </select></label>
    </div>
    <div class="card stack" style="margin-top:14px">
      <h3>${esc(t("maps_opt"))}</h3>
      <label class="field"><span>Google Maps API key</span><input class="input" type="password" id="mk" autocomplete="off" value="${esc(s.mapsKey)}" placeholder="AIza…"></label>
      <p class="tiny">${esc(t("maps_note"))}</p>
      <label class="field"><span>${esc(t("f_defMode"))}</span><select class="input" id="tm">
        ${["DRIVING", "TRANSIT", "WALKING"].map(m => `<option value="${m}" ${s.travelMode === m ? "selected" : ""}>${esc(t("mode_" + m))}</option>`).join("")}
      </select></label>
    </div>
    <button class="btn primary block" id="save" style="margin-top:14px">${esc(t("save_settings"))}</button>

    <div class="card stack" style="margin-top:22px">
      <h3>${esc(t("backup"))}</h3>
      <p class="tiny">${esc(t("backup_note"))}</p>
      <div class="row"><button class="btn sm" id="exp">${esc(t("export"))}</button><button class="btn sm" id="impB">${esc(t("import"))}</button><input type="file" id="impF" accept="application/json" hidden></div>
    </div>
    <p class="tiny" style="text-align:center;margin-top:18px">Wander ${APP_VERSION}</p>
  `;
  $("#save").onclick = () => {
    store.saveSettings({ claudeKey: $("#ck").value.trim(), model: $("#md").value, mapsKey: $("#mk").value.trim(), travelMode: $("#tm").value });
    toast(t("t_saved"));
  };
  $("#back").onclick = () => go("me");
  $("#exp").onclick = async () => {
    const trips = store.listTrips(), stubs = store.listStubs();
    const refs = [...stubs.map(x => x.imageUrl), ...trips.flatMap(tr => tr.versions.flatMap(v => v.days.flatMap(d => d.items.flatMap(it => it.photos || []))))];
    const photos = await images.exportPhotos(refs);
    const blob = new Blob([JSON.stringify({ trips, stubs, photos }, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `wander-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  $("#impB").onclick = () => $("#impF").click();
  $("#impF").onchange = async e => {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      (data.trips || []).forEach(x => store.saveTrip(x));
      (data.stubs || []).forEach(x => store.saveStub(x));
      await images.importPhotos(data.photos || {});
      toast(t("t_imported", { n: (data.trips || []).length }));
    } catch { toast(t("t_badFile")); }
  };
}

/* ================= boot ================= */
// Keep in step with VERSION in sw.js; shown in Settings so it is easy to confirm a phone has the latest release.
const APP_VERSION = "v15";
if ("serviceWorker" in navigator && location.protocol === "https:") {
  const hadController = !!navigator.serviceWorker.controller;
  const reg = navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
  const checkForUpdate = () => reg.then(r => r.update()).catch(() => {});
  checkForUpdate();
  // Phones keep the app alive in the background, so also check whenever it comes back to the front.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkForUpdate(); });
  // When a new release takes over, reload so the page runs the new code. If a sheet is open
  // (the user may be typing), wait until it closes.
  let reloading = false;
  const reloadNow = () => { if (!reloading) { reloading = true; location.reload(); } };
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return; // first install: the page is already current
    if (sheet.hidden) reloadNow(); else reloadAfterSheet = reloadNow;
  });
}
render();
