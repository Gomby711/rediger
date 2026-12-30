// AI Upscaler: open a picture and enlarge it 2× to 8× with Real-ESRGAN, which adds detail rather than
// stretching pixels. The result is drawn tile by tile over the original, then compared with it on a split view.
// Everything runs in this browser; the picture is never uploaded.
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./style.css";
import { icon } from "./icons";
import { canvasFits, currentBackend, load, upscale, warmUp, type Backend, type ModelName } from "./engine";
import { CREATIVE_BYTES, CREATIVE_MAX_PX, GPU_ADVICE, creativeReady, creativeSupported, creativeTiles, loadCreative, type GpuState, type Style as CStyle } from "./creative";

const APP = __APP_NAME__;
const ROUTE = "ai-upscaler";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = <T extends HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!;

// ---------- theme: one light/dark choice shared with the rest of Rédiger ----------
const THEME = "rediger-theme";
function applyTheme(t: string | null) {
  const v = t === "light" || t === "dark" ? t : matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.dataset.theme = v;
}
try { applyTheme(localStorage.getItem(THEME)); } catch { applyTheme(null); }
addEventListener("message", (e) => { if (e.origin === location.origin && e.data?.type === "rediger-theme") applyTheme(e.data.theme); });
addEventListener("storage", (e) => { if (e.key === THEME) applyTheme(e.newValue); });

// ---------- state ----------
type Format = "png" | "jpeg" | "webp";
/** Whether this browser can save WebP (Safari can't: it hands back a PNG instead). */
const WEBP_OK = (() => { try { const c = document.createElement("canvas"); c.width = c.height = 1; return c.toDataURL("image/webp").startsWith("data:image/webp"); } catch { return false; } })();
/** The model: Legacy (small and fast), Ultra (large, clean) or Pro (photo-trained: it cleans compression and draws new detail). */
type Tier = "legacy" | "ultra" | "pro";
/** Precise only enlarges; Creative then redraws the result with the image model. */
type Mode = "precise" | "creative";
const TIERS: Tier[] = ["legacy", "ultra", "pro"];
const SCALES = [2, 4, 8, 16];
const modelFor = (t: Tier): ModelName => (t === "legacy" ? "general" : t === "ultra" ? "plus" : "photo");
/** How every result is checked against the original (back-projection): fully, but only for what is broader than a few
 * of the original's pixels. Shrunk back down, the result keeps the original's soft shading and tones (the natural
 * finish people prefer; checked lightly, smooth areas came out flat and edges looked drawn on), while the original's
 * pixel-level flaws, JPEG blocks and noise in shadows, are left out instead of being copied back in. */
const SETTLE = { f: 1, r: 2 };
/** Fit for web: the longest side of a saved file, in pixels. Wider than a 4K screen; more only makes the file bigger. */
const FIT_MAX = 4000;
const PREFS = "rediger-ai-upscaler";
const prefs = (() => {
  const d = { scale: 4, format: "jpeg" as Format, quality: 92, tier: "pro" as Tier, mode: "precise" as Mode, strength: 100, sharpness: 2, v: 3, tv: 1,
    cstyle: "realistic" as CStyle, creativity: 5, contrast: 5, similarity: 5, fit: false, fv: 1, sv: 1 };
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS) ?? "{}");
    const p = { ...d, ...saved };
    // Settings saved with the old Detail modes carry over: Creative and Ultra to Ultra, Balanced and Texture to Legacy.
    if (saved.v !== 3) {
      p.tier = saved.style === "faithful" || saved.style === "texture" ? "legacy" : "pro";
      p.mode = saved.style === "creative" ? "creative" : "precise";
      delete p.style; p.v = 3;
      if (p.scale === 3) p.scale = 4;
    }
    if (!TIERS.includes(p.tier)) p.tier = "pro";
    // Pro became the default once it was the faster of the two large models: settings saved on Ultra move to it once.
    if (saved.tv !== 1) { if (p.tier === "ultra") p.tier = "pro"; p.tv = 1; }
    if (p.mode !== "creative") p.mode = "precise";
    p.sharpness = Number.isFinite(+p.sharpness) ? Math.min(10, Math.max(0, Math.round(+p.sharpness))) : 5;
    if (!["realistic", "artistic"].includes(p.cstyle)) p.cstyle = "realistic";
    for (const k of ["creativity", "contrast", "similarity"] as const) p[k] = Math.min(10, Math.max(0, Math.round(+p[k]))) || (+p[k] === 0 ? 0 : 5);
    if (!SCALES.includes(p.scale)) p.scale = 4;
    p.quality = Math.min(100, Math.max(50, +p.quality || 100)); p.strength = Math.min(100, Math.max(0, +p.strength || 0));
    // Saving used to default to lossless PNG, which makes a 4× photo 30 to 60 MB: settings from then start on JPEG 92.
    if (saved.fv !== 1) { p.format = "jpeg"; p.quality = 92; p.fv = 1; }
    if (!["png", "jpeg", "webp"].includes(p.format) || (p.format === "webp" && !WEBP_OK)) p.format = "jpeg";
    p.fit = !!p.fit;
    // Sharpness used to start at 5, which looks processed: settings still on that old default move to the gentler 2 once.
    if (saved.sv !== 1) { if (p.sharpness === 5) p.sharpness = 2; p.sv = 1; }
    return p;
  } catch { return d; }
})();
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* storage blocked */ } };

let file: File | null = null;
let srcUrl = "";
let pixels: ImageData | null = null;
let transparent = false;   // whether the open picture has see-through areas
// The most this browser can enlarge the open picture by: 8× and 16× of a big picture are capped at the largest result
// its canvas can hold (Chrome about 268 megapixels, Safari about 16.7) instead of being refused.
let maxScale = 16;
let doneScale = 0;   // the enlargement the result on the canvas actually has
let done = 0;            // the scale of the finished result on the canvas, or 0
let doneKey = "";            // the settings the result on the canvas was made with
let gpuState: GpuState = "ok", creativeCached = false;   // whether Creative can run here (and why not), and whether its model is downloaded
void creativeSupported().then((g) => { gpuState = g; syncAll(); });
void creativeReady().then((ok) => { creativeCached = ok; syncAll(); });
const settingsKey = () => `${prefs.tier}/${prefs.mode}/${prefs.sharpness}${prefs.mode === "creative" ? `/${prefs.cstyle}/${prefs.creativity}/${prefs.contrast}/${prefs.similarity}` : ""}`;
/** Sharpness 0 to 10 as the engine's amount: 5, the default, lifts local contrast by about two thirds. */
const SHARP_PER_STEP = 0.13;
/** Pro's model already draws crisp fine texture of its own, so the same Sharpness step does less there. */
/** Every mode is tuned to match a commercial upscaler's precise result at the default Sharpness (2) with no sharpening
 * of its own, so only steps above the default sharpen (Pro's photo model more gently). */
const sharpAmount = (t: Tier) => Math.max(0, prefs.sharpness - 2) * (t === "pro" ? 0.35 : 1) * SHARP_PER_STEP;
let run: AbortController | null = null;


const HELP = `
  <dialog class="help" aria-labelledby="help-t">
    <div class="help-in">
      <header><h2 id="help-t">How it works</h2><button class="btn btn-outline btn-sm icon-only" data-act="help-close" aria-label="Close">${icon("close")}</button></header>
      <p>Plain enlarging stretches pixels, so a picture gets bigger but blurrier. AI Upscaler uses neural networks trained on millions of photos to draw in the detail a bigger picture should have. Everything runs in this browser on your own graphics card: your picture is never uploaded, and there is nothing to pay.</p>

      <h3>1. Choose an upscaler</h3>
      <div class="mode"><b>Legacy</b><span class="tag">Fastest · true to the original</span>
        <p>A small, quick AI that sharpens edges while keeping the original's texture as it is. A 2000-pixel photo becomes 8000 pixels in a few seconds.</p>
        <p><b>Best for:</b> everyday enlarging, fabric, grain and fine patterns, or when the picture is already good and you just need it bigger.</p>
      </div>
      <div class="mode"><b>Ultra</b><span class="tag">Slower · crisp and clean</span>
        <p>A large enlarging AI. It gives razor-clean edges, smooth skies and skin, and removes JPEG blockiness and noise, then checks its work against the original.</p>
        <p><b>Best for:</b> photos, products, logos and screenshots. <b>Watch out:</b> very fine fabric can come out smoothed; Legacy keeps it.</p>
      </div>
      <div class="mode"><b>Pro</b><span class="tag">Slower · crisp and detailed</span>
        <p>A newer AI trained on real photos with camera noise, lens blur and web compression. It clears JPEG speckle away and draws believable new detail where a small picture has none: rubber, leaves, bark, hair, skin, fabric and stone, rather than smooth painted-looking surfaces. It is quicker than Ultra.</p>
        <p><b>Best for:</b> small, blurry or compressed photos you want to look truly higher-resolution. <b>Watch out:</b> on pictures that are already clean, smooth or AI-made, Ultra can look tidier.</p>
      </div>

      <h3>2. Choose a style</h3>
      <div class="mode"><b>Precise</b><span class="tag">True to the original</span>
        <p>The upscaler enlarges and sharpens what is already there. Nothing new is invented, so faces, text and patterns stay exactly as they were.</p>
      </div>
      <div class="mode"><b>Creative</b><span class="tag">Most detail</span>
        <p>After the upscaler enlarges the picture, an image-generating AI, the same kind that makes pictures from text, <em>redraws</em> it in 512-pixel tiles. It invents believable new detail like pores, fibres, leaves, brickwork and text edges. The tiles overlap and blend, so no seams show.</p>
        <p><b>Best for:</b> small, blurry or low-quality pictures, AI art and illustrations. Shapes, lettering and colours always come from the upscaler; the image AI only adds fine texture on top, and Sharpness is applied last.</p>
        <p><b>First use:</b> it downloads the image model once (1.9 GB, free) and keeps it, so later runs start in seconds. It needs Chrome, Edge or Safari with a graphics card that supports WebGPU.</p>
      </div>

      <h3>Sharpness</h3>
      <p>How crisp the result looks, from 0 (the AI's result as it is) to 10. It lifts the contrast of edges and texture at the scale you see when the whole picture is on screen, which is what makes an upscale look clearly sharper than the original. 2 (the default) keeps a natural finish. Lower it for faces and skies; raise it for a punchier look on products, text and architecture.</p>

      <h3>3. Set the upscale multiplier</h3>
      <p>Slide to <b>2×, 4×, 8× or 16×</b>; the output resolution shows next to it. 2× and 4× run the AI once; 8× and 16× run it twice, so they take longer and need more memory. Steps this computer can't hold for the picture are crossed out, and the slider stops at the largest one that fits. Creative has its own limit of about 36 megapixels.</p>

      <h3>4. Creative's controls</h3>
      <dl>
        <dt>Style</dt><dd><b>Realistic</b> steers the redraw towards a natural photograph. <b>Artistic</b> steers it towards a clean, rich digital illustration with crisper lines and stronger colour.</dd>
        <dt>Creativity <span>0–10</span></dt><dd>How much new detail the AI is allowed to invent. <b>0–3</b> gently cleans up. <b>4–6</b> adds fresh, crisp texture (best for most photos). <b>7–10</b> redraws surfaces boldly. Lettering, faces and objects are always kept from the enlarged picture, so even 10 won't invent new ones.</dd>
        <dt>Similarity <span>0–10</span></dt><dd>How tightly the result stays tied to your picture. High values let the AI add only the finest texture and change each pixel very little. Low values let it reshape more of the detail. If a result looks too different, raise Similarity.</dd>
        <dt>Detail contrast <span>0–10</span></dt><dd>How punchy the fine detail looks, like a clarity or HDR slider. 0 leaves it natural; 10 makes texture pop. Too high can look crunchy.</dd>
      </dl>
      <p class="tip">A good start for photos is Pro, Realistic, Creativity 5, Similarity 5, Sharpness 2. For art, try Artistic with Creativity 7.</p>

      <h3>5. AI strength</h3>
      <p>Mixes the AI result with plain enlarging, from 0% (plain) to 100% (all AI). It changes live with no need to run again, and it's what gets saved. Lower it if the result looks too sharp or too smooth.</p>

      <h3>6. Compare and save</h3>
      <p>Drag the divider to compare before and after; scroll or use the zoom buttons to look at single pixels, and double-click to jump to full size. Files save as <b>JPEG</b> at quality 92 by default: it looks the same as lossless but is 5 to 10 times smaller than <b>PNG</b>. A picture with see-through areas is saved as <b>WebP</b> instead, so it keeps them. The Download button shows the file's size before you save. Turn on <b>Fit for web</b> to cap the long side at 4,000 pixels, which is plenty for any screen or website and keeps huge 8× and 16× results to a sensible size. Copy puts the full result on the clipboard as PNG.</p>

      <h3>Speed</h3>
      <p>On a recent computer, a 2000-pixel photo at 4× takes a few seconds with Legacy, under a minute with Pro and about a minute and a half with Ultra. Creative adds about 2 seconds for every 512-pixel tile it redraws: the panel shows the tile count before you start. Without a usable graphics card everything runs on the processor, which is much slower.</p>

      <p class="fine">Creative's image model is SD-Turbo, licensed under the Stability AI Community License. Powered by Stability AI. Legacy and Ultra use Real-ESRGAN (BSD-3-Clause). Pro uses 4xNomos2_hq_mosr by Philip Hofmann, licensed under CC BY 4.0.</p>
    </div>
  </dialog>`;

// ---------- shell ----------
const app = $("#app");
app.innerHTML = `
  <section class="intro">
    <div class="brand"><img src="/icons/${ROUTE}.svg" alt="" width="40" height="40"><h1>${APP}</h1></div>
    <button class="drop" data-act="open">
      <span class="drop-ic">${icon("image")}</span>
      <b>Drop a picture, or <u>browse</u></b>
      <span>JPEG, PNG, WebP, AVIF, GIF and BMP</span>
    </button>
    <p class="intro-note">Enlarge a picture 2× to 16× with AI that adds the detail plain enlarging can't, or let Creative redraw it with fresh detail. It runs on this device; nothing is uploaded.</p>
    <button class="btn btn-outline btn-sm help-btn" data-act="help">${icon("question")}How it works</button>
  </section>

  <section class="work" hidden>
    <header class="head">
      <div class="title"><h1 class="fname"></h1><p class="fmeta"></p></div>
      <div class="head-btns"><button class="btn btn-outline btn-sm" data-act="help">${icon("question")}How it works</button><button class="redrop" data-act="open" title="Drop a new picture here, anywhere on the page, or click to choose one">${icon("upload")}<span><b>Drop a new picture</b> or click to browse</span></button></div>
    </header>
    <div class="cols">
      <div class="stage">
        <div class="view" tabindex="-1">
          <div class="layer"><img class="orig" alt="" draggable="false"><img class="soft" alt="" draggable="false"><canvas class="res"></canvas><canvas class="res-lo"></canvas></div>
          <div class="split" hidden><span class="cmp-tag cmp-l">Original</span><span class="cmp-tag cmp-r"></span><button class="knob" aria-label="Before and after divider: original on the left, upscaled on the right" title="Drag to compare: original on the left, upscaled on the right (← →)">${icon("split")}</button></div>
          <div class="scan" hidden></div>
          <div class="view-drop" aria-hidden="true"><div>${icon("upload")}<b>Drop to replace the picture</b><span>Nothing starts until you press Upscale</span></div></div>
        </div>
        <div class="vbar">
          <span class="vinfo mono"></span>
          <div class="t-grp">
            <button class="ib" data-z="out" title="Zoom out (−)">${icon("zoomOut")}</button>
            <button class="zl mono" data-z="one" title="Actual pixels (1)">100%</button>
            <button class="ib" data-z="in" title="Zoom in (+)">${icon("zoomIn")}</button>
            <button class="ib" data-z="fit" title="Fit (0)">${icon("fit")}</button>
          </div>
        </div>
      </div>

      <aside class="side">
        <div class="panel">
          <div class="lbl-row"><span class="lbl">Upscaler</span><button class="link" data-act="help">${icon("question")}What do these do?</button></div>
          <div class="seg tiers"><button data-tier="legacy" aria-pressed="false" title="The small, fast AI: sharp and true to the original's texture">Legacy</button><button data-tier="ultra" aria-pressed="false" title="The large AI: crisp edges, clean surfaces, no noise or JPEG blocks">Ultra</button><button data-tier="pro" aria-pressed="false" title="A photo-trained AI that draws real new detail into small or blurry photos: leaves, hair, skin, fabric">Pro</button></div>
          <span class="lbl">Style</span>
          <div class="seg modes"><button data-mode="precise" aria-pressed="false" title="Enlarges and sharpens what is there, without inventing anything">Precise</button><button data-mode="creative" aria-pressed="false" title="Then redraws the picture with an image-generating AI, inventing fine new detail. Slowest; needs a one-time 1.9 GB download">Creative</button></div>
          <label class="q-row sh-row" title="How crisp edges and texture look. 0 leaves the AI's result as it is; high values make detail pop but can look harsh"><span>Sharpness</span><input class="sh" type="range" min="0" max="10" step="1" value="5" aria-label="Sharpness"><b class="mono sh-v"></b></label>
          <div class="cpanel" hidden>
            <div class="seg cstyles"><button data-cstyle="realistic" aria-pressed="false">Realistic</button><button data-cstyle="artistic" aria-pressed="false">Artistic</button></div>
            ${(["creativity", "contrast", "similarity"] as const).map((k) => `<label class="q-row c-row" title="${{ creativity: "How much new detail the AI invents. High values can change the picture a lot", contrast: "Lifts the contrast of fine detail, like an HDR or clarity control", similarity: "How closely colours and shapes stay tied to the original" }[k]}"><span>${{ creativity: "Creativity", contrast: "Detail contrast", similarity: "Similarity" }[k]}</span><input data-c="${k}" type="range" min="0" max="10" step="1" value="5" aria-label="${k}"><b class="mono" data-cv="${k}"></b></label>`).join("")}
            <p class="cnote"></p>
          </div>
          <div class="lbl-row"><span class="lbl">Upscale multiplier</span><b class="mono mult-v"></b></div>
          <div class="mult-wrap"><input class="mult" type="range" min="0" max="${SCALES.length - 1}" step="1" value="1" aria-label="Upscale multiplier"><div class="ticks">${SCALES.map((s, i) => `<span data-tick="${i}">${s}×</span>`).join("")}</div></div>
          <label class="q-row s-row"><span>AI strength</span><input class="str" type="range" min="0" max="100" value="100" aria-label="AI strength"><b class="mono str-v"></b></label>
          <div class="row"><span>Output</span><span class="mono out-dims"></span></div>
          <button class="btn btn-primary wide go" data-act="go">${icon("sparkle")}<span>Upscale</span></button>
          <div class="prog" hidden><i></i></div>
          <p class="status" aria-live="polite"></p>
          <p class="engine"></p>
        </div>
        <div class="panel save">
          <span class="lbl">Save as</span>
          <div class="seg fmts">${(["jpeg", "png", "webp"] as Format[]).map((f) => `<button data-fmt="${f}" aria-pressed="false">${f === "jpeg" ? "JPEG" : f.toUpperCase()}</button>`).join("")}</div>
          <label class="q-row qual"><span>Quality</span><input class="q" type="range" min="50" max="100" value="100" aria-label="Quality"><b class="mono q-v"></b></label>
          <p class="out-note"></p>
          <label class="fit-row" title="Most screens and websites can't show more than about 4,000 pixels, so the extra size only makes the file bigger"><input type="checkbox" class="fit"><span>Fit for web <span class="fine">(at most ${FIT_MAX.toLocaleString("en")} px on the long side)</span></span></label>
          <div class="pair-btns">
            <button class="btn btn-primary dl" data-act="save" disabled>${icon("download")}<span class="dl-t">Download</span></button>
            <button class="btn btn-outline" data-act="copy" title="Copy as PNG" disabled>${icon("copy")}</button>
          </div>
        </div>
        <p class="note">Not sure which to pick? <button class="link" data-act="help">Read how each mode works</button>. Lower the AI strength to mix in plain enlarging; it changes live.</p>
      </aside>
    </div>
  </section>
  ${HELP}
  <div class="dropzone" aria-hidden="true"><div><b>Drop to open the picture</b><span>It stays on this device</span></div></div>`;

const intro = $(".intro"), work = $(".work");
const view = $(".view"), layer = $(".layer"), orig = $<HTMLImageElement>(".orig"), soft = $<HTMLImageElement>(".soft"), res = $<HTMLCanvasElement>(".res");
// A screen-sized copy of a big result, shown while zoomed out: the browser then draws a few million pixels per frame
// instead of shrinking up to 268 million (which is what made moving around slow, above all without graphics acceleration).
const resLo = $<HTMLCanvasElement>(".res-lo");
let loK = 0;   // the copy's size against the result (0: no copy)
function buildLo() {
  // Twice the screen's own pixels is plenty for a picture that fits on it, and small enough to draw quickly.
  const k = Math.min(1, Math.min(4096, Math.max(screen.width, screen.height) * devicePixelRatio) / Math.max(res.width, res.height));
  if (k >= 0.999) { loK = 0; resLo.width = resLo.height = 0; return; }
  resLo.width = Math.round(res.width * k); resLo.height = Math.round(res.height * k);
  const g = resLo.getContext("2d")!;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(res, 0, 0, resLo.width, resLo.height);
  loK = k;
}
const split = $(".split"), knob = $(".knob"), scan = $(".scan");
const fileInput = $<HTMLInputElement>("#file-input");
const goBtn = $<HTMLButtonElement>(".go"), prog = $(".prog"), status = $(".status"), engine = $(".engine");

const fmtBytes = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);
const fmtN = (n: number) => n.toLocaleString("en-US");
const fmtTime = (ms: number) => (ms < 60000 ? `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);
const baseName = () => (file?.name ?? "picture").replace(/\.[^.]+$/, "");
/** The enlargement a size button really gives: the button's own, unless that is more than this browser (or Creative,
 * up to CREATIVE_MAX_PX) can hold, then the most it can. */
const scaleFor = (s = prefs.scale) => {
  if (!pixels) return s;
  let k = Math.min(s, maxScale);
  if (prefs.mode === "creative") k = Math.min(k, Math.sqrt(CREATIVE_MAX_PX / (pixels.width * pixels.height)));
  return k >= s ? s : Math.floor(k * 100) / 100;
};
/** The last multiplier step that still makes the picture bigger than the step before it, on this device. */
const topIndex = () => {
  let t = 0;
  for (let i = 1; i < SCALES.length; i++) if (scaleFor(SCALES[i]) > scaleFor(SCALES[i - 1]) + 0.05) t = i; else break;
  return t;
};
const fmtScale = (k: number) => (Number.isInteger(k) ? String(k) : k.toFixed(1));
const outDims = (s = prefs.scale) => { const k = scaleFor(s); return pixels ? [Math.round(pixels.width * k), Math.round(pixels.height * k)] : [0, 0]; };
/** The largest enlargement of a w × h picture whose result fits in a canvas here. */
function largestScale(w: number, h: number): number {
  let hi = Math.min(16, 32767 / w, 32767 / h, Math.sqrt(268_000_000 / (w * h)));
  if (canvasFits(Math.round(w * hi), Math.round(h * hi))) return hi;
  // Safari's limit is lower and not published: found by halving the gap a few times.
  let lo = 1;
  for (let i = 0; i < 8; i++) {
    const m = (lo + hi) / 2;
    if (canvasFits(Math.round(w * m), Math.round(h * m))) lo = m; else hi = m;
  }
  return lo;
}

// ---------- open ----------
async function openPicture(f: File) {
  if (run) { toast("Stop the upscale first"); return; }
  if (!f.type.startsWith("image/") && !/\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(f.name)) { toast("That isn't a picture"); return; }
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(f, { imageOrientation: "from-image" }); }
  catch { toast(/\.(heic|heif)$/i.test(f.name) ? "This browser can't open HEIC; convert it to JPEG first" : "This browser can't open that picture"); return; }
  const c = document.createElement("canvas");
  c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  pixels = g.getImageData(0, 0, c.width, c.height);
  bmp.close(); c.width = c.height = 0;
  transparent = false;
  for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i] < 255) { transparent = true; break; }

  file = f;
  if (srcUrl) URL.revokeObjectURL(srcUrl);
  srcUrl = URL.createObjectURL(f);
  orig.src = soft.src = srcUrl;
  maxScale = largestScale(pixels.width, pixels.height);

  $(".fname").textContent = f.name;
  $(".fmeta").textContent = `${fmtN(pixels.width)} × ${fmtN(pixels.height)} px · ${fmtBytes(f.size)}`;
  intro.hidden = true; work.hidden = false;
  clearResult();
  syncAll();
  fitView();
  // The picture rises in first, then the header and each panel beside it, one after another.
  if (!reduced) [$(".head"), $(".stage"), ...document.querySelectorAll<HTMLElement>(".side > *")].forEach((el, i) =>
    el.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 560, delay: i * 70, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" }));
  // The model downloads while the picture is looked at, so Upscale starts at once.
  void warmUp(modelFor(prefs.tier)).catch(() => {});
  if (maxScale < 1.05) toast("This picture is already as large as this browser can hold");
  else status.textContent = "Choose your settings, then press Upscale";
}

function clearResult() {
  stopReveal();
  done = 0; ready = null;
  loK = 0; resLo.width = resLo.height = 0;
  res.width = res.height = 0;
  split.hidden = true;
  layer.style.removeProperty("--cut");
  document.body.classList.remove("has-result");
}

// ---------- run ----------
/** The work of the last run, which may still be finishing its current tile after Stop. */
let job: Promise<unknown> = Promise.resolve();
/** Settles with `p`, or rejects at once with an AbortError when `signal` aborts (the work itself carries on). */
const abortable = <T,>(p: Promise<T>, signal: AbortSignal) => new Promise<T>((ok, no) => {
  const stop = () => no(new DOMException("Stopped", "AbortError"));
  if (signal.aborted) return stop();
  signal.addEventListener("abort", stop, { once: true });
  p.then(ok, no);
});

async function go() {
  if (run) { run.abort(); return; }
  if (!pixels) return;
  if (scaleFor() < 1.05) { toast("This picture is already as large as this browser can hold"); return; }
  const [ow, oh] = outDims();
  if (prefs.mode === "creative") {
    if (gpuState !== "ok") { toast(GPU_ADVICE[gpuState]); return; }
    if (!creativeCached && !confirm(`Creative needs a one-time download of the SD-Turbo image model (${(CREATIVE_BYTES / 1e9).toFixed(1)} GB) from Hugging Face. It is kept in this browser for next time. Download it now?`)) return;
  }
  clearResult();
  res.width = ow; res.height = oh;
  run = new AbortController();
  const started = performance.now();
  document.body.classList.add("busy");
  goBtn.innerHTML = `${icon("stop")}<span>Stop</span>`;
  prog.hidden = false; setProg(0);
  scan.hidden = reduced;
  const signal = run.signal, src = pixels, scale = scaleFor(), capped = scale < prefs.scale, tier = prefs.tier as Tier, key = settingsKey();
  const creative = prefs.mode === "creative" ? { style: prefs.cstyle as CStyle, creativity: prefs.creativity, contrast: prefs.contrast, similarity: prefs.similarity, seed: (Math.random() * 1e9) | 0 } : undefined;
  try {
    // A stopped run may still be finishing its last tile on the graphics card; the model runs one job at a time.
    // The download comes first and isn't part of that job: a stopped run's download carries on (and is kept), and the
    // next run joins it rather than waiting behind it.
    status.textContent = "Loading the AI model…";
    let dlStart = 0;
    await abortable(warmUp(modelFor(tier), (k) => {
      if (signal.aborted) return;
      dlStart ||= performance.now();
      setProg(k * 0.15);
      const s = (performance.now() - dlStart) / 1000, left = k > 0.02 && k < 1 ? (s / k) * (1 - k) : 0;
      status.textContent = `Downloading the AI model… ${Math.round(k * 100)}%${s > 8 && left > 20 ? ` · slow connection, about ${left < 90 ? `${Math.round(left)} s` : `${Math.round(left / 60)} min`} left` : ""}`;
    }), signal);
    status.textContent = "Starting…";
    await abortable(job, signal);
    const work = (async () => {
      status.textContent = "Starting the AI model…";
      const be = await load(modelFor(tier), (k) => { if (!signal.aborted) { setProg(k * 0.15); status.textContent = `Loading the AI model… ${Math.round(k * 100)}%`; } });
      if (signal.aborted) throw new DOMException("Stopped", "AbortError");
      showEngine(be);
      if (creative) {
        await loadCreative((k, phase) => {
          if (signal.aborted) return;
          setProg(k * 0.15);
          status.textContent = phase === "download" && !creativeCached
            ? `Downloading the Creative model… ${Math.round(k * 100)}% (${(k * CREATIVE_BYTES / 1e9).toFixed(2)} of ${(CREATIVE_BYTES / 1e9).toFixed(1)} GB)`
            : "Starting the Creative model…";
        }, signal);
        creativeCached = true;
        if (signal.aborted) throw new DOMException("Stopped", "AbortError");
      }
      status.textContent = tier === "legacy" ? "Starting…" : "Preparing the large model…";
      // Creative's redrawing tiles take far longer than enlarging ones, so its progress and time left are its own.
      const cTotal = creative ? creativeTiles(ow, oh) : 0;
      let cDone = 0, cStart = 0;
      const fmtLeft = (s: number) => (s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`);
      await upscale(src, scale, res, { model: modelFor(tier), faithful: 0, settle: SETTLE, fine: false, sharpen: creative ? 0 : sharpAmount(tier), tone: creative ? 0 : Math.min(1, 0.6 + 0.2 * prefs.sharpness), calm: !creative && tier === "pro" ? 0.2 : 0, fineClean: !creative && tier === "pro" ? 1 : 0, balance: !creative && tier !== "pro", creative, creativeSharpen: creative ? prefs.sharpness * (tier === "pro" ? 0.35 : 1) * SHARP_PER_STEP : 0 }, signal, ({ done: n, total, ms, pass, passes }) => {
        showEngine(currentBackend());
        if (creative && pass === passes) {
          if (!cDone) cStart = performance.now();
          cDone++;
          setProg(0.35 + 0.65 * (cDone / cTotal));
          const left = cDone > 1 ? ((performance.now() - cStart) / (cDone - 1)) * (cTotal - cDone) / 1000 : 0;
          status.textContent = cDone < cTotal ? `Redrawing tile ${cDone} of ${cTotal}${left ? ` · about ${fmtLeft(left)} left` : ""}` : "Finishing…";
          return;
        }
        const nn = n, tt = creative ? total - cTotal : total;
        setProg(creative ? 0.15 + 0.2 * (nn / tt) : 0.15 + 0.85 * (nn / tt));
        const left = (ms / nn) * (tt - nn) / 1000;
        const steps = creative ? passes - 1 : passes;
        status.textContent = nn < tt || creative
          ? `${creative ? "Enlarging · " : steps > 1 ? `Pass ${pass} of ${steps} · ` : ""}${Math.round((nn / tt) * 100)}%${nn > 1 && nn < tt ? ` · about ${fmtLeft(left)} left` : ""}`
          : "Finishing…";
      });
    })();
    job = work.catch(() => {});
    await abortable(work, signal);
    done = prefs.scale; doneScale = scale; doneKey = key;
    buildLo();
    document.body.classList.add("has-result");
    split.hidden = false;
    reveal();
    status.textContent = `Done in ${fmtTime(performance.now() - started)}: ${fmtN(ow)} × ${fmtN(oh)} px`;
    toast(capped ? `Enlarged ${fmtScale(scale)}×, the most this browser can hold` : `Enlarged ${done}×`);
  } catch (e) {
    if ((e as Error).name === "AbortError") { clearResult(); status.textContent = "Stopped"; }
    else { clearResult(); status.textContent = ""; toast((e as Error).message || "The upscale failed"); console.error(e); }
  } finally {
    run = null;
    document.body.classList.remove("busy");
    prog.hidden = true; scan.hidden = true;
    syncAll();
  }
}
function setProg(k: number) { $(".prog i").style.transform = `scaleX(${k})`; scan.style.setProperty("--k", String(k)); }
function showEngine(be: Backend | null) {
  if (!be) { engine.innerHTML = ""; return; }
  engine.innerHTML = be === "gpu16" ? `${icon("gpu")}Graphics card, half precision (fastest)` : be === "gpu" ? `${icon("gpu")}Running on the graphics card` : `${icon("cpu")}${gpuState === "accel-off" ? "Running on the processor (slow): turn on graphics acceleration in this browser's settings to use the graphics card" : "Running on the processor (slower: this browser has no WebGPU)"}`;
}

// ---------- save ----------
/** The result as a file. The settings are passed in, taken when Download or Copy was pressed, so changing them while
 * a large picture is being encoded can't mix up the file's type and name. */
async function toBlob(format: Format, quality: number, strength: number, fit = false): Promise<Blob> {
  const type = `image/${format}`, q = format === "png" ? undefined : quality / 100;
  let c = res;
  const k = strength / 100, f = fit ? Math.min(1, FIT_MAX / Math.max(res.width, res.height)) : 1;
  // JPEG is only used for pictures with no see-through areas (saveFormat), so at full strength and size it is made
  // straight from the result: a copy of a very large result can be more memory than the browser will give the page.
  if (k < 1 || f < 1) {
    // Below full strength the AI result is laid over a plain smooth enlargement, as the view shows it.
    // JPEG has no transparency: see-through areas become white rather than black.
    // Fit for web shrinks it with the browser's best smoothing, so detail stays crisp rather than jagged.
    c = document.createElement("canvas"); c.width = Math.round(res.width * f); c.height = Math.round(res.height * f);
    const g = c.getContext("2d")!;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    if (format === "jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
    if (k < 1) g.drawImage(orig, 0, 0, c.width, c.height);
    g.globalAlpha = k; g.drawImage(res, 0, 0, c.width, c.height); g.globalAlpha = 1;
  }
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, type, q));
  if (c !== res) c.width = c.height = 0;
  if (!b) throw new Error("This browser couldn't save a picture that large");
  return b;
}
/** The format a file is really saved in: JPEG has no transparency, so a see-through picture is saved as WebP instead
 * (or lossless PNG where the browser can't make WebP) and cut-outs keep their transparent background. */
const saveFormat = (): Format => (prefs.format === "jpeg" && transparent ? (WEBP_OK ? "webp" : "png") : prefs.format);
const blobKey = () => `${done}/${doneKey}/${saveFormat()}/${prefs.quality}/${prefs.strength}/${prefs.fit}`;
/** The file as it would be downloaded, made ahead so the Download button can show its size and saving is instant. */
let ready: { key: string; blob: Blob } | null = null, sizing = 0;
/** Results larger than this aren't made ahead: making one holds up the page for seconds (so drops and clicks go
 * missing) and takes memory the next run needs. Download makes them when pressed. */
const SIZE_AHEAD_MAX = 24e6;
const tooBigAhead = () => res.width * res.height > SIZE_AHEAD_MAX;
function sizeLater() {
  clearTimeout(sizing);
  if (!done || run) { ready = null; return syncDl(); }
  if (ready?.key === blobKey()) return syncDl();
  ready = null; syncDl();
  if (tooBigAhead()) return;
  sizing = window.setTimeout(async () => {
    const key = blobKey();
    try { const blob = await toBlob(saveFormat(), prefs.quality, prefs.strength, prefs.fit); if (key === blobKey() && done) ready = { key, blob }; } catch { /* Download will say why */ }
    syncDl();
  }, 350);
}
function syncDl() {
  const f = saveFormat(), label = f === "jpeg" ? "JPEG" : f === "webp" ? "WebP" : "PNG";
  $(".dl-t").textContent = !done ? "Download" : ready?.key === blobKey() ? `Download ${label} · ${fmtBytes(ready.blob.size)}` : tooBigAhead() ? `Download ${label}` : `Download ${label} · sizing…`;
}
async function save() {
  if (!done) return;
  const format = saveFormat(), name = `${baseName()}-${fmtScale(doneScale)}x.${format === "jpeg" ? "jpg" : format}`;
  status.textContent = "Saving…";
  try {
    const b = ready?.key === blobKey() ? ready.blob : await toBlob(format, prefs.quality, prefs.strength, prefs.fit);
    const u = URL.createObjectURL(b), a = document.createElement("a");
    // A browser that can't make the format asked for hands back a PNG: the name says what the file really is.
    a.href = u; a.download = b.type && b.type !== `image/${format}` ? name.replace(/\.[a-z]+$/, `.${b.type.split("/")[1].replace("jpeg", "jpg")}`) : name; a.click();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
    status.textContent = `Saved ${fmtBytes(b.size)}`;
  } catch (e) { status.textContent = ""; toast((e as Error).message); }
}
async function copy() {
  if (!done) return;
  try {
    const b = await toBlob("png", 100, prefs.strength);
    await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]);
    toast("Copied to the clipboard");
  } catch { toast("Copying isn't allowed here; use Download instead"); }
}

// ---------- the view: fit, zoom, pan and the before/after divider ----------
let z = 1, tx = 0, ty = 0, cut = 0.5;
// The window's size is kept, not measured on every move: reading it forces the browser to lay the page out again.
let vw = 0, vh = 0;
new ResizeObserver(() => { vw = view.clientWidth; vh = view.clientHeight; layout(); }).observe(view);
const zl = $(".zl");
let lastW = -1, lastH = -1, lastZoomed: boolean | null = null, lastLo: boolean | null = null, lastZl = "", frame = 0;
/** Moves and cuts the picture. Dragging and scrolling ask for it through `later`, once per screen refresh. */
function layout() {
  if (frame) { cancelAnimationFrame(frame); frame = 0; }
  const [ow, oh] = done ? [res.width, res.height] : outDims();
  if (ow !== lastW || oh !== lastH) { layer.style.width = `${ow}px`; layer.style.height = `${oh}px`; lastW = ow; lastH = oh; }
  layer.style.transform = `translate(${tx}px, ${ty}px) scale(${z})`;
  const t = `${Math.round(z * 100)}%`;
  if (t !== lastZl) { zl.textContent = t; lastZl = t; }
  // The divider sits at a place in the window; the result is cut there in the picture's own pixels.
  if (!vw) { vw = view.clientWidth; vh = view.clientHeight; }
  split.style.transform = `translateX(${cut * vw}px)`;
  // Each side's label hides when the divider leaves it no room.
  view.classList.toggle("no-l", cut * vw < 130);
  view.classList.toggle("no-r", (1 - cut) * vw < 150);
  layer.style.setProperty("--cut", `${Math.max(0, (cut * vw - tx) / z)}px`);
  // The copy is used while it has at least as many pixels as the screen shows.
  const lo = !!done && loK > 0 && z * devicePixelRatio <= loK;
  if (lo !== lastLo) { view.classList.toggle("lo", lo); lastLo = lo; }
  const zoomed = z > fitZ() * 1.01;
  if (zoomed !== lastZoomed) { view.classList.toggle("zoomed", zoomed); lastZoomed = zoomed; }
}
const later = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; layout(); }); };
const fitZ = () => {
  const [ow, oh] = done ? [res.width, res.height] : outDims();
  if (!vw) { vw = view.clientWidth; vh = view.clientHeight; }
  return ow ? Math.min((vw - 32) / ow, (vh - 32) / oh, 1) : 1;
};
function fitView() {
  const [ow, oh] = done ? [res.width, res.height] : outDims();
  z = fitZ(); tx = (vw - ow * z) / 2; ty = (vh - oh * z) / 2;
  layout();
}
function zoomAt(nz: number, cx = vw / 2, cy = vh / 2, soon = false) {
  nz = Math.min(8, Math.max(fitZ() * 0.5, nz));
  tx = cx - ((cx - tx) * nz) / z; ty = cy - ((cy - ty) * nz) / z; z = nz;
  if (soon) later(); else layout();
}
function setSplit(k: number, soon = false) { cut = Math.min(1, Math.max(0, k)); if (soon) later(); else layout(); }
/** A finished result is unveiled: the divider sweeps across so the whole enlargement shows, then comes back to the
 * middle for comparing. Touching the picture or the keys stops it where it is. */
let sweep = 0;
function reveal() {
  cancelAnimationFrame(sweep); sweep = 0;
  if (reduced) { setSplit(0.5); return; }
  const t0 = performance.now(), A = 1100, B = 650, ease = (k: number) => 1 - Math.pow(1 - k, 3), easeIO = (k: number) => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const step = (t: number) => {
    const e = t - t0;
    if (e < A) setSplit(1 - ease(e / A) * 0.97);
    else if (e < A + 180) setSplit(0.03);
    else if (e < A + 180 + B) setSplit(0.03 + easeIO((e - A - 180) / B) * 0.47);
    else { setSplit(0.5); sweep = 0; return; }
    sweep = requestAnimationFrame(step);
  };
  setSplit(1);
  sweep = requestAnimationFrame(step);
}
const stopReveal = () => { if (sweep) { cancelAnimationFrame(sweep); sweep = 0; } };

view.addEventListener("wheel", (e) => {
  if (!pixels) return;
  e.preventDefault();
  const r = view.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomAt(z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top, true);
  else { tx -= e.deltaX; later(); }
}, { passive: false });

let drag: { x: number; y: number; tx: number; ty: number; knob: boolean; left: number } | null = null;
view.addEventListener("pointerdown", (e) => {
  stopReveal();
  if (e.button !== 0) return;
  const onKnob = !!(e.target as HTMLElement).closest(".knob, .split");
  drag = { x: e.clientX, y: e.clientY, tx, ty, knob: onKnob, left: view.getBoundingClientRect().left };
  view.setPointerCapture(e.pointerId);
  view.classList.add(onKnob ? "splitting" : "panning");
});
view.addEventListener("pointermove", (e) => {
  if (!drag) return;
  if (drag.knob) setSplit((e.clientX - drag.left) / vw, true);
  else { tx = drag.tx + e.clientX - drag.x; ty = drag.ty + e.clientY - drag.y; later(); }
});
const endDrag = () => { drag = null; view.classList.remove("splitting", "panning"); };
view.addEventListener("pointerup", endDrag);
view.addEventListener("pointercancel", endDrag);
view.addEventListener("dblclick", (e) => {
  if ((e.target as HTMLElement).closest(".knob")) return;
  const r = view.getBoundingClientRect();
  if (z > fitZ() * 1.01) fitView(); else zoomAt(1, e.clientX - r.left, e.clientY - r.top);
});
knob.addEventListener("keydown", (e) => {
  stopReveal();
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setSplit(cut + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 0.1 : 0.02)); }
});

// ---------- controls ----------
function syncAll() {
  const top = topIndex();
  if (SCALES.indexOf(prefs.scale) > top) { prefs.scale = SCALES[top]; savePrefs(); }
  const mult = $<HTMLInputElement>(".mult");
  mult.value = String(SCALES.indexOf(prefs.scale)); fill(mult);
  mult.disabled = !!run;
  const mv = $(".mult-v"), mt = `${fmtScale(scaleFor())}×`;
  if (mv.textContent !== mt) {
    // A new multiplier pops, so the change is seen beside the slider.
    if (mv.textContent && !reduced) mv.animate([{ transform: "scale(1.35)", color: "var(--acc)" }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.34,1.56,.64,1)" });
    mv.textContent = mt;
  }
  document.querySelectorAll<HTMLElement>("[data-tick]").forEach((t) => {
    const i = +t.dataset.tick!;
    t.classList.toggle("on", SCALES[i] === prefs.scale);
    t.classList.toggle("off", i > top);
    t.title = i > top ? `Too large for this ${prefs.mode === "creative" ? "picture with Creative" : "device"}` : "";
  });
  document.querySelectorAll<HTMLButtonElement>("[data-fmt]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.fmt === prefs.format));
    if (b.dataset.fmt === "webp" && !WEBP_OK) { b.disabled = true; b.title = "This browser can't save WebP; use PNG or JPEG"; }
  });
  document.querySelectorAll<HTMLElement>("[data-tier]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tier === prefs.tier)));
  document.querySelectorAll<HTMLElement>("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === prefs.mode)));
  const q = $<HTMLInputElement>(".q");
  q.value = String(prefs.format === "png" ? 100 : prefs.quality); fill(q);
  $(".q-v").textContent = prefs.format === "png" ? "Lossless" : `${prefs.quality}`;
  $(".out-note").textContent = prefs.format === "png" ? `PNG keeps every pixel, but a photo comes out 5 to 10 times larger. Slide left for a much smaller ${transparent ? "WebP" : "JPEG"}.` : prefs.format === "jpeg" ? (transparent ? (WEBP_OK ? "This picture has see-through areas, which JPEG can't keep: it is saved as WebP." : "This picture has see-through areas, which JPEG can't keep: it is saved as PNG.") : "JPEG: the smallest file. At 85 to 95 it looks the same as lossless.") : "WebP: small and keeps transparency, but slow to save at large sizes.";
  $<HTMLInputElement>(".fit").checked = prefs.fit;
  sizeLater();
  const st = $<HTMLInputElement>(".str");
  st.value = String(prefs.strength); fill(st);
  $(".str-v").textContent = `${prefs.strength}%`;
  layer.style.setProperty("--ai", String(prefs.strength / 100));
  // At full AI strength the soft preview under the result is covered: not drawing it halves the work of every move.
  document.body.classList.toggle("ai-full", prefs.strength >= 100);
  if (done && doneKey && doneKey !== settingsKey() && !run) status.textContent = "Press Upscale to apply the new settings";
  const cp = $(".cpanel"), isC = prefs.mode === "creative";
  cp.hidden = !isC;
  const sh = $<HTMLInputElement>(".sh"); sh.value = String(prefs.sharpness); fill(sh); $(".sh-v").textContent = String(prefs.sharpness);
  document.querySelectorAll<HTMLElement>("[data-cstyle]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cstyle === prefs.cstyle)));
  document.querySelectorAll<HTMLInputElement>("[data-c]").forEach((r) => {
    const k = r.dataset.c as "creativity" | "contrast" | "similarity";
    r.value = String(prefs[k]); fill(r);
    $(`[data-cv="${k}"]`).textContent = String(prefs[k]);
  });
  const [cw, ch] = outDims();
  const cBlocked = isC && gpuState !== "ok";
  $(".cnote").classList.toggle("warn", cBlocked);
  $(".cnote").textContent = !isC ? "" : gpuState !== "ok" ? GPU_ADVICE[gpuState]
    : `${creativeCached ? "Model downloaded." : `First use downloads the model once (${(CREATIVE_BYTES / 1e9).toFixed(1)} GB).`} About ${pixels ? creativeTiles(cw, ch) : "–"} tiles to redraw. Powered by Stability AI.`;
  if (!run) goBtn.innerHTML = `${icon("sparkle")}<span>${isC && !creativeCached ? "Download model & upscale" : "Upscale"}</span>`;
  const [ow, oh] = outDims();
  const capped = !!pixels && scaleFor() < prefs.scale;
  $(".out-dims").textContent = pixels ? `${fmtN(ow)} × ${fmtN(oh)} px${capped ? ` (${fmtScale(scaleFor())}×, the most ${prefs.mode === "creative" && scaleFor() < Math.min(prefs.scale, maxScale) ? "Creative" : "this browser"} can hold)` : ""}` : "";
  $(".cmp-r").textContent = `Upscaled ${fmtScale(done ? doneScale : scaleFor())}×${prefs.strength < 100 ? ` · ${prefs.strength}%` : ""}`;
  $(".vinfo").textContent = pixels ? (done ? `${fmtN(res.width)} × ${fmtN(res.height)} px` : `Preview at ${fmtScale(scaleFor())}×, plain enlarging`) : "";
  goBtn.disabled = !pixels || (!run && (scaleFor() < 1.05 || cBlocked));
  document.querySelectorAll<HTMLButtonElement>('[data-act="save"], [data-act="copy"]').forEach((b) => (b.disabled = !done));
  layout();
}

// A click on the dimmed backdrop, outside the guide, closes it.
$<HTMLDialogElement>(".help").addEventListener("click", (e) => { if (e.target === e.currentTarget) (e.currentTarget as HTMLDialogElement).close(); });
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b || b.disabled) return;
  if (b.dataset.fmt) {
    prefs.format = b.dataset.fmt as Format;
    // PNG is always lossless; the lossy formats start from a sensible quality if the slider was at lossless.
    if (prefs.format !== "png" && prefs.quality >= 100) prefs.quality = 92;
    savePrefs(); return syncAll();
  }
  if (b.dataset.cstyle) { if (run) return; prefs.cstyle = b.dataset.cstyle as CStyle; savePrefs(); return syncAll(); }
  if (b.dataset.tier) {
    if (run) return;
    prefs.tier = b.dataset.tier as Tier; savePrefs();
    if (pixels) void warmUp(modelFor(prefs.tier)).catch(() => {});
    return syncAll();
  }
  if (b.dataset.mode) {
    if (run) return;
    const before = scaleFor();
    prefs.mode = b.dataset.mode as Mode; savePrefs();
    syncAll();
    if (scaleFor() !== before && !done) fitView();
    return;
  }
  if (b.dataset.z) {
    const z0 = b.dataset.z;
    if (z0 === "fit") return fitView();
    if (z0 === "one") return zoomAt(1 / (devicePixelRatio || 1));
    return zoomAt(z * (z0 === "in" ? 1.5 : 1 / 1.5));
  }
  switch (b.dataset.act) {
    case "open": return fileInput.click();
    case "go": return void go();
    case "save": return void save();
    case "copy": return void copy();
    case "help": return $<HTMLDialogElement>(".help").showModal();
    case "help-close": return $<HTMLDialogElement>(".help").close();
  }
});
// The quality slider always slides: below 100 a PNG becomes a lossy file (PNG has no quality to lower); at 100 it is lossless.
$<HTMLInputElement>(".q").addEventListener("input", (e) => {
  const v = +(e.target as HTMLInputElement).value;
  if (v >= 100) { prefs.format = "png"; prefs.quality = 100; }
  // A lossy file is JPEG (fast to save) unless the picture has see-through areas, which only WebP keeps.
  // Without WebP a see-through picture stays a lossless PNG: JPEG would lose its transparency.
  else if (transparent && !WEBP_OK) { prefs.format = "png"; prefs.quality = 100; }
  else { if (prefs.format === "png") prefs.format = transparent ? "webp" : "jpeg"; prefs.quality = v; }
  savePrefs(); syncAll();
});
$<HTMLInputElement>(".fit").addEventListener("change", (e) => { prefs.fit = (e.target as HTMLInputElement).checked; savePrefs(); syncAll(); });
document.querySelectorAll<HTMLInputElement>("[data-c]").forEach((r) => r.addEventListener("input", () => {
  const k = r.dataset.c as "creativity" | "contrast" | "similarity";
  prefs[k] = +r.value; savePrefs(); syncAll();
}));
// The multiplier slider: its steps are 2×, 4×, 8× and 16×, and it stops at the largest this device can hold.
function setScale(s: number) {
  if (run || s === prefs.scale) return;
  prefs.scale = s; savePrefs();
  if (done && done !== s) { clearResult(); status.textContent = ""; }
  syncAll(); fitView();
}
$<HTMLInputElement>(".mult").addEventListener("input", (e) => {
  const r = e.target as HTMLInputElement, top = topIndex();
  let i = +r.value;
  if (i > top) { i = top; r.value = String(i); toast(`${SCALES[top + 1]}× is too large for this ${prefs.mode === "creative" ? "picture with Creative" : "device"}`); }
  setScale(SCALES[i]);
});
document.querySelectorAll<HTMLElement>("[data-tick]").forEach((t) => t.addEventListener("click", () => { const i = +t.dataset.tick!; if (i <= topIndex()) setScale(SCALES[i]); }));
$<HTMLInputElement>(".sh").addEventListener("input", (e) => { prefs.sharpness = +(e.target as HTMLInputElement).value; savePrefs(); syncAll(); });
$<HTMLInputElement>(".str").addEventListener("input", (e) => { prefs.strength = +(e.target as HTMLInputElement).value; savePrefs(); syncAll(); });
fileInput.addEventListener("change", () => { const f = fileInput.files?.[0]; if (f) void openPicture(f); fileInput.value = ""; });

const typing = (e: KeyboardEvent) => /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) && (e.target as HTMLInputElement).type !== "range";
addEventListener("keydown", (e) => {
  if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || !pixels) return;
  if (e.key === "0") fitView();
  else if (e.key === "1") zoomAt(1 / (devicePixelRatio || 1));
  else if (e.key === "+" || e.key === "=") zoomAt(z * 1.5);
  else if (e.key === "-" || e.key === "_") zoomAt(z / 1.5);
  else if (e.key === "Escape" && run) run.abort();
});

// ---------- toast ----------
function toast(msg: string) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = "toast glass";
  t.innerHTML = `${icon("check")}<span></span>`;
  t.querySelector("span")!.textContent = msg;
  document.body.appendChild(t);
  if (!reduced) t.animate([{ opacity: 0, transform: "translate(-50%, 12px) scale(.96)" }, { opacity: 1, transform: "translate(-50%, 0)" }], { duration: 340, easing: "cubic-bezier(.34,1.56,.64,1)" });
  setTimeout(() => t.remove(), 2800);
}

// ---------- drop and paste ----------
let depth = 0;
const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; e.preventDefault(); if (depth++ === 0) document.body.classList.add("dropping"); });
addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener("dragleave", () => { if (depth && --depth === 0) document.body.classList.remove("dropping"); });
addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); depth = 0; document.body.classList.remove("dropping");
  const f = [...(e.dataTransfer?.files ?? [])][0];
  if (f) void openPicture(f);
});
addEventListener("paste", (e) => {
  const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
  if (f) void openPicture(f);
});

let rz = 0;
addEventListener("resize", () => { clearTimeout(rz); rz = window.setTimeout(() => { if (pixels) fitView(); }, 120); });

/** Sliders fill their track up to the thumb. */
function fill(r: HTMLInputElement) { r.style.setProperty("--fill", `${((+r.value - +r.min) / (+r.max - +r.min)) * 100}%`); }
document.querySelectorAll<HTMLInputElement>("input[type=range]").forEach((r) => { fill(r); r.addEventListener("input", () => fill(r)); });

syncAll();
// Tells the Rédiger loading screen that the app is up.
dispatchEvent(new Event("TrunkApplicationStarted"));
