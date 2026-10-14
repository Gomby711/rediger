// Frame Grabber: open a video, step through it frame by frame and save the exact stills you want, one at a time or
// as a burst around the playhead. Everything runs in this browser; the video is never uploaded.
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import { icon } from "./icons";
import { buildZip } from "./zip";

const APP = __APP_NAME__;
const ROUTE = "frame-grabber";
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
interface Frame { id: string; t: number; n: number; blob: Blob; url: string; w: number; h: number }
type Format = "png" | "jpeg" | "webp";
const PREFS = "rediger-frame-grabber";
const prefs = (() => {
  const d = { format: "png" as Format, quality: 92, scale: 1, burst: 10, spacing: 100 };
  try { return { ...d, ...JSON.parse(localStorage.getItem(PREFS) ?? "{}") }; } catch { return d; }
})();
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* storage blocked */ } };

let file: File | null = null;
let srcUrl = "";
let fps = 30, fpsMeasured = false;
const frames: Frame[] = [];
let busy = false;

// ---------- shell ----------
const app = $("#app");
app.innerHTML = `
  <section class="intro">
    <div class="brand"><img src="/icons/${ROUTE}.svg" alt="" width="40" height="40"><h1>${APP}</h1></div>
    <button class="drop" data-act="open">
      <span class="drop-ic">${icon("film")}</span>
      <b>Drop a video, or <u>browse</u></b>
      <span>MP4, MOV, WebM and any other video this browser can play</span>
    </button>
    <p class="intro-note">Step through a video frame by frame and save the exact stills you want, one at a time or as a burst. Nothing is uploaded.</p>
  </section>

  <section class="work" hidden>
    <header class="head">
      <div class="title"><h1 class="fname"></h1><p class="fmeta"></p></div>
      <button class="btn btn-outline btn-sm" data-act="open">${icon("swap")}Switch video</button>
    </header>
    <div class="cols">
      <div class="player">
        <div class="screen"><video playsinline preload="auto"></video><div class="flash" aria-hidden="true"></div><span class="tc-badge"></span></div>
        <div class="scrub" role="slider" aria-label="Playhead" tabindex="0">
          <canvas class="strip" aria-hidden="true"></canvas>
          <div class="marks" aria-hidden="true"></div>
          <div class="played" aria-hidden="true"></div>
          <div class="head-line" aria-hidden="true"><i></i></div>
          <span class="hover-tc" aria-hidden="true"></span>
        </div>
        <div class="transport">
          <div class="t-grp">
            <button class="ib" data-act="start" title="To start (Home)">${icon("toStart")}</button>
            <button class="ib" data-act="prev" title="Previous frame (←)">${icon("prev")}</button>
            <button class="ib play" data-act="play" title="Play (Space)">${icon("play")}</button>
            <button class="ib" data-act="next" title="Next frame (→)">${icon("next")}</button>
            <button class="ib" data-act="end" title="To end (End)">${icon("toEnd")}</button>
          </div>
          <div class="t-grp">
            <button class="ib" data-act="mute" title="Mute">${icon("sound")}</button>
            <input class="vol" type="range" min="0" max="1" step="0.01" value="1" aria-label="Volume">
            <div class="speed" role="group" aria-label="Speed">${[0.25, 0.5, 1, 2].map((s) => `<button data-speed="${s}"${s === 1 ? ' aria-pressed="true"' : ""}>${s}×</button>`).join("")}</div>
          </div>
          <div class="time"><b class="cur">00:00.000</b><span>/</span><span class="dur">00:00.000</span></div>
        </div>
      </div>

      <aside class="side">
        <div class="panel">
          <div class="row"><span class="lbl">Playhead</span><span class="ph mono"></span></div>
          <div class="row sub"><span>Frame</span><span class="fno mono"></span></div>
          <button class="btn btn-primary wide" data-act="capture">${icon("camera")}Capture frame</button>
          <p class="hint">Press <kbd>C</kbd> or <kbd>Enter</kbd> to capture</p>
        </div>
        <details class="panel burst" open>
          <summary>${icon("burst")}<span>Burst capture</span>${icon("caret")}</summary>
          <p class="note">A run of frames from the playhead, for finding the sharpest one.</p>
          <div class="pair">
            <label>Frames<input type="number" class="b-n" min="2" max="120" value="${prefs.burst}"></label>
            <label>Spacing (ms)<input type="number" class="b-s" min="1" max="10000" value="${prefs.spacing}"></label>
          </div>
          <button class="btn btn-outline wide" data-act="burst"><span class="b-label"></span></button>
          <div class="prog" hidden><i></i></div>
        </details>
        <div class="panel">
          <span class="lbl">Save as</span>
          <div class="seg fmt" role="group" aria-label="Format">${(["png", "jpeg", "webp"] as Format[]).map((f) => `<button data-fmt="${f}">${f === "jpeg" ? "JPEG" : f.toUpperCase()}</button>`).join("")}</div>
          <label class="q-row"><span>Quality</span><input type="range" class="q" min="50" max="100" value="${prefs.quality}"><b class="q-v mono"></b></label>
          <span class="lbl">Size</span>
          <div class="seg scl" role="group" aria-label="Size">${[1, 0.5, 0.25].map((s) => `<button data-scale="${s}">${s * 100}%</button>`).join("")}</div>
          <p class="out-size mono"></p>
        </div>
        <div class="panel info">
          <div class="row"><span>Duration</span><span class="i-dur mono"></span></div>
          <div class="row"><span>Resolution</span><span class="i-res mono"></span></div>
          <div class="row"><span>Frame rate</span><span class="i-fps mono"></span></div>
          <div class="row"><span>File size</span><span class="i-size mono"></span></div>
        </div>
      </aside>
    </div>

    <section class="shelf">
      <header><h2>Captured frames <span class="cnt"></span></h2>
        <div class="shelf-acts"><button class="btn btn-ghost btn-sm" data-act="clear">Clear</button><button class="btn btn-primary btn-sm" data-act="zip">${icon("zip")}Save all</button></div>
      </header>
      <div class="grid"></div>
      <p class="shelf-empty">Frames you capture land here. Click one to go back to it.</p>
    </section>
  </section>
  <div class="dropzone" aria-hidden="true"><div><b>Drop to open the video</b><span>It stays on this device</span></div></div>`;

const intro = $(".intro"), work = $(".work");
const video = $<HTMLVideoElement>("video");
const scrub = $(".scrub"), strip = $<HTMLCanvasElement>(".strip");
const fileInput = $<HTMLInputElement>("#file-input");
const grid = $(".grid");

// ---------- time ----------
const pad = (n: number, w = 2) => String(n).padStart(w, "0");
function tc(t: number) {
  if (!isFinite(t)) t = 0;
  const ms = Math.round(t * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${h ? `${h}:` : ""}${pad(m)}:${pad(s)}.${pad(ms % 1000, 3)}`;
}
const frameNo = (t: number) => Math.floor(t * fps + 1e-4) + 1;
const fmtBytes = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1073741824).toFixed(2)} GB`);
const baseName = () => (file?.name ?? "video").replace(/\.[^.]+$/, "");

// ---------- open ----------
async function openVideo(f: File) {
  if (!f.type.startsWith("video/") && !/\.(mp4|m4v|mov|webm|mkv|ogv|avi)$/i.test(f.name)) { toast("That isn't a video file"); return; }
  file = f;
  if (srcUrl) URL.revokeObjectURL(srcUrl);
  srcUrl = URL.createObjectURL(f);
  fps = 30; fpsMeasured = false;
  video.src = srcUrl;
  video.load();
  try {
    await new Promise<void>((res, rej) => {
      video.addEventListener("loadeddata", () => res(), { once: true });
      video.addEventListener("error", () => rej(new Error("decode")), { once: true });
    });
  } catch {
    toast("This browser can't play that video. Try MP4 (H.264) or WebM.");
    return;
  }
  intro.hidden = true; work.hidden = false;
  document.body.classList.add("has-video");
  $(".fname").textContent = f.name;
  $(".fmeta").textContent = `${video.videoWidth} × ${video.videoHeight} · ${tc(video.duration)} · ${fmtBytes(f.size)}`;
  $(".i-dur").textContent = tc(video.duration);
  $(".i-res").textContent = `${video.videoWidth} × ${video.videoHeight}`;
  $(".i-size").textContent = fmtBytes(f.size);
  $(".dur").textContent = tc(video.duration);
  video.currentTime = 0;
  syncTime(); syncOut(); paintMarks();
  if (!reduced) work.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 500, easing: "cubic-bezier(.22,1,.36,1)" });
  void probe(srcUrl);
}

/** A second, hidden copy of the video measures the frame rate and draws the filmstrip under the scrub bar. */
async function probe(url: string) {
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  await new Promise((r) => v.addEventListener("loadeddata", r, { once: true }));
  if (url !== srcUrl) return;
  $(".i-fps").textContent = "measuring…";
  if ("requestVideoFrameCallback" in v) {
    const times: number[] = [];
    await new Promise<void>((done) => {
      const stop = setTimeout(done, 3000);
      const cb = (_: number, m: VideoFrameCallbackMetadata) => {
        times.push(m.mediaTime);
        if (times.length < 61) v.requestVideoFrameCallback(cb); else { clearTimeout(stop); done(); }
      };
      v.requestVideoFrameCallback(cb);
      void v.play().catch(() => done());
    });
    v.pause();
    const d = times.slice(1).map((t, i) => t - times[i]).filter((x) => x > 0.001).sort((a, b) => a - b);
    if (d.length >= 4) {
      // The mean of the steady intervals (dropped frames left out) is precise enough to tell 29.97 from 30.
      const med = d[Math.floor(d.length / 2)];
      const steady = d.filter((x) => x < med * 1.5);
      const raw = steady.length / steady.reduce((a, b) => a + b, 0);
      // Snap to the common rates when close.
      const common = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120];
      const near = common.reduce((a, c) => (Math.abs(c - raw) < Math.abs(a - raw) ? c : a));
      fps = Math.abs(near - raw) / near < 0.03 ? near : Math.round(raw * 100) / 100;
      fpsMeasured = true;
    }
  }
  if (url !== srcUrl) return;
  $(".i-fps").textContent = `${fpsMeasured ? "" : "≈ "}${+fps.toFixed(3)} fps`;
  syncTime();
  await drawStrip(v, url);
  v.removeAttribute("src"); v.load();
}

async function drawStrip(v: HTMLVideoElement, url: string) {
  const r = scrub.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  const H = r.height, W = r.width;
  const tw = Math.max(24, (H * v.videoWidth) / v.videoHeight);
  const n = Math.max(1, Math.ceil(W / tw));
  strip.width = Math.round(W * dpr); strip.height = Math.round(H * dpr);
  const g = strip.getContext("2d")!;
  g.scale(dpr, dpr);
  for (let i = 0; i < n; i++) {
    if (url !== srcUrl) return;
    v.currentTime = Math.min(v.duration - 0.01, ((i + 0.5) / n) * v.duration);
    await new Promise((res) => v.addEventListener("seeked", res, { once: true }));
    g.drawImage(v, i * tw, 0, tw, H);
  }
  strip.classList.add("on");
}

// ---------- playback and the scrub bar ----------
function syncTime() {
  const t = video.currentTime, d = video.duration || 0;
  $(".cur").textContent = tc(t);
  $(".ph").textContent = tc(t);
  $(".tc-badge").textContent = tc(t);
  $(".fno").textContent = d ? `${frameNo(t)} of ${Math.max(1, Math.round(d * fps))}` : "—";
  const k = d ? t / d : 0;
  scrub.style.setProperty("--k", String(k));
  scrub.setAttribute("aria-valuenow", t.toFixed(3));
}
video.addEventListener("timeupdate", syncTime);
video.addEventListener("seeked", syncTime);
video.addEventListener("play", () => { $("[data-act=play]").innerHTML = icon("pause"); tick(); });
video.addEventListener("pause", () => { $("[data-act=play]").innerHTML = icon("play"); syncTime(); });
video.addEventListener("ended", () => { $("[data-act=play]").innerHTML = icon("play"); });
// While playing, the time display follows every frame rather than the coarse timeupdate.
function tick() {
  if (video.paused) return;
  syncTime();
  if ("requestVideoFrameCallback" in video) video.requestVideoFrameCallback(tick); else requestAnimationFrame(tick);
}

function seek(t: number) {
  const d = video.duration || 0;
  video.currentTime = Math.max(0, Math.min(d, t));
  syncTime();
}
/** One frame back or forward, landing in the middle of the frame so the browser shows the right one. */
function step(dir: number) {
  video.pause();
  const n = Math.floor(video.currentTime * fps + 1e-4) + dir;
  seek((Math.max(0, n) + 0.5) / fps);
}

const scrubAt = (x: number) => { const r = scrub.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / r.width)) * (video.duration || 0); };
scrub.addEventListener("pointerdown", (e) => {
  if (!video.duration) return;
  const was = !video.paused;
  video.pause();
  scrub.setPointerCapture(e.pointerId);
  scrub.classList.add("dragging");
  seek(scrubAt(e.clientX));
  const move = (m: PointerEvent) => seek(scrubAt(m.clientX));
  const up = () => { scrub.classList.remove("dragging"); scrub.removeEventListener("pointermove", move); if (was) void video.play(); };
  scrub.addEventListener("pointermove", move);
  scrub.addEventListener("pointerup", up, { once: true });
});
scrub.addEventListener("pointermove", (e) => {
  const r = scrub.getBoundingClientRect(), h = $(".hover-tc");
  h.textContent = tc(scrubAt(e.clientX));
  h.style.left = `${Math.max(36, Math.min(r.width - 36, e.clientX - r.left))}px`;
});
scrub.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) seek(video.currentTime + (e.key === "ArrowLeft" ? -1 : 1)); else step(e.key === "ArrowLeft" ? -1 : 1); }
});

$<HTMLInputElement>(".vol").addEventListener("input", (e) => { video.volume = +(e.target as HTMLInputElement).value; video.muted = video.volume === 0; syncMute(); });
function syncMute() { $("[data-act=mute]").innerHTML = icon(video.muted || video.volume === 0 ? "mute" : "sound"); }

/** Small ticks on the scrub bar where frames were captured. */
function paintMarks() {
  const d = video.duration || 1;
  $(".marks").innerHTML = frames.map((f) => `<i style="left:${(f.t / d) * 100}%"></i>`).join("");
}

// ---------- capture ----------
const mime = () => `image/${prefs.format}`;
function outSize() { return { w: Math.max(1, Math.round(video.videoWidth * prefs.scale)), h: Math.max(1, Math.round(video.videoHeight * prefs.scale)) }; }

async function grab(): Promise<Frame | null> {
  if (!video.videoWidth) return null;
  const { w, h } = outSize();
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(video, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, mime(), prefs.quality / 100));
  if (!blob) return null;
  const t = video.currentTime;
  return { id: Math.random().toString(36).slice(2, 10), t, n: frameNo(t), blob, url: URL.createObjectURL(blob), w, h };
}

async function capture() {
  if (busy || !video.videoWidth) return;
  video.pause();
  const f = await grab();
  if (!f) { toast("That frame couldn't be saved"); return; }
  addFrames([f]);
  flash();
  toast(`Frame ${f.n} captured`);
}

async function burst() {
  if (busy || !video.videoWidth) return;
  busy = true;
  document.body.classList.add("busy");
  video.pause();
  const n = Math.max(2, Math.min(120, +$<HTMLInputElement>(".b-n").value || 10));
  const gap = Math.max(1, +$<HTMLInputElement>(".b-s").value || 100) / 1000;
  const start = video.currentTime, prog = $(".prog"), bar = $("i", prog);
  prog.hidden = false;
  const got: Frame[] = [];
  for (let i = 0; i < n; i++) {
    const t = start + i * gap;
    if (t > video.duration) break;
    await seekExact(t);
    const f = await grab();
    if (f) got.push(f);
    bar.style.transform = `scaleX(${(i + 1) / n})`;
  }
  prog.hidden = true; bar.style.transform = "scaleX(0)";
  await seekExact(start);
  busy = false;
  document.body.classList.remove("busy");
  addFrames(got);
  flash();
  toast(`${got.length} frames captured`);
}

/** Seek and wait until the new frame is actually on screen. */
function seekExact(t: number) {
  return new Promise<void>((res) => {
    const done = () => { if ("requestVideoFrameCallback" in video) { let ok = false; video.requestVideoFrameCallback(() => { ok = true; res(); }); setTimeout(() => { if (!ok) res(); }, 120); } else res(); };
    if (Math.abs(video.currentTime - t) < 1e-4) { res(); return; }
    video.addEventListener("seeked", done, { once: true });
    video.currentTime = Math.max(0, Math.min(video.duration, t));
  });
}

function flash() {
  if (reduced) return;
  $(".flash").animate([{ opacity: 0.55 }, { opacity: 0 }], { duration: 380, easing: "ease-out" });
  $(".screen").animate([{ transform: "scale(.992)" }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.34,1.56,.64,1)" });
}

// ---------- the shelf of captured frames ----------
function addFrames(list: Frame[]) {
  frames.push(...list);
  frames.sort((a, b) => a.t - b.t);
  renderShelf(new Set(list.map((f) => f.id)));
}

function renderShelf(fresh = new Set<string>()) {
  grid.innerHTML = frames.map((f) => `
    <figure class="fr" data-id="${f.id}">
      <button class="fr-img" data-a="go" title="Go to this frame"><img src="${f.url}" alt="Frame ${f.n}" width="${f.w}" height="${f.h}"></button>
      <span class="fr-tc mono">${tc(f.t)}</span>
      <figcaption><span class="mono">Frame ${f.n}</span><span class="mono">${fmtBytes(f.blob.size)}</span></figcaption>
      <div class="fr-acts">
        <button class="a" data-a="view" title="View large">${icon("expand")}</button>
        <button class="a" data-a="copy" title="Copy image">${icon("copy")}</button>
        <button class="a" data-a="save" title="Download">${icon("download")}</button>
        <button class="a" data-a="del" title="Remove">${icon("trash")}</button>
      </div>
    </figure>`).join("");
  $(".cnt").textContent = frames.length ? String(frames.length) : "";
  document.body.classList.toggle("has-frames", frames.length > 0);
  paintMarks();
  if (!reduced) grid.querySelectorAll<HTMLElement>(".fr").forEach((el, i) => { if (fresh.has(el.dataset.id!)) el.animate([{ opacity: 0, transform: "translateY(10px) scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: Math.min(i, 12) * 25, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }); });
}

const fileName = (f: Frame) => `${baseName()}-${tc(f.t).replace(/[:.]/g, "-")}.${f.blob.type.split("/")[1].replace("jpeg", "jpg")}`;
function download(blob: Blob, name: string) {
  const u = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = u; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(u), 2000);
}
async function copyFrame(f: Frame) {
  try {
    let b = f.blob;
    if (b.type !== "image/png") {
      const bmp = await createImageBitmap(b), c = document.createElement("canvas");
      c.width = bmp.width; c.height = bmp.height; c.getContext("2d")!.drawImage(bmp, 0, 0);
      b = await new Promise<Blob>((res) => c.toBlob((x) => res(x!), "image/png"));
    }
    await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]);
    toast("Copied to the clipboard");
  } catch { toast("Copying images isn't allowed here; use Download instead"); }
}
function removeFrame(id: string) {
  const i = frames.findIndex((f) => f.id === id);
  if (i < 0) return;
  URL.revokeObjectURL(frames[i].url);
  frames.splice(i, 1);
  renderShelf();
}

grid.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-a]");
  const el = (e.target as HTMLElement).closest<HTMLElement>(".fr");
  if (!b || !el) return;
  const f = frames.find((x) => x.id === el.dataset.id)!;
  switch (b.dataset.a) {
    case "go": video.pause(); seek(f.t); scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" }); return;
    case "view": return view(frames.indexOf(f));
    case "copy": return void copyFrame(f);
    case "save": return download(f.blob, fileName(f));
    case "del": return removeFrame(f.id);
  }
});

async function saveAll() {
  if (!frames.length) return;
  if (frames.length === 1) { download(frames[0].blob, fileName(frames[0])); return; }
  const entries = await Promise.all(frames.map(async (f) => ({ name: fileName(f), data: new Uint8Array(await f.blob.arrayBuffer()) })));
  download(buildZip(entries), `${baseName()}-frames.zip`);
  toast(`${frames.length} frames saved as one ZIP`);
}

// ---------- a frame, large ----------
function view(start: number) {
  let k = start;
  const el = document.createElement("div");
  el.className = "look";
  el.innerHTML = `<div class="look-img"><img alt=""></div>
    <div class="look-bar glass"><button class="ib" data-l="prev" title="Previous (←)">${icon("left")}</button><span class="look-n mono"></span><button class="ib" data-l="next" title="Next (→)">${icon("right")}</button><span class="sep"></span><button class="ib" data-l="save" title="Download">${icon("download")}</button><button class="ib" data-l="close" title="Close (Esc)">${icon("close")}</button></div>`;
  document.body.appendChild(el);
  const paint = () => {
    const f = frames[k];
    $<HTMLImageElement>("img", el).src = f.url;
    $(".look-n", el).textContent = `${tc(f.t)} · ${k + 1} / ${frames.length}`;
  };
  const close = () => { removeEventListener("keydown", key, true); el.remove(); };
  const go = (d: number) => { const n = k + d; if (n < 0 || n >= frames.length) return; k = n; paint(); };
  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") close(); else if (e.key === "ArrowLeft") go(-1); else if (e.key === "ArrowRight") go(1);
  };
  addEventListener("keydown", key, true);
  el.addEventListener("click", (e) => {
    const l = (e.target as HTMLElement).closest<HTMLElement>("[data-l]")?.dataset.l;
    if (l === "prev") go(-1); else if (l === "next") go(1); else if (l === "save") download(frames[k].blob, fileName(frames[k])); else if (l === "close" || !(e.target as HTMLElement).closest(".look-bar, img")) close();
  });
  if (!reduced) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
  paint();
}

// ---------- output settings ----------
function syncOut() {
  document.querySelectorAll<HTMLElement>("[data-fmt]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fmt === prefs.format)));
  document.querySelectorAll<HTMLElement>("[data-scale]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.scale! === prefs.scale)));
  $(".q-row").classList.toggle("off", prefs.format === "png");
  $(".q-v").textContent = prefs.format === "png" ? "Lossless" : String(prefs.quality);
  const { w, h } = outSize();
  $(".out-size").textContent = video.videoWidth ? `${w} × ${h} ${prefs.format === "jpeg" ? "JPEG" : prefs.format.toUpperCase()}` : "";
  const n = Math.max(2, Math.min(120, +$<HTMLInputElement>(".b-n").value || 10));
  $(".b-label").textContent = `Capture ${n} frames`;
}
$<HTMLInputElement>(".q").addEventListener("input", (e) => { prefs.quality = +(e.target as HTMLInputElement).value; savePrefs(); syncOut(); });
for (const s of [".b-n", ".b-s"]) $<HTMLInputElement>(s).addEventListener("input", () => { prefs.burst = +$<HTMLInputElement>(".b-n").value || 10; prefs.spacing = +$<HTMLInputElement>(".b-s").value || 100; savePrefs(); syncOut(); });

// ---------- toast ----------
function toast(msg: string) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = "toast glass";
  t.innerHTML = `${icon("check")}<span></span>`;
  t.querySelector("span")!.textContent = msg;
  document.body.appendChild(t);
  if (!reduced) t.animate([{ opacity: 0, transform: "translate(-50%, 12px) scale(.96)" }, { opacity: 1, transform: "translate(-50%, 0)" }], { duration: 340, easing: "cubic-bezier(.34,1.56,.64,1)" });
  setTimeout(() => t.remove(), 2600);
}

// ---------- buttons, keys and drop ----------
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("button");
  if (!b) return;
  if (b.dataset.fmt) { prefs.format = b.dataset.fmt as Format; savePrefs(); return syncOut(); }
  if (b.dataset.scale) { prefs.scale = +b.dataset.scale; savePrefs(); return syncOut(); }
  if (b.dataset.speed) {
    video.playbackRate = +b.dataset.speed;
    document.querySelectorAll<HTMLElement>("[data-speed]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    return;
  }
  switch (b.dataset.act) {
    case "open": return fileInput.click();
    case "play": if (video.paused) void video.play(); else video.pause(); return;
    case "start": video.pause(); return seek(0);
    case "end": video.pause(); return seek(video.duration - 0.5 / fps);
    case "prev": return step(-1);
    case "next": return step(1);
    case "mute": video.muted = !video.muted; return syncMute();
    case "capture": return void capture();
    case "burst": return void burst();
    case "zip": return void saveAll();
    case "clear": frames.forEach((f) => URL.revokeObjectURL(f.url)); frames.length = 0; return renderShelf();
  }
});
fileInput.addEventListener("change", () => { const f = fileInput.files?.[0]; if (f) void openVideo(f); fileInput.value = ""; });

const typing = (e: KeyboardEvent) => /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) && (e.target as HTMLInputElement).type !== "range";
addEventListener("keydown", (e) => {
  if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || !video.videoWidth) return;
  const k = e.key;
  if (k === " " || k === "k") { e.preventDefault(); if (video.paused) void video.play(); else video.pause(); }
  else if (k === "ArrowLeft" || k === "ArrowRight") { e.preventDefault(); if (e.shiftKey) seek(video.currentTime + (k === "ArrowLeft" ? -1 : 1)); else step(k === "ArrowLeft" ? -1 : 1); }
  else if (k === "," || k === ".") { e.preventDefault(); step(k === "," ? -1 : 1); }
  else if (k === "Home") { e.preventDefault(); seek(0); }
  else if (k === "End") { e.preventDefault(); seek(video.duration - 0.5 / fps); }
  else if (k.toLowerCase() === "c" || k === "Enter") { if (k === "Enter" && (e.target as HTMLElement).closest("button")) return; e.preventDefault(); void capture(); }
  else if (k.toLowerCase() === "b") { e.preventDefault(); void burst(); }
  else if (k.toLowerCase() === "m") { video.muted = !video.muted; syncMute(); }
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
  if (f) void openVideo(f);
});

// The filmstrip is redrawn for the new width after a resize.
let rz = 0;
addEventListener("resize", () => {
  clearTimeout(rz);
  rz = window.setTimeout(() => {
    if (!srcUrl || !video.videoWidth) return;
    const url = srcUrl, v = document.createElement("video");
    v.muted = true; v.preload = "auto"; v.src = url;
    v.addEventListener("loadeddata", () => void drawStrip(v, url).then(() => { v.removeAttribute("src"); v.load(); }), { once: true });
  }, 300);
});

/** Sliders fill their track up to the thumb. */
function fill(r: HTMLInputElement) { r.style.setProperty("--fill", `${((+r.value - +r.min) / (+r.max - +r.min)) * 100}%`); }
document.querySelectorAll<HTMLInputElement>("input[type=range]").forEach((r) => { fill(r); r.addEventListener("input", () => fill(r)); });

syncOut();
// Tells the Rédiger loading screen that the app is up.
dispatchEvent(new Event("TrunkApplicationStarted"));
