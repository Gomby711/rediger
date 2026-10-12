// Streams a TIFF's pixel rows top-to-bottom in PDF sample layout:
//   chunky (interleaved) channels, 16-bit samples big-endian, color channels only.
// Pixel values are never altered — this is the equivalent of tifffile.imread()
// but row by row, so multi-gigabyte images don't need to fit in memory.

import { createDecoder, type StreamDecoder } from "./decoders";
import type { TiffInfo } from "./tiff";
import { readPngRows } from "./png";

/** Caches a window of the file so many small consecutive strips cost one read. */
class FileWindow {
  private start = 0;
  private buf = new Uint8Array(0);
  constructor(private file: Blob, private windowSize: number) {}

  async read(offset: number, length: number): Promise<Uint8Array> {
    if (offset >= this.start && offset + length <= this.start + this.buf.length) {
      return this.buf.subarray(offset - this.start, offset - this.start + length);
    }
    if (length >= this.windowSize) {
      return new Uint8Array(await this.file.slice(offset, offset + length).arrayBuffer());
    }
    const end = Math.min(this.file.size, offset + this.windowSize);
    this.buf = new Uint8Array(await this.file.slice(offset, end).arrayBuffer());
    this.start = offset;
    return this.buf.subarray(0, Math.min(length, this.buf.length));
  }
}

const INPUT_CHUNK = 4 << 20;

/** Decodes one strip/tile and hands it out one row at a time (predictor already undone). */
class SegmentReader {
  private decoder: StreamDecoder;
  private queue: Uint8Array[] = [];
  private queued = 0;
  private headOff = 0;
  private inputPos = 0;
  private inputDone = false;

  constructor(
    private window: FileWindow,
    private offset: number,
    private byteCount: number,
    compression: number,
    private rowBytes: number,
    private predictor: number,
    private bps: number,
    private stride: number,
    private le: boolean,
    private inputChunk = INPUT_CHUNK,
  ) {
    this.decoder = createDecoder(compression, (b) => {
      this.queue.push(b);
      this.queued += b.length;
    });
  }

  async readRow(): Promise<Uint8Array> {
    const need = this.rowBytes;
    while (this.queued < need && !this.inputDone) {
      const n = Math.min(this.inputChunk, this.byteCount - this.inputPos);
      const chunk = n > 0 ? await this.window.read(this.offset + this.inputPos, n) : new Uint8Array(0);
      this.inputPos += n;
      const final = this.inputPos >= this.byteCount || chunk.length < n;
      if (final) this.inputDone = true;
      this.decoder.push(chunk, final);
    }
    if (this.queued < need) throw new Error("Image data ended early — the TIFF appears truncated or damaged.");
    // Take `need` bytes off the queue. Fast path: whole row inside the head chunk.
    let row: Uint8Array;
    const head = this.queue[0];
    if (head.length - this.headOff >= need) {
      row = head.slice(this.headOff, this.headOff + need);
      this.headOff += need;
      if (this.headOff === head.length) { this.queue.shift(); this.headOff = 0; }
    } else {
      row = new Uint8Array(need);
      let filled = 0;
      while (filled < need) {
        const h = this.queue[0];
        const take = Math.min(need - filled, h.length - this.headOff);
        row.set(h.subarray(this.headOff, this.headOff + take), filled);
        filled += take;
        this.headOff += take;
        if (this.headOff === h.length) { this.queue.shift(); this.headOff = 0; }
      }
    }
    this.queued -= need;
    if (this.predictor === 2) undoHorizontalPredictor(row, this.bps, this.stride, this.le);
    return row;
  }
}

function undoHorizontalPredictor(row: Uint8Array, bps: number, stride: number, le: boolean) {
  if (bps === 8) {
    for (let i = stride; i < row.length; i++) row[i] = (row[i] + row[i - stride]) & 0xff;
  } else if (bps === 16) {
    const n = row.length >> 1;
    const s2 = stride;
    if (le) {
      for (let i = s2; i < n; i++) {
        const a = i << 1, b = (i - s2) << 1;
        const v = ((row[a] | (row[a + 1] << 8)) + (row[b] | (row[b + 1] << 8))) & 0xffff;
        row[a] = v & 0xff; row[a + 1] = v >> 8;
      }
    } else {
      for (let i = s2; i < n; i++) {
        const a = i << 1, b = (i - s2) << 1;
        const v = (((row[a] << 8) | row[a + 1]) + ((row[b] << 8) | row[b + 1])) & 0xffff;
        row[a] = v >> 8; row[a + 1] = v & 0xff;
      }
    }
  }
}

export interface RowLayout {
  /** Channels written to the PDF (1 gray, 3 RGB, 4 CMYK). */
  channels: number;
  bitsPerComponent: number;
  /** Bytes per output row. */
  rowBytes: number;
}

export function outputLayout(info: TiffInfo): RowLayout {
  const channels = info.colorChannels;
  const bpc = info.bitsPerSample;
  return { channels, bitsPerComponent: bpc, rowBytes: Math.ceil((info.width * channels * bpc) / 8) };
}

export interface RowOptions {
  /** Only rows for which this returns true are yielded; whole strips with no wanted rows are skipped. */
  want?: (y: number) => boolean;
  /** Stop after this row (exclusive). */
  endRow?: number;
  /** Sparse reads (previews/crops): feed decoders small input chunks so a strip stops decoding right after the last row needed. */
  sparse?: boolean;
}

/**
 * Yields [y, row] for each image row in PDF sample order. The yielded buffer is
 * owned by the caller (never reused by the generator).
 */
export async function* readRows(file: Blob, info: TiffInfo, opts: RowOptions = {}): AsyncGenerator<[number, Uint8Array]> {
  if (info.format === "png") { yield* readPngRows(file, info, opts); return; }
  if (info.format === "jpeg") throw new Error("JPEG pages are embedded as-is and are never decoded row by row.");
  const { width: W, height: H, bitsPerSample: bps, samplesPerPixel: spp, planar, tiled } = info;
  const layout = outputLayout(info);
  const nOut = layout.channels;
  const bytesPerSample = bps === 16 ? 2 : 1;
  const segW = info.segWidth;
  const segH = info.segHeight;
  const across = tiled ? Math.ceil(W / segW) : 1;
  const down = Math.ceil(H / segH);
  const perPlane = across * down;
  const planes = planar === 2 ? nOut : 1; // only read the planes we output
  const sppInSeg = planar === 2 ? 1 : spp;
  const segRowBytes = Math.ceil((segW * sppInSeg * bps) / 8);
  const swap = bps === 16 && info.littleEndian;
  const endRow = Math.min(H, opts.endRow ?? H);
  const want = opts.want;

  const lanes = planes * across;
  const windowSize = opts.sparse ? 256 << 10 : Math.max(256 << 10, Math.floor((8 << 20) / lanes));
  const windows: FileWindow[] = [];
  for (let i = 0; i < lanes; i++) windows.push(new FileWindow(file, windowSize));

  // Fast path: stripped, chunky, no channel dropping → the decoded row already is the output row.
  const direct = !tiled && planar === 1 && spp === nOut;

  // Uncompressed + sparse: seek straight to each wanted row instead of streaming the whole file.
  if (opts.sparse && want && info.compression === 1 && info.predictor === 1 && !tiled && planar === 1) {
    const bytesPerSample = bps === 16 ? 2 : 1;
    for (let y = 0; y < endRow; y++) {
      if (!want(y)) continue;
      const band = Math.floor(y / segH);
      const off = info.offsets[band] + (y - band * segH) * segRowBytes;
      const raw = new Uint8Array(await file.slice(off, off + segRowBytes).arrayBuffer());
      if (raw.length < segRowBytes) throw new Error("Image data ended early — the TIFF appears truncated or damaged.");
      let out = raw;
      if (spp !== nOut) {
        out = new Uint8Array(layout.rowBytes);
        const bpp = nOut * bytesPerSample, sbpp = spp * bytesPerSample;
        for (let x = 0; x < W; x++) for (let k = 0; k < bpp; k++) out[x * bpp + k] = raw[x * sbpp + k];
      }
      if (swap) swap16(out);
      yield [y, out];
    }
    return;
  }
  const inputChunk = opts.sparse ? 64 << 10 : INPUT_CHUNK;

  for (let band = 0; band < down; band++) {
    const y0 = band * segH;
    if (y0 >= endRow) break;
    const bandRows = Math.min(segH, H - y0);
    let lastWanted = -1;
    if (want) {
      for (let r = Math.min(bandRows, endRow - y0) - 1; r >= 0; r--) if (want(y0 + r)) { lastWanted = r; break; }
      if (lastWanted < 0) continue;
    } else {
      lastWanted = Math.min(bandRows, endRow - y0) - 1;
    }

    const readers: SegmentReader[][] = [];
    for (let p = 0; p < planes; p++) {
      const row: SegmentReader[] = [];
      for (let c = 0; c < across; c++) {
        const idx = p * perPlane + band * across + c;
        row.push(new SegmentReader(
          windows[p * across + c], info.offsets[idx], info.byteCounts[idx], info.compression,
          segRowBytes, info.predictor, bps, sppInSeg, info.littleEndian, inputChunk,
        ));
      }
      readers.push(row);
    }

    for (let r = 0; r <= lastWanted; r++) {
      const y = y0 + r;
      const wanted = !want || want(y);
      if (direct) {
        const row = await readers[0][0].readRow();
        if (!wanted) continue;
        if (swap) swap16(row);
        yield [y, row];
        continue;
      }
      const out = new Uint8Array(layout.rowBytes);
      for (let c = 0; c < across; c++) {
        const x0 = c * segW;
        const cols = Math.min(segW, W - x0);
        for (let p = 0; p < planes; p++) {
          const src = await readers[p][c].readRow();
          if (!wanted) continue;
          if (planar === 2) {
            // One channel per plane → interleave into channel p.
            if (bytesPerSample === 1) {
              for (let x = 0; x < cols; x++) out[(x0 + x) * nOut + p] = src[x];
            } else {
              for (let x = 0; x < cols; x++) {
                const d = ((x0 + x) * nOut + p) << 1;
                out[d] = src[x << 1];
                out[d + 1] = src[(x << 1) + 1];
              }
            }
          } else if (spp === nOut) {
            const n = cols * nOut * bytesPerSample;
            out.set(src.subarray(0, n), x0 * nOut * bytesPerSample);
          } else {
            // Drop extra samples beyond the color channels.
            const bpp = nOut * bytesPerSample;
            const sbpp = spp * bytesPerSample;
            for (let x = 0; x < cols; x++) {
              const s = x * sbpp, d = (x0 + x) * bpp;
              for (let k = 0; k < bpp; k++) out[d + k] = src[s + k];
            }
          }
        }
      }
      if (!wanted) continue;
      if (swap) swap16(out);
      yield [y, out];
    }
  }
}

function swap16(row: Uint8Array) {
  for (let i = 0; i + 1 < row.length; i += 2) {
    const t = row[i];
    row[i] = row[i + 1];
    row[i + 1] = t;
  }
}
