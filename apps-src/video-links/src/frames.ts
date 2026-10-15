// Frames from a video file on this device: scrub to any moment and save that exact frame, collect frames into a strip,
// or lay evenly spaced frames out as one contact sheet. The file never leaves this device.
import { icon } from "./icons";
import { $, $$, canvasBlob, clock, download, fillCanvas, safeName, toast, type ImgType } from "./util";

const FRAME = 1 / 30;
const SIZES = [{ w: 1920, h: 1080 }, { w: 2560, h: 1440 }, { w: 3840, h: 2160 }];
const stamp = (t: number) => `${clock(t)}.${String(Math.floor((t % 1) * 100)).padStart(2, "0")}`;
/** "1:23.5", "83.5" or "1:02:03" as seconds, fractions allowed. */
const parseStamp = (t: string) => { const p = t.trim().split(":").map(Number); return p.length > 3 || p.some((x) => !isFinite(x) || x < 0) ? NaN : p.reduce((a, x) => a * 60 + x, 0); };

export function mountFrames(host: HTMLElement) {
  host.innerHTML = `
    <div class="grab">
      <div class="thumbs-head"><h3>Pick a frame</h3><button class="btn btn-outline btn-sm" data-act="choose">${icon("upload")}Choose a video file</button></div>
      <input class="g-file" type="file" accept="video/*" hidden>
      <div class="g-drop"><span class="g-drop-ic">${icon("film")}</span><p><b>Drop a video file here</b> to scrub to any moment and save that exact frame as a picture, or lay frames out as a contact sheet. The file stays on this device. Any video you have will do: an MP4, WebM or MOV.</p></div>
      <div class="g-body" hidden>
        <div class="g-screen"><video playsinline muted preload="auto"></video></div>
        <input class="g-range" type="range" min="0" max="1" step="any" value="0" aria-label="Position in the video">
        <div class="g-row">
          <div class="g-step">
            <button class="ib" data-g="-1" title="Back one second">${icon("left")}<span class="sr">−1s</span></button>
            <button class="ib" data-g="-f" title="Back one frame (Left arrow)">${icon("skip-back")}</button>
            <input class="g-time mono" type="text" value="0:00.00" aria-label="Time">
            <button class="ib" data-g="f" title="Forward one frame (Right arrow)">${icon("skip-forward")}</button>
            <button class="ib" data-g="1" title="Forward one second">${icon("right")}<span class="sr">+1s</span></button>
          </div>
          <span class="g-len mono dim"></span>
        </div>
        <div class="g-save">
          <div class="seg" role="group" aria-label="File type"><button data-fmt="jpg" aria-pressed="true">JPG</button><button data-fmt="png" aria-pressed="false">PNG</button><button data-fmt="webp" aria-pressed="false">WebP</button></div>
          <button class="btn btn-primary btn-sm" data-gs="0"></button>
          <button class="btn btn-outline btn-sm" data-gs="1920"></button>
          <button class="btn btn-outline btn-sm" data-gs="2560"></button>
          <button class="btn btn-outline btn-sm" data-gs="3840"></button>
        </div>

        <div class="thumbs-head sub"><h3>Contact sheet</h3></div>
        <p class="note">Evenly spaced frames from the whole video, or only the frames you add with “Add this frame”, laid out as one picture with their times.</p>
        <div class="cs-ctl">
          <label>Frames<select data-cs="count">${[4, 6, 9, 12, 16, 20, 25].map((n) => `<option value="${n}"${n === 9 ? " selected" : ""}>${n}</option>`).join("")}</select></label>
          <label>Columns<select data-cs="cols">${[2, 3, 4, 5, 6].map((n) => `<option value="${n}"${n === 3 ? " selected" : ""}>${n}</option>`).join("")}</select></label>
          <label>Sheet width<select data-cs="width">${[1600, 2400, 3200, 4800].map((n) => `<option value="${n}"${n === 2400 ? " selected" : ""}>${n} px</option>`).join("")}</select></label>
          <label class="chk"><input type="checkbox" data-cs="times" checked><span>Show times</span></label>
          <button class="btn btn-outline btn-sm" data-cs-act="add">Add this frame</button>
          <button class="btn btn-primary btn-sm" data-cs-act="build">Build the sheet</button>
        </div>
        <div class="cs-picked" hidden></div>
        <div class="cs-out" hidden><canvas></canvas><div class="cs-acts"><button class="btn btn-primary btn-sm" data-cs-act="save">${icon("download")}Save the sheet</button></div></div>
      </div>
    </div>`;

  const video = $<HTMLVideoElement>(".g-screen video", host), range = $<HTMLInputElement>(".g-range", host), time = $<HTMLInputElement>(".g-time", host);
  let name = "frame", fmt: ImgType = "jpg", url = "";
  const picked: number[] = [];

  function loadFile(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("video/")) { toast("That isn't a video file"); return; }
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(f);
    name = safeName(f.name.replace(/\.[^.]+$/, ""), "frame");
    picked.length = 0; paintPicked();
    video.src = url;
  }
  video.addEventListener("loadedmetadata", () => {
    $(".g-drop", host).hidden = true; $(".g-body", host).hidden = false;
    range.max = String(video.duration);
    $(".g-len", host).textContent = `of ${stamp(video.duration)} · ${video.videoWidth} × ${video.videoHeight}`;
    $$<HTMLButtonElement>("[data-gs]", host).forEach((b) => { const w = +b.dataset.gs!; const d = SIZES.find((x) => x.w === w); b.innerHTML = `${icon("download")}${d ? `${d.w} × ${d.h}` : `Original ${video.videoWidth} × ${video.videoHeight}`}`; });
    seekTo(0);
  });
  video.addEventListener("error", () => toast("This browser can't play that video; try an MP4 or WebM"));
  function seekTo(t: number) {
    const d = video.duration || 0;
    t = Math.min(Math.max(0, t), d);
    video.currentTime = t;
    range.value = String(t);
    range.style.setProperty("--fill", `${d ? (t / d) * 100 : 0}%`);
    time.value = stamp(t);
  }
  const seeked = () => new Promise<void>((r) => video.addEventListener("seeked", () => r(), { once: true }));
  async function frameAt(t: number, w: number, h: number) {
    video.currentTime = Math.min(Math.max(0, t), video.duration);
    await seeked();
    return fillCanvas(video, video.videoWidth, video.videoHeight, w, h);
  }

  range.addEventListener("input", () => seekTo(+range.value));
  time.addEventListener("change", () => { const t = parseStamp(time.value); seekTo(isNaN(t) ? video.currentTime : t); });
  async function saveFrame(w: number) {
    if (!video.videoWidth) return;
    if (video.seeking) await seeked();
    const vw = video.videoWidth, vh = video.videoHeight, d = SIZES.find((x) => x.w === w);
    const c = fillCanvas(video, vw, vh, d ? d.w : vw, d ? d.h : vh);
    const at = stamp(video.currentTime).replace(":", "m").replace(".", "s");
    download(await canvasBlob(c, fmt), `${name}-${at}-${c.width}x${c.height}.${fmt}`);
    toast(`Frame saved at ${c.width} × ${c.height}`);
  }

  // ----- contact sheet -----
  const opt = (k: string) => $<HTMLInputElement | HTMLSelectElement>(`[data-cs="${k}"]`, host);
  function paintPicked() {
    const el = $(".cs-picked", host);
    el.hidden = !picked.length;
    el.innerHTML = picked.length ? `<span class="lbl">Your frames</span>${picked.map((t, i) => `<button class="chip" data-cs-del="${i}" title="Remove">${clock(t)}.${String(Math.floor((t % 1) * 100)).padStart(2, "0")}${icon("close")}</button>`).join("")}<button class="btn btn-ghost btn-sm" data-cs-act="clear">Clear</button>` : "";
  }
  async function buildSheet() {
    if (!video.videoWidth) return;
    const n = picked.length || +opt("count").value, cols = Math.min(+opt("cols").value, n), W = +opt("width").value, show = (opt("times") as HTMLInputElement).checked;
    const gap = Math.round(W / 160), cw = Math.floor((W - gap * (cols + 1)) / cols), ch = Math.round((cw * video.videoHeight) / video.videoWidth), rows = Math.ceil(n / cols);
    const times = picked.length ? [...picked].sort((a, b) => a - b) : Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * video.duration);
    const sheet = document.createElement("canvas");
    sheet.width = W; sheet.height = gap + rows * (ch + gap);
    const g = sheet.getContext("2d")!;
    g.fillStyle = "#0b0b0d"; g.fillRect(0, 0, sheet.width, sheet.height);
    const btn = $<HTMLButtonElement>('[data-cs-act="build"]', host);
    btn.disabled = true;
    const was = video.currentTime;
    for (let i = 0; i < times.length; i++) {
      btn.textContent = `Building ${i + 1} / ${times.length}`;
      const f = await frameAt(times[i], cw, ch), x = gap + (i % cols) * (cw + gap), y = gap + Math.floor(i / cols) * (ch + gap);
      g.drawImage(f, x, y);
      if (show) {
        const fs = Math.max(12, Math.round(cw / 16)), label = clock(times[i]);
        g.font = `600 ${fs}px "Geist Mono Variable", ui-monospace, monospace`;
        const tw = g.measureText(label).width + fs * 0.9;
        g.fillStyle = "rgba(0,0,0,.62)"; g.beginPath(); g.roundRect(x + fs * 0.4, y + ch - fs * 1.9, tw, fs * 1.5, fs * 0.3); g.fill();
        g.fillStyle = "#fff"; g.textBaseline = "middle"; g.fillText(label, x + fs * 0.85, y + ch - fs * 1.15);
      }
    }
    seekTo(was);
    btn.disabled = false; btn.textContent = "Build the sheet";
    const out = $(".cs-out", host), cv = $<HTMLCanvasElement>("canvas", out);
    cv.width = sheet.width; cv.height = sheet.height; cv.getContext("2d")!.drawImage(sheet, 0, 0);
    out.hidden = false;
    out.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  host.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.act === "choose") return void $<HTMLInputElement>(".g-file", host).click();
    if (b.dataset.g) seekTo(video.currentTime + ({ "-1": -1, "1": 1, f: FRAME, "-f": -FRAME } as Record<string, number>)[b.dataset.g]!);
    else if (b.dataset.fmt) { fmt = b.dataset.fmt as ImgType; $$("[data-fmt]", host).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }
    else if (b.dataset.gs) void saveFrame(+b.dataset.gs);
    else if (b.dataset.csDel) { picked.splice(+b.dataset.csDel, 1); paintPicked(); }
    else switch (b.dataset.csAct) {
      case "add": picked.push(video.currentTime); paintPicked(); return;
      case "clear": picked.length = 0; paintPicked(); return;
      case "build": return void buildSheet();
      case "save": { const cv = $<HTMLCanvasElement>(".cs-out canvas", host); download(await canvasBlob(cv, fmt), `${name}-contact-sheet.${fmt}`); toast("Contact sheet saved"); return; }
    }
  });
  $<HTMLInputElement>(".g-file", host).addEventListener("change", (e) => { loadFile((e.target as HTMLInputElement).files?.[0]); (e.target as HTMLInputElement).value = ""; });
  const grab = $(".grab", host);
  grab.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); grab.classList.add("over"); } });
  grab.addEventListener("dragleave", () => grab.classList.remove("over"));
  grab.addEventListener("drop", (e) => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); grab.classList.remove("over"); loadFile(e.dataTransfer.files[0]); });
  // Left and right step one frame while the scrubber is in use.
  addEventListener("keydown", (e) => {
    if (host.hidden || $(".g-body", host).hidden || (e.target as HTMLElement).closest("input[type=text], textarea, select") || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    seekTo(video.currentTime + (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 1 : FRAME));
  });
  return { choose: () => $<HTMLInputElement>(".g-file", host).click(), load: loadFile };
}
