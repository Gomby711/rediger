export type CodecId = "mozjpeg" | "oxipng" | "webp" | "browser-jpeg" | "browser-png" | "browser-webp";

export interface CodecOption {
  id: CodecId;
  label: string;
  /** file extension used for the downloaded file */
  extension: string;
  mimeType: string;
  /** true = uses a real wasm codec (jSquash); false = native canvas.toBlob */
  wasm: boolean;
  /** true = the "quality" control is an effort/level (0-6) rather than a 0-100 quality */
  isLevelBased: boolean;
}

export const CODECS: CodecOption[] = [
  { id: "mozjpeg", label: "MozJPEG", extension: "jpg", mimeType: "image/jpeg", wasm: true, isLevelBased: false },
  { id: "oxipng", label: "OxiPNG", extension: "png", mimeType: "image/png", wasm: true, isLevelBased: true },
  { id: "webp", label: "WebP", extension: "webp", mimeType: "image/webp", wasm: true, isLevelBased: false },
  { id: "browser-jpeg", label: "Browser JPEG", extension: "jpg", mimeType: "image/jpeg", wasm: false, isLevelBased: false },
  { id: "browser-png", label: "Browser PNG", extension: "png", mimeType: "image/png", wasm: false, isLevelBased: false },
  { id: "browser-webp", label: "Browser WebP", extension: "webp", mimeType: "image/webp", wasm: false, isLevelBased: false },
];

export function getCodec(id: CodecId): CodecOption {
  const codec = CODECS.find((c) => c.id === id);
  if (!codec) throw new Error(`Unknown codec ${id}`);
  return codec;
}

// --- Advanced settings ------------------------------------------------
// These mirror the real encoder option structs the wasm codecs accept
// (the same ones Squoosh's own Options panel exposes), not invented UI.

export type AdvancedFieldSpec =
  | { key: string; label: string; type: "boolean"; default: boolean }
  | { key: string; label: string; type: "select"; options: { value: number; label: string }[]; default: number };

export const ADVANCED_FIELDS: Partial<Record<CodecId, AdvancedFieldSpec[]>> = {
  mozjpeg: [
    { key: "progressive", label: "Progressive", type: "boolean", default: true },
    { key: "baseline", label: "Baseline", type: "boolean", default: false },
    { key: "arithmetic", label: "Arithmetic coding", type: "boolean", default: false },
    { key: "optimize_coding", label: "Optimize Huffman tables", type: "boolean", default: true },
    {
      key: "chroma_subsample",
      label: "Chroma subsampling",
      type: "select",
      options: [
        { value: 1, label: "4:4:4 (best quality)" },
        { value: 2, label: "4:2:0 (smaller file)" },
      ],
      default: 2,
    },
  ],
  webp: [
    { key: "lossless", label: "Lossless", type: "boolean", default: false },
    { key: "use_sharp_yuv", label: "Sharp YUV", type: "boolean", default: false },
    {
      key: "method",
      label: "Encoding method (slower = smaller)",
      type: "select",
      options: [0, 1, 2, 3, 4, 5, 6].map((v) => ({ value: v, label: String(v) })),
      default: 4,
    },
  ],
  oxipng: [
    { key: "interlace", label: "Interlacing", type: "boolean", default: false },
    { key: "optimiseAlpha", label: "Optimize alpha channel", type: "boolean", default: true },
  ],
};

export type AdvancedOptions = Record<string, number | boolean>;

export function defaultAdvancedOptions(codecId: CodecId): AdvancedOptions {
  const fields = ADVANCED_FIELDS[codecId] ?? [];
  const opts: AdvancedOptions = {};
  for (const field of fields) opts[field.key] = field.default;
  return opts;
}

interface CompressResult {
  buffer: ArrayBuffer;
  mimeType: string;
}

/**
 * Runs the real jSquash/WASM codecs (the same builds Squoosh itself ships)
 * for mozjpeg/oxipng/webp, or falls back to native canvas.toBlob for the
 * "Browser" options, which is how Squoosh's own "Browser" codec works too.
 */
/* ---------- Encoding off the main thread ----------
   MozJPEG, WebP and OxiPNG take from tens of milliseconds to seconds per encode. They run in a worker so the interface
   (sliders, zoom, panels, animations) never freezes while they work. Jobs run one at a time; within a lane, a job that
   is still waiting is replaced by a newer one, so dragging the quality slider only ever encodes the latest setting
   (the caller already ignores results it no longer needs). Without workers the encoders run here as before. */
export class Superseded extends Error {}
type Job = { id: number; lane: string; msg: unknown; resolve: (r: CompressResult) => void; reject: (e: unknown) => void };
let worker: Worker | null | undefined;
let running: Job | null = null;
const waiting: Job[] = [];
let nextId = 1;

function codecWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./codec.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; buffer?: ArrayBuffer; mimeType?: string; error?: string }>) => {
      const job = running;
      if (!job || job.id !== e.data.id) return;
      running = null;
      if (e.data.ok) job.resolve({ buffer: e.data.buffer!, mimeType: e.data.mimeType! });
      else job.reject(new Error(e.data.error));
      pump();
    };
    worker.onerror = () => {
      // The worker could not start (or crashed): fall back to encoding here, including the job in flight.
      worker = null;
      const stuck = [...(running ? [running] : []), ...waiting.splice(0)];
      running = null;
      for (const j of stuck) {
        const m = j.msg as { data: ImageData; codecId: CodecId; quality: number; advanced: AdvancedOptions };
        encodeHere(m.data, m.codecId, m.quality, m.advanced).then(j.resolve, j.reject);
      }
    };
  } catch {
    worker = null;
  }
  return worker;
}

function pump() {
  if (running || !waiting.length || !worker) return;
  running = waiting.shift()!;
  worker.postMessage({ id: running.id, ...(running.msg as object) });
}

export async function compress(
  imageData: ImageData,
  codecId: CodecId,
  quality: number,
  advanced: AdvancedOptions = {},
  lane = "",
): Promise<CompressResult> {
  const codec = getCodec(codecId);
  if (!codec.wasm) return compressWithCanvas(imageData, codec.mimeType, quality / 100);
  const w = codecWorker();
  if (!w) return encodeHere(imageData, codecId, quality, advanced);
  return new Promise<CompressResult>((resolve, reject) => {
    if (lane) {
      for (let i = waiting.length - 1; i >= 0; i--) {
        if (waiting[i].lane === lane) waiting.splice(i, 1)[0].reject(new Superseded("superseded by a newer encode"));
      }
    }
    waiting.push({ id: nextId++, lane, msg: { data: imageData, codecId, quality, advanced }, resolve, reject });
    pump();
  });
}

/** The WebAssembly encoders themselves (used by the worker, and here when workers are unavailable). */
export async function encodeHere(
  imageData: ImageData,
  codecId: CodecId,
  quality: number,
  advanced: AdvancedOptions = {},
): Promise<CompressResult> {
  const codec = getCodec(codecId);

  switch (codecId) {
    case "mozjpeg": {
      const { default: encode } = await import("@jsquash/jpeg/encode");
      const buffer = await encode(imageData, { quality, ...advanced } as any);
      return { buffer, mimeType: codec.mimeType };
    }
    case "webp": {
      const { default: encode } = await import("@jsquash/webp/encode");
      const buffer = await encode(imageData, { quality, ...advanced } as any);
      return { buffer, mimeType: codec.mimeType };
    }
    case "oxipng": {
      const { default: encodePng } = await import("@jsquash/png/encode");
      const { default: optimise } = await import("@jsquash/oxipng/optimise");
      const rawPng = await encodePng(imageData);
      // quality (0-100) is mapped to oxipng's effort level (0-6, higher = smaller/slower)
      const level = Math.round((quality / 100) * 6);
      const buffer = await optimise(rawPng, { level, ...advanced } as any);
      return { buffer, mimeType: codec.mimeType };
    }
    default:
      throw new Error(`Unhandled codec ${codecId}`);
  }
}

function compressWithCanvas(imageData: ImageData, mimeType: string, quality: number): Promise<CompressResult> {
  const canvas = document.createElement("canvas");
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(imageData, 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) return reject(new Error("canvas.toBlob failed"));
        resolve({ buffer: await blob.arrayBuffer(), mimeType });
      },
      mimeType,
      quality,
    );
  });
}
