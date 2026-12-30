// The AI models and how a picture goes through them.
// Three models (see NOTICE), two of the Real-ESRGAN family:
// - "plus", RealESRGAN_x4plus (scripts/convert-esrgan-plus.py): the large one, 16.7 million weights. Crisp, clean edges
//   and smooth surfaces, the look of a commercial AI upscaler, at about fourteen times the work. Ultra mode.
// - "photo", 4xNomos2_hq_mosr by Philip Hofmann (CC BY 4.0, scripts/convert-mosr.py): a newer network trained on real
//   photos, which draws clean, believable fine texture rather than grit. Every tile reads a whole window of the picture,
//   up to 512 × 512 pixels. Pro mode.
// - "general", realesr-general-x4v3 at its own default denoise blend (scripts/convert-esrgan.py): small and fast.
// The Real-ESRGAN two are converted to ONNX with back-projection built in: the result is shrunk back to the original's size,
// compared and corrected, so fine texture the model can't read (a tight weave, say) stays as the original shows it
// instead of turning into invented stripes. "faithful" sets how strongly (1 faithful, 0 the model's own clean look).
// The app now runs the models at 0 and back-projects afterwards with `settle` (see backProject): fully, but blurred
// over a few pixels, so the original's shading returns without its JPEG blocks and noise.
// It runs with ONNX Runtime Web: on the graphics card through WebGPU when the browser has it, in half precision where the
// card supports that (about twice as fast), otherwise on the processor through WebAssembly.
// A large picture goes through in overlapping tiles so memory stays small and the result can be drawn as it arrives.
// The graphics card works on the next tile while the processor finishes the last one.
// 8× and 16× are two passes: 4× first, then the model again over that result.
import * as ort from "onnxruntime-web/webgpu";
import { creativePass, creativeTiles, type CreativeOpts } from "./creative";

export type Backend = "gpu" | "gpu16" | "cpu";
export type ModelName = "general" | "plus" | "photo";
const FILES: Record<ModelName, string> = { general: "realesr-general-x4v3", plus: "realesrgan-x4plus", photo: "photo3-x4" };
/** Models whose tiles each read a whole window of the picture, up to this size (the picture itself where it is
 * smaller), never one padded out: the photo model sets its brightness and contrast from its whole window. Its file takes
 * any size, and its session is made for the window's, which runs as fast as a model built for one size. Every pixel
 * costs the same at 512 as at 256, but 512 wastes far less on overlaps. A graphics card that can't hold 512 gets 256. */
const FIXED: Partial<Record<ModelName, number>> = { photo: 512 };
const FIXED_MIN = 256;
let fixedCap = 0;   // the smaller window, once a card couldn't hold the full one
const winOf = (m: ModelName) => (FIXED[m] ? fixedCap || FIXED[m]! : 0);
/** A fixed model's window along a side of n pixels: as few windows as fit under the cap, all the same size and just big
 * enough to cover the side between them, so none is mostly spent on pixels its neighbour already did. */
function winFor(n: number, m: ModelName) {
  const M = winOf(m);
  if (n <= M) return n;
  const k = Math.ceil((n - 2 * FIXED_PAD) / (M - 2 * FIXED_PAD));
  return Math.ceil((n + 2 * (k - 1) * FIXED_PAD) / k);
}
/** The window size [height, width] the current pass needs a fixed model's session made for; null outside a pass. */
let fixedDims: [number, number] | null = null;
/** Surroundings for a fixed-size model's tiles. Wider surroundings didn't bring its result closer to one made with very
 * wide ones (the model sets its brightness and contrast from its whole window, so tiles differ a little however wide
 * they overlap), but cost a third more tiles. */
const FIXED_PAD = 16;
/** The two large models share one network shape, so they share tile sizes and surroundings. */
const large = (m: ModelName) => m !== "general";
/** The model files are served from Hugging Face rather than the site, so the site's own data allowance isn't spent on
 * them. Pinned to one upload (a commit), so the files can never change under the app; a new model means a new commit
 * there and a new id here. The same files are kept in the repository under models/. */
const MODEL_HOST = "https://huggingface.co/Gomby711/rediger-upscaler-models/resolve/779e798f9bf80ec5ee19ddb6ea569e5ca003d81a";
/** A model added later sits in a later upload. */
/** Pro's model comes straight from this repository through a free CDN (files of up to 20 MB), pinned to the commit that
 * added it. */
const PHOTO_HOST = "https://cdn.jsdelivr.net/gh/Gomby711/rediger@509783cd5bcc60a4030b9604847aaf597c84c084/apps-src/ai-upscaler/models";
/** A model's address; a model kept in parts would have their addresses separated by spaces. */
const MODEL = (m: ModelName, half: boolean) => {
  const f = `${FILES[m]}${half ? "-fp16" : ""}.onnx`;
  if (m === "photo") return `${PHOTO_HOST}/${f}`;
  return `${MODEL_HOST}/${f}`;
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
let loadedDims = "";                   // and the window size it was made for (fixed models)
const worked: Partial<Record<ModelName, Backend>> = {};

/** Downloads a model file once, reporting progress from 0 to 1 to everyone waiting on it (a download the page began
 * early is joined, not restarted). A finished download is kept in the browser's storage, so a slow connection pays
 * for it only once. */
const listeners = new Map<string, Set<(k: number) => void>>();
const progressOf = new Map<string, number>();
const STORE = "rediger-models-v1";
async function fromStore(u: string): Promise<Uint8Array | null> {
  try { const r = await (await caches.open(STORE)).match(u); return r ? new Uint8Array(await r.arrayBuffer()) : null; } catch { return null; }
}
function toStore(u: string, b: Uint8Array) {
  void caches.open(STORE).then((c) => c.put(u, new Response(b as BlobPart))).catch(() => {});
}
/** Each file's real size: a compressed reply gives only its compressed length, which would end the progress early. */
const SIZE: Record<string, number> = {
  "photo3-x4-fp16.onnx": 8781294, "photo3-x4.onnx": 17290184,
  "realesr-general-x4v3-fp16.onnx": 2433140, "realesr-general-x4v3.onnx": 4859688,
  "realesrgan-x4plus-fp16.onnx": 33489908, "realesrgan-x4plus.onnx": 66886351,
};
/** How long a download may receive nothing at all before it counts as failed. */
const STALL_MS = 60000;
function fetchModel(url: string, onProgress?: (k: number) => void): Promise<Uint8Array> {
  if (onProgress) {
    let set = listeners.get(url);
    if (!set) listeners.set(url, (set = new Set()));
    set.add(onProgress);
    const k = progressOf.get(url);
    if (k !== undefined) onProgress(k);
  }
  const tell = (k: number) => { progressOf.set(url, k); listeners.get(url)?.forEach((f) => f(k)); };
  let p = bytes.get(url);
  if (p) return p;
  p = (async () => {
    const urls = url.split(" "), parts: Uint8Array[] = [];
    let got = 0;
    for (let k = 0; k < urls.length; k++) {
      const kept = await fromStore(urls[k]);
      if (kept) { parts.push(kept); got += kept.length; tell((k + 1) / urls.length); continue; }
      const ctl = new AbortController();
      let timer = window.setTimeout(() => ctl.abort(), STALL_MS);
      try {
        const res = await fetch(urls[k], { signal: ctl.signal });
        if (!res.ok || !res.body) throw new Error(`The AI model couldn't be loaded (${res.status})`);
        const total = SIZE[urls[k]!.split("/").pop()!] ?? +(res.headers.get("content-length") ?? 0), reader = res.body.getReader(), mine: Uint8Array[] = [];
        let n = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          clearTimeout(timer); timer = window.setTimeout(() => ctl.abort(), STALL_MS);
          mine.push(value); n += value.length;
          if (total) tell(Math.min(0.99, (k + Math.min(1, n / total)) / urls.length));
        }
        const one = new Uint8Array(n);
        let o = 0;
        for (const q of mine) { one.set(q, o); o += q.length; }
        toStore(urls[k], one);
        parts.push(one); got += n;
      } catch (e) {
        if (ctl.signal.aborted) throw new Error("The AI model's download stopped: check the internet connection and try again");
        throw e;
      } finally { clearTimeout(timer); }
    }
    const all = parts.length === 1 ? parts[0]! : new Uint8Array(got);
    if (parts.length > 1) { let o = 0; for (const q of parts) { all.set(q, o); o += q.length; } }
    tell(1);
    return all;
  })().catch((e) => { bytes.delete(url); progressOf.delete(url); throw e; })
    .finally(() => listeners.delete(url));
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
export async function warmUp(m: ModelName, onProgress?: (k: number) => void) {
  const c = worked[m] ?? (await choose());
  await fetchModel(MODEL(m, c === "gpu16"), onProgress);
  // Pro also uses the small model alongside, so it's fetched too (quietly: it's a fifth of the size).
  if (m === "photo") await fetchModel(MODEL("general", c === "gpu16")).catch(() => {});
}

/** Starts the model, best first: half precision on the graphics card, full precision there, then the processor. */
export async function load(m: ModelName, onProgress?: (k: number) => void, force?: Backend): Promise<Backend> {
  // A fixed model's session is made for one window size: the one the current pass needs, or (outside a pass, when any
  // will do) the largest. Making one takes a moment, so a session already made is kept when no pass asks otherwise.
  const W = winOf(m), dims = W ? fixedDims ?? [W, W] : null, key = dims ? dims.join("x") : "";
  if (session && loaded === m && (!fixedDims || loadedDims === key) && (!force || force === backend)) return backend!;
  // Each model remembers the backend it last worked on: in Firefox the large model runs on the graphics card while
  // the small one has to use the processor, and one mustn't drag the other down.
  if (!force && worked[m]) force = worked[m];
  if (session) { await session.release().catch(() => {}); session = null; }
  const order: Backend[] = force ? [force] : [await choose()];
  if (!force && order[0] === "gpu16") order.push("gpu");
  if (!force && order[0] !== "cpu") order.push("cpu");
  for (const b of order) {
    try {
      const buf = await fetchModel(MODEL(m, b === "gpu16"), onProgress);
      session = await ort.InferenceSession.create(buf, { executionProviders: [b === "cpu" ? "wasm" : "webgpu"], graphOptimizationLevel: "all",
        ...(dims ? { freeDimensionOverrides: { h: dims[0], w: dims[1] } } : {}) });
      loaded = m; loadedDims = key; worked[m] = b;
      return (backend = b);
    } catch (e) { if (b === "cpu") throw e; }
  }
  throw new Error("The AI model couldn't start in this browser");
}
export const currentBackend = () => backend;

/** The small model alongside the large one, for Pro. On the same backend; null where it can't start (Pro then gives
 * Ultra's result). */
let aux: ort.InferenceSession | null = null, auxOn: Backend | null = null, auxBroken = false;
async function loadAux(): Promise<ort.InferenceSession | null> {
  // Firefox's graphics support can't run the small model (its runs hang rather than fail), and neither can a browser
  // where it already timed out once.
  if (auxBroken || (backend !== "cpu" && /Firefox\//.test(navigator.userAgent))) return null;
  if (aux && auxOn === backend) return aux;
  if (aux) { await aux.release().catch(() => {}); aux = null; }
  try {
    const buf = await fetchModel(MODEL("general", backend === "gpu16"));
    aux = await ort.InferenceSession.create(buf, { executionProviders: [backend === "cpu" ? "wasm" : "webgpu"], graphOptimizationLevel: "all" });
    auxOn = backend;
  } catch { aux = null; }
  return aux;
}
async function runAux(input: Float32Array, w: number, h: number, faithful: ort.Tensor): Promise<Float32Array | Uint16Array | null> {
  try {
    // The small model takes a fraction of the large one's time; a run that hasn't answered in 20 s never will.
    let timer = 0;
    const late = new Promise<never>((_, no) => { timer = window.setTimeout(() => no(new Error("timeout")), 20000); });
    const r = await Promise.race([aux!.run({ input: new ort.Tensor("float32", input, [1, 3, h, w]), faithful }), late]).finally(() => clearTimeout(timer));
    const t = r.output, d = await t.getData();
    const out = t.type === "float16" ? new Uint16Array((d as Uint16Array).buffer, (d as Uint16Array).byteOffset, (d as Uint16Array).length) : (d as Float32Array);
    t.dispose();
    return out;
  } catch { auxBroken = true; aux = null; return null; }
}

/** How much of the small model's fine texture Pro lays over the large model's result, and over what width (in result
 * pixels, about one original pixel at 4×): wider detail, shapes and edges, stays the large model's. */
const DETAIL_MIX = 0.75, DETAIL_R = 3;
/** Pro's mix of one colour channel: `u` (large model) plus the fine part of the difference to `l` (small model). */
/** Box blur of one plane in place (across, then down), radius r, edges held. `t` is scratch of the same size. */
function boxBlur(a: Float32Array, w: number, h: number, r: number, t: Float32Array) {
  const k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = 0;
    for (let x = -r; x <= r; x++) s += a[o + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { t[o + x] = s * k; s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) { a[y * w + x] = s * k; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; }
  }
}
/** Back-projection that keeps only the original's broad shading and tones. The result is shrunk to the original's size
 * and compared with it; the difference is blurred over a few pixels before it is spread back, so the original's soft
 * shading returns but its pixel-level flaws (JPEG blocks, noise in shadows) don't. Applied fully, without the blur, it
 * brought those blocks straight back into dark areas. */
function backProject(u: Float32Array, src: Float32Array, pw: number, ph: number, f: number, r: number, S = MODEL_SCALE, rounds = 2) {
  const ow = pw * S, oh = ph * S, oplane = ow * oh, plane = pw * ph, e = new Float32Array(plane), t = new Float32Array(plane);
  // Where each result column and row sits between the original's pixel centres, worked out once rather than per pixel.
  const X0 = new Int32Array(ow), X1 = new Int32Array(ow), FX = new Float32Array(ow);
  for (let X = 0; X < ow; X++) {
    const sx = Math.min(pw - 1, Math.max(0, (X + 0.5) / S - 0.5)), x0 = Math.floor(sx);
    X0[X] = x0; X1[X] = Math.min(pw - 1, x0 + 1); FX[X] = sx - x0;
  }
  let ra = new Float32Array(ow), rb = new Float32Array(ow);
  const widen = (row: Float32Array, y: number) => {
    const o = y * pw;
    for (let X = 0; X < ow; X++) { const a = e[o + X0[X]]; row[X] = a + (e[o + X1[X]] - a) * FX[X]; }
  };
  for (let it = 0; it < rounds; it++) for (let c = 0; c < 3; c++) {
    const U = c * oplane, P = c * plane;
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      let m = 0;
      for (let dy = 0; dy < S; dy++) { const o = U + (y * S + dy) * ow + x * S; for (let dx = 0; dx < S; dx++) m += u[o + dx]; }
      e[y * pw + x] = src[P + y * pw + x] - m / (S * S);
    }
    if (r > 0) { boxBlur(e, pw, ph, r, t); boxBlur(e, pw, ph, r, t); }
    // Spread back with bilinear weights (pixel centres), so the correction has no 4×4 steps of its own: each original
    // row is widened once, and each result row blends the two it falls between.
    let ya = -1, yb = -1;
    for (let Y = 0; Y < oh; Y++) {
      const sy = Math.min(ph - 1, Math.max(0, (Y + 0.5) / S - 0.5)), y0 = Math.floor(sy), y1 = Math.min(ph - 1, y0 + 1), fy = sy - y0;
      if (y0 !== ya) { if (y0 === yb) { const q = ra; ra = rb; rb = q; } else widen(ra, y0); ya = y0; yb = -1; }
      if (y1 !== yb) { widen(rb, y1); yb = y1; }
      const o = U + Y * ow;
      for (let X = 0; X < ow; X++) u[o + X] += f * (ra[X] + (rb[X] - ra[X]) * fy);
    }
  }
}

/** Grain hold (Pro and Ultra). The large models draw crisp edges, but they also lift the contrast of fine texture and
 * add grain of their own: on a smooth sky, paint or skin, about half as much again as the original has, and asphalt or
 * gravel turns crunchy. This keeps their edges and holds the rest to the original:
 * 1. Texture contrast as it shows when the whole picture is on screen (about one to two original pixels) is measured
 *    in the result shrunk to the original's size and in the original itself; where the result's is stronger, that
 *    band of the result is turned down to match, region by region.
 * 2. What is left of the fine wiggle is cored at two scales: small swings (grain) fade out, large ones (edges, real
 *    detail) stay as they are.
 * 3. Colour speckle is smoothed over about one result pixel; the brightness keeps every edge.
 * `u` is the tile's result (three planes, 0 to 1, 4× the size), `src` the original under it (three planes). */
/** How much of the original's texture contrast the result may have: a little under it, as the cleanest results do. */
/** Each model's detail balance, measured against a commercial upscaler's precise result on the same pictures: every model
 * draws its finest detail (under half an original pixel) and the next band (half to one pixel) stronger than that
 * result, which reads as grit (Pro by about 40% and 15%, Ultra about 45% and 30%, Legacy about 55% and 45%). Those two
 * bands are scaled to match; wider detail, shapes and tones stay as the model drew them. Bands are split with Gaussian
 * blurs of 0.5 and 1 original pixel (2 and 4 result pixels at the model's 4×), each made of repeated box blurs. */
const TONE: Record<ModelName, [fine: number, mid: number]> = { photo: [0.7, 0.9], plus: [0.65, 0.65], general: [0.65, 0.5] };
function toneDetail(u: Float32Array, w: number, h: number, m: ModelName, k: number) {
  const fine = TONE[m][0] * k, mid = TONE[m][1];
  const n = w * h, g1 = new Float32Array(n), g2 = new Float32Array(n), t = new Float32Array(n);
  for (let c = 0; c < 3; c++) {
    const a = u.subarray(c * n, (c + 1) * n);
    g1.set(a); boxBlur(g1, w, h, 2, t); boxBlur(g1, w, h, 2, t);                    // sigma 2
    g2.set(a); for (let i = 0; i < 4; i++) boxBlur(g2, w, h, 3, t);                 // sigma 4
    for (let i = 0; i < n; i++) {
      const v = g2[i] + mid * (g1[i] - g2[i]) + fine * (a[i] - g1[i]);
      a[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
  }
}
/** Pro draws about 15% more grain than that commercial result in smooth areas (skies, paint, dark backgrounds, flat
 * colour), the speckle that reads as noise in AI pictures, while its textures and edges already match. So the grain,
 * everything under about 0.75 original pixel, is turned down by `amt` only where little structure is around; near
 * edges and texture it stays. Measured on three AI pictures, 0.2 brings smooth areas level with that result and leaves
 * textured areas and fine detail unchanged. Structure is measured on brightness, at the model's 4×. */
function calmGrain(u: Float32Array, w: number, h: number, amt: number) {
  const n = w * h, y = new Float32Array(n), b1 = new Float32Array(n), b2 = new Float32Array(n), t = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = 0.299 * u[i] + 0.587 * u[i + n] + 0.114 * u[i + 2 * n];
  b1.set(y); boxBlur(b1, w, h, 2, t); boxBlur(b1, w, h, 2, t);                       // sigma 2
  b2.set(y); for (let i = 0; i < 3; i++) boxBlur(b2, w, h, 5, t);                    // sigma about 6
  for (let i = 0; i < n; i++) b1[i] = Math.abs(b1[i] - b2[i]);
  for (let i = 0; i < 4; i++) boxBlur(b1, w, h, 7, t);                               // structure nearby, sigma about 8
  for (let i = 0; i < n; i++) { const k = 1 - b1[i] * (255 / 3); b1[i] = k > 0 ? amt * k : 0; }   // b1: how much to calm
  for (let c = 0; c < 3; c++) {
    const a = u.subarray(c * n, (c + 1) * n);
    b2.set(a); boxBlur(b2, w, h, 3, t); boxBlur(b2, w, h, 3, t);                     // sigma about 3
    for (let i = 0; i < n; i++) { const v = a[i] - b1[i] * (a[i] - b2[i]); a[i] = v < 0 ? 0 : v > 1 ? 1 : v; }
  }
}
/** Ultra and Legacy, measured against that commercial result on three AI pictures, have the opposite problem to Pro:
 * they wipe the grain out of smooth areas (down to 0.2 to 0.65 of it, which reads as plastic) while drawing textured
 * areas 10 to 25% crisper (which reads as grit and dark specks). So in textured areas the finest band (under half an
 * original pixel) and the next (half to one pixel) are scaled down, and in smooth areas the original's own grain is laid
 * back in, widened from the original, the way that result keeps it: only as much as the area is missing, counting the
 * grain the model already drew, for a total about one and a half times the original's, and less towards white, where
 * that result adds none. Fitted on those pictures; which areas count as smooth is worked out as in calmGrain. `src` is
 * the original under the tile (three planes, pw × ph). A second pass (`again`) adds no grain: its input has it already. */
const BALANCE: Partial<Record<ModelName, [fine: number, mid: number, grain: number]>> = { plus: [0.7, 0.9, 2.4], general: [0.8, 0.9, 2.4] };
const HI_GRAIN = 0.63, GRAIN_CAP = 3;
function balanceGrain(u: Float32Array, w: number, h: number, src: Float32Array, pw: number, ph: number, m: ModelName, again = false) {
  const p = BALANCE[m]; if (!p) return;
  const [fine, mid] = p, grain = again ? 0 : p[2], n = w * h, plane = pw * ph;
  const y = new Float32Array(n), wt = new Float32Array(n), b = new Float32Array(n), t = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = 0.299 * u[i] + 0.587 * u[i + n] + 0.114 * u[i + 2 * n];
  wt.set(y); boxBlur(wt, w, h, 2, t); boxBlur(wt, w, h, 2, t);                       // sigma 2
  b.set(y); for (let i = 0; i < 3; i++) boxBlur(b, w, h, 5, t);                      // sigma about 6
  for (let i = 0; i < n; i++) wt[i] = Math.abs(wt[i] - b[i]);
  for (let i = 0; i < 4; i++) boxBlur(wt, w, h, 7, t);
  for (let i = 0; i < n; i++) { const k = 1 - wt[i] * (255 / 3); wt[i] = k > 0 ? k : 0; }   // 1 smooth, 0 textured
  const g1 = new Float32Array(n), g2 = b, t2 = new Float32Array(n), t3 = new Float32Array(n), os = new Float32Array(plane), ot = new Float32Array(plane);
  for (let c = 0; c < 3; c++) {
    const a = u.subarray(c * n, (c + 1) * n);
    g1.set(a); boxBlur(g1, w, h, 2, t); boxBlur(g1, w, h, 2, t);                     // sigma 2
    g2.set(a); for (let i = 0; i < 4; i++) boxBlur(g2, w, h, 3, t);                  // sigma 4
    // the original's grain: everything under about 0.8 of its pixels, widened to the result's size
    os.set(src.subarray(c * plane, (c + 1) * plane)); boxBlur(os, pw, ph, 1, ot);
    for (let i = 0; i < plane; i++) os[i] = src[c * plane + i] - os[i];
    const og = widen4(os, pw, ph);
    // add only the grain the area is missing: aim for a total near GOAL times the original's,
    // less in near-white areas, counting what the model already drew there
    const em = t2, eo = t3;
    for (let i = 0; i < n; i++) { const d = a[i] - g2[i]; em[i] = d * d; eo[i] = og[i] * og[i]; }
    for (let i = 0; i < 2; i++) { boxBlur(em, w, h, 8, t); boxBlur(eo, w, h, 8, t); }
    for (let i = 0; i < n; i++) {
      const L = y[i], hi = L <= 0.82 ? 0 : L >= 0.95 ? 1 : (L - 0.82) / 0.13, K = grain * (1 - hi) + grain * HI_GRAIN * hi;
      const need = K * K * eo[i] - em[i], gg = need > 0 && eo[i] > 1e-9 ? Math.min(GRAIN_CAP, Math.sqrt(need / eo[i])) : 0;
      const k = 1 - wt[i], v = a[i] + k * ((mid - 1) * (g1[i] - g2[i]) + (fine - 1) * (a[i] - g1[i])) + gg * wt[i] * og[i];
      a[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
  }
}
/** Pro at 4× and up, the multiplier done properly: seen at 100%, every size should look as crisp as the matched 2× does
 * at 100%, only with more pixels. Enlarged N times, the model's faint texture (grain, a scratchy grid, soft blotches
 * that are the original's own fine texture blown up) shows at every scale from one result pixel up to about one
 * original pixel, and small dark specks show too. So: small isolated dark dots (never thin lines) are filled from around
 * them; then the picture is split into octave bands up to about one original pixel, and in each band whatever is
 * faint where it sits (local energy under about four levels) is faded out while edges, streaks and real texture stand;
 * then what was faded is laid back in as grain one result pixel wide, with the same energy, so the result stays as
 * crisp per pixel as before but without blotches. Shrunk back, fine grain averages away as real fine grain does.
 * `n` is the multiplier of this result over the original; `grain` lays the faded part back in as fine grain. The grain is fixed per result pixel (gx, gy: where the tile sits), so tiles meet without seams. */
const FADE = 4 / 255, REGRAIN = 0.8, SPECK = 8 / 255;
function fillSpecks(u: Float32Array, w: number, h: number, n: number) {
  const N = w * h, r = Math.max(1, Math.round(n / 4)), k = r + 1, lim = (r + 1) * (r + 1);
  const y = new Float32Array(N), m = new Float32Array(N), t = new Float32Array(N), win: number[] = [], ch: number[] = [];
  for (let i = 0; i < N; i++) y[i] = 0.299 * u[i] + 0.587 * u[i + N] + 0.114 * u[i + 2 * N];
  m.set(y); boxBlur(m, w, h, k, t);
  const hits: number[] = [];
  for (let yy = k; yy < h - k; yy++) for (let xx = k; xx < w - k; xx++) {
    const i = yy * w + xx;
    if (m[i] - y[i] < SPECK) continue;
    win.length = 0;
    for (let dy = -k; dy <= k; dy++) for (let dx = -k; dx <= k; dx++) win.push(y[i + dy * w + dx]);
    const med = win.slice().sort((a, b) => a - b)[win.length >> 1];
    if (med - y[i] < SPECK) continue;
    let dark = 0; for (const v of win) if (v < med - SPECK / 2) dark++;
    if (dark <= lim) hits.push(i);   // more dark pixels than that is a line or an edge, not a dot
  }
  const fill = new Float32Array(3 * hits.length);
  hits.forEach((i, q) => {
    for (let c = 0; c < 3; c++) {
      ch.length = 0; const o = c * N;
      for (let dy = -k; dy <= k; dy++) for (let dx = -k; dx <= k; dx++) ch.push(u[o + i + dy * w + dx]);
      ch.sort((a, b) => a - b); fill[3 * q + c] = ch[ch.length >> 1];
    }
  });
  hits.forEach((i, q) => { for (let c = 0; c < 3; c++) u[c * N + i] = fill[3 * q + c]; });
}
function fineClean(u: Float32Array, w: number, h: number, n: number, grain: boolean, gx: number, gy: number) {
  fillSpecks(u, w, h, n);
  const N = w * h, x = Float32Array.from(u), prev = Float32Array.from(u), cur = new Float32Array(3 * N);
  const bl = new Float32Array(N), e = new Float32Array(N), gone = new Float32Array(N), t = new Float32Array(N);
  u.fill(0);
  for (let r = 1; 2 * r <= n; r *= 2) {   // octaves: blur radius 1, 2, 4… up to about half an original pixel
    cur.set(x);
    for (let c = 0; c < 3; c++) { const a = cur.subarray(c * N, (c + 1) * N); for (let k = 0; k < 3; k++) boxBlur(a, w, h, r, t); }
    for (let i = 0; i < N; i++) { const d = 0.299 * (prev[i] - cur[i]) + 0.587 * (prev[i + N] - cur[i + N]) + 0.114 * (prev[i + 2 * N] - cur[i + 2 * N]); bl[i] = d; e[i] = d * d; }
    boxBlur(e, w, h, 2 * r, t); boxBlur(e, w, h, 2 * r, t);
    for (let i = 0; i < N; i++) {
      const g = e[i] / (e[i] + FADE * FADE), f = bl[i] * (1 - g);
      gone[i] += f * f;
      for (let c = 0; c < 3; c++) { const j = c * N + i; u[j] += (prev[j] - cur[j]) * g; }
    }
    prev.set(cur);
  }
  for (let i = 0; i < 3 * N; i++) u[i] += prev[i];
  if (grain) {
    boxBlur(gone, w, h, 2, t); boxBlur(gone, w, h, 2, t);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const i = yy * w + xx;
      let k = (Math.imul(xx + gx, 0x27d4eb2d) ^ Math.imul(yy + gy, 0x165667b1)) >>> 0;
      k = Math.imul(k ^ (k >>> 15), 0x85ebca6b) >>> 0; k = Math.imul(k ^ (k >>> 13), 0xc2b2ae35) >>> 0; k = (k ^ (k >>> 16)) >>> 0;
      const g = (k / 4294967296 - 0.5) * 3.4641 * REGRAIN * Math.sqrt(gone[i]);
      for (let c = 0; c < 3; c++) u[c * N + i] += g;
    }
  }
  for (let i = 0; i < 3 * N; i++) u[i] = u[i] < 0 ? 0 : u[i] > 1 ? 1 : u[i];
}
const HOLD = 0.85;
function holdGrain(u: Float32Array, src: Float32Array, pw: number, ph: number) {
  const S = MODEL_SCALE, ow = pw * S, oh = ph * S, n = ow * oh, plane = pw * ph;
  const Y = new Float32Array(n), t = new Float32Array(n);
  for (let i = 0; i < n; i++) Y[i] = (u[i] + u[i + n] + u[i + 2 * n]) / 3;
  // 1. at the original's size
  const ys = new Float32Array(plane), uo = new Float32Array(plane), ts = new Float32Array(plane);
  for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
    let m = 0;
    for (let dy = 0; dy < S; dy++) { const o = (y * S + dy) * ow + x * S; m += Y[o] + Y[o + 1] + Y[o + 2] + Y[o + 3]; }
    const i = y * pw + x;
    ys[i] = m / (S * S); uo[i] = (src[i] + src[i + plane] + src[i + 2 * plane]) / 3;
  }
  const soft = Float32Array.from(ys); boxBlur(soft, pw, ph, 2, ts); boxBlur(soft, pw, ph, 2, ts);
  const so = Float32Array.from(uo); boxBlur(so, pw, ph, 2, ts); boxBlur(so, pw, ph, 2, ts);
  const eR = new Float32Array(plane), eU = new Float32Array(plane);
  for (let i = 0; i < plane; i++) { const a = ys[i] - soft[i], b = uo[i] - so[i]; eR[i] = a * a; eU[i] = b * b; }
  boxBlur(eR, pw, ph, 3, ts); boxBlur(eR, pw, ph, 3, ts); boxBlur(eU, pw, ph, 3, ts); boxBlur(eU, pw, ph, 3, ts);
  const gain = new Float32Array(plane);
  for (let i = 0; i < plane; i++) gain[i] = Math.min(1, Math.max(0.3, HOLD * Math.sqrt(eU[i]) / (Math.sqrt(eR[i]) + 0.5 / 255)));
  const softF = widen4(soft, pw, ph), gainF = widen4(gain, pw, ph);
  const fine = Float32Array.from(Y); boxBlur(fine, ow, oh, 1, t); boxBlur(fine, ow, oh, 1, t);
  for (let i = 0; i < n; i++) fine[i] = Y[i] + (gainF[i] - 1) * (fine[i] - softF[i]);   // fine now holds the evened result
  // 2. coring
  const b1 = Float32Array.from(fine); boxBlur(b1, ow, oh, 1, t); boxBlur(b1, ow, oh, 1, t);
  const b2 = Float32Array.from(b1); boxBlur(b2, ow, oh, 2, t); boxBlur(b2, ow, oh, 2, t);
  const T1 = (4 / 255) ** 2, T2 = (3 / 255) ** 2;
  for (let i = 0; i < n; i++) {
    const d1 = fine[i] - b1[i], d2 = b1[i] - b2[i];
    fine[i] = b2[i] + d2 * (d2 * d2) / (d2 * d2 + T2) + d1 * (d1 * d1) / (d1 * d1 + T1);
  }
  // 3. colour: each channel's difference from the brightness, smoothed, laid on the new brightness
  const c = new Float32Array(n);
  for (let k = 0; k < 3; k++) {
    const o = k * n;
    for (let i = 0; i < n; i++) c[i] = u[o + i] - Y[i];
    boxBlur(c, ow, oh, 1, t); boxBlur(c, ow, oh, 1, t);
    for (let i = 0; i < n; i++) u[o + i] = Math.min(1, Math.max(0, fine[i] + c[i]));
  }
}
/** A plane at the original's size spread to 4× with bilinear weights between pixel centres. */
function widen4(a: Float32Array, pw: number, ph: number): Float32Array {
  const S = MODEL_SCALE, ow = pw * S, oh = ph * S, out = new Float32Array(ow * oh);
  const X0 = new Int32Array(ow), X1 = new Int32Array(ow), FX = new Float32Array(ow);
  for (let X = 0; X < ow; X++) {
    const sx = Math.min(pw - 1, Math.max(0, (X + 0.5) / S - 0.5)), x0 = Math.floor(sx);
    X0[X] = x0; X1[X] = Math.min(pw - 1, x0 + 1); FX[X] = sx - x0;
  }
  for (let Y = 0; Y < oh; Y++) {
    const sy = Math.min(ph - 1, Math.max(0, (Y + 0.5) / S - 0.5)), y0 = Math.floor(sy), y1 = Math.min(ph - 1, y0 + 1), fy = sy - y0;
    const ra = y0 * pw, rb = y1 * pw, o = Y * ow;
    for (let X = 0; X < ow; X++) {
      const a0 = a[ra + X0[X]] + (a[ra + X1[X]] - a[ra + X0[X]]) * FX[X], a1 = a[rb + X0[X]] + (a[rb + X1[X]] - a[rb + X0[X]]) * FX[X];
      out[o + X] = a0 + (a1 - a0) * fy;
    }
  }
  return out;
}

function addDetail(u: Float32Array, l: Float32Array, w: number, h: number, off: number, n: number, d: Float32Array, t: Float32Array) {
  for (let i = 0; i < n; i++) d[i] = l[off + i] - u[off + i];
  // A box blur of the difference, across then down (running sums), leaves its coarse part in `t`.
  const R = DETAIL_R, k = 1 / (2 * R + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = 0;
    for (let x = -R; x <= R; x++) s += d[o + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { t[o + x] = s * k; s += d[o + Math.min(w - 1, x + R + 1)] - d[o + Math.max(0, x - R)]; }
  }
  const col = new Float32Array(h);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) col[y] = t[y * w + x];
    let s = 0;
    for (let y = -R; y <= R; y++) s += col[Math.min(h - 1, Math.max(0, y))];
    for (let y = 0; y < h; y++) { const i = y * w + x; u[off + i] += DETAIL_MIX * (d[i] - s * k); s += col[Math.min(h - 1, y + R + 1)] - col[Math.max(0, y - R)]; }
  }
}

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
/** `detail` (Pro): each tile also goes through the small model, and the fine texture it keeps (fabric, grain, pores),
 * which the large model smooths away, is laid over the large model's clean result. About a tenth more work. */
/** `sharpen` (0 to 1): local contrast lifted around edges and texture, over about one original pixel, so the result
 * looks crisp even when the whole picture is shown shrunk to the screen. Applied in the last enlarging pass. */
export interface Options { model: ModelName; faithful: number; /** gentle edge-preserving cleanup of the original first, how strongly (0 none) */ clean?: number; /** smoothed back-projection on top: strength and blur radius */ settle?: { f: number; r: number }; fine: boolean; detail?: boolean; sharpen?: number; /** grain hold (see holdGrain) */ hold?: boolean; /** detail balance (see toneDetail): 1 matched, lower keeps less of the finest detail */ tone?: number; /** grain in smooth areas turned down by this much (see calmGrain) */ calm?: number; /** Ultra and Legacy's texture and grain balance (see balanceGrain) */ balance?: boolean; /** Pro's full-size cleanup (see fineClean): this result's multiplier over the original, 0 off */ fineClean?: number; /** and its grain (off for an in-between result) */ fineGrain?: boolean; /** for a second pass: the 4× result it must shrink back to, at `s` times the pass's input size */ ref?: { data: Uint8ClampedArray; w: number; s: number }; creative?: CreativeOpts; creativeSharpen?: number }

/** Tiles for a w × h picture: bigger on the graphics card, where each step costs little to start. The large model's
 * inner layers at four times the size need far more memory, so its tiles are smaller. */
// Bigger tiles waste less work on their overlapping edges: the large model at 512 is about a fifth faster than at 256.
// Without half precision its working memory doubles, so it stays a little smaller there.
// A card that runs short of memory on a tile has it split into quarters and retried on the card (see `pass`), so a
// weaker card doesn't drop to the slow processor.
// The large model needs wide surroundings (see `plusPad`), so its tiles are big enough that the extra edge work stays
// small: 768 with 64 pixels round it takes the same time as 512 with 24 did.
/** Safari's graphics support hangs (rather than failing) on the large model's 768-pixel pieces, so it gets 512. */
const SAFARI = typeof navigator !== "undefined" && /safari/i.test(navigator.userAgent) && !/chrome|chromium|crios|fxios|edg|android/i.test(navigator.userAgent);
const tileSize = (m: ModelName) => large(m) ? (backend === "cpu" ? 128 : backend === "gpu16" && !SAFARI ? 768 : 512) : backend === "cpu" ? 128 : 512;
/** Surroundings each large-model tile sees, and how wide neighbouring tiles blend. With less, faint texture (leather
 * grain, skin) was read differently on each side of a join, which showed as bands. */
const plusPad = () => (backend === "cpu" ? 48 : 64);
/** A fixed-size model's tiles along one side, as [start, length]: a tile at the picture's edge needs surroundings on
 * one side only, so it keeps more of its window as its own. */
function fixedSpans(n: number, F: number): [number, number][] {
  if (n <= F) return [[0, n]];
  const edge = F - FIXED_PAD, mid = F - 2 * FIXED_PAD, s: [number, number][] = [[0, edge]];
  let x = edge;
  while (n - x > edge) { s.push([x, mid]); x += mid; }
  s.push([x, n - x]);
  return s;
}
function tilesFor(w: number, h: number, m: ModelName) {
  const t: [number, number, number, number][] = [];
  if (FIXED[m]) {
    for (const [y, th] of fixedSpans(h, winFor(h, m))) for (const [x, tw] of fixedSpans(w, winFor(w, m))) t.push([x, y, tw, th]);
    return t;
  }
  const T = tileSize(m);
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
  // fineClean comes in as on or off; each pass is given its result's multiplier over the original.
  if (scale <= 4) await pass(base, scale / f, out, { ...opts, fineClean: opts.fineClean && scale >= 4 ? scale : 0, fineGrain: true }, signal, () => tick(1, passes));
  else await twoPass(src, base, f, scale, out, opts, signal, (p) => tick(p, passes));
  // Creative: the enlarged result is then redrawn by the image model.
  if (opts.creative) {
    await creativePass(out, opts.creative, signal, () => tick(passes, passes));
    // The image model's redraw comes out a little soft: Sharpness is applied after it rather than before.
    if (opts.creativeSharpen) await sharpenCanvas(out, opts.creativeSharpen, signal);
  }
}

async function twoPass(src: ImageData, base: ImageData, f: number, scale: number, out: HTMLCanvasElement, opts: Options, signal: AbortSignal, tick: (pass: number) => void) {
  // 8× and 16×: the 4× result is drawn into the window first, then enlarged again by the model.
  const mid = document.createElement("canvas");
  mid.width = src.width * 4; mid.height = src.height * 4;
  try {
    const g = out.getContext("2d")!;
    await pass(base, 4 / f, mid, { ...opts, sharpen: 0, fineClean: 0 }, signal, () => tick(1));   // cleaned only at the end: a cleaned in-between result comes out flat
    g.imageSmoothingQuality = "high";
    g.drawImage(mid, 0, 0, out.width, out.height);
    // The second pass enlarges 4× like the first. Up to 8× it starts from the first result at 2× (half of it), above
    // that from the 4× result as it is, so each of its pixels maps onto whole pixels of the 4× result it is held to.
    const s2 = scale > 8 ? 1 : 2, iw = Math.round(mid.width / s2), ih = Math.round(mid.height / s2);
    const full = mid.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, mid.width, mid.height);
    let px: ImageData;
    if (s2 === 1) px = full;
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
    await pass(px, out.width / px.width, out, { ...opts, clean: 0, calm: 0, fineClean: opts.fineClean ? scale : 0, fineGrain: true, ref: { data: full.data, w: full.width, s: s2 } }, signal, () => tick(2));   // already clean and calmed
  } finally { mid.width = mid.height = 0; }
}

async function pass(src: ImageData, scale: number, out: HTMLCanvasElement, opts: Options, signal: AbortSignal, onTile: () => void) {
  const { width: w, height: h, data } = src;
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  let hasAlpha = false;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) { hasAlpha = true; break; }
  let cdata = hasAlpha ? bleed(data, w, h) : data;
  if (opts.clean) cdata = cleanUp(cdata, w, h, opts.clean);
  const faithful = new ort.Tensor("float32", new Float32Array([opts.faithful]), [1]);
  const one = new ort.Tensor("float32", new Float32Array([1]), [1]);
  const ax = opts.detail ? await loadAux() : null;
  const k = scale / MODEL_SCALE;
  const tile = document.createElement("canvas"), tctx = tile.getContext("2d")!;
  let breath = performance.now();
  // The large model looks further across the picture, so its tiles get more context, and each one fades in over the
  // last few pixels of its neighbours so no step shows where they meet.
  const F = !!FIXED[opts.model];
  let Fw = 0, Fh = 0, pad = 0, fade = 0;
  /** Sizes for this model, and for a fixed one its session made for this picture's window. Again after a shrink. */
  const setup = async () => {
    pad = F ? FIXED_PAD : large(opts.model) ? plusPad() : PAD; fade = large(opts.model) ? pad / 2 : 0;
    if (F) { Fw = winFor(w, opts.model); Fh = winFor(h, opts.model); fixedDims = [Fh, Fw]; await load(opts.model); }
  };
  /** A tile through the model: the area it reads (its own plus surroundings) and what came back. */
  type Ran = { x0: number; y0: number; tw: number; th: number; px: number; py: number; pw: number; ph: number; input: Float32Array; res: Float32Array | Uint16Array; small: Float32Array | Uint16Array | null; ares: Float32Array | null };
  /** Runs one tile through the model; null when the graphics card ran out of memory on it and it must be split. */
  const infer = async (x0: number, y0: number, tw: number, th: number): Promise<Ran | null> => {
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");
    let px: number, py: number, pw: number, ph: number;
    if (F) {
      // A fixed-size model always reads a whole window of the picture, moved inwards at its edges, rather than a
      // window padded out with repeated edge pixels: the model sets its brightness and contrast from the whole window.
      px = Math.min(Math.max(0, x0 - pad), w - Fw); py = Math.min(Math.max(0, y0 - pad), h - Fh);
      pw = Fw; ph = Fh;
    } else {
      px = Math.max(0, x0 - pad); py = Math.max(0, y0 - pad);
      pw = Math.min(w, x0 + tw + pad) - px; ph = Math.min(h, y0 + th + pad) - py;
    }

    // Planar RGB, 0 to 1, as the model takes it.
    const plane = pw * ph, input = new Float32Array(3 * plane);
    for (let yy = 0; yy < ph; yy++) {
      let s = ((py + yy) * w + px) * 4, d = yy * pw;
      for (let xx = 0; xx < pw; xx++, s += 4, d++) {
        input[d] = cdata[s] / 255; input[d + plane] = cdata[s + 1] / 255; input[d + 2 * plane] = cdata[s + 2] / 255;
      }
    }
    let res: Float32Array | Uint16Array, small: Float32Array | Uint16Array | null = null, ares: Float32Array | null = null;
    try {
      res = await runTile(input, pw, ph, faithful, opts.model, !F && tw * th > SPLIT_MIN);
      if (hasAlpha) {
        // Transparency goes through the AI too, as a grey picture, so its edges come out as clean as the colours
        // instead of being blended up from the original's pixels (which keeps a jagged edge jagged, only bigger).
        const ain = new Float32Array(3 * plane);
        for (let yy = 0; yy < ph; yy++) {
          let s = ((py + yy) * w + px) * 4 + 3, d = yy * pw;
          for (let xx = 0; xx < pw; xx++, s += 4, d++) ain[d] = ain[d + plane] = ain[d + 2 * plane] = data[s] / 255;
        }
        const ar = await runTile(ain, pw, ph, faithful, opts.model, !F && tw * th > SPLIT_MIN);
        ares = ar instanceof Float32Array ? Float32Array.from(ar) : toFloat(ar);
        // No check against the original here: for an outline, its steps are exactly what should not come back.
        // The photo model leaves a fine ripple along hard outlines; a touch of smoothing (under one original pixel)
        // takes it out without softening the edge.
        if (opts.model === "photo") {
          const ow = pw * MODEL_SCALE, oh = ph * MODEL_SCALE, op = ow * oh, t = new Float32Array(op);
          for (let c = 0; c < 3; c++) { const a = ares.subarray(c * op, (c + 1) * op); boxBlur(a, ow, oh, 2, t); boxBlur(a, ow, oh, 1, t); }
          // It also leaves a faint glow just outside: the faintest and nearly-solid values are clipped.
          for (let i = 0; i < 3 * op; i++) ares[i] = Math.min(1, Math.max(0, (ares[i] - 0.06) / 0.88));
        }
      }
      if (ax) small = await runAux(input, pw, ph, one);
    } catch (e) {
      if (e instanceof TooBig) return null;
      throw e;
    }
    return { x0, y0, tw, th, px, py, pw, ph, input, res, small, ares };
  };
  /** Finishes a tile on the processor (back-projection, sharpening, transparency) and draws it into the result. */
  const finish = (r: Ran) => {
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");   // stopped while this tile ran: don't draw it
    const { x0, y0, tw, th, px, py, pw, ph, input, res, small, ares } = r;
    const ow = pw * MODEL_SCALE, oh = ph * MODEL_SCALE, oplane = ow * oh;
    const img = new ImageData(ow, oh), px8 = img.data;
    if ((small && small.length === res.length) || opts.settle || opts.hold || opts.tone || opts.calm || opts.balance || opts.ref || opts.fineClean) {
      const u = res instanceof Float32Array ? Float32Array.from(res) : toFloat(res);
      if (opts.settle) backProject(u, input, pw, ph, opts.settle.f, opts.settle.r);
      if (small && small.length === res.length) {
        const l = toFloat(small), dd = new Float32Array(oplane), tt = new Float32Array(oplane);
        for (let c = 0; c < 3; c++) addDetail(u, l, ow, oh, c * oplane, oplane, dd, tt);
      }
      if (opts.hold) holdGrain(u, input, pw, ph);
      if (opts.tone) toneDetail(u, ow, oh, opts.model, opts.tone);
      if (opts.calm) calmGrain(u, ow, oh, opts.calm);
      if (opts.balance) balanceGrain(u, ow, oh, input, pw, ph, opts.model, !!opts.ref);   // a second pass's input already has its grain
      // The second pass of 8× and 16× is held to the 4× result: shrunk to its size, it gives it back exactly, so the
      // bigger sizes keep the balance matched at 2× and 4× and the model only adds the finer layer above it.
      if (opts.ref) {
        const R = opts.ref, s2 = R.s, rw = pw * s2, rh = ph * s2, rp = rw * rh, rt = new Float32Array(3 * rp);
        for (let yy = 0; yy < rh; yy++) {
          let q = ((py * s2 + yy) * R.w + px * s2) * 4, d = yy * rw;
          for (let xx = 0; xx < rw; xx++, q += 4, d++) { rt[d] = R.data[q] / 255; rt[d + rp] = R.data[q + 1] / 255; rt[d + 2 * rp] = R.data[q + 2] / 255; }
        }
        backProject(u, rt, rw, rh, 1, 0, MODEL_SCALE / s2, opts.model === "photo" ? 4 : 2);   // Pro holds tightest with more rounds; Ultra and Legacy pick up grain from them
        for (let i = 0; i < 3 * oplane; i++) u[i] = u[i] < 0 ? 0 : u[i] > 1 ? 1 : u[i];
      }
      if (opts.fineClean) fineClean(u, ow, oh, opts.fineClean, !!opts.fineGrain, px * MODEL_SCALE, py * MODEL_SCALE);
      for (let i = 0, j = 0; i < oplane; i++, j += 4) {
        px8[j] = u[i] * 255 + 0.5; px8[j + 1] = u[i + oplane] * 255 + 0.5; px8[j + 2] = u[i + 2 * oplane] * 255 + 0.5; px8[j + 3] = 255;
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
    if (opts.sharpen) sharpen(px8, ow, oh, opts.sharpen);
    if (ares) {
      const op = ow * oh;
      for (let i = 0; i < op; i++) px8[i * 4 + 3] = ((ares[i] + ares[i + op] + ares[i + 2 * op]) / 3) * 255 + 0.5;
    } else if (hasAlpha) fillAlpha(px8, ow, oh, data, w, h, px, py);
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
  /** A tile the graphics card couldn't hold: the same area again in four smaller tiles, one after another. */
  const split = async (x0: number, y0: number, tw: number, th: number): Promise<void> => {
    const hw = Math.ceil(tw / 2), hh = Math.ceil(th / 2);
    for (const [sx, sy, sw, sh] of [[x0, y0, hw, hh], [x0 + hw, y0, tw - hw, hh], [x0, y0 + hh, hw, th - hh], [x0 + hw, y0 + hh, tw - hw, th - hh]]) {
      if (sw <= 0 || sh <= 0) continue;
      const r = await infer(sx, sy, sw, sh);
      if (r) finish(r); else await split(sx, sy, sw, sh);
    }
  };
  // The graphics card works on the next tile while the processor finishes this one, so neither waits for the other.
  // A fixed model's window that the card couldn't hold starts the pass again with smaller ones.
  let next: Promise<Ran | null> | null = null;
  try {
    for (;;) {
      await setup();
      const list = tilesFor(w, h, opts.model);
      const start = (i: number) => { if (i >= list.length) return null; const p = infer(...list[i]); p.catch(() => {}); return p; };
      try {
        next = start(0);
        for (let i = 0; i < list.length; i++) {
          const r = await next!;
          if (!r) { await split(...list[i]); next = start(i + 1); }
          else {
            next = start(i + 1);
            // Let the next tile reach the graphics card before the processor gets busy with this one.
            await yieldNow();
            finish(r);
          }
          onTile();
          // A breath now and then so the page can paint the progress and answer Stop. Not while the tab is hidden:
          // browsers hold background timers back to about once a second, which would make a long job many times
          // slower, and there is nothing to paint.
          if (!document.hidden && performance.now() - breath > 60) { await new Promise((r) => setTimeout(r, 0)); breath = performance.now(); }
        }
        break;
      } catch (e) {
        if (!(e instanceof Shrink)) throw e;
        await next?.catch(() => {});
      }
    }
  } finally {
    fixedDims = null;
    tile.width = tile.height = 0;
  }
}

/** Lets other waiting work run (a message to itself, which browsers don't slow down in a hidden tab as they do timers). */
function yieldNow() { return new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); }); }

/** Thrown for a big tile that failed on the graphics card, so it is split rather than moved to the processor. */
class TooBig extends Error {}
/** Thrown when a fixed model's window was too big for the graphics card: the pass starts again with smaller ones. */
class Shrink extends Error {}
const SPLIT_MIN = 400 * 400;   // tiles bigger than this are split on failure; smaller ones fall back in precision
async function runTile(input: Float32Array, w: number, h: number, faithful: ort.Tensor, m: ModelName, splittable = false): Promise<Float32Array | Uint16Array> {
  const feed: Record<string, ort.Tensor> = { input: new ort.Tensor("float32", input, [1, 3, h, w]) };
  if (session!.inputNames.includes("faithful")) feed.faithful = faithful;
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
    if (FIXED[m] && Math.max(w, h) > FIXED_MIN && winOf(m) > FIXED_MIN) { fixedCap = FIXED_MIN; throw new Shrink(); }
    if (splittable) throw new TooBig(String(e));
    worked[m] = undefined;
    await load(m, undefined, backend === "gpu16" ? "gpu" : "cpu");
    return runTile(input, w, h, faithful, m);
  }
}

/** Unsharp masking: each colour pushed away from its blurred surroundings (two box blurs, close to a Gaussian over
 * about one original pixel), the push capped so bright edges don't get halos. */
function sharpen(px: Uint8ClampedArray, w: number, h: number, amount: number) {
  const n = w * h, R = 3, k = 1 / (2 * R + 1), CAP = 48;
  const a = new Float32Array(n), b = new Float32Array(n), t = new Float32Array(n), sum = new Float32Array(w);
  const blur = (src: Float32Array, dst: Float32Array) => {
    for (let y = 0; y < h; y++) {
      const o = y * w; let s = 0;
      for (let x = -R; x <= R; x++) s += src[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) { t[o + x] = s * k; s += src[o + Math.min(w - 1, x + R + 1)] - src[o + Math.max(0, x - R)]; }
    }
    // Down the columns a whole row at a time, so memory is read in order.
    sum.fill(0);
    for (let y = -R; y <= R; y++) { const o = Math.min(h - 1, Math.max(0, y)) * w; for (let x = 0; x < w; x++) sum[x] += t[o + x]; }
    for (let y = 0; y < h; y++) {
      const o = y * w, add = Math.min(h - 1, y + R + 1) * w, sub = Math.max(0, y - R) * w;
      for (let x = 0; x < w; x++) { dst[o + x] = sum[x] * k; sum[x] += t[add + x] - t[sub + x]; }
    }
  };
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < n; i++) a[i] = px[i * 4 + c];
    blur(a, b); blur(b, b);
    for (let i = 0; i < n; i++) { const d = Math.max(-CAP, Math.min(CAP, (a[i] - b[i]) * amount)); px[i * 4 + c] = a[i] + d; }
  }
}

/** Sharpens a whole canvas in overlapping pieces, so a huge result never has to be held as one block of numbers. */
async function sharpenCanvas(out: HTMLCanvasElement, amount: number, signal: AbortSignal) {
  const g = out.getContext("2d", { willReadFrequently: true })!, B = 1024, M = 16, W = out.width, H = out.height;
  // Each piece is read with a margin (the blur reaches 6 pixels) from a copy, so pieces don't see each other's changes.
  const src = document.createElement("canvas"); src.width = W; src.height = H;
  const sg = src.getContext("2d", { willReadFrequently: true })!; sg.drawImage(out, 0, 0);
  try {
    for (let y = 0; y < H; y += B) for (let x = 0; x < W; x += B) {
      if (signal.aborted) throw new DOMException("Stopped", "AbortError");
      const x0 = Math.max(0, x - M), y0 = Math.max(0, y - M), x1 = Math.min(W, x + B + M), y1 = Math.min(H, y + B + M);
      const img = sg.getImageData(x0, y0, x1 - x0, y1 - y0), alpha = img.data.slice();
      sharpen(img.data, x1 - x0, y1 - y0, amount);
      for (let i = 3; i < alpha.length; i += 4) img.data[i] = alpha[i];
      // Only the piece itself goes back, not its margin (the rectangle is in the image's own coordinates).
      g.putImageData(img, x0, y0, x - x0, y - y0, Math.min(B, W - x), Math.min(B, H - y));
    }
  } finally { src.width = src.height = 0; }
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
/** Edge-preserving smoothing (a small bilateral filter): each pixel averages the pixels within two of it that are close
 * to it in colour. JPEG speckle, blockiness and sensor noise go; edges and real shapes stay. The photo model otherwise
 * reads those flaws as detail and draws them up into scratches and cracks that were never there. `s` is how different
 * (0 to 1) a neighbour may be and still count. */
function cleanUp(src: Uint8ClampedArray, w: number, h: number, s: number): Uint8ClampedArray {
  const R = 2, d = new Uint8ClampedArray(src), sp: number[] = [], offs: [number, number][] = [];
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { offs.push([dx, dy]); sp.push(Math.exp(-(dx * dx + dy * dy) / (2 * (R / 1.5) ** 2))); }
  // Colour closeness by squared difference summed over red, green and blue, from a table.
  const k = 1 / (2 * (s * 255) ** 2), rng = new Float32Array(3 * 255 * 255 + 1);
  for (let i = 0; i < rng.length; i++) rng[i] = Math.exp(-i * k);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, r0 = src[i], g0 = src[i + 1], b0 = src[i + 2];
    let r = 0, g = 0, b = 0, ws = 0;
    for (let o = 0; o < offs.length; o++) {
      const xx = Math.min(w - 1, Math.max(0, x + offs[o][0])), yy = Math.min(h - 1, Math.max(0, y + offs[o][1])), j = (yy * w + xx) * 4;
      const dr = src[j] - r0, dg = src[j + 1] - g0, db = src[j + 2] - b0, wt = sp[o] * rng[dr * dr + dg * dg + db * db];
      r += wt * src[j]; g += wt * src[j + 1]; b += wt * src[j + 2]; ws += wt;
    }
    d[i] = r / ws; d[i + 1] = g / ws; d[i + 2] = b / ws;
  }
  return d;
}

/** A copy of the picture in which fully transparent pixels take the colour of their nearest visible neighbours. Their
 * own colour is usually black, which the AI would otherwise blend into the soft edge as a dark halo. */
function bleed(src: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(src), n = w * h;
  let filled = new Uint8Array(n), todo = 0;
  for (let i = 0; i < n; i++) if (src[i * 4 + 3] > 0) filled[i] = 1; else todo++;
  if (todo === n) return d;
  for (let pass = 0; pass < 24 && todo > 0; pass++) {
    const next = filled.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (filled[i]) continue;
      let r = 0, g = 0, b = 0, c = 0;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && filled[j]) { r += d[j * 4]; g += d[j * 4 + 1]; b += d[j * 4 + 2]; c++; }
      if (c) { d[i * 4] = r / c; d[i * 4 + 1] = g / c; d[i * 4 + 2] = b / c; next[i] = 1; todo--; }
    }
    filled = next;
  }
  return d;
}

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

