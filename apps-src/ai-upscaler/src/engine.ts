// The AI models and how a picture goes through them.
// Two Real-ESRGAN models (BSD-3-Clause, see NOTICE):
// - "plus", RealESRGAN_x4plus (scripts/convert-esrgan-plus.py): the large one, 16.7 million weights. Crisp, clean edges
//   and smooth surfaces, the look of a commercial AI upscaler, at about fourteen times the work. Ultra mode.
// - "general", realesr-general-x4v3 at its own default denoise blend (scripts/convert-esrgan.py): small and fast.
// Both are converted to ONNX with back-projection built in: the result is shrunk back to the original's size,
// compared and corrected, so fine texture the model can't read (a tight weave, say) stays as the original shows it
// instead of turning into invented stripes. "faithful" sets how strongly (1 faithful, 0 the model's own clean look).
// It runs with ONNX Runtime Web: on the graphics card through WebGPU when the browser has it, in half precision where the
// card supports that (about twice as fast), otherwise on the processor through WebAssembly.
// A large picture goes through in overlapping tiles so memory stays small and the result can be drawn as it arrives.
// 8× and 16× are two passes: 4× first, then the model again over that result.
import * as ort from "onnxruntime-web/webgpu";
import { creativePass, creativeTiles, type CreativeOpts } from "./creative";

export type Backend = "gpu" | "gpu16" | "cpu";
export type ModelName = "general" | "plus";
const FILES: Record<ModelName, string> = { general: "realesr-general-x4v3", plus: "realesrgan-x4plus" };
const MODEL = (m: ModelName, half: boolean) => {
  const f = `${FILES[m]}${half ? "-fp16" : ""}.onnx`;
  return new URL(`models/${f}?v=${__MODEL_VERSIONS__[f] ?? "0"}`, document.baseURI).href;
};
const MODEL_SCALE = 4;
/** Context around each tile, in source pixels, so tiles meet without seams. */
const PAD = 12;

ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
ort.env.logLevel = "error";

const bytes = new Map<string, Promise<Uint8Array>>();
let session: ort.InferenceSession | null = null;
let backend: Backend | null = null;
let loaded: ModelName | null = null;   // the model the session holds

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
export async function warmUp(m: ModelName) { const c = await choose(); return fetchModel(MODEL(m, c === "gpu16")); }

/** Starts the model, best first: half precision on the graphics card, full precision there, then the processor. */
export async function load(m: ModelName, onProgress?: (k: number) => void, force?: Backend): Promise<Backend> {
  if (session && loaded === m && (!force || force === backend)) return backend!;
  if (!force && backend && session) force = backend;   // a model change keeps the backend that already works
  if (session) { await session.release().catch(() => {}); session = null; }
  const order: Backend[] = force ? [force] : [await choose()];
  if (!force && order[0] === "gpu16") order.push("gpu");
  if (!force && order[0] !== "cpu") order.push("cpu");
  for (const b of order) {
    try {
      const buf = await fetchModel(MODEL(m, b === "gpu16"), onProgress);
      session = await ort.InferenceSession.create(buf, { executionProviders: [b === "cpu" ? "wasm" : "webgpu"], graphOptimizationLevel: "all" });
      loaded = m;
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
/** `ensemble`: each tile is also run mirrored and the two are averaged (Pro), which cancels the model's one-sided
 * mistakes for a cleaner, steadier result at twice the time. */
export interface Options { model: ModelName; faithful: number; fine: boolean; ensemble?: boolean; creative?: CreativeOpts }

/** Tiles for a w × h picture: bigger on the graphics card, where each step costs little to start. The large model's
 * inner layers at four times the size need far more memory, so its tiles are smaller. */
// Bigger tiles waste less work on their overlapping edges: the large model at 512 is about a fifth faster than at 256.
// Without half precision its working memory doubles, so it stays a little smaller there.
// A card that runs short of memory on a tile has it split into quarters and retried on the card (see `pass`), so a
// weaker card doesn't drop to the slow processor.
const tileSize = (m: ModelName) => (m === "plus" ? (backend === "cpu" ? 64 : backend === "gpu16" ? 512 : 384) : backend === "cpu" ? 128 : 512);
function tilesFor(w: number, h: number, m: ModelName) {
  const T = tileSize(m), t: [number, number, number, number][] = [];
  for (let y = 0; y < h; y += T) for (let x = 0; x < w; x += T) t.push([x, y, Math.min(T, w - x), Math.min(T, h - y)]);
  return t;
}
/** How many tiles a whole job takes (both passes for 8× and 16×), for the progress bar. */
export function countTiles(w: number, h: number, scale: number, opts: Pick<Options, "model" | "fine" | "creative">) {
  const f = opts.fine ? 2 : 1;
  return tilesFor(w * f, h * f, opts.model).length + (scale > 4 ? tilesFor(Math.round(w * scale / 4), Math.round(h * scale / 4), opts.model).length : 0)
    + (opts.creative ? creativeTiles(Math.round(w * scale), Math.round(h * scale)) : 0);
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
 * Upscales `src` by `scale` (2, 4, 8 or 16) into `out`, which must already be sized to the result. Tiles are drawn
 * into `out` as they finish. Throws an AbortError when `signal` aborts.
 */
export async function upscale(src: ImageData, scale: number, out: HTMLCanvasElement, opts: Options, signal: AbortSignal, onTile: (p: Progress) => void): Promise<void> {
  await load(opts.model);
  const t0 = performance.now();
  const total = countTiles(src.width, src.height, scale, opts);
  let n = 0;
  const tick = (pass: number, passes: number) => onTile({ done: ++n, total, ms: performance.now() - t0, pass, passes });
  const f = opts.fine ? 2 : 1;
  const base = opts.fine ? enlarge2(src) : src;
  const passes = (scale > 4 ? 2 : 1) + (opts.creative ? 1 : 0);
  if (scale <= 4) await pass(base, scale / f, out, opts, signal, () => tick(1, passes));
  else await twoPass(src, base, f, scale, out, opts, signal, (p) => tick(p, passes));
  // Creative: the enlarged result is then redrawn by the image model.
  if (opts.creative) await creativePass(out, opts.creative, signal, () => tick(passes, passes));
}

async function twoPass(src: ImageData, base: ImageData, f: number, scale: number, out: HTMLCanvasElement, opts: Options, signal: AbortSignal, tick: (pass: number) => void) {
  // 8× and 16×: the 4× result is drawn into the window first, then enlarged again by the model.
  const mid = document.createElement("canvas");
  mid.width = src.width * 4; mid.height = src.height * 4;
  try {
    const g = out.getContext("2d")!;
    await pass(base, 4 / f, mid, opts, signal, () => tick(1));
    g.imageSmoothingQuality = "high";
    g.drawImage(mid, 0, 0, out.width, out.height);
    // The second pass enlarges 4× like the first, so it starts from the first result brought to a quarter of the final
    // size (2× for 8×; 16× uses the 4× result as it is) rather than enlarging 4× and throwing three quarters away.
    const k2 = scale / 4, iw = Math.round(src.width * k2), ih = Math.round(src.height * k2);
    let px: ImageData;
    if (iw >= mid.width) px = mid.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, mid.width, mid.height);
    else {
      const small = document.createElement("canvas");
      small.width = iw; small.height = ih;
      const sg = small.getContext("2d", { willReadFrequently: true })!;
      sg.imageSmoothingEnabled = true; sg.imageSmoothingQuality = "high";
      sg.drawImage(mid, 0, 0, iw, ih);
      px = sg.getImageData(0, 0, iw, ih);
      small.width = small.height = 0;
    }
    mid.width = mid.height = 0;
    await pass(px, out.width / px.width, out, opts, signal, () => tick(2));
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
  // The large model looks further across the picture, so its tiles get more context, and each one fades in over the
  // last few pixels of its neighbours so no step shows where they meet.
  const pad = opts.model === "plus" ? 24 : PAD, fade = opts.model === "plus" ? 8 : 0;
  const doTile = async (x0: number, y0: number, tw: number, th: number): Promise<void> => {
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");
    const px = Math.max(0, x0 - pad), py = Math.max(0, y0 - pad);
    const pw = Math.min(w, x0 + tw + pad) - px, ph = Math.min(h, y0 + th + pad) - py;

    // Planar RGB, 0 to 1, as the model takes it.
    const plane = pw * ph, input = new Float32Array(3 * plane);
    for (let yy = 0; yy < ph; yy++) {
      let s = ((py + yy) * w + px) * 4, d = yy * pw;
      for (let xx = 0; xx < pw; xx++, s += 4, d++) {
        input[d] = data[s] / 255; input[d + plane] = data[s + 1] / 255; input[d + 2 * plane] = data[s + 2] / 255;
      }
    }
    let res: Float32Array | Uint16Array, mir: Float32Array | Uint16Array | null = null;
    try {
      res = await runTile(input, pw, ph, faithful, opts.model, tw * th > SPLIT_MIN);
      if (opts.ensemble) {
        // The same tile mirrored left to right; its result is mirrored back when the two are averaged below.
        for (let c = 0; c < 3; c++) for (let yy = 0; yy < ph; yy++) input.subarray(c * plane + yy * pw, c * plane + (yy + 1) * pw).reverse();
        mir = await runTile(input, pw, ph, faithful, opts.model, tw * th > SPLIT_MIN);
      }
    }
    catch (e) {
      if (!(e instanceof TooBig)) throw e;
      // Out of graphics memory on a big tile: the same area again in four smaller tiles.
      const hw = Math.ceil(tw / 2), hh = Math.ceil(th / 2);
      for (const [sx, sy, sw, sh] of [[x0, y0, hw, hh], [x0 + hw, y0, tw - hw, hh], [x0, y0 + hh, hw, th - hh], [x0 + hw, y0 + hh, tw - hw, th - hh]])
        if (sw > 0 && sh > 0) await doTile(sx, sy, sw, sh);
      return;
    }
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");   // stopped while this tile ran: don't draw it
    const ow = pw * MODEL_SCALE, oh = ph * MODEL_SCALE, oplane = ow * oh;
    const img = new ImageData(ow, oh), px8 = img.data;
    if (mir) {
      const v = toFloat(res), m = toFloat(mir);
      for (let y = 0, i = 0; y < oh; y++) {
        const row = y * ow + ow - 1;
        for (let x = 0; x < ow; x++, i++) {
          const j = row - x;
          px8[i * 4] = (v[i] + m[j]) * 127.5 + 0.5; px8[i * 4 + 1] = (v[i + oplane] + m[j + oplane]) * 127.5 + 0.5;
          px8[i * 4 + 2] = (v[i + 2 * oplane] + m[j + 2 * oplane]) * 127.5 + 0.5; px8[i * 4 + 3] = 255;
        }
      }
    } else if (res instanceof Uint16Array) {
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
    const fl = x0 > 0 ? Math.min(fade, x0 - px) : 0, ft = y0 > 0 ? Math.min(fade, y0 - py) : 0;
    if (fl || ft) {
      // Fade in across the overlap: alpha 0 to 1 over the last `fade` pixels of the tiles to the left and above.
      tctx.globalCompositeOperation = "destination-in";
      if (fl) {
        const a = (x0 - fl - px) * MODEL_SCALE, b = (x0 - px) * MODEL_SCALE, g = tctx.createLinearGradient(a, 0, b, 0);
        g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "#000"); tctx.fillStyle = g; tctx.fillRect(0, 0, ow, oh);
      }
      if (ft) {
        const a = (y0 - ft - py) * MODEL_SCALE, b = (y0 - py) * MODEL_SCALE, g = tctx.createLinearGradient(0, a, 0, b);
        g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "#000"); tctx.fillStyle = g; tctx.fillRect(0, 0, ow, oh);
      }
      tctx.globalCompositeOperation = "source-over";
    }
    // Only this tile's own area (and its fade) is drawn; the rest of its padding is there for the model's context.
    const cx0 = Math.round(x0 * scale), cy0 = Math.round(y0 * scale);
    const cw = Math.round((x0 + tw) * scale) - cx0, ch = Math.round((y0 + th) * scale) - cy0;
    const bx = Math.round((x0 - fl) * scale), by = Math.round((y0 - ft) * scale);
    ctx.save();
    ctx.beginPath(); ctx.rect(bx, by, cx0 + cw - bx, cy0 + ch - by); ctx.clip();
    ctx.clearRect(cx0, cy0, cw, ch);
    ctx.drawImage(tile, px * scale, py * scale, ow * k, oh * k);
    ctx.restore();
  };
  for (const [x0, y0, tw, th] of tilesFor(w, h, opts.model)) {
    await doTile(x0, y0, tw, th);
    onTile();
    // A breath now and then so the page can paint the progress and answer Stop. Not while the tab is hidden: browsers
    // hold background timers back to about once a second, which would make a long job many times slower, and there
    // is nothing to paint.
    if (!document.hidden && performance.now() - breath > 60) { await new Promise((r) => setTimeout(r, 0)); breath = performance.now(); }
  }
  tile.width = tile.height = 0;
}

/** Thrown for a big tile that failed on the graphics card, so it is split rather than moved to the processor. */
class TooBig extends Error {}
const SPLIT_MIN = 400 * 400;   // tiles bigger than this are split on failure; smaller ones fall back in precision
async function runTile(input: Float32Array, w: number, h: number, faithful: ort.Tensor, m: ModelName, splittable = false): Promise<Float32Array | Uint16Array> {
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
    if (splittable) throw new TooBig(String(e));
    await load(m, undefined, backend === "gpu16" ? "gpu" : "cpu");
    return runTile(input, w, h, faithful, m);
  }
}

let flut: Float32Array | null = null;
/** A result as plain numbers, whether it came back in half or full precision. */
function toFloat(r: Float32Array | Uint16Array): Float32Array {
  if (r instanceof Float32Array) return r;
  if (!flut) {
    flut = new Float32Array(65536);
    for (let b = 0; b < 65536; b++) {
      const s = b & 0x8000 ? -1 : 1, e = (b >> 10) & 0x1f, m = b & 0x3ff;
      flut[b] = e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? 0 : s * 65504) : s * (1 + m / 1024) * 2 ** (e - 15);
    }
  }
  const o = new Float32Array(r.length);
  for (let i = 0; i < r.length; i++) o[i] = flut[r[i]];
  return o;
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
