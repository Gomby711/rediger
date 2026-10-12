// Scratch storage on disk via the Origin Private File System (Chrome).
// Page streams and the finished PDF are written here instead of RAM, so
// multi-gigabyte outputs don't crash the tab.

interface SyncHandle {
  write(buffer: ArrayBufferView, opts?: { at?: number }): number;
  read(buffer: ArrayBufferView, opts?: { at?: number }): number;
  truncate(size: number): void;
  getSize(): number;
  flush(): void;
  close(): void;
}

export async function scratchDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle("wall-pdf-scratch", { create: true });
}

export async function getScratchFile(name: string): Promise<File> {
  const dir = await scratchDir();
  const h = await dir.getFileHandle(name);
  return h.getFile();
}

export async function removeScratch(names: string[]) {
  const dir = await scratchDir();
  for (const n of names) {
    try { await dir.removeEntry(n); } catch { /* already gone */ }
  }
}

export async function clearScratch(keep: (name: string) => boolean = () => false) {
  try {
    const dir = await scratchDir();
    const names: string[] = [];
    for await (const [name] of dir.entries()) names.push(name);
    for (const n of names) if (!keep(n)) { try { await dir.removeEntry(n); } catch { /* locked */ } }
  } catch { /* OPFS unavailable */ }
}

/** Sequential writer on a scratch file (worker-only: uses a sync access handle). */
export class ScratchWriter {
  pos = 0;
  private constructor(private handle: SyncHandle, readonly name: string) {}

  static async create(name: string): Promise<ScratchWriter> {
    const dir = await scratchDir();
    const fh = await dir.getFileHandle(name, { create: true });
    const handle = await (fh as unknown as { createSyncAccessHandle(): Promise<SyncHandle> }).createSyncAccessHandle();
    handle.truncate(0);
    return new ScratchWriter(handle, name);
  }

  write(data: Uint8Array) {
    let off = 0;
    while (off < data.length) {
      const n = this.handle.write(data.subarray(off), { at: this.pos });
      if (n <= 0) throw new Error("Disk write failed — the browser may be out of storage space.");
      off += n;
      this.pos += n;
    }
  }

  writeString(s: string) {
    this.write(latin1(s));
  }

  close() {
    this.handle.flush();
    this.handle.close();
  }
}

export function latin1(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}
