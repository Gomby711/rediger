// Still images: decoded by the browser, drawn to a canvas at the size asked for, then written in the chosen format.
// PNG, JPEG, WebP and AVIF come from the browser's own encoders; BMP, TIFF, ICO and GIF are written here.
import { GIFEncoder, applyPalette, quantize } from "gifenc";

export type ImageFormat = "png" | "jpeg" | "webp" | "avif" | "gif" | "bmp" | "tiff" | "ico";
export interface ImageOptions { format: ImageFormat; quality: number; maxSide: number; background: string }

export const IMAGE_FORMATS: { id: ImageFormat; label: string; note: string; ext: string; mime: string }[] = [
  { id: "png", label: "PNG", note: "Lossless, keeps transparency", ext: "png", mime: "image/png" },
  { id: "jpeg", label: "JPEG", note: "Small photos", ext: "jpg", mime: "image/jpeg" },
  { id: "webp", label: "WebP", note: "Small, for the web", ext: "webp", mime: "image/webp" },
  { id: "avif", label: "AVIF", note: "Smallest, modern", ext: "avif", mime: "image/avif" },
  { id: "gif", label: "GIF", note: "256 colours", ext: "gif", mime: "image/gif" },
  { id: "bmp", label: "BMP", note: "Uncompressed bitmap", ext: "bmp", mime: "image/bmp" },
  { id: "tiff", label: "TIFF", note: "Uncompressed, for print", ext: "tif", mime: "image/tiff" },
  { id: "ico", label: "ICO", note: "Icon, 16 to 256 px", ext: "ico", mime: "image/x-icon" },
];

/** Which of the browser-encoded formats this browser can actually write (AVIF and WebP vary). */
export async function supportedImageFormats(): Promise<Set<ImageFormat>> {
  const ok = new Set<ImageFormat>(["png", "jpeg", "gif", "bmp", "tiff", "ico"]);
  const c = document.createElement("canvas");
  c.width = c.height = 2;
  for (const f of ["webp", "avif"] as const) {
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, `image/${f}`, 0.8));
    if (b?.type === `image/${f}`) ok.add(f);
  }
  return ok;
}

export async function convertImage(file: Blob, o: ImageOptions): Promise<{ blob: Blob; w: number; h: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  let w = bmp.width, h = bmp.height;
  const k = o.maxSide ? Math.min(1, o.maxSide / Math.max(w, h)) : 1;
  w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  // Formats without transparency get a solid ground instead of black.
  if (o.format === "jpeg" || o.format === "gif" || o.format === "bmp") { g.fillStyle = o.background; g.fillRect(0, 0, w, h); }
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const q = o.quality / 100;
  if (o.format === "png" || o.format === "jpeg" || o.format === "webp" || o.format === "avif") {
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, `image/${o.format}`, q));
    if (!blob) throw new Error("encode");
    return { blob, w, h };
  }
  const px = g.getImageData(0, 0, w, h);
  if (o.format === "bmp") return { blob: bmpFile(px), w, h };
  if (o.format === "tiff") return { blob: tiffFile(px), w, h };
  if (o.format === "gif") {
    const palette = quantize(px.data, 256);
    const gif = GIFEncoder();
    gif.writeFrame(applyPalette(px.data, palette), w, h, { palette });
    gif.finish();
    return { blob: new Blob([gif.bytes() as Uint8Array<ArrayBuffer>], { type: "image/gif" }), w, h };
  }
  return { blob: await icoFile(c), w, h };
}

/** 32-bit BMP with an alpha mask (BITMAPV4HEADER), rows bottom-up. */
function bmpFile({ data, width: w, height: h }: ImageData) {
  const head = 14 + 108, size = head + w * h * 4;
  const b = new ArrayBuffer(size), v = new DataView(b);
  v.setUint16(0, 0x4d42, true); v.setUint32(2, size, true); v.setUint32(10, head, true);
  v.setUint32(14, 108, true); v.setInt32(18, w, true); v.setInt32(22, h, true);
  v.setUint16(26, 1, true); v.setUint16(28, 32, true); v.setUint32(30, 3, true); v.setUint32(34, w * h * 4, true);
  v.setInt32(38, 2835, true); v.setInt32(42, 2835, true);
  v.setUint32(54, 0x00ff0000, true); v.setUint32(58, 0x0000ff00, true); v.setUint32(62, 0x000000ff, true); v.setUint32(66, 0xff000000, true);
  v.setUint32(70, 0x73524742, true); // "sRGB"
  const out = new Uint8Array(b);
  for (let y = 0; y < h; y++) {
    const src = (h - 1 - y) * w * 4, dst = head + y * w * 4;
    for (let x = 0; x < w; x++) {
      const s = src + x * 4, d = dst + x * 4;
      out[d] = data[s + 2]; out[d + 1] = data[s + 1]; out[d + 2] = data[s]; out[d + 3] = data[s + 3];
    }
  }
  return new Blob([b], { type: "image/bmp" });
}

/** Uncompressed RGBA TIFF, one strip, 72 dpi. */
function tiffFile({ data, width: w, height: h }: ImageData) {
  const tags: [number, number, number, number][] = []; // tag, type, count, value-or-offset
  const n = 13, ifd = 8, ifdSize = 2 + n * 12 + 4;
  const bpsAt = ifd + ifdSize, resAt = bpsAt + 8, pixAt = resAt + 16;
  tags.push([256, 4, 1, w], [257, 4, 1, h], [258, 3, 4, bpsAt], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, pixAt], [277, 3, 1, 4],
    [278, 4, 1, h], [279, 4, 1, w * h * 4], [282, 5, 1, resAt], [283, 5, 1, resAt + 8], [296, 3, 1, 2], [338, 3, 1, 2]);
  const b = new ArrayBuffer(pixAt + w * h * 4), v = new DataView(b);
  v.setUint16(0, 0x4949, true); v.setUint16(2, 42, true); v.setUint32(4, ifd, true);
  v.setUint16(ifd, n, true);
  tags.forEach(([tag, type, count, val], i) => {
    const o = ifd + 2 + i * 12;
    v.setUint16(o, tag, true); v.setUint16(o + 2, type, true); v.setUint32(o + 4, count, true);
    if (type === 3 && count === 1) v.setUint16(o + 8, val, true); else v.setUint32(o + 8, val, true);
  });
  v.setUint32(ifd + 2 + n * 12, 0, true);
  for (let i = 0; i < 4; i++) v.setUint16(bpsAt + i * 2, 8, true);
  v.setUint32(resAt, 72, true); v.setUint32(resAt + 4, 1, true); v.setUint32(resAt + 8, 72, true); v.setUint32(resAt + 12, 1, true);
  new Uint8Array(b).set(data, pixAt);
  return new Blob([b], { type: "image/tiff" });
}

/** An icon file holding PNGs at the standard sizes up to the picture's own size, each centred on a square. */
async function icoFile(src: HTMLCanvasElement) {
  const sizes = [16, 24, 32, 48, 64, 128, 256].filter((s) => s <= Math.max(src.width, src.height) || s <= 32);
  const pngs = await Promise.all(sizes.map(async (s) => {
    const c = document.createElement("canvas");
    c.width = c.height = s;
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    const k = s / Math.max(src.width, src.height), dw = src.width * k, dh = src.height * k;
    g.drawImage(src, (s - dw) / 2, (s - dh) / 2, dw, dh);
    return new Uint8Array(await (await new Promise<Blob>((r) => c.toBlob((x) => r(x!), "image/png"))).arrayBuffer());
  }));
  const head = 6 + 16 * sizes.length;
  const total = head + pngs.reduce((a, p) => a + p.length, 0);
  const b = new ArrayBuffer(total), v = new DataView(b), out = new Uint8Array(b);
  v.setUint16(2, 1, true); v.setUint16(4, sizes.length, true);
  let at = head;
  sizes.forEach((s, i) => {
    const e = 6 + i * 16;
    v.setUint8(e, s === 256 ? 0 : s); v.setUint8(e + 1, s === 256 ? 0 : s);
    v.setUint16(e + 4, 1, true); v.setUint16(e + 6, 32, true);
    v.setUint32(e + 8, pngs[i].length, true); v.setUint32(e + 12, at, true);
    out.set(pngs[i], at); at += pngs[i].length;
  });
  return new Blob([b], { type: "image/x-icon" });
}
