import "./style.css";
import { gsap } from "gsap";
import { APPS, type CraftApp } from "./apps";

const root = document.getElementById("app")!;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- theme ----------
const THEME_KEY = "rediger-theme";
function applyTheme(t: string) { document.documentElement.dataset.theme = t; }
try { applyTheme(localStorage.getItem(THEME_KEY) || "dark"); } catch { applyTheme("dark"); }

const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

// ---------- boot splash (once per session) ----------
const BOOT_KEY = "rediger-booted";
function shouldBoot() { try { return !sessionStorage.getItem(BOOT_KEY); } catch { return true; } }

function playBoot(done: () => void) {
  try { sessionStorage.setItem(BOOT_KEY, "1"); } catch { /* replay next load is fine */ }
  const boot = document.createElement("div");
  boot.id = "boot";
  const icons = APPS.slice(0, 7);
  boot.innerHTML = `<div class="stage">
    <div class="tiles">${icons.map((a) => `<img class="tile" alt="" src="/icons/${a.slug}.svg">`).join("")}</div>
    <div class="word">${"Rédiger".split("").map((c) => `<span>${c}</span>`).join("")}</div>
    <div class="tag">Create. Edit. Publish. In your browser.</div>
    <div class="bar"><i></i></div></div>`;
  document.body.appendChild(boot);
  if (reduced) { boot.remove(); done(); return; }

  const tiles = gsap.utils.toArray<HTMLElement>("#boot .tile");
  const gap = 66, start = -((tiles.length - 1) * gap) / 2;
  const stage = boot.querySelector<HTMLElement>(".stage")!;
  const cx = stage.clientWidth / 2 - 28;
  tiles.forEach((t, i) => gsap.set(t, { left: cx + (Math.random() - .5) * 700, top: (Math.random() - .5) * 400, scale: .2, opacity: 0, rotate: (Math.random() - .5) * 120 }));
  const tl = gsap.timeline({ onComplete: () => { boot.remove(); done(); } });
  tl.to(tiles, { opacity: 1, scale: 1, rotate: 0, left: (i: number) => cx + start + i * gap, top: 0, duration: .9, ease: "back.out(1.4)", stagger: .06 })
    .to("#boot .word span", { opacity: 1, y: 0, duration: .45, ease: "power3.out", stagger: .05, startAt: { y: 22 } }, "-=.25")
    .to("#boot .tag", { opacity: 1, duration: .4 }, "-=.2")
    .to("#boot .bar", { opacity: 1, duration: .2 }, "<")
    .to("#boot .bar i", { scaleX: 1, duration: .7, ease: "power2.inOut" })
    .to(tiles, { y: -6, duration: .25, stagger: .03, yoyo: true, repeat: 1, ease: "sine.inOut" }, "<.15")
    .to(boot, { opacity: 0, duration: .45, ease: "power2.in" }, "+=.1");
}

// ---------- hub ----------
function cardHtml(a: CraftApp) {
  return `<a class="card" style="--accent:${a.accent}" href="/apps/${a.slug}/" target="_blank" rel="noopener" data-slug="${a.slug}" aria-label="Open ${a.name} in a new window">
    <img class="ico" src="/icons/${a.slug}.svg" alt="" width="64" height="64">
    <div><h2>${a.name}</h2><div class="kind">${a.kind}</div></div>
    <p class="blurb">${a.desc}</p>
    <ul class="feats">${a.features.map((f) => `<li>${f}</li>`).join("")}</ul>
    <div class="foot"><span>Like ${a.like}</span><span class="open">Open ↗</span></div></a>`;
}

function mountHub() {
  const groups = ["All", "Create", "Media", "Office"] as const;
  root.innerHTML = `<div class="wrap">
    <div class="top">
      <a class="brand" href="/"><img src="/favicon.svg" alt="">Rédiger</a>
      <button class="icon-btn" id="theme" aria-label="Toggle theme"></button>
    </div>
    <section class="hero"><h1>Every creative tool,<br><em>one tab away.</em></h1>
      <p>Image, photo, video, audio, documents, spreadsheets, slides, PDF and CAD. Pick an app and it opens in its own window, running locally in your browser.</p></section>
    <div class="controls">
      <label class="search"><span aria-hidden="true">⌕</span><input id="q" type="search" placeholder="Search apps" autocomplete="off"><kbd>/</kbd></label>
      ${groups.map((g, i) => `<button class="chip" data-g="${g}" aria-pressed="${i === 0}">${g}</button>`).join("")}
    </div>
    <main class="grid" id="grid"></main>
    <footer>Rédiger runs the open-source <a href="https://github.com/storytold">storytold</a> Craft apps (Apache-2.0 / MIT), compiled to WebAssembly. App code and names belong to their authors. Your files stay in your browser; Rédiger does not upload them. See <a href="https://github.com/Gomby711/rediger/blob/main/NOTICE">NOTICE</a>.</footer>
  </div>`;

  const grid = document.getElementById("grid")!;
  const q = document.getElementById("q") as HTMLInputElement;
  const themeBtn = document.getElementById("theme")!;
  let group = "All";

  const paintTheme = () => { themeBtn.innerHTML = document.documentElement.dataset.theme === "light" ? MOON : SUN; };
  paintTheme();
  themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    applyTheme(next); try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
    paintTheme();
  });

  function render(animate: boolean) {
    const needle = q.value.trim().toLowerCase();
    const list = APPS.filter((a) => (group === "All" || a.group === group) &&
      (!needle || `${a.name} ${a.kind} ${a.like} ${a.desc} ${a.features.join(" ")}`.toLowerCase().includes(needle)));
    grid.innerHTML = list.length ? list.map(cardHtml).join("") : '<div class="empty">No apps match that search.</div>';
    const cards = grid.querySelectorAll<HTMLElement>(".card");
    if (reduced) gsap.set(cards, { opacity: 1 });
    else gsap.fromTo(cards, { opacity: 0, y: animate ? 28 : 12 }, { opacity: 1, y: 0, duration: .55, ease: "power3.out", stagger: .045, clearProps: "transform" });
  }

  grid.addEventListener("pointermove", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(".card");
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - r.left}px`);
    card.style.setProperty("--my", `${e.clientY - r.top}px`);
  });
  q.addEventListener("input", () => render(false));
  document.querySelectorAll<HTMLButtonElement>(".chip").forEach((b) => b.addEventListener("click", () => {
    group = b.dataset.g!;
    document.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    render(false);
  }));
  addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== q) { e.preventDefault(); q.focus(); }
    if (e.key === "Escape") { q.value = ""; q.blur(); render(false); }
  });
  render(true);
}

const sess = document.createElement("script"); sess.src = "/session.js"; sess.defer = true; document.head.appendChild(sess);
if (shouldBoot()) { playBoot(mountHub); } else { mountHub(); }

