// Usage: node scripts/assemble.mjs
// Inputs : dist/ (vite hub build), apps-build/<slug>/ (wasm artifacts), .secrets.json (GATE_KEY)
// Output : .vercel/output with static/_s (hub + /apps/<slug>/), the edge gate function, and config.json
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

// Names live in src/brand.json (shared with the hub). Non-ASCII is written as HTML entities so accents survive any encoding.
const BRAND = JSON.parse(readFileSync("src/brand.json", "utf8"));
const NAMES = Object.fromEntries(Object.entries(BRAND).map(([slug, b]) => [slug, b.name]));
const ent = (s) => s.replace(/[^\x00-\x7f]/g, (c) => `&#${c.codePointAt(0)};`);
const { GATE_KEY } = JSON.parse(readFileSync(".secrets.json", "utf8"));
const out = ".vercel/output";
const site = `${out}/static/_s`;
rmSync(out, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
cpSync("dist", site, { recursive: true });

const splash = (slug, name) => `
<style>
@font-face{font-family:"Geist Variable";src:url(/__font.woff2) format("woff2");font-weight:100 900;font-display:swap}
#rd-splash{--bg:#0e0f11;--tx:#ececee;--mu:#8c9099;--ln:#25272c;position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:var(--bg);color:var(--tx);font:15px/1.5 "Geist Variable",ui-sans-serif,system-ui,sans-serif;transition:opacity .4s ease,visibility .4s}
@media (prefers-color-scheme:light){#rd-splash{--bg:#f5f5f6;--tx:#15161a;--mu:#62666f;--ln:#dcdde1}}
#rd-splash.rd-out{opacity:0;visibility:hidden;pointer-events:none}
#rd-splash .rd-box{width:200px;text-align:left}
#rd-splash img{width:72px;height:72px;border-radius:17px;display:block}
#rd-splash h1{margin:20px 0 2px;font-size:19px;font-weight:600;letter-spacing:-.01em}
#rd-splash p{margin:0;color:var(--mu);font-size:14px}
#rd-splash .rd-bar{height:2px;margin-top:18px;background:var(--ln);overflow:hidden}
#rd-splash .rd-bar i{display:block;width:35%;height:100%;background:var(--tx);animation:rdBar 1.3s cubic-bezier(.4,0,.2,1) infinite}
#rd-splash a{display:inline-block;margin-top:22px;color:var(--mu);font-size:13px;text-decoration:none}
#rd-splash a:hover{color:var(--tx)}
@keyframes rdBar{from{transform:translateX(-110%)}to{transform:translateX(300%)}}
@media (prefers-reduced-motion:reduce){#rd-splash .rd-bar i{animation:none;width:100%;opacity:.4}}
</style>
<div id="rd-splash" role="status" aria-live="polite"><div class="rd-box"><img src="/icons/${slug}.svg" alt=""><h1>${ent(name)}</h1><p>Built on ${ent(BRAND[slug].upstream)}</p><div class="rd-bar"><i></i></div><a href="/" target="_top">Back to R&eacute;diger</a></div></div>
<script>
(function(){var s=document.getElementById("rd-splash"),t0=Date.now(),hid=false;
function hide(){if(hid)return;hid=true;var w=Math.max(0,700-(Date.now()-t0));setTimeout(function(){s.classList.add("rd-out");setTimeout(function(){s.remove()},500)},w)}
var iv=setInterval(function(){var done=performance.getEntriesByType("resource").some(function(e){return /\\.wasm/.test(e.name)&&e.responseEnd>0});
var legacy=document.querySelector('[id$="_loading"]');if(done&&Date.now()-t0>1800){clearInterval(iv);setTimeout(hide,1400)}
if(!legacy&&Date.now()-t0>4000&&done){clearInterval(iv);hide()}},250);
setTimeout(function(){clearInterval(iv);hide()},90000);})();
</script><script src="/session.js" defer></script>`;
// The window around each app: Rédiger's own top bar with the app embedded below it.
const phosphor = (n) => readFileSync(`node_modules/@phosphor-icons/core/assets/regular/${n}.svg`, "utf8");
const shellPage = (slug) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light"><meta name="robots" content="noindex,nofollow"><title>${ent(NAMES[slug])}</title>
<link rel="icon" type="image/svg+xml" href="/icons/${slug}.svg"><link rel="apple-touch-icon" href="/icons/${slug}-180.png">
<script>try{var t=localStorage.getItem("rediger-theme");if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
<style>
@font-face{font-family:"Geist Variable";src:url(/__font.woff2) format("woff2");font-weight:100 900;font-display:swap}
:root{--bg:#0e0f11;--surface:#15161a;--line:#25272c;--tx:#ececee;--mu:#8c9099;--fa:#5f636d;--ac:#8aa0ff;--spring:cubic-bezier(.34,1.56,.64,1);color-scheme:dark}
@media (prefers-color-scheme:light){:root:not([data-theme="dark"]){--bg:#f5f5f6;--surface:#fff;--line:#dcdde1;--tx:#15161a;--mu:#62666f;--fa:#8d919a;--ac:#3f5bd9;color-scheme:light}}
:root[data-theme="light"]{--bg:#f5f5f6;--surface:#fff;--line:#dcdde1;--tx:#15161a;--mu:#62666f;--fa:#8d919a;--ac:#3f5bd9;color-scheme:light}
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{display:flex;flex-direction:column;background:var(--bg);color:var(--tx);font:14px/1.4 "Geist Variable",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;overflow:hidden}
.bar{flex:none;display:flex;align-items:center;gap:14px;height:48px;padding:0 12px 0 10px;border-bottom:1px solid var(--line);background:var(--surface)}
.btn{display:inline-flex;align-items:center;gap:8px;height:34px;padding:0 12px;border:1px solid transparent;border-radius:8px;background:none;color:var(--mu);font:inherit;font-weight:600;text-decoration:none;cursor:pointer;transition:transform .15s var(--spring),background-color .15s,color .15s}
.btn:hover{background:var(--bg);color:var(--tx)}.btn:active{transform:scale(.96)}
.btn svg{width:16px;height:16px;fill:currentColor}
.app{display:flex;align-items:center;gap:10px;min-width:0}
.app img{width:26px;height:26px;border-radius:7px;display:block}
.app b{font-weight:600;font-size:15px;letter-spacing:-.005em}
.app span{color:var(--fa);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp{flex:1}
iframe{flex:1;width:100%;min-height:0;border:0;background:var(--bg)}
:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
@media (max-width:560px){.app span,.btn .t{display:none}}
@media (prefers-reduced-motion:reduce){.btn{transition:none}}
</style></head><body>
<header class="bar">
<a class="btn" href="/" aria-label="Back to R&eacute;diger">${phosphor("arrow-left")}<span class="t">R&eacute;diger</span></a>
<div class="app"><img src="/icons/${slug}.svg" alt=""><b>${ent(NAMES[slug])}</b><span>built on ${ent(BRAND[slug].upstream)}</span></div>
<div class="sp"></div>
<button class="btn" id="fs" type="button" aria-label="Toggle fullscreen" title="Fullscreen">${phosphor("corners-out")}</button>
</header>
<iframe id="app" src="app/" title="${ent(NAMES[slug])}" allow="fullscreen; clipboard-read; clipboard-write; autoplay; microphone; camera; display-capture; gamepad"></iframe>
<script>
document.getElementById("fs").onclick=function(){if(document.fullscreenElement){document.exitFullscreen()}else{document.documentElement.requestFullscreen().catch(function(){})}};
</script>
</body></html>`;

const results = [];
for (const slug of Object.keys(NAMES)) {
  const src = join("apps-build", slug);
  if (!existsSync(join(src, "index.html"))) { results.push(`${slug}: MISSING (skipped)`); continue; }
  const dst = `${site}/apps/${slug}/app`;
  // The precompressed .br/.gz copies are not needed; the platform compresses on the fly.
  cpSync(src, dst, { recursive: true, filter: (p) => !/\.(br|gz)$/.test(p) });
  // Swap the upstream apps' own bundled icon images (loader/favicon art) for Rédiger's icon.
  for (const f of readdirSync(dst)) if (/\.png$/i.test(f)) copyFileSync(`public/icons/${slug}.png`, join(dst, f));
  let html = readFileSync(join(dst, "index.html"), "utf8");
  const head = `<link rel="icon" type="image/svg+xml" href="/icons/${slug}.svg"><link rel="apple-touch-icon" href="/icons/${slug}-180.png"><meta name="theme-color" content="#0f1013">`;
  html = html.replace(/<link[^>]+rel=["'](?:shortcut )?icon["'][^>]*>/gi, "").replace(/<link[^>]+rel=["']apple-touch-icon["'][^>]*>/gi, "");
  html = html.includes("</head>") ? html.replace("</head>", `${head}</head>`) : head + html;
  // Tab title uses the Rédiger name; make sure the document is declared UTF-8.
  html = /<title>[\s\S]*?<\/title>/i.test(html) ? html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${ent(NAMES[slug])}</title>`) : html.replace("</head>", `<title>${ent(NAMES[slug])}</title></head>`);
  if (!/<meta[^>]+charset/i.test(html)) html = html.replace("<head>", '<head><meta charset="utf-8">');
  html = html.replace(/<body[^>]*>/i, (m) => m + splash(slug, NAMES[slug]));
  writeFileSync(join(dst, "index.html"), html);
  writeFileSync(`${site}/apps/${slug}/index.html`, shellPage(slug));
  results.push(`${slug}: ok (${readdirSync(dst).length} files)`);
}

// Edge gate function
mkdirSync(`${out}/functions/_gate.func`, { recursive: true });
await build({ entryPoints: ["gate/gate.js"], bundle: true, format: "esm", platform: "browser", target: "es2022", minify: true, outfile: `${out}/functions/_gate.func/index.js`, conditions: ["edge-light", "worker", "browser"], loader: { ".woff2": "binary", ".svg": "text" }, define: { "process.env.NODE_ENV": '"production"' } });
writeFileSync(`${out}/functions/_gate.func/.vc-config.json`, JSON.stringify({ runtime: "edge", entrypoint: "index.js" }));

writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    // The static site is only reachable by the gate, which presents the internal key.
    { src: "^/_s/.*", missing: [{ type: "header", key: "x-gate-key", value: GATE_KEY }], status: 404 },
    { handle: "filesystem" },
    // A missing file under /_s/ is a plain 404 (otherwise the request would loop back into the gate).
    { src: "^/_s/.*", status: 404 },
    { src: "/(.*)", dest: "/_gate" },
  ],
}, null, 2));
console.log(results.join("\n"));
