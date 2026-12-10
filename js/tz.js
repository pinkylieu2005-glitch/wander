import { t, intlLocale } from "./i18n.js";

// Time-zone helpers. Every itinerary time is stored as a wall-clock time
// ("YYYY-MM-DD" + "HH:MM") in the DESTINATION's IANA zone, and shown that way.

export function isValidTz(tz) {
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
}

export const deviceTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Offset of `tz` from UTC in minutes at the given instant. */
export function offsetMinutes(tz, date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(date).map(p => [p.type, p.value])
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** Convert a wall-clock time in `tz` to a real Date (UTC instant). */
export function wallToDate(dateStr, timeStr, tz) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = (timeStr || "00:00").split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let off = offsetMinutes(tz, new Date(guess));
  let t = guess - off * 60000;
  const off2 = offsetMinutes(tz, new Date(t)); // handle DST edges
  if (off2 !== off) t = guess - off2 * 60000;
  return new Date(t);
}

/** Format an instant as wall-clock in `tz`. */
export function fmtTime(date, tz) {
  return new Intl.DateTimeFormat("zh-HK", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}
export function fmtDateTime(date, tz) {
  return new Intl.DateTimeFormat(intlLocale(), {
    timeZone: tz, month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(date);
}

/** Short zone label like "GMT+9". */
export function tzLabel(tz, date = new Date()) {
  const off = offsetMinutes(tz, date);
  const sign = off >= 0 ? "+" : "-";
  const a = Math.abs(off);
  return `GMT${sign}${Math.floor(a / 60)}${a % 60 ? ":" + String(a % 60).padStart(2, "0") : ""}`;
}

/** Human description of difference between destination and this device. */
export function diffText(destTz) {
  const diff = offsetMinutes(destTz) - offsetMinutes(deviceTz());
  if (diff === 0) return t("tz_same");
  const h = Math.abs(diff) / 60;
  const n = Number.isInteger(h) ? h : h.toFixed(1);
  return t(diff > 0 ? "tz_ahead" : "tz_behind", { n });
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function dayLabel(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const d0 = new Date(Date.UTC(y, m - 1, d));
  const wd = t("weekdays")[d0.getUTCDay()];
  return { md: `${m}/${d}`, wd };
}

export function addMinutes(timeStr, mins) {
  const [h, m] = timeStr.split(":").map(Number);
  let total = h * 60 + m + mins;
  total = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function minutesText(min) {
  if (min == null || isNaN(min)) return "";
  if (min < 60) return t("min", { n: Math.round(min) });
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return m ? t("hrmin", { h, m }) : t("hr", { h });
}
