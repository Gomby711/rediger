// Hub additions: task shortcuts, "opens instantly" marks, the on-device storage note, and a set of small motions.
// Every motion here moves with transforms and opacity only and each one belongs to a different part of the page, so
// none of them run into another or into the motions in motion.ts.
import { gsap } from "gsap";
import { APPS } from "./apps";

const iconUrl = (route: string) => `/icons/${route}.svg`;
const onView = (el: Element, fn: () => void, margin = "0px 0px -10% 0px") =>
  new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); fn(); } }, { rootMargin: margin }).observe(el);

// ---------- Start something: tasks, not product names ----------
const TASKS: [string, string][] = [
  ["Edit a photo", "photo-studio"], ["Design a logo", "vector-studio"], ["Develop raw photos", "light-table"],
  ["Cut a video", "video-editor"], ["Animate a title", "motion-graphics"], ["Record a podcast", "audio-editor"],
  ["Write a report", "documents"], ["Crunch numbers", "spreadsheets"], ["Build a deck", "presentations"],
  ["Sign a PDF", "pdf-editor"], ["Shrink files", "compressor"], ["Pick a palette", "colour-studio"],
];

export function startHtml() {
  return `<section class="start" aria-labelledby="start-h"><p class="st-h" id="start-h">Start something</p><div class="st-row">${TASKS.map(([t, r]) => {
    const a = APPS.find((x) => x.route === r)!;
    return `<a class="st" href="/${r}" style="--c:${a.color}" title="Opens ${a.name}"><img src="${iconUrl(r)}" alt="" width="22" height="22"><span>${t}</span></a>`;
  }).join("")}</div></section>`;
}

// ---------- Opens instantly ----------
// The browser is asked, without any download, whether an app's files are already saved on this device (from an
// earlier visit, or the warm-up when a card is hovered). Apps that are get a small mark on their card.
type Manifest = Record<string, { js: string | null; wasm: string | null }>;
let manifest: Manifest | null = null;
const ready = new Set<string>();
const checked = new Set<string>();

async function cached(url: string) {
  try { const r = await fetch(url, { cache: "only-if-cached", mode: "same-origin", credentials: "same-origin" }); return r.ok; } catch { return false; }
}

export async function checkReady(route?: string) {
  try { manifest ??= (await (await fetch("/apps.json", { credentials: "same-origin" })).json()) as Manifest; } catch { return; }
  const routes = route ? [route] : Object.keys(manifest!);
  await Promise.all(routes.map(async (r) => {
    if (ready.has(r) || (!route && checked.has(r))) return;
    checked.add(r);
    const m = manifest![r];
    const files = [m?.wasm, m?.js].filter(Boolean) as string[];
    if (files.length && (await Promise.all(files.map((f) => cached(`/${r}/app/${f}`)))).every(Boolean)) ready.add(r);
  }));
  markReady();
}

export function markReady() {
  document.querySelectorAll<HTMLElement>("#list .card").forEach((card) => {
    const r = card.dataset.route!;
    if (!ready.has(r) || card.querySelector(".rdy")) return;
    const tag = document.createElement("span");
    tag.className = "rdy"; tag.title = "Saved on this device, so it opens instantly";
    tag.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.2 1.5 3.5 9h4l-1 5.5L12.5 7h-4z"/></svg>Opens instantly`;
    card.querySelector(".c-title .kind")?.after(tag);
    gsap.fromTo(tag, { opacity: 0, y: 4 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out", clearProps: "transform,opacity" });
  });
}

// ---------- On this device: how much Rédiger keeps here ----------
export async function storageNote() {
  const el = document.getElementById("store");
  if (!el || !navigator.storage?.estimate) return;
  try {
    const { usage = 0 } = await navigator.storage.estimate();
    const mb = usage / 1e6;
    const size = mb < 1 ? `${Math.max(1, Math.round(usage / 1e3))} KB` : mb < 1000 ? `${Math.round(mb)} MB` : `${(mb / 1000).toFixed(1)} GB`;
    el.innerHTML = `<i></i><span><b>0 bytes</b> uploaded · <b>${size}</b> kept on this device for instant starts</span>`;
    el.hidden = false;
  } catch { /* storage estimate unavailable */ }
}

// ---------- motions ----------

/** 1. The formats band speeds up with the scroll, then eases back to its own pace. */
function marqueeBoost() {
  const rows = [...document.querySelectorAll<HTMLElement>(".fm-row")];
  if (!rows.length) return;
  const anims = () => rows.flatMap((r) => r.getAnimations());
  let last = scrollY, rate = 1, raf = 0;
  const tick = () => {
    rate += (1 - rate) * 0.06;
    anims().forEach((a) => { a.playbackRate = rate; });
    raf = Math.abs(rate - 1) > 0.01 ? requestAnimationFrame(tick) : 0;
  };
  addEventListener("scroll", () => {
    const v = Math.abs(scrollY - last); last = scrollY;
    rate = Math.min(6, Math.max(rate, 1 + v / 12));
    if (!raf) raf = requestAnimationFrame(tick);
  }, { passive: true });
}

/** 3. Each group's app count counts up when the group comes into view. */
function countUp() {
  const arm = () => document.querySelectorAll<HTMLElement>("#list .g-count > span:not([data-cu])").forEach((s) => {
    s.dataset.cu = "1";
    const m = /^(\d+)(.*)$/.exec(s.textContent ?? "");
    if (!m) return;
    const end = Number(m[1]), rest = m[2];
    s.textContent = `0${rest}`;
    onView(s, () => { const o = { v: 0 }; gsap.to(o, { v: end, duration: 0.7, ease: "power2.out", onUpdate: () => { s.textContent = `${Math.round(o.v)}${rest}`; } }); });
  });
  // The list may not be drawn yet: the first counts to appear count up; later ones (filters, searches) just show.
  let armed = false;
  const first = () => { if (!armed && document.querySelector("#list .g-count > span")) { armed = true; arm(); } };
  first();
  const list = document.getElementById("list");
  if (list) new MutationObserver(() => {
    if (!armed) { first(); return; }
    list.querySelectorAll<HTMLElement>(".g-count > span:not([data-cu])").forEach((s) => { s.dataset.cu = "1"; });
  }).observe(list, { childList: true });
}

/** 4. The Your apps tiles and the Start something chips come in one after another. */
function staggerIn() {
  const tiles = document.querySelectorAll("#pins:not([hidden]) .pn");
  if (tiles.length) gsap.fromTo(tiles, { opacity: 0, y: 10, scale: 0.92 }, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: "back.out(1.8)", stagger: 0.05, delay: 0.35, clearProps: "transform,opacity" });
  const st = document.querySelector(".start");
  if (st) {
    const chips = st.querySelectorAll(".st-h, .st");
    gsap.set(chips, { opacity: 0, y: 12 });
    onView(st, () => gsap.to(chips, { opacity: 1, y: 0, duration: 0.55, ease: "power3.out", stagger: 0.03, clearProps: "transform,opacity" }));
  }
}

/** 5. The studio window settles from a slight backward tilt to flat as it is scrolled into view. */
function studioSettle() {
  const stage = document.querySelector<HTMLElement>(".show-stage");
  if (!stage) return;
  stage.style.transformOrigin = "50% 100%";
  let raf = 0;
  const update = () => {
    raf = 0;
    const r = stage.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight * 0.7)));
    const e = 1 - Math.pow(1 - p, 3);
    stage.style.transform = `perspective(1400px) rotateX(${((1 - e) * 10).toFixed(2)}deg) scale(${(0.96 + 0.04 * e).toFixed(4)})`;
  };
  addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(update); }, { passive: true });
  update();
}

/** 6. The studio's preview tiles slide in from the right, one after another. */
function previewsIn() {
  const row = document.querySelector(".sm-row");
  if (!row) return;
  const tiles = row.querySelectorAll(".sm");
  gsap.set(tiles, { opacity: 0, x: 40 });
  onView(row, () => gsap.to(tiles, { opacity: 1, x: 0, duration: 0.7, ease: "expo.out", stagger: 0.06, clearProps: "transform,opacity" }));
}

/** 8. The search field's magnifier gives a small nod as you type (at most a few times a second). */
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

/** 9. Toasts spring up into place and show a thin line running down while they stay. */
function toastSpring() {
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => {
    if (!(n instanceof HTMLElement)) return;
    const box = n.classList.contains("toasts") ? n : null;
    const t = box ? box.querySelector<HTMLElement>(".toast") : n.classList.contains("toast") ? n : null;
    if (box) new MutationObserver((mm) => mm.forEach((x) => x.addedNodes.forEach((y) => y instanceof HTMLElement && y.classList.contains("toast") && spring(y)))).observe(box, { childList: true });
    if (t) spring(t);
  }))).observe(document.body, { childList: true });
  const spring = (t: HTMLElement) => {
    if (t.dataset.sp) return;
    t.dataset.sp = "1";
    const line = document.createElement("i");
    line.className = "toast-line"; t.appendChild(line);
    gsap.fromTo(t, { y: 18, scale: 0.94 }, { y: 0, scale: 1, duration: 0.6, ease: "back.out(2.2)", clearProps: "transform" });
    gsap.fromTo(line, { scaleX: 1 }, { scaleX: 0, duration: 2.2, ease: "none" });
  };
}

export function extras(reduced: boolean) {
  storageNote();
  checkReady();
  if (reduced) return;
  marqueeBoost();
  countUp();
  staggerIn();
  studioSettle();
  previewsIn();
  searchNod();
  toastSpring();
}
