// Interaction effects.
// 01 Liquid highlight pill for the tab bar.
// 02 Cursor-following light + tilt on frosted cards.

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function moveTabPill(pill, target, { instant = false } = {}) {
  if (!pill || !target) return;
  // offsetLeft is relative to the tab bar (the positioned parent), same box the pill uses.
  const left = target.offsetLeft, width = target.offsetWidth;
  if (instant || reduced() || !pill.dataset.ready) {
    pill.className = "tab-pill";
    pill.style.left = left + "px"; pill.style.width = width + "px";
    pill.dataset.ready = "1";
    return;
  }
  const curL = parseFloat(pill.style.left) || 0, curW = parseFloat(pill.style.width) || width;
  // Stretch: cover from the old position to the new one, then spring into place.
  const minL = Math.min(curL, left), maxR = Math.max(curL + curW, left + width);
  pill.className = "tab-pill moving";
  pill.style.left = minL + "px"; pill.style.width = (maxR - minL) + "px";
  clearTimeout(pill._t);
  pill._t = setTimeout(() => {
    pill.className = "tab-pill settle";
    pill.style.left = left + "px"; pill.style.width = width + "px";
  }, 190);
}

export function attachGlow(root = document) {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches || reduced()) return;
  root.querySelectorAll(".card.glow:not([data-glow])").forEach(card => {
    card.dataset.glow = "1";
    card.addEventListener("pointermove", e => {
      const r = card.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      card.style.setProperty("--mx", x + "px");
      card.style.setProperty("--my", y + "px");
      card.style.setProperty("--ry", ((x / r.width) - .5) * 6 + "deg");
      card.style.setProperty("--rx", (.5 - (y / r.height)) * 6 + "deg");
      card.classList.add("hot");
    });
    card.addEventListener("pointerleave", () => {
      card.classList.remove("hot");
      card.style.setProperty("--rx", "0deg");
      card.style.setProperty("--ry", "0deg");
    });
  });
}
