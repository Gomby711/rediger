// Assembles the final multi-page PDF — the equivalent of img2pdf.convert([...]):
// one full-page image XObject per page, MediaBox = pixels / DPI * 72 points, the
// image drawn to exactly fill the page. Pixel data is copied in untouched from
// the per-page streams that were already encoded to scratch storage.

import { ScratchWriter, getScratchFile, removeScratch } from "./storage";

export type PdfColorSpace = "DeviceGray" | "DeviceRGB" | "DeviceCMYK";

export interface PdfPageSpec {
  streamName: string;
  /** Embed this file's bytes directly instead of a scratch stream (original JPEGs). */
  sourceFile?: Blob;
  streamLength: number;
  width: number;
  height: number;
  bitsPerComponent: number;
  colorSpace: PdfColorSpace;
  channels: number;
  icc: Uint8Array | null;
  filter: "FlateDecode" | "DCTDecode";
  /** Flate streams carry PNG row predictors (/Predictor 15). */
  pngPredictor: boolean;
  /** Inverted samples (gray "white is zero", Adobe CMYK JPEG): /Decode [1 0 ...], pixels untouched. */
  invert: boolean;
  dpiX: number;
  dpiY: number;
  /** Page /Rotate (0, 90, 180, 270): shows camera-rotated JPEGs upright without touching their bytes. */
  rotate?: number;
}

export function fmtNum(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

/** PDF's default page limit is 14,400 units (200 in). Larger pages use /UserUnit (PDF 1.6). */
export const MAX_PAGE_UNITS = 14400;

export function userUnitFor(wPt: number, hPt: number): number {
  const m = Math.max(wPt, hPt);
  return m > MAX_PAGE_UNITS ? Math.ceil(m / MAX_PAGE_UNITS) : 1;
}

export function pagePoints(p: { width: number; height: number; dpiX: number; dpiY: number }) {
  return { w: (p.width * 72) / p.dpiX, h: (p.height * 72) / p.dpiY };
}

function pdfString(s: string): string {
  return "(" + s.replace(/[\\()]/g, (c) => "\\" + c).replace(/[^\x20-\x7e]/g, "?") + ")";
}

function pdfDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

export async function assemblePdf(
  pages: PdfPageSpec[],
  outName: string,
  meta: { title: string; buildId: string },
  onProgress?: (copied: number, total: number) => void,
): Promise<number> {
  const w = await ScratchWriter.create(outName);
  try {
    const needs16 = pages.some((p) => p.bitsPerComponent === 16);
    const needsUU = pages.some((p) => { const pt = pagePoints(p); return userUnitFor(pt.w, pt.h) > 1; });
    w.write(new Uint8Array([...new TextEncoder().encode(`%PDF-${needsUU ? "1.6" : needs16 ? "1.5" : "1.4"}\n%`), 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const offsets: number[] = [0];
    let nextId = 1;
    const alloc = () => nextId++;
    const begin = (id: number) => {
      offsets[id] = w.pos;
      w.writeString(`${id} 0 obj\n`);
    };

    const catalogId = alloc();
    const pagesId = alloc();
    const infoId = alloc();
    const pageIds = pages.map(() => ({ page: alloc(), content: alloc(), image: alloc(), icc: 0 }));
    pages.forEach((p, i) => { if (p.icc) pageIds[i].icc = alloc(); });

    begin(catalogId);
    w.writeString(`<< /Type /Catalog /Pages ${pagesId} 0 R >>\nendobj\n`);
    begin(pagesId);
    w.writeString(`<< /Type /Pages /Kids [${pageIds.map((p) => `${p.page} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`);
    begin(infoId);
    const now = pdfDate(new Date());
    w.writeString(`<< /Title ${pdfString(meta.title)} /Producer (${__APP_NAME__} - lossless conversion) /Creator (${__APP_NAME__} build ${meta.buildId}) /CreationDate (${now}) /ModDate (${now}) >>\nendobj\n`);

    const total = pages.reduce((a, p) => a + p.streamLength, 0);
    let copied = 0;

    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const ids = pageIds[i];
      const { w: pw, h: ph } = pagePoints(p);
      const uu = userUnitFor(pw, ph);
      const W = fmtNum(pw / uu), H = fmtNum(ph / uu);

      begin(ids.page);
      w.writeString(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}]${uu > 1 ? ` /UserUnit ${uu}` : ""}${p.rotate ? ` /Rotate ${p.rotate}` : ""} /Resources << /XObject << /Im0 ${ids.image} 0 R >> >> /Contents ${ids.content} 0 R >>\nendobj\n`);

      const content = `q\n${W} 0 0 ${H} 0 0 cm\n/Im0 Do\nQ\n`;
      begin(ids.content);
      w.writeString(`<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);

      if (ids.icc) {
        const alt = p.colorSpace;
        begin(ids.icc);
        w.writeString(`<< /N ${p.channels} /Alternate /${alt} /Length ${p.icc!.length} >>\nstream\n`);
        w.write(p.icc!);
        w.writeString(`\nendstream\nendobj\n`);
      }

      const cs = ids.icc ? `[/ICCBased ${ids.icc} 0 R]` : `/${p.colorSpace}`;
      let dict = `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace ${cs} /BitsPerComponent ${p.bitsPerComponent} /Filter /${p.filter}`;
      if (p.pngPredictor) dict += ` /DecodeParms << /Predictor 15 /Colors ${p.channels} /BitsPerComponent ${p.bitsPerComponent} /Columns ${p.width} >>`;
      if (p.invert) dict += ` /Decode [${Array(p.channels).fill("1 0").join(" ")}]`;
      dict += ` /Length ${p.streamLength} >>\nstream\n`;
      begin(ids.image);
      w.writeString(dict);
      const src = p.sourceFile ?? await getScratchFile(p.streamName);
      if (src.size !== p.streamLength) throw new Error(`Page ${i + 1} stream is ${src.size} bytes, expected ${p.streamLength}.`);
      const CH = 8 << 20;
      for (let off = 0; off < src.size; off += CH) {
        const chunk = new Uint8Array(await src.slice(off, Math.min(src.size, off + CH)).arrayBuffer());
        w.write(chunk);
        copied += chunk.length;
        onProgress?.(copied, total);
      }
      w.writeString(`\nendstream\nendobj\n`);
      // Free this page's working copy right away, so disk use peaks near 1x the PDF instead of 2x.
      if (!p.sourceFile) await removeScratch([p.streamName]);
    }

    const xrefPos = w.pos;
    const n = nextId;
    let xref = `xref\n0 ${n}\n0000000000 65535 f \n`;
    for (let id = 1; id < n; id++) xref += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    const idHex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    xref += `trailer\n<< /Size ${n} /Root ${catalogId} 0 R /Info ${infoId} 0 R /ID [<${idHex}> <${idHex}>] >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    w.writeString(xref);
    return w.pos;
  } finally {
    w.close();
  }
}
