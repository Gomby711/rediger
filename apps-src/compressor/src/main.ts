import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/instrument-serif/latin-400.css";
import "./style.css";
import { ADVANCED_FIELDS, CODECS, compress, defaultAdvancedOptions, getCodec, type AdvancedOptions, type CodecId } from "./codecs";
import { applyQuantize, applyResize, type QuantizeOptions, type ResizeOptions } from "./processors";
import { Viewer } from "./viewer";
import { playBootIntro, shouldPlayBoot } from "./boot";
import { icons } from "./icons";
import { applyTheme, getTheme, initTheme, toggleTheme } from "./theme";
import { showToast } from "./toast";
import { hideMouseTooltip, moveMouseTooltip, showMouseTooltip } from "./tooltip";
import { createDropdown } from "./dropdown";
import { initCommandPalette, registerPaletteActions } from "./commandPalette";
import { isVideoFile } from "./video";
import { buildHeatmap, decodeToImageData, searchQuality } from "./analysis";
import { launchConfetti, mountCrush, mountTally, pixelResolve, pixelScatterIn, renderHistoryChart, setGauge, type Crush } from "./effects";
import { copyImageToClipboard, makeDragOut } from "./share";
import { History, formatBytes as fmtBytes, recordSaving } from "./stats";

let pasteBound = false;
let viewer: Viewer = null!;
initTheme();
initCommandPalette();

// On phones the right-hand controls become a bottom sheet; tapping its header opens/closes it.
// Feature 30: spring open, linear close with sheet-closing class.
document.addEventListener("click", (e) => {
  const header = (e.target as Element).closest(".editor .panel-right > .panel-header:first-child");
  if (header && window.matchMedia("(max-width: 760px)").matches) {
    const panel = header.parentElement!;
    if (panel.classList.contains("sheet-open")) {
      panel.classList.add("sheet-closing");
      panel.classList.remove("sheet-open");
      panel.addEventListener("transitionend", () => panel.classList.remove("sheet-closing"), { once: true });
    } else {
      panel.classList.remove("sheet-closing");
      panel.classList.add("sheet-open");
    }
  }
});

const app = document.querySelector<HTMLDivElement>("#app")!;
const fileInput = document.querySelector<HTMLInputElement>("#file-input")!;

// Rédiger's sign-in already protects the site, so the app opens straight to its landing screen.
function boot() {
  renderLanding();
}

if (shouldPlayBoot()) {
  playBootIntro(app, boot);
} else {
  boot();
}

interface AppState {
  file: File | null;
  originalImageData: ImageData | null;
  originalBitmap: ImageBitmap | null;
  originalSize: number;
  codec: CodecId;
  quality: number;
  advanced: AdvancedOptions;
  resize: ResizeOptions;
  quantize: QuantizeOptions;
  compressedBuffer: ArrayBuffer | null;
  compressedMimeType: string;
  bestPct: number | null;
  leftCodec: CodecId | "original";
  dialMode: boolean;
  histogramVisible: boolean;
}

interface Snapshot {
  codec: CodecId;
  quality: number;
  advanced: AdvancedOptions;
  resize: ResizeOptions;
  quantize: QuantizeOptions;
}

const history = new History<Snapshot>();
let crush: Crush | null = null;
let stopTally: (() => void) | null = null;
let crushTimer = 0;
let resultUrl: string | null = null;
let lastWorking: ImageData | null = null;
let heatOn = false;
let undoBound = false;

const snapshot = (): Snapshot => structuredClone({ codec: state.codec, quality: state.quality, advanced: state.advanced, resize: state.resize, quantize: state.quantize });

function loadPersistedSettings(): { codec: CodecId; quality: number } {
  try {
    const raw = localStorage.getItem("pluh_settings");
    if (!raw) return { codec: "mozjpeg", quality: 75 };
    const p = JSON.parse(raw);
    return {
      codec: (p.codec ?? "mozjpeg") as CodecId,
      quality: typeof p.quality === "number" ? p.quality : 75,
    };
  } catch {
    return { codec: "mozjpeg", quality: 75 };
  }
}

function persistSettings() {
  try {
    localStorage.setItem("pluh_settings", JSON.stringify({ codec: state.codec, quality: state.quality }));
  } catch { /* ignore */ }
}

const _persisted = loadPersistedSettings();

const state: AppState = {
  file: null,
  originalImageData: null,
  originalBitmap: null,
  originalSize: 0,
  codec: _persisted.codec,
  quality: _persisted.quality,
  advanced: defaultAdvancedOptions(_persisted.codec),
  resize: { enabled: false, width: 1, height: 1, maintainAspect: true, method: "lanczos3" },
  quantize: { enabled: false, colors: 256, dither: true },
  compressedBuffer: null,
  compressedMimeType: "image/jpeg",
  bestPct: null,
  leftCodec: "original",
  dialMode: false,
  histogramVisible: false,
};

let prevPct = 0;

function paintThemeIcon(btn: HTMLButtonElement) {
  btn.innerHTML = getTheme() === "dark" ? icons.sun : icons.moon;
}

function renderLanding() {
  app.innerHTML = `
    <div class="landing">
      <button class="theme-toggle landing-theme-toggle" id="landing-theme-toggle" title="Toggle theme"></button>
      <header class="landing-header">
        <img class="logo-badge" src="/icons/compressor.svg" alt="">
        <h1>${__APP_NAME__}</h1>
      </header>
      <div class="dropzone" id="dropzone">
        <div class="dropzone-icon" id="dropzone-icon">
          <div class="dropzone-icon-photo">${icons.upload}</div>
          <div class="dropzone-icon-film"><svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.8" width="28" height="28" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="9" width="22" height="16" rx="2"/><rect x="3" y="3" width="22" height="7" rx="1.5" fill="currentColor" stroke="none" opacity="0.15"/><path d="M3 3h22" stroke-width="1.5"/><line x1="9" y1="3" x2="7" y2="10"/><line x1="15" y1="3" x2="13" y2="10"/><line x1="21" y1="3" x2="19" y2="10"/><path d="M3 6h22" stroke-width="1.2" opacity="0.5"/><polygon points="11,14 19,17 11,20" fill="currentColor" stroke="none"/></svg></div>
        </div>
        <div class="dropzone-content">
          <p>Drop an image or video, or
            <span class="browse-link" id="browse-link">
              <span class="roll-out">browse</span>
              <span class="roll-in">browse</span>
            </span>
          </p>
        </div>
      </div>
      <p class="landing-hint">Private, in-browser compression — real MozJPEG, OxiPNG &amp; WebP encoders for images, hardware H.264 for video. Nothing ever uploaded.</p>
    </div>
  `;

  const themeToggle = document.querySelector<HTMLButtonElement>("#landing-theme-toggle")!;
  paintThemeIcon(themeToggle);
  themeToggle.addEventListener("click", () => {
    toggleTheme();
    paintThemeIcon(themeToggle);
  });

  const dropzone = document.querySelector<HTMLDivElement>("#dropzone")!;
  const browseLink = document.querySelector<HTMLSpanElement>("#browse-link")!;

  browseLink.addEventListener("click", (e) => {
    e.stopPropagation();
    fileInput.click();
  });
  dropzone.addEventListener("click", () => fileInput.click());

  fileInput.multiple = true;
  fileInput.onchange = () => {
    handleFiles(Array.from(fileInput.files ?? []));
    fileInput.value = "";
  };

  // Feature 5: custom drag image element (offscreen)
  const dragImageEl = document.createElement("div");
  dragImageEl.style.cssText = "position:fixed;left:-9999px;top:-9999px;width:48px;height:48px;border-radius:12px;background:linear-gradient(135deg,#12a4c4,#4cc6e0);display:grid;place-items:center;color:white;font-size:24px;";
  document.body.appendChild(dragImageEl);

  const dropzoneIconEl = document.querySelector<HTMLElement>("#dropzone-icon");
  let iconMorphTimer = 0;
  let iconMorphState = false;

  ["dragenter", "dragover"].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      const dt = (e as DragEvent).dataTransfer;
      const fileType = dt?.items[0]?.type ?? "";
      dropzone.classList.add("drag-active");
      if (fileType.startsWith("image/")) {
        dropzone.classList.add("drag-image");
        dropzone.classList.remove("drag-video");
        dragImageEl.textContent = "🖼";
      } else if (fileType.startsWith("video/") || fileType === "") {
        dropzone.classList.add("drag-video");
        dropzone.classList.remove("drag-image");
        dragImageEl.textContent = "🎞";
      }
      if (evt === "dragover" && dt) {
        try { dt.setDragImage(dragImageEl, 0, 0); } catch {}
      }
    }),
  );
  ["dragleave", "drop"].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove("drag-active", "drag-image", "drag-video");
      dropzone.style.removeProperty("--drag-proximity");
    }),
  );

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.addEventListener("dragover", (e) => {
    if (!document.querySelector(".dropzone")) return;
    const dz = document.querySelector<HTMLElement>("#dropzone");
    if (!dz) return;
    const rect = dz.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = (e as DragEvent).clientX - cx;
    const dy = (e as DragEvent).clientY - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (!reduced) {
      const proximity = Math.max(0, 1 - dist / 280);
      dz.style.setProperty("--drag-proximity", String(proximity));
    }
    if (dist < 120 && !reduced) {
      dz.classList.add("dropzone-magnetic");
    } else {
      dz.classList.remove("dropzone-magnetic");
    }
    if (!reduced) {
      cometDots(e as DragEvent);
    }
  });
  document.addEventListener("dragleave", () => {
    const dz = document.querySelector<HTMLElement>("#dropzone");
    if (dz) {
      dz.classList.remove("dropzone-magnetic");
      dz.style.removeProperty("--drag-proximity");
    }
  });

  let lastCometTime = 0;
  let cometCount = 0;
  function cometDots(e: DragEvent) {
    if (reduced) return;
    const now = performance.now();
    if (now - lastCometTime < 40 || cometCount >= 15) return;
    lastCometTime = now;
    cometCount++;
    const dot = document.createElement("div");
    dot.className = "comet-dot";
    dot.style.left = `${e.clientX - 3}px`;
    dot.style.top = `${e.clientY - 3}px`;
    document.body.appendChild(dot);
    setTimeout(() => { dot.remove(); cometCount = Math.max(0, cometCount - 1); }, 400);
  }

  iconMorphTimer = window.setInterval(() => {
    iconMorphState = !iconMorphState;
    dropzoneIconEl?.classList.toggle("show-film", iconMorphState);
  }, 2500);

  dropzone.addEventListener("drop", (e) => {
    const files = Array.from((e as DragEvent).dataTransfer?.files ?? []);
    const de = e as DragEvent;

    clearInterval(iconMorphTimer);

    // Feature 4: ripple from drop point
    const rect = dropzone.getBoundingClientRect();
    const ripple = document.createElement("div");
    ripple.className = "drop-ripple";
    const size = Math.max(rect.width, rect.height);
    ripple.style.cssText = `left:${de.clientX - rect.left}px;top:${de.clientY - rect.top}px;width:${size}px;height:${size}px;`;
    dropzone.appendChild(ripple);
    setTimeout(() => ripple.remove(), 600);

    // F18 (B2): shockwave ring
    if (!reduced) {
      const sw = document.createElement("div");
      sw.className = "shockwave";
      dropzone.appendChild(sw);
      setTimeout(() => sw.remove(), 500);
    }

    // F20 (B2): rubber-band bounce
    if (!reduced) {
      dropzone.classList.remove("rubber-band");
      void dropzone.offsetWidth;
      dropzone.classList.add("rubber-band");
      dropzone.addEventListener("animationend", () => dropzone.classList.remove("rubber-band"), { once: true });
    }

    // Feature 3: portal swallow + Feature 2: ghost preview are handled in handleFiles
    handleFiles(files);
  });

  if (!pasteBound) {
    pasteBound = true;
    window.addEventListener("paste", (e) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"));
      const file = item?.getAsFile();
      if (file) loadFile(file);
    });
  }

  // B3-F1: Heartbeat idle pulse (fire after 5 s of no drag activity)
  let heartbeatTimer = window.setTimeout(() => {
    if (!document.querySelector(".dropzone")) return;
    const dz = document.querySelector<HTMLElement>("#dropzone");
    if (!dz) return;
    dz.classList.remove("heartbeat");
    void dz.offsetWidth;
    dz.classList.add("heartbeat");
    dz.addEventListener("animationend", () => dz.classList.remove("heartbeat"), { once: true });
  }, 5000);
  dropzone.addEventListener("dragenter", () => { clearTimeout(heartbeatTimer); }, { once: true });

  // B3-F2: File size badge near cursor during drag
  const sizeBadge = document.createElement("div");
  sizeBadge.className = "drag-size-badge";
  document.body.appendChild(sizeBadge);
  document.addEventListener("dragover", (e) => {
    if (!document.querySelector(".dropzone")) { sizeBadge.remove(); return; }
    const dt = (e as DragEvent).dataTransfer;
    const files = dt?.items ? Array.from(dt.items).filter(i => i.kind === "file") : [];
    if (files.length > 0) {
      sizeBadge.style.left = `${(e as DragEvent).clientX}px`;
      sizeBadge.style.top = `${(e as DragEvent).clientY}px`;
      sizeBadge.textContent = files.length > 1 ? `${files.length} files` : "1 file";
      sizeBadge.classList.add("visible");
    }
  });
  document.addEventListener("dragleave", (e) => {
    if ((e as DragEvent).relatedTarget === null) sizeBadge.classList.remove("visible");
  });
  document.addEventListener("drop", () => sizeBadge.classList.remove("visible"));


  // B3-F5: "Ready" glow pulse on first visit
  if (!sessionStorage.getItem("pluh_visited")) {
    sessionStorage.setItem("pluh_visited", "1");
    requestAnimationFrame(() => {
      const dz = document.querySelector<HTMLElement>("#dropzone");
      if (dz) dz.classList.add("dropzone-ready-glow");
    });
  }

}


/** One file opens the editor; several open batch mode. Non-media files are ignored. */
async function handleFiles(all: File[]) {
  const files = all.filter((f) => f.type.startsWith("image/") || isVideoFile(f));
  if (files.length === 0) {
    if (all.length) showToast("Drop an image or video", "close");
    return;
  }
  if (files.length === 1) return loadFile(files[0]);
  const { renderBatch } = await import("./batch");
  renderBatch(app, files, renderLanding);
}
// The Rédiger window bar can switch the theme too; it sends the choice here so both change together.
addEventListener("message", (e) => {
  if (e.origin !== location.origin || e.data?.type !== "rediger-theme") return;
  const next = e.data.theme;
  if (next !== "light" && next !== "dark") return;
  applyTheme(next);
  document.querySelectorAll<HTMLButtonElement>(".theme-toggle").forEach((el) => paintThemeIcon(el));
});
// Tells the Rédiger loading screen that the app is up.
window.dispatchEvent(new Event("TrunkApplicationStarted"));

async function loadFile(file: File) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dropzone = document.querySelector<HTMLDivElement>("#dropzone");

  // Feature 2: ghost blur preview
  if (dropzone && file.type.startsWith("image/")) {
    const ghostUrl = URL.createObjectURL(file);
    const ghost = document.createElement("div");
    ghost.className = "dropzone-ghost";
    ghost.style.backgroundImage = `url(${ghostUrl})`;
    dropzone.appendChild(ghost);
    requestAnimationFrame(() => ghost.classList.add("visible"));
    await new Promise((r) => setTimeout(r, 250));
    ghost.remove();
    URL.revokeObjectURL(ghostUrl);
  }

  // Feature 3: portal swallow
  if (dropzone && !reduced) {
    dropzone.classList.add("swallowing");
    await new Promise((r) => setTimeout(r, 380));
    dropzone.classList.remove("swallowing");
  }

  if (isVideoFile(file)) {
    const entry = !reduced ? showVideoEntry(file) : undefined;
    const { renderVideoEditor } = await import("./videoEditor");
    const closeCb = reduced ? renderLanding : () => showVideoExit(renderLanding);
    await renderVideoEditor(app, file, closeCb, entry?.cancel, entry?.confirm);
    return;
  }

  try {
    let bitmap = await createImageBitmap(file);

    // On mobile, scale large images down before any canvas allocation to prevent
    // GPU memory exhaustion that would crash the tab.
    const isMobileScreen = window.matchMedia("(max-width: 760px)").matches;
    if (isMobileScreen) {
      const MAX_MOBILE_DIM = 2048;
      const larger = Math.max(bitmap.width, bitmap.height);
      if (larger > MAX_MOBILE_DIM) {
        const ratio = MAX_MOBILE_DIM / larger;
        const sw = Math.round(bitmap.width * ratio);
        const sh = Math.round(bitmap.height * ratio);
        const tmp = document.createElement("canvas");
        tmp.width = sw; tmp.height = sh;
        tmp.getContext("2d")!.drawImage(bitmap, 0, 0, sw, sh);
        const scaled = await createImageBitmap(tmp);
        bitmap.close();
        bitmap = scaled;
        tmp.width = 0;
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.drawImage(bitmap, 0, 0);

    state.file = file;
    state.originalBitmap = bitmap;
    state.originalImageData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    state.originalSize = file.size;
    state.compressedBuffer = null;
    state.bestPct = null;
    state.leftCodec = "original";
    state.resize = { ...state.resize, width: bitmap.width, height: bitmap.height };
    history.clear();
    heatOn = false;

    // pixel scatter in — render editor first so image stays at its position when scatter ends
    if (!reduced) {
      // Scale down the scatter source on mobile to stay within mobile GPU canvas memory limits.
      const isMobile = window.matchMedia("(max-width: 760px)").matches;
      const scatterCanvas = document.createElement("canvas");
      if (isMobile) {
        const maxDim = 800;
        const ratio = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
        scatterCanvas.width = Math.round(bitmap.width * ratio);
        scatterCanvas.height = Math.round(bitmap.height * ratio);
      } else {
        scatterCanvas.width = bitmap.width;
        scatterCanvas.height = bitmap.height;
      }
      scatterCanvas.getContext("2d")!.drawImage(bitmap, 0, 0, scatterCanvas.width, scatterCanvas.height);
      renderEditor();
      const stageEl = document.querySelector<HTMLElement>("#stage");
      if (stageEl) stageEl.style.opacity = "0";
      // Safety: always reveal stage after 900ms even if scatter callback never fires
      // (can happen on mobile if GPU context is lost or rAF is throttled).
      const stageShowTimeout = window.setTimeout(() => {
        if (stageEl) stageEl.style.opacity = "";
      }, 900);
      // Double rAF: first frame processes renderEditor()/fitToViewport() layout,
      // second frame gives the browser a chance to paint and measure correctly.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          // Re-trigger fitToViewport now that layout dimensions are available.
          viewer.fitToViewport();
          // Read the canvas's actual rendered position — pixel-perfect match with Viewer transform.
          const canvasAfterEl = document.querySelector<HTMLCanvasElement>("#canvas-after");
          let targetRect: { left: number; top: number; width: number; height: number } | undefined;
          if (canvasAfterEl) {
            const rect = canvasAfterEl.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              targetRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
            }
          }
          pixelScatterIn(scatterCanvas, () => {
            clearTimeout(stageShowTimeout);
            if (stageEl) stageEl.style.opacity = "";
            runCompression({ firstLoad: true, dissolve: true });
          }, targetRect);
        });
      });
    } else {
      renderEditor();
      // On mobile, viewport dimensions may not be ready immediately after innerHTML sets.
      // Fire another fitToViewport after two frames so the image is correctly fitted.
      requestAnimationFrame(() => requestAnimationFrame(() => viewer.fitToViewport()));
      runCompression({ firstLoad: true, dissolve: true });
    }
  } catch (err) {
    console.error("Failed to load image:", err);
    showToast("Couldn't load that image — try a different file", "close");
    if (!document.querySelector(".editor")) renderLanding();
  }
}

/* ---- Image exit: camera iris close ---- */

function showImageExit(onDone: () => void): void {
  const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
  const overlay = document.createElement("canvas");
  overlay.width = W; overlay.height = H;
  overlay.style.cssText = "position:fixed;inset:0;z-index:9999;pointer-events:all;width:100%;height:100%;";
  document.body.appendChild(overlay);
  const ctx = overlay.getContext("2d")!;

  const NUM_BLADES = 8;
  const DURATION = 580;
  let start = 0;

  function drawIris(progress: number) {
    const radius = Math.max(W, H) * 0.75 * (1 - progress);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.fillStyle = "#0a0a0c";
    ctx.beginPath();
    // Full black background
    ctx.rect(0, 0, W, H);
    // Cut iris hole using evenodd fill
    const cx = W / 2, cy = H / 2;
    if (radius > 1) {
      ctx.moveTo(cx + radius, cy);
      for (let i = 1; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        ctx.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
      }
      ctx.closePath();
    }
    ctx.globalCompositeOperation = "source-over";
    // Use blade polygon approximation for camera iris feel
    if (radius > 1) {
      // Pink glow at iris edge
      const grd = ctx.createRadialGradient(cx, cy, radius * 0.85, cx, cy, radius * 1.08);
      grd.addColorStop(0, "rgba(18,164,196,0)");
      grd.addColorStop(0.6, "rgba(18,164,196,0.18)");
      grd.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.08, 0, Math.PI * 2);
      ctx.arc(cx, cy, radius * 0.8, 0, Math.PI * 2, true);
      ctx.fill();
    }
    // Draw iris blades
    ctx.fillStyle = "#0a0a0c";
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    if (radius > 1) {
      const bladeR = radius * 1.05;
      const rotation = progress * Math.PI * 0.5;
      for (let b = 0; b < NUM_BLADES; b++) {
        const angle = (b / NUM_BLADES) * Math.PI * 2 + rotation;
        const nextAngle = ((b + 1) / NUM_BLADES) * Math.PI * 2 + rotation;
        const midAngle = (angle + nextAngle) / 2;
        const tipR = bladeR * (1 + 0.15 * (1 - progress));
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(angle) * bladeR, cy + Math.sin(angle) * bladeR);
        ctx.lineTo(cx + Math.cos(midAngle) * tipR, cy + Math.sin(midAngle) * tipR);
        ctx.lineTo(cx + Math.cos(nextAngle) * bladeR, cy + Math.sin(nextAngle) * bladeR);
        ctx.closePath();
      }
    }
    ctx.fill("evenodd");
    ctx.restore();
  }

  function frame(now: number) {
    if (!start) start = now;
    const t = Math.min((now - start) / DURATION, 1);
    const ease = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
    drawIris(ease);
    if (t < 1) {
      requestAnimationFrame(frame);
    } else {
      overlay.remove();
      onDone();
    }
  }

  requestAnimationFrame(frame);
}

/* ---- Video entry/exit transitions ---- */

function showVideoEntry(_file: File): { cancel: () => void; confirm: () => void } {
  const overlay = document.createElement("div");
  overlay.style.cssText = "position:fixed;inset:0;z-index:9999;background:#0a0a0c;overflow:hidden;pointer-events:all;";
  document.body.appendChild(overlay);

  const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;";
  overlay.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;

  // -- Grain noise pattern
  const grainC = document.createElement("canvas");
  grainC.width = 128; grainC.height = 128;
  const grainCtx = grainC.getContext("2d")!;
  function refreshGrain() {
    const id = grainCtx.createImageData(128, 128);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = (Math.random() * 80) | 0;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
      id.data[i + 3] = 60;
    }
    grainCtx.putImageData(id, 0, 0);
  }
  refreshGrain();

  // Countdown = 3 beats of 500ms each
  const BEAT = 500;
  const TOTAL_COUNTDOWN = BEAT * 3; // 1500ms for 3-2-1
  let startTime = 0;
  let grainTick = 0;

  function drawFilmFrame(t: number) {
    const beat = Math.floor(t / BEAT); // 0,1,2 = shows 3,2,1
    const beatT = (t % BEAT) / BEAT;  // 0..1 within beat

    ctx.fillStyle = "#0e0d0b";
    ctx.fillRect(0, 0, W, H);

    // Horizontal film sprocket band at top and bottom
    const sprocketH = Math.min(40, H * 0.06);
    const holeW = sprocketH * 0.7, holeH = sprocketH * 0.55;
    const holeSpacing = holeW * 2.2;
    // Scroll sprocket holes across
    const scroll = (t / BEAT) * holeSpacing * 0.8 % holeSpacing;
    for (let band = 0; band < 2; band++) {
      const by = band === 0 ? 0 : H - sprocketH;
      ctx.fillStyle = "#1a1814";
      ctx.fillRect(0, by, W, sprocketH);
      ctx.fillStyle = "#0a0908";
      for (let x = -holeSpacing + scroll; x < W + holeSpacing; x += holeSpacing) {
        const hx = x + (holeSpacing - holeW) / 2;
        const hy = by + (sprocketH - holeH) / 2;
        ctx.beginPath();
        ctx.roundRect(hx, hy, holeW, holeH, 2);
        ctx.fill();
      }
    }

    // Center area bg
    const cY = sprocketH, cH = H - sprocketH * 2;
    ctx.fillStyle = "#0e0d0b";
    ctx.fillRect(0, cY, W, cH);

    // Frame lines (horizontal scratches)
    if (Math.random() < 0.3) {
      ctx.save();
      ctx.globalAlpha = 0.12;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1;
      const ly = cY + Math.random() * cH;
      ctx.beginPath();
      ctx.moveTo(0, ly); ctx.lineTo(W, ly);
      ctx.stroke();
      ctx.restore();
    }

    // Grain
    if (grainTick++ % 3 === 0) refreshGrain();
    const grainPat = ctx.createPattern(grainC, "repeat")!;
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = grainPat;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // Countdown number
    const countNum = 3 - beat; // 3, 2, 1
    const cx = W / 2, cy = cY + cH / 2;

    // Depleting arc around countdown number
    const arcR = Math.min(W, cH) * 0.22;
    const arcAngle = (1 - beatT) * Math.PI * 2;
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, -Math.PI / 2, -Math.PI / 2 + arcAngle);
    ctx.stroke();
    ctx.restore();

    // Crosshair lines
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(cx, cY); ctx.lineTo(cx, cY + cH);
    ctx.moveTo(0, cy); ctx.lineTo(W, cy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Corner brackets
    const bSize = Math.min(30, arcR * 0.4);
    const bx = cx - arcR * 1.35, bxR = cx + arcR * 1.35;
    const byt = cy - arcR * 1.35, byb = cy + arcR * 1.35;
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    [[bx, byt, 1, 1], [bxR, byt, -1, 1], [bx, byb, 1, -1], [bxR, byb, -1, -1]].forEach(([px, py, sx, sy]) => {
      ctx.beginPath();
      ctx.moveTo(px as number, (py as number) + bSize * (sy as number));
      ctx.lineTo(px as number, py as number);
      ctx.lineTo((px as number) + bSize * (sx as number), py as number);
      ctx.stroke();
    });
    ctx.restore();

    // Big countdown number
    const scale = 1 - beatT * 0.08;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.font = `bold ${Math.min(W, cH) * 0.26}px "Geist Mono Variable", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#fff";
    ctx.fillText(String(countNum), 0, 0);
    ctx.restore();

    // Frame counter (bottom film strip area)
    ctx.save();
    ctx.font = `${sprocketH * 0.38}px "Geist Mono Variable", monospace`;
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const frame = Math.floor(t / (1000 / 24));
    ctx.fillText(`F${String(frame).padStart(4, "0")}`, W / 2, H - sprocketH / 2);
    ctx.restore();
  }

  let rafId = 0;
  let stopped = false;
  let countdownDone = false;
  let confirmed = false;

  function doIrisClose() {
    overlay.style.transition = "clip-path 0.52s cubic-bezier(0.77, 0, 0.18, 1), opacity 0.52s ease";
    overlay.style.clipPath = "circle(0% at 50% 50%)";
    overlay.style.opacity = "0";
    setTimeout(() => { try { overlay.remove(); } catch {} }, 560);
  }

  function draw(now: number) {
    if (stopped) return;
    if (!startTime) startTime = now;
    const t = now - startTime;

    if (t < TOTAL_COUNTDOWN) {
      drawFilmFrame(t);
      rafId = requestAnimationFrame(draw);
    } else {
      // Countdown done — hold last frame until the editor signals it's ready.
      cancelAnimationFrame(rafId);
      countdownDone = true;
      if (confirmed) {
        doIrisClose();
      } else {
        // Draw a subtle "waiting" pulse so the user knows something is happening.
        drawFilmFrame(TOTAL_COUNTDOWN - 1);
        const dot = document.createElement("div");
        dot.style.cssText = "position:absolute;bottom:18%;left:50%;transform:translateX(-50%);color:rgba(255,255,255,0.5);font-family:'Geist Mono Variable',ui-monospace,monospace;font-size:13px;letter-spacing:3px;animation:entry-pulse 0.8s ease-in-out infinite alternate;";
        dot.textContent = "LOADING";
        overlay.appendChild(dot);
        const style = document.createElement("style");
        style.textContent = "@keyframes entry-pulse{from{opacity:0.3}to{opacity:0.8}}";
        overlay.appendChild(style);
      }
    }
  }

  rafId = requestAnimationFrame(draw);

  return {
    cancel: () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      overlay.style.transition = "opacity 0.25s";
      overlay.style.opacity = "0";
      setTimeout(() => { try { overlay.remove(); } catch {} }, 260);
    },
    confirm: () => {
      confirmed = true;
      if (countdownDone) doIrisClose();
      // else: draw() will call doIrisClose when countdown finishes
    },
  };
}

function showVideoExit(onDone: () => void): void {
  const NUM_STRIPS = 10;
  const container = document.createElement("div");
  container.style.cssText = "position:fixed;inset:0;z-index:9999;pointer-events:all;overflow:hidden;";
  document.body.appendChild(container);

  const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
  const stripW = Math.ceil(W / NUM_STRIPS);

  for (let i = 0; i < NUM_STRIPS; i++) {
    const strip = document.createElement("div");
    strip.style.cssText = `
      position:absolute;
      left:${i * stripW}px;
      top:-100%;
      width:${stripW + 1}px;
      height:100%;
      background:#0e0d0b;
      transform:translateY(0);
      transition:transform ${0.32 + i * 0.028}s cubic-bezier(0.55,0,0.1,1) ${i * 0.018}s;
    `;
    // Sprocket hole decoration on alternating strips
    if (i % 2 === 0) {
      const holeCount = Math.ceil(H / 36);
      for (let h = 0; h < holeCount; h++) {
        const hole = document.createElement("div");
        hole.style.cssText = `
          position:absolute;
          left:50%;transform:translateX(-50%);
          top:${h * 36 + 8}px;
          width:10px;height:16px;
          border-radius:2px;
          background:#1a1814;
          opacity:0.7;
        `;
        strip.appendChild(hole);
      }
    }
    container.appendChild(strip);
    requestAnimationFrame(() => {
      strip.style.transform = "translateY(100%)";
    });
  }

  // After strips fill screen, call onDone then fade out
  setTimeout(() => {
    onDone();
    container.style.transition = "opacity 0.35s ease";
    container.style.opacity = "0";
    setTimeout(() => container.remove(), 380);
  }, 600);
}

/* ---- Download animations ---- */

function showImageDownloadAnim(sourceCanvas: HTMLCanvasElement | null): Promise<void> {
  return new Promise((resolve) => {
    // Flash
    const flash = document.createElement("div");
    flash.className = "dl-flash";
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 200);

    const overlay = document.createElement("div");
    overlay.className = "dl-print-overlay";
    const card = document.createElement("div");
    card.className = "dl-print-card";
    card.style.position = "relative";

    // Thumbnail from canvas-after
    const thumb = document.createElement("canvas");
    thumb.width = 164; thumb.height = 110;
    if (sourceCanvas) {
      const aspect = sourceCanvas.height / Math.max(1, sourceCanvas.width);
      const w = 164; const h = Math.min(140, Math.round(w * aspect));
      thumb.width = w; thumb.height = h;
      thumb.getContext("2d")!.drawImage(sourceCanvas, 0, 0, w, h);
    } else {
      const ctx = thumb.getContext("2d")!;
      ctx.fillStyle = "#eee"; ctx.fillRect(0, 0, 164, 110);
    }
    card.appendChild(thumb);

    // Scan line
    const scan = document.createElement("div");
    scan.className = "dl-print-scan";
    card.appendChild(scan);

    // Label
    const lbl = document.createElement("div");
    lbl.className = "dl-print-label";
    lbl.textContent = `${__APP_NAME__} · compressed`;
    card.appendChild(lbl);

    overlay.appendChild(card);
    document.body.appendChild(overlay);

    setTimeout(() => {
      overlay.remove();
      resolve();
    }, 680);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderAdvancedFields(): string {
  const fields = ADVANCED_FIELDS[state.codec] ?? [];
  if (fields.length === 0) return "";
  return `
    <details open class="advanced-settings">
      <summary>Advanced settings</summary>
      <div class="advanced-fields">
        ${fields
          .map((f) => {
            const value = state.advanced[f.key] ?? f.default;
            if (f.type === "boolean") {
              return `
                <label class="advanced-field advanced-field-bool">
                  <span>${f.label}</span>
                  <input type="checkbox" data-adv="${f.key}" data-adv-type="boolean" ${value ? "checked" : ""} />
                </label>`;
            }
            return `
              <label class="advanced-field">
                <span>${f.label}</span>
                <select data-adv="${f.key}" data-adv-type="select">
                  ${f.options.map((o) => `<option value="${o.value}" ${o.value === value ? "selected" : ""}>${o.label}</option>`).join("")}
                </select>
              </label>`;
          })
          .join("")}
      </div>
    </details>
  `;
}

function renderEditor() {
  if (!state.originalBitmap) return;

  app.innerHTML = `
    <div class="editor">
      <button class="close-btn icon-btn" id="close-btn" title="Close">${icons.close}</button>
      <div class="editor-top-right">
        <button class="theme-toggle" id="editor-theme-toggle" title="Toggle theme"></button>
      </div>

      <div class="viewport" id="viewport">
        <div class="stage" id="stage">
          <canvas id="canvas-before"></canvas>
          <canvas id="canvas-after" class="layer-after"></canvas>
          <div class="skeleton-overlay layer-after" id="skeleton-overlay"></div>
          <canvas id="canvas-heat" class="layer-heat"></canvas>
        </div>
        <span class="compare-label compare-label-before">Original</span>
        <span class="compare-label compare-label-after" id="label-after">Compressed</span>
        <div class="divider" id="divider"><div class="divider-handle"><svg viewBox="0 0 36 36" width="36" height="36" fill="none" aria-hidden="true"><path d="M15 18H8m0 0 3.5-3.5M8 18l3.5 3.5" stroke="#5b9ef9" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><line x1="18" y1="12" x2="18" y2="24" stroke="rgba(255,255,255,0.18)" stroke-width="1"/><path d="M21 18h7m0 0-3.5-3.5M28 18l-3.5 3.5" stroke="#12a4c4" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></div></div>
      </div>

      <div class="panel panel-left card-lift">
        <div class="panel-header">Original<div class="header-scan-sweep" id="scan-left"></div></div>
        <div id="original-dropdown"></div>
        <div class="size-row">
          <span id="original-size">${formatBytes(state.originalSize)}</span>
        </div>
        <div class="panel-header panel-header-compress">History<div class="header-scan-sweep"></div></div>
        <div id="history-chart"></div>
        <div class="preset-io">
          <button type="button" class="ghost-btn" id="undo-btn" title="Ctrl+Z">Undo</button>
          <button type="button" class="ghost-btn" id="redo-btn" title="Ctrl+Shift+Z">Redo</button>
        </div>
      </div>

      <div class="panel panel-right card-lift">
        <div class="panel-header">Edit<div class="header-scan-sweep" id="scan-right"></div></div>

        <label class="section-enabler">
          <span>Resize</span>
          <span class="switch">
            <input type="checkbox" id="resize-toggle" ${state.resize.enabled ? "checked" : ""} />
            <span class="switch-track"><span class="switch-thumb"></span></span>
          </span>
        </label>
        <div class="resize-fields reveal-in" id="resize-fields" ${state.resize.enabled ? "" : 'style="display:none"'}>
          <label class="dim-field">
            <span>W</span>
            <input type="number" id="resize-width" min="1" value="${state.resize.width}" />
          </label>
          <label class="dim-field">
            <span>H</span>
            <input type="number" id="resize-height" min="1" value="${state.resize.height}" />
          </label>
          <select id="resize-method">
            ${["lanczos3", "mitchell", "catrom", "triangle", "hqx", "magicKernel", "magicKernelSharp2013", "magicKernelSharp2021"]
              .map((m) => `<option value="${m}" ${m === state.resize.method ? "selected" : ""}>${m}</option>`)
              .join("")}
          </select>
        </div>

        <label class="section-enabler">
          <span>Reduce palette</span>
          <span class="switch">
            <input type="checkbox" id="quantize-toggle" ${state.quantize.enabled ? "checked" : ""} />
            <span class="switch-track"><span class="switch-thumb"></span></span>
          </span>
        </label>
        <div class="quantize-fields reveal-in" id="quantize-fields" ${state.quantize.enabled ? "" : 'style="display:none"'}>
          <label class="dim-field">
            <span>Colors: <span id="quantize-colors-value">${state.quantize.colors}</span></span>
            <input type="range" id="quantize-colors" min="2" max="256" value="${state.quantize.colors}" />
          </label>
          <label class="advanced-field-bool">
            <span>Dithering</span>
            <span class="switch switch-sm">
              <input type="checkbox" id="quantize-dither" ${state.quantize.dither ? "checked" : ""} />
              <span class="switch-track"><span class="switch-thumb"></span></span>
            </span>
          </label>
        </div>

        <div class="panel-header panel-header-compress">Compress<div class="header-scan-sweep" id="scan-compress"></div></div>
        <div id="codec-dropdown"></div>

        <label class="quality-label" id="quality-label-text">
          <span>Quality:</span>
          <span id="quality-value">${state.quality}</span>
          <button type="button" class="ghost-btn" id="dial-toggle" title="Toggle dial mode">⊙</button>
        </label>
        <input type="range" id="quality-slider" min="0" max="100" value="${state.quality}" style="${state.dialMode ? "display:none" : ""}" />
        <div class="quality-dial-wrap" id="quality-dial-wrap" style="${!state.dialMode ? "display:none" : ""}">
          <svg class="quality-dial" id="quality-dial" width="120" height="120" viewBox="0 0 120 120">
            <circle class="dial-track" cx="60" cy="60" r="48" fill="none" stroke-width="8" stroke-linecap="round"
              stroke-dasharray="301.6" stroke-dashoffset="75.4" transform="rotate(135 60 60)"/>
            <circle class="dial-fill" cx="60" cy="60" r="48" fill="none" stroke-width="8" stroke-linecap="round"
              stroke-dasharray="301.6" stroke-dashoffset="${301.6 - (state.quality / 100) * 226.2 + 75.4}" transform="rotate(135 60 60)" id="dial-fill-arc"/>
            <text class="dial-center-text" x="60" y="60" id="dial-text">${state.quality}</text>
          </svg>
        </div>

        <div id="advanced-container">${renderAdvancedFields()}</div>

        <div class="panel-header panel-header-compress">Smart<div class="header-scan-sweep"></div></div>
        <button type="button" class="ghost-btn wide" id="auto-quality">✦ Auto quality <small>· visually identical</small></button>
        <div class="target-row">
          <span>Fit under</span>
          <input type="number" id="target-kb" min="1" value="200" />
          <span>KB</span>
          <button type="button" class="ghost-btn" id="fit-size">Fit</button>
        </div>
      </div>

      <div class="bottom-bar">
        <div class="zoom-controls">
          <button id="zoom-out" class="icon-btn">${icons.minus}</button>
          <span id="zoom-value">100%</span>
          <button id="zoom-in" class="icon-btn">${icons.plus}</button>
          <button id="reset-view" class="icon-btn" title="Reset view">${icons.reset}</button>
          <span class="zc-sep"></span>
          <button id="heat-btn" class="icon-btn text-btn" title="Show where pixels changed (heatmap)">Δ</button>
          <button id="copy-btn" class="icon-btn text-btn" title="Copy compressed image">⧉</button>
          <button id="histogram-btn" class="icon-btn text-btn" title="Show histogram"><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><rect x="1" y="9" width="3" height="6" rx="1"/><rect x="6" y="5" width="3" height="10" rx="1"/><rect x="11" y="1" width="3" height="14" rx="1"/></svg></button>
          <button id="scanline-btn" class="icon-btn text-btn" title="Toggle scanline overlay">⋮⋮</button>
          <button id="eyedropper-btn" class="icon-btn text-btn" title="Sample pixel color from both views">◉</button>
        </div>
        <div id="histogram-panel-wrap" style="position:relative"></div>
        <div class="result-badge is-compressing" id="result-badge">
          <span id="result-pct">…</span>
          <span id="result-size">compressing…</span>
          <span class="psnr-meter" id="psnr-meter"></span>
        </div>
        <div class="download-btn-wrap">
          <button class="download-btn shine-sweep icon-btn" id="download-btn" disabled>${icons.download}</button>
          <div class="download-progress" id="download-progress"></div>
          <div class="waveform-progress" id="waveform-progress"><span></span><span></span><span></span><span></span><span></span></div>
        </div>
      </div>
    </div>
  `;

  const canvasBefore = document.querySelector<HTMLCanvasElement>("#canvas-before")!;
  const canvasAfter = document.querySelector<HTMLCanvasElement>("#canvas-after")!;
  const skeletonOverlay = document.querySelector<HTMLDivElement>("#skeleton-overlay")!;
  skeletonOverlay.classList.add("visible");
  const bitmap = state.originalBitmap;
  [canvasBefore, canvasAfter].forEach((c) => {
    c.width = bitmap.width;
    c.height = bitmap.height;
  });
  canvasBefore.getContext("2d")!.drawImage(bitmap, 0, 0);
  canvasAfter.getContext("2d")!.drawImage(bitmap, 0, 0);

  const themeToggle = document.querySelector<HTMLButtonElement>("#editor-theme-toggle")!;
  paintThemeIcon(themeToggle);
  themeToggle.addEventListener("click", () => {
    toggleTheme();
    paintThemeIcon(themeToggle);
  });

  const editorEl = document.querySelector<HTMLElement>(".editor")!;
  stopTally?.();
  stopTally = mountTally(editorEl);
  crush = mountCrush(document.querySelector<HTMLElement>("#viewport")!);
  const heatCanvas = document.querySelector<HTMLCanvasElement>("#canvas-heat")!;
  heatCanvas.width = bitmap.width;
  heatCanvas.height = bitmap.height;
  heatCanvas.classList.toggle("on", heatOn);

  const viewport = document.querySelector<HTMLDivElement>("#viewport")!;
  const stage = document.querySelector<HTMLDivElement>("#stage")!;
  const divider = document.querySelector<HTMLDivElement>("#divider")!;
  const zoomValue = document.querySelector<HTMLSpanElement>("#zoom-value")!;

  viewer = new Viewer(viewport, stage, divider, canvasAfter, (pct) => {
    zoomValue.textContent = `${pct}%`;
    viewport.classList.toggle("zoom-crosshair", pct > 200);
  });
  viewer.fitToViewport();

  // F21 (B2): animate divider from 0% to 50% on load
  {
    const reduced21 = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced21) {
      viewer.setDividerPosition(0);
      // Capture stageRect inside the timeout so it reads the post-fitToViewport dimensions.
      // Capturing it synchronously here can return the unscaled canvas size if the viewport
      // had zero width when fitToViewport() first ran (e.g. during first load).
      setTimeout(() => {
        const stageRect = stage.getBoundingClientRect();
        viewer.setDividerPosition(stageRect.width * 0.5);
      }, 80);
    }
  }

  document.querySelector("#zoom-in")!.addEventListener("click", () => {
    const current = parseInt(zoomValue.textContent!, 10);
    viewer.setScalePercent(current + 25);
  });
  document.querySelector("#zoom-out")!.addEventListener("click", () => {
    const current = parseInt(zoomValue.textContent!, 10);
    viewer.setScalePercent(Math.max(5, current - 25));
  });
  document.querySelector("#reset-view")!.addEventListener("click", () => {
    viewer.resetView();
    zoomValue.textContent = "100%";
  });
  // Click-drag pans by default now (no separate hand-tool toggle). The
  // cursor-following tooltip with live zoom % / pixel dimensions shows only
  // while actively dragging, not on every hover.
  let isDragging = false;
  viewport.addEventListener("pointerdown", (e) => {
    if (e.target === divider || divider.contains(e.target as Node)) return;
    isDragging = true;
    const pct = zoomValue.textContent ?? "100%";
    showMouseTooltip(e.clientX, e.clientY, `${bitmap.width}×${bitmap.height}px · ${pct}`);
  });
  viewport.addEventListener("pointermove", (e) => {
    if (!isDragging) return;
    const pct = zoomValue.textContent ?? "100%";
    moveMouseTooltip(e.clientX, e.clientY);
    const tooltip = document.querySelector(".mouse-tooltip");
    if (tooltip) tooltip.innerHTML = `${bitmap.width}×${bitmap.height}px · ${pct}`;
  });
  window.addEventListener("pointerup", () => {
    isDragging = false;
    hideMouseTooltip();
  });

  document.querySelector("#close-btn")!.addEventListener("click", () => {
    hideMouseTooltip();
    const reducedClose = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doClose = () => {
      stopTally?.();
      stopTally = null;
      if (resultUrl) URL.revokeObjectURL(resultUrl);
      resultUrl = null;
      history.clear();
      state.file = null;
      state.originalBitmap = null;
      state.originalImageData = null;
      state.compressedBuffer = null;
      state.histogramVisible = false;
      document.documentElement.style.removeProperty("--adaptive-hue");
      document.documentElement.style.removeProperty("--adaptive-sat");
      // Cleanup any floating panels that persist
      document.querySelector(".histogram-panel")?.remove();
      document.querySelector(".pixel-peeper-panel")?.remove();
      document.querySelector(".rich-tooltip")?.remove();
      renderLanding();
    };
    if (!reducedClose) {
      showImageExit(doClose);
    } else {
      doClose();
    }
  });

  // --- Resize controls ---
  const resizeToggle = document.querySelector<HTMLInputElement>("#resize-toggle")!;
  const resizeFields = document.querySelector<HTMLDivElement>("#resize-fields")!;
  const resizeWidth = document.querySelector<HTMLInputElement>("#resize-width")!;
  const resizeHeight = document.querySelector<HTMLInputElement>("#resize-height")!;
  const resizeMethod = document.querySelector<HTMLSelectElement>("#resize-method")!;

  resizeToggle.addEventListener("change", () => {
    state.resize.enabled = resizeToggle.checked;
    resizeFields.style.display = state.resize.enabled ? "" : "none";
    if (state.resize.enabled) replayReveal(resizeFields);
    runCompression();
  });
  resizeWidth.addEventListener("change", () => {
    const w = Number(resizeWidth.value);
    if (state.resize.maintainAspect && bitmap.width > 0) {
      state.resize.height = Math.round((w / bitmap.width) * bitmap.height);
      resizeHeight.value = String(state.resize.height);
    }
    state.resize.width = w;
    runCompression();
  });
  resizeHeight.addEventListener("change", () => {
    const h = Number(resizeHeight.value);
    if (state.resize.maintainAspect && bitmap.height > 0) {
      state.resize.width = Math.round((h / bitmap.height) * bitmap.width);
      resizeWidth.value = String(state.resize.width);
    }
    state.resize.height = h;
    runCompression();
  });
  resizeMethod.addEventListener("change", () => {
    state.resize.method = resizeMethod.value as ResizeOptions["method"];
    runCompression();
  });

  // --- Quantize controls ---
  const quantizeToggle = document.querySelector<HTMLInputElement>("#quantize-toggle")!;
  const quantizeFields = document.querySelector<HTMLDivElement>("#quantize-fields")!;
  const quantizeColors = document.querySelector<HTMLInputElement>("#quantize-colors")!;
  const quantizeColorsValue = document.querySelector<HTMLSpanElement>("#quantize-colors-value")!;
  const quantizeDither = document.querySelector<HTMLInputElement>("#quantize-dither")!;

  quantizeToggle.addEventListener("change", () => {
    state.quantize.enabled = quantizeToggle.checked;
    quantizeFields.style.display = state.quantize.enabled ? "" : "none";
    if (state.quantize.enabled) replayReveal(quantizeFields);
    runCompression();
  });
  let quantizeDebounce: number;
  quantizeColors.addEventListener("input", () => {
    state.quantize.colors = Number(quantizeColors.value);
    quantizeColorsValue.textContent = quantizeColors.value;
    window.clearTimeout(quantizeDebounce);
    quantizeDebounce = window.setTimeout(() => runCompression(), 200);
  });
  quantizeDither.addEventListener("change", () => {
    state.quantize.dither = quantizeDither.checked;
    runCompression();
  });

  // --- Compress controls ---
  const codecContainer = document.querySelector<HTMLDivElement>("#codec-dropdown")!;
  const qualitySlider = document.querySelector<HTMLInputElement>("#quality-slider")!;
  const qualityValue = document.querySelector<HTMLSpanElement>("#quality-value")!;
  const qualityLabelText = document.querySelector<HTMLSpanElement>("#quality-label-text span")!;
  const advancedContainer = document.querySelector<HTMLDivElement>("#advanced-container")!;

  const updateQualityLabel = () => {
    const codec = getCodec(state.codec);
    qualityLabelText.textContent = codec.isLevelBased ? "Effort:" : "Quality:";
  };
  updateQualityLabel();
  bindAdvancedFieldListeners(advancedContainer);

  const codecDescription: Record<CodecId, string> = {
    mozjpeg: "Real WASM encoder — smallest JPEGs",
    oxipng: "Real WASM encoder — lossless PNG",
    webp: "Real WASM encoder — modern format",
    "browser-jpeg": "Native browser codec",
    "browser-png": "Native browser codec",
    "browser-webp": "Native browser codec",
  };
  // Left/"Original" panel dropdown — matches Squoosh's own before/after
  // panels, where either side can show the untouched original or its own
  // independent encode for side-by-side comparison of two codecs.
  const originalContainer = document.querySelector<HTMLDivElement>("#original-dropdown")!;
  createDropdown(
    originalContainer,
    [
      { value: "original", label: "Original Image", description: state.file?.name },
      ...CODECS.map((c) => ({ value: c.id, label: c.label, description: codecDescription[c.id] })),
    ],
    state.leftCodec,
    (value) => {
      state.leftCodec = value as CodecId | "original";
      runScanSweep("scan-left");
      runLeftCompression();
    },
  );

  createDropdown(
    codecContainer,
    CODECS.map((c) => ({ value: c.id, label: c.label, description: codecDescription[c.id] })),
    state.codec,
    (value) => {
      state.codec = value as CodecId;
      state.advanced = defaultAdvancedOptions(state.codec);
      persistSettings();
      updateQualityLabel();
      advancedContainer.innerHTML = renderAdvancedFields();
      bindAdvancedFieldListeners(advancedContainer);
      runScanSweep("scan-compress");
      // Feature 10: thermal scan on codec switch
      const viewport = document.querySelector<HTMLElement>("#viewport");
      if (viewport) {
        const thermal = document.createElement("div");
        thermal.className = "thermal-scan";
        viewport.appendChild(thermal);
        setTimeout(() => thermal.remove(), 650);
      }
      runCompression();
    },
  );
  // Feature 21: add data-codec attributes to dropdown items
  setTimeout(() => {
    codecContainer.querySelectorAll<HTMLButtonElement>(".dropdown-item").forEach((item) => {
      const v = item.dataset.value;
      if (v) item.setAttribute("data-codec", v);
    });
  }, 50);

  let debounceTimer: number;

  function updateQualityDisplay(q: number) {
    qualityValue.textContent = String(q);
    const arc = document.querySelector<SVGCircleElement>("#dial-fill-arc");
    if (arc) arc.setAttribute("stroke-dashoffset", String(301.6 - (q / 100) * 226.2 + 75.4));
    const dialText = document.querySelector<SVGTextElement>("#dial-text");
    if (dialText) dialText.textContent = String(q);
    if (qualitySlider) qualitySlider.value = String(q);
  }

  qualitySlider.addEventListener("input", () => {
    let q = Number(qualitySlider.value);
    // Feature 20: sweet-spot snap
    const sweetSpots = [75, 85, 90];
    for (const ss of sweetSpots) {
      if (Math.abs(q - ss) <= 3) {
        q = ss;
        qualitySlider.value = String(q);
        qualitySlider.classList.remove("sweet-pulse");
        void qualitySlider.offsetWidth;
        qualitySlider.classList.add("sweet-pulse");
        qualitySlider.addEventListener("animationend", () => qualitySlider.classList.remove("sweet-pulse"), { once: true });
        break;
      }
    }
    state.quality = q;
    persistSettings();
    updateQualityDisplay(q);
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => runCompression(), 200);
  });

  // Feature 19: Circular quality dial
  const dialToggleBtn = document.querySelector<HTMLButtonElement>("#dial-toggle")!;
  const qualityDialWrap = document.querySelector<HTMLElement>("#quality-dial-wrap")!;
  const qualityDialSvg = document.querySelector<SVGElement>("#quality-dial");

  dialToggleBtn.addEventListener("click", () => {
    state.dialMode = !state.dialMode;
    qualitySlider.style.display = state.dialMode ? "none" : "";
    qualityDialWrap.style.display = state.dialMode ? "" : "none";
  });

  if (qualityDialSvg) {
    let dialDragging = false;
    const getDialAngle = (e: PointerEvent) => {
      const rect = qualityDialSvg.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const angle = Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI;
      return angle;
    };
    qualityDialSvg.addEventListener("pointerdown", (e) => {
      dialDragging = true;
      qualityDialSvg.setPointerCapture((e as PointerEvent).pointerId);
    });
    qualityDialSvg.addEventListener("pointermove", (e) => {
      if (!dialDragging) return;
      const angle = getDialAngle(e as PointerEvent);
      const normalized = ((angle + 360 + 90) % 360);
      const q = Math.max(0, Math.min(100, Math.round((normalized / 360) * 100)));
      state.quality = q;
      persistSettings();
      updateQualityDisplay(q);
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => runCompression(), 200);
    });
    qualityDialSvg.addEventListener("pointerup", () => { dialDragging = false; });
  }

  document.querySelector("#download-btn")!.addEventListener("click", async () => {
    if (!state.compressedBuffer) return;
    const codec = getCodec(state.codec);
    const blob = new Blob([state.compressedBuffer], { type: state.compressedMimeType });
    const baseName = state.file?.name.replace(/\.[^.]+$/, "") ?? "image";
    const fileName = `${baseName}.${codec.extension}`;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) await showImageDownloadAnim(document.querySelector<HTMLCanvasElement>("#canvas-after"));

    // Web Share API: works reliably on iOS Safari and Android Chrome.
    // canShare with files is supported on iOS 15+, Chrome Android, and many modern browsers.
    if (typeof navigator.canShare === "function") {
      const shareFile = new File([blob], fileName, { type: state.compressedMimeType });
      if (navigator.canShare({ files: [shareFile] })) {
        try {
          await navigator.share({ files: [shareFile] });
          recordSaving(state.originalSize - state.compressedBuffer.byteLength);
          showToast("Shared", "check");
          return;
        } catch (e) {
          if ((e as Error).name === "AbortError") return; // user dismissed share sheet
          // fall through to anchor download
        }
      }
    }

    // Standard anchor download — must be in the DOM for Firefox/Safari to trigger it.
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordSaving(state.originalSize - state.compressedBuffer.byteLength);
    showToast("Downloaded", "check");
  });

  makeDragOut(document.querySelector<HTMLElement>("#download-btn")!, () => {
    if (!state.compressedBuffer || !resultUrl) return null;
    const baseName = state.file?.name.replace(/\.[^.]+$/, "") ?? "image";
    return { url: resultUrl, name: `${baseName}.${getCodec(state.codec).extension}`, mime: state.compressedMimeType };
  });

  bindSmartTools();
  renderHistoryUI();
  bindUndo();
  mountEditorEnhancements(bitmap, canvasAfter, viewport, stage, divider, viewer);

  // F16 (B2): scanline overlay toggle
  const scanlineBtn = document.querySelector<HTMLButtonElement>("#scanline-btn");
  if (scanlineBtn) {
    let scanlineEl: HTMLElement | null = null;
    scanlineBtn.addEventListener("click", () => {
      if (scanlineEl) {
        scanlineEl.remove();
        scanlineEl = null;
        scanlineBtn.classList.remove("active");
      } else {
        scanlineEl = document.createElement("div");
        scanlineEl.className = "scanline-overlay";
        viewport.appendChild(scanlineEl);
        scanlineBtn.classList.add("active");
      }
    });
  }

  // F23 (B2): live pixel counter badge during divider drag
  {
    const badge23 = document.createElement("div");
    badge23.className = "pixel-counter-badge";
    document.body.appendChild(badge23);
    divider.addEventListener("pointerdown", () => {
      badge23.classList.add("visible");
    });
    divider.addEventListener("pointermove", () => {
      const vr = viewport.getBoundingClientRect();
      const dl = divider.getBoundingClientRect().left + divider.getBoundingClientRect().width / 2;
      const pct = Math.round(((dl - vr.left) / vr.width) * 100);
      badge23.textContent = `${pct}% | ${100 - pct}%`;
    });
    window.addEventListener("pointerup", () => {
      badge23.classList.remove("visible");
    });
  }

  // F24 (B2): show pixel coordinates when zoom-crosshair is active
  {
    let coordEl: HTMLElement | null = null;
    viewport.addEventListener("mousemove", (e) => {
      if (!viewport.classList.contains("zoom-crosshair")) {
        coordEl?.remove();
        coordEl = null;
        return;
      }
      if (!coordEl) {
        coordEl = document.createElement("div");
        coordEl.className = "zoom-coords";
        document.body.appendChild(coordEl);
      }
      const rect = canvasAfter.getBoundingClientRect();
      const scaleX = canvasAfter.width / rect.width;
      const scaleY = canvasAfter.height / rect.height;
      const px = Math.max(0, Math.min(canvasAfter.width - 1, Math.round((e.clientX - rect.left) * scaleX)));
      const py = Math.max(0, Math.min(canvasAfter.height - 1, Math.round((e.clientY - rect.top) * scaleY)));
      coordEl.textContent = `${px}, ${py}`;
      coordEl.style.left = `${e.clientX + 14}px`;
      coordEl.style.top = `${e.clientY + 14}px`;
    });
    viewport.addEventListener("mouseleave", () => { coordEl?.remove(); coordEl = null; });
  }

  // F25 (B2): eyedropper — sample pixel from before/after canvases
  const eyedropperBtn = document.querySelector<HTMLButtonElement>("#eyedropper-btn");
  if (eyedropperBtn) {
    let eyedropActive = false;
    let colorPopup: HTMLElement | null = null;
    const canvasBefore25 = document.querySelector<HTMLCanvasElement>("#canvas-before")!;
    const pickColor = (canvas: HTMLCanvasElement, cx: number, cy: number) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const px = Math.max(0, Math.min(canvas.width - 1, Math.round((cx - rect.left) * scaleX)));
      const py = Math.max(0, Math.min(canvas.height - 1, Math.round((cy - rect.top) * scaleY)));
      const [r, g, b, a] = canvas.getContext("2d")!.getImageData(px, py, 1, 1).data;
      const hex = `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
      return { r, g, b, a, hex };
    };
    const showColorPopup = (e: MouseEvent) => {
      if (!eyedropActive) return;
      colorPopup?.remove();
      const beforeColor = pickColor(canvasBefore25, e.clientX, e.clientY);
      const afterColor = pickColor(canvasAfter, e.clientX, e.clientY);
      colorPopup = document.createElement("div");
      colorPopup.className = "color-picker-popup";
      colorPopup.innerHTML = `
        <div class="cp-label">Before (Original)</div>
        <div class="cp-row">
          <div class="cp-swatch" style="background:${beforeColor.hex}"></div>
          <div class="cp-info"><b>${beforeColor.hex.toUpperCase()}</b>rgb(${beforeColor.r},${beforeColor.g},${beforeColor.b})</div>
        </div>
        <div class="cp-label">After (Compressed)</div>
        <div class="cp-row">
          <div class="cp-swatch" style="background:${afterColor.hex}"></div>
          <div class="cp-info"><b>${afterColor.hex.toUpperCase()}</b>rgb(${afterColor.r},${afterColor.g},${afterColor.b})</div>
        </div>
      `;
      colorPopup.style.left = `${Math.min(e.clientX + 10, window.innerWidth - 230)}px`;
      colorPopup.style.top = `${Math.min(e.clientY + 10, window.innerHeight - 180)}px`;
      document.body.appendChild(colorPopup);
    };
    eyedropperBtn.addEventListener("click", () => {
      eyedropActive = !eyedropActive;
      eyedropperBtn.classList.toggle("active", eyedropActive);
      if (!eyedropActive) { colorPopup?.remove(); colorPopup = null; }
    });
    viewport.addEventListener("click", showColorPopup);
    document.addEventListener("click", (e) => {
      if (colorPopup && !colorPopup.contains(e.target as Node) && e.target !== eyedropperBtn) {
        colorPopup.remove(); colorPopup = null;
      }
    });
  }

  // F26 (B2): card flip animation on compare label click
  {
    const stageEl = document.querySelector<HTMLElement>("#stage")!;
    document.querySelector(".compare-label-before")?.addEventListener("click", () => {
      stageEl.classList.remove("flip-left", "flip-right");
      void stageEl.offsetWidth;
      stageEl.classList.add("flip-left");
      stageEl.addEventListener("animationend", () => stageEl.classList.remove("flip-left"), { once: true });
    });
    document.querySelector(".compare-label-after")?.addEventListener("click", () => {
      stageEl.classList.remove("flip-left", "flip-right");
      void stageEl.offsetWidth;
      stageEl.classList.add("flip-right");
      stageEl.addEventListener("animationend", () => stageEl.classList.remove("flip-right"), { once: true });
    });
  }

  // F28 (B2): double-click viewport → zoom 200% centered on click
  viewport.addEventListener("dblclick", (e) => {
    if ((e.target as Element).closest(".divider")) return;
    const rect = viewport.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const current = parseInt(zoomValue.textContent!, 10);
    const target = current >= 200 ? 100 : 200;
    viewer.setScalePercent(target);
    // Refocus divider so clicked horizontal position stays in view
    if (target > 100) {
      const stageRect = stage.getBoundingClientRect();
      const fractionX = cx / rect.width;
      viewer.setDividerPosition(fractionX * stageRect.width);
    }
    zoomValue.textContent = `${target}%`;
  });

  // B3-F18: Click result badge → zoom-in to center of canvas
  {
    const badgeEl = document.querySelector<HTMLElement>("#result-badge");
    if (badgeEl) {
      badgeEl.style.cursor = "zoom-in";
      badgeEl.addEventListener("click", () => {
        const current = parseInt(zoomValue.textContent!, 10);
        const target = current >= 200 ? 100 : 200;
        viewer.setScalePercent(target);
        zoomValue.textContent = `${target}%`;
      });
    }
  }

  // B3-F24: Slider trail fill — paint filled track to left of thumb
  {
    const qs = document.querySelector<HTMLInputElement>("#quality-slider");
    const updateTrail = () => {
      if (!qs) return;
      const val = (Number(qs.value) - Number(qs.min)) / (Number(qs.max) - Number(qs.min)) * 100;
      qs.style.background = `linear-gradient(to right, var(--pink) ${val}%, var(--bg-subtle) ${val}%)`;
    };
    qs?.addEventListener("input", updateTrail);
    updateTrail();
  }

  registerPaletteActions(() => [
    { id: "reset-view", label: "Reset view", hint: "Zoom & pan", run: () => document.querySelector<HTMLButtonElement>("#reset-view")?.click() },
    { id: "download", label: "Download compressed image", hint: "⏎", run: () => document.querySelector<HTMLButtonElement>("#download-btn")?.click() },
    { id: "theme", label: "Toggle light / dark theme", run: () => themeToggle.click() },
    { id: "auto-quality", label: "Auto quality (visually identical)", run: () => document.querySelector<HTMLButtonElement>("#auto-quality")?.click() },
    { id: "heat", label: "Toggle change heatmap", run: () => document.querySelector<HTMLButtonElement>("#heat-btn")?.click() },
    { id: "copy", label: "Copy compressed image", run: () => document.querySelector<HTMLButtonElement>("#copy-btn")?.click() },
    { id: "histogram", label: "Toggle histogram panel", run: () => document.querySelector<HTMLButtonElement>("#histogram-btn")?.click() },
    { id: "undo", label: "Undo last setting change", hint: "Ctrl+Z", run: () => stepHistory(-1) },
    { id: "redo", label: "Redo setting change", hint: "Ctrl+Shift+Z", run: () => stepHistory(1) },
    { id: "close", label: "Close and pick a new image", run: () => document.querySelector<HTMLButtonElement>("#close-btn")?.click() },
    ...CODECS.map((c) => ({
      id: `codec-${c.id}`,
      label: `Switch codec: ${c.label}`,
      run: () => {
        state.codec = c.id;
        state.advanced = defaultAdvancedOptions(c.id);
        renderEditor();
        runCompression();
      },
    })),
  ]);
}

function mountEditorEnhancements(
  bitmap: ImageBitmap,
  canvasAfter: HTMLCanvasElement,
  viewport: HTMLDivElement,
  stage: HTMLDivElement,
  divider: HTMLDivElement,
  viewer: Viewer,
) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Feature 9: Split handle light trail
  let trailTimer = 0;
  divider.addEventListener("pointerdown", () => {
    const makeTail = () => {
      const t = document.createElement("div");
      t.className = "divider-trail";
      t.style.left = divider.style.left || "50%";
      stage.appendChild(t);
      setTimeout(() => t.remove(), 420);
      trailTimer = window.setTimeout(makeTail, 50) as unknown as number;
    };
    if (!reduced) trailTimer = window.setTimeout(makeTail, 50) as unknown as number;
    const stop = () => { clearTimeout(trailTimer); window.removeEventListener("pointerup", stop); };
    window.addEventListener("pointerup", stop);
  });

  // Feature 11: floating pixel loupe on Alt hold
  let loupeRaf = 0;
  let loupeEl: HTMLElement | null = null;
  const keydownHandler = (e: KeyboardEvent) => {
    if (e.key !== "Alt" || loupeEl) return;
    loupeEl = document.createElement("div");
    loupeEl.className = "pixel-loupe";
    const loupeCanvas = document.createElement("canvas");
    loupeCanvas.width = 140;
    loupeCanvas.height = 140;
    loupeEl.appendChild(loupeCanvas);
    document.body.appendChild(loupeEl);
    const lctx = loupeCanvas.getContext("2d")!;
    lctx.imageSmoothingEnabled = false;
    const onMove = (ev: MouseEvent) => {
      if (!loupeEl) return;
      loupeEl.style.left = `${ev.clientX + 20}px`;
      loupeEl.style.top = `${ev.clientY + 20}px`;
      cancelAnimationFrame(loupeRaf);
      loupeRaf = requestAnimationFrame(() => {
        const rect = canvasAfter.getBoundingClientRect();
        const scaleX = canvasAfter.width / rect.width;
        const scaleY = canvasAfter.height / rect.height;
        const cx = Math.round((ev.clientX - rect.left) * scaleX);
        const cy = Math.round((ev.clientY - rect.top) * scaleY);
        const patchSize = 17;
        const half = Math.floor(patchSize / 2);
        lctx.clearRect(0, 0, 140, 140);
        const srcCtx = canvasAfter.getContext("2d")!;
        const patch = srcCtx.getImageData(Math.max(0, cx - half), Math.max(0, cy - half), patchSize, patchSize);
        const tmp = document.createElement("canvas");
        tmp.width = patchSize;
        tmp.height = patchSize;
        tmp.getContext("2d")!.putImageData(patch, 0, 0);
        lctx.drawImage(tmp, 0, 0, 140, 140);
      });
    };
    viewport.addEventListener("mousemove", onMove);
    (loupeEl as any)._cleanup = () => { viewport.removeEventListener("mousemove", onMove); };
  };
  const keyupHandler = (e: KeyboardEvent) => {
    if (e.key !== "Alt" || !loupeEl) return;
    cancelAnimationFrame(loupeRaf);
    if ((loupeEl as any)._cleanup) (loupeEl as any)._cleanup();
    loupeEl.remove();
    loupeEl = null;
  };
  window.addEventListener("keydown", keydownHandler);
  window.addEventListener("keyup", keyupHandler);

  // Feature 12: histogram panel
  const histBtn = document.querySelector<HTMLButtonElement>("#histogram-btn");
  if (histBtn) {
    histBtn.addEventListener("click", () => {
      state.histogramVisible = !state.histogramVisible;
      histBtn.classList.toggle("active", state.histogramVisible);
      const existing = document.querySelector(".histogram-panel");
      if (existing) { existing.remove(); return; }
      renderHistogramPanel();
    });
  }


  // Feature 29: Pinch-to-split on mobile
  divider.style.touchAction = "none";
  viewport.addEventListener("touchmove", (e) => {
    if (e.touches.length !== 2) return;
    e.preventDefault();
    const t1 = e.touches[0];
    const t2 = e.touches[1];
    const midX = (t1.clientX + t2.clientX) / 2;
    const rect = viewport.getBoundingClientRect();
    const fraction = Math.max(0.1, Math.min(0.9, (midX - rect.left) / rect.width));
    const stageRect = stage.getBoundingClientRect();
    const dividerLeft = fraction * stageRect.width;
    viewer.setDividerPosition(dividerLeft);
  }, { passive: false });

  // Feature 23: Panel header hover sweep
  document.querySelectorAll<HTMLElement>(".panel-header").forEach((header) => {
    header.addEventListener("mouseenter", () => {
      const sweep = header.querySelector<HTMLElement>(".header-scan-sweep");
      if (sweep) {
        sweep.classList.remove("run");
        void sweep.offsetWidth;
        sweep.classList.add("run");
      }
    });
  });

  // Feature 24: Color-adaptive accent from image
  computeAdaptiveAccent(bitmap);

  // B3-F15: Pixel peeper mode — 16×16 real-time pixel grid on the canvas
  {
    const peepBtn = document.querySelector<HTMLButtonElement>("#scanline-btn");
    let peepPanel: HTMLElement | null = null;
    let peepCanvas: HTMLCanvasElement | null = null;
    let peepRaf = 0;
    const togglePeeper = () => {
      if (peepPanel) {
        if ((peepPanel as any)._peepCleanup) (peepPanel as any)._peepCleanup();
        peepPanel.remove(); peepPanel = null; cancelAnimationFrame(peepRaf); return;
      }
      peepPanel = document.createElement("div");
      peepPanel.className = "pixel-peeper-panel";
      peepCanvas = document.createElement("canvas");
      const PEEP_PX = 16, PEEP_CELL = 15, PEEP_SIZE = PEEP_PX * PEEP_CELL; // 240px
      peepCanvas.width = PEEP_SIZE; peepCanvas.height = PEEP_SIZE;
      peepCanvas.style.width = `${PEEP_SIZE}px`; peepCanvas.style.height = `${PEEP_SIZE}px`;
      peepPanel.appendChild(peepCanvas);
      const lbl = document.createElement("div");
      lbl.className = "pixel-peeper-label";
      lbl.textContent = "hover over canvas to inspect";
      peepPanel.appendChild(lbl);
      const colorInfo = document.createElement("div");
      colorInfo.className = "pixel-peeper-color";
      peepPanel.appendChild(colorInfo);
      document.body.appendChild(peepPanel);
      const pctx = peepCanvas.getContext("2d")!;
      pctx.imageSmoothingEnabled = false;
      let peepMouseX = -1, peepMouseY = -1;
      const peepMoveHandler = (e: MouseEvent) => { peepMouseX = e.clientX; peepMouseY = e.clientY; };
      viewport.addEventListener("mousemove", peepMoveHandler);
      (peepPanel as any)._peepCleanup = () => viewport.removeEventListener("mousemove", peepMoveHandler);

      const drawPeep = () => {
        if (!peepCanvas) return;
        const src = document.querySelector<HTMLCanvasElement>("#canvas-after");
        if (!src) return;
        // Convert viewport mouse position to canvas pixel coordinates
        const srcRect = src.getBoundingClientRect();
        let px: number, py: number;
        if (peepMouseX >= 0 && srcRect.width > 0) {
          const scaleX = src.width / srcRect.width;
          const scaleY = src.height / srcRect.height;
          px = Math.round((peepMouseX - srcRect.left) * scaleX) - Math.floor(PEEP_PX / 2);
          py = Math.round((peepMouseY - srcRect.top) * scaleY) - Math.floor(PEEP_PX / 2);
        } else {
          px = Math.max(0, Math.round((src.width / 2) - Math.floor(PEEP_PX / 2)));
          py = Math.max(0, Math.round((src.height / 2) - Math.floor(PEEP_PX / 2)));
        }
        px = Math.max(0, Math.min(src.width - PEEP_PX, px));
        py = Math.max(0, Math.min(src.height - PEEP_PX, py));
        const patch = src.getContext("2d")!.getImageData(px, py, PEEP_PX, PEEP_PX);
        // Draw each pixel as a cell with grid lines
        pctx.clearRect(0, 0, PEEP_SIZE, PEEP_SIZE);
        for (let y = 0; y < PEEP_PX; y++) {
          for (let x = 0; x < PEEP_PX; x++) {
            const i = (y * PEEP_PX + x) * 4;
            const r = patch.data[i], g = patch.data[i+1], b = patch.data[i+2];
            pctx.fillStyle = `rgb(${r},${g},${b})`;
            pctx.fillRect(x * PEEP_CELL, y * PEEP_CELL, PEEP_CELL - 1, PEEP_CELL - 1);
          }
        }
        // Draw crosshair on center pixel
        const cx = Math.floor(PEEP_PX / 2), cy = Math.floor(PEEP_PX / 2);
        pctx.strokeStyle = "rgba(255,255,255,0.9)";
        pctx.lineWidth = 1;
        pctx.strokeRect(cx * PEEP_CELL - 0.5, cy * PEEP_CELL - 0.5, PEEP_CELL, PEEP_CELL);
        // Show center pixel color
        const ci = (cy * PEEP_PX + cx) * 4;
        const cr = patch.data[ci], cg = patch.data[ci+1], cb = patch.data[ci+2], ca = patch.data[ci+3];
        const hex = `#${[cr, cg, cb].map(v => v.toString(16).padStart(2, "0")).join("")}`;
        colorInfo.innerHTML = `<span class="peep-swatch" style="background:${hex}"></span>${hex.toUpperCase()} &nbsp; <span class="peep-rgb">rgb(${cr},${cg},${cb})</span>`;
        if (ca < 255) colorInfo.innerHTML += ` <span class="peep-alpha">a:${ca}</span>`;
        peepRaf = requestAnimationFrame(drawPeep);
      };
      drawPeep();
    };
    // Wire to a separate button in the bottom bar
    const peepBtnNew = document.createElement("button");
    peepBtnNew.id = "pixel-peeper-btn";
    peepBtnNew.className = "icon-btn text-btn pixel-peeper-btn";
    peepBtnNew.title = "Pixel peeper (16×16 grid)";
    peepBtnNew.textContent = "⊞";
    peepBtn?.parentElement?.insertBefore(peepBtnNew, peepBtn.nextSibling);
    peepBtnNew.addEventListener("click", () => {
      togglePeeper();
      peepBtnNew.classList.toggle("active", !!peepPanel);
    });
  }

  // B3-F16: Diff ghost overlay — canvas showing only changed pixels
  {
    const diffBtn = document.createElement("button");
    diffBtn.id = "diff-ghost-btn";
    diffBtn.className = "icon-btn text-btn";
    diffBtn.title = "Diff ghost (changed pixels only)";
    diffBtn.textContent = "Δ̈";
    document.querySelector("#heat-btn")?.parentElement?.insertBefore(diffBtn, document.querySelector("#heat-btn")?.nextSibling ?? null);
    let diffCanvas: HTMLCanvasElement | null = null;
    diffBtn.addEventListener("click", () => {
      const stage = document.querySelector<HTMLElement>("#stage");
      if (!stage) return;
      const existing = stage.querySelector<HTMLCanvasElement>(".diff-ghost-canvas");
      if (existing) { existing.remove(); diffCanvas = null; diffBtn.classList.remove("active"); return; }
      diffBtn.classList.add("active");
      const orig = document.querySelector<HTMLCanvasElement>("#canvas-before");
      const comp = document.querySelector<HTMLCanvasElement>("#canvas-after");
      if (!orig || !comp) return;
      diffCanvas = document.createElement("canvas");
      diffCanvas.className = "diff-ghost-canvas";
      diffCanvas.width = comp.width; diffCanvas.height = comp.height;
      diffCanvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5;mix-blend-mode:difference;opacity:0.7;transition:opacity 0.2s;";
      const dctx = diffCanvas.getContext("2d")!;
      const origData = orig.getContext("2d")!.getImageData(0, 0, Math.min(orig.width, comp.width), Math.min(orig.height, comp.height));
      const compData = comp.getContext("2d")!.getImageData(0, 0, Math.min(orig.width, comp.width), Math.min(orig.height, comp.height));
      const diffData = dctx.createImageData(compData.width, compData.height);
      for (let i = 0; i < compData.data.length; i += 4) {
        const dr = Math.abs(origData.data[i] - compData.data[i]);
        const dg = Math.abs(origData.data[i+1] - compData.data[i+1]);
        const db = Math.abs(origData.data[i+2] - compData.data[i+2]);
        const diff = Math.sqrt((dr*dr + dg*dg + db*db) / 3);
        diffData.data[i] = 236; diffData.data[i+1] = 30; diffData.data[i+2] = 90;
        diffData.data[i+3] = Math.min(255, diff * 3);
      }
      dctx.putImageData(diffData, 0, 0);
      stage.appendChild(diffCanvas);
    });
  }

  // B3-F17: Smart crop suggestion — edge-detect top subject and draw dashed rect
  {
    const cropBtn = document.createElement("button");
    cropBtn.id = "smart-crop-btn";
    cropBtn.className = "icon-btn text-btn";
    cropBtn.title = "Smart crop suggestion";
    cropBtn.textContent = "⊡";
    document.querySelector("#heat-btn")?.parentElement?.insertBefore(cropBtn, document.querySelector("#heat-btn")?.nextSibling ?? null);
    let cropCanvas: HTMLCanvasElement | null = null;
    cropBtn.addEventListener("click", () => {
      const stage = document.querySelector<HTMLElement>("#stage");
      const src = document.querySelector<HTMLCanvasElement>("#canvas-before");
      if (!stage || !src) return;
      if (cropCanvas) { cropCanvas.remove(); cropCanvas = null; cropBtn.classList.remove("active"); return; }
      cropBtn.classList.add("active");
      const W = src.width; const H = src.height;
      const scale = 32;
      const tw = Math.max(1, Math.round(W / scale)); const th = Math.max(1, Math.round(H / scale));
      const tmp = document.createElement("canvas"); tmp.width = tw; tmp.height = th;
      tmp.getContext("2d")!.drawImage(src, 0, 0, tw, th);
      const data = tmp.getContext("2d")!.getImageData(0, 0, tw, th).data;
      let minX = tw, minY = th, maxX = 0, maxY = 0;
      for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
        const i = (y * tw + x) * 4;
        const lum = (data[i] * 0.299 + data[i+1] * 0.587 + data[i+2] * 0.114) / 255;
        if (lum > 0.08 && lum < 0.92) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
      const pad = 1;
      minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
      maxX = Math.min(tw, maxX + pad); maxY = Math.min(th, maxY + pad);
      cropCanvas = document.createElement("canvas");
      cropCanvas.width = W; cropCanvas.height = H;
      cropCanvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:6;";
      const cctx = cropCanvas.getContext("2d")!;
      const rx = (minX / tw) * W; const ry = (minY / th) * H;
      const rw = ((maxX - minX) / tw) * W; const rh = ((maxY - minY) / th) * H;
      cctx.setLineDash([8, 4]);
      cctx.strokeStyle = "rgba(255,200,0,0.85)";
      cctx.lineWidth = 2;
      cctx.strokeRect(rx, ry, rw, rh);
      stage.appendChild(cropCanvas);
    });
  }

  // B3-F19: Save divider position on drag (always starts at 50% on new image load)
  {
    divider.addEventListener("pointerup", () => {
      const stageRect = stage.getBoundingClientRect();
      const divRect = divider.getBoundingClientRect();
      const ratio = (divRect.left + divRect.width / 2 - stageRect.left) / stageRect.width;
      try { localStorage.setItem("pluh_divider_ratio", String(Math.max(0.05, Math.min(0.95, ratio)))); } catch {}
    });
  }

  // B3-F25: Panel collapse animation — add collapse toggle to panel headers
  {
    document.querySelectorAll<HTMLElement>(".panel").forEach((panel) => {
      const header = panel.querySelector<HTMLElement>(".panel-header:first-of-type");
      if (!header) return;
      const btn = document.createElement("button");
      btn.className = "panel-collapse-btn";
      btn.title = "Collapse panel";
      btn.textContent = "−";
      header.style.display = "flex";
      header.style.alignItems = "center";
      header.appendChild(btn);
      btn.addEventListener("click", () => {
        const collapsed = panel.classList.toggle("collapsed");
        btn.textContent = collapsed ? "+" : "−";
        btn.title = collapsed ? "Expand panel" : "Collapse panel";
      });
    });
  }

  // B3-F26: Rich tooltips with keyboard shortcut badges
  {
    const richTooltip = document.createElement("div");
    richTooltip.className = "rich-tooltip";
    document.body.appendChild(richTooltip);
    const richMap: Record<string, { label: string; key?: string }> = {
      "auto-quality": { label: "Visually-identical quality search", key: "⌘A" },
      "heat-btn": { label: "Toggle change heatmap", key: "H" },
      "copy-btn": { label: "Copy compressed image", key: "⌘C" },
      "download-btn": { label: "Download compressed image", key: "⌘S" },
      "reset-view": { label: "Reset zoom & pan", key: "R" },
      "zoom-in": { label: "Zoom in", key: "+" },
      "zoom-out": { label: "Zoom out", key: "−" },
      "histogram-btn": { label: "Toggle RGB histogram", key: "I" },
      "scanline-btn": { label: "Toggle scanline overlay", key: "S" },
      "eyedropper-btn": { label: "Sample pixel color", key: "E" },
      "pixel-peeper-btn": { label: "16×16 pixel grid magnifier" },
      "diff-ghost-btn": { label: "Show changed pixels only" },
      "smart-crop-btn": { label: "Smart crop suggestion" },
      "undo-btn": { label: "Undo", key: "⌘Z" },
    };
    let richTimer = 0;
    document.querySelector(".editor")?.addEventListener("mouseover", (e) => {
      const btn = (e.target as Element).closest("button[id], [id].icon-btn");
      if (!btn) return;
      const id = (btn as HTMLElement).id;
      const info = richMap[id];
      if (!info) return;
      clearTimeout(richTimer);
      richTimer = window.setTimeout(() => {
        const rect = btn.getBoundingClientRect();
        richTooltip.innerHTML = `${info.label}${info.key ? ` <kbd>${info.key}</kbd>` : ""}`;
        richTooltip.style.left = `${rect.left + rect.width / 2 - 110}px`;
        richTooltip.style.top = `${rect.top - 46}px`;
        richTooltip.classList.add("visible");
      }, 400);
    });
    document.querySelector(".editor")?.addEventListener("mouseout", () => {
      clearTimeout(richTimer);
      richTooltip.classList.remove("visible");
    });
  }

  // B3-F27: Drag-to-reorder history bars
  {
    const histChart = document.querySelector<HTMLElement>("#history-chart");
    if (histChart) {
      let dragSrc = -1;
      histChart.addEventListener("dragstart", (e) => {
        const bar = (e.target as Element).closest<HTMLElement>(".hist-bar");
        if (!bar) return;
        dragSrc = Number(bar.dataset.i);
        bar.classList.add("dragging");
        (e as DragEvent).dataTransfer?.setData("text/plain", bar.dataset.i ?? "");
      });
      histChart.addEventListener("dragover", (e) => {
        e.preventDefault();
        const bar = (e.target as Element).closest<HTMLElement>(".hist-bar");
        document.querySelectorAll(".hist-bar.drag-over").forEach(b => b.classList.remove("drag-over"));
        if (bar && Number(bar.dataset.i) !== dragSrc) bar.classList.add("drag-over");
      });
      histChart.addEventListener("drop", (e) => {
        const bar = (e.target as Element).closest<HTMLElement>(".hist-bar");
        if (!bar) return;
        const destIdx = Number(bar.dataset.i);
        document.querySelectorAll(".hist-bar.dragging,.hist-bar.drag-over").forEach(b => b.classList.remove("dragging","drag-over"));
        if (dragSrc >= 0 && destIdx !== dragSrc) {
          history.reorder(dragSrc, destIdx);
          renderHistoryUI();
        }
        dragSrc = -1;
      });
      histChart.addEventListener("dragend", () => {
        document.querySelectorAll(".hist-bar.dragging,.hist-bar.drag-over").forEach(b => b.classList.remove("dragging","drag-over"));
      });
    }
  }
}

function computeAdaptiveAccent(bitmap: ImageBitmap) {
  const size = 16;
  const offscreen = document.createElement("canvas");
  offscreen.width = size;
  offscreen.height = size;
  const ctx = offscreen.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  let hueSum = 0;
  let satSum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
    if (s * 100 < 15) continue;
    let h = 0;
    if (max !== min) {
      if (max === r) h = ((g - b) / (max - min) + 6) % 6 * 60;
      else if (max === g) h = ((b - r) / (max - min) + 2) * 60;
      else h = ((r - g) / (max - min) + 4) * 60;
    }
    hueSum += h;
    satSum += s * 100;
    count++;
  }
  if (count > 0) {
    const avgHue = Math.round(hueSum / count);
    const avgSat = Math.max(60, Math.min(95, Math.round(satSum / count)));
    document.documentElement.style.setProperty("--adaptive-hue", String(avgHue));
    document.documentElement.style.setProperty("--adaptive-sat", `${avgSat}%`);
  }
}

function renderHistogramPanel() {
  const canvasAfter = document.querySelector<HTMLCanvasElement>("#canvas-after");
  if (!canvasAfter) return;
  const panel = document.createElement("div");
  panel.className = "histogram-panel";
  panel.id = "histogram-panel-el";
  const labels = ["R", "G", "B"];
  const channelColors = ["rgba(255,80,80,0.8)", "rgba(80,255,120,0.8)", "rgba(80,160,255,0.8)"];
  const canvases: HTMLCanvasElement[] = [];
  for (let ch = 0; ch < 3; ch++) {
    const c = document.createElement("canvas");
    c.width = 240;
    c.height = 80;
    c.style.marginBottom = "4px";
    panel.appendChild(c);
    canvases.push(c);
  }
  const labelRow = document.createElement("div");
  labelRow.className = "histogram-panel-labels";
  labels.forEach((l) => {
    const s = document.createElement("span");
    s.textContent = l;
    labelRow.appendChild(s);
  });
  panel.appendChild(labelRow);
  document.body.appendChild(panel);
  paintHistogramPanel(canvasAfter, canvases, channelColors);
}

function paintHistogramPanel(src: HTMLCanvasElement, canvases: HTMLCanvasElement[], colors: string[]) {
  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = 32;
  sampleCanvas.height = 32;
  const ctx = sampleCanvas.getContext("2d")!;
  ctx.drawImage(src, 0, 0, 32, 32);
  const data = ctx.getImageData(0, 0, 32, 32).data;
  const bins = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  for (let i = 0; i < data.length; i += 4) {
    bins[0][data[i]]++;
    bins[1][data[i + 1]]++;
    bins[2][data[i + 2]]++;
  }
  canvases.forEach((cv, ch) => {
    const cctx = cv.getContext("2d")!;
    cctx.clearRect(0, 0, cv.width, cv.height);
    const max = Math.max(...bins[ch]);
    if (max === 0) return;
    cctx.fillStyle = colors[ch];
    for (let i = 0; i < 256; i++) {
      const h = Math.round((bins[ch][i] / max) * cv.height);
      cctx.fillRect(Math.round((i / 256) * cv.width), cv.height - h, Math.max(1, cv.width / 256), h);
    }
  });
}


function replayReveal(el: HTMLElement) {
  el.classList.remove("reveal-in");
  void el.offsetWidth;
  el.classList.add("reveal-in");
}

function runScanSweep(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove("run");
  void el.offsetWidth;
  el.classList.add("run");
}

function bindAdvancedFieldListeners(container: HTMLElement) {
  container.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-adv]").forEach((el) => {
    el.addEventListener("change", () => {
      const key = el.dataset.adv!;
      const type = el.dataset.advType;
      state.advanced[key] = type === "boolean" ? (el as HTMLInputElement).checked : Number(el.value);
      runCompression();
    });
  });
}

let leftCompressionRunId = 0;

async function runLeftCompression() {
  if (!state.originalImageData || !state.originalBitmap) return;
  const runId = ++leftCompressionRunId;

  const canvasBefore = document.querySelector<HTMLCanvasElement>("#canvas-before");
  const originalSizeEl = document.querySelector<HTMLSpanElement>("#original-size");
  if (!canvasBefore) return;

  if (state.leftCodec === "original") {
    canvasBefore.width = state.originalBitmap.width;
    canvasBefore.height = state.originalBitmap.height;
    canvasBefore.getContext("2d")!.drawImage(state.originalBitmap, 0, 0);
    if (originalSizeEl) originalSizeEl.textContent = formatBytes(state.originalSize);
    return;
  }

  if (originalSizeEl) originalSizeEl.textContent = "compressing…";
  try {
    const { buffer, mimeType } = await compress(state.originalImageData, state.leftCodec, 75);
    if (runId !== leftCompressionRunId) return;
    const blob = new Blob([buffer], { type: mimeType });
    const bitmap = await createImageBitmap(blob);
    canvasBefore.width = state.originalBitmap.width;
    canvasBefore.height = state.originalBitmap.height;
    canvasBefore.getContext("2d")!.drawImage(bitmap, 0, 0, canvasBefore.width, canvasBefore.height);
    if (originalSizeEl) originalSizeEl.textContent = formatBytes(buffer.byteLength);
  } catch (err) {
    console.error("Left-side compression failed", err);
    if (originalSizeEl) originalSizeEl.textContent = "error";
  }
}


let compressionRunId = 0;

/** Source pixels after the user's resize / palette settings — what the encoder actually receives. */
async function buildWorking(): Promise<ImageData> {
  let working = state.originalImageData!;
  if (state.resize.enabled && (state.resize.width !== working.width || state.resize.height !== working.height)) {
    working = await applyResize(working, state.resize);
  }
  if (state.quantize.enabled) working = applyQuantize(working, state.quantize);
  return working;
}

async function runCompression(opts: { firstLoad?: boolean; dissolve?: boolean; skipHistory?: boolean } = {}) {
  if (!state.originalImageData) return;
  const runId = ++compressionRunId;
  const compStartTime = performance.now();

  const resultBadge = document.querySelector<HTMLDivElement>("#result-badge");
  const resultPct = document.querySelector<HTMLSpanElement>("#result-pct");
  const resultSize = document.querySelector<HTMLSpanElement>("#result-size");
  const downloadBtn = document.querySelector<HTMLButtonElement>("#download-btn");
  const downloadProgress = document.querySelector<HTMLDivElement>("#download-progress");
  const canvasAfter = document.querySelector<HTMLCanvasElement>("#canvas-after");
  const skeletonOverlay = document.querySelector<HTMLDivElement>("#skeleton-overlay");

  if (resultSize) resultSize.textContent = "compressing…";
  if (downloadBtn) downloadBtn.disabled = true;
  resultBadge?.classList.add("is-compressing");
  downloadProgress?.classList.add("visible");
  // Feature 16: waveform progress
  const waveformProgress = document.querySelector<HTMLElement>("#waveform-progress");
  waveformProgress?.classList.add("visible");

  // F27 (B2): compression wave scan line
  const reducedWave = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const vpElWave = document.querySelector<HTMLElement>("#viewport");
  if (vpElWave && !reducedWave) {
    const compressWave = document.createElement("div");
    compressWave.className = "compress-wave";
    compressWave.id = "compress-wave-el";
    vpElWave.appendChild(compressWave);
  }

  // The crush animation only appears when an encode is slow enough to notice, so quick slider drags stay calm.
  window.clearTimeout(crushTimer);
  crushTimer = window.setTimeout(() => crush?.start(state.originalSize), opts.firstLoad ? 0 : 350);

  const stopBusy = () => {
    window.clearTimeout(crushTimer);
    resultBadge?.classList.remove("is-compressing");
    downloadProgress?.classList.remove("visible");
    waveformProgress?.classList.remove("visible");
    skeletonOverlay?.classList.remove("visible");
    // F27 (B2): remove wave
    document.getElementById("compress-wave-el")?.remove();
  };

  try {
    const working = await buildWorking();
    if (runId !== compressionRunId) return;

    const { buffer, mimeType } = await compress(working, state.codec, state.quality, state.advanced);
    if (runId !== compressionRunId) return; // a newer compression started; drop this result

    state.compressedBuffer = buffer;
    state.compressedMimeType = mimeType;
    lastWorking = working;
    window.clearTimeout(crushTimer);
    void crush?.finish(buffer.byteLength);

    // One decimal place — rounding to a whole percent hides real differences
    // between codecs/settings that land within a point of each other.
    const pctReduced = Math.round((1 - buffer.byteLength / state.originalSize) * 1000) / 10;
    if (resultPct) {
      const liveDot = '<span class="live-dot"></span>';
      resultBadge?.classList.toggle("growth", pctReduced < 0);
      // Feature 15: speedometer animation
      const reduced2 = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!reduced2) {
        const startPct = prevPct;
        const endPct = pctReduced;
        const startTime = performance.now();
        const duration = 400;
        const animate = (now: number) => {
          const elapsed = Math.min(now - startTime, duration);
          const t = 1 - Math.pow(1 - elapsed / duration, 3);
          const current = startPct + (endPct - startPct) * t;
          const magnitude = Math.abs(current).toFixed(1);
          resultPct.innerHTML = (current >= 0 ? `↓${magnitude}%` : `↑${magnitude}%`) + liveDot;
          if (elapsed < duration) requestAnimationFrame(animate);
          else {
            const finalMagnitude = Math.abs(endPct).toFixed(1);
            resultPct.innerHTML = (endPct >= 0 ? `↓${finalMagnitude}%` : `↑${finalMagnitude}%`) + liveDot;
          }
        };
        requestAnimationFrame(animate);
      } else {
        const magnitude = Math.abs(pctReduced).toFixed(1);
        resultPct.innerHTML = (pctReduced >= 0 ? `↓${magnitude}%` : `↑${magnitude}%`) + liveDot;
      }
      prevPct = pctReduced;
    }
    if (resultSize) resultSize.textContent = formatBytes(buffer.byteLength);

    // B3-F20: Compression time badge
    {
      const compMs = Math.round(performance.now() - compStartTime);
      let timeBadge = document.querySelector<HTMLElement>(".comp-time-badge");
      if (!timeBadge) {
        timeBadge = document.createElement("span");
        timeBadge.className = "comp-time-badge";
        resultBadge?.appendChild(timeBadge);
      }
      timeBadge.textContent = `${compMs} ms`;
      timeBadge.classList.add("visible");
    }

    // B3-F29: Ticker animation on result-pct
    {
      const pct2El = document.querySelector<HTMLElement>("#result-pct");
      if (pct2El) {
        const dir = pctReduced >= prevPct ? "tick-up" : "tick-down";
        pct2El.classList.remove("tick-up", "tick-down");
        void pct2El.offsetWidth;
        pct2El.classList.add(dir);
        pct2El.addEventListener("animationend", () => pct2El.classList.remove("tick-up", "tick-down"), { once: true });
      }
    }

    // Feature 17: PSNR meter + B3-F21: Quality grade
    const psnrMeter = document.querySelector<HTMLElement>("#psnr-meter");
    if (psnrMeter && lastWorking) {
      decodeToImageData(buffer, mimeType).then((decoded) => {
        if (!lastWorking) return;
        const w = Math.min(lastWorking.width, decoded.width);
        const h = Math.min(lastWorking.height, decoded.height);
        let mse = 0;
        let count = 0;
        const step = w * h > 4096 ? 8 : 4;
        for (let i = 0; i < lastWorking.data.length && i < decoded.data.length; i += step) {
          const dr = lastWorking.data[i] - decoded.data[i];
          const dg = lastWorking.data[i + 1] - decoded.data[i + 1];
          const db = lastWorking.data[i + 2] - decoded.data[i + 2];
          mse += (dr * dr + dg * dg + db * db) / 3;
          count++;
        }
        const avgMse = count > 0 ? mse / count : 0;
        let dbVal = Infinity;
        if (avgMse === 0) {
          psnrMeter.textContent = "∞ dB";
          psnrMeter.style.color = "#5cf29a";
        } else {
          dbVal = 10 * Math.log10((255 * 255) / avgMse);
          psnrMeter.textContent = `${dbVal.toFixed(1)} dB`;
          psnrMeter.style.color = dbVal > 40 ? "#5cf29a" : dbVal > 35 ? "#ffd700" : "#ff8080";
        }
        // B3-F21: grade badge
        let gradeEl = document.querySelector<HTMLElement>(".quality-grade");
        if (!gradeEl) {
          gradeEl = document.createElement("span");
          gradeEl.className = "quality-grade";
          psnrMeter.insertAdjacentElement("afterend", gradeEl);
        }
        const db = dbVal;
        let grade = "D", gClass = "grade-d";
        if (db === Infinity || db > 48) { grade = "A+"; gClass = "grade-a-plus"; }
        else if (db > 42) { grade = "A"; gClass = "grade-a"; }
        else if (db > 36) { grade = "B"; gClass = "grade-b"; }
        else if (db > 30) { grade = "C"; gClass = "grade-c"; }
        gradeEl.textContent = grade;
        gradeEl.className = `quality-grade ${gClass}`;
      }).catch(() => {});
    }

    // B3-F22: Savings leaderboard toast (personal best)
    {
      const pct22 = Math.max(0, pctReduced);
      if (pct22 > 0) {
        try {
          const prevBest = parseFloat(localStorage.getItem("pluh_best_pct") ?? "0") || 0;
          if (pct22 > prevBest) {
            localStorage.setItem("pluh_best_pct", String(pct22));
            if (!opts.firstLoad && pct22 > 10) showToast(`🏆 New personal best: ↓${pct22.toFixed(1)}%!`, "bolt");
          }
        } catch {}
      }
    }
    if (resultBadge) {
      resultBadge.title = `Original ${formatBytes(state.originalSize)} → Compressed ${formatBytes(buffer.byteLength)}`;
    }
    if (downloadBtn) {
      downloadBtn.disabled = false;
      setGauge(downloadBtn, Math.max(0, pctReduced));
    }
    const blob = new Blob([buffer], { type: mimeType });
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);

    if (canvasAfter) {
      const bitmap = await createImageBitmap(blob);
      if (runId !== compressionRunId) return;
      if (opts.dissolve) {
        await pixelResolve(canvasAfter, bitmap, working.width, working.height);
      } else {
        canvasAfter.width = working.width;
        canvasAfter.height = working.height;
        canvasAfter.getContext("2d")!.drawImage(bitmap, 0, 0, canvasAfter.width, canvasAfter.height);
      }
      // After the first compression the canvas may have a new size (e.g. resize was applied).
      // Re-fit so the image is always correctly centered and scaled on mobile and desktop.
      if (opts.firstLoad) viewer.fitToViewport();
      // F7 (B2): negative-to-positive reveal on first compression
      if (opts.firstLoad && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        canvasAfter.style.filter = "invert(1) hue-rotate(180deg)";
        canvasAfter.style.transition = "";
        void canvasAfter.offsetWidth;
        canvasAfter.style.transition = "filter 0.4s ease";
        canvasAfter.style.filter = "";
        setTimeout(() => { canvasAfter.style.transition = ""; }, 450);
      }
      // F3 (B2): film grain reveal fades out after first compression
      if (opts.firstLoad && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const grainEl = document.createElement("div");
        grainEl.className = "film-grain-overlay";
        const canvasParent = canvasAfter.parentElement;
        if (canvasParent) {
          canvasParent.style.position = "relative";
          canvasParent.appendChild(grainEl);
          setTimeout(() => {
            grainEl.classList.add("fade-out");
            setTimeout(() => grainEl.remove(), 700);
          }, 300);
        }
      }
    }
    stopBusy();

    if (!opts.skipHistory) {
      const label = `${getCodec(state.codec).label} · ${state.quality}`;
      const last = history.attempts()[history.index];
      const encMs = Math.round(performance.now() - compStartTime);
      if (!last || last.label !== label || last.bytes !== buffer.byteLength) history.push(snapshot(), { label, bytes: buffer.byteLength, ms: encMs });
    }
    renderHistoryUI();
    if (heatOn) void paintHeat();

    // A one-time shine sweep on the badge when this beats the best ratio
    // seen so far for this image — a small "new record" celebration.
    if (state.bestPct === null || pctReduced > state.bestPct) {
      if (!opts.firstLoad && pctReduced > 20 && state.bestPct !== null) {
        // Feature 14: confetti burst
        const badge = document.querySelector<HTMLElement>("#result-badge");
        if (badge) launchConfetti(badge);
      }
      state.bestPct = pctReduced;
      if (!opts.firstLoad) {
        resultBadge?.classList.remove("shine-once");
        void resultBadge?.offsetWidth;
        resultBadge?.classList.add("shine-sweep", "shine-once");
      }
    }

    // Feature 12: update histogram if visible
    if (state.histogramVisible && canvasAfter) {
      const histCanvases = document.querySelectorAll<HTMLCanvasElement>(".histogram-panel canvas");
      if (histCanvases.length === 3) {
        paintHistogramPanel(canvasAfter, Array.from(histCanvases), [
          "rgba(255,80,80,0.8)", "rgba(80,255,120,0.8)", "rgba(80,160,255,0.8)"
        ]);
      }
    }

  } catch (err) {
    console.error("Compression failed", err);
    if (resultSize) resultSize.textContent = "error";
    crush?.hide();
    stopBusy();
  }
}

/* ---------- History / undo ---------- */

function applySnapshot(s: Snapshot) {
  state.codec = s.codec;
  state.quality = s.quality;
  state.advanced = structuredClone(s.advanced);
  state.resize = { ...s.resize };
  state.quantize = { ...s.quantize };
}

function restoreHistory(i: number) {
  const s = history.goto(i);
  if (!s) return;
  applySnapshot(s);
  renderEditor();
  runCompression({ skipHistory: true, dissolve: true });
}

function stepHistory(delta: number) {
  restoreHistory(history.index + delta);
}

function renderHistoryUI() {
  const container = document.querySelector<HTMLElement>("#history-chart");
  if (!container) return;
  renderHistoryChart(container, history.attempts(), history.index, state.originalSize, restoreHistory);
  const undo = document.querySelector<HTMLButtonElement>("#undo-btn");
  const redo = document.querySelector<HTMLButtonElement>("#redo-btn");
  if (undo) undo.disabled = history.index <= 0;
  if (redo) redo.disabled = history.index >= history.length - 1;
}

function bindUndo() {
  if (undoBound) return;
  undoBound = true;
  window.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
    if (!document.querySelector(".editor:not(.video-editor)")) return;
    if (e.target instanceof HTMLInputElement && e.target.type === "number") return;
    e.preventDefault();
    stepHistory(e.shiftKey ? 1 : -1);
  });
}

/* ---------- Heatmap ---------- */

async function paintHeat() {
  const canvas = document.querySelector<HTMLCanvasElement>("#canvas-heat");
  if (!canvas || !lastWorking || !state.compressedBuffer) return;
  const comp = await decodeToImageData(state.compressedBuffer, state.compressedMimeType);
  const map = buildHeatmap(lastWorking, comp);
  if (!map) return;
  canvas.width = map.width;
  canvas.height = map.height;
  canvas.getContext("2d")!.putImageData(map, 0, 0);
}

/* ---------- Smart tools: auto quality, fit-to-size, copy, presets ---------- */


function bindSmartTools() {
  const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

  const heatBtn = $<HTMLButtonElement>("#heat-btn");
  heatBtn.classList.toggle("active", heatOn);
  heatBtn.addEventListener("click", () => {
    heatOn = !heatOn;
    heatBtn.classList.toggle("active", heatOn);
    $("#canvas-heat").classList.toggle("on", heatOn);
    if (heatOn) void paintHeat();
  });

  $("#copy-btn").addEventListener("click", () => {
    if (state.compressedBuffer) void copyImageToClipboard(state.compressedBuffer, state.compressedMimeType);
  });

  const autoBtn = $<HTMLButtonElement>("#auto-quality");
  const fitBtn = $<HTMLButtonElement>("#fit-size");
  const busy = async (btn: HTMLButtonElement, run: (setLabel: (s: string) => void) => Promise<void>) => {
    const original = btn.innerHTML;
    autoBtn.disabled = fitBtn.disabled = true;
    try {
      await run((s) => (btn.textContent = s));
    } finally {
      btn.innerHTML = original;
      autoBtn.disabled = fitBtn.disabled = false;
    }
  };

  autoBtn.addEventListener("click", () =>
    busy(autoBtn, async (setLabel) => {
      if (getCodec(state.codec).isLevelBased) return showToast("OxiPNG is lossless — nothing to tune", "shield");
      const working = await buildWorking();
      const found = await searchQuality(working, state.codec, state.advanced, "psnr", 40, (s, t) => setLabel(`Searching ${s}/${t}…`));
      if (!found) return showToast("No quality reaches visual parity — try another codec", "close");
      state.quality = found.quality;
      $<HTMLInputElement>("#quality-slider").value = String(found.quality);
      $("#quality-value").textContent = String(found.quality);
      showToast(`Quality ${found.quality} — ${found.score === Infinity ? "identical" : `${found.score?.toFixed(1)} dB`}, ${fmtBytes(found.bytes)}`, "bolt");
      await runCompression({ dissolve: true });
    }),
  );

  fitBtn.addEventListener("click", () =>
    busy(fitBtn, async (setLabel) => {
      if (getCodec(state.codec).isLevelBased) return showToast("OxiPNG is lossless — resize or switch codec to hit a size", "shield");
      const kb = Math.max(1, Number($<HTMLInputElement>("#target-kb").value) || 200);
      const working = await buildWorking();
      const found = await searchQuality(working, state.codec, state.advanced, "size", kb * 1024, (s, t) => setLabel(`${s}/${t}…`));
      if (!found) return showToast(`Can't get under ${kb} KB at this size — try Resize`, "close");
      state.quality = found.quality;
      $<HTMLInputElement>("#quality-slider").value = String(found.quality);
      $("#quality-value").textContent = String(found.quality);
      showToast(`Fit: quality ${found.quality} → ${fmtBytes(found.bytes)}`, "check");
      await runCompression({ dissolve: true });
    }),
  );

  $("#undo-btn").addEventListener("click", () => stepHistory(-1));
  $("#redo-btn").addEventListener("click", () => stepHistory(1));
}
