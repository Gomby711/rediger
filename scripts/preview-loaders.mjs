// Usage: node scripts/preview-loaders.mjs <out.html>
// Writes a page with every app's loading screen side by side (for reviewing them in a browser).
//   ?t=0.7       freezes every animation 0.7s into its timeline, to inspect the choreography frame by frame
//   ?theme=light shows the light theme
import { readFileSync, writeFileSync } from "node:fs";
import { loaderCss, loaderParts } from "./loaders.mjs";

const brand = JSON.parse(readFileSync("src/brand.json", "utf8"));
const parts = Object.keys(brand).map((slug) => ({ slug, label: brand[slug].name, ...loaderParts(slug, brand[slug].name) }));
const cells = parts.map((p) => `<div class="c" style="--c:${p.color}">${p.tile}<h1 class="nm">${p.name ?? p.label}</h1></div>`).join("");
const html = `<!doctype html><meta charset="utf-8"><title>Loaders</title>
<style>body{margin:0;background:#0e0f11;color:#ececee;font:15px system-ui}
#rd-splash{--sh:rgba(0,0,0,.42);display:grid;grid-template-columns:repeat(6,1fr);gap:48px 24px;padding:56px 32px}
#rd-splash[data-theme=light]{--sh:rgba(20,22,28,.16)}
.c{display:flex;flex-direction:column;align-items:center}h1{margin:22px 0 0;font-size:18px;font-weight:600}
${loaderCss}
${parts.map((p) => p.css).join("\n")}</style>
<div id="rd-splash">${cells}</div>
<script>
var q=new URLSearchParams(location.search),t=q.get("t");
if(q.get("theme")==="light"){document.getElementById("rd-splash").dataset.theme="light";document.body.style.background="#f5f5f6";document.body.style.color="#15161a"}
if(t!==null){var s=document.createElement("style");s.textContent="#rd-splash *{animation-play-state:paused !important;animation-delay:calc(var(--t,0s) - "+t+"s) !important}";document.head.appendChild(s)}
</script>`;
writeFileSync(process.argv[2], html);
console.log("wrote", process.argv[2]);
