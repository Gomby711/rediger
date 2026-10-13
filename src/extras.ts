// Small hub motions. Each moves with transforms only and belongs to its own element, so none of them run into
// another or into the motions in motion.ts.
import { gsap } from "gsap";

/** The search field's magnifier gives a small nod as you type (at most a few times a second). */
function searchNod() {
  const q = document.getElementById("q");
  const glass = document.querySelector<HTMLElement>(".field > svg");
  if (!q || !glass) return;
  let last = 0;
  q.addEventListener("input", () => {
    const now = performance.now();
    if (now - last < 260) return;
    last = now;
    gsap.fromTo(glass, { rotate: 0, scale: 1 }, { keyframes: [{ rotate: -14, scale: 1.12, duration: 0.1 }, { rotate: 8, scale: 1, duration: 0.12 }, { rotate: 0, duration: 0.2 }], ease: "power2.out", transformOrigin: "50% 50%" });
  });
}

/** Section dividers: a glint runs once along the line under Create, Media and Office as each is reached. */
function dividerGlint() {
  const arm = () => document.querySelectorAll<HTMLElement>("#list .g-head:not([data-gl])").forEach((h) => {
    h.dataset.gl = "1";
    new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); h.classList.add("glint"); } }, { rootMargin: "0px 0px -15% 0px" }).observe(h);
  });
  arm();
  const list = document.getElementById("list");
  if (list) new MutationObserver(arm).observe(list, { childList: true });
}

/** Studio tabs: one underline in the chosen app's colour jumps to the new tab, stretching across like a drop of
 * liquid before it settles. */
function tabInk() {
  const bar = document.querySelector<HTMLElement>(".show-tabs");
  if (!bar) return;
  const ink = document.createElement("i");
  ink.className = "show-ink"; ink.setAttribute("aria-hidden", "true");
  bar.appendChild(ink);
  const box = (t: HTMLElement) => ({ x: t.offsetLeft + 14, y: t.offsetTop + t.offsetHeight + 6, w: t.offsetWidth - 28 });
  let cur: HTMLElement | null = null;
  const move = () => {
    const t = bar.querySelector<HTMLElement>('[role=tab][aria-selected="true"]');
    if (!t) { gsap.to(ink, { opacity: 0, duration: 0.2 }); cur = null; return; }
    const to = box(t);
    ink.style.setProperty("--c", getComputedStyle(t).getPropertyValue("--c"));
    if (!cur) { gsap.set(ink, { x: to.x, y: to.y, width: to.w }); gsap.to(ink, { opacity: 1, duration: 0.3 }); cur = t; return; }
    const from = box(cur);
    cur = t;
    const left = Math.min(from.x, to.x), right = Math.max(from.x + from.w, to.x + to.w);
    gsap.timeline({ overwrite: true })
      .set(ink, { y: to.y, opacity: 1 })
      .to(ink, { x: left, width: right - left, scaleY: 0.6, duration: 0.18, ease: "power2.in" })
      .to(ink, { x: to.x, width: to.w, scaleY: 1, duration: 0.42, ease: "elastic.out(1, 0.6)" });
  };
  new MutationObserver(move).observe(bar, { subtree: true, attributes: true, attributeFilter: ["aria-selected"] });
  addEventListener("resize", () => { cur = null; move(); });
  move();
}

/** Footer: the R mark draws its outline in one stroke, then fills, and its blue bar grows, when the footer is reached. */
function markDraw() {
  const svg = document.querySelector<SVGElement>(".mark-draw");
  if (!svg) return;
  svg.classList.add("armed");
  new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); svg.classList.add("go"); } }).observe(svg);
}

/** Your apps: tiles near the pointer rise toward it, the nearest most, like a dock. */
function tileLift() {
  const box = document.getElementById("pins");
  if (!box || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const zone = box.querySelector<HTMLElement>(".pn-row")!;
  addEventListener("pointermove", (e) => {
    const tiles = [...zone.querySelectorAll<HTMLElement>(".pn")];
    if (!tiles.length || box.hidden) return;
    const z = zone.getBoundingClientRect();
    const near = e.clientY > z.top - 90 && e.clientY < z.bottom + 60 && e.clientX > z.left - 90 && e.clientX < z.right + 90;
    zone.classList.toggle("lifting", near);
    tiles.forEach((t) => {
      const r = t.getBoundingClientRect(), d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      const k = near ? Math.max(0, 1 - d / 170) : 0;
      gsap.to(t, { y: -7 * k, duration: 0.35, ease: "power3.out", overwrite: "auto" });
      t.style.setProperty("--lift", k.toFixed(3));
    });
  }, { passive: true });
}

export function extras(reduced: boolean) {
  if (reduced) return;
  tileLift();
  searchNod();
  dividerGlint();
  tabInk();
  markDraw();
}
