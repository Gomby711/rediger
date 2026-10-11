// Usage: node scripts/preview-loaders.mjs <out.html>
// Writes a page with all ten app loading animations side by side (for reviewing them in a browser).
import { writeFileSync } from "node:fs";
import { loaderCss, loaderSvg } from "./loaders.mjs";

const brand = JSON.parse((await import("node:fs")).readFileSync("src/brand.json", "utf8"));
const cells = Object.keys(brand).map((slug) => `<div class="c">${loaderSvg(slug)}<b>${brand[slug].name}</b></div>`).join("");
const html = `<!doctype html><meta charset="utf-8"><title>Loaders</title>
<style>body{margin:0;background:#0e0f11;color:#ececee;font:14px system-ui}
#rd-splash{display:grid;grid-template-columns:repeat(5,1fr);gap:28px;padding:36px}
.c{display:flex;flex-direction:column;align-items:center;gap:12px}
${loaderCss}</style>
<div id="rd-splash">${cells}</div>
<button onclick="location.reload()" style="position:fixed;right:12px;bottom:12px">replay</button>
<script>
// ?t=0.7 freezes every animation at 0.7s into the timeline so the choreography can be inspected frame by frame.
var t = new URLSearchParams(location.search).get("t");
if (t !== null) { var s = document.createElement("style"); s.textContent = "#rd-splash *{animation-play-state:paused !important;animation-delay:calc(var(--t,0s) - " + t + "s) !important}"; document.head.appendChild(s); }
</script>`;
writeFileSync(process.argv[2], html);
console.log("wrote", process.argv[2]);
