// File Converter: drop in pictures, sound and video, choose what each kind should become, and convert them all at
// once. Everything is decoded and encoded in this browser; nothing is uploaded.
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import { icon } from "./icons";
import { IMAGE_FORMATS, convertImage, supportedImageFormats, type ImageFormat } from "./images";
import { AUDIO_FORMATS, VIDEO_FORMATS, convertAudio, convertVideo, probe, supportedMedia, videoToGif, type AudioFormat, type Level, type VideoFormat } from "./media";
import { buildZip } from "./zip";

const APP = __APP_NAME__;
const ROUTE = "file-converter";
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
type Kind = "image" | "audio" | "video";
interface Job {
  id: number; file: File; kind: Kind; info: string;
  state: "ready" | "working" | "done" | "error"; progress: number;
  out?: Blob; outName?: string; error?: string; abort?: AbortController;
}
const PREFS = "rediger-file-converter";
const prefs = (() => {
  const d = { image: "webp" as ImageFormat, imageQ: 85, maxSide: 0, background: "#ffffff", audio: "mp3" as AudioFormat, video: "mp4" as VideoFormat, videoMode: "video" as "video" | "sound", level: "medium" as Level, maxHeight: 0, gifWidth: 480, gifFps: 12 };
  try { return { ...d, ...JSON.parse(localStorage.getItem(PREFS) ?? "{}") }; } catch { return d; }
})();
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* storage blocked */ } };
let jobs: Job[] = [];
let nextId = 1;
let running = false;
let canImage = new Set<ImageFormat>(["png", "jpeg"]);
let canAudio = new Set<AudioFormat>(["mp3", "wav"]);
let canVideo = new Set<VideoFormat>(["gif"]);

const kindOf = (f: File): Kind | null => {
  if (f.type.startsWith("image/") || /\.(heic|heif|avif|svg|ico|bmp)$/i.test(f.name)) return "image";
  if (f.type.startsWith("audio/") || /\.(mp3|wav|flac|m4a|aac|ogg|opus|aif|aiff)$/i.test(f.name)) return "audio";
  if (f.type.startsWith("video/") || /\.(mp4|m4v|mov|webm|mkv|avi)$/i.test(f.name)) return "video";
  return null;
};

// ---------- shell ----------
const seg = (name: string, list: { id: string; label: string; note: string }[]) =>
  `<div class="fmts" data-group="${name}">${list.map((f) => `<button data-fmt="${f.id}" title="${f.note}"><b>${f.label}</b><span>${f.note}</span></button>`).join("")}</div>`;
const app = $("#app");
app.innerHTML = `
  <section class="intro">
    <div class="brand"><img src="/icons/${ROUTE}.svg" alt="" width="40" height="40"><h1>${APP}</h1></div>
    <button class="drop" data-act="add">
      <span class="drop-ic">${icon("swap")}</span>
      <b>Drop pictures, sound or video, or <u>browse</u></b>
      <span>As many files as you like, mixed kinds welcome</span>
    </button>
    <p class="intro-note">Convert between PNG, JPEG, WebP, AVIF, GIF, TIFF, BMP and ICO; MP3, M4A, WAV, FLAC and OGG; MP4, WebM, MOV, MKV and animated GIF. Everything is converted on this device.</p>
  </section>

  <section class="work" hidden>
    <header class="head">
      <div class="title"><h1>${APP}</h1><p class="sub"></p></div>
      <div class="head-acts"><button class="btn btn-ghost btn-sm" data-act="clear">Clear</button><button class="btn btn-outline btn-sm" data-act="add">${icon("plus")}Add files</button></div>
    </header>
    <div class="cols">
      <div class="list"></div>
      <aside class="side">
        <div class="panel opt" data-kind="image">
          <span class="lbl">${icon("image")}Pictures become</span>
          ${seg("image", IMAGE_FORMATS)}
          <label class="q-row img-q"><span>Quality</span><input type="range" min="40" max="100" value="${prefs.imageQ}" class="r-imageQ"><b class="mono v-imageQ"></b></label>
          <span class="sublbl">Longest side</span>
          <div class="seg" data-pref="maxSide">${[[0, "Original"], [4096, "4096"], [2048, "2048"], [1024, "1024"], [512, "512"]].map(([v, l]) => `<button data-v="${v}">${l}</button>`).join("")}</div>
          <label class="bg-row"><span>Fill for transparent areas</span><input type="color" value="${prefs.background}" class="bg"></label>
        </div>
        <div class="panel opt" data-kind="audio">
          <span class="lbl">${icon("sound")}Sound becomes</span>
          ${seg("audio", AUDIO_FORMATS)}
        </div>
        <div class="panel opt" data-kind="video">
          <span class="lbl">${icon("film")}Video becomes</span>
          <div class="seg" data-pref="videoMode"><button data-v="video">Video</button><button data-v="sound">Sound only</button></div>
          <div class="v-video">${seg("video", VIDEO_FORMATS)}</div>
          <div class="v-sound">${seg("vaudio", AUDIO_FORMATS)}</div>
          <div class="v-res"><span class="sublbl">Height</span>
            <div class="seg" data-pref="maxHeight">${[[0, "Original"], [1080, "1080p"], [720, "720p"], [480, "480p"]].map(([v, l]) => `<button data-v="${v}">${l}</button>`).join("")}</div></div>
          <div class="v-gif"><span class="sublbl">GIF width and speed</span>
            <div class="seg" data-pref="gifWidth">${[320, 480, 640, 800].map((v) => `<button data-v="${v}">${v}px</button>`).join("")}</div>
            <div class="seg" data-pref="gifFps">${[8, 12, 15, 24].map((v) => `<button data-v="${v}">${v} fps</button>`).join("")}</div></div>
        </div>
        <div class="panel opt" data-kind="sound-level">
          <span class="lbl">Quality for sound and video</span>
          <div class="seg" data-pref="level"><button data-v="low">Smaller</button><button data-v="medium">Balanced</button><button data-v="high">Best</button></div>
        </div>
        <div class="go">
          <button class="btn btn-primary wide" data-act="convert">${icon("arrow")}<span class="go-l">Convert</span></button>
          <button class="btn btn-outline wide" data-act="zip" hidden>${icon("zip")}Save all as ZIP</button>
        </div>
      </aside>
    </div>
  </section>
  <div class="dropzone" aria-hidden="true"><div><b>Drop to convert</b><span>Pictures, sound and video</span></div></div>`;

const fileInput = $<HTMLInputElement>("#file-input");
const list = $(".list");

// ---------- files ----------
const fmtBytes = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1073741824).toFixed(2)} GB`);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

async function addFiles(files: File[]) {
  const fresh: Job[] = [];
  let skipped = 0;
  for (const file of files) {
    const kind = kindOf(file);
    if (!kind) { skipped++; continue; }
    fresh.push({ id: nextId++, file, kind, info: "", state: "ready", progress: 0 });
  }
  if (skipped) toast(`${skipped} file${skipped > 1 ? "s" : ""} skipped: not a picture, sound or video`);
  if (!fresh.length) return;
  jobs.push(...fresh);
  $(".intro").hidden = true; $(".work").hidden = false;
  render(new Set(fresh.map((j) => j.id)));
  // Details (size, length) are read in the background.
  for (const j of fresh) void (async () => {
    try {
      if (j.kind === "image") { const b = await createImageBitmap(j.file); j.info = `${b.width} × ${b.height}`; b.close(); }
      else { const p = await probe(j.file); j.info = p.hasVideo ? `${p.width} × ${p.height} · ${clock(p.duration)}` : clock(p.duration); }
    } catch { j.info = "Can't be read by this browser"; j.state = "error"; j.error = "This browser can't read this file"; }
    paintRow(j);
  })();
}

function target(j: Job): string {
  if (j.kind === "image") return IMAGE_FORMATS.find((f) => f.id === prefs.image)!.label;
  if (j.kind === "audio") return AUDIO_FORMATS.find((f) => f.id === prefs.audio)!.label;
  return prefs.videoMode === "sound" ? AUDIO_FORMATS.find((f) => f.id === prefs.audio)!.label : VIDEO_FORMATS.find((f) => f.id === prefs.video)!.label;
}
const KICON = { image: "fImage", audio: "fAudio", video: "fVideo" } as const;

function rowHtml(j: Job) {
  const ext = j.file.name.includes(".") ? j.file.name.split(".").pop()!.toUpperCase() : j.kind.toUpperCase();
  const status = j.state === "done" && j.out
    ? `<span class="res mono">${fmtBytes(j.out.size)} <em class="${j.out.size <= j.file.size ? "down" : "up"}">${j.out.size <= j.file.size ? "−" : "+"}${Math.abs(Math.round((1 - j.out.size / j.file.size) * 100))}%</em></span>`
    : j.state === "error" ? `<span class="res err">${icon("warning")}${esc(j.error ?? "Failed")}</span>` : "";
  return `<div class="row s-${j.state}" data-id="${j.id}">
    <span class="k k-${j.kind}">${icon(KICON[j.kind])}</span>
    <div class="nm"><b title="${esc(j.file.name)}">${esc(j.file.name)}</b><span class="mono">${fmtBytes(j.file.size)}${j.info ? ` · ${esc(j.info)}` : ""}</span></div>
    <div class="flow"><span class="tag mono">${esc(ext)}</span>${icon("arrow")}<span class="tag to mono">${target(j)}</span></div>
    <div class="st">${status}<div class="bar"><i style="transform:scaleX(${j.progress})"></i></div></div>
    <div class="acts">${j.state === "done" ? `<button class="ib" data-a="save" title="Save">${icon("download")}</button>` : ""}${j.state === "working" ? `<button class="ib" data-a="stop" title="Stop">${icon("stop")}</button>` : `<button class="ib" data-a="del" title="Remove">${icon("close")}</button>`}</div>
  </div>`;
}
function render(fresh = new Set<number>()) {
  list.innerHTML = jobs.map(rowHtml).join("");
  const kinds = new Set(jobs.map((j) => j.kind));
  document.querySelectorAll<HTMLElement>(".opt").forEach((p) => {
    const k = p.dataset.kind!;
    p.hidden = k === "sound-level" ? !(kinds.has("audio") || kinds.has("video")) : !kinds.has(k as Kind);
  });
  const ready = jobs.filter((j) => j.state !== "working").length, done = jobs.filter((j) => j.state === "done").length;
  $(".sub").textContent = `${jobs.length} file${jobs.length === 1 ? "" : "s"}${done ? ` · ${done} converted` : ""}`;
  $(".go-l").textContent = running ? "Converting…" : `Convert ${ready} file${ready === 1 ? "" : "s"}`;
  $<HTMLButtonElement>("[data-act=convert]").disabled = running || !ready;
  $("[data-act=zip]").hidden = done < 2;
  if (!jobs.length) { $(".intro").hidden = false; $(".work").hidden = true; }
  if (!reduced) list.querySelectorAll<HTMLElement>(".row").forEach((el, i) => { if (fresh.has(+el.dataset.id!)) el.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 380, delay: Math.min(i, 10) * 30, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }); });
}
function paintRow(j: Job) {
  const el = list.querySelector<HTMLElement>(`.row[data-id="${j.id}"]`);
  if (el) el.outerHTML = rowHtml(j);
  const done = jobs.filter((x) => x.state === "done").length;
  $(".sub").textContent = `${jobs.length} file${jobs.length === 1 ? "" : "s"}${done ? ` · ${done} converted` : ""}`;
}
function progress(j: Job, p: number) {
  j.progress = p;
  const i = list.querySelector<HTMLElement>(`.row[data-id="${j.id}"] .bar i`);
  if (i) i.style.transform = `scaleX(${p})`;
}

// ---------- converting ----------
const baseName = (f: File) => f.name.replace(/\.[^.]+$/, "");
async function convertOne(j: Job) {
  j.state = "working"; j.progress = 0; j.error = undefined; j.abort = new AbortController();
  paintRow(j);
  const on = (p: number) => progress(j, p);
  try {
    if (j.kind === "image") {
      const f = IMAGE_FORMATS.find((x) => x.id === prefs.image)!;
      on(0.3);
      const r = await convertImage(j.file, { format: prefs.image, quality: prefs.imageQ, maxSide: prefs.maxSide, background: prefs.background });
      j.out = r.blob; j.outName = `${baseName(j.file)}.${f.ext}`;
    } else if (j.kind === "audio" || prefs.videoMode === "sound") {
      const f = AUDIO_FORMATS.find((x) => x.id === prefs.audio)!;
      j.out = await convertAudio(j.file, prefs.audio, prefs.level, on, j.abort.signal); j.outName = `${baseName(j.file)}.${f.ext}`;
    } else if (prefs.video === "gif") {
      j.out = await videoToGif(j.file, prefs.gifWidth, prefs.gifFps, on, j.abort.signal); j.outName = `${baseName(j.file)}.gif`;
    } else {
      const f = VIDEO_FORMATS.find((x) => x.id === prefs.video)!;
      j.out = await convertVideo(j.file, prefs.video as Exclude<VideoFormat, "gif">, prefs.level, prefs.maxHeight, on, j.abort.signal); j.outName = `${baseName(j.file)}.${f.ext}`;
    }
    j.state = "done"; j.progress = 1;
  } catch (e) {
    j.state = "error";
    j.error = j.abort.signal.aborted ? "Stopped" : e instanceof Error && e.message && !/^\w+$/.test(e.message) ? e.message : "This file couldn't be converted to that format";
  }
  paintRow(j);
}
async function convertAll() {
  if (running) return;
  running = true; render();
  const todo = jobs.filter((j) => j.state !== "working");
  // Pictures are quick and run a few at a time; sound and video use the encoders one at a time.
  const pics = todo.filter((j) => j.kind === "image"), media = todo.filter((j) => j.kind !== "image");
  const pool = async (q: Job[]) => { for (let j = q.shift(); j; j = q.shift()) await convertOne(j); };
  await Promise.all([pool(pics), pool(pics), pool(pics), pool(media)]);
  running = false; render();
  const ok = todo.filter((j) => j.state === "done").length;
  toast(ok === todo.length ? `${ok} file${ok === 1 ? "" : "s"} converted` : `${ok} of ${todo.length} converted`);
}

function download(b: Blob, name: string) {
  const u = URL.createObjectURL(b), a = document.createElement("a");
  a.href = u; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}
async function saveAll() {
  const done = jobs.filter((j) => j.state === "done" && j.out);
  const used = new Map<string, number>();
  const entries = await Promise.all(done.map(async (j) => {
    let name = j.outName!;
    const n = used.get(name) ?? 0; used.set(name, n + 1);
    if (n) name = name.replace(/(\.[^.]+)$/, ` (${n + 1})$1`);
    return { name, data: new Uint8Array(await j.out!.arrayBuffer()) };
  }));
  download(buildZip(entries), "converted.zip");
}

// ---------- options ----------
function syncOptions() {
  const press = (sel: string, on: (b: HTMLElement) => boolean) => document.querySelectorAll<HTMLElement>(sel).forEach((b) => b.setAttribute("aria-pressed", String(on(b))));
  press('[data-group="image"] [data-fmt]', (b) => b.dataset.fmt === prefs.image);
  press('[data-group="audio"] [data-fmt], [data-group="vaudio"] [data-fmt]', (b) => b.dataset.fmt === prefs.audio);
  press('[data-group="video"] [data-fmt]', (b) => b.dataset.fmt === prefs.video);
  document.querySelectorAll<HTMLElement>("[data-pref]").forEach((g) => press(`[data-pref="${g.dataset.pref}"] [data-v]`, (b) => String(prefs[g.dataset.pref as keyof typeof prefs]) === b.dataset.v));
  document.querySelectorAll<HTMLButtonElement>('[data-group="image"] [data-fmt]').forEach((b) => { b.disabled = !canImage.has(b.dataset.fmt as ImageFormat); });
  document.querySelectorAll<HTMLButtonElement>('[data-group="audio"] [data-fmt], [data-group="vaudio"] [data-fmt]').forEach((b) => { b.disabled = !canAudio.has(b.dataset.fmt as AudioFormat); });
  document.querySelectorAll<HTMLButtonElement>('[data-group="video"] [data-fmt]').forEach((b) => { b.disabled = !canVideo.has(b.dataset.fmt as VideoFormat); });
  // A format this browser can't write says so instead of failing later.
  document.querySelectorAll<HTMLButtonElement>(".fmts [data-fmt]").forEach((b) => { b.title = b.disabled ? "This browser can't write this format" : b.querySelector("span")!.textContent!; });
  const lossy = ["jpeg", "webp", "avif"].includes(prefs.image);
  $(".img-q").classList.toggle("off", !lossy);
  $(".v-imageQ").textContent = lossy ? String(prefs.imageQ) : "Lossless";
  $(".bg-row").hidden = !["jpeg", "gif", "bmp"].includes(prefs.image);
  const sound = prefs.videoMode === "sound";
  $(".v-video").hidden = sound; $(".v-sound").hidden = !sound;
  $(".v-res").hidden = sound || prefs.video === "gif";
  $(".v-gif").hidden = sound || prefs.video !== "gif";
  const r = $<HTMLInputElement>(".r-imageQ");
  r.style.setProperty("--fill", `${((+r.value - +r.min) / (+r.max - +r.min)) * 100}%`);
  list.querySelectorAll<HTMLElement>(".row").forEach((el) => { const j = jobs.find((x) => x.id === +el.dataset.id!); if (j && j.state !== "done") el.querySelector(".to")!.textContent = target(j); });
}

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
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("button");
  if (!b) return;
  const grp = b.closest<HTMLElement>("[data-group]")?.dataset.group;
  if (b.dataset.fmt && grp) {
    if (grp === "image") prefs.image = b.dataset.fmt as ImageFormat;
    else if (grp === "audio" || grp === "vaudio") prefs.audio = b.dataset.fmt as AudioFormat;
    else prefs.video = b.dataset.fmt as VideoFormat;
    savePrefs(); return syncOptions();
  }
  const pref = b.closest<HTMLElement>("[data-pref]")?.dataset.pref;
  if (pref && b.dataset.v !== undefined) {
    const cur = prefs[pref as keyof typeof prefs];
    (prefs as Record<string, unknown>)[pref] = typeof cur === "number" ? +b.dataset.v : b.dataset.v;
    savePrefs(); return syncOptions();
  }
  const row = b.closest<HTMLElement>(".row"), j = row ? jobs.find((x) => x.id === +row.dataset.id!) : undefined;
  if (j && b.dataset.a === "save" && j.out) return download(j.out, j.outName!);
  if (j && b.dataset.a === "stop") return j.abort?.abort();
  if (j && b.dataset.a === "del") { jobs = jobs.filter((x) => x !== j); return render(); }
  switch (b.dataset.act) {
    case "add": return fileInput.click();
    case "convert": return void convertAll();
    case "zip": return void saveAll();
    case "clear": if (!running) { jobs = []; render(); } return;
  }
});
$<HTMLInputElement>(".r-imageQ").addEventListener("input", (e) => { prefs.imageQ = +(e.target as HTMLInputElement).value; savePrefs(); syncOptions(); });
$<HTMLInputElement>(".bg").addEventListener("input", (e) => { prefs.background = (e.target as HTMLInputElement).value; savePrefs(); });
fileInput.addEventListener("change", () => { if (fileInput.files?.length) void addFiles([...fileInput.files]); fileInput.value = ""; });
addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) { e.preventDefault(); void addFiles(f); } });
let depth = 0;
const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; e.preventDefault(); if (depth++ === 0) document.body.classList.add("dropping"); });
addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener("dragleave", () => { if (depth && --depth === 0) document.body.classList.remove("dropping"); });
addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); depth = 0; document.body.classList.remove("dropping");
  void addFiles([...(e.dataTransfer?.files ?? [])]);
});

syncOptions();
void (async () => {
  canImage = await supportedImageFormats();
  const m = await supportedMedia();
  canAudio = m.audio; canVideo = m.video;
  // A remembered choice this browser can't write falls back to the first one it can.
  if (!canImage.has(prefs.image)) prefs.image = "png";
  if (!canAudio.has(prefs.audio)) prefs.audio = [...canAudio][0] ?? "wav";
  if (!canVideo.has(prefs.video)) prefs.video = [...canVideo].find((v) => v !== "gif") ?? "gif";
  syncOptions();
})();
// Tells the Rédiger loading screen that the app is up.
dispatchEvent(new Event("TrunkApplicationStarted"));
