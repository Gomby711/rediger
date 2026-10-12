import { compress, getCodec, type AdvancedOptions, type CodecId } from "./codecs";

/** Decodes an encoded image buffer back to raw pixels so we can measure what the encoder did. */
export async function decodeToImageData(buffer: ArrayBuffer, mimeType: string): Promise<ImageData> {
  const bitmap = await createImageBitmap(new Blob([buffer], { type: mimeType }));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
}

function luma(d: Uint8ClampedArray, i: number): number {
  return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
}

/** Luma PSNR in dB. ~40 dB+ is visually indistinguishable; Infinity = identical. */
export function psnr(a: ImageData, b: ImageData): number {
  if (a.width !== b.width || a.height !== b.height) return NaN;
  let sum = 0;
  // Sample every 2nd pixel on big images — keeps the search loop fast without changing the answer meaningfully.
  const step = a.width * a.height > 4_000_000 ? 8 : 4;
  let n = 0;
  for (let i = 0; i < a.data.length; i += step) {
    const d = luma(a.data, i) - luma(b.data, i);
    sum += d * d;
    n++;
  }
  const mse = sum / n;
  return mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
}

/** Heatmap of per-pixel error: dimmed original underneath, error glowing yellow → hot pink where the encoder changed the most. */
export function buildHeatmap(orig: ImageData, comp: ImageData): ImageData | null {
  if (orig.width !== comp.width || orig.height !== comp.height) return null;
  const out = new ImageData(orig.width, orig.height);
  for (let i = 0; i < orig.data.length; i += 4) {
    const err = Math.min(1, (Math.abs(orig.data[i] - comp.data[i]) + Math.abs(orig.data[i + 1] - comp.data[i + 1]) + Math.abs(orig.data[i + 2] - comp.data[i + 2])) / 96);
    const base = luma(orig.data, i) * 0.32;
    const t = Math.pow(err, 0.6);
    // ramp: dark grey → amber → hot pink
    const r = base * (1 - t) + (t < 0.5 ? 255 * (t * 2) : 255) * t;
    const g = base * (1 - t) + (t < 0.5 ? 190 * (t * 2) : 190 * (1 - (t - 0.5) * 2) + 30 * ((t - 0.5) * 2)) * t;
    const b = base * (1 - t) + (t < 0.5 ? 40 : 40 + 50 * ((t - 0.5) * 2)) * t;
    out.data[i] = r;
    out.data[i + 1] = g;
    out.data[i + 2] = b;
    out.data[i + 3] = 255;
  }
  return out;
}

export interface SearchResult {
  quality: number;
  bytes: number;
  score?: number;
}

/**
 * Binary-searches the quality slider. `mode: "size"` finds the highest quality whose file fits under
 * `limit` bytes; `mode: "psnr"` finds the lowest quality that still scores >= `limit` dB against the source.
 */
export async function searchQuality(
  source: ImageData,
  codecId: CodecId,
  advanced: AdvancedOptions,
  mode: "size" | "psnr",
  limit: number,
  onStep?: (step: number, total: number) => void,
): Promise<SearchResult | null> {
  const codec = getCodec(codecId);
  if (codec.isLevelBased) return null; // lossless (OxiPNG): quality isn't a lever

  let lo = 1;
  let hi = 100;
  let best: SearchResult | null = null;
  const total = 7;
  for (let step = 0; step < total && lo <= hi; step++) {
    onStep?.(step + 1, total);
    const mid = Math.round((lo + hi) / 2);
    const { buffer, mimeType } = await compress(source, codecId, mid, advanced);
    if (mode === "size") {
      if (buffer.byteLength <= limit) {
        best = { quality: mid, bytes: buffer.byteLength };
        lo = mid + 1;
      } else hi = mid - 1;
    } else {
      const score = psnr(source, await decodeToImageData(buffer, mimeType));
      if (score >= limit) {
        best = { quality: mid, bytes: buffer.byteLength, score };
        hi = mid - 1;
      } else lo = mid + 1;
    }
  }
  return best;
}
