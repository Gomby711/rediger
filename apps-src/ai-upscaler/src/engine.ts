// The AI model and how a picture goes through it.
// The model is Real-ESRGAN's general model (BSD-3-Clause, see NOTICE) at its own default denoise blend, converted to
// ONNX by scripts/convert-esrgan.py with back-projection built in: the result is shrunk back to the original's size,
// compared and corrected, so fine texture the model can't read (a tight weave, say) stays as the original shows it
// instead of turning into invented stripes. "faithful" sets how strongly (1 faithful, 0 the model's own clean look).
// It runs with ONNX Runtime Web: on the graphics card through WebGPU when the browser has it, in half precision where the
// card supports that (about twice as fast), otherwise on the processor through WebAssembly.
// A large picture goes through in overlapping tiles so memory stays small and the result can be drawn as it arrives.
// 8× and 16× are two passes: 4× first, then the model again over that result.
import * as ort from "onnxruntime-web/webgpu";

export type Backend = "gpu" | "gpu16" | "cpu";
const MODEL = (half: boolean) => new URL(`models/realesr-general-x4v3${half ? "-fp16" : ""}.onnx`, document.baseURI).href;
const MODEL_SCALE = 4;
/** Context around each tile, in source pixels, so tiles meet without seams. */
const PAD = 12;

ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
ort.env.logLevel = "error";

const bytes = new Map<string, Promise<Uint8Array>>();
let session: ort.InferenceSession | null = null;
let backend: Backend | null = null;

/** Downloads a model file once, reporting progress from 0 to 1. */
function fetchModel(url: string, onProgress?: (k: number) => void): Promise<Uint8Array> {
  let p = bytes.get(url);
  if (p) return p;
  p = (async () => {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(`The AI model couldn't be loaded (${res.status})`);
    const total = +(res.headers.get("content-length") ?? 0);
    const reader = res.body.getReader(), parts: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
      if (total) onProgress?.(Math.min(1, got / total));
    }
    const all = new Uint8Array(got);
    let o = 0;
    for (const q of parts) { all.set(q, o); o += q.length; }
    onProgress?.(1);
    return all;
  })().catch((e) => { bytes.delete(url); throw e; });
  bytes.set(url, p);
  return p;
}

/** Which model this browser will run, decided once: half precision needs WebGPU with shader-f16. */
let plan: Promise<"gpu16" | "gpu" | "cpu"> | null = null;
function choose() {
  plan ??= (async () => {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
    if (!gpu) return "cpu" as const;
    try {
      const a = await gpu.requestAdapter();
      if (!a) return "cpu" as const;
      return a.features.has("shader-f16") ? ("gpu16" as const) : ("gpu" as const);
    } catch { return "cpu" as const; }
  })();
  return plan;
}

/** Starts downloading the model this browser will use, so Upscale can begin at once. */
export async function warmUp() { const c = await choose(); return fetchModel(MODEL(c === "gpu16")); }

/** Starts the model, best first: half precision on the graphics card, full precision there, then the processor. */
export async function load(onProgress?: (k: number) => void, force?: Backend): Promise<Backend> {
  if (session && (!force || force === backend)) return backend!;
  if (session) { await session.release().catch(() => {}); session = null; }
  const order: Backend[] = force ? [force] : [await choose()];
  if (!force && order[0] === "gpu16") order.push("gpu");
  if (!force && order[0] !== "cpu") order.push("cpu");
  for (const b of order) {
    try {
      const buf = await fetchModel(MODEL(b === "gpu16"), onProgress);
      session = await ort.InferenceSession.create(buf, { executionProviders: [b === "cpu" ? "wasm" : "webgpu"], graphOptimizationLevel: "all" });
      return (backend = b);
    } catch (e) { if (b === "cpu") throw e; }
  }
  throw new Error("The AI model couldn't start in this browser");
}
export const currentBackend = () => backend;

/** Whether this browser can hold a canvas of w × h (Safari stops at about 16.7 million pixels, Chrome near 268 million). */
export function canvasFits(w: number, h: number): boolean {
  if (w > 32767 || h > 32767 || w * h > 268_000_000) return false;
  try {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    if (!g) return false;
    g.fillStyle = "#fff"; g.fillRect(w - 1, h - 1, 1, 1);
    const ok = g.getImageData(w - 1, h - 1, 1, 1).data[3] === 255;
    c.width = c.height = 0;
    return ok;
  } catch { return false; }
}

export interface Progress { done: number; total: number; ms: number; pass: number; passes: number }
/** faithful: back-projection strength (0 to 1). fine: enlarge 2× smoothly before the model, so texture finer than a
 * pixel (a tight weave, say) reaches the model at a size it can read instead of being turned into stripes; 4× the work. */
export interface Options { faithful: number; fine: boolean }

/** Tiles for a w × h picture: bigger on the graphics card, where each step costs little to start. */
const tileSize = () => (backend === "cpu" ? 128 : 512);
function tilesFor(w: number, h: number) {
  const T = tileSize(), t: [number, number, number, number][] = [];
  for (let y = 0; y < h; y += T) for (let x = 0; x < w; x += T) t.push([x, y, Math.min(T, w - x), Math.min(T, h - y)]);
  return t;
}
/** How many tiles a whole job takes (both passes for 8× and 16×), for the progress bar. */
export function countTiles(w: number, h: number, scale: number, fine = false) {
  const f = fine ? 2 : 1;
  return tilesFor(w * f, h * f).length + (scale > 4 ? tilesFor(w * 4, h * 4).length : 0);
}

/** A smooth 2× enlargement, done by the browser's own high-quality resampling. */
function enlarge2(src: ImageData): ImageData {
  const a = document.createElement("canvas"), b = document.createElement("canvas");
  a.width = src.width; a.height = src.height; a.getContext("2d")!.putImageData(src, 0, 0);
  b.width = src.width * 2; b.height = src.height * 2;
  const g = b.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(a, 0, 0, b.width, b.height);
  const out = g.getImageData(0, 0, b.width, b.height);
  a.width = a.height = b.width = b.height = 0;
  return out;
}

/**
 * Upscales `src` by `scale` (2, 3, 4, 8 or 16) into `out`, which must already be sized to the result. Tiles are drawn
 * into `out` as they finish. Throws an AbortError when `signal` aborts.
 */
export async function upscale(src: ImageData, scale: number, out: HTMLCanvasElement, opts: Options, signal: AbortSignal, onTile: (p: Progress) => void): Promise<void> {
  if (!session) await load();
  const t0 = performance.now();
  const total = countTiles(src.width, src.height, scale, opts.fine);
  let n = 0;
  const tick = (pass: number, passes: number) => onTile({ done: ++n, total, ms: performance.now() - t0, pass, passes });
  const f = opts.fine ? 2 : 1;
  const base = opts.fine ? enlarge2(src) : src;
  if (scale <= 4) { await pass(base, scale / f, out, opts, signal, () => tick(1, 1)); return; }
  // 8× and 16×: the 4× result is drawn into the window first, then enlarged again by the model.
  const mid = document.createElement("canvas");
  mid.width = src.width * 4; mid.height = src.height * 4;
  try {
    const g = out.getContext("2d")!;
    await pass(base, 4 / f, mid, opts, signal, () => { tick(1, 2); });
    g.imageSmoothingQuality = "high";
    g.drawImage(mid, 0, 0, out.width, out.height);
    const px = mid.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, mid.width, mid.height);
    mid.width = mid.height = 0;
    await pass(px, scale / 4, out, opts, signal, () => tick(2, 2));
  } finally { mid.width = mid.height = 0; }
}

async function pass(src: ImageData, scale: number, out: HTMLCanvasElement, opts: Options, signal: AbortSignal, onTile: () => void) {
  const { width: w, height: h, data } = src;
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  let hasAlpha = false;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) { hasAlpha = true; break; }
  const faithful = new ort.Tensor("float32", new Float32Array([opts.faithful]), [1]);
  const k = scale / MODEL_SCALE;
  const tile = document.createElement("canvas"), tctx = tile.getContext("2d")!;
  let breath = performance.now();
  for (const [x0, y0, tw, th] of tilesFor(w, h)) {
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");
    const px = Math.max(0, x0 - PAD), py = Math.max(0, y0 - PAD);
    const pw = Math.min(w, x0 + tw + PAD) - px, ph = Math.min(h, y0 + th + PAD) - py;

    // Planar RGB, 0 to 1, as the model takes it.
    const plane = pw * ph, input = new Float32Array(3 * plane);
    for (let yy = 0; yy < ph; yy++) {
      let s = ((py + yy) * w + px) * 4, d = yy * pw;
      for (let xx = 0; xx < pw; xx++, s += 4, d++) {
        input[d] = data[s] / 255; input[d + plane] = data[s + 1] / 255; input[d + 2 * plane] = data[s + 2] / 255;
      }
    }
    const res = await runTile(input, pw, ph, faithful);
    const ow = pw * MODEL_SCALE, oh = ph * MODEL_SCALE, oplane = ow * oh;
    const img = new ImageData(ow, oh), px8 = img.data;
    if (res instanceof Uint16Array) {
      // Half-precision results are turned into bytes through a table of every possible value.
      const L = halfToByte();
      for (let i = 0, j = 0; i < oplane; i++, j += 4) {
        px8[j] = L[res[i]]; px8[j + 1] = L[res[i + oplane]]; px8[j + 2] = L[res[i + 2 * oplane]]; px8[j + 3] = 255;
      }
    } else {
      for (let i = 0, j = 0; i < oplane; i++, j += 4) {
        px8[j] = res[i] * 255 + 0.5; px8[j + 1] = res[i + oplane] * 255 + 0.5; px8[j + 2] = res[i + 2 * oplane] * 255 + 0.5; px8[j + 3] = 255;
      }
    }
    if (hasAlpha) fillAlpha(px8, ow, oh, data, w, h, px, py);
    tile.width = ow; tile.height = oh;
    tctx.putImageData(img, 0, 0);
    // Only this tile's own area is drawn; its padding is there for the smoothing at its edges.
    const cx0 = Math.round(x0 * scale), cy0 = Math.round(y0 * scale);
    const cw = Math.round((x0 + tw) * scale) - cx0, ch = Math.round((y0 + th) * scale) - cy0;
    ctx.save();
    ctx.beginPath(); ctx.rect(cx0, cy0, cw, ch); ctx.clip();
    ctx.clearRect(cx0, cy0, cw, ch);
    ctx.drawImage(tile, px * scale, py * scale, ow * k, oh * k);
    ctx.restore();
    onTile();
    // A breath now and then so the page can paint the progress and answer Stop.
    if (performance.now() - breath > 60) { await new Promise((r) => setTimeout(r, 0)); breath = performance.now(); }
  }
  tile.width = tile.height = 0;
}

async function runTile(input: Float32Array, w: number, h: number, faithful: ort.Tensor): Promise<Float32Array | Uint16Array> {
  const feed = { input: new ort.Tensor("float32", input, [1, 3, h, w]), faithful };
  try {
    const r = await session!.run(feed);
    const t = r.output, d = await t.getData();
    // float16 arrives as Float16Array where the browser has one, else as raw Uint16Array bits; both are read as bits.
    const out = t.type === "float16" ? new Uint16Array((d as Uint16Array).buffer, (d as Uint16Array).byteOffset, (d as Uint16Array).length) : (d as Float32Array);
    t.dispose();
    return out;
  } catch (e) {
    // A graphics card can fail mid-way (lost device, out of memory): half precision falls back to full, then to the
    // processor, carrying on from the same tile.
    if (backend === "cpu") throw e;
    await load(undefined, backend === "gpu16" ? "gpu" : "cpu");
    return runTile(input, w, h, faithful);
  }
}

let lut: Uint8Array | null = null;
/** Every half-precision bit pattern, as a pixel byte (0 to 1 → 0 to 255, clipped). */
function halfToByte() {
  if (lut) return lut;
  lut = new Uint8Array(65536);
  for (let b = 0; b < 65536; b++) {
    const s = b & 0x8000 ? -1 : 1, e = (b >> 10) & 0x1f, m = b & 0x3ff;
    const v = e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? 0 : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
    lut[b] = Math.max(0, Math.min(255, Math.floor(v * 255 + 0.5)));
  }
  return lut;
}

/** Transparency isn't part of the model, so it is enlarged smoothly from the original. */
function fillAlpha(dst: Uint8ClampedArray, ow: number, oh: number, src: Uint8ClampedArray, w: number, h: number, px: number, py: number) {
  for (let y = 0; y < oh; y++) {
    const sy = Math.min(h - 1, Math.max(0, py + (y + 0.5) / MODEL_SCALE - 0.5));
    const y0 = Math.floor(sy), y1 = Math.min(h - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < ow; x++) {
      const sx = Math.min(w - 1, Math.max(0, px + (x + 0.5) / MODEL_SCALE - 0.5));
      const x0 = Math.floor(sx), x1 = Math.min(w - 1, x0 + 1), fx = sx - x0;
      const a = src[(y0 * w + x0) * 4 + 3] * (1 - fx) + src[(y0 * w + x1) * 4 + 3] * fx;
      const b = src[(y1 * w + x0) * 4 + 3] * (1 - fx) + src[(y1 * w + x1) * 4 + 3] * fx;
      dst[(y * ow + x) * 4 + 3] = a * (1 - fy) + b * fy;
    }
  }
}
