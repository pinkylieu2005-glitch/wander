// Currency helpers: a pick-list, readable names, and an automatic guess of the
// currency used on each day of a trip (trips can cross several countries).
import { intlLocale } from "./i18n.js";
import { activeVersion } from "./store.js";

export const COMMON = ["HKD", "JPY", "TWD", "KRW", "CNY", "MOP", "THB", "SGD", "MYR", "VND", "PHP", "IDR",
  "NZD", "AUD", "USD", "CAD", "GBP", "EUR", "CHF"];

const valid = c => /^[A-Z]{3}$/.test(c || "");

export function currencyName(code) {
  try { return new Intl.DisplayNames([intlLocale()], { type: "currency" }).of(code) || code; } catch { return code; }
}

/* Place names → currency, used when the itinerary itself has no prices yet. */
const PLACES = [
  [/日本|japan|東京|东京|tokyo|大阪|osaka|京都|kyoto|北海道|hokkaido|沖繩|冲绳|okinawa|福岡|福冈/i, "JPY"],
  [/韓國|韩国|korea|首爾|首尔|seoul|釜山|busan|濟州|济州/i, "KRW"],
  [/台灣|台湾|taiwan|台北|taipei|台南|台中|高雄|花蓮|花莲/i, "TWD"],
  [/澳門|澳门|macau|macao/i, "MOP"],
  [/香港|hong kong/i, "HKD"],
  [/中國|中国|china|上海|北京|廣州|广州|深圳|成都|西安|杭州/i, "CNY"],
  [/泰國|泰国|thailand|曼谷|bangkok|清邁|清迈|布吉|phuket/i, "THB"],
  [/新加坡|singapore/i, "SGD"],
  [/馬來西亞|马来西亚|malaysia|吉隆坡|檳城|槟城/i, "MYR"],
  [/越南|vietnam|河內|河内|胡志明|峴港|岘港/i, "VND"],
  [/菲律賓|菲律宾|philippines|馬尼拉|马尼拉|宿霧|宿务/i, "PHP"],
  [/印尼|indonesia|峇里|巴厘|bali|雅加達|雅加达/i, "IDR"],
  [/紐西蘭|新西兰|new zealand|奧克蘭|奥克兰|auckland|皇后鎮|皇后镇|queenstown|基督城|christchurch/i, "NZD"],
  [/澳洲|澳大利亚|australia|悉尼|sydney|墨爾本|墨尔本|melbourne/i, "AUD"],
  [/加拿大|canada|溫哥華|温哥华|vancouver|多倫多|多伦多|toronto/i, "CAD"],
  [/美國|美国|usa|united states|紐約|纽约|new york|洛杉磯|洛杉矶|夏威夷|hawaii/i, "USD"],
  [/英國|英国|united kingdom|\buk\b|倫敦|伦敦|london|蘇格蘭|苏格兰/i, "GBP"],
  [/瑞士|switzerland|蘇黎世|苏黎世|zurich/i, "CHF"],
  [/法國|法国|france|巴黎|paris|德國|德国|germany|意大利|義大利|italy|西班牙|spain|荷蘭|荷兰|netherlands|奧地利|奥地利|austria|希臘|希腊|greece|葡萄牙|portugal|歐洲|欧洲|europe/i, "EUR"],
];
export function guessFromPlace(text = "") {
  for (const [re, cur] of PLACES) if (re.test(text)) return cur;
  return "";
}

/** Most common currency on a given day's itinerary items (that day's country), else the trip's. */
export function dayCurrency(trip, date) {
  const counts = {};
  const day = activeVersion(trip)?.days?.find(d => d.date === date);
  for (const it of day?.items || []) {
    const c = (it.ticket?.currency || "").toUpperCase();
    if (valid(c)) counts[c] = (counts[c] || 0) + 1;
  }
  const best = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  return best || (valid(trip.currency) ? trip.currency : "") || guessFromPlace(`${trip.country || ""} ${trip.destination || ""}`);
}

/** Currencies that appear anywhere in this trip, most used first. */
export function tripCurrencies(trip) {
  const counts = {};
  const bump = c => { c = (c || "").toUpperCase(); if (valid(c)) counts[c] = (counts[c] || 0) + 1; };
  bump(trip.currency);
  for (const v of trip.versions || []) for (const d of v.days || []) for (const it of d.items || []) bump(it.ticket?.currency);
  for (const e of trip.expenses || []) bump(e.currency);
  const g = guessFromPlace(`${trip.country || ""} ${trip.destination || ""}`); if (g) bump(g);
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
}
