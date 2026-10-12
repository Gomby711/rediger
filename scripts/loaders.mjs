// One loading screen per app: a short vignette of the app's own tools on a wide stage, then a title card.
// Every scene lasts exactly LOADER_MS and is built from consecutive "beats": a beat starts only when the previous one
// has finished, so nothing runs on top of anything else. make() refuses a scene whose animations leave their beat.
//
//   Photo Studio    layers stack, a brush paints the picture in, the selection marches
//   Light Table     a contact sheet lights up, the loupe settles, one frame develops
//   Page Layout     a spread's guides draw, text frames fill and thread across the gutter
//   Video Editor    the monitor opens, clips land on their tracks, the playhead runs with live timecode
//   Audio Editor    the waveform rises, a region is played, the mixer comes up to level
//   Documents       the ruler is set, the page types itself, a review comment arrives
//   Spreadsheets    the grid is ruled, values land, =SUM is typed and the total counts up
//   Presentations   the deck fans out, opens into presenter view, the chart builds
//   PDF Editor      pages are organized, a line is highlighted, the page is signed and sealed
//   Image to PDF    a print sheet with crop marks, the images placed in page order, measured and verified
//
// Style rules: hairlines and flat fills only (no glow, blur or gradients). Translucency is set with fill-opacity, never
// opacity, because the animations own opacity. No transform attributes on animated elements (CSS owns transform).
import { readFileSync } from "node:fs";

export const LOADER_MS = 1600;

const E_OUT = "cubic-bezier(.22,1,.36,1)";
const E_STD = "cubic-bezier(.4,0,.2,1)";
const E_IO = "cubic-bezier(.65,0,.35,1)";
const r3 = (n) => n.toFixed(3);

/** Build a scene from beat lengths. build() receives T/T2 (timing for beat i) and the output sinks. */
function make(durs, color, build) {
  const starts = [];
  let sum = 0;
  for (const d of durs) { starts.push(sum); sum += d; }
  if (Math.abs(sum - LOADER_MS / 1000) > 1e-6) throw new Error(`scene lasts ${sum}s, expected ${LOADER_MS / 1000}s`);
  const out = { svg: [], defs: [], css: [], name: null };
  const at = (i, t, d) => {
    if (t < -1e-9 || t + d > durs[i] + 1e-9) throw new Error(`animation leaves beat ${i}: starts ${t}s, lasts ${d}s, beat is ${durs[i]}s`);
    return starts[i] + t;
  };
  const T = (i, t, d) => `--t:${r3(at(i, t, d))}s;--d:${d}s`;
  const T2 = (i, t, d) => `--t2:${r3(at(i, t, d))}s;--d2:${d}s`;
  build({ T, T2, color, svg: (s) => out.svg.push(s), defs: (s) => out.defs.push(s), css: (s) => out.css.push(s), set: (k, v) => { out[k] = v; } });
  return { svg: out.svg.join(""), defs: out.defs.join(""), css: out.css.join(""), name: out.name };
}

// ---- tiny SVG helpers (`d` in the class list means "draw this stroke", which needs pathLength="1")
const attrs = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${k}="${v}"`).join(" ");
const draws = (cls) => (/(^|\s)d(\s|$)/.test(cls) ? 1 : undefined);
const rect = (cls, x, y, w, h, r = 0, style = "", more = {}) => `<rect ${attrs({ class: cls, x, y, width: w, height: h, rx: r, style, pathLength: draws(cls), ...more })}/>`;
const path = (cls, d, style = "", more = {}) => `<path ${attrs({ class: cls, d, style, pathLength: draws(cls), ...more })}/>`;
const circ = (cls, cx, cy, r, style = "", more = {}) => `<circle ${attrs({ class: cls, cx, cy, r, style, pathLength: draws(cls), ...more })}/>`;
const text = (cls, x, y, size, body, style = "", more = {}) => `<text ${attrs({ class: cls, x, y, "font-size": size, style, ...more })}>${body}</text>`;
const g = (cls, style, inner, more = {}) => `<g ${attrs({ class: cls, style, ...more })}>${inner}</g>`;

const TAGS = {
  photocraft: "Layers · Masks · Type",
  lightcraft: "Library · Develop · Export",
  designcraft: "Spreads · Styles · Threads",
  filmcraft: "Timeline · Color · Sound",
  soundcraft: "Record · Edit · Mix",
  wordcraft: "Write · Review · Publish",
  gridcraft: "Formulas · Charts · Tables",
  deckcraft: "Slides · Themes · Present",
  pdfcraft: "Read · Sign · Secure",
  imagetopdf: "Pixel-exact · DPI kept · Verified",
};

const SCENES = {
  // Photo Studio: three layers slide in, a brush stroke paints the picture into the top layer, the selection marches.
  photocraft: (c) => make([0.5, 0.45, 0.4, 0.25], c, ({ T, svg, defs }) => {
    svg(rect("cp sl", 166, 36, 330, 220, 10, `${T(0, 0, 0.3)};--dx:40px;--dy:-8px`, { "fill-opacity": 0.55 }));
    svg(rect("cp sl", 138, 58, 330, 220, 10, `${T(0, 0.08, 0.3)};--dx:40px;--dy:-8px`, { "fill-opacity": 0.8 }));
    svg(rect("cp sl", 110, 80, 330, 220, 10, `${T(0, 0.16, 0.32)};--dx:40px;--dy:-8px`));
    svg(rect("cp f", 470, 80, 120, 220, 10, T(0, 0.1, 0.3)));
    svg(text("cm mono f", 484, 100, 9, "LAYERS", T(0, 0.15, 0.2)));
    [0, 1, 2].forEach((i) => {
      svg(rect("ca f", 482, 114 + i * 38, 24, 24, 4, T(0, 0.2 + i * 0.05, 0.2), { "fill-opacity": [0.8, 0.45, 0.25][i] }));
      svg(rect("cm f", 514, 123 + i * 38, [56, 44, 50][i], 6, 3, T(0, 0.2 + i * 0.05, 0.2), { "fill-opacity": 0.5 }));
    });
    defs(`<clipPath id="ph-clip"><rect x="110" y="80" width="330" height="220" rx="10"/></clipPath>
<mask id="ph-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="640" height="400"><path class="d" pathLength="1" d="M70 110 C 200 70, 330 130, 470 100 C 340 190, 200 160, 70 200 C 210 250, 330 290, 480 300" stroke="#fff" stroke-width="130" fill="none" style="${T(1, 0, 0.45)}"/><rect class="f" x="0" y="0" width="640" height="400" fill="#fff" style="${T(1, 0.3, 0.15)}"/></mask>`);
    svg(`<g clip-path="url(#ph-clip)"><g mask="url(#ph-mask)">
${rect("ca", 110, 80, 330, 220, 0, "", { "fill-opacity": 0.2 })}
${circ("ca", 350, 140, 26)}
${path("ca", "M110 300 L190 212 L240 256 L300 178 L380 262 L440 222 V300 Z", "", { "fill-opacity": 0.6 })}
${path("ca", "M110 300 L170 258 L230 286 L300 236 L360 280 L440 250 V300 Z")}
</g></g>`);
    svg(g("f", T(2, 0, 0.15), rect("cs ants", 316, 106, 68, 68, 0, "", { "stroke-width": 1.5 })));
    [[316, 106], [384, 106], [316, 174], [384, 174]].forEach(([x, y], i) => svg(rect("cp p", x - 4, y - 4, 8, 8, 1, T(2, 0.1 + i * 0.04, 0.15), { "stroke-width": 1 })));
    svg(rect("ca gx", 474, 110, 112, 32, 6, T(3, 0, 0.25), { "fill-opacity": 0.14 }));
  }),

  // Light Table: the sheet of frames lights up, the loupe glides over, one frame develops with its curve and histogram.
  lightcraft: (c) => make([0.45, 0.45, 0.45, 0.25], c, ({ T, svg }) => {
    svg(rect("cp f", 70, 50, 380, 300, 12, T(0, 0, 0.2)));
    const tones = [0.22, 0.32, 0.18, 0.36, 0.28, 0.4, 0.2, 0.3, 0.34, 0.24, 0.38, 0.26];
    for (let k = 0; k < 12; k++) {
      const x = 92 + (k % 4) * 90, y = 78 + Math.floor(k / 4) * 68;
      svg(rect("cm p", x, y, 76, 54, 3, T(0, 0.02 * k, 0.2), { "fill-opacity": tones[k] }));
    }
    svg(rect("cp f", 470, 50, 110, 300, 12, T(0, 0.15, 0.25)));
    svg(text("cm mono f", 482, 72, 9, "DEVELOP", T(0, 0.2, 0.2)));
    svg(g("sl", `${T(1, 0, 0.42)};--dx:-140px;--dy:150px`, `${path("cts", "M426 296 L452 322", "", { "stroke-width": 10, "stroke-linecap": "round" })}${circ("cp", 392, 262, 46, "", { "stroke-width": 1 })}${circ("ca", 392, 262, 40, "", { "fill-opacity": 0.12 })}${circ("cts", 392, 262, 46, "", { "stroke-width": 5 })}`));
    svg(rect("ca f", 272, 146, 76, 54, 3, T(2, 0, 0.3), { "fill-opacity": 0.7 }));
    svg(path("cts d", "M482 160 C 510 156, 520 96, 568 84", T(2, 0, 0.35), { "stroke-width": 2, fill: "none" }));
    svg(path("cl", "M482 84 V160 H568"));
    [18, 30, 46, 58, 52, 40, 26, 14].forEach((h, i) => svg(rect("ca gy", 484 + i * 10, 230 - h, 6, h, 1, T(2, 0.05 + i * 0.025, 0.2))));
    [262, 288, 314].forEach((y, i) => {
      svg(path("cl", `M482 ${y} H568`));
      svg(circ("ct sl", [540, 512, 528][i], y, 5, `${T(2, 0.1 + i * 0.05, 0.25)};--dx:-30px`));
    });
    svg(rect("cs d", 269, 143, 82, 60, 4, T(3, 0, 0.2), { "stroke-width": 2 }));
    for (let i = 0; i < 5; i++) svg(circ("ca p", 290 + i * 10, 214, 3, T(3, 0.05 + i * 0.025, 0.1)));
  }),

  // Page Layout: the spread's margins and columns draw, the baseline grid appears, text frames fill and thread.
  designcraft: (c) => make([0.45, 0.45, 0.45, 0.25], c, ({ T, svg, defs }) => {
    svg(rect("cp sl", 90, 56, 225, 290, 2, `${T(0, 0, 0.25)};--dy:12px`));
    svg(rect("cp sl", 325, 56, 225, 290, 2, `${T(0, 0.05, 0.25)};--dy:12px`));
    svg(rect("cs d", 110, 76, 185, 250, 0, T(0, 0.15, 0.3), { "stroke-opacity": 0.55 }));
    svg(rect("cs d", 345, 76, 185, 250, 0, T(0, 0.15, 0.3), { "stroke-opacity": 0.55 }));
    ["M196 76 V326", "M208 76 V326", "M431 76 V326", "M443 76 V326"].forEach((d) => svg(path("cs d", d, T(0, 0.2, 0.25), { "stroke-opacity": 0.35 })));
    defs(`<pattern id="dl-base" width="8" height="12" patternUnits="userSpaceOnUse"><path d="M0 11.5 H8" style="stroke:var(--ln)"/></pattern>`);
    svg(rect("f", 110, 80, 185, 246, 0, T(1, 0, 0.2), { fill: "url(#dl-base)" }));
    svg(rect("f", 345, 80, 185, 246, 0, T(1, 0, 0.2), { fill: "url(#dl-base)" }));
    svg(rect("ct gx", 110, 86, 150, 16, 2, T(1, 0.05, 0.25)));
    svg(rect("cm gx", 110, 110, 100, 7, 2, T(1, 0.12, 0.22), { "fill-opacity": 0.6 }));
    for (let i = 0; i < 14; i++) svg(rect("cm gx", 110, 134 + i * 12, i === 13 ? 52 : 86, 5, 1, T(1, 0.1 + i * 0.015, 0.15), { "fill-opacity": 0.45 }));
    svg(rect("cp p", 190, 300, 8, 8, 1, T(2, 0, 0.1)));
    svg(path("cs d", "M198 304 C 262 362, 300 98, 343 128", T(2, 0.05, 0.3), { "stroke-width": 1.5, fill: "none" }));
    svg(rect("cp p", 341, 124, 8, 8, 1, T(2, 0.32, 0.1)));
    for (let i = 0; i < 14; i++) svg(rect("cm gx", 345, 134 + i * 12, 86, 5, 1, T(2, 0.15 + i * 0.015, 0.1), { "fill-opacity": 0.45 }));
    svg(rect("ca f", 443, 134, 87, 96, 2, T(2, 0.1, 0.25), { "fill-opacity": 0.28 }));
    for (let i = 0; i < 6; i++) svg(rect("cm gx", 443, 256 + i * 12, i === 5 ? 50 : 87, 5, 1, T(2, 0.15 + i * 0.02, 0.15), { "fill-opacity": 0.45 }));
    svg(rect("ca gx", 443, 242, 87, 3, 1, T(3, 0, 0.2)));
    svg(text("cm mono f", 100, 340, 9, "12", T(3, 0.05, 0.2)));
    svg(text("cm mono f", 540, 340, 9, "13", T(3, 0.05, 0.2), { "text-anchor": "end" }));
  }),

  // Video Editor: the program monitor opens, clips land on V2/V1/A1, the playhead runs while the timecode counts.
  filmcraft: (c) => make([0.4, 0.5, 0.45, 0.25], c, ({ T, svg, defs }) => {
    svg(rect("cp f", 170, 26, 300, 169, 6, T(0, 0, 0.2)));
    defs(`<clipPath id="fm-clip"><rect x="171" y="27" width="298" height="167" rx="5"/></clipPath>`);
    svg(`<g clip-path="url(#fm-clip)">${g("f", T(0, 0.15, 0.25), g("pan", T(2, 0, 0.45),
      `${rect("ca", 160, 20, 330, 120, 0, "", { "fill-opacity": 0.18 })}${circ("ca", 392, 92, 18)}${path("ca", "M160 196 L240 132 L300 164 L362 120 L440 170 L490 140 V200 H160 Z", "", { "fill-opacity": 0.55 })}${path("ca", "M160 196 L230 160 L300 184 L380 150 L490 178 V200 H160 Z")}`))}</g>`);
    svg(text("ct mono f", 86, 218, 13, `<tspan data-count="36" data-fmt="tc" data-t="0.9" data-d="0.45">00:00:00:00</tspan>`, T(0, 0.2, 0.2)));
    [["V2", 250], ["V1", 283], ["A1", 323]].forEach(([l, y]) => svg(text("cm mono f", 60, y, 9, l, T(0, 0.1, 0.2))));
    ["M85 226 H590", "M85 262 H590", "M85 298 H590", "M85 344 H590"].forEach((d, i) => svg(path("cl gx", d, T(0, 0.1 + i * 0.03, 0.2))));
    [[95, 150, 0.75], [252, 120, 0.55], [380, 170, 0.75]].forEach(([x, w, o], i) => svg(rect("ca sl", x, 268, w, 26, 3, `${T(1, i * 0.08, 0.28)};--dx:40px`, { "fill-opacity": o })));
    svg(rect("ct sl", 260, 234, 90, 22, 3, `${T(1, 0.2, 0.28)};--dx:40px`, { "fill-opacity": 0.22 }));
    svg(rect("ca sl", 95, 304, 455, 34, 3, `${T(1, 0.12, 0.3)};--dx:40px`, { "fill-opacity": 0.22 }));
    let wave = "";
    for (let x = 100; x <= 545; x += 5) { const h = 3 + 11 * Math.abs(Math.sin(x * 0.07) * Math.cos(x * 0.023)); wave += `M${x} ${(321 - h).toFixed(1)}V${(321 + h).toFixed(1)}`; }
    svg(path("cs f", wave, T(1, 0.25, 0.25), { "stroke-width": 2, "stroke-opacity": 0.9 }));
    svg(g("sw", `${T(2, 0, 0.45)};--x:440px`, `${path("cts", "M95 222 V350", "", { "stroke-width": 1.5 })}${path("ct", "M89 222 H101 L95 230 Z")}`));
    svg(path("cs d", "M252 214 v12 h6", T(3, 0, 0.12), { "stroke-width": 2, fill: "none" }));
    svg(path("cs d", "M372 214 v12 h-6", T(3, 0.08, 0.12), { "stroke-width": 2, fill: "none" }));
  }),

  // Audio Editor: the waveform rises, a region is played through, the mixer faders come up and the meters peak.
  soundcraft: (c) => make([0.45, 0.45, 0.45, 0.25], c, ({ T, svg }) => {
    svg(path("cl gx", "M60 120 H580", T(0, 0, 0.2)));
    for (let i = 0; i < 52; i++) {
      const h = 8 + 74 * Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.17)) + 6 * Math.abs(Math.sin(i * 1.7));
      svg(rect("ct gc", 58 + i * 10, (120 - h / 2).toFixed(1), 4, h.toFixed(1), 2, T(0, i * 0.006, 0.14), { "fill-opacity": 0.85 }));
    }
    svg(rect("ca f", 200, 62, 180, 116, 2, T(1, 0, 0.2), { "fill-opacity": 0.16 }));
    svg(path("cs d", "M200 62 V178", T(1, 0, 0.15), { "stroke-width": 2 }));
    svg(path("cs d", "M380 62 V178", T(1, 0, 0.15), { "stroke-width": 2 }));
    svg(g("sw", `${T(1, 0.05, 0.4)};--x:520px`, path("cts", "M60 54 V186", "", { "stroke-width": 1.5 })));
    const lv = [270, 300, 252, 290, 262, 310];
    lv.forEach((y, i) => {
      const x = 170 + i * 60;
      svg(path("cl d", `M${x} 226 V350`, T(2, i * 0.02, 0.15)));
      svg(rect("ca gy", x + 14, y, 4, 350 - y, 1, T(2, 0.12 + i * 0.025, 0.2), { "fill-opacity": 0.9 }));
      svg(rect("cp sl", x - 11, y - 5, 22, 10, 2, `${T(2, 0.1 + i * 0.03, 0.2)};--dy:${350 - y}px`, { "stroke-width": 1 }));
      svg(text("cm mono f", x, 370, 9, String(i + 1), T(2, 0, 0.2), { "text-anchor": "middle" }));
      svg(circ("ca p", x + 16, y - 6, 3, T(3, i * 0.02, 0.12)));
    });
    ["0", "-6", "-12", "-24"].forEach((l, i) => svg(text("cm mono f", 560, 232 + i * 36, 9, l, T(3, 0.05, 0.2), { "text-anchor": "end" })));
  }),

  // Documents: the ruler and tab stops are set, the page types itself line by line, a review comment arrives.
  wordcraft: (c, name) => make([0.4, 0.6, 0.35, 0.25], c, ({ T, svg, css, set }) => {
    svg(rect("cp f", 180, 30, 280, 16, 2, T(0, 0.1, 0.2)));
    let ticks = "";
    for (let i = 0; i <= 28; i++) ticks += `M${180 + i * 10} 46v-${i % 5 === 0 ? 7 : 3}`;
    svg(path("cl f", ticks, T(0, 0.15, 0.2)));
    svg(path("ca p", "M220 30 l5 7 h-10 Z", T(0, 0.25, 0.12)));
    svg(path("ca p", "M380 30 l5 7 h-10 Z", T(0, 0.28, 0.12)));
    svg(rect("cp sl", 200, 58, 240, 318, 3, `${T(0, 0, 0.35)};--dy:20px`));
    svg(rect("ct gx", 226, 88, 150, 12, 2, T(1, 0, 0.12)));
    const widths = [188, 180, 186, 122, 0, 188, 176, 184, 182, 140, 0, 160];
    widths.forEach((w, k) => { if (w) svg(rect("cm gx", 226, 120 + k * 14, w, 5, 1, T(1, 0.12 + k * 0.034, 0.1), { "fill-opacity": 0.5 })); });
    svg(g("p", T(1, 0.5, 0.1), rect("ca blk", 388, 272, 2, 12, 1)));
    svg(rect("ca gx", 226, 145, 110, 9, 1, T(2, 0, 0.15), { "fill-opacity": 0.25 }));
    svg(path("cs d", "M414 150 C 430 150, 436 164, 452 164", T(2, 0, 0.15), { "stroke-width": 1, fill: "none", "stroke-dasharray": "3 3" }));
    svg(g("sl", `${T(2, 0.1, 0.25)};--dx:20px`, `${rect("cp", 452, 142, 130, 48, 6)}${rect("ca", 452, 142, 3, 48, 1)}${rect("cm", 464, 156, 96, 5, 1, "", { "fill-opacity": 0.5 })}${rect("cm", 464, 170, 64, 5, 1, "", { "fill-opacity": 0.5 })}`));
    svg(text("cm mono f", 430, 366, 9, "248 words", T(3, 0.05, 0.2), { "text-anchor": "end" }));
    svg(text("cm mono f", 320, 366, 9, "1", T(3, 0, 0.15), { "text-anchor": "middle" }));
    const steps = [...name].length;
    css(`#rd-splash .nm{position:relative;display:inline-block}
#rd-splash .nm .t{display:inline-block;clip-path:inset(0 100% 0 0);animation:rdType var(--d) steps(${steps},end) var(--t) forwards}
#rd-splash .nm .cr{position:absolute;left:0;top:.12em;bottom:.12em;width:2px;background:currentColor;opacity:0;animation:rdCaret var(--d) steps(${steps},end) var(--t) forwards,rdBlink 1s steps(2,start) calc(var(--t) + var(--d)) infinite}
@keyframes rdType{to{clip-path:inset(0 0 0 0)}}
@keyframes rdCaret{from{opacity:1;left:0}to{opacity:1;left:100%}}`);
    set("name", `<span class="t" style="${T(1, 0, 0.6)}">${name}</span><i class="cr" style="${T(1, 0, 0.6)}"></i>`);
  }),

  // Spreadsheets: the grid is ruled, values land in their cells, =SUM is typed and the total counts up, a chart builds.
  gridcraft: (c) => make([0.4, 0.5, 0.45, 0.25], c, ({ T, svg }) => {
    svg(rect("cp f", 90, 26, 460, 28, 4, T(0, 0, 0.2)));
    svg(text("cm mono f", 102, 45, 11, "fx", T(0, 0.05, 0.2)));
    svg(rect("cm f", 90, 70, 360, 20, 0, T(0, 0, 0.2), { "fill-opacity": 0.1 }));
    svg(rect("cm f", 90, 70, 30, 212, 0, T(0, 0, 0.2), { "fill-opacity": 0.1 }));
    [90, 120, 186, 252, 318, 384, 450].forEach((x, i) => svg(path("cl d", `M${x} 70 V282`, T(0, i * 0.02, 0.25))));
    for (let j = 0; j <= 9; j++) { const y = j === 0 ? 70 : 90 + (j - 1) * 24; svg(path("cl d", `M90 ${y} H450`, T(0, 0.05 + j * 0.015, 0.2))); }
    "ABCDE".split("").forEach((l, i) => svg(text("cm mono f", 153 + i * 66, 84, 10, l, T(0, 0.15 + i * 0.02, 0.15), { "text-anchor": "middle" })));
    for (let r = 1; r <= 8; r++) svg(text("cm mono f", 105, 84 + r * 24, 10, String(r), T(0, 0.15 + r * 0.012, 0.15), { "text-anchor": "middle" }));
    const cells = [[126, 106, "Month", "start", "ct"], [246, 106, "Revenue", "end", "ct"], [312, 106, "Margin", "end", "ct"]];
    ["Jul", "Aug", "Sep", "Oct", "Nov"].forEach((m, i) => cells.push([126, 130 + i * 24, m, "start", "cm"]));
    ["1,240", "980", "1,415", "1,102", "1,330"].forEach((v, i) => cells.push([246, 130 + i * 24, v, "end", "ct"]));
    ["18%", "12%", "22%", "15%", "19%"].forEach((v, i) => cells.push([312, 130 + i * 24, v, "end", "cm"]));
    cells.forEach(([x, y, v, anchor, cls], k) => svg(text(`${cls} mono up`, x, y, 11, v, `${T(1, k * 0.016, 0.2)};--dy:6px`, { "text-anchor": anchor, "font-weight": k < 3 ? 600 : 400 })));
    svg(rect("ca f", 186, 114, 66, 120, 0, T(2, 0.05, 0.2), { "fill-opacity": 0.12 }));
    svg(text("ct mono tw", 130, 45, 12, "=SUM(B2:B6)", `${T(2, 0, 0.3)};animation-timing-function:steps(11,end)`));
    svg(rect("cs d", 186, 234, 66, 24, 0, T(2, 0.25, 0.15), { "stroke-width": 2 }));
    svg(text("ct mono f", 246, 250, 11, `<tspan data-count="6067" data-fmt="int" data-t="1.15" data-d="0.2">0</tspan>`, T(2, 0.25, 0.1), { "text-anchor": "end", "font-weight": 600 }));
    [62, 49, 71, 55, 66].forEach((h, i) => svg(rect("ca gy", 474 + i * 16, 250 - h, 10, h, 2, T(3, i * 0.02, 0.15))));
    svg(path("cts d", "M476 168 L492 178 L508 160 L524 172 L540 164", T(3, 0, 0.2), { "stroke-width": 1.5, fill: "none" }));
  }),

  // Presentations: the deck fans out, opens into presenter view, then the slide's chart builds.
  deckcraft: (c) => make([0.45, 0.45, 0.45, 0.25], c, ({ T, T2, svg }) => {
    svg(rect("cp fan out", 180, 60, 400, 225, 8, `${T(0, 0, 0.28)};${T2(1, 0, 0.2)};--r:-6deg`));
    svg(rect("cp fan out", 180, 60, 400, 225, 8, `${T(0, 0.08, 0.28)};${T2(1, 0, 0.2)};--r:4deg`));
    svg(rect("cp fan", 180, 60, 400, 225, 8, `${T(0, 0.16, 0.28)};--r:0deg`));
    [0, 1, 2].forEach((i) => svg(rect("cp sl", 60, 70 + i * 65, 90, 51, 4, `${T(1, 0.1 + i * 0.05, 0.25)};--dx:-20px`)));
    svg(rect("cs d", 57, 67, 96, 57, 6, T(1, 0.25, 0.2), { "stroke-width": 2 }));
    svg(rect("ct gx", 210, 84, 180, 16, 2, T(2, 0, 0.2)));
    svg(rect("cm gx", 210, 108, 120, 7, 2, T(2, 0.05, 0.2), { "fill-opacity": 0.55 }));
    [50, 80, 64, 108].forEach((h, i) => svg(rect("ca gy", 214 + i * 34, 260 - h, 22, h, 2, T(2, 0.1 + i * 0.05, 0.2))));
    svg(path("cl", "M206 260 H360"));
    svg(circ("cl f", 480, 200, 40, T(2, 0.05, 0.2), { "stroke-width": 14 }));
    svg(path("cs d", "M480 160 A40 40 0 1 1 445.4 220", T(2, 0.15, 0.3), { "stroke-width": 14, fill: "none", "stroke-linecap": "butt" }));
    for (let i = 0; i < 5; i++) svg(circ("cm f", 352 + i * 14, 304, 3, T(3, 0, 0.1), { "fill-opacity": 0.5 }));
    svg(rect("ca gx", 349, 301, 18, 6, 3, T(3, 0, 0.2)));
    svg(g("p", T(3, 0.1, 0.15), `${circ("ca", 300, 92, 5)}${circ("cs", 300, 92, 10, "", { "stroke-width": 1.5, "stroke-opacity": 0.5 })}`));
  }),

  // PDF Editor: pages are organized, a line is highlighted and noted, the page is signed and sealed.
  pdfcraft: (c) => make([0.45, 0.45, 0.45, 0.25], c, ({ T, svg }) => {
    svg(rect("cp sl", 220, 36, 200, 270, 3, `${T(0, 0.05, 0.3)};--dy:14px`));
    svg(rect("ct f", 240, 62, 120, 12, 2, T(0, 0.15, 0.2)));
    const lw = [160, 152, 158, 120, 0, 160, 148, 156, 132, 90];
    lw.forEach((w, k) => { if (w) svg(rect("cm f", 240, 90 + k * 12, w, 5, 1, T(0, 0.15 + k * 0.01, 0.2), { "fill-opacity": 0.45 })); });
    for (let i = 0; i < 4; i++) {
      const x = 222 + i * 52;
      svg(g("sl", `${T(0, i * 0.06, 0.27)};--dx:${300 - x}px;--dy:-24px`, `${rect("cp", x, 322, 38, 50, 2)}${rect("cm", x + 7, 332, 22, 3, 1, "", { "fill-opacity": 0.5 })}${rect("cm", x + 7, 340, 18, 3, 1, "", { "fill-opacity": 0.5 })}`));
    }
    svg(rect("cs d", 271, 319, 44, 56, 4, T(1, 0, 0.2), { "stroke-width": 2 }));
    svg(rect("gx", 236, 113, 150, 10, 2, T(1, 0, 0.25), { fill: "#e8c15a", "fill-opacity": 0.55 }));
    svg(g("p", T(1, 0.25, 0.15), `${path("ca", "M392 106 h16 v12 l-6 6 h-10 Z")}${path("ct", "M402 124 v-6 h6", "", { "fill-opacity": 0.4 })}`));
    svg(path("cl gx", "M250 268 H390", T(2, 0, 0.15)));
    svg(text("cm mono f", 250, 282, 8, "SIGNATURE", T(2, 0, 0.15)));
    svg(path("cts d", "M254 262 c 8 -22 18 -26 14 -6 c -3 14 -10 16 -6 2 c 5 -16 18 -18 20 -4 c 2 10 6 10 12 -2 c 6 -12 14 -12 14 0 c 0 8 6 8 14 -4 c 8 -12 22 -10 34 -6 c 10 3 22 0 30 -6", T(2, 0.1, 0.35), { "stroke-width": 2, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }));
    svg(g("p", T(3, 0, 0.15), circ("ca", 395, 60, 16)));
    svg(path("d", "M387 60 l6 6 l10 -12", T(3, 0.1, 0.15), { fill: "none", stroke: "#fff", "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  }),

  // Image to PDF: a print sheet with crop marks and registration targets, images placed in page order, measured, verified.
  imagetopdf: (c) => make([0.45, 0.45, 0.45, 0.25], c, ({ T, svg }) => {
    svg(rect("cp f", 210, 40, 220, 290, 2, T(0, 0, 0.2)));
    ["M196 40 H184 M210 26 V14", "M444 40 H456 M430 26 V14", "M196 330 H184 M210 344 V356", "M444 330 H456 M430 344 V356"].forEach((d, i) =>
      svg(path("cts d", d, T(0, 0.1 + i * 0.04, 0.2), { "stroke-width": 1, fill: "none" })));
    [[320, 18], [320, 352]].forEach(([x, y]) => svg(g("p", T(0, 0.25, 0.18), `${circ("cts", x, y, 7, "", { "stroke-width": 1 })}${path("cts", `M${x - 11} ${y} H${x + 11} M${x} ${y - 11} V${y + 11}`, "", { "stroke-width": 1 })}`)));
    [[66, -200, 0.7], [148, 220, 0.5], [230, -180, 0.85]].forEach(([y, dx, o], i) => {
      svg(g("sl", `${T(1, i * 0.08, 0.28)};--dx:${dx}px;--dy:-10px`, `${rect("ca", 232, y, 176, 72, 3, "", { "fill-opacity": o })}${path("ct", `M232 ${y + 72} L282 ${y + 36} L318 ${y + 58} L356 ${y + 30} L408 ${y + 64} V${y + 72} Z`, "", { "fill-opacity": 0.35 })}`));
      svg(text("cm mono f", 200, y + 40, 9, `_0${i + 1}`, T(1, 0.2 + i * 0.06, 0.12), { "text-anchor": "end" }));
    });
    svg(path("cts d", "M210 372 H430 M210 366 V378 M430 366 V378", T(2, 0, 0.25), { "stroke-width": 1, fill: "none" }));
    svg(path("cts d", "M462 40 V330 M456 40 H468 M456 330 H468", T(2, 0.05, 0.25), { "stroke-width": 1, fill: "none" }));
    svg(text("cm mono f", 320, 392, 10, "3000 × 2000 px · 150 DPI", T(2, 0.2, 0.2), { "text-anchor": "middle" }));
    [102, 184, 266].forEach((y, i) => svg(g("p", T(3, i * 0.04, 0.12), `${circ("ca", 396, y, 9)}${path("", `M391.5 ${y} l3 3 l6 -6`, "", { fill: "none", stroke: "#fff", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" })}`)));
  }),
};

/** Shared stage styles. Scene-specific styles are added per app by loaderParts(). */
export const loaderCss = `
#rd-splash .st{width:min(640px,88vw);height:auto;aspect-ratio:640/400;display:block;overflow:visible}
#rd-splash .st *{transform-box:fill-box;transform-origin:center}
#rd-splash .st text{font-family:"Geist Variable",ui-sans-serif,system-ui,sans-serif}
#rd-splash .st .mono{font-family:ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace;letter-spacing:.04em}
#rd-splash .cp{fill:var(--pane);stroke:var(--ln);stroke-width:1}
#rd-splash .cl{fill:none;stroke:var(--ln);stroke-width:1}
#rd-splash .cm{fill:var(--mu)}
#rd-splash .ca{fill:var(--c)}
#rd-splash .cs{fill:none;stroke:var(--c)}
#rd-splash .ct{fill:var(--tx)}
#rd-splash .cts{fill:none;stroke:var(--tx)}
#rd-splash .d{stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;animation:rdDraw var(--d) ${E_STD} var(--t) forwards}
#rd-splash .f{opacity:0;animation:rdF var(--d) ${E_STD} var(--t) forwards}
#rd-splash .p{opacity:0;transform:scale(.7);animation:rdPop var(--d) ${E_OUT} var(--t) forwards}
#rd-splash .gx{transform:scaleX(0);transform-origin:left center;animation:rdGrow var(--d) ${E_OUT} var(--t) forwards}
#rd-splash .gy{transform:scaleY(0);transform-origin:center bottom;animation:rdGrow var(--d) ${E_OUT} var(--t) forwards}
#rd-splash .gc{transform:scaleY(0);animation:rdGrow var(--d) ${E_OUT} var(--t) forwards}
#rd-splash .sl,#rd-splash .up{animation:rdSl var(--d) ${E_OUT} var(--t) both}
#rd-splash .fan{animation:rdFan var(--d) ${E_OUT} var(--t) both}
#rd-splash .fan.out{animation:rdFan var(--d) ${E_OUT} var(--t) both,rdOut var(--d2) ${E_STD} var(--t2) forwards}
#rd-splash .sw{animation:rdSw var(--d) linear var(--t) both}
#rd-splash .pan{animation:rdPan var(--d) ${E_IO} var(--t) both}
#rd-splash .tw{clip-path:inset(0 100% 0 0);animation:rdType var(--d) steps(11,end) var(--t) forwards}
#rd-splash .ants{stroke-dasharray:5 4;animation:rdAnts .8s linear infinite}
#rd-splash .blk{animation:rdBlink 1s steps(2,start) infinite}
@keyframes rdDraw{to{stroke-dashoffset:0}}
@keyframes rdF{to{opacity:1}}
@keyframes rdPop{to{opacity:1;transform:none}}
@keyframes rdGrow{to{transform:none}}
@keyframes rdSl{from{opacity:0;transform:translate(var(--dx,0),var(--dy,0))}to{opacity:1;transform:none}}
@keyframes rdFan{from{opacity:0;transform:translateY(60px) rotate(0)}to{opacity:1;transform:rotate(var(--r))}}
@keyframes rdSw{from{transform:translateX(0)}to{transform:translateX(var(--x))}}
@keyframes rdPan{to{transform:translateX(-12px)}}
@keyframes rdType{to{clip-path:inset(0 0 0 0)}}
@keyframes rdAnts{to{stroke-dashoffset:-9}}
@keyframes rdOut{to{opacity:0}}
@keyframes rdBlink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){
#rd-splash .st *,#rd-splash .rd-cap,#rd-splash .nm *{animation:none!important}
#rd-splash .st .d{stroke-dashoffset:0!important}
#rd-splash .st .f,#rd-splash .st .p,#rd-splash .st .sl,#rd-splash .st .up,#rd-splash .st .gx,#rd-splash .st .gy,#rd-splash .st .gc{opacity:1!important;transform:none!important}
#rd-splash .st .fan{opacity:1!important;transform:rotate(var(--r))!important}
#rd-splash .st .out,#rd-splash .nm .cr{display:none!important}
#rd-splash .st .sw{transform:translateX(var(--x))!important}
#rd-splash .st .tw,#rd-splash .nm .t{clip-path:none!important}}
`;

/** Everything one app needs: the stage SVG, the name markup (if the scene animates it), its tagline and its CSS. */
export function loaderParts(slug, name) {
  const color = readFileSync(`public/icons/${slug}.svg`, "utf8").match(/<rect[^>]*fill="(#[0-9a-fA-F]{6})"/)[1];
  const s = SCENES[slug](color, name);
  return {
    color,
    stage: `<svg class="st" viewBox="0 0 640 400" aria-hidden="true" style="--c:${color}">${s.defs ? `<defs>${s.defs}</defs>` : ""}${s.svg}</svg>`,
    name: s.name,
    tag: TAGS[slug] ?? "",
    css: s.css,
  };
}
