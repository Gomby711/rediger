// Swatch tool: a side panel that opens over any window, so a colour can be picked from the library while working in an app.
// Hover a chip to see its name and hex, click it to copy the hex. Search by hex or colour name, filter by family, pick any colour on the
// screen with the eyedropper (where the browser has one), and keep a small palette. It takes its colours from the page it opens on.
import { BOOKS, CHIPS, FAMILIES, type Chip, type Rgb, cmyk, closestTo, dE, hexRgb, hslRgb, ink, ratio, rgbHex, rgbLab, seen } from "./swatchcore";

const CSS = `
.swt { --swt-fg: var(--text, var(--tx, #f6ede3)); --swt-mu: var(--muted, var(--mu, #ab9d8c)); --swt-line: var(--line, rgba(255,226,196,.14)); --swt-bg: var(--bg, #0d0a08); --swt-surf: var(--surface, #15110e);
  --swt-acc: var(--accent, var(--ac, #e08a4a)); --swt-ease: cubic-bezier(.16,1,.3,1); --swt-spring: cubic-bezier(.34,1.56,.64,1);
  position: fixed; z-index: 2147483000; top: var(--swt-top, 0); right: 0; bottom: 0; width: min(372px, 100vw); display: flex; flex-direction: column; color: var(--swt-fg); font: 13.5px/1.45 "Geist Variable", system-ui, sans-serif;
  background: color-mix(in srgb, var(--swt-bg) 84%, transparent); -webkit-backdrop-filter: blur(24px) saturate(1.5); backdrop-filter: blur(24px) saturate(1.5);
  border-left: 1px solid var(--swt-line); box-shadow: -24px 0 60px -24px rgba(0,0,0,.55); transform: translateX(104%); visibility: hidden; transition: transform .42s var(--swt-ease), visibility 0s .42s; }
.swt.on { transform: none; visibility: visible; transition: transform .42s var(--swt-ease), visibility 0s; }
@media (max-width: 640px) { .swt { top: auto; width: 100vw; height: 78vh; border-left: 0; border-top: 1px solid var(--swt-line); border-radius: 20px 20px 0 0; transform: translateY(104%); } .swt.on { transform: none; } }
.swt *, .swt *::before, .swt *::after { box-sizing: border-box; }
.swt button, .swt input { font: inherit; color: inherit; }
.swt button { cursor: pointer; }
.swt-head { display: flex; align-items: center; gap: 8px; padding: 14px 14px 10px 18px; }
.swt-head h2 { flex: 1; margin: 0; font-family: var(--serif, "Fraunces", Georgia, serif); font-size: 21px; font-weight: 500; letter-spacing: -.015em; }
.swt-ib { display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 1px solid transparent; border-radius: 10px; background: none; color: var(--swt-mu); transition: background-color .15s, color .15s, transform .15s var(--swt-spring); }
.swt-ib:hover { background: color-mix(in srgb, var(--swt-fg) 9%, transparent); color: var(--swt-fg); }
.swt-ib:active { transform: scale(.92); }
.swt-ib svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.swt-ib[hidden] { display: none; }
.swt-find { display: flex; align-items: center; gap: 9px; height: 40px; margin: 0 14px; padding: 0 12px; border: 1px solid var(--swt-line); border-radius: 12px; background: color-mix(in srgb, var(--swt-fg) 6%, transparent); transition: border-color .2s, box-shadow .2s; }
.swt-find:focus-within { border-color: var(--swt-acc); box-shadow: 0 0 0 3px color-mix(in srgb, var(--swt-acc) 22%, transparent); }
.swt-find i { flex: none; width: 18px; height: 18px; border-radius: 6px; border: 1px solid var(--swt-line); background: var(--sw, transparent); }
.swt-find input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; font-size: 14px; }
.swt-find input::placeholder { color: var(--swt-mu); }
.swt-fams { display: flex; align-items: center; gap: 7px; padding: 12px 18px 4px; overflow-x: auto; scrollbar-width: none; }
.swt-fams::-webkit-scrollbar { display: none; }
.swt-f { flex: none; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 50%; background: var(--sw); box-shadow: 0 0 0 1px color-mix(in srgb, var(--swt-fg) 20%, transparent) inset; transition: transform .16s var(--swt-spring), box-shadow .16s; }
.swt-f:hover { transform: scale(1.2); }
.swt-f[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--swt-bg), 0 0 0 3.5px var(--swt-fg); }
.swt-f.all { background: conic-gradient(#f55, #fb4, #9e4, #4cb, #48f, #a5f, #f5a, #f55); }
.swt-sort { display: flex; align-items: center; justify-content: space-between; padding: 8px 18px 8px; color: var(--swt-mu); font-size: 12px; }
.swt-seg { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--swt-line); border-radius: 999px; }
.swt-seg button { height: 24px; padding: 0 11px; border: 0; border-radius: 999px; background: none; color: var(--swt-mu); font-size: 12px; font-weight: 600; transition: background-color .2s, color .2s; }
.swt-seg button:hover { color: var(--swt-fg); }
.swt-seg button[aria-pressed="true"] { background: var(--swt-fg); color: var(--swt-bg); }
.swt-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 0 14px 12px; scrollbar-width: thin; overscroll-behavior: contain; }
.swt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(40px, 1fr)); gap: 5px; padding: 4px 4px 8px; }
.swt-c { position: relative; display: block; width: 100%; aspect-ratio: 1; padding: 0; border: 0; border-radius: 11px; background: var(--sw); content-visibility: auto; contain-intrinsic-size: 40px;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--swt-fg) 10%, transparent) inset; transition: transform .18s var(--swt-spring), box-shadow .18s; }
.swt-c:hover, .swt-c:focus-visible { transform: scale(1.18); z-index: 3; border-radius: 13px; box-shadow: 0 12px 24px -8px rgba(0,0,0,.6), 0 0 0 2px var(--swt-fg); outline: 0; }
.swt-c:active { transform: scale(1.05); }
.swt-c.ok::after { content: "✓"; position: absolute; inset: 0; display: grid; place-items: center; color: var(--ink); font-size: 16px; font-weight: 700; animation: swtTick .6s var(--swt-ease) both; }
@keyframes swtTick { 0% { opacity: 0; transform: scale(.4); } 25%, 70% { opacity: 1; transform: scale(1); } 100% { opacity: 0; } }
.swt-tip { position: fixed; z-index: 2147483100; pointer-events: none; display: flex; flex-direction: column; align-items: center; gap: 1px; min-width: 96px; padding: 6px 11px 7px; border-radius: 11px; background: var(--text, var(--tx, #f6ede3)); color: var(--bg, #0d0a08); font-family: "Geist Variable", system-ui, sans-serif;
  font-size: 12px; line-height: 1.3; text-align: center; box-shadow: 0 10px 28px -8px rgba(0,0,0,.55); opacity: 0; transform: translate(-50%, -100%) translateY(2px); transition: opacity .12s; white-space: nowrap; }
.swt-tip.on { opacity: 1; }
.swt-tip b { font-size: 13px; font-weight: 700; letter-spacing: .02em; font-variant-numeric: tabular-nums; }
.swt-tip span { opacity: .7; font-size: 11px; }
.swt-note { margin: 4px 6px 10px; color: var(--swt-mu); font-size: 12px; }
.swt-dock { flex: none; display: grid; gap: 10px; padding: 12px 14px 14px; border-top: 1px solid var(--swt-line); background: color-mix(in srgb, var(--swt-bg) 55%, transparent); }
.swt-pk { display: flex; align-items: center; gap: 12px; }
.swt-pk .sw { flex: none; width: 52px; height: 52px; border-radius: 14px; background: var(--sw); box-shadow: 0 0 0 1px color-mix(in srgb, var(--swt-fg) 14%, transparent) inset, 0 8px 18px -8px rgba(0,0,0,.5); transition: background-color .18s; }
.swt-pk .tx { flex: 1; min-width: 0; display: grid; gap: 2px; }
.swt-pk strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 600; letter-spacing: -.005em; }
.swt-pk .hx { justify-self: start; padding: 2px 8px; margin-left: -8px; border: 0; border-radius: 7px; background: none; font-size: 15px; font-weight: 700; letter-spacing: .02em; font-variant-numeric: tabular-nums; transition: background-color .15s; }
.swt-pk .hx:hover { background: color-mix(in srgb, var(--swt-fg) 10%, transparent); }
.swt-pk .hx.ok { color: var(--swt-acc); }
.swt-pk .pin { flex: none; width: auto; padding: 0 12px; height: 32px; border-radius: 999px; border: 1px solid var(--swt-line); font-size: 12.5px; font-weight: 600; background: none; transition: background-color .15s; }
.swt-pk .pin:hover { background: color-mix(in srgb, var(--swt-fg) 9%, transparent); }
.swt-pk .pin.on { background: var(--swt-fg); color: var(--swt-bg); border-color: transparent; }
.swt-vals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.swt-v { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; padding: 6px 9px; border: 1px solid var(--swt-line); border-radius: 10px; background: none; text-align: left; transition: background-color .15s, border-color .15s; }
.swt-v:hover { background: color-mix(in srgb, var(--swt-fg) 8%, transparent); border-color: color-mix(in srgb, var(--swt-fg) 24%, transparent); }
.swt-v small { color: var(--swt-mu); font-size: 9.5px; letter-spacing: .08em; text-transform: uppercase; }
.swt-v span { font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.swt-v.ok small { color: var(--swt-acc); }
.swt-two { display: grid; grid-template-columns: auto 1fr; gap: 14px; align-items: start; }
.swt-sm { display: grid; gap: 5px; min-width: 0; }
.swt-sm h3 { display: flex; justify-content: space-between; align-items: baseline; margin: 0; color: var(--swt-mu); font-size: 10px; font-weight: 600; letter-spacing: .09em; text-transform: uppercase; }
.swt-sm h3 span { letter-spacing: 0; text-transform: none; font-weight: 500; }
.swt-rel { display: flex; gap: 4px; }
.swt-rel .swt-c { width: 30px; flex: none; }
.swt-tray { display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; }
.swt-tray .swt-c, .swt-slot { border-radius: 8px; }
.swt-slot { aspect-ratio: 1; border: 1px dashed var(--swt-line); }
.swt-links { display: flex; gap: 10px; }
.swt-links button { padding: 0; border: 0; background: none; color: var(--swt-mu); font-size: 11.5px; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: color-mix(in srgb, var(--swt-fg) 25%, transparent); }
.swt-links button:hover { color: var(--swt-fg); }
.swt-links button:disabled { opacity: .4; cursor: default; }
.swt-toast { position: fixed; z-index: 2147483200; left: 50%; bottom: 26px; transform: translateX(-50%); display: flex; align-items: center; gap: 9px; padding: 8px 16px 8px 8px; border-radius: 999px; background: #f6ede3; color: #14100e; font: 600 13px "Geist Variable", system-ui, sans-serif; box-shadow: 0 12px 32px -8px rgba(0,0,0,.55); pointer-events: none; animation: swtToast 1.7s var(--swt-ease) both; }
.swt-toast i { width: 22px; height: 22px; border-radius: 50%; background: var(--sw); box-shadow: 0 0 0 1px rgba(0,0,0,.18) inset; }
@keyframes swtToast { 0% { opacity: 0; transform: translate(-50%, 14px); } 12%, 80% { opacity: 1; transform: translate(-50%, 0); } 100% { opacity: 0; transform: translate(-50%, 6px); } }
@media (prefers-reduced-motion: reduce) { .swt, .swt *, .swt-toast { transition: none !important; animation: none !important; } }
`;

const ICON = {
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  drop: '<svg viewBox="0 0 256 256" style="fill:currentColor;stroke:none"><path d="M224,67.3a35.79,35.79,0,0,0-11.26-25.66c-14-13.28-36.72-12.78-50.62,1.13L142.8,62.2a24,24,0,0,0-33.14.77l-9,9a16,16,0,0,0,0,22.64l2,2.06-51,51a39.75,39.75,0,0,0-10.53,38l-8,18.41A13.68,13.68,0,0,0,36,219.3a15.92,15.92,0,0,0,17.71,3.35L71.23,215a39.89,39.89,0,0,0,37.06-10.75l51-51,2.06,2.06a16,16,0,0,0,22.62,0l9-9a24,24,0,0,0,.74-33.18l19.75-19.87A35.75,35.75,0,0,0,224,67.3ZM97,193a24,24,0,0,1-24,6,8,8,0,0,0-5.55.31l-18.1,7.91L57,189.41a8,8,0,0,0,.25-5.75A23.88,23.88,0,0,1,63,159l51-51,33.94,34ZM202.13,82l-25.37,25.52a8,8,0,0,0,0,11.3l4.89,4.89a8,8,0,0,1,0,11.32l-9,9L112,83.26l9-9a8,8,0,0,1,11.31,0l4.89,4.89a8,8,0,0,0,11.33,0l24.94-25.09c7.81-7.82,20.5-8.18,28.29-.81a20,20,0,0,1,.39,28.7Z"/></svg>',
};

type Sort = "hue" | "light" | "book";
let root: HTMLElement | null = null;
let api: { open(): void; close(): void } | null = null;

function build() {
  if (!document.getElementById("swt-css")) { const st = document.createElement("style"); st.id = "swt-css"; st.textContent = CSS; document.head.appendChild(st); }
  const E = <K extends keyof HTMLElementTagNameMap>(t: K, cls = "", html = "") => { const e = document.createElement(t); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const el = E("aside", "swt"); el.setAttribute("aria-label", "Swatches"); el.setAttribute("role", "complementary");
  const bar = document.querySelector<HTMLElement>(".bar, header.top");
  if (bar && getComputedStyle(bar).position !== "sticky") el.style.setProperty("--swt-top", `${Math.round(bar.getBoundingClientRect().bottom)}px`);
  const PIN_KEY = "rediger-swatch-pins";
  let fam = "All", sort: Sort = "hue", query = "", last: Chip = CHIPS[0], hover: Chip | null = null;
  let pins: number[] = [];
  try { pins = (JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]") as string[]).map((h) => seen.get(h)?.id).filter((v): v is number => v !== undefined); } catch { /* none */ }
  const savePins = () => { try { localStorage.setItem(PIN_KEY, JSON.stringify(pins.map((i) => CHIPS[i].hex))); } catch { /* ignore */ } };
  const css = (c: Chip) => `#${c.hex.toUpperCase()}`;

  // ----- header, search, families, sort -----
  const head = E("div", "swt-head", `<h2>Swatches</h2>`);
  const bDrop = E("button", "swt-ib", ICON.drop); bDrop.title = "Pick any colour on the screen"; bDrop.setAttribute("aria-label", "Pick a colour from the screen");
  const bClose = E("button", "swt-ib", ICON.close); bClose.title = "Close (Esc)"; bClose.setAttribute("aria-label", "Close swatches");
  const hasDrop = "EyeDropper" in window; bDrop.hidden = !hasDrop;
  head.append(bDrop, bClose);
  const find = E("label", "swt-find", `<i></i><input type="text" spellcheck="false" autocomplete="off" aria-label="Find a swatch by hex or colour name" placeholder="Hex or name: #3a7bd5, dusty rose">`);
  const findIn = find.querySelector("input")!, findDot = find.querySelector("i") as HTMLElement;
  const fams = E("div", "swt-fams"); fams.setAttribute("role", "group"); fams.setAttribute("aria-label", "Colour family");
  const famBtns: [string, HTMLButtonElement][] = [];
  const famList: [string, string][] = [["All", ""], ...FAMILIES.map(([n]) => { const g = CHIPS.filter((c) => c.fam === n); return [n, `#${n === "Neutrals" ? "9a9a9a" : g[Math.floor(g.length / 2)]?.hex ?? "888888"}`] as [string, string]; })];
  for (const [n, col] of famList) { const b = E("button", "swt-f" + (n === "All" ? " all" : "")); if (col) b.style.setProperty("--sw", col); b.title = n; b.setAttribute("aria-label", n); b.onclick = () => { fam = n; query = ""; findIn.value = ""; paint(); }; fams.appendChild(b); famBtns.push([n, b]); }
  const sortRow = E("div", "swt-sort", `<span id="swt-count"></span>`);
  const seg = E("div", "swt-seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Sort");
  const sortBtns = (["hue", "light", "book"] as Sort[]).map((k) => { const b = E("button", "", k === "hue" ? "Hue" : k === "light" ? "Light" : "Book"); b.onclick = () => { sort = k; paint(); }; seg.appendChild(b); return [k, b] as const; });
  sortRow.appendChild(seg);

  // ----- the grid and the tooltip -----
  const scroll = E("div", "swt-scroll"), grid = E("div", "swt-grid"), note = E("p", "swt-note");
  grid.setAttribute("role", "group"); grid.setAttribute("aria-label", "Swatches");
  const tip = E("div", "swt-tip"); document.body.appendChild(tip);
  const dock = E("div", "swt-dock"), insp = E("div", "swt-pk"), vals = E("div", "swt-vals"), two = E("div", "swt-two"), rel = E("div", "swt-sm"), tray = E("div", "swt-sm");
  scroll.append(grid, note); two.append(rel, tray); dock.append(insp, vals, two);
  el.append(head, find, fams, sortRow, scroll, dock);
  document.body.appendChild(el);

  const chipBtn = (c: Chip) => { const b = E("button", "swt-c"); b.style.setProperty("--sw", `#${c.hex}`); b.style.setProperty("--ink", ink(c.rgb)); b.dataset.id = String(c.id); b.setAttribute("aria-label", `${c.name} ${css(c)}. Click to copy`); return b; };
  function list(): Chip[] {
    let l = CHIPS.slice();
    const q = query.trim();
    const rgb = hexOf(q);
    if (rgb) { const lab = rgbLab(rgb); return l.map((c) => [dE(lab, c.lab), c] as const).sort((a, b) => a[0] - b[0]).slice(0, 80).map((x) => x[1]); }
    if (q) l = l.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()) || c.hex.includes(q.toLowerCase().replace("#", "")));
    else if (fam !== "All") l = l.filter((c) => c.fam === fam);
    if (!q) { if (sort === "hue") l.sort((a, b) => (a.s < 0.1 ? 1 : 0) - (b.s < 0.1 ? 1 : 0) || a.h - b.h || b.l - a.l); else if (sort === "light") l.sort((a, b) => b.l - a.l); }
    return l;
  }
  const hexOf = (v: string): Rgb | null => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim()); if (!m) return null; let x = m[1]; if (x.length === 3) x = x.split("").map((c) => c + c).join(""); return hexRgb(x.toLowerCase()); };

  function paint() {
    const l = list();
    grid.replaceChildren(...l.map(chipBtn));
    const rgb = hexOf(query);
    (document.getElementById("swt-count") ?? sortRow.firstElementChild)!.textContent = rgb ? `${l.length} closest to #${rgbHex(...rgb).toUpperCase()}` : `${l.length} swatches`;
    seg.style.display = query ? "none" : "";
    famBtns.forEach(([n, b]) => b.setAttribute("aria-pressed", String(n === fam && !query)));
    sortBtns.forEach(([k, b]) => b.setAttribute("aria-pressed", String(k === sort)));
    note.textContent = l.length ? "Hover to preview, click to copy the hex." : "Nothing matches. Try a hex like #3a7bd5 or a name like teal.";
  }

  // ----- copy -----
  function toast(c: { hex: string }, text: string) {
    document.querySelectorAll(".swt-toast").forEach((n) => n.remove());
    const t = E("div", "swt-toast", `<i></i>${text}`); (t.firstElementChild as HTMLElement).style.setProperty("--sw", `#${c.hex}`); t.setAttribute("role", "status"); document.body.appendChild(t); setTimeout(() => t.remove(), 1800);
  }
  async function copyText(text: string, label: string, c: { hex: string }) {
    try { await navigator.clipboard.writeText(text); toast(c, `${label} copied`); }
    catch { const ta = E("textarea"); ta.value = text; ta.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch { /* blocked */ } ta.remove(); toast(c, ok ? `${label} copied` : "Copy is blocked here"); }
  }
  function use(c: Chip, btn?: HTMLElement) {
    last = c; copyText(css(c), css(c), c); paintInspector();
    if (btn) { btn.classList.remove("ok"); void btn.offsetWidth; btn.classList.add("ok"); setTimeout(() => btn.classList.remove("ok"), 650); }
  }

  // ----- the inspector and the palette -----
  const shown = () => hover ?? last;
  function paintInspector() {
    const c = shown(), [h, s, l] = [Math.round(c.h), Math.round(c.s * 100), Math.round(c.l * 100)], pinned = pins.includes(c.id);
    insp.innerHTML = `<div class="sw"></div><div class="tx"><strong></strong><button class="hx" type="button" title="Click to copy"></button></div>`;
    (insp.querySelector(".sw") as HTMLElement).style.setProperty("--sw", `#${c.hex}`);
    insp.querySelector("strong")!.textContent = `${hover ? "" : "Picked: "}${c.name}`;
    const hx = insp.querySelector<HTMLButtonElement>(".hx")!; hx.textContent = css(c); hx.onclick = () => { copyText(css(c), css(c), c); hx.classList.add("ok"); setTimeout(() => hx.classList.remove("ok"), 900); };
    const pin = E("button", "pin" + (pinned ? " on" : ""), pinned ? "Pinned" : "Pin"); pin.type = "button"; pin.onclick = () => togglePin(c); insp.appendChild(pin);
    vals.replaceChildren();
    for (const [k, v, out] of [["RGB", c.rgb.join(", "), `rgb(${c.rgb.join(", ")})`], ["HSL", `${h}° ${s}% ${l}%`, `hsl(${h} ${s}% ${l}%)`], ["CMYK", cmyk(c.rgb).join(" "), `cmyk(${cmyk(c.rgb).join(", ")})`]] as const) {
      const b = E("button", "swt-v", `<small>${k}</small><span>${v}</span>`); b.title = "Copy";
      b.onclick = () => { copyText(out, k, c); b.classList.add("ok"); setTimeout(() => b.classList.remove("ok"), 900); };
      vals.appendChild(b);
    }
    rel.innerHTML = `<h3>Relatives</h3>`;
    const r = E("div", "swt-rel");
    if (c.s < 0.1) r.appendChild(E("span", "swt-note", "None for greys")); else
      for (const [n, rc] of [["Complement", closestTo(hslRgb(c.h + 180, c.s, c.l))], ["Analogous −30°", closestTo(hslRgb(c.h - 30, c.s, c.l))], ["Analogous +30°", closestTo(hslRgb(c.h + 30, c.s, c.l))], ["Triad +120°", closestTo(hslRgb(c.h + 120, c.s, c.l))], ["Triad −120°", closestTo(hslRgb(c.h - 120, c.s, c.l))]] as [string, Chip][]) { const b = chipBtn(rc); b.title = n; r.appendChild(b); }
    rel.appendChild(r);
  }
  function paintTray() {
    tray.innerHTML = `<h3>Palette<span>${pins.length} of 8</span></h3>`;
    const g = E("div", "swt-tray");
    pins.forEach((id) => g.appendChild(chipBtn(CHIPS[id])));
    for (let i = pins.length; i < 8; i++) g.appendChild(E("div", "swt-slot"));
    tray.appendChild(g);
    const row = E("div", "swt-links"), b1 = E("button", "", "Copy list"), b2 = E("button", "", "Copy CSS"), b3 = E("button", "", "Clear");
    b1.onclick = () => copyText(pins.map((i) => css(CHIPS[i])).join("\n"), "Palette", CHIPS[pins[0]]);
    b2.onclick = () => copyText(`:root {\n${pins.map((i, n) => `  --swatch-${n + 1}: ${css(CHIPS[i])};`).join("\n")}\n}`, "CSS", CHIPS[pins[0]]);
    b3.onclick = () => { pins = []; savePins(); paintTray(); paintInspector(); };
    [b1, b2, b3].forEach((b) => { b.type = "button"; b.disabled = !pins.length; row.appendChild(b); }); tray.appendChild(row);
  }
  function togglePin(c: Chip) {
    if (pins.includes(c.id)) pins = pins.filter((i) => i !== c.id);
    else if (pins.length >= 8) { toast(c, "A palette holds eight swatches"); return; } else pins.push(c.id);
    savePins(); paintTray(); paintInspector();
  }

  // ----- events -----
  let raf = 0;
  const target = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>(".swt-c");
  el.addEventListener("pointerover", (e) => {
    const b = target(e); if (!b || (e as PointerEvent).pointerType === "touch") return;
    const c = CHIPS[+b.dataset.id!]; cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      hover = c; paintInspector();
      const r = b.getBoundingClientRect();
      tip.innerHTML = `<b>${css(c)}</b><span>${c.name}</span>`; tip.style.left = `${r.left + r.width / 2}px`; tip.style.top = `${r.top - 6}px`; tip.classList.add("on");
    });
  });
  el.addEventListener("pointerout", (e) => { if (target(e)) { cancelAnimationFrame(raf); hover = null; tip.classList.remove("on"); paintInspector(); } });
  el.addEventListener("click", (e) => { const b = target(e); if (b) use(CHIPS[+b.dataset.id!], b); });
  scroll.addEventListener("scroll", () => { tip.classList.remove("on"); }, { passive: true });
  findIn.addEventListener("input", () => { query = findIn.value; const rgb = hexOf(query); findDot.style.setProperty("--sw", rgb ? `#${rgbHex(...rgb)}` : "transparent"); paint(); });
  findIn.addEventListener("keydown", (e) => { if (e.key === "Enter") { const first = grid.querySelector<HTMLElement>(".swt-c"); if (first) { first.focus(); } } });
  bClose.onclick = () => close();
  bDrop.onclick = async () => {
    try {
      const r = await new (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper().open();
      const rgb = hexOf(r.sRGBHex)!; findIn.value = r.sRGBHex.toUpperCase(); query = r.sRGBHex; findDot.style.setProperty("--sw", r.sRGBHex);
      paint(); const near = closestTo(rgb); last = near; paintInspector(); copyText(r.sRGBHex.toUpperCase(), r.sRGBHex.toUpperCase(), { hex: r.sRGBHex.slice(1) });
    } catch { /* cancelled */ }
  };
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); close(); return; }
    const b = target(e); if (!b) return;
    const chips = [...grid.querySelectorAll<HTMLElement>(".swt-c")], i = chips.indexOf(b); if (i < 0) return;
    const cols = Math.max(1, Math.round(grid.clientWidth / (b.offsetWidth + 5)));
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowDown" ? i + cols : e.key === "ArrowUp" ? i - cols : -1;
    if (to >= 0 && to < chips.length) { e.preventDefault(); chips[to].focus(); }
    if (e.key === "p" || e.key === "P") togglePin(CHIPS[+b.dataset.id!]);
  });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && el.classList.contains("on") && !el.contains(document.activeElement)) close(); });

  function open() { el.classList.add("on"); findIn.focus({ preventScroll: true }); }
  function close() { el.classList.remove("on"); tip.classList.remove("on"); }
  paint(); paintInspector(); paintTray();
  root = el;
  return { open, close };
}

export const isSwatchToolOpen = () => !!root?.classList.contains("on");
export function openSwatchTool() { api ??= build(); api.open(); }
export function closeSwatchTool() { api?.close(); }
export function toggleSwatchTool() { if (isSwatchToolOpen()) closeSwatchTool(); else openSwatchTool(); }
