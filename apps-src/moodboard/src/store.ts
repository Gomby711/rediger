// Boards live in this browser only (IndexedDB): a board record with its items, and every image as its own blob.
// Nothing is uploaded.

export type Kind = "image" | "note" | "colour" | "section";

export interface Item {
  id: string;
  kind: Kind;
  /** Position and size on the canvas, in canvas units. */
  x: number; y: number; w: number; h: number;
  /** Stacking order on the canvas. */
  z: number;
  star?: boolean;
  /** Images: the file's name; notes and sections: their text; colours: a label. */
  text?: string;
  /** Notes: the paper colour; colours: the swatch. */
  color?: string;
  /** Images: natural size, for the grid's proportions. */
  iw?: number; ih?: number;
  /** Set once the item has been placed by hand on the canvas; until then the canvas lays it out like the grid. */
  free?: boolean;
}

export interface Stroke { id: string; color: string; width: number; points: number[] }

export interface Board {
  id: string;
  name: string;
  created: number;
  updated: number;
  items: Item[];
  strokes: Stroke[];
  view: "grid" | "canvas";
  density: "compact" | "cozy" | "comfortable";
  cam: { x: number; y: number; z: number };
}

const DB = "rediger-moodboard";
let dbp: Promise<IDBDatabase> | null = null;
function db() {
  dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains("boards")) d.createObjectStore("boards", { keyPath: "id" });
      if (!d.objectStoreNames.contains("blobs")) d.createObjectStore("blobs");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}

function req<T>(r: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}
async function store(name: "boards" | "blobs", mode: IDBTransactionMode = "readonly") {
  return (await db()).transaction(name, mode).objectStore(name);
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function newBoard(name = "Untitled board"): Board {
  const t = Date.now();
  return { id: uid(), name, created: t, updated: t, items: [], strokes: [], view: "grid", density: "cozy", cam: { x: 0, y: 0, z: 1 } };
}

export async function listBoards(): Promise<Board[]> {
  const all = await req((await store("boards")).getAll() as IDBRequest<Board[]>);
  return all.sort((a, b) => b.updated - a.updated);
}

export async function saveBoard(b: Board) {
  b.updated = Date.now();
  await req((await store("boards", "readwrite")).put(b));
}

export async function deleteBoard(b: Board) {
  await req((await store("boards", "readwrite")).delete(b.id));
  const s = await store("blobs", "readwrite");
  await Promise.all(b.items.filter((i) => i.kind === "image").map((i) => req(s.delete(i.id))));
}

export async function putBlob(id: string, blob: Blob) { await req((await store("blobs", "readwrite")).put(blob, id)); }
export async function getBlob(id: string) { return req((await store("blobs")).get(id) as IDBRequest<Blob | undefined>); }
export async function deleteBlob(id: string) { await req((await store("blobs", "readwrite")).delete(id)); }

/** Object URLs for image blobs, made once each and reused. */
const urls = new Map<string, string>();
export async function imageUrl(id: string) {
  const have = urls.get(id);
  if (have) return have;
  const b = await getBlob(id);
  if (!b) return "";
  const u = URL.createObjectURL(b);
  urls.set(id, u);
  return u;
}
