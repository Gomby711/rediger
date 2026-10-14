import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import { gsap } from "gsap";
import { Flip } from "gsap/Flip";
import caretSvg from "@phosphor-icons/core/assets/regular/caret-down.svg?raw";
import upSvg from "@phosphor-icons/core/assets/regular/arrow-up.svg?raw";
import arrowSvg from "@phosphor-icons/core/assets/regular/arrow-up-right.svg?raw";
import searchSvg from "@phosphor-icons/core/assets/regular/magnifying-glass.svg?raw";
import sunSvg from "@phosphor-icons/core/assets/regular/sun.svg?raw";
import moonSvg from "@phosphor-icons/core/assets/regular/moon.svg?raw";
import commandSvg from "@phosphor-icons/core/assets/regular/command.svg?raw";
import signOutSvg from "@phosphor-icons/core/assets/regular/sign-out.svg?raw";
import checkSvg from "@phosphor-icons/core/assets/regular/check-circle.svg?raw";
import closeSvg from "@phosphor-icons/core/assets/regular/x.svg?raw";
import pinSvg from "@phosphor-icons/core/assets/regular/push-pin.svg?raw";
import compareSvg from "@phosphor-icons/core/assets/regular/square-split-horizontal.svg?raw";
import folderOpenSvg from "@phosphor-icons/core/assets/regular/folder-open.svg?raw";
import pinFillSvg from "@phosphor-icons/core/assets/fill/push-pin-fill.svg?raw";
import { APPS, type App } from "./apps";
import { VERSION } from "./version";
import { irisTheme } from "./iris";
import { motion } from "./motion";
import { extras } from "./extras";
import { appsFor, extOf, KNOWN } from "./opens";
import { DETAILS } from "./details";
import { curvedReel } from "./reel";
import fileSvg from "@phosphor-icons/core/assets/regular/file-magnifying-glass.svg?raw";
import cardsSvg from "@phosphor-icons/core/assets/regular/squares-four.svg?raw";
import iconsSvg from "@phosphor-icons/core/assets/regular/dots-nine.svg?raw";
import sparkleSvg from "@phosphor-icons/core/assets/regular/sparkle.svg?raw";
import bookSvg from "@phosphor-icons/core/assets/regular/book-open-text.svg?raw";
import LESSONS from "./lessons-index.json";

gsap.registerPlugin(Flip);
const root = document.getElementById("app")!;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const icon = (svg: string) => svg.replace("<svg", '<svg class="i" aria-hidden="true"');

// ---------- theme: follows the system until the user picks one ----------
const THEME_KEY = "rediger-theme";
const isLight = () => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "light";
try { const t = localStorage.getItem(THEME_KEY); if (t) document.documentElement.dataset.theme = t; } catch { /* system theme */ }

// ---------- boot (once per session): the app icons settle into a row ----------
const BOOT_KEY = "rediger-booted";
// Plays on the first visit of a session and on every refresh (desktop reload or phone pull-to-refresh), so a refreshed
// page always shows its own loading screen. Coming back from an app with the back link does not replay it.
const isRefresh = () => { try { return (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload"; } catch { return false; } };
const shouldBoot = () => { try { return isRefresh() || !sessionStorage.getItem(BOOT_KEY); } catch { return true; } };

// Every app icon is built into the hub itself (a few KB), so the loading animation never waits on the network: a
// newly added app's icon would otherwise still be downloading when its tile is due to appear on a first visit.
const ICON_SVG = import.meta.glob("../public/icons/*.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const iconUrl = (route: string) => {
  const svg = ICON_SVG[`../public/icons/${route}.svg`];
  return svg ? `data:image/svg+xml,${encodeURIComponent(svg)}` : `/icons/${route}.svg`;
};

function playBoot(done: () => void) {
  try { sessionStorage.setItem(BOOT_KEY, "1"); } catch { /* replay next load is fine */ }
  if (reduced) { done(); return; }
  const boot = document.createElement("div");
  boot.id = "boot";
  boot.innerHTML = `<div class="stage">
    <div class="tiles">${APPS.map((a) => `<div class="cell">
      <svg class="ol" viewBox="0 0 100 100" aria-hidden="true"><rect x="1" y="1" width="98" height="98" rx="22" pathLength="1"/></svg>
      <img class="tile" alt="" src="${iconUrl(a.route)}"></div>`).join("")}</div>
    <div class="word">Rédiger</div>
    <div class="bar"><i></i></div></div>`;
  document.body.appendChild(boot);
  // Hairline trace on the same 1.4 second timeline as every app's loading screen. Four beats, one after another:
  //   0.00 to 0.45  thin outlines draw each tile          0.45 to 0.90  the outlines give way to the app icons
  //   0.90 to 1.15  the name and a hairline appear         1.15 to 1.40  the screen lifts away
  // The hub is mounted underneath as the boot screen starts to lift, so its entrance plays through the fade (no blank gap).
  // Start once every icon is decoded (they are inline, so this takes a few milliseconds; never more than 400).
  const tl = gsap.timeline({ paused: true, onComplete: () => boot.remove() });
  const ready = Promise.all([...boot.querySelectorAll<HTMLImageElement>(".tile")].map((i) => i.decode().catch(() => {})));
  void Promise.race([ready, new Promise((r) => setTimeout(r, 400))]).then(() => tl.play());
  tl.call(done, undefined, 1.15);
  tl.to("#boot .ol rect", { strokeDashoffset: 0, duration: 0.22, ease: "power2.inOut", stagger: 0.025 }, 0)
    .to("#boot .tile", { opacity: 1, duration: 0.2, ease: "power1.out", stagger: 0.025 }, 0.45)
    .to("#boot .ol", { opacity: 0, duration: 0.2, ease: "power1.out", stagger: 0.025 }, 0.45)
    .to("#boot .word", { opacity: 1, duration: 0.25, ease: "power1.out" }, 0.9)
    .to("#boot .bar", { opacity: 1, duration: 0.25 }, 0.9)
    .to("#boot .bar i", { scaleX: 1, duration: 0.25, ease: "power1.out" }, 0.9)
    .to(boot, { opacity: 0, duration: 0.25, ease: "power1.inOut" }, 1.15);
}

// ---------- warm an app's files while the pointer is over its card, so opening it is nearly instant ----------
type Manifest = Record<string, { js: string | null; wasm: string | null }>;
let manifest: Manifest | null = null;
const warmed = new Set<string>();
let warming = Promise.resolve();
// One app at a time, read straight through and thrown away: the browser keeps the files in its cache for the app, and
// the page neither holds tens of megabytes in memory nor runs several downloads at once against the pictures it shows.
async function warm(route: string) {
  if (warmed.has(route) || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  warmed.add(route);
  warming = warming.then(async () => {
    try {
      manifest ??= (await (await fetch("/apps.json", { credentials: "same-origin" })).json()) as Manifest;
      const m = manifest[route];
      if (!m) return;
      for (const f of [m.js, m.wasm]) if (f) await fetch(`/${route}/app/${f}`, { credentials: "same-origin" }).then((r) => r.body?.pipeTo(new WritableStream())).catch(() => {});
    } catch { warmed.delete(route); }
  });
  return warming;
}

// ---------- hub ----------
const GROUPS = {
  Create: "Images, photographs, illustration and printed pages.",
  Media: "Moving pictures and sound.",
  Office: "Documents, numbers, slides and PDF.",
} as const;
type Group = keyof typeof GROUPS;
const pad = (n: number) => String(n).padStart(2, "0");
// Each word of the headline sits in its own clipped line so it can rise into place.
const words = (t: string) => t.split(" ").map((w) => `<span class="w"><span>${w}</span></span>`).join(" ");

// Words that match the search are marked in the card, so it is clear why each card is shown.
const hl = (text: string, needle: string) => {
  if (!needle) return text;
  const i = text.toLowerCase().indexOf(needle);
  return i < 0 ? text : `${text.slice(0, i)}<mark>${text.slice(i, i + needle.length)}</mark>${text.slice(i + needle.length)}`;
};

// Pinned apps, kept on this device: a copy of each app's icon sits in a "Your apps" row above the list.
const PINS_KEY = "rediger-pins";
const pins = (): string[] => { try { const v = JSON.parse(localStorage.getItem(PINS_KEY) ?? "[]"); return Array.isArray(v) ? v.filter((r) => APPS.some((a) => a.route === r)) : []; } catch { return []; } };
const setPins = (v: string[]) => { try { localStorage.setItem(PINS_KEY, JSON.stringify(v)); } catch { /* storage blocked */ } };

// The visitor's own device, named in the headline: "never leaves your Mac." Falls back to "your device."
function deviceName() {
  const ua = navigator.userAgent, touch = navigator.maxTouchPoints > 1;
  const plat = ((navigator as Navigator & { userAgentData?: { platform?: string; mobile?: boolean } }).userAgentData?.platform ?? navigator.platform ?? "").toLowerCase();
  if (/ipad/i.test(ua) || (/macintosh/i.test(ua) && touch)) return "iPad";
  if (/iphone|ipod/i.test(ua)) return "iPhone";
  if (/android/i.test(ua)) return /mobile/i.test(ua) ? "phone" : "tablet";
  if (/cros/i.test(ua) || plat.includes("chrome os")) return "Chromebook";
  if (plat.startsWith("mac") || /macintosh|mac os x/i.test(ua)) return "Mac";
  if (plat.startsWith("win") || /windows/i.test(ua)) return "PC";
  if (plat.includes("linux") || /linux/i.test(ua)) return "computer";
  return "device";
}

// The newest apps wear a small "New" badge until they have been opened on this device.
const NEW_APPS = ["interface-studio", "idea-board", "frame-grabber", "font-finder", "video-links", "file-converter", "design-guide"];
const SEEN_KEY = "rediger-seen";
const seen = (): string[] => { try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const isNew = (route: string) => NEW_APPS.includes(route) && !seen().includes(route);
function markSeen(route: string) {
  if (!NEW_APPS.includes(route) || seen().includes(route)) return;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen(), route])); } catch { /* storage blocked */ }
}

// The compact view: every app as an icon tile that opens it in one click.
const VIEW_KEY = "rediger-view";
const getView = (): "cards" | "icons" => { try { return localStorage.getItem(VIEW_KEY) === "icons" ? "icons" : "cards"; } catch { return "cards"; } };
function tileHtml(a: App, needle = "") {
  return `<a class="tl" data-route="${a.route}" data-flip-id="${a.route}" href="/${a.route}" style="--c:${a.color}" title="Open ${a.name}">
    <span class="tl-ic"><img src="${iconUrl(a.route)}" alt="" width="64" height="64">${isNew(a.route) ? `<i class="tl-new" aria-label="New"></i>` : ""}</span>
    <b>${hl(a.name, needle)}</b><span>${hl(a.kind, needle)}</span></a>`;
}

function cardHtml(a: App, needle = "") {
  const n = APPS.indexOf(a) + 1;
  const pinned = pins().includes(a.route);
  return `<a class="card" data-route="${a.route}" data-flip-id="${a.route}" href="/${a.route}" style="--c:${a.color}" aria-label="${a.name}: details and launch">
    <div class="c-head">
      <span class="c-ic"><img src="${iconUrl(a.route)}" alt="" width="56" height="56"></span>
      <button class="c-cmp" type="button" aria-pressed="false" aria-label="Compare ${a.name}" title="Compare with another app">${icon(compareSvg)}</button>
      <button class="c-pin${pinned ? " on" : ""}" type="button" aria-pressed="${pinned}" aria-label="${pinned ? "Unpin" : "Pin"} ${a.name}" title="${pinned ? "Unpin" : "Pin to Your apps"}">${icon(pinned ? pinFillSvg : pinSvg)}</button>
      ${isNew(a.route) ? `<span class="c-new">New</span>` : ""}<span class="c-no">${pad(n)}</span>
      <span class="c-go" title="Launch ${a.name}" aria-hidden="true"><i>${icon(arrowSvg)}</i><i>${icon(arrowSvg)}</i></span>
    </div>
    <div class="c-title"><h3 class="name">${hl(a.name, needle)}</h3><p class="kind"><b class="k">${hl(a.kind, needle)}</b>${a.slug === "imagetopdf" ? "" : `<span>Like ${hl(a.like, needle)}</span>`}</p></div>
    <p class="desc">${hl(a.desc, needle)}</p>
    <ul class="feat">${a.features.map((f) => `<li>${hl(f, needle)}</li>`).join("")}</ul></a>`;
}

// Keys typed into a field, or with a dialog open, belong to that field or dialog.
const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement;
  return t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !!document.querySelector(".palette-backdrop, .keys-sheet");
};

// Every shortcut on one sheet.
function openKeys() {
  if (document.querySelector(".keys-sheet")) return;
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
  const rows: [string[], string][] = [[[mod, "K"], "Quick open"], [["/"], "Search apps"], [["1"], "Show all apps"], [["2"], "Create apps"], [["3"], "Media apps"], [["4"], "Office apps"],
    [["I"], "Details of the focused app"], [["T"], "Switch light and dark"], [["Esc"], "Clear search or close"], [["?"], "This sheet"]];
  const el = document.createElement("div");
  el.className = "palette-backdrop keys-sheet";
  el.innerHTML = `<div class="palette-card ks" role="dialog" aria-label="Keyboard shortcuts">
    <div class="ks-head"><h3>Keyboard shortcuts</h3><button class="palette-x" type="button" aria-label="Close">${icon(closeSvg)}</button></div>
    <dl class="ks-list">${rows.map(([k, d]) => `<div><dt>${k.map((x) => `<kbd>${x}</kbd>`).join("")}</dt><dd>${d}</dd></div>`).join("")}</dl>
    <p class="ks-note">Drop a file anywhere on the page to see which app opens it.</p></div>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); removeEventListener("keydown", onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "?") { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener("keydown", onKey, true);
  el.addEventListener("click", (e) => { if (e.target === el) close(); });
  el.querySelector<HTMLButtonElement>(".palette-x")!.addEventListener("click", close);
  el.querySelector<HTMLButtonElement>(".palette-x")!.focus();
  if (!reduced) gsap.fromTo(el.querySelectorAll(".ks-list > div"), { opacity: 0, x: -8 }, { opacity: 1, x: 0, duration: 0.4, ease: "power3.out", stagger: 0.03, delay: 0.05, clearProps: "transform,opacity" });
}

// Ready on this device: what the browser offers the apps, checked here and never sent anywhere.
async function readiness() {
  const btn = document.getElementById("ready")!, panel = document.getElementById("ready-p")!;
  const label = btn.querySelector(".rd-t")!;
  // A tiny module using one SIMD instruction: it validates only where WebAssembly SIMD is available.
  const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  const nav = navigator as Navigator & { gpu?: unknown; deviceMemory?: number };
  let gl2 = false;
  try { gl2 = !!document.createElement("canvas").getContext("webgl2"); } catch { /* no GPU canvas */ }
  let free = "";
  try { const est = await navigator.storage?.estimate?.(); if (est?.quota) free = fmtSize(Math.max(0, est.quota - (est.usage ?? 0))); } catch { /* storage hidden */ }
  const checks: [boolean, string, string][] = [
    [true, `${navigator.hardwareConcurrency || 1} processor cores`, "Heavy work is spread across them."],
    [simd, "WebAssembly SIMD", simd ? "The apps' engines run in their fastest mode." : "Engines run without SIMD; update the browser for full speed."],
    [gl2 || !!nav.gpu, nav.gpu ? "WebGPU and WebGL 2" : "WebGL 2", gl2 || nav.gpu ? "Canvases are drawn on the graphics card." : "Drawing falls back to the processor."],
    [!!free, free ? `${free} of storage free` : "Storage", free ? "Room for projects saved in this browser." : "This browser keeps its storage size private."],
  ];
  if (nav.deviceMemory) checks.splice(1, 0, [nav.deviceMemory >= 4, `${nav.deviceMemory} GB of memory or more`, nav.deviceMemory >= 4 ? "Enough for large documents and images." : "Very large files may be slow."]);
  const ok = checks.every(([v]) => v);
  btn.classList.toggle("warn", !ok);
  label.textContent = ok ? "Ready on this device" : "Mostly ready on this device";
  panel.innerHTML = `<ul>${checks.map(([v, t, d]) => `<li class="${v ? "ok" : "no"}"><span class="rd-i" aria-hidden="true">${v ? "✓" : "–"}</span><div><b>${t}</b><span>${d}</span></div></li>`).join("")}</ul><p>Checked in this browser just now. Nothing is sent anywhere.</p>`;
  btn.addEventListener("click", () => {
    const open = panel.hidden;
    panel.hidden = !open; btn.setAttribute("aria-expanded", String(open));
    if (open) setTimeout(() => addEventListener("pointerdown", function off(ev) { if (!panel.contains(ev.target as Node) && !btn.contains(ev.target as Node)) { panel.hidden = true; btn.setAttribute("aria-expanded", "false"); } removeEventListener("pointerdown", off); }));
    if (open && !reduced) gsap.fromTo(panel.querySelectorAll("li, p"), { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out", stagger: 0.05, clearProps: "transform,opacity" });
  });
}

// The eyebrow types itself in behind a caret, which then fades.
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function typeEyebrow() {
  const el = document.querySelector<HTMLElement>(".eyebrow .ty");
  if (!el) return;
  const text = el.textContent ?? "";
  el.innerHTML = `<span class="ty-t" aria-hidden="true"></span><i class="caret" aria-hidden="true"></i>`;
  const t = el.querySelector<HTMLElement>(".ty-t")!, caret = el.querySelector<HTMLElement>(".caret")!;
  el.style.minWidth = `${text.length}ch`;
  const n = { v: 0 };
  gsap.to(n, { v: text.length, duration: 0.9, ease: "none", delay: 0.2, onUpdate: () => { t.textContent = text.slice(0, Math.round(n.v)); },
    onComplete: () => { gsap.to(caret, { opacity: 0, duration: 0.4, delay: 1.2, onComplete: () => { caret.remove(); el.style.minWidth = ""; } }); } });
}

// A note that pops up above whatever was just copied.
function copyPop(el: HTMLElement, text: string, label = "Copied") {
  void navigator.clipboard?.writeText(text).catch(() => { /* not allowed here */ });
  const r = el.getBoundingClientRect();
  const pop = document.createElement("div");
  pop.className = "copied"; pop.setAttribute("role", "status");
  pop.innerHTML = `${icon(checkSvg)}<span>${label}</span>`;
  pop.style.left = `${Math.round(r.left + r.width / 2)}px`; pop.style.top = `${Math.round(r.top - 10)}px`;
  document.body.appendChild(pop);
  if (reduced) { setTimeout(() => pop.remove(), 1200); return; }
  gsap.fromTo(pop, { opacity: 0, y: 6, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: "back.out(2.2)" });
  gsap.to(pop, { opacity: 0, y: -6, duration: 0.3, delay: 1.2, ease: "power2.in", onComplete: () => pop.remove() });
}

// A key chip dips as if pressed when its shortcut is used.
function press(id: string) {
  const k = document.getElementById(id);
  if (!k) return;
  k.classList.remove("down"); void k.offsetWidth; k.classList.add("down");
  setTimeout(() => k.classList.remove("down"), 160);
}

// The hero's cutting mat answers the pointer: the cell under it lights along its hairlines, and the light fades
// from cells it leaves, a short trail. Cells sit exactly on the mat's one-pixel lines, so nothing blurs.
function heroCells() {
  const hero = document.querySelector<HTMLElement>(".hero")!;
  const pool = [...hero.querySelectorAll<HTMLElement>(".cells i")];
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  let next = 0, last = "";
  hero.addEventListener("pointermove", (e) => {
    if (innerWidth <= 1020) return;
    const r = hero.getBoundingClientRect();
    const cell = parseFloat(getComputedStyle(hero).getPropertyValue("--cell")) || 64;
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (x < r.width * 0.5) return; // the text side stays still
    if ((e.target as HTMLElement).tagName === "IMG") return; // and the mat rests while an icon is pointed at
    // The mat is laid from the hero's right edge and top, so cells count from there.
    const left = r.width - Math.ceil((r.width - x) / cell) * cell, top = Math.floor(y / cell) * cell;
    const key = `${left},${top}`;
    if (key === last) return;
    last = key;
    const c = pool[next++ % pool.length];
    c.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    c.style.width = c.style.height = `${cell + 1}px`;
    c.classList.remove("on"); void c.offsetWidth; c.classList.add("on");
    requestAnimationFrame(() => requestAnimationFrame(() => c.classList.remove("on")));
  });
}

// Pointing at an icon on the mat brings it forward, dims the rest a little and names it just below.
function heroIcons() {
  const art = document.querySelector<HTMLElement>(".hero-art");
  if (!art || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const label = art.querySelector<HTMLElement>(".ha-label")!;
  art.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
    img.addEventListener("pointerenter", () => {
      const a = art.getBoundingClientRect(), r = img.getBoundingClientRect();
      label.textContent = img.dataset.name ?? "";
      label.style.left = `${Math.round(r.left - a.left + r.width / 2)}px`;
      label.style.top = `${Math.round(r.bottom - a.top + 6)}px`;
      art.classList.add("focus"); label.classList.add("on");
    });
    img.addEventListener("pointerleave", () => { art.classList.remove("focus"); label.classList.remove("on"); });
  });
}

// Inside the studio: real screens from the apps, one at a time in a window like the one they open in. The tabs
// advance on their own, each with a thin line filling as its turn runs, and stop for good once one is chosen.
const SHOWCASE: { route: string; img: string; line: string }[] = [
  { route: "documents", img: "documents", line: "A full word processor, with the Word ribbon, live styles, tables and track changes." },
  { route: "presentations", img: "presentations", line: "Slide decks with themes, layouts, transitions and full-screen presenting." },
  { route: "colour-studio", img: "colour-studio", line: "A colour wheel with harmonies, mixing, contrast checks and palette export." },
  { route: "pdf-editor", img: "pdf-editor", line: "Organize, combine, split, sign and protect PDFs, all on this device." },
  { route: "audio-editor", img: "audio-editor", line: "Multitrack recording and mixing with plugins, sends and automation." },
  // The rest of the studio, previewed in a row under the window; choosing one shows it in the window above.
  { route: "photo-studio", img: "photo-studio", line: "Layers, masks, brushes and adjustments, opening and saving real PSD files." },
  { route: "light-table", img: "light-table", line: "A photo library and raw developer, every edit non-destructive." },
  { route: "page-layout", img: "page-layout", line: "Pages, master spreads, text frames and print-ready PDF export." },
  { route: "video-editor", img: "video-editor", line: "Cut on a timeline with colour, titles and sound, then export." },
  { route: "motion-graphics", img: "motion-graphics", line: "Compositions, keyframes, graphs and effects for motion design." },
  { route: "idea-board", img: "idea-board", line: "Images, notes and colours on boards, in a grid or on an open canvas." },
  { route: "vector-studio", img: "vector-studio", line: "Pen paths, shapes and Pathfinder for logos and illustration." },
  { route: "interface-studio", img: "interface-studio", line: "Screens, components and clickable prototypes for apps and websites." },
  { route: "frame-grabber", img: "frame-grabber", line: "Step through a video frame by frame and save the stills you want." },
  { route: "spreadsheets", img: "spreadsheets", line: "Formulas, tables and charts in a familiar grid." },
  { route: "compressor", img: "compressor", line: "Shrink images and video, comparing quality side by side." },
  { route: "font-finder", img: "font-finder", line: "Find the typeface in a picture, matched shape by shape against over a thousand fonts." },
  { route: "video-links", img: "video-links", line: "Thumbnails in every size, clean links, timed links and embed code from a video link." },
  { route: "file-converter", img: "file-converter", line: "Pictures, sound and video into the format you need, many at once." },
  { route: "design-guide", img: "design-guide", line: "78 short lessons on design, photo editing, motion and colour, with videos." },
  { route: "image-to-pdf", img: "image-to-pdf", line: "Large images into one print-ready PDF, at their exact size." },
];
const TABS = 5; // the first five have tabs above the window

// File formats named in the apps' own descriptions, for the band under the hero.
const FORMATS = ["PSD", "Camera raw", "JPEG", "PNG", "TIFF", "HEIC", "WebP", "SVG", "AI", "EPS", "DOCX", "XLSX", "CSV", "PPTX", "PDF", "MP4", "MOV", "H.264", "HEVC", "ProRes", "Lottie", "WAV", "MP3", "AAC", "MIDI", "CSS tokens"];

function showcaseHtml() {
  return `<section class="show" aria-labelledby="show-h">
    <div class="show-head"><p class="eyebrow">Inside the studio</p>
      <h2 id="show-h">Real tools, <em>not toys.</em></h2>
      <p class="show-lede">Every app is a complete editor with the panels, shortcuts and file formats professionals already know.</p></div>
    <div class="show-tabs" role="tablist" aria-label="App screens">${SHOWCASE.slice(0, TABS).map((s, i) => {
      const a = APPS.find((x) => x.route === s.route)!;
      return `<button role="tab" type="button" id="st-${i}" aria-controls="sp" aria-selected="${i === 0}" data-i="${i}" style="--c:${a.color}"><img src="${iconUrl(a.route)}" alt="" width="20" height="20">${a.name}<i class="st-bar" aria-hidden="true"></i></button>`;
    }).join("")}</div>
    <div class="show-stage"><figure class="show-win" id="sp" role="tabpanel" aria-labelledby="st-0">
      <div class="sw-bar"><span class="sw-back">${icon(arrowSvg)}Rédiger</span><span class="sw-title"><img src="" alt="" width="16" height="16"><b></b></span><span class="sw-zoom">100%</span></div>
      <div class="sw-view">${SHOWCASE.map((s, i) => `<img class="sw-shot${i === 0 ? " on" : ""}" src="/showcase/${s.img}.webp" alt="" width="1440" height="900" loading="lazy" decoding="async">`).join("")}</div>
    </figure></div>
    <div class="show-cap"><p></p><div class="show-acts"><button class="show-copy linkish" type="button">Copy link</button><a class="show-open" href="#"></a></div></div>
    <div class="show-more"><div class="sm-top"><p class="sm-h">More from the studio</p><div class="sm-nav"><button class="sm-arrow" type="button" data-d="-1" aria-label="Scroll back">${icon(arrowSvg)}</button><button class="sm-arrow" type="button" data-d="1" aria-label="Scroll on">${icon(arrowSvg)}</button></div></div>
      <div class="sm-row">${SHOWCASE.slice(TABS).map((s, k) => {
        const a = APPS.find((x) => x.route === s.route)!;
        return `<button class="sm" type="button" id="st-${TABS + k}" data-i="${TABS + k}" aria-pressed="false" style="--c:${a.color}"><span class="sm-shot"><img src="/showcase/${s.img}.webp" alt="" width="1440" height="900" loading="lazy" decoding="async"></span><span class="sm-name"><img src="${iconUrl(a.route)}" alt="" width="18" height="18">${a.name}<span class="sm-kind">${a.kind}</span></span></button>`;
      }).join("")}</div></div>
  </section>
  <section class="tenets" aria-label="How Rédiger works">
    <div><span class="tn-no">01</span><h3>Private by design</h3><p>Files open and save on this device. Nothing you work on is uploaded, and there is nothing to install.</p></div>
    <div><span class="tn-no">02</span><h3>Native speed</h3><p>The engines are written in Rust and compiled to WebAssembly, so heavy work runs at close to desktop speed.</p></div>
    <div><span class="tn-no">03</span><h3>Familiar from day one</h3><p>Layouts, shortcuts and file formats follow the apps you already use, so there is nothing new to learn.</p></div>
  </section>`;
}

function showcase() {
  const root = document.querySelector<HTMLElement>(".show");
  if (!root) return;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>("[role=tab]")];
  const previews = [...root.querySelectorAll<HTMLButtonElement>(".sm")];
  const shots = [...root.querySelectorAll<HTMLImageElement>(".sw-shot")];
  const titleImg = root.querySelector<HTMLImageElement>(".sw-title img")!, title = root.querySelector(".sw-title b")!;
  const cap = root.querySelector(".show-cap p")!, open = root.querySelector<HTMLAnchorElement>(".show-open")!;
  const panel = root.querySelector<HTMLElement>(".show-win")!;
  let cur = 0, auto = !reduced, timer: gsap.core.Tween | null = null, visible = false;
  const select = (i: number, user: boolean) => {
    const s = SHOWCASE[i], a = APPS.find((x) => x.route === s.route)!;
    tabs.forEach((t, j) => { t.setAttribute("aria-selected", String(j === i)); t.tabIndex = j === i || (i >= TABS && j === 0) ? 0 : -1; });
    previews.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.i) === i)));
    panel.setAttribute("aria-labelledby", `st-${i}`);
    panel.style.setProperty("--c", a.color);
    titleImg.src = iconUrl(a.route); title.textContent = a.name;
    cap.textContent = s.line;
    open.href = `/${a.route}`; open.innerHTML = `Open ${a.name} ${icon(arrowSvg)}`; open.dataset.route = a.route;
    shots.forEach((im, j) => im.classList.toggle("on", j === i));
    // The new screen slides in from the side its tab is on.
    if (!reduced && i !== cur) {
      if (i >= TABS && user) gsap.fromTo(shots[i], { y: 28, scale: 0.985 }, { y: 0, scale: 1, duration: 0.9, ease: "expo.out", clearProps: "transform" });
      else gsap.fromTo(shots[i], { x: i > cur ? 24 : -24 }, { x: 0, duration: 0.9, ease: "expo.out", clearProps: "transform" });
    }
    cur = i;
    if (user) { auto = false; timer?.kill(); tabs.forEach((t) => t.style.removeProperty("--p")); }
    else run();
  };
  // Each tab's turn lasts six seconds; its underline fills as it runs. Only while the section is on screen.
  const run = () => {
    timer?.kill();
    tabs.forEach((t) => t.style.setProperty("--p", "0"));
    if (!auto || !visible) return;
    const p = { v: 0 };
    timer = gsap.to(p, { v: 1, duration: 6, ease: "none", onUpdate: () => tabs[cur].style.setProperty("--p", String(p.v)), onComplete: () => select((cur + 1) % TABS, false) });
  };
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => select(i, true));
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      e.preventDefault(); const n = (i + d + tabs.length) % tabs.length; select(n, true); tabs[n].focus();
    });
  });
  // A preview shows its app in the window, bringing the window into view if it has scrolled away.
  previews.forEach((b) => b.addEventListener("click", () => {
    select(Number(b.dataset.i), true);
    const r = panel.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) scrollTo({ top: r.top + scrollY - Math.max(24, (innerHeight - r.height) / 2), behavior: reduced ? "auto" : "smooth" });
  }));
  const row = root.querySelector<HTMLElement>(".sm-row")!;
  const arrows = [...root.querySelectorAll<HTMLButtonElement>(".sm-arrow")];
  const ends = () => { arrows[0].disabled = row.scrollLeft < 4; arrows[1].disabled = row.scrollLeft + row.clientWidth > row.scrollWidth - 4; };
  arrows.forEach((b) => b.addEventListener("click", () => row.scrollBy({ left: Number(b.dataset.d) * row.clientWidth * 0.8, behavior: reduced ? "auto" : "smooth" })));
  row.addEventListener("scroll", ends, { passive: true });
  new ResizeObserver(ends).observe(row);
  root.querySelector<HTMLButtonElement>(".show-copy")!.addEventListener("click", (e) => copyPop(e.currentTarget as HTMLElement, `${location.origin}/${open.dataset.route}`, "Link copied"));
  open.addEventListener("click", () => { remember(open.dataset.route!); opened(APPS.find((x) => x.route === open.dataset.route)!.name); });
  panel.addEventListener("pointerenter", () => { if (auto) timer?.pause(); });
  panel.addEventListener("pointerleave", () => { if (auto) timer?.resume(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && auto && !timer?.isActive()) run(); else if (!visible) timer?.pause(); }, { threshold: 0.35 }).observe(panel);
  select(0, false);
  // The heading and window rise in when the section is reached.
  if (!reduced) {
    const parts = root.querySelectorAll(".show-head > *, .show-tabs, .show-win, .show-cap, .sm-top, .sm");
    gsap.set(parts, { opacity: 0, y: 24 });
    new IntersectionObserver(([e], o) => { if (!e.isIntersecting) return; o.disconnect(); gsap.to(parts, { opacity: 1, y: 0, duration: 0.9, ease: "power3.out", stagger: 0.08, clearProps: "transform,opacity" }); }, { rootMargin: "0px 0px -12% 0px" }).observe(root);
    const ten = document.querySelectorAll(".tenets > div");
    gsap.set(ten, { opacity: 0, y: 18 });
    new IntersectionObserver(([e], o) => { if (!e.isIntersecting) return; o.disconnect(); gsap.to(ten, { opacity: 1, y: 0, duration: 0.8, ease: "power3.out", stagger: 0.1, clearProps: "transform,opacity" }); }, { rootMargin: "0px 0px -10% 0px" }).observe(document.querySelector(".tenets")!);
  }
}

// An app's details window: what it is, its key features and the files it opens beside a curved reel of its real
// screens, with a Launch button. Opened from a card's icon or an icon on the hero.
let closeDetails: (() => void) | null = null;
function openDetails(route: string, from?: HTMLElement) {
  const a = APPS.find((x) => x.route === route), d = DETAILS[route];
  if (!a || !d) return;
  closeDetails?.();
  const shots = Array.from({ length: d.shots }, (_, i) => `/gallery/${route}-${i + 1}.webp`);
  const el = document.createElement("div");
  el.className = "dt-backdrop";
  el.innerHTML = `<div class="dt-dim"></div><div class="dt" role="dialog" aria-modal="true" aria-labelledby="dt-name" style="--c:${a.color}">
    <button class="palette-x dt-x" type="button" aria-label="Close">${icon(closeSvg)}</button>
    <div class="dt-info">
      <div class="dt-head"><img src="${iconUrl(a.route)}" alt="" width="64" height="64"><div><p class="dt-kind">${a.kind}${a.slug === "imagetopdf" ? "" : ` · Like ${a.like}`}</p><h2 id="dt-name">${a.name}</h2></div></div>
      <p class="dt-tag">${d.tagline}</p>
      ${d.about.map((p) => `<p class="dt-about">${p}</p>`).join("")}
      <h3 class="dt-h">Key features</h3>
      <ul class="dt-feat">${d.features.map(([t, x], i) => `<li style="--i:${i}"><b>${t}</b><span>${x}</span></li>`).join("")}</ul>
      ${d.formats.length ? `<h3 class="dt-h">Works with</h3><ul class="dt-fmt">${d.formats.map((f) => `<li>${f}</li>`).join("")}</ul>` : ""}
      <div class="dt-acts"><a class="btn btn-primary btn-lg dt-launch" href="/${a.route}">Launch ${a.name} ${icon(arrowSvg)}</a><span class="dt-note">${newTab() ? "Opens in a new tab" : "Ctrl or ⌘ click for a new tab"}</span></div>
    </div>
    <div class="dt-stage"><div class="dt-reel"></div><p class="dt-cap"><span class="dt-live"></span>${d.shots} screens from ${a.name}</p></div>
  </div>`;
  document.body.appendChild(el);
  document.documentElement.classList.add("dt-open");
  const dlg = el.querySelector<HTMLElement>(".dt")!, dim = el.querySelector<HTMLElement>(".dt-dim")!;
  // The reel is built once the window has opened, so the opening movement has the frames to itself.
  let stop: (() => void) | null = null;
  const startReel = () => { if (!stop && el.isConnected) stop = curvedReel(el.querySelector<HTMLElement>(".dt-reel")!, shots, { speed: 3.6, tileHeight: 46, aspectRatio: 16 / 10, gap: 7, axis: 50, curve: 62, fade: 14, reduced }); };
  void warm(route);
  const prev = document.activeElement as HTMLElement | null;
  // Where the window grows from and shrinks back to: the card (or hero icon) that was clicked, if it is on screen.
  const origin = () => {
    if (!from?.isConnected) return null;
    const r = from.getBoundingClientRect();
    return r.width && r.bottom > 0 && r.top < innerHeight ? r : null;
  };
  const iconOf = (x: HTMLElement) => (x.tagName === "IMG" ? x : x.querySelector<HTMLElement>(".c-head img, .pn-ic img"));
  const close = () => {
    removeEventListener("keydown", onKey, true);
    closeDetails = null;
    const done = () => { stop?.(); el.remove(); document.documentElement.classList.remove("dt-open"); (from ?? prev)?.focus?.({ preventScroll: true }); };
    if (reduced) return done();
    el.style.pointerEvents = "none";
    const o = origin();
    gsap.to(dim, { opacity: 0, duration: 0.34, ease: "power2.inOut" });
    if (o) {
      const d = dlg.getBoundingClientRect();
      gsap.to(dlg.children, { opacity: 0, duration: 0.14, ease: "power1.in" });
      dlg.animate([{ clipPath: inset(d, d, 28) }, { clipPath: inset(o, d, 18) }], { duration: 420, easing: "cubic-bezier(.7,0,.25,1)", fill: "forwards" }).finished.then(done, done);
    } else {
      gsap.to(dlg, { opacity: 0, y: 12, scale: 0.98, duration: 0.22, ease: "power2.in", onComplete: done });
    }
  };
  closeDetails = close;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    // Keep Tab inside the window.
    if (e.key === "Tab") {
      const f = [...el.querySelectorAll<HTMLElement>("button, a[href]")];
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  };
  addEventListener("keydown", onKey, true);
  el.addEventListener("click", (e) => { if (e.target === el || e.target === dim) close(); });
  el.querySelector(".dt-x")!.addEventListener("click", close);
  el.querySelector(".dt-launch")!.addEventListener("click", () => { remember(a.route); opened(a.name); close(); });
  el.querySelector<HTMLElement>(".dt-launch")!.focus({ preventScroll: true });
  if (reduced) { startReel(); return; }
  // Opening: the window grows out of the card that was clicked (its outline widening from the card's to its own),
  // the app's icon flies from the card to its place in the window, and the text settles in behind it.
  const o = origin();
  gsap.fromTo(dim, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: "power2.out" });
  const text = el.querySelectorAll(".dt-tag, .dt-about, .dt-h, .dt-feat li, .dt-fmt, .dt-acts, .dt-head > div");
  if (o) {
    const d = dlg.getBoundingClientRect();
    // A clip-path animation runs on the compositor, so the window's contents are drawn once, not on every frame.
    dlg.animate([{ clipPath: inset(o, d, 18) }, { clipPath: inset(d, d, 28) }], { duration: 620, easing: "cubic-bezier(.16,1,.3,1)" }).finished.then(startReel, startReel);
    const src = iconOf(from!), dst = el.querySelector<HTMLElement>(".dt-head img")!;
    if (src) {
      const sr = src.getBoundingClientRect(), dr = dst.getBoundingClientRect();
      const fly = src.cloneNode() as HTMLElement;
      fly.className = "dt-fly";
      Object.assign(fly.style, { left: `${dr.left}px`, top: `${dr.top}px`, width: `${dr.width}px`, height: `${dr.height}px`, borderRadius: getComputedStyle(dst).borderRadius });
      document.body.appendChild(fly);
      dst.style.visibility = "hidden";
      gsap.fromTo(fly, { x: sr.left - dr.left, y: sr.top - dr.top, scale: sr.width / dr.width, transformOrigin: "0 0" },
        { x: 0, y: 0, scale: 1, duration: 0.7, ease: "expo.out", onComplete: () => { dst.style.visibility = ""; fly.remove(); } });
    }
  } else {
    gsap.fromTo(dlg, { y: 24, scale: 0.97, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.6, ease: "expo.out", clearProps: "transform,opacity", onComplete: startReel });
  }
  gsap.fromTo(text, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out", stagger: 0.025, delay: 0.16, clearProps: "transform,opacity" });
  gsap.fromTo(el.querySelector(".dt-stage"), { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "power2.out", delay: 0.12, clearProps: "opacity" });
}

// Pressing a button sends a soft ripple out from the point that was pressed, drawn on the compositor (a scaled,
// fading circle) so it never costs a repaint. Its colour is the button's own text colour.
const PRESSABLE = ".btn, .seg button, .c-go, .rc, .palette-item, .dt-x, .g-head, .sm-arrow, .show-tabs button";
function ripples() {
  if (reduced) return;
  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const t = (e.target as HTMLElement).closest<HTMLElement>(PRESSABLE);
    if (!t || t.matches(":disabled")) return;
    const r = t.getBoundingClientRect();
    if (getComputedStyle(t).position === "static") t.style.position = "relative";
    const host = document.createElement("span"), dot = document.createElement("i");
    host.className = "rp";
    const x = e.clientX - r.left, y = e.clientY - r.top, size = 2 * Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
    Object.assign(dot.style, { left: `${x - size / 2}px`, top: `${y - size / 2}px`, width: `${size}px`, height: `${size}px` });
    host.appendChild(dot);
    t.appendChild(host);
    const end = () => host.remove();
    dot.animate([{ transform: "scale(0)", opacity: 0.22 }, { transform: "scale(1)", opacity: 0 }], { duration: 650, easing: "cubic-bezier(.22,1,.36,1)" }).finished.then(end, end);
  }, { passive: true });
}

/** A clip-path inset() that crops box `d` down to rectangle `r`, with rounded corners. */
function inset(r: DOMRect, d: DOMRect, round: number) {
  const px = (n: number) => `${Math.max(0, Math.round(n))}px`;
  return `inset(${px(r.top - d.top)} ${px(d.right - r.right)} ${px(d.bottom - r.bottom)} ${px(r.left - d.left)} round ${round}px)`;
}

// Pick up where you left off: the last few apps opened, each a click away, with when it was last opened.
let recentShown = "";
function paintRecent() {
  const box = document.getElementById("recent");
  if (!box) return;
  const list = recents();
  box.hidden = !list.length;
  if (!list.length) return;
  const key = list.map((r) => r.route).join();
  box.innerHTML = `<p class="rc-h"><span class="rc-dot"></span>Pick up where you left off</p><div class="rc-row">${list.map((r) => {
    const a = APPS.find((x) => x.route === r.route)!;
    return `<a class="rc" href="/${a.route}" data-route="${a.route}" style="--c:${a.color}"><img src="${iconUrl(a.route)}" alt="" width="36" height="36"><span class="rc-t"><b>${a.name}</b><span>${ago(r.t)}</span></span><span class="rc-go" aria-hidden="true">${icon(arrowSvg)}</span></a>`;
  }).join("")}</div>`;
  box.querySelectorAll<HTMLAnchorElement>(".rc").forEach((el) => el.addEventListener("click", () => { remember(el.dataset.route!); opened(APPS.find((x) => x.route === el.dataset.route)!.name); }));
  // New or reordered entries slide in; a plain time update doesn't move anything.
  if (key !== recentShown && !reduced) gsap.fromTo(box.querySelectorAll(".rc-h, .rc"), { opacity: 0, x: -10 }, { opacity: 1, x: 0, duration: 0.5, ease: "power3.out", stagger: 0.05, clearProps: "transform,opacity" });
  recentShown = key;
}

// What opens this? Drop a file anywhere on the page, or pick one, and the apps that open it are shown, best first.
// Only the file's name and type are read; the file is never uploaded or opened here.
function fileFinder() {
  const pick = document.getElementById("pick") as HTMLInputElement;
  document.getElementById("find")!.addEventListener("click", () => pick.click());
  pick.addEventListener("change", () => { if (pick.files?.length) showMatches([...pick.files]); pick.value = ""; });

  const drop = document.createElement("div");
  drop.className = "drop"; drop.setAttribute("aria-hidden", "true");
  drop.innerHTML = `<div class="drop-box"><svg class="drop-ants" aria-hidden="true"><rect x="1" y="1" rx="27" ry="27" /></svg>
    <div class="drop-ic">${icon(fileSvg)}</div><p class="drop-t">Drop it to see which app <em>opens it.</em></p>
    <p class="drop-s">Only the name is read. Nothing is uploaded.</p></div>`;
  document.body.appendChild(drop);
  const sizeAnts = () => {
    const r = drop.querySelector<SVGRectElement>(".drop-ants rect")!, b = drop.querySelector<HTMLElement>(".drop-box")!;
    r.setAttribute("width", String(b.clientWidth - 2)); r.setAttribute("height", String(b.clientHeight - 2));
  };
  let depth = 0;
  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  // Over an app card the page-wide panel steps aside and the card itself lights up: "Open in Photo Studio", or, when
  // the file's type says that app can't open it, a quieter "can't open this". Anywhere else the panel shows.
  let over: HTMLElement | null = null;
  const typeOf = (e: DragEvent) => [...(e.dataTransfer?.items ?? [])].find((i) => i.kind === "file")?.type ?? "";
  const canOpen = (route: string, f: { name: string; type: string }) => {
    const m = appsFor(f);
    return m.length === 0 && !f.name ? null : m.some(([slug]) => APPS.find((a) => a.slug === slug)?.route === route);
  };
  const setOver = (card: HTMLElement | null, e: DragEvent) => {
    if (card === over) return;
    over?.classList.remove("drop-to", "drop-no"); over?.querySelector(".c-drop")?.remove();
    over = card;
    drop.classList.toggle("on", depth > 0 && !card);
    if (!card) return;
    const a = APPS.find((x) => x.route === card.dataset.route)!;
    const ok = canOpen(a.route, { name: "", type: typeOf(e) });
    card.classList.add(ok === false ? "drop-no" : "drop-to");
    const tag = document.createElement("span");
    tag.className = "c-drop";
    tag.innerHTML = ok === false ? `${a.name} can't open this` : `${icon(fileSvg)}Open in ${a.name}`;
    card.appendChild(tag);
  };
  addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; e.preventDefault(); if (depth++ === 0) { drop.classList.add("on"); sizeAnts(); } });
  addEventListener("dragover", (e) => { if (!hasFiles(e)) return; e.preventDefault(); setOver((e.target as HTMLElement).closest?.<HTMLElement>("#list .card") ?? null, e); });
  addEventListener("dragleave", (e) => { if (depth && --depth === 0) { drop.classList.remove("on"); setOver(null, e); } });
  addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0;
    const card = over;
    setOver(null, e); drop.classList.remove("on");
    const files = [...(e.dataTransfer?.files ?? [])];
    if (!files.length) return;
    // Dropped on a card that opens it: that app starts, and its window reminds you to drop the file in.
    const route = card?.dataset.route;
    if (route && canOpen(route, files[0]) !== false) {
      const a = APPS.find((x) => x.route === route)!;
      remember(route);
      launch(new URL(`/${route}`, location.href), innerWidth / 2, innerHeight / 2, `Drop ${files[0].name} into ${a.name} once it opens`);
      return;
    }
    showMatches(files);
  });
}

const fmtSize = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`;
const esc = (t: string) => t.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);

function showMatches(files: File[]) {
  document.querySelector(".finder")?.remove();
  const f = files[0];
  const ext = extOf(f.name);
  const matches = appsFor(f).map(([slug, why]) => ({ app: APPS.find((a) => a.slug === slug)!, why })).filter((m) => m.app);
  const more = files.length > 1 ? `<span class="fx-more">+${files.length - 1} more</span>` : "";
  const [best, ...rest] = matches;
  const row = (m: typeof best, big: boolean) => `<div class="fx-app${big ? " best" : ""}" style="--c:${m.app.color}">
      <img src="${iconUrl(m.app.route)}" alt="" width="${big ? 56 : 36}" height="${big ? 56 : 36}">
      <div class="fx-txt">${big ? `<span class="fx-label">Best match</span>` : ""}<b>${m.app.name}</b><span>${m.why}</span></div>
      <button class="btn ${big ? "btn-primary" : "btn-outline btn-sm"}" type="button" data-open="${m.app.route}" data-name="${m.app.name}">Open${big ? ` ${icon(arrowSvg)}` : ""}</button></div>`;
  const el = document.createElement("div");
  el.className = "palette-backdrop finder";
  el.innerHTML = `<div class="palette-card fx" role="dialog" aria-label="Apps that open ${esc(f.name)}">
    <div class="fx-file"><span class="fx-ext">${esc(ext || "file")}</span><div class="fx-name"><b>${esc(f.name)}</b><span>${fmtSize(f.size)}${f.type ? ` · ${esc(f.type)}` : ""}</span></div>${more}
      <button class="palette-x" type="button" aria-label="Close">${icon(closeSvg)}</button></div>
    ${best ? `${row(best, true)}${rest.length ? `<p class="fx-h">Also opens it</p>${rest.map((m) => row(m, false)).join("")}` : ""}
      <p class="fx-note">Once the app is open, drag the file into it to start.</p>`
    : `<div class="fx-none"><p class="fx-nt">Nothing here opens <em>.${esc(ext || "this")}</em> files yet.</p><p>Rédiger's apps work with ${KNOWN.slice(0, -1).join(", ")} and ${KNOWN[KNOWN.length - 1]}.</p></div>`}
  </div>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); removeEventListener("keydown", onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  addEventListener("keydown", onKey);
  el.addEventListener("click", (e) => { if (e.target === el) close(); });
  el.querySelector(".palette-x")!.addEventListener("click", close);
  el.querySelectorAll<HTMLButtonElement>("[data-open]").forEach((b) => b.addEventListener("click", () => { openApp(b.dataset.open!); opened(b.dataset.name!); close(); }));
  el.querySelector<HTMLButtonElement>(".best .btn")?.focus();
  // The file's type badge drops into place.
  if (!reduced) gsap.fromTo(el.querySelector(".fx-ext"), { y: -28, rotate: -10, opacity: 0 }, { y: 0, rotate: 0, opacity: 1, duration: 0.7, ease: "back.out(2.6)", delay: 0.1 });
  if (!reduced) gsap.fromTo(el.querySelectorAll(".fx-file, .fx-app, .fx-h, .fx-note, .fx-none"), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out", stagger: 0.05, delay: 0.06, clearProps: "transform,opacity" });
}

// The search field suggests real searches, rolling one into the next while it is empty.
function rollPlaceholder(q: HTMLInputElement) {
  const box = document.querySelector<HTMLElement>(".ph")!;
  const tips = ["Find an app or task", "Try \u201cpalette\u201d", "Try \u201ccompress\u201d", "Try \u201craw\u201d", "Try \u201cmerge\u201d", "Try \u201cspreadsheet\u201d", "Try \u201ccontrast\u201d"];
  let i = 0;
  setInterval(() => {
    if (q.value || document.hidden) return;
    i = (i + 1) % tips.length;
    const old = box.firstElementChild as HTMLElement;
    const nu = document.createElement("span");
    nu.textContent = tips[i];
    box.appendChild(nu);
    gsap.fromTo(nu, { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.6, delay: 0.12, ease: "expo.out" });
    gsap.to(old, { yPercent: -100, opacity: 0, duration: 0.3, ease: "power2.in", onComplete: () => old.remove() });
  }, 3200);
}

function mountHub() {
  const groups = ["All", ...Object.keys(GROUPS)] as const;
  const count = (g: string) => (g === "All" ? APPS.length : APPS.filter((a) => a.group === g).length);
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
  root.innerHTML = `<div class="shell">
    <header class="top">
      <a class="brand" href="/"><img src="/favicon.svg?v=2" alt="">Rédiger</a>
      <div class="top-actions">
        <button class="btn btn-outline btn-sm" id="cmdk">${icon(commandSvg)}<span>Quick open</span><kbd id="kbd-k">${mod} K</kbd></button>
        <button class="btn btn-ghost btn-sm btn-icon" id="theme"></button>
        <a class="btn btn-ghost btn-sm" href="/__logout">${icon(signOutSvg)}<span>Sign out</span></a>
      </div>
    </header>

    <div class="progress" aria-hidden="true"></div><div class="edge" aria-hidden="true"></div>
    <section class="hero">
      <div class="cells" aria-hidden="true">${"<i></i>".repeat(8)}</div>
      <div class="hero-art" aria-hidden="true">${(Object.keys(GROUPS) as Group[]).map((g) => [g, APPS.filter((a) => a.group === g)] as const).map(([g, col]) => `<div class="col"><span class="ha-g">${g}</span>${col.map((a) => `<img src="${iconUrl(a.route)}" alt="" data-name="${a.name}" style="--c:${a.color}">`).join("")}</div>`).join("")}<span class="ha-label"></span></div>
      <p class="eyebrow"><span class="dot"></span><span class="ty" aria-label="${greeting()}, private studio suite">${greeting()} · Private studio suite</span></p>
      <h1>${words("The editing suite")}<br>${words("that never leaves")}<br><em>${words(`your ${deviceName()}.`)}</em></h1>
      <p class="lede">Twenty-one professional apps for images, film, motion, sound, colour, type, vector art, interface design, moodboards and the office, running entirely in your browser. Open one and it starts in a moment.</p>
      <dl class="facts">
        <div><dt data-count="${APPS.length}">${APPS.length}</dt><dd>Applications</dd></div>
        <div><dt class="settle"><span>0</span></dt><dd>Files uploaded</dd></div>
        <div><dt class="settle"><span>WASM</span></dt><dd>Native-speed engines</dd></div>
      </dl>
      <button class="ready" id="ready" type="button" aria-expanded="false" aria-controls="ready-p"><span class="rd-dot"></span><span class="rd-t">Checking this device…</span>${icon(caretSvg)}</button>
      <div class="ready-p" id="ready-p" hidden></div>
      <button class="whatsnew" id="whatsnew" type="button" hidden><span class="wn-ic">${icon(sparkleSvg)}</span><span class="wn-t"></span><span class="wn-stack">${NEW_APPS.map((r) => `<img src="${iconUrl(r)}" alt="" width="22" height="22" data-r="${r}">`).join("")}</span></button>
    </section>

    <div class="formats" aria-label="File formats the apps work with">
      <p class="fm-h">Opens the files you already have</p>
      <div class="fm-track"><ul class="fm-row">${FORMATS.map((f) => `<li>${f}</li>`).join("")}</ul><ul class="fm-row" aria-hidden="true">${FORMATS.map((f) => `<li>${f}</li>`).join("")}</ul></div>
    </div>
    <div class="tb-sentinel" aria-hidden="true"></div>
    <div class="toolbar" role="search">
      <div class="seg" role="group" aria-label="Filter apps"><span class="seg-pill" aria-hidden="true"></span>${groups.map((g, i) => `<button data-g="${g}" aria-pressed="${i === 0}">${g}<span>${count(g)}</span></button>`).join("")}</div>
      <div class="tb-r"><div class="vw" role="group" aria-label="View"><span class="vw-pill" aria-hidden="true"></span><button data-v="cards" title="Cards" aria-label="Cards">${icon(cardsSvg)}</button><button data-v="icons" title="Icons: open any app in one click" aria-label="Icons">${icon(iconsSvg)}</button></div><button class="btn find" id="find" type="button" title="Find the app that opens a file"><span class="fd-ic"><i>${icon(fileSvg)}</i><i>${icon(folderOpenSvg)}</i></span><span>What opens this?</span></button>
      <label class="field" for="q">${icon(searchSvg)}<span class="q-wrap"><input id="q" type="search" placeholder=" " autocomplete="off" aria-label="Find an app or task"><span class="ph" aria-hidden="true"><span>Find an app or task</span></span></span><button class="clr" type="button" aria-label="Clear search" tabindex="-1">${icon(closeSvg)}</button><kbd id="kbd-q">/</kbd></label></div>
    </div>
    <input type="file" id="pick" hidden>

    <section class="pins" id="pins" aria-label="Your apps" hidden><div class="pn-head"><span class="pn-t">Your apps</span><span class="pn-s">Pinned on this device</span></div><div class="pn-row"></div></section>
    <section class="recent" id="recent" aria-label="Recently opened" hidden></section>
    <main class="main" id="list"></main>
    ${showcaseHtml()}
    ${lessonHtml()}

    <footer class="foot">
      <div class="foot-l"><a class="brand brand-sm" href="/"><svg class="mark-draw" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="15" fill="#111214"/><path class="md-r" pathLength="1" d="M19 13 H35 C43.3 13 49 18.4 49 25.5 C49 31 45.6 35.2 40.6 36.9 L50.5 51 H40.4 L31.8 38.2 H28.5 V51 H19 Z M28.5 21 V30.6 H34.6 C37.8 30.6 39.6 28.8 39.6 25.8 C39.6 22.8 37.8 21 34.6 21 Z" transform="translate(-5 0)" fill-rule="evenodd"/><rect class="md-bar" x="51.5" y="17" width="4" height="30" rx="2" fill="#8aa0ff"/></svg>Rédiger</a>
        <p>Your work stays on this device. Rédiger does not upload it.</p></div>
      <div class="foot-r">
        <a href="https://github.com/Gomby711/rediger/blob/main/NOTICE">Legal notices</a>
        <button class="linkish" id="erase" type="button" title="Sign out and clear everything stored in this browser">Erase this device</button>
        <button class="ver linkish" id="ver" type="button" title="Copy the version">v${VERSION}</button>
        <button class="linkish" id="keys" type="button">Keyboard shortcuts <kbd>?</kbd></button>
        <button class="linkish totop" id="totop" type="button">Back to top<span aria-hidden="true">${icon(upSvg)}</span></button>
      </div>
    </footer>
  </div>`;

  const list = document.getElementById("list")!;
  const q = document.getElementById("q") as HTMLInputElement;
  const themeBtn = document.getElementById("theme")!;
  let group = "All";
  let view = getView();

  const paintTheme = () => {
    const label = isLight() ? "Switch to dark mode" : "Switch to light mode";
    themeBtn.innerHTML = icon(isLight() ? moonSvg : sunSvg);
    themeBtn.setAttribute("aria-label", label); themeBtn.title = label;
  };
  paintTheme();
  // After a theme change the icons on screen catch the new light one after another, top left to bottom right.
  const sweepIcons = () => {
    if (reduced) return;
    const vis = [...document.querySelectorAll<HTMLElement>(".hero-art img, .c-head img, .rc img")].filter((im) => { const r = im.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
    vis.sort((a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return ra.top + ra.left - (rb.top + rb.left); });
    gsap.fromTo(vis, { filter: "brightness(1.35)" }, { filter: "brightness(1)", duration: 0.6, ease: "power2.out", stagger: 0.04, delay: 0.25, clearProps: "filter" });
  };
  const spinTheme = () => { if (!reduced) gsap.fromTo(themeBtn.querySelector("svg"), { rotate: -90, scale: 0.6, opacity: 0 }, { rotate: 0, scale: 1, opacity: 1, duration: 0.5, ease: "back.out(2)" }); };
  let switching = false;
  themeBtn.addEventListener("click", () => {
    if (switching) return;
    switching = true;
    const next = isLight() ? "dark" : "light";
    irisTheme(themeBtn, next === "light" ? "#f4f3f0" : "#0b0b0d", () => {
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
      paintTheme(); spinTheme(); sweepIcons();
    }, reduced);
    setTimeout(() => { switching = false; }, 1100);
  });

  let best: App | null = null;
  function render(first: boolean) {
    const needle = q.value.trim().toLowerCase();
    const match = (a: App) => !needle || `${a.name} ${a.kind} ${a.like} ${a.desc} ${a.features.join(" ")}`.toLowerCase().includes(needle);
    const prevCounts = new Map([...list.querySelectorAll<HTMLElement>(".g-head")].map((h) => [h.dataset.g!, h.querySelector(".g-count")!.textContent!.trim()]));
    const hadResults = !!list.querySelector(".card");
    // Cards that stay on screen slide from where they were to where they now are, instead of reappearing.
    const before = first || reduced ? null : Flip.getState(list.querySelectorAll(".card, .tl, .g-head"));
    // The filter's counts follow the search, each number rolling over when it changes.
    document.querySelectorAll<HTMLElement>(".seg button").forEach((b) => {
      const g = b.dataset.g!, n = APPS.filter((a) => (g === "All" || a.group === g) && match(a)).length;
      const span = b.querySelector<HTMLElement>("span")!;
      if (span.textContent === String(n)) return;
      const up = n > Number(span.textContent);
      span.textContent = String(n);
      if (!reduced && !first) gsap.fromTo(span, { yPercent: up ? 70 : -70, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.35, ease: "power3.out", clearProps: "transform,opacity" });
    });
    const sections = (Object.keys(GROUPS) as Group[])
      .filter((g) => group === "All" || group === g)
      .map((g) => ({ g: g as string, desc: GROUPS[g], apps: APPS.filter((a) => a.group === g && match(a)) }))
      .filter((s) => s.apps.length);
    // Searching puts the strongest match in a banner on top; Enter in the search field launches it.
    const found = sections.flatMap((x) => x.apps);
    const score = (a: App) => (a.name.toLowerCase().startsWith(needle) ? 0 : a.name.toLowerCase().includes(needle) ? 1 : `${a.kind} ${a.like}`.toLowerCase().includes(needle) ? 2 : 3);
    best = needle && found.length ? [...found].sort((x, y) => score(x) - score(y))[0] : null;
    const banner = best ? `<a class="best" href="/${best.route}" style="--c:${best.color}"><img src="${iconUrl(best.route)}" alt="" width="48" height="48"><span class="bm-t"><span class="bm-k">Best match</span><b>${best.name}</b><span>${best.kind}</span></span><span class="bm-go"><kbd>Enter</kbd> to open ${icon(arrowSvg)}</span></a>` : "";
    list.innerHTML = sections.length
      ? banner + sections.map((s, i) => `<section class="group">
          <header class="g-head" data-flip-id="g-${s.g}" data-g="${s.g}" tabindex="0" title="Jump to ${s.g}"><span class="g-no">${pad(i + 1)}</span><h2>${s.g}</h2><p>${s.desc}</p><span class="g-count"><span>${s.apps.length} ${s.apps.length === 1 ? "app" : "apps"}</span></span></header>
          <div class="${view === "icons" ? "tiles" : "grid"}">${s.apps.map((a) => (view === "icons" ? tileHtml(a, needle) : cardHtml(a, needle))).join("")}</div></section>`).join("")
      : `<div class="empty"><div class="empty-head"><div class="empty-title">No apps found</div>
          <div class="empty-desc">Nothing matches "${q.value.replace(/[<>&"]/g, "")}". Try a task such as spreadsheet, video or PDF.</div></div>
          <button class="btn btn-outline" id="clear">Clear search</button></div>`;
    list.querySelector("#clear")?.addEventListener("click", () => { q.value = ""; render(false); q.focus(); });
    if (best && !reduced) gsap.fromTo(list.querySelector(".best"), { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: 0.45, ease: "power3.out", clearProps: "transform,opacity" });
    if (reduced) return;
    // A group's count flips over like a departure board when a search changes it.
    list.querySelectorAll<HTMLElement>(".g-head").forEach((h) => {
      const was = prevCounts.get(h.dataset.g!), now = h.querySelector(".g-count")!.textContent!.trim();
      if (was && was !== now) gsap.fromTo(h.querySelector(".g-count > span"), { rotationX: -90, opacity: 0 }, { rotationX: 0, opacity: 1, duration: 0.5, ease: "back.out(2)", transformPerspective: 300, transformOrigin: "50% 50% -6px", clearProps: "transform,opacity" });
    });
    // A search that finds nothing gives the field one small shake.
    if (!sections.length && hadResults) gsap.fromTo(".field", { x: 0 }, { keyframes: { x: [0, -6, 5, -3, 2, 0] }, duration: 0.42, ease: "power1.out", clearProps: "transform" });
    if (before) {
      reveal?.disconnect();
      Flip.from(before, { targets: list.querySelectorAll(".card, .tl, .g-head"), duration: 0.55, ease: "expo.out", prune: true, simple: true,
        onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 0.45, ease: "power3.out", delay: 0.08, clearProps: "transform,opacity" }) });
      return;
    }
    // Cards already on screen settle in one after another; cards below the fold wait and ease in as they are scrolled to.
    reveal?.disconnect();
    const inView: HTMLElement[] = [];
    const later: HTMLElement[] = [];
    list.querySelectorAll<HTMLElement>(".card, .tl").forEach((r) => (r.getBoundingClientRect().top < innerHeight ? inView : later).push(r));
    if (inView.length) {
      gsap.fromTo(inView, { opacity: 0, y: first ? 18 : 6 }, { opacity: 1, y: 0, duration: first ? 0.7 : 0.25, ease: "power3.out", stagger: first ? 0.06 : 0.015, delay: first ? 0.25 : 0, clearProps: "transform,opacity" });
    }
    if (later.length) {
      gsap.set(later, { opacity: 0, y: 18 });
      reveal = new IntersectionObserver((entries) => entries.forEach((e) => {
        if (!e.isIntersecting) return;
        reveal?.unobserve(e.target);
        gsap.to(e.target, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out", clearProps: "transform,opacity" });
      }), { rootMargin: "0px 0px -6% 0px" });
      later.forEach((r) => reveal!.observe(r));
    }
    // Each section's hairline draws in from the left.
    if (first) gsap.fromTo(list.querySelectorAll(".g-head"), { "--ln": 0 }, { "--ln": 1, duration: 0.9, ease: "power2.out", stagger: 0.12, delay: 0.2 });
    else gsap.fromTo(list.querySelectorAll(".g-head"), { "--ln": 0.35 }, { "--ln": 1, duration: 0.35, ease: "power2.out" });
  }
  let reveal: IntersectionObserver | undefined;

  // The pointer lights the card it is over: a soft glow in the app's colour follows it.
  list.addEventListener("pointermove", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(".card");
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - r.left}px`);
    card.style.setProperty("--my", `${e.clientY - r.top}px`);
  });

  // Hovering (or tabbing to) a card for a moment starts fetching that app in the background.
  const warmCard = (e: Event) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(".card");
    if (card?.dataset.route) { const route = card.dataset.route; setTimeout(() => { if (card.matches(":hover, :focus-visible")) void warm(route); }, 350); }
  };
  list.addEventListener("keydown", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(".card");
    if (card && e.key.toLowerCase() === "i" && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openDetails(card.dataset.route!, card); }
  });
  list.addEventListener("pointerover", warmCard);
  // A card opens its app's details window. The round arrow launches the app straight away, and a Ctrl, Cmd,
  // Shift or middle click still opens it in a new tab, since every card is a real link.
  list.addEventListener("click", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(".card");
    const app = APPS.find((a) => a.route === card?.dataset.route);
    if (!card || !app) return;
    if ((e.target as HTMLElement).closest(".c-cmp")) { e.preventDefault(); pickCompare(app.route); return; }
    const pin = (e.target as HTMLElement).closest(".c-pin");
    if (pin) {
      e.preventDefault();
      togglePin(app.route, card);
      return;
    }
    const direct = !!(e.target as HTMLElement).closest(".c-go") || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
    if (!direct) { e.preventDefault(); openDetails(app.route, card); return; }
    if (!reduced) gsap.fromTo(card.querySelector(".c-head img"), { scale: 1 }, { scale: 1.12, duration: 0.14, ease: "power2.out", yoyo: true, repeat: 1, clearProps: "transform" });
    // The arrow shoots out of its circle, the way the app is about to open.
    const arrow = card.querySelector<HTMLElement>(".c-go i + i");
    if (arrow && !reduced && (e.target as HTMLElement).closest(".c-go")) gsap.timeline().to(arrow, { x: 22, y: -22, opacity: 0, duration: 0.28, ease: "power3.in" }).set(arrow, { x: -22, y: 22 }).to(arrow, { x: 0, y: 0, opacity: 1, duration: 0.35, ease: "expo.out", clearProps: "transform,opacity" });
    remember(app.route);
    opened(app.name);
  });
  list.addEventListener("focusin", warmCard);
  q.addEventListener("input", () => render(false));
  clearable(q, document.querySelector<HTMLElement>(".field")!);
  paintPins();
  document.getElementById("pins")!.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>(".pn");
    if (!t) return;
    if ((e.target as HTMLElement).closest(".pn-x")) { togglePin(t.dataset.route!, document.querySelector<HTMLElement>(`.card[data-route="${t.dataset.route}"]`)); return; }
    openDetails(t.dataset.route!, t);
  });
  document.querySelectorAll<HTMLButtonElement>(".seg button").forEach((b) => b.addEventListener("click", () => {
    group = b.dataset.g!;
    document.querySelectorAll(".seg button").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    movePill(true);
    render(false);
    // While the bar floats, bring the start of the list up just under it so the new selection is in view.
    if (toolbar.classList.contains("stuck")) scrollTo({ top: list.getBoundingClientRect().top + scrollY - toolbar.offsetHeight - 28, behavior: reduced ? "auto" : "smooth" });
  }));
  addEventListener("keydown", (e) => {
    if (typing(e)) return;
    if (e.key === "/") { e.preventDefault(); press("kbd-q"); q.focus(); }
    // 1 to 4 pick a filter, T switches the theme, ? lists every shortcut.
    else if (/^[1-4]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) document.querySelectorAll<HTMLButtonElement>(".seg button")[Number(e.key) - 1]?.click();
    else if (e.key.toLowerCase() === "t" && !e.metaKey && !e.ctrlKey && !e.altKey) themeBtn.click();
    else if (e.key === "?") { e.preventDefault(); openKeys(); }
  });
  q.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { q.value = ""; q.blur(); render(false); }
    if (e.key === "Enter" && best) { e.preventDefault(); list.querySelector<HTMLAnchorElement>(".best")?.click(); }
  });
  document.getElementById("keys")!.addEventListener("click", openKeys);
  readiness();
  document.getElementById("erase")!.addEventListener("click", confirmErase);
  document.getElementById("cmdk")!.addEventListener("click", () => openPalette(getActions));
  addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); press("kbd-k"); palette ? closePalette() : openPalette(getActions); }
    else if (e.key === "Escape" && palette) closePalette();
  });
  const getActions = (): PaletteAction[] => [
    // Recently opened apps come first, with when they were last opened.
    ...[...APPS].sort((x, y) => (recents().find((r) => r.route === y.route)?.t ?? 0) - (recents().find((r) => r.route === x.route)?.t ?? 0)).map((a) => ({ id: a.slug, label: `Open ${a.name}`, hint: (() => { const r = recents().find((x) => x.route === a.route); return r ? `Opened ${ago(r.t).toLowerCase()}` : `${a.like} style`; })(), img: iconUrl(a.route), run: () => { openApp(a.route); opened(a.name); } })),
    ...TASKS.map(([label, route, keys]) => { const a = APPS.find((x) => x.route === route)!; return { id: `task-${label}`, label, keys, typed: true, hint: a.name, img: iconUrl(route), run: () => { openApp(route); opened(a.name); } }; }),
    { id: "theme", label: isLight() ? "Switch to dark mode" : "Switch to light mode", hint: "Appearance", run: () => themeBtn.click() },
    { id: "newtab", label: newTab() ? "Open apps in this tab" : "Open apps in a new tab", hint: newTab() ? "Now: new tab" : "Now: this tab", run: () => { try { localStorage.setItem(NEWTAB_KEY, newTab() ? "0" : "1"); } catch { /* storage blocked */ } toast(newTab() ? "Apps will open in a new tab" : "Apps will open in this tab"); } },
    { id: "out", label: "Sign out", hint: "Lock the site", run: () => { location.href = "/__logout"; } },
    { id: "erase", label: "Erase data on this device", hint: "Sign out and clear", run: confirmErase },
  ];
  // The filter's highlight is one glass pill that slides to the chosen filter.
  const seg = document.querySelector<HTMLElement>(".seg")!;
  const pill = seg.querySelector<HTMLElement>(".seg-pill")!;
  function movePill(animate: boolean) {
    const b = seg.querySelector<HTMLElement>('button[aria-pressed="true"]');
    if (!b) return;
    const to = { x: b.offsetLeft, width: b.offsetWidth };
    if (animate && !reduced) {
      // The pill stretches across to the new filter, then lets go of the old one.
      const x0 = Number(gsap.getProperty(pill, "x")), w0 = Number(gsap.getProperty(pill, "width"));
      const left = Math.min(x0, to.x), right = Math.max(x0 + w0, to.x + to.width);
      // ...and gives a small squash as it lands.
      gsap.timeline().to(pill, { x: left, width: right - left, duration: 0.18, ease: "power2.in" }).to(pill, { ...to, duration: 0.42, ease: "expo.out" })
        .to(pill, { scaleY: 0.86, scaleX: 1.03, duration: 0.07, ease: "power2.out" }, "-=0.36").to(pill, { scaleY: 1, scaleX: 1, duration: 0.5, ease: "elastic.out(1, 0.45)" });
    }
    else gsap.set(pill, to);
  }
  movePill(false);
  document.fonts?.ready.then(() => movePill(false));
  addEventListener("resize", () => movePill(false));

  // Once the hero has scrolled away, the filter bar floats as a glass capsule at the top of the window.
  const toolbar = document.querySelector<HTMLElement>(".toolbar")!;
  new IntersectionObserver(([e]) => toolbar.classList.toggle("stuck", !e.isIntersecting && e.boundingClientRect.top < 0))
    .observe(document.querySelector(".tb-sentinel")!);

  // The header and hero settle in, top to bottom, just ahead of the cards; the headline rises word by word.
  if (!reduced) {
    gsap.fromTo(".top, .hero > :not(.hero-art):not(h1), .toolbar", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.8, ease: "power3.out", stagger: 0.07, clearProps: "transform,opacity" });
    gsap.fromTo(".hero h1 .w > span", { yPercent: 105 }, { yPercent: 0, duration: 1.1, ease: "expo.out", stagger: 0.06, delay: 0.1, clearProps: "transform" });
    document.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
      const n = { v: 0 };
      gsap.to(n, { v: Number(el.dataset.count), duration: 1.6, ease: "power3.out", delay: 0.5, onUpdate: () => { el.textContent = String(Math.round(n.v)); } });
    });
    gsap.fromTo(".hero-art img", { opacity: 0 }, { opacity: 1, duration: 0.9, ease: "power2.out", stagger: 0.04, delay: 0.15, clearProps: "opacity" });
    typeEyebrow();
    // "your device." inks in from grey to full colour, left to right, once the words have risen.
    gsap.fromTo(".hero h1 em .w > span", { "--ink": "0%" }, { "--ink": "100%", duration: 0.9, ease: "power2.inOut", stagger: 0.12, delay: 1.05 });
    // The other two facts rise into place just after the count starts.
    gsap.fromTo(".facts .settle > span", { yPercent: 110 }, { yPercent: 0, duration: 0.9, ease: "expo.out", stagger: 0.1, delay: 0.75, clearProps: "transform" });
    heroCells();
    heroIcons();
    rollPlaceholder(q);
  }
  // Header buttons lean a few pixels toward the pointer.
  if (!reduced && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    document.querySelectorAll<HTMLElement>(".top-actions .btn").forEach((b) => {
      b.addEventListener("pointermove", (e) => {
        const r = b.getBoundingClientRect();
        b.style.setProperty("--tx", `${Math.round(((e.clientX - r.left) / r.width - 0.5) * 6)}px`);
        b.style.setProperty("--ty", `${Math.round(((e.clientY - r.top) / r.height - 0.5) * 4)}px`);
      });
      b.addEventListener("pointerleave", () => { b.style.removeProperty("--tx"); b.style.removeProperty("--ty"); });
    });
  }
  fileFinder();
  ripples();
  altNumbers();
  let hovered: HTMLElement | null = null;
  list.addEventListener("pointerover", (e) => { hovered = (e.target as HTMLElement).closest<HTMLElement>(".card"); });
  list.addEventListener("pointerleave", () => { hovered = null; });
  addEventListener("keydown", (e) => {
    if (looking) {
      if (e.key === " " || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeLook(); }
      else if (e.key === "Enter") { e.preventDefault(); const r = looking.dataset.route!; closeLook(); remember(r); launch(new URL(`/${r}`, location.href), innerWidth / 2, innerHeight / 2); }
      return;
    }
    if (e.key !== " " || e.ctrlKey || e.metaKey || e.altKey || typing(e) || document.documentElement.classList.contains("dt-open")) return;
    const card = (document.activeElement as HTMLElement)?.closest?.<HTMLElement>("#list .card") ?? hovered;
    if (!card) return;
    e.preventDefault();
    quickLook(card.dataset.route!, card);
  }, true);
  // Hero icons open their app's details.
  document.querySelector(".hero-art")!.addEventListener("click", (e) => {
    const img = (e.target as HTMLElement).closest<HTMLImageElement>("img");
    const app = img && APPS.find((x) => x.name === img.dataset.name);
    if (app) openDetails(app.route, img!);
  });
  // Jump to a section: its heading comes up just under the floating bar and its rule draws in again.
  const jump = (h: HTMLElement) => {
    scrollTo({ top: h.getBoundingClientRect().top + scrollY - toolbar.offsetHeight - 28, behavior: reduced ? "auto" : "smooth" });
    if (!reduced) gsap.fromTo(h, { "--ln": 0 }, { "--ln": 1, duration: 0.9, ease: "power2.out", delay: 0.35 });
  };
  list.addEventListener("click", (e) => { const h = (e.target as HTMLElement).closest<HTMLElement>(".g-head"); if (h) jump(h); });
  list.addEventListener("keydown", (e) => { const h = (e.target as HTMLElement).closest<HTMLElement>(".g-head"); if (h && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); jump(h); } });
  document.getElementById("ver")!.addEventListener("click", (e) => copyPop(e.currentTarget as HTMLElement, `Rédiger v${VERSION}`, "Version copied"));
  // After twenty seconds without input the status light slows to a resting breath.
  let idleT = 0;
  const wake = () => { document.body.classList.remove("idle"); clearTimeout(idleT); idleT = window.setTimeout(() => document.body.classList.add("idle"), 20000); };
  ["pointermove", "keydown", "scroll", "touchstart"].forEach((ev) => addEventListener(ev, wake, { passive: true }));
  wake();
  showcase();
  motion(reduced);
  extras(reduced);
  paintRecent();
  addEventListener("rediger-recent", paintRecent);
  addEventListener("storage", (e) => { if (e.key === RECENT_KEY) paintRecent(); });
  setInterval(paintRecent, 60000);
  document.getElementById("totop")!.addEventListener("click", () => scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" }));

  // Cards or icons: the choice is remembered, and the glass pill slides between the two.
  const vw = document.querySelector<HTMLElement>(".vw")!, vwPill = vw.querySelector<HTMLElement>(".vw-pill")!;
  const paintView = (animate: boolean) => {
    vw.querySelectorAll<HTMLElement>("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === view)));
    const b = vw.querySelector<HTMLElement>(`[data-v="${view}"]`)!;
    if (animate && !reduced) gsap.to(vwPill, { x: b.offsetLeft, duration: 0.45, ease: "expo.out" }); else gsap.set(vwPill, { x: b.offsetLeft });
    document.body.classList.toggle("icons-view", view === "icons");
  };
  paintView(false);
  vw.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-v]");
    if (!b || b.dataset.v === view) return;
    view = b.dataset.v as typeof view;
    try { localStorage.setItem(VIEW_KEY, view); } catch { /* storage blocked */ }
    paintView(true);
    render(false);
  });
  // An icon tile opens its app at once; it is remembered like any other launch.
  list.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>(".tl");
    const a = t && APPS.find((x) => x.route === t.dataset.route);
    if (!t || !a) return;
    if (!reduced) gsap.fromTo(t.querySelector("img"), { scale: 1 }, { scale: 0.9, duration: 0.1, ease: "power2.out", yoyo: true, repeat: 1, clearProps: "transform" });
    remember(a.route);
    opened(a.name);
  });

  // What's new: a pill in the hero that counts the new apps not yet opened; it shows them in a spotlight.
  const wn = document.getElementById("whatsnew")!;
  const paintNew = () => {
    const left = NEW_APPS.filter(isNew);
    wn.hidden = !left.length;
    wn.querySelector(".wn-t")!.textContent = `${left.length} new ${left.length === 1 ? "app" : "apps"} to try`;
    wn.querySelectorAll<HTMLElement>(".wn-stack img").forEach((im) => (im.hidden = !left.includes(im.dataset.r!)));
  };
  paintNew();
  addEventListener("rediger-recent", paintNew);
  wn.addEventListener("click", () => {
    const left = NEW_APPS.filter(isNew);
    if (q.value) { q.value = ""; }
    if (group !== "All") document.querySelector<HTMLButtonElement>('.seg button[data-g="All"]')?.click(); else render(false);
    const els = left.map((r) => list.querySelector<HTMLElement>(`[data-route="${r}"]`)).filter((x): x is HTMLElement => !!x);
    if (!els.length) return;
    scrollTo({ top: els[0].getBoundingClientRect().top + scrollY - toolbar.offsetHeight - 120, behavior: reduced ? "auto" : "smooth" });
    document.body.classList.add("spot");
    els.forEach((el) => el.classList.add("spot-on"));
    if (!reduced) gsap.fromTo(els, { "--ring": 0 }, { "--ring": 1, duration: 0.9, ease: "power2.out", stagger: 0.12, delay: 0.5 });
    const end = () => { document.body.classList.remove("spot"); els.forEach((el) => el.classList.remove("spot-on")); removeEventListener("pointerdown", end, true); removeEventListener("keydown", end, true); };
    setTimeout(() => { addEventListener("pointerdown", end, true); addEventListener("keydown", end, true); }, 50);
    setTimeout(end, 5200);
  });
  // The lesson card opens Design Guide straight on today's lesson.
  document.querySelector(".lotd")?.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("a")) remember("design-guide"); });

  render(true);
}

// ---------- lesson of the day: one Design Guide lesson, a different one each day ----------
function lessonHtml() {
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
  const l = LESSONS[day % LESSONS.length];
  const a = APPS.find((x) => x.route === "design-guide");
  if (!l || !a) return "";
  return `<section class="lotd" aria-label="Lesson of the day" style="--c:${a.color}">
    <span class="lt-ic"><img src="${iconUrl(a.route)}" alt="" width="52" height="52"></span>
    <div class="lt-t"><span class="lt-k">${icon(bookSvg)}Lesson of the day<span>·</span>${l.g}${l.v ? "<span>·</span>With video" : ""}</span><h3>${esc(l.t)}</h3><p>${esc(l.i)}</p></div>
    <a class="btn btn-primary lt-go" href="/design-guide/#${l.id}">Read the lesson${icon(arrowSvg)}</a>
  </section>`;
}

// ---------- erase this device: everything the apps saved lives in this browser, so this clears it and signs out ----------
async function eraseDeviceData() {
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* storage blocked */ }
  try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* no cache storage */ }
  try {
    const dbs = (await indexedDB.databases?.()) ?? [];
    await Promise.all(dbs.map((d) => new Promise<void>((done) => {
      if (!d.name) return done();
      const q = indexedDB.deleteDatabase(d.name);
      q.onsuccess = q.onerror = q.onblocked = () => done();
    })));
  } catch { /* no IndexedDB */ }
  try {
    const root = await navigator.storage.getDirectory();
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) await root.removeEntry(name, { recursive: true });
  } catch { /* no private file system */ }
  location.href = "/__logout";
}

function confirmErase() {
  if (document.querySelector(".palette-backdrop.erase")) return;
  const el = document.createElement("div");
  el.className = "palette-backdrop erase";
  el.innerHTML = `<div class="palette-card dlg" role="alertdialog" aria-labelledby="er-t" aria-describedby="er-d">
    <h3 id="er-t">Erase data on this device?</h3>
    <p id="er-d">This signs you out and permanently deletes everything the apps saved in this browser: documents, projects, libraries and settings. Other devices are not affected, and nothing is stored on a server.</p>
    <div class="btns"><button class="btn btn-outline" type="button" id="er-no">Cancel</button><button class="btn btn-danger" type="button" id="er-yes">Erase and sign out</button></div></div>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  el.addEventListener("click", (e) => { if (e.target === el) close(); });
  el.querySelector("#er-no")!.addEventListener("click", close);
  const yes = el.querySelector<HTMLButtonElement>("#er-yes")!;
  yes.addEventListener("click", () => { yes.disabled = true; yes.textContent = "Erasing..."; void eraseDeviceData(); });
  el.querySelector<HTMLButtonElement>("#er-no")!.focus();
}

// ---------- command palette and toast (from pluh) ----------
interface PaletteAction { id: string; label: string; hint?: string; img?: string; run: () => void; keys?: string; typed?: boolean }
let palette: HTMLDivElement | null = null;

// The apps opened from this hub, newest first, kept in this browser only.
const RECENT_KEY = "rediger-recent";
type Recent = { route: string; t: number };
function recents(): Recent[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as Recent[];
    return list.filter((r) => APPS.some((a) => a.route === r.route)).slice(0, 4);
  } catch { return []; }
}
function remember(route: string) {
  markSeen(route);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([{ route, t: Date.now() }, ...recents().filter((r) => r.route !== route)].slice(0, 4))); } catch { /* storage blocked */ }
  dispatchEvent(new Event("rediger-recent"));
}
const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "Yesterday" : d < 7 ? `${d} days ago` : new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

// Apps open in this tab unless the visitor has chosen new tabs (in Quick open). Ctrl, ⌘, Shift or a middle click
// still opens a new tab or window as usual, because every app link is a real link.
const NEWTAB_KEY = "rediger-new-tab";
const newTab = () => { try { return localStorage.getItem(NEWTAB_KEY) === "1"; } catch { return false; } };
const opened = (name: string) => { if (newTab()) toast(`Opening ${name} in a new tab`); };
const isApp = (path: string) => APPS.some((x) => `/${x.route}` === path.replace(/\/$/, ""));
addEventListener("click", (e) => {
  const link = (e.target as HTMLElement).closest?.<HTMLAnchorElement>("a[href]");
  if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin || !isApp(url.pathname)) return;
  e.preventDefault();
  if (newTab()) { window.open(url.href, "_blank", "noopener"); return; }
  launch(url, e.clientX || innerWidth / 2, e.clientY || innerHeight / 2);
});

// Opening an app in this tab: the page fills from the point that was pressed, and the app's icon settles in the
// middle at the size and place the app's own loading screen draws it, so the hand-over to the app is seamless.
function launch(url: URL, x: number, y: number, note = "") {
  const a = APPS.find((p) => `/${p.route}` === url.pathname.replace(/\/$/, ""));
  if (reduced || !a || !document.body.animate) { location.href = url.href; return; }
  const veil = document.createElement("div");
  veil.className = "launch";
  veil.innerHTML = `<img src="${iconUrl(a.route)}" alt="" width="116" height="116">${note ? `<p class="launch-note">${esc(note)}</p>` : ""}`;
  document.body.appendChild(veil);
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const go = () => { location.href = url.href; };
  veil.animate([{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${r}px at ${x}px ${y}px)` }], { duration: 420, easing: "cubic-bezier(.65,0,.35,1)", fill: "forwards" });
  const hold = note ? 1400 : 0;
  veil.querySelector("img")!.animate([{ opacity: 0, transform: "translateY(12px) scale(.94)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: 140, easing: "cubic-bezier(.22,1,.36,1)", fill: "both" }).finished.then(() => setTimeout(go, hold), go);
  setTimeout(go, 900 + hold);
  // Coming back with the browser's Back button shows the hub again, not the veil.
  addEventListener("pageshow", () => veil.remove(), { once: true });
}

function openApp(route: string) {
  remember(route);
  const a = document.createElement("a");
  a.href = `/${route}`;
  if (newTab()) { a.target = "_blank"; a.rel = "noopener"; }
  document.body.appendChild(a); a.click(); a.remove();
}

function toast(message: string) {
  let box = document.querySelector<HTMLDivElement>(".toasts");
  if (!box) { box = document.createElement("div"); box.className = "toasts"; document.body.appendChild(box); }
  const el = document.createElement("div");
  el.className = "toast"; el.setAttribute("role", "status");
  el.innerHTML = `${icon(checkSvg)}<span>${message}</span>`;
  box.appendChild(el);
  setTimeout(() => { el.classList.add("out"); el.addEventListener("animationend", () => el.remove(), { once: true }); }, 2200);
}

function closePalette() { palette?.remove(); palette = null; }

function openPalette(get: () => PaletteAction[]) {
  if (palette) return;
  let active = 0;
  palette = document.createElement("div");
  palette.className = "palette-backdrop";
  palette.innerHTML = `<div class="palette-card" role="dialog" aria-label="Quick open">
    <div class="palette-row">${icon(commandSvg)}<input type="text" id="pin" placeholder="Open an app or run a command" autocomplete="off" aria-label="Quick open"><button class="clr" type="button" aria-label="Clear" tabindex="-1">${icon(closeSvg)}</button><button class="palette-x" type="button" aria-label="Close">${icon(closeSvg)}</button></div>
    <div class="palette-list" id="plist"></div></div>`;
  let opened = false;
  document.body.appendChild(palette);
  const input = palette.querySelector<HTMLInputElement>("#pin")!;
  const list = palette.querySelector<HTMLDivElement>("#plist")!;
  // Task phrases ("cut a video") only show once something is typed; they match on their words and keywords too.
  const visible = () => { const v = input.value.trim().toLowerCase(); return get().filter((a) => (!a.typed || v) && `${a.label} ${a.keys ?? ""}`.toLowerCase().includes(v)); };
  // One highlight slides between rows as the selection moves.
  const moveHi = (animate: boolean) => {
    const hi = list.querySelector<HTMLElement>(".palette-hi"), row = list.querySelector<HTMLElement>(".palette-item.active");
    if (!hi || !row) return;
    const to = { y: row.offsetTop, height: row.offsetHeight };
    if (animate && !reduced) gsap.to(hi, { ...to, duration: 0.28, ease: "expo.out" }); else gsap.set(hi, to);
  };
  const paint = () => {
    const items = visible();
    active = Math.min(active, Math.max(items.length - 1, 0));
    list.innerHTML = items.length
      ? `<span class="palette-hi" aria-hidden="true"></span>` + items.map((a, i) => `<button type="button" class="palette-item${i === active ? " active" : ""}" data-id="${a.id}"><span class="palette-l">${a.img ? `<img src="${a.img}" alt="" width="22" height="22">` : `<i class="palette-dot"></i>`}${a.label}</span>${a.hint ? `<span class="palette-hint">${a.hint}</span>` : ""}</button>`).join("")
      : `<div class="palette-empty">No matching commands</div>`;
    list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
    moveHi(false);
    if (!opened && !reduced) gsap.fromTo(list.querySelectorAll(".palette-item"), { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.35, ease: "power3.out", stagger: 0.018, delay: 0.05, clearProps: "transform,opacity" });
    opened = true;
    list.querySelectorAll<HTMLButtonElement>(".palette-item").forEach((b, i) => b.addEventListener("pointermove", () => { if (active !== i) { active = i; list.querySelectorAll(".palette-item").forEach((x, j) => x.classList.toggle("active", j === i)); moveHi(true); } }));
    list.querySelectorAll<HTMLButtonElement>(".palette-item").forEach((b) => b.addEventListener("click", () => { const act = items.find((x) => x.id === b.dataset.id); closePalette(); act?.run(); }));
  };
  input.addEventListener("input", () => { active = 0; paint(); });
  input.addEventListener("keydown", (e) => {
    const n = visible().length;
    if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(active + 1, n - 1); paint(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(active - 1, 0); paint(); }
    else if (e.key === "Enter") { e.preventDefault(); const act = visible()[active]; if (act) { closePalette(); act.run(); } }
  });
  palette.addEventListener("click", (e) => { if (e.target === palette) closePalette(); });
  palette.querySelector(".palette-x")!.addEventListener("click", closePalette);
  clearable(input, palette.querySelector(".palette-row")!);
  paint(); input.focus();
}

// ---------- Your apps: a compact row of pinned app icons above the list ----------
// Pinning leaves the card where it is: a copy of its icon flies up to the row, lands with a squash and sends out a
// ripple in the app's colour. Unpinning shrinks the icon out of the row.
function pinTile(a: App) {
  return `<button class="pn" type="button" data-route="${a.route}" style="--c:${a.color}" title="${a.name}: details and launch"><span class="pn-ic"><img src="${iconUrl(a.route)}" alt="" width="44" height="44"></span><span class="pn-n">${a.name}</span><span class="pn-x" role="button" aria-label="Unpin ${a.name}" title="Unpin">${icon(closeSvg)}</span></button>`;
}

function paintPins() {
  const box = document.getElementById("pins");
  if (!box) return;
  const row = box.querySelector<HTMLElement>(".pn-row")!;
  const list = pins();
  // Keep what is on screen still when the row opens or closes above it.
  const anchor = document.querySelector<HTMLElement>("#list .card");
  const before = anchor?.getBoundingClientRect().top ?? 0;
  const wasHidden = box.hidden;
  box.hidden = !list.length;
  const have = [...row.querySelectorAll<HTMLElement>(".pn")].map((t) => t.dataset.route);
  if (have.join() !== list.join()) row.innerHTML = list.map((r) => pinTile(APPS.find((a) => a.route === r)!)).join("");
  if (anchor && wasHidden !== box.hidden && box.getBoundingClientRect().bottom < 80) scrollBy(0, anchor.getBoundingClientRect().top - before);
}

function togglePin(route: string, card: HTMLElement | null) {
  const a = APPS.find((x) => x.route === route)!;
  const cur = pins(), on = !cur.includes(route);
  const btn = card?.querySelector<HTMLElement>(".c-pin");
  const setBtn = () => {
    document.querySelectorAll<HTMLElement>(`.card[data-route="${route}"] .c-pin`).forEach((b) => {
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", `${on ? "Unpin" : "Pin"} ${a.name}`); b.title = on ? "Unpin" : "Pin to Your apps";
      b.innerHTML = icon(on ? pinFillSvg : pinSvg);
    });
  };
  if (!on) {
    const tile = document.querySelector<HTMLElement>(`#pins .pn[data-route="${route}"]`);
    const done = () => { setPins(pins().filter((r) => r !== route)); paintPins(); };
    setBtn();
    if (tile && !reduced) gsap.to(tile, { scale: 0.4, opacity: 0, duration: 0.28, ease: "power2.in", onComplete: done }); else done();
    toast(`${a.name} unpinned`);
    return;
  }
  // The pin presses in and turns as it takes hold.
  if (btn && !reduced) gsap.fromTo(btn, { scale: 1, rotate: 0 }, { keyframes: [{ scale: 0.7, rotate: -40, duration: 0.12, ease: "power2.in" }, { scale: 1.15, rotate: -30, duration: 0.14, ease: "power2.out" }, { scale: 1, rotate: 0, duration: 0.3, ease: "back.out(3)" }], clearProps: "transform" });
  setBtn();
  setPins([...cur, route]);
  paintPins();
  const tile = document.querySelector<HTMLElement>(`#pins .pn[data-route="${route}"]`);
  const src = card?.querySelector<HTMLElement>(".c-head img");
  if (!tile || !src || reduced) { toast(`${a.name} pinned to Your apps`); return; }
  const dst = tile.querySelector<HTMLElement>(".pn-ic")!;
  dst.style.visibility = "hidden";
  const s = src.getBoundingClientRect(), d0 = dst.getBoundingClientRect();
  // If the row is above the window, the icon flies to the top edge, under the floating bar, and docks there.
  const d = { left: d0.left, top: Math.max(d0.top, 72), width: d0.width, height: d0.height };
  const fly = document.createElement("img");
  fly.src = (src as HTMLImageElement).src; fly.className = "pn-fly"; fly.alt = "";
  Object.assign(fly.style, { left: `${s.left}px`, top: `${s.top}px`, width: `${s.width}px`, height: `${s.height}px` });
  document.body.appendChild(fly);
  const dx = d.left + d.width / 2 - (s.left + s.width / 2), dy = d.top + d.height / 2 - (s.top + s.height / 2), k = d.width / s.width;
  // Swoosh: a quick lift, then a fast arc to the row, stretched along its path with a short trail behind it.
  const tl = gsap.timeline({ delay: 0.18, onComplete: () => land() });
  tl.to(fly, { y: -14, scale: 1.08, duration: 0.14, ease: "power2.out" })
    .to(fly, { x: dx, duration: 0.5, ease: "power3.inOut" }, ">")
    .to(fly, { y: dy, duration: 0.5, ease: "power2.in" }, "<")
    .to(fly, { scale: k, duration: 0.5, ease: "power2.in" }, "<")
    .to(fly, { keyframes: [{ scaleX: k * 1.25, scaleY: k * 0.85, rotate: dx > 0 ? 8 : -8, filter: "blur(1.5px)", duration: 0.2 }, { scaleX: k, scaleY: k, rotate: 0, filter: "blur(0px)", duration: 0.3 }], ease: "none" }, "<");
  for (let i = 1; i <= 3; i++) {
    const ghost = fly.cloneNode() as HTMLElement;
    ghost.style.opacity = String(0.28 - i * 0.07);
    document.body.appendChild(ghost);
    gsap.timeline({ delay: 0.18 + 0.14 + i * 0.035, onComplete: () => ghost.remove() })
      .to(ghost, { x: dx, duration: 0.5, ease: "power3.inOut" })
      .to(ghost, { y: dy, scale: k, duration: 0.5, ease: "power2.in" }, "<")
      .to(ghost, { opacity: 0, duration: 0.2 }, "-=0.2");
  }
  // Squoosh: it lands flattened, springs back, and a ring in its colour ripples out.
  const land = () => {
    fly.remove();
    dst.style.visibility = "";
    gsap.fromTo(dst, { scaleX: 1.3, scaleY: 0.68, y: 4 }, { scaleX: 1, scaleY: 1, y: 0, duration: 0.7, ease: "elastic.out(1, 0.38)", clearProps: "transform", transformOrigin: "50% 100%" });
    for (const [delay, size] of [[0, 2.6], [0.12, 3.4]] as const) {
      const ring = document.createElement("i");
      ring.className = "pn-ring";
      dst.appendChild(ring);
      gsap.fromTo(ring, { scale: 0.7, opacity: 0.75 }, { scale: size, opacity: 0, duration: 0.85, delay, ease: "expo.out", onComplete: () => ring.remove() });
    }
    toast(`${a.name} pinned to Your apps`);
  };
}

// ---------- Compare two apps ----------
// The compare mark on a card picks it; a tray says which is picked; picking a second opens the two side by side.
let comparing: string | null = null;
function pickCompare(route: string) {
  const tray = document.querySelector<HTMLElement>(".cmp-tray") ?? (() => {
    const t = document.createElement("div"); t.className = "cmp-tray"; t.setAttribute("role", "status"); document.body.appendChild(t);
    t.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest(".cmp-cancel")) setPick(null); });
    return t;
  })();
  const setPick = (r: string | null) => {
    comparing = r;
    document.querySelectorAll<HTMLElement>("#list .c-cmp").forEach((b) => { const on = b.closest<HTMLElement>(".card")!.dataset.route === r; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    if (!r) { tray.classList.remove("in"); return; }
    const a = APPS.find((x) => x.route === r)!;
    tray.innerHTML = `<img src="${iconUrl(a.route)}" alt="" width="28" height="28"><span><b>${a.name}</b> picked. Choose another app to compare.</span><button class="cmp-cancel linkish" type="button">Cancel</button>`;
    tray.classList.add("in");
  };
  if (!comparing || comparing === route) { setPick(comparing === route ? null : route); return; }
  const first = comparing;
  setPick(null);
  openCompare(first, route);
}

function openCompare(r1: string, r2: string) {
  const col = (r: string) => {
    const a = APPS.find((x) => x.route === r)!, d = DETAILS[r];
    return `<div class="cmp-col" style="--c:${a.color}">
      <div class="cmp-head"><img src="${iconUrl(r)}" alt="" width="56" height="56"><div><p class="dt-kind">${a.kind}${a.slug === "imagetopdf" ? "" : ` · Like ${a.like}`}</p><h3>${a.name}</h3></div></div>
      <p class="cmp-tag">${d.tagline}</p>
      <h4>Best for</h4><ul class="cmp-feat">${d.features.slice(0, 4).map(([t, x]) => `<li><b>${t}</b><span>${x}</span></li>`).join("")}</ul>
      ${d.formats.length ? `<h4>Opens</h4><ul class="dt-fmt">${d.formats.map((f) => `<li>${f}</li>`).join("")}</ul>` : ""}
      <a class="btn btn-primary cmp-go" href="/${r}">Launch ${a.name} ${icon(arrowSvg)}</a></div>`;
  };
  const el = document.createElement("div");
  el.className = "cmp-backdrop";
  el.innerHTML = `<div class="cmp" role="dialog" aria-modal="true" aria-label="Compare apps"><button class="palette-x cmp-x" type="button" aria-label="Close">${icon(closeSvg)}</button>
    <p class="cmp-eyebrow">Compare</p><div class="cmp-cols">${col(r1)}<span class="cmp-vs">vs</span>${col(r2)}</div></div>`;
  document.body.appendChild(el);
  document.documentElement.classList.add("dt-open");
  const close = () => {
    removeEventListener("keydown", onKey, true);
    const done = () => { el.remove(); document.documentElement.classList.remove("dt-open"); };
    if (reduced) return done();
    gsap.to(el, { opacity: 0, duration: 0.2, ease: "power2.in", onComplete: done });
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener("keydown", onKey, true);
  el.addEventListener("click", (e) => { if (e.target === el || (e.target as HTMLElement).closest(".cmp-x")) close(); });
  el.querySelectorAll<HTMLAnchorElement>(".cmp-go").forEach((b) => b.addEventListener("click", () => { remember(b.getAttribute("href")!.slice(1)); close(); }));
  if (reduced) return;
  gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "power2.out" });
  const cols = el.querySelectorAll(".cmp-col");
  gsap.fromTo(cols[0], { x: -40, opacity: 0 }, { x: 0, opacity: 1, duration: 0.7, ease: "expo.out", clearProps: "transform,opacity" });
  gsap.fromTo(cols[1], { x: 40, opacity: 0 }, { x: 0, opacity: 1, duration: 0.7, ease: "expo.out", clearProps: "transform,opacity" });
  gsap.fromTo(el.querySelector(".cmp-vs"), { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, delay: 0.25, ease: "back.out(3)", clearProps: "transform,opacity" });
}

// ---------- Hold Alt to see the numbers; Alt and a number opens that app ----------
// Holding Alt (Option) lights the card numbers. Typing a number with Alt held opens that app's details: one digit for
// 1 to 9, two quick digits for 10 to 14.
function altNumbers() {
  let buf = "", t = 0;
  const lit = (on: boolean) => document.documentElement.classList.toggle("alt-nums", on);
  const open = () => {
    const n = Number(buf); buf = "";
    const a = APPS[n - 1];
    if (a) openDetails(a.route, document.querySelector<HTMLElement>(`#list .card[data-route="${a.route}"]`) ?? undefined);
  };
  addEventListener("keydown", (e) => {
    if (e.key === "Alt") { lit(true); return; }
    if (!e.altKey || e.ctrlKey || e.metaKey || !/^Digit\d$/.test(e.code)) return;
    const el = e.target as HTMLElement;
    if (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    e.preventDefault();
    buf += e.code.slice(5);
    clearTimeout(t);
    // "1" might be the start of 10 to 14, so it waits a moment for a second digit; anything else opens at once.
    if (buf.length >= 2 || buf !== "1") open(); else t = window.setTimeout(open, 450);
  });
  addEventListener("keyup", (e) => { if (e.key === "Alt") lit(false); });
  addEventListener("blur", () => lit(false));
}

// Things people come to do, for Quick open: typing "cut a video" or "heic" suggests the app for it.
const TASKS: [label: string, route: string, keys: string][] = [
  ["Edit a photo", "photo-studio", "retouch layers psd photoshop remove background"], ["Design a logo", "vector-studio", "vector svg illustrator icon draw"],
  ["Develop raw photos", "light-table", "raw lightroom cr2 nef dng grade"], ["Cut a video", "video-editor", "film edit trim premiere mp4"],
  ["Animate a title", "motion-graphics", "after effects keyframe lottie motion"], ["Record a podcast", "audio-editor", "sound mix voice wav mp3"],
  ["Write a report", "documents", "word docx letter essay"], ["Crunch numbers", "spreadsheets", "excel xlsx csv budget formula"],
  ["Build a deck", "presentations", "slides powerpoint pptx keynote"], ["Sign a PDF", "pdf-editor", "merge split acrobat form"],
  ["Shrink files", "compressor", "compress smaller jpeg webp size"], ["Pick a palette", "colour-studio", "color colours hex contrast"],
  ["Turn images into a PDF", "image-to-pdf", "heic tiff png print convert"], ["Lay out a magazine", "page-layout", "indesign brochure book print"],
  ["Grab a frame from a video", "frame-grabber", "still screenshot extract export frame thumbnail png"],
  ["Make a moodboard", "idea-board", "inspiration ideas collect pin board collage reference"],
  ["Identify a font", "font-finder", "typeface what font is this typography match lettering"],
  ["Save a video thumbnail", "video-links", "youtube link thumbnail embed share timestamp"],
  ["Convert a file", "file-converter", "convert format mp3 wav mp4 webm gif png jpg webp heic change"],
  ["Learn a design technique", "design-guide", "lesson tutorial learn how to tips guide course"],
  ["Design an app screen", "interface-studio", "figma ui ux wireframe mockup prototype website app interface components"],
];

// ---------- Quick Look: Space on a card shows its app large ----------
// With the pointer on a card (or a card focused), Space opens a large window with a real screen from that app; Space or
// Escape closes it, Enter launches the app.
let looking: HTMLElement | null = null;
function quickLook(route: string, from: HTMLElement | null) {
  if (looking) { closeLook(); return; }
  const a = APPS.find((x) => x.route === route)!, d = DETAILS[route];
  const el = document.createElement("div");
  el.className = "ql";
  el.innerHTML = `<figure class="ql-win" style="--c:${a.color}"><div class="sw-bar ql-bar"><span class="sw-back">${icon(arrowSvg)}Rédiger</span><span class="sw-title"><img src="${iconUrl(route)}" alt="" width="16" height="16"><b>${a.name}</b></span><span class="sw-zoom">100%</span></div>
    <img class="ql-shot" src="/showcase/${route}.webp" alt="${a.name}" width="1440" height="900"></figure>
    <p class="ql-cap"><span>${d.tagline}</span><span class="ql-keys"><kbd>Space</kbd> close <kbd>Enter</kbd> launch</span></p>`;
  document.body.appendChild(el);
  looking = el;
  el.dataset.route = route;
  el.addEventListener("click", (e) => { if (!(e.target as HTMLElement).closest(".ql-win")) closeLook(); });
  if (reduced) return;
  const win = el.querySelector<HTMLElement>(".ql-win")!;
  gsap.fromTo(el, { "--qd": 0 }, { "--qd": 1, duration: 0.3, ease: "power2.out" });
  const r = from?.getBoundingClientRect(), w = win.getBoundingClientRect();
  if (r) gsap.fromTo(win, { x: r.left + r.width / 2 - (w.left + w.width / 2), y: r.top + r.height / 2 - (w.top + w.height / 2), scale: r.width / w.width, opacity: 0.3 }, { x: 0, y: 0, scale: 1, opacity: 1, duration: 0.55, ease: "expo.out", clearProps: "transform,opacity" });
  gsap.fromTo(el.querySelector(".ql-cap"), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.4, delay: 0.2, ease: "power3.out", clearProps: "transform,opacity" });
}
function closeLook() {
  const el = looking;
  if (!el) return;
  looking = null;
  if (reduced) { el.remove(); return; }
  gsap.to(el, { opacity: 0, duration: 0.18, ease: "power1.in", onComplete: () => el.remove() });
  gsap.to(el.querySelector(".ql-win"), { scale: 0.96, duration: 0.18, ease: "power1.in" });
}

// A small round x appears once something is typed and clears it in one press, keeping the focus in the field.
function clearable(input: HTMLInputElement, host: HTMLElement) {
  const btn = host.querySelector<HTMLButtonElement>(".clr")!;
  const sync = () => host.classList.toggle("has-text", input.value.length > 0);
  input.addEventListener("input", sync);
  btn.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the field focused
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
    if (!reduced) gsap.fromTo(input, { x: 6, opacity: 0.4 }, { x: 0, opacity: 1, duration: 0.35, ease: "power3.out", clearProps: "transform,opacity" });
  });
  sync();
}

const sess = document.createElement("script"); sess.src = "/session.js"; sess.defer = true; document.head.appendChild(sess);
if (shouldBoot()) { playBoot(mountHub); } else { mountHub(); }
