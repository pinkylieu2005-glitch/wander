// Hand-drawn style travel stickers (inline SVG), inspired by the Ref/Sticker set.
// Colours follow the palette: Midnight outline, Pine / Berry / Taupe / Mocha fills on Alpine Snow.
const O = `stroke="#2C3E50" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"`;

export const stickers = {
  suitcase: `<svg viewBox="0 0 100 100" class="sticker" aria-hidden="true">
    <rect x="18" y="30" width="64" height="52" rx="10" fill="#C2B7A9" ${O}/>
    <path d="M38 30v-8a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v8" fill="none" ${O}/>
    <path d="M34 30v52M66 30v52" ${O} fill="none"/>
    <circle cx="50" cy="56" r="8" fill="#FBFAF7" ${O}/><path d="M46 56h8" ${O}/>
    <rect x="70" y="40" width="9" height="7" rx="2" fill="#7C505D" ${O}/>
  </svg>`,
  plane: `<svg viewBox="0 0 100 100" class="sticker" aria-hidden="true">
    <path d="M14 56c18-4 50-14 66-20 6-2 10 2 6 6-10 8-34 22-56 28z" fill="#FBFAF7" ${O}/>
    <path d="M44 46 30 24h10l20 16M42 60l-6 18h9l12-20" fill="#1B3D32" ${O}/>
    <path d="M22 58l-8-14h7l9 10" fill="#7C505D" ${O}/>
    <circle cx="58" cy="50" r="2" fill="#2C3E50"/><circle cx="66" cy="47" r="2" fill="#2C3E50"/><circle cx="50" cy="53" r="2" fill="#2C3E50"/>
  </svg>`,
  ticket: `<svg viewBox="0 0 100 100" class="sticker" aria-hidden="true">
    <path d="M16 32h68v10a8 8 0 0 0 0 16v10H16V58a8 8 0 0 0 0-16z" fill="#7C505D" ${O}/>
    <path d="M66 34v32" stroke="#F6F4EF" stroke-width="2.4" stroke-dasharray="4 4"/>
    <path d="M28 46h26M28 54h18" stroke="#F6F4EF" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,
  camera: `<svg viewBox="0 0 100 100" class="sticker" aria-hidden="true">
    <rect x="14" y="32" width="72" height="46" rx="8" fill="#5A3F32" ${O}/>
    <rect x="22" y="26" width="16" height="8" rx="2" fill="#FBFAF7" ${O}/>
    <circle cx="52" cy="55" r="16" fill="#FBFAF7" ${O}/><circle cx="52" cy="55" r="8" fill="#2C3E50"/>
    <circle cx="76" cy="40" r="3" fill="#C2B7A9"/>
  </svg>`,
  map: `<svg viewBox="0 0 100 100" class="sticker" aria-hidden="true">
    <path d="M14 26l24-8 24 8 24-8v56l-24 8-24-8-24 8z" fill="#ECE7E0" ${O}/>
    <path d="M38 18v56M62 26v56" ${O}/>
    <path d="M20 54c8-6 14 4 22-2s12-10 20-4 12 2 18-4" fill="none" stroke="#1B3D32" stroke-width="4" stroke-linecap="round"/>
    <circle cx="70" cy="40" r="6" fill="#7C505D" ${O}/>
  </svg>`,
  scene: `<svg viewBox="0 0 120 100" class="sticker" aria-hidden="true">
    <circle cx="86" cy="26" r="12" fill="#C2B7A9"/>
    <path d="M6 80 40 34l20 24 14-14 40 36z" fill="#1B3D32" ${O}/>
    <path d="M40 34l8 10-6 4-6-6" fill="#F6F4EF" stroke="none"/>
    <path d="M24 82V62M24 62l-8 12h16z" fill="#5A3F32" ${O}/>
    <path d="M4 82h112" ${O}/>
  </svg>`,
  flower: `<svg viewBox="0 0 100 100" class="sticker" aria-hidden="true">
    <path d="M50 14c10 0 12 14 8 22 8-4 22-2 22 8s-14 12-22 8c4 8 2 22-8 22s-12-14-8-22c-8 4-22 2-22-8s14-12 22-8c-4-8-2-22 8-22z" fill="#7C505D"/>
    <circle cx="50" cy="44" r="6" fill="#F6F4EF"/>
  </svg>`,
};

/** Pick a stable sticker for a trip based on its id. */
export function tripSticker(id = "") {
  const keys = ["suitcase", "plane", "map", "camera", "ticket", "scene"];
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return stickers[keys[h % keys.length]];
}

export const typeIcon = { sight: "📍", food: "🍜", stay: "🛏️", flight: "✈️", transport: "🚆", custom: "✨" };
export const typeName = { sight: "景點", food: "餐廳", stay: "住宿", flight: "航班", transport: "交通", custom: "即興" };
