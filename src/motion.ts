// Motion for the hub's home page, and the alternative home page looks offered for review.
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

export function motion(reduced: boolean) {
  if (reduced) return;
  headings();
  tilt();
  iconWave();
  tenets();
  footer();
}

// ---------- looks offered for review (?look=aurora | stage | editorial) ----------

export type Look = "aurora" | "stage" | "editorial";
const LOOKS: Look[] = ["aurora", "stage", "editorial"];

export function currentLook(): Look | null {
  const q = new URLSearchParams(location.search).get("look");
  return LOOKS.includes(q as Look) ? (q as Look) : null;
}

export function applyLook(reduced: boolean) {
  const look = currentLook();
  if (!look) return;
  document.documentElement.dataset.look = look;
  const hero = document.querySelector<HTMLElement>(".hero")!;
  if (look === "aurora") {
    // Soft light in the apps' own colours drifts behind the icons. Each glow is drawn once, blurred, then only moved.
    const sky = document.createElement("div");
    sky.className = "aurora"; sky.setAttribute("aria-hidden", "true");
    const cols = ["#7b2fd1", "#2f6fb5", "#e8590c", "#2f8f5b", "#b5457f"];
    sky.innerHTML = cols.map((c, i) => `<i style="--c:${c};--i:${i}"></i>`).join("");
    hero.prepend(sky);
  }
  if (look === "stage") {
    // Centre stage: the headline in the middle and the fourteen apps in a dock below it, which magnifies under the pointer.
    const art = hero.querySelector<HTMLElement>(".hero-art")!;
    const dock = document.createElement("div");
    dock.className = "dock"; dock.setAttribute("aria-hidden", "true");
    const order = ["Create", "Media", "Office"].flatMap((g) => APPS.filter((a) => a.group === g));
    dock.innerHTML = order.map((a, i) => `${i && order[i - 1].group !== a.group ? `<span class="dk-sep"></span>` : ""}<img src="${art.querySelector<HTMLImageElement>(`img[data-name="${a.name}"]`)?.src}" alt="" data-name="${a.name}" style="--c:${a.color}">`).join("");
    hero.querySelector(".lede")!.after(dock);
    const icons = [...dock.querySelectorAll<HTMLElement>("img")];
    if (!reduced && fine()) {
      dock.addEventListener("pointermove", (e) => icons.forEach((im) => {
        const r = im.getBoundingClientRect(), d = Math.abs(e.clientX - (r.left + r.width / 2));
        const s = 1 + 0.42 * Math.max(0, 1 - d / 150);
        gsap.to(im, { scale: s, y: -(s - 1) * 22, duration: 0.25, ease: "power2.out", overwrite: "auto" });
      }));
      dock.addEventListener("pointerleave", () => gsap.to(icons, { scale: 1, y: 0, duration: 0.45, ease: "power3.out" }));
    }
    dock.addEventListener("click", (e) => {
      const im = (e.target as HTMLElement).closest<HTMLElement>("img");
      const twin = im && art.querySelector<HTMLElement>(`img[data-name="${im.dataset.name}"]`);
      twin?.click();
    });
    if (!reduced) gsap.fromTo(icons, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: "expo.out", stagger: 0.035, delay: 0.5, clearProps: "opacity" });
  }
  if (look === "editorial") {
    // A magazine contents page: every app numbered in two columns, its icon appearing beside the line under the pointer.
    const idx = document.createElement("ol");
    idx.className = "index";
    idx.innerHTML = APPS.map((a, i) => `<li style="--c:${a.color}"><a href="/${a.route}" data-route="${a.route}"><span class="ix-no">${String(i + 1).padStart(2, "0")}</span><span class="ix-name">${a.name}</span><span class="ix-kind">${a.kind}</span><img src="${hero.querySelector<HTMLImageElement>(`.hero-art img[data-name="${a.name}"]`)?.src}" alt="" width="28" height="28"></a></li>`).join("");
    hero.append(idx);
    idx.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a");
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      hero.querySelector<HTMLElement>(`.hero-art img[data-name="${APPS.find((x) => x.route === a.dataset.route)!.name}"]`)?.click();
    });
    if (!reduced) gsap.fromTo(idx.querySelectorAll("li"), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out", stagger: 0.03, delay: 0.4, clearProps: "transform,opacity" });
  }
}
