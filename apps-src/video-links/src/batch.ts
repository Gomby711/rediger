// Many links at once: paste a list (or any text that has links in it) and get every title, clean link, short link and
// thumbnail in one table, then copy or save the lot as Markdown, CSV, JSON or a ZIP of thumbnails.
import { icon } from "./icons";
import { buildZip } from "./zip";
import { type Video, parse, fetchMeta, pageUrl, shortUrl, sizesOf, cardThumb, keyOf, PROVIDERS } from "./model";
import { $, copyText, downloadText, download, esc, pool, safeName, toast, clock, emit } from "./util";

interface Row { v: Video; ok: boolean }
const csvCell = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;

export function mountBatch(host: HTMLElement, open: (v: Video) => void, remember: (vs: Video[]) => void) {
  host.innerHTML = `
    <div class="bt-in">
      <textarea class="bt-text" rows="6" spellcheck="false" placeholder="Paste links here, one per line, or any text with links in it. YouTube, Vimeo, Dailymotion and SoundCloud links all work." aria-label="Links"></textarea>
      <div class="bt-acts"><button class="btn btn-primary btn-sm" data-b="run">Read the links</button><button class="btn btn-ghost btn-sm" data-b="paste">${icon("paste")}Paste</button><button class="btn btn-ghost btn-sm" data-b="clear">Clear</button><span class="dim bt-info"></span></div>
    </div>
    <div class="bt-out" hidden>
      <div class="bt-bar">
        <span class="lbl bt-count"></span><span class="grow"></span>
        <button class="btn btn-outline btn-sm" data-b="copy-links">${icon("copy")}Clean links</button>
        <button class="btn btn-outline btn-sm" data-b="copy-md">${icon("copy")}Markdown list</button>
        <button class="btn btn-outline btn-sm" data-b="csv">${icon("download")}CSV</button>
        <button class="btn btn-outline btn-sm" data-b="json">${icon("download")}JSON</button>
        <button class="btn btn-primary btn-sm" data-b="zip">${icon("zip")}Thumbnails ZIP</button>
      </div>
      <div class="bt-table" role="table"></div>
      <p class="dim bt-bad" hidden></p>
    </div>`;
  let rows: Row[] = [];
  const text = $<HTMLTextAreaElement>(".bt-text", host);

  function paint() {
    $(".bt-out", host).hidden = !rows.length;
    $(".bt-count", host).textContent = `${rows.length} video${rows.length === 1 ? "" : "s"}`;
    $(".bt-table", host).innerHTML = rows.map(({ v, ok }, i) => `
      <div class="bt-row${ok ? "" : " bad"}" role="row" data-i="${i}">
        <img class="bt-img" alt="" loading="lazy" src="${esc(cardThumb(v))}">
        <div class="bt-main"><b>${esc(v.title || (ok ? "Untitled" : "Couldn't be read"))}</b><span>${esc(v.author)}${v.author ? " · " : ""}${PROVIDERS[v.provider].name}${v.duration ? ` · ${clock(v.duration)}` : ""}${v.status === "private" ? " · private or not embeddable" : v.status === "missing" ? " · not found" : ""}</span>
          <span class="mono bt-url">${esc(pageUrl(v))}</span></div>
        <div class="bt-btns"><button class="ib" data-r="copy" title="Copy the clean link">${icon("copy")}</button><button class="ib" data-r="open" title="Open in Video">${icon("open")}</button><button class="ib" data-r="del" title="Remove">${icon("close")}</button></div>
      </div>`).join("");
  }
  async function run() {
    const lines = text.value.split(/\s+/).map((s) => s.trim()).filter(Boolean);
    const seen = new Set<string>(), parsed = [] as { p: NonNullable<ReturnType<typeof parse>> }[];
    let skipped = 0;
    for (const l of lines) {
      const p = parse(l);
      if (!p) { if (/[./]/.test(l)) skipped++; continue; }
      const k = keyOf(p);
      if (seen.has(k)) continue;
      seen.add(k); parsed.push({ p });
    }
    if (!parsed.length) { toast("No video links found in that text"); return; }
    const btn = $<HTMLButtonElement>('[data-b="run"]', host);
    btn.disabled = true;
    let done = 0;
    rows = await pool(parsed, 4, async ({ p }) => {
      const base: Video = { provider: p.provider, id: p.id, kind: p.kind, title: "", author: "", authorUrl: "", start: p.start, opened: Date.now(), ...(p.list ? { list: p.list } : {}) };
      let ok = true;
      try { const m = await fetchMeta(base); Object.assign(base, { title: m.title, author: m.author, authorUrl: m.authorUrl, thumbs: m.thumbs, duration: m.duration, status: m.status }); ok = m.status === "ok" || m.status === "private"; } catch { base.status = "unknown"; }
      btn.textContent = `Reading ${++done} / ${parsed.length}`;
      return { v: base, ok };
    });
    btn.disabled = false; btn.textContent = "Read the links";
    paint();
    const bad = $(".bt-bad", host);
    bad.hidden = !skipped; bad.textContent = skipped ? `${skipped} piece${skipped === 1 ? "" : "s"} of the text looked like links but weren't video links, and ${skipped === 1 ? "was" : "were"} skipped.` : "";
    remember(rows.filter((r) => r.ok).map((r) => r.v));
  }

  const all = () => rows.filter((r) => r.ok).map((r) => r.v);
  const title = (v: Video) => v.title || pageUrl(v);
  host.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b) return;
    const row = b.closest<HTMLElement>(".bt-row");
    if (row) {
      const r = rows[+row.dataset.i!];
      if (b.dataset.r === "copy") toast((await copyText(pageUrl(r.v))) ? "Link copied" : "Couldn't copy here");
      else if (b.dataset.r === "open") open(r.v);
      else if (b.dataset.r === "del") { rows.splice(+row.dataset.i!, 1); paint(); }
      return;
    }
    const vs = all();
    switch (b.dataset.b) {
      case "run": return void run();
      case "clear": text.value = ""; rows = []; paint(); return;
      case "paste": try { text.value = (text.value ? text.value + "\n" : "") + (await navigator.clipboard.readText()); } catch { text.focus(); toast("Press Ctrl V to paste into the box"); } return;
      case "copy-links": toast((await copyText(vs.map((v) => pageUrl(v)).join("\n"))) ? `${vs.length} links copied` : "Couldn't copy here"); return;
      case "copy-md": toast((await copyText(vs.map((v) => `- [${title(v)}](${pageUrl(v)})${v.author ? ` — ${v.author}` : ""}`).join("\n"))) ? "Markdown list copied" : "Couldn't copy here"); return;
      case "csv": downloadText(["Title,Channel,Site,Clean link,Short link,Duration (seconds)", ...vs.map((v) => [v.title, v.author, PROVIDERS[v.provider].name, pageUrl(v), shortUrl(v), v.duration ?? ""].map(csvCell).join(","))].join("\r\n"), "video-links.csv", "text/csv"); return;
      case "json": downloadText(JSON.stringify(vs.map((v) => ({ title: v.title, author: v.author, site: PROVIDERS[v.provider].name, id: v.id, url: pageUrl(v), short: shortUrl(v), duration: v.duration ?? null })), null, 2), "video-links.json", "application/json"); return;
      case "zip": {
        b.setAttribute("disabled", "");
        const used = new Set<string>();
        const entries = (await pool(vs, 4, async (v) => {
          const s = sizesOf(v).find((x) => (v.provider !== "youtube" || x.w > 120) && x.w >= 640) ?? sizesOf(v).find((x) => v.provider !== "youtube" || x.w > 120);
          for (const cand of [s, ...sizesOf(v).filter((x) => x !== s)]) {
            if (!cand) continue;
            try { const r = await fetch(cand.url); if (!r.ok) continue; const bmp = await createImageBitmap(await r.clone().blob()); if (v.provider === "youtube" && bmp.width <= 120 && cand.w > 120) continue; return { v, data: new Uint8Array(await r.arrayBuffer()) }; } catch { /* try the next */ }
          }
          return null;
        })).filter((x) => x !== null) as { v: Video; data: Uint8Array<ArrayBuffer> }[];
        b.removeAttribute("disabled");
        if (!entries.length) { toast("No thumbnails could be loaded"); return; }
        download(buildZip(entries.map(({ v, data }) => { let n = safeName(v.title, v.id), k = 2; const base = n; while (used.has(n)) n = `${base} (${k++})`; used.add(n); return { name: `${n}.jpg`, data }; })), "thumbnails.zip");
        toast(`${entries.length} thumbnails saved as one ZIP`);
      }
    }
  });
  return { setText(t: string) { text.value = t; }, run, focus: () => text.focus(), emitOpen: () => emit("batch") };
}
