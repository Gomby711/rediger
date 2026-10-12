// PNG row filters — the same reversible per-row prediction PNG/IDAT uses, which
// PDF's FlateDecode understands natively via /DecodeParms << /Predictor 15 >>.
// This is how img2pdf embeds 16-bit PNG data (CLAUDE.md §2): lossless, just
// smaller than unfiltered zlib. Filter choice is the libpng "minimum sum of
// absolute differences" heuristic.

export class PngFilter {
  private prev: Uint8Array;
  private cand: Uint8Array[];

  constructor(private rowBytes: number, private bpp: number) {
    this.prev = new Uint8Array(rowBytes);
    this.cand = [0, 1, 2, 3, 4].map(() => new Uint8Array(rowBytes + 1));
    this.cand.forEach((c, i) => (c[0] = i));
  }

  /** Returns a new buffer: filter-type byte + filtered row. */
  filter(row: Uint8Array): Uint8Array {
    const n = this.rowBytes;
    const bpp = this.bpp;
    const prev = this.prev;
    const [c0, c1, c2, c3, c4] = this.cand;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0;
    for (let i = 0; i < n; i++) {
      const x = row[i];
      const a = i >= bpp ? row[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      c0[i + 1] = x;
      const v1 = (x - a) & 0xff;
      const v2 = (x - b) & 0xff;
      const v3 = (x - ((a + b) >> 1)) & 0xff;
      const p = a + b - c;
      const pa = p > a ? p - a : a - p;
      const pb = p > b ? p - b : b - p;
      const pc = p > c ? p - c : c - p;
      const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      const v4 = (x - pr) & 0xff;
      c1[i + 1] = v1; c2[i + 1] = v2; c3[i + 1] = v3; c4[i + 1] = v4;
      s0 += x < 128 ? x : 256 - x;
      s1 += v1 < 128 ? v1 : 256 - v1;
      s2 += v2 < 128 ? v2 : 256 - v2;
      s3 += v3 < 128 ? v3 : 256 - v3;
      s4 += v4 < 128 ? v4 : 256 - v4;
    }
    let best = 0, bs = s0;
    if (s1 < bs) { best = 1; bs = s1; }
    if (s2 < bs) { best = 2; bs = s2; }
    if (s3 < bs) { best = 3; bs = s3; }
    if (s4 < bs) { best = 4; }
    this.prev = row;
    return this.cand[best].slice();
  }
}

/** Reverses PNG filtering in place-ish: returns the reconstructed row. */
export class PngUnfilter {
  private prev: Uint8Array;
  constructor(private rowBytes: number, private bpp: number) {
    this.prev = new Uint8Array(rowBytes);
  }
  unfilter(src: Uint8Array): Uint8Array {
    const n = this.rowBytes;
    const bpp = this.bpp;
    const type = src[0];
    const out = new Uint8Array(n);
    const prev = this.prev;
    switch (type) {
      case 0: out.set(src.subarray(1, n + 1)); break;
      case 1: for (let i = 0; i < n; i++) out[i] = (src[i + 1] + (i >= bpp ? out[i - bpp] : 0)) & 0xff; break;
      case 2: for (let i = 0; i < n; i++) out[i] = (src[i + 1] + prev[i]) & 0xff; break;
      case 3: for (let i = 0; i < n; i++) out[i] = (src[i + 1] + (((i >= bpp ? out[i - bpp] : 0) + prev[i]) >> 1)) & 0xff; break;
      case 4:
        for (let i = 0; i < n; i++) {
          const a = i >= bpp ? out[i - bpp] : 0;
          const b = prev[i];
          const c = i >= bpp ? prev[i - bpp] : 0;
          const p = a + b - c;
          const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          out[i] = (src[i + 1] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
        }
        break;
      default: throw new Error(`Invalid PNG filter type ${type} in PDF image stream.`);
    }
    this.prev = out;
    return out;
  }
}
