// Font Finder: drop in a picture with lettering, pick the words, and every open typeface in the list is drawn with the
// same words and compared shape by shape with the picture. The picture never leaves this device; only the words being
// compared are sent to the open font service to fetch those letters.
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import { icon } from "./icons";
import { KIND_LABEL, TOTAL, type Kind, type Match, candidates, findMatches, loadForPreview, shapeFromImage } from "./match";

const APP = __APP_NAME__;
const ROUTE = "font-finder";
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

// ---------- state ----------
interface Box { id: number; x: number; y: number; w: number; h: number; text: string }
let img: HTMLImageElement | null = null;
let imgUrl = "";
let boxes: Box[] = [];
const picked = new Set<number>();
let results: Match[] = [];
let kindFilter: Kind | "all" = "all";
let sample = "";
let size = 44;
let nextId = 1;

// ---------- shell ----------
const app = $("#app");
app.innerHTML = `
  <section class="intro">
    <div class="brand"><img src="/icons/${ROUTE}.svg" alt="" width="40" height="40"><h1>${APP}</h1></div>
    <button class="drop" data-act="open">
      <span class="drop-ic">${icon("text")}</span>
      <b>Drop a picture with lettering, or <u>browse</u></b>
      <span>A photo, a screenshot, a logo or a poster. You can also paste one.</span>
    </button>
    <p class="intro-note">The words are read, then drawn in ${TOTAL.toLocaleString()} open typefaces and compared with the picture, letter shape by letter shape. The picture stays on this device.</p>
  </section>

  <section class="work" hidden>
    <header class="head">
      <div class="title"><h1>${APP}</h1><p class="sub">Pick the words to match. Click a word, Shift-click to add more, or drag a box around any lettering.</p></div>
      <button class="btn btn-outline btn-sm" data-act="open">${icon("swap")}Another picture</button>
    </header>
    <div class="cols">
      <div class="canvas">
        <div class="stage"><img class="pic" alt=""><div class="boxes"></div><div class="marquee" hidden></div><div class="scanning" hidden><i></i><span>Reading the lettering…</span></div></div>
      </div>
      <aside class="side">
        <div class="panel">
          <span class="lbl">Selection</span>
          <div class="crop"><canvas></canvas><span class="crop-empty">Nothing picked yet</span></div>
          <label class="fld"><span>Text in the selection</span><input class="words" type="text" spellcheck="false" placeholder="Type the letters if they weren't read"></label>
          <button class="btn btn-primary wide" data-act="find">${icon("search")}Find the font</button>
          <div class="prog" hidden><i></i><span class="prog-t mono"></span></div>
        </div>
        <div class="panel tips">
          <p>${icon("sparkle")}<span>Best results come from a few clean, large letters on a plain background. A whole word beats a single letter.</span></p>
        </div>
      </aside>
    </div>

    <section class="results" hidden>
      <header class="r-head">
        <h2>Closest typefaces</h2>
        <div class="r-tools">
          <div class="seg kinds" role="group" aria-label="Kind">${(["all", "sans", "serif", "display", "script", "mono"] as const).map((k) => `<button data-kind="${k}"${k === "all" ? ' aria-pressed="true"' : ""}>${k === "all" ? "All" : KIND_LABEL[k as Kind]}</button>`).join("")}</div>
          <input class="sample" type="text" placeholder="Preview text" aria-label="Preview text">
          <label class="sz"><input type="range" min="24" max="96" value="44" aria-label="Preview size"></label>
        </div>
      </header>
      <div class="r-list"></div>
      <div class="r-more"><button class="btn btn-outline" data-act="more">${icon("plus")}Compare all ${TOTAL.toLocaleString()} typefaces</button></div>
    </section>
  </section>
  <div class="dropzone" aria-hidden="true"><div><b>Drop to find its font</b><span>The picture stays on this device</span></div></div>`;

const fileInput = $<HTMLInputElement>("#file-input");
const pic = $<HTMLImageElement>(".pic");
const stage = $(".stage");
const wordsIn = $<HTMLInputElement>(".words");

// ---------- open a picture ----------
async function openImage(file: Blob) {
  if (!file.type.startsWith("image/")) { toast("That isn't a picture"); return; }
  if (imgUrl) URL.revokeObjectURL(imgUrl);
  imgUrl = URL.createObjectURL(file);
  const im = new Image();
  im.src = imgUrl;
  try { await im.decode(); } catch { toast("This picture couldn't be opened"); return; }
  img = im; pic.src = imgUrl;
  boxes = []; picked.clear(); results = [];
  $(".intro").hidden = true; $(".work").hidden = false; $(".results").hidden = true;
  paintBoxes(); paintCrop();
  if (!reduced) $(".work").animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 480, easing: "cubic-bezier(.22,1,.36,1)" });
  void read();
}

/** Reads the words in the picture (on this device) and outlines each one so it can be picked. */
let worker: Awaited<ReturnType<typeof import("tesseract.js").createWorker>> | null = null;
async function read() {
  if (!img) return;
  const scan = $(".scanning");
  scan.hidden = false;
  try {
    const { createWorker } = await import("tesseract.js");
    worker ??= await createWorker("eng");
    // Read at full size for small print, and at reduced sizes, where large display lettering is read far better.
    const found: Box[] = [];
    const ks = [360, 180].map((t) => t / Math.max(img!.naturalHeight, img!.naturalWidth * 0.6)).filter((k) => k < 0.85);
    for (const [src, scale] of [[img, 1], ...ks.map((k) => [scaled(img!, k), k])] as [CanvasImageSource, number][]) {
      const { data } = await worker.recognize(src as HTMLCanvasElement, {}, { blocks: true });
      for (const b of data.blocks ?? []) for (const p of b.paragraphs ?? []) for (const l of p.lines ?? []) for (const w of l.words ?? []) {
        const t = w.text.replace(/[^\p{L}\p{N}&!?'.,-]/gu, "");
        if (!t || w.confidence < 45) continue;
        const x0 = w.bbox.x0 / scale, y0 = w.bbox.y0 / scale, x1 = w.bbox.x1 / scale, y1 = w.bbox.y1 / scale;
        if (x1 - x0 < 6 || y1 - y0 < 6) continue;
        const box = { id: nextId++, x: x0, y: y0, w: x1 - x0, h: y1 - y0, text: t };
        // The same word read in both passes is kept once.
        if (!found.some((f) => overlap(f, box) > 0.5)) found.push(box);
      }
    }
    boxes = found;
    paintBoxes();
    // Start with the tallest lettering picked, with the rest of its line: usually the headline people want.
    const big = [...boxes].sort((a, b) => b.h - a.h)[0];
    if (big) {
      for (const b of boxes) if (Math.abs(b.h - big.h) < big.h * 0.25 && Math.abs(b.y + b.h / 2 - (big.y + big.h / 2)) < big.h * 0.5) picked.add(b.id);
      paintBoxes(); paintCrop();
    }
    else toast("No words were read. Drag a box around the lettering and type what it says.");
  } catch {
    toast("The words couldn't be read here. Drag a box around the lettering and type what it says.");
  } finally { scan.hidden = true; }
}

function scaled(src: HTMLImageElement, k: number) {
  const c = document.createElement("canvas");
  c.width = Math.round(src.naturalWidth * k); c.height = Math.round(src.naturalHeight * k);
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
/** How much of the smaller box the two share. */
function overlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0;
}

// ---------- boxes and picking ----------
const pct = (v: number, of: number) => `${(v / of) * 100}%`;
function paintBoxes() {
  if (!img) return;
  const W = img.naturalWidth, H = img.naturalHeight;
  $(".boxes").innerHTML = boxes.map((b) => `<button class="bx${picked.has(b.id) ? " on" : ""}" data-id="${b.id}" style="left:${pct(b.x, W)};top:${pct(b.y, H)};width:${pct(b.w, W)};height:${pct(b.h, H)}" title="${b.text.replace(/"/g, "&quot;")}"></button>`).join("");
}
function union() {
  const sel = boxes.filter((b) => picked.has(b.id)).sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2) || a.x - b.x);
  if (!sel.length) return null;
  const x0 = Math.min(...sel.map((b) => b.x)), y0 = Math.min(...sel.map((b) => b.y));
  const x1 = Math.max(...sel.map((b) => b.x + b.w)), y1 = Math.max(...sel.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, text: sel.sort((a, b) => a.x - b.x).map((b) => b.text).join(" ") };
}
function paintCrop() {
  const u = union(), c = $<HTMLCanvasElement>(".crop canvas");
  $(".crop").classList.toggle("has", !!u);
  if (!u || !img) { wordsIn.value = ""; return; }
  const pad = u.h * 0.15;
  const sx = Math.max(0, u.x - pad), sy = Math.max(0, u.y - pad), sw = Math.min(img.naturalWidth - sx, u.w + pad * 2), sh = Math.min(img.naturalHeight - sy, u.h + pad * 2);
  const scale = Math.min(1, 560 / sw, 140 / sh);
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  c.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  wordsIn.value = u.text;
}
$(".boxes").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".bx");
  if (!b) return;
  const id = +b.dataset.id!;
  if ((e as MouseEvent).shiftKey || (e as MouseEvent).metaKey || (e as MouseEvent).ctrlKey) { if (picked.has(id)) picked.delete(id); else picked.add(id); }
  else { picked.clear(); picked.add(id); }
  paintBoxes(); paintCrop();
});
// Drag on the picture to draw a box of your own; its letters are read on their own.
stage.addEventListener("pointerdown", (e) => {
  if (!img || (e.target as HTMLElement).closest(".bx") || e.button !== 0) return;
  e.preventDefault();
  const r = pic.getBoundingClientRect(), mq = $(".marquee");
  const sx = e.clientX, sy = e.clientY;
  const clampX = (x: number) => Math.max(r.left, Math.min(r.right, x)), clampY = (y: number) => Math.max(r.top, Math.min(r.bottom, y));
  mq.hidden = false;
  const move = (m: PointerEvent) => {
    const x0 = Math.min(sx, clampX(m.clientX)), y0 = Math.min(sy, clampY(m.clientY)), x1 = Math.max(sx, clampX(m.clientX)), y1 = Math.max(sy, clampY(m.clientY));
    Object.assign(mq.style, { left: `${x0 - r.left}px`, top: `${y0 - r.top}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
  };
  move(e);
  const up = async (m: PointerEvent) => {
    removeEventListener("pointermove", move); mq.hidden = true;
    const k = img!.naturalWidth / r.width;
    const x0 = (Math.min(sx, clampX(m.clientX)) - r.left) * k, y0 = (Math.min(sy, clampY(m.clientY)) - r.top) * k;
    const w = Math.abs(clampX(m.clientX) - sx) * k, h = Math.abs(clampY(m.clientY) - sy) * k;
    if (w < 8 || h < 8) return;
    const box: Box = { id: nextId++, x: x0, y: y0, w, h, text: "" };
    boxes.push(box); picked.clear(); picked.add(box.id);
    paintBoxes(); paintCrop();
    box.text = await readCrop(box);
    if (picked.has(box.id)) paintCrop();
    if (!box.text) { wordsIn.focus(); toast("Type the letters in the box, then Find the font"); }
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", up, { once: true });
});
async function readCrop(b: Box) {
  if (!img) return "";
  try {
    const { createWorker } = await import("tesseract.js");
    worker ??= await createWorker("eng");
    const c = document.createElement("canvas");
    c.width = Math.round(b.w); c.height = Math.round(b.h);
    c.getContext("2d")!.drawImage(img, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    const { data } = await worker.recognize(c);
    return data.text.replace(/\s+/g, " ").trim();
  } catch { return ""; }
}

// ---------- matching ----------
let running = false;
async function find(all = false) {
  const u = union();
  const text = wordsIn.value.trim();
  if (!u || !img) { toast("Pick some lettering first"); return; }
  if (!text) { wordsIn.focus(); toast("Type the letters in the selection first"); return; }
  if (running) return;
  const target = shapeFromImage(img, u.x, u.y, u.w, u.h);
  if (!target) { toast("No lettering was found in the selection"); return; }
  running = true;
  document.body.classList.add("busy");
  const prog = $(".prog"), bar = $("i", prog);
  prog.hidden = false;
  try {
    results = await findMatches(target, text, all, (d, t) => { bar.style.transform = `scaleX(${d / t})`; $(".prog-t", prog).textContent = `Compared ${d} of ${t}`; });
  } finally {
    running = false; document.body.classList.remove("busy");
    prog.hidden = true; bar.style.transform = "scaleX(0)";
  }
  if (!results.length) { toast("The typefaces couldn't be fetched. Check the connection and try again."); return; }
  sample ||= "";
  $<HTMLInputElement>(".sample").placeholder = text;
  $(".results").hidden = false;
  $(".r-more").hidden = all || candidates(false).length >= TOTAL;
  paintResults(true);
  if (!all) $(".results").scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
}

function paintResults(fresh = false) {
  const top = results.filter((r) => kindFilter === "all" || r.kind === kindFilter).slice(0, 24);
  void loadForPreview(top.map((r) => r.family));
  const text = sample || wordsIn.value.trim();
  $(".r-list").innerHTML = top.map((r, i) => {
    const pctv = Math.round(r.score * 100);
    return `<article class="rc${i === 0 && kindFilter === "all" ? " first" : ""}">
      <div class="rc-top"><div><h3 style="font-family:'${r.family}', ${FALLBACK[r.kind]}">${esc(r.family)}</h3><span class="rc-kind">${KIND_LABEL[r.kind]}${r.condensed ? " · Condensed" : ""}${r.bold ? " · Bold" : ""}</span></div>
        <div class="rc-score"><b class="mono">${pctv}%</b><i style="--k:${pctv / 100}"></i></div></div>
      <p class="rc-sample" style="font-family:'${r.family}', ${FALLBACK[r.kind]};font-weight:${r.bold ? 700 : 400};font-size:${size}px">${esc(text)}</p>
      <div class="rc-acts">
        <button class="btn btn-ghost btn-sm" data-css="${esc(r.family)}|${r.bold ? 700 : 400}|${r.kind}">${icon("copy")}Copy CSS</button>
        <a class="btn btn-ghost btn-sm" href="https://fonts.google.com/specimen/${encodeURIComponent(r.family).replace(/%20/g, "+")}" target="_blank" rel="noopener noreferrer">${icon("open")}Specimen</a>
      </div>
    </article>`;
  }).join("") || `<p class="r-none">No ${kindFilter === "all" ? "" : KIND_LABEL[kindFilter as Kind].toLowerCase() + " "}typefaces in the results.</p>`;
  if (fresh && !reduced) $(".r-list").querySelectorAll<HTMLElement>(".rc").forEach((el, i) => el.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: Math.min(i, 12) * 30, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }));
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const FALLBACK: Record<Kind, string> = { sans: "sans-serif", serif: "serif", display: "sans-serif", script: "cursive", mono: "monospace" };

// ---------- toast ----------
function toast(msg: string) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = "toast glass";
  t.innerHTML = `${icon("check")}<span></span>`;
  t.querySelector("span")!.textContent = msg;
  document.body.appendChild(t);
  if (!reduced) t.animate([{ opacity: 0, transform: "translate(-50%, 12px) scale(.96)" }, { opacity: 1, transform: "translate(-50%, 0)" }], { duration: 340, easing: "cubic-bezier(.34,1.56,.64,1)" });
  setTimeout(() => t.remove(), 3000);
}

// ---------- wiring ----------
document.addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("button");
  if (!b) return;
  if (b.dataset.kind) {
    kindFilter = b.dataset.kind as Kind | "all";
    document.querySelectorAll<HTMLElement>("[data-kind]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    return paintResults(true);
  }
  if (b.dataset.css) {
    const [fam, w, kind] = b.dataset.css.split("|");
    const css = `font-family: "${fam}", ${FALLBACK[kind as Kind]};\nfont-weight: ${w};`;
    try { await navigator.clipboard.writeText(css); toast("CSS copied"); } catch { toast(css); }
    return;
  }
  switch (b.dataset.act) {
    case "open": return fileInput.click();
    case "find": return void find(false);
    case "more": return void find(true);
  }
});
fileInput.addEventListener("change", () => { const f = fileInput.files?.[0]; if (f) void openImage(f); fileInput.value = ""; });
wordsIn.addEventListener("keydown", (e) => { if (e.key === "Enter") void find(false); });
$<HTMLInputElement>(".sample").addEventListener("input", (e) => { sample = (e.target as HTMLInputElement).value; document.querySelectorAll<HTMLElement>(".rc-sample").forEach((p) => (p.textContent = sample || wordsIn.value.trim())); });
const range = $<HTMLInputElement>(".sz input");
const fill = () => range.style.setProperty("--fill", `${((+range.value - +range.min) / (+range.max - +range.min)) * 100}%`);
range.addEventListener("input", () => { size = +range.value; fill(); document.querySelectorAll<HTMLElement>(".rc-sample").forEach((p) => (p.style.fontSize = `${size}px`)); });
fill();

addEventListener("paste", (e) => {
  if ((e.target as HTMLElement).closest("input")) return;
  const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
  if (f) { e.preventDefault(); void openImage(f); }
});
let depth = 0;
const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; e.preventDefault(); if (depth++ === 0) document.body.classList.add("dropping"); });
addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener("dragleave", () => { if (depth && --depth === 0) document.body.classList.remove("dropping"); });
addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); depth = 0; document.body.classList.remove("dropping");
  const f = [...(e.dataTransfer?.files ?? [])][0];
  if (f) void openImage(f);
});

// Tells the Rédiger loading screen that the app is up.
dispatchEvent(new Event("TrunkApplicationStarted"));
