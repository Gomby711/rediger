// The library: every video opened so far (search, pin, tag, export and import) and every note taken, in one place.
import { icon } from "./icons";
import { type Video, keyOf, cardThumb, loadHistory, saveHistory, pageUrl, PROVIDERS } from "./model";
import { allNotesMarkdown, loadNotes, notesMarkdown, notesOf } from "./notes";
import { $, $$, clock, copyText, downloadText, esc, on, toast } from "./util";

export function mountLibrary(host: HTMLElement, getHistory: () => Video[], setHistory: (h: Video[]) => void, open: (v: Video) => void) {
  host.innerHTML = `
    <div class="lib-bar">
      <input class="txt lib-q" type="search" placeholder="Search titles, channels, tags and notes" aria-label="Search the library">
      <div class="seg" role="group" aria-label="Show"><button data-lv="videos" aria-pressed="true">Videos</button><button data-lv="notes" aria-pressed="false">Notes</button></div>
      <span class="grow"></span>
      <button class="btn btn-outline btn-sm" data-l="export-json">${icon("download")}JSON</button>
      <button class="btn btn-outline btn-sm" data-l="export-csv">${icon("download")}CSV</button>
      <button class="btn btn-outline btn-sm" data-l="import">${icon("upload")}Import</button>
      <input type="file" accept=".json,application/json" hidden data-l-file>
    </div>
    <div class="lib-tags"></div>
    <div class="lib-videos"></div>
    <div class="lib-notes" hidden></div>`;
  let view: "videos" | "notes" = "videos", tag = "";
  const q = $<HTMLInputElement>(".lib-q", host);

  const paintVideos = () => {
    const h = getHistory(), needle = q.value.trim().toLowerCase();
    const tags = [...new Set(h.flatMap((v) => v.tags ?? []))].sort();
    $(".lib-tags", host).innerHTML = view === "videos" && tags.length ? `<button class="chip${tag ? "" : " on"}" data-tag="">All</button>${tags.map((t) => `<button class="chip${tag === t ? " on" : ""}" data-tag="${esc(t)}">${esc(t)}</button>`).join("")}` : "";
    const list = h.filter((v) => (!tag || (v.tags ?? []).includes(tag)) && (!needle || [v.title, v.author, ...(v.tags ?? [])].join(" ").toLowerCase().includes(needle)));
    $(".lib-videos", host).innerHTML = list.length ? list.map((v) => `
      <div class="hi${v.pinned ? " pinned" : ""}" data-k="${esc(keyOf(v))}">
        <button class="hi-open" data-h="open"><img alt="" src="${esc(cardThumb(v))}" loading="lazy"><span class="hi-t"><b>${esc(v.title)}</b><span>${esc(v.author)}${v.author ? " · " : ""}${PROVIDERS[v.provider].name}${notesOf(v).length ? ` · ${notesOf(v).length} note${notesOf(v).length === 1 ? "" : "s"}` : ""}</span>${v.tags?.length ? `<span class="hi-tags">${v.tags.map((t) => `<i>${esc(t)}</i>`).join("")}</span>` : ""}</span></button>
        <span class="hi-acts"><button class="ib" data-h="pin" title="${v.pinned ? "Unpin" : "Pin to the top"}" aria-pressed="${!!v.pinned}">${icon("pin")}</button><button class="ib" data-h="tag" title="Tags">${icon("tag")}</button><button class="ib" data-h="del" title="Remove">${icon("close")}</button></span>
      </div>`).join("") : `<p class="empty">${h.length ? "Nothing matches." : "Videos you open appear here, so you can come back to them."}</p>`;
  };
  const paintNotes = () => {
    const store = loadNotes(), known = new Map(getHistory().map((v) => [keyOf(v), v])), needle = q.value.trim().toLowerCase();
    const groups = Object.entries(store).map(([k, ns]) => ({ k, v: known.get(k), ns: ns.filter((n) => !needle || n.text.toLowerCase().includes(needle) || (known.get(k)?.title ?? "").toLowerCase().includes(needle)) })).filter((g) => g.ns.length);
    $(".lib-notes", host).innerHTML = groups.length ? `<div class="lib-nbar"><button class="btn btn-ghost btn-sm" data-l="notes-copy">${icon("copy")}Copy all as Markdown</button><button class="btn btn-ghost btn-sm" data-l="notes-save">${icon("download")}Save .md</button></div>` + groups.map((g) => `
      <section class="lib-ng" data-k="${esc(g.k)}"><header><b>${esc(g.v?.title ?? g.k)}</b>${g.v ? `<button class="btn btn-ghost btn-sm" data-l="open-g">Open</button>` : ""}</header>
        ${[...g.ns].sort((a, b) => a.t - b.t).map((n) => `<p class="lib-n"><span class="mono">${clock(n.t)}</span>${esc(n.text)}</p>`).join("")}</section>`).join("") : `<p class="empty">No notes yet. Add them from a video's Notes tab.</p>`;
  };
  const paint = () => { $(".lib-videos", host).hidden = view !== "videos"; $(".lib-notes", host).hidden = view !== "notes"; if (view === "videos") paintVideos(); else { $(".lib-tags", host).innerHTML = ""; paintNotes(); } };
  q.addEventListener("input", paint);
  on("notes", () => { if (!host.hidden) paint(); });

  host.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b) return;
    const h = getHistory(), row = b.closest<HTMLElement>(".hi"), v = row && h.find((x) => keyOf(x) === row.dataset.k);
    if (b.dataset.lv) { view = b.dataset.lv as typeof view; $$("[data-lv]", host).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); return paint(); }
    if (b.dataset.tag !== undefined) { tag = b.dataset.tag; return paint(); }
    if (b.dataset.h && v) {
      if (b.dataset.h === "open") return open(v);
      if (b.dataset.h === "pin") { v.pinned = !v.pinned; setHistory(h); return paint(); }
      if (b.dataset.h === "del") { setHistory(h.filter((x) => x !== v)); return paint(); }
      if (b.dataset.h === "tag") {
        const t = row!.querySelector(".hi-t")!;
        t.innerHTML = `<input class="txt hi-tagin" value="${esc((v.tags ?? []).join(", "))}" placeholder="tags, separated by commas" aria-label="Tags">`;
        const input = t.querySelector<HTMLInputElement>("input")!;
        input.focus();
        const done = () => { v.tags = input.value.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean); setHistory(h); paint(); };
        input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") done(); if (ev.key === "Escape") paint(); });
        input.addEventListener("blur", done, { once: true });
      }
      return;
    }
    switch (b.dataset.l) {
      case "export-json": downloadText(JSON.stringify({ videos: h, notes: loadNotes() }, null, 2), "video-links-library.json", "application/json"); return;
      case "export-csv": downloadText(["Title,Channel,Site,Link,Tags,Pinned,Notes", ...h.map((x) => [x.title, x.author, PROVIDERS[x.provider].name, pageUrl(x), (x.tags ?? []).join(" "), x.pinned ? "yes" : "", notesOf(x).length].map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))].join("\r\n"), "video-links-library.csv", "text/csv"); return;
      case "import": $<HTMLInputElement>("[data-l-file]", host).click(); return;
      case "notes-copy": toast((await copyText(allNotesMarkdown())) ? "Notes copied" : "Couldn't copy here"); return;
      case "notes-save": downloadText(allNotesMarkdown(), "video-links-notes.md", "text/markdown"); return;
      case "open-g": { const k = b.closest<HTMLElement>(".lib-ng")!.dataset.k!; const x = h.find((y) => keyOf(y) === k); if (x) open(x); return; }
    }
  });
  $<HTMLInputElement>("[data-l-file]", host).addEventListener("change", async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    (e.target as HTMLInputElement).value = "";
    if (!f) return;
    try {
      const d = JSON.parse(await f.text()) as { videos?: Video[]; notes?: Record<string, { id: string; t: number; text: string; at: number }[]> };
      const have = new Set(getHistory().map(keyOf)), vids = (d.videos ?? []).filter((x) => x?.id && x.provider && !have.has(keyOf(x)));
      setHistory([...getHistory(), ...vids]);
      if (d.notes) { const cur = loadNotes(); for (const [k, ns] of Object.entries(d.notes)) { const ids = new Set((cur[k] ?? []).map((n) => n.id)); cur[k] = [...(cur[k] ?? []), ...ns.filter((n) => !ids.has(n.id))]; } try { localStorage.setItem("rediger-video-links-notes", JSON.stringify(cur)); } catch { /* storage blocked */ } }
      toast(`Imported ${vids.length} video${vids.length === 1 ? "" : "s"}`); paint();
    } catch { toast("That file isn't a Video Links export"); }
  });
  return { refresh: paint };
}
export { loadHistory, saveHistory, notesMarkdown };
