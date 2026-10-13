// Motion for the hub's home page.
// Everything here moves with transforms and opacity only, so it runs on the compositor and never repaints the page.
import { gsap } from "gsap";
import { APPS } from "./apps";

const fine = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

/** Splits an element's text into words (and optionally characters) inside clipped boxes, ready to rise into view. */
function split(el: HTMLElement, chars: boolean) {
  if (el.dataset.split) return [...el.querySelectorAll<HTMLElement>(".mv-in")];
  el.dataset.split = "1";
  const walk = (node: Node) => {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        for (const part of (n.textContent ?? "").split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { frag.append(part); continue; }
          const box = document.createElement("span");
          box.className = "mv-w";
          if (chars) for (const c of part) { const s = document.createElement("span"); s.className = "mv-in"; s.textContent = c; box.append(s); }
          else { const s = document.createElement("span"); s.className = "mv-in"; s.textContent = part; box.append(s); }
          frag.append(box);
        }
        n.replaceWith(frag);
      } else if (n.nodeType === Node.ELEMENT_NODE) walk(n);
    }
  };
  walk(el);
  return [...el.querySelectorAll<HTMLElement>(".mv-in")];
}

/** Runs `fn` the first time `el` comes into view. */
function onView(el: Element, fn: () => void, margin = "0px 0px -12% 0px") {
  new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); fn(); } }, { rootMargin: margin }).observe(el);
}

/** Section headings rise in letter by letter, and the studio heading word by word, as they are scrolled to. */
function headings() {
  const heads = () => document.querySelectorAll<HTMLElement>(".g-head h2:not([data-split])");
  const arm = () => heads().forEach((h) => {
    const parts = split(h, true);
    gsap.set(parts, { yPercent: 110 });
    onView(h, () => gsap.to(parts, { yPercent: 0, duration: 0.9, ease: "expo.out", stagger: 0.035 }));
  });
  arm();
  // The list is re-rendered by filters and searches; new headings arrive already in place.
  new MutationObserver(() => heads().forEach((h) => { split(h, true); })).observe(document.getElementById("list") ?? document.body, { childList: true });
  const show = document.querySelector<HTMLElement>(".show-head h2");
  if (show) {
    const parts = split(show, false);
    gsap.set(parts, { yPercent: 110, rotate: 4 });
    onView(show, () => gsap.to(parts, { yPercent: 0, rotate: 0, duration: 1.1, ease: "expo.out", stagger: 0.08 }));
  }
}

/** Cards lean a few degrees toward the pointer, like a card held up to the light. */
function tilt() {
  if (!fine()) return;
  const list = document.getElementById("list");
  if (!list) return;
  let cur: HTMLElement | null = null;
  list.addEventListener("pointermove", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(".card");
    if (card !== cur && cur) settle(cur);
    cur = card;
    if (!card) return;
    card.classList.add("tilting");
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    gsap.to(card, { rotateY: x * 4, rotateX: -y * 4, y: -2, transformPerspective: 900, duration: 0.5, ease: "power3.out", overwrite: "auto" });
  });
  // While it leans, the card's own CSS transition on transform stands aside so the two never pull against each other.
  const settle = (c: HTMLElement) => gsap.to(c, { rotateX: 0, rotateY: 0, y: 0, duration: 0.6, ease: "power3.out", overwrite: "auto", onComplete: () => { gsap.set(c, { clearProps: "transform" }); c.classList.remove("tilting"); } });
  list.addEventListener("pointerleave", () => { if (cur) settle(cur); cur = null; });
}

/** Now and then a wave runs across the hero's icons, each lifting a little in turn, diagonally from the top left. */
function iconWave() {
  const art = document.querySelector<HTMLElement>(".hero-art");
  if (!art) return;
  const icons = [...art.querySelectorAll<HTMLElement>("img")];
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(art);
  const wave = () => {
    if (!visible || document.hidden || art.classList.contains("focus")) return;
    const a = art.getBoundingClientRect();
    const d = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return (r.left - a.left + r.top - a.top) / 900; };
    icons.forEach((im) => gsap.fromTo(im, { y: 0 }, { y: -7, duration: 0.45, ease: "sine.out", yoyo: true, repeat: 1, delay: d(im), overwrite: "auto" }));
  };
  setTimeout(wave, 2600);
  setInterval(wave, 9000);
}

/** The three ideas under the studio: their rules draw across and their numbers count up as they come into view. */
function tenets() {
  const t = document.querySelector<HTMLElement>(".tenets");
  if (!t) return;
  t.classList.add("mv-tenets");
  onView(t, () => {
    t.classList.add("on");
    t.querySelectorAll<HTMLElement>(".tn-no").forEach((n, i) => {
      const end = Number(n.textContent);
      const o = { v: 0 };
      gsap.to(o, { v: end, duration: 0.8, delay: 0.2 + i * 0.12, ease: "power2.out", onUpdate: () => { n.textContent = String(Math.round(o.v)).padStart(2, "0"); } });
    });
  });
}

/** The footer's mark draws itself in when the page is scrolled to the end. */
function footer() {
  const f = document.querySelector<HTMLElement>("footer");
  if (!f) return;
  gsap.set(f.children, { opacity: 0, y: 12 });
  onView(f, () => gsap.to(f.children, { opacity: 1, y: 0, duration: 0.8, ease: "power3.out", stagger: 0.08, clearProps: "transform,opacity" }), "0px");
}

/** Peek: rest the pointer on a card and a small glass window rises beside it with a real screen from that app, then
 * drifts after the pointer. It leaves when the pointer leaves the card, or the card is opened. */
function peek() {
  const list = document.getElementById("list");
  if (!list || !fine()) return;
  const el = document.createElement("div");
  el.className = "peek"; el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<div class="pk-bar"><i></i><i></i><i></i><img alt="" width="14" height="14"><b></b></div><div class="pk-view"><img alt="" width="1440" height="900" decoding="async"></div>`;
  document.body.appendChild(el);
  const [icon, shot] = [...el.querySelectorAll<HTMLImageElement>("img")], name = el.querySelector("b")!;
  const W = 360, H = 252, GAP = 22;
  const toX = gsap.quickTo(el, "x", { duration: 0.55, ease: "power3.out" }), toY = gsap.quickTo(el, "y", { duration: 0.55, ease: "power3.out" });
  let card: HTMLElement | null = null, timer = 0, shown = false, px = 0, py = 0;
  const place = (snap: boolean) => {
    // Beside the pointer, on whichever side has room, kept inside the window.
    let x = px + GAP, y = py + GAP;
    if (x + W > innerWidth - 12) x = px - GAP - W;
    if (y + H > innerHeight - 12) y = py - GAP - H;
    y = Math.max(12, y);
    if (snap) gsap.set(el, { x, y }); else { toX(x); toY(y); }
  };
  const hide = () => {
    clearTimeout(timer);
    if (!shown) return;
    shown = false;
    gsap.to(el, { opacity: 0, scale: 0.94, duration: 0.2, ease: "power2.in", overwrite: "auto" });
  };
  const show = () => {
    if (!card || document.documentElement.classList.contains("dt-open") || innerWidth <= 1020) return;
    const a = APPS.find((x) => x.route === card!.dataset.route);
    if (!a) return;
    icon.src = card.querySelector<HTMLImageElement>(".c-head img")?.src ?? "";
    name.textContent = a.name;
    el.style.setProperty("--c", a.color);
    shot.src = `/showcase/${a.route}.webp`;
    shown = true;
    place(true);
    gsap.fromTo(el, { opacity: 0, scale: 0.9, transformOrigin: px + GAP + W > innerWidth - 12 ? "100% 0%" : "0% 0%" }, { opacity: 1, scale: 1, duration: 0.45, ease: "expo.out", overwrite: "auto" });
  };
  list.addEventListener("pointermove", (e) => {
    px = e.clientX; py = e.clientY;
    const c = (e.target as HTMLElement).closest<HTMLElement>(".card");
    if (c !== card) { hide(); card = c; if (c) timer = window.setTimeout(show, 650); return; }
    if (shown) place(false);
  });
  list.addEventListener("pointerleave", () => { hide(); card = null; });
  addEventListener("pointerdown", hide, true);
  addEventListener("scroll", () => { if (shown) hide(); }, { passive: true });
  // Fetch the screens ahead, once the page has settled, so a peek never waits on its picture.
  setTimeout(() => APPS.forEach((a) => { new Image().src = `/showcase/${a.route}.webp`; }), 4000);
}

export function motion(reduced: boolean) {
  if (reduced) return;
  peek();
  headings();
  tilt();
  iconWave();
  tenets();
  footer();
}
