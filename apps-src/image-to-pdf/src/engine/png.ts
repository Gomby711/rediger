// PNG sources: inspection (IHDR / pHYs / iCCP / tRNS) and streaming row decode.
// PNG is already lossless; rows come out in the same PDF sample layout as TIFF
// rows (rows.ts), so the identical Flate → verify pipeline applies.

import { Unzlib, unzlibSync } from "fflate";
import { PngUnfilter } from "./pngfilter";
import type { ImageInfo } from "./tiff";

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
const WINDOW = 8 << 20;

/** Sequential reader over the file with a large buffer, for scanning chunk headers. */
class Scanner {
  private start = 0;
  private buf = new Uint8Array(0);
  constructor(private file: Blob) {}
  async bytes(off: number, len: number): Promise<Uint8Array> {
    if (off >= this.start && off + len <= this.start + this.buf.length) return this.buf.subarray(off - this.start, off - this.start + len);
    this.buf = new Uint8Array(await this.file.slice(off, Math.min(this.file.size, off + Math.max(len, WINDOW))).arrayBuffer());
    this.start = off;
    return this.buf.subarray(0, len);
  }
}

const u32 = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

/** Snap a pixels-per-meter value back to the whole DPI it was written from (Photoshop/pypng round DPI to integer ppm). */
function ppmToDpi(ppm: number): number {
  const dpi = ppm * 0.0254;
  const n = Math.round(dpi);
  return Math.round(n / 0.0254) === ppm ? n : dpi;
}

export async function inspectPng(file: Blob): Promise<ImageInfo> {
  const sc = new Scanner(file);
  const sig = await sc.bytes(0, 8);
  if (!SIG.every((v, i) => sig[i] === v)) throw new Error("Not a PNG file.");
  let off = 8;
  let ihdr: Uint8Array | null = null;
  let palette: Uint8Array | null = null;
  let trns = false;
  let ppm: [number, number, number] | null = null;
  let icc: Uint8Array | null = null;
  let software = "";
  const idat: [number, number][] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  while (off + 8 <= file.size) {
    const h = await sc.bytes(off, 8);
    const len = u32(h, 0);
    const type = String.fromCharCode(h[4], h[5], h[6], h[7]);
    const data = off + 8;
    if (type === "IDAT") idat.push([data, len]);
    else if (type === "IHDR") ihdr = (await sc.bytes(data, 13)).slice();
    else if (type === "PLTE") palette = (await sc.bytes(data, len)).slice();
    else if (type === "tRNS") trns = true;
    else if (type === "pHYs") { const b = await sc.bytes(data, 9); ppm = [u32(b, 0), u32(b, 4), b[8]]; }
    else if (type === "iCCP" && len < 16 << 20) {
      const b = (await sc.bytes(data, len)).slice();
      const z = b.indexOf(0);
      try { icc = unzlibSync(b.subarray(z + 2)); } catch { warnings.push("Embedded ICC profile is damaged and was skipped."); }
    } else if (type === "tEXt" && len < 4096) {
      const t = new TextDecoder("latin1").decode(await sc.bytes(data, len));
      if (t.startsWith("Software\0")) software = t.slice(9);
    } else if (type === "IEND") break;
    off = data + len + 4;
  }
  if (!ihdr) throw new Error("PNG is missing its IHDR header.");
  const width = u32(ihdr, 0), height = u32(ihdr, 4);
  const bitDepth = ihdr[8], colorType = ihdr[9], interlace = ihdr[12];
  const pngChannels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType as 0 | 2 | 3 | 4 | 6];
  if (!pngChannels) errors.push(`Unknown PNG color type ${colorType}.`);
  if (interlace) errors.push("Interlaced (Adam7) PNGs aren't supported — re-save with interlacing turned off.");
  if (!idat.length) errors.push("PNG contains no image data.");
  if (colorType === 3 && !palette) errors.push("Palette PNG is missing its palette.");
  const hasAlpha = colorType === 4 || colorType === 6 || trns;
  const colorModel: "gray" | "rgb" = colorType === 0 || colorType === 4 ? "gray" : "rgb";
  let outBits = bitDepth;
  if (colorType === 3) {
    outBits = 8;
    warnings.push("Palette (indexed-color) PNG — expanded to its exact RGB colors for the PDF.");
  }

  let dpiX: number | null = null, dpiY: number | null = null;
  if (ppm && ppm[2] === 1 && ppm[0] > 0) {
    dpiX = ppmToDpi(ppm[0]);
    dpiY = ppmToDpi(ppm[1] || ppm[0]);
  }
  if (dpiX === null) warnings.push("No DPI stored in this file — using 96 DPI (img2pdf's default). Use “Retag DPI” to set the real print resolution.");
  else if (Math.abs(dpiX - dpiY!) > 1e-6) warnings.push(`Non-square pixels: ${dpiX.toFixed(2)} × ${dpiY!.toFixed(2)} DPI. Both are preserved.`);

  const rawRowBytes = Math.ceil((width * (pngChannels ?? 1) * bitDepth) / 8);
  return {
    format: "png",
    png: { colorType, bitDepth, rawRowBytes, filterBpp: Math.max(1, Math.ceil(((pngChannels ?? 1) * bitDepth) / 8)), palette, idat },
    littleEndian: false,
    bigTiff: false,
    width,
    height,
    bitsPerSample: outBits,
    samplesPerPixel: pngChannels ?? 1,
    photometric: colorModel === "gray" ? 1 : 2,
    colorModel,
    colorChannels: colorModel === "gray" ? 1 : 3,
    extraSamples: hasAlpha ? [2] : [],
    hasAlpha,
    compression: 8,
    compressionName: "PNG (Deflate)",
    predictor: 1,
    planar: 1,
    sampleFormat: 1,
    fillOrder: 1,
    orientation: 1,
    tiled: false,
    segWidth: width,
    segHeight: height,
    offsets: [],
    byteCounts: [],
    dpiX,
    dpiY,
    resolutionUnit: 2,
    hasImageSourceData: false,
    imageSourceDataBytes: 0,
    icc: icc && icc.length > 128 ? icc : null,
    software,
    dateTime: "",
    multiPage: false,
    errors,
    warnings,
  };
}

/** Yields [y, row] in PDF sample layout (alpha dropped, palette expanded to RGB). */
export async function* readPngRows(file: Blob, info: ImageInfo, opts: { want?: (y: number) => boolean; endRow?: number } = {}): AsyncGenerator<[number, Uint8Array]> {
  const png = info.png!;
  const { colorType, bitDepth, rawRowBytes, filterBpp, palette } = png;
  const W = info.width;
  const endRow = Math.min(info.height, opts.endRow ?? info.height);
  const lineLen = rawRowBytes + 1;
  const unf = new PngUnfilter(rawRowBytes, filterBpp);
  const ready: Uint8Array[] = [];
  const line = new Uint8Array(lineLen);
  let fill = 0;
  const inflater = new Unzlib((chunk) => {
    let p = 0;
    while (p < chunk.length) {
      const take = Math.min(lineLen - fill, chunk.length - p);
      line.set(chunk.subarray(p, p + take), fill);
      fill += take;
      p += take;
      if (fill === lineLen) { ready.push(unf.unfilter(line)); fill = 0; }
    }
  });
  const bps = bitDepth === 16 ? 2 : 1;
  const convert = (raw: Uint8Array): Uint8Array => {
    if (colorType === 0 || colorType === 2) return raw;
    if (colorType === 3) {
      const out = new Uint8Array(W * 3);
      const pal = palette!;
      for (let x = 0; x < W; x++) {
        let idx: number;
        if (bitDepth === 8) idx = raw[x];
        else { const perByte = 8 / bitDepth; idx = (raw[(x / perByte) | 0] >> (8 - bitDepth * ((x % perByte) + 1))) & ((1 << bitDepth) - 1); }
        out[x * 3] = pal[idx * 3] ?? 0; out[x * 3 + 1] = pal[idx * 3 + 1] ?? 0; out[x * 3 + 2] = pal[idx * 3 + 2] ?? 0;
      }
      return out;
    }
    // Gray+alpha (4) or RGBA (6): keep the color samples, drop alpha.
    const nIn = colorType === 4 ? 2 : 4;
    const nOut = nIn - 1;
    const out = new Uint8Array(W * nOut * bps);
    for (let x = 0; x < W; x++) {
      const s = x * nIn * bps, d = x * nOut * bps;
      for (let k = 0; k < nOut * bps; k++) out[d + k] = raw[s + k];
    }
    return out;
  };

  let y = 0;
  for (const [off, len] of png.idat) {
    for (let o = 0; o < len; o += WINDOW) {
      const n = Math.min(WINDOW, len - o);
      inflater.push(new Uint8Array(await file.slice(off + o, off + o + n).arrayBuffer()), false);
      while (ready.length) {
        const raw = ready.shift()!;
        if (y < endRow && (!opts.want || opts.want(y))) yield [y, convert(raw)];
        y++;
        if (y >= endRow) return;
      }
    }
  }
  if (y < endRow) throw new Error(`PNG image data ended after ${y} of ${info.height} rows — the file appears truncated.`);
}
