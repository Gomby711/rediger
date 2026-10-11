// Usage: node scripts/assemble.mjs
// Inputs : dist/ (vite hub build), apps-build/<slug>/ (wasm artifacts), .secrets.json (GATE_KEY)
// Output : .vercel/output with static/_s (hub + /apps/<slug>/), the edge gate function, and config.json
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

const NAMES = {
  photocraft: "PhotoCraft", lightcraft: "LightCraft", designcraft: "DesignCraft", cadcraft: "CADCraft",
  filmcraft: "FilmCraft", soundcraft: "SoundCraft", wordcraft: "WordCraft", gridcraft: "GridCraft",
  deckcraft: "DeckCraft", pdfcraft: "PDFCraft",
};
const { GATE_KEY } = JSON.parse(readFileSync(".secrets.json", "utf8"));
const out = ".vercel/output";
const site = `${out}/static/_s`;
rmSync(out, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
cpSync("dist", site, { recursive: true });

const splash = (slug, name) => `
<style>
#rd-splash{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:#0f1013;color:#f2f3f7;font:500 14px/1.4 Inter,system-ui,sans-serif;transition:opacity .55s ease,visibility .55s}
#rd-splash.rd-out{opacity:0;visibility:hidden;pointer-events:none}
#rd-splash .rd-box{text-align:center}
#rd-splash img{width:112px;height:112px;border-radius:26px;box-shadow:0 18px 50px rgba(0,0,0,.55);animation:rdIn .7s cubic-bezier(.34,1.56,.64,1) both,rdFloat 2.6s ease-in-out .7s infinite}
#rd-splash h1{margin:22px 0 4px;font:600 22px/1 Georgia,serif;letter-spacing:-.01em}
#rd-splash p{margin:0;color:#a7abb8}
#rd-splash .rd-bar{width:170px;height:3px;margin:20px auto 0;border-radius:3px;background:#2c2d35;overflow:hidden}
#rd-splash .rd-bar i{display:block;width:40%;height:100%;border-radius:3px;background:linear-gradient(90deg,#3b82f6,#ec1e5a);animation:rdBar 1.2s ease-in-out infinite}
#rd-splash a{display:inline-block;margin-top:26px;color:#6f7482;text-decoration:none;font-size:13px}
#rd-splash a:hover{color:#f2f3f7}
@keyframes rdIn{from{opacity:0;transform:scale(.6) rotate(-8deg)}to{opacity:1;transform:none}}
@keyframes rdFloat{50%{transform:translateY(-6px)}}
@keyframes rdBar{from{transform:translateX(-110%)}to{transform:translateX(260%)}}
@media (prefers-reduced-motion:reduce){#rd-splash img,#rd-splash .rd-bar i{animation:none}}
</style>
<div id="rd-splash"><div class="rd-box"><img src="/icons/${slug}.svg" alt=""><h1>${name}</h1><p>Loading…</p><div class="rd-bar"><i></i></div><a href="/">&larr; Back to R&eacute;diger</a></div></div>
<script>
(function(){var s=document.getElementById("rd-splash"),t0=Date.now(),hid=false;
function hide(){if(hid)return;hid=true;var w=Math.max(0,900-(Date.now()-t0));setTimeout(function(){s.classList.add("rd-out");setTimeout(function(){s.remove()},700)},w)}
var iv=setInterval(function(){var done=performance.getEntriesByType("resource").some(function(e){return /\\.wasm/.test(e.name)&&e.responseEnd>0});
var legacy=document.querySelector('[id$="_loading"]');if(done&&Date.now()-t0>1800){clearInterval(iv);setTimeout(hide,1400)}
if(!legacy&&Date.now()-t0>4000&&done){clearInterval(iv);hide()}},250);
setTimeout(function(){clearInterval(iv);hide()},90000);})();
</script><script src="/session.js" defer></script>`;

const results = [];
for (const slug of Object.keys(NAMES)) {
  const src = join("apps-build", slug);
  if (!existsSync(join(src, "index.html"))) { results.push(`${slug}: MISSING (skipped)`); continue; }
  const dst = `${site}/apps/${slug}`;
  // The precompressed .br/.gz copies are not needed; the platform compresses on the fly.
  cpSync(src, dst, { recursive: true, filter: (p) => !/\.(br|gz)$/.test(p) });
  let html = readFileSync(join(dst, "index.html"), "utf8");
  const head = `<link rel="icon" type="image/svg+xml" href="/icons/${slug}.svg"><link rel="apple-touch-icon" href="/icons/${slug}-180.png"><meta name="theme-color" content="#0f1013">`;
  html = html.replace(/<link[^>]+rel=["'](?:shortcut )?icon["'][^>]*>/gi, "").replace(/<link[^>]+rel=["']apple-touch-icon["'][^>]*>/gi, "");
  html = html.includes("</head>") ? html.replace("</head>", `${head}</head>`) : head + html;
  html = html.replace(/<body[^>]*>/i, (m) => m + splash(slug, NAMES[slug]));
  writeFileSync(join(dst, "index.html"), html);
  results.push(`${slug}: ok (${readdirSync(dst).length} files)`);
}

// Edge gate function
mkdirSync(`${out}/functions/_gate.func`, { recursive: true });
await build({ entryPoints: ["gate/gate.js"], bundle: true, format: "esm", platform: "browser", target: "es2022", minify: true, outfile: `${out}/functions/_gate.func/index.js`, conditions: ["edge-light", "worker", "browser"], define: { "process.env.NODE_ENV": '"production"' } });
writeFileSync(`${out}/functions/_gate.func/.vc-config.json`, JSON.stringify({ runtime: "edge", entrypoint: "index.js" }));

writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    // The static site is only reachable by the gate, which presents the internal key.
    { src: "^/_s/.*", missing: [{ type: "header", key: "x-gate-key", value: GATE_KEY }], status: 404 },
    { handle: "filesystem" },
    { src: "/(.*)", dest: "/_gate" },
  ],
}, null, 2));
console.log(results.join("\n"));
