// Per-page heavy jobs. All run inside a Web Worker.

import type { TiffInfo } from "./tiff";
import { inspectImage } from "./formats";
import { outputLayout, readRows } from "./rows";
import { PixelHash } from "./hash";
import { PngFilter } from "./pngfilter";
import { ScratchWriter, getScratchFile } from "./storage";
import { JpegEncoder, predictJpegSize } from "./jpeg";
import { assemblePdf, type PdfPageSpec } from "./pdf";
import { verifyPdf } from "./verify";
import { heicToTiff } from "./heic";

export class Cancelled extends Error {
  constructor() { super("Cancelled"); }
}

export interface TaskCtx {
  progress(p: Record<string, unknown>): void;
  cancelled(): boolean;
}

const STAGE = 1 << 20;

// 16 → 8 bit with correct rounding (CLAUDE.md §2): (v * 255 + 32767) // 65535.
let LUT16: Uint8Array | null = null;
function lut16(): Uint8Array {
  if (!LUT16) {
    LUT16 = new Uint8Array(65536);
    for (let v = 0; v < 65536; v++) LUT16[v] = Math.floor((v * 255 + 32767) / 65535);
  }
  return LUT16;
}

/** Output row (PDF layout) → 8-bit samples, same channel count. */
function to8bit(row: Uint8Array, info: TiffInfo): Uint8Array {
  if (info.bitsPerSample === 8) return row;
  if (info.bitsPerSample === 16) {
    const lut = lut16();
    const out = new Uint8Array(row.length >> 1);
    for (let i = 0, j = 0; i < out.length; i++, j += 2) out[i] = lut[(row[j] << 8) | row[j + 1]];
    return out;
  }
  // 1/2/4-bit gray: scale each packed sample to 0–255.
  const b = info.bitsPerSample;
  const per = 8 / b, mask = (1 << b) - 1, scale = 255 / mask;
  const out = new Uint8Array(info.width);
  for (let x = 0; x < info.width; x++) out[x] = Math.round(((row[(x / per) | 0] >> (8 - b * ((x % per) + 1))) & mask) * scale);
  return out;
}

/** 8-bit samples → RGBA for on-screen previews only (CMYK is approximated). */
function toRgba(s8: Uint8Array, info: TiffInfo, x0: number, count: number, step: number, dst: Uint8ClampedArray, dOff: number) {
  const n = info.colorChannels;
  const inv = info.photometric === 0;
  let d = dOff;
  for (let i0 = 0; i0 < count; i0++) {
    const fx = x0 + i0 * step;
    // Box-average the span [fx, fx+step) horizontally.
    const a = Math.floor(fx), b = Math.max(a + 1, Math.min(Math.floor(fx + step), info.width));
    let r = 0, g = 0, bl = 0;
    for (let x = a; x < b; x++) {
      const i = x * n;
      if (n === 1) { const v = inv ? 255 - s8[i] : s8[i]; r += v; g += v; bl += v; }
      else if (n === 3) { r += s8[i]; g += s8[i + 1]; bl += s8[i + 2]; }
      else {
        const k = 255 - s8[i + 3];
        r += ((255 - s8[i]) * k) / 255; g += ((255 - s8[i + 1]) * k) / 255; bl += ((255 - s8[i + 2]) * k) / 255;
      }
    }
    const c = b - a;
    dst[d] = r / c; dst[d + 1] = g / c; dst[d + 2] = bl / c; dst[d + 3] = 255;
    d += 4;
  }
}

export async function taskHeic(file: File, outName: string, ctx: TaskCtx) {
  return heicToTiff(file, outName, (f) => ctx.progress({ frac: f }));
}

export async function taskInspect(file: File) {
  return inspectImage(file);
}

/** Upright size of a JPEG (EXIF orientations 5–8 swap width and height). */
export function uprightDims(info: TiffInfo): [number, number] {
  return info.format === "jpeg" && info.orientation >= 5 ? [info.height, info.width] : [info.width, info.height];
}

/**
 * JPEG previews come from the browser's own decoder (the JPEG itself is never re-encoded), drawn upright.
 * Works whether or not the browser applies EXIF orientation itself, and whether or not it honours
 * createImageBitmap's resize options (Safari doesn't): the result is always drawn at the asked size.
 * (sx, sy, sw, sh) is a crop in upright coordinates.
 */
async function jpegPreview(file: File, info: TiffInfo, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number) {
  const [W, H] = uprightDims(info);
  const whole = sx === 0 && sy === 0 && sw === W && sh === H;
  let bmp: ImageBitmap;
  try {
    bmp = whole && info.orientation === 1
      ? await createImageBitmap(file, { resizeWidth: dw, resizeHeight: dh, resizeQuality: "medium" })
      : await createImageBitmap(file);
  } catch {
    throw new Error("Preview unavailable — the browser couldn't decode this JPEG for display (it is still placed in the PDF as-is).");
  }
  const c = new OffscreenCanvas(dw, dh);
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  const o = info.orientation;
  // Did the browser already turn it upright? (Its size then matches the upright size, or the requested one.)
  const applied = o === 1 || (bmp.width === W && bmp.height === H && (W !== H || o === 3 || o === 2 || o === 4));
  if (applied) {
    if (whole && o === 1) g.drawImage(bmp, 0, 0, dw, dh);
    else g.drawImage(bmp, sx, sy, sw, sh, 0, 0, dw, dh);
  } else {
    // Rotate/flip into an upright canvas first, then crop + scale from it.
    const up = new OffscreenCanvas(W, H);
    const u = up.getContext("2d")!;
    const [a, b, cc, d, e, f] = (({
      2: [-1, 0, 0, 1, W, 0], 3: [-1, 0, 0, -1, W, H], 4: [1, 0, 0, -1, 0, H],
      5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, W, 0], 7: [0, -1, -1, 0, W, H], 8: [0, -1, 1, 0, 0, H],
    }) as Record<number, number[]>)[o] ?? [1, 0, 0, 1, 0, 0];
    u.setTransform(a, b, cc, d, e, f);
    u.drawImage(bmp, 0, 0);
    g.drawImage(up, sx, sy, sw, sh, 0, 0, dw, dh);
  }
  bmp.close();
  return g.getImageData(0, 0, dw, dh).data;
}

export async function taskThumb(file: File, info: TiffInfo, maxDim: number, ctx: TaskCtx) {
  if (info.format === "jpeg") {
    const [W, H] = uprightDims(info);
    const s = Math.min(1, maxDim / Math.max(W, H));
    const w = Math.max(1, Math.round(W * s)), h = Math.max(1, Math.round(H * s));
    return { rgba: await jpegPreview(file, info, 0, 0, W, H, w, h), w, h };
  }
  const scale = Math.min(1, maxDim / Math.max(info.width, info.height));
  const tw = Math.max(1, Math.round(info.width * scale));
  const th = Math.max(1, Math.round(info.height * scale));
  const rowFor = new Int32Array(th);
  const snapToStrip = info.format === "tiff" && !info.tiled && info.compression !== 1 && info.segHeight > 1 && Math.ceil(info.height / info.segHeight) >= th / 2;
  const wanted = new Set<number>();
  for (let ty = 0; ty < th; ty++) {
    rowFor[ty] = Math.min(info.height - 1, Math.floor(((ty + 0.5) * info.height) / th));
    // Compressed strips: when there are at least as many strips as preview rows, sample each strip's
    // first row so only one row per strip has to be decompressed (invisible at preview size).
    if (snapToStrip) rowFor[ty] = Math.floor(rowFor[ty] / info.segHeight) * info.segHeight;
    wanted.add(rowFor[ty]);
  }
  const rgba = new Uint8ClampedArray(tw * th * 4);
  const step = info.width / tw;
  const rowsTo = new Map<number, number[]>();
  for (let ty = 0; ty < th; ty++) {
    const list = rowsTo.get(rowFor[ty]) ?? [];
    list.push(ty);
    rowsTo.set(rowFor[ty], list);
  }
  let done = 0;
  for await (const [y, row] of readRows(file, info, { want: (y) => wanted.has(y), sparse: true })) {
    if (ctx.cancelled()) throw new Cancelled();
    const s8 = to8bit(row, info);
    for (const ty of rowsTo.get(y)!) {
      toRgba(s8, info, 0, tw, step, rgba, ty * tw * 4);
    }
    if ((++done & 15) === 0) ctx.progress({ frac: done / wanted.size });
  }
  return { rgba, w: tw, h: th };
}

/** Raw 1:1 crop straight from the source TIFF pixels (CLAUDE.md failure mode 2 check). */
export async function taskCrop(file: File, info: TiffInfo, x: number, y: number, w: number, h: number) {
  x = Math.max(0, Math.min(info.width - 1, Math.round(x)));
  y = Math.max(0, Math.min(info.height - 1, Math.round(y)));
  w = Math.min(w, info.width - x);
  h = Math.min(h, info.height - y);
  if (info.format === "jpeg") return { rgba: await jpegPreview(file, info, x, y, w, h, w, h), w, h, x, y };
  const rgba = new Uint8ClampedArray(w * h * 4);
  for await (const [ry, row] of readRows(file, info, { want: (r) => r >= y && r < y + h, endRow: y + h, sparse: true })) {
    toRgba(to8bit(row, info), info, x, w, 1, rgba, (ry - y) * w * 4);
  }
  return { rgba, w, h, x, y };
}

/**
 * Lossless page stream: every source sample, PNG-predicted, Flate-compressed.
 * Returns the stream length and a fingerprint of the exact samples written.
 */
export async function taskLossless(file: File, info: TiffInfo, outName: string, abortAbove: number, ctx: TaskCtx) {
  if (info.format === "jpeg") {
    // Original JPEG bytes go into the PDF untouched; fingerprint them for verification.
    const hash = new PixelHash();
    const CH = 8 << 20;
    for (let o = 0; o < file.size; o += CH) {
      if (ctx.cancelled()) throw new Cancelled();
      hash.update(new Uint8Array(await file.slice(o, Math.min(file.size, o + CH)).arrayBuffer()));
      ctx.progress({ rows: Math.round((Math.min(file.size, o + CH) / file.size) * info.height), compressed: Math.min(file.size, o + CH) });
    }
    return { aborted: false as const, length: file.size, hash: hash.digest(), rows: info.height, passthrough: true };
  }
  const layout = outputLayout(info);
  const bpp = Math.max(1, Math.ceil((layout.channels * layout.bitsPerComponent) / 8));
  const filter = new PngFilter(layout.rowBytes, bpp);
  const hash = new PixelHash();
  const sink = await ScratchWriter.create(outName);
  try {
    const cs = new CompressionStream("deflate");
    const writer = cs.writable.getWriter();
    let compressed = 0;
    let tooBig = false;
    const pump = (async () => {
      const reader = cs.readable.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        sink.write(value);
        compressed += value.length;
        if (abortAbove > 0 && compressed > abortAbove) tooBig = true;
      }
    })();
    pump.catch(() => {}); // surfaced via `await pump` below; silences the abort path

    let stage = new Uint8Array(STAGE);
    let fill = 0;
    let rows = 0;
    const flush = async () => {
      if (!fill) return;
      const chunk = stage.subarray(0, fill);
      stage = new Uint8Array(STAGE);
      fill = 0;
      await writer.ready;
      await writer.write(chunk);
    };
    for await (const [, row] of readRows(file, info)) {
      if (ctx.cancelled()) throw new Cancelled();
      hash.update(row);
      const f = filter.filter(row);
      if (fill + f.length > stage.length) await flush();
      if (f.length > stage.length) { await writer.write(f as Uint8Array<ArrayBuffer>); } else { stage.set(f, fill); fill += f.length; }
      rows++;
      if ((rows & 63) === 0) {
        ctx.progress({ rows, compressed });
        if (tooBig) {
          await writer.abort().catch(() => {});
          return { aborted: true as const, compressed };
        }
      }
    }
    await flush();
    await writer.close();
    await pump;
    if (rows !== info.height) throw new Error(`Decoded ${rows} rows, expected ${info.height}.`);
    ctx.progress({ rows, compressed });
    return { aborted: false as const, length: sink.pos, hash: hash.digest(), rows };
  } finally {
    sink.close();
  }
}

function jpegComps(info: TiffInfo): 1 | 3 {
  if (info.format === "jpeg") throw new Error("JPEG sources are never re-encoded.");
  if (info.colorModel === "rgb") return 3;
  if (info.colorModel === "gray" && info.bitsPerSample !== 1) return 1;
  throw new Error(`${info.colorModel?.toUpperCase()} ${info.bitsPerSample}-bit pages can't be JPEG-encoded without changing their colors — use lossless mode.`);
}

/** Statistics pass: exact optimal-Huffman size prediction for quality q (no output written). */
export async function taskJpegStats(file: File, info: TiffInfo, quality: number, dpi: [number, number], ctx: TaskCtx) {
  const comps = jpegComps(info);
  const enc = new JpegEncoder(info.width, info.height, comps, quality, { kind: "stats" }, dpi[0], dpi[1]);
  let rows = 0;
  for await (const [, row] of readRows(file, info)) {
    if (ctx.cancelled()) throw new Cancelled();
    enc.pushRow(to8bit(row, info));
    if ((++rows & 127) === 0) ctx.progress({ rows });
  }
  return { predicted: predictJpegSize(enc.stats, comps) };
}

/** Two-pass optimized JPEG (stats → optimal tables → encode), always 4:4:4. */
export async function taskJpegEncode(file: File, info: TiffInfo, quality: number, dpi: [number, number], outName: string, ctx: TaskCtx) {
  const comps = jpegComps(info);
  const stats = new JpegEncoder(info.width, info.height, comps, quality, { kind: "stats" }, dpi[0], dpi[1]);
  let rows = 0;
  for await (const [, row] of readRows(file, info)) {
    if (ctx.cancelled()) throw new Cancelled();
    stats.pushRow(to8bit(row, info));
    if ((++rows & 127) === 0) ctx.progress({ rows, pass: 1 });
  }
  const tables = stats.tables();
  const sink = await ScratchWriter.create(outName);
  try {
    const enc = new JpegEncoder(info.width, info.height, comps, quality, { kind: "encode", tables, out: (b) => sink.write(b) }, dpi[0], dpi[1]);
    rows = 0;
    for await (const [, row] of readRows(file, info)) {
      if (ctx.cancelled()) throw new Cancelled();
      enc.pushRow(to8bit(row, info));
      if ((++rows & 127) === 0) ctx.progress({ rows, pass: 2 });
    }
    enc.finish();
    return { length: sink.pos };
  } finally {
    sink.close();
  }
}

export async function taskAssemble(pages: PdfPageSpec[], outName: string, meta: { title: string; buildId: string }, ctx: TaskCtx) {
  const size = await assemblePdf(pages, outName, meta, (c, t) => ctx.progress({ frac: t ? c / t : 1 }));
  return { size };
}

export async function taskVerify(outName: string, deep: boolean, ctx: TaskCtx) {
  const file = await getScratchFile(outName);
  return verifyPdf(file, { deep, onProgress: (page, frac) => ctx.progress({ page, frac }) });
}
