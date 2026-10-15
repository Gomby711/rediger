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
@font-face{font-family:"Bricolage Grotesque";src:url(/__display.woff2) format("woff2");font-weight:200 800;font-display:block}
#rd-splash{--bg:#0b0b0d;--tx:#f2f1ee;--mu:#a19f99;--ln:rgba(255,255,255,.1);--sh:rgba(0,0,0,.42);position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:var(--bg);color:var(--tx);font:15px/1.5 "Geist Variable",ui-sans-serif,system-ui,sans-serif;transition:opacity .5s cubic-bezier(.4,0,.2,1),visibility .5s}
#rd-splash[data-theme="light"]{--bg:#f4f3f0;--tx:#16150f;--mu:#5f5d57;--ln:rgba(24,22,18,.12);--sh:rgba(40,30,10,.18)}
#rd-splash.rd-out{opacity:0;visibility:hidden;pointer-events:none}
#rd-splash .rd-box{display:flex;flex-direction:column;align-items:center;transition:transform .5s cubic-bezier(.4,0,.2,1)}
#rd-splash.rd-out .rd-box{transform:scale(1.02)}
#rd-splash h1{margin:24px 0 0;font-family:"Bricolage Grotesque",ui-sans-serif,system-ui,sans-serif;font-size:30px;font-weight:700;line-height:1.1;letter-spacing:-.03em;animation:rdName .8s cubic-bezier(.22,1,.36,1) .45s both}
@keyframes rdName{from{opacity:0;transform:translateY(6px);letter-spacing:.08em}}
#rd-splash .rd-bar{position:relative;width:132px;height:2px;margin-top:18px;border-radius:2px;background:var(--ln);overflow:hidden;animation:rdF .4s ease .35s both}
#rd-splash .rd-bar b{position:absolute;inset:0;background:var(--c);transform:scaleX(0);transform-origin:left center;animation:rdFill ${LOADER_MS / 1000}s cubic-bezier(.65,0,.35,1) forwards,rdF .3s ease ${LOADER_MS / 1000}s reverse forwards}
#rd-splash .rd-bar i{position:absolute;top:0;bottom:0;width:35%;background:var(--c);opacity:0;animation:rdF .3s ease ${LOADER_MS / 1000}s forwards,rdBar 1.3s cubic-bezier(.65,0,.35,1) ${LOADER_MS / 1000}s infinite}
@keyframes rdFill{to{transform:none}}
@keyframes rdBar{from{transform:translateX(-110%)}to{transform:translateX(300%)}}
@keyframes rdF{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){#rd-splash h1,#rd-splash .rd-bar,#rd-splash .rd-bar b{animation:none}#rd-splash .rd-bar b{transform:none;opacity:.5}#rd-splash .rd-bar i{display:none}}
${loaderCss}
${L.css}
</style>
<div id="rd-splash" role="status" aria-live="polite" style="--c:${L.color}"><div class="rd-box">${L.tile}<h1 class="nm">${L.name ?? ent(name)}</h1><div class="rd-bar"><b></b><i></i></div></div></div>
<script>
(function(){var s=document.getElementById("rd-splash"),t0=Date.now(),MIN=${LOADER_MS},ready=false,hid=false,wasmAt=0,th=null;
try{th=localStorage.getItem("rediger-theme")}catch(e){}
if(th!=="light"&&th!=="dark")th=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";
s.dataset.theme=th;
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

// The window around each app: a slim Rédiger bar (back, fullscreen) with the app embedded below it.
// The app's script and WebAssembly start downloading as soon as this page arrives, in parallel with the frame.
const phosphor = (n) => readFileSync(`node_modules/@phosphor-icons/core/assets/regular/${n}.svg`, "utf8");
// <base> keeps relative addresses (app/, app/<file>) correct when the page is opened at /video-editor without a trailing slash.
const shellPage = (slug, assets) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="/${BRAND[slug].route}/"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark light"><meta name="robots" content="noindex,nofollow"><title>${tabTitle(slug)}</title>
<link rel="icon" type="image/svg+xml" href="/icons/${BRAND[slug].route}.svg"><link rel="apple-touch-icon" href="/icons/${BRAND[slug].route}-180.png">
<link rel="preload" href="/__display.woff2" as="font" type="font/woff2" crossorigin>${assets.js ? `<link rel="modulepreload" href="app/${assets.js}">` : ""}${assets.wasm ? `<link rel="preload" as="fetch" type="application/wasm" crossorigin href="app/${assets.wasm}">` : ""}
<script>var t=null;try{t=localStorage.getItem("rediger-theme")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t</script>
<style>
@font-face{font-family:"Geist Variable";src:url(/__font.woff2) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Bricolage Grotesque";src:url(/__display.woff2) format("woff2");font-weight:200 800;font-display:swap}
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
#zm{min-width:52px;font-size:12.5px;font-variant-numeric:tabular-nums}
.ttl{position:absolute;left:50%;top:calc(50% + env(safe-area-inset-top) / 2);transform:translate(-50%,-50%);display:flex;align-items:center;gap:8px;max-width:calc(100% - 170px);font-family:"Bricolage Grotesque",ui-sans-serif,system-ui,sans-serif;font-weight:600;font-size:17px;letter-spacing:-.02em;white-space:nowrap;pointer-events:none}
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
<button class="btn" id="zm" type="button" aria-label="Interface size" title="Interface size: fit more of the app on screen">100%</button>
<button class="btn" id="th" type="button" aria-label="Switch light or dark mode" title="Light or dark mode"><span class="ic-s">${phosphor("sun")}</span><span class="ic-m">${phosphor("moon")}</span></button>
<button class="btn" id="fs" type="button" aria-label="Toggle fullscreen" title="Fullscreen">${phosphor("corners-out")}</button>
</div>
</header>
<div class="vp" id="vp"><iframe id="app" src="app/" title="${ent(NAMES[slug])}" allow="fullscreen; clipboard-read; clipboard-write; autoplay; microphone; camera; display-capture; gamepad"></iframe><script>if(location.search||location.hash)document.getElementById("app").src="app/"+location.search+location.hash</script></div>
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
// Interface size, remembered per app: 100% (default), 85%, 70%.
(function(){var b=document.getElementById("zm"),vp=document.getElementById("vp"),key="rediger-zoom:"+location.pathname.split("/")[1],W=innerWidth,ph=W<760&&${!BRAND[slug].local},fit=Math.round(Math.min(1,W/820)*100)/100,L=ph?[fit,Math.min(1,Math.round(fit*1.35*100)/100),1].filter(function(v,i,a){return a.indexOf(v)===i}):[1,0.85,0.7],z=L[0];
// On a phone the apps open as their whole desktop layout scaled to fit (about 820px wide), and the size button steps up from there to full size.
try{var s=parseFloat(localStorage.getItem(key));if(L.indexOf(s)>=0)z=s}catch(e){}
function set(v){z=v;vp.style.setProperty("--z",String(v));vp.classList.toggle("zoomed",v!==1);b.textContent=Math.round(v*100)+"%";try{localStorage.setItem(key,String(v))}catch(e){}}
set(z);b.onclick=function(){set(L[(L.indexOf(z)+1)%L.length])};})();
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
  html = html.replace(/<head[^>]*>/i, (m) => `${m}<base href="/${route}/app/">${gfxShim}${BRAND[slug].local ? "" : themeShim}`);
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
