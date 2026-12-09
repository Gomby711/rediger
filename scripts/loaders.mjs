// One loading screen per app: the app's own mark is built on screen with a motion that matches what the app does,
// then its name settles in above a progress line. No mock interfaces, placeholder art or taglines: one mark, one name.
//
// Shared signature (every app): the tile rises in, its colour opens from the centre, the name settles as its letter
// spacing tightens, and a hairline in the app's colour fills underneath.
//
//   Photo Studio    a layer slides in behind, the picture frame is drawn, the landscape traced, the sun set in place
//   Light Table     the lens ring is drawn, the exposure turns in, the light rays open clockwise like a dial
//   Page Layout     the page is drawn, the headline and image blocks snap to the grid, the columns set line by line
//   Video Editor    the screen is drawn, play turns into place, the scrub bar runs with its playhead
//   Audio Editor    the meters rise past their level and settle, then pulse once on the beat
//   Documents       the W is written in one stroke and the name types itself out
//   Spreadsheets    the table is ruled, the header fills, the selected cell steps across and lands
//   Presentations   the slide is drawn, the chart builds bar by bar, the stand is set
//   PDF Editor      the page is drawn, the corner folds over, the PDF stamp presses in
//   Image to PDF    the page is drawn, three images slide into order, the corner folds and they lock in
//   Compressor      a tall frame is drawn, the two arrows come in from above and below, and the frame is squeezed to size
//   Moodboard       a tall card is pinned, two more land beside it, the picture in the first is traced and its sun set
//   Frame Grabber   the strip is drawn, its sprocket holes run past, the side frames fade up and the middle one is grabbed
//   Font Finder     a capital A is drawn, then the magnifier comes in over it
//   Video Links     the red screen pops in, play turns into place, the link badge lands
//   File Converter  one arrow runs right, the other runs back
//   Design Guide    the book opens page by page, its lines are written, the ribbon drops in
//   Interface Studio  the screen is drawn, a panel and a frame are laid in, the handles snap on, the pointer slides in
//   Colour Studio   the six segments of the wheel pop in one after another, the centre lands, the wheel turns a step
//
// Every scene lasts exactly LOADER_MS and is built from consecutive "beats": a beat starts only when the previous one
// has finished, so nothing runs on top of anything else. make() refuses a scene whose animations leave their beat.
import { readFileSync } from "node:fs";

export const LOADER_MS = 1600;

const E_OUT = "cubic-bezier(.22,1,.36,1)";
const E_STD = "cubic-bezier(.4,0,.2,1)";
const E_IO = "cubic-bezier(.65,0,.35,1)";
const W = "#fff";
const SOFT = "rgba(255,255,255,.16)";
const INK = "#1a1712";
const r3 = (n) => n.toFixed(3);

/** Build a scene from beat lengths. build() receives T (timing for beat i) and the output sinks. */
function make(durs, color, build) {
  const starts = [];
  let sum = 0;
  for (const d of durs) { starts.push(sum); sum += d; }
  if (Math.abs(sum - LOADER_MS / 1000) > 1e-6) throw new Error(`scene lasts ${sum}s, expected ${LOADER_MS / 1000}s`);
  const out = { svg: [], css: [], name: null };
  const at = (i, t, d) => {
    if (t < -1e-9 || t + d > durs[i] + 1e-9) throw new Error(`animation leaves beat ${i}: starts ${t}s, lasts ${d}s, beat is ${durs[i]}s`);
    return starts[i] + t;
  };
  const T = (i, t, d) => `--t:${r3(at(i, t, d))}s;--d:${d}s`;
  // Every scene opens the same way: the tile's colour opens from the centre during the first beat.
  out.svg.push(`<rect class="tb" width="512" height="512" rx="116" fill="${color}" style="${T(0, 0.04, durs[0] - 0.04)}"/>`);
  build({ T, color, svg: (s) => out.svg.push(s), css: (s) => out.css.push(s), set: (k, v) => { out[k] = v; } });
  return { svg: out.svg.join(""), css: out.css.join(""), name: out.name };
}

const st = (w) => `stroke="${W}" stroke-width="${w}"`;
const draw = (d, w, t, extra = "") => `<path class="d" pathLength="1" ${st(w)} style="${t}" d="${d}" ${extra}/>`;
const drawRect = (x, y, w, h, r, sw, t, extra = "") => `<rect class="d" pathLength="1" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${st(sw)} style="${t}" ${extra}/>`;
const fillRect = (cls, x, y, w, h, r, fill, t, extra = "") => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" style="${t}" ${extra}/>`;
const PAGE = "M176 108 H300 L376 184 V380 a28 28 0 0 1 -28 28 H176 a28 28 0 0 1 -28 -28 V136 a28 28 0 0 1 28 -28 Z";

function rays(cx, cy, r1, r2, n) {
  return Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2 - Math.PI / 2;
    const p = (r) => `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
    return `M${p(r1)} L${p(r2)}`;
  });
}

const WHEEL = ["#f04c4c", "#f59b1f", "#f2d024", "#2fbf71", "#3b82f6", "#a35cf0"];
const segment = (i, n = 6, r1 = 74, r2 = 156, gap = 5) => {
  const a0 = ((i / n) * 360 - 90 + gap / 2) * Math.PI / 180, a1 = (((i + 1) / n) * 360 - 90 - gap / 2) * Math.PI / 180;
  const p = (r, a) => `${(256 + Math.cos(a) * r).toFixed(1)} ${(256 + Math.sin(a) * r).toFixed(1)}`;
  return `M${p(r2, a0)} A${r2} ${r2} 0 0 1 ${p(r2, a1)} L${p(r1, a1)} A${r1} ${r1} 0 0 0 ${p(r1, a0)} Z`;
};

const SCENES = {
  photocraft: (c) => make([0.4, 0.4, 0.45, 0.35], c, ({ T, svg }) => {
    svg(`<rect class="sl" x="176" y="112" width="208" height="160" rx="26" fill="none" ${st(14)} stroke-opacity=".5" style="${T(1, 0, 0.38)};--dx:34px;--dy:-30px"/>`);
    svg(fillRect("f", 128, 172, 256, 200, 30, SOFT, T(1, 0.25, 0.15)));
    svg(drawRect(128, 172, 256, 200, 30, 26, T(1, 0, 0.38)));
    svg(draw("M144 350 L214 282 L268 330 L312 294 L370 350", 26, T(2, 0, 0.42)));
    svg(`<circle class="p" cx="196" cy="236" r="20" fill="${W}" style="${T(3, 0, 0.3)}"/>`);
  }),

  lightcraft: (c) => make([0.4, 0.35, 0.4, 0.45], c, ({ T, svg }) => {
    svg(`<circle class="d" pathLength="1" cx="256" cy="256" r="86" fill="none" ${st(26)} style="${T(1, 0, 0.35)}"/>`);
    svg(`<path class="rot" d="M256 170 A86 86 0 0 0 256 342 Z" fill="${W}" style="${T(2, 0, 0.4)}"/>`);
    rays(256, 256, 128, 160, 8).forEach((d, i) => svg(draw(d, 26, T(3, i * 0.04, 0.16))));
  }),

  designcraft: (c) => make([0.4, 0.4, 0.4, 0.4], c, ({ T, svg }) => {
    svg(fillRect("f", 140, 112, 232, 288, 28, SOFT, T(1, 0.25, 0.15)));
    svg(drawRect(140, 112, 232, 288, 28, 26, T(1, 0, 0.38)));
    svg(fillRect("gx", 176, 150, 124, 24, 12, W, T(2, 0, 0.3)));
    svg(fillRect("sc", 176, 198, 160, 82, 14, "rgba(255,255,255,.42)", T(2, 0.1, 0.3)));
    ["M176 314 H246", "M176 346 H246", "M176 378 H226", "M274 314 H336", "M274 346 H336", "M274 378 H316"].forEach((d, i) => svg(draw(d, 14, T(3, i * 0.045, 0.16))));
  }),

  filmcraft: (c) => make([0.4, 0.4, 0.4, 0.4], c, ({ T, svg }) => {
    svg(fillRect("f", 104, 124, 304, 204, 32, SOFT, T(1, 0.25, 0.15)));
    svg(drawRect(104, 124, 304, 204, 32, 26, T(1, 0, 0.38)));
    svg(`<path class="rot" d="M226 188 V264 L294 226 Z" fill="${W}" stroke="${W}" stroke-width="14" stroke-linejoin="round" style="${T(2, 0, 0.36)}"/>`);
    svg(draw("M104 394 H408", 14, T(2, 0.1, 0.3), 'stroke-opacity=".4"'));
    svg(`<path class="gx" d="M104 394 H238" stroke="${W}" stroke-width="14" stroke-linecap="round" style="${T(3, 0, 0.36)}"/>`);
    svg(`<circle class="sl" cx="238" cy="394" r="20" fill="${W}" style="${T(3, 0, 0.36)};--dx:-134px;--dy:0px"/>`);
  }),

  soundcraft: (c) => make([0.4, 0.8, 0.4], c, ({ T, svg, css }) => {
    css(`#rd-splash .eq{transform:scaleY(.08);animation:rdEq var(--d) ${E_STD} var(--t) forwards}
@keyframes rdEq{0%{transform:scaleY(.08)}55%{transform:scaleY(var(--k))}100%{transform:none}}
#rd-splash .pulse{animation:rdPulse var(--d) ${E_STD} var(--t) both}
@keyframes rdPulse{50%{transform:scaleY(1.1)}}`);
    const bars = [["M112 226 V286", 1.5], ["M170 186 V326", 1.25], ["M228 138 V374", 1.08], ["M286 176 V336", 1.3], ["M344 206 V306", 1.45], ["M402 238 V274", 1.7]];
    bars.forEach(([d, k], i) => svg(`<g class="pulse" style="${T(2, i * 0.04, 0.2)}"><path class="eq" d="${d}" stroke="${W}" stroke-width="30" stroke-linecap="round" style="${T(1, i * 0.05, 0.55)};--k:${k}"/></g>`));
  }),

  wordcraft: (c, name) => make([0.4, 0.55, 0.65], c, ({ T, svg, css, set }) => {
    svg(draw("M110 160 L184 364 L256 214 L328 364 L402 160", 30, T(1, 0, 0.55)));
    const steps = [...name].length;
    css(`#rd-splash .nm{position:relative;display:inline-block}
#rd-splash .nm .t{display:inline-block;clip-path:inset(0 100% 0 0);animation:rdType var(--d) steps(${steps},end) var(--t) forwards}
#rd-splash .nm .cr{position:absolute;left:0;top:.14em;bottom:.14em;width:2px;background:currentColor;opacity:0;animation:rdCaret var(--d) steps(${steps},end) var(--t) forwards,rdBlink 1s steps(2,start) calc(var(--t) + var(--d)) infinite}
@keyframes rdType{to{clip-path:inset(0 0 0 0)}}
@keyframes rdCaret{from{opacity:1;left:0}to{opacity:1;left:100%}}`);
    set("name", `<span class="t" style="${T(2, 0, 0.6)}">${name}</span><i class="cr" style="${T(2, 0, 0.6)}"></i>`);
  }),

  gridcraft: (c) => make([0.4, 0.4, 0.35, 0.45], c, ({ T, svg, css }) => {
    css(`#rd-splash .hop{opacity:0;animation:rdHop var(--d) ${E_IO} var(--t) forwards}
@keyframes rdHop{0%{opacity:0;transform:translate(-192px,0)}12%{opacity:1;transform:translate(-192px,0)}40%{transform:translate(-96px,0)}70%{transform:translate(-96px,64px)}100%{opacity:1;transform:translate(0,64px)}}`);
    svg(fillRect("f", 112, 128, 288, 256, 30, SOFT, T(1, 0.25, 0.15)));
    svg(drawRect(112, 128, 288, 256, 30, 26, T(1, 0, 0.38)));
    svg(`<path class="gx" d="M112 190 V158 a30 30 0 0 1 30-30 H370 a30 30 0 0 1 30 30 V190 Z" fill="${W}" style="${T(2, 0, 0.3)}"/>`);
    ["M208 190 V384", "M304 190 V384", "M112 256 H400", "M112 320 H400"].forEach((d, i) => svg(draw(d, 14, T(2, 0.05 + i * 0.04, 0.15), 'stroke-opacity=".85"')));
    svg(`<rect class="hop" x="304" y="192" width="96" height="64" fill="none" stroke="${W}" stroke-width="10" stroke-linejoin="round" style="${T(3, 0, 0.45)}"/>`);
  }),

  deckcraft: (c) => make([0.4, 0.4, 0.4, 0.4], c, ({ T, svg }) => {
    svg(fillRect("f", 104, 116, 304, 208, 28, SOFT, T(1, 0.25, 0.15)));
    svg(drawRect(104, 116, 304, 208, 28, 26, T(1, 0, 0.38)));
    [[160, 246, 46], [237, 206, 86], [314, 164, 128]].forEach(([x, y, h], i) => svg(fillRect("gb", x, y, 38, h, 8, W, T(2, i * 0.08, 0.24))));
    svg(draw("M256 324 V376", 26, T(3, 0, 0.14)));
    svg(draw("M256 376 L206 414", 26, T(3, 0.14, 0.2)));
    svg(draw("M256 376 L306 414", 26, T(3, 0.14, 0.2)));
  }),

  pdfcraft: (c) => make([0.4, 0.4, 0.35, 0.45], c, ({ T, svg, css }) => {
    css(`#rd-splash .fold{transform-origin:right top;transform:scale(0);animation:rdGrow var(--d) ${E_OUT} var(--t) forwards}
#rd-splash .stamp{opacity:0;transform:scale(1.5);animation:rdStamp var(--d) ${E_OUT} var(--t) forwards}
@keyframes rdStamp{to{opacity:1;transform:none}}`);
    svg(`<path class="f" d="${PAGE}" fill="${SOFT}" style="${T(1, 0.25, 0.15)}"/>`);
    svg(draw(PAGE, 26, T(1, 0, 0.38)));
    svg(`<path class="fold" d="M300 108 V184 H376" fill="rgba(255,255,255,.4)" ${st(26)} stroke-linejoin="round" style="${T(2, 0, 0.35)}"/>`);
    svg(`<g class="stamp" style="${T(3, 0, 0.3)}"><rect x="176" y="296" width="160" height="72" rx="16" fill="${W}"/><text x="256" y="348" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="46" fill="${c}">PDF</text></g>`);
  }),

  imagetopdf: (c) => make([0.4, 0.4, 0.45, 0.35], c, ({ T, svg, css }) => {
    css(`#rd-splash .fold{transform-origin:right top;transform:scale(0);animation:rdGrow var(--d) ${E_OUT} var(--t) forwards}`);
    svg(`<path class="f" d="${PAGE}" fill="${SOFT}" style="${T(1, 0.25, 0.15)}"/>`);
    svg(draw(PAGE, 26, T(1, 0, 0.38)));
    [200, 264, 328].forEach((y, i) => svg(fillRect("sl", 176, y, 160, 52, 12, "rgba(255,255,255,.55)", `${T(2, i * 0.1, 0.25)};--dx:${i % 2 ? -90 : 90}px;--dy:0px`)));
    svg(`<path class="fold" d="M300 108 V184 H376" fill="rgba(255,255,255,.4)" ${st(26)} stroke-linejoin="round" style="${T(3, 0, 0.3)}"/>`);
    [200, 264, 328].forEach((y, i) => svg(fillRect("f", 176, y, 160, 52, 12, W, T(3, 0.05 + i * 0.05, 0.2))));
  }),

  compressor: (c) => make([0.4, 0.4, 0.35, 0.45], c, ({ T, svg, css }) => {
    css(`#rd-splash .sq{transform:scaleY(1.7);animation:rdGrow var(--d) ${E_OUT} var(--t) forwards}`);
    svg(`<g class="sq" style="${T(3, 0, 0.42)}">${fillRect("f", 136, 200, 240, 112, 24, SOFT, T(1, 0.25, 0.15))}${drawRect(136, 200, 240, 112, 24, 26, T(1, 0, 0.38))}</g>`);
    svg(draw("M256 84 V160 M214 120 L256 162 L298 120", 26, T(2, 0, 0.32)));
    svg(draw("M256 428 V352 M214 392 L256 350 L298 392", 26, T(2, 0, 0.32)));
  }),

  moodboard: (c) => make([0.4, 0.4, 0.45, 0.35], c, ({ T, svg }) => {
    svg(fillRect("f", 120, 120, 128, 272, 26, SOFT, T(1, 0.2, 0.2)));
    svg(drawRect(120, 120, 128, 272, 26, 22, T(1, 0, 0.38)));
    svg(fillRect("sl", 276, 120, 116, 116, 26, W, `${T(2, 0, 0.3)};--dx:60px;--dy:-30px`));
    svg(`<g class="sl" style="${T(2, 0.1, 0.32)};--dx:60px;--dy:40px">${fillRect("", 276, 264, 116, 128, 26, SOFT, "", st(26))}</g>`);
    svg(draw("M146 352 L180 300 L204 328 L222 308", 26, T(3, 0, 0.28)));
    svg(`<circle class="p" cx="184" cy="200" r="18" fill="${W}" style="${T(3, 0.1, 0.25)}"/>`);
  }),

  framegrabber: (c) => make([0.4, 0.4, 0.4, 0.4], c, ({ T, svg }) => {
    svg(`<rect class="f" x="96" y="150" width="320" height="212" rx="28" fill="${SOFT}" style="${T(1, 0.2, 0.2)}"/>`);
    svg(drawRect(96, 150, 320, 212, 28, 22, T(1, 0, 0.38)));
    svg(`<g class="sl" style="${T(2, 0, 0.36)};--dx:-90px;--dy:0px">${[136, 196, 256, 316, 376].map((x) => `<rect x="${x - 13}" y="170" width="26" height="18" rx="5" fill="${W}" opacity=".85"/><rect x="${x - 13}" y="324" width="26" height="18" rx="5" fill="${W}" opacity=".85"/>`).join("")}</g>`);
    [118, 342].forEach((x, i) => svg(fillRect("f", x, 206, 52, 100, 10, "rgba(255,255,255,.35)", T(2, 0.1 + i * 0.08, 0.2))));
    svg(fillRect("p", 190, 200, 132, 112, 14, W, T(3, 0, 0.32)));
  }),

  // A capital A is drawn, then the magnifier comes in over it and settles.
  fontfinder: (c) => make([0.4, 0.45, 0.4, 0.35], c, ({ T, svg }) => {
    svg(`<path class="d" pathLength="1" stroke="${INK}" stroke-width="30" style="${T(1, 0, 0.42)}" d="M128 378 L214 136 H246 L332 378"/>`);
    svg(`<path class="d" pathLength="1" stroke="${INK}" stroke-width="30" style="${T(2, 0, 0.2)}" d="M164 292 H296"/>`);
    svg(`<g class="sl" style="${T(2, 0.1, 0.3)};--dx:60px;--dy:60px"><circle cx="334" cy="318" r="64" fill="#efe6d3" stroke="${INK}" stroke-width="26"/><path d="M380 364 L414 398" stroke="${INK}" stroke-width="30" stroke-linecap="round"/></g>`);
    svg(`<circle class="p" cx="334" cy="318" r="22" fill="${INK}" opacity=".18" style="${T(3, 0, 0.3)}"/>`);
  }),

  // The red screen pops in, play turns into place, and the link badge lands on its corner.
  videolinks: (c) => make([0.4, 0.4, 0.4, 0.4], c, ({ T, svg }) => {
    svg(fillRect("p", 104, 146, 280, 200, 52, "#ff4b3e", T(1, 0, 0.36)));
    svg(`<path class="rot" d="M222 204 L296 246 L222 288 Z" fill="${W}" style="${T(2, 0, 0.32)}"/>`);
    svg(`<g class="p" style="${T(3, 0, 0.34)}"><circle cx="364" cy="352" r="66" fill="#24262f" stroke="${W}" stroke-width="14"/><path d="M344.2 371.8 L359.8 356.2 M368.2 347.8 L383.8 332.2" stroke="${W}" stroke-width="30" stroke-linecap="round" fill="none"/><path d="M344.2 371.8 L359.8 356.2 M368.2 347.8 L383.8 332.2" stroke="#24262f" stroke-width="7" stroke-linecap="round" fill="none"/></g>`);
  }),

  // One arrow runs right, the other runs back: a file goes in and comes out as another.
  fileconverter: (c) => make([0.4, 0.4, 0.4, 0.4], c, ({ T, svg }) => {
    svg(`<path class="d" pathLength="1" stroke="${INK}" stroke-width="30" style="${T(1, 0, 0.38)}" d="M140 204 H352 M306 158 L352 204 L306 250"/>`);
    svg(`<path class="d" pathLength="1" stroke="${INK}" stroke-width="30" opacity=".55" style="${T(2, 0, 0.38)}" d="M372 308 H160 M206 262 L160 308 L206 354"/>`);
    svg(`<circle class="p" cx="256" cy="256" r="16" fill="${INK}" style="${T(3, 0, 0.3)}"/>`);
  }),

  // The frame is drawn, the small picture lands in its corner, the arrow pulls it out to full size and a spark lights.
  upscaler: (c) => make([0.4, 0.4, 0.4, 0.4], c, ({ T, svg }) => {
    svg(`<rect class="f" x="112" y="112" width="288" height="288" rx="36" fill="${SOFT}" style="${T(1, 0.2, 0.2)}"/>`);
    svg(drawRect(112, 112, 288, 288, 36, 26, T(1, 0, 0.38)));
    svg(fillRect("p", 112, 272, 128, 128, 24, W, T(2, 0, 0.3)));
    svg(draw("M210 302 L344 168 M272 168 H344 V240", 30, T(2, 0.08, 0.3)));
    svg(`<path class="rot" d="M176 136 C181 166 186 171 216 176 C186 181 181 186 176 216 C171 186 166 181 136 176 C166 171 171 166 176 136 Z" fill="${W}" style="${T(3, 0, 0.32)}"/>`);
  }),

  // The book opens page by page, its lines are written, and the ribbon drops in.
  designguide: (c) => make([0.4, 0.4, 0.45, 0.35], c, ({ T, svg }) => {
    svg(`<path class="f" d="M256 176 C214 146 158 140 108 152 V362 C158 350 214 356 256 386 Z" fill="${SOFT}" style="${T(1, 0.2, 0.2)}"/>`);
    svg(draw("M256 176 C214 146 158 140 108 152 V362 C158 350 214 356 256 386 Z", 26, T(1, 0, 0.38)));
    svg(`<path class="sc" d="M256 176 C298 146 354 140 404 152 V362 C354 350 298 356 256 386 Z" fill="${W}" stroke="${W}" stroke-width="26" stroke-linejoin="round" style="${T(2, 0, 0.3)}"/>`);
    svg(draw("M150 214 C180 208 206 210 226 218 M150 262 C180 256 206 258 226 266 M150 310 C180 304 206 306 226 314", 14, T(2, 0.1, 0.34), 'opacity=".8"'));
    svg(`<path class="sl" d="M330 146 V214 L350 198 L370 214 V146" fill="#e8a3cc" style="${T(3, 0, 0.3)};--dx:0px;--dy:-40px"/>`);
  }),

  // The motion path draws on, then the keyframes and the travelling ball land on it.
  effectcraft: (c) => make([0.4, 0.45, 0.4, 0.35], c, ({ T, svg }) => {
    svg(draw("M136 372 C196 372 214 236 274 214 C328 194 348 170 372 140", 14, T(1, 0, 0.42), 'opacity=".75"'));
    svg(fillRect("p", 112, 348, 48, 48, 8, W, T(2, 0, 0.28), 'transform="rotate(45 136 372)"'));
    svg(fillRect("p", 250, 190, 48, 48, 8, SOFT, T(2, 0.1, 0.28), `transform="rotate(45 274 214)" ${st(14)}`));
    svg(`<circle class="p" cx="372" cy="140" r="38" fill="${W}" style="${T(3, 0, 0.35)}"/>`);
  }),

  // The screen is drawn, a panel and a frame are laid in, its handles snap on and the pointer slides in to pick it.
  figcraft: (c) => make([0.4, 0.4, 0.4, 0.4], c, ({ T, svg }) => {
    svg(fillRect("f", 104, 120, 304, 248, 30, SOFT, T(1, 0.2, 0.2)));
    svg(drawRect(104, 120, 304, 248, 30, 20, T(1, 0, 0.38)));
    svg(draw("M104 178 H408", 14, T(1, 0.14, 0.26), 'opacity=".6"'));
    svg(fillRect("p", 140, 214, 62, 118, 12, W, T(2, 0, 0.26), 'opacity=".55"'));
    svg(drawRect(232, 214, 140, 80, 12, 14, T(2, 0.08, 0.32)));
    [[220, 202], [360, 282]].forEach(([x, y], i) => svg(fillRect("p", x, y, 24, 24, 5, W, T(3, i * 0.06, 0.22))));
    svg(`<path class="sl" d="M314 290 L314 412 L346 380 L372 432 L394 422 L368 370 L412 370 Z" fill="${W}" stroke="${c}" stroke-width="10" stroke-linejoin="round" style="${T(3, 0.08, 0.32)};--dx:46px;--dy:46px"/>`);
  }),

  // A curve is drawn, its handles reach out, and the anchor points snap on.
  vectorcraft: (c) => make([0.4, 0.45, 0.4, 0.35], c, ({ T, svg }) => {
    svg(draw("M136 368 C176 176 336 176 376 368", 26, T(1, 0, 0.42)));
    svg(draw("M136 368 L196 176 M376 368 L316 176", 14, T(2, 0, 0.3), 'opacity=".6"'));
    [196, 316].forEach((x, i) => svg(`<circle class="p" cx="${x}" cy="176" r="22" fill="${W}" style="${T(2, 0.08 + i * 0.06, 0.25)}"/>`));
    [108, 348].forEach((x, i) => svg(fillRect("p", x, 340, 56, 56, 10, W, T(3, i * 0.08, 0.26))));
  }),

  colourstudio: (c) => make([0.4, 0.6, 0.3, 0.3], c, ({ T, svg, css }) => {
    css(`#rd-splash .turn{transform:rotate(-60deg);animation:rdGrow var(--d) ${E_OUT} var(--t) forwards}`);
    svg(`<g class="turn" style="${T(3, 0, 0.3)}">${WHEEL.map((col, i) => `<path class="p" d="${segment(i)}" fill="${col}" style="${T(1, i * 0.08, 0.2)}"/>`).join("")}</g>`);
    svg(`<circle class="p" cx="256" cy="256" r="40" fill="${W}" style="${T(2, 0, 0.3)}"/>`);
  }),
};

/** Tiles whose own colour makes a poor progress line (graphite, cream, bright yellow) use a stronger colour from their mark. */
const ACCENT = { colourstudio: "#7c6cf2", videolinks: "#ff4b3e", fontfinder: "#b08d4f", fileconverter: "#d49a00" };

/** Shared animation classes (scene-specific ones are added per app by loaderParts()). */
export const loaderCss = `
#rd-splash .tile{position:relative;width:116px;height:116px;animation:rdRise .6s ${E_OUT} both}
@keyframes rdRise{from{opacity:0;transform:translateY(12px) scale(.94)}}
#rd-splash .ld{width:116px;height:116px;display:block;overflow:visible;filter:drop-shadow(0 14px 30px var(--sh))}
#rd-splash .ld *{transform-box:fill-box;transform-origin:center}
#rd-splash .tb{clip-path:circle(0% at 50% 50%);animation:rdOpen var(--d) ${E_IO} var(--t) forwards}
@keyframes rdOpen{to{clip-path:circle(75% at 50% 50%)}}
#rd-splash .d{fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;animation:rdDraw var(--d) ${E_STD} var(--t) forwards}
#rd-splash .f{opacity:0;animation:rdF var(--d) ${E_STD} var(--t) forwards}
#rd-splash .p{opacity:0;transform:scale(.6);animation:rdPop var(--d) ${E_OUT} var(--t) forwards}
#rd-splash .sc{opacity:0;transform:scale(.85);animation:rdPop var(--d) ${E_OUT} var(--t) forwards}
#rd-splash .gx{transform:scaleX(0);transform-origin:left center;animation:rdGrow var(--d) ${E_OUT} var(--t) forwards}
#rd-splash .gb{transform:scaleY(0);transform-origin:center bottom;animation:rdGrow var(--d) ${E_OUT} var(--t) forwards}
#rd-splash .sl{animation:rdSl var(--d) ${E_OUT} var(--t) both}
#rd-splash .rot{opacity:0;transform:rotate(-90deg) scale(.8);animation:rdPop var(--d) ${E_OUT} var(--t) forwards}
@keyframes rdDraw{to{stroke-dashoffset:0}}
@keyframes rdF{to{opacity:1}}
@keyframes rdPop{to{opacity:1;transform:none}}
@keyframes rdGrow{to{transform:none}}
@keyframes rdSl{from{opacity:0;transform:translate(var(--dx,0),var(--dy,0))}to{opacity:1;transform:none}}
@keyframes rdBlink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){
#rd-splash .tile,#rd-splash .tile *,#rd-splash .nm,#rd-splash .nm *{animation:none!important}
#rd-splash .tile *{opacity:1!important;transform:none!important;stroke-dashoffset:0!important;clip-path:none!important}
#rd-splash .nm .cr{display:none!important}
#rd-splash .nm .t{clip-path:none!important}}
`;

/** Everything one app needs: the tile, the name markup (if the scene animates it) and the scene's own CSS. */
export function loaderParts(slug, name) {
  const route = JSON.parse(readFileSync("src/brand.json", "utf8"))[slug].route;
  const tile = readFileSync(`public/icons/${route}.svg`, "utf8").match(/<rect[^>]*fill="(#[0-9a-fA-F]{6})"/)[1];
  const s = SCENES[slug](tile, name);
  return {
    color: ACCENT[slug] ?? tile,
    tile: `<div class="tile"><svg class="ld" viewBox="0 0 512 512" aria-hidden="true">${s.svg}</svg></div>`,
    name: s.name,
    css: s.css,
  };
}
