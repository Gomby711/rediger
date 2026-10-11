// Usage: node scripts/logo-options.mjs <out-dir>
// Renders candidate Rediger marks (SVG + PNG) and a contact sheet at favicon sizes on dark and light backgrounds.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const out = process.argv[2];
mkdirSync(out, { recursive: true });

// A heavy geometric R drawn as one filled shape with a counter (even-odd), so it holds up at 16px.
const R = "M19 13 H35 C43.3 13 49 18.4 49 25.5 C49 31 45.6 35.2 40.6 36.9 L50.5 51 H40.4 L31.8 38.2 H28.5 V51 H19 Z M28.5 21 V30.6 H34.6 C37.8 30.6 39.6 28.8 39.6 25.8 C39.6 22.8 37.8 21 34.6 21 Z";
const INK = "#111214", PAPER = "#f2f2f3", ACCENT = "#8aa0ff";

const grid = [
  "XXXX.",
  "X...X",
  "X...X",
  "XXXX.",
  "X.X..",
  "X..X.",
  "X...X",
];
const dots = grid.flatMap((row, r) => [...row].map((c, i) => {
  const cx = 13 + i * 9.5, cy = 10.5 + r * 7.2;
  return c === "X" ? `<circle cx="${cx}" cy="${cy}" r="3.3" fill="${PAPER}"/>` : `<circle cx="${cx}" cy="${cy}" r="1.1" fill="${PAPER}" opacity=".28"/>`;
})).join("");

const OPTIONS = {
  // A: bold R with a text cursor beside it: writing and editing in one mark.
  "a-caret": `<rect width="64" height="64" rx="15" fill="${INK}"/><path d="${R}" transform="translate(-5 0)" fill="${PAPER}" fill-rule="evenodd"/><rect x="51.5" y="17" width="4" height="30" rx="2" fill="${ACCENT}"/>`,
  // B: the R drawn in a grid of dots, one dot per app: a hub of tools.
  "b-grid": `<rect width="64" height="64" rx="15" fill="${INK}"/>${dots}`,
  // C: light tile, dark R: reads clearly on any browser tab colour.
  "c-light": `<rect width="64" height="64" rx="15" fill="${PAPER}"/><rect x=".75" y=".75" width="62.5" height="62.5" rx="14.25" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="1.5"/><path d="${R}" fill="${INK}" fill-rule="evenodd"/>`,
  // D: bold R over a proofreader's insertion mark: the mark of editing.
  "d-proof": `<rect width="64" height="64" rx="15" fill="${INK}"/><path d="${R}" transform="translate(0 -3)" fill="${PAPER}" fill-rule="evenodd"/><path d="M24.5 55.5 L32 49.5 L39.5 55.5" fill="none" stroke="${ACCENT}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`,
};

const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${inner}</svg>`;
const png = (inner, size) => sharp(Buffer.from(svg(inner)), { density: Math.max(72, size * 3) }).resize(size, size).png().toBuffer();

const tiles = [];
const W = 1280, H = 640, colW = W / 4;
let x = 0;
for (const [name, inner] of Object.entries(OPTIONS)) {
  writeFileSync(join(out, `${name}.svg`), svg(inner));
  const big = await png(inner, 200);
  tiles.push({ input: big, left: Math.round(x + (colW - 200) / 2), top: 40 });
  // favicon sizes on a dark and a light strip
  let sx = x + 40;
  for (const s of [16, 32, 64]) { tiles.push({ input: await png(inner, s), left: Math.round(sx), top: 300 }); sx += s + 28; }
  sx = x + 40;
  for (const s of [16, 32, 64]) { tiles.push({ input: await png(inner, s), left: Math.round(sx), top: 440 }); sx += s + 28; }
  x += colW;
}
const bg = await sharp({ create: { width: W, height: H, channels: 3, background: "#17181c" } })
  .composite([{ input: { create: { width: W, height: 150, channels: 3, background: "#f1f1f3" } }, left: 0, top: 410 }, ...tiles]).png().toFile(join(out, "sheet.png"));
console.log("wrote", join(out, "sheet.png"), "and", Object.keys(OPTIONS).length, "svgs");
