// Usage: node scripts/assemble.mjs
// Inputs : dist/ (vite hub build), apps-build/<slug>/ (wasm artifacts), .secrets.json (GATE_KEY, optional)
// Output : .vercel/output with static/_s (hub + /apps/<slug>/), the edge gate function, and config.json
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";
import { LOADER_MS, loaderCss, loaderParts } from "./loaders.mjs";

// Names live in src/brand.json (shared with the hub). Non-ASCII is written as HTML entities so accents survive any encoding.
const BRAND = JSON.parse(readFileSync("src/brand.json", "utf8"));
const NAMES = Object.fromEntries(Object.entries(BRAND).map(([slug, b]) => [slug, b.name]));
const ent = (s) => s.replace(/[^\x00-\x7f]/g, (c) => `&#${c.codePointAt(0)};`);
// The browser tab for an app: "Rédiger - <app name>", next to the app's own icon.
const tabTitle = (slug) => `R&eacute;diger - ${ent(NAMES[slug])}`;
// The key the gate presents to read /_s/. It is built into both the route config and the gate function below, so they
// always match. A local deploy keeps the key in .secrets.json; without one (CI) every build gets a fresh random key.
const GATE_KEY = (existsSync(".secrets.json") && JSON.parse(readFileSync(".secrets.json", "utf8")).GATE_KEY) || randomBytes(32).toString("base64url");
const out = ".vercel/output";
const site = `${out}/static/_s`;
rmSync(out, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
cpSync("dist", site, { recursive: true });

// The loading screen inside each app window: the app's mark is built on screen (same length for every app), the name
// settles in, and a hairline in the app's colour fills; if the app needs longer it keeps moving. It leaves the moment
// the app is ready.
const splash = (slug, name) => { const L = loaderParts(slug, name); return `
<link rel="preload" href="/__font.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/__display.woff2" as="font" type="font/woff2" crossorigin>
<style>
@font-face{font-family:"Geist Variable";src:url(/__font.woff2) format("woff2");font-weight:100 900;font-display:block}
@font-face{font-family:"Fraunces";src:url(/__display.woff2) format("woff2");font-weight:200 800;font-display:block}
#rd-splash{--bg:#0b0b0d;--tx:#f2f1ee;--mu:#a19f99;--ln:rgba(255,255,255,.1);--sh:rgba(0,0,0,.42);position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:var(--bg);color:var(--tx);font:15px/1.5 "Geist Variable",ui-sans-serif,system-ui,sans-serif;transition:opacity .5s cubic-bezier(.4,0,.2,1),visibility .5s}
#rd-splash[data-theme="light"]{--bg:#f4f3f0;--tx:#16150f;--mu:#5f5d57;--ln:rgba(24,22,18,.12);--sh:rgba(40,30,10,.18)}
#rd-splash.rd-out{opacity:0;visibility:hidden;pointer-events:none}
#rd-splash .rd-box{display:flex;flex-direction:column;align-items:center;transition:transform .5s cubic-bezier(.4,0,.2,1)}
#rd-splash.rd-out .rd-box{transform:scale(1.02)}
#rd-splash h1{margin:24px 0 0;font-family:"Fraunces",ui-serif,Georgia,serif;font-size:32px;font-weight:500;line-height:1.1;letter-spacing:-.02em;animation:rdName .8s cubic-bezier(.22,1,.36,1) .45s both}
@keyframes rdName{from{opacity:0;transform:translateY(6px);letter-spacing:.08em}}
#rd-splash .rd-bar{position:relative;width:132px;height:2px;margin-top:18px;border-radius:2px;background:var(--ln);overflow:hidden;animation:rdF .4s ease .35s both}
#rd-splash .rd-bar b{position:absolute;inset:0;background:var(--c);transform:scaleX(0);transform-origin:left center;animation:rdFill ${LOADER_MS / 1000}s cubic-bezier(.65,0,.35,1) forwards,rdF .3s ease ${LOADER_MS / 1000}s reverse forwards}
#rd-splash .rd-bar i{position:absolute;top:0;bottom:0;width:35%;background:var(--c);opacity:0;animation:rdF .3s ease ${LOADER_MS / 1000}s forwards,rdBar 1.3s cubic-bezier(.65,0,.35,1) ${LOADER_MS / 1000}s infinite}
@keyframes rdFill{to{transform:none}}
@keyframes rdBar{from{transform:translateX(-110%)}to{transform:translateX(300%)}}
@keyframes rdF{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){#rd-splash h1,#rd-splash .rd-bar,#rd-splash .rd-bar b{animation:none}#rd-splash .rd-bar b{transform:none;opacity:.5}#rd-splash .rd-bar i{display:none}}
/* Showcase layer (all compositor-friendly: transform and opacity, plus one 116px sweep): a soft aura in the app's colour opens behind the mark and
   drifts slowly, a few specks of dust rise, a halo ring leaves the tile as it lands, a light sweep crosses it once the mark is drawn, and the
   name arrives letter by letter. The scenes themselves are untouched. */
#rd-splash{--dust:rgba(255,255,255,.5)}
#rd-splash[data-theme="light"]{--dust:rgba(24,22,18,.28)}
#rd-splash .rd-box{position:relative;z-index:1}
#rd-splash::before{content:"";position:absolute;left:50%;top:44%;width:1100px;height:1100px;margin:-550px 0 0 -550px;border-radius:50%;pointer-events:none;background:radial-gradient(closest-side,color-mix(in srgb,var(--c) 30%,transparent),color-mix(in srgb,var(--c) 10%,transparent) 55%,transparent 100%);opacity:0;transform:scale(.55);animation:rdAura 1.4s cubic-bezier(.22,1,.36,1) .1s forwards,rdDrift 12s ease-in-out 1.5s infinite alternate}
#rd-splash[data-theme="light"]::before{background:radial-gradient(closest-side,color-mix(in srgb,var(--c) 22%,transparent),color-mix(in srgb,var(--c) 7%,transparent) 55%,transparent 100%)}
@keyframes rdAura{to{opacity:.6;transform:scale(1)}}
@keyframes rdDrift{from{transform:translate3d(-30px,10px,0) scale(1)}to{transform:translate3d(40px,-20px,0) scale(1.08)}}
#rd-splash::after{content:"";position:absolute;inset:-12% 0 0;pointer-events:none;opacity:0;background-image:radial-gradient(circle at 12% 74%,var(--dust) 0 1.4px,transparent 2.4px),radial-gradient(circle at 24% 38%,var(--dust) 0 1px,transparent 2px),radial-gradient(circle at 33% 86%,var(--dust) 0 1.8px,transparent 2.8px),radial-gradient(circle at 47% 22%,var(--dust) 0 1px,transparent 2px),radial-gradient(circle at 58% 68%,var(--dust) 0 1.5px,transparent 2.5px),radial-gradient(circle at 69% 30%,var(--dust) 0 1.2px,transparent 2.2px),radial-gradient(circle at 78% 82%,var(--dust) 0 1.8px,transparent 2.8px),radial-gradient(circle at 88% 46%,var(--dust) 0 1px,transparent 2px),radial-gradient(circle at 93% 16%,var(--dust) 0 1.4px,transparent 2.4px);animation:rdDustIn 1.2s ease .5s forwards,rdDust 14s ease-in-out .5s infinite alternate}
@keyframes rdDustIn{to{opacity:.7}}
@keyframes rdDust{from{transform:translateY(0)}to{transform:translateY(-38px)}}
#rd-splash .tile::before{content:"";position:absolute;inset:-2px;border-radius:26%;border:1.5px solid var(--c);opacity:0;pointer-events:none;animation:rdRing 1.3s cubic-bezier(.22,1,.36,1) .45s forwards}
@keyframes rdRing{from{opacity:.7;transform:scale(1)}to{opacity:0;transform:scale(1.7)}}
#rd-splash .tile::after{content:"";position:absolute;inset:0;border-radius:23%;pointer-events:none;background:linear-gradient(115deg,transparent 38%,rgba(255,255,255,.42) 50%,transparent 62%) 150% 0/260% 100% no-repeat;animation:rdSheen .95s cubic-bezier(.4,0,.2,1) 1.3s forwards}
@keyframes rdSheen{to{background-position:-60% 0}}
#rd-splash h1.rd-lt{animation:none;white-space:nowrap;display:block!important}
#rd-splash h1.rd-lt .rd-l{display:inline-block!important;font:inherit!important;color:inherit!important;margin:0!important;padding:0!important;letter-spacing:inherit!important;animation:rdLtr .75s cubic-bezier(.22,1,.36,1) calc(.42s + var(--i) * 42ms) both}
@keyframes rdLtr{from{opacity:0;transform:translateY(.45em)}}
#rd-splash .rd-bar{box-shadow:0 0 14px color-mix(in srgb,var(--c) 38%,transparent)}
@media (prefers-reduced-motion:reduce){#rd-splash::before{animation:none;opacity:.4;transform:none}#rd-splash::after,#rd-splash .tile::before,#rd-splash .tile::after{display:none}#rd-splash h1.rd-lt .rd-l{animation:none}}
${loaderCss}
${L.css}
</style>
<div id="rd-splash" role="status" aria-live="polite" style="--c:${L.color}"><div class="rd-box">${L.tile}<h1 class="nm">${L.name ?? ent(name)}</h1><div class="rd-bar"><b></b><i></i></div></div></div>
<script>
(function(){var s=document.getElementById("rd-splash"),t0=Date.now(),MIN=${LOADER_MS},ready=false,hid=false,wasmAt=0,th=null;
try{th=localStorage.getItem("rediger-theme")}catch(e){}
if(th!=="light"&&th!=="dark")th=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";
s.dataset.theme=th;
var nm=s.querySelector("h1.nm");if(nm&&!nm.children.length&&!matchMedia("(prefers-reduced-motion: reduce)").matches){var tx=nm.textContent;nm.textContent="";nm.classList.add("rd-lt");nm.setAttribute("aria-label",tx);for(var li=0;li<tx.length;li++){var ch=document.createElement("span");ch.className="rd-l";ch.setAttribute("aria-hidden","true");ch.style.setProperty("--i",li);ch.textContent=tx[li]===" "?"\u00a0":tx[li];nm.appendChild(ch)}}
function hide(){if(hid)return;hid=true;clearInterval(poll);clearTimeout(cap);s.classList.add("rd-out");setTimeout(function(){s.remove()},560)}
function check(){if(!hid&&ready&&Date.now()-t0>=MIN)hide()}
addEventListener("TrunkApplicationStarted",function(){ready=true;check()});
var poll=setInterval(function(){
  if(!ready){
    var fl=window.filmcraftLoad||window.effectcraftLoad;if(fl&&fl.readyMs)ready=true;if(fl&&fl.error){ready=true;MIN=0}
    var wasm=performance.getEntriesByType("resource").some(function(e){return /\\.wasm/.test(e.name)&&e.responseEnd>0});
    var le=document.querySelector('[id$="_loading"]');
    if(wasm&&(!le||le.offsetParent===null)){if(!wasmAt)wasmAt=Date.now();if(Date.now()-wasmAt>500)ready=true}
  }
  check();
},100);
var cap=setTimeout(function(){ready=true;MIN=0;check()},90000);})();
</script><script src="/session.js" defer></script>`; };

// Inside each Craft app, "the system appearance" means the light/dark choice made in Rédiger's window bar (or the real
// system setting when none has been made). The apps already follow the system appearance (scripts/patch-upstream.py
// makes that unconditional), so this one script turns them light or dark with the rest of the site, live: the window
// bar saves the choice and then messages the app, and the app hears a normal media-query change.
const themeShim = `<script>(function(){var K="rediger-theme",real=window.matchMedia&&window.matchMedia.bind(window);if(!real||typeof MediaQueryList==="undefined")return;
function chosen(){try{var t=localStorage.getItem(K);return t==="light"||t==="dark"?t:null}catch(e){return null}}
var all=[];function make(q,want){var base=real(q),ls=[],on=null,o=Object.create(MediaQueryList.prototype);
function m(){var t=chosen();return t?t===want:base.matches}var last=m();
function fire(){var now=m();if(now===last)return;last=now;var ev;try{ev=new MediaQueryListEvent("change",{matches:now,media:base.media})}catch(e){ev={type:"change",matches:now,media:base.media}}
ls.slice().forEach(function(f){try{typeof f==="function"?f.call(o,ev):f.handleEvent(ev)}catch(e){}});if(on)try{on.call(o,ev)}catch(e){}}
function add(f){if(f&&ls.indexOf(f)<0)ls.push(f)}function rem(f){var i=ls.indexOf(f);if(i>=0)ls.splice(i,1)}
Object.defineProperties(o,{matches:{get:m},media:{value:base.media},onchange:{get:function(){return on},set:function(f){on=f}},
addEventListener:{value:function(t,f){if(t==="change")add(f)}},removeEventListener:{value:function(t,f){if(t==="change")rem(f)}},
addListener:{value:add},removeListener:{value:rem},dispatchEvent:{value:function(){return true}}});
if(base.addEventListener)base.addEventListener("change",fire);else base.addListener(fire);o._fire=fire;all.push(o);return o}
window.matchMedia=function(q){var r=/^\\s*\\(\\s*prefers-color-scheme\\s*:\\s*(dark|light)\\s*\\)\\s*$/i.exec(q||"");return r?make(q,r[1].toLowerCase()):real(q)};
function refresh(){all.forEach(function(o){o._fire()})}
addEventListener("message",function(e){if(e.origin===location.origin&&e.data&&e.data.type==="rediger-theme")refresh()});
addEventListener("storage",function(e){if(e.key===K)refresh()})})();</script>`;

// Faster drawing in the apps that draw with WebGL (Light Table, PDF Editor, and any app whose browser lacks WebGPU).
// Their interface already smooths its own edges, so the browser's 4x multisampling only costs a resolve of the whole
// window on every frame; and on laptops with two graphics chips the faster one is asked for.
const gfxShim = `<script>(function(){var g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,o){if(t==="webgl2"||t==="webgl"||t==="experimental-webgl"){o=Object.assign({powerPreference:"high-performance"},o||{});o.antialias=false}return g.call(this,t,o)}})();</script>`;

// Resolution cap for the apps that draw on a canvas (all but the ones built in this repository). The pixels drawn each frame grow with
// the square of the screen's pixel ratio, so a 3x phone or a 4K monitor does 2x to 5x the work of a 2x laptop for no visible gain.
// The cap is 2x; "Faster" in the window bar makes it 1x. The browser's device-pixel size report is hidden so the app sizes itself from
// the capped ratio and the two always agree; the canvas is then stretched to fit, so only sharpness changes.
const resShim = `<script>(function(){try{var r=window.devicePixelRatio||1,cap=localStorage.getItem("rediger-fast")==="1"?1:2;if(r>cap){Object.defineProperty(window,"devicePixelRatio",{configurable:true,get:function(){return cap}});try{delete ResizeObserverEntry.prototype.devicePixelContentBoxSize}catch(e){}}}catch(e){}})();</script>`;

// The window around each app: a slim Rédiger bar (back, fullscreen) with the app embedded below it.
// The app's script and WebAssembly start downloading as soon as this page arrives, in parallel with the frame.
const phosphor = (n) => readFileSync(`node_modules/@phosphor-icons/core/assets/regular/${n}.svg`, "utf8");
// <base> keeps relative addresses (app/, app/<file>) correct when the page is opened at /video-editor without a trailing slash.
// Redo is Ctrl+Y in these apps and Ctrl+Shift+Z in the others (the phone mode's redo button sends the one the app uses).
const REDO_WITH_Y = new Set(["deckcraft", "gridcraft", "wordcraft"]);
const shellPage = (slug, assets) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="/${BRAND[slug].route}/"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark light"><meta name="robots" content="noindex,nofollow"><title>${tabTitle(slug)}</title>
<link rel="icon" type="image/svg+xml" href="/icons/${BRAND[slug].route}.svg"><link rel="apple-touch-icon" href="/icons/${BRAND[slug].route}-180.png">
<link rel="preload" href="/__display.woff2" as="font" type="font/woff2" crossorigin>${assets.js ? `<link rel="modulepreload" href="app/${assets.js}">` : ""}${assets.wasm ? `<link rel="preload" as="fetch" type="application/wasm" crossorigin href="app/${assets.wasm}">` : ""}
<script>var t=null;try{t=localStorage.getItem("rediger-theme")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t</script>
<style>
@font-face{font-family:"Geist Variable";src:url(/__font.woff2) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Fraunces";src:url(/__display.woff2) format("woff2");font-weight:200 800;font-display:swap}
:root{--bg:#0b0b0d;--surface:#131316;--line:rgba(255,255,255,.075);--tx:#f2f1ee;--mu:#a19f99;--ac:#b9c4ff;--spring:cubic-bezier(.34,1.56,.64,1);color-scheme:dark}
@media (prefers-color-scheme:light){:root:not([data-theme="dark"]){--bg:#f4f3f0;--surface:#fbfaf8;--line:rgba(24,22,18,.09);--tx:#16150f;--mu:#5f5d57;--ac:#3f5bd9;color-scheme:light}}
:root[data-theme="light"]{--bg:#f4f3f0;--surface:#fbfaf8;--line:rgba(24,22,18,.09);--tx:#16150f;--mu:#5f5d57;--ac:#3f5bd9;color-scheme:light}
*{box-sizing:border-box}html,body{height:100%;margin:0}body{height:100dvh}html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{display:flex;flex-direction:column;background:var(--bg);color:var(--tx);font:14px/1.4 "Geist Variable",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;overflow:hidden}
.bar{position:relative;flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;height:calc(40px + env(safe-area-inset-top));padding:env(safe-area-inset-top) max(8px,env(safe-area-inset-right)) 0 max(8px,env(safe-area-inset-left));border-bottom:1px solid var(--line);background:var(--surface)}
.btn{display:inline-flex;align-items:center;gap:8px;height:30px;padding:0 10px;border:1px solid transparent;border-radius:8px;background:none;color:var(--mu);font:inherit;font-weight:600;text-decoration:none;cursor:pointer;transition:transform .15s var(--spring),background-color .15s,color .15s}
.btn:hover{background:var(--bg);color:var(--tx)}.btn:active{transform:scale(.96)}
.btn svg{width:16px;height:16px;fill:currentColor}
.acts{display:flex;align-items:center;gap:2px}
#th{padding:0 8px}#th span{display:flex}.ic-m{display:none!important}:root[data-theme="light"] .ic-s{display:none!important}:root[data-theme="light"] .ic-m{display:flex!important}
.vp{position:relative;flex:1;min-height:0;overflow:hidden;background:var(--bg)}
.vp iframe{position:absolute;left:0;top:0;width:100%;height:100%;border:0;background:var(--bg)}
.vp.zoomed iframe{width:calc(100% / var(--z,1));height:calc(100% / var(--z,1));transform:scale(var(--z,1));transform-origin:0 0}
/* Phone mode (canvas apps on a small touch screen): the app keeps its desktop layout at a virtual size and is moved and zoomed with the fingers. */
.ph-only{display:none}body.phone .ph-only{display:inline-flex}
body.phone .ttl{display:none}
.vp.phone iframe{transform-origin:0 0;will-change:transform}
.mvo{position:absolute;inset:0;z-index:3;display:none;touch-action:none;cursor:grab}
.vp.moving .mvo{display:block;box-shadow:inset 0 0 0 2px var(--ac)}
#mv[aria-pressed="true"]{background:var(--ac);color:var(--bg)}
#fast[aria-pressed="true"]{background:var(--ac);color:var(--bg)}body.phone #fast{display:none}
.mvh{position:absolute;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));z-index:4;transform:translateX(-50%);padding:8px 14px;border-radius:999px;background:var(--surface);border:1px solid var(--line);color:var(--tx);font-size:13px;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .25s}
.mvh.on{opacity:1}
#zm{min-width:52px;font-size:12.5px;font-variant-numeric:tabular-nums}
.ttl{position:absolute;left:50%;top:calc(50% + env(safe-area-inset-top) / 2);transform:translate(-50%,-50%);display:flex;align-items:center;gap:8px;max-width:calc(100% - 170px);font-family:"Fraunces",ui-serif,Georgia,serif;font-weight:500;font-size:19px;letter-spacing:-.015em;white-space:nowrap;pointer-events:none}
.ttl span{overflow:hidden;text-overflow:ellipsis}
.ttl img{width:18px;height:18px;border-radius:5px;display:block}
/* Phones: the back button keeps just its arrow so the app's name fits in the middle; buttons are full-size touch targets. */
@media (max-width:520px){.bar .lbl{display:none}.ttl{max-width:calc(100% - 290px)}}
@media (max-width:420px){.ttl img{display:none}}
@media (pointer:coarse){.bar{height:calc(46px + env(safe-area-inset-top))}.btn{height:40px;min-width:40px;justify-content:center}}
.vp{margin-bottom:env(safe-area-inset-bottom)}
.bar{animation:rdDown .45s cubic-bezier(.16,1,.3,1) both}
@keyframes rdDown{from{transform:translateY(-100%);opacity:0}}
:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.btn{transition:none}.bar{animation:none}}
</style></head><body>
<header class="bar">
<a class="btn" href="/" aria-label="Back to R&eacute;diger">${phosphor("arrow-left")}<span class="lbl">R&eacute;diger</span></a>
<div class="ttl"><img src="/icons/${BRAND[slug].route}.svg" alt=""><span>${ent(NAMES[slug])}</span></div>
<div class="acts">
${BRAND[slug].local ? "" : `<button class="btn fast-btn" id="fast" type="button" aria-pressed="false" aria-label="Faster, lower sharpness" title="Faster: draws the app at a lower sharpness (takes effect the next time you open it)">${phosphor("lightning")}</button>`}
<button class="btn ph-only" id="un" type="button" aria-label="Undo" title="Undo">${phosphor("arrow-counter-clockwise")}</button>
<button class="btn ph-only" id="re" type="button" aria-label="Redo" title="Redo">${phosphor("arrow-clockwise")}</button>
<button class="btn ph-only" id="mv" type="button" aria-pressed="false" aria-label="Move and zoom the screen with your fingers" title="Move and zoom: drag to move, pinch to zoom, double-tap to fit">${phosphor("hand")}</button>
<button class="btn" id="zm" type="button" aria-label="Interface size" title="Interface size: fit more of the app on screen">100%</button>
<button class="btn" id="th" type="button" aria-label="Switch light or dark mode" title="Light or dark mode"><span class="ic-s">${phosphor("sun")}</span><span class="ic-m">${phosphor("moon")}</span></button>
<button class="btn" id="fs" type="button" aria-label="Toggle fullscreen" title="Fullscreen">${phosphor("corners-out")}</button>
</div>
</header>
<div class="vp" id="vp"><iframe id="app" src="app/" title="${ent(NAMES[slug])}" allow="fullscreen; clipboard-read; clipboard-write; autoplay; microphone; camera; display-capture; gamepad"></iframe><div class="mvo" id="mvo"></div><div class="mvh" id="mvh" role="status"></div><script>if(location.search||location.hash)document.getElementById("app").src="app/"+location.search+location.hash</script></div>
<script>
// Light or dark: the same circular wipe as the hub. The choice is saved for the whole site and sent to the app inside, if it follows it.
(function(){
var b=document.getElementById("th"),f=document.getElementById("app"),busy=false;
function wipe(x,y,bg,flip){
  if(matchMedia("(prefers-reduced-motion: reduce)").matches||!document.body.animate){flip();return}
  var S=96,el=document.createElement("div"),flipped=false,done=false;
  el.style.cssText="position:fixed;z-index:2147483646;pointer-events:none;border-radius:50%;left:"+(x-S/2)+"px;top:"+(y-S/2)+"px;width:"+S+"px;height:"+S+"px;background:"+bg+";transform:scale(.02)";
  document.body.appendChild(el);
  var k=(Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y))+24)*2/S;
  function doFlip(){if(!flipped){flipped=true;flip()}}function fin(){if(!done){done=true;el.remove()}}
  el.animate([{transform:"scale(.02)"},{transform:"scale("+k+")"}],{duration:640,easing:"cubic-bezier(.65,0,.35,1)",fill:"forwards"}).finished.then(function(){
    doFlip();requestAnimationFrame(function(){requestAnimationFrame(function(){el.animate([{opacity:1},{opacity:0}],{duration:300,easing:"ease-out",fill:"forwards"}).finished.then(fin,fin)})})
  },function(){doFlip();fin()});
  setTimeout(function(){doFlip();fin()},2500);
}
b.onclick=function(){
  if(busy)return;busy=true;
  var next=document.documentElement.dataset.theme==="light"?"dark":"light",r=b.getBoundingClientRect();
  wipe(r.left+r.width/2,r.top+r.height/2,next==="light"?"#f4f3f0":"#0b0b0d",function(){
    document.documentElement.dataset.theme=next;
    try{localStorage.setItem("rediger-theme",next)}catch(e){}
    try{f.contentWindow.postMessage({type:"rediger-theme",theme:next},location.origin)}catch(e){}
  });
  setTimeout(function(){busy=false},1100);
};
})();
// Interface size, remembered per app: 100% (default), 85%, 70%. On a phone the canvas apps use phone mode instead (below).
(function(){var b=document.getElementById("zm"),vp=document.getElementById("vp"),f=document.getElementById("app"),key="rediger-zoom:"+location.pathname.split("/")[1];
var phone=${!BRAND[slug].local}&&matchMedia("(pointer:coarse)").matches&&Math.min(innerWidth,innerHeight)<560;
if(!phone){var L=[1,0.85,0.7],z=1;
try{var s=parseFloat(localStorage.getItem(key));if(L.indexOf(s)>=0)z=s}catch(e){}
function set(v){z=v;vp.style.setProperty("--z",String(v));vp.classList.toggle("zoomed",v!==1);b.textContent=Math.round(v*100)+"%";try{localStorage.setItem(key,String(v))}catch(e){}}
set(z);b.onclick=function(){set(L[(L.indexOf(z)+1)%L.length])};return}
// Phone mode: the app keeps its desktop layout at a virtual size of at least 820 x 560 and the whole screen is moved and zoomed with the fingers.
// "Hand" turns on Move: one finger moves, two fingers pinch, a double tap fits or zooms in; with it off, touches go to the app itself.
document.body.classList.add("phone");vp.classList.add("phone");
var mvo=document.getElementById("mvo"),mv=document.getElementById("mv"),hint=document.getElementById("mvh"),MAXZ=4;
var W=0,H=0,VW=0,VH=0,s0=1,s=1,x=0,y=0,lastW=0;
function clamp(){s=Math.min(s0*MAXZ,Math.max(s0,s));x=Math.min(0,Math.max(W-VW*s,x));y=Math.min(0,Math.max(H-VH*s,y))}
function apply(){clamp();f.style.transform="translate("+x+"px,"+y+"px) scale("+s+")";b.textContent=Math.round(s/s0*100)+"%"}
function layout(force){var r=vp.getBoundingClientRect();if(!force&&Math.abs(r.width-lastW)<40&&W)return;lastW=r.width;W=r.width;H=r.height;s0=Math.min(W/820,H/560);VW=W/s0;VH=H/s0;f.style.width=VW+"px";f.style.height=VH+"px";s=s0;x=0;y=0;apply()}
function zoomAt(cx,cy,ns){ns=Math.min(s0*MAXZ,Math.max(s0,ns));x=cx-(cx-x)*(ns/s);y=cy-(cy-y)*(ns/s);s=ns;apply()}
layout(true);addEventListener("resize",function(){layout(false)});addEventListener("orientationchange",function(){setTimeout(function(){layout(true)},250)});
b.title="Back to the whole screen";b.setAttribute("aria-label","Fit the whole screen");b.onclick=function(){s=s0;x=0;y=0;apply()};
var ht=0;function say(t){hint.textContent=t;hint.classList.add("on");clearTimeout(ht);ht=setTimeout(function(){hint.classList.remove("on")},2600)}
try{if(!localStorage.getItem("rediger-phone-hint")){localStorage.setItem("rediger-phone-hint","1");setTimeout(function(){say("Tap the hand to move and zoom the screen")},1200)}}catch(e){}
mv.onclick=function(){var on=!vp.classList.contains("moving");vp.classList.toggle("moving",on);mv.setAttribute("aria-pressed",String(on));say(on?"Drag to move, pinch to zoom, double-tap to fit":"Touches go to the app")};
var P={},lastTap=0,lastX=0,lastY=0,moved=0;
function pt(e){var r=vp.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}}
mvo.addEventListener("pointerdown",function(e){try{mvo.setPointerCapture(e.pointerId)}catch(_){}P[e.pointerId]=pt(e);moved=0;e.preventDefault()});
mvo.addEventListener("pointermove",function(e){var o=P[e.pointerId];if(!o)return;var n=pt(e),ids=Object.keys(P);
  if(ids.length>=2){var o2,k2=ids.filter(function(i){return +i!==e.pointerId})[0];o2=P[k2];
    var d0=Math.hypot(o.x-o2.x,o.y-o2.y)||1,d1=Math.hypot(n.x-o2.x,n.y-o2.y)||1,m0={x:(o.x+o2.x)/2,y:(o.y+o2.y)/2},m1={x:(n.x+o2.x)/2,y:(n.y+o2.y)/2};
    var ns=Math.min(s0*MAXZ,Math.max(s0,s*d1/d0));x=m1.x-(m0.x-x)*(ns/s);y=m1.y-(m0.y-y)*(ns/s);s=ns;apply();moved=99}
  else{x+=n.x-o.x;y+=n.y-o.y;moved+=Math.abs(n.x-o.x)+Math.abs(n.y-o.y);apply()}
  P[e.pointerId]=n;e.preventDefault()});
function up(e){var n=P[e.pointerId];delete P[e.pointerId];if(!n||Object.keys(P).length||e.type==="pointercancel")return;
  if(moved<10){var t=Date.now();if(t-lastTap<320&&Math.hypot(n.x-lastX,n.y-lastY)<30){lastTap=0;if(s>s0*1.2){s=s0;x=0;y=0;apply()}else zoomAt(n.x,n.y,s0*2.2)}else{lastTap=t;lastX=n.x;lastY=n.y}}}
mvo.addEventListener("pointerup",up);mvo.addEventListener("pointercancel",up);
// Phones have no keyboard: undo and redo send the shortcut to the app.
var redoY=${REDO_WITH_Y.has(slug)};
function sendKey(redo){var k=redo&&redoY?"y":"z",sh=redo&&!redoY;try{var w=f.contentWindow,d=w.document,t=d.querySelector("canvas")||d.body;if(t.focus)t.focus();
  ["keydown","keyup"].forEach(function(ty){t.dispatchEvent(new w.KeyboardEvent(ty,{key:sh?"Z":k,code:"Key"+k.toUpperCase(),ctrlKey:true,metaKey:true,shiftKey:sh,bubbles:true,cancelable:true}))})}catch(e){}}
document.getElementById("un").onclick=function(){sendKey(false)};document.getElementById("re").onclick=function(){sendKey(true)};
})();
// Faster: lower sharpness for a weaker graphics chip. It is read when an app starts, so it applies the next time the app is opened.
(function(){var b=document.getElementById("fast");if(!b)return;var hint=document.getElementById("mvh"),ht=0;
function on(){try{return localStorage.getItem("rediger-fast")==="1"}catch(e){return false}}
b.setAttribute("aria-pressed",String(on()));
b.onclick=function(){var v=!on();try{localStorage.setItem("rediger-fast",v?"1":"0")}catch(e){}b.setAttribute("aria-pressed",String(v));
  hint.textContent=v?"Faster is on: it applies the next time you open this app":"Faster is off: it applies the next time you open this app";hint.classList.add("on");clearTimeout(ht);ht=setTimeout(function(){hint.classList.remove("on")},3200)}})();
// iPhone Safari cannot put a page in fullscreen: hide the button where it would do nothing.
if(!document.fullscreenEnabled&&!document.webkitFullscreenEnabled)document.getElementById("fs").style.display="none";
document.getElementById("fs").onclick=function(){if(document.fullscreenElement){document.exitFullscreen()}else{document.documentElement.requestFullscreen().catch(function(){})}};
</script>
</body></html>`;

const killWorker = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: "window" })) c.navigate(c.url);
})()));
`;
const results = [];
const manifest = {};
for (const slug of Object.keys(NAMES)) {
  const src = join("apps-build", slug);
  if (!existsSync(join(src, "index.html"))) { results.push(`${slug}: MISSING (skipped)`); continue; }
  const route = BRAND[slug].route;
  const dst = `${site}/${route}/app`;
  // The precompressed .br/.gz copies are not needed; the platform compresses on the fly.
  cpSync(src, dst, { recursive: true, filter: (p) => !/\.(br|gz)$/.test(p) });
  // Safety net: any icon image still bundled with the app becomes Rédiger's icon (CI already swaps the ones compiled in).
  for (const f of readdirSync(dst)) if (/\.png$/i.test(f)) copyFileSync(`public/icons/${BRAND[slug].route}.png`, join(dst, f));
  let html = readFileSync(join(dst, "index.html"), "utf8");
  // FilmCraft stamps its files with ?v=<hash of the build>, computed before our speed optimisation. Re-stamp it from the
  // final bytes so a changed build can never be served from a cached copy under the same address.
  if (/const build = "[0-9a-f]{8,}"/.test(html)) {
    const sum = createHash("sha256");
    for (const f of readdirSync(dst).filter((n) => /_web(_bg)?\.(js|wasm)$/.test(n)).sort()) sum.update(readFileSync(join(dst, f)));
    html = html.replace(/const build = "[0-9a-f]{8,}"/, `const build = "${sum.digest("hex").slice(0, 16)}"`);
  }
  const head = `<link rel="icon" type="image/svg+xml" href="/icons/${BRAND[slug].route}.svg"><link rel="apple-touch-icon" href="/icons/${BRAND[slug].route}-180.png"><meta name="theme-color" content="#0f1013">`;
  html = html.replace(/<link[^>]+rel=["'](?:shortcut )?icon["'][^>]*>/gi, "").replace(/<link[^>]+rel=["']apple-touch-icon["'][^>]*>/gi, "");
  html = html.includes("</head>") ? html.replace("</head>", `${head}</head>`) : head + html;
  // Tab title uses the Rédiger name; make sure the document is declared UTF-8.
  html = /<title>[\s\S]*?<\/title>/i.test(html) ? html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${tabTitle(slug)}</title>`) : html.replace("</head>", `<title>${tabTitle(slug)}</title></head>`);
  if (!/<meta[^>]+charset/i.test(html)) html = html.replace("<head>", '<head><meta charset="utf-8">');
  html = html.replace(/<body[^>]*>/i, (m) => m + splash(slug, NAMES[slug]));
  html = html.replace(/<head[^>]*>/i, (m) => `${m}<base href="/${route}/app/">${gfxShim}${BRAND[slug].local ? "" : themeShim + resShim}`);
  writeFileSync(join(dst, "index.html"), html);
  // No app may install a service worker: a cache-first copy outlives updates and the sign-in.
  // An app that installed one before (Motion Graphics did) is still served by it from the browser's cache, an old copy
  // that never updates. The same address now holds a worker that removes itself, empties its caches and reloads the
  // pages it controlled, so they fetch the current build from the network.
  for (const f of ["sw.js", "service-worker.js"]) writeFileSync(join(dst, f), killWorker);
  // What this app downloads first, so the window (and the hub, on hover) can start fetching it early.
  // (The apps built from this repository load their WebAssembly only when a task needs it, so there is nothing to preload.)
  let wasm = BRAND[slug].local ? null : readdirSync(dst).find((f) => f.endsWith(".wasm")) ?? null;
  let js = (html.match(/from\s+["']\.\/([^"']+\.js)["']/) ?? [])[1] ?? (html.match(/<script[^>]+type="module"[^>]+src="\.\/([^"]+\.js)"/) ?? [])[1] ?? null;
  // Some apps (FilmCraft) request their files as name?v=<build>, so the preload URL must carry the same query.
  const build = (html.match(/const build = "([0-9a-f]{8,})"/) ?? [])[1];
  if (build) {
    js ??= readdirSync(dst).find((f) => /_web\.js$/.test(f)) ?? null;
    js = js && `${js}?v=${build}`;
    wasm = wasm && `${wasm}?v=${build}`;
  }
  manifest[route] = { js, wasm };
  writeFileSync(`${site}/${route}/index.html`, shellPage(slug, { js, wasm }));
  results.push(`${slug}: ok (${readdirSync(dst).length} files; js=${js}, wasm=${wasm})`);
}
writeFileSync(`${site}/apps.json`, JSON.stringify(manifest));

// Edge gate function
mkdirSync(`${out}/functions/_gate.func`, { recursive: true });
await build({ entryPoints: ["gate/gate.js"], bundle: true, format: "esm", platform: "browser", target: "es2022", minify: true, outfile: `${out}/functions/_gate.func/index.js`, conditions: ["edge-light", "worker", "browser"], loader: { ".woff2": "binary", ".png": "binary", ".svg": "text" }, define: { "process.env.NODE_ENV": '"production"', __GATE_KEY__: JSON.stringify(GATE_KEY) } });
writeFileSync(`${out}/functions/_gate.func/.vc-config.json`, JSON.stringify({ runtime: "edge", entrypoint: "index.js" }));

writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    // Old addresses (the open-source project names) forward to the new ones.
    // Each app's earlier addresses ("was" in brand.json) forward to its current one as well.
    ...Object.entries(BRAND).flatMap(([slug, b]) => [
      { src: `^/apps/${slug}(?:/.*)?$`, status: 308, headers: { Location: `/${b.route}` } },
      ...(b.was ?? []).map((old) => ({ src: `^/${old}(?:/.*)?$`, status: 308, headers: { Location: `/${b.route}` } })),
    ]),
    // The static site is only reachable by the gate, which presents the internal key.
    { src: "^/_s/.*", missing: [{ type: "header", key: "x-gate-key", value: GATE_KEY }], status: 404 },
    { handle: "filesystem" },
    // A missing file under /_s/ is a plain 404 (otherwise the request would loop back into the gate).
    { src: "^/_s/.*", status: 404 },
    { src: "/(.*)", dest: "/_gate" },
  ],
}, null, 2));
console.log(results.join("\n"));
