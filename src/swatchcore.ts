// Shared colour library for the swatch lab (the Library tab in Colour Studio) and the swatch tool (the side panel in every window):
// the swatch data, colour maths, names and families.
import DATA from "./swatches.json";

export type Rgb = [number, number, number];
export type SortKey = "book" | "hue" | "light" | "sat";
export interface Chip { id: number; hex: string; rgb: Rgb; h: number; s: number; l: number; lab: Rgb; book: number; page: number; row: number; col: number; name: string; fam: string }

// ---------- colour maths ----------
export const hexRgb = (h: string): Rgb => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
export const rgbHex = (r: number, g: number, b: number) => [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
export function rgbHsl([r, g, b]: Rgb): [number, number, number] {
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
export function hslRgb(h: number, s: number, l: number): Rgb {
  h = ((h % 360) + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)); };
  return [f(0), f(8), f(4)];
}
export const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
export const lum = ([r, g, b]: Rgb) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const ratio = (a: Rgb, b: Rgb) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export function rgbLab(c: Rgb): Rgb {
  const [r, g, b] = c.map(lin);
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
export const dE = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const ink = (c: Rgb) => (ratio(c, [255, 255, 255]) >= ratio(c, [20, 16, 14]) ? "#ffffff" : "#14100e");
export function cmyk([r, g, b]: Rgb): [number, number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const k = 1 - Math.max(r, g, b);
  return k >= 1 ? [0, 0, 0, 100] : [(1 - r - k) / (1 - k) * 100, (1 - g - k) / (1 - k) * 100, (1 - b - k) / (1 - k) * 100, k * 100].map(Math.round) as [number, number, number, number];
}

// ---------- names and families ----------
export const HUES: [number, string][] = [[0, "red"], [14, "vermilion"], [30, "orange"], [43, "amber"], [55, "yellow"], [74, "chartreuse"], [92, "lime"], [125, "green"], [152, "emerald"], [172, "teal"], [188, "cyan"], [206, "azure"], [222, "blue"], [246, "indigo"], [268, "violet"], [288, "purple"], [312, "magenta"], [332, "pink"], [346, "rose"], [360, "red"]];
export function colourName(h: number, s: number, l: number): string {
  if (s < 0.09) return l < 0.1 ? "Near black" : l < 0.25 ? "Charcoal" : l < 0.42 ? "Graphite" : l < 0.6 ? "Slate grey" : l < 0.78 ? "Silver" : l < 0.92 ? "Pale grey" : "Near white";
  let base = "red", best = 999;
  for (const [deg, n] of HUES) { const d = Math.abs(h - deg); if (d < best) { best = d; base = n; } }
  const mod = l < 0.2 ? "Deep" : l < 0.34 ? "Dark" : l > 0.86 ? "Pale" : l > 0.72 ? "Light" : s < 0.28 ? "Dusty" : s < 0.5 ? "Muted" : s > 0.85 && l > 0.38 && l < 0.62 ? "Vivid" : "";
  return mod ? `${mod} ${base}` : base[0].toUpperCase() + base.slice(1);
}
export const FAMILIES: [string, (h: number, s: number) => boolean][] = [
  ["Reds", (h, s) => s >= 0.1 && (h >= 345 || h < 15)], ["Oranges", (h, s) => s >= 0.1 && h >= 15 && h < 45], ["Yellows", (h, s) => s >= 0.1 && h >= 45 && h < 70],
  ["Greens", (h, s) => s >= 0.1 && h >= 70 && h < 165], ["Teals", (h, s) => s >= 0.1 && h >= 165 && h < 200], ["Blues", (h, s) => s >= 0.1 && h >= 200 && h < 255],
  ["Purples", (h, s) => s >= 0.1 && h >= 255 && h < 310], ["Pinks", (h, s) => s >= 0.1 && h >= 310 && h < 345], ["Neutrals", (_h, s) => s < 0.1],
];
export const famOf = (h: number, s: number) => FAMILIES.find(([, t]) => t(h, s))?.[0] ?? "Neutrals";

// ---------- the library ----------
export const BOOKS = DATA.books as { id: string; name: string; pages: string[][] }[];
export const CHIPS: Chip[] = [];
export const seen = new Map<string, Chip>();
BOOKS.forEach((b, bi) => b.pages.forEach((pg, pi) => pg.forEach((hex, i) => {
  if (seen.has(hex)) return;
  const rgb = hexRgb(hex), [h, s, l] = rgbHsl(rgb);
  const c: Chip = { id: CHIPS.length, hex, rgb, h, s, l, lab: rgbLab(rgb), book: bi, page: pi, row: Math.floor(i / 10) + 1, col: (i % 10) + 1, name: colourName(h, s, l), fam: famOf(h, s) };
  seen.set(hex, c); CHIPS.push(c);
})));
export const nearest = (lab: Rgb, n: number, skip?: Chip) => CHIPS.filter((c) => c !== skip).map((c) => [dE(lab, c.lab), c] as const).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
export const closestTo = (rgb: Rgb) => nearest(rgbLab(rgb), 1)[0];

