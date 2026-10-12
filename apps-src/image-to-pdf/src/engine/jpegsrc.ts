// JPEG sources. A JPEG is already lossy-compressed, so the only lossless thing to
// do is what img2pdf does: embed the original file bytes untouched as a DCTDecode
// stream. Nothing is decoded or re-encoded — the PDF page is byte-for-byte the
// JPEG you dropped in.

import type { ImageInfo } from "./tiff";

export async function inspectJpegFile(file: Blob): Promise<ImageInfo> {
  // Markers before the image data are small; 4 MB covers EXIF + ICC + Photoshop blocks.
  const head = new Uint8Array(await file.slice(0, Math.min(file.size, 4 << 20)).arrayBuffer());
  if (head[0] !== 0xff || head[1] !== 0xd8) throw new Error("Not a JPEG file.");
  const errors: string[] = [];
  const warnings: string[] = [];
  let jfif: { units: number; x: number; y: number } | null = null;
  let exifDpi: [number, number] | null = null;
  let orientation = 1;
  let adobe = false;
  const iccParts: Uint8Array[] = [];
  let subsampledNote = "";
  let sof: { marker: number; precision: number; height: number; width: number; comps: number } | null = null;
  let p = 2;
  while (p + 4 <= head.length) {
    if (head[p] !== 0xff) { errors.push("Corrupt JPEG marker structure."); break; }
    const m = head[p + 1];
    if (m === 0xff) { p++; continue; }
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { p += 2; continue; }
    const len = (head[p + 2] << 8) | head[p + 3];
    const d = p + 4;
    const sig = (s: string) => s.split("").every((c, i) => head[d + i] === c.charCodeAt(0));
    if (m === 0xe0 && sig("JFIF\0")) jfif = { units: head[d + 7], x: (head[d + 8] << 8) | head[d + 9], y: (head[d + 10] << 8) | head[d + 11] };
    else if (m === 0xe1 && sig("Exif\0\0")) ({ dpi: exifDpi, orientation } = readExif(head.subarray(d + 6, d + len - 2)));
    else if (m === 0xe2 && sig("ICC_PROFILE\0")) iccParts[head[d + 12] - 1] = head.slice(d + 14, d + len - 2);
    else if (m === 0xee && sig("Adobe")) adobe = true;
    else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      sof = { marker: m, precision: head[d], height: (head[d + 1] << 8) | head[d + 2], width: (head[d + 3] << 8) | head[d + 4], comps: head[d + 5] };
      const factors = Array.from({ length: sof.comps }, (_, c) => head[d + 7 + c * 3]);
      if (sof.comps >= 3 && !factors.every((f) => f === 0x11)) {
        const f0 = factors[0];
        const name = f0 === 0x22 ? "4:2:0" : f0 === 0x21 ? "4:2:2" : "subsampled";
        subsampledNote = `This JPEG was saved with ${name} chroma subsampling, so colored text and thin lines may already look soft in the original. It's placed in the PDF exactly as-is (nothing is lost on top). For the sharpest result, re-export it as TIFF/PNG, or as a maximum-quality JPEG without chroma subsampling (4:4:4).`;
      }
      break;
    }
    if (m === 0xda) break;
    p += 2 + len;
  }
  if (!sof) throw new Error("Couldn't find the JPEG frame header — the file may be damaged.");
  if ([0xc3, 0xc7, 0xcb, 0xcf].includes(sof.marker)) errors.push("Lossless-JPEG files aren't supported by PDF viewers — re-save as a normal JPEG, PNG or TIFF.");
  else if (sof.marker >= 0xc9) errors.push("Arithmetic-coded JPEGs aren't supported by most PDF viewers — re-save as a standard JPEG.");
  if (sof.precision !== 8) errors.push(`${sof.precision}-bit JPEGs aren't supported in PDF — re-save as 8-bit, or use TIFF/PNG for 16-bit.`);
  if (!sof.height) errors.push("JPEG doesn't state its height up front (DNL marker) — re-save it.");
  const colorModel = sof.comps === 1 ? "gray" : sof.comps === 3 ? "rgb" : sof.comps === 4 ? "cmyk" : null;
  if (!colorModel) errors.push(`JPEG has ${sof.comps} color components; only gray, RGB and CMYK are supported.`);

  let dpiX: number | null = null, dpiY: number | null = null;
  if (jfif && jfif.units && jfif.x > 0) {
    const f = jfif.units === 2 ? 2.54 : 1;
    dpiX = jfif.x * f;
    dpiY = (jfif.y || jfif.x) * f;
  } else if (exifDpi) {
    [dpiX, dpiY] = exifDpi;
  }
  if (dpiX === null) warnings.push("No DPI stored in this file — using 96 DPI (img2pdf's default). Use “Retag DPI” to set the real print resolution.");
  if (subsampledNote) warnings.push(subsampledNote);
  if (orientation === 3 || orientation === 6 || orientation === 8) {
    warnings.push(`Photo is marked as ${orientation === 3 ? "upside down" : "turned sideways"} (camera orientation). The PDF page is rotated to show it upright; the pixels themselves are untouched.`);
  } else if (orientation > 1 && orientation <= 8) {
    warnings.push("Photo is marked as mirrored (camera orientation). PDF can't mirror a page, so it's placed as stored. Flip it in a photo editor first if that matters.");
  }
  warnings.push("JPEG — the original file is placed in the PDF byte-for-byte (no re-compression, no further quality loss).");

  let icc: Uint8Array | null = null;
  if (iccParts.length && iccParts.every(Boolean)) {
    const total = iccParts.reduce((a, b) => a + b.length, 0);
    icc = new Uint8Array(total);
    let o = 0;
    for (const part of iccParts) { icc.set(part, o); o += part.length; }
  }

  const ch = sof.comps;
  return {
    format: "jpeg",
    jpeg: { adobe, progressive: sof.marker === 0xc2 },
    littleEndian: false, bigTiff: false,
    width: sof.width, height: sof.height,
    bitsPerSample: 8, samplesPerPixel: ch,
    photometric: colorModel === "gray" ? 1 : colorModel === "cmyk" ? 5 : 2,
    colorModel, colorChannels: ch,
    extraSamples: [], hasAlpha: false,
    compression: 7, compressionName: sof.marker === 0xc2 ? "JPEG (progressive)" : "JPEG",
    predictor: 1, planar: 1, sampleFormat: 1, fillOrder: 1, orientation,
    tiled: false, segWidth: sof.width, segHeight: sof.height, offsets: [], byteCounts: [],
    dpiX, dpiY, resolutionUnit: 2,
    hasImageSourceData: false, imageSourceDataBytes: 0,
    icc: icc && icc.length > 128 ? icc : null,
    software: "", dateTime: "", multiPage: false,
    errors, warnings,
  };
}

/** XResolution/YResolution and Orientation from an EXIF TIFF block. */
function readExif(t: Uint8Array): { dpi: [number, number] | null; orientation: number } {
  let orientation = 1;
  const dpi = readExifTags(t, (o) => (orientation = o));
  return { dpi, orientation };
}

function readExifTags(t: Uint8Array, onOrientation: (o: number) => void): [number, number] | null {
  if (t.length < 8) return null;
  const le = t[0] === 0x49;
  const dv = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const u16 = (o: number) => dv.getUint16(o, le), u32 = (o: number) => dv.getUint32(o, le);
  try {
    const ifd = u32(4);
    const n = u16(ifd);
    let xr = 0, yr = 0, unit = 2;
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      const tag = u16(e);
      if (tag === 282 || tag === 283) {
        const o = u32(e + 8);
        const v = u32(o) / (u32(o + 4) || 1);
        if (tag === 282) xr = v; else yr = v;
      } else if (tag === 296) unit = u16(e + 8);
      else if (tag === 274) { const o = u16(e + 8); if (o >= 1 && o <= 8) onOrientation(o); }
    }
    if (!xr || unit === 1) return null;
    const f = unit === 3 ? 2.54 : 1;
    return [xr * f, (yr || xr) * f];
  } catch {
    return null;
  }
}
