// The AI model and how a picture goes through it.
// The model is Real-ESRGAN's realesr-general-x4v3 (BSD-3-Clause, see NOTICE), converted to ONNX by Rédiger. It makes
// every pixel into a 4 × 4 block with detail it has learnt from photographs. It runs here with ONNX Runtime Web: on the
// graphics card through WebGPU when the browser has it, otherwise on the processor through WebAssembly.
// A large picture goes through in overlapping tiles so memory stays small and the result can be drawn as it arrives.
import * as ort from "onnxruntime-web/webgpu";

export type Backend = "gpu" | "cpu";
const MODEL_URL = new URL("models/realesr-general-x4v3.onnx", document.baseURI).href;
const MODEL_SCALE = 4;
/** Context around each tile, in source pixels, so tiles meet without seams. */
const PAD = 12;

ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
ort.env.logLevel = "error";

let modelBytes: Promise<Uint8Array> | null = null;
let session: ort.InferenceSession | null = null;
let backend: Backend | null = null;

/** Downloads the model once, reporting progress from 0 to 1. */
export function fetchModel(onProgress?: (k: number) => void): Promise<Uint8Array> {
  modelBytes ??= (async () => {
    const res = await fetch(MODEL_URL);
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
    for (const p of parts) { all.set(p, o); o += p.length; }
    onProgress?.(1);
    return all;
  })().catch((e) => { modelBytes = null; throw e; });
  return modelBytes;
}

/** Starts the model on the graphics card if this browser can, else on the processor. */
export async function load(onProgress?: (k: number) => void, force?: Backend): Promise<Backend> {
  if (session && (!force || force === backend)) return backend!;
  const bytes = await fetchModel(onProgress);
  if (session) { await session.release().catch(() => {}); session = null; }
  if (force !== "cpu" && "gpu" in navigator) {
    try {
      session = await ort.InferenceSession.create(bytes, { executionProviders: ["webgpu"], graphOptimizationLevel: "all" });
      return (backend = "gpu");
    } catch { /* no usable adapter: fall through to the processor */ }
  }
  session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  return (backend = "cpu");
}
export const currentBackend = () => backend;

/** Whether this browser can hold a canvas of w × h (Safari stops at about 16.7 million pixels, Chrome much later). */
export function canvasFits(w: number, h: number): boolean {
  if (w > 32767 || h > 32767) return false;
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

export interface Progress { done: number; total: number; ms: number }

/**
 * Upscales `src` by `scale` (1 to 4) into `out`, which must already be sized to the result. Tiles are drawn into `out`
 * as they finish. Throws an AbortError when `signal` aborts.
 */
export async function upscale(src: ImageData, scale: number, out: HTMLCanvasElement, signal: AbortSignal, onTile: (p: Progress) => void): Promise<void> {
  if (!session) await load();
  const { width: w, height: h, data } = src;
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  let hasAlpha = false;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) { hasAlpha = true; break; }

  // Smaller tiles on the processor keep each step short, so the page stays responsive and Stop answers quickly.
  const T = backend === "gpu" ? 256 : 128;
  const tiles: [number, number, number, number][] = [];
  for (let y = 0; y < h; y += T) for (let x = 0; x < w; x += T) tiles.push([x, y, Math.min(T, w - x), Math.min(T, h - y)]);

  const t0 = performance.now();
  const k = scale / MODEL_SCALE;
  const tile = document.createElement("canvas"), tctx = tile.getContext("2d")!;
  for (let n = 0; n < tiles.length; n++) {
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");
    const [x0, y0, tw, th] = tiles[n];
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
    const res = await runTile(input, pw, ph);
    const ow = pw * MODEL_SCALE, oh = ph * MODEL_SCALE, oplane = ow * oh;
    const img = new ImageData(ow, oh), px8 = img.data;
    for (let i = 0, j = 0; i < oplane; i++, j += 4) {
      px8[j] = res[i] * 255 + 0.5; px8[j + 1] = res[i + oplane] * 255 + 0.5; px8[j + 2] = res[i + 2 * oplane] * 255 + 0.5;
      px8[j + 3] = 255;
    }
    if (hasAlpha) fillAlpha(px8, ow, oh, data, w, h, px, py);
    tile.width = ow; tile.height = oh;
    tctx.putImageData(img, 0, 0);
    // Only this tile's own area is drawn; its padding is there for the smoothing at its edges.
    ctx.save();
    ctx.beginPath();
    const cx0 = Math.round(x0 * scale), cy0 = Math.round(y0 * scale);
    ctx.rect(cx0, cy0, Math.round((x0 + tw) * scale) - cx0, Math.round((y0 + th) * scale) - cy0);
    ctx.clip();
    if (hasAlpha) ctx.clearRect(cx0, cy0, Math.round((x0 + tw) * scale) - cx0, Math.round((y0 + th) * scale) - cy0);
    ctx.drawImage(tile, px * scale, py * scale, ow * k, oh * k);
    ctx.restore();
    onTile({ done: n + 1, total: tiles.length, ms: performance.now() - t0 });
    // A breath between tiles so the page can paint the progress.
    await new Promise((r) => setTimeout(r, 0));
  }
  tile.width = tile.height = 0;
}

async function runTile(input: Float32Array, w: number, h: number): Promise<Float32Array> {
  const feed = new ort.Tensor("float32", input, [1, 3, h, w]);
  try {
    const r = await session!.run({ input: feed });
    const t = r.output;
    const out = (await t.getData()) as Float32Array;
    t.dispose();
    return out;
  } catch (e) {
    // A graphics card can fail mid-way (lost device, out of memory); the processor carries on from the same tile.
    if (backend !== "gpu") throw e;
    await load(undefined, "cpu");
    const r = await session!.run({ input: feed });
    return (await r.output.getData()) as Float32Array;
  }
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
