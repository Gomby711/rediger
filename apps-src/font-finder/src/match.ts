// Font matching by shape: the text from the picture is drawn in each candidate typeface and compared, pixel by pixel,
// with the ink in the picture. Both are reduced to the same small, soft silhouette first, so the comparison sees letter
// shapes, weight and width rather than noise.
import { FONTS } from "./fonts";

export type Kind = keyof typeof FONTS;
export interface Candidate { family: string; kind: Kind; condensed: boolean }
export interface Match extends Candidate { score: number; bold: boolean }

export const KIND_LABEL: Record<Kind, string> = { sans: "Sans serif", serif: "Serif", display: "Display", script: "Script", mono: "Monospace" };

/** The first pass compares the most widely used faces of each kind; a second pass can take in the whole list. */
const FIRST: Record<Kind, number> = { sans: 140, serif: 90, display: 80, script: 60, mono: 28 };
export function candidates(all: boolean): Candidate[] {
  return (Object.keys(FONTS) as Kind[]).flatMap((kind) => FONTS[kind].slice(0, all ? undefined : FIRST[kind]).map((f) => {
    const [family, flag] = f.split("|");
    return { family, kind, condensed: flag === "c" };
  }));
}
export const TOTAL = (Object.values(FONTS) as string[][]).reduce((n, l) => n + l.length, 0);

const H = 24; // the silhouette height every comparison happens at

/** A soft silhouette: coverage 0..1 per cell, H rows tall and as wide as the ink's own proportions. */
interface Shape { w: number; data: Float32Array; ink: number }

/** Ink mask of a crop of the picture: grey levels split at Otsu's threshold, ink taken as whichever side the edges aren't. */
export function shapeFromImage(src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number): Shape | null {
  const scale = Math.min(1, 220 / sh);
  const w = Math.max(1, Math.round(sw * scale)), h = Math.max(1, Math.round(sh * scale));
  const c = new OffscreenCanvas(w, h), g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  const grey = new Uint8Array(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000;
  const t = otsu(grey);
  // The border is mostly background, so the side of the threshold it falls on is the background.
  let edgeDark = 0, edge = 0;
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { edge++; if (grey[y * w + x] < t) edgeDark++; }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { edge++; if (grey[y * w + x] < t) edgeDark++; }
  const inkDark = edgeDark < edge / 2;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = (grey[i] < t) === inkDark ? 1 : 0;
  return toShape(mask, w, h);
}

/** Ink mask of the text drawn in a typeface. */
function shapeFromFont(text: string, family: string, bold: boolean): Shape | null {
  const size = 120;
  const font = `${bold ? 700 : 400} ${size}px "${family}", "Adobe NotDef"`;
  const probe = new OffscreenCanvas(1, 1).getContext("2d")!;
  probe.font = font;
  const m = probe.measureText(text);
  const w = Math.ceil(m.width + size * 0.6), h = Math.ceil(size * 1.6);
  if (w < 2) return null;
  const c = new OffscreenCanvas(w, h), g = c.getContext("2d", { willReadFrequently: true })!;
  g.font = font; g.fillStyle = "#000"; g.textBaseline = "alphabetic";
  g.fillText(text, size * 0.3, size * 1.15);
  const px = g.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 3] > 110 ? 1 : 0;
  return toShape(mask, w, h);
}

function toShape(mask: Uint8Array, w: number, h: number): Shape | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const sw = Math.max(1, Math.round((bw / bh) * H));
  const data = new Float32Array(sw * H);
  // Area-average each cell of the trimmed box into the silhouette.
  for (let cy = 0; cy < H; cy++) {
    const ya = y0 + (cy * bh) / H, yb = y0 + ((cy + 1) * bh) / H;
    for (let cx = 0; cx < sw; cx++) {
      const xa = x0 + (cx * bw) / sw, xb = x0 + ((cx + 1) * bw) / sw;
      let s = 0, n = 0;
      for (let y = Math.floor(ya); y < Math.max(Math.floor(ya) + 1, Math.ceil(yb)); y++) for (let x = Math.floor(xa); x < Math.max(Math.floor(xa) + 1, Math.ceil(xb)); x++) { s += mask[y * w + x] ?? 0; n++; }
      data[cy * sw + cx] = s / n;
    }
  }
  let ink = 0;
  for (const v of data) ink += v;
  return { w: sw, data, ink: ink / data.length };
}

function otsu(grey: Uint8Array) {
  const hist = new Array(256).fill(0);
  for (const v of grey) hist[v]++;
  const total = grey.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, t = 127;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; t = i; }
  }
  return t;
}

/** Similarity 0..1 of two silhouettes: their proportions, and their shapes once stretched to the same width. */
function similarity(a: Shape, b: Shape) {
  const aspect = Math.exp(-Math.abs(Math.log(a.w / b.w)) * 2.2);
  // Resample b to a's width, then correlate.
  let sab = 0, saa = 0, sbb = 0, ma = 0, mb = 0;
  const n = a.w * H;
  const rb = new Float32Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < a.w; x++) rb[y * a.w + x] = b.data[y * b.w + Math.min(b.w - 1, Math.floor(((x + 0.5) * b.w) / a.w))];
  for (let i = 0; i < n; i++) { ma += a.data[i]; mb += rb[i]; }
  ma /= n; mb /= n;
  for (let i = 0; i < n; i++) { const da = a.data[i] - ma, db = rb[i] - mb; sab += da * db; saa += da * da; sbb += db * db; }
  const corr = saa && sbb ? Math.max(0, sab / Math.sqrt(saa * sbb)) : 0;
  const weight = Math.exp(-Math.abs(Math.log((a.ink + 0.01) / (b.ink + 0.01))) * 1.5);
  return 0.62 * corr + 0.22 * aspect + 0.16 * weight;
}

// ---------- loading only the letters needed, from the open font service ----------
const loaded = new Set<string>();
/** Families whose letters actually arrived; any other would be drawn in a fallback face and must not be scored. */
const ready = new Set<string>();
async function loadChunk(families: string[], text: string) {
  const want = families.filter((f) => !loaded.has(`${f}|${text}`));
  if (!want.length) return;
  const q = want.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@400;700`).join("&");
  const url = `https://fonts.googleapis.com/css2?${q}&text=${encodeURIComponent(text)}&display=block`;
  let css = "";
  try { const r = await fetch(url); if (r.ok) css = await r.text(); } catch { /* offline */ }
  if (!css) {
    // One family without a bold weight fails the whole request; ask for those one by one with the regular weight only.
    if (want.length > 1) { await Promise.all(want.map((f) => loadChunk([f], text))); return; }
    try { const r = await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(want[0]).replace(/%20/g, "+")}&text=${encodeURIComponent(text)}&display=block`); if (r.ok) css = await r.text(); } catch { /* offline */ }
  }
  // Each @font-face becomes a FontFace in this document, so the canvas can draw with it.
  const faces = [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map((m) => m[1]);
  await Promise.all(faces.map(async (body) => {
    const fam = body.match(/font-family:\s*'([^']+)'/)?.[1];
    const weight = body.match(/font-weight:\s*(\d+)/)?.[1] ?? "400";
    const src = body.match(/src:\s*url\(([^)]+)\)/)?.[1];
    if (!fam || !src) return;
    try { const f = new FontFace(fam, `url(${src})`, { weight }); await f.load(); document.fonts.add(f); ready.add(fam); } catch { /* skip this one */ }
  }));
  want.forEach((f) => loaded.add(`${f}|${text}`));
}

/** Loads the faces a preview needs (all letters, both weights) so result cards can show any sample text. */
export async function loadForPreview(families: string[]) {
  const fresh = families.filter((f) => !loaded.has(`${f}|*`));
  for (let i = 0; i < fresh.length; i += 12) {
    const chunk = fresh.slice(i, i + 12);
    const q = chunk.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}`).join("&");
    const link = document.createElement("link");
    link.rel = "stylesheet"; link.href = `https://fonts.googleapis.com/css2?${q}&display=swap`;
    document.head.appendChild(link);
    chunk.forEach((f) => loaded.add(`${f}|*`));
  }
}

/** Compares the picture's text against every candidate, reporting progress, best match first. */
export async function findMatches(target: Shape, text: string, all: boolean, onProgress: (done: number, total: number) => void): Promise<Match[]> {
  const list = candidates(all);
  const out: Match[] = [];
  const CH = 16;
  const chunks: Candidate[][] = [];
  for (let i = 0; i < list.length; i += CH) chunks.push(list.slice(i, i + CH));
  let done = 0;
  // Four requests at a time; each chunk is scored as soon as its letters arrive.
  const run = async () => {
    for (let chunk = chunks.shift(); chunk; chunk = chunks.shift()) {
      await loadChunk(chunk.map((c) => c.family), text);
      for (const c of chunk) {
        if (!ready.has(c.family)) continue;
        let best = 0, bold = false;
        for (const b of [false, true]) {
          const s = shapeFromFont(text, c.family, b);
          if (!s) continue;
          const v = similarity(target, s);
          if (v > best) { best = v; bold = b; }
        }
        if (best > 0) out.push({ ...c, score: best, bold });
      }
      done += chunk.length;
      onProgress(done, list.length);
    }
  };
  await Promise.all([run(), run(), run(), run()]);
  return out.sort((a, b) => b.score - a.score);
}
