// Usage: node scripts/preview-loaders.mjs <out.html>
// Writes a page with every app's loading screen side by side (for reviewing them in a browser).
//   ?t=0.7      freezes every animation 0.7s into its timeline, to inspect the choreography frame by frame
//   ?theme=light shows the light theme
import { readFileSync, writeFileSync } from "node:fs";
import { loaderCss, loaderParts } from "./loaders.mjs";

const brand = JSON.parse(readFileSync("src/brand.json", "utf8"));
const parts = Object.keys(brand).map((slug) => ({ slug, label: brand[slug].name, ...loaderParts(slug, brand[slug].name) }));
// Scene CSS is scoped to #rd-splash in the app, so each cell carries that id's styles through a shared wrapper.
const cells = parts.map((p) => `<div class="c" style="--c:${p.color}">${p.stage}<div class="cap"><img src="../public/icons/${p.slug}.svg"><b>${p.name ?? p.label}</b></div><small>${p.tag}</small></div>`).join("");
const html = `<!doctype html><meta charset="utf-8"><title>Loaders</title>
<style>body{margin:0;background:#0e0f11;color:#ececee;font:14px system-ui}
#rd-splash{--bg:#0e0f11;--pane:#15161a;--ln:#2a2c33;--tx:#ececee;--mu:#8c9099;display:grid;grid-template-columns:repeat(2,1fr);gap:40px 28px;padding:32px}
#rd-splash[data-theme=light]{--bg:#f5f5f6;--pane:#fff;--ln:#d6d8dd;--tx:#15161a;--mu:#6b6f78;background:#f5f5f6;color:#15161a}
.c{display:flex;flex-direction:column;align-items:center;gap:10px;border:1px solid var(--ln);border-radius:12px;padding:16px}
.c .st{width:100%!important}.cap{display:flex;gap:8px;align-items:center;font-size:16px}.cap img{width:22px;height:22px;border-radius:6px}small{color:var(--mu)}
${loaderCss}
${parts.map((p) => p.css).join("\n")}</style>
<div id="rd-splash">${cells}</div>
<script>
var q=new URLSearchParams(location.search),t=q.get("t");
if(q.get("theme")==="light"){document.getElementById("rd-splash").dataset.theme="light";document.body.style.background="#f5f5f6"}
if(t!==null){var s=document.createElement("style");s.textContent="#rd-splash *{animation-play-state:paused !important;animation-delay:calc(var(--t,0s) - "+t+"s) !important}";document.head.appendChild(s)}
</script>`;
writeFileSync(process.argv[2], html);
console.log("wrote", process.argv[2]);
