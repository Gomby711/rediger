// One loading animation per app, each acting out that app's job. All are exactly 1.4 seconds and are built from
// consecutive "beats": a beat starts only when the previous one has finished, so nothing runs on top of anything else.
// The scheduler refuses to build a scene whose animations leave their beat or whose beats do not add up to 1.4 s.
//
//   CAD            hairline trace      Photo Editor   darkroom develop    Video Editor   shutter iris
//   Image Editor   ink bloom           Documents      typeset             Page Layout    blueprint grid
//   Audio Editor   playhead sweep      PDF Editor     stack and fold      Presentations  projector light leak
//   Spreadsheets   numbers flying into cells
import { readFileSync } from "node:fs";

export const LOADER_MS = 1400;

const W = "#fff";
const SOFT = "rgba(255,255,255,.16)";
const r3 = (n) => n.toFixed(3);

/** Build a scene from beat lengths. build() receives T/T2 (timing for beat i) and the three output sinks. */
function make(durs, color, build) {
  const starts = [];
  let sum = 0;
  for (const d of durs) { starts.push(sum); sum += d; }
  if (Math.abs(sum - LOADER_MS / 1000) > 1e-6) throw new Error(`scene lasts ${sum}s, expected ${LOADER_MS / 1000}s`);
  const out = { svg: [], fx: [], css: [], svgAttr: "", name: null };
  const at = (i, t, d) => {
    if (t < -1e-9 || t + d > durs[i] + 1e-9) throw new Error(`animation leaves beat ${i}: starts ${t}s, lasts ${d}s, beat is ${durs[i]}s`);
    return starts[i] + t;
  };
  const T = (i, t, d) => `--t:${r3(at(i, t, d))}s;--d:${d}s`;
  const T2 = (i, t, d) => `--t2:${r3(at(i, t, d))}s;--d2:${d}s`;
  build({ T, T2, color, svg: (s) => out.svg.push(s), fx: (s) => out.fx.push(s), css: (s) => out.css.push(s), set: (k, v) => { out[k] = v; } });
  return { svg: out.svg.join(""), fx: out.fx.join(""), css: out.css.join(""), svgAttr: out.svgAttr, name: out.name };
}

const st = (w) => `stroke="${W}" stroke-width="${w}"`;
const draw = (d, w, t, extra = "") => `<path class="d" pathLength="1" ${st(w)} style="${t}" d="${d}" ${extra}/>`;
const rect = (cls, x, y, w, h, r, t, fill = "none", sw = 0) =>
  `<rect class="${cls}" ${cls === "d" ? 'pathLength="1"' : ""} x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${sw ? st(sw) : ""} style="${t}"/>`;

const PAGE = "M176 108 H300 L376 184 V380 a28 28 0 0 1 -28 28 H176 a28 28 0 0 1 -28 -28 V136 a28 28 0 0 1 28 -28 Z";

const SCENES = {
  // CAD: hairlines trace the outline and the guides, the tile fills, then the drawing is traced and dimensioned.
  cadcraft: (c) => make([0.5, 0.35, 0.3, 0.25], c, ({ T, T2, svg, fx, css }) => {
    css(`.gl{position:absolute;background:var(--c);opacity:0;animation:rdGl var(--d) cubic-bezier(.16,1,.3,1) var(--t) forwards,rdOut var(--d2) ease var(--t2) forwards}
.gl.h{left:-60vw;width:120vw;top:0;height:1px;transform:scaleX(0)}.gl.v{top:-60vh;height:120vh;left:0;width:1px;transform:scaleY(0)}
@keyframes rdGl{to{transform:none;opacity:.5}}`);
    fx(`<i class="gl h" style="${T(0, 0, 0.5)};${T2(1, 0, 0.35)}"></i><i class="gl v" style="${T(0, 0, 0.5)};${T2(1, 0, 0.35)}"></i>`);
    svg(`<rect class="f" width="512" height="512" rx="116" fill="${c}" style="${T(1, 0, 0.35)}"/>`);
    svg(`<rect class="d xo" pathLength="1" x="3" y="3" width="506" height="506" rx="113" fill="none" ${st(6)} opacity=".9" style="${T(0, 0, 0.5)};${T2(1, 0, 0.35)}"/>`);
    svg(`<path class="f" d="M148 376 V144 L376 376 Z" fill="${SOFT}" style="${T(2, 0.2, 0.1)}"/>`);
    svg(draw("M148 376 V144 L376 376 Z", 26, T(2, 0, 0.3)));
    svg(draw("M148 322 H202 V376", 16, T(3, 0, 0.07)));
    svg(draw("M304 376 A72 72 0 0 1 324 326", 16, T(3, 0.07, 0.07)));
    svg(draw("M104 156 V364", 14, T(3, 0.14, 0.06), 'opacity=".8"'));
    svg(draw("M88 156 H120", 14, T(3, 0.17, 0.04), 'opacity=".8"'));
    svg(draw("M88 364 H120", 14, T(3, 0.2, 0.04), 'opacity=".8"'));
  }),

  // Photos: the print starts as dark paper, comes up out of the dark, then the light rays snap out.
  lightcraft: (c) => make([0.3, 0.7, 0.4], c, ({ T, T2, svg, fx, css }) => {
    css(`.dkr{position:fixed;inset:0;z-index:-1;background:#000;opacity:0;animation:rdDkIn var(--d) ease var(--t) forwards,rdOut var(--d2) ease-in var(--t2) forwards}
@keyframes rdDkIn{to{opacity:.7}}
.foc{opacity:.2;filter:blur(9px);animation:rdFocus var(--d) ease-in var(--t) forwards}
@keyframes rdFocus{to{opacity:1;filter:blur(0)}}
.dk{animation:rdOut var(--d) ease-in var(--t) forwards}`);
    fx(`<i class="dkr" style="${T(0, 0, 0.3)};${T2(1, 0, 0.7)}"></i>`);
    svg(`<rect width="512" height="512" rx="116" fill="${c}"/>`);
    svg(`<g class="foc" style="${T(1, 0, 0.7)}"><circle cx="256" cy="256" r="86" fill="none" ${st(26)}/><path d="M256 170 A86 86 0 0 0 256 342 Z" fill="${W}"/></g>`);
    svg(`<rect class="dk" width="512" height="512" rx="116" fill="#000" opacity=".92" style="${T(1, 0, 0.7)}"/>`);
    rays(256, 256, 128, 160, 8).forEach((d, i) => svg(draw(d, 22, T(2, i * 0.03, 0.13))));
  }),

  // Video: the aperture opens onto the frame, then the timeline is scrubbed.
  filmcraft: (c) => make([0.55, 0.4, 0.45], c, ({ T, svg, fx, css, set }) => {
    css(`.ld.iris{clip-path:circle(0% at 50% 50%);animation:rdIris var(--d) cubic-bezier(.4,0,.2,1) var(--t) forwards}
@keyframes rdIris{to{clip-path:circle(75% at 50% 50%)}}
.bl{position:absolute;left:-1px;top:-72px;width:2px;height:72px;background:linear-gradient(var(--c),transparent);transform-origin:50% 100%;opacity:0;animation:rdBl var(--d) ease-out var(--t) forwards}
@keyframes rdBl{0%{opacity:0;transform:rotate(var(--r)) scaleY(.2)}30%{opacity:.8}100%{opacity:0;transform:rotate(calc(var(--r) + 40deg)) scaleY(1.7)}}`);
    set("svgAttr", `class="ld iris" style="${T(0, 0, 0.55)}"`);
    for (let i = 0; i < 6; i++) fx(`<i class="bl" style="--r:${i * 60}deg;${T(0, 0, 0.55)}"></i>`);
    svg(`<rect width="512" height="512" rx="116" fill="${c}"/>`);
    svg(rect("f", 104, 124, 304, 204, 32, T(1, 0.2, 0.2), SOFT));
    svg(rect("d", 104, 124, 304, 204, 32, T(1, 0, 0.28), "none", 26));
    svg(`<path class="p" d="M226 188 V264 L294 226 Z" fill="${W}" stroke="${W}" stroke-width="14" stroke-linejoin="round" style="${T(1, 0.28, 0.12)}"/>`);
    svg(`<path class="gx" d="M104 394 H408" stroke="${W}" stroke-width="16" stroke-linecap="round" opacity=".4" style="${T(2, 0, 0.2)}"/>`);
    svg(`<path class="gx" d="M104 394 H238" stroke="${W}" stroke-width="16" stroke-linecap="round" style="${T(2, 0.12, 0.2)}"/>`);
    svg(`<circle class="p" cx="238" cy="394" r="20" fill="${W}" style="${T(2, 0.3, 0.15)}"/>`);
  }),

  // Painting: an ink drop blooms across the screen, soaks into the tile, and the picture is painted in.
  photocraft: (c) => make([0.55, 0.35, 0.5], c, ({ T, T2, svg, fx, css }) => {
    css(`.bk{position:absolute;width:120px;height:120px;border-radius:50%;background:var(--c);opacity:0;transform:scale(0);animation:rdBloom var(--d) cubic-bezier(.16,1,.3,1) var(--t) forwards,rdBloomOut var(--d2) ease-in var(--t2) forwards}
@keyframes rdBloom{to{opacity:.3;transform:scale(var(--s))}}
@keyframes rdBloomOut{to{opacity:0;transform:scale(1)}}`);
    [[14, -60, -60, 0, 0.55], [10, -48, -72, 0.05, 0.5], [7, -72, -50, 0.1, 0.45]].forEach(([s, x, y, t, d]) =>
      fx(`<i class="bk" style="--s:${s};left:${x}px;top:${y}px;${T(0, t, d)};${T2(1, 0, 0.35)}"></i>`));
    svg(`<rect class="f" width="512" height="512" rx="116" fill="${c}" style="${T(1, 0, 0.35)}"/>`);
    svg(`<rect class="d" pathLength="1" x="176" y="112" width="208" height="160" rx="26" fill="none" ${st(18)} opacity=".5" style="${T(2, 0, 0.2)}"/>`);
    svg(rect("f", 128, 172, 256, 200, 30, T(2, 0.2, 0.1), SOFT));
    svg(rect("d", 128, 172, 256, 200, 30, T(2, 0.05, 0.2), "none", 26));
    svg(`<circle class="p" cx="196" cy="236" r="20" fill="${W}" style="${T(2, 0.22, 0.1)}"/>`);
    svg(draw("M144 350 L214 282 L268 330 L312 294 L370 350", 26, T(2, 0.28, 0.22)));
  }),

  // Writing: the W is written in one stroke, then the name types itself out with a caret.
  wordcraft: (c, name) => make([0.55, 0.7, 0.15], c, ({ T, svg, css, set }) => {
    const steps = [...name].length;
    css(`.nm{position:relative;display:inline-block}
.nm .t{display:inline-block;clip-path:inset(0 100% 0 0);animation:rdType var(--d) steps(${steps},end) var(--t) forwards}
.nm .cr{position:absolute;left:0;top:.12em;bottom:.12em;width:2px;background:currentColor;opacity:0;animation:rdCaret var(--d) steps(${steps},end) var(--t) forwards,rdBlink .9s steps(2,start) calc(var(--t) + var(--d)) infinite}
@keyframes rdType{to{clip-path:inset(0 0 0 0)}}
@keyframes rdCaret{from{opacity:1;left:0}to{opacity:1;left:100%}}`);
    svg(`<rect width="512" height="512" rx="116" fill="${c}"/>`);
    svg(draw("M110 160 L184 364 L256 214 L328 364 L402 160", 38, T(0, 0, 0.55)));
    set("name", `<span class="t" style="${T(1, 0, 0.7)}">${name}</span><i class="cr" style="${T(1, 0, 0.7)}"></i>`);
  }),

  // Layout: page guides snap in across the screen, the page frames lock to them, then the text columns fill.
  designcraft: (c) => make([0.5, 0.5, 0.4], c, ({ T, T2, svg, fx, css }) => {
    css(`.gv,.gh{position:absolute;background:var(--c);opacity:0;animation:rdG2 var(--d) cubic-bezier(.16,1,.3,1) var(--t) forwards,rdG2Out var(--d2) ease var(--t2) forwards}
.gv{top:-60vh;height:120vh;width:1px;transform:scaleY(0)}.gh{left:-60vw;width:120vw;height:1px;transform:scaleX(0)}
@keyframes rdG2{to{transform:none;opacity:.35}}@keyframes rdG2Out{to{opacity:.07}}`);
    [-40, -14, 14, 40].forEach((x, i) => fx(`<i class="gv" style="left:${x}px;${T(0, i * 0.033, 0.3)};${T2(2, 0, 0.4)}"></i>`));
    [-40, 0, 40].forEach((y, i) => fx(`<i class="gh" style="top:${y}px;${T(0, (i + 4) * 0.033, 0.3)};${T2(2, 0, 0.4)}"></i>`));
    svg(`<rect width="512" height="512" rx="116" fill="${c}"/>`);
    svg(rect("f", 140, 112, 232, 288, 28, T(1, 0.2, 0.1), SOFT));
    svg(rect("d", 140, 112, 232, 288, 28, T(1, 0, 0.28), "none", 26));
    svg(rect("gx", 176, 150, 124, 24, 12, T(1, 0.28, 0.12), W));
    svg(rect("f", 176, 198, 160, 82, 14, T(1, 0.38, 0.12), "rgba(255,255,255,.42)"));
    ["M176 314 H246", "M176 346 H246", "M176 378 H226", "M274 314 H336", "M274 346 H336", "M274 378 H316"].forEach((d, i) => svg(draw(d, 14, T(2, i * 0.04, 0.15))));
  }),

  // Audio: the waveform rises, a playhead sweeps the whole screen, then the meters peak once.
  soundcraft: (c) => make([0.3, 0.8, 0.3], c, ({ T, svg, fx, css }) => {
    css(`.ph{position:absolute;top:-76px;height:152px;width:2px;background:linear-gradient(transparent,var(--c),transparent);left:-60vw;opacity:0;animation:rdPh var(--d) linear var(--t) forwards}
.tl{position:absolute;left:-60vw;width:120vw;top:0;height:1px;background:var(--c);opacity:0;animation:rdTl var(--d) ease var(--t) forwards}
@keyframes rdPh{0%{opacity:0;left:-60vw}6%{opacity:.95}94%{opacity:.95}100%{opacity:0;left:60vw}}
@keyframes rdTl{0%,100%{opacity:0}15%,85%{opacity:.22}}
.pk{animation:rdPk var(--d) ease-out var(--t) both}@keyframes rdPk{50%{transform:scaleY(1.14)}}`);
    fx(`<i class="tl" style="${T(1, 0, 0.8)}"></i><i class="ph" style="${T(1, 0, 0.8)}"></i>`);
    svg(`<rect width="512" height="512" rx="116" fill="${c}"/>`);
    ["M112 226 V286", "M170 186 V326", "M228 138 V374", "M286 176 V336", "M344 206 V306", "M402 238 V274"].forEach((d, i) =>
      svg(`<g class="pk" style="${T(2, i * 0.03, 0.15)}"><path class="gy" d="${d}" stroke="${W}" stroke-width="30" stroke-linecap="round" style="${T(0, i * 0.02, 0.2)}"/></g>`));
  }),

  // PDF: pages stack up, the top page is drawn and its corner folded, then it is stamped.
  pdfcraft: (c) => make([0.45, 0.45, 0.5], c, ({ T, svg, css }) => {
    css(`.pg{opacity:0;animation:rdPg var(--d) cubic-bezier(.16,1,.3,1) var(--t) forwards}
@keyframes rdPg{from{opacity:0;transform:translateY(26px) rotate(0)}to{opacity:.55;transform:rotate(var(--r))}}
.sk{opacity:0;animation:rdSk var(--d) cubic-bezier(.34,1.56,.64,1) var(--t) forwards}
@keyframes rdSk{from{opacity:0;transform:scale(1.6)}to{opacity:1;transform:none}}`);
    svg(`<rect width="512" height="512" rx="116" fill="${c}"/>`);
    svg(`<g class="pg" style="--r:-7deg;${T(0, 0, 0.3)}"><path d="${PAGE}" fill="${SOFT}" ${st(18)}/></g>`);
    svg(`<g class="pg" style="--r:6deg;${T(0, 0.1, 0.3)}"><path d="${PAGE}" fill="${SOFT}" ${st(18)}/></g>`);
    svg(`<path class="f" d="${PAGE}" fill="${SOFT}" style="${T(1, 0.2, 0.1)}"/>`);
    svg(draw(PAGE, 26, T(1, 0, 0.28)));
    svg(draw("M300 108 V184 H376", 20, T(1, 0.28, 0.15)));
    svg(`<rect class="sk" x="176" y="296" width="160" height="72" rx="16" fill="${W}" style="${T(2, 0, 0.25)}"/>`);
    svg(`<text class="f" x="256" y="348" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="46" fill="${c}" style="${T(2, 0.25, 0.15)}">PDF</text>`);
  }),

  // Presenting: the slide is drawn, a projector beam sweeps across it once, then the chart builds.
  deckcraft: (c) => make([0.5, 0.5, 0.4], c, ({ T, svg, fx, css }) => {
    css(`.lk{position:absolute;top:-80vh;height:160vh;left:-50vw;width:45vw;background:linear-gradient(90deg,transparent,rgba(255,226,170,.3),transparent);opacity:0;animation:rdLk var(--d) ease-in-out var(--t) forwards}
@keyframes rdLk{0%{opacity:0;transform:translateX(0) skewX(-16deg)}15%{opacity:1}85%{opacity:1}100%{opacity:0;transform:translateX(200vw) skewX(-16deg)}}`);
    fx(`<i class="lk" style="${T(1, 0, 0.5)}"></i>`);
    svg(`<rect width="512" height="512" rx="116" fill="${c}"/>`);
    svg(rect("f", 104, 116, 304, 208, 28, T(0, 0.3, 0.2), SOFT));
    svg(rect("d", 104, 116, 304, 208, 28, T(0, 0, 0.4), "none", 26));
    [[160, 246, 46], [237, 206, 86], [314, 164, 128]].forEach(([x, y, h], i) =>
      svg(`<rect class="gb" x="${x}" y="${y}" width="38" height="${h}" rx="8" fill="${W}" style="${T(2, i * 0.05, 0.15)}"/>`));
    svg(draw("M256 324 V376", 22, T(2, 0.25, 0.06)));
    svg(draw("M256 376 L206 414", 22, T(2, 0.3, 0.07)));
    svg(draw("M256 376 L306 414", 22, T(2, 0.32, 0.07)));
  }),

  // Spreadsheet: the grid is ruled, six numbers fly in and land in their cells one after another, the total row fills.
  gridcraft: (c) => make([0.45, 0.72, 0.23], c, ({ T, svg, css }) => {
    css(`.fl{opacity:0;animation:rdFl var(--d) cubic-bezier(.16,1,.3,1) var(--t) forwards}
@keyframes rdFl{from{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.5)}30%{opacity:1}to{opacity:1;transform:none}}`);
    svg(`<rect width="512" height="512" rx="116" fill="${c}"/>`);
    svg(rect("f", 112, 128, 288, 256, 30, T(0, 0.2, 0.1), SOFT));
    svg(rect("d", 112, 128, 288, 256, 30, T(0, 0, 0.25), "none", 26));
    ["M208 190 V384", "M304 190 V384", "M112 256 H400", "M112 320 H400"].forEach((d, i) => svg(draw(d, 14, T(0, 0.22 + i * 0.04, 0.1), 'opacity=".85"')));
    const cells = [[0, 0, -240, -180], [1, 1, 220, -160], [2, 0, 260, 60], [0, 2, -260, 140], [2, 2, 180, 240], [1, 2, -40, -260]];
    cells.forEach(([col, row, dx, dy], i) =>
      svg(`<rect class="fl" x="${[120, 216, 312][col]}" y="${[198, 264, 328][row]}" width="80" height="48" rx="8" fill="rgba(255,255,255,.3)" style="--dx:${dx}px;--dy:${dy}px;${T(1, i * 0.12, 0.12)}"/>`));
    svg(`<path class="gx" d="M112 190 V158 a30 30 0 0 1 30-30 H370 a30 30 0 0 1 30 30 V190 Z" fill="${W}" style="${T(2, 0, 0.2)}"/>`);
  }),
};

function rays(cx, cy, r1, r2, n) {
  return Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2 - Math.PI / 2;
    const p = (r) => `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
    return `M${p(r1)} L${p(r2)}`;
  });
}

/** Shared animation classes. Scene-specific styles are added per app by loaderParts(). */
export const loaderCss = `
#rd-splash .tile{position:relative;width:104px;height:104px}
#rd-splash .fx{position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none}
#rd-splash .ld{width:104px;height:104px;display:block;overflow:visible;filter:drop-shadow(0 12px 28px rgba(0,0,0,.4))}
#rd-splash .ld *{transform-box:fill-box;transform-origin:center}
#rd-splash .d{fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;animation:rdDraw var(--d,.5s) cubic-bezier(.4,0,.2,1) var(--t,0s) forwards}
#rd-splash .d.xo{animation:rdDraw var(--d,.5s) cubic-bezier(.4,0,.2,1) var(--t,0s) forwards,rdOut var(--d2,.3s) ease var(--t2,99s) forwards}
#rd-splash .p{opacity:0;transform:scale(.55);animation:rdPop var(--d,.4s) cubic-bezier(.34,1.56,.64,1) var(--t,0s) forwards}
#rd-splash .f{opacity:0;animation:rdF var(--d,.35s) ease var(--t,0s) forwards}
#rd-splash .gx{transform:scaleX(0);transform-origin:left center;animation:rdGrow var(--d,.45s) cubic-bezier(.16,1,.3,1) var(--t,0s) forwards}
#rd-splash .gy{transform:scaleY(0);animation:rdGrow var(--d,.5s) cubic-bezier(.16,1,.3,1) var(--t,0s) forwards}
#rd-splash .gb{transform:scaleY(0);transform-origin:center bottom;animation:rdGrow var(--d,.5s) cubic-bezier(.16,1,.3,1) var(--t,0s) forwards}
@keyframes rdDraw{to{stroke-dashoffset:0}}
@keyframes rdPop{to{opacity:1;transform:none}}
@keyframes rdF{to{opacity:1}}
@keyframes rdGrow{to{transform:none}}
@keyframes rdOut{to{opacity:0}}
@keyframes rdBlink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){
#rd-splash .tile *{animation:none!important;opacity:1!important;transform:none!important;stroke-dashoffset:0!important;filter:none!important}
#rd-splash .ld{clip-path:none!important}
#rd-splash .fx,#rd-splash .dk,#rd-splash .xo,#rd-splash .cr{display:none!important}
#rd-splash .pg{opacity:.55!important;transform:rotate(var(--r))!important}
#rd-splash .nm .t{clip-path:none!important}}
`;

/** Everything one app needs: the tile (with its effects layer), the name markup, and the scene's own CSS. */
export function loaderParts(slug, name) {
  const color = readFileSync(`public/icons/${slug}.svg`, "utf8").match(/<rect[^>]*fill="(#[0-9a-fA-F]{6})"/)[1];
  const s = SCENES[slug](color, name);
  const attr = s.svgAttr || 'class="ld"';
  return {
    tile: `<div class="tile" style="--c:${color}">${s.fx ? `<div class="fx">${s.fx}</div>` : ""}<svg ${attr} viewBox="0 0 512 512" aria-hidden="true">${s.svg}</svg></div>`,
    name: s.name,
    css: s.css,
  };
}
