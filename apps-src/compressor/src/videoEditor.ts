import { createDropdown } from "./dropdown";
import { icons } from "./icons";
import { getTheme, toggleTheme } from "./theme";
import { showToast } from "./toast";
import { Viewer } from "./viewer";
import { mountTally, setGauge } from "./effects";
import { makeDragOut } from "./share";
import { recordSaving } from "./stats";
import {
  ConversionCanceledError,
  VIDEO_PRESETS,
  compressVideo,
  formatDuration,
  outputSize,
  probeVideo,
  settingsFromPreset,
  trimmedDuration,
  type AudioMode,
  type CropAspect,
  type EncoderMode,
  type FpsCap,
  type ResolutionCap,
  type Rotation,
  type VideoInfo,
  type VideoJob,
  type VideoPresetId,
  type VideoSettings,
} from "./video";

const PLAY_ICON = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg>`;
const PAUSE_ICON = `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>`;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatEta(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return "";
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s left`;
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s left`;
}

export async function renderVideoEditor(app: HTMLElement, file: File, onClose: () => void, cancelEntry?: () => void, confirmEntry?: () => void) {
  // F13 (B2): reel spin loader while probing video metadata
  const reelLoader = document.createElement("div");
  reelLoader.className = "reel-loader";
  reelLoader.innerHTML = `<div class="reel-loader-inner"><svg class="reel-svg" width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3"><circle cx="32" cy="32" r="28"/><circle cx="32" cy="32" r="10"/><circle cx="32" cy="10" r="4" fill="currentColor" stroke="none"/><circle cx="32" cy="54" r="4" fill="currentColor" stroke="none"/><circle cx="10" cy="32" r="4" fill="currentColor" stroke="none"/><circle cx="54" cy="32" r="4" fill="currentColor" stroke="none"/></svg><div class="reel-label">Reading video…</div></div>`;
  document.body.appendChild(reelLoader);

  let info: VideoInfo;
  try {
    info = await probeVideo(file);
  } catch (err) {
    cancelEntry?.();
    reelLoader.remove();
    console.error(err);
    showToast("Couldn't read that video — check browser support for this format", "close");
    onClose();
    return;
  }
  reelLoader.remove();

  const settings: VideoSettings = settingsFromPreset("web-720");
  let result: Blob | null = null;
  let resultUrl: string | null = null;
  let job: VideoJob | null = null;
  let stale = false;
  const originalUrl = URL.createObjectURL(file);
  const outName = () => `${file.name.replace(/\.[^.]+$/, "")}-compressed.mp4`;

  app.innerHTML = `
    <div class="editor video-editor">
      <button class="close-btn icon-btn" id="close-btn" title="Close">${icons.close}</button>
      <div class="editor-top-right">
        <button class="theme-toggle" id="editor-theme-toggle" title="Toggle theme"></button>
      </div>

      <div class="viewport" id="viewport">
        <div class="stage" id="stage">
          <video id="video-before" src="${originalUrl}" muted loop playsinline preload="auto"></video>
          <video id="video-after" class="layer-after" muted loop playsinline preload="auto" style="visibility:hidden"></video>
        </div>
        <span class="compare-label compare-label-before">Original</span>
        <span class="compare-label compare-label-after" id="label-after" style="display:none">Compressed</span>
        <div class="divider" id="divider" style="display:none"><div class="divider-handle"><svg viewBox="0 0 36 36" width="36" height="36" fill="none" aria-hidden="true"><path d="M15 18H8m0 0 3.5-3.5M8 18l3.5 3.5" stroke="#5b9ef9" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><line x1="18" y1="12" x2="18" y2="24" stroke="rgba(255,255,255,0.18)" stroke-width="1"/><path d="M21 18h7m0 0-3.5-3.5M28 18l-3.5 3.5" stroke="#12a4c4" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></div></div>
      </div>

      <div class="panel panel-left card-lift">
        <div class="panel-header">Original<div class="header-scan-sweep"></div></div>
        <div class="video-file-name" title="${file.name}">${file.name}</div>
        <div class="video-facts">
          <div><span>Size</span><b>${formatBytes(file.size)}</b></div>
          <div><span>Resolution</span><b>${info.width}×${info.height}</b></div>
          <div><span>Length</span><b>${formatDuration(info.duration)}</b></div>
          <div><span>Frame rate</span><b>${info.fps.toFixed(info.fps % 1 < 0.05 ? 0 : 2)} fps</b></div>
          <div><span>Codec</span><b>${info.codec}</b></div>
          <div><span>Bitrate</span><b>${(info.bitrate / 1e6).toFixed(1)} Mbps</b></div>
        </div>
      </div>

      <div class="panel panel-right card-lift">
        <div class="panel-header">Preset<div class="header-scan-sweep"></div></div>
        <div id="preset-dropdown"></div>

        <div class="panel-header panel-header-compress">Video<div class="header-scan-sweep"></div></div>
        <label class="video-field"><span>Resolution</span>
          <select id="v-resolution">
            <option value="original">Original</option>
            <option value="1080">1080p</option>
            <option value="720">720p</option>
            <option value="480">480p</option>
          </select>
        </label>
        <label class="video-field"><span>Frame rate</span>
          <select id="v-fps">
            <option value="original">Original</option>
            <option value="30">Max 30 fps</option>
            <option value="24">Max 24 fps</option>
          </select>
        </label>

        <label class="quality-label" id="crf-label"><span>Quality (CRF):</span><span id="crf-value">${settings.crf}</span></label>
        <input type="range" id="v-crf" min="18" max="34" value="${settings.crf}" />
        <div class="range-ends"><span>Sharper</span><span>Smaller</span></div>

        <label class="video-field"><span>Target size</span>
          <select id="v-target">
            <option value="0">Off — use quality</option>
            <option value="5">5 MB</option>
            <option value="10">10 MB</option>
            <option value="25">25 MB</option>
            <option value="50">50 MB</option>
          </select>
        </label>

        <label class="video-field"><span>Audio</span>
          <select id="v-audio" ${info.hasAudio ? "" : "disabled"}>
            <option value="keep">AAC 128 kbps</option>
            <option value="96">AAC 96 kbps</option>
            <option value="strip">Remove audio</option>
          </select>
        </label>

        <div class="panel-header panel-header-compress">Trim<div class="header-scan-sweep"></div></div>
        <div class="trim-labels"><span id="trim-start-label">0:00</span><span id="trim-len-label"></span><span id="trim-end-label"></span></div>
        <div class="trim-sliders">
          <input type="range" id="v-trim-start" min="0" max="${info.duration.toFixed(2)}" step="0.05" value="0" />
          <input type="range" id="v-trim-end" min="0" max="${info.duration.toFixed(2)}" step="0.05" value="${info.duration.toFixed(2)}" />
        </div>

        <div class="panel-header panel-header-compress">Frame<div class="header-scan-sweep"></div></div>
        <label class="video-field"><span>Rotate</span>
          <select id="v-rotate">
            <option value="0">None</option>
            <option value="90">90° clockwise</option>
            <option value="180">180°</option>
            <option value="270">90° counter-clockwise</option>
          </select>
        </label>
        <label class="video-field"><span>Crop to</span>
          <select id="v-crop">
            <option value="none">Original framing</option>
            <option value="16:9">16:9 landscape</option>
            <option value="1:1">1:1 square</option>
            <option value="4:5">4:5 portrait</option>
            <option value="9:16">9:16 vertical</option>
          </select>
        </label>

        <div class="panel-header panel-header-compress">Encoder<div class="header-scan-sweep"></div></div>
        <label class="video-field">
          <select id="v-encoder">
            <option value="fast">Fast — hardware H.264</option>
            <option value="best">Best — software H.264 (slower)</option>
          </select>
        </label>
        <p class="video-note" id="video-note"></p>
      </div>

      <div class="video-timeline-row">
        <div class="video-timeline-bar" id="video-timeline-bar">
          <div class="video-timeline-track" id="video-timeline-track">
            <div class="video-timeline-fill" id="video-timeline-fill"></div>
            <div class="video-timeline-thumb" id="video-timeline-thumb"></div>
          </div>
        </div>
      </div>
      <div class="bottom-bar">
        <div class="zoom-controls">
          <button id="play-btn" class="icon-btn" title="Play / pause">${PAUSE_ICON}</button>
          <button id="skip-back-btn" class="icon-btn" title="Rewind 5s">
            <svg viewBox="0 0 20 20" fill="currentColor" width="18" height="18"><path d="M10 4V1L6 5l4 4V6a5 5 0 1 1-5 5H3a7 7 0 1 0 7-7z"/><text x="10" y="15" text-anchor="middle" font-size="5" font-family="monospace" fill="currentColor">5</text></svg>
          </button>
          <span id="time-value">0:00</span>
          <button id="skip-fwd-btn" class="icon-btn" title="Skip 5s">
            <svg viewBox="0 0 20 20" fill="currentColor" width="18" height="18"><path d="M10 4V1l4 4-4 4V6a5 5 0 1 0 5 5h2a7 7 0 1 1-7-7z"/><text x="10" y="15" text-anchor="middle" font-size="5" font-family="monospace" fill="currentColor">5</text></svg>
          </button>
          <button id="zoom-out" class="icon-btn">${icons.minus}</button>
          <span id="zoom-value">100%</span>
          <button id="zoom-in" class="icon-btn">${icons.plus}</button>
          <button id="reset-view" class="icon-btn" title="Reset view">${icons.reset}</button>
        </div>
        <div class="result-badge video-badge" id="result-badge">
          <span class="badge-progress" id="badge-progress"></span>
          <span id="result-pct">Ready</span>
          <span id="result-size">Pick settings, then compress</span>
        </div>
        <button class="compress-btn shine-sweep" id="compress-btn">Compress</button>
        <div class="download-btn-wrap">
          <button class="download-btn shine-sweep icon-btn" id="download-btn" disabled>${icons.download}</button>
        </div>
      </div>
    </div>
  `;

  // Editor DOM is ready — signal the entry overlay to iris-close now.
  confirmEntry?.();

  const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
  const before = $<HTMLVideoElement>("#video-before");
  const after = $<HTMLVideoElement>("#video-after");
  const viewport = $<HTMLDivElement>("#viewport");
  const stage = $<HTMLDivElement>("#stage");
  const divider = $<HTMLDivElement>("#divider");
  const zoomValue = $<HTMLSpanElement>("#zoom-value");
  const badge = $<HTMLDivElement>("#result-badge");
  const badgePct = $<HTMLSpanElement>("#result-pct");
  const badgeSize = $<HTMLSpanElement>("#result-size");
  const badgeProgress = $<HTMLSpanElement>("#badge-progress");
  const compressBtn = $<HTMLButtonElement>("#compress-btn");
  const downloadBtn = $<HTMLButtonElement>("#download-btn");
  const playBtn = $<HTMLButtonElement>("#play-btn");
  const timeValue = $<HTMLSpanElement>("#time-value");
  const note = $<HTMLParagraphElement>("#video-note");
  const resolutionSel = $<HTMLSelectElement>("#v-resolution");
  const fpsSel = $<HTMLSelectElement>("#v-fps");
  const crfSlider = $<HTMLInputElement>("#v-crf");
  const crfValue = $<HTMLSpanElement>("#crf-value");
  const crfLabel = $<HTMLLabelElement>("#crf-label");
  const targetSel = $<HTMLSelectElement>("#v-target");
  const audioSel = $<HTMLSelectElement>("#v-audio");
  const rotateSel = $<HTMLSelectElement>("#v-rotate");
  const cropSel = $<HTMLSelectElement>("#v-crop");
  const encoderSel = $<HTMLSelectElement>("#v-encoder");
  const trimStartEl = $<HTMLInputElement>("#v-trim-start");
  const trimEndEl = $<HTMLInputElement>("#v-trim-end");

  const editorEl = $<HTMLDivElement>(".video-editor");
  const stopTally = mountTally(editorEl);

  // On mobile the document-level delegated click may not fire reliably when the
  // panel is position:fixed inside an overflow:hidden ancestor. Wire a direct
  // handler so the bottom sheet always opens when the header is tapped.
  const panelRight = $<HTMLDivElement>(".video-editor .panel-right");
  const panelSheetHeader = panelRight?.querySelector<HTMLElement>(".panel-header:first-child");
  if (panelSheetHeader) {
    panelSheetHeader.addEventListener("click", () => {
      if (!window.matchMedia("(max-width: 760px)").matches) return;
      if (panelRight.classList.contains("sheet-open")) {
        panelRight.classList.add("sheet-closing");
        panelRight.classList.remove("sheet-open");
        panelRight.addEventListener("transitionend", () => panelRight.classList.remove("sheet-closing"), { once: true });
      } else {
        panelRight.classList.remove("sheet-closing");
        panelRight.classList.add("sheet-open");
      }
    });
  }
  makeDragOut(downloadBtn, () => (resultUrl ? { url: resultUrl, name: outName(), mime: "video/mp4" } : null));

  const themeToggle = $<HTMLButtonElement>("#editor-theme-toggle");
  const paintTheme = () => (themeToggle.innerHTML = getTheme() === "dark" ? icons.sun : icons.moon);
  paintTheme();
  themeToggle.addEventListener("click", () => {
    toggleTheme();
    paintTheme();
  });

  // Set videos to natural dimensions so Viewer.fitToViewport() can center/scale correctly.
  // Use the output dimensions from info so the stage matches what the encoder will produce;
  // on mobile the probeVideoFallback may have returned a rotated/different size, so clamp
  // to the display dimensions we actually got.
  const displayW = info.width || 640;
  const displayH = info.height || 480;
  for (const v of [before, after]) {
    v.style.width = `${displayW}px`;
    v.style.height = `${displayH}px`;
  }

  const viewer = new Viewer(viewport, stage, divider, after, (pct) => {
    zoomValue.textContent = `${pct}%`;
  });
  viewer.fitToViewport();
  const onResize = () => viewer.fitToViewport();
  window.addEventListener("resize", onResize);

  // iOS Safari renders <video> inside CSS-transformed containers as solid black,
  // and drawImage from such a video into a canvas also produces transparent output.
  // Fix: move the before-video OUT of #stage (the transformed element) to be a sibling
  // of it inside #viewport. Copy the stage's CSS transform to the video via a
  // MutationObserver so it tracks pan/zoom — the video's own parent has no transform,
  // which is what iOS requires to render it correctly.
  const needsMirror =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ||
    window.matchMedia("(max-width: 760px)").matches;
  let mirrorCleanup = () => {};
  if (needsMirror) {
    // iOS Safari renders <video> black when ANY CSS transform exists on the
    // element itself or any ancestor. All prior approaches (copy transform,
    // use left/top/width/height computed from transform string) still fail
    // because any non-zero geometric transform on the element triggers it.
    // Fix: move before out of #stage and pin it to the viewport element with
    // position+size only — no transforms whatsoever on before or its ancestors
    // (viewport has no transform). object-fit:contain letterboxes it to fit.
    before.style.position = "absolute";
    before.style.top = "0";
    before.style.left = "0";
    before.style.right = "0";
    before.style.bottom = "0";
    before.style.width = "100%";
    before.style.height = "100%";
    before.style.objectFit = "contain";
    before.style.display = "block";
    before.style.maxWidth = "none";
    before.style.pointerEvents = "none";
    before.style.zIndex = "2"; // above stage (auto); labels z-index:8, divider z-index:10
    before.style.transform = "none";
    (before.style as unknown as Record<string, string>).webkitTransform = "none";
    viewport.appendChild(before);

    // When comparison is active, clip before to show only its left portion.
    const syncClip = () => {
      if (divider.style.display === "none") { before.style.clipPath = ""; return; }
      const m = /inset\(0 0 0 ([\d.]+)%\)/.exec(after.style.clipPath || "");
      if (!m) { before.style.clipPath = ""; return; }
      before.style.clipPath = `inset(0 ${100 - parseFloat(m[1])}% 0 0)`;
    };
    syncClip();
    const clipObs = new MutationObserver(syncClip);
    clipObs.observe(after, { attributes: true, attributeFilter: ["style"] });
    clipObs.observe(divider, { attributes: true, attributeFilter: ["style"] });
    mirrorCleanup = () => clipObs.disconnect();
  }
  $("#zoom-in").addEventListener("click", () => viewer.setScalePercent(parseInt(zoomValue.textContent!, 10) + 25));
  $("#zoom-out").addEventListener("click", () => viewer.setScalePercent(Math.max(5, parseInt(zoomValue.textContent!, 10) - 25)));
  $("#reset-view").addEventListener("click", () => viewer.fitToViewport());

  // --- Playback: both layers play in lockstep so the divider compares the same frame ---
  const syncAfter = () => {
    if (!result) return;
    if (Math.abs(after.currentTime - before.currentTime) > 0.12) after.currentTime = before.currentTime;
  };
  const timelineFill = $<HTMLDivElement>("#video-timeline-fill");
  const timelineThumb = $<HTMLDivElement>("#video-timeline-thumb");
  const timelineTrack = $<HTMLDivElement>("#video-timeline-track");

  function updateTimeline() {
    const end = settings.trimEnd > 0 ? settings.trimEnd : info.duration;
    const dur = end - settings.trimStart;
    if (dur <= 0) return;
    const pct = Math.max(0, Math.min(1, (before.currentTime - settings.trimStart) / dur)) * 100;
    timelineFill.style.width = `${pct}%`;
    timelineThumb.style.left = `${pct}%`;
  }

  timelineTrack.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const seek = (ev: PointerEvent) => {
      const rect = timelineTrack.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const end = settings.trimEnd > 0 ? settings.trimEnd : info.duration;
      before.currentTime = settings.trimStart + pct * (end - settings.trimStart);
    };
    seek(e);
    timelineTrack.setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => seek(ev);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });

  $<HTMLButtonElement>("#skip-back-btn").addEventListener("click", () => {
    before.currentTime = Math.max(settings.trimStart, before.currentTime - 5);
  });
  $<HTMLButtonElement>("#skip-fwd-btn").addEventListener("click", () => {
    const end = settings.trimEnd > 0 ? settings.trimEnd : info.duration;
    before.currentTime = Math.min(end, before.currentTime + 5);
  });

  before.addEventListener("timeupdate", () => {
    // Preview loops inside the trim window so you see exactly what will be kept.
    const end = settings.trimEnd > 0 ? settings.trimEnd : info.duration;
    if (before.currentTime >= end - 0.02 || before.currentTime < settings.trimStart - 0.3) before.currentTime = settings.trimStart;
    timeValue.textContent = formatDuration(before.currentTime);
    updateTimeline();
    syncAfter();
  });
  before.addEventListener("seeked", () => { updateTimeline(); syncAfter(); });
  before.addEventListener("play", () => {
    if (result) void after.play();
    playBtn.innerHTML = PAUSE_ICON;
  });
  before.addEventListener("pause", () => {
    after.pause();
    playBtn.innerHTML = PLAY_ICON;
  });
  playBtn.addEventListener("click", () => (before.paused ? void before.play() : before.pause()));

  // Seek to time 0 once metadata loads — forces the browser to decode and paint the first frame
  // even if autoplay is blocked (prevents the element from showing as solid black).
  before.addEventListener("loadedmetadata", () => { before.currentTime = 0; }, { once: true });

  // Attempt autoplay. On iOS Safari, muted+playsinline videos can autoplay, but the user-gesture
  // context is lost after awaiting probeVideo. Retry inside canplay so the first frame is
  // at least visible even if play() is ultimately rejected.
  const tryPlay = () =>
    before.play().catch(() => {
      playBtn.innerHTML = PLAY_ICON;
    });
  if (before.readyState >= 3) {
    void tryPlay();
  } else {
    before.addEventListener("canplay", () => void tryPlay(), { once: true });
  }

  // --- Settings ---
  const syncControls = () => {
    resolutionSel.value = settings.resolution;
    fpsSel.value = settings.fps;
    crfSlider.value = String(settings.crf);
    crfValue.textContent = String(settings.crf);
    targetSel.value = String(settings.targetMB);
    audioSel.value = info.hasAudio ? settings.audio : "keep";
    rotateSel.value = String(settings.rotate);
    cropSel.value = settings.crop;
    encoderSel.value = settings.encoder;
    const endVal = settings.trimEnd > 0 ? settings.trimEnd : info.duration;
    trimStartEl.value = String(settings.trimStart);
    trimEndEl.value = String(endVal);
    $("#trim-start-label").textContent = formatDuration(settings.trimStart);
    $("#trim-end-label").textContent = formatDuration(endVal);
    $("#trim-len-label").textContent = `${trimmedDuration(info, settings).toFixed(1)}s kept`;
    const targeting = settings.targetMB > 0;
    crfSlider.disabled = targeting;
    crfLabel.classList.toggle("is-disabled", targeting);
    const out = outputSize(info, settings.resolution, settings.rotate, settings.crop);
    note.textContent = targeting
      ? `Bitrate is budgeted to land near ${settings.targetMB} MB. Output ${out.width}×${out.height}.`
      : `Constant quality at CRF ${settings.crf} — output ${out.width}×${out.height}.`;
  };

  const markStale = () => {
    if (!result || stale) return;
    stale = true;
    badgePct.textContent = "Outdated";
    badgeSize.textContent = "settings changed — compress again";
    badge.classList.add("stale");
  };

  createDropdown(
    $<HTMLDivElement>("#preset-dropdown"),
    VIDEO_PRESETS.map((p) => ({ value: p.id, label: p.label, description: p.description })),
    settings.preset,
    (value) => {
      Object.assign(settings, settingsFromPreset(value as VideoPresetId));
      syncControls();
      markStale();
    },
  );

  const goCustom = () => {
    if (settings.preset !== "custom") {
      settings.preset = "custom";
      const label = document.querySelector<HTMLSpanElement>("#preset-dropdown .dropdown-trigger-label");
      if (label) label.textContent = "Custom";
    }
    syncControls();
    markStale();
  };
  resolutionSel.addEventListener("change", () => {
    settings.resolution = resolutionSel.value as ResolutionCap;
    goCustom();
  });
  fpsSel.addEventListener("change", () => {
    settings.fps = fpsSel.value as FpsCap;
    goCustom();
  });
  audioSel.addEventListener("change", () => {
    settings.audio = audioSel.value as AudioMode;
    goCustom();
  });
  targetSel.addEventListener("change", () => {
    settings.targetMB = Number(targetSel.value);
    goCustom();
  });
  crfSlider.addEventListener("input", () => {
    settings.crf = Number(crfSlider.value);
    goCustom();
  });
  rotateSel.addEventListener("change", () => {
    settings.rotate = Number(rotateSel.value) as Rotation;
    goCustom();
  });
  cropSel.addEventListener("change", () => {
    settings.crop = cropSel.value as CropAspect;
    goCustom();
  });
  encoderSel.addEventListener("change", () => {
    settings.encoder = encoderSel.value as EncoderMode;
    goCustom();
  });
  trimStartEl.addEventListener("input", () => {
    const v = Math.min(Number(trimStartEl.value), (settings.trimEnd > 0 ? settings.trimEnd : info.duration) - 0.5);
    settings.trimStart = Math.max(0, v);
    before.currentTime = settings.trimStart;
    goCustom();
  });
  trimEndEl.addEventListener("input", () => {
    const v = Math.max(Number(trimEndEl.value), settings.trimStart + 0.5);
    settings.trimEnd = v >= info.duration - 0.05 ? 0 : v;
    before.currentTime = Math.max(settings.trimStart, v - 1.5);
    goCustom();
  });
  syncControls();

  // --- Compression ---
  const setBusy = (busy: boolean) => {
    badge.classList.toggle("is-compressing", busy);
    compressBtn.textContent = busy ? "Cancel" : result ? "Re-compress" : "Compress";
    compressBtn.classList.toggle("is-cancel", busy);
    for (const el of [resolutionSel, fpsSel, crfSlider, targetSel, audioSel, rotateSel, cropSel, encoderSel, trimStartEl, trimEndEl]) el.disabled = busy || (el === audioSel && !info.hasAudio);
    if (!busy) syncControls();
  };

  const showResult = (blob: Blob) => {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    result = blob;
    resultUrl = URL.createObjectURL(blob);
    after.src = resultUrl;
    after.style.visibility = "visible";
    divider.style.display = "";
    $("#label-after").style.display = "";
    after.currentTime = before.currentTime;
    if (!before.paused) void after.play();
    stale = false;
    badge.classList.remove("stale");

    const pct = Math.round((1 - blob.size / file.size) * 1000) / 10;
    badgePct.innerHTML = (pct >= 0 ? `↓${pct.toFixed(1)}%` : `↑${Math.abs(pct).toFixed(1)}%`) + '<span class="live-dot"></span>';
    badge.classList.toggle("growth", pct < 0);
    badgeSize.textContent = `${formatBytes(file.size)} → ${formatBytes(blob.size)}`;
    downloadBtn.disabled = false;
    setGauge(downloadBtn, Math.max(0, pct));
    badge.classList.remove("shine-once");
    void badge.offsetWidth;
    badge.classList.add("shine-sweep", "shine-once");
  };

  compressBtn.addEventListener("click", async () => {
    if (job) {
      await job.cancel();
      return;
    }
    const startedAt = performance.now();
    badge.classList.remove("stale", "growth");
    badgePct.textContent = "0%";
    badgeSize.textContent = "encoding…";
    badgeProgress.style.transform = "scaleX(0)";
    downloadBtn.disabled = true;
    setBusy(true);

    // F14 (B2): VU meter — 8 bars that animate during encode
    const vuMeter = document.createElement("div");
    vuMeter.className = "vu-meter";
    const vuBars: HTMLElement[] = [];
    for (let bi = 0; bi < 8; bi++) {
      const bar = document.createElement("div");
      bar.className = "vu-bar";
      bar.style.height = "4px";
      vuMeter.appendChild(bar);
      vuBars.push(bar);
    }
    badge.style.position = "relative";
    badge.appendChild(vuMeter);
    let vuTimer = window.setInterval(() => {
      vuBars.forEach((bar, i) => {
        const h = 4 + Math.random() * 28;
        const pct = h / 32;
        bar.style.height = `${h}px`;
        bar.style.background = pct > 0.75 ? "#12a4c4" : pct > 0.45 ? "#ffd700" : "#5cf29a";
        bar.style.opacity = String(0.5 + Math.random() * 0.5);
        void i; // used in loop
      });
    }, 100);

    job = compressVideo(file, info, { ...settings }, (p) => {
      badgePct.textContent = `${Math.round(p * 100)}%`;
      badgeProgress.style.transform = `scaleX(${p})`;
      const elapsed = (performance.now() - startedAt) / 1000;
      badgeSize.textContent = p > 0.03 ? formatEta((elapsed / p) * (1 - p)) : "encoding…";
    });
    try {
      const { blob, usedFallback } = await job.promise;
      showResult(blob);
      if (usedFallback) showToast("Used bitrate mode (no CRF support on this device)", "bolt");
    } catch (err) {
      if (err instanceof ConversionCanceledError) {
        badgePct.textContent = result ? "Ready" : "Canceled";
        badgeSize.textContent = "Pick settings, then compress";
      } else {
        console.error("Video compression failed", err);
        badgePct.textContent = "Error";
        badgeSize.textContent = err instanceof Error ? err.message : "compression failed";
        badge.classList.add("growth");
      }
    } finally {
      job = null;
      clearInterval(vuTimer);
      vuMeter.remove();
      badgeProgress.style.transform = "scaleX(0)";
      setBusy(false);
    }
  });

  downloadBtn.addEventListener("click", async () => {
    if (!result) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) await showVideoDlAnim();

    if (typeof navigator.canShare === "function") {
      const shareFile = new File([result], outName(), { type: "video/mp4" });
      if (navigator.canShare({ files: [shareFile] })) {
        try {
          await navigator.share({ files: [shareFile] });
          recordSaving(file.size - result.size);
          showToast("Shared", "check");
          return;
        } catch (e) {
          if ((e as Error).name === "AbortError") return;
        }
      }
    }

    const a = document.createElement("a");
    a.href = resultUrl!;
    a.download = outName();
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    recordSaving(file.size - result.size);
    showToast("Downloaded", "check");
  });

  // Tooltip system for video editor bottom bar
  {
    const vTip = document.createElement("div");
    vTip.className = "rich-tooltip";
    document.body.appendChild(vTip);
    const vMap: Record<string, { label: string; key?: string }> = {
      "play-btn": { label: "Play / pause", key: "Space" },
      "skip-back-btn": { label: "Rewind 5 seconds" },
      "skip-fwd-btn": { label: "Skip forward 5 seconds" },
      "zoom-in": { label: "Zoom in", key: "+" },
      "zoom-out": { label: "Zoom out", key: "−" },
      "reset-view": { label: "Reset zoom & pan", key: "R" },
      "compress-btn": { label: "Start video compression" },
      "download-btn": { label: "Download compressed video", key: "⌘S" },
      "close-btn": { label: "Close video editor" },
    };
    let vTimer = 0;
    document.querySelector(".video-editor")?.addEventListener("mouseover", (e) => {
      const btn = (e.target as Element).closest("button[id]");
      if (!btn) return;
      const id = (btn as HTMLElement).id;
      const info = vMap[id];
      if (!info) return;
      clearTimeout(vTimer);
      vTimer = window.setTimeout(() => {
        const rect = btn.getBoundingClientRect();
        vTip.innerHTML = `${info.label}${info.key ? ` <kbd>${info.key}</kbd>` : ""}`;
        vTip.style.left = `${rect.left + rect.width / 2 - 110}px`;
        vTip.style.top = `${rect.top - 46}px`;
        vTip.classList.add("visible");
      }, 400);
    });
    document.querySelector(".video-editor")?.addEventListener("mouseout", () => {
      clearTimeout(vTimer);
      vTip.classList.remove("visible");
    });
  }

  $("#close-btn").addEventListener("click", async () => {
    await job?.cancel();
    mirrorCleanup();
    stopTally();
    window.removeEventListener("resize", onResize);
    before.pause();
    URL.revokeObjectURL(originalUrl);
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    document.querySelector(".rich-tooltip")?.remove();
    onClose();
  });
}

function showVideoDlAnim(): Promise<void> {
  return new Promise((resolve) => {
    // Flash
    const flash = document.createElement("div");
    flash.style.cssText = "position:fixed;inset:0;z-index:9997;background:white;pointer-events:none;animation:dl-flash-anim 0.18s ease-out forwards;";
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 200);

    const overlay = document.createElement("div");
    overlay.style.cssText = `
      position:fixed;inset:0;z-index:9998;
      display:flex;flex-direction:column;align-items:center;justify-content:center;
      background:rgba(10,10,12,0.88);backdrop-filter:blur(4px);
      pointer-events:none;
    `;

    // Clapperboard SVG
    const W = 220, H = 200;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", String(W));
    svg.setAttribute("height", String(H));
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.style.overflow = "visible";
    svg.innerHTML = `
      <style>
        @keyframes clapHinge {
          0%   { transform-origin:left top; transform:rotate(0deg); }
          30%  { transform-origin:left top; transform:rotate(-32deg); }
          60%  { transform-origin:left top; transform:rotate(-32deg); }
          80%  { transform-origin:left top; transform:rotate(-4deg); }
          100% { transform-origin:left top; transform:rotate(0deg); }
        }
        @keyframes reelSpin { to { transform:rotate(360deg); } }
        @keyframes textReveal { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:translateY(0)} }
        .clap-top { animation: clapHinge 0.55s cubic-bezier(0.34,1.56,0.64,1) 0.12s both; transform-origin:10px 20px; }
        .reel-l { transform-origin:52px 155px; animation: reelSpin 0.6s linear infinite; }
        .reel-r { transform-origin:168px 155px; animation: reelSpin 0.6s linear infinite reverse; }
        .dl-text { animation: textReveal 0.3s ease 0.45s both; }
      </style>
      <!-- Body -->
      <rect x="10" y="55" width="200" height="110" rx="8" fill="#19191d" stroke="#12a4c4" stroke-width="2"/>
      <!-- Stripes on body -->
      <clipPath id="bodyClip"><rect x="10" y="55" width="200" height="40" rx="4"/></clipPath>
      <g clip-path="url(#bodyClip)">
        ${Array.from({length:12}, (_,i) =>
          `<rect x="${-10 + i*20}" y="55" width="12" height="40" fill="${i%2===0?'#12a4c4':'#19191d'}" opacity="0.85"/>`
        ).join("")}
      </g>
      <!-- Top clap board -->
      <g class="clap-top">
        <rect x="10" y="20" width="200" height="36" rx="6" fill="#19191d" stroke="#12a4c4" stroke-width="2"/>
        <clipPath id="topClip"><rect x="10" y="20" width="200" height="36" rx="4"/></clipPath>
        <g clip-path="url(#topClip)">
          ${Array.from({length:12}, (_,i) =>
            `<rect x="${-10 + i*20}" y="20" width="12" height="36" fill="${i%2===0?'#12a4c4':'#19191d'}" opacity="0.85"/>`
          ).join("")}
        </g>
      </g>
      <!-- Film reels -->
      <g class="reel-l">
        <circle cx="52" cy="155" r="28" fill="#1f1f24" stroke="#333" stroke-width="1.5"/>
        <circle cx="52" cy="155" r="11" fill="#19191d" stroke="#444" stroke-width="1"/>
        ${[0,60,120,180,240,300].map(a => {
          const rx=Math.cos(a*Math.PI/180)*19, ry=Math.sin(a*Math.PI/180)*19;
          return `<line x1="${52+rx*0.5}" y1="${155+ry*0.5}" x2="${52+rx}" y2="${155+ry}" stroke="#12a4c4" stroke-width="2"/>`;
        }).join("")}
      </g>
      <g class="reel-r">
        <circle cx="168" cy="155" r="28" fill="#1f1f24" stroke="#333" stroke-width="1.5"/>
        <circle cx="168" cy="155" r="11" fill="#19191d" stroke="#444" stroke-width="1"/>
        ${[0,60,120,180,240,300].map(a => {
          const rx=Math.cos(a*Math.PI/180)*19, ry=Math.sin(a*Math.PI/180)*19;
          return `<line x1="${168+rx*0.5}" y1="${155+ry*0.5}" x2="${168+rx}" y2="${155+ry}" stroke="#4cc6e0" stroke-width="2"/>`;
        }).join("")}
      </g>
      <!-- Film tape arc -->
      <path d="M80,155 Q110,175 140,155" fill="none" stroke="#12a4c4" stroke-width="1.5" opacity="0.5"/>
      <!-- Label -->
      <g class="dl-text">
        <rect x="70" y="90" width="80" height="22" rx="4" fill="#1f1f24"/>
        <text x="110" y="105" text-anchor="middle" fill="#12a4c4" font-size="8" font-family="'Geist Mono Variable',ui-monospace,monospace" letter-spacing="1.5">COMPRESSED</text>
      </g>
    `;
    overlay.appendChild(svg);

    // The app's name below
    const label = document.createElement("div");
    label.textContent = `${__APP_NAME__} · saved`;
    label.style.cssText = "color:#12a4c4;font-family:'Geist Mono Variable',ui-monospace,monospace;font-size:13px;letter-spacing:2px;margin-top:16px;opacity:0;animation:textReveal 0.3s ease 0.6s both;";
    overlay.appendChild(label);

    document.body.appendChild(overlay);

    setTimeout(() => {
      overlay.style.transition = "opacity 0.3s ease";
      overlay.style.opacity = "0";
      setTimeout(() => { overlay.remove(); resolve(); }, 320);
    }, 1000);
  });
}
