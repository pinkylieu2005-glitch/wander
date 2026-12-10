// Ticket stubs: colours, HTML card, barcode, and PNG export (single stub or a trip's long image).
import { urlFor } from "./images.js";

export const STUB_COLORS = {
  ivory: "#F3ECDF",    // 米白
  apricot: "#F1DAC6",  // 淺杏橘
  sage: "#DAE2D2",     // 鼠尾草綠
  haze: "#D7DFE8",     // 霧霾藍
  sakura: "#F0DCDD",   // 淺櫻粉
};
export const STAMP = "#A9583D";   // terracotta, muted to sit with the app palette
const INK = "#33302D";            // charcoal text on stubs

export const newSerial = () => String(Math.floor(10000000 + Math.random() * 89999999));
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmtStubDate = d => (d || "").replace(/-/g, " / ");

/** Bar widths (1–3 units) derived from the serial, so each stub has its own barcode. */
function bars(serial = "") {
  const out = [];
  for (const ch of (serial + "00000000").slice(0, 8)) {
    const n = +ch || 0;
    out.push(1 + (n % 3), 1 + ((n >> 1) % 2), 1 + ((n + 1) % 3), 1);
  }
  return out;
}
export function barcodeSVG(serial) {
  let x = 0, rects = "";
  bars(serial).forEach((w, i) => { if (i % 2 === 0) rects += `<rect x="${x}" width="${w}" height="20"/>`; x += w; });
  return `<svg class="stub-bar" viewBox="0 0 ${x} 20" preserveAspectRatio="none" aria-hidden="true">${rects}</svg>`;
}

const photoStyle = c => {
  const x = c?.x ?? 50, y = c?.y ?? 50, z = c?.z ?? 1;
  return `object-position:${x}% ${y}%;transform-origin:${x}% ${y}%;transform:scale(${z})`;
};

/** Ticket stub card. `src` is a ready image URL (preview); otherwise the photo is loaded via data-img. */
export function stubHTML(s, { src = "", placeholder = "🎫", attrs = "", cls = "" } = {}) {
  const img = s.imageUrl
    ? `<img alt="" draggable="false" ${src ? `src="${esc(src)}"` : `data-img="${esc(s.imageUrl)}"`} style="${photoStyle(s.crop)}">`
    : `<span class="stub-ph" aria-hidden="true">${placeholder}</span>`;
  return `<article class="stub ${cls}" style="--stub:${STUB_COLORS[s.colorTheme] || STUB_COLORS.ivory}" ${attrs}>
    <div class="stub-photo">${img}</div>
    <div class="stub-info">
      <p class="stub-kick">${esc(s.title)}</p>
      <h4 class="stub-city">${esc(s.city)}</h4>
      <p class="stub-date">${esc(fmtStubDate(s.date))}</p>
      <p class="stub-note">${esc(s.note)}</p>
      <p class="stub-no">NO. ${esc(s.serialNumber)}</p>
      ${barcodeSVG(s.serialNumber)}
    </div>
    <span class="stub-mark" aria-hidden="true"><b>WANDER</b><i>${esc((s.date || "").slice(2).replace(/-/g, "."))}</i></span>
  </article>`;
}

/* ================= PNG export ================= */
const FONT = `"Clash Display", Huninn, "Noto Sans SC", "PingFang TC", "Microsoft JhengHei", sans-serif`;
const loadImg = src => new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

function stubPath(ctx, x, y, w, h, r, cut, notch) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(cut - notch, y); ctx.arc(cut, y, notch, Math.PI, 0, true);
  ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(cut + notch, y + h); ctx.arc(cut, y + h, notch, 0, Math.PI, true);
  ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}
function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + "…").width > maxW) s = s.slice(0, -1);
  return s + "…";
}
function wrap(ctx, text, maxW, maxLines) {
  const lines = []; let line = "";
  for (const ch of [...(text || "")]) {
    if (ctx.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch; if (lines.length === maxLines) break; }
    else line += ch;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && lines.join("").length < [...(text || "")].length) lines[maxLines - 1] = fitText(ctx, lines[maxLines - 1] + "…", maxW);
  return lines;
}

/** Draw one stub at (x, y) with width w (height = w / 2.2). */
async function drawStub(ctx, s, x, y, w) {
  const h = w / 2.2, r = w * 0.025, split = x + w * 0.58, notch = w * 0.022;
  ctx.save();
  ctx.shadowColor = "rgba(44,62,80,.18)"; ctx.shadowBlur = w * 0.03; ctx.shadowOffsetY = w * 0.01;
  stubPath(ctx, x, y, w, h, r, split, notch);
  ctx.fillStyle = STUB_COLORS[s.colorTheme] || STUB_COLORS.ivory; ctx.fill();
  ctx.restore();

  // photo
  const pad = w * 0.022;
  const px = x + pad, py = y + pad, pw = split - x - pad * 2, ph = h - pad * 2;
  const img = await loadImg(await urlFor(s.imageUrl));
  ctx.save();
  ctx.beginPath(); ctx.roundRect(px, py, pw, ph, r * 0.7); ctx.clip();
  if (img) {
    const c = s.crop || {}, z = c.z || 1, fx = (c.x ?? 50) / 100, fy = (c.y ?? 50) / 100;
    const base = Math.max(pw / img.width, ph / img.height) * z;
    const dw = img.width * base, dh = img.height * base;
    // Same maths as CSS object-position + scale around that point.
    const ox = px + (pw - img.width * base / z) * fx, oy = py + (ph - img.height * base / z) * fy;
    const ax = px + pw * fx, ay = py + ph * fy;
    ctx.drawImage(img, ax - (ax - ox) * z, ay - (ay - oy) * z, dw, dh);
  } else {
    ctx.fillStyle = "rgba(44,62,80,.08)"; ctx.fillRect(px, py, pw, ph);
    ctx.font = `${h * 0.3}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("🎫", px + pw / 2, py + ph / 2);
  }
  ctx.restore();

  // tear line
  ctx.save();
  ctx.setLineDash([w * 0.012, w * 0.01]); ctx.strokeStyle = "rgba(51,48,45,.35)"; ctx.lineWidth = w * 0.003;
  ctx.beginPath(); ctx.moveTo(split, y + notch * 1.4); ctx.lineTo(split, y + h - notch * 1.4); ctx.stroke();
  ctx.restore();

  // text
  const tx = split + w * 0.035, tw = x + w - tx - w * 0.035;
  ctx.fillStyle = INK; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  let ty = y + h * 0.17;
  ctx.globalAlpha = .6; ctx.font = `500 ${w * 0.022}px ${FONT}`; ctx.fillText(fitText(ctx, s.title || "", tw), tx, ty);
  ctx.globalAlpha = 1; ty += h * 0.19;
  ctx.font = `600 ${w * 0.05}px ${FONT}`; ctx.fillText(fitText(ctx, (s.city || "").toUpperCase(), tw), tx, ty);
  ty += h * 0.12; ctx.font = `500 ${w * 0.024}px ${FONT}`; ctx.fillText(fmtStubDate(s.date), tx, ty);
  ty += h * 0.13; ctx.font = `400 ${w * 0.027}px ${FONT}`;
  for (const line of wrap(ctx, s.note || "", tw, 2)) { ctx.fillText(line, tx, ty); ty += h * 0.1; }
  ctx.font = `500 ${w * 0.021}px ${FONT}`; ctx.fillText(`NO. ${s.serialNumber || ""}`, tx, y + h * 0.78);
  let bx = tx; const unit = tw / bars(s.serialNumber).reduce((a, b) => a + b, 0);
  bars(s.serialNumber).forEach((bw, i) => { if (i % 2 === 0) ctx.fillRect(bx, y + h * 0.81, bw * unit, h * 0.11); bx += bw * unit; });

  // stamp
  const sx = x + w - w * 0.07, sy = y + h * 0.2, sr = w * 0.045;
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(-0.25);
  ctx.strokeStyle = STAMP; ctx.fillStyle = STAMP; ctx.globalAlpha = .8; ctx.lineWidth = w * 0.004;
  ctx.beginPath(); ctx.arc(0, 0, sr, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, sr * 0.8, 0, Math.PI * 2); ctx.stroke();
  ctx.font = `600 ${sr * 0.38}px ${FONT}`; ctx.textAlign = "center"; ctx.fillText("WANDER", 0, sr * 0.12);
  ctx.restore();
}

function paper(ctx, W, H) {
  ctx.fillStyle = "#F6F4EF"; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(44,62,80,.06)"; ctx.lineWidth = 1;
  for (let i = 0; i < W; i += 24) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, H); ctx.stroke(); }
  for (let j = 0; j < H; j += 24) { ctx.beginPath(); ctx.moveTo(0, j); ctx.lineTo(W, j); ctx.stroke(); }
}

/** PNG blob of one stub, or of several stubs stacked as a long image with a header. */
export async function stubsImage(list, { heading = "", sub = "" } = {}) {
  await document.fonts?.ready;
  const W = 1080, pad = 70, sw = W - pad * 2, sh = sw / 2.2, gap = 46;
  const head = heading ? 190 : 0;
  const H = head + pad * 2 + list.length * sh + (list.length - 1) * gap + (heading ? 60 : 0);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  paper(ctx, W, H);
  if (heading) {
    ctx.fillStyle = "#2C3E50"; ctx.font = `600 58px ${FONT}`; ctx.fillText(fitText(ctx, heading, sw), pad, pad + 70);
    ctx.fillStyle = "#5A3F32"; ctx.font = `400 30px ${FONT}`; ctx.fillText(sub, pad, pad + 122);
  }
  let y = pad + head;
  for (const s of list) { await drawStub(ctx, s, pad, y, sw); y += sh + gap; }
  if (heading) { ctx.fillStyle = "rgba(90,63,50,.55)"; ctx.font = `500 24px ${FONT}`; ctx.textAlign = "center"; ctx.fillText("Wander 行程手帳", W / 2, H - pad + 10); }
  return new Promise(r => c.toBlob(r, "image/png"));
}
