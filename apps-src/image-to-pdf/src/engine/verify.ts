// Independent verification of the finished PDF (CLAUDE.md §4: "re-derive DPI and
// pixel dimensions from the finished PDF ... never trust the conversion step").
//
// This reads the PDF bytes back from disk with its own parser — it shares no
// state with the writer. For every page it re-derives pixel size, MediaBox,
// DPI, filter and bit depth, then (deep mode) decompresses the full image stream
// and fingerprints every sample so it can be compared to the source TIFF.

import { PixelHash } from "./hash";
import { PngUnfilter } from "./pngfilter";

type PdfValue = number | string | boolean | null | PdfName | PdfRef | PdfValue[] | PdfDict;
class PdfName { constructor(readonly name: string) {} }
class PdfRef { constructor(readonly id: number, readonly gen: number) {} }
type PdfDict = Map<string, PdfValue>;

class Lexer {
  pos = 0;
  constructor(readonly s: Uint8Array) {}
  private ws() {
    const s = this.s;
    while (this.pos < s.length) {
      const c = s[this.pos];
      if (c === 0x25) { while (this.pos < s.length && s[this.pos] !== 0x0a && s[this.pos] !== 0x0d) this.pos++; }
      else if (c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09 || c === 0x0c || c === 0x00) this.pos++;
      else break;
    }
  }
  private isDelim(c: number) {
    return c === 0x2f || c === 0x5b || c === 0x5d || c === 0x3c || c === 0x3e || c === 0x28 || c === 0x29 || c === 0x25 ||
      c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09 || c === 0x0c || c === 0x00;
  }
  private word(): string {
    const start = this.pos;
    while (this.pos < this.s.length && !this.isDelim(this.s[this.pos])) this.pos++;
    return String.fromCharCode(...this.s.subarray(start, this.pos));
  }
  peekKeyword(): string {
    this.ws();
    const save = this.pos;
    const w = this.word();
    this.pos = save;
    return w;
  }
  value(): PdfValue {
    this.ws();
    const s = this.s;
    const c = s[this.pos];
    if (c === 0x3c && s[this.pos + 1] === 0x3c) {
      this.pos += 2;
      const d: PdfDict = new Map();
      for (;;) {
        this.ws();
        if (s[this.pos] === 0x3e && s[this.pos + 1] === 0x3e) { this.pos += 2; return d; }
        const k = this.value();
        if (!(k instanceof PdfName)) throw new Error("Malformed PDF dictionary key.");
        d.set(k.name, this.value());
      }
    }
    if (c === 0x3c) {
      const end = s.indexOf(0x3e, this.pos);
      const hex = String.fromCharCode(...s.subarray(this.pos + 1, end));
      this.pos = end + 1;
      return hex;
    }
    if (c === 0x5b) {
      this.pos++;
      const a: PdfValue[] = [];
      for (;;) {
        this.ws();
        if (s[this.pos] === 0x5d) { this.pos++; return a; }
        a.push(this.value());
      }
    }
    if (c === 0x2f) {
      this.pos++;
      return new PdfName(this.word());
    }
    if (c === 0x28) {
      let depth = 0;
      let out = "";
      for (; this.pos < s.length; this.pos++) {
        const ch = s[this.pos];
        if (ch === 0x5c) { out += String.fromCharCode(s[++this.pos]); continue; }
        if (ch === 0x28) { if (depth++ > 0) out += "("; continue; }
        if (ch === 0x29) { if (--depth === 0) { this.pos++; break; } out += ")"; continue; }
        out += String.fromCharCode(ch);
      }
      return out;
    }
    const w = this.word();
    if (w === "true") return true;
    if (w === "false") return false;
    if (w === "null") return null;
    const n = Number(w);
    if (w === "" || Number.isNaN(n)) throw new Error(`Unexpected PDF token “${w}”.`);
    // Indirect reference "id gen R"?
    if (Number.isInteger(n)) {
      const save = this.pos;
      this.ws();
      const w2 = this.word();
      if (/^\d+$/.test(w2)) {
        this.ws();
        if (this.s[this.pos] === 0x52 && this.isDelim(this.s[this.pos + 1] ?? 0x20)) { this.pos++; return new PdfRef(n, Number(w2)); }
      }
      this.pos = save;
    }
    return n;
  }
}

interface ObjInfo { value: PdfValue; streamStart: number }

class PdfReader {
  private offsets = new Map<number, number>();
  trailer: PdfDict = new Map();
  constructor(readonly file: Blob) {}

  async open() {
    const tailLen = Math.min(4096, this.file.size);
    const tail = new Uint8Array(await this.file.slice(this.file.size - tailLen).arrayBuffer());
    const tailStr = String.fromCharCode(...tail);
    const m = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(tailStr);
    if (!m) throw new Error("PDF is missing its startxref/%%EOF footer — the file is incomplete.");
    const xrefPos = Number(m[1]);
    const head = new Uint8Array(await this.file.slice(xrefPos, Math.min(this.file.size, xrefPos + 64)).arrayBuffer());
    const hm = /^xref\s+(\d+)\s+(\d+)\s+/.exec(String.fromCharCode(...head));
    if (!hm) throw new Error("PDF cross-reference table not found where startxref points.");
    const first = Number(hm[1]);
    const count = Number(hm[2]);
    const tableStart = xrefPos + hm[0].length;
    const table = new Uint8Array(await this.file.slice(tableStart, tableStart + count * 20 + 4096).arrayBuffer());
    const ts = new TextDecoder("latin1").decode(table);
    for (let i = 0; i < count; i++) {
      const e = ts.substr(i * 20, 20);
      const off = Number(e.slice(0, 10));
      if (e[17] === "n") this.offsets.set(first + i, off);
    }
    const ti = ts.indexOf("trailer", count * 20 - 20);
    const lx = new Lexer(table.subarray(ti + 7));
    this.trailer = lx.value() as PdfDict;
  }

  async obj(id: number): Promise<ObjInfo> {
    const off = this.offsets.get(id);
    if (off === undefined) throw new Error(`PDF object ${id} is missing from the xref table.`);
    const chunk = new Uint8Array(await this.file.slice(off, Math.min(this.file.size, off + 65536)).arrayBuffer());
    const lx = new Lexer(chunk);
    const idv = lx.value();
    lx.value();
    if (lx.peekKeyword() !== "obj" || idv !== id) throw new Error(`PDF xref offset for object ${id} does not point at that object.`);
    lx.pos = chunk.indexOf(0x6a, lx.pos) + 1; // past "obj"
    const value = lx.value();
    let streamStart = -1;
    if (lx.peekKeyword() === "stream") {
      let p = chunk.indexOf(0x6d, lx.pos) + 1; // past "stream"
      if (chunk[p] === 0x0d) p++;
      if (chunk[p] === 0x0a) p++;
      streamStart = off + p;
    }
    return { value, streamStart };
  }

  async resolve(v: PdfValue | undefined): Promise<PdfValue | undefined> {
    while (v instanceof PdfRef) v = (await this.obj(v.id)).value;
    return v;
  }
}

export interface VerifiedPage {
  page: number;
  width: number;
  height: number;
  mediaW: number; // points
  mediaH: number;
  inchesW: number;
  inchesH: number;
  dpiX: number;
  dpiY: number;
  bitsPerComponent: number;
  colorSpace: string;
  filter: string;
  /** Image fills the MediaBox exactly (content stream "W 0 0 H 0 0 cm"). */
  fillsPage: boolean;
  streamBytes: number;
  /** Deep check: fingerprint of all decoded samples (Flate pages). */
  pixelHash?: string;
  /** JPEG pages: chroma sampling read from the SOF marker, e.g. "4:4:4". */
  jpegSampling?: string;
  /** Deep check on JPEG pages: fingerprint of the raw stream bytes. */
  rawHash?: string;
  jpegDensity?: string;
  /** Page /Rotate in degrees (0 when absent). */
  rotate?: number;
  issues: string[];
}

function name(v: PdfValue | undefined): string {
  return v instanceof PdfName ? v.name : "";
}

export async function verifyPdf(
  file: Blob,
  opts: { deep: boolean; onProgress?: (page: number, frac: number) => void },
): Promise<VerifiedPage[]> {
  const r = new PdfReader(file);
  await r.open();
  const root = (await r.resolve(r.trailer.get("Root"))) as PdfDict;
  const pagesRoot = (await r.resolve(root.get("Pages"))) as PdfDict;

  // Flatten the page tree in order.
  const pageDicts: PdfDict[] = [];
  const walk = async (node: PdfDict) => {
    if (name(node.get("Type")) === "Page") { pageDicts.push(node); return; }
    const kids = (await r.resolve(node.get("Kids"))) as PdfValue[];
    for (const k of kids) await walk((await r.resolve(k)) as PdfDict);
  };
  await walk(pagesRoot);

  const out: VerifiedPage[] = [];
  for (let i = 0; i < pageDicts.length; i++) {
    const pd = pageDicts[i];
    const issues: string[] = [];
    const mb = ((await r.resolve(pd.get("MediaBox"))) as number[]).map(Number);
    // /UserUnit (PDF 1.6) scales page units for pages over 200 in; default 1 unit = 1/72 in.
    const uu = Number((await r.resolve(pd.get("UserUnit"))) ?? 1) || 1;
    const boxW = mb[2] - mb[0];
    const boxH = mb[3] - mb[1];
    const mediaW = boxW * uu;
    const mediaH = boxH * uu;
    const res = (await r.resolve(pd.get("Resources"))) as PdfDict;
    const xo = (await r.resolve(res.get("XObject"))) as PdfDict;
    const images: { ref: PdfRef; info: ObjInfo }[] = [];
    for (const v of xo.values()) {
      if (v instanceof PdfRef) {
        const info = await r.obj(v.id);
        if (name((info.value as PdfDict).get("Subtype")) === "Image") images.push({ ref: v, info });
      }
    }
    if (images.length !== 1) issues.push(`Expected exactly one image on the page, found ${images.length}.`);
    const img = images[0];
    const d = img.info.value as PdfDict;
    const width = Number(await r.resolve(d.get("Width")));
    const height = Number(await r.resolve(d.get("Height")));
    const bpc = Number(await r.resolve(d.get("BitsPerComponent")));
    const length = Number(await r.resolve(d.get("Length")));
    const filterV = await r.resolve(d.get("Filter"));
    const filter = Array.isArray(filterV) ? filterV.map(name).join("+") : name(filterV);
    const csV = await r.resolve(d.get("ColorSpace"));
    let colorSpace = name(csV);
    let channels = colorSpace === "DeviceGray" ? 1 : colorSpace === "DeviceCMYK" ? 4 : 3;
    if (Array.isArray(csV)) {
      const icc = await r.resolve(csV[1]);
      const iccRef = csV[1] instanceof PdfRef ? await r.obj(csV[1].id) : null;
      const n = Number((iccRef?.value as PdfDict | undefined)?.get("N") ?? (icc as PdfDict)?.get?.("N"));
      channels = n;
      colorSpace = `ICCBased (${n === 1 ? "Gray" : n === 4 ? "CMYK" : "RGB"} + embedded profile)`;
    }

    // Content stream must draw the image to exactly fill the MediaBox.
    let fillsPage = false;
    const contents = await r.resolve(pd.get("Contents"));
    const cref = pd.get("Contents");
    if (cref instanceof PdfRef && contents instanceof Map) {
      const cinfo = await r.obj(cref.id);
      const clen = Number(await r.resolve((contents as PdfDict).get("Length")));
      const cbytes = new Uint8Array(await file.slice(cinfo.streamStart, cinfo.streamStart + clen).arrayBuffer());
      const m = /([\d.]+)\s+0\s+0\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+cm/.exec(String.fromCharCode(...cbytes));
      if (m) {
        fillsPage = Math.abs(Number(m[1]) - boxW) < 1e-3 && Math.abs(Number(m[2]) - boxH) < 1e-3 && Number(m[3]) === mb[0] && Number(m[4]) === mb[1];
      }
    }
    if (!fillsPage) issues.push("Image is not drawn to exactly fill the page.");

    const inchesW = mediaW / 72, inchesH = mediaH / 72;
    const vp: VerifiedPage = {
      page: i + 1, width, height, mediaW, mediaH, inchesW, inchesH,
      dpiX: width / inchesW, dpiY: height / inchesH,
      bitsPerComponent: bpc, colorSpace, filter, fillsPage, streamBytes: length, issues,
      rotate: ((Number(await r.resolve(pd.get("Rotate"))) || 0) % 360 + 360) % 360,
    };

    const start = img.info.streamStart;
    if (filter === "DCTDecode") {
      const head = new Uint8Array(await file.slice(start, start + Math.min(length, 1 << 16)).arrayBuffer());
      Object.assign(vp, inspectJpeg(head, width, height, issues));
      if (opts.deep) {
        const h = new PixelHash();
        const CH = 8 << 20;
        for (let o = 0; o < length; o += CH) {
          h.update(new Uint8Array(await file.slice(start + o, start + Math.min(length, o + CH)).arrayBuffer()));
          opts.onProgress?.(i, Math.min(1, (o + CH) / length));
        }
        vp.rawHash = h.digest();
      }
    } else if (filter === "FlateDecode" && opts.deep) {
      const parms = (await r.resolve(d.get("DecodeParms"))) as PdfDict | undefined;
      const predictor = parms ? Number(parms.get("Predictor") ?? 1) : 1;
      const rowBytes = Math.ceil((width * channels * bpc) / 8);
      const bpp = Math.max(1, Math.ceil((channels * bpc) / 8));
      vp.pixelHash = await hashFlateStream(file.slice(start, start + length), rowBytes, height, predictor >= 10 ? bpp : 0, (f) => opts.onProgress?.(i, f));
    }
    out.push(vp);
  }
  return out;
}

async function hashFlateStream(blob: Blob, rowBytes: number, height: number, pngBpp: number, onFrac: (f: number) => void): Promise<string> {
  const hash = new PixelHash();
  const unf = pngBpp ? new PngUnfilter(rowBytes, pngBpp) : null;
  const lineLen = unf ? rowBytes + 1 : rowBytes;
  const line = new Uint8Array(lineLen);
  let fill = 0;
  let rows = 0;
  const reader = blob.stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    let p = 0;
    while (p < value.length) {
      const take = Math.min(lineLen - fill, value.length - p);
      line.set(value.subarray(p, p + take), fill);
      fill += take;
      p += take;
      if (fill === lineLen) {
        if (rows < height) hash.update(unf ? unf.unfilter(line) : line);
        rows++;
        fill = 0;
        if ((rows & 255) === 0) onFrac(rows / height);
      }
    }
  }
  if (rows !== height || fill !== 0) throw new Error(`Image stream decodes to ${rows} rows (+${fill} bytes), expected exactly ${height}.`);
  return hash.digest();
}

/** Reads JPEG markers: SOF dimensions + per-component sampling factors, JFIF density. */
export function inspectJpeg(b: Uint8Array, width: number, height: number, issues: string[]) {
  const res: { jpegSampling?: string; jpegDensity?: string } = {};
  if (b[0] !== 0xff || b[1] !== 0xd8) { issues.push("JPEG stream does not start with SOI."); return res; }
  let p = 2;
  while (p + 4 < b.length) {
    if (b[p] !== 0xff) { issues.push("Corrupt JPEG marker structure."); break; }
    const m = b[p + 1];
    const len = (b[p + 2] << 8) | b[p + 3];
    if (m === 0xe0 && b[p + 4] === 0x4a) {
      const units = b[p + 11];
      const xd = (b[p + 12] << 8) | b[p + 13], yd = (b[p + 14] << 8) | b[p + 15];
      res.jpegDensity = units === 1 ? `${xd}×${yd} dpi` : `${xd}×${yd} (units ${units})`;
    }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const h = (b[p + 5] << 8) | b[p + 6], w = (b[p + 7] << 8) | b[p + 8];
      const nc = b[p + 9];
      const factors: number[] = [];
      for (let c = 0; c < nc; c++) factors.push(b[p + 11 + c * 3]);
      if (w !== width || h !== height) issues.push(`JPEG frame is ${w}×${h}px but the PDF says ${width}×${height}px.`);
      const allOne = factors.every((f) => f === 0x11);
      if (nc === 1) res.jpegSampling = "grayscale (no chroma)";
      else if (allOne) res.jpegSampling = "4:4:4";
      else {
        const h0 = factors[0] >> 4, v0 = factors[0] & 15;
        res.jpegSampling = h0 === 2 && v0 === 2 ? "4:2:0" : h0 === 2 && v0 === 1 ? "4:2:2" : `subsampled (${factors.map((f) => f.toString(16)).join(",")})`;
      }
      return res;
    }
    p += 2 + len;
  }
  issues.push("No JPEG frame header (SOF) found.");
  return res;
}
