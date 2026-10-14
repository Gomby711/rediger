// Video Links: paste a video link to see what it is, save every size of its thumbnail, play it, and copy clean links,
// short links, links that start at a moment, and embed code. Nothing is uploaded; the details come straight from the
// video site's public endpoints.
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./style.css";
import { icon } from "./icons";
import { buildZip } from "./zip";

const APP = __APP_NAME__;
const ROUTE = "video-links";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = <T extends HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!;

// ---------- theme: one light/dark choice shared with the rest of Rédiger ----------
const THEME = "rediger-theme";
function applyTheme(t: string | null) {
  const v = t === "light" || t === "dark" ? t : matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.dataset.theme = v;
}
try { applyTheme(localStorage.getItem(THEME)); } catch { applyTheme(null); }
addEventListener("message", (e) => { if (e.origin === location.origin && e.data?.type === "rediger-theme") applyTheme(e.data.theme); });
addEventListener("storage", (e) => { if (e.key === THEME) applyTheme(e.newValue); });

// ---------- links ----------
interface Video { id: string; title: string; author: string; authorUrl: string; start: number; opened: number }

/** The 11-character id from any of the usual link shapes (watch, short, shorts, live, embed), and a start time if given. */
function parse(input: string): { id: string; start: number } | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return { id: s, start: 0 };
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  let id = "";
  if (host === "youtu.be") id = u.pathname.slice(1, 12);
  else if (/(^|\.)youtube(-nocookie)?\.com$/.test(host)) {
    id = u.searchParams.get("v") ?? "";
    const m = u.pathname.match(/^\/(?:shorts|live|embed|v|e)\/([\w-]{11})/);
    if (!id && m) id = m[1];
  }
  if (!/^[\w-]{11}$/.test(id)) return null;
  return { id, start: seconds(u.searchParams.get("t") ?? u.searchParams.get("start") ?? "") };
}
/** "90", "1m30s", "1:30" or "01:02:03" as seconds. */
function seconds(t: string) {
  t = t.trim();
  if (!t) return 0;
  if (/^\d+$/.test(t)) return +t;
  if (/^\d+(:\d{1,2}){1,2}$/.test(t)) return t.split(":").reduce((a, p) => a * 60 + +p, 0);
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return m ? (+(m[1] ?? 0)) * 3600 + (+(m[2] ?? 0)) * 60 + +(m[3] ?? 0) : 0;
}
const clock = (s: number) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(x).padStart(2, "0")}`; };

const watchUrl = (id: string, t = 0) => `https://www.youtube.com/watch?v=${id}${t ? `&t=${Math.floor(t)}s` : ""}`;
const shortUrl = (id: string, t = 0) => `https://youtu.be/${id}${t ? `?t=${Math.floor(t)}` : ""}`;
const embedUrl = (id: string, t = 0) => `https://www.youtube-nocookie.com/embed/${id}${t ? `?start=${Math.floor(t)}` : ""}`;
const embedCode = (v: Video, t = 0) => `<iframe width="560" height="315" src="${embedUrl(v.id, t)}" title="${esc(v.title)}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;

/** Every thumbnail the video site keeps for a video, largest first. The first two only exist for HD uploads. */
const SIZES = [
  { key: "maxresdefault", label: "Full HD", w: 1280, h: 720 },
  { key: "sddefault", label: "Standard", w: 640, h: 480 },
  { key: "hqdefault", label: "High", w: 480, h: 360 },
  { key: "mqdefault", label: "Medium", w: 320, h: 180 },
  { key: "default", label: "Small", w: 120, h: 90 },
  { key: "1", label: "Moment 1", w: 120, h: 90 },
  { key: "2", label: "Moment 2", w: 120, h: 90 },
  { key: "3", label: "Moment 3", w: 120, h: 90 },
];
const thumbUrl = (id: string, key: string) => `https://i.ytimg.com/vi/${id}/${key}.jpg`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// ---------- history ----------
const HIST = "rediger-video-links";
const loadHistory = (): Video[] => { try { return JSON.parse(localStorage.getItem(HIST) ?? "[]"); } catch { return []; } };
const saveHistory = (h: Video[]) => { try { localStorage.setItem(HIST, JSON.stringify(h.slice(0, 40))); } catch { /* storage blocked */ } };
let history = loadHistory();

// ---------- shell ----------
const app = $("#app");
app.innerHTML = `
  <header class="top">
    <div class="brand"><img src="/icons/${ROUTE}.svg" alt="" width="34" height="34"><h1>${APP}</h1></div>
    <form class="bar" autocomplete="off">
      <span class="bar-ic">${icon("link")}</span>
      <input id="url" type="text" spellcheck="false" placeholder="Paste a video link, like youtube.com/watch?v=… or youtu.be/…" aria-label="Video link">
      <button type="button" class="btn btn-ghost btn-sm" data-act="paste" title="Paste from the clipboard">${icon("paste")}Paste</button>
      <button type="submit" class="btn btn-primary btn-sm">Open${icon("arrow")}</button>
    </form>
    <p class="err" hidden></p>
  </header>

  <main class="main">
    <section class="welcome">
      <h2>Everything about a video, <em>from its link</em></h2>
      <p>See its title and channel, play it, save every size of its thumbnail and copy clean links, short links, links that start at the right moment, and embed code.</p>
      <div class="hist-wrap"><div class="h-head"><span class="lbl">Recent links</span><button class="btn btn-ghost btn-sm" data-act="clear-hist">Clear</button></div><div class="hist"></div></div>
    </section>

    <section class="video" hidden>
      <div class="v-cols">
        <div class="v-main">
          <div class="player"><iframe title="Video player" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
          <div class="meta">
            <div><h2 class="v-title"></h2><a class="v-author" target="_blank" rel="noopener noreferrer"></a></div>
            <a class="btn btn-outline btn-sm v-open" target="_blank" rel="noopener noreferrer">${icon("open")}Open on the site</a>
          </div>
        </div>
        <aside class="v-side">
          <div class="panel">
            <span class="lbl">Links</span>
            <div class="links"></div>
          </div>
          <div class="panel">
            <span class="lbl">Start at a moment</span>
            <div class="moment">
              <input class="m-time mono" type="text" value="0:00" aria-label="Start time">
              <button class="btn btn-outline btn-sm" data-act="now" title="Use the player's current time">${icon("timer")}Player time</button>
            </div>
            <div class="links m-links"></div>
          </div>
          <div class="panel">
            <span class="lbl">Video ID</span>
            <button class="idbox mono" data-copy="id" title="Copy"></button>
          </div>
        </aside>
      </div>

      <div class="thumbs-head"><h3>Thumbnails</h3><button class="btn btn-primary btn-sm" data-act="zip">${icon("zip")}Save all</button></div>
      <div class="thumbs"></div>
      <div class="thumbs-head sub"><h3>Moments from the video</h3></div>
      <div class="moments"></div>
    </section>
  </main>`;

const input = $<HTMLInputElement>("#url");
const iframe = $<HTMLIFrameElement>("iframe");
let current: Video | null = null;
let playerTime = 0;

// ---------- open a link ----------
async function openLink(raw: string, push = true) {
  const p = parse(raw);
  const err = $(".err");
  if (!p) {
    err.textContent = raw.trim() ? "That doesn't look like a video link." : "Paste a video link first.";
    err.hidden = false;
    if (!reduced) $(".bar").animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "none" }], { duration: 360 });
    return;
  }
  err.hidden = true;
  const known = history.find((h) => h.id === p.id);
  let v: Video = { id: p.id, title: known?.title ?? "Video", author: known?.author ?? "", authorUrl: known?.authorUrl ?? "", start: p.start, opened: Date.now() };
  show(v);
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(p.id))}`);
    if (r.ok) {
      const d = await r.json();
      v = { ...v, title: d.title ?? v.title, author: d.author_name ?? "", authorUrl: d.author_url ?? "" };
      if (current?.id === v.id) { current = v; paintMeta(); }
    } else if (r.status === 401 || r.status === 403) {
      toast("This video can't be embedded or is private; links and thumbnails still work");
    } else if (r.status === 404 || r.status === 400) {
      toast("No public video with that link was found");
    }
  } catch { /* offline: the links and thumbnails below still work */ }
  if (push) { history = [v, ...history.filter((h) => h.id !== v.id)]; saveHistory(history); paintHistory(); }
  input.value = watchUrl(v.id, v.start);
}

function show(v: Video) {
  current = v; playerTime = v.start;
  $(".welcome").hidden = true; $(".video").hidden = false;
  iframe.src = `${embedUrl(v.id)}${v.start ? `?start=${v.start}&` : "?"}enablejsapi=1&rel=0&origin=${encodeURIComponent(location.origin)}`;
  $<HTMLInputElement>(".m-time").value = clock(v.start);
  paintMeta(); paintThumbs();
  if (!reduced) $(".video").animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 480, easing: "cubic-bezier(.22,1,.36,1)" });
}

function paintMeta() {
  if (!current) return;
  const v = current;
  $(".v-title").textContent = v.title;
  const a = $<HTMLAnchorElement>(".v-author");
  a.textContent = v.author; a.href = v.authorUrl || "#"; a.hidden = !v.author;
  $<HTMLAnchorElement>(".v-open").href = watchUrl(v.id);
  $(".idbox").textContent = v.id;
  document.title = `${v.title} · ${APP}`;
  const row = (k: string, label: string, value: string, ic: Parameters<typeof icon>[0]) => `<button class="lk" data-copy="${k}" title="Copy"><span class="lk-ic">${icon(ic)}</span><span class="lk-t"><b>${label}</b><span class="mono">${esc(value)}</span></span>${icon("copy")}</button>`;
  $(".links").innerHTML =
    row("watch", "Clean link", watchUrl(v.id), "link") +
    row("short", "Short link", shortUrl(v.id), "link") +
    row("md", "Markdown", `[${v.title}](${watchUrl(v.id)})`, "text") +
    row("embed", "Embed code", embedCode(v), "code");
  paintMoment();
}
function paintMoment() {
  if (!current) return;
  const t = seconds($<HTMLInputElement>(".m-time").value);
  const row = (k: string, label: string, value: string) => `<button class="lk" data-copy="${k}" title="Copy"><span class="lk-ic">${icon("timer")}</span><span class="lk-t"><b>${label}</b><span class="mono">${esc(value)}</span></span>${icon("copy")}</button>`;
  $(".m-links").innerHTML = row("watch-t", `Link at ${clock(t)}`, watchUrl(current.id, t)) + row("short-t", `Short link at ${clock(t)}`, shortUrl(current.id, t));
}
$<HTMLInputElement>(".m-time").addEventListener("input", paintMoment);

function copyValue(k: string) {
  if (!current) return "";
  const t = seconds($<HTMLInputElement>(".m-time").value);
  return ({ watch: watchUrl(current.id), short: shortUrl(current.id), md: `[${current.title}](${watchUrl(current.id)})`, embed: embedCode(current), id: current.id, "watch-t": watchUrl(current.id, t), "short-t": shortUrl(current.id, t) } as Record<string, string>)[k] ?? "";
}

// ---------- thumbnails ----------
function paintThumbs() {
  if (!current) return;
  const id = current.id;
  const card = (s: (typeof SIZES)[number], i: number) => `
    <figure class="th${i === 0 ? " big" : ""}" data-key="${s.key}">
      <div class="th-img"><img alt="${s.label} thumbnail" src="${thumbUrl(id, s.key)}" crossorigin="anonymous" loading="${i < 3 ? "eager" : "lazy"}"></div>
      <figcaption><span><b>${s.label}</b><span class="mono dim">${s.w} × ${s.h}</span></span>
        <span class="th-acts"><button class="ib" data-t="copy" title="Copy image">${icon("copy")}</button><button class="ib" data-t="save" title="Save">${icon("download")}</button></span></figcaption>
    </figure>`;
  $(".thumbs").innerHTML = SIZES.slice(0, 5).map(card).join("");
  $(".moments").innerHTML = SIZES.slice(5).map((x, i) => card(x, i + 5)).join("");
  // The two largest sizes don't exist for every video; the site then serves a small grey placeholder instead.
  document.querySelectorAll<HTMLImageElement>(".th img").forEach((im) => {
    const fig = im.closest<HTMLElement>(".th")!;
    const check = () => { const s = SIZES.find((x) => x.key === fig.dataset.key)!; if (s.w > 120 && im.naturalWidth === 120) fig.classList.add("missing"); else fig.classList.add("ok"); };
    if (im.complete && im.naturalWidth) check(); else im.addEventListener("load", check, { once: true });
    im.addEventListener("error", () => fig.classList.add("missing"), { once: true });
  });
}
const thumbName = (key: string) => `${(current?.title ?? "video").replace(/[\\/:*?"<>|]+/g, "").slice(0, 80).trim() || current?.id}-${SIZES.find((s) => s.key === key)?.label.toLowerCase().replace(/\s+/g, "-")}.jpg`;
async function thumbBlob(key: string) {
  const r = await fetch(thumbUrl(current!.id, key));
  if (!r.ok) throw new Error("missing");
  return r.blob();
}
function download(b: Blob, name: string) {
  const u = URL.createObjectURL(b), a = document.createElement("a");
  a.href = u; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(u), 2000);
}
$(".video").addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-t]");
  const fig = (e.target as HTMLElement).closest<HTMLElement>(".th");
  if (!b || !fig || !current) return;
  const key = fig.dataset.key!;
  try {
    const blob = await thumbBlob(key);
    if (b.dataset.t === "save") { download(blob, thumbName(key)); return; }
    const bmp = await createImageBitmap(blob), c = document.createElement("canvas");
    c.width = bmp.width; c.height = bmp.height; c.getContext("2d")!.drawImage(bmp, 0, 0);
    const png = await new Promise<Blob>((res) => c.toBlob((x) => res(x!), "image/png"));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    toast("Thumbnail copied");
  } catch { toast(b.dataset.t === "save" ? "That thumbnail couldn't be saved" : "Copying images isn't allowed here; use Save instead"); }
});
async function saveAll() {
  if (!current) return;
  const keys = [...document.querySelectorAll<HTMLElement>(".th:not(.missing)")].map((f) => f.dataset.key!);
  const entries = (await Promise.all(keys.map(async (k) => { try { return { name: thumbName(k), data: new Uint8Array(await (await thumbBlob(k)).arrayBuffer()) }; } catch { return null; } }))).filter((x) => x !== null) as { name: string; data: Uint8Array<ArrayBuffer> }[];
  if (!entries.length) { toast("No thumbnails to save"); return; }
  download(buildZip(entries), `${thumbName("default").replace(/-small\.jpg$/, "")}-thumbnails.zip`);
  toast(`${entries.length} thumbnails saved as one ZIP`);
}

// ---------- the player's current time (through the player's message channel) ----------
addEventListener("message", (e) => {
  if (!/youtube(-nocookie)?\.com$/.test(new URL(e.origin).hostname)) return;
  try {
    const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
    if (d?.event === "infoDelivery" && typeof d.info?.currentTime === "number") playerTime = d.info.currentTime;
  } catch { /* not ours */ }
});
iframe.addEventListener("load", () => iframe.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"));

// ---------- history ----------
function paintHistory() {
  $(".hist-wrap").hidden = !history.length;
  $(".hist").innerHTML = history.map((h) => `
    <div class="hi" data-id="${h.id}">
      <button class="hi-open" data-h="open"><img alt="" src="${thumbUrl(h.id, "mqdefault")}" loading="lazy"><span class="hi-t"><b>${esc(h.title)}</b><span>${esc(h.author)}</span></span></button>
      <button class="ib hi-del" data-h="del" title="Remove">${icon("close")}</button>
    </div>`).join("");
}
$(".hist").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-h]"), row = (e.target as HTMLElement).closest<HTMLElement>(".hi");
  if (!b || !row) return;
  if (b.dataset.h === "open") void openLink(row.dataset.id!);
  else { history = history.filter((h) => h.id !== row.dataset.id); saveHistory(history); paintHistory(); }
});

// ---------- toast ----------
function toast(msg: string) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = "toast glass";
  t.innerHTML = `${icon("check")}<span></span>`;
  t.querySelector("span")!.textContent = msg;
  document.body.appendChild(t);
  if (!reduced) t.animate([{ opacity: 0, transform: "translate(-50%, 12px) scale(.96)" }, { opacity: 1, transform: "translate(-50%, 0)" }], { duration: 340, easing: "cubic-bezier(.34,1.56,.64,1)" });
  setTimeout(() => t.remove(), 2600);
}

// ---------- wiring ----------
$("form.bar").addEventListener("submit", (e) => { e.preventDefault(); void openLink(input.value); });
input.addEventListener("paste", (e) => {
  const t = e.clipboardData?.getData("text/plain") ?? "";
  if (parse(t)) { e.preventDefault(); input.value = t.trim(); void openLink(t); }
});
document.addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("button");
  if (!b) return;
  if (b.dataset.copy) {
    const v = copyValue(b.dataset.copy);
    try { await navigator.clipboard.writeText(v); } catch { /* fall back below */ }
    b.classList.add("copied");
    setTimeout(() => b.classList.remove("copied"), 1200);
    toast("Copied");
    return;
  }
  switch (b.dataset.act) {
    case "paste":
      try { const t = await navigator.clipboard.readText(); input.value = t.trim(); void openLink(t); } catch { input.focus(); toast("Press Ctrl V to paste into the field"); }
      return;
    case "zip": return void saveAll();
    case "now": $<HTMLInputElement>(".m-time").value = clock(playerTime); return paintMoment();
    case "clear-hist": history = []; saveHistory(history); return paintHistory();
  }
});
// Typing a link anywhere on the page (or pasting one) opens it, without clicking the field first.
addEventListener("paste", (e) => {
  if ((e.target as HTMLElement).closest("input, textarea")) return;
  const t = e.clipboardData?.getData("text/plain") ?? "";
  if (parse(t)) { e.preventDefault(); input.value = t.trim(); void openLink(t); }
});
addEventListener("keydown", (e) => { if (e.key === "/" && !(e.target as HTMLElement).closest("input")) { e.preventDefault(); input.focus(); input.select(); } });

paintHistory();
// A link in the address (?v=… or #…) opens straight away, so links from elsewhere in Rédiger land on the video.
const start = new URLSearchParams(location.search).get("v") ?? location.hash.slice(1);
if (start && parse(decodeURIComponent(start))) void openLink(decodeURIComponent(start));
// Tells the Rédiger loading screen that the app is up.
dispatchEvent(new Event("TrunkApplicationStarted"));
