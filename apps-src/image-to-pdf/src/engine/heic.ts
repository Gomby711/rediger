// iPhone photos (HEIC / HEIF). HEIC is HEVC-compressed, which PDF can't carry, so each photo is
// decoded ONCE by libheif (WebAssembly, loaded only when a HEIC file shows up) into an uncompressed
// RGB TIFF in scratch storage. From there it takes the normal lossless path: the PDF stores exactly
// the decoded pixels, and the verifier checks every one. libheif applies the photo's rotation, so
// portrait shots come out upright. Nothing is resized.

import { ScratchWriter, latin1 } from "./storage";

// HEIF "ftyp" brands for still images (HEVC). mif1/msf1 are the generic HEIF brands.
const BRANDS = ["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"];

/** True for a HEIF container whose major or compatible brands say HEIC/HEIF. */
export function isHeif(b: Uint8Array): boolean {
  if (b.length < 16) return false;
  const str = (o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (str(4) !== "ftyp") return false;
  const size = Math.min(b.length, ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0);
  if (BRANDS.includes(str(8))) return true;
  for (let o = 16; o + 4 <= size; o += 4) if (BRANDS.includes(str(o))) return true;
  return false;
}

type Lib = { HeifDecoder: new () => { decode(b: Uint8Array): HeifImg[] } };
type HeifImg = {
  get_width(): number; get_height(): number; is_primary(): boolean; has_alpha_channel(): boolean; free(): void;
  display(t: { data: Uint8ClampedArray; width: number; height: number }, cb: (d: unknown) => void): void;
};

let lib: Promise<Lib> | null = null;
function libheif(): Promise<Lib> {
  lib ??= import("libheif-js/libheif-wasm/libheif-bundle.mjs").then((m) => (m as { default: () => Lib }).default());
  return lib;
}

/** Decodes a HEIC/HEIF file into an uncompressed 8-bit RGB TIFF scratch file. */
export async function heicToTiff(file: Blob, outName: string, onProgress?: (f: number) => void) {
  const L = await libheif();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let images: HeifImg[];
  try {
    images = new L.HeifDecoder().decode(bytes);
  } catch {
    images = [];
  }
  if (!images.length) throw new Error("Couldn't read this HEIC/HEIF photo — it may be damaged. Try exporting it from Photos as JPEG.");
  const img = images.find((i) => i.is_primary()) ?? images[0];
  const w = img.get_width(), h = img.get_height();
  const hadAlpha = img.has_alpha_channel();
  const rgba = new Uint8ClampedArray(w * h * 4);
  await new Promise<void>((res, rej) => img.display({ data: rgba, width: w, height: h }, (d) => (d ? res() : rej(new Error("Couldn't decode this HEIC photo.")))));
  images.forEach((i) => i.free());
  onProgress?.(0.5);

  // Classic little-endian TIFF, one uncompressed strip.
  const software = `${__APP_NAME__} - decoded from HEIC (libheif)\0`;
  const N = 11, ifd = 8, ifdLen = 2 + N * 12 + 4;
  const bpsOff = ifd + ifdLen, swOff = bpsOff + 6;
  const dataOff = (swOff + software.length + 1) & ~1;
  const head = new Uint8Array(dataOff);
  const dv = new DataView(head.buffer);
  head.set([0x49, 0x49, 42, 0], 0);
  dv.setUint32(4, ifd, true);
  dv.setUint16(ifd, N, true);
  const entries: [number, number, number, number][] = [
    [256, 4, 1, w], [257, 4, 1, h], [258, 3, 3, bpsOff], [259, 3, 1, 1], [262, 3, 1, 2],
    [273, 4, 1, dataOff], [277, 3, 1, 3], [278, 4, 1, h], [279, 4, 1, w * h * 3], [284, 3, 1, 1],
    [305, 2, software.length, swOff],
  ];
  entries.forEach(([tag, type, count, value], i) => {
    const e = ifd + 2 + i * 12;
    dv.setUint16(e, tag, true); dv.setUint16(e + 2, type, true); dv.setUint32(e + 4, count, true);
    if (type === 3 && count === 1) dv.setUint16(e + 8, value, true); else dv.setUint32(e + 8, value, true);
  });
  dv.setUint32(ifd + 2 + N * 12, 0, true);
  [8, 8, 8].forEach((v, i) => dv.setUint16(bpsOff + i * 2, v, true));
  head.set(latin1(software), swOff);

  const sink = await ScratchWriter.create(outName);
  try {
    sink.write(head);
    const rows = Math.max(1, Math.floor((4 << 20) / (w * 3)));
    for (let y = 0; y < h; y += rows) {
      const n = Math.min(rows, h - y);
      const out = new Uint8Array(n * w * 3);
      for (let i = 0, s = y * w * 4, e = (y + n) * w * 4; s < e; s += 4, i += 3) {
        out[i] = rgba[s]; out[i + 1] = rgba[s + 1]; out[i + 2] = rgba[s + 2];
      }
      sink.write(out);
      onProgress?.(0.5 + (0.5 * (y + n)) / h);
    }
  } finally {
    sink.close();
  }
  return { width: w, height: h, hadAlpha };
}
