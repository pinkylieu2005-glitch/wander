// Claude API calls (browser-side, user's own key — fine for private use;
// a commercial version must move these calls behind a server).
import { getSettings } from "./store.js";
import { t, aiLanguage } from "./i18n.js";

let _sdk = null;
async function sdk() {
  if (!_sdk) _sdk = (await import("https://esm.sh/@anthropic-ai/sdk")).default;
  return _sdk;
}

async function client() {
  const { claudeKey } = getSettings();
  if (!claudeKey) throw new Error(t("e_noKey"));
  const Anthropic = await sdk();
  return { c: new Anthropic({ apiKey: claudeKey, dangerouslyAllowBrowser: true }), Anthropic };
}

/* ---------- File → content blocks ---------- */
const IMG = ["image/jpeg", "image/png", "image/gif", "image/webp"];

function toBase64(buf) {
  let s = ""; const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/* Load a helper library only when a file of that type is uploaded. */
const libs = {};
function loadScript(src, global) {
  if (window[global]) return Promise.resolve(window[global]);
  return libs[src] ||= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src; s.onload = () => res(window[global]);
    s.onerror = () => { delete libs[src]; rej(new Error(t("e_lib"))); };
    document.head.appendChild(s);
  });
}
const XLSX_SRC = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
const JSZIP_SRC = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";

/** Excel / CSV → one CSV text per sheet. */
async function excelToText(buf) {
  const XLSX = await loadScript(XLSX_SRC, "XLSX");
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  return wb.SheetNames.map(n => `【工作表：${n}】\n${XLSX.utils.sheet_to_csv(wb.Sheets[n], { blankrows: false })}`).join("\n\n");
}

/** PowerPoint (.pptx) → text of each slide (and its speaker notes). */
async function pptxToText(buf) {
  const JSZip = await loadScript(JSZIP_SRC, "JSZip");
  const zip = await JSZip.loadAsync(buf);
  const num = p => +p.match(/(\d+)\.xml$/)[1];
  const grab = async path => {
    const xml = await zip.file(path).async("string");
    return [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => m[1]).join(" ")
      .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  };
  const slides = Object.keys(zip.files).filter(p => /^ppt\/slides\/slide\d+\.xml$/.test(p)).sort((a, b) => num(a) - num(b));
  const out = [];
  for (const p of slides) {
    const n = num(p);
    const notesPath = `ppt/notesSlides/notesSlide${n}.xml`;
    const notes = zip.file(notesPath) ? await grab(notesPath) : "";
    out.push(`【第 ${n} 頁】${await grab(p)}${notes ? `\n（備註：${notes}）` : ""}`);
  }
  return out.join("\n");
}

export const ACCEPT = ".pdf,.docx,.xlsx,.xls,.csv,.pptx,.txt,.md,image/jpeg,image/png,image/webp,image/gif";
export const fileEmoji = name => /\.pdf$/i.test(name) ? "📄" : /\.docx$/i.test(name) ? "📝" : /\.(xlsx|xls|csv)$/i.test(name) ? "📊" : /\.pptx$/i.test(name) ? "📽️" : "🖼️";

export async function filesToBlocks(files) {
  const blocks = [];
  for (const f of files) {
    const buf = await f.arrayBuffer();
    const name = f.name.toLowerCase();
    if (f.type === "application/pdf" || name.endsWith(".pdf")) {
      blocks.push({ type: "document", title: f.name, source: { type: "base64", media_type: "application/pdf", data: toBase64(buf) } });
    } else if (IMG.includes(f.type)) {
      blocks.push({ type: "text", text: `以下圖片：${f.name}` });
      blocks.push({ type: "image", source: { type: "base64", media_type: f.type, data: toBase64(buf) } });
    } else if (name.endsWith(".docx")) {
      if (!window.mammoth) throw new Error(t("e_word"));
      const { value } = await window.mammoth.extractRawText({ arrayBuffer: buf });
      blocks.push({ type: "text", text: `Word 文件《${f.name}》內容：\n${value}` });
    } else if (/\.(xlsx|xls|csv)$/.test(name)) {
      blocks.push({ type: "text", text: `Excel 試算表《${f.name}》內容（CSV）：\n${await excelToText(buf)}` });
    } else if (name.endsWith(".pptx")) {
      blocks.push({ type: "text", text: `PowerPoint《${f.name}》內容：\n${await pptxToText(buf)}` });
    } else if (name.endsWith(".ppt") || name.endsWith(".doc")) {
      throw new Error(t("e_old", { name: f.name }));
    } else if (f.type.startsWith("text/") || name.endsWith(".txt") || name.endsWith(".md")) {
      blocks.push({ type: "text", text: `文件《${f.name}》內容：\n${new TextDecoder().decode(buf)}` });
    } else {
      throw new Error(t("e_type", { name: f.name }));
    }
  }
  return blocks;
}

/* ---------- Core call ---------- */
async function callJSON({ system, content, schema, maxTokens = 32000, effort = "medium" }) {
  const { c, Anthropic } = await client();
  const { model } = getSettings();
  const withFallback = /opus-5|sonnet-5-5|fable-5/.test(model);
  const params = {
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content }],
    output_config: { effort, format: { type: "json_schema", schema } },
  };
  if (withFallback) {
    params.betas = ["server-side-fallback-2026-07-01"];
    params.fallbacks = "default";
  }
  let msg;
  try {
    msg = await c.beta.messages.stream(params).finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error(t("e_badKey"));
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error(t("e_perm"));
    if (e instanceof Anthropic.RateLimitError) throw new Error(t("e_rate"));
    if (e instanceof Anthropic.BadRequestError) throw new Error(t("e_bad") + (e.message || ""));
    if (e instanceof Anthropic.APIConnectionError) throw new Error(t("e_conn"));
    if (e instanceof Anthropic.APIError) throw new Error(t("e_api") + (e.message || e.status));
    throw e;
  }
  if (msg.stop_reason === "refusal") throw new Error(t("e_refusal"));
  if (msg.stop_reason === "max_tokens") throw new Error(t("e_long"));
  const text = msg.content.filter(b => b.type === "text").map(b => b.text).join("");
  try { return JSON.parse(text); }
  catch { throw new Error(t("e_json")); }
}

/* ---------- Schemas ---------- */
const S = (props) => ({ type: "object", properties: props, required: Object.keys(props), additionalProperties: false });
const str = { type: "string" }, int = { type: "integer" }, num = { type: "number" };

const flightSchema = S({
  airline: str, flightNumber: str,
  fromAirport: str, fromTimezone: str, departDate: str, departTime: str,
  toAirport: str, toTimezone: str, arriveDate: str, arriveTime: str,
});
const staySchema = S({
  name: str, kind: { type: "string", enum: ["hotel", "airbnb", "other"] }, address: str,
  checkInDate: str, checkInTime: str, checkOutDate: str, checkOutTime: str,
});
const itemSchema = S({
  time: str,
  type: { type: "string", enum: ["sight", "food", "stay", "flight", "transport", "custom"] },
  title: str, titleLocal: str, area: str, address: str, description: str,
  durationMin: int,
  ticketPrice: num, ticketCurrency: str, ticketNote: str,
  travelModeFromPrev: str, travelMinutesFromPrev: int, travelKmFromPrev: num,
});

/* ---------- 1. Read uploaded documents ---------- */
export async function extractTripInfo(files, hint = "") {
  const blocks = await filesToBlocks(files);
  const schema = S({
    destination: str, country: str, timezone: str, startDate: str, days: int,
    flights: { type: "array", items: flightSchema },
    stays: { type: "array", items: staySchema },
    wishlist: { type: "array", items: str },
    notes: str,
  });
  return callJSON({
    system: `你係旅行助手，負責由用家上載嘅文件（行程草稿、機票、酒店或 Airbnb 確認信、截圖）抽取資料。所有文字欄位用${aiLanguage()}寫。唔確定嘅欄位留空字串，數字唔知就用 0。日期用 YYYY-MM-DD，時間用 24 小時 HH:MM，而且係該地點嘅當地時間。timezone 用 IANA 名稱（例如 Asia/Tokyo）。航班嘅 fromTimezone / toTimezone 係出發同抵達機場嘅 IANA 時區。wishlist 係文件入面提到想去嘅地方或者想食嘅餐廳。`,
    content: [...blocks, { type: "text", text: `請抽取以上文件嘅旅行資料。${hint ? "補充：" + hint : ""}` }],
    schema, maxTokens: 16000, effort: "low",
  });
}

/* ---------- 2. Generate itinerary ---------- */
const PACE = { relaxed: "輕鬆（每日 3-4 個點，留多啲休息）", standard: "標準（每日 4-6 個點）", packed: "緊湊（每日 6-8 個點，盡量睇多啲）" };
const MODE = { DRIVING: "揸車", TRANSIT: "公共交通", WALKING: "行路" };

export async function generateItinerary(trip, { pace = "standard", extraFiles = [] } = {}) {
  const blocks = extraFiles.length ? await filesToBlocks(extraFiles) : [];
  const schema = S({
    timezone: str, currency: str,
    days: { type: "array", items: S({ date: str, theme: str, items: { type: "array", items: itemSchema } }) },
    tips: { type: "array", items: str },
  });
  const brief = {
    目的地: trip.destination, 國家: trip.country || "", 出發日期: trip.startDate, 日數: trip.days,
    節奏: PACE[pace], 主要交通方式: MODE[trip.travelMode] || "揸車",
    興趣: trip.interests || [], 人數: trip.travelers || 2,
    航班: trip.flights || [], 住宿: trip.stays || [], 一定要去: trip.wishlist || [], 備註: trip.notes || "",
  };
  return callJSON({
    system: [
      `你係資深旅遊規劃師。所有文字（title、description、theme、tips、ticketNote 等）一律用${aiLanguage()}寫；titleLocal 寫當地原文名稱。`,
      "規則：",
      "1. 揀當地熱門、評價好、真正受歡迎嘅景點同餐廳；每日要有午餐同晚餐（type=food），寫出餐廳名。",
      "2. 所有時間都係目的地當地時間（24 小時 HH:MM），timezone 用 IANA 名稱。",
      "3. 每個點要有建議逗留時間 durationMin、由上一個點過嚟嘅交通方式同時間（travelModeFromPrev / travelMinutesFromPrev / travelKmFromPrev），第一個點由住宿出發計。",
      "4. 要門票就寫 ticketPrice（成人價，當地貨幣，數字）同 ticketCurrency；免費就 0；唔肯定喺 ticketNote 註明「價錢以官方為準」。",
      "5. 時間要合理：下一個點嘅 time ≥ 上一個點 time + durationMin + 交通時間，留意開放時間。",
      "6. 有航班就配合抵達同離開時間（抵達日由機場出發，離開日預早 3 小時到機場），航班本身加做 type=flight 項目。",
      "7. 有住宿就每日由住宿出發、返住宿；check-in 嗰日加 type=stay 項目。",
      "8. description 一兩句講點解值得去或者貼士。tips 寫 3-5 個實用貼士（交通卡、訂位等）。",
      "唔知嘅文字欄位留空字串。",
    ].join("\n"),
    content: [...blocks, { type: "text", text: "請按以下資料排一個完整行程：\n" + JSON.stringify(brief, null, 2) }],
    schema, maxTokens: 64000, effort: "medium",
  });
}

/* ---------- 3. Nearby suggestions (when no Maps key) ---------- */
export async function suggestNearby(trip, place, kind = "sight") {
  const schema = S({ places: { type: "array", items: S({
    title: str, titleLocal: str, description: str, distanceKm: num, ticketPrice: num, ticketCurrency: str, durationMin: int,
  }) } });
  const r = await callJSON({
    system: `你係當地旅遊專家。所有文字用${aiLanguage()}寫，titleLocal 寫當地原文名稱。只列真實存在、受歡迎嘅地方。`,
    content: [{ type: "text", text: `${trip.destination} 嘅「${place.name || place.title}」（地址：${place.address || "未知"}）附近 3 公里內最熱門嘅 8 個${kind === "food" ? "餐廳" : "景點"}，由熱門排到冷門。` }],
    schema, maxTokens: 8000, effort: "low",
  });
  return r.places;
}

/* ---------- 4. Scan receipts / tickets into expenses ---------- */
export async function scanReceipts(files, trip, { dates = [], dayCurrencies = {} } = {}) {
  const blocks = await filesToBlocks(files);
  const schema = S({ items: { type: "array", items: S({
    cat: { type: "string", enum: ["flight", "stay", "ticket", "food", "misc"] },
    amount: num, currency: str, date: str, note: str,
  }) } });
  const r = await callJSON({
    system: [
      `你係旅行記帳助手，由收據、機票、門票、訂單截圖或 PDF 抽取實際付咗嘅錢。note 用${aiLanguage()}寫，簡短講係乜（例如商戶名、航班號、門票名）。`,
      "規則：",
      "1. 每張收據 / 每張機票 / 每個訂單一筆，用最後實付總額（含稅、服務費、行李費；唔好計找續或者已取消嘅項目）。同一張單入面明顯係唔同類別嘅獨立收費先拆開。",
      "2. cat：機票 / 航空公司收費 = flight；酒店、Airbnb = stay；景點、門票、活動、交通卡 = ticket；餐廳、咖啡、超市食物 = food；其他 = misc。",
      "3. currency 用 ISO 4217 三個大寫字母（例如 NZD、JPY、HKD）。收據冇寫就按商戶所在國家判斷。",
      "4. date 用 YYYY-MM-DD：收據就用交易日；機票就用起飛日。睇唔到日子留空字串。",
      "5. amount 係數字，冇貨幣符號、冇千位逗號。完全睇唔到收費就唔好列出嚟。",
    ].join("\n"),
    content: [...blocks, { type: "text", text: `行程：${trip.destination}，日子 ${dates[0] || ""} 至 ${dates[dates.length - 1] || ""}。每日大概所在地貨幣：${JSON.stringify(dayCurrencies)}。請列出以上文件嘅所有收費。` }],
    schema, maxTokens: 8000, effort: "low",
  });
  return r.items || [];
}

/* ---------- 5. Translate trip text into the chosen app language ---------- */
export async function translateStrings(strings) {
  const schema = S({ items: { type: "array", items: S({ i: int, text: str }) } });
  const out = {};
  for (let start = 0; start < strings.length; start += 120) {
    const chunk = strings.slice(start, start + 120);
    const r = await callJSON({
      system: [
        `你係旅遊翻譯。將每段文字翻譯成${aiLanguage()}，保持原本意思同語氣，句子自然。`,
        "規則：",
        "1. 地名、景點、餐廳名用目標語言最常見嘅叫法；冇通用譯名就保留原文。",
        "2. 航班號、訂單編號、貨幣代碼、數字、價錢、時間、地址門牌唔好改。",
        "3. 已經係目標語言嘅文字原樣交返。",
        "4. 每段用返原本嘅 i 回覆，一段都唔好漏。",
      ].join("\n"),
      content: [{ type: "text", text: JSON.stringify(chunk.map((text, k) => ({ i: start + k, text }))) }],
      schema, maxTokens: 16000, effort: "low",
    });
    for (const x of r.items || []) if (strings[x.i] != null && x.text) out[strings[x.i]] = x.text;
  }
  return out;
}
