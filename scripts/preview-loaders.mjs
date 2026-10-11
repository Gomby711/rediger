// Usage: node scripts/preview-loaders.mjs <out.html>
// Writes a page with all ten app loading animations side by side (for reviewing them in a browser).
//   ?t=0.7  freezes every animation 0.7s into the timeline so the choreography can be inspected frame by frame.
import { readFileSync, writeFileSync } from "node:fs";
import { loaderCss, loaderParts } from "./loaders.mjs";

const brand = JSON.parse(readFileSync("src/brand.json", "utf8"));
const parts = Object.keys(brand).map((slug) => ({ slug, label: brand[slug].name, ...loaderParts(slug, brand[slug].name) }));
const cells = parts.map((p) => `<div class="c rd-box">${p.tile}<h1 class="nm">${p.name ?? p.label}</h1></div>`).join("");
const html = `<!doctype html><meta charset="utf-8"><title>Loaders</title>
<style>body{margin:0;background:#0e0f11;color:#ececee;font:15px system-ui}
#rd-splash{display:grid;grid-template-columns:repeat(5,1fr);gap:56px 28px;padding:56px 36px;overflow:hidden}
.c{display:flex;flex-direction:column;align-items:center;justify-content:center;position:relative;overflow:hidden;height:210px;border:1px solid #25272c;border-radius:12px}
.c .dkr{position:absolute!important;inset:-60px!important}h1{margin:16px 0 0;font-size:16px;font-weight:600}
${loaderCss}
${parts.map((p) => p.css).join("\n")}</style>
<div id="rd-splash">${cells}</div>
<button onclick="location.reload()" style="position:fixed;right:12px;bottom:12px">replay</button>
<script>
var t = new URLSearchParams(location.search).get("t");
if (t !== null) { var s = document.createElement("style"); s.textContent = "#rd-splash *{animation-play-state:paused !important;animation-delay:calc(var(--t,0s) - " + t + "s) !important}"; document.head.appendChild(s); }
</script>`;
writeFileSync(process.argv[2], html);
console.log("wrote", process.argv[2]);
