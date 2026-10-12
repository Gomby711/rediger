/**
 * Theme wipe: a circle in the next theme's background colour grows out from the toggle until it covers the screen,
 * the theme switches underneath it, and the circle fades away. Transform and opacity only, so it stays smooth on
 * any device. With reduced motion the theme simply switches.
 */
export function irisTheme(from: HTMLElement, nextBg: string, flip: () => void, reduced: boolean) {
  if (reduced || !("animate" in document.body)) { flip(); return; }
  const r = from.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const S = 96; // a small circle scaled up: cheap to draw, naturally soft edge
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = `position:fixed;z-index:2147483646;pointer-events:none;border-radius:50%;left:${x - S / 2}px;top:${y - S / 2}px;width:${S}px;height:${S}px;background:${nextBg};transform:scale(.02)`;
  document.body.appendChild(el);
  const scale = (Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 24) * 2 / S;
  let flipped = false, done = false;
  const doFlip = () => { if (!flipped) { flipped = true; flip(); } };
  const finish = () => { if (!done) { done = true; el.remove(); } };
  el.animate([{ transform: "scale(0.02)" }, { transform: `scale(${scale})` }], { duration: 640, easing: "cubic-bezier(0.65, 0, 0.35, 1)", fill: "forwards" }).finished.then(() => {
    doFlip();
    // Let the new theme paint under the circle, then dissolve the circle.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: "ease-out", fill: "forwards" }).finished.then(finish, finish);
    }));
  }, () => { doFlip(); finish(); });
  setTimeout(() => { doFlip(); finish(); }, 2500);
}
