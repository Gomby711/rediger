// Swatch tool: a colour-book drawer that opens beside any window, so a colour can be taken from the library while working in an app.
// Three views of the same library (a mosaic, a hue map, the book itself), a specimen card for the chosen colour, and a palette strip you build
// by dragging chips onto it. Hover a chip to see it on a paint-chip card, click to copy its hex. It takes its colours from the page it opens on.
import { BOOKS, CHIPS, FAMILIES, type Chip, type Rgb, cmyk, closestTo, dE, hexRgb, hslRgb, ink, ratio, rgbHex, rgbLab, seen } from "./swatchcore";

const CSS = `
.swt { --f: var(--text, var(--tx, #f6ede3)); --m: var(--muted, var(--mu, #ab9d8c)); --l: var(--line, rgba(255,226,196,.14)); --b: var(--bg, #0d0a08); --s: var(--surface, #15110e); --a: var(--accent, var(--ac, #e08a4a));
  --serif: var(--serif, "Fraunces Variable", "Fraunces", Georgia, serif); --mono: var(--mono, "Geist Mono Variable", ui-monospace, "SF Mono", Menlo, monospace); --ease: cubic-bezier(.16,1,.3,1); --spring: cubic-bezier(.34,1.56,.64,1);
  position: fixed; z-index: 2147483000; top: var(--swt-top, 0); right: 0; bottom: 0; width: min(392px, 100vw); display: flex; flex-direction: column; color: var(--f); background: var(--s);
  font: 13px/1.4 "Geist Variable", system-ui, sans-serif; border-left: 1px solid var(--l); box-shadow: -30px 0 60px -30px rgba(0,0,0,.6);
  transform: translateX(104%); visibility: hidden; transition: transform .5s var(--ease), visibility 0s .5s; }
.swt.on { transform: none; visibility: visible; transition: transform .5s var(--ease), visibility 0s; }
@media (max-width: 640px) { .swt { top: auto; width: 100vw; height: 82vh; border-left: 0; border-top: 1px solid var(--l); transform: translateY(104%); } .swt.on { transform: none; } }
.swt *, .swt *::before, .swt *::after { box-sizing: border-box; }
.swt button, .swt input { font: inherit; color: inherit; }
.swt button { cursor: pointer; }
.swt-top { display: flex; align-items: baseline; gap: 12px; padding: 16px 16px 0 20px; }
.swt-top h2 { margin: 0; font-family: var(--serif); font-size: 26px; font-weight: 500; letter-spacing: -.02em; line-height: 1; }
.swt-top .sp { flex: 1; }
.swt-x { display: grid; place-items: center; width: 30px; height: 30px; align-self: center; padding: 0; border: 0; border-radius: 7px; background: none; color: var(--m); transition: background-color .15s, color .15s; }
.swt-x:hover { background: color-mix(in srgb, var(--f) 10%, transparent); color: var(--f); }
.swt-x svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
.swt-x svg.fill { fill: currentColor; stroke: none; }
.swt-x[hidden] { display: none; }
.swt-tabs { display: flex; gap: 22px; padding: 14px 20px 0; border-bottom: 1px solid var(--l); }
.swt-tabs button { position: relative; padding: 0 0 10px; border: 0; background: none; color: var(--m); font-size: 12px; font-weight: 600; letter-spacing: 0; text-transform: none; transition: color .2s; }
.swt-tabs button:hover { color: var(--f); }
.swt-tabs button[aria-selected="true"] { color: var(--f); }
.swt-tabs button::after { content: ""; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: var(--a); transform: scaleX(0); transform-origin: left; transition: transform .35s var(--ease); }
.swt-tabs button[aria-selected="true"]::after { transform: none; }
.swt-find { display: flex; align-items: center; gap: 10px; margin: 14px 20px 0; padding: 0 0 8px; border-bottom: 1px solid var(--l); transition: border-color .2s; }
.swt-find:focus-within { border-color: var(--f); }
.swt-find svg { flex: none; width: 15px; height: 15px; fill: none; stroke: var(--m); stroke-width: 1.8; stroke-linecap: round; }
.swt-find input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; font-size: 14px; }
.swt-find input::placeholder { color: var(--m); }
.swt-find kbd { padding: 1px 6px; border: 1px solid var(--l); border-radius: 4px; color: var(--m); font: 11px var(--mono); }
.swt-find i { flex: none; width: 14px; height: 14px; border-radius: 3px; background: var(--sw, transparent); box-shadow: 0 0 0 1px var(--l) inset; }
.swt-spec { display: flex; height: 18px; margin: 14px 20px 0; }
.swt-spec button { position: relative; flex: 1; min-width: 0; padding: 0; border: 0; background: var(--sw); transition: flex-grow .35s var(--ease); }
.swt-spec button:hover { flex-grow: 1.8; }
.swt-spec button[aria-pressed="true"] { flex-grow: 2.6; }
.swt-spec button:first-child { border-radius: 4px 0 0 4px; } .swt-spec button:last-child { border-radius: 0 4px 4px 0; }
.swt-spec button::after { content: attr(data-n); position: absolute; left: 0; right: 0; top: 22px; color: var(--m); font: 500 11.5px "Geist Variable", system-ui, sans-serif; letter-spacing: 0; text-align: center; opacity: 0; transition: opacity .2s; white-space: nowrap; overflow: hidden; }
.swt-spec button[aria-pressed="true"]::after { opacity: 1; color: var(--f); }
.swt-meta { display: flex; justify-content: space-between; align-items: center; margin: 26px 20px 8px; color: var(--m); font: 500 11.5px "Geist Variable", system-ui, sans-serif; letter-spacing: 0; text-transform: none; }
.swt-meta .ctl { display: flex; gap: 12px; }
.swt-meta button { padding: 0; border: 0; background: none; color: var(--m); font: inherit; letter-spacing: inherit; text-transform: inherit; transition: color .15s; }
.swt-meta button:hover { color: var(--f); }
.swt-meta button[aria-pressed="true"] { color: var(--f); text-decoration: underline; text-underline-offset: 4px; text-decoration-color: var(--a); }
.swt-body { position: relative; flex: 1; min-height: 0; overflow-y: auto; padding: 0 20px 14px; scrollbar-width: thin; overscroll-behavior: contain; }
.swt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(36px, 1fr)); gap: 3px; }
.swt-grid.book { grid-template-columns: repeat(10, 1fr); }
.swt-c { position: relative; display: block; width: 100%; aspect-ratio: 1; padding: 0; border: 0; border-radius: 3px; background: var(--sw); content-visibility: auto; contain-intrinsic-size: 36px; cursor: copy;
  transition: transform .2s var(--spring), border-radius .2s; animation: swtIn .55s var(--ease) both; animation-delay: calc(var(--i, 0) * 7ms); }
.swt-grid.book .swt-c { aspect-ratio: 3 / 4; }
@keyframes swtIn { from { opacity: 0; transform: translateY(10px) scale(.9); } }
.swt-c:hover, .swt-c:focus-visible { transform: scale(1.35); z-index: 4; border-radius: 4px; outline: 0; box-shadow: 0 0 0 1.5px var(--s), 0 10px 22px -6px rgba(0,0,0,.65); }
.swt-c[aria-pressed="true"] { z-index: 3; box-shadow: 0 0 0 2px var(--s), 0 0 0 3.5px var(--f); }
.swt-c.pin::after { content: ""; position: absolute; right: 3px; top: 3px; width: 5px; height: 5px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.5); }
.swt-c.drag { opacity: .4; }
.swt-c .tk { position: absolute; inset: 0; display: grid; place-items: center; color: var(--ink); font-size: 14px; font-weight: 700; animation: swtTick .7s var(--ease) both; }
@keyframes swtTick { 0% { opacity: 0; transform: scale(.3); } 25%, 65% { opacity: 1; transform: scale(1); } 100% { opacity: 0; transform: scale(1.2); } }
.swt-pages { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 10px; }
.swt-pages button { min-width: 26px; height: 24px; padding: 0 6px; border: 1px solid var(--l); border-radius: 5px; background: none; color: var(--m); font: 500 11px var(--mono); transition: background-color .15s, color .15s; }
.swt-pages button:hover { color: var(--f); }
.swt-pages button[aria-pressed="true"] { background: var(--f); color: var(--b); border-color: transparent; }
.swt-pages .bk { padding: 0 9px; font-family: inherit; font-weight: 600; letter-spacing: .02em; }
.swt-map { position: relative; width: 100%; aspect-ratio: 1; touch-action: none; }
.swt-map canvas { width: 100%; height: 100%; display: block; cursor: crosshair; }
.swt-empty { padding: 36px 0; color: var(--m); text-align: center; font-size: 13px; }
.swt-card { position: fixed; z-index: 2147483100; pointer-events: none; width: 112px; border-radius: 4px; background: #fbf8f3; color: #1a1612; box-shadow: 0 18px 34px -10px rgba(0,0,0,.6), 0 2px 0 rgba(255,255,255,.4) inset; transform: translate(-50%, -100%) translateY(-4px) rotate(var(--r, 0deg)) scale(.7); transform-origin: 50% 100%; opacity: 0; transition: opacity .12s, transform .28s cubic-bezier(.34,1.56,.64,1); }
.swt-card.on { opacity: 1; transform: translate(-50%, -100%) translateY(-6px) rotate(var(--r, 0deg)) scale(1); }
.swt-card .fld { height: 68px; margin: 5px 5px 0; border-radius: 2px; background: var(--sw); box-shadow: 0 0 0 1px rgba(0,0,0,.1) inset; }
.swt-card .lb { padding: 5px 7px 7px; text-align: left; }
.swt-card b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: "Fraunces Variable", "Fraunces", Georgia, serif; font-size: 12.5px; font-weight: 500; line-height: 1.15; }
.swt-card span { display: block; margin-top: 2px; color: #6b6259; font: 500 9.5px ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: 0; }
.swt-dock { flex: none; display: grid; gap: 12px; padding: 14px 20px 16px; border-top: 1px solid var(--l); background: color-mix(in srgb, var(--f) 3%, var(--s)); }
.swt-spec2 { display: grid; grid-template-columns: 100px 1fr; gap: 14px; }
.swt-blk { position: relative; overflow: hidden; width: 100px; height: 100px; border-radius: 6px; background: var(--sw); color: var(--ink); box-shadow: 0 0 0 1px color-mix(in srgb, var(--f) 12%, transparent) inset; }
.swt-blk .aa { position: absolute; left: 10px; bottom: 7px; font-family: var(--serif); font-size: 30px; line-height: 1; letter-spacing: -.02em; }
.swt-blk .rt { position: absolute; right: 9px; top: 9px; font: 600 10px var(--mono); letter-spacing: 0; opacity: .85; }
.swt-blk .wash { position: absolute; inset: 0; z-index: 2; background: var(--w); pointer-events: none; }
.swt-id { min-width: 0; display: grid; align-content: space-between; }
.swt-id h3 { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--serif); font-size: 21px; font-weight: 500; letter-spacing: -.015em; line-height: 1.1; }
.swt-id p { margin: 3px 0 0; color: var(--m); font: 500 11.5px "Geist Variable", system-ui, sans-serif; letter-spacing: 0; text-transform: none; }
.swt-vals { display: grid; grid-template-columns: 1fr 1fr; margin-top: 8px; border-top: 1px solid var(--l); }
.swt-v { display: flex; flex-direction: column; align-items: flex-start; gap: 0; padding: 6px 0 5px; border: 0; border-bottom: 1px solid var(--l); background: none; text-align: left; transition: padding .2s var(--ease), color .15s; }
.swt-v:nth-child(odd) { padding-right: 8px; }
.swt-v:hover { padding-left: 5px; color: var(--a); }
.swt-v small { color: var(--m); font: 500 11.5px "Geist Variable", system-ui, sans-serif; letter-spacing: 0; text-transform: none; }
.swt-v span { font: 600 11.5px var(--mono); white-space: nowrap; }
.swt-hex { margin-top: 6px; padding: 0; border: 0; background: none; text-align: left; font: 700 19px var(--mono); letter-spacing: .01em; transition: color .15s; }
.swt-hex:hover { color: var(--a); }
.swt-hex small { margin-left: 8px; color: var(--m); font: 500 11.5px "Geist Variable", system-ui, sans-serif; letter-spacing: 0; text-transform: none; }
.swt-comp { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
.swt-comp > small { grid-column: 1 / -1; text-align: left; }
.swt-dock.min .swt-comp, .swt-dock.min .swt-vals { display: none; }
.swt-dock.min .swt-spec2 { grid-template-columns: 64px 1fr; gap: 12px; align-items: center; }
.swt-dock.min .swt-blk { width: 64px; height: 64px; }
.swt-dock.min .swt-blk .aa { font-size: 22px; left: 8px; bottom: 5px; }
.swt-dock.min .swt-blk .rt { display: none; }
.swt-more { position: absolute; right: 20px; top: 12px; padding: 0; border: 0; background: none; color: var(--m); font: 500 11.5px "Geist Variable", system-ui, sans-serif; letter-spacing: 0; text-transform: none; transition: color .15s; }
.swt-more:hover { color: var(--f); }
.swt-dock { position: relative; }
.swt-comp div { display: grid; gap: 4px; }
.swt-comp .swt-c { aspect-ratio: 5 / 2.6; border-radius: 3px; animation: none; }
.swt-comp small { color: var(--m); font: 500 11.5px "Geist Variable", system-ui, sans-serif; letter-spacing: 0; text-transform: none; text-align: center; }
.swt-pal h4 { display: flex; justify-content: space-between; align-items: center; margin: 0 0 8px; color: var(--m); font: 500 11.5px "Geist Variable", system-ui, sans-serif; letter-spacing: 0; text-transform: none; }
.swt-pal h4 .act { display: flex; gap: 12px; }
.swt-pal h4 button { padding: 0; border: 0; background: none; color: var(--m); font: inherit; letter-spacing: inherit; text-transform: inherit; transition: color .15s; }
.swt-pal h4 button:hover:not(:disabled) { color: var(--f); }
.swt-pal h4 button:disabled { opacity: .35; cursor: default; }
.swt-strip { position: relative; display: flex; height: 38px; border-radius: 6px; overflow: hidden; background: repeating-linear-gradient(135deg, transparent 0 7px, color-mix(in srgb, var(--f) 6%, transparent) 7px 8px); box-shadow: 0 0 0 1px var(--l) inset; transition: box-shadow .2s; }
.swt-strip.over { box-shadow: 0 0 0 2px var(--a) inset; }
.swt-seg { position: relative; flex: 1; min-width: 0; padding: 0; border: 0; border-radius: 0; background: var(--sw); color: var(--ink); font: 600 10px var(--mono); letter-spacing: 0; transition: flex-grow .3s var(--ease), opacity .2s; animation: swtSeg .45s var(--spring) both; }
.swt-seg:hover { flex-grow: 1.7; }
.swt-seg span { opacity: 0; transition: opacity .15s; }
.swt-seg:hover span { opacity: 1; }
.swt-seg.drag { opacity: .35; }
@keyframes swtSeg { from { flex-grow: .01; opacity: 0; } }
.swt-strip .hint { margin: auto; color: var(--m); font-size: 12px; pointer-events: none; }
.swt-toast { position: fixed; z-index: 2147483200; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; gap: 10px; padding: 7px 14px 7px 7px; border-radius: 6px; background: #fbf8f3; color: #1a1612; font: 600 12.5px "Geist Variable", system-ui, sans-serif; box-shadow: 0 14px 34px -8px rgba(0,0,0,.6); pointer-events: none; animation: swtToast 1.8s cubic-bezier(.16,1,.3,1) both; }
.swt-toast i { width: 24px; height: 24px; border-radius: 3px; background: var(--sw); box-shadow: 0 0 0 1px rgba(0,0,0,.15) inset; }
@keyframes swtToast { 0% { opacity: 0; transform: translate(-50%, 14px); } 12%, 80% { opacity: 1; transform: translate(-50%, 0); } 100% { opacity: 0; transform: translate(-50%, 6px); } }
@media (prefers-reduced-motion: reduce) { .swt, .swt *, .swt-card, .swt-toast { transition: none !important; animation: none !important; } }
`;

const ICON = {
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
};
type View = "grid" | "map" | "book";
type MapBy = "sat" | "light";
let api: { open(): void; close(): void; el: HTMLElement } | null = null;

function build() {
  if (!document.getElementById("swt-css")) { const st = document.createElement("style"); st.id = "swt-css"; st.textContent = CSS; document.head.appendChild(st); }
  const E = <K extends keyof HTMLElementTagNameMap>(t: K, cls = "", html = "") => { const e = document.createElement(t); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const el = E("aside", "swt"); el.setAttribute("aria-label", "Swatches"); el.setAttribute("role", "complementary");
  const bar = document.querySelector<HTMLElement>(".bar, header.top");
  if (bar && getComputedStyle(bar).position !== "sticky") el.style.setProperty("--swt-top", `${Math.round(bar.getBoundingClientRect().bottom)}px`);
  const PIN_KEY = "rediger-swatch-pins";
  let view: View = "grid", fam = "All", query = "", book = 0, page = 0, mapBy: MapBy = "sat", sortBy: "hue" | "light" = "hue";
  let last: Chip = closestTo(hexRgb("e08a4a")), hover: Chip | null = null, more = innerHeight >= 940;
  let pins: number[] = [];
  try { pins = (JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]") as string[]).map((h) => seen.get(h)?.id).filter((v): v is number => v !== undefined); } catch { /* none */ }
  const savePins = () => { try { localStorage.setItem(PIN_KEY, JSON.stringify(pins.map((i) => CHIPS[i].hex))); } catch { /* ignore */ } };
  const css = (c: Chip) => `#${c.hex.toUpperCase()}`;
  const hexOf = (v: string): Rgb | null => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim()); if (!m) return null; let x = m[1]; if (x.length === 3) x = x.split("").map((c) => c + c).join(""); return hexRgb(x.toLowerCase()); };

  // ----- top: title, views, search, family spectrum -----
  const top = E("div", "swt-top", `<h2>Swatches</h2><span class="sp"></span>`);
  const bDrop = E("button", "swt-x", `<svg class="fill" viewBox="0 0 256 256"><path d="${EYEDROPPER}"/></svg>`); bDrop.title = "Pick any colour on the screen"; bDrop.setAttribute("aria-label", "Pick a colour from the screen"); bDrop.hidden = !("EyeDropper" in window);
  const bClose = E("button", "swt-x", ICON.close); bClose.title = "Close (Esc)"; bClose.setAttribute("aria-label", "Close swatches");
  top.append(bDrop, bClose);
  const tabs = E("div", "swt-tabs"); tabs.setAttribute("role", "tablist");
  const tabBtns = ([["grid", "Mosaic"], ["map", "Map"], ["book", "Book"]] as [View, string][]).map(([k, l]) => { const b = E("button", "", l); b.setAttribute("role", "tab"); b.onclick = () => { view = k; paint(); }; tabs.appendChild(b); return [k, b] as const; });
  const find = E("label", "swt-find", `${ICON.search}<input type="text" spellcheck="false" autocomplete="off" aria-label="Find a swatch by hex or colour name" placeholder="Hex or name  ·  #3a7bd5, dusty rose"><i></i><kbd>/</kbd>`);
  const findIn = find.querySelector("input")!, findDot = find.querySelector("i") as HTMLElement;
  const spec = E("div", "swt-spec"); spec.setAttribute("role", "group"); spec.setAttribute("aria-label", "Colour family");
  const famBtns: [string, HTMLButtonElement][] = [];
  const famCols: [string, string][] = [["All", ""], ...FAMILIES.map(([n]) => { const g = CHIPS.filter((c) => c.fam === n); return [n, `#${n === "Neutrals" ? "8d8a88" : g[Math.floor(g.length * 0.4)]?.hex ?? "888888"}`] as [string, string]; })];
  for (const [n, col] of famCols) {
    const b = E("button"); b.dataset.n = n; b.title = n; b.setAttribute("aria-label", n);
    b.style.setProperty("--sw", col || "transparent"); if (!col) b.style.background = "conic-gradient(from 90deg, #f55, #fb4, #9e4, #4cb, #48f, #a5f, #f5a, #f55)";
    b.onclick = () => { fam = n; query = ""; findIn.value = ""; findDot.style.setProperty("--sw", "transparent"); paint(); }; spec.appendChild(b); famBtns.push([n, b]);
  }
  const meta = E("div", "swt-meta", `<span></span><span class="ctl"></span>`);
  const nEl = meta.firstElementChild as HTMLElement, ctl = meta.lastElementChild as HTMLElement;
  const body = E("div", "swt-body");
  const dock = E("div", "swt-dock");
  el.append(top, tabs, find, spec, meta, body, dock);
  document.body.appendChild(el);
  const card = E("div", "swt-card", `<div class="fld"></div><div class="lb"><b></b><span></span></div>`); document.body.appendChild(card);

  // ----- what is shown -----
  function list(): Chip[] {
    const q = query.trim(), rgb = hexOf(q);
    if (rgb) { const lab = rgbLab(rgb); return CHIPS.map((c) => [dE(lab, c.lab), c] as const).sort((a, b) => a[0] - b[0]).slice(0, 80).map((x) => x[1]); }
    let l = CHIPS.slice();
    if (q) l = l.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()) || c.hex.includes(q.toLowerCase().replace("#", "")));
    else if (fam !== "All") l = l.filter((c) => c.fam === fam);
    if (!q) { if (sortBy === "hue") l.sort((a, b) => (a.s < 0.1 ? 1 : 0) - (b.s < 0.1 ? 1 : 0) || a.h - b.h || b.l - a.l); else l.sort((a, b) => b.l - a.l); }
    return l;
  }
  const chipBtn = (c: Chip, i = 0) => { const b = E("button", "swt-c" + (pins.includes(c.id) ? " pin" : "")); b.style.setProperty("--sw", `#${c.hex}`); b.style.setProperty("--ink", ink(c.rgb)); b.style.setProperty("--i", String(Math.min(i, 60))); b.dataset.id = String(c.id); b.draggable = true; b.setAttribute("aria-label", `${c.name} ${css(c)}. Click to copy`); b.setAttribute("aria-pressed", String(c === last)); return b; };

  let mapCtl: { draw(): void } | null = null;
  function paintBody() {
    body.replaceChildren(); mapCtl = null;
    if (view === "map") { buildMap(); return; }
    if (view === "book") {
      const pg = E("div", "swt-pages");
      BOOKS.forEach((b, bi) => { const bb = E("button", "bk", b.name.replace("Spectrum ", "Book ")); bb.setAttribute("aria-pressed", String(bi === book)); bb.onclick = () => { book = bi; page = 0; paintBody(); paintMeta(); }; pg.appendChild(bb); });
      BOOKS[book].pages.forEach((_p, pi) => { const pb = E("button", "", String(pi + 1)); pb.setAttribute("aria-pressed", String(pi === page)); pb.onclick = () => { page = pi; paintBody(); paintMeta(); }; pg.appendChild(pb); });
      const g = E("div", "swt-grid book"); BOOKS[book].pages[page].forEach((hex, i) => { const c = seen.get(hex); if (c) g.appendChild(chipBtn(c, i)); });
      body.append(pg, g); return;
    }
    const l = list();
    if (!l.length) { body.appendChild(E("div", "swt-empty", "Nothing matches. Try a hex like #3a7bd5, or a name like teal.")); return; }
    const g = E("div", "swt-grid"); l.forEach((c, i) => g.appendChild(chipBtn(c, i))); body.appendChild(g);
  }
  function paintMeta() {
    const rgb = hexOf(query);
    if (view === "grid") nEl.textContent = rgb ? `${list().length} nearest to #${rgbHex(...rgb).toUpperCase()}` : `${list().length} swatches`;
    else if (view === "map") nEl.textContent = "Hue around · " + (mapBy === "sat" ? "vividness outward" : "lightness outward");
    else nEl.textContent = `${BOOKS[book].name} · page ${page + 1} of ${BOOKS[book].pages.length}`;
    ctl.replaceChildren();
    const opts: [string, boolean, () => void][] = view === "grid" && !query ? [["Hue", sortBy === "hue", () => { sortBy = "hue"; paint(); }], ["Light", sortBy === "light", () => { sortBy = "light"; paint(); }]]
      : view === "map" ? [["Vivid", mapBy === "sat", () => { mapBy = "sat"; paint(); }], ["Light", mapBy === "light", () => { mapBy = "light"; paint(); }]] : [];
    for (const [t, on, fn] of opts) { const b = E("button", "", t); b.type = "button"; b.setAttribute("aria-pressed", String(on)); b.onclick = fn; ctl.appendChild(b); }
  }

  // ----- the hue map: every chip placed by hue (angle) and vividness or lightness (distance from the centre) -----
  function buildMap() {
    const wrap = E("div", "swt-map"), cv = E("canvas"); wrap.appendChild(cv); body.appendChild(wrap);
    const ctx = cv.getContext("2d")!; let W = 0, DPR = 1, R = 0, pts: { c: Chip; x: number; y: number }[] = [], hov: Chip | null = null;
    const visibleSet = new Set(list().map((c) => c.id)), dim = fam !== "All" || !!query;
    const colour = (v: string, d: string) => getComputedStyle(el).getPropertyValue(v).trim() || d;
    const place = () => {
      const r = wrap.getBoundingClientRect(); W = Math.max(200, Math.round(r.width)); DPR = Math.min(2, devicePixelRatio || 1); cv.width = W * DPR; cv.height = W * DPR; R = W / 2 - 14;
      pts = CHIPS.map((c) => { const a = (c.h - 90) * Math.PI / 180, rr = (mapBy === "sat" ? Math.pow(c.s, 0.85) : 1 - c.l) * R * (c.s < 0.1 && mapBy === "sat" ? 0.12 + c.l * 0.1 : 1); return { c, x: W / 2 + Math.cos(a) * rr, y: W / 2 + Math.sin(a) * rr }; });
    };
    const draw = () => {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, W);
      ctx.strokeStyle = colour("--l", "rgba(255,255,255,.14)"); ctx.lineWidth = 1;
      for (const k of [0.33, 0.66, 1]) { ctx.beginPath(); ctx.arc(W / 2, W / 2, R * k, 0, 7); ctx.stroke(); }
      for (let d = 0; d < 360; d += 30) { const a = (d - 90) * Math.PI / 180; ctx.beginPath(); ctx.moveTo(W / 2, W / 2); ctx.lineTo(W / 2 + Math.cos(a) * R, W / 2 + Math.sin(a) * R); ctx.stroke(); }
      for (const p of pts) { const on = !dim || visibleSet.has(p.c.id); ctx.globalAlpha = on ? 1 : 0.12; ctx.fillStyle = `#${p.c.hex}`; ctx.beginPath(); ctx.arc(p.x, p.y, on ? 4.2 : 3, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
      const fg = colour("--f", "#fff"), sp = pts[last.id];
      if (sp && last.s >= 0.1) {   // harmony lines from the chosen chip
        ctx.strokeStyle = fg; ctx.globalAlpha = 0.55; ctx.setLineDash([3, 4]);
        for (const d of [180, 120, -120]) { const tp = pts[closestTo(hslRgb(last.h + d, last.s, last.l)).id]; ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(tp.x, tp.y); ctx.stroke(); ctx.beginPath(); ctx.arc(tp.x, tp.y, 7, 0, 7); ctx.stroke(); }
        ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = fg;
      for (const [c, w] of [[last, 2.4], [hov, 1.6]] as [Chip | null, number][]) if (c) { const p = pts[c.id]; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, 7); ctx.stroke(); }
    };
    const near = (e: PointerEvent) => { const r = cv.getBoundingClientRect(), k = W / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k; let best: Chip | null = null, bd = 144; for (const p of pts) { if (dim && !visibleSet.has(p.c.id)) continue; const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = p.c; } } return best; };
    cv.addEventListener("pointermove", (e) => {
      const c = near(e); if (c === hov) return; hov = c; hover = c; draw(); paintDock(false);
      if (c) { const r = cv.getBoundingClientRect(), k = r.width / W; showCard(c, r.left + pts[c.id].x * k, r.top + pts[c.id].y * k - 8); } else card.classList.remove("on");
    });
    cv.addEventListener("pointerleave", () => { hov = null; hover = null; draw(); card.classList.remove("on"); paintDock(false); });
    cv.addEventListener("click", (e) => { const c = near(e); if (c) use(c, e.clientX, e.clientY); });
    place(); draw(); mapCtl = { draw }; new ResizeObserver(() => { place(); draw(); }).observe(wrap);
  }

  // ----- the paint-chip card shown over a hovered chip -----
  function showCard(c: Chip, x: number, y: number) {
    (card.querySelector(".fld") as HTMLElement).style.setProperty("--sw", `#${c.hex}`);
    card.querySelector("b")!.textContent = c.name; card.querySelector("span")!.textContent = css(c);
    card.style.left = `${Math.min(innerWidth - 56, Math.max(56, x))}px`; card.style.top = `${y}px`; card.style.setProperty("--r", `${((c.id % 5) - 2) * 0.9}deg`); card.classList.add("on");
  }

  // ----- copy and choose -----
  function toast(c: { hex: string }, text: string) {
    document.querySelectorAll(".swt-toast").forEach((n) => n.remove());
    const t = E("div", "swt-toast", `<i></i><span></span>`); (t.firstElementChild as HTMLElement).style.setProperty("--sw", `#${c.hex}`); t.lastElementChild!.textContent = text; t.setAttribute("role", "status"); document.body.appendChild(t); setTimeout(() => t.remove(), 1850);
  }
  async function copyText(text: string, label: string, c: { hex: string }) {
    try { await navigator.clipboard.writeText(text); toast(c, `${label} copied`); }
    catch { const ta = E("textarea"); ta.value = text; ta.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch { /* blocked */ } ta.remove(); toast(c, ok ? `${label} copied` : "Copy is blocked here"); }
  }
  function use(c: Chip, x?: number, y?: number, btn?: HTMLElement) {
    const prev = last; last = c;
    copyText(css(c), css(c), c);
    paintDock(false, true); wash(c, prev, x, y);
    body.querySelectorAll<HTMLElement>(".swt-c").forEach((n) => n.setAttribute("aria-pressed", String(+n.dataset.id! === c.id)));
    if (btn) { btn.classList.add("ok"); btn.insertAdjacentHTML("beforeend", '<span class="tk">✓</span>'); setTimeout(() => { btn.classList.remove("ok"); btn.querySelector(".tk")?.remove(); }, 760); }
    mapCtl?.draw();
  }
  // The specimen block takes the new colour with a wipe that grows from where the chip was clicked (the same move as the site's theme change).
  function wash(c: Chip, prev: Chip, x?: number, y?: number) {
    const blk = dock.querySelector<HTMLElement>(".swt-blk"); if (!blk || reduce || !blk.animate) return;
    const r = blk.getBoundingClientRect(), px = x === undefined ? r.width / 2 : Math.max(0, Math.min(r.width, x - r.left)), py = y === undefined ? r.height / 2 : Math.max(0, Math.min(r.height, y - r.top));
    blk.querySelectorAll(".wash").forEach((n) => n.remove());
    const w = E("div", "wash"); w.style.setProperty("--w", `#${c.hex}`); blk.appendChild(w);
    blk.style.setProperty("--sw", `#${prev.hex}`); blk.style.setProperty("--ink", ink(prev.rgb));
    const done = () => { blk.style.setProperty("--sw", `#${c.hex}`); blk.style.setProperty("--ink", ink(c.rgb)); w.remove(); };
    w.animate([{ clipPath: `circle(0px at ${px}px ${py}px)` }, { clipPath: `circle(${Math.hypot(r.width, r.height)}px at ${px}px ${py}px)` }], { duration: 520, easing: "cubic-bezier(.65,0,.35,1)", fill: "forwards" }).finished.then(done, done);
  }

  // ----- the dock: specimen card, companions, palette strip -----
  function paintDock(rebuild = true, withPalette = rebuild) {
    const c = hover ?? last;
    dock.classList.toggle("min", !more);
    if (rebuild || !dock.firstChild) dock.innerHTML = `<button class="swt-more" type="button"></button><div class="swt-spec2"><div class="swt-blk"><span class="rt"></span><span class="aa">Aa</span></div><div class="swt-id"><div><h3></h3><p></p><button class="swt-hex" type="button" title="Click to copy"></button></div><div class="swt-vals"></div></div></div><div class="swt-comp"></div><div class="swt-pal"></div>`;
    const mb = dock.querySelector<HTMLButtonElement>(".swt-more")!; mb.textContent = more ? "Less" : "More"; mb.onclick = () => { more = !more; paintDock(false); };
    const blk = dock.querySelector<HTMLElement>(".swt-blk")!;
    if (!blk.querySelector(".wash")) { blk.style.setProperty("--sw", `#${c.hex}`); blk.style.setProperty("--ink", ink(c.rgb)); }
    const rw = ratio(c.rgb, [255, 255, 255]), rk = ratio(c.rgb, [20, 16, 14]);
    blk.querySelector(".rt")!.textContent = `${Math.max(rw, rk).toFixed(1)}:1`;
    dock.querySelector("h3")!.textContent = c.name;
    dock.querySelector("p")!.textContent = `${BOOKS[c.book].name} · page ${c.page + 1} · r${c.row} c${c.col}`;
    const hx = dock.querySelector<HTMLButtonElement>(".swt-hex")!; hx.innerHTML = `${css(c)}<small>Copy</small>`; hx.onclick = () => copyText(css(c), css(c), c);
    const [h, s, l] = [Math.round(c.h), Math.round(c.s * 100), Math.round(c.l * 100)], k = cmyk(c.rgb), lab = c.lab.map((x) => Math.round(x));
    const vals = dock.querySelector(".swt-vals")!; vals.replaceChildren();
    for (const [n, v, out] of [["RGB", c.rgb.join(" "), `rgb(${c.rgb.join(", ")})`], ["HSL", `${h}° ${s} ${l}`, `hsl(${h} ${s}% ${l}%)`], ["CMYK", k.join(" "), `cmyk(${k.join(", ")})`], ["Lab", lab.join(" "), `lab(${lab.join(" ")})`]] as const) {
      const b = E("button", "swt-v", `<small>${n}</small><span>${v}</span>`); b.type = "button"; b.onclick = () => copyText(out, n, c); vals.appendChild(b);
    }
    const comp = dock.querySelector(".swt-comp")!; comp.replaceChildren();
    if (c.s < 0.1) comp.appendChild(E("small", "", "Greys have no hue to relate"));
    else for (const [n, d] of [["Comp.", 180], ["−30°", -30], ["+30°", 30], ["Triad", 120], ["Triad", -120]] as [string, number][]) { const rc = closestTo(hslRgb(c.h + d, c.s, c.l)), w = E("div"), b = chipBtn(rc); b.title = `${n} · ${rc.name} ${css(rc)}`; w.append(b, E("small", "", n)); comp.appendChild(w); }
    if (withPalette) paintPalette();
  }
  function paintPalette() {
    const pal = dock.querySelector<HTMLElement>(".swt-pal")!;
    pal.innerHTML = `<h4><span>Palette · ${pins.length} / 8</span><span class="act"><button type="button" data-a="pin"></button><button type="button" data-a="list">List</button><button type="button" data-a="css">CSS</button><button type="button" data-a="png">PNG</button><button type="button" data-a="clr">Clear</button></span></h4>`;
    const q = (a: string) => pal.querySelector<HTMLButtonElement>(`[data-a="${a}"]`)!;
    q("pin").textContent = pins.includes(last.id) ? "Unpin" : "Pin"; q("pin").onclick = () => togglePin(last);
    for (const a of ["list", "css", "png", "clr"]) q(a).disabled = !pins.length;
    q("list").onclick = () => copyText(pins.map((i) => css(CHIPS[i])).join("\n"), "Palette", CHIPS[pins[0]]);
    q("css").onclick = () => copyText(`:root {\n${pins.map((i, n) => `  --swatch-${n + 1}: ${css(CHIPS[i])};`).join("\n")}\n}`, "CSS", CHIPS[pins[0]]);
    q("png").onclick = () => exportPng();
    q("clr").onclick = () => { pins = []; savePins(); paintDock(); body.querySelectorAll(".swt-c.pin").forEach((n) => n.classList.remove("pin")); };
    const strip = E("div", "swt-strip");
    if (!pins.length) strip.appendChild(E("span", "hint", "Drag chips here, or press Pin"));
    pins.forEach((id) => {
      const c = CHIPS[id], b = E("button", "swt-seg", `<span>${css(c).slice(1)}</span>`); b.type = "button"; b.style.setProperty("--sw", `#${c.hex}`); b.style.setProperty("--ink", ink(c.rgb)); b.title = `${c.name} ${css(c)}. Click to copy, right-click to remove`; b.draggable = true; b.dataset.pin = String(id);
      b.onclick = () => use(c); b.oncontextmenu = (e) => { e.preventDefault(); togglePin(c); }; strip.appendChild(b);
    });
    strip.ondragover = (e) => { e.preventDefault(); strip.classList.add("over"); }; strip.ondragleave = () => strip.classList.remove("over");
    strip.ondrop = (e) => {
      e.preventDefault(); strip.classList.remove("over");
      const id = +(e.dataTransfer?.getData("text/swt") || -1); if (id < 0) return;
      const tgt = (e.target as HTMLElement).closest<HTMLElement>(".swt-seg"), at = tgt ? pins.indexOf(+tgt.dataset.pin!) : pins.length, from = pins.indexOf(id);
      if (from >= 0) { pins.splice(from, 1); pins.splice(Math.min(at, pins.length), 0, id); savePins(); paintPalette(); return; }
      if (pins.length >= 8) { toast(CHIPS[id], "A palette holds eight swatches"); return; }
      pins.splice(Math.min(at, pins.length), 0, id); savePins(); paintPalette(); body.querySelectorAll<HTMLElement>(`.swt-c[data-id="${id}"]`).forEach((n) => n.classList.add("pin"));
    };
    pal.appendChild(strip);
  }
  function togglePin(c: Chip) {
    if (pins.includes(c.id)) pins = pins.filter((i) => i !== c.id);
    else if (pins.length >= 8) { toast(c, "A palette holds eight swatches"); return; } else pins.push(c.id);
    savePins(); paintPalette();
    body.querySelectorAll<HTMLElement>(".swt-c").forEach((n) => n.classList.toggle("pin", pins.includes(+n.dataset.id!)));
  }
  function exportPng() {
    const n = pins.length, cv = E("canvas"); cv.width = 1600; cv.height = 520; const g = cv.getContext("2d")!;
    pins.forEach((id, i) => { const c = CHIPS[id], w = cv.width / n; g.fillStyle = `#${c.hex}`; g.fillRect(i * w, 0, w + 1, cv.height); g.fillStyle = ink(c.rgb); g.font = '600 30px ui-monospace, "SF Mono", monospace'; g.fillText(css(c), i * w + 28, cv.height - 70); g.font = "500 24px Georgia, serif"; g.globalAlpha = 0.8; g.fillText(c.name, i * w + 28, cv.height - 32); g.globalAlpha = 1; });
    cv.toBlob((b) => { if (!b) return; const a = E("a"); a.href = URL.createObjectURL(b); a.download = "palette.png"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast(CHIPS[pins[0]], "Palette saved as an image"); });
  }

  // ----- events -----
  let raf = 0;
  const chipOf = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>(".swt-c");
  el.addEventListener("pointerover", (e) => {
    const b = chipOf(e); if (!b || (e as PointerEvent).pointerType === "touch") return;
    const c = CHIPS[+b.dataset.id!]; cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { hover = c; paintDock(false); const r = b.getBoundingClientRect(); showCard(c, r.left + r.width / 2, r.top - 2); });
  });
  el.addEventListener("pointerout", (e) => { if (chipOf(e)) { cancelAnimationFrame(raf); hover = null; card.classList.remove("on"); paintDock(false); } });
  el.addEventListener("click", (e) => { const b = chipOf(e); if (b) use(CHIPS[+b.dataset.id!], (e as MouseEvent).clientX, (e as MouseEvent).clientY, b); });
  body.addEventListener("scroll", () => card.classList.remove("on"), { passive: true });
  el.addEventListener("dragstart", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>(".swt-c, .swt-seg"); if (!b) return; e.dataTransfer?.setData("text/swt", b.dataset.id ?? b.dataset.pin ?? ""); if (e.dataTransfer) e.dataTransfer.effectAllowed = "copyMove"; b.classList.add("drag"); card.classList.remove("on"); });
  el.addEventListener("dragend", (e) => { (e.target as HTMLElement).classList?.remove("drag"); });
  findIn.addEventListener("input", () => { query = findIn.value; const rgb = hexOf(query); findDot.style.setProperty("--sw", rgb ? `#${rgbHex(...rgb)}` : "transparent"); paint(); });
  findIn.addEventListener("keydown", (e) => { if (e.key === "Enter") body.querySelector<HTMLElement>(".swt-c")?.focus(); });
  bClose.onclick = () => close();
  bDrop.onclick = async () => {
    try {
      const r = await new (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper().open();
      findIn.value = r.sRGBHex.toUpperCase(); query = r.sRGBHex; findDot.style.setProperty("--sw", r.sRGBHex);
      if (view === "book") view = "grid"; last = closestTo(hexOf(r.sRGBHex)!); paint(); copyText(r.sRGBHex.toUpperCase(), r.sRGBHex.toUpperCase(), { hex: r.sRGBHex.slice(1) });
    } catch { /* cancelled */ }
  };
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); close(); return; }
    if (e.key === "/" && document.activeElement !== findIn) { e.preventDefault(); findIn.focus(); return; }
    const b = chipOf(e); if (!b || !b.parentElement) return;
    if (e.key === "p" || e.key === "P") { togglePin(CHIPS[+b.dataset.id!]); return; }
    const chips = [...b.parentElement.querySelectorAll<HTMLElement>(".swt-c")], i = chips.indexOf(b), cols = view === "book" ? 10 : Math.max(1, Math.round(b.parentElement.clientWidth / (b.offsetWidth + 3)));
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowDown" ? i + cols : e.key === "ArrowUp" ? i - cols : -1;
    if (to >= 0 && to < chips.length) { e.preventDefault(); chips[to].focus(); }
  });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && el.classList.contains("on") && !el.contains(document.activeElement)) close(); });

  function paint() {
    tabBtns.forEach(([k, b]) => b.setAttribute("aria-selected", String(k === view)));
    famBtns.forEach(([n, b]) => b.setAttribute("aria-pressed", String(n === fam && !query)));
    paintMeta(); paintBody(); paintDock();
  }
  function open() { el.classList.add("on"); findIn.focus({ preventScroll: true }); }
  function close() { el.classList.remove("on"); card.classList.remove("on"); }
  paint();
  return { open, close, el };
}

// Phosphor's eyedropper icon, inlined so the tool is one self-contained script.
const EYEDROPPER = "M224,67.3a35.79,35.79,0,0,0-11.26-25.66c-14-13.28-36.72-12.78-50.62,1.13L142.8,62.2a24,24,0,0,0-33.14.77l-9,9a16,16,0,0,0,0,22.64l2,2.06-51,51a39.75,39.75,0,0,0-10.53,38l-8,18.41A13.68,13.68,0,0,0,36,219.3a15.92,15.92,0,0,0,17.71,3.35L71.23,215a39.89,39.89,0,0,0,37.06-10.75l51-51,2.06,2.06a16,16,0,0,0,22.62,0l9-9a24,24,0,0,0,.74-33.18l19.75-19.87A35.75,35.75,0,0,0,224,67.3ZM97,193a24,24,0,0,1-24,6,8,8,0,0,0-5.55.31l-18.1,7.91L57,189.41a8,8,0,0,0,.25-5.75A23.88,23.88,0,0,1,63,159l51-51,33.94,34ZM202.13,82l-25.37,25.52a8,8,0,0,0,0,11.3l4.89,4.89a8,8,0,0,1,0,11.32l-9,9L112,83.26l9-9a8,8,0,0,1,11.31,0l4.89,4.89a8,8,0,0,0,11.33,0l24.94-25.09c7.81-7.82,20.5-8.18,28.29-.81a20,20,0,0,1,.39,28.7Z";

export const isSwatchToolOpen = () => !!api?.el.classList.contains("on");
export function openSwatchTool() { api ??= build(); api.open(); }
export function closeSwatchTool() { api?.close(); }
export function toggleSwatchTool() { if (isSwatchToolOpen()) closeSwatchTool(); else openSwatchTool(); }
