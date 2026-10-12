// Small worker pool: page jobs run in parallel across CPU cores, one job per worker.

export interface Job<T> {
  promise: Promise<T>;
  cancel(): void;
}

interface Pending {
  type: string;
  args: unknown[];
  onProgress?: (p: any) => void;
  resolve: (v: any) => void;
  reject: (e: Error) => void;
  id: number;
  worker?: Worker;
  cancelled?: boolean;
}

export class CancelledError extends Error {
  constructor() { super("Cancelled"); }
}

let nextId = 1;

export class WorkerPool {
  private idle: Worker[] = [];
  private queue: Pending[] = [];
  private running = new Map<number, Pending>();

  constructor(size: number) {
    for (let i = 0; i < size; i++) this.idle.push(this.spawn());
  }

  private spawn(): Worker {
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e) => {
      const d = e.data;
      const job = this.running.get(d.id);
      if (!job) return;
      if (d.progress) { job.onProgress?.(d.progress); return; }
      this.running.delete(d.id);
      this.idle.push(w);
      if (d.ok) job.resolve(d.result);
      else job.reject(d.cancelled ? new CancelledError() : new Error(d.error));
      this.drain();
    };
    w.onerror = (e) => {
      for (const [id, job] of this.running) {
        if (job.worker === w) {
          this.running.delete(id);
          job.reject(new Error(e.message || "Worker crashed (the browser may have run out of memory)."));
        }
      }
      w.terminate();
      this.idle.push(this.spawn());
      this.drain();
    };
    return w;
  }

  run<T>(type: string, args: unknown[], onProgress?: (p: any) => void, transfer: Transferable[] = []): Job<T> {
    let job!: Pending;
    const promise = new Promise<T>((resolve, reject) => {
      job = { type, args, onProgress, resolve, reject, id: nextId++ };
    });
    (job as Pending & { transfer?: Transferable[] }).transfer = transfer;
    this.queue.push(job);
    this.drain();
    return {
      promise,
      cancel: () => {
        if (job.cancelled) return;
        job.cancelled = true;
        const qi = this.queue.indexOf(job);
        if (qi >= 0) { this.queue.splice(qi, 1); job.reject(new CancelledError()); }
        else job.worker?.postMessage({ id: job.id, type: "cancel" });
      },
    };
  }

  private drain() {
    while (this.idle.length && this.queue.length) {
      const w = this.idle.pop()!;
      const job = this.queue.shift()!;
      job.worker = w;
      this.running.set(job.id, job);
      w.postMessage({ id: job.id, type: job.type, args: job.args }, (job as Pending & { transfer?: Transferable[] }).transfer ?? []);
    }
  }
}

// Phones and tablets get 2 workers: each holds a page's working buffers, and mobile browsers close
// tabs that use too much memory.
const touchOnly = typeof matchMedia === "function" && matchMedia("(hover: none) and (pointer: coarse)").matches;
export const pool = new WorkerPool(touchOnly ? 2 : Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)));
