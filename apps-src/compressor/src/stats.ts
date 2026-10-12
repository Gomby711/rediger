/** Session + lifetime "bytes saved" tally, and a setting-history stack for undo. */

const TOTAL_KEY = "pluh-bytes-saved-total";
let sessionSaved = 0;
let listeners: Array<() => void> = [];

function readTotal(): number {
  try {
    return Number(localStorage.getItem(TOTAL_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function recordSaving(bytes: number) {
  if (bytes <= 0) return;
  sessionSaved += bytes;
  try {
    localStorage.setItem(TOTAL_KEY, String(readTotal() + bytes));
  } catch {
    // storage blocked — session tally still works
  }
  listeners.forEach((fn) => fn());
}

export const getSessionSaved = () => sessionSaved;
export const getLifetimeSaved = () => readTotal() ;
export function onTallyChange(fn: () => void): () => void {
  listeners.push(fn);
  return () => (listeners = listeners.filter((l) => l !== fn));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

/** Animates a number-tag between two byte values (used for the tally + crush counter). */
export function tweenBytes(el: HTMLElement, from: number, to: number, ms = 700) {
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = formatBytes(Math.round(from + (to - from) * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export interface Attempt {
  label: string;
  bytes: number;
  ms?: number;
}

/** Ordered list of every result during one editing session — powers the history chart, timeline scrubber and undo. */
export class History<T> {
  private items: Array<{ snapshot: T; attempt: Attempt }> = [];
  private cursor = -1;

  push(snapshot: T, attempt: Attempt) {
    this.items = this.items.slice(0, this.cursor + 1);
    this.items.push({ snapshot, attempt });
    if (this.items.length > 40) this.items.shift();
    this.cursor = this.items.length - 1;
  }
  get length() {
    return this.items.length;
  }
  get index() {
    return this.cursor;
  }
  attempts(): Attempt[] {
    return this.items.map((i) => i.attempt);
  }
  goto(i: number): T | null {
    if (i < 0 || i >= this.items.length) return null;
    this.cursor = i;
    return this.items[i].snapshot;
  }
  undo(): T | null {
    return this.goto(this.cursor - 1);
  }
  redo(): T | null {
    return this.goto(this.cursor + 1);
  }
  reorder(from: number, to: number) {
    if (from < 0 || to < 0 || from >= this.items.length || to >= this.items.length) return;
    const [item] = this.items.splice(from, 1);
    this.items.splice(to, 0, item);
    this.cursor = to;
  }
  clear() {
    this.items = [];
    this.cursor = -1;
  }
}
