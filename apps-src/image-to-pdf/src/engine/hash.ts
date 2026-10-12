// Incremental 64-bit (two independent 32-bit lanes) fingerprint of pixel bytes.
// Used to prove the samples decoded back out of the finished PDF are the exact
// samples read from the source TIFF.

export class PixelHash {
  private a = 0x811c9dc5 | 0; // FNV-1a lane
  private b = 0x12345678 | 0; // multiplicative lane
  bytes = 0;

  update(data: Uint8Array) {
    let a = this.a;
    let b = this.b;
    for (let i = 0; i < data.length; i++) {
      const v = data[i];
      a = Math.imul(a ^ v, 16777619);
      b = (Math.imul(b, 31) + v + 1) | 0;
    }
    this.a = a;
    this.b = b;
    this.bytes += data.length;
  }

  digest(): string {
    const h = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
    return `${h(this.a)}${h(this.b)}:${this.bytes}`;
  }
}
