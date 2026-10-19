// Video Links: paste a video link to see what it is, play it with loop and speed controls, copy it in every form, build embed
// code, save and crop every thumbnail, and keep timestamped notes. Batch reads many links at once, Frames picks stills from a
// video file, and the Library keeps everything you have opened. Nothing is uploaded; the details come straight from each
// video site's public endpoints.
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/fraunces/opsz-italic.css";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./style.css";
import { icon } from "./icons";
import { type Video, type Status, parse, fetchMeta, pageUrl, shortUrl, keyOf, loadHistory, saveHistory, cardThumb, PROVIDERS, findLinks } from "./model";
import { $, $$, clock, copyText, emit, esc, on, reduced, seconds, toast } from "./util";
import { FORMATS, cleanLink, parseChapters, chapterMarkdown } from "./formats";
import { qrSvg, qrPng } from "./qr";
import { mountPlayer, type Player } from "./player";
import { embedCode, mountEmbed } from "./embed";
import { mountThumbs, bestImage } from "./thumbs";
import { mountNotes, addNote, notesOf } from "./notes";
import { mountFrames } from "./frames";
import { mountBatch } from "./batch";
import { mountLibrary } from "./library";
import { openPalette, openShortcuts, type Command } from "./cmdk";
import { download } from "./util";

const APP = __APP_NAME__;
const ROUTE = "video-links";

// ---------- theme: one light/dark choice shared with the rest of Rédiger ----------
const THEME = "rediger-theme";
function applyTheme(t: string | null) {
  const v = t === "light" || t === "dark" ? t : matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.dataset.theme = v;
}
try { applyTheme(localStorage.getItem(THEME)); } catch { applyTheme(null); }
addEventListener("message", (e) => { if (e.origin === location.origin && e.data?.type === "rediger-theme") applyTheme(e.data.theme); });
addEventListener("storage", (e) => { if (e.key === THEME) applyTheme(e.newValue); });

// ---------- saved videos ----------
let history = loadHistory();
const setHistory = (h: Video[]) => { history = h; saveHistory(h); paintRecent(); };
const remember = (vs: Video[]) => { const keys = new Set(vs.map(keyOf)); setHistory([...vs.map((v) => ({ ...(history.find((h) => keyOf(h) === keyOf(v)) ?? {}), ...v })), ...history.filter((h) => !keys.has(keyOf(h)))]); };

// ---------- shell ----------
const MODES = [["video", "Video"], ["batch", "Batch"], ["frames", "Frames"], ["library", "Library"]] as const;
type Mode = (typeof MODES)[number][0];
const TABS = [["links", "Links"], ["embed", "Embed"], ["thumbs", "Thumbnails"], ["notes", "Notes"]] as const;
type Tab = (typeof TABS)[number][0];

const app = $("#app");
app.innerHTML = `
  <header class="top">
    <div class="top-row">
      <div class="brand"><img src="/icons/${ROUTE}.svg" alt="" width="34" height="34"><h1>${APP}</h1></div>
      <nav class="modes seg" aria-label="Sections">${MODES.map(([k, l], i) => `<button data-mode="${k}" aria-pressed="${i === 0}">${l}</button>`).join("")}</nav>
      <button class="ib" data-act="palette" title="Commands (Ctrl K)">${icon("search")}</button>
      <button class="ib" data-act="help" title="Shortcuts (?)">${icon("help")}</button>
    </div>
    <form class="bar" autocomplete="off">
      <span class="bar-ic">${icon("link")}</span>
      <input id="url" type="text" spellcheck="false" placeholder="Paste a video link: YouTube, Vimeo, Dailymotion or SoundCloud" aria-label="Video link">
      <button type="button" class="btn btn-ghost btn-sm" data-act="paste" title="Paste from the clipboard">${icon("paste")}Paste</button>
      <button type="submit" class="btn btn-primary btn-sm">Open${icon("arrow")}</button>
    </form>
    <p class="err" hidden></p>
  </header>

  <main class="main">
    <section class="mode" data-m="video">
      <div class="welcome">
        <h2>Everything about a video, <em>from its link</em></h2>
        <p>Play it with loop and speed controls, copy its link in any form, build embed code, save and crop every thumbnail, take timestamped notes. Works with YouTube, Vimeo, Dailymotion and SoundCloud. <b>Batch</b> reads many links at once, <b>Frames</b> picks stills from a video file, and the <b>Library</b> keeps it all.</p>
        <div class="hist-wrap"><div class="h-head"><span class="lbl">Recent links</span><button class="btn btn-ghost btn-sm" data-act="library">See all</button></div><div class="hist"></div></div>
      </div>

      <div class="video" hidden>
        <div class="v-cols">
          <div class="v-main">
            <div class="player"><iframe title="Video player" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
            <div class="ptools" hidden>
              <div class="pt-group"><span class="lbl">Speed</span><div class="seg speed" role="group" aria-label="Playback speed">${[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => `<button data-rate="${r}" aria-pressed="${r === 1}">${r}×</button>`).join("")}</div></div>
              <div class="pt-group"><span class="lbl">Loop</span>
                <button class="btn btn-outline btn-sm" data-pt="a" title="Loop start at the current time ([)">A <span class="mono pt-a">–</span></button>
                <button class="btn btn-outline btn-sm" data-pt="b" title="Loop end at the current time (])">B <span class="mono pt-b">–</span></button>
                <button class="btn btn-outline btn-sm" data-pt="loop" aria-pressed="false" title="Loop between A and B (\\)">Loop</button>
                <button class="ib" data-pt="clear" title="Clear the loop">${icon("close")}</button></div>
              <div class="pt-group"><span class="lbl">Frame</span><button class="ib" data-pt="back" title="One frame back (,)">${icon("skip-back")}</button><button class="ib" data-pt="fwd" title="One frame forward (.)">${icon("skip-forward")}</button></div>
              <div class="pt-group"><button class="btn btn-outline btn-sm" data-pt="note" title="Add a note at this moment (N)">${icon("text")}Note here</button></div>
            </div>
            <p class="ptools-off dim" hidden>This site's player can't be controlled from here. Type a time below to make links and notes for a moment.</p>
            <div class="meta">
              <div><h2 class="v-title"></h2><a class="v-author" target="_blank" rel="noopener noreferrer"></a>
                <div class="chips"></div></div>
              <a class="btn btn-outline btn-sm v-open" target="_blank" rel="noopener noreferrer">${icon("open")}Open on the site</a>
            </div>
          </div>
          <aside class="v-side">
            <div class="panel"><span class="lbl">Quick copy</span><div class="links quick"></div></div>
            <div class="panel">
              <span class="lbl">Start at a moment</span>
              <div class="moment"><input class="m-time mono" type="text" value="0:00" aria-label="Start time"><button class="btn btn-outline btn-sm" data-act="now" title="Use the player's current time">${icon("timer")}Player time</button></div>
              <div class="links m-links"></div>
            </div>
            <div class="panel"><span class="lbl">Video ID</span><button class="idbox mono" data-copy="id" title="Copy"></button></div>
          </aside>
        </div>

        <div class="tabs" role="tablist" aria-label="Tools">${TABS.map(([k, l], i) => `<button role="tab" data-tab="${k}" aria-selected="${i === 0}">${l}<span class="tab-n"></span></button>`).join("")}</div>
        <div class="tabpanel" data-p="links">
          <div class="lp-grid">
            <section class="lp"><div class="lp-h"><h3>Copy as…</h3><label class="chk"><input type="checkbox" class="lp-at"><span>Start at <b class="lp-t mono">0:00</b></span></label></div><div class="fmts"></div></section>
            <section class="lp qr"><div class="lp-h"><h3>QR code</h3></div><div class="qr-img"></div><div class="qr-acts"><button class="btn btn-outline btn-sm" data-qr="png">${icon("download")}PNG</button><button class="btn btn-outline btn-sm" data-qr="svg">${icon("download")}SVG</button></div></section>
          </div>
          <section class="lp"><div class="lp-h"><h3>Clean a link</h3></div><p class="note">Paste any link to strip tracking from it. Video links are also rewritten to their plain form.</p>
            <div class="clean"><input class="txt clean-in" type="text" placeholder="https://youtu.be/…?si=…&utm_source=…" spellcheck="false" aria-label="A link to clean"><button class="btn btn-outline btn-sm" data-cl="copy">${icon("copy")}Copy clean link</button></div><p class="dim clean-out mono"></p></section>
          <section class="lp"><div class="lp-h"><h3>Chapter links</h3></div><p class="note">Paste the chapter list from the video's description (lines like <span class="mono">0:00 Intro</span>) to get a timed link for each.</p>
            <textarea class="ch-in" rows="5" spellcheck="false" placeholder="0:00 Intro&#10;1:23 First idea&#10;4:56 Wrap up" aria-label="Chapters"></textarea><div class="ch-out"></div></section>
        </div>
        <div class="tabpanel" data-p="embed" hidden></div>
        <div class="tabpanel" data-p="thumbs" hidden></div>
        <div class="tabpanel" data-p="notes" hidden></div>
      </div>
    </section>

    <section class="mode" data-m="batch" hidden></section>
    <section class="mode" data-m="frames" hidden></section>
    <section class="mode" data-m="library" hidden></section>
  </main>`;

const input = $<HTMLInputElement>("#url"), iframe = $<HTMLIFrameElement>(".player iframe");
let current: Video | null = null;
let player: Player | null = null;
let mode: Mode = "video", tab: Tab = "links";
let loop = { a: -1, b: -1, on: false };

const moment = () => seconds($<HTMLInputElement>(".m-time").value);
const nowTime = () => (player?.live ? player.time() : moment());
const getVideo = () => current;

// ---------- parts ----------
const embed = mountEmbed($('[data-p="embed"]'), getVideo, nowTime);
const thumbs = mountThumbs($('[data-p="thumbs"]'), getVideo);
const notes = mountNotes($('[data-p="notes"]'), getVideo, nowTime, (t) => { player?.seek(t); player?.play(); $(".player").scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" }); });
const frames = mountFrames($('[data-m="frames"]'));
const batch = mountBatch($('[data-m="batch"]'), (v) => openVideo(v), remember);
const library = mountLibrary($('[data-m="library"]'), () => history, setHistory, (v) => openVideo(v));
const parts: Record<Tab, { refresh(): void }> = { links: { refresh: paintLinks }, embed, thumbs, notes };

// ---------- modes and tabs ----------
function setMode(m: Mode) {
  mode = m;
  $$("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
  $$<HTMLElement>("section.mode").forEach((s) => (s.hidden = s.dataset.m !== m));
  $(".bar").hidden = m === "frames";
  if (m === "library") library.refresh();
  if (m === "batch") batch.focus();
}
function setTab(t: Tab) {
  tab = t;
  $$("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === t)));
  $$<HTMLElement>(".tabpanel").forEach((p) => (p.hidden = p.dataset.p !== t));
  glide();
  parts[t].refresh();
}
// The selected tab's pill slides to the new tab instead of jumping.
function glide() {
  const strip = $(".tabs"), cur = strip.querySelector<HTMLElement>('[aria-selected="true"]');
  let g = strip.querySelector<HTMLElement>(".glide");
  if (!cur) return;
  if (!g) { g = document.createElement("i"); g.className = "glide"; g.setAttribute("aria-hidden", "true"); strip.prepend(g); }
  g.style.width = `${cur.offsetWidth}px`; g.style.translate = `${cur.offsetLeft}px 0`;
}
new ResizeObserver(() => glide()).observe($(".tabs"));
document.fonts?.ready.then(() => glide());
$(".modes").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-mode]"); if (b) setMode(b.dataset.mode as Mode); });
$(".tabs").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-tab]"); if (b) setTab(b.dataset.tab as Tab); });

// ---------- open a link ----------
function fail(msg: string) {
  const err = $(".err");
  err.textContent = msg; err.hidden = false;
  if (!reduced) $(".bar").animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "none" }], { duration: 360 });
}
async function openLink(raw: string, push = true) {
  const p = parse(raw);
  if (!p) { fail(raw.trim() ? "That doesn't look like a video link from a site Video Links knows." : "Paste a video link first."); return; }
  $(".err").hidden = true;
  const known = history.find((h) => keyOf(h) === keyOf(p));
  const v: Video = { title: "", author: "", authorUrl: "", ...known, provider: p.provider, id: p.id, kind: p.kind, start: p.start, opened: Date.now(), ...(p.list ? { list: p.list } : {}) };
  if (!v.title) v.title = PROVIDERS[v.provider].name + (v.kind === "playlist" ? " playlist" : " video");
  openVideo(v);
  try {
    const m = await fetchMeta(v);
    if (current && keyOf(current) === keyOf(v)) {
      Object.assign(current, { title: m.title || current.title, author: m.author, authorUrl: m.authorUrl, status: m.status, ...(m.thumbs ? { thumbs: m.thumbs } : {}), ...(m.duration ? { duration: m.duration } : {}) });
      paintMeta(); thumbs.meta();
      if (!known?.thumbs && m.thumbs) { parts[tab === "thumbs" ? "thumbs" : "links"].refresh(); }
      if (m.status === "private") toast("This video can't be embedded or is private; links and thumbnails still work");
      else if (m.status === "missing") toast("No public video with that link was found");
    }
  } catch { /* offline: the links and thumbnails below still work */ }
  if (push && current) { remember([current]); }
  input.value = pageUrl(v, v.start);
}
export function openVideo(v: Video) {
  setMode("video");
  current = v; loop = { a: -1, b: -1, on: false }; paintLoop();
  $(".welcome").hidden = true; $(".video").hidden = false;
  player?.destroy();
  player = mountPlayer(iframe, v);
  player.onTime((t) => { if (loop.on && loop.b > loop.a && t >= loop.b) player?.seek(loop.a); });
  $<HTMLInputElement>(".m-time").value = clock(v.start);
  const live = player.live;
  $(".ptools").hidden = !live; $(".ptools-off").hidden = live;
  $$("[data-rate]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.rate === "1")));
  $<HTMLElement>('[data-tab="thumbs"]').hidden = false;
  paintMeta(); paintQuick(); paintMoment(); notes.refresh(); paintTabCounts();
  parts[tab].refresh();
  input.value = pageUrl(v, v.start);
  if (!reduced) $(".video").animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 480, easing: "cubic-bezier(.22,1,.36,1)" });
}

// ---------- meta and quick links ----------
const STATUS: Record<Status, [string, string]> = { ok: ["Public", "ok"], private: ["Private or embedding is off", "warn"], missing: ["Not found", "bad"], unknown: ["", ""] };
async function paintMeta() {
  if (!current) return;
  const v = current;
  $(".v-title").textContent = v.title;
  const a = $<HTMLAnchorElement>(".v-author");
  a.textContent = v.author; a.href = v.authorUrl || "#"; a.hidden = !v.author;
  $<HTMLAnchorElement>(".v-open").href = pageUrl(v);
  $(".idbox").textContent = v.id;
  document.title = `${v.title} · ${APP}`;
  const chips: string[] = [`<span class="chip static">${PROVIDERS[v.provider].name}${v.kind === "playlist" ? " playlist" : ""}</span>`];
  const [label, cls] = STATUS[v.status ?? "unknown"];
  if (label) chips.push(`<span class="chip static ${cls}">${label}</span>`);
  if (v.duration) chips.push(`<span class="chip static">${clock(v.duration)}</span>`);
  if (v.list && v.kind === "video") chips.push(`<button class="chip" data-act="playlist" title="Open the playlist this link belongs to">Part of a playlist</button>`);
  $(".chips").innerHTML = chips.join("");
  void bestImage(v).then((b) => { if (current === v && b) { const hd = b.width >= 1280; $(".chips").insertAdjacentHTML("beforeend", `<span class="chip static ${hd ? "ok" : ""}">${hd ? "HD thumbnail" : `Thumbnail ${b.width} px`}</span>`); } });
  paintQuick();
}
const row = (k: string, label: string, value: string, ic: Parameters<typeof icon>[0]) => `<button class="lk" data-copy="${k}" title="Copy"><span class="lk-ic">${icon(ic)}</span><span class="lk-t"><b>${label}</b><span class="mono">${esc(value)}</span></span>${icon("copy")}</button>`;
function paintQuick() {
  if (!current) return;
  const v = current, f = (k: string) => FORMATS.find((x) => x.key === k)!.make(v, 0);
  $(".quick").innerHTML = row("plain", "Clean link", pageUrl(v), "link") + (PROVIDERS[v.provider].short ? row("short", "Short link", shortUrl(v), "link") : "") + row("md", "Markdown", f("md"), "text") + (v.kind === "video" || v.provider === "youtube" ? row("embed", "Embed code", embedCode(v), "code") : "");
}
function paintMoment() {
  if (!current) return;
  const t = moment(), v = current;
  $(".m-links").innerHTML = row("plain-t", `Link at ${clock(t)}`, pageUrl(v, t), "timer") + (PROVIDERS[v.provider].short ? row("short-t", `Short link at ${clock(t)}`, shortUrl(v, t), "timer") : "");
  $(".lp-t").textContent = clock(t);
  if (tab === "links") paintLinks();
}
$<HTMLInputElement>(".m-time").addEventListener("input", paintMoment);
function copyValue(k: string) {
  if (!current) return "";
  const v = current, t = moment();
  const f = (key: string, at = 0) => FORMATS.find((x) => x.key === key)!.make(v, at);
  return ({ plain: pageUrl(v), short: shortUrl(v), md: f("md"), embed: embedCode(v), id: v.id, "plain-t": pageUrl(v, t), "short-t": shortUrl(v, t) } as Record<string, string>)[k] ?? "";
}
function paintTabCounts() { if (current) { const n = notesOf(current).length; $('[data-tab="notes"] .tab-n').textContent = n ? String(n) : ""; } }
on("notes", () => { paintTabCounts(); if (tab === "notes") notes.refresh(); });

// ---------- Links tab ----------
function paintLinks() {
  if (!current) return;
  const v = current, at = $<HTMLInputElement>(".lp-at").checked ? moment() : 0;
  $(".fmts").innerHTML = FORMATS.filter((f) => f.key !== "short" || PROVIDERS[v.provider].short).map((f) => `<button class="fmt" data-fmt="${f.key}" title="Copy"><b>${f.label}</b><span class="mono">${esc(f.make(v, at).replace(/\n/g, " ↵ "))}</span></button>`).join("");
  $(".qr-img").innerHTML = qrSvg(pageUrl(v, at)).replace("<svg ", '<svg role="img" aria-label="QR code" ');
  $(".qr").dataset.url = pageUrl(v, at);
  paintChapters();
}
function paintChapters() {
  const v = current, ch = parseChapters($<HTMLTextAreaElement>(".ch-in").value);
  $(".ch-out").innerHTML = v && ch.length ? `<div class="ch-list">${ch.map((c) => `<button class="ch" data-t="${c.t}" title="Copy this link"><span class="mono">${clock(c.t)}</span>${esc(c.label)}</button>`).join("")}</div><button class="btn btn-outline btn-sm" data-ch="md">${icon("copy")}Copy all as Markdown</button>` : "";
}
$<HTMLTextAreaElement>(".ch-in").addEventListener("input", paintChapters);
$<HTMLInputElement>(".lp-at").addEventListener("change", paintLinks);
$<HTMLInputElement>(".clean-in").addEventListener("input", () => {
  const r = cleanLink($<HTMLInputElement>(".clean-in").value);
  $(".clean-out").textContent = r ? `${r.clean}${r.removed.length ? `   (removed ${r.removed.join(", ")})` : ""}` : "";
});

// ---------- player tools ----------
function paintLoop() {
  $(".pt-a").textContent = loop.a >= 0 ? clock(loop.a) : "–";
  $(".pt-b").textContent = loop.b >= 0 ? clock(loop.b) : "–";
  $('[data-pt="loop"]').setAttribute("aria-pressed", String(loop.on));
}
function ptool(k: string) {
  if (!player?.live) return;
  switch (k) {
    case "a": loop.a = player.time(); if (loop.b <= loop.a) loop.b = -1; break;
    case "b": loop.b = player.time(); if (loop.a < 0 || loop.a >= loop.b) { loop.a = Math.max(0, loop.b - 5); } break;
    case "loop": if (loop.a < 0 || loop.b <= loop.a) { toast("Set A and B first"); return; } loop.on = !loop.on; if (loop.on) { player.seek(loop.a); player.play(); } break;
    case "clear": loop = { a: -1, b: -1, on: false }; break;
    case "back": player.pause(); player.seek(player.time() - 1 / 30); break;
    case "fwd": player.pause(); player.seek(player.time() + 1 / 30); break;
    case "note": setTab("notes"); notes.focus(); return;
  }
  paintLoop();
}
function setRate(r: number) { player?.setRate(r); $$("[data-rate]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.rate! === r))); }
const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
const stepRate = (d: number) => { const cur = RATES.findIndex((r) => $$("[data-rate]")[RATES.indexOf(r)]?.getAttribute("aria-pressed") === "true"); setRate(RATES[Math.min(RATES.length - 1, Math.max(0, cur + d))]); };

// ---------- recent ----------
function paintRecent() {
  $(".hist-wrap").hidden = !history.length;
  $(".hist").innerHTML = history.slice(0, 6).map((h) => `
    <div class="hi" data-k="${esc(keyOf(h))}">
      <button class="hi-open" data-h="open"><img alt="" src="${esc(cardThumb(h))}" loading="lazy"><span class="hi-t"><b>${esc(h.title)}</b><span>${esc(h.author)}${h.author ? " · " : ""}${PROVIDERS[h.provider].name}</span></span></button>
      <button class="ib hi-del" data-h="del" title="Remove">${icon("close")}</button>
    </div>`).join("");
}
$(".hist").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-h]"), r = (e.target as HTMLElement).closest<HTMLElement>(".hi");
  const v = r && history.find((h) => keyOf(h) === r.dataset.k);
  if (!b || !v) return;
  if (b.dataset.h === "open") openVideo(v); else setHistory(history.filter((h) => h !== v));
});

// ---------- clicks ----------
document.addEventListener("click", async (e) => {
  const t = e.target as HTMLElement;
  const b = t.closest<HTMLElement>("button");
  if (!b) return;
  if (b.dataset.copy) {
    const ok = await copyText(copyValue(b.dataset.copy));
    b.classList.add("copied"); setTimeout(() => b.classList.remove("copied"), 1200);
    toast(ok ? "Copied" : "Couldn't copy here");
    return;
  }
  if (b.dataset.fmt && b.classList.contains("fmt") && current) {
    const at = $<HTMLInputElement>(".lp-at").checked ? moment() : 0;
    const ok = await copyText(FORMATS.find((f) => f.key === b.dataset.fmt)!.make(current, at));
    b.classList.add("copied"); setTimeout(() => b.classList.remove("copied"), 1200);
    toast(ok ? "Copied" : "Couldn't copy here"); return;
  }
  if (b.dataset.pt) return ptool(b.dataset.pt);
  if (b.dataset.rate) return setRate(+b.dataset.rate);
  if (b.classList.contains("ch") && current) { toast((await copyText(pageUrl(current, +b.dataset.t!))) ? "Link copied" : "Couldn't copy here"); return; }
  if (b.dataset.ch === "md" && current) { toast((await copyText(chapterMarkdown(current, parseChapters($<HTMLTextAreaElement>(".ch-in").value)))) ? "Chapter links copied" : "Couldn't copy here"); return; }
  if (b.dataset.cl === "copy") { const r = cleanLink($<HTMLInputElement>(".clean-in").value); if (r) toast((await copyText(r.clean)) ? "Clean link copied" : "Couldn't copy here"); return; }
  if (b.dataset.qr && current) {
    const url = $(".qr").dataset.url ?? pageUrl(current), name = `${current.title.replace(/[^\w -]+/g, "").trim().slice(0, 60) || current.id}-qr`;
    if (b.dataset.qr === "png") download(await qrPng(url), `${name}.png`); else download(new Blob([qrSvg(url)], { type: "image/svg+xml" }), `${name}.svg`);
    return;
  }
  switch (b.dataset.act) {
    case "paste":
      try { const x = await navigator.clipboard.readText(); input.value = x.trim(); void openLink(x); } catch { input.focus(); toast("Press Ctrl V to paste into the field"); }
      return;
    case "now": $<HTMLInputElement>(".m-time").value = clock(nowTime()); return paintMoment();
    case "library": return setMode("library");
    case "palette": return palette();
    case "help": return openShortcuts();
    case "playlist": if (current?.list) void openLink(`https://www.youtube.com/playlist?list=${current.list}`); return;
  }
});
$("form.bar").addEventListener("submit", (e) => { e.preventDefault(); const links = findLinks(input.value); if (links.length > 1) { batch.setText(links.join("\n")); setMode("batch"); void batch.run(); return; } void openLink(input.value); });
input.addEventListener("paste", (e) => {
  const t = e.clipboardData?.getData("text/plain") ?? "";
  const links = findLinks(t);
  if (links.length > 1) { e.preventDefault(); batch.setText(links.join("\n")); setMode("batch"); void batch.run(); }
  else if (parse(t)) { e.preventDefault(); input.value = t.trim(); void openLink(t); }
});
// A link pasted anywhere on the page (outside a field) opens it, without clicking the field first.
addEventListener("paste", (e) => {
  if ((e.target as HTMLElement).closest("input, textarea")) return;
  const t = e.clipboardData?.getData("text/plain") ?? "";
  if (findLinks(t).length > 1) { e.preventDefault(); batch.setText(findLinks(t).join("\n")); setMode("batch"); void batch.run(); }
  else if (parse(t)) { e.preventDefault(); input.value = t.trim(); void openLink(t); }
});
// A link dragged onto the window (from the address bar, a page or a text file) opens too.
addEventListener("dragover", (e) => { if (e.dataTransfer && !e.dataTransfer.types.includes("Files") && /text\/(plain|uri-list)/.test([...e.dataTransfer.types].join())) { e.preventDefault(); document.body.classList.add("drop"); } });
addEventListener("dragleave", (e) => { if (!(e as DragEvent).relatedTarget) document.body.classList.remove("drop"); });
addEventListener("drop", (e) => {
  document.body.classList.remove("drop");
  const d = e.dataTransfer;
  if (!d || d.files.length || (e.target as HTMLElement).closest(".grab, .feed")) return;
  const text = d.getData("text/uri-list") || d.getData("text/plain"), links = findLinks(text);
  if (!links.length) return;
  e.preventDefault();
  if (links.length > 1) { batch.setText(links.join("\n")); setMode("batch"); void batch.run(); } else { input.value = links[0]; void openLink(links[0]); }
});

// ---------- commands and keys ----------
const hasVideo = () => !!current && mode === "video";
function palette() {
  const cmds: Command[] = [
    ...MODES.map(([k, l], i): Command => ({ label: `Go to ${l}`, keys: "VBFL"[i], run: () => setMode(k) })),
    ...TABS.map(([k, l], i): Command => ({ label: `${l} tab`, keys: String(i + 1), run: () => { setMode("video"); setTab(k); }, when: () => !!current })),
    { label: "Copy the clean link", run: () => void copyText(copyValue("plain")).then(() => toast("Copied")), when: () => !!current },
    { label: "Copy the short link", run: () => void copyText(copyValue("short")).then(() => toast("Copied")), when: () => !!current && PROVIDERS[current.provider].short },
    { label: "Copy the link at the moment", hint: "Start at a moment", run: () => void copyText(copyValue("plain-t")).then(() => toast("Copied")), when: () => !!current },
    { label: "Copy the embed code", run: () => void copyText(copyValue("embed")).then(() => toast("Copied")), when: () => !!current },
    { label: "Add a note here", keys: "N", run: () => ptool("note"), when: () => !!current },
    { label: "Set loop start", keys: "[", run: () => ptool("a"), when: () => !!player?.live },
    { label: "Set loop end", keys: "]", run: () => ptool("b"), when: () => !!player?.live },
    { label: "Turn the loop on or off", keys: "\\", run: () => ptool("loop"), when: () => !!player?.live },
    { label: "Paste a link and open it", run: () => $(".bar [data-act=paste]").click() },
    { label: "Choose a video file for Frames", run: () => { setMode("frames"); frames.choose(); } },
    { label: "Show the shortcuts", keys: "?", run: openShortcuts },
  ];
  openPalette(cmds);
}
addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); palette(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || t.closest("input, textarea, select, [contenteditable]") || document.querySelector(".cmdk")) return;
  const k = e.key;
  if (k === "/") { e.preventDefault(); input.focus(); input.select(); }
  else if (k === "?") { e.preventDefault(); openShortcuts(); }
  else if ("vbfl".includes(k) && k.length === 1) setMode(MODES["vbfl".indexOf(k)][0]);
  else if (hasVideo() && "1234".includes(k) && k.length === 1) setTab(TABS[+k - 1][0]);
  else if (hasVideo() && k.toLowerCase() === "n") { e.preventDefault(); ptool("note"); }
  else if (hasVideo() && k === "[") ptool("a");
  else if (hasVideo() && k === "]") ptool("b");
  else if (hasVideo() && k === "\\") ptool("loop");
  else if (hasVideo() && k === ",") ptool("back");
  else if (hasVideo() && k === ".") ptool("fwd");
  else if (hasVideo() && k === "-") stepRate(-1);
  else if (hasVideo() && k === "=") stepRate(1);
});

// ---------- start ----------
paintRecent();
setMode("video");
// A link in the address (?v=… or #…) opens straight away, so links from elsewhere in Rédiger land on the video.
const start = new URLSearchParams(location.search).get("v") ?? location.hash.slice(1);
if (start && parse(decodeURIComponent(start))) void openLink(decodeURIComponent(start));
// Tells the Rédiger loading screen that the app is up.
dispatchEvent(new Event("TrunkApplicationStarted"));
void emit; void addNote;
