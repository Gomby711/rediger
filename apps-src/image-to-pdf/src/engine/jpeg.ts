// Baseline JPEG encoder, streaming one 8-row MCU band at a time.
//
// Mirrors the reference call from CLAUDE.md §2/§3:
//   im.save(jpg, "JPEG", quality=q, dpi=(dpi, dpi), optimize=True, subsampling=0)
// - quality: IJG (libjpeg) quantization-table scaling, identical to Pillow's.
// - subsampling=0: ALWAYS 4:4:4. Every component is written with 1x1 sampling
//   factors; there is deliberately no code path for 4:2:0 / 4:2:2.
// - optimize=True: two passes. A statistics pass counts symbols, then optimal
//   Huffman tables are built (libjpeg's jpeg_gen_optimal_table) for the encode pass.

const ZIGZAG = new Uint8Array([
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
]);

// ITU T.81 Annex K standard tables (natural order).
const STD_LUM = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
];
const STD_CHR = [
  17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
];

/** libjpeg jpeg_quality_scaling + jpeg_add_quant_table(force_baseline=TRUE). */
export function quantTable(base: number[], quality: number): Uint8Array {
  const q = Math.max(1, Math.min(100, Math.round(quality)));
  const scale = q < 50 ? Math.floor(5000 / q) : 200 - q * 2;
  const t = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    let v = Math.floor((base[i] * scale + 50) / 100);
    if (v < 1) v = 1;
    if (v > 255) v = 255;
    t[i] = v;
  }
  return t;
}

const AAN = [1.0, 1.387039845, 1.306562965, 1.175875602, 1.0, 0.785694958, 0.5411961, 0.275899379];

function divisors(q: Uint8Array): Float32Array {
  const d = new Float32Array(64);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) d[r * 8 + c] = 1 / (q[r * 8 + c] * AAN[r] * AAN[c] * 8);
  return d;
}

/** In-place float AAN forward DCT (libjpeg jfdctflt.c). */
function fdct(d: Float32Array) {
  for (let o = 0; o < 64; o += 8) {
    const t0 = d[o] + d[o + 7], t7 = d[o] - d[o + 7];
    const t1 = d[o + 1] + d[o + 6], t6 = d[o + 1] - d[o + 6];
    const t2 = d[o + 2] + d[o + 5], t5 = d[o + 2] - d[o + 5];
    const t3 = d[o + 3] + d[o + 4], t4 = d[o + 3] - d[o + 4];
    let t10 = t0 + t3, t13 = t0 - t3, t11 = t1 + t2, t12 = t1 - t2;
    d[o] = t10 + t11; d[o + 4] = t10 - t11;
    let z1 = (t12 + t13) * 0.707106781;
    d[o + 2] = t13 + z1; d[o + 6] = t13 - z1;
    t10 = t4 + t5; t11 = t5 + t6; t12 = t6 + t7;
    const z5 = (t10 - t12) * 0.382683433;
    const z2 = 0.5411961 * t10 + z5;
    const z4 = 1.306562965 * t12 + z5;
    const z3 = t11 * 0.707106781;
    const z11 = t7 + z3, z13 = t7 - z3;
    d[o + 5] = z13 + z2; d[o + 3] = z13 - z2;
    d[o + 1] = z11 + z4; d[o + 7] = z11 - z4;
  }
  for (let o = 0; o < 8; o++) {
    const t0 = d[o] + d[o + 56], t7 = d[o] - d[o + 56];
    const t1 = d[o + 8] + d[o + 48], t6 = d[o + 8] - d[o + 48];
    const t2 = d[o + 16] + d[o + 40], t5 = d[o + 16] - d[o + 40];
    const t3 = d[o + 24] + d[o + 32], t4 = d[o + 24] - d[o + 32];
    let t10 = t0 + t3, t13 = t0 - t3, t11 = t1 + t2, t12 = t1 - t2;
    d[o] = t10 + t11; d[o + 32] = t10 - t11;
    const z1 = (t12 + t13) * 0.707106781;
    d[o + 16] = t13 + z1; d[o + 48] = t13 - z1;
    t10 = t4 + t5; t11 = t5 + t6; t12 = t6 + t7;
    const z5 = (t10 - t12) * 0.382683433;
    const z2 = 0.5411961 * t10 + z5;
    const z4 = 1.306562965 * t12 + z5;
    const z3 = t11 * 0.707106781;
    const z11 = t7 + z3, z13 = t7 - z3;
    d[o + 40] = z13 + z2; d[o + 24] = z13 - z2;
    d[o + 8] = z11 + z4; d[o + 56] = z11 - z4;
  }
}

export interface HuffSpec {
  bits: Uint8Array; // 17 entries, bits[1..16]
  vals: Uint8Array;
}

/** libjpeg jpeg_gen_optimal_table. */
export function optimalTable(freqIn: Float64Array): HuffSpec {
  const freq = new Float64Array(257);
  freq.set(freqIn.subarray(0, 256));
  freq[256] = 1; // reserved so no real symbol gets an all-ones code
  const codesize = new Int32Array(257);
  const others = new Int32Array(257).fill(-1);
  for (;;) {
    let c1 = -1, v = Infinity;
    for (let i = 0; i <= 256; i++) if (freq[i] && freq[i] <= v) { v = freq[i]; c1 = i; }
    let c2 = -1; v = Infinity;
    for (let i = 0; i <= 256; i++) if (freq[i] && freq[i] <= v && i !== c1) { v = freq[i]; c2 = i; }
    if (c2 < 0) break;
    freq[c1] += freq[c2];
    freq[c2] = 0;
    codesize[c1]++;
    while (others[c1] >= 0) { c1 = others[c1]; codesize[c1]++; }
    others[c1] = c2;
    codesize[c2]++;
    while (others[c2] >= 0) { c2 = others[c2]; codesize[c2]++; }
  }
  const bits = new Int32Array(33);
  for (let i = 0; i <= 256; i++) if (codesize[i]) bits[codesize[i]]++;
  for (let i = 32; i > 16; i--) {
    while (bits[i] > 0) {
      let j = i - 2;
      while (bits[j] === 0) j--;
      bits[i] -= 2;
      bits[i - 1]++;
      bits[j + 1] += 2;
      bits[j]--;
    }
  }
  let i = 16;
  while (bits[i] === 0) i--;
  bits[i]--;
  const outBits = new Uint8Array(17);
  for (let k = 1; k <= 16; k++) outBits[k] = bits[k];
  const vals: number[] = [];
  for (let len = 1; len <= 32; len++) for (let s = 0; s < 256; s++) if (codesize[s] === len) vals.push(s);
  return { bits: outBits, vals: new Uint8Array(vals.slice(0, outBits.reduce((a, b) => a + b, 0))) };
}

interface HuffCodes { code: Uint16Array; size: Uint8Array }

function buildCodes(spec: HuffSpec): HuffCodes {
  const code = new Uint16Array(256);
  const size = new Uint8Array(256);
  let k = 0, c = 0;
  for (let len = 1; len <= 16; len++) {
    for (let n = 0; n < spec.bits[len]; n++) {
      const sym = spec.vals[k++];
      code[sym] = c++;
      size[sym] = len;
    }
    c <<= 1;
  }
  return { code, size };
}

export interface JpegStats {
  dcFreq: Float64Array[]; // [lum, chrom]
  acFreq: Float64Array[];
  extraBits: number;
}

function nbits(v: number): number {
  let n = 0;
  while (v) { n++; v >>= 1; }
  return n;
}

export type JpegMode = { kind: "stats" } | { kind: "encode"; tables: { dc: HuffSpec[]; ac: HuffSpec[] }; out: (b: Uint8Array) => void };

export class JpegEncoder {
  private comps: number;
  private padW: number;
  private planes: Float32Array[];
  private rowsInBand = 0;
  private rowsDone = 0;
  private lastDc: number[];
  private qtabs: Uint8Array[];
  private div: Float32Array[];
  private block = new Float32Array(64);
  private zz = new Int32Array(64);
  readonly stats: JpegStats;
  private dcCodes: HuffCodes[] = [];
  private acCodes: HuffCodes[] = [];
  // bit writer
  private buf = new Uint8Array(1 << 20);
  private pos = 0;
  private acc = 0;
  private accBits = 0;
  bytesOut = 0;

  constructor(
    private width: number,
    private height: number,
    comps: 1 | 3,
    quality: number,
    private mode: JpegMode,
    private dpiX: number,
    private dpiY: number,
  ) {
    if (width > 65535 || height > 65535) throw new Error(`JPEG cannot store images larger than 65535 px per side (this page is ${width}×${height}). Use lossless mode for this file.`);
    this.comps = comps;
    this.padW = Math.ceil(width / 8) * 8;
    this.planes = Array.from({ length: comps }, () => new Float32Array(this.padW * 8));
    this.lastDc = new Array(comps).fill(0);
    this.qtabs = [quantTable(STD_LUM, quality), quantTable(STD_CHR, quality)];
    this.div = this.qtabs.map(divisors);
    this.stats = {
      dcFreq: [new Float64Array(256), new Float64Array(256)],
      acFreq: [new Float64Array(256), new Float64Array(256)],
      extraBits: 0,
    };
    if (mode.kind === "encode") {
      this.dcCodes = mode.tables.dc.map(buildCodes);
      this.acCodes = mode.tables.ac.map(buildCodes);
      this.writeHeaders(mode.tables);
    }
  }

  /** Feed one row of interleaved 8-bit samples (1 or 3 per pixel). */
  pushRow(row: Uint8Array) {
    const W = this.width, pw = this.padW;
    const off = this.rowsInBand * pw;
    if (this.comps === 1) {
      const p = this.planes[0];
      for (let x = 0; x < W; x++) p[off + x] = row[x] - 128;
      const last = p[off + W - 1];
      for (let x = W; x < pw; x++) p[off + x] = last;
    } else {
      const Y = this.planes[0], Cb = this.planes[1], Cr = this.planes[2];
      for (let x = 0, i = 0; x < W; x++, i += 3) {
        const r = row[i], g = row[i + 1], b = row[i + 2];
        Y[off + x] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
        Cb[off + x] = -0.168735892 * r - 0.331264108 * g + 0.5 * b;
        Cr[off + x] = 0.5 * r - 0.418687589 * g - 0.081312411 * b;
      }
      for (let c = 0; c < 3; c++) {
        const p = this.planes[c];
        const last = p[off + W - 1];
        for (let x = W; x < pw; x++) p[off + x] = last;
      }
    }
    this.rowsInBand++;
    this.rowsDone++;
    if (this.rowsInBand === 8 || this.rowsDone === this.height) this.flushBand();
  }

  private flushBand() {
    const pw = this.padW;
    // Replicate the last row to fill a partial band.
    for (let r = this.rowsInBand; r < 8; r++) {
      for (const p of this.planes) p.copyWithin(r * pw, (this.rowsInBand - 1) * pw, this.rowsInBand * pw);
    }
    const blk = this.block;
    for (let bx = 0; bx < pw; bx += 8) {
      for (let c = 0; c < this.comps; c++) {
        const p = this.planes[c];
        for (let r = 0; r < 8; r++) {
          const s = r * pw + bx;
          const d = r * 8;
          blk[d] = p[s]; blk[d + 1] = p[s + 1]; blk[d + 2] = p[s + 2]; blk[d + 3] = p[s + 3];
          blk[d + 4] = p[s + 4]; blk[d + 5] = p[s + 5]; blk[d + 6] = p[s + 6]; blk[d + 7] = p[s + 7];
        }
        this.codeBlock(c);
      }
    }
    this.rowsInBand = 0;
  }

  private codeBlock(c: number) {
    const t = c === 0 ? 0 : 1;
    const blk = this.block;
    fdct(blk);
    const div = this.div[t];
    const zz = this.zz;
    for (let k = 0; k < 64; k++) {
      const n = ZIGZAG[k];
      const v = blk[n] * div[n];
      zz[k] = v < 0 ? -Math.floor(-v + 0.5) : Math.floor(v + 0.5);
    }
    const diff = zz[0] - this.lastDc[c];
    this.lastDc[c] = zz[0];
    if (this.mode.kind === "stats") {
      const st = this.stats;
      const dcCat = nbits(diff < 0 ? -diff : diff);
      st.dcFreq[t][dcCat]++;
      st.extraBits += dcCat;
      const ac = st.acFreq[t];
      let run = 0;
      for (let k = 1; k < 64; k++) {
        const v = zz[k];
        if (v === 0) { run++; continue; }
        while (run > 15) { ac[0xf0]++; run -= 16; }
        const s = nbits(v < 0 ? -v : v);
        ac[(run << 4) | s]++;
        st.extraBits += s;
        run = 0;
      }
      if (run > 0) ac[0]++;
      return;
    }
    const dc = this.dcCodes[t], acc = this.acCodes[t];
    const dcCat = nbits(diff < 0 ? -diff : diff);
    this.putBits(dc.code[dcCat], dc.size[dcCat]);
    if (dcCat) this.putBits((diff < 0 ? diff - 1 : diff) & ((1 << dcCat) - 1), dcCat);
    let run = 0;
    for (let k = 1; k < 64; k++) {
      const v = zz[k];
      if (v === 0) { run++; continue; }
      while (run > 15) { this.putBits(acc.code[0xf0], acc.size[0xf0]); run -= 16; }
      const s = nbits(v < 0 ? -v : v);
      const sym = (run << 4) | s;
      this.putBits(acc.code[sym], acc.size[sym]);
      this.putBits((v < 0 ? v - 1 : v) & ((1 << s) - 1), s);
      run = 0;
    }
    if (run > 0) this.putBits(acc.code[0], acc.size[0]);
  }

  private putBits(code: number, size: number) {
    if (!size) return;
    this.acc = (this.acc << size) | code;
    this.accBits += size;
    while (this.accBits >= 8) {
      const b = (this.acc >>> (this.accBits - 8)) & 0xff;
      this.byte(b);
      if (b === 0xff) this.byte(0);
      this.accBits -= 8;
    }
    this.acc &= (1 << this.accBits) - 1;
  }

  private byte(b: number) {
    if (this.pos === this.buf.length) this.flushOut();
    this.buf[this.pos++] = b;
  }

  private bytes(arr: ArrayLike<number>) {
    for (let i = 0; i < arr.length; i++) this.byte(arr[i]);
  }

  private flushOut() {
    if (this.mode.kind !== "encode" || !this.pos) return;
    this.mode.out(this.buf.slice(0, this.pos));
    this.bytesOut += this.pos;
    this.pos = 0;
  }

  private u16(v: number) { this.byte((v >> 8) & 0xff); this.byte(v & 0xff); }

  private writeHeaders(tables: { dc: HuffSpec[]; ac: HuffSpec[] }) {
    this.bytes([0xff, 0xd8]);
    // APP0 JFIF with density in dots per inch (Pillow's dpi=(dpi, dpi)).
    this.bytes([0xff, 0xe0]);
    this.u16(16);
    this.bytes([0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 1]);
    this.u16(Math.max(1, Math.min(65535, Math.round(this.dpiX))));
    this.u16(Math.max(1, Math.min(65535, Math.round(this.dpiY))));
    this.bytes([0, 0]);
    const nt = this.comps === 1 ? 1 : 2;
    for (let t = 0; t < nt; t++) {
      this.bytes([0xff, 0xdb]);
      this.u16(67);
      this.byte(t);
      for (let k = 0; k < 64; k++) this.byte(this.qtabs[t][ZIGZAG[k]]);
    }
    // SOF0 — every component 1x1 sampling = 4:4:4 (no chroma subsampling).
    this.bytes([0xff, 0xc0]);
    this.u16(8 + 3 * this.comps);
    this.byte(8);
    this.u16(this.height);
    this.u16(this.width);
    this.byte(this.comps);
    for (let c = 0; c < this.comps; c++) this.bytes([c + 1, 0x11, c === 0 ? 0 : 1]);
    for (let t = 0; t < nt; t++) {
      for (const [cls, spec] of [[0, tables.dc[t]], [1, tables.ac[t]]] as [number, HuffSpec][]) {
        this.bytes([0xff, 0xc4]);
        this.u16(2 + 1 + 16 + spec.vals.length);
        this.byte((cls << 4) | t);
        for (let i = 1; i <= 16; i++) this.byte(spec.bits[i]);
        this.bytes(spec.vals);
      }
    }
    this.bytes([0xff, 0xda]);
    this.u16(6 + 2 * this.comps);
    this.byte(this.comps);
    for (let c = 0; c < this.comps; c++) this.bytes([c + 1, c === 0 ? 0x00 : 0x11]);
    this.bytes([0, 63, 0]);
  }

  /** Finishes the stream (encode mode) and returns total bytes written. */
  finish(): number {
    if (this.mode.kind === "encode") {
      if (this.accBits > 0) this.putBits((1 << (8 - this.accBits)) - 1, 8 - this.accBits);
      this.bytes([0xff, 0xd9]);
      this.flushOut();
    }
    return this.bytesOut;
  }

  /** Optimal tables for the statistics gathered so far. */
  tables(): { dc: HuffSpec[]; ac: HuffSpec[] } {
    const nt = this.comps === 1 ? 1 : 2;
    const dc: HuffSpec[] = [], ac: HuffSpec[] = [];
    for (let t = 0; t < nt; t++) {
      dc.push(optimalTable(this.stats.dcFreq[t]));
      ac.push(optimalTable(this.stats.acFreq[t]));
    }
    return { dc, ac };
  }
}

/** Predicted file size (bytes) for these statistics with optimal tables, incl. headers and ~0xFF stuffing. */
export function predictJpegSize(stats: JpegStats, comps: number): number {
  const nt = comps === 1 ? 1 : 2;
  let bits = stats.extraBits;
  let header = 2 + 18 + nt * 69 + (2 + 8 + 3 * comps) + (2 + 6 + 2 * comps) + 2;
  for (let t = 0; t < nt; t++) {
    for (const freq of [stats.dcFreq[t], stats.acFreq[t]]) {
      const spec = optimalTable(freq);
      const { size } = buildCodes(spec);
      for (let s = 0; s < 256; s++) if (freq[s]) bits += freq[s] * size[s];
      header += 2 + 2 + 1 + 16 + spec.vals.length;
    }
  }
  const data = Math.ceil(bits / 8);
  return header + Math.ceil(data * (1 + 1 / 256));
}
