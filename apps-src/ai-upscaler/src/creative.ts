// Creative mode: the picture is enlarged by Ultra first, then redrawn tile by tile by SD-Turbo, a one-step image model,
// which invents fine detail the way commercial creative upscalers do. Per 512-pixel tile:
//   1. the VAE encoder turns the tile into a 64 × 64 latent;
//   2. noise is mixed in (Creativity sets how much) and SD-Turbo takes it out again in one step, steered by the Style's
//      description, so the detail it puts back is new;
//   3. the VAE decoder turns the latent back into pixels;
//   4. Similarity pulls the broad colour and shape back to the Ultra result; Detail contrast lifts fine detail.
// Tiles overlap and fade into each other. SD-Turbo is Stability AI's (Stability AI Community License, see NOTICE); its
// ONNX files (fp16, about 1.9 GB) are fetched once from Hugging Face and kept in the browser's private file system.
// The Style descriptions are turned into text embeddings ahead of time (models/creative-*.bin), so the 680 MB text
// encoder never has to be downloaded.
import * as ort from "onnxruntime-web/webgpu";

const REPO = "https://huggingface.co/schmuell/sd-turbo-ort-web/resolve/ace89b7d2cd849f9a73914cdbb8a3ea60c853dd1/";
const PARTS = {
  unet: { path: "unet/model.onnx", size: 1733430199, dims: { batch_size: 1, num_channels: 4, height: 64, width: 64, sequence_length: 77, steps: 1 } },
  enc: { path: "vae_encoder/model.onnx", size: 68430468, dims: { batch_size: 1, num_channels: 3, height: 512, width: 512 } },
  dec: { path: "vae_decoder/model.onnx", size: 99094314, dims: { batch_size: 1, num_channels_latent: 4, height_latent: 64, width_latent: 64 } },
} as const;
type Part = keyof typeof PARTS;
export const CREATIVE_BYTES = Object.values(PARTS).reduce((a, p) => a + p.size, 0);
const CACHE = "rediger-creative-sd-turbo-v1";   // the folder in the private file system
const T = 512, OVERLAP = 64, LAT = 64, SF = 0.18215;
/** The largest result Creative redraws (about 36 megapixels: a few minutes on a fast graphics card). */
export const CREATIVE_MAX_PX = 36_000_000;

export type Style = "realistic" | "artistic";
/** The Creative controls, each 0 to 10. */
export interface CreativeOpts { style: Style; creativity: number; contrast: number; similarity: number; seed: number }

/** SD-Turbo's noise schedule: how much of the original survives at each of its 1,000 steps. */
const ALPHAS = (() => {
  const a = new Float64Array(1000), s0 = Math.sqrt(0.00085), s1 = Math.sqrt(0.012);
  let p = 1;
  for (let i = 0; i < 1000; i++) { const b = (s0 + ((s1 - s0) * i) / 999) ** 2; p *= 1 - b; a[i] = p; }
  return a;
})();

/** The browser's private file system (OPFS), where the model files are kept: it takes multi-gigabyte files, written
 * to disk as they stream in. */
async function store(): Promise<FileSystemDirectoryHandle | null> {
  try { return await (await navigator.storage.getDirectory()).getDirectoryHandle(CACHE, { create: true }); } catch { return null; }
}
const fileName = (part: Part) => `${part}.onnx`;

/** Whether all three model files are already in this browser, complete. */
export async function creativeReady(): Promise<boolean> {
  const dir = await store();
  if (!dir) return false;
  try {
    for (const part of Object.keys(PARTS) as Part[]) {
      const f = await (await dir.getFileHandle(fileName(part))).getFile();
      if (f.size !== PARTS[part].size) return false;
    }
    return true;
  } catch { return false; }
}

/** Whether this browser can run Creative at all: it needs WebGPU with half precision. */
export type GpuState = "ok" | "no-webgpu" | "accel-off" | "firefox" | "no-f16";
/** Whether this browser can run Creative, and if not, why: each reason has its own advice. */
export async function creativeSupported(): Promise<GpuState> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
  if (!gpu) return "no-webgpu";
  let a: { features: { has(f: string): boolean } } | null = null;
  try { a = await gpu.requestAdapter(); } catch { /* treated as no adapter */ }
  // WebGPU is there but hands out no graphics card: the browser's graphics acceleration setting is off.
  if (!a) return "accel-off";
  // Firefox's WebGPU rejects some of the model's shaders (tested with Firefox 161 and 162).
  if (/Firefox\//.test(navigator.userAgent)) return "firefox";
  return a.features.has("shader-f16") ? "ok" : "no-f16";
}
export const GPU_ADVICE: Record<Exclude<GpuState, "ok">, string> = {
  "no-webgpu": "Creative needs WebGPU, which this browser doesn't have. Open this page in Chrome, Edge or Safari 26 or later.",
  "accel-off": "This browser has graphics acceleration switched off, so the AI can't use the graphics card. Turn on \u201cUse graphics acceleration when available\u201d (in Chrome: Settings \u203a System), relaunch the browser, and Creative will work. Every other mode gets much faster too.",
  firefox: "Firefox can't run Creative yet: its graphics support doesn't handle this AI model. Open this page in Chrome, Edge or Safari.",
  "no-f16": "This graphics card can't run Creative (it needs half-precision support). Try Chrome or Safari on a newer computer.",
};

/** Downloads (once) and reads one model file, reporting bytes as they arrive. */
async function fetchPart(part: Part, onBytes: (n: number) => void, signal: AbortSignal): Promise<Uint8Array> {
  const { path, size } = PARTS[part], dir = await store();
  if (dir) {
    try {
      const f = await (await dir.getFileHandle(fileName(part))).getFile();
      if (f.size === size) { onBytes(size); return new Uint8Array(await f.arrayBuffer()); }
    } catch { /* not downloaded yet */ }
  }
  const res = await fetch(REPO + path, { signal });
  if (!res.ok || !res.body) throw new Error(`The Creative model couldn't be downloaded (${res.status})`);
  const reader = res.body.getReader();
  if (dir) {
    // Written to disk piece by piece as it arrives, so 1.7 GB never has to sit in memory twice. (Each piece is awaited:
    // Safari stalls near the end when the download is piped into the file in one go.)
    const h = await dir.getFileHandle(fileName(part), { create: true });
    const w = await h.createWritable();
    try {
      for (;;) {
        if (signal.aborted) throw new DOMException("Stopped", "AbortError");
        const { done, value } = await reader.read();
        if (done) break;
        await w.write(value);
        onBytes(value.length);
      }
      await w.close();
      const f = await h.getFile();
      if (f.size !== size) throw new Error("The Creative model download was incomplete; try again");
      return new Uint8Array(await f.arrayBuffer());
    } catch (e) {
      await reader.cancel().catch(() => {});
      await w.abort().catch(() => {});
      await dir.removeEntry(fileName(part)).catch(() => {});
      throw e;
    }
  }
  // No private file system (a private window, say): kept in memory for this visit only.
  const parts: Uint8Array[] = [];
  let len = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); len += value.length; onBytes(value.length);
  }
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

let sessions: Record<Part, ort.InferenceSession> | null = null;
let loading: Promise<Record<Part, ort.InferenceSession>> | null = null;

/** Downloads (first time only) and starts the three models on the graphics card. */
export function loadCreative(onProgress: (k: number, phase: "download" | "start") => void, signal: AbortSignal) {
  if (sessions) return Promise.resolve(sessions);
  loading ??= (async () => {
    const gpuState = await creativeSupported();
    if (gpuState !== "ok") throw new Error(GPU_ADVICE[gpuState]);
    // Asked, not waited on: Firefox shows a prompt for it, and waiting would hold everything until it is answered.
    void navigator.storage?.persist?.().catch(() => {});
    const est = await navigator.storage?.estimate?.().catch(() => null);
    if (est?.quota && est.usage != null && !(await creativeReady()) && est.quota - est.usage < CREATIVE_BYTES * 1.1)
      throw new Error("There isn't room in this browser's storage for the Creative model (about 1.9 GB)");
    let got = 0;
    const out = {} as Record<Part, ort.InferenceSession>;
    // The small files first, so a failure shows quickly; the sessions start one at a time to keep memory low.
    for (const part of ["enc", "dec", "unet"] as Part[]) {
      const bytes = await fetchPart(part, (n) => { got += n; onProgress(got / CREATIVE_BYTES, "download"); }, signal);
      onProgress(got / CREATIVE_BYTES, "start");
      // The model's bytes are used where they are, not copied: the runtime's memory tops out at 4 GB and the main
      // model alone is 1.7 GB (these are the settings of ONNX Runtime's own SD-Turbo example).
      // The main model is too big to be unpacked inside the runtime's 4 GB: it gets a small copy of its structure that
      // points at the weights where they already sit in the downloaded file, which the runtime then reads directly.
      const big = part === "unet", model = big ? externalize(bytes, "weights.bin") : bytes;
      out[part] = await ort.InferenceSession.create(model, {
        executionProviders: ["webgpu"], freeDimensionOverrides: { ...PARTS[part].dims }, logSeverityLevel: 3,
        ...(big ? { externalData: [{ path: "weights.bin", data: bytes }] } : {}),
        enableMemPattern: false, enableCpuMemArena: false,
        extra: { session: { disable_prepacking: "1", use_device_allocator_for_initializers: "1", use_ort_model_bytes_directly: "1", use_ort_model_bytes_for_initializers: "1" } },
      });
    }
    return (sessions = out);
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

const embeds = new Map<Style, Promise<Float32Array>>();
function embedding(style: Style): Promise<Float32Array> {
  let p = embeds.get(style);
  if (!p) {
    const f = `creative-${style}.bin`;
    p = fetch(new URL(`models/${f}?v=${__MODEL_VERSIONS__[f] ?? "0"}`, document.baseURI).href)
      .then((r) => { if (!r.ok) throw new Error("The Creative style couldn't be loaded"); return r.arrayBuffer(); })
      .then((b) => { const h = new Uint16Array(b), o = new Float32Array(h.length); for (let i = 0; i < h.length; i++) o[i] = halfToFloat(h[i]); return o; });
    p.catch(() => embeds.delete(style));
    embeds.set(style, p);
  }
  return p;
}

/** How many tiles Creative redraws for a w × h result. */
export function creativeTiles(w: number, h: number) { return starts(w).length * starts(h).length; }
function starts(n: number) {
  if (n <= T) return [0];
  const s: number[] = [];
  for (let x = 0; ; x += T - OVERLAP) { if (x + T >= n) { s.push(n - T); break; } s.push(x); }
  return s;
}

/** Redraws `out` (already holding the Ultra result) in place. */
export async function creativePass(out: HTMLCanvasElement, o: CreativeOpts, signal: AbortSignal, onTile: () => void) {
  const S = sessions!;
  const W = out.width, H = out.height, ctx = out.getContext("2d", { willReadFrequently: true })!;
  const emb = new ort.Tensor("float32", await embedding(o.style), [1, 77, 1024]);
  // The Ultra result, kept apart: every tile reads and is compared against it, not against redrawn neighbours.
  const base = document.createElement("canvas");
  base.width = W; base.height = H;
  const bctx = base.getContext("2d", { willReadFrequently: true })!;
  bctx.drawImage(out, 0, 0);

  // Creativity 0..10 → how much noise (0.12..0.40 of the way), with a gentle push for more invented detail at the top.
  // (Above about 0.4 the image model starts inventing objects and letters of its own, which no cap can hide.)
  const strength = 0.12 + 0.028 * o.creativity, shift = 1 - 0.01 * Math.max(0, o.creativity - 6);
  const t = Math.max(1, Math.min(999, Math.round(strength * 1000) - 1)), tm = Math.max(1, Math.round(t * shift));
  const a = ALPHAS[t], sa = Math.sqrt(a), sb = Math.sqrt(1 - a);
  // Similarity 0..10 keeps the enlarged picture's shapes, lettering and colours and lets the redraw add only fine
  // detail: everything coarser than `simR` pixels comes from the enlarged picture, and the redraw may move a pixel by
  // at most about `simCap` levels, so it can add grain, pores and weave but can't erase or invent an object.
  const simR = 4 - 0.25 * o.similarity, simCap = 40 - 3 * o.similarity;
  const conK = o.contrast * 0.12;
  const tsv = new ort.Tensor("int64", BigInt64Array.from([BigInt(tm)]), [1]);
  const xs = starts(W), ys = starts(H);
  let n = 0;
  try {
    // While the processor does one tile's colour work, the graphics card is already encoding the next tile.
    const P = T * T, L = LAT * LAT * 4, tw = Math.min(T, W), th = Math.min(T, H);
    const prep = (x0: number, y0: number) => {
      const src = bctx.getImageData(x0, y0, tw, th).data;
      // The tile as the model takes it: 512 × 512 (a small picture is padded by repeating its edge), -1..1, planar.
      const rgb = new Float32Array(3 * P);
      for (let yy = 0; yy < T; yy++) {
        const sy = Math.min(yy, th - 1);
        for (let xx = 0; xx < T; xx++) {
          const s = (sy * tw + Math.min(xx, tw - 1)) * 4, d = yy * T + xx;
          rgb[d] = src[s]; rgb[d + P] = src[s + 1]; rgb[d + 2 * P] = src[s + 2];
        }
      }
      const half = new Uint16Array(3 * P);
      for (let i = 0; i < 3 * P; i++) half[i] = floatToHalf(rgb[i] / 127.5 - 1);
      const enc = S.enc.run({ sample: new ort.Tensor("float16", half, [1, 3, T, T]) });
      enc.catch(() => {});   // a stopped run may leave the last one unread
      return { x0, y0, rgb, enc };
    };
    const finish = (job: ReturnType<typeof prep>, dec: Float32Array) => {
      const { x0, y0, rgb } = job;
      // Back to 0..255, then Similarity and Detail contrast, channel by channel.
      const img = new ImageData(tw, th), px = img.data;
      const yv = new Float32Array(P), diff = new Float32Array(P);
      for (let c = 0; c < 3; c++) {
        for (let i = 0; i < P; i++) yv[i] = (Math.max(-1, Math.min(1, dec[c * P + i])) + 1) * 127.5;
        {
          // blur(original) − blur(redraw) is blur(original − redraw): one blur instead of two, the same result.
          const rc = rgb.subarray(c * P, (c + 1) * P);
          for (let i = 0; i < P; i++) diff[i] = rc[i] - yv[i];
          const ld = blur(diff, simR);
          // The redraw's change, softly capped (tanh): small texture passes through, big changes are held back.
          for (let i = 0; i < P; i++) { const d = yv[i] + ld[i] - rc[i]; yv[i] = rc[i] + simCap * Math.tanh(d / simCap); }
        }
        if (conK > 0) { const ly = blur(yv, 3); for (let i = 0; i < P; i++) yv[i] += conK * (yv[i] - ly[i]); }
        for (let yy = 0; yy < th; yy++) for (let xx = 0; xx < tw; xx++) px[(yy * tw + xx) * 4 + c] = yv[yy * T + xx] + 0.5;
      }
      // Fade in over the overlap with the tiles already drawn to the left and above.
      for (let yy = 0; yy < th; yy++) {
        const fy = y0 > 0 ? Math.min(1, (yy + 0.5) / OVERLAP) : 1;
        for (let xx = 0; xx < tw; xx++) {
          const fx = x0 > 0 ? Math.min(1, (xx + 0.5) / OVERLAP) : 1;
          px[(yy * tw + xx) * 4 + 3] = 255 * fx * fy;
        }
      }
      const tile = document.createElement("canvas");
      tile.width = tw; tile.height = th; tile.getContext("2d")!.putImageData(img, 0, 0);
      ctx.drawImage(tile, x0, y0);
      tile.width = tile.height = 0;
      n++; onTile();
    };
    const tiles = ys.flatMap((y0) => xs.map((x0) => [x0, y0] as const));
    let next = prep(...tiles[0]);
    for (let i = 0; i < tiles.length; i++) {
      if (signal.aborted) throw new DOMException("Stopped", "AbortError");
      const job = next, e = await job.enc;
      // float16 arrives as Float16Array where the browser has one, else as raw Uint16Array bits; both are read as bits.
      const ld = await e.latent_sample.getData() as Uint16Array, lh = new Uint16Array(ld.buffer, ld.byteOffset, ld.length);
      e.latent_sample.dispose();
      const xt = new Float32Array(L), rnd = gauss(o.seed * 7919 + i);
      for (let j = 0; j < L; j++) xt[j] = sa * halfToFloat(lh[j]) * SF + sb * rnd();
      if (signal.aborted) throw new DOMException("Stopped", "AbortError");
      const u = await S.unet.run({ sample: new ort.Tensor("float32", xt, [1, 4, LAT, LAT]), timestep: tsv, encoder_hidden_states: emb });
      const eps = await u.out_sample.getData() as Float32Array; u.out_sample.dispose();
      const x0l = new Float32Array(L);
      for (let j = 0; j < L; j++) x0l[j] = (xt[j] - sb * eps[j]) / sa / SF;
      const dres = await S.dec.run({ latent_sample: new ort.Tensor("float32", x0l, [1, 4, LAT, LAT]) });
      const dec = await dres.sample.getData() as Float32Array; dres.sample.dispose();
      if (signal.aborted) throw new DOMException("Stopped", "AbortError");
      if (i + 1 < tiles.length) next = prep(...tiles[i + 1]);
      finish(job, dec);
      if (!document.hidden) await new Promise((r) => setTimeout(r, 0));
    }
    // See-through areas stay as the original had them.
    ctx.save(); ctx.globalCompositeOperation = "destination-in"; ctx.drawImage(base, 0, 0); ctx.restore();
  } finally { base.width = base.height = 0; }
}

// ---------- ONNX files: weights moved out by reference ----------
// An ONNX file is a protocol buffer: ModelProto › graph (field 7) › initializer (field 5) › raw_data (field 9). The
// structure is rewritten with every raw_data replaced by external_data (field 13: location, offset, length) and
// data_location = EXTERNAL (field 14), where offset and length point into the original file's bytes.
function readVarint(b: Uint8Array, p: number): [number, number] {
  let v = 0, m = 1, x: number;
  do { x = b[p++]; v += (x & 0x7f) * m; m *= 128; } while (x & 0x80);
  return [v, p];
}
function varint(n: number): number[] {
  const out: number[] = [];
  while (n >= 128) { out.push((n % 128) | 0x80); n = Math.floor(n / 128); }
  out.push(n);
  return out;
}
interface Field { f: number; w: number; s: number; ds: number; de: number }
function fields(b: Uint8Array, start: number, end: number): Field[] {
  const out: Field[] = [];
  let p = start;
  while (p < end) {
    const s = p, [tag, q] = readVarint(b, p), f = Math.floor(tag / 8), w = tag & 7;
    let ds = q, de: number;
    if (w === 0) de = readVarint(b, q)[1];
    else if (w === 1) de = q + 8;
    else if (w === 5) de = q + 4;
    else if (w === 2) { const [len, r] = readVarint(b, q); ds = r; de = r + len; }
    else throw new Error("The Creative model file isn't in the expected format");
    out.push({ f, w, s, ds, de });
    p = de;
  }
  return out;
}
const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const lenField = (f: number, body: Uint8Array) => concat([Uint8Array.from([...varint(f * 8 + 2), ...varint(body.length)]), body]);
const utf8 = (t: string) => new TextEncoder().encode(t);

function externalize(b: Uint8Array, location: string): Uint8Array {
  const tensor = (fl: Field) => {
    const parts: Uint8Array[] = [];
    let off = -1, len = 0;
    for (const t of fields(b, fl.ds, fl.de)) {
      if (t.f === 9 && t.w === 2) { off = t.ds; len = t.de - t.ds; }
      else if (t.f !== 14) parts.push(b.subarray(t.s, t.de));
    }
    // Small tensors stay inline: the runtime reads some of them while working out shapes, before external data loads.
    if (off < 0 || len < 1024) return b.subarray(fl.s, fl.de);
    for (const [k, v] of [["location", location], ["offset", String(off)], ["length", String(len)]])
      parts.push(lenField(13, concat([lenField(1, utf8(k)), lenField(2, utf8(v))])));
    parts.push(Uint8Array.of(14 * 8, 1));
    return lenField(5, concat(parts));
  };
  const graph = (fl: Field) => lenField(7, concat(fields(b, fl.ds, fl.de).map((g) => (g.f === 5 && g.w === 2 ? tensor(g) : b.subarray(g.s, g.de)))));
  return concat(fields(b, 0, b.length).map((m) => (m.f === 7 && m.w === 2 ? graph(m) : b.subarray(m.s, m.de))));
}

/** Gaussian blur (sigma r) of one 512 × 512 channel, edges extended. */
function blur(a: Float32Array, r: number): Float32Array {
  const R = Math.ceil(r * 3), k = new Float32Array(2 * R + 1);
  let s = 0;
  for (let i = -R; i <= R; i++) { k[i + R] = Math.exp(-0.5 * (i / r) ** 2); s += k[i + R]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  // Each pass copies a row (or column) into a buffer padded with its edge values, so the inner loop needs no clamping.
  const buf = new Float32Array(T + 2 * R), tmp = new Float32Array(T * T), out = new Float32Array(T * T), K = k.length;
  const pass = (src: Float32Array, dst: Float32Array, at: (line: number, i: number) => number) => {
    for (let line = 0; line < T; line++) {
      for (let i = 0; i < T; i++) buf[i + R] = src[at(line, i)];
      const first = buf[R], last = buf[R + T - 1];
      for (let i = 0; i < R; i++) { buf[i] = first; buf[R + T + i] = last; }
      for (let i = 0; i < T; i++) {
        let v = 0;
        for (let j = 0; j < K; j++) v += k[j] * buf[i + j];
        dst[at(line, i)] = v;
      }
    }
  };
  pass(a, tmp, (y, x) => y * T + x);
  pass(tmp, out, (x, y) => y * T + x);
  return out;
}

/** Seeded standard normal numbers (mulberry32 and Box-Muller), so a tile's noise doesn't depend on timing. */
function gauss(seed: number) {
  let s = seed >>> 0, spare: number | null = null;
  const u = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
  return () => {
    if (spare !== null) { const v = spare; spare = null; return v; }
    const r = Math.sqrt(-2 * Math.log(u())), th = 2 * Math.PI * u();
    spare = r * Math.sin(th);
    return r * Math.cos(th);
  };
}

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function floatToHalf(v: number) {
  f32[0] = v;
  const x = u32[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? sign : sign | ((m | 0x800000) >> (1 - e + 13));
  if (e >= 31) return sign | 0x7c00;
  return sign | (e << 10) | ((m + 0x1000) >> 13);
}
function halfToFloat(b: number) {
  const s = b & 0x8000 ? -1 : 1, e = (b >> 10) & 0x1f, m = b & 0x3ff;
  return e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
}
