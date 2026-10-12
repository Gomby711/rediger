// Streaming decoders for the lossless TIFF compressions Photoshop writes:
// None, LZW, ZIP/Deflate and PackBits. Each takes input in arbitrary chunks and
// emits decoded bytes through a callback, so a single giant strip (e.g. a whole
// 1 GB image stored as one strip) never has to be held in memory at once.

import { Unzlib, Inflate } from "fflate";

export type Emit = (bytes: Uint8Array) => void;

export interface StreamDecoder {
  push(chunk: Uint8Array, final: boolean): void;
}

const OUT_CHUNK = 1 << 20;

class PassThrough implements StreamDecoder {
  constructor(private emit: Emit) {}
  push(chunk: Uint8Array) {
    if (chunk.length) this.emit(chunk);
  }
}

/** TIFF LZW: MSB-first codes, 9–12 bits, "early change" code-width bump. */
class LzwDecoder implements StreamDecoder {
  private prefix = new Uint16Array(4096);
  private suffix = new Uint8Array(4096);
  private first = new Uint8Array(4096);
  private len = new Uint16Array(4096);
  private nextCode = 258;
  private codeLen = 9;
  private prev = -1;
  private bitBuf = 0;
  private bitCount = 0;
  private done = false;
  private out = new Uint8Array(OUT_CHUNK);
  private pos = 0;
  private emitted = 0;

  constructor(private emit: Emit) {
    for (let i = 0; i < 256; i++) {
      this.suffix[i] = i;
      this.first[i] = i;
      this.len[i] = 1;
    }
  }

  /** Hand over everything decoded since the last emit (views stay valid: we only ever append). */
  private emitPending() {
    if (this.pos > this.emitted) {
      this.emit(this.out.subarray(this.emitted, this.pos));
      this.emitted = this.pos;
    }
  }

  private flush() {
    this.emitPending();
    this.out = new Uint8Array(OUT_CHUNK);
    this.pos = 0;
    this.emitted = 0;
  }

  private writeCode(code: number) {
    const n = this.len[code];
    if (this.pos + n > this.out.length) {
      this.flush();
      if (n > this.out.length) this.out = new Uint8Array(n);
    }
    const out = this.out;
    let p = this.pos + n - 1;
    let c = code;
    const prefix = this.prefix;
    const suffix = this.suffix;
    while (c >= 258) {
      out[p--] = suffix[c];
      c = prefix[c];
    }
    out[p] = c;
    this.pos += n;
  }

  push(chunk: Uint8Array, final: boolean) {
    if (!this.done) {
      let bitBuf = this.bitBuf;
      let bitCount = this.bitCount;
      for (let i = 0; i < chunk.length; i++) {
        bitBuf = ((bitBuf << 8) | chunk[i]) & 0xffffff;
        bitCount += 8;
        while (bitCount >= this.codeLen) {
          const code = (bitBuf >>> (bitCount - this.codeLen)) & ((1 << this.codeLen) - 1);
          bitCount -= this.codeLen;
          if (code === 256) {
            this.nextCode = 258;
            this.codeLen = 9;
            this.prev = -1;
            continue;
          }
          if (code === 257) {
            this.done = true;
            break;
          }
          const prev = this.prev;
          if (prev === -1) {
            if (code > 255) throw new Error("Corrupt LZW data (first code after clear is not a literal).");
            this.writeCode(code);
            this.prev = code;
            continue;
          }
          let firstChar: number;
          if (code < this.nextCode) {
            this.writeCode(code);
            firstChar = this.first[code];
          } else if (code === this.nextCode) {
            firstChar = this.first[prev];
          } else {
            throw new Error("Corrupt LZW data (code out of range).");
          }
          if (this.nextCode < 4096) {
            const nc = this.nextCode;
            this.prefix[nc] = prev;
            this.suffix[nc] = firstChar;
            this.first[nc] = this.first[prev];
            this.len[nc] = this.len[prev] + 1;
            this.nextCode++;
            if (code === nc) this.writeCode(nc);
            if (this.nextCode >= (1 << this.codeLen) - 1 && this.codeLen < 12) this.codeLen++;
          } else if (code === this.nextCode) {
            throw new Error("Corrupt LZW data (table overflow).");
          }
          this.prev = code;
        }
        if (this.done) break;
      }
      this.bitBuf = bitBuf;
      this.bitCount = bitCount;
    }
    // Emit after every input chunk so readers can stop as soon as the rows they need exist.
    if (final || this.pos > OUT_CHUNK - 4096) this.flush();
    else this.emitPending();
  }
}

/** PackBits run-length decoding, resumable across chunk boundaries. */
class PackBitsDecoder implements StreamDecoder {
  private literal = 0; // literal bytes still to copy
  private repeat = 0; // >0: waiting for the byte to repeat this many times
  private out = new Uint8Array(OUT_CHUNK);
  private pos = 0;
  private emitted = 0;
  constructor(private emit: Emit) {}

  private ensure(n: number) {
    if (this.pos + n > this.out.length) {
      if (this.pos > this.emitted) this.emit(this.out.subarray(this.emitted, this.pos));
      this.out = new Uint8Array(Math.max(OUT_CHUNK, n));
      this.pos = 0;
      this.emitted = 0;
    }
  }

  push(chunk: Uint8Array, final: boolean) {
    let i = 0;
    while (i < chunk.length) {
      if (this.literal > 0) {
        const n = Math.min(this.literal, chunk.length - i);
        this.ensure(n);
        this.out.set(chunk.subarray(i, i + n), this.pos);
        this.pos += n;
        i += n;
        this.literal -= n;
      } else if (this.repeat > 0) {
        const b = chunk[i++];
        this.ensure(this.repeat);
        this.out.fill(b, this.pos, this.pos + this.repeat);
        this.pos += this.repeat;
        this.repeat = 0;
      } else {
        const h = chunk[i++];
        if (h < 128) this.literal = h + 1;
        else if (h > 128) this.repeat = 257 - h;
      }
    }
    if (this.pos > this.emitted) {
      this.emit(this.out.subarray(this.emitted, this.pos));
      this.emitted = this.pos;
    }
    if (final || this.pos > OUT_CHUNK - 1024) {
      this.out = new Uint8Array(OUT_CHUNK);
      this.pos = 0;
      this.emitted = 0;
    }
  }
}

/** zlib-wrapped deflate (TIFF compression 8 / 32946). Falls back to raw deflate if the header is absent. */
class DeflateDecoder implements StreamDecoder {
  private inner: Unzlib | Inflate | null = null;
  constructor(private emit: Emit) {}
  push(chunk: Uint8Array, final: boolean) {
    if (!this.inner) {
      if (!chunk.length && !final) return;
      const zlibHeader = chunk.length >= 2 && (chunk[0] & 0x0f) === 8 && ((chunk[0] << 8) | chunk[1]) % 31 === 0;
      const ondata = (d: Uint8Array) => { if (d.length) this.emit(d); };
      this.inner = zlibHeader ? new Unzlib(ondata) : new Inflate(ondata);
    }
    this.inner.push(chunk, final);
  }
}

export function createDecoder(compression: number, emit: Emit): StreamDecoder {
  switch (compression) {
    case 1: return new PassThrough(emit);
    case 5: return new LzwDecoder(emit);
    case 8:
    case 32946: return new DeflateDecoder(emit);
    case 32773: return new PackBitsDecoder(emit);
    default: throw new Error(`Unsupported TIFF compression ${compression}`);
  }
}
