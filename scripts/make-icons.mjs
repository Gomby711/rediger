// Generates public/icons/<route>.svg and .png (512px) plus <route>-180.png for apple-touch-icon (named by the app's
// address, from src/brand.json).
import { readFileSync, mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import sharp from "sharp";

const OUT = "public/icons";
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (/^(?!favicon)/.test(f)) rmSync(`${OUT}/${f}`);

const W = "#fff";
// One stroke system for every icon: 30 for glyph-only marks, 26 for outlines, 14 for fine detail.
const S = (w = 26) => `stroke="${W}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
const SOFT = "rgba(255,255,255,.16)";
const INK = "#1a1712"; // glyphs on the light tiles (Font Finder, File Converter)

const rays = (cx, cy, r1, r2, n) => Array.from({ length: n }, (_, k) => {
  const a = (k / n) * Math.PI * 2 - Math.PI / 2;
  const p = (r) => `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
  return `M${p(r1)} L${p(r2)}`;
}).join(" ");

// Six segments of a colour wheel (Colour Studio's mark), as donut slices with a small gap between them.
const WHEEL = ["#f04c4c", "#f59b1f", "#f2d024", "#2fbf71", "#3b82f6", "#a35cf0"];
const segment = (i, n = 6, r1 = 74, r2 = 156, gap = 5) => {
  const a0 = ((i / n) * 360 - 90 + gap / 2) * Math.PI / 180, a1 = (((i + 1) / n) * 360 - 90 - gap / 2) * Math.PI / 180;
  const p = (r, a) => `${(256 + Math.cos(a) * r).toFixed(1)} ${(256 + Math.sin(a) * r).toFixed(1)}`;
  return `M${p(r2, a0)} A${r2} ${r2} 0 0 1 ${p(r2, a1)} L${p(r1, a1)} A${r1} ${r1} 0 0 0 ${p(r1, a0)} Z`;
};

const ICONS = {
  photocraft: { c: ["#2f6fb5", "#2f6fb5"], g: `
    <rect x="176" y="112" width="208" height="160" rx="26" fill="none" ${S(14)} opacity=".5"/>
    <rect x="128" y="172" width="256" height="200" rx="30" fill="${SOFT}" ${S()}/>
    <circle cx="196" cy="236" r="20" fill="${W}"/>
    <path d="M144 350 L214 282 L268 330 L312 294 L370 350" fill="none" ${S()}/>` },
  lightcraft: { c: ["#cf9a2e", "#cf9a2e"], g: `
    <circle cx="256" cy="256" r="86" fill="none" ${S()}/>
    <path d="M256 170 A86 86 0 0 0 256 342 Z" fill="${W}"/>
    <path d="${rays(256, 256, 128, 160, 8)}" fill="none" ${S(26)}/>` },
  designcraft: { c: ["#b5457f", "#b5457f"], g: `
    <rect x="140" y="112" width="232" height="288" rx="28" fill="${SOFT}" ${S()}/>
    <rect x="176" y="150" width="124" height="24" rx="12" fill="${W}"/>
    <rect x="176" y="198" width="160" height="82" rx="14" fill="rgba(255,255,255,.42)"/>
    <path d="M176 314 H246 M176 346 H246 M176 378 H226 M274 314 H336 M274 346 H336 M274 378 H316" fill="none" ${S(14)}/>` },
  imagetopdf: { c: ["#1c8a68", "#1c8a68"], g: `
    <path d="M176 108 H300 L376 184 V380 a28 28 0 0 1 -28 28 H176 a28 28 0 0 1 -28 -28 V136 a28 28 0 0 1 28 -28 Z" fill="${SOFT}" ${S()}/>
    <path d="M300 108 V184 H376" fill="rgba(255,255,255,.4)" ${S(26)}/>
    <rect x="176" y="200" width="160" height="52" rx="12" fill="${W}"/>
    <rect x="176" y="264" width="160" height="52" rx="12" fill="${W}"/>
    <rect x="176" y="328" width="160" height="52" rx="12" fill="${W}"/>` },
  filmcraft: { c: ["#6e57c2", "#6e57c2"], g: `
    <rect x="104" y="124" width="304" height="204" rx="32" fill="${SOFT}" ${S()}/>
    <path d="M226 188 V264 L294 226 Z" fill="${W}" ${S(14)}/>
    <path d="M104 394 H408" fill="none" ${S(14)} opacity=".4"/>
    <path d="M104 394 H238" fill="none" ${S(14)}/>
    <circle cx="238" cy="394" r="20" fill="${W}"/>` },
  soundcraft: { c: ["#c9713a", "#c9713a"], g: `
    <path d="M112 226 V286 M170 186 V326 M228 138 V374 M286 176 V336 M344 206 V306 M402 238 V274" fill="none" ${S(30)}/>` },
  wordcraft: { c: ["#3558b8", "#3558b8"], g: `
    <path d="M110 160 L184 364 L256 214 L328 364 L402 160" fill="none" ${S(30)}/>` },
  gridcraft: { c: ["#2f8f5b", "#2f8f5b"], g: `
    <rect x="112" y="128" width="288" height="256" rx="30" fill="${SOFT}" ${S()}/>
    <path d="M112 190 V158 a30 30 0 0 1 30-30 H370 a30 30 0 0 1 30 30 V190 Z" fill="${W}"/>
    <path d="M208 190 V384 M304 190 V384 M112 256 H400 M112 320 H400" fill="none" ${S(14)} opacity=".85"/>` },
  deckcraft: { c: ["#c8553d", "#c8553d"], g: `
    <rect x="104" y="116" width="304" height="208" rx="28" fill="${SOFT}" ${S()}/>
    <rect x="160" y="246" width="38" height="46" rx="8" fill="${W}"/>
    <rect x="237" y="206" width="38" height="86" rx="8" fill="${W}"/>
    <rect x="314" y="164" width="38" height="128" rx="8" fill="${W}"/>
    <path d="M256 324 V376 M256 376 L206 414 M256 376 L306 414" fill="none" ${S(26)}/>` },
  compressor: { c: ["#1f8fa6", "#1f8fa6"], g: `
    <rect x="136" y="200" width="240" height="112" rx="24" fill="${SOFT}" ${S()}/>
    <path d="M256 84 V160 M214 120 L256 162 L298 120" fill="none" ${S()}/>
    <path d="M256 428 V352 M214 392 L256 350 L298 392" fill="none" ${S()}/>` },
  colourstudio: { c: ["#2b2e3c", "#2b2e3c"], g: `
    ${WHEEL.map((c, i) => `<path d="${segment(i)}" fill="${c}"/>`).join("")}
    <circle cx="256" cy="256" r="40" fill="${W}"/>` },
  moodboard: { c: ["#5f8f2f", "#5f8f2f"], g: `
    <rect x="120" y="120" width="128" height="272" rx="26" fill="${SOFT}" ${S(26)}/>
    <circle cx="184" cy="200" r="18" fill="${W}"/>
    <path d="M146 352 L180 300 L204 328 L222 308" fill="none" ${S(26)}/>
    <rect x="276" y="120" width="116" height="116" rx="26" fill="${W}"/>
    <rect x="276" y="264" width="116" height="128" rx="26" fill="${SOFT}" ${S(26)}/>` },
  framegrabber: { c: ["#d1365a", "#d1365a"], g: `
    <rect x="96" y="150" width="320" height="212" rx="28" fill="${SOFT}" ${S(26)}/>
    ${[136, 196, 256, 316, 376].map((x) => `<rect x="${x - 13}" y="170" width="26" height="18" rx="5" fill="${W}" opacity=".85"/><rect x="${x - 13}" y="324" width="26" height="18" rx="5" fill="${W}" opacity=".85"/>`).join("")}
    <rect x="118" y="206" width="52" height="100" rx="10" fill="rgba(255,255,255,.35)"/>
    <rect x="342" y="206" width="52" height="100" rx="10" fill="rgba(255,255,255,.35)"/>
    <rect x="190" y="200" width="132" height="112" rx="14" fill="${W}"/>` },
  fontfinder: { c: ["#efe6d3", "#efe6d3"], g: `
    <path d="M128 378 L214 136 H246 L332 378 M164 292 H296" fill="none" stroke="${INK}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="334" cy="318" r="64" fill="#efe6d3" stroke="${INK}" stroke-width="26"/>
    <path d="M380 364 L414 398" stroke="${INK}" stroke-width="30" stroke-linecap="round"/>` },
  videolinks: { c: ["#24262f", "#24262f"], g: `
    <rect x="104" y="146" width="280" height="200" rx="52" fill="#ff4b3e"/>
    <path d="M222 204 L296 246 L222 288 Z" fill="${W}"/>
    <circle cx="364" cy="352" r="66" fill="#24262f" stroke="${W}" stroke-width="14"/>
    <path d="M344.2 371.8 L359.8 356.2 M368.2 347.8 L383.8 332.2" stroke="${W}" stroke-width="30" stroke-linecap="round" fill="none"/><path d="M344.2 371.8 L359.8 356.2 M368.2 347.8 L383.8 332.2" stroke="#24262f" stroke-width="7" stroke-linecap="round" fill="none"/>` },
  fileconverter: { c: ["#f2b705", "#f2b705"], g: `
    <path d="M140 204 H352 M306 158 L352 204 L306 250" fill="none" stroke="${INK}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M372 308 H160 M206 262 L160 308 L206 354" fill="none" stroke="${INK}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/>
    <circle cx="256" cy="256" r="16" fill="${INK}"/>` },
  upscaler: { c: ["#6a4cf0", "#6a4cf0"], g: `
    <rect x="112" y="112" width="288" height="288" rx="36" fill="${SOFT}" ${S(26)}/>
    <rect x="112" y="272" width="128" height="128" rx="24" fill="${W}"/>
    <path d="M210 302 L344 168 M272 168 H344 V240" fill="none" ${S(30)}/>
    <path d="M176 136 C181 166 186 171 216 176 C186 181 181 186 176 216 C171 186 166 181 136 176 C166 171 171 166 176 136 Z" fill="${W}"/>` },
  designguide: { c: ["#7a3e65", "#7a3e65"], g: `
    <path d="M256 176 C214 146 158 140 108 152 V362 C158 350 214 356 256 386 Z" fill="${SOFT}" ${S(26)}/>
    <path d="M256 176 C298 146 354 140 404 152 V362 C354 350 298 356 256 386 Z" fill="${W}" ${S(26)}/>
    <path d="M150 214 C180 208 206 210 226 218 M150 262 C180 256 206 258 226 266 M150 310 C180 304 206 306 226 314" fill="none" stroke="${W}" stroke-width="14" stroke-linecap="round" opacity=".8"/>
    <path d="M330 146 V214 L350 198 L370 214 V146" fill="#e8a3cc"/>` },
  effectcraft: { c: ["#7b2fd1", "#7b2fd1"], g: `
    <path d="M136 372 C196 372 214 236 274 214 C328 194 348 170 372 140" fill="none" ${S(14)} stroke-dasharray="2 34" opacity=".75"/>
    <rect x="112" y="348" width="48" height="48" rx="8" transform="rotate(45 136 372)" fill="${W}"/>
    <rect x="250" y="190" width="48" height="48" rx="8" transform="rotate(45 274 214)" fill="${SOFT}" ${S(14)}/>
    <circle cx="372" cy="140" r="38" fill="${W}"/>` },
  vectorcraft: { c: ["#e8590c", "#e8590c"], g: `
    <path d="M136 368 C176 176 336 176 376 368" fill="none" ${S()}/>
    <path d="M136 368 L196 176 M376 368 L316 176" fill="none" ${S(14)} opacity=".6"/>
    <circle cx="196" cy="176" r="22" fill="${W}"/>
    <circle cx="316" cy="176" r="22" fill="${W}"/>
    <rect x="108" y="340" width="56" height="56" rx="10" fill="${W}"/>
    <rect x="348" y="340" width="56" height="56" rx="10" fill="${W}"/>` },
  figcraft: { c: ["#0d7fe0", "#0d7fe0"], g: `
    <rect x="104" y="120" width="304" height="248" rx="30" fill="${SOFT}" ${S(26)}/>
    <path d="M104 178 H408" fill="none" ${S(14)} opacity=".6"/>
    <rect x="140" y="214" width="62" height="118" rx="12" fill="${W}" opacity=".55"/>
    <rect x="232" y="214" width="140" height="80" rx="12" fill="none" ${S(14)}/>
    <rect x="220" y="202" width="24" height="24" rx="5" fill="${W}"/>
    <rect x="360" y="282" width="24" height="24" rx="5" fill="${W}"/>
    <path d="M314 290 L314 412 L346 380 L372 432 L394 422 L368 370 L412 370 Z" fill="${W}" stroke="#0d7fe0" stroke-width="10" stroke-linejoin="round"/>` },
  pdfcraft: { c: ["#a8323a", "#a8323a"], g: `
    <path d="M176 108 H300 L376 184 V380 a28 28 0 0 1 -28 28 H176 a28 28 0 0 1 -28 -28 V136 a28 28 0 0 1 28 -28 Z" fill="${SOFT}" ${S()}/>
    <path d="M300 108 V184 H376" fill="rgba(255,255,255,.4)" ${S(26)}/>
    <rect x="176" y="296" width="160" height="72" rx="16" fill="${W}"/>
    <text x="256" y="348" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="46" fill="#9e1620">PDF</text>` },
};

const svg = (id, { c, g }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" rx="116" fill="${c[0]}"/>
  <g>${g}</g>
</svg>`;
const BRAND = JSON.parse(readFileSync("src/brand.json", "utf8"));
for (const [slug, def] of Object.entries(ICONS)) {
  const s = svg(slug, def), file = (BRAND[slug] ?? { effectcraft: { route: "motion-graphics" }, vectorcraft: { route: "vector-studio" }, figcraft: { route: "interface-studio" } }[slug]).route;
  writeFileSync(`${OUT}/${file}.svg`, s);
  await sharp(Buffer.from(s)).resize(512, 512).png().toFile(`${OUT}/${file}.png`);
  await sharp(Buffer.from(s)).resize(180, 180).png().toFile(`${OUT}/${file}-180.png`);
}
console.log("icons:", Object.keys(ICONS).join(", "));
