// Generates public/icons/<slug>.svg and .png (512px) plus <slug>-180.png for apple-touch-icon.
import { mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import sharp from "sharp";

const OUT = "public/icons";
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (/^(?!favicon)/.test(f)) rmSync(`${OUT}/${f}`);

const W = "#fff";
const S = (w = 26) => `stroke="${W}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
const SOFT = "rgba(255,255,255,.16)";

const rays = (cx, cy, r1, r2, n) => Array.from({ length: n }, (_, k) => {
  const a = (k / n) * Math.PI * 2 - Math.PI / 2;
  const p = (r) => `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
  return `M${p(r1)} L${p(r2)}`;
}).join(" ");

const ICONS = {
  photocraft: { c: ["#3aa0ff", "#1565d8"], g: `
    <rect x="176" y="112" width="208" height="160" rx="26" fill="none" ${S(18)} opacity=".5"/>
    <rect x="128" y="172" width="256" height="200" rx="30" fill="${SOFT}" ${S()}/>
    <circle cx="196" cy="236" r="20" fill="${W}"/>
    <path d="M144 350 L214 282 L268 330 L312 294 L370 350" fill="none" ${S()}/>` },
  lightcraft: { c: ["#ffc93c", "#e8960b"], g: `
    <circle cx="256" cy="256" r="86" fill="none" ${S()}/>
    <path d="M256 170 A86 86 0 0 0 256 342 Z" fill="${W}"/>
    <path d="${rays(256, 256, 128, 160, 8)}" fill="none" ${S(22)}/>` },
  designcraft: { c: ["#e8489e", "#a01d73"], g: `
    <rect x="140" y="112" width="232" height="288" rx="28" fill="${SOFT}" ${S()}/>
    <rect x="176" y="150" width="124" height="24" rx="12" fill="${W}"/>
    <rect x="176" y="198" width="160" height="82" rx="14" fill="rgba(255,255,255,.42)"/>
    <path d="M176 314 H246 M176 346 H246 M176 378 H226 M274 314 H336 M274 346 H336 M274 378 H316" fill="none" ${S(14)}/>` },
  cadcraft: { c: ["#14b8c4", "#0a7384"], g: `
    <path d="M148 376 V144 L376 376 Z" fill="${SOFT}" ${S()}/>
    <path d="M148 322 H202 V376" fill="none" ${S(16)}/>
    <path d="M304 376 A72 72 0 0 1 324 326" fill="none" ${S(16)}/>
    <path d="M104 156 V364 M88 156 H120 M88 364 H120" fill="none" ${S(14)} opacity=".8"/>` },
  filmcraft: { c: ["#8b5cf6", "#5b2fd0"], g: `
    <rect x="104" y="124" width="304" height="204" rx="32" fill="${SOFT}" ${S()}/>
    <path d="M226 188 V264 L294 226 Z" fill="${W}" ${S(14)}/>
    <path d="M104 394 H408" fill="none" ${S(16)} opacity=".4"/>
    <path d="M104 394 H238" fill="none" ${S(16)}/>
    <circle cx="238" cy="394" r="20" fill="${W}"/>` },
  soundcraft: { c: ["#ff8a3d", "#d4551a"], g: `
    <path d="M112 226 V286 M170 186 V326 M228 138 V374 M286 176 V336 M344 206 V306 M402 238 V274" fill="none" ${S(30)}/>` },
  wordcraft: { c: ["#3d6bff", "#1d3fb5"], g: `
    <path d="M110 160 L184 364 L256 214 L328 364 L402 160" fill="none" ${S(38)}/>` },
  gridcraft: { c: ["#34c77b", "#13874a"], g: `
    <rect x="112" y="128" width="288" height="256" rx="30" fill="${SOFT}" ${S()}/>
    <path d="M112 190 V158 a30 30 0 0 1 30-30 H370 a30 30 0 0 1 30 30 V190 Z" fill="${W}"/>
    <path d="M208 190 V384 M304 190 V384 M112 256 H400 M112 320 H400" fill="none" ${S(14)} opacity=".85"/>` },
  deckcraft: { c: ["#ff5f6d", "#d02f4a"], g: `
    <rect x="104" y="116" width="304" height="208" rx="28" fill="${SOFT}" ${S()}/>
    <rect x="160" y="246" width="38" height="46" rx="8" fill="${W}"/>
    <rect x="237" y="206" width="38" height="86" rx="8" fill="${W}"/>
    <rect x="314" y="164" width="38" height="128" rx="8" fill="${W}"/>
    <path d="M256 324 V376 M256 376 L206 414 M256 376 L306 414" fill="none" ${S(22)}/>` },
  pdfcraft: { c: ["#e5383b", "#9e1620"], g: `
    <path d="M176 108 H300 L376 184 V380 a28 28 0 0 1 -28 28 H176 a28 28 0 0 1 -28 -28 V136 a28 28 0 0 1 28 -28 Z" fill="${SOFT}" ${S()}/>
    <path d="M300 108 V184 H376" fill="rgba(255,255,255,.4)" ${S(20)}/>
    <rect x="176" y="296" width="160" height="72" rx="16" fill="${W}"/>
    <text x="256" y="348" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="46" fill="#9e1620">PDF</text>` },
};

const svg = (id, { c, g }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient>
    <linearGradient id="gl-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <filter id="sh-${id}" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="8" stdDeviation="9" flood-color="#000" flood-opacity=".28"/></filter>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#bg-${id})"/>
  <rect width="512" height="512" rx="116" fill="url(#gl-${id})"/>
  <rect x="1.5" y="1.5" width="509" height="509" rx="114.5" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="3"/>
  <g filter="url(#sh-${id})">${g}</g>
</svg>`;

for (const [slug, def] of Object.entries(ICONS)) {
  const s = svg(slug, def);
  writeFileSync(`${OUT}/${slug}.svg`, s);
  await sharp(Buffer.from(s)).resize(512, 512).png().toFile(`${OUT}/${slug}.png`);
  await sharp(Buffer.from(s)).resize(180, 180).png().toFile(`${OUT}/${slug}-180.png`);
}
console.log("icons:", Object.keys(ICONS).join(", "));
