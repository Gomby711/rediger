// Swatch Lab: an interactive colour-book. Browse the library page by page (as a printed swatch book) or as one wall filtered by family,
// hover to preview, click to inspect, find the closest chips to any colour, pin chips into a palette, and try the palette on a live card.
// One component for the hub and for Colour Studio; it takes every colour from the host page's own variables.
import DATA from "./swatches.json";

type Rgb = [number, number, number];
type SortKey = "book" | "hue" | "light" | "sat";
interface Chip { id: number; hex: string; rgb: Rgb; h: number; s: number; l: number; lab: Rgb; book: number; page: number; row: number; col: number; name: string; fam: string }

// ---------- colour maths ----------
const hexRgb = (h: string): Rgb => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
const rgbHex = (r: number, g: number, b: number) => [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
function rgbHsl([r, g, b]: Rgb): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}
function hslRgb(h: number, s: number, l: number): Rgb {
  h = ((h % 360) + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)); };
  return [f(0), f(8), f(4)];
}
const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const lum = ([r, g, b]: Rgb) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a: Rgb, b: Rgb) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function rgbLab(c: Rgb): Rgb {
  const [r, g, b] = c.map(lin);
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
const dE = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const ink = (c: Rgb) => (ratio(c, [255, 255, 255]) >= ratio(c, [20, 16, 14]) ? "#ffffff" : "#14100e");
function cmyk([r, g, b]: Rgb): [number, number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const k = 1 - Math.max(r, g, b);
  return k >= 1 ? [0, 0, 0, 100] : [(1 - r - k) / (1 - k) * 100, (1 - g - k) / (1 - k) * 100, (1 - b - k) / (1 - k) * 100, k * 100].map(Math.round) as [number, number, number, number];
}

// ---------- names and families ----------
const HUES: [number, string][] = [[0, "red"], [14, "vermilion"], [30, "orange"], [43, "amber"], [55, "yellow"], [74, "chartreuse"], [92, "lime"], [125, "green"], [152, "emerald"], [172, "teal"], [188, "cyan"], [206, "azure"], [222, "blue"], [246, "indigo"], [268, "violet"], [288, "purple"], [312, "magenta"], [332, "pink"], [346, "rose"], [360, "red"]];
function colourName(h: number, s: number, l: number): string {
  if (s < 0.09) return l < 0.1 ? "Near black" : l < 0.25 ? "Charcoal" : l < 0.42 ? "Graphite" : l < 0.6 ? "Slate grey" : l < 0.78 ? "Silver" : l < 0.92 ? "Pale grey" : "Near white";
  let base = "red", best = 999;
  for (const [deg, n] of HUES) { const d = Math.abs(h - deg); if (d < best) { best = d; base = n; } }
  const mod = l < 0.2 ? "Deep" : l < 0.34 ? "Dark" : l > 0.86 ? "Pale" : l > 0.72 ? "Light" : s < 0.28 ? "Dusty" : s < 0.5 ? "Muted" : s > 0.85 && l > 0.38 && l < 0.62 ? "Vivid" : "";
  return mod ? `${mod} ${base}` : base[0].toUpperCase() + base.slice(1);
}
const FAMILIES: [string, (h: number, s: number) => boolean][] = [
  ["Reds", (h, s) => s >= 0.1 && (h >= 345 || h < 15)], ["Oranges", (h, s) => s >= 0.1 && h >= 15 && h < 45], ["Yellows", (h, s) => s >= 0.1 && h >= 45 && h < 70],
  ["Greens", (h, s) => s >= 0.1 && h >= 70 && h < 165], ["Teals", (h, s) => s >= 0.1 && h >= 165 && h < 200], ["Blues", (h, s) => s >= 0.1 && h >= 200 && h < 255],
  ["Purples", (h, s) => s >= 0.1 && h >= 255 && h < 310], ["Pinks", (h, s) => s >= 0.1 && h >= 310 && h < 345], ["Neutrals", (_h, s) => s < 0.1],
];
const famOf = (h: number, s: number) => FAMILIES.find(([, t]) => t(h, s))?.[0] ?? "Neutrals";

// ---------- the library ----------
const BOOKS = DATA.books as { id: string; name: string; pages: string[][] }[];
const CHIPS: Chip[] = [];
const seen = new Map<string, Chip>();
BOOKS.forEach((b, bi) => b.pages.forEach((pg, pi) => pg.forEach((hex, i) => {
  if (seen.has(hex)) return;
  const rgb = hexRgb(hex), [h, s, l] = rgbHsl(rgb);
  const c: Chip = { id: CHIPS.length, hex, rgb, h, s, l, lab: rgbLab(rgb), book: bi, page: pi, row: Math.floor(i / 10) + 1, col: (i % 10) + 1, name: colourName(h, s, l), fam: famOf(h, s) };
  seen.set(hex, c); CHIPS.push(c);
})));
const nearest = (lab: Rgb, n: number, skip?: Chip) => CHIPS.filter((c) => c !== skip).map((c) => [dE(lab, c.lab), c] as const).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
const closestTo = (rgb: Rgb) => nearest(rgbLab(rgb), 1)[0];

// ---------- styles ----------
const CSS = `
.swl { --swl-fg: var(--text, #f6ede3); --swl-mu: var(--muted, var(--text-muted, #ab9d8c)); --swl-line: var(--line, var(--border, rgba(255,226,196,.14)));
  --swl-surf: var(--surface, rgba(255,255,255,.05)); --swl-raised: var(--raised, var(--surface2, rgba(255,255,255,.08))); --swl-acc: var(--accent, var(--primary, #e08a4a));
  --swl-ease: cubic-bezier(.16,1,.3,1); --swl-spring: cubic-bezier(.34,1.56,.64,1); color: var(--swl-fg); font-size: 14px; line-height: 1.45; font-family: inherit; text-align: left; }
.swl *, .swl *::before, .swl *::after { box-sizing: border-box; }
.swl button, .swl input { font: inherit; color: inherit; }
.swl button { cursor: pointer; }
.swl-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin-bottom: 18px; }
.swl-seg { display: inline-flex; padding: 3px; gap: 2px; border: 1px solid var(--swl-line); border-radius: 999px; background: var(--swl-surf); }
.swl-seg button { height: 30px; padding: 0 14px; border: 0; border-radius: 999px; background: none; color: var(--swl-mu); font-weight: 600; font-size: 13px; transition: background-color .2s, color .2s; }
.swl-seg button:hover { color: var(--swl-fg); }
.swl-seg button[aria-pressed="true"] { background: var(--swl-fg); color: var(--bg, #0d0a08); }
.swl-find { display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 6px 0 14px; border: 1px solid var(--swl-line); border-radius: 999px; background: var(--swl-surf); flex: 1 1 230px; max-width: 340px; transition: border-color .2s, box-shadow .2s; }
.swl-find:focus-within { border-color: var(--swl-acc); box-shadow: 0 0 0 3px color-mix(in srgb, var(--swl-acc) 22%, transparent); }
.swl-find i { width: 16px; height: 16px; border-radius: 50%; flex: none; border: 1px solid var(--swl-line); background: var(--sw, transparent); transition: background-color .15s; }
.swl-find input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; font-size: 13.5px; }
.swl-find input::placeholder { color: var(--swl-mu); }
.swl-find button { height: 28px; padding: 0 12px; border: 0; border-radius: 999px; background: var(--swl-raised); font-size: 12.5px; font-weight: 600; }
.swl-sort { display: inline-flex; align-items: center; gap: 8px; color: var(--swl-mu); font-size: 12.5px; }
.swl-sort .swl-seg button { height: 26px; padding: 0 11px; font-size: 12px; }
.swl-fams { display: flex; flex-wrap: wrap; gap: 6px; margin: -4px 0 16px; }
.swl-fam { display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 12px 0 8px; border: 1px solid var(--swl-line); border-radius: 999px; background: none; font-size: 12.5px; font-weight: 600; color: var(--swl-mu); transition: background-color .2s, color .2s, border-color .2s; }
.swl-fam:hover { color: var(--swl-fg); border-color: color-mix(in srgb, var(--swl-fg) 30%, transparent); }
.swl-fam[aria-pressed="true"] { color: var(--swl-fg); background: var(--swl-raised); border-color: color-mix(in srgb, var(--swl-fg) 36%, transparent); }
.swl-fam b { width: 12px; height: 12px; border-radius: 50%; background: var(--sw); box-shadow: 0 0 0 1px color-mix(in srgb, var(--swl-fg) 18%, transparent) inset; }
.swl-fam span { font-variant-numeric: tabular-nums; font-weight: 500; opacity: .6; }
.swl-main { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 22px; align-items: start; }
@media (max-width: 900px) { .swl-main { grid-template-columns: minmax(0, 1fr); } }
.swl-stage { min-width: 0; }
.swl-pages { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 12px; }
.swl-pages button { min-width: 34px; height: 30px; padding: 0 10px; border: 1px solid var(--swl-line); border-radius: 9px; background: none; color: var(--swl-mu); font-size: 12.5px; font-weight: 600; font-variant-numeric: tabular-nums; transition: background-color .2s, color .2s, transform .15s var(--swl-spring); }
.swl-pages button:hover { color: var(--swl-fg); }
.swl-pages button:active { transform: scale(.94); }
.swl-pages button[aria-pressed="true"] { background: var(--swl-fg); color: var(--bg, #0d0a08); border-color: transparent; }
.swl-pages .swl-bk { height: 30px; padding: 0 14px; border-radius: 999px; }
.swl-pages .swl-gap { width: 1px; height: 18px; margin: 0 6px; background: var(--swl-line); }
.swl-sheet { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 3px; padding: 10px; border: 1px solid var(--swl-line); border-radius: 18px; background: var(--swl-surf); }
.swl-sheet.swl-flip { animation: swlFlip .38s var(--swl-ease) both; }
@keyframes swlFlip { from { opacity: 0; transform: translateY(8px); } }
.swl-sheet .swl-c { aspect-ratio: 86 / 120; }
.swl-wall { display: grid; grid-template-columns: repeat(auto-fill, minmax(46px, 1fr)); gap: 3px; padding: 10px; border: 1px solid var(--swl-line); border-radius: 18px; background: var(--swl-surf); }
.swl-wall .swl-c { aspect-ratio: 1; content-visibility: auto; contain-intrinsic-size: 46px; }
.swl-c { position: relative; display: block; width: 100%; padding: 0; border: 0; border-radius: 5px; background: var(--sw); outline-offset: 2px; transition: transform .16s var(--swl-spring), box-shadow .16s; }
.swl-c:hover, .swl-c:focus-visible { transform: scale(1.22); z-index: 3; box-shadow: 0 10px 24px -8px rgba(0, 0, 0, .6), 0 0 0 2px var(--swl-fg); border-radius: 7px; }
.swl-c[aria-pressed="true"] { z-index: 2; box-shadow: 0 0 0 2px var(--bg, #0d0a08), 0 0 0 4px var(--swl-fg); border-radius: 7px; }
.swl-c.swl-pin::after { content: ""; position: absolute; right: 3px; top: 3px; width: 7px; height: 7px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1.5px rgba(0, 0, 0, .45); }
.swl-note { margin: 12px 2px 0; color: var(--swl-mu); font-size: 12.5px; }
.swl-note b { color: var(--swl-fg); font-weight: 600; }
.swl-empty { padding: 48px 12px; text-align: center; color: var(--swl-mu); }
.swl-bench { position: sticky; top: 76px; display: grid; gap: 14px; max-height: calc(100vh - 92px); overflow-y: auto; overscroll-behavior: contain; padding-bottom: 2px; scrollbar-width: thin; }
@media (max-width: 900px) { .swl-bench { position: static; max-height: none; overflow: visible; } }
.swl-card { border: 1px solid var(--swl-line); border-radius: 18px; background: var(--swl-surf); overflow: hidden; }
.swl-big { position: relative; display: flex; flex-direction: column; justify-content: flex-end; min-height: 150px; padding: 16px; background: var(--sw); color: var(--ink); transition: background-color .22s, color .22s; }
.swl-big strong { font-size: 20px; font-weight: 600; letter-spacing: -.01em; }
.swl-big span { font-size: 12.5px; opacity: .8; }
.swl-big em { position: absolute; right: 12px; top: 12px; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 600; line-height: 1.4; font-style: normal; background: color-mix(in srgb, var(--ink) 16%, transparent); }
.swl-vals { display: grid; grid-template-columns: 1fr 1fr; }
.swl-val { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 10px 14px; border: 0; border-top: 1px solid var(--swl-line); background: none; text-align: left; transition: background-color .15s; }
.swl-val:nth-child(odd) { border-right: 1px solid var(--swl-line); }
.swl-val:hover { background: var(--swl-raised); }
.swl-val small { color: var(--swl-mu); font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; }
.swl-val span { font-variant-numeric: tabular-nums; font-size: 13px; font-weight: 600; white-space: nowrap; }
.swl-val.swl-ok small { color: var(--swl-acc); }
.swl-acts { display: flex; gap: 8px; padding: 12px 14px; border-top: 1px solid var(--swl-line); }
.swl-btn { flex: 1; height: 36px; padding: 0 10px; white-space: nowrap; border: 1px solid var(--swl-line); border-radius: 999px; background: none; font-size: 13px; font-weight: 600; transition: background-color .15s, transform .15s var(--swl-spring); }
.swl-btn:hover { background: var(--swl-raised); }
.swl-btn:active { transform: scale(.96); }
.swl-btn.swl-go { background: var(--swl-fg); color: var(--bg, #0d0a08); border-color: transparent; }
.swl-btn.swl-go:hover { opacity: .9; background: var(--swl-fg); }
.swl-btn:disabled { opacity: .4; cursor: not-allowed; }
.swl-sec { padding: 12px 14px 14px; border-top: 1px solid var(--swl-line); }
.swl-sec h4 { display: flex; justify-content: space-between; align-items: baseline; margin: 0 0 9px; font-size: 11px; font-weight: 600; letter-spacing: .09em; text-transform: uppercase; color: var(--swl-mu); }
.swl-sec h4 span { text-transform: none; letter-spacing: 0; font-weight: 500; }
.swl-strip { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px; }
.swl-strip .swl-c { aspect-ratio: 1; border-radius: 9px; }
.swl-strip .swl-c:hover, .swl-strip .swl-c:focus-visible { transform: scale(1.1); }
.swl-lbl { margin-top: 5px; text-align: center; color: var(--swl-mu); font-size: 10.5px; }
.swl-con { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.swl-conc { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 40px; padding: 0 12px; border-radius: 11px; background: var(--sw); color: var(--ink); font-size: 12.5px; font-weight: 600; border: 1px solid var(--swl-line); }
.swl-conc b { font-variant-numeric: tabular-nums; }
.swl-conc i { font-style: normal; font-size: 10.5px; padding: 1px 6px; border-radius: 6px; background: color-mix(in srgb, var(--ink) 14%, transparent); }
.swl-tray { display: grid; grid-template-columns: repeat(auto-fill, minmax(54px, 1fr)); gap: 6px; }
.swl-pinned { position: relative; display: block; width: 100%; aspect-ratio: 1; padding: 0; border: 0; border-radius: 11px; background: var(--sw); box-shadow: 0 0 0 1px color-mix(in srgb, var(--swl-fg) 14%, transparent) inset; transition: transform .16s var(--swl-spring); animation: swlPop .35s var(--swl-spring) both; }
.swl-pinned:hover { transform: scale(1.08); }
.swl-pinned[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--bg, #0d0a08), 0 0 0 4px var(--swl-fg); }
.swl-pinned u { position: absolute; right: 3px; top: 3px; width: 16px; height: 16px; border-radius: 50%; background: rgba(0, 0, 0, .55); color: #fff; font-size: 11px; line-height: 16px; text-align: center; text-decoration: none; opacity: 0; transition: opacity .15s; }
.swl-pinned:hover u, .swl-pinned:focus-visible u { opacity: 1; }
@keyframes swlPop { from { opacity: 0; transform: scale(.7); } }
.swl-slot { aspect-ratio: 1; border-radius: 11px; border: 1px dashed var(--swl-line); }
.swl-try { display: grid; gap: 10px; }
.swl-card2 { display: grid; gap: 10px; padding: 16px; border-radius: 14px; background: var(--b); color: var(--t); transition: background-color .25s, color .25s; }
.swl-card2 h5 { margin: 0; font-size: 18px; font-weight: 600; letter-spacing: -.01em; font-family: var(--serif, inherit); }
.swl-card2 p { margin: 0; font-size: 12.5px; opacity: .85; }
.swl-card2 div { display: flex; gap: 8px; }
.swl-card2 b, .swl-card2 s { display: inline-flex; align-items: center; height: 30px; padding: 0 14px; border-radius: 999px; font-size: 12.5px; font-weight: 600; text-decoration: none; transition: background-color .25s, color .25s; }
.swl-card2 b { background: var(--a); color: var(--ai); }
.swl-card2 s { box-shadow: 0 0 0 1.5px var(--t) inset; opacity: .9; }
.swl-roles { display: grid; gap: 6px; }
.swl-role { display: flex; align-items: center; gap: 8px; }
.swl-role > span { width: 74px; color: var(--swl-mu); font-size: 12px; }
.swl-role div { display: flex; flex-wrap: wrap; gap: 4px; flex: 1; }
.swl-role button { width: 24px; height: 24px; padding: 0; border: 0; border-radius: 7px; background: var(--sw); box-shadow: 0 0 0 1px color-mix(in srgb, var(--swl-fg) 14%, transparent) inset; transition: transform .15s var(--swl-spring); }
.swl-role button:hover { transform: scale(1.15); }
.swl-role button[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--bg, #0d0a08), 0 0 0 3.5px var(--swl-fg); }
.swl-hint { color: var(--swl-mu); font-size: 12.5px; }
.swl-toast { position: fixed; left: 50%; bottom: 28px; z-index: 400; transform: translateX(-50%); padding: 9px 16px; border-radius: 999px; background: #f6ede3; color: #14100e; box-shadow: 0 10px 30px -8px rgba(0, 0, 0, .5); font-family: system-ui, sans-serif; font-size: 13px; font-weight: 600; pointer-events: none; animation: swlToast 1.6s var(--swl-ease) both; }
@keyframes swlToast { 0% { opacity: 0; transform: translate(-50%, 12px); } 12%, 80% { opacity: 1; transform: translate(-50%, 0); } 100% { opacity: 0; transform: translate(-50%, 6px); } }
@media (prefers-reduced-motion: reduce) { .swl *, .swl-toast { animation: none !important; transition: none !important; } }
`;

// ---------- the component ----------
export function mountSwatchLab(host: HTMLElement) {
  if (!document.getElementById("swl-css")) { const st = document.createElement("style"); st.id = "swl-css"; st.textContent = CSS; document.head.appendChild(st); }
  host.classList.add("swl");
  const PIN_KEY = "rediger-swatch-pins";
  let mode: "book" | "wall" = "book", book = 0, page = 0, fam = "All", sort: SortKey = "book", query = "";
  let sel: Chip = CHIPS[0], pins: number[] = [];
  const roles = { bg: -1, text: -1, accent: -1 };
  try { pins = (JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]") as string[]).map((h) => seen.get(h)?.id).filter((v): v is number => v !== undefined); } catch { /* none */ }
  const savePins = () => { try { localStorage.setItem(PIN_KEY, JSON.stringify(pins.map((i) => CHIPS[i].hex))); } catch { /* ignore */ } };
  const E = <K extends keyof HTMLElementTagNameMap>(t: K, cls = "", html = "") => { const e = document.createElement(t); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const toast = (m: string) => { document.querySelectorAll(".swl-toast").forEach((n) => n.remove()); const t = E("div", "swl-toast", m); t.setAttribute("role", "status"); document.body.appendChild(t); setTimeout(() => t.remove(), 1700); };
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); toast(`${what} copied`); } catch { toast("Copy is blocked here"); } };
  const css = (c: Chip) => `#${c.hex.toUpperCase()}`;

  host.innerHTML = "";
  const bar = E("div", "swl-bar"), famRow = E("div", "swl-fams"), main = E("div", "swl-main"), stage = E("div", "swl-stage"), bench = E("div", "swl-bench");
  main.append(stage, bench); host.append(bar, famRow, main);

  // ----- the bar -----
  const seg = E("div", "swl-seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "View");
  const bBook = E("button", "", "Colour book"), bWall = E("button", "", "Wall");
  seg.append(bBook, bWall);
  const find = E("label", "swl-find", `<i></i><input type="text" inputmode="text" spellcheck="false" autocomplete="off" aria-label="Find the closest swatches to a colour" placeholder="Type a hex to find its closest chips"><button type="button">Find</button>`);
  const findIn = find.querySelector("input")!, findDot = find.querySelector("i") as HTMLElement, findBtn = find.querySelector("button")!;
  const sortBox = E("div", "swl-sort", "Sort"); const sortSeg = E("div", "swl-seg"); sortSeg.setAttribute("role", "group"); sortSeg.setAttribute("aria-label", "Sort");
  const SORTS: [SortKey, string][] = [["book", "Book"], ["hue", "Hue"], ["light", "Light"], ["sat", "Vivid"]];
  const sortBtns = SORTS.map(([k, l]) => { const b = E("button", "", l); b.onclick = () => { sort = k; paint(); }; sortSeg.appendChild(b); return [k, b] as const; });
  sortBox.appendChild(sortSeg);
  bar.append(seg, find, sortBox);
  bBook.onclick = () => { mode = "book"; query = ""; findIn.value = ""; paint(true); };
  bWall.onclick = () => { mode = "wall"; paint(true); };

  // Find the closest chips to any colour typed in (hex, or three, or six digits, with or without #).
  const parseHex = (v: string): Rgb | null => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim()); if (!m) return null; let x = m[1]; if (x.length === 3) x = x.split("").map((c) => c + c).join(""); return hexRgb(x.toLowerCase()); };
  const runFind = () => {
    const rgb = parseHex(findIn.value);
    if (!rgb) { query = ""; if (findIn.value.trim()) toast("Type a colour as a hex, like #3a7bd5"); paint(); return; }
    query = rgbHex(...rgb); mode = "wall"; sort = "book"; fam = "All"; sel = closestTo(rgb); paint(true);
  };
  findBtn.onclick = runFind;
  findIn.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); runFind(); } };
  findIn.oninput = () => { const rgb = parseHex(findIn.value); findDot.style.setProperty("--sw", rgb ? `#${rgbHex(...rgb)}` : "transparent"); };

  // ----- the families -----
  const famBtns: [string, HTMLButtonElement][] = [];
  const famList: [string, string, number][] = [["All", "var(--swl-mu)", CHIPS.length], ...FAMILIES.map(([n]) => {
    const group = CHIPS.filter((c) => c.fam === n), avg = group.length ? group[Math.floor(group.length / 2)].hex : "888888";
    return [n, `#${n === "Neutrals" ? "9a9a9a" : avg}`, group.length] as [string, string, number];
  })];
  for (const [n, col, count] of famList) {
    const b = E("button", "swl-fam", `<b style="--sw:${col}"></b>${n}<span>${count}</span>`);
    b.onclick = () => { fam = n; query = ""; findIn.value = ""; if (mode === "book") mode = "wall"; paint(true); };
    famRow.appendChild(b); famBtns.push([n, b]);
  }

  // ----- the stage -----
  function chipBtn(c: Chip) {
    const b = E("button", "swl-c"); b.style.setProperty("--sw", `#${c.hex}`);
    b.dataset.id = String(c.id); b.setAttribute("aria-label", `${c.name} ${css(c)}`); b.setAttribute("aria-pressed", String(c === sel));
    if (pins.includes(c.id)) b.classList.add("swl-pin");
    return b;
  }
  function visible(): Chip[] {
    let list = CHIPS.slice();
    if (query) { const lab = rgbLab(hexRgb(query)); list = list.map((c) => [dE(lab, c.lab), c] as const).sort((a, b) => a[0] - b[0]).slice(0, 60).map((x) => x[1]); return list; }
    if (fam !== "All") list = list.filter((c) => c.fam === fam);
    if (sort === "hue") list.sort((a, b) => (a.s < 0.1 ? 1 : 0) - (b.s < 0.1 ? 1 : 0) || a.h - b.h || b.l - a.l);
    else if (sort === "light") list.sort((a, b) => b.l - a.l);
    else if (sort === "sat") list.sort((a, b) => b.s - a.s || b.l - a.l);
    return list;
  }
  let flip = false;
  function paintStage() {
    stage.innerHTML = "";
    if (mode === "book") {
      const pagesRow = E("div", "swl-pages");
      BOOKS.forEach((b, bi) => {
        const bk = E("button", "swl-bk", b.name); bk.setAttribute("aria-pressed", String(bi === book));
        bk.onclick = () => { book = bi; page = 0; flip = true; paint(); };
        pagesRow.appendChild(bk);
      });
      pagesRow.appendChild(E("span", "swl-gap"));
      BOOKS[book].pages.forEach((_p, pi) => {
        const pb = E("button", "", String(pi + 1)); pb.setAttribute("aria-pressed", String(pi === page)); pb.setAttribute("aria-label", `Page ${pi + 1}`);
        pb.onclick = () => { page = pi; flip = true; paint(); };
        pagesRow.appendChild(pb);
      });
      stage.appendChild(pagesRow);
      const sheet = E("div", "swl-sheet" + (flip ? " swl-flip" : ""));
      sheet.setAttribute("role", "group"); sheet.setAttribute("aria-label", `${BOOKS[book].name}, page ${page + 1}`);
      for (const hex of BOOKS[book].pages[page]) { const c = seen.get(hex); if (c) sheet.appendChild(chipBtn(c)); }
      stage.appendChild(sheet);
      stage.appendChild(E("p", "swl-note", `<b>${BOOKS[book].name}</b>, page ${page + 1} of ${BOOKS[book].pages.length}. Hover a chip to preview it, click to inspect it, press <b>P</b> to pin it.`));
    } else {
      const list = visible();
      const wall = E("div", "swl-wall" + (flip ? " swl-flip" : "")); wall.setAttribute("role", "group"); wall.setAttribute("aria-label", "Swatch wall");
      if (!list.length) stage.appendChild(E("div", "swl-empty", "Nothing here."));
      else { list.forEach((c) => wall.appendChild(chipBtn(c))); stage.appendChild(wall); }
      stage.appendChild(E("p", "swl-note", query ? `The <b>${list.length}</b> chips closest to <b>#${query.toUpperCase()}</b>, nearest first.` : `<b>${list.length}</b> chips${fam !== "All" ? ` in ${fam.toLowerCase()}` : ""}. Click any chip to inspect it; the arrow keys move between chips.`));
    }
    flip = false;
  }
  let hoverRaf = 0;
  stage.addEventListener("pointerover", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLElement>(".swl-c"); if (!c || e.pointerType === "touch") return;
    cancelAnimationFrame(hoverRaf); hoverRaf = requestAnimationFrame(() => previewChip(CHIPS[+c.dataset.id!]));
  });
  stage.addEventListener("pointerleave", () => { cancelAnimationFrame(hoverRaf); previewChip(null); });
  stage.addEventListener("click", (e) => { const c = (e.target as HTMLElement).closest<HTMLElement>(".swl-c"); if (c) select(CHIPS[+c.dataset.id!]); });
  bench.addEventListener("click", (e) => { const c = (e.target as HTMLElement).closest<HTMLElement>(".swl-c"); if (c) select(CHIPS[+c.dataset.id!]); });
  bench.addEventListener("pointerover", (e) => { const c = (e.target as HTMLElement).closest<HTMLElement>(".swl-c"); if (c && e.pointerType !== "touch") previewChip(CHIPS[+c.dataset.id!]); });
  bench.addEventListener("pointerout", (e) => { if ((e.target as HTMLElement).closest(".swl-c")) previewChip(null); });
  stage.addEventListener("keydown", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>(".swl-c"); if (!t) return;
    const chips = [...t.parentElement!.querySelectorAll<HTMLElement>(".swl-c")], i = chips.indexOf(t);
    if (e.key === "p" || e.key === "P") { togglePin(CHIPS[+t.dataset.id!]); return; }
    const cols = mode === "book" ? 10 : Math.max(1, Math.round(t.parentElement!.clientWidth / (t.offsetWidth + 3)));
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowDown" ? i + cols : e.key === "ArrowUp" ? i - cols : -1;
    if (to >= 0 && to < chips.length) { e.preventDefault(); chips[to].focus(); }
  });

  // ----- the bench -----
  const big = E("div", "swl-big"), vals = E("div", "swl-vals"), acts = E("div", "swl-acts"), cardInspect = E("div", "swl-card");
  const secRel = E("div", "swl-sec"), secTone = E("div", "swl-sec"), secCon = E("div", "swl-sec");
  const bPin = E("button", "swl-btn swl-go"), bCopy = E("button", "swl-btn", "Copy hex");
  acts.append(bPin, bCopy);
  cardInspect.append(big, vals, acts, secRel, secTone, secCon);
  const cardPal = E("div", "swl-card"), secTray = E("div", "swl-sec"), secTry = E("div", "swl-sec");
  cardPal.append(secTray, secTry); secTray.style.borderTop = "0";
  bench.append(cardInspect, cardPal);
  let previewing: Chip | null = null;
  const shown = () => previewing ?? sel;
  function previewChip(c: Chip | null) { previewing = c; paintBig(); }
  function paintBig() {
    const c = shown(), i = ink(c.rgb);
    big.style.setProperty("--sw", `#${c.hex}`); big.style.setProperty("--ink", i);
    big.innerHTML = `<em>${previewing ? "Preview" : "Selected"}</em><strong>${c.name}</strong><span>${BOOKS[c.book].name} · page ${c.page + 1} · row ${c.row}, column ${c.col}</span>`;
  }
  function paintBench() {
    paintBig();
    const [h, s, l] = [Math.round(sel.h), Math.round(sel.s * 100), Math.round(sel.l * 100)], k = cmyk(sel.rgb);
    const rows: [string, string][] = [["Hex", css(sel)], ["RGB", sel.rgb.join(", ")], ["HSL", `${h}°, ${s}%, ${l}%`], ["CMYK (approx.)", k.join(", ")]];
    vals.innerHTML = "";
    for (const [l1, v] of rows) { const b = E("button", "swl-val", `<small>${l1}</small><span>${v}</span>`); b.title = "Copy"; b.onclick = () => { copy(v, l1.split(" ")[0]); b.classList.add("swl-ok"); setTimeout(() => b.classList.remove("swl-ok"), 900); }; vals.appendChild(b); }
    const pinned = pins.includes(sel.id);
    bPin.textContent = pinned ? "Unpin" : "Pin to palette"; bPin.onclick = () => togglePin(sel);
    bCopy.onclick = () => copy(css(sel), "Hex");
    // relatives: the library's chips nearest the classic hue relations
    const rel = (deg: number) => closestTo(hslRgb(sel.h + deg, Math.max(sel.s, 0.05), sel.l));
    const rels: [string, Chip][] = sel.s < 0.1 ? [] : [["Complement", rel(180)], ["Analogous −30°", rel(-30)], ["Analogous +30°", rel(30)], ["Triad +120°", rel(120)], ["Triad −120°", rel(-120)]];
    secRel.innerHTML = `<h4>Relatives <span>from the library</span></h4>`;
    if (!rels.length) secRel.appendChild(E("p", "swl-hint", "Neutrals have no hue to relate; see the tones below."));
    else { const strip = E("div", "swl-strip"); rels.forEach(([n, c]) => { const w = E("div"); const b = chipBtn(c); b.title = n; w.append(b, E("div", "swl-lbl", n.split(" ")[0])); strip.appendChild(w); }); secRel.appendChild(strip); }
    // tones: chips of the same hue family, lightest to darkest around the selection
    const near = CHIPS.filter((c) => c !== sel && Math.abs(((c.h - sel.h + 540) % 360) - 180) < (sel.s < 0.1 ? 360 : 18) && Math.abs(c.s - sel.s) < 0.28).sort((a, b) => b.l - a.l);
    const pick = near.length <= 6 ? near : Array.from({ length: 6 }, (_v, i) => near[Math.round((i * (near.length - 1)) / 5)]);
    secTone.innerHTML = `<h4>Lighter to darker <span>same hue</span></h4>`;
    if (!pick.length) secTone.appendChild(E("p", "swl-hint", "No close tones in the library."));
    else { const strip = E("div", "swl-strip"); pick.forEach((c) => strip.appendChild(chipBtn(c))); secTone.appendChild(strip); }
    // contrast
    const cw = ratio(sel.rgb, [255, 255, 255]), cb = ratio(sel.rgb, [20, 16, 14]);
    const grade = (r: number) => (r >= 7 ? "AAA" : r >= 4.5 ? "AA" : r >= 3 ? "Large" : "Fail");
    secCon.innerHTML = `<h4>Contrast <span>as a background</span></h4><div class="swl-con"><div class="swl-conc" style="--sw:#${sel.hex};--ink:#fff"><span>White text</span><b>${cw.toFixed(1)}</b><i>${grade(cw)}</i></div><div class="swl-conc" style="--sw:#${sel.hex};--ink:#14100e"><span>Ink text</span><b>${cb.toFixed(1)}</b><i>${grade(cb)}</i></div></div>`;
  }
  function paintPalette() {
    secTray.innerHTML = `<h4>Your palette <span>${pins.length} of 8</span></h4>`;
    const tray = E("div", "swl-tray");
    pins.forEach((id) => { const c = CHIPS[id], b = E("button", "swl-pinned", "<u>×</u>"); b.style.setProperty("--sw", `#${c.hex}`); b.setAttribute("aria-label", `${c.name} ${css(c)}. Click to inspect`); b.setAttribute("aria-pressed", String(c === sel)); b.title = `${c.name} ${css(c)}`;
      b.onclick = (e) => { if ((e.target as HTMLElement).tagName === "U") togglePin(c); else select(c); }; tray.appendChild(b); });
    for (let i = pins.length; i < Math.min(8, Math.max(pins.length + 1, 4)); i++) tray.appendChild(E("div", "swl-slot"));
    secTray.appendChild(tray);
    const row = E("div", "swl-acts"); row.style.cssText = "padding:12px 0 0;border:0";
    const bHex = E("button", "swl-btn", "Copy hex list"), bVars = E("button", "swl-btn", "Copy CSS"), bClr = E("button", "swl-btn", "Clear");
    bHex.onclick = () => copy(pins.map((i) => css(CHIPS[i])).join("\n"), "Palette"); bVars.onclick = () => copy(`:root {\n${pins.map((i, n) => `  --swatch-${n + 1}: ${css(CHIPS[i])};`).join("\n")}\n}`, "CSS");
    bClr.onclick = () => { pins = []; roles.bg = roles.text = roles.accent = -1; savePins(); paintPalette(); paintStage(); };
    [bHex, bVars, bClr].forEach((b) => { b.disabled = !pins.length; row.appendChild(b); }); secTray.appendChild(row);
    // try it: the palette on a live card, with a colour chosen for each role
    secTry.innerHTML = `<h4>Try it <span>live card</span></h4>`;
    if (pins.length < 2) { secTry.appendChild(E("p", "swl-hint", "Pin two or more chips and they appear on a live card, where you choose which colour plays each part.")); return; }
    const byLight = pins.slice().sort((a, b) => CHIPS[a].l - CHIPS[b].l);
    if (!pins.includes(roles.bg)) roles.bg = byLight[0];
    if (!pins.includes(roles.text)) roles.text = pins.slice().sort((a, b) => ratio(CHIPS[b].rgb, CHIPS[roles.bg].rgb) - ratio(CHIPS[a].rgb, CHIPS[roles.bg].rgb))[0];
    if (!pins.includes(roles.accent)) roles.accent = pins.find((i) => i !== roles.bg && i !== roles.text) ?? roles.text;
    const B = CHIPS[roles.bg], T = CHIPS[roles.text], A = CHIPS[roles.accent];
    const demo = E("div", "swl-card2", `<h5>Open studio night</h5><p>Doors at seven. Bring a friend and a favourite colour.</p><div><b>Reserve a seat</b><s>Details</s></div>`);
    demo.style.cssText = `--b:#${B.hex};--t:#${T.hex};--a:#${A.hex};--ai:${ink(A.rgb)}`;
    const tx = ratio(T.rgb, B.rgb), ax = ratio(A.rgb, B.rgb);
    const ro = E("div", "swl-roles");
    (["bg", "text", "accent"] as const).forEach((k) => {
      const r = E("div", "swl-role", `<span>${k === "bg" ? "Background" : k === "text" ? "Text" : "Button"}</span>`), box = E("div");
      pins.forEach((id) => { const b = E("button"); b.style.setProperty("--sw", `#${CHIPS[id].hex}`); b.setAttribute("aria-label", `${CHIPS[id].name} as ${k}`); b.setAttribute("aria-pressed", String(roles[k] === id)); b.onclick = () => { roles[k] = id; paintPalette(); }; box.appendChild(b); });
      r.appendChild(box); ro.appendChild(r);
    });
    const verdict = E("p", "swl-hint", `Text on background <b>${tx.toFixed(1)}:1</b> ${tx >= 4.5 ? "(readable)" : tx >= 3 ? "(large text only)" : "(too low)"}. Button on background <b>${ax.toFixed(1)}:1</b>.`);
    secTry.append(demo, ro, verdict);
  }

  // ----- state changes -----
  function select(c: Chip) { sel = c; previewing = null; paintBench(); paintPalette(); stage.querySelectorAll<HTMLElement>(".swl-c").forEach((n) => n.setAttribute("aria-pressed", String(+n.dataset.id! === c.id))); }
  function togglePin(c: Chip) {
    if (pins.includes(c.id)) pins = pins.filter((i) => i !== c.id);
    else if (pins.length >= 8) { toast("A palette holds eight chips"); return; } else { pins.push(c.id); toast(`${c.name} pinned`); }
    savePins(); paintPalette(); paintBench();
    stage.querySelectorAll<HTMLElement>(".swl-c").forEach((n) => n.classList.toggle("swl-pin", pins.includes(+n.dataset.id!)));
  }
  function paint(animate = false) {
    flip = animate;
    bBook.setAttribute("aria-pressed", String(mode === "book")); bWall.setAttribute("aria-pressed", String(mode === "wall"));
    sortBox.style.display = mode === "wall" && !query ? "" : "none"; famRow.style.display = mode === "wall" ? "" : "none";
    sortBtns.forEach(([k, b]) => b.setAttribute("aria-pressed", String(k === sort)));
    famBtns.forEach(([n, b]) => b.setAttribute("aria-pressed", String(n === fam && !query)));
    paintStage(); paintBench(); paintPalette();
  }
  paint();
}
