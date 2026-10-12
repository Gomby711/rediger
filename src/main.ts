import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import { gsap } from "gsap";
import arrowSvg from "@phosphor-icons/core/assets/regular/arrow-up-right.svg?raw";
import searchSvg from "@phosphor-icons/core/assets/regular/magnifying-glass.svg?raw";
import sunSvg from "@phosphor-icons/core/assets/regular/sun.svg?raw";
import moonSvg from "@phosphor-icons/core/assets/regular/moon.svg?raw";
import commandSvg from "@phosphor-icons/core/assets/regular/command.svg?raw";
import signOutSvg from "@phosphor-icons/core/assets/regular/sign-out.svg?raw";
import checkSvg from "@phosphor-icons/core/assets/regular/check-circle.svg?raw";
import closeSvg from "@phosphor-icons/core/assets/regular/x.svg?raw";
import { APPS, type App } from "./apps";
import { VERSION } from "./version";
import { irisTheme } from "./iris";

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

function playBoot(done: () => void) {
  try { sessionStorage.setItem(BOOT_KEY, "1"); } catch { /* replay next load is fine */ }
  if (reduced) { done(); return; }
  const boot = document.createElement("div");
  boot.id = "boot";
  boot.innerHTML = `<div class="stage">
    <div class="tiles">${APPS.slice(0, 10).map((a) => `<div class="cell">
      <svg class="ol" viewBox="0 0 100 100" aria-hidden="true"><rect x="1" y="1" width="98" height="98" rx="22" pathLength="1"/></svg>
      <img class="tile" alt="" src="/icons/${a.route}.svg"></div>`).join("")}</div>
    <div class="word">Rédiger</div>
    <div class="bar"><i></i></div></div>`;
  document.body.appendChild(boot);
  // Hairline trace on the same 1.4 second timeline as every app's loading screen. Four beats, one after another:
  //   0.00 to 0.45  thin outlines draw each tile          0.45 to 0.90  the outlines give way to the app icons
  //   0.90 to 1.15  the name and a hairline appear         1.15 to 1.40  the screen lifts away
  // The hub is mounted underneath as the boot screen starts to lift, so its entrance plays through the fade (no blank gap).
  const tl = gsap.timeline({ onComplete: () => boot.remove() });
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
async function warm(route: string) {
  if (warmed.has(route) || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  warmed.add(route);
  try {
    manifest ??= (await (await fetch("/apps.json", { credentials: "same-origin" })).json()) as Manifest;
    const m = manifest[route];
    if (!m) return;
    for (const f of [m.js, m.wasm]) if (f) fetch(`/${route}/app/${f}`, { credentials: "same-origin" }).then((r) => r.arrayBuffer()).catch(() => {});
  } catch { warmed.delete(route); }
}

// ---------- hub ----------
const GROUPS = {
  Create: "Images, photographs and printed pages.",
  Media: "Moving pictures and sound.",
  Office: "Documents, numbers, slides and PDF.",
} as const;
type Group = keyof typeof GROUPS;
const pad = (n: number) => String(n).padStart(2, "0");
// Each word of the headline sits in its own clipped line so it can rise into place.
const words = (t: string) => t.split(" ").map((w) => `<span class="w"><span>${w}</span></span>`).join(" ");

function cardHtml(a: App) {
  const n = APPS.indexOf(a) + 1;
  return `<a class="card" data-route="${a.route}" href="/${a.route}" target="_blank" rel="noopener" style="--c:${a.color}" aria-label="Open ${a.name} in a new window">
    <div class="c-head">
      <img src="/icons/${a.route}.svg" alt="" width="56" height="56">
      <span class="c-no">${pad(n)}</span>
      <span class="c-go" aria-hidden="true">${icon(arrowSvg)}</span>
    </div>
    <div class="c-title"><h3 class="name">${a.name}</h3><p class="kind">${a.kind}${a.slug === "imagetopdf" ? "" : `<span>Like ${a.like}</span>`}</p></div>
    <p class="desc">${a.desc}</p>
    <ul class="feat">${a.features.map((f) => `<li>${f}</li>`).join("")}</ul></a>`;
}

function mountHub() {
  const groups = ["All", ...Object.keys(GROUPS)] as const;
  const count = (g: string) => (g === "All" ? APPS.length : APPS.filter((a) => a.group === g).length);
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
  root.innerHTML = `<div class="shell">
    <header class="top">
      <a class="brand" href="/"><img src="/favicon.svg?v=2" alt="">Rédiger</a>
      <div class="top-actions">
        <button class="btn btn-outline btn-sm" id="cmdk">${icon(commandSvg)}<span>Quick open</span><kbd>${mod} K</kbd></button>
        <button class="btn btn-ghost btn-sm btn-icon" id="theme"></button>
        <a class="btn btn-ghost btn-sm" href="/__logout">${icon(signOutSvg)}<span>Sign out</span></a>
      </div>
    </header>

    <section class="hero">
      <div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="hero-art" aria-hidden="true">${[APPS.slice(0, 3), APPS.slice(3, 7), APPS.slice(7)].map((col) => `<div class="col">${col.map((a) => `<img src="/icons/${a.route}.svg" alt="" style="--c:${a.color}">`).join("")}</div>`).join("")}</div>
      <p class="eyebrow"><span class="dot"></span>Private studio suite</p>
      <h1>${words("The editing suite that never leaves")} <em>${words("your device.")}</em></h1>
      <p class="lede">Ten professional apps for images, film, sound and the office, running entirely in your browser. Open one and it starts in its own window.</p>
      <dl class="facts">
        <div><dt data-count="${APPS.length}">${APPS.length}</dt><dd>Applications</dd></div>
        <div><dt>0</dt><dd>Files uploaded</dd></div>
        <div><dt>WASM</dt><dd>Native-speed engines</dd></div>
      </dl>
    </section>

    <div class="tb-sentinel" aria-hidden="true"></div>
    <div class="toolbar" role="search">
      <div class="seg" role="group" aria-label="Filter apps"><span class="seg-pill" aria-hidden="true"></span>${groups.map((g, i) => `<button data-g="${g}" aria-pressed="${i === 0}">${g}<span>${count(g)}</span></button>`).join("")}</div>
      <label class="field" for="q">${icon(searchSvg)}<input id="q" type="search" placeholder="Find an app or task" autocomplete="off" aria-label="Find an app"><kbd>/</kbd></label>
    </div>

    <main class="main" id="list"></main>

    <footer class="foot">
      <div class="foot-l"><a class="brand brand-sm" href="/"><img src="/favicon.svg?v=2" alt="">Rédiger</a>
        <p>Your work stays on this device. Rédiger does not upload it.</p></div>
      <div class="foot-r">
        <a href="https://github.com/Gomby711/rediger/blob/main/NOTICE">Legal notices</a>
        <button class="linkish" id="erase" type="button" title="Sign out and clear everything stored in this browser">Erase this device</button>
        <span class="ver">v${VERSION}</span>
      </div>
    </footer>
  </div>`;

  const list = document.getElementById("list")!;
  const q = document.getElementById("q") as HTMLInputElement;
  const themeBtn = document.getElementById("theme")!;
  let group = "All";

  const paintTheme = () => {
    const label = isLight() ? "Switch to dark mode" : "Switch to light mode";
    themeBtn.innerHTML = icon(isLight() ? moonSvg : sunSvg);
    themeBtn.setAttribute("aria-label", label); themeBtn.title = label;
  };
  paintTheme();
  let switching = false;
  themeBtn.addEventListener("click", () => {
    if (switching) return;
    switching = true;
    const next = isLight() ? "dark" : "light";
    irisTheme(themeBtn, next === "light" ? "#f4f3f0" : "#0b0b0d", () => {
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
      paintTheme();
    }, reduced);
    setTimeout(() => { switching = false; }, 1100);
  });

  function render(first: boolean) {
    const needle = q.value.trim().toLowerCase();
    const match = (a: App) => !needle || `${a.name} ${a.kind} ${a.like} ${a.desc} ${a.features.join(" ")}`.toLowerCase().includes(needle);
    const sections = (Object.keys(GROUPS) as Group[])
      .filter((g) => group === "All" || group === g)
      .map((g) => ({ g, apps: APPS.filter((a) => a.group === g && match(a)) }))
      .filter((s) => s.apps.length);
    list.innerHTML = sections.length
      ? sections.map((s, i) => `<section class="group">
          <header class="g-head"><span class="g-no">${pad(i + 1)}</span><h2>${s.g}</h2><p>${GROUPS[s.g]}</p><span class="g-count">${s.apps.length} ${s.apps.length === 1 ? "app" : "apps"}</span></header>
          <div class="grid">${s.apps.map(cardHtml).join("")}</div></section>`).join("")
      : `<div class="empty"><div class="empty-head"><div class="empty-title">No apps found</div>
          <div class="empty-desc">Nothing matches "${q.value.replace(/[<>&"]/g, "")}". Try a task such as spreadsheet, video or PDF.</div></div>
          <button class="btn btn-outline" id="clear">Clear search</button></div>`;
    list.querySelector("#clear")?.addEventListener("click", () => { q.value = ""; render(false); q.focus(); });
    if (reduced) return;
    // Cards already on screen settle in one after another; cards below the fold wait and ease in as they are scrolled to.
    reveal?.disconnect();
    const inView: HTMLElement[] = [];
    const later: HTMLElement[] = [];
    list.querySelectorAll<HTMLElement>(".card").forEach((r) => (r.getBoundingClientRect().top < innerHeight ? inView : later).push(r));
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
    if (card?.dataset.route) { const route = card.dataset.route; setTimeout(() => { if (card.matches(":hover, :focus-visible")) void warm(route); }, 100); }
  };
  list.addEventListener("pointerover", warmCard);
  list.addEventListener("focusin", warmCard);
  q.addEventListener("input", () => render(false));
  document.querySelectorAll<HTMLButtonElement>(".seg button").forEach((b) => b.addEventListener("click", () => {
    group = b.dataset.g!;
    document.querySelectorAll(".seg button").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    movePill(true);
    render(false);
    // While the bar floats, bring the start of the list up just under it so the new selection is in view.
    if (toolbar.classList.contains("stuck")) scrollTo({ top: list.getBoundingClientRect().top + scrollY - toolbar.offsetHeight - 28, behavior: reduced ? "auto" : "smooth" });
  }));
  addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== q) { e.preventDefault(); q.focus(); }
    if (e.key === "Escape" && document.activeElement === q) { q.value = ""; q.blur(); render(false); }
  });
  document.getElementById("erase")!.addEventListener("click", confirmErase);
  document.getElementById("cmdk")!.addEventListener("click", () => openPalette(getActions));
  addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); palette ? closePalette() : openPalette(getActions); }
    else if (e.key === "Escape" && palette) closePalette();
  });
  const getActions = (): PaletteAction[] => [
    ...APPS.map((a) => ({ id: a.slug, label: `Open ${a.name}`, hint: `${a.like} style`, run: () => { openApp(a.route); toast(`Opening ${a.name} in a new window`); } })),
    { id: "theme", label: isLight() ? "Switch to dark mode" : "Switch to light mode", hint: "Appearance", run: () => themeBtn.click() },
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
    if (animate && !reduced) gsap.to(pill, { ...to, duration: 0.45, ease: "power3.out" });
    else gsap.set(pill, to);
  }
  movePill(false);
  document.fonts?.ready.then(() => movePill(false));
  addEventListener("resize", () => movePill(false));

  // Once the hero has scrolled away, the filter bar floats as a glass capsule at the top of the window.
  const toolbar = document.querySelector<HTMLElement>(".toolbar")!;
  new IntersectionObserver(([e]) => toolbar.classList.toggle("stuck", !e.isIntersecting && e.boundingClientRect.top < 0))
    .observe(document.querySelector(".tb-sentinel")!);

  // The aurora behind the hero only moves while the hero is on screen.
  const hero = document.querySelector<HTMLElement>(".hero")!;
  new IntersectionObserver(([e]) => hero.classList.toggle("idle", !e.isIntersecting)).observe(hero);

  // The hero icons lean a few pixels toward the pointer. Positions are rounded to whole pixels, so at rest
  // the icons are drawn exactly on the pixel grid and stay sharp on low-resolution screens.
  const art = document.querySelector<HTMLElement>(".hero-art");
  if (art && !reduced && matchMedia("(hover: hover)").matches) {
    const cols = [...art.querySelectorAll<HTMLElement>(".col")];
    const depth = [10, 18, 12];
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    const step = () => {
      cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08;
      cols.forEach((c, i) => { c.style.transform = `translate(${Math.round(cx * depth[i])}px, ${Math.round(cy * depth[i])}px)`; });
      raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.002 ? requestAnimationFrame(step) : 0;
    };
    hero.addEventListener("pointermove", (e) => {
      tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5;
      if (!raf) raf = requestAnimationFrame(step);
    });
    hero.addEventListener("pointerleave", () => { tx = 0; ty = 0; if (!raf) raf = requestAnimationFrame(step); });
  }

  // The header and hero settle in, top to bottom, just ahead of the cards; the headline rises word by word.
  if (!reduced) {
    gsap.fromTo(".top, .hero > :not(.hero-art):not(.aurora):not(h1), .toolbar", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.8, ease: "power3.out", stagger: 0.07, clearProps: "transform,opacity" });
    gsap.fromTo(".hero h1 .w > span", { yPercent: 105 }, { yPercent: 0, duration: 1.1, ease: "expo.out", stagger: 0.06, delay: 0.1, clearProps: "transform" });
    gsap.fromTo(".aurora", { opacity: 0 }, { opacity: 1, duration: 2.4, ease: "power2.out", clearProps: "opacity" });
    document.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
      const n = { v: 0 };
      gsap.to(n, { v: Number(el.dataset.count), duration: 1.6, ease: "power3.out", delay: 0.5, onUpdate: () => { el.textContent = String(Math.round(n.v)); } });
    });
    gsap.fromTo(".hero-art img", { opacity: 0, y: 24, scale: 0.92 }, { opacity: 1, y: 0, scale: 1, duration: 0.9, ease: "power3.out", stagger: 0.05, delay: 0.15, clearProps: "transform,opacity" });
  }
  render(true);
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
interface PaletteAction { id: string; label: string; hint?: string; run: () => void }
let palette: HTMLDivElement | null = null;

function openApp(route: string) {
  const a = document.createElement("a");
  a.href = `/${route}`; a.target = "_blank"; a.rel = "noopener";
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
    <div class="palette-row">${icon(commandSvg)}<input type="text" id="pin" placeholder="Open an app or run a command" autocomplete="off" aria-label="Quick open"><button class="palette-x" type="button" aria-label="Close">${icon(closeSvg)}</button></div>
    <div class="palette-list" id="plist"></div></div>`;
  document.body.appendChild(palette);
  const input = palette.querySelector<HTMLInputElement>("#pin")!;
  const list = palette.querySelector<HTMLDivElement>("#plist")!;
  const visible = () => get().filter((a) => a.label.toLowerCase().includes(input.value.trim().toLowerCase()));
  const paint = () => {
    const items = visible();
    active = Math.min(active, Math.max(items.length - 1, 0));
    list.innerHTML = items.length
      ? items.map((a, i) => `<button type="button" class="palette-item${i === active ? " active" : ""}" data-id="${a.id}"><span>${a.label}</span>${a.hint ? `<span class="palette-hint">${a.hint}</span>` : ""}</button>`).join("")
      : `<div class="palette-empty">No matching commands</div>`;
    list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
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
  paint(); input.focus();
}

const sess = document.createElement("script"); sess.src = "/session.js"; sess.defer = true; document.head.appendChild(sess);
if (shouldBoot()) { playBoot(mountHub); } else { mountHub(); }
