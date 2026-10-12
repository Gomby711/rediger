import "./style.css";
import { icons } from "./icons";
import { applyTheme, getTheme, initTheme } from "./theme";
import { irisTheme } from "./iris";
import { showToast } from "./toast";
import { buildIntro, canister, errorMoment, reducedMotion, setOdometer, uploadPortal, verifiedSeal } from "./fx";

/** Lets an entrance animation survive DOM re-renders: returns the class + a (negative) delay that resumes it. */
const motionStart = new Map<string, number>();
function resume(key: string, durMs: number, cls: string): { cls: string; style: string } {
  const t0 = motionStart.get(key);
  if (t0 === undefined) return { cls: "", style: "" };
  const elapsed = performance.now() - t0;
  if (elapsed > durMs) return { cls: "", style: "" };
  return { cls, style: `animation-delay:${(-elapsed).toFixed(0)}ms;` };
}
let holdDeal = false;
const prevIndex = new Map<string, number>();
import { pool, CancelledError } from "./pool";
import { Build, fmtBytes, fmtD, fmtIn, targetDpi, type BuildResult, type BuildSettings, type StageKey, type Trial } from "./build";
import { commonTitle, pageNumberOf, sortByPageNumber } from "./order";
import { clearScratch, getScratchFile } from "./engine/storage";
import { isHeif } from "./engine/heic";
import type { TiffInfo } from "./engine/tiff";

initTheme();
// Opened inside a Rédiger window (an iframe): the window bar provides the light/dark switch.
if (window.top !== window.self) document.documentElement.classList.add("in-rediger");

interface PageItem {
  id: string;
  file: File;
  info: TiffInfo | null;
  error: string | null;
  thumb: { url: string; w: number; h: number } | null;
  thumbFrac: number;
  thumbNote?: string;
  /** iPhone HEIC photo: the original, before it was decoded to an uncompressed TIFF (item.file). */
  heic?: { file: File; scratch: string | null };
  /** Re-dropped copy of a file that was already in the list. */
  replaced?: boolean;
  ackAlpha: boolean;
}

const settings = {
  mode: "lossless" as "lossless" | "target",
  capMB: 500,
  retag: false,
  retagDpi: 150,
  deepVerify: true,
  split: false,
  splitMB: 25,
  title: "",
  titleTouched: false,
};

let pages: PageItem[] = [];
let orderConfirmed = false;
let build: Build | null = null;
let result: BuildResult | null = null;
let resultUrl: string | null = null;
/** The finished PDF, kept ready so a tap can save it immediately (iPhone needs the save inside the tap). */
let resultFile: File | null = null;
/** Phone-width layout (portrait phones): compact cards, bottom action bar, collapsed details. */
const phoneMq = window.matchMedia("(max-width: 640px)");
const phone = () => phoneMq.matches;
/** Cards whose "Details" section is open on phones (kept across re-renders). */
const openMore = new Set<string>();
/** Touch-first device (no hover, coarse pointer). */
const touchUI = () => window.matchMedia("(hover: none) and (pointer: coarse)").matches;
/** iPhone / iPad (iPadOS reports itself as a Mac with touch). */
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
let idSeq = 0;

const app = document.querySelector<HTMLDivElement>("#app")!;
const fileInput = document.querySelector<HTMLInputElement>("#file-input")!;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;

/** Real format from the first bytes — extensions and MIME types are unreliable across OSes. */
async function sniff(f: File): Promise<"tiff" | "png" | "jpeg" | "heic" | "psd" | null> {
  try {
    const b = new Uint8Array(await f.slice(0, 64).arrayBuffer());
    if (isHeif(b)) return "heic";
    if ((b[0] === 0x49 && b[1] === 0x49 && (b[2] === 42 || b[2] === 43) && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && (b[3] === 42 || b[3] === 43))) return "tiff";
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
    if (b[0] === 0x38 && b[1] === 0x42 && b[2] === 0x50 && b[3] === 0x53) return "psd";
  } catch { /* unreadable (e.g. a folder) */ }
  return null;
}

/** Collects files from a drop, including files inside dropped folders. */
async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const entries = Array.from(dt.items ?? [])
    .filter((it) => it.kind === "file")
    .map((it) => (it as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.() ?? null);
  if (!entries.length || entries.some((e) => !e)) return Array.from(dt.files ?? []);
  const out: File[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)));
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const e of batch) if (!e.name.startsWith(".")) await walk(e);
      }
    }
  };
  for (const e of entries) await walk(e!);
  return out;
}

function supportsOpfs() {
  return !!(navigator.storage && "getDirectory" in navigator.storage) && "CompressionStream" in window;
}

// ---------------------------------------------------------------- boot

phoneMq.addEventListener("change", () => {
  if (!document.querySelector(".workspace")) return;
  renderPages(); renderSettings(); renderBuildArea();
});

function boot() {
  if (!supportsOpfs()) {
    app.innerHTML = isIOS()
      ? `<div class="landing"><div class="unsupported">${icons.warning}<h2>Please update your iPhone or iPad</h2><p>${__APP_NAME__} needs iOS / iPadOS 16.4 or newer (Settings → General → Software Update). It works in Safari and in Chrome on iPhone once updated.</p></div></div>`
      : `<div class="landing"><div class="unsupported">${icons.warning}<h2>Please open this in Google Chrome</h2><p>This app streams huge images to disk inside the browser, which needs Chrome (or Edge) version 102 or newer, or Safari 16.4 or newer.</p></div></div>`;
    return;
  }
  // Old builds' scratch files from earlier sessions.
  clearScratch();
  installInteractionFx();
  renderLanding();
  refreshStorageRoom();
  fileInput.addEventListener("change", () => {
    const files = Array.from(fileInput.files ?? []);
    fileInput.value = "";
    if (files.length) addFiles(files);
  });
  // Drop anywhere on the page. Capture phase so no element can swallow the event,
  // and preventDefault on every dragenter/dragover so Chrome never opens the file itself.
  const allow = (e: DragEvent) => {
    if (dragId) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    document.body.classList.add("dragging");
    dropVeil(e);
    // #12 Magnetic drop zone: lean toward the cursor and glow as it gets close.
    const dz = document.querySelector<HTMLElement>("#dropzone");
    if (dz && !reducedMotion()) {
      const r = dz.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2 + 240);
      const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2 + 240);
      const clamp = (v: number) => Math.max(-1, Math.min(1, v));
      dz.style.setProperty("--mx", clamp(dx).toFixed(3));
      dz.style.setProperty("--my", clamp(dy).toFixed(3));
      dz.style.setProperty("--near", Math.max(0, 1 - Math.hypot(dx, dy)).toFixed(3));
    }
  };
  const resetDz = () => { const dz = document.querySelector<HTMLElement>("#dropzone"); dz?.style.removeProperty("--mx"); dz?.style.removeProperty("--my"); dz?.style.removeProperty("--near"); };
  document.addEventListener("dragenter", allow, true);
  document.addEventListener("dragover", allow, true);
  document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) { document.body.classList.remove("dragging"); resetDz(); dropVeil(null); } }, true);
  document.addEventListener("drop", async (e) => {
    document.body.classList.remove("dragging");
    resetDz();
    dropVeil(null);
    if (dragId) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.dataTransfer) return;
    let files: File[] = [];
    try { files = await filesFromDrop(e.dataTransfer); } catch { files = Array.from(e.dataTransfer.files ?? []); }
    if (!files.length) {
      showToast("Nothing to add — drop TIFF, PNG, JPEG or HEIC files (or a folder of them)", "warning");
      return;
    }
    addFiles(files);
  }, true);
}

/** #1 Drop anywhere: on the page list, dragging files over the window shows one big drop frame. */
function dropVeil(e: DragEvent | null) {
  const veil = document.querySelector<HTMLElement>(".drop-veil");
  if (!e) {
    if (veil) { veil.classList.add("out"); setTimeout(() => veil.remove(), 220); }
    return;
  }
  if (veil?.classList.contains("out")) veil.remove();
  else if (veil) return;
  if (!document.querySelector(".workspace") || reducedMotion() || !e.dataTransfer?.types.includes("Files")) return;
  const n = Array.from(e.dataTransfer.items ?? []).filter((it) => it.kind === "file").length;
  const el = document.createElement("div");
  el.className = "drop-veil";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<div class="drop-veil-frame"><span class="drop-veil-icon">${icons.upload}</span><b>${n ? `Drop to add ${n} file${n === 1 ? "" : "s"}` : "Drop to add files"}</b><span>TIFF, PNG, JPEG or HEIC · folders work too</span></div>`;
  document.body.appendChild(el);
}

function themeButton(id: string) {
  return `<button class="icon-btn theme-toggle" id="${id}" title="Toggle theme" aria-label="Toggle theme">${getTheme() === "dark" ? icons.sun : icons.moon}</button>`;
}

function bindTheme(id: string) {
  const b = document.getElementById(id);
  let switching = false;
  b?.addEventListener("click", () => {
    if (switching) return;
    switching = true;
    const next = getTheme() === "dark" ? "light" : "dark";
    irisTheme(b, next === "light" ? "#f5f5f6" : "#0e0f11", () => {
      applyTheme(next);
      b.innerHTML = next === "dark" ? icons.sun : icons.moon;
    }, reducedMotion());
    setTimeout(() => { switching = false; }, 1100);
  });
}

// The Rédiger window bar can switch the theme too; it sends the choice here so both change together.
addEventListener("message", (e) => {
  if (e.origin !== location.origin || e.data?.type !== "rediger-theme") return;
  const next = e.data.theme;
  if (next !== "light" && next !== "dark") return;
  applyTheme(next);
  document.querySelectorAll<HTMLElement>(".theme-toggle").forEach((el) => { el.innerHTML = next === "dark" ? icons.sun : icons.moon; });
});

const LOGO = `<span class="logo-mark" aria-hidden="true"><svg viewBox="124 92 276 332"><path d="M176 108 H300 L376 184 V380 a28 28 0 0 1 -28 28 H176 a28 28 0 0 1 -28 -28 V136 a28 28 0 0 1 28 -28 Z" fill="rgba(255,255,255,0.18)" stroke="#fff" stroke-width="24" stroke-linejoin="round"/><path d="M300 108 V184 H376" fill="rgba(255,255,255,0.4)" stroke="#fff" stroke-width="18" stroke-linejoin="round"/><rect x="176" y="200" width="160" height="52" rx="12" fill="#fff"/><rect x="176" y="264" width="160" height="52" rx="12" fill="#fff"/><rect x="176" y="328" width="160" height="52" rx="12" fill="#fff"/></svg></span>`;

/** Site-wide pointer effects, installed once. */
function installInteractionFx() {
  if (reducedMotion()) return;
  // #8 Ripple from the exact click point on buttons.
  document.addEventListener("pointerdown", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".btn, .build-btn, .icon-btn, .seg button, .zoom-seg button, .add-tile");
    if (!b || (b as HTMLButtonElement).disabled) return;
    const r = b.getBoundingClientRect();
    const ink = document.createElement("span");
    ink.className = "ripple-ink";
    const size = Math.max(r.width, r.height) * 2.2;
    ink.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    b.appendChild(ink);
    setTimeout(() => ink.remove(), 650);
  }, true);
  // #19 Header shrinks and gains a frosted shadow once you scroll.
  let ticking = false;
  window.addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; document.querySelector(".topbar")?.classList.toggle("scrolled", window.scrollY > 8); });
  }, { passive: true });
  // #6 Magnetic primary buttons (mouse/trackpad only).
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  let pending = false, px = 0, py = 0;
  document.addEventListener("pointermove", (e) => {
    px = e.clientX; py = e.clientY;
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      document.querySelectorAll<HTMLElement>(".build-btn").forEach((b) => {
        if ((b as HTMLButtonElement).disabled) { b.style.translate = ""; return; }
        const r = b.getBoundingClientRect();
        const dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height / 2);
        const reach = Math.max(r.width, r.height) / 2 + 50;
        const d = Math.hypot(dx, dy);
        b.style.translate = d < reach ? `${((dx / reach) * 7).toFixed(1)}px ${((dy / reach) * 5).toFixed(1)}px` : "";
      });
    });
  }, { passive: true });
}

// ---------------------------------------------------------------- landing


function renderLanding() {
  app.innerHTML = `
    <div class="landing">
      ${themeButton("landing-theme")}
      <header class="landing-header">${LOGO}<h1>${__APP_NAME__}</h1><p class="landing-lede">Turn large TIFF, PNG, JPEG and HEIC graphics into one print-ready PDF.</p></header>
      <div class="dropzone" id="dropzone" tabindex="0" role="button" aria-label="Choose image files">
        <div class="dropzone-icon">${icons.upload}</div>
        <div class="dropzone-content">
          <p class="on-pointer">Drop files here</p><p class="on-touch">Tap to add photos or files</p>
          <span class="dropzone-sub on-pointer-i">TIFF, PNG, JPEG or HEIC. Folders work too.</span>
          <span class="dropzone-sub on-touch-i">TIFF, PNG, JPEG or HEIC, combined into one PDF.</span>
          <span class="btn btn-primary dz-choose">Choose files</span>
        </div>
      </div>
      <ul class="feature-list">
        <li>${icons.check}<span><b>Pixel-exact.</b><em class="fd"> Never resized or resampled.</em></span></li>
        <li>${icons.ruler}<span><b>DPI preserved.</b><em class="fd"> Same print size as the source.</em></span></li>
        <li>${icons.shield}<span><b>Verified.</b><em class="fd"> Every page re-checked from the finished PDF.</em></span></li>
      </ul>
      <p class="landing-hint">Runs entirely in your browser — your files never leave this computer. Lossless by default; JPEG only if you set a size cap lossless can't meet.</p>
    </div>`;
  bindTheme("landing-theme");
  const dz = $("#dropzone");
  dz.addEventListener("click", () => fileInput.click());
  dz.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") fileInput.click(); });
  tourLanding();
}

// ---------------------------------------------------------------- first-visit tour (#5)

const TOUR_KEY = "pdfb-tour";
function tourState(): string { return "done"; } // the guided tour was removed; kept so the code below stays valid
function setTour(v: string) { try { localStorage.setItem(TOUR_KEY, v); } catch { /* private mode */ } }

interface TourStep { sel: string; title: string; text: string }

/** Step 1, on the drop screen, once the intro has finished. */
function tourLanding() {
  if (tourState()) return;
  const wait = () => {
    if (!document.querySelector("#dropzone")) return;
    if (document.querySelector(".fx-overlay")) { setTimeout(wait, 250); return; }
    showTour([{ sel: "#dropzone", title: "Start here", text: window.matchMedia("(hover: hover)").matches ? "Drop your TIFF, PNG, JPEG or HEIC files here, or click to browse. Name them _01, _02 … to set the page order." : "Tap here to choose your TIFF, PNG, JPEG or HEIC files. Name them _01, _02 … to set the page order." }], "landing", 3);
  };
  setTimeout(wait, 400);
}

/** Steps 2–3, the first time the page list appears, after the cards have landed. */
function tourWorkspace() {
  if (tourState() !== "landing" || document.querySelector(".tour")) return;
  if (document.querySelector(".fx-overlay")) { setTimeout(tourWorkspace, 400); return; }
  showTour([
    { sel: "label.confirm", title: "Check the order", text: "Pages follow the _NN number in each filename. Drag cards to change it, then tick this box." },
    { sel: "#build-btn", title: "Build", text: "Lossless by default. Every page is re-checked from the finished PDF before you download it." },
  ], "done", 3, 2);
}

function showTour(steps: TourStep[], finalState: string, total: number, firstNum = 1) {
  document.querySelector(".tour")?.remove();
  const root = document.createElement("div");
  root.className = "tour";
  root.innerHTML = `<div class="tour-spot"></div><div class="tour-tip" role="dialog" aria-live="polite"></div>`;
  document.body.appendChild(root);
  const spot = $(".tour-spot", root), tip = $(".tour-tip", root);
  let i = 0;
  let timer = 0;
  const place = () => {
    const t = document.querySelector<HTMLElement>(steps[i].sel);
    if (!t) return close(finalState);
    const r = t.getBoundingClientRect();
    const pad = 8;
    spot.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`;
    const tw = Math.min(320, innerWidth - 32);
    const below = r.bottom + 16 + tip.offsetHeight < innerHeight;
    tip.style.width = `${tw}px`;
    tip.style.left = `${Math.max(16, Math.min(innerWidth - tw - 16, r.left + r.width / 2 - tw / 2))}px`;
    tip.style.top = `${below ? r.bottom + pad + 10 : Math.max(16, r.top - pad - 10 - tip.offsetHeight)}px`;
  };
  const show = () => {
    const st = steps[i];
    const last = i === steps.length - 1;
    document.querySelector<HTMLElement>(st.sel)?.scrollIntoView({ block: "nearest" });
    tip.innerHTML = `<div class="tour-step">Tip ${firstNum + i} of ${total}</div><b>${st.title}</b><p>${st.text}</p>
      <div class="tour-actions"><button class="tour-skip" data-t="skip">Skip tips</button><button class="tour-next" data-t="next">${last ? "Got it" : "Next"}</button></div>`;
    tip.classList.remove("in");
    void tip.offsetWidth;
    tip.classList.add("in");
    place();
  };
  function close(state: string) {
    if (!root.isConnected) return;
    setTour(state);
    clearInterval(timer);
    document.removeEventListener("pointerdown", outside, true);
    root.classList.add("out");
    setTimeout(() => root.remove(), 240);
  }
  // Doesn't block anything: clicking anywhere else just closes it (the spot itself lets clicks through).
  const outside = (e: Event) => { if (!tip.contains(e.target as Node)) close(finalState); };
  document.addEventListener("pointerdown", outside, true);
  tip.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-t]")?.dataset.t;
    if (t === "skip") close("done");
    else if (t === "next") { if (i < steps.length - 1) { i++; show(); } else close(finalState); }
  });
  timer = window.setInterval(() => (root.isConnected ? place() : clearInterval(timer)), 250);
  show();
}

// ---------------------------------------------------------------- files

async function addFiles(files: File[]) {
  if (build) { showToast("Wait for the current build to finish", "warning"); return; }
  const kinds = await Promise.all(files.map(sniff));
  const tiffs = files.filter((_, i) => kinds[i] === "tiff" || kinds[i] === "png" || kinds[i] === "jpeg" || kinds[i] === "heic");
  const isHeic = new Set(files.filter((_, i) => kinds[i] === "heic"));
  const psd = kinds.filter((k) => k === "psd").length;
  const skipped = files.length - tiffs.length - psd;
  if (psd) showToast(`Skipped ${psd} Photoshop file${psd > 1 ? "s" : ""} (PSD/PSB) — export as TIFF, PNG or JPEG first`, "warning");
  if (skipped) showToast(`Skipped ${skipped} file${skipped > 1 ? "s" : ""} that ${skipped > 1 ? "aren't" : "isn't a"} TIFF, PNG, JPEG or HEIC`, "warning");
  if (!tiffs.length) return;
  document.querySelector(".tour")?.remove();
  if (!tourState()) setTour("landing"); // dropped before tip 1 showed: still get tips 2–3
  // #3 Upload portal plays while files are inspected (≤3 s), then #13 cards deal in.
  const portal = uploadPortal(tiffs.map((f) => f.name), tiffs.map((f) => f.size));
  holdDeal = !reducedMotion();
  if (!holdDeal) showToast(`Adding ${tiffs.length} image${tiffs.length > 1 ? "s" : ""}`, "plus");
  const added: PageItem[] = [];
  let inspected = 0;
  const onInspected = () => portal.tick(++inspected);
  const first = !pages.length;
  for (const f of tiffs) {
    const existing = pages.find((p) => p.file.name === f.name);
    const item: PageItem = { id: `p${++idSeq}`, file: f, info: null, error: null, thumb: null, thumbFrac: 0, ackAlpha: false };
    if (isHeic.has(f)) item.heic = { file: f, scratch: null };
    if (existing) {
      // CLAUDE.md failure mode 5: a re-export must replace the old file, never mix with it.
      if (existing.thumb) URL.revokeObjectURL(existing.thumb.url);
      dropHeic(existing);
      pages[pages.indexOf(existing)] = item;
      item.replaced = true;
      motionStart.set(`swap:${item.id}`, performance.now());
      showToast(`Replaced ${f.name} with the newly dropped copy`, "reset");
    } else {
      pages.push(item);
    }
    added.push(item);
  }
  const done = added.map((it) => inspect(it, onInspected));
  pages = sortByPageNumber(pages);
  orderConfirmed = false;
  clearResult();
  if (!settings.titleTouched) settings.title = commonTitle(pages.map((p) => p.file.name));
  if (first || !document.querySelector(".workspace")) renderWorkspace();
  else { renderPages(); renderSettings(); }
  if (holdDeal) {
    const allInspected = Promise.all(done.map((d) => d.inspected));
    await Promise.race([allInspected, new Promise((r) => setTimeout(r, 2600))]);
    await portal.finish();
    holdDeal = false;
  }
  added.forEach((p) => motionStart.set(`shown:${p.id}`, 0));
  renderPages();
  if (tourState() === "landing") setTimeout(tourWorkspace, 500);
}

function inspect(item: PageItem, onInspected?: () => void): { inspected: Promise<void> } {
  let markInspected!: () => void;
  const inspected = new Promise<void>((r) => (markInspected = r));
  inspectRun(item, () => { onInspected?.(); markInspected(); });
  return { inspected };
}

async function inspectRun(item: PageItem, inspectedCb: () => void) {
  try {
    if (item.heic) {
      // Decode the iPhone photo once into exact RGB pixels (an uncompressed TIFF on scratch disk).
      const name = `heic-${item.id}-${Date.now().toString(36)}.tif`;
      const r = await pool.run<{ width: number; height: number; hadAlpha: boolean }>("heic", [item.heic.file, name]).promise;
      item.heic.scratch = name;
      const decoded = await getScratchFile(name);
      item.file = new File([decoded], item.heic.file.name, { type: "image/tiff", lastModified: item.heic.file.lastModified });
      item.info = await pool.run<TiffInfo>("inspect", [item.file]).promise;
      item.info.software = "iPhone / HEIC photo";
      item.info.warnings.unshift(`HEIC photo (${fmtBytes(item.heic.file.size)}): decoded once to exact pixels${r.hadAlpha ? " (its transparency is dropped)" : ""}. The PDF stores those pixels losslessly — nothing is resized or re-compressed.`);
    } else {
      item.info = await pool.run<TiffInfo>("inspect", [item.file]).promise;
    }
  } catch (e) {
    item.error = (e as Error).message;
  }
  inspectedCb();
  if (!pages.includes(item)) return;
  renderPages();
  renderSettings();
  if (item.info && !item.info.errors.length) {
    try {
      const t = await pool.run<{ rgba: Uint8ClampedArray; w: number; h: number }>("thumb", [item.file, item.info, 420], (p) => {
        item.thumbFrac = p.frac;
        const bar = document.querySelector<HTMLElement>(`[data-id="${item.id}"] .thumb-progress i`);
        if (bar) bar.style.width = `${Math.round(p.frac * 100)}%`;
      }).promise;
      const url = await rgbaToUrl(t.rgba, t.w, t.h);
      if (!pages.includes(item)) { URL.revokeObjectURL(url); return; }
      item.thumb = { url, w: t.w, h: t.h };
      motionStart.set(`thumb:${item.id}`, performance.now());
      const el = document.querySelector<HTMLElement>(`[data-id="${item.id}"] .thumb`);
      if (el) el.outerHTML = thumbHtml(item);
    } catch (e) {
      if (e instanceof CancelledError) { /* removed */ }
      else if (item.info.format === "jpeg") item.thumbNote = (e as Error).message; // JPEGs are embedded as-is, so a preview failure doesn't block the build
      else item.error = `Couldn't read the pixel data: ${(e as Error).message}`;
      renderPages();
      renderSettings();
    }
  }
}

async function rgbaToUrl(rgba: Uint8ClampedArray, w: number, h: number): Promise<string> {
  const img = new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h);
  let blob: Blob | null = null;
  try {
    const c = new OffscreenCanvas(w, h);
    c.getContext("2d")!.putImageData(img, 0, 0);
    blob = await c.convertToBlob({ type: "image/png" });
  } catch {
    // Older Safari: no 2D OffscreenCanvas on the main thread.
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d")!.putImageData(img, 0, 0);
    blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
  }
  if (!blob) throw new Error("Couldn't draw the preview.");
  return URL.createObjectURL(blob);
}

/** Frees a HEIC page's decoded scratch copy. */
function dropHeic(p: PageItem) {
  if (p.heic?.scratch) { const n = p.heic.scratch; p.heic.scratch = null; pool.run("remove", [[n]]).promise.catch(() => {}); }
}

function removePage(id: string) {
  const p = pages.find((x) => x.id === id);
  if (!p) return;
  if (p.thumb) URL.revokeObjectURL(p.thumb.url);
  dropHeic(p);
  pages = pages.filter((x) => x !== p);
  orderConfirmed = false;
  clearResult();
  if (!pages.length) { renderLanding(); return; }
  if (!settings.titleTouched) settings.title = commonTitle(pages.map((x) => x.file.name));
  renderPages();
  renderSettings();
}

/**
 * Arrow buttons: the two cards slide past each other. That's the only motion (numbers just update).
 */
let slideMove = false;
function move(id: string, delta: number) {
  const i = pages.findIndex((x) => x.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= pages.length) return;
  const ids = [pages[i].id, pages[j].id];
  const before = new Map(ids.map((k) => [k, document.querySelector<HTMLElement>(`.page-card[data-id="${k}"]`)?.getBoundingClientRect().top ?? 0]));
  [pages[i], pages[j]] = [pages[j], pages[i]];
  orderConfirmed = false;
  clearResult();
  const animate = !reducedMotion();
  slideMove = animate;
  renderPages();
  slideMove = false;
  renderSettings();
  if (!animate) return;
  ids.forEach((k, n) => {
    const el = document.querySelector<HTMLElement>(`.page-card[data-id="${k}"]`);
    if (!el) return;
    const dy = before.get(k)! - el.getBoundingClientRect().top;
    el.style.zIndex = n === 0 ? "3" : "2";
    el.animate([
      { transform: `translateY(${dy}px)`, boxShadow: "0 18px 40px rgba(0,0,0,0.25)" },
      { transform: "translateY(0)", boxShadow: "0 0 0 rgba(0,0,0,0)" },
    ], { duration: 320, easing: "cubic-bezier(0.3, 0.8, 0.3, 1)" }).finished.then(() => (el.style.zIndex = ""), () => {});
  });
}

// ---------------------------------------------------------------- workspace

function renderWorkspace() {
  app.innerHTML = `
    <div class="workspace">
      <header class="topbar">
        <button class="brand" id="brand-home" title="Back to the drop screen" aria-label="${__APP_NAME__} — back to the drop screen">${LOGO}<div><div class="brand-name">${__APP_NAME__}</div><div class="brand-sub">${icons.lock}<span>Private · runs in your browser</span></div></div></button>
        <div class="topbar-actions">
          <button class="btn btn-ghost" id="add-btn">${icons.plus}<span>Add images</span></button>
          <button class="btn btn-ghost" id="reset-btn" title="Remove all files">${icons.reset}<span>Start over</span></button>
          ${themeButton("ws-theme")}
        </div>
      </header>
      <main class="ws-grid">
        <section class="pages-col">
          <div class="section-head">
            <h2>Pages <span class="count-pill" id="page-count"></span></h2>
            <span class="section-note" id="order-note"></span>
          </div>
          <div id="page-list" class="page-list"></div>
          <button class="add-tile" id="add-tile">${icons.plus}<span>Drop or add more TIFF, PNG, JPEG or HEIC files</span></button>
        </section>
        <aside class="settings-col"><div class="panel-card" id="settings"></div></aside>
      </main>
      <section id="build-area" class="build-area"></section>
      <div id="m-dock" class="m-dock" role="region" aria-label="Confirm and build"></div>
    </div>`;
  bindTheme("ws-theme");
  $("#add-btn").addEventListener("click", () => fileInput.click());
  $("#add-tile").addEventListener("click", () => fileInput.click());
  $("#reset-btn").addEventListener("click", () => startOver("sweep"));
  $("#brand-home").addEventListener("click", () => startOver("logo"));
  renderPages();
  renderSettings();
  renderBuildArea();
}

/**
 * Back to the drop screen. #2 "Start over": the cards fold down into one spot and the drop screen
 * rises in. #3 Logo: everything collapses into the logo, and the drop screen grows out of it.
 */
let leaving = false;
function startOver(style: "sweep" | "logo") {
  if (build) { showToast("Cancel the build first", "warning"); return; }
  if (leaving) return;
  const go = () => {
    leaving = false;
    pages.forEach((p) => { if (p.thumb) URL.revokeObjectURL(p.thumb.url); dropHeic(p); });
    pages = [];
    clearResult();
    settings.titleTouched = false;
    renderLanding();
    window.scrollTo({ top: 0 });
  };
  const ws = document.querySelector<HTMLElement>(".workspace");
  if (!ws || reducedMotion()) { go(); return; }
  leaving = true;
  document.querySelector(".tour")?.remove();
  const cards = Array.from(ws.querySelectorAll<HTMLElement>(".page-card")).filter((c) => {
    const r = c.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight;
  });
  const others = ws.querySelectorAll<HTMLElement>(".settings-col, .build-area, .add-tile, .section-head");
  let target: DOMRect;
  let reel: HTMLElement | null = null;
  if (style === "logo") target = $(".brand .logo-mark").getBoundingClientRect();
  else {
    // #12 Spool: a film reel appears by the Start over button and the cards wind onto it.
    const b = $("#reset-btn").getBoundingClientRect();
    const S = 76;
    target = new DOMRect(b.left + b.width / 2 - S / 2, b.bottom + 14, S, S);
    reel = document.createElement("div");
    reel.className = "spool-reel";
    reel.setAttribute("aria-hidden", "true");
    reel.style.cssText = `left:${target.left}px;top:${target.top}px;width:${S}px;height:${S}px`;
    reel.innerHTML = "<i></i><i></i><i></i><i></i><i></i><b></b>";
    document.body.appendChild(reel);
  }
  const tx = target.left + target.width / 2, ty = target.top + target.height / 2;
  const anims: Promise<unknown>[] = [];
  const shown = cards.slice(0, 12);
  shown.forEach((c, i) => {
    const r = c.getBoundingClientRect();
    const dx = tx - (r.left + r.width / 2), dy = ty - (r.top + r.height / 2);
    c.style.pointerEvents = "none";
    anims.push(c.animate(style === "logo" ? [
      { transform: "none", opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.04)`, opacity: 0.2 },
    ] : [
      { transform: "none", opacity: 1 },
      // Curve in from the side, thinning like film being wound, and vanish into the hub.
      { transform: `translate(${dx * 0.55}px, ${dy * 0.35}px) scale(0.5, 0.22) rotate(-18deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.06, 0.04) rotate(-40deg)`, opacity: 0 },
    ], { duration: style === "logo" ? 420 : 520, delay: i * 50, easing: "cubic-bezier(0.55, 0, 0.6, 1)", fill: "forwards" }).finished);
  });
  if (reel) {
    const spin = 560 + shown.length * 50;
    reel.animate([{ transform: "scale(0.4) rotate(0deg)", opacity: 0 }, { transform: "scale(1) rotate(-200deg)", opacity: 1, offset: 0.2 }, { transform: `scale(1) rotate(-${360 + shown.length * 90}deg)`, opacity: 1, offset: 0.85 }, { transform: `scale(0.85) rotate(-${400 + shown.length * 90}deg)`, opacity: 0 }],
      { duration: spin + 200, easing: "cubic-bezier(0.3, 0, 0.5, 1)", fill: "forwards" });
    anims.push(new Promise((res) => setTimeout(res, spin + 200)));
  }
  others.forEach((o) => anims.push(o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards" }).finished));
  const done = () => { reel?.remove(); go(); };
  Promise.all(anims).then(done, done);
}

function thumbHtml(p: PageItem) {
  if (p.thumb) {
    const portrait = p.thumb.h > p.thumb.w;
    // #17 A re-dropped copy slides in instead of the normal paint-in (never both).
    const paint = resume(`thumb:${p.id}`, 800, p.replaced ? "swap-in" : "paint-in");
    return `<button class="thumb has-img ${portrait ? "portrait" : ""} ${paint.cls}" data-act="inspect" title="Inspect raw source pixels at 100%"><img src="${p.thumb.url}" alt="" style="${paint.style}"><span class="thumb-zoom">${icons.zoom}</span></button>`;
  }
  if (p.error || p.info?.errors.length) return `<div class="thumb thumb-error">${icons.error}</div>`;
  if (p.thumbNote) return `<div class="thumb thumb-note" title="${esc(p.thumbNote)}">${icons.file}<span>No preview</span></div>`;
  return `<div class="thumb loading"><span class="thumb-progress"><i style="width:${Math.round(p.thumbFrac * 100)}%"></i></span></div>`;
}

function colorLabel(i: TiffInfo) {
  const cm = i.colorModel ? i.colorModel.toUpperCase() : "?";
  return `${i.bitsPerSample}-bit ${cm}`;
}

function pageCard(p: PageItem, idx: number) {
  const before = prevIndex.get(p.id);
  if (before !== undefined && before !== idx && !slideMove) motionStart.set(`flip:${p.id}`, performance.now());
  const flip = resume(`flip:${p.id}`, 500, "flip");
  const n0 = pageNumberOf(p.file.name);
  const isDup = n0 !== null && dupNums.has(n0);
  const dupShake = resume(`dup:${p.id}`, 700, "dup-shake");
  const info = p.info;
  const n = pageNumberOf(p.file.name);
  const mod = new Date(p.file.lastModified);
  let body = "";
  if (p.error) {
    body = `<div class="callout callout-error">${icons.error}<div>${esc(p.error)}</div></div>`;
  } else if (!info) {
    body = `<div class="chips"><span class="chip skeleton">Inspecting…</span><span class="chip skeleton">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span></div>`;
  } else {
    const [dx, dy] = targetDpi(info, null);
    const retag = settings.retag && settings.retagDpi > 0 ? settings.retagDpi : null;
    const [tx, ty] = targetDpi(info, retag);
    // Camera-rotated JPEGs print upright (the PDF page is rotated), so show the upright size.
    const turned = info.format === "jpeg" && info.orientation >= 5;
    const sizeIn = turned ? `${fmtIn(info.height / dy)} × ${fmtIn(info.width / dx)} in` : `${fmtIn(info.width / dx)} × ${fmtIn(info.height / dy)} in`;
    const chipList = [
      `<span class="chip chip-strong" data-tip="Exact pixel size. The PDF page keeps every one of these pixels.">${info.width.toLocaleString()} × ${info.height.toLocaleString()} px</span>`,
      `<span class="chip ${info.dpiX === null ? "chip-warn" : ""}" data-tip="${info.dpiX === null ? "No print resolution stored, so 96 DPI is assumed. Use Retag DPI to set the real one." : "Print resolution stored in the file. It sets how big the page prints."}">${info.dpiX === null ? "no DPI → 96" : `${fmtD(info.dpiX)}${Math.abs((info.dpiY ?? info.dpiX) - info.dpiX) > 1e-6 ? `×${fmtD(info.dpiY!)}` : ""} DPI`}</span>`,
      `<span class="chip" data-tip="${info.colorModel === "cmyk" ? "Print colors (cyan, magenta, yellow, black)" : info.colorModel === "gray" ? "Single grayscale channel" : "Red, green and blue channels"} at ${info.bitsPerSample} bits each, kept exactly.">${colorLabel(info)}</span>`,
      `<span class="chip" data-tip="How big this page prints at its DPI.">${sizeIn}</span>`,
      p.heic
        ? `<span class="chip" data-tip="iPhone photo format. Decoded once to exact pixels; the PDF keeps those pixels losslessly.">HEIC photo</span>`
        : `<span class="chip" data-tip="How the source file is stored on disk. It doesn't affect the PDF's quality.">${esc(info.compressionName)}</span>`,
      info.icc ? `<span class="chip" data-tip="Embedded color profile, carried into the PDF so colors print as designed.">ICC profile</span>` : "",
      `<span class="chip chip-muted" data-tip="Size of the source file on disk.">${fmtBytes((p.heic?.file ?? p.file).size)}</span>`,
    ].filter(Boolean).map((c, i) => c.replace('<span class="chip', `<span style="--c:${i}" class="chip`));
    // Phones show the three facts that decide the print (pixels, DPI, print size); the rest sit under Details.
    const keyIdx = [0, 1, 3];
    const chips = phone() ? keyIdx.map((k) => chipList[k]).filter(Boolean).join("") : chipList.join("");
    const extraChips = phone() ? chipList.filter((_, k) => !keyIdx.includes(k)).join("") : "";
    const retagLine = retag
      ? `<div class="retag-line">${icons.ruler}<span>Retagged to ${fmtD(tx)} DPI → prints at <b>${fmtIn(info.width / tx)} × ${fmtIn(info.height / ty)} in</b> · same ${info.width.toLocaleString()} × ${info.height.toLocaleString()} px</span></div>`
      : "";
    const callouts: string[] = [];
    const inW = info.width / tx, inH = info.height / ty;
    if (Math.max(inW, inH) > 200) {
      callouts.push(`<div class="callout callout-info">${icons.ruler}<div><b>Over 200 inches</b> (${fmtIn(inW)} × ${fmtIn(inH)} in). Standard PDF pages max out at 200 in, so this page is saved with PDF's <b>UserUnit</b> setting — Acrobat and print RIPs show the true size. Pixels are unaffected. (Some basic viewers may display it smaller; that's display only.)</div></div>`);
    }
    for (const e of info.errors) callouts.push(`<div class="callout callout-error">${icons.error}<div>${esc(e)}</div></div>`);
    if (info.hasImageSourceData) {
      callouts.push(`
        <div class="callout callout-warn">${icons.layers}<div><b>Saved with Photoshop layers</b> (ImageSourceData, ${fmtBytes(info.imageSourceDataBytes)}). The PDF uses the flattened preview — if something looks different from Photoshop, this is why. ${fixBtn}</div></div>`);
    }
    if (info.hasAlpha) {
      callouts.push(`
        <div class="callout callout-warn">${icons.warning}<div>${phone()
          ? `<b>Has transparency.</b> PDF pages can't keep it. Flatten it in Photoshop and re-export, or tick below to drop it. ${fixBtn}`
          : `<b>Has a transparency (alpha) channel.</b> PDF pages from this pipeline can't carry it, so transparent areas would show whatever color is stored underneath. Best fix: flatten onto the background in Photoshop and re-export. ${fixBtn}`}
          <label class="ack"><input type="checkbox" data-act="ack-alpha" ${p.ackAlpha ? "checked" : ""}> Drop the alpha channel and use the color channels as stored</label></div></div>`);
    }
    for (const w of info.warnings) callouts.push(`<div class="callout callout-info">${icons.info}<div>${esc(w)}${w.startsWith("No DPI") || w.includes("chroma subsampling") ? ` ${fixBtn}` : ""}</div></div>`);
    if (phone()) {
      // Only what needs a decision (errors, the alpha choice) stays visible; notes fold into Details.
      const urgent = callouts.filter((c) => c.includes("callout-error") || c.includes('data-act="ack-alpha"'));
      const notes = callouts.filter((c) => !urgent.includes(c));
      const meta = `<div class="page-meta">Modified ${mod.toLocaleDateString()} ${mod.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}${info.software ? ` · ${esc(info.software)}` : ""}</div>`;
      body = `<div class="inspect-body"><div class="chips">${chips}</div>${retagLine}${urgent.join("")}
        <details class="card-more" data-more="${p.id}" ${openMore.has(p.id) ? "open" : ""}><summary>Details${notes.length ? ` · ${notes.length} note${notes.length === 1 ? "" : "s"}` : ""}</summary>
          <div class="card-more-body">${meta}<div class="chips">${extraChips}</div>${notes.join("")}</div></details></div>`;
    } else {
      body = `<div class="inspect-body"><div class="chips">${chips}</div>${retagLine}${callouts.join("")}</div>`;
    }
  }
  return `
    <article class="page-card ${p.error || info?.errors.length ? "has-error needs-attention" : ""} ${info?.hasAlpha && !p.ackAlpha ? "needs-attention" : ""} ${holdDeal && !motionStart.has(`shown:${p.id}`) && !prevIndex.has(p.id) ? "awaiting-deal" : ""}" data-id="${p.id}" draggable="true" style="--i:${idx}">
      <div class="page-side">
        <span class="grip" title="Drag to reorder">${icons.grip}</span>
        <span class="page-num ${flip.cls} ${isDup ? "dup" : ""} ${dupShake.cls}" style="${dupShake.style}" title="${isDup ? "Another file has the same _NN number" : "PDF page"}"><span class="pn" style="${flip.style}">${idx + 1}</span></span>
      </div>
      ${thumbHtml(p)}
      <div class="page-main">
        <div class="page-title">
          <span class="fname" title="${esc(p.file.name)}">${esc(p.file.name)}</span>
          ${p.replaced ? `<span class="tag tag-new" title="You dropped a file with this name again; this is the new copy">New copy</span>` : ""}
          ${n === null ? `<span class="tag tag-warn" title="No trailing _NN page number in the filename">no _NN</span>` : n !== idx + 1 ? `<span class="tag" title="Filename number">_${String(n).padStart(2, "0")}</span>` : ""}
        </div>
        <div class="page-meta ${phone() ? "desk-only" : ""}">Modified ${mod.toLocaleDateString()} ${mod.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}${info?.software ? ` · ${esc(info.software)}` : ""}</div>
        ${flipped.has(p.id) && info ? fixBack(p, info) : body}
      </div>
      <div class="page-actions">
        <button class="icon-btn sm" data-act="up" title="Move up" aria-label="Move ${esc(p.file.name)} up" ${idx === 0 ? "disabled" : ""}>${icons.up}</button>
        <button class="icon-btn sm" data-act="down" title="Move down" aria-label="Move ${esc(p.file.name)} down" ${idx === pages.length - 1 ? "disabled" : ""}>${icons.down}</button>
        <button class="icon-btn sm danger" data-act="remove" title="Remove" aria-label="Remove ${esc(p.file.name)}">${icons.trash}</button>
      </div>
    </article>`;
}

let dragId: string | null = null;

let dupNums = new Set<number>();
const dupIds = new Set<string>();
const flipped = new Set<string>();

/** #15 Back of a flipped card: plain how-to-fix steps for this file's warnings. */
function fixBack(p: PageItem, info: TiffInfo): string {
  const sections: [string, string[]][] = [];
  if (info.hasImageSourceData) sections.push(["Saved with Photoshop layers", ["In Photoshop: <b>Layer → Flatten Image</b>.", "<b>File → Save As</b> → TIFF. The <b>Layer Compression</b> section in TIFF Options should now be greyed out.", "Drop the new file here. It replaces this one."]]);
  if (info.hasAlpha) sections.push(["Transparency (alpha) channel", ["In Photoshop: <b>Layer → Flatten Image</b> (transparent areas take the background color).", "<b>File → Save a Copy</b> → TIFF.", "Drop the new file here. Or, on the front, tick “Drop the alpha channel” to use the colors as stored."]]);
  if (info.dpiX === null) sections.push(["No DPI stored", ["Turn on <b>Retag DPI</b> in Build settings.", "Enter the resolution the art was designed for (for example 150).", "Only the print size changes. The pixels stay exactly the same."]]);
  if (info.warnings.some((w) => w.includes("chroma subsampling"))) sections.push(["JPEG with reduced color detail", ["Re-export from the original artwork as <b>TIFF or PNG</b> (lossless), or", "as JPEG at maximum quality with chroma subsampling <b>off (4:4:4)</b>.", "Drop the new file here. It replaces this one."]]);
  return `<div class="fix-back">
    <div class="fix-title">${icons.info}<span>How to fix · <b>${esc(p.file.name)}</b></span></div>
    ${sections.map(([t, steps]) => `<div class="fix-sec"><h4>${t}</h4><ol>${steps.map((x) => `<li>${x}</li>`).join("")}</ol></div>`).join("")}
    <button class="btn btn-ghost fix-back-btn" data-act="flip">${icons.up}<span>Back to file details</span></button>
  </div>`;
}

const fixBtn = `<button class="fix-link" data-act="flip">How to fix</button>`;

/** #13 Loupe: a small magnifier that follows the pointer over a thumbnail (3× the preview). */
function loupe(th: HTMLElement | null, e?: PointerEvent) {
  let l = document.querySelector<HTMLElement>(".loupe");
  if (!th || !e) { if (l) { l.classList.remove("on"); } return; }
  const img = th.querySelector("img");
  if (!img) return;
  if (!l) {
    l = document.createElement("div");
    l.className = "loupe";
    l.setAttribute("aria-hidden", "true");
    document.body.appendChild(l);
  }
  // The image is drawn "contain" inside the thumb box: find its real rectangle.
  const box = img.getBoundingClientRect();
  const k = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight) || 1;
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  const ix = box.left + (box.width - w) / 2, iy = box.top + (box.height - h) / 2;
  const fx = Math.max(0, Math.min(1, (e.clientX - ix) / w)), fy = Math.max(0, Math.min(1, (e.clientY - iy) / h));
  const Z = 3, S = 132;
  if (l.dataset.src !== img.src) { l.style.backgroundImage = `url("${img.src}")`; l.dataset.src = img.src; }
  l.style.backgroundSize = `${w * Z}px ${h * Z}px`;
  l.style.backgroundPosition = `${S / 2 - fx * w * Z}px ${S / 2 - fy * h * Z}px`;
  // Above the pointer; beside it when there's no room above (top of the window).
  const above = e.clientY - S - 18 >= 70;
  l.style.transform = above ? `translate(${e.clientX - S / 2}px, ${e.clientY - S - 18}px)` : `translate(${e.clientX + 22}px, ${Math.max(8, e.clientY - S / 2)}px)`;
  l.classList.add("on");
}

function renderPages() {
  const list = document.querySelector<HTMLElement>("#page-list");
  if (!list) return;
  // #16 Duplicate _NN numbers: both badges glow amber; newly-duplicated ones shake once.
  const counts = new Map<number, number>();
  pages.forEach((p) => { const n = pageNumberOf(p.file.name); if (n !== null) counts.set(n, (counts.get(n) ?? 0) + 1); });
  dupNums = new Set([...counts].filter(([, c]) => c > 1).map(([n]) => n));
  pages.forEach((p) => {
    const n = pageNumberOf(p.file.name);
    const now = n !== null && dupNums.has(n);
    if (now && !dupIds.has(p.id)) motionStart.set(`dup:${p.id}`, performance.now() + 500);
    if (now) dupIds.add(p.id); else dupIds.delete(p.id);
  });
  list.innerHTML = pages.map(pageCard).join("");
  pages.forEach((p, i) => prevIndex.set(p.id, i));
  $("#page-count").textContent = String(pages.length);
  const nums = pages.map((p) => pageNumberOf(p.file.name));
  const dup = nums.some((n, i) => n !== null && nums.indexOf(n) !== i);
  const missing = nums.some((n) => n === null);
  $("#order-note").innerHTML = dup
    ? `<span class="warn-text">${icons.warning} Two files share the same _NN number — check the order.</span>`
    : missing
      ? `<span class="warn-text">${icons.warning} Some files have no _NN number — check the order.</span>`
      : window.matchMedia("(hover: none) and (pointer: coarse)").matches ? `Sorted by trailing _NN · use the arrows to reorder` : `Sorted by trailing _NN · drag to reorder`;

  list.querySelectorAll<HTMLElement>(".page-card").forEach((card) => {
    const id = card.dataset.id!;
    // #13 Loupe over the thumbnail (mouse/trackpad only).
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches && !reducedMotion()) {
      card.addEventListener("pointermove", (e) => {
        if (dragId) return;
        const th = (e.target as HTMLElement).closest<HTMLElement>(".thumb.has-img");
        loupe(th, e);
      });
      card.addEventListener("pointerleave", () => loupe(null));
    }
    card.addEventListener("click", (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")?.dataset.act;
      if (act === "up") move(id, -1);
      else if (act === "down") move(id, 1);
      else if (act === "remove") {
        // #9 Crumple: the card balls up and drops off the list, then it's removed.
        if (reducedMotion() || card.dataset.leaving) { removePage(id); return; }
        card.dataset.leaving = "1";
        card.style.pointerEvents = "none";
        card.animate([
          { transform: "none", borderRadius: "16px", opacity: 1 },
          { transform: "scale(0.55) rotate(-8deg)", borderRadius: "38%", opacity: 1, offset: 0.45 },
          { transform: "translateY(140px) scale(0.12) rotate(28deg)", borderRadius: "50%", opacity: 0 },
        ], { duration: 520, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" }).finished.then(() => removePage(id), () => removePage(id));
      }
      else if (act === "inspect") openInspector(id);
      else if (act === "flip") {
        // #15 Flip the card over to its how-to-fix side (and back).
        const toggle = () => { if (flipped.has(id)) flipped.delete(id); else flipped.add(id); renderPages(); };
        if (reducedMotion()) { toggle(); return; }
        card.animate([{ transform: "perspective(1200px) rotateY(0deg)" }, { transform: "perspective(1200px) rotateY(90deg)" }], { duration: 170, easing: "ease-in", fill: "forwards" }).finished.then(() => {
          toggle();
          document.querySelector<HTMLElement>(`.page-card[data-id="${id}"]`)?.animate([{ transform: "perspective(1200px) rotateY(-90deg)" }, { transform: "perspective(1200px) rotateY(0deg)" }], { duration: 230, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" });
        });
      }

    });
    card.querySelector<HTMLDetailsElement>("details.card-more")?.addEventListener("toggle", (e) => {
      const d = e.currentTarget as HTMLDetailsElement;
      if (d.open) openMore.add(id); else openMore.delete(id);
    });
    card.querySelector<HTMLInputElement>('[data-act="ack-alpha"]')?.addEventListener("change", (e) => {
      const p = pages.find((x) => x.id === id);
      if (p) p.ackAlpha = (e.target as HTMLInputElement).checked;
      card.classList.toggle("needs-attention", !!p?.info?.hasAlpha && !p.ackAlpha && !p.info.errors.length);
      clearResult();
      renderSettings();
    });
    card.addEventListener("dragstart", (e) => {
      dragId = id;
      card.classList.add("dragging-card");
      e.dataTransfer!.effectAllowed = "move";
      e.dataTransfer!.setData("text/plain", id);
    });
    card.addEventListener("dragend", () => {
      dragId = null;
      card.classList.remove("dragging-card");
      list.querySelectorAll(".drop-before,.drop-after").forEach((el) => el.classList.remove("drop-before", "drop-after"));
    });
    card.addEventListener("dragover", (e) => {
      if (!dragId || dragId === id) return;
      e.preventDefault();
      const r = card.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      card.classList.toggle("drop-after", after);
      card.classList.toggle("drop-before", !after);
    });
    card.addEventListener("dragleave", () => card.classList.remove("drop-before", "drop-after"));
    card.addEventListener("drop", (e) => {
      if (!dragId || dragId === id) return;
      e.preventDefault();
      e.stopPropagation();
      const after = card.classList.contains("drop-after");
      const from = pages.findIndex((x) => x.id === dragId);
      const [moved] = pages.splice(from, 1);
      let to = pages.findIndex((x) => x.id === id);
      if (after) to++;
      pages.splice(to, 0, moved);
      dragId = null;
      orderConfirmed = false;
      clearResult();
      renderPages();
      renderSettings();
    });
  });
}

// ---------------------------------------------------------------- settings

function blockers(): string[] {
  const b: string[] = [];
  if (!pages.length) b.push("Add image files.");
  if (pages.some((p) => !p.info && !p.error)) b.push("Still inspecting files…");
  if (pages.some((p) => p.error || p.info?.errors.length)) b.push("Fix or remove the files marked in red.");
  if (pages.some((p) => p.info?.hasAlpha && !p.ackAlpha)) b.push("Decide what to do with the alpha channel (see the yellow note).");
  if (settings.mode === "target" && !(settings.capMB > 0)) b.push("Enter a file-size cap.");
  if (settings.retag && !(settings.retagDpi > 0)) b.push("Enter a DPI to retag to.");
  if (!orderConfirmed) b.push("Confirm the page order.");
  return b;
}

const segPrev = new Map<string, number>();
/** #8 The thumb is re-rendered at its old position and then slid to the new one. */
function seg(name: string, value: string, options: [string, string][]) {
  const idx = Math.max(0, options.findIndex(([v]) => v === value));
  const from = segPrev.get(name) ?? idx;
  segPrev.set(name, idx);
  return `<div class="seg" role="radiogroup" data-seg="${name}" data-idx="${idx}" style="--n:${options.length};--idx:${from}">
    <span class="seg-thumb"></span>
    ${options.map(([v, l]) => `<button role="radio" aria-checked="${v === value}" class="${v === value ? "on" : ""}" data-v="${v}">${l}</button>`).join("")}
  </div>`;
}

function sw(id: string, on: boolean) {
  return `<label class="switch"><input type="checkbox" id="${id}" ${on ? "checked" : ""}><span class="switch-track"><span class="switch-thumb"></span></span></label>`;
}

const safeTitle = (t: string) => (t.trim() || "wall").replace(/[\\/:*?"<>|]+/g, "_");

/** #12 Retag preview: the source page and the retagged page side by side, same pixels, new paper size. */
function retagViz(): string {
  const p = pages.find((x) => x.info);
  if (!settings.retag || !p?.info) return "";
  const i = p.info;
  const src = i.dpiX ?? 96;
  const k = settings.retagDpi > 0 ? src / settings.retagDpi : 1;
  const H = 54;
  const ar = i.width / i.height;
  const kk = Math.max(0.3, Math.min(2, k));
  const img = p.thumb ? `<img src="${p.thumb.url}" alt="">` : "";
  return `<div class="retag-viz" style="--ar:${ar.toFixed(4)};--h:${H}px;--k:1;--kt:${kk.toFixed(3)}" data-k="${kk.toFixed(3)}">
    <div class="rv-col"><div class="rv-page src">${img}</div><span class="rv-cap">Now <b>${fmtIn(i.width / src)} × ${fmtIn(i.height / src)} in</b></span></div>
    <span class="rv-arrow">→</span>
    <div class="rv-col"><div class="rv-slot"><div class="rv-page pdf">${img}</div></div><span class="rv-cap">PDF <b class="rv-in" data-w="${i.width}" data-h="${i.height}">${fmtIn(i.width / src)} × ${fmtIn(i.height / src)} in</b></span></div>
    <span class="rv-px">Same ${i.width.toLocaleString()} × ${i.height.toLocaleString()} px</span>
  </div>`;
}

/** Slides the retag preview to the current DPI and counts the inches there. */
function playRetagViz(from?: number) {
  motionStart.delete("rv-pending");
  const v = document.querySelector<HTMLElement>(".retag-viz");
  const p = pages.find((x) => x.info);
  if (!v || !p?.info) return;
  const src = p.info.dpiX ?? 96;
  const to = settings.retagDpi > 0 ? settings.retagDpi : src;
  const kk = Math.max(0.3, Math.min(2, src / to));
  const start = from ?? src;
  v.style.setProperty("--k", Math.max(0.3, Math.min(2, src / start)).toFixed(3));
  requestAnimationFrame(() => requestAnimationFrame(() => v.style.setProperty("--k", kk.toFixed(3))));
  const label = v.querySelector<HTMLElement>(".rv-in")!;
  const W = p.info.width, Hh = p.info.height;
  if (reducedMotion()) { label.textContent = `${fmtIn(W / to)} × ${fmtIn(Hh / to)} in`; v.style.setProperty("--k", kk.toFixed(3)); return; }
  const t0 = performance.now();
  const step = (t: number) => {
    const e = 1 - Math.pow(1 - Math.min(1, (t - t0) / 550), 3);
    const d = start + (to - start) * e;
    label.textContent = `${fmtIn(W / d)} × ${fmtIn(Hh / d)} in`;
    if (e < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** #11 Split preview: a PDF that cracks into its parts. */
function splitViz(): string {
  if (!settings.split || !(settings.splitMB > 0)) return "";
  const est = result ? result.size : pages.reduce((a, p) => a + p.file.size, 0);
  const n = Math.max(1, Math.ceil(est / (settings.splitMB * 1024 * 1024)));
  const shown = Math.min(n, 6);
  const a = resume("split", 1200, "crack");
  return `<div class="split-viz ${a.cls}" style="${a.style}--n:${shown}">
    <div class="sv-file">${Array.from({ length: shown }, (_, i) => `<span style="--i:${i}"></span>`).join("")}<b>PDF</b></div>
    <span class="sv-cap">${result ? "" : "About "}<b>${n}</b> part${n === 1 ? "" : "s"} of up to ${settings.splitMB} MB${result ? "" : " (estimate)"}</span>
  </div>`;
}

/** #20 Disk gauge for the storage heads-up: what Chrome allows vs. what the build may need. */
let diskShown = false;

let moreOptsOpen = false;
function renderSettings() {
  const el = document.querySelector<HTMLElement>("#settings");
  if (!el) return;
  const first = pages[0]?.file.name ?? "";
  const totalPx = pages.reduce((a, p) => a + (p.info ? p.info.width * p.info.height : 0), 0);
  const busy = !!build;
  const b = blockers();
  // Confirm + Build. On phones they live in a bar fixed to the bottom of the screen (always in reach);
  // on larger screens they close the settings card.
  const dock = `
    <label class="confirm ${orderConfirmed ? "on" : ""}">
      <input type="checkbox" id="order-confirm" ${orderConfirmed ? "checked" : ""}>
      <span class="confirm-box ${resume("confirm", 700, "drawing").cls}" style="${resume("confirm", 700, "drawing").style}">${icons.check.replace("<path ", '<path pathLength="1" ')}</span>
      ${phone()
        ? `<span>Page order is correct<small>${pages.length > 1 ? `1 · ${esc(first)} → ${pages.length} · ${esc(pages[pages.length - 1].file.name)}` : esc(first)}</small></span>`
        : `<span>Page order is correct — <b>${esc(first)}</b> is page 1${pages.length > 1 ? ` … <b>${esc(pages[pages.length - 1].file.name)}</b> is page ${pages.length}` : ""}.</span>`}
    </label>

    <div class="summary-row ${phone() ? "desk-only" : ""}">
      <div><span>${pages.length}</span>page${pages.length === 1 ? "" : "s"}</div>
      <div><span>${(totalPx / 1e6).toFixed(totalPx > 1e9 ? 0 : 1)}</span>megapixels</div>
      <div><span>${fmtBytes(pages.reduce((a, p) => a + p.file.size, 0))}</span>source</div>
    </div>

    <button class="build-btn shine-sweep" id="build-btn" ${b.length || busy ? "disabled" : ""}>
      ${busy ? `<span class="spinner"></span><span>Building…</span>` : `${icons.pages}<span>Build PDF</span>`}
    </button>
    ${b.length && !busy ? `<p class="blockers">${esc(b[0])}</p>` : ""}
  `;
  el.innerHTML = `
    <div class="panel-header">Build settings</div>

    <div class="field">
      <label class="field-label" for="title-input">PDF name</label>
      <div class="input-suffix"><input id="title-input" type="text" value="${esc(settings.title)}" spellcheck="false"><span>.pdf</span></div>
      <div class="name-chip" aria-hidden="true"><span class="mini-pdf">PDF</span><span class="nm">${esc(safeTitle(settings.title))}.pdf</span></div>
    </div>

    <div class="field">
      <div class="field-label">Output quality</div>
      ${seg("mode", settings.mode, [["lossless", "Lossless"], ["target", "Target file size"]])}
      ${settings.mode === "lossless"
        ? `<p class="field-help"><b>Recommended.</b> Zero compression loss — every pixel stored exactly (Flate, same math as PNG).</p>`
        : `<div class="input-suffix mt"><input id="cap-input" type="number" min="1" step="1" value="${settings.capMB}"><span>MB max</span></div>
           <p class="field-help">Lossless is tried first. Only if it can't fit, JPEG is used at the <b>highest quality that fits</b> — always 4:4:4 (no chroma subsampling), so colored text and thin lines stay sharp.</p>`}
    </div>

    ${phone() ? `<details class="more-opts" id="more-opts" ${moreOptsOpen ? "open" : ""}><summary>More options<span>${[settings.retag ? `retag ${fmtD(settings.retagDpi)} DPI` : "", settings.deepVerify ? "deep check on" : "deep check off", settings.split ? `split ${settings.splitMB} MB` : ""].filter(Boolean).join(" · ")}</span></summary>` : ""}
    <div class="field">
      <div class="field-row"><span class="field-label">Retag DPI <span class="muted">(print size)</span></span>${sw("retag-toggle", settings.retag)}</div>
      ${settings.retag
        ? `<div class="input-suffix mt"><input id="dpi-input" type="number" min="1" step="any" value="${settings.retagDpi}"><span>DPI</span></div>
           ${retagViz()}
           <p class="field-help">Same pixels, different physical size — no resampling. E.g. 300 → 150 DPI prints at 2× the size.</p>`
        : `<p class="field-help">Off: every page keeps its source DPI exactly.</p>`}
    </div>

    <div class="field">
      <div class="field-row"><span class="field-label">Deep pixel check</span>${sw("deep-toggle", settings.deepVerify)}</div>
      <p class="field-help">After building, decode every pixel back out of the PDF and match it against the source.</p>
    </div>

    <div class="field">
      <div class="field-row"><span class="field-label">Split download</span>${sw("split-toggle", settings.split)}</div>
      ${settings.split
        ? `<div class="input-suffix mt"><input id="split-input" type="number" min="1" step="1" value="${settings.splitMB}"><span>MB parts</span></div>
           ${splitViz()}
           <p class="field-help">For upload limits. Part names include a unique build ID, so parts from different builds never mix.</p>`
        : `<p class="field-help">Off: one single PDF file.</p>`}
    </div>

    ${phone() ? "</details>" : ""}
    ${storageWarning()}
    ${phone() ? "" : dock}
`;

  const mdock = document.querySelector<HTMLElement>("#m-dock");
  if (mdock) {
    const show = phone() && !busy && !result;
    mdock.innerHTML = show ? dock : "";
    mdock.classList.toggle("on", show);
    document.querySelector(".workspace")?.classList.toggle("has-dock", show);
  }
  el.querySelector<HTMLDetailsElement>("#more-opts")?.addEventListener("toggle", (e) => { moreOptsOpen = (e.currentTarget as HTMLDetailsElement).open; });
  el.querySelectorAll<HTMLElement>(".seg").forEach((s) => {
    s.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-v]");
      if (!btn || busy) return;
      if (s.dataset.seg === "mode") settings.mode = btn.dataset.v as "lossless" | "target";
      clearResult();
      renderSettings();
    });
  });
  const on = (id: string, ev: string, fn: (el: HTMLInputElement) => void) => {
    const i = document.getElementById(id) as HTMLInputElement | null;
    i?.addEventListener(ev, () => fn(i));
  };
  on("title-input", "input", (i) => {
    settings.title = i.value; settings.titleTouched = true;
    el.querySelector(".name-chip .nm")!.textContent = `${safeTitle(i.value)}.pdf`;
  });
  // #17 The name "stamps" onto the file when you leave the field.
  on("title-input", "change", () => {
    const c = el.querySelector<HTMLElement>(".name-chip");
    if (!c || reducedMotion()) return;
    c.classList.remove("stamp"); void c.offsetWidth; c.classList.add("stamp");
  });
  on("cap-input", "input", (i) => { settings.capMB = Number(i.value); clearResult(); refreshBuildButton(); });
  on("dpi-input", "input", (i) => {
    const prev = settings.retagDpi;
    settings.retagDpi = Number(i.value); clearResult(); renderPages(); refreshBuildButton();
    if (settings.retagDpi > 0) playRetagViz(prev > 0 ? prev : undefined);
  });
  on("split-input", "input", (i) => {
    settings.splitMB = Number(i.value); renderBuildArea();
    const v = el.querySelector(".split-viz");
    if (v) { motionStart.delete("split"); v.outerHTML = splitViz(); }
  });
  // Each of these switches has exactly one animation: its preview (no switch spring on top).
  on("retag-toggle", "change", (i) => {
    settings.retag = i.checked;
    if (i.checked) motionStart.set("rv-pending", 0);
    clearResult(); renderSettings(); renderPages();
    if (i.checked) playRetagViz();
  });
  on("deep-toggle", "change", (i) => {
    settings.deepVerify = i.checked;
    if (!i.checked || reducedMotion()) return;
    document.querySelectorAll<HTMLElement>(".page-card .thumb.has-img").forEach((t, k) => setTimeout(() => {
      t.classList.remove("scan-once"); void t.offsetWidth; t.classList.add("scan-once");
      setTimeout(() => t.classList.remove("scan-once"), 950);
    }, k * 70));
  });
  on("split-toggle", "change", (i) => {
    settings.split = i.checked;
    if (i.checked) motionStart.set("split", performance.now());
    renderSettings(); renderBuildArea();
  });
  on("order-confirm", "change", (i) => {
    orderConfirmed = i.checked;
    if (i.checked) {
      motionStart.set("confirm", performance.now());
    }
    renderSettings();
  });
  document.querySelector("#build-btn")?.addEventListener("click", startBuild);
  // #8 Slide the segmented thumb from where it was to where it is now.
  el.querySelectorAll<HTMLElement>(".seg").forEach((sg) => {
    if (sg.style.getPropertyValue("--idx") === sg.dataset.idx) return;
    requestAnimationFrame(() => requestAnimationFrame(() => sg.style.setProperty("--idx", sg.dataset.idx!)));
  });
  const rv = el.querySelector<HTMLElement>(".retag-viz");
  if (rv && !motionStart.has("rv-pending")) rv.style.setProperty("--k", rv.dataset.k!);
}

function refreshBuildButton() {
  const btn = document.querySelector<HTMLButtonElement>("#build-btn");
  if (!btn) return;
  const b = blockers();
  btn.disabled = !!b.length || !!build;
  const p = document.querySelector(".blockers");
  if (p) p.textContent = b[0] ?? "";
}

// ---------------------------------------------------------------- build

interface StageView { state: "pending" | "active" | "done" | "skipped" | "error"; detail: string }
let stages: Record<StageKey, StageView>;
let trials: Trial[] = [];
let logLines: string[] = [];
let buildError: string | null = null;
let pageProg: { frac: number; label: string }[] = [];
let assembleFrac = 0;
let buildStarted = 0;
let tickTimer = 0;
let lastDialQ = 0;
const stageDoneAt = new Map<StageKey, number>();

const STAGE_LABEL: Record<StageKey, string> = {
  lossless: "Encode pages losslessly",
  search: "Find highest JPEG quality under the cap",
  jpeg: "Encode JPEG pages (4:4:4)",
  assemble: "Assemble multi-page PDF",
  verify: "Verify the finished PDF",
};

function clearResult() {
  if (resultUrl) { URL.revokeObjectURL(resultUrl); resultUrl = null; }
  resultFile = null;
  if (result) {
    result = null;
    buildError = null;
    renderBuildArea();
  } else if (buildError) {
    buildError = null;
    renderBuildArea();
  }
}

async function startBuild() {
  if (build || blockers().length) return;
  clearResult();
  const srcPages = pages.map((p) => ({ id: p.id, file: p.file, info: p.info! }));
  const s: BuildSettings = {
    mode: settings.mode,
    capBytes: Math.floor(settings.capMB * 1024 * 1024),
    retagDpi: settings.retag ? settings.retagDpi : null,
    deepVerify: settings.deepVerify,
    title: settings.title || commonTitle(pages.map((p) => p.file.name)),
  };
  stages = {
    lossless: { state: "pending", detail: "" },
    search: { state: settings.mode === "target" ? "pending" : "skipped", detail: "" },
    jpeg: { state: settings.mode === "target" ? "pending" : "skipped", detail: "" },
    assemble: { state: "pending", detail: "" },
    verify: { state: "pending", detail: "" },
  };
  trials = [];
  logLines = [];
  buildError = null;
  pageProg = srcPages.map(() => ({ frac: 0, label: "Waiting" }));
  assembleFrac = 0;

  build = new Build(srcPages, s, {
    stage: (k, st, detail) => {
      stages[k] = { state: st, detail: detail ?? "" };
      if (st === "done") stageDoneAt.set(k, performance.now());
      if (k === "lossless" && st === "done" && detail?.includes("lossless")) { stages.search.state = "skipped"; stages.jpeg.state = "skipped"; }
      if (st === "active") pageProg = pageProg.map(() => ({ frac: 0, label: "Waiting" }));
      renderBuildArea();
    },
    pageProgress: (i, frac, label) => {
      if (i < 0) { assembleFrac = frac; updateProgressBars(); return; }
      if (pageProg[i]) pageProg[i] = { frac: Math.min(1, frac), label };
      updateProgressBars();
    },
    trial: (t) => { trials.push(t); renderBuildArea(); },
    log: (m) => { logLines.push(m); renderBuildArea(); },
  });
  stageDoneAt.clear();
  lastDialQ = 0;
  buildStarted = performance.now();
  tickTimer = window.setInterval(updateTickers, 1000);
  rewindAt = 0;
  renderSettings();
  renderBuildArea();
  $("#build-area").scrollIntoView({ behavior: "smooth", block: "start" });
  // #4 Build intro plays over the first seconds while the real work starts underneath.
  buildIntro(pages.map((p) => p.thumb?.url ?? null), s.title);
  let sealed = false;
  try {
    result = await build.execute();
    const f = await getScratchFile(result.outName);
    resultFile = new File([f], result.fileName, { type: "application/pdf" });
    resultUrl = URL.createObjectURL(resultFile);
    if (result.ok) {
      sealed = !reducedMotion();
      if (!sealed) showToast("PDF built and verified", "check");
    } else showToast("Verification found a problem — see the report", "warning");
  } catch (e) {
    buildError = e instanceof CancelledError ? "Build cancelled." : friendlyError((e as Error).message);
    for (const k of Object.keys(stages) as StageKey[]) if (stages[k].state === "active") stages[k].state = "error";
  } finally {
    // #4 Let a cancel's rewind finish before the panel changes.
    if (rewindAt) await new Promise((r) => setTimeout(r, Math.max(0, rewindAt + 700 - performance.now())));
    rewindAt = 0;
    build = null;
    clearInterval(tickTimer);
    refreshStorageRoom();
    renderSettings();
    renderBuildArea();
    // #5 Verified seal over the freshly rendered results.
    if (sealed && result) verifiedSeal(result.reports.length, fmtBytes(result.size), result.fileName);
    // #3 Calm error moment (not for a deliberate cancel).
    if (buildError && buildError !== "Build cancelled.") errorMoment(buildError);
    document.title = `Rédiger - ${__APP_NAME__}`;
    etaSmooth = 0;
    // #12 If the build finished while you were in another tab, pulse the tab icon until you come back.
    if (document.hidden) tabAttention();
  }
}

/** #4 Cancel: progress drains back to zero in the panel before it changes to "cancelled". */
let rewindAt = 0;
function cancelBuild() {
  if (!build || rewindAt) return;
  if (!reducedMotion()) {
    rewindAt = performance.now();
    document.querySelector("#build-area .build-card")?.classList.add("rewinding");
    document.querySelectorAll<HTMLElement>("[data-ticker] .odo").forEach((o) => { if (o.dataset.shape) setOdometer(o, o.dataset.shape); });
    const eta = document.querySelector<HTMLElement>(".eta");
    if (eta) { eta.textContent = "Cancelling…"; eta.classList.add("on"); }
    document.querySelectorAll<HTMLElement>(".build-card .prog-pct").forEach((el) => (el.textContent = "0%"));
  }
  build.cancel();
}

/** #8 Live tickers: megapixels through the current step, pages done, elapsed time. */
function updateTickers() {
  if (!build || rewindAt) return;
  const mpTotal = pages.reduce((a, p, i) => a + (p.info ? p.info.width * p.info.height * (pageProg[i]?.frac ?? 0) : 0), 0) / 1e6;
  const doneCount = pageProg.filter((p) => p.frac >= 1).length;
  const secs = Math.floor((performance.now() - buildStarted) / 1000);
  const set = (k: string, v: string) => { const el = document.querySelector<HTMLElement>(`[data-ticker="${k}"] .odo`); if (el) setOdometer(el, v); };
  set("mp", mpTotal.toFixed(1));
  set("pages", `${doneCount}/${pages.length}`);
  set("time", `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`);

  const p = overallProgress();
  // #10 Progress in the tab title, readable from other tabs.
  const bars = Math.round(p * 5);
  document.title = `${"▰".repeat(bars)}${"▱".repeat(5 - bars)} ${Math.floor(p * 100)}% · Rédiger - ${__APP_NAME__}`;
  // #14 Time remaining — only once the estimate is meaningful.
  const eta = document.querySelector<HTMLElement>(".eta");
  const elapsed = (performance.now() - buildStarted) / 1000;
  if (eta && p > 0.08 && elapsed > 4) {
    const est = (elapsed * (1 - p)) / p;
    etaSmooth = etaSmooth ? etaSmooth * 0.7 + est * 0.3 : est;
    const s = Math.max(1, Math.round(etaSmooth));
    eta.textContent = s >= 90 ? `About ${Math.round(s / 60)} min left` : s >= 10 ? `About ${Math.round(s / 5) * 5} s left` : "Almost done";
    eta.classList.add("on");
  }
}

let etaSmooth = 0;
const STAGE_WEIGHT: Record<StageKey, number> = { lossless: 5, search: 3, jpeg: 4, assemble: 1, verify: 3 };
/** 0..1 across the whole build: finished steps count fully, the active step by its pages' progress. */
function overallProgress(): number {
  if (!stages) return 0;
  let total = 0, done = 0;
  for (const k of Object.keys(stages) as StageKey[]) {
    const st = stages[k].state;
    if (st === "skipped") continue;
    const w = STAGE_WEIGHT[k];
    total += w;
    if (st === "done") done += w;
    else if (st === "active") {
      const f = k === "assemble" ? assembleFrac : pageProg.length ? pageProg.reduce((a, x) => a + x.frac, 0) / pageProg.length : 0;
      done += w * Math.min(1, f);
    }
  }
  return total ? Math.min(0.999, done / total) : 0;
}

/** #12 Tab icon pulses with a teal dot until the tab is visible again. */
function tabAttention() {
  const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
  const original = links.map((l) => l.href);
  const dot = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#059669"/><rect x="10" y="5" width="16" height="20" rx="2.5" fill="#fff"/><circle cx="25" cy="7" r="6.5" fill="#2ec4d6" stroke="#fff" stroke-width="2"/></svg>`);
  let on = false;
  const t = window.setInterval(() => { on = !on; links.forEach((l, i) => (l.href = on ? dot : original[i])); }, 700);
  const back = () => {
    if (document.hidden) return;
    clearInterval(t);
    links.forEach((l, i) => (l.href = original[i]));
    document.removeEventListener("visibilitychange", back);
  };
  document.addEventListener("visibilitychange", back);
}

/** Turn browser-internal errors into plain English. */
function friendlyError(msg: string): string {
  if (/quota|storage/i.test(msg) && /exceed|quota/i.test(msg)) {
    return "Chrome ran out of storage space for this build. Big PDFs are written to disk inside the browser while they're built. If this is a private/Incognito window, open the site in a normal Chrome window — private windows cap each site at about 1 GB. Otherwise, free up some disk space and try again.";
  }
  return msg;
}

/** Worst-case disk need: uncompressed page data (Flate rarely exceeds it) plus the largest page during assembly. */
function storageWarning(): string {
  if (storageRoom === null || !pages.length) return "";
  const sizes = pages.map((p) => !p.info ? 0 : p.info.format === "jpeg" ? p.file.size : (p.info.width * p.info.height * p.info.colorChannels * p.info.bitsPerSample) / 8);
  const need = sizes.reduce((a, b) => a + b, 0) + Math.max(0, ...sizes);
  if (need <= storageRoom) return "";
  if (!diskShown) { diskShown = true; motionStart.set("disk", performance.now()); }
  const g = resume("disk", 1400, "fill-in");
  const room = Math.max(0, storageRoom);
  const gauge = `<div class="disk-gauge ${g.cls}" style="${g.style}--free:${(room / need).toFixed(4)}" aria-hidden="true"><i></i><span class="dg-cap"><b>${fmtBytes(room)}</b> free · up to <b>${fmtBytes(need)}</b> needed</span></div>`;
  return `<div class="callout callout-warn">${icons.warning}<div>${gauge}<b>Storage heads-up.</b> This build may need up to ${fmtBytes(need)} of temporary space, but Chrome is only allowing ${fmtBytes(Math.max(0, storageRoom))} for this site right now. Private/Incognito windows cap sites at about 1 GB — for very large files, use a normal Chrome window. Highly compressible artwork usually needs far less.</div></div>`;
}

/** Disk space Chrome allows this site right now (null when unknown). */
let storageRoom: number | null = null;
async function refreshStorageRoom() {
  try {
    const e = await navigator.storage.estimate();
    storageRoom = e.quota !== undefined ? e.quota - (e.usage ?? 0) : null;
  } catch { storageRoom = null; }
  renderSettings();
}

function updateProgressBars() {
  if (rewindAt) return;
  document.querySelectorAll<HTMLElement>("[data-prog]").forEach((el) => {
    const i = Number(el.dataset.prog);
    const p = pageProg[i];
    if (!p) return;
    el.style.setProperty("--p", p.frac.toFixed(4));
    el.classList.toggle("done", p.frac >= 1);
    const bar = el.querySelector<HTMLElement>(".bar i");
    if (bar) bar.style.width = `${(p.frac * 100).toFixed(1)}%`;
    el.querySelector<HTMLElement>(".prog-label")!.textContent = p.label;
    el.querySelector<HTMLElement>(".prog-pct")!.textContent = `${Math.floor(p.frac * 100)}%`;
  });
  updateTickers();
  const a = document.querySelector<HTMLElement>("[data-assemble] .bar i");
  if (a) a.style.width = `${(assembleFrac * 100).toFixed(1)}%`;
}

const STAGE_ICON: Record<StageKey, string> = {
  lossless: `<svg class="si si-gear" viewBox="0 0 24 24" fill="none"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  jpeg: `<svg class="si si-gear" viewBox="0 0 24 24" fill="none"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  search: `<svg class="si si-target" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.8"/><circle class="pulse" cx="12" cy="12" r="3.5" fill="currentColor"/></svg>`,
  assemble: `<svg class="si si-puzzle" viewBox="0 0 24 24" fill="none"><rect class="pa" x="3" y="6" width="8" height="12" rx="1.8" fill="currentColor"/><rect class="pb" x="13" y="6" width="8" height="12" rx="1.8" stroke="currentColor" stroke-width="1.8"/></svg>`,
  verify: `<svg class="si si-mag" viewBox="0 0 24 24" fill="none"><g class="lens"><circle cx="10.5" cy="10.5" r="5.5" stroke="currentColor" stroke-width="1.9"/><path d="M14.6 14.6 19 19" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></g></svg>`,
};

function stageIcon(st: StageView["state"], k?: StageKey) {
  if (st === "done") return `<span class="st st-done">${icons.check}</span>`;
  if (st === "active") return `<span class="st st-active">${k && !reducedMotion() ? STAGE_ICON[k] : `<span class="spinner"></span>`}</span>`;
  if (st === "error") return `<span class="st st-error">${icons.close}</span>`;
  if (st === "skipped") return `<span class="st st-skip">–</span>`;
  return `<span class="st st-pending"></span>`;
}


/** Size-cap chart (target mode): every tested quality's size against your cap line; the newest point pops in. */
function capBarHtml() {
  const t = trials[trials.length - 1];
  if (!t || settings.mode !== "target") return "";
  const cap = Math.floor(settings.capMB * 1024 * 1024);
  const pts = [...new Map(trials.map((x) => [x.quality, x])).values()].sort((a, b) => a.quality - b.quality);
  const qMin = Math.max(1, Math.min(...pts.map((x) => x.quality)) - 2);
  const yMax = Math.max(cap * 1.15, ...pts.map((x) => x.bytes)) * 1.05;
  const X = (q: number) => 8 + ((q - qMin) / Math.max(1, 100 - qMin)) * 284;
  const Y = (b: number) => 62 - (b / yMax) * 54;
  const line = pts.map((x) => `${X(x.quality).toFixed(1)},${Y(x.bytes).toFixed(1)}`).join(" ");
  const dots = pts.map((x) => `<circle class="${x.fits ? "fit" : "miss"} ${x === t || (x.quality === t.quality) ? "newest" : ""}" cx="${X(x.quality).toFixed(1)}" cy="${Y(x.bytes).toFixed(1)}" r="${x.quality === t.quality ? 4.5 : 3}"/>`).join("");
  return `<div class="capbar ${t.fits ? "fit" : "miss"}">
    <svg class="capchart" viewBox="0 0 300 70" preserveAspectRatio="none" aria-hidden="true">
      <line class="cap" x1="0" x2="300" y1="${Y(cap).toFixed(1)}" y2="${Y(cap).toFixed(1)}"/>
      <polyline points="${line}"/>${dots}
    </svg>
    <div class="capbar-legend"><span>q${t.quality} → <b>${fmtBytes(t.bytes)}</b> <span class="muted">· dashed line = your cap</span></span><span>${t.fits ? `${fmtBytes(cap - t.bytes)} under the cap` : `${fmtBytes(t.bytes - cap)} over the cap`}</span></div>
  </div>`;
}

/** One progress row. Encode steps: #6+#7 thumbnail fills with color under a scan line. Verify step: #10 source/PDF copies merge. */
function progRow(p: PageItem, i: number, stage: StageKey) {
  const pr = pageProg[i] ?? { frac: 0, label: "" };
  const head = `<span class="prog-name">${i + 1}. ${esc(p.file.name)}</span><span class="prog-label">${esc(pr.label)}</span><span class="prog-pct">${Math.floor(pr.frac * 100)}%</span>`;
  const style = `--p:${pr.frac.toFixed(4)}`;
  const doneCls = pr.frac >= 1 ? "done" : "";
  if (stage === "verify") {
    const img = p.thumb ? `<img class="a" src="${p.thumb.url}" alt=""><img class="b" src="${p.thumb.url}" alt="">` : `<span class="ph a"></span><span class="ph b"></span>`;
    return `<div class="prog has-thumb ${doneCls}" data-prog="${i}" style="${style}"><div class="vm">${img}<span class="ok">${icons.check}</span></div>${head}</div>`;
  }
  if (p.thumb) {
    return `<div class="prog has-thumb ${doneCls}" data-prog="${i}" style="${style}"><div class="prog-thumb"><img class="base" src="${p.thumb.url}" alt=""><img class="fill" src="${p.thumb.url}" alt=""><span class="line"></span></div>${head}</div>`;
  }
  return `<div class="prog ${doneCls}" data-prog="${i}" style="${style}">${head}<span class="bar"><i style="width:${(pr.frac * 100).toFixed(1)}%"></i></span></div>`;
}

/** #9 Quality-search dial (size-cap mode). */
function dialHtml() {
  const t = trials[trials.length - 1];
  if (!t) return "";
  return `<div class="dial-wrap"><div class="dial"><svg viewBox="0 0 150 84"><path class="arc-bg" d="M10 75 A65 65 0 0 1 140 75"/><text x="8" y="94" class="dial-tick">50</text><text x="142" y="94" text-anchor="end" class="dial-tick">100</text><g class="needle"><line x1="75" y1="75" x2="75" y2="20"/><circle cx="75" cy="75" r="6"/></g></svg><div class="dial-val ${t.fits ? "fit" : "miss"}">q${t.quality} ${t.fits ? "✓" : "✗"}</div></div>
    <div class="field-help">Testing JPEG qualities from 100 down — the needle settles on the <b>highest quality that fits</b> your cap.</div></div>`;
}

function renderBuildArea() {
  const area = document.querySelector<HTMLElement>("#build-area");
  if (!area) return;
  if (!build && !result && !buildError) { area.innerHTML = ""; return; }
  const running = !!build;
  const activeStage = running ? (Object.keys(stages) as StageKey[]).find((k) => stages[k].state === "active") : undefined;
  const showPages = running && activeStage && activeStage !== "assemble";

  const stageList = `
    <ol class="stages">
      ${(Object.keys(stages) as StageKey[]).filter((k) => stages[k].state !== "skipped" || settings.mode === "target").map((k) => `
        <li class="stage stage-${stages[k].state} ${performance.now() - (stageDoneAt.get(k) ?? -1e9) < 700 ? "just-done" : ""}">${stageIcon(stages[k].state, k)}<span class="stage-label">${STAGE_LABEL[k]}</span><span class="stage-detail">${esc(stages[k].detail)}</span></li>
        ${k === activeStage && showPages ? `<li class="stage-pages">${pages.map((p, i) => progRow(p, i, k)).join("")}</li>` : ""}
        ${k === activeStage && k === "assemble" ? `<li class="stage-pages"><div class="prog" data-assemble><span class="bar"><i style="width:${(assembleFrac * 100).toFixed(1)}%"></i></span></div></li>` : ""}
      `).join("")}
    </ol>`;

  const trialTable = trials.length ? `
    <div class="trials">
      <div class="mini-head">JPEG quality search <span class="muted">cap ${fmtBytes(Math.floor(settings.capMB * 1024 * 1024))}</span></div>
      ${dialHtml()}
      ${capBarHtml()}
      <div class="trial-chips">${trials.map((t) => `<span class="trial ${t.fits ? "fit" : "miss"}" title="${t.exact ? "Actual encoded size" : "Measured (exact Huffman statistics)"}">q${t.quality} · ${fmtBytes(t.bytes)} ${t.fits ? "✓" : "✗"}${t.exact ? " · final" : ""}</span>`).join("")}</div>
    </div>` : "";

  const logs = logLines.length ? `<ul class="log">${logLines.map((l) => `<li>${icons.info}<span>${esc(l)}</span></li>`).join("")}</ul>` : "";

  let body = "";
  if (running) {
    body = `
      <div class="build-card ${rewindAt ? "rewinding" : ""}">
        <div class="build-head"><div><h2>Building <span class="muted">${esc(settings.title)}.pdf</span></h2><div class="eta" aria-live="polite"></div></div><button class="btn btn-ghost" id="cancel-btn">${icons.stop}<span>Cancel</span></button></div>
        <div class="tickers">
          <div class="ticker" data-ticker="mp"><div class="ticker-label">Megapixels this step</div><div class="ticker-value"><span class="odo"></span><small>MP</small></div></div>
          <div class="ticker" data-ticker="pages"><div class="ticker-label">Pages done</div><div class="ticker-value"><span class="odo"></span></div></div>
          <div class="ticker" data-ticker="time"><div class="ticker-label">Elapsed</div><div class="ticker-value"><span class="odo"></span></div></div>
        </div>
        ${stageList}${trialTable}${logs}
      </div>`;
  } else if (buildError) {
    body = `
      <div class="build-card">
        <div class="build-head"><h2>${buildError === "Build cancelled." ? "Build cancelled" : "Build stopped"}</h2></div>
        <div class="callout callout-error big">${icons.error}<div>${esc(buildError)}</div></div>
        ${stageList}${trialTable}${logs}
      </div>`;
  } else if (result) {
    body = resultHtml(result, stageList, trialTable, logs);
  }
  area.innerHTML = body;
  // Phones: label every result cell so the table can stack into one card per page.
  const table = area.querySelector<HTMLTableElement>("table.verify");
  if (table && result) {
    const tail = result.encoding === "lossless" ? ["Bit depth", "Pixel data"] : ["Chroma", "Quality"];
    const labels = ["#", "File", "Pixels · source", "Pixels · PDF", "Print size · source", "Print size · PDF", "DPI · source", "DPI · PDF", ...tail, "Status"];
    table.querySelectorAll("tbody tr").forEach((tr) => tr.querySelectorAll("td").forEach((td, i) => td.setAttribute("data-label", labels[i] ?? "")));
  }
  if (running) updateTickers();
  updateProgressBars();
  // #9 Dial: start the needle at the previous quality, then swing to the newest trial.
  const dial = area.querySelector<HTMLElement>(".dial");
  if (dial) {
    const q = trials[trials.length - 1]?.quality ?? 0;
    dial.style.setProperty("--q", String(lastDialQ || 50));
    requestAnimationFrame(() => requestAnimationFrame(() => dial.style.setProperty("--q", String(q))));
    lastDialQ = q;
  }
  document.querySelector("#cancel-btn")?.addEventListener("click", cancelBuild);
  bindResult();
}

function resultHtml(r: BuildResult, stageList: string, trialTable: string, logs: string) {
  const totalPx = r.reports.reduce((a, p) => a + p.srcWidth * p.srcHeight, 0);
  const banner = r.ok
    ? `<div class="banner ok">${icons.shield}<div><b>Verified.</b> All ${r.reports.length} page${r.reports.length > 1 ? "s" : ""} re-read from the finished PDF: pixel dimensions and DPI match the source${r.encoding === "lossless" ? (settings.deepVerify ? (r.reports.some((x) => x.kind === "jpeg-original") ? ", and every pixel is identical (JPEGs byte-for-byte the originals)" : ", and every pixel is identical") : "") : ", re-compressed pages are 4:4:4"}.</div></div>`
    : `<div class="banner bad">${icons.error}<div><b>Verification failed.</b> Don't send this file — see the red rows below.</div></div>`;
  const parts = settings.split && settings.splitMB > 0 ? Math.ceil(r.size / (settings.splitMB * 1024 * 1024)) : 1;
  const rows = r.reports.map((p) => {
    const v = p.pdf;
    const c = (label: string) => p.checks.find((x) => x.label === label);
    const cell = (label: string, pair = false) => {
      const x = c(label);
      return x ? `<td class="${x.ok ? "ok" : "bad"}${pair ? " pp" : ""}">${esc(x.pdf)}</td>` : `<td class="muted">—</td>`;
    };
    const extra = p.checks.filter((x) => x.label === "Issue").map((x) => `<div class="row-issue">${icons.error}${esc(x.pdf)}</div>`).join("");
    return `
      <tr class="${p.ok ? "" : "row-bad"}" style="--r:${p.index}">
        <td class="num">${p.index + 1}</td>
        <td class="name" title="${esc(p.name)}">${esc(p.name)}${extra}</td>
        <td class="ps">${p.srcWidth.toLocaleString()} × ${p.srcHeight.toLocaleString()}</td>
        ${cell("Pixel size", true)}
        <td class="ps">${fmtIn(p.srcWidth / p.targetDpiX)} × ${fmtIn(p.srcHeight / p.targetDpiY)}</td>
        ${cell("Print size", true)}
        <td class="ps">${fmtD(p.targetDpiX)}${p.targetDpiX !== p.targetDpiY ? ` × ${fmtD(p.targetDpiY)}` : ""}${p.targetDpiX !== p.srcDpiX ? `<span class="retag-note">retag from ${fmtD(p.srcDpiX)}</span>` : ""}</td>
        <td class="${c("DPI")?.ok ? "ok" : "bad"} pp">${fmtD(v.dpiX)}${Math.abs(v.dpiX - v.dpiY) > 0.005 ? ` × ${fmtD(v.dpiY)}` : ""}</td>
        ${r.encoding === "lossless" ? cell("Bit depth") : cell("Chroma")}
        ${r.encoding === "lossless" ? cell("Every pixel") : p.kind === "jpeg-original" ? `<td class="muted">original JPEG</td>` : `<td class="muted">lossy (q${r.quality})</td>`}
        <td class="${p.ok ? "ok" : "bad"} status">${p.ok ? icons.check : icons.close}</td>
      </tr>`;
  }).join("");
  const okCount = r.reports.filter((x) => x.ok).length;
  const table = `<div class="table-wrap">
        <table class="verify">
          <thead>
            <tr><th rowspan="2">#</th><th rowspan="2">File</th><th colspan="2">Pixels</th><th colspan="2">Print size (in)</th><th colspan="2">DPI</th><th rowspan="2">${r.encoding === "lossless" ? "Bit depth" : "Chroma"}</th><th rowspan="2">${r.encoding === "lossless" ? "Pixel data" : "Quality"}</th><th rowspan="2"></th></tr>
            <tr><th>Source</th><th>PDF</th><th>Source</th><th>PDF</th><th>Source</th><th>PDF</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  // Phones: save button right under the result, per-page check folded (opens by itself if anything failed).
  const verifySection = phone()
    ? `<details class="verify-more" ${r.ok ? "" : "open"}><summary>Per-page check<span>${okCount} of ${r.reports.length} page${r.reports.length === 1 ? "" : "s"} match the source</span></summary>${table}</details>`
    : `<div class="mini-head">Verification — source vs. finished PDF</div>${table}`;
  return `
    <div class="build-card result">
      ${banner}
      ${phone() ? downloadRowHtml(r, parts) : ""}
      <div class="stat-grid">
        <div class="stat"><span class="stat-label">Pages</span><span class="stat-value" data-count="${r.reports.length}">${r.reports.length}</span></div>
        <div class="stat"><span class="stat-label">PDF size</span><span class="stat-value">${fmtBytes(r.size)}</span></div>
        <div class="stat"><span class="stat-label">Encoding</span><span class="stat-value">${r.encoding === "lossless" ? "Lossless" : `JPEG q${r.quality}`}</span><span class="stat-sub">${r.encoding === "lossless" ? (r.reports.some((x) => x.kind === "jpeg-original") ? "zero added loss · JPEGs as-is" : "Flate · zero loss") : "4:4:4 · no subsampling"}</span></div>
        <div class="stat"><span class="stat-label">Pixels</span><span class="stat-value">${(totalPx / 1e6).toFixed(1)} MP</span><span class="stat-sub">built in ${(r.durationMs / 1000).toFixed(1)} s</span></div>
      </div>
      ${r.note ? `<div class="callout callout-info">${icons.info}<div>${esc(r.note)}</div></div>` : ""}
      ${verifySection}
      ${phone() ? "" : downloadRowHtml(r, parts)}
      ${parts > 1 ? `<p class="field-help center">Rejoin on Mac/Linux: <code>cat ${esc(partBase(r))}.part* &gt; "${esc(r.fileName)}"</code> · Windows: <code>copy /b ${esc(partBase(r))}.part01of${pad2(parts)}+… "${esc(r.fileName)}"</code></p>` : ""}
      <details class="process"><summary>Build steps</summary>${stageList}${trialTable}${logs}</details>
    </div>`;
}

/** Download row; #10 the build ID copies on click. */
function downloadRowHtml(r: BuildResult, parts: number) {
  return `<div class="download-row">
        <button class="build-btn download shine-sweep" id="dl-btn" ${r.ok ? "" : "data-unverified"}>${icons.download}<span>${isIOS() ? "Save" : "Download"} ${esc(r.fileName)}${parts > 1 ? ` in ${parts} parts` : ""}</span><span class="dl-size">${fmtBytes(r.size)}</span></button>
        ${isIOS() ? `<p class="field-help center">Opens the share sheet — tap <b>Save to Files</b> (or AirDrop, Mail…).</p>` : ""}
        <button class="build-id" id="build-id" title="Copy build ID" data-id="${r.buildId}"><span class="bid-roll"><span>Build ${r.buildId}</span><span>${icons.check} Copied</span></span></button>
      </div>`;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

const partBase = (r: BuildResult) => `${r.fileName.replace(/\.pdf$/i, "")}_${r.buildId}.pdf`;

function bindResult() {
  const btn = document.querySelector<HTMLButtonElement>("#dl-btn");
  if (!btn || !result) return;
  const bid = document.querySelector<HTMLElement>("#build-id");
  bid?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(bid.dataset.id!); } catch { return; }
    bid.classList.add("copied");
    setTimeout(() => bid.classList.remove("copied"), 1600);
  });
  // #19 Build steps open and close smoothly instead of snapping.
  const det = document.querySelector<HTMLDetailsElement>("details.process");
  const sum = det?.querySelector("summary");
  if (det && sum && !det.dataset.bound) {
    det.dataset.bound = "1";
    sum.addEventListener("click", (e) => {
      if (reducedMotion()) return;
      e.preventDefault();
      if (det.dataset.anim) return;
      det.dataset.anim = "1";
      const start = det.offsetHeight;
      const opening = !det.open;
      if (opening) det.open = true;
      const end = opening ? det.scrollHeight : sum.offsetHeight;
      det.style.overflow = "hidden";
      det.animate([{ height: `${start}px` }, { height: `${end}px` }], { duration: opening ? 340 : 260, easing: "cubic-bezier(0.3, 0.7, 0.3, 1)" }).finished.then(() => {
        if (!opening) det.open = false;
        det.style.overflow = "";
        delete det.dataset.anim;
      }, () => { delete det.dataset.anim; });
    });
  }
  // Everything here runs synchronously inside the tap: iPhone Safari only saves or shares files from
  // a direct user gesture, so nothing is awaited before the save starts.
  btn.addEventListener("click", () => {
    if (!result || !resultUrl || !resultFile) return;
    if (btn.hasAttribute("data-unverified") && !confirm("This PDF failed verification. Download it anyway?")) return;
    const r = result;
    const file = resultFile;
    const splitSize = settings.split && settings.splitMB > 0 && r.size > settings.splitMB * 1024 * 1024 ? Math.floor(settings.splitMB * 1024 * 1024) : 0;
    const n = splitSize ? Math.ceil(file.size / splitSize) : 1;
    const parts = splitSize
      ? Array.from({ length: n }, (_, i) => new File([file.slice(i * splitSize, Math.min(file.size, (i + 1) * splitSize))], `${partBase(r)}.part${pad2(i + 1)}of${pad2(n)}`, { type: "application/octet-stream" }))
      : [file];
    // Download: the film canister (one lid turn per part) plays while the save dialog / share sheet opens.
    // It never delays the save: everything below starts inside the tap.
    if (btn.dataset.busy) return;
    btn.dataset.busy = "1";
    setTimeout(() => delete btn.dataset.busy, 1200);
    // iPhone / iPad: the share sheet is the dependable way to keep a file ("Save to Files", AirDrop, Mail…).
    if (isIOS() && navigator.canShare?.({ files: parts })) {
      navigator.share({ files: parts, title: r.fileName }).catch((e: Error) => {
        if (e.name === "AbortError") return; // closed the sheet
        // Share not allowed here: fall back to a normal download.
        parts.forEach((p) => triggerDownload(URL.createObjectURL(p), p.name, true));
      });
      canister(n, r.fileName);
      return;
    }
    if (splitSize) {
      parts.forEach((p, i) => {
        const go = () => {
          triggerDownload(URL.createObjectURL(p), p.name, true);
          if (i === n - 1) showToast(`Downloading ${n} parts`, "download");
        };
        if (i === 0) go(); else setTimeout(go, i * 400); // the first part leaves inside the tap itself
      });
    } else {
      triggerDownload(resultUrl, r.fileName);
    }
    canister(n, r.fileName);
  });
}

function triggerDownload(url: string, name: string, revoke = false) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (revoke) setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---------------------------------------------------------------- raw pixel inspector

function openInspector(id: string) {
  const p = pages.find((x) => x.id === id);
  if (!p?.info || !p.thumb) return;
  loupe(null);
  const info = p.info;
  // JPEG previews are upright, so the inspector works in upright coordinates for them.
  const [IW, IH] = info.format === "jpeg" && info.orientation >= 5 ? [info.height, info.width] : [info.width, info.height];
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal" role="dialog" aria-label="Raw pixel inspector">
      <div class="modal-head">
        <div><h3>Raw source pixels</h3><p class="muted">${esc(p.file.name)} · straight from the source file, nothing processed. ${touchUI() ? "Tap" : "Click"} the overview to look at a spot at 100%.</p></div>
        <button class="icon-btn" data-close aria-label="Close">${icons.close}</button>
      </div>
      <div class="inspector">
        <div class="overview"><img src="${p.thumb.url}" alt=""><span class="lens"></span></div>
        <div class="crop-pane">
          <div class="crop-view"><div class="crop-empty">${touchUI() ? "Tap" : "Click"} the overview</div></div>
          <div class="crop-bar"><span class="crop-coords muted"></span><div class="zoom-seg">${[1, 2, 4].map((z) => `<button data-z="${z}" class="${z === 1 ? "on" : ""}">${z * 100}%</button>`).join("")}</div></div>
        </div>
      </div>
      <p class="field-help">Rounded corners or shadows that look “cut off” are often baked into the source art. If you see it here, it's in the file itself — fix it in Photoshop (e.g. Content-Aware Fill) and re-export.</p>
      <button class="modal-done" data-close>Done</button>
    </div>`;
  document.body.appendChild(modal);
  document.documentElement.classList.add("modal-open"); // the page behind doesn't scroll while it's open
  const close = () => { modal.remove(); document.documentElement.classList.remove("modal-open"); document.removeEventListener("keydown", onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  modal.addEventListener("click", (e) => { if (e.target === modal || (e.target as HTMLElement).closest("[data-close]")) close(); });

  const view = $(".crop-view", modal);
  const lens = $(".lens", modal);
  const img = $<HTMLImageElement>(".overview img", modal);
  let zoom = 1;
  let canvas: HTMLCanvasElement | null = null;
  const CW = 720, CH = 480;
  modal.querySelectorAll<HTMLButtonElement>("[data-z]").forEach((b) => b.addEventListener("click", () => {
    zoom = Number(b.dataset.z);
    modal.querySelectorAll("[data-z]").forEach((x) => x.classList.toggle("on", x === b));
    if (canvas) canvas.style.width = `${canvas.width * zoom}px`;
  }));
  img.addEventListener("click", async (e) => {
    const r = img.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    const cx = Math.round(fx * IW), cy = Math.round(fy * IH);
    const w = Math.min(CW, IW), h = Math.min(CH, IH);
    const x = Math.max(0, Math.min(IW - w, cx - (w >> 1)));
    const y = Math.max(0, Math.min(IH - h, cy - (h >> 1)));
    lens.style.cssText = `display:block;left:${(x / IW) * 100}%;top:${(y / IH) * 100}%;width:${Math.max(0.6, (w / IW) * 100)}%;height:${Math.max(0.6, (h / IH) * 100)}%`;
    view.innerHTML = `<div class="crop-empty"><span class="spinner"></span> Decoding rows ${y.toLocaleString()}–${(y + h).toLocaleString()}…</div>`;
    try {
      const c = await pool.run<{ rgba: Uint8ClampedArray; w: number; h: number; x: number; y: number }>("crop", [p.file, info, x, y, w, h]).promise;
      canvas = document.createElement("canvas");
      canvas.width = c.w;
      canvas.height = c.h;
      canvas.getContext("2d")!.putImageData(new ImageData(c.rgba as Uint8ClampedArray<ArrayBuffer>, c.w, c.h), 0, 0);
      canvas.style.width = `${c.w * zoom}px`;
      canvas.classList.add("zoom-in");
      view.innerHTML = "";
      view.appendChild(canvas);
      $(".crop-coords", modal).textContent = `x ${c.x.toLocaleString()}–${(c.x + c.w).toLocaleString()} · y ${c.y.toLocaleString()}–${(c.y + c.h).toLocaleString()} px${info.colorModel === "cmyk" ? " · CMYK shown approximately" : ""}`;
    } catch (err) {
      view.innerHTML = `<div class="crop-empty">${esc((err as Error).message)}</div>`;
    }
  });
}

boot();
// Tells the Rédiger loading screen that the app is up.
window.dispatchEvent(new Event("TrunkApplicationStarted"));
