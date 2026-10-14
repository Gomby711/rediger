// Design Guide: short, practical lessons on design, photo editing, motion, colour and photography. Each lesson can
// play its video at the right moment and points to the Rédiger app to practise in. Progress is kept in this browser.
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import { icon, type IconName } from "./icons";
import data from "./lessons.json";

const APP = __APP_NAME__;
const ROUTE = "design-guide";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = <T extends HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!;

// ---------- theme: one light/dark choice shared with the rest of Rédiger ----------
const THEME = "rediger-theme";
function applyTheme(t: string | null) {
  const v = t === "light" || t === "dark" ? t : matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.dataset.theme = v;
}
try { applyTheme(localStorage.getItem(THEME)); } catch { applyTheme(null); }
addEventListener("message", (e) => { if (e.origin === location.origin && e.data?.type === "rediger-theme") applyTheme(e.data.theme); });
addEventListener("storage", (e) => { if (e.key === THEME) applyTheme(e.newValue); });

// ---------- lessons ----------
interface Lesson { id: string; g: string; t: string; i: string; v: { id: string; s: number } | null; s: { h: string; b: string[] }[] }
const LESSONS = data as Lesson[];

/** The groups, in reading order, each with the Rédiger app its lessons are practised in. */
const GROUPS: { id: string; label: string; blurb: string; icon: IconName; app?: { route: string; name: string } }[] = [
  { id: "fundamentals", label: "Fundamentals", blurb: "File formats, print, colour modes and the principles every layout rests on.", icon: "ruler", app: { route: "page-layout", name: "Page Layout" } },
  { id: "lessons", label: "Photo editing", blurb: "Layers, masks, selections, retouching and type, step by step.", icon: "image", app: { route: "photo-studio", name: "Photo Studio" } },
  { id: "advanced-photoshop", label: "Advanced photo editing", blurb: "Compositing, frequency separation, sky replacement and realism.", icon: "magic", app: { route: "photo-studio", name: "Photo Studio" } },
  { id: "ae", label: "Motion design", blurb: "Keyframes, easing, shape layers, text animation and rendering.", icon: "motion", app: { route: "motion-graphics", name: "Motion Graphics" } },
  { id: "figma", label: "Interface design", blurb: "Frames, auto layout, components, styles and prototyping.", icon: "layout", app: { route: "interface-studio", name: "Interface Studio" } },
  { id: "photo", label: "Photography", blurb: "Cameras, lenses and aspect ratios for film, print and social.", icon: "camera", app: { route: "light-table", name: "Light Table" } },
  { id: "colorspace", label: "Colour", blurb: "Colour spaces and gamuts, from sRGB to wide-gamut and print.", icon: "palette", app: { route: "colour-studio", name: "Colour Studio" } },
  { id: "ai", label: "AI image tools", blurb: "What today's image generators do well, and how to prompt them.", icon: "sparkle" },
];
const groupOf = (l: Lesson) => GROUPS.find((g) => g.id === l.g) ?? GROUPS[0];
// Lessons with an obvious home elsewhere in Rédiger point there instead of their group's app.
const APP_FOR: [RegExp, { route: string; name: string }][] = [
  [/colou?r theory|palette/i, { route: "colour-studio", name: "Colour Studio" }],
  [/file formats|jpg vs png|lossless/i, { route: "file-converter", name: "File Converter" }],
  [/typograph|text &|text,/i, { route: "font-finder", name: "Font Finder" }],
  [/raw|white balance|camera raw/i, { route: "light-table", name: "Light Table" }],
];
const appFor = (l: Lesson) => APP_FOR.find(([re]) => re.test(l.t))?.[1] ?? groupOf(l).app;

// ---------- progress ----------
const DONE = "rediger-design-guide";
const loadDone = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(DONE) ?? "[]")); } catch { return new Set(); } };
let done = loadDone();
const saveDone = () => { try { localStorage.setItem(DONE, JSON.stringify([...done])); localStorage.setItem(`${DONE}-last`, current ?? ""); } catch { /* storage blocked */ } };
let current: string | null = null;
let query = "";
const open = new Set<string>([GROUPS[0].id]);

// ---------- shell ----------
const app = $("#app");
app.innerHTML = `
  <aside class="nav">
    <button class="brand" data-go="home"><img src="/icons/${ROUTE}.svg" alt="" width="30" height="30"><b>${APP}</b></button>
    <label class="find">${icon("search")}<input type="search" placeholder="Search ${LESSONS.length} lessons" aria-label="Search lessons"></label>
    <div class="tree"></div>
    <div class="nav-foot"><div class="meter"><i></i></div><span class="mono meter-t"></span></div>
  </aside>
  <main class="read"></main>`;
const tree = $(".tree"), read = $(".read");

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** "Label: text" bullets read as a bold label and its explanation. */
const bullet = (b: string) => { const m = b.match(/^([^:]{2,48}):\s+(.+)$/); return m ? `<b>${esc(m[1])}</b> ${esc(m[2])}` : esc(b); };
const matches = (l: Lesson) => !query || `${l.t} ${l.i} ${l.s.map((s) => `${s.h} ${s.b.join(" ")}`).join(" ")}`.toLowerCase().includes(query);

function paintNav() {
  tree.innerHTML = GROUPS.map((g) => {
    const ls = LESSONS.filter((l) => l.g === g.id && matches(l));
    if (!ls.length) return "";
    const isOpen = !!query || open.has(g.id);
    const n = LESSONS.filter((l) => l.g === g.id), nd = n.filter((l) => done.has(l.id)).length;
    return `<section class="grp${isOpen ? " open" : ""}" data-g="${g.id}">
      <button class="g-head" data-toggle="${g.id}"><span class="g-ic">${icon(g.icon)}</span><span class="g-l">${g.label}</span><span class="g-n mono">${nd ? `${nd}/` : ""}${n.length}</span>${icon("caret")}</button>
      <div class="g-items">${ls.map((l) => `<button class="li${l.id === current ? " on" : ""}${done.has(l.id) ? " seen" : ""}" data-go="${l.id}"><span class="dot"></span><span>${esc(l.t)}</span></button>`).join("")}</div>
    </section>`;
  }).join("") || `<p class="none">No lessons match “${esc(query)}”.</p>`;
  const k = done.size / LESSONS.length;
  $(".meter i").style.transform = `scaleX(${k})`;
  $(".meter-t").textContent = `${done.size} of ${LESSONS.length} read`;
}

function home() {
  current = null;
  const last = (() => { try { return localStorage.getItem(`${DONE}-last`); } catch { return null; } })();
  const resume = LESSONS.find((l) => l.id === last);
  read.innerHTML = `
    <section class="hero">
      <span class="chip">${LESSONS.length} lessons · ${LESSONS.filter((l) => l.v).length} with video</span>
      <h1>Design, <em>explained plainly</em></h1>
      <p>Short, practical lessons on the fundamentals, photo editing, motion, interface design, colour and photography. Each one links to the app to practise in.</p>
      ${resume ? `<button class="btn btn-primary" data-go="${resume.id}">Continue: ${esc(resume.t)}${icon("right")}</button>` : `<button class="btn btn-primary" data-go="${LESSONS[0].id}">Start with the first lesson${icon("right")}</button>`}
    </section>
    <div class="cards">${GROUPS.map((g) => {
      const n = LESSONS.filter((l) => l.g === g.id), nd = n.filter((l) => done.has(l.id)).length;
      return `<button class="card" data-go="${n[0].id}">
        <span class="c-ic">${icon(g.icon)}</span>
        <b>${g.label}</b><span class="c-b">${g.blurb}</span>
        <span class="c-f"><span class="mono">${n.length} lessons</span><span class="c-p"><i style="--k:${nd / n.length}"></i></span></span>
      </button>`;
    }).join("")}</div>`;
  paintNav();
  read.scrollTo({ top: 0 });
  animateIn();
}

function lesson(id: string) {
  const l = LESSONS.find((x) => x.id === id);
  if (!l) return home();
  current = id;
  const g = groupOf(l), a = appFor(l);
  const list = LESSONS.filter((x) => x.g === l.g), idx = list.indexOf(l);
  const all = LESSONS.indexOf(l), prev = LESSONS[all - 1], next = LESSONS[all + 1];
  open.add(l.g);
  read.innerHTML = `
    <article class="lesson">
      <nav class="crumbs"><button data-go="home">${icon("home")}Guide</button><span>/</span><span>${g.label}</span><span class="mono pos">${idx + 1} of ${list.length}</span></nav>
      <h1>${esc(l.t)}</h1>
      <p class="intro">${esc(l.i)}</p>
      ${l.v ? `<div class="video"><button class="poster" data-play style="background-image:url(https://i.ytimg.com/vi/${l.v.id}/hqdefault.jpg)"><span class="pl">${icon("play")}</span><span class="pl-t">Play the video${l.v.s ? ` from ${Math.floor(l.v.s / 60)}:${String(l.v.s % 60).padStart(2, "0")}` : ""}</span></button></div>` : ""}
      ${l.s.map((s, i) => `<section class="sec"><h2><span class="mono">${String(i + 1).padStart(2, "0")}</span>${esc(s.h)}</h2><ul>${s.b.map((b) => `<li>${bullet(b)}</li>`).join("")}</ul></section>`).join("")}
      ${a ? `<a class="practise" href="/${a.route}/" target="_top"><span class="p-ic"><img src="/icons/${a.route}.svg" alt="" width="40" height="40"></span><span class="p-t"><span class="lbl">Practise it</span><b>Open ${a.name}</b></span>${icon("open")}</a>` : ""}
      <footer class="l-foot">
        <button class="btn ${done.has(l.id) ? "btn-outline" : "btn-primary"}" data-done="${l.id}">${icon(done.has(l.id) ? "checkFill" : "check")}${done.has(l.id) ? "Read" : "Mark as read"}</button>
        <div class="pn">
          ${prev ? `<button class="btn btn-ghost" data-go="${prev.id}">${icon("left")}<span>${esc(prev.t)}</span></button>` : ""}
          ${next ? `<button class="btn btn-outline" data-go="${next.id}"><span>${esc(next.t)}</span>${icon("right")}</button>` : ""}
        </div>
      </footer>
    </article>`;
  paintNav();
  saveDone();
  read.scrollTo({ top: 0 });
  tree.querySelector(".li.on")?.scrollIntoView({ block: "nearest" });
  animateIn();
}

function animateIn() {
  if (reduced) return;
  [...read.querySelectorAll<HTMLElement>(".hero > *, .card, .lesson > *")].slice(0, 14).forEach((el, i) => el.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 460, delay: i * 35, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }));
}

// ---------- wiring ----------
document.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const go = t.closest<HTMLElement>("[data-go]")?.dataset.go;
  if (go) { if (go === "home") { history.replaceState(null, "", location.pathname); home(); } else { history.replaceState(null, "", `#${go}`); lesson(go); } return; }
  const tg = t.closest<HTMLElement>("[data-toggle]")?.dataset.toggle;
  if (tg) { if (open.has(tg)) open.delete(tg); else open.add(tg); return paintNav(); }
  const d = t.closest<HTMLElement>("[data-done]")?.dataset.done;
  if (d) {
    if (done.has(d)) done.delete(d); else done.add(d);
    saveDone();
    const b = t.closest<HTMLElement>("[data-done]")!;
    b.className = `btn ${done.has(d) ? "btn-outline" : "btn-primary"}`;
    b.innerHTML = `${icon(done.has(d) ? "checkFill" : "check")}${done.has(d) ? "Read" : "Mark as read"}`;
    if (!reduced && done.has(d)) b.animate([{ transform: "scale(.94)" }, { transform: "scale(1.04)" }, { transform: "none" }], { duration: 360, easing: "cubic-bezier(.34,1.56,.64,1)" });
    return paintNav();
  }
  if (t.closest("[data-play]")) {
    const l = LESSONS.find((x) => x.id === current);
    if (!l?.v) return;
    $(".video").innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${l.v.id}?autoplay=1&rel=0${l.v.s ? `&start=${l.v.s}` : ""}" title="${esc(l.t)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
  }
});
$<HTMLInputElement>(".find input").addEventListener("input", (e) => { query = (e.target as HTMLInputElement).value.trim().toLowerCase(); paintNav(); });
addEventListener("keydown", (e) => {
  if ((e.target as HTMLElement).closest("input")) { if (e.key === "Escape") (e.target as HTMLInputElement).blur(); return; }
  if (e.key === "/") { e.preventDefault(); $<HTMLInputElement>(".find input").focus(); return; }
  if (!current) return;
  const i = LESSONS.findIndex((l) => l.id === current);
  if (e.key === "ArrowRight" && LESSONS[i + 1]) lesson(LESSONS[i + 1].id);
  if (e.key === "ArrowLeft" && LESSONS[i - 1]) lesson(LESSONS[i - 1].id);
});

const start = location.hash.slice(1);
if (start && LESSONS.some((l) => l.id === start)) lesson(start); else home();
// Tells the Rédiger loading screen that the app is up.
dispatchEvent(new Event("TrunkApplicationStarted"));
