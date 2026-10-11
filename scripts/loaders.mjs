// One short animated drawing per app, in the app's own tile colour, all on the same 1.4 second timeline.
// Each one acts out what the app does and settles on the app's icon glyph. Shapes use pathLength=1 so a
// single dash length (1) draws any of them. Classes: d draw a stroke, p pop in, f fade in, gx grow from the
// left, gy grow from the centre, gb grow from the bottom.
import { readFileSync } from "node:fs";

export const LOADER_MS = 1400;

const W = "#fff";
const SOFT = "rgba(255,255,255,.16)";
const at = (t, d) => `style="--t:${t}s${d ? `;--d:${d}s` : ""}"`;
const stroke = (w) => `stroke="${W}" stroke-width="${w}"`;
const draw = (d, w, t, dur, extra = "") => `<path class="d" pathLength="1" ${stroke(w)} ${at(t, dur)} d="${d}" ${extra}/>`;
const rect = (cls, x, y, w, h, r, t, fill, dur, extra = "") =>
  `<rect class="${cls}" pathLength="1" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${fill ? `fill="${fill}"` : ""} ${cls === "d" ? stroke(extra) : ""} ${at(t, dur)}/>`;
const rays = (cx, cy, r1, r2, n) => Array.from({ length: n }, (_, k) => {
  const a = (k / n) * Math.PI * 2 - Math.PI / 2;
  const p = (r) => `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
  return `M${p(r1)} L${p(r2)}`;
});

const SCENES = {
  // Painting: frames appear, then the picture is brushed in.
  photocraft: () => [
    `<rect class="d" pathLength="1" x="176" y="112" width="208" height="160" rx="26" fill="none" stroke="${W}" stroke-width="18" ${at(0.05, 0.5)} opacity=".5"/>`,
    rect("f", 128, 172, 256, 200, 30, 0.4, SOFT),
    rect("d", 128, 172, 256, 200, 30, 0, "none", 0.6, 26),
    `<circle class="p" cx="196" cy="236" r="20" fill="${W}" ${at(0.7)}/>`,
    draw("M144 350 L214 282 L268 330 L312 294 L370 350", 26, 0.75, 0.6),
  ],
  // Developing: the picture comes up out of the dark, rays of light open out.
  lightcraft: () => [
    `<circle class="d" pathLength="1" cx="256" cy="256" r="86" fill="none" ${stroke(26)} ${at(0, 0.6)}/>`,
    `<path class="p" d="M256 170 A86 86 0 0 0 256 342 Z" fill="${W}" ${at(0.55)}/>`,
    ...rays(256, 256, 128, 160, 8).map((d, i) => draw(d, 22, 0.6 + i * 0.07, 0.25)),
  ],
  // Laying out: the page, then its frames snap into place.
  designcraft: () => [
    rect("f", 140, 112, 232, 288, 28, 0.4, SOFT),
    rect("d", 140, 112, 232, 288, 28, 0, "none", 0.6, 26),
    rect("gx", 176, 150, 124, 24, 12, 0.55, W),
    rect("f", 176, 198, 160, 82, 14, 0.7, "rgba(255,255,255,.42)"),
    ...["M176 314 H246", "M176 346 H246", "M176 378 H226", "M274 314 H336", "M274 346 H336", "M274 378 H316"].map((d, i) => draw(d, 14, 0.85 + i * 0.08, 0.25)),
  ],
  // Drafting: a drawing is traced, then dimensioned.
  cadcraft: () => [
    `<path class="f" d="M148 376 V144 L376 376 Z" fill="${SOFT}" ${at(0.5)}/>`,
    draw("M148 376 V144 L376 376 Z", 26, 0, 0.7),
    draw("M148 322 H202 V376", 16, 0.7, 0.2),
    draw("M304 376 A72 72 0 0 1 324 326", 16, 0.85, 0.25),
    draw("M104 156 V364", 14, 1.0, 0.3, 'opacity=".8"'),
    draw("M88 156 H120", 14, 1.1, 0.15, 'opacity=".8"'),
    draw("M88 364 H120", 14, 1.15, 0.15, 'opacity=".8"'),
  ],
  // Editing: a screen, then the playhead scrubs the timeline.
  filmcraft: () => [
    rect("f", 104, 124, 304, 204, 32, 0.4, SOFT),
    rect("d", 104, 124, 304, 204, 32, 0, "none", 0.6, 26),
    `<path class="p" d="M226 188 V264 L294 226 Z" fill="${W}" stroke="${W}" stroke-width="14" stroke-linejoin="round" ${at(0.6)}/>`,
    `<path class="gx" d="M104 394 H408" stroke="${W}" stroke-width="16" stroke-linecap="round" opacity=".4" ${at(0.5)}/>`,
    `<path class="gx" d="M104 394 H238" stroke="${W}" stroke-width="16" stroke-linecap="round" ${at(0.8)}/>`,
    `<circle class="p" cx="238" cy="394" r="20" fill="${W}" ${at(1.15)}/>`,
  ],
  // Mixing: the waveform rises bar by bar like a level meter.
  soundcraft: () => ["M112 226 V286", "M170 186 V326", "M228 138 V374", "M286 176 V336", "M344 206 V306", "M402 238 V274"]
    .map((d, i) => `<path class="gy" d="${d}" stroke="${W}" stroke-width="30" stroke-linecap="round" ${at(i * 0.09)}/>`),
  // Writing: the W is written in one stroke, then the cursor waits.
  wordcraft: () => [
    draw("M110 160 L184 364 L256 214 L328 364 L402 160", 38, 0, 0.95),
    `<rect class="f blink" x="424" y="300" width="18" height="72" rx="9" fill="${W}" ${at(1.0)}/>`,
  ],
  // Calculating: the grid is ruled and the cells fill in.
  gridcraft: () => [
    rect("f", 112, 128, 288, 256, 30, 0.35, SOFT),
    rect("d", 112, 128, 288, 256, 30, 0, "none", 0.5, 26),
    `<path class="gx" d="M112 190 V158 a30 30 0 0 1 30-30 H370 a30 30 0 0 1 30 30 V190 Z" fill="${W}" ${at(0.4)}/>`,
    ...["M208 190 V384", "M304 190 V384", "M112 256 H400", "M112 320 H400"].map((d, i) => draw(d, 14, 0.55 + i * 0.08, 0.35, 'opacity=".85"')),
    ...[[0, 0], [1, 1], [2, 0], [0, 2], [2, 2], [1, 2]].map(([c, r], i) =>
      rect("f", [120, 216, 312][c], [198, 264, 328][r], 80, 48, 8, 0.9 + i * 0.07, "rgba(255,255,255,.26)")),
  ],
  // Presenting: the slide appears and its chart grows, then the stand.
  deckcraft: () => [
    rect("f", 104, 116, 304, 208, 28, 0.4, SOFT),
    rect("d", 104, 116, 304, 208, 28, 0, "none", 0.6, 26),
    `<rect class="gb" x="160" y="246" width="38" height="46" rx="8" fill="${W}" ${at(0.55)}/>`,
    `<rect class="gb" x="237" y="206" width="38" height="86" rx="8" fill="${W}" ${at(0.7)}/>`,
    `<rect class="gb" x="314" y="164" width="38" height="128" rx="8" fill="${W}" ${at(0.85)}/>`,
    draw("M256 324 V376", 22, 1.0, 0.2),
    draw("M256 376 L206 414", 22, 1.1, 0.2),
    draw("M256 376 L306 414", 22, 1.15, 0.2),
  ],
  // Binding: the page is drawn, folded, then stamped.
  pdfcraft: (color) => [
    `<path class="f" d="M176 108 H300 L376 184 V380 a28 28 0 0 1 -28 28 H176 a28 28 0 0 1 -28 -28 V136 a28 28 0 0 1 28 -28 Z" fill="${SOFT}" ${at(0.4)}/>`,
    draw("M176 108 H300 L376 184 V380 a28 28 0 0 1 -28 28 H176 a28 28 0 0 1 -28 -28 V136 a28 28 0 0 1 28 -28 Z", 26, 0, 0.7),
    draw("M300 108 V184 H376", 20, 0.7, 0.25),
    rect("gx", 176, 296, 160, 72, 16, 0.9, W),
    `<text class="f" x="256" y="348" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="46" fill="${color}" ${at(1.15)}>PDF</text>`,
  ],
};

export const loaderCss = `
#rd-splash .ld{width:104px;height:104px;display:block;filter:drop-shadow(0 12px 28px rgba(0,0,0,.4))}
#rd-splash .ld *{transform-box:fill-box;transform-origin:center}
#rd-splash .d{fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;animation:rdDraw var(--d,.5s) cubic-bezier(.4,0,.2,1) var(--t,0s) forwards}
#rd-splash .p{opacity:0;transform:scale(.55);animation:rdPop .4s cubic-bezier(.34,1.56,.64,1) var(--t,0s) forwards}
#rd-splash .f{opacity:0;animation:rdF .35s ease var(--t,0s) forwards}
#rd-splash .gx{transform:scaleX(0);transform-origin:left center;animation:rdGrow .45s cubic-bezier(.16,1,.3,1) var(--t,0s) forwards}
#rd-splash .gy{transform:scaleY(0);animation:rdGrow .5s cubic-bezier(.16,1,.3,1) var(--t,0s) forwards}
#rd-splash .gb{transform:scaleY(0);transform-origin:center bottom;animation:rdGrow .5s cubic-bezier(.16,1,.3,1) var(--t,0s) forwards}
#rd-splash .dark{animation:rdDevelop 1.3s ease forwards}
#rd-splash .blink{animation:rdF .35s ease var(--t,0s) forwards,rdBlink .9s steps(2,start) 1.4s infinite}
@keyframes rdDraw{to{stroke-dashoffset:0}}
@keyframes rdPop{to{opacity:1;transform:none}}
@keyframes rdF{to{opacity:1}}
@keyframes rdGrow{to{transform:none}}
@keyframes rdDevelop{from{opacity:.7}to{opacity:0}}
@keyframes rdBlink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){#rd-splash .d,#rd-splash .p,#rd-splash .f,#rd-splash .gx,#rd-splash .gy,#rd-splash .gb{animation:none;opacity:1;transform:none;stroke-dashoffset:0}#rd-splash .dark{display:none}}
`;

/** The animated tile for an app: its solid colour, then the scene above it. */
export function loaderSvg(slug) {
  const color = readFileSync(`public/icons/${slug}.svg`, "utf8").match(/<rect[^>]*fill="(#[0-9a-fA-F]{6})"/)[1];
  const scene = SCENES[slug](color).join("");
  const dev = slug === "lightcraft" ? '<rect class="dark" width="512" height="512" rx="116" fill="#000"/>' : "";
  return `<svg class="ld" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="116" fill="${color}"/>${scene}${dev}</svg>`;
}
