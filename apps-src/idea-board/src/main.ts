// Moodboard: gather images, notes, colours and section titles on boards, laid out in a tidy grid or placed freely on
// an endless canvas, then present them one by one. Everything is kept in this browser.
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/fraunces/opsz-italic.css";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./style.css";
import { icon } from "./icons";
import { type Board, type Item, type Kind, type Stroke, deleteBlob, deleteBoard, getBlob, imageUrl, listBoards, newBoard, putBlob, saveBoard, uid } from "./store";

const APP = __APP_NAME__;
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
let boards: Board[] = [];
let board: Board;
let selected: string | null = null;
let starredOnly = false;
let query = "";
let tool: "select" | "draw" | "text" = "select";
let penColor = "#f2f1ee";
const past: string[] = [], future: string[] = [];

const NOTE_COLOURS = ["#f6e7a8", "#f8c9b8", "#cfe6c4", "#c9dcf4", "#e2d3f3", "#f2f1ee"];
const PEN_COLOURS = ["#f2f1ee", "#16150f", "#e8590c", "#3ecf8e", "#5b8def", "#e0457b"];
const DENSITY = { compact: 250, cozy: 330, comfortable: 440 } as const;

// ---------- saving and undo ----------
let saveT = 0;
const save = () => { clearTimeout(saveT); saveT = window.setTimeout(() => void saveBoard(board), 250); };
const snap = () => JSON.stringify({ items: board.items, strokes: board.strokes });
/** Call before a change the person may want to undo. */
function checkpoint() { past.push(snap()); if (past.length > 80) past.shift(); future.length = 0; syncUndo(); }
function restore(s: string) { const v = JSON.parse(s); board.items = v.items; board.strokes = v.strokes; save(); render(); }
function undo() { if (!past.length) return; future.push(snap()); restore(past.pop()!); syncUndo(); }
function redo() { if (!future.length) return; past.push(snap()); restore(future.pop()!); syncUndo(); }
function syncUndo() {
  document.querySelectorAll<HTMLButtonElement>("[data-act=undo]").forEach((b) => (b.disabled = !past.length));
  document.querySelectorAll<HTMLButtonElement>("[data-act=redo]").forEach((b) => (b.disabled = !future.length));
}

// ---------- shell ----------
const app = $("#app");
app.innerHTML = `
  <header class="bar">
    <div class="glass grp">
      <button class="board-btn" data-act="boards" title="Switch board"><span class="board-name"></span>${icon("caret")}</button>
      <span class="sep"></span>
      <div class="views" role="group" aria-label="View">
        <button data-view="grid" title="Grid (G)">${icon("grid")}<span>Grid</span></button>
        <button data-view="canvas" title="Canvas (G)">${icon("canvas")}<span>Canvas</span></button>
        <i class="views-pill" aria-hidden="true"></i>
      </div>
    </div>
    <div class="glass grp tools">
      <button class="ib" data-act="upload" title="Add images">${icon("image")}</button>
      <button class="ib" data-act="note" title="Add a note (N)">${icon("note")}</button>
      <button class="ib" data-act="colour" title="Add a colour">${icon("palette")}</button>
      <button class="ib" data-act="section" title="Add a section title">${icon("textH")}</button>
      <span class="sep"></span>
      <div class="only-grid dens" role="group" aria-label="Size">
        <button class="ib" data-dens="compact" title="Compact">${dots(3)}</button>
        <button class="ib" data-dens="cozy" title="Cozy">${dots(2)}</button>
        <button class="ib" data-dens="comfortable" title="Comfortable">${dots(1)}</button>
      </div>
      <div class="only-canvas cv-tools" role="group" aria-label="Canvas tools">
        <button class="ib" data-tool="select" title="Select and move (V)">${icon("cursor")}</button>
        <button class="ib" data-tool="draw" title="Draw (P)">${icon("pen")}</button>
        <button class="ib" data-tool="text" title="Place a note (T)">${icon("textT")}</button>
        <span class="pens">${PEN_COLOURS.map((c) => `<button class="pen" data-pen="${c}" style="--p:${c}" title="Ink ${c}"></button>`).join("")}</span>
        <span class="sep"></span>
        <button class="ib" data-act="fit" title="Fit everything (F)">${icon("fit")}</button>
      </div>
      <span class="sep"></span>
      <button class="ib" data-act="undo" title="Undo (Ctrl Z)">${icon("undo")}</button>
      <button class="ib" data-act="redo" title="Redo (Ctrl Shift Z)">${icon("redo")}</button>
    </div>
    <div class="glass grp">
      <button class="ib star-filter" data-act="starred" title="Show starred only">${icon("star")}<span>All</span></button>
      <label class="find">${icon("search")}<input id="q" type="search" placeholder="Search" autocomplete="off" aria-label="Search this board"></label>
      <button class="present" data-act="present" title="Present (P in grid)">${icon("play")}<span>Present</span></button>
    </div>
  </header>
  <main class="stage">
    <section class="grid-view"><div class="masonry"></div></section>
    <section class="canvas-view"><div class="world"><svg class="ink" aria-hidden="true"></svg></div></section>
    <div class="empty" hidden>
      <span class="chip">${APP}</span>
      <h1>Start collecting <em>ideas</em></h1>
      <p>Drag images in, paste them from anywhere, or add notes, colours and section titles. Everything stays on this device.</p>
      <div class="empty-acts"><button class="btn primary" data-act="upload">${icon("upload")}Add images</button><button class="btn" data-act="note">${icon("note")}Write a note</button><button class="btn" data-act="colour">${icon("palette")}Add a colour</button></div>
      <p class="empty-hint"><kbd>Ctrl</kbd> <kbd>V</kbd> pastes images, text and hex colours</p>
    </div>
  </main>
  <footer class="status"><span class="count"></span><span class="zoom only-canvas"></span></footer>
  <div class="dropzone" aria-hidden="true"><div><b>Drop to add to the board</b><span>Images are kept on this device</span></div></div>`;

function dots(n: number) {
  const s = n === 3 ? 3 : n === 2 ? 4.4 : 7;
  const cells = n === 3 ? [0, 1, 2] : n === 2 ? [0, 1] : [0];
  const g = 16 / (cells.length);
  return `<svg class="i" viewBox="0 0 16 16" aria-hidden="true">${cells.flatMap((r) => cells.map((c) => `<rect x="${c * g + (g - s) / 2}" y="${r * g + (g - s) / 2}" width="${s}" height="${s}" rx="1" fill="currentColor"/>`)).join("")}</svg>`;
}

const masonry = $(".masonry"), gridView = $(".grid-view"), canvasView = $(".canvas-view"), world = $(".world");
const ink = $<HTMLElement>(".ink") as unknown as SVGSVGElement;
const fileInput = $<HTMLInputElement>("#file-input");
const q = $<HTMLInputElement>("#q");

// ---------- items ----------
const visible = (i: Item) => (!starredOnly || i.star) && (!query || `${i.text ?? ""} ${i.color ?? ""} ${i.kind}`.toLowerCase().includes(query));
const byId = (id: string) => board.items.find((i) => i.id === id);
const topZ = () => board.items.reduce((m, i) => Math.max(m, i.z), 0) + 1;

/** Where a new item goes on the canvas: the middle of what is in view, nudged so a run of additions fans out. */
let spread = 0;
const onCanvas = () => board.view === "canvas";
function canvasSpot(w: number, h: number) {
  const r = canvasView.getBoundingClientRect();
  const { x, y, z } = board.cam;
  const cx = (r.width / 2 - x) / z, cy = (r.height / 2 - y) / z;
  const k = spread++ % 8;
  return { x: cx - w / 2 + (k % 4) * 36 - 54, y: cy - h / 2 + Math.floor(k / 4) * 36 - 18 };
}

async function addImages(files: File[]) {
  const imgs = files.filter((f) => f.type.startsWith("image/"));
  if (!imgs.length) return;
  checkpoint();
  for (const f of imgs) {
    const id = uid();
    await putBlob(id, f);
    const { iw, ih } = await new Promise<{ iw: number; ih: number }>((res) => {
      const im = new Image();
      im.onload = () => res({ iw: im.naturalWidth || 800, ih: im.naturalHeight || 600 });
      im.onerror = () => res({ iw: 800, ih: 600 });
      void imageUrl(id).then((u) => (im.src = u));
    });
    const w = 320, h = Math.round((w * ih) / iw);
    board.items.push({ id, kind: "image", ...canvasSpot(w, h), w, h, z: topZ(), text: f.name.replace(/\.[^.]+$/, ""), iw, ih, free: onCanvas() });
  }
  save(); render(true);
  toast(imgs.length === 1 ? "Image added" : `${imgs.length} images added`);
}

function addNote(text = "", at?: { x: number; y: number }) {
  checkpoint();
  const w = 260, h = 200;
  const item: Item = { id: uid(), kind: "note", ...(at ?? canvasSpot(w, h)), w, h, z: topZ(), free: onCanvas(), text, color: NOTE_COLOURS[board.items.filter((i) => i.kind === "note").length % NOTE_COLOURS.length] };
  board.items.push(item);
  save(); render(true);
  if (!text) editText(item.id);
}

function addColour(hex?: string) {
  checkpoint();
  const palette = ["#e8590c", "#3ecf8e", "#5b8def", "#e0457b", "#cf9a2e", "#7c6cf2", "#1f8fa6"];
  const color = hex ?? palette[board.items.filter((i) => i.kind === "colour").length % palette.length];
  const w = 200, h = 220;
  board.items.push({ id: uid(), kind: "colour", ...canvasSpot(w, h), w, h, z: topZ(), color, text: "", free: onCanvas() });
  save(); render(true);
}

function addSection(text = "") {
  checkpoint();
  const w = 520, h = 70;
  const item: Item = { id: uid(), kind: "section", ...canvasSpot(w, h), w, h, z: topZ(), text, free: onCanvas() };
  board.items.push(item);
  save(); render(true);
  editText(item.id);
}

function removeItem(id: string) {
  const it = byId(id);
  if (!it) return;
  checkpoint();
  board.items = board.items.filter((i) => i.id !== id);
  if (selected === id) selected = null;
  save(); render();
  toast(`${label(it)} removed`, "Undo", undo);
}

function duplicateItem(id: string) {
  const it = byId(id);
  if (!it) return;
  checkpoint();
  const copy: Item = { ...it, id: uid(), x: it.x + 28, y: it.y + 28, z: topZ(), free: it.free || onCanvas() };
  if (it.kind === "image") void getBlob(it.id).then((b) => b && putBlob(copy.id, b).then(() => render()));
  board.items.splice(board.items.indexOf(it) + 1, 0, copy);
  save(); render(true);
}

const label = (i: Item) => (i.kind === "image" ? "Image" : i.kind === "note" ? "Note" : i.kind === "colour" ? "Colour" : "Section");

// ---------- one item's element (shared by both views) ----------
function itemHtml(i: Item) {
  const acts = `<div class="acts">
      <button class="a${i.star ? " on" : ""}" data-a="star" title="${i.star ? "Unstar" : "Star"}">${icon(i.star ? "starFill" : "star")}</button>
      ${i.kind === "image" ? `<button class="a" data-a="download" title="Download">${icon("download")}</button>` : `<button class="a" data-a="edit" title="Edit">${icon("pencil")}</button>`}
      <button class="a" data-a="dup" title="Duplicate">${icon("copy")}</button>
      <button class="a" data-a="del" title="Remove (Delete)">${icon("trash")}</button></div>`;
  const body =
    i.kind === "image" ? `<img alt="${esc(i.text ?? "")}" draggable="false" data-src="${i.id}">${i.text ? `<span class="cap">${esc(i.text)}</span>` : ""}`
    : i.kind === "note" ? `<div class="txt" data-edit>${esc(i.text ?? "")}</div>`
    : i.kind === "colour" ? `<div class="sw" style="background:${i.color}"></div><div class="hex"><b>${(i.color ?? "").toUpperCase()}</b><span>${rgb(i.color ?? "#000")}</span></div><input type="color" value="${i.color}" tabindex="-1" aria-label="Change colour">`
    : `<h2 class="txt" data-edit>${esc(i.text ?? "")}</h2>`;
  return `<div class="it k-${i.kind}${i.id === selected ? " sel" : ""}${i.star ? " starred" : ""}" data-id="${i.id}" style="${i.kind === "note" ? `--paper:${i.color};` : ""}" tabindex="0">${body}${acts}${i.kind !== "section" ? `<span class="star-dot" aria-hidden="true">${icon("starFill")}</span>` : ""}<span class="rz" aria-hidden="true"></span></div>`;
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
function rgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return `RGB ${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}
function loadImages(root: ParentNode) {
  root.querySelectorAll<HTMLImageElement>("img[data-src]").forEach((im) => { void imageUrl(im.dataset.src!).then((u) => { if (u) im.src = u; }); im.removeAttribute("data-src"); });
}

// ---------- grid view: a masonry in board order, section titles across the full width ----------
function layoutGrid(animateIn = false) {
  const W = gridView.clientWidth - 64;
  const colW = DENSITY[board.density];
  const gap = board.density === "compact" ? 10 : 16;
  const cols = Math.max(1, Math.floor((W + gap) / (colW + gap)));
  const cw = (W - gap * (cols - 1)) / cols;
  const heights = new Array(cols).fill(0);
  const placed = new Set<string>();
  masonry.querySelectorAll<HTMLElement>(".it").forEach((el) => {
    const i = byId(el.dataset.id!)!;
    placed.add(i.id);
    let x = 0, y = 0, w = cw, h: number;
    if (i.kind === "section") {
      const top = Math.max(...heights);
      w = W; h = 64; y = top + (top ? 22 : 0);
      heights.fill(y + h + gap);
    } else {
      const c = heights.indexOf(Math.min(...heights));
      x = c * (cw + gap); y = heights[c];
      h = i.kind === "image" ? Math.round((cw * (i.ih ?? 3)) / (i.iw ?? 4)) + (i.text && board.density !== "compact" ? 0 : 0) : i.kind === "colour" ? Math.round(cw * 0.66) : Math.max(140, Math.min(cw * 1.1, 90 + (i.text?.length ?? 0) * 0.9));
      heights[c] = y + h + gap;
    }
    if (el.dataset.dragging) return;
    el.style.width = `${w}px`; el.style.height = `${h}px`;
    el.style.transform = `translate(${x}px, ${y}px)`;
    el.dataset.gx = String(x); el.dataset.gy = String(y);
  });
  masonry.style.height = `${Math.max(...heights, 0) + 40}px`;
  if (animateIn && !reduced) masonry.querySelectorAll<HTMLElement>(".it.new").forEach((el, k) => el.animate([{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], { duration: 420, delay: k * 40, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }));
  masonry.querySelectorAll(".it.new").forEach((el) => el.classList.remove("new"));
}

// ---------- canvas view: pan, zoom, move, resize and draw ----------
function applyCam() {
  const { x, y, z } = board.cam;
  world.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
  canvasView.style.setProperty("--dot", `${24 * z}px`);
  canvasView.style.backgroundPosition = `${x}px ${y}px`;
  $(".zoom").textContent = `${Math.round(z * 100)}%`;
}
/** Items not yet placed by hand sit on the canvas in the grid's order: four columns, section titles across. */
function arrangeCanvas() {
  const COLS = 4, CW = 300, GAP = 24, W = COLS * CW + (COLS - 1) * GAP;
  const heights = new Array(COLS).fill(0);
  for (const i of board.items) {
    if (i.free) continue;
    if (i.kind === "section") {
      const top = Math.max(...heights);
      Object.assign(i, { x: 0, y: top + (top ? 40 : 0), w: W, h: 70 });
      heights.fill(i.y + i.h + GAP);
      continue;
    }
    const c = heights.indexOf(Math.min(...heights));
    const h = i.kind === "image" ? Math.round((CW * (i.ih ?? 3)) / (i.iw ?? 4)) : i.kind === "colour" ? 220 : 220;
    Object.assign(i, { x: c * (CW + GAP), y: heights[c], w: CW, h });
    heights[c] += h + GAP;
  }
}
function layoutCanvas() {
  arrangeCanvas();
  world.querySelectorAll<HTMLElement>(".it").forEach((el) => {
    const i = byId(el.dataset.id!)!;
    Object.assign(el.style, { width: `${i.w}px`, height: `${i.h}px`, transform: `translate(${i.x}px, ${i.y}px)`, zIndex: String(i.z) });
  });
  drawInk();
}
function drawInk() {
  ink.innerHTML = board.strokes.map((s) => `<path d="${path(s.points)}" stroke="${s.color}" stroke-width="${s.width}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
}
function path(p: number[]) {
  if (p.length < 4) return "";
  let d = `M${p[0]} ${p[1]}`;
  for (let k = 2; k < p.length - 2; k += 2) d += ` Q${p[k]} ${p[k + 1]} ${(p[k] + p[k + 2]) / 2} ${(p[k + 1] + p[k + 3]) / 2}`;
  return d + ` L${p[p.length - 2]} ${p[p.length - 1]}`;
}
function fit(animate = true) {
  const r = canvasView.getBoundingClientRect();
  const its = board.items.filter(visible);
  if (!its.length) { board.cam = { x: r.width / 2, y: r.height / 2, z: 1 }; applyCam(); return; }
  const x0 = Math.min(...its.map((i) => i.x)), y0 = Math.min(...its.map((i) => i.y));
  const x1 = Math.max(...its.map((i) => i.x + i.w)), y1 = Math.max(...its.map((i) => i.y + i.h));
  const z = Math.min(1.4, Math.max(0.15, Math.min((r.width - 160) / (x1 - x0), (r.height - 200) / (y1 - y0))));
  const to = { x: r.width / 2 - ((x0 + x1) / 2) * z, y: r.height / 2 + 20 - ((y0 + y1) / 2) * z, z };
  if (!animate || reduced) { board.cam = to; applyCam(); save(); return; }
  const from = { ...board.cam }, t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 520), e = 1 - Math.pow(1 - k, 4);
    board.cam = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: from.z + (to.z - from.z) * e };
    applyCam();
    if (k < 1) requestAnimationFrame(step); else save();
  };
  requestAnimationFrame(step);
}
const toWorld = (cx: number, cy: number) => { const r = canvasView.getBoundingClientRect(); const { x, y, z } = board.cam; return { x: (cx - r.left - x) / z, y: (cy - r.top - y) / z }; };

canvasView.addEventListener("wheel", (e) => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) {
    const r = canvasView.getBoundingClientRect(), { x, y, z } = board.cam;
    const nz = Math.min(4, Math.max(0.1, z * Math.exp(-e.deltaY * 0.0022)));
    const px = e.clientX - r.left, py = e.clientY - r.top;
    board.cam = { x: px - ((px - x) / z) * nz, y: py - ((py - y) / z) * nz, z: nz };
  } else board.cam = { ...board.cam, x: board.cam.x - e.deltaX, y: board.cam.y - e.deltaY };
  applyCam(); save();
}, { passive: false });

let spaceDown = false;
canvasView.addEventListener("pointerdown", (e) => {
  if (e.button === 1 || (e.button === 0 && (spaceDown || (!(e.target as HTMLElement).closest(".it") && tool === "select")))) {
    // Pan: drag the empty canvas (or anywhere with Space held, or the middle button).
    if (!(e.target as HTMLElement).closest(".it")) select(null);
    const sx = e.clientX, sy = e.clientY, { x, y } = board.cam;
    canvasView.classList.add("panning");
    const move = (m: PointerEvent) => { board.cam = { ...board.cam, x: x + m.clientX - sx, y: y + m.clientY - sy }; applyCam(); };
    const up = () => { canvasView.classList.remove("panning"); removeEventListener("pointermove", move); save(); };
    addEventListener("pointermove", move); addEventListener("pointerup", up, { once: true });
    return;
  }
  if (e.button !== 0) return;
  if (tool === "draw") {
    checkpoint();
    const s: Stroke = { id: uid(), color: penColor, width: 4 / Math.max(board.cam.z, 0.25), points: [] };
    const add = (m: PointerEvent) => { const p = toWorld(m.clientX, m.clientY); s.points.push(Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10); };
    add(e); board.strokes.push(s);
    const move = (m: PointerEvent) => { add(m); drawInk(); };
    const up = () => { removeEventListener("pointermove", move); if (s.points.length < 4) board.strokes.pop(); drawInk(); save(); };
    addEventListener("pointermove", move); addEventListener("pointerup", up, { once: true });
    return;
  }
  if (tool === "text" && !(e.target as HTMLElement).closest(".it")) {
    // Stop the browser's own mouse-down focus change, which would take the focus from the new note and discard it empty.
    e.preventDefault();
    const p = toWorld(e.clientX, e.clientY);
    addNote("", { x: p.x - 130, y: p.y - 30 });
    setTool("select");
  }
});

/** Dragging an item: on the canvas it moves freely (or resizes from its corner); in the grid it changes its place. */
function itemPointer(e: PointerEvent) {
  const el = (e.target as HTMLElement).closest<HTMLElement>(".it");
  if (!el || e.button !== 0 || (e.target as HTMLElement).closest(".acts, [contenteditable=true], input")) return;
  if (board.view === "canvas" && (tool !== "select" || spaceDown)) return;
  const i = byId(el.dataset.id!)!;
  select(i.id);
  const sx = e.clientX, sy = e.clientY;
  let moved = false;
  const resizing = !!(e.target as HTMLElement).closest(".rz") && board.view === "canvas";
  const start = { ...i };
  if (board.view === "canvas") {
    i.z = topZ(); el.style.zIndex = String(i.z);
    const move = (m: PointerEvent) => {
      const dx = (m.clientX - sx) / board.cam.z, dy = (m.clientY - sy) / board.cam.z;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      if (!moved) { moved = true; checkpoint(); i.free = true; }
      if (resizing) {
        i.w = Math.max(80, start.w + dx);
        i.h = i.kind === "image" ? Math.round((i.w * (i.ih ?? 3)) / (i.iw ?? 4)) : Math.max(50, start.h + dy);
      } else { i.x = start.x + dx; i.y = start.y + dy; }
      el.style.width = `${i.w}px`; el.style.height = `${i.h}px`; el.style.transform = `translate(${i.x}px, ${i.y}px)`;
    };
    const up = () => { removeEventListener("pointermove", move); el.classList.remove("lifting"); if (moved) { settle(el); save(); } };
    el.classList.add("lifting");
    addEventListener("pointermove", move); addEventListener("pointerup", up, { once: true });
    return;
  }
  // Grid: lift the card and slide the others out of the way as it passes them.
  const ox = Number(el.dataset.gx), oy = Number(el.dataset.gy);
  const mr = masonry.getBoundingClientRect();
  const move = (m: PointerEvent) => {
    const dx = m.clientX - sx, dy = m.clientY - sy;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    if (!moved) { moved = true; checkpoint(); el.dataset.dragging = "1"; el.classList.add("lifting"); }
    el.style.transform = `translate(${ox + dx}px, ${oy + dy}px) rotate(${Math.max(-3, Math.min(3, dx / 60))}deg)`;
    const px = m.clientX - mr.left, py = m.clientY - mr.top;
    let best: HTMLElement | null = null, bd = Infinity;
    masonry.querySelectorAll<HTMLElement>(".it:not([data-dragging])").forEach((o) => {
      const cx = Number(o.dataset.gx) + o.offsetWidth / 2, cy = Number(o.dataset.gy) + o.offsetHeight / 2;
      const d = Math.hypot(cx - px, cy - py);
      if (d < bd) { bd = d; best = o; }
    });
    if (!best || bd > 200) return;
    const target = byId((best as HTMLElement).dataset.id!)!;
    const from = board.items.indexOf(i), to = board.items.indexOf(target);
    if (from === to) return;
    board.items.splice(from, 1);
    board.items.splice(board.items.indexOf(target) + (to > from ? 1 : 0), 0, i);
    // Re-order the elements to match, then let the others glide to their new places.
    masonry.querySelectorAll(".it").forEach(() => {});
    const els = new Map([...masonry.querySelectorAll<HTMLElement>(".it")].map((x) => [x.dataset.id!, x]));
    board.items.filter(visible).forEach((x) => { const n = els.get(x.id); if (n) masonry.appendChild(n); });
    layoutGrid();
  };
  const up = () => {
    removeEventListener("pointermove", move);
    if (!moved) return;
    delete el.dataset.dragging; el.classList.remove("lifting"); settle(el);
    layoutGrid(); save();
  };
  addEventListener("pointermove", move); addEventListener("pointerup", up, { once: true });
}
// A dropped card lands with a small spring (the keyframes are in the shared polish layer).
function settle(el: HTMLElement) { el.classList.add("rd-settle"); setTimeout(() => el.classList.remove("rd-settle"), 460); }
masonry.addEventListener("pointerdown", itemPointer);
world.addEventListener("pointerdown", itemPointer);

// ---------- item actions ----------
function itemClick(e: MouseEvent) {
  const el = (e.target as HTMLElement).closest<HTMLElement>(".it");
  if (!el) { if (!(e.target as HTMLElement).closest(".acts")) select(null); return; }
  const i = byId(el.dataset.id!)!;
  const a = (e.target as HTMLElement).closest<HTMLElement>("[data-a]")?.dataset.a;
  if (a === "star") { checkpoint(); i.star = !i.star; save(); render(); pop(el.querySelector(".star-dot")); return; }
  if (a === "del") return removeItem(i.id);
  if (a === "dup") return duplicateItem(i.id);
  if (a === "download") { void getBlob(i.id).then((b) => { if (!b) return; const u = URL.createObjectURL(b); const l = document.createElement("a"); l.href = u; l.download = `${i.text || "image"}.${(b.type.split("/")[1] || "png").replace("jpeg", "jpg")}`; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }); return; }
  if (a === "edit") { if (i.kind === "colour") el.querySelector<HTMLInputElement>("input[type=color]")!.click(); else editText(i.id); return; }
  if (i.kind === "colour" && (e.target as HTMLElement).closest(".hex")) { void navigator.clipboard?.writeText((i.color ?? "").toUpperCase()); toast(`${(i.color ?? "").toUpperCase()} copied`); }
}
masonry.addEventListener("click", itemClick);
world.addEventListener("click", itemClick);
for (const root of [masonry, world]) {
  root.addEventListener("dblclick", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>(".it");
    if (!el) return;
    const i = byId(el.dataset.id!)!;
    if (i.kind === "note" || i.kind === "section") editText(i.id);
    else if (i.kind === "colour") el.querySelector<HTMLInputElement>("input[type=color]")!.click();
    else if (i.kind === "image") present(board.items.filter(visible).indexOf(i));
  });
  root.addEventListener("input", (e) => {
    const inp = e.target as HTMLInputElement;
    if (inp.type !== "color") return;
    const el = inp.closest<HTMLElement>(".it")!, i = byId(el.dataset.id!)!;
    i.color = inp.value;
    el.querySelector<HTMLElement>(".sw")!.style.background = inp.value;
    el.querySelector(".hex b")!.textContent = inp.value.toUpperCase();
    el.querySelector(".hex span")!.textContent = rgb(inp.value);
    save();
  });
  root.addEventListener("change", (e) => { if ((e.target as HTMLInputElement).type === "color") checkpoint(); });
}

function editText(id: string) {
  const el = document.querySelector<HTMLElement>(`.it[data-id="${id}"] [data-edit]`);
  const i = byId(id);
  if (!el || !i) return;
  select(id);
  el.contentEditable = "true";
  el.focus();
  const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
  const s = getSelection(); s?.removeAllRanges(); s?.addRange(r);
  const before = i.text ?? "";
  const done = () => {
    el.contentEditable = "false";
    const text = el.innerText.trim();
    if (text !== before) { past.push(JSON.stringify({ items: board.items.map((x) => (x.id === id ? { ...x, text: before } : x)), strokes: board.strokes })); future.length = 0; syncUndo(); i.text = text; save(); }
    if (!text && (i.kind === "note" || i.kind === "section")) { board.items = board.items.filter((x) => x.id !== id); save(); render(); return; }
    if (board.view === "grid") layoutGrid();
  };
  el.addEventListener("blur", done, { once: true });
  el.addEventListener("keydown", (k) => { if (k.key === "Escape" || (k.key === "Enter" && (i.kind === "section" || k.metaKey || k.ctrlKey))) { k.preventDefault(); el.blur(); } });
}

function select(id: string | null) {
  selected = id;
  document.querySelectorAll(".it.sel").forEach((e) => e.classList.remove("sel"));
  if (id) document.querySelectorAll(`.it[data-id="${id}"]`).forEach((e) => e.classList.add("sel"));
}

function pop(el: Element | null) { if (el && !reduced) (el as HTMLElement).animate([{ transform: "scale(.4)" }, { transform: "scale(1.35)" }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(.34,1.56,.64,1)" }); }

// ---------- rendering ----------
function render(animateIn = false) {
  const shown = board.items.filter(visible);
  const before = new Set([...document.querySelectorAll<HTMLElement>(".it")].map((e) => e.dataset.id));
  const html = shown.map(itemHtml).join("");
  if (board.view === "grid") {
    masonry.innerHTML = html;
    masonry.querySelectorAll<HTMLElement>(".it").forEach((el) => { if (!before.has(el.dataset.id)) el.classList.add("new"); });
    loadImages(masonry);
    layoutGrid(animateIn);
  } else {
    world.querySelectorAll(".it").forEach((e) => e.remove());
    world.insertAdjacentHTML("beforeend", html);
    loadImages(world);
    layoutCanvas();
    if (animateIn && !reduced) world.querySelectorAll<HTMLElement>(".it").forEach((el) => { if (!before.has(el.dataset.id)) el.animate([{ opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1 }], { duration: 420, easing: "cubic-bezier(.22,1,.36,1)", composite: "add" }); });
  }
  const empty = !board.items.length && !board.strokes.length;
  $(".empty").hidden = !empty;
  document.body.classList.toggle("is-empty", empty);
  const n = board.items.length;
  $(".count").textContent = `${n} ${n === 1 ? "item" : "items"}${shown.length !== n ? ` · ${shown.length} shown` : ""}`;
  $(".board-name").textContent = board.name;
  document.title = `${board.name} · ${APP}`;
}

function setView(v: "grid" | "canvas", animate = true) {
  board.view = v;
  document.body.dataset.view = v;
  document.querySelectorAll<HTMLElement>(".views [data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === v)));
  movePill(animate);
  save();
  render(animate);
  if (v === "canvas") { applyCam(); if (!board.cam.x && !board.cam.y) fit(false); }
}
function movePill(animate: boolean) {
  const b = document.querySelector<HTMLElement>(`.views [aria-pressed="true"]`), pill = $(".views-pill");
  if (!b) return;
  pill.style.transition = animate && !reduced ? "" : "none";
  pill.style.width = `${b.offsetWidth}px`; pill.style.transform = `translateX(${b.offsetLeft}px)`;
}
function setDensity(d: Board["density"]) {
  board.density = d;
  document.querySelectorAll<HTMLElement>("[data-dens]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dens === d)));
  save(); if (board.view === "grid") layoutGrid();
}
function setTool(t: typeof tool) {
  tool = t;
  canvasView.dataset.tool = t;
  document.querySelectorAll<HTMLElement>("[data-tool]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tool === t)));
}
function setPen(c: string) {
  penColor = c;
  document.querySelectorAll<HTMLElement>("[data-pen]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pen === c)));
}

// ---------- boards menu ----------
async function openBoard(b: Board) {
  board = b;
  past.length = 0; future.length = 0; syncUndo();
  selected = null;
  try { localStorage.setItem("rediger-moodboard-last", b.id); } catch { /* storage blocked */ }
  setDensity(b.density);
  setView(b.view, false);
}

function boardsMenu() {
  document.querySelector(".menu")?.remove();
  const m = document.createElement("div");
  m.className = "menu glass";
  m.innerHTML = `<p class="mh">Boards</p>${boards.map((b) => `<button class="mi${b.id === board.id ? " on" : ""}" data-b="${b.id}"><span>${esc(b.name)}</span><small>${b.items.length}</small></button>`).join("")}
    <span class="msep"></span>
    <button class="mi" data-m="new">${icon("plus")}New board</button>
    <button class="mi" data-m="rename">${icon("pencil")}Rename this board</button>
    <button class="mi" data-m="dup">${icon("copy")}Duplicate this board</button>
    <button class="mi danger" data-m="del">${icon("trash")}Delete this board</button>`;
  document.body.appendChild(m);
  const r = $(".board-btn").getBoundingClientRect();
  Object.assign(m.style, { left: `${r.left}px`, top: `${r.bottom + 10}px` });
  if (!reduced) m.animate([{ opacity: 0, transform: "translateY(-6px) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(.22,1,.36,1)" });
  const close = () => { m.remove(); removeEventListener("pointerdown", out, true); };
  const out = (e: Event) => { if (!m.contains(e.target as Node) && !(e.target as HTMLElement).closest(".board-btn")) close(); };
  addEventListener("pointerdown", out, true);
  m.addEventListener("click", async (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!t) return;
    close();
    if (t.dataset.b) { const b = boards.find((x) => x.id === t.dataset.b)!; await saveBoard(board); await openBoard(b); return; }
    if (t.dataset.m === "new") { const b = newBoard(`Board ${boards.length + 1}`); boards.unshift(b); await saveBoard(b); await openBoard(b); renameBoard(); return; }
    if (t.dataset.m === "rename") return renameBoard();
    if (t.dataset.m === "dup") {
      const b: Board = JSON.parse(JSON.stringify(board)); b.id = uid(); b.name = `${board.name} copy`;
      for (const it of b.items) if (it.kind === "image") { const old = it.id; it.id = uid(); const blob = await getBlob(old); if (blob) await putBlob(it.id, blob); }
      boards.unshift(b); await saveBoard(b); await openBoard(b); toast("Board duplicated"); return;
    }
    if (t.dataset.m === "del") {
      if (!confirm(`Delete “${board.name}” and everything on it? This can't be undone.`)) return;
      await deleteBoard(board);
      boards = boards.filter((x) => x.id !== board.id);
      if (!boards.length) { const b = newBoard(); boards = [b]; await saveBoard(b); }
      await openBoard(boards[0]); toast("Board deleted");
    }
  });
}
function renameBoard() {
  const n = $(".board-name");
  n.contentEditable = "true"; n.focus();
  const r = document.createRange(); r.selectNodeContents(n); const s = getSelection(); s?.removeAllRanges(); s?.addRange(r);
  const done = () => { n.contentEditable = "false"; board.name = n.textContent?.trim() || "Untitled board"; render(); save(); };
  n.addEventListener("blur", done, { once: true });
  n.addEventListener("keydown", (k) => { if (k.key === "Enter" || k.key === "Escape") { k.preventDefault(); n.blur(); } });
}

// ---------- present: one item at a time, full screen ----------
function present(start = 0) {
  const list = board.items.filter((i) => visible(i));
  if (!list.length) { toast("Nothing to present yet"); return; }
  let k = Math.max(0, Math.min(start, list.length - 1));
  const el = document.createElement("div");
  el.className = "show";
  el.innerHTML = `<div class="show-slide"></div><div class="show-ui"><button class="ib" data-s="prev" title="Previous">${icon("left")}</button><span class="show-n"></span><button class="ib" data-s="next" title="Next">${icon("right")}</button><button class="ib" data-s="close" title="Close (Esc)">${icon("close")}</button></div>`;
  document.body.appendChild(el);
  void el.requestFullscreen?.().catch(() => {});
  const slide = $(".show-slide", el);
  const paint = async (dir: number) => {
    const i = list[k];
    const html = i.kind === "image" ? `<img alt="" src="${await imageUrl(i.id)}">${i.text ? `<p class="show-cap">${esc(i.text)}</p>` : ""}`
      : i.kind === "note" ? `<blockquote style="--paper:${i.color}">${esc(i.text ?? "")}</blockquote>`
      : i.kind === "colour" ? `<div class="show-sw" style="background:${i.color}"><b>${(i.color ?? "").toUpperCase()}</b><span>${rgb(i.color ?? "#000")}</span></div>`
      : `<h1>${esc(i.text ?? "")}</h1>`;
    slide.innerHTML = html;
    $(".show-n", el).textContent = `${k + 1} / ${list.length}`;
    if (!reduced) slide.animate([{ opacity: 0, transform: `translateX(${dir * 40}px) scale(.98)` }, { opacity: 1, transform: "none" }], { duration: 480, easing: "cubic-bezier(.22,1,.36,1)" });
  };
  const go = (d: number) => { const n = k + d; if (n < 0 || n >= list.length) return; k = n; void paint(d); };
  const close = () => { removeEventListener("keydown", key, true); if (document.fullscreenElement) void document.exitFullscreen(); el.remove(); };
  const key = (e: KeyboardEvent) => {
    if (["ArrowRight", " ", "PageDown"].includes(e.key)) { e.preventDefault(); go(1); }
    else if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); go(-1); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
    e.stopPropagation();
  };
  addEventListener("keydown", key, true);
  el.addEventListener("click", (e) => {
    const s = (e.target as HTMLElement).closest<HTMLElement>("[data-s]")?.dataset.s;
    if (s === "prev") go(-1); else if (s === "next") go(1); else if (s === "close") close();
    else if (!(e.target as HTMLElement).closest(".show-ui")) go(e.clientX > innerWidth / 2 ? 1 : -1);
  });
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && el.isConnected) close(); }, { once: true });
  void paint(0);
}

// ---------- toasts ----------
function toast(msg: string, action?: string, run?: () => void) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = "toast glass";
  t.innerHTML = `${icon("check")}<span>${esc(msg)}</span>${action ? `<button>${action}</button>` : ""}`;
  document.body.appendChild(t);
  t.querySelector("button")?.addEventListener("click", () => { run?.(); t.remove(); });
  if (!reduced) t.animate([{ opacity: 0, transform: "translate(-50%, 14px) scale(.96)" }, { opacity: 1, transform: "translate(-50%, 0)" }], { duration: 360, easing: "cubic-bezier(.34,1.56,.64,1)" });
  setTimeout(() => t.remove(), 3200);
}

// ---------- toolbar, keys, drop and paste ----------
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("button");
  if (!b) return;
  if (b.dataset.view && b.closest(".views")) return setView(b.dataset.view as "grid" | "canvas");
  if (b.dataset.dens) return setDensity(b.dataset.dens as Board["density"]);
  if (b.dataset.tool) return setTool(b.dataset.tool as typeof tool);
  if (b.dataset.pen) { setPen(b.dataset.pen); setTool("draw"); return; }
  switch (b.dataset.act) {
    case "boards": return boardsMenu();
    case "upload": return fileInput.click();
    case "note": return addNote();
    case "colour": return addColour();
    case "section": return addSection();
    case "undo": return undo();
    case "redo": return redo();
    case "fit": return fit();
    case "present": return present(selected ? board.items.filter(visible).findIndex((i) => i.id === selected) : 0);
    case "starred": {
      starredOnly = !starredOnly;
      b.classList.toggle("on", starredOnly);
      b.innerHTML = `${icon(starredOnly ? "starFill" : "star")}<span>${starredOnly ? "Starred" : "All"}</span>`;
      return render();
    }
  }
});
fileInput.addEventListener("change", () => { if (fileInput.files?.length) void addImages([...fileInput.files]); fileInput.value = ""; });
q.addEventListener("input", () => { query = q.value.trim().toLowerCase(); render(); });

const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement; return t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName); };
addEventListener("keydown", (e) => {
  if (e.key === " " && !typing(e)) spaceDown = true, canvasView.classList.add("space");
  if (typing(e)) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
  if (mod && e.key.toLowerCase() === "d" && selected) { e.preventDefault(); duplicateItem(selected); return; }
  if (mod) return;
  if ((e.key === "Delete" || e.key === "Backspace") && selected) { e.preventDefault(); removeItem(selected); return; }
  const k = e.key.toLowerCase();
  if (k === "g") setView(board.view === "grid" ? "canvas" : "grid");
  else if (k === "n") addNote();
  else if (k === "f" && board.view === "canvas") fit();
  else if (k === "v" && board.view === "canvas") setTool("select");
  else if (k === "p" && board.view === "canvas") setTool("draw");
  else if (k === "t" && board.view === "canvas") setTool("text");
  else if (k === "/") { e.preventDefault(); q.focus(); }
  else if (k === "escape") select(null);
});
addEventListener("keyup", (e) => { if (e.key === " ") { spaceDown = false; canvasView.classList.remove("space"); } });

let depth = 0;
const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; e.preventDefault(); if (depth++ === 0) document.body.classList.add("dropping"); });
addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener("dragleave", () => { if (depth && --depth === 0) document.body.classList.remove("dropping"); });
addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); depth = 0; document.body.classList.remove("dropping");
  void addImages([...(e.dataTransfer?.files ?? [])]);
});

// Paste: images become images, a hex colour becomes a swatch, other text becomes a note.
addEventListener("paste", (e) => {
  if (typing(e as unknown as KeyboardEvent)) return;
  const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
  if (files.length) { e.preventDefault(); void addImages(files); return; }
  const text = e.clipboardData?.getData("text/plain")?.trim();
  if (!text) return;
  e.preventDefault();
  if (/^#?[0-9a-f]{6}$/i.test(text)) addColour(`#${text.replace("#", "").toLowerCase()}`);
  else addNote(text);
});

addEventListener("resize", () => { movePill(false); if (board.view === "grid") layoutGrid(); });

// ---------- start ----------
(async () => {
  boards = await listBoards();
  if (!boards.length) { const b = newBoard(); boards = [b]; await saveBoard(b); }
  let last: string | null = null;
  try { last = localStorage.getItem("rediger-moodboard-last"); } catch { /* storage blocked */ }
  setTool("select"); setPen(PEN_COLOURS[0]);
  await openBoard(boards.find((b) => b.id === last) ?? boards[0]);
  // Images whose items were removed (and are past undoing) are cleared out of storage.
  void (async () => {
    const keep = new Set(boards.flatMap((b) => b.items.map((i) => i.id)));
    const d = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open("rediger-moodboard"); r.onsuccess = () => res(r.result); });
    const keys = await new Promise<IDBValidKey[]>((res) => { const r = d.transaction("blobs").objectStore("blobs").getAllKeys(); r.onsuccess = () => res(r.result); });
    for (const k of keys) if (!keep.has(String(k))) await deleteBlob(String(k));
  })();
  // Tells the Rédiger loading screen that the app is up.
  dispatchEvent(new Event("TrunkApplicationStarted"));
})();

export type { Kind };
