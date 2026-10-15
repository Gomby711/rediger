// Everything about a video's thumbnails: every size the site keeps, resize and crop to any shape, a feed preview to
// compare against other thumbnails, the picture's main colours, and a hand-off to other Rédiger apps.
import { icon } from "./icons";
import { buildZip } from "./zip";
import { type Video, type ThumbSize, sizesOf, keyOf } from "./model";
import { $, $$, canvasBlob, copyText, download, esc, fillCanvas, safeName, toast, type ImgType, pool, clock } from "./util";

const cache = new Map<string, Promise<ImageBitmap | null>>();
/** The largest picture that really exists for this video (the site serves a small grey placeholder when a size is missing). */
export function bestImage(v: Video): Promise<ImageBitmap | null> {
  const k = keyOf(v);
  if (!cache.has(k)) cache.set(k, (async () => {
    for (const s of sizesOf(v).filter((x) => x.w > 120 || v.provider !== "youtube")) {
      try {
        const r = await fetch(s.url);
        if (!r.ok) continue;
        const bmp = await createImageBitmap(await r.blob());
        if (bmp.width > 120 || v.provider !== "youtube") return bmp;
      } catch { /* try the next size */ }
    }
    return null;
  })());
  return cache.get(k)!;
}
const fileBase = (v: Video) => safeName(v.title, v.id);
const sizeFile = (v: Video, s: ThumbSize) => `${fileBase(v)}-${s.label.toLowerCase().replace(/\s+/g, "-")}.jpg`;
async function blobOf(url: string) { const r = await fetch(url); if (!r.ok) throw new Error("missing"); return r.blob(); }

const RATIOS: [string, number, number][] = [["16:9 widescreen", 16, 9], ["1:1 square", 1, 1], ["9:16 vertical", 9, 16], ["4:5 portrait", 4, 5], ["4:3 classic", 4, 3], ["3:2 photo", 3, 2], ["21:9 cinema", 21, 9], ["3:1 banner", 3, 1]];
const WIDTHS = [640, 1280, 1920, 2560, 3840];

export function mountThumbs(host: HTMLElement, getVideo: () => Video | null) {
  host.innerHTML = `
    <div class="tp-head"><h3>Every size</h3><button class="btn btn-primary btn-sm" data-th="zip">${icon("zip")}Save all</button></div>
    <div class="thumbs"></div>
    <div class="tp-sub moments-wrap"><h4>Moments from the video</h4><div class="moments"></div></div>

    <div class="tp-head"><h3>Resize and crop</h3></div>
    <div class="crop">
      <div class="crop-ctl">
        <label>Shape<select data-c="ratio">${RATIOS.map(([l], i) => `<option value="${i}">${l}</option>`).join("")}</select></label>
        <label>Width<select data-c="width">${WIDTHS.map((w) => `<option value="${w}"${w === 1920 ? " selected" : ""}>${w} px</option>`).join("")}</select></label>
        <div class="crop-fmt"><span class="lbl">File type</span><div class="seg" role="group" aria-label="File type"><button data-fmt="jpg" aria-pressed="true">JPG</button><button data-fmt="png" aria-pressed="false">PNG</button><button data-fmt="webp" aria-pressed="false">WebP</button></div></div>
        <label class="fx">Crop left / right<input type="range" min="0" max="1" step="0.01" value="0.5" data-c="fx"></label>
        <label class="fy">Crop up / down<input type="range" min="0" max="1" step="0.01" value="0.5" data-c="fy"></label>
        <p class="dim crop-info"></p>
        <div class="crop-acts"><button class="btn btn-primary btn-sm" data-th="save-crop">${icon("download")}Save</button><button class="btn btn-outline btn-sm" data-th="copy-crop">${icon("copy")}Copy</button></div>
      </div>
      <div class="crop-prev"><canvas></canvas></div>
    </div>
    <p class="note">Larger sizes are scaled up from the biggest picture the site keeps (<span class="hd-src mono">…</span>), so they are bigger files, not sharper ones.</p>

    <div class="tp-head"><h3>How it looks in a feed</h3>
      <div class="seg" role="group" aria-label="Preview theme"><button data-ft="dark" aria-pressed="true">Dark</button><button data-ft="light" aria-pressed="false">Light</button></div></div>
    <div class="feed" data-theme="dark">
      <div class="feed-grid"></div>
      <div class="feed-side">
        <div class="feed-mobile"></div>
        <div class="feed-search"></div>
      </div>
    </div>
    <div class="feed-ctl">
      <label>Title shown<input class="txt" data-f="title" type="text" maxlength="100"></label>
      <label>Channel shown<input class="txt" data-f="author" type="text" maxlength="60"></label>
      <button class="btn btn-outline btn-sm" data-th="add-compare">${icon("upload")}Compare with another picture</button>
      <input type="file" accept="image/*" multiple hidden data-f="file">
      <span class="dim">Paste or drop pictures here too (up to 3). They appear beside this one.</span>
    </div>

    <div class="tp-head"><h3>Colours</h3><span class="dim pal-sub">The picture's main colours</span></div>
    <div class="pal"></div>
    <div class="pal-acts"><button class="btn btn-outline btn-sm" data-th="pal-copy">${icon("copy")}Copy as CSS</button><a class="btn btn-ghost btn-sm" href="/colour-studio" target="_blank" rel="noopener">Open Colour Studio${icon("open")}</a></div>

    <div class="tp-head"><h3>Send to another app</h3></div>
    <div class="send">
      <button class="btn btn-outline btn-sm" data-send="idea-board">Copy picture, open Idea Board${icon("open")}</button>
      <button class="btn btn-outline btn-sm" data-send="photo-studio">Copy picture, open Photo Studio${icon("open")}</button>
      <button class="btn btn-outline btn-sm" data-send="colour-studio">Copy colours, open Colour Studio${icon("open")}</button>
      <span class="dim">Then press Ctrl V (⌘ V on a Mac) in the app.</span>
    </div>`;

  let fmt: ImgType = "jpg";
  const extras: { name: string; bmp: ImageBitmap }[] = [];
  let palette: string[] = [];
  let paintToken = 0;

  // ----- every size -----
  const card = (s: ThumbSize, i: number, big: boolean) => `
    <figure class="th${big && i === 0 ? " big" : ""}" data-key="${esc(s.key)}">
      <div class="th-img"><img alt="${esc(s.label)} thumbnail" src="${esc(s.url)}" crossorigin="anonymous" loading="${i < 3 ? "eager" : "lazy"}" referrerpolicy="no-referrer"></div>
      <figcaption><span><b>${esc(s.label)}</b><span class="mono dim">${s.w} × ${s.h}</span></span>
        <span class="th-acts"><button class="ib" data-t="copy" title="Copy image">${icon("copy")}</button><button class="ib" data-t="save" title="Save">${icon("download")}</button></span></figcaption>
    </figure>`;
  function paintSizes(v: Video) {
    const all = sizesOf(v), main = v.provider === "youtube" && v.kind === "video" ? all.slice(0, 5) : all, moments = v.provider === "youtube" && v.kind === "video" ? all.slice(5) : [];
    $(".thumbs", host).innerHTML = main.length ? main.map((s, i) => card(s, i, true)).join("") : `<p class="empty">This video has no thumbnail to show.</p>`;
    $(".moments", host).innerHTML = moments.map((s, i) => card(s, i + 5, false)).join("");
    $(".moments-wrap", host).hidden = !moments.length;
    $<HTMLButtonElement>('[data-th="zip"]', host).hidden = !main.length;
    // The largest YouTube sizes don't exist for every video; the site then serves a small grey placeholder instead.
    $$<HTMLImageElement>(".th img", host).forEach((im) => {
      const fig = im.closest<HTMLElement>(".th")!, s = all.find((x) => x.key === fig.dataset.key)!;
      const check = () => { if (v.provider === "youtube" && s.w > 120 && im.naturalWidth === 120) fig.classList.add("missing"); else fig.classList.add("ok"); };
      if (im.complete && im.naturalWidth) check(); else im.addEventListener("load", check, { once: true });
      im.addEventListener("error", () => fig.classList.add("missing"), { once: true });
    });
  }
  host.addEventListener("click", async (e) => {
    const v = getVideo();
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-t]"), fig = (e.target as HTMLElement).closest<HTMLElement>(".th");
    if (!v || !b || !fig) return;
    const s = sizesOf(v).find((x) => x.key === fig.dataset.key)!;
    try {
      const blob = await blobOf(s.url);
      if (b.dataset.t === "save") { download(blob, sizeFile(v, s)); return; }
      await copyImage(blob);
      toast("Thumbnail copied");
    } catch { toast(b.dataset.t === "save" ? "That thumbnail couldn't be saved" : "Copying images isn't allowed here; use Save instead"); }
  });
  async function copyImage(blob: Blob) {
    const bmp = await createImageBitmap(blob), c = document.createElement("canvas");
    c.width = bmp.width; c.height = bmp.height; c.getContext("2d")!.drawImage(bmp, 0, 0);
    const png = await new Promise<Blob>((res) => c.toBlob((x) => res(x!), "image/png"));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
  }
  async function saveAll() {
    const v = getVideo();
    if (!v) return;
    const keys = $$(".th:not(.missing)", host).map((f) => f.dataset.key!);
    const sizes = sizesOf(v).filter((s) => keys.includes(s.key));
    const entries = (await pool(sizes, 4, async (s) => { try { return { name: sizeFile(v, s), data: new Uint8Array(await (await blobOf(s.url)).arrayBuffer()) }; } catch { return null; } })).filter((x) => x !== null) as { name: string; data: Uint8Array<ArrayBuffer> }[];
    if (!entries.length) { toast("No thumbnails to save"); return; }
    download(buildZip(entries), `${fileBase(v)}-thumbnails.zip`);
    toast(`${entries.length} thumbnails saved as one ZIP`);
  }

  // ----- resize and crop -----
  const sel = (k: string) => $<HTMLInputElement | HTMLSelectElement>(`[data-c="${k}"]`, host);
  const cropCanvas = () => $<HTMLCanvasElement>(".crop-prev canvas", host);
  async function renderCrop(full: boolean) {
    const v = getVideo();
    const bmp = v && (await bestImage(v));
    if (!bmp) return null;
    const [, rw, rh] = RATIOS[+sel("ratio").value], width = +sel("width").value;
    const w = full ? width : Math.min(width, 640), h = Math.round((w * rh) / rw);
    const over = bmp.width / bmp.height !== rw / rh;
    $(".fx", host).toggleAttribute("hidden", !over); $(".fy", host).toggleAttribute("hidden", !over);
    return fillCanvas(bmp, bmp.width, bmp.height, w, h, +sel("fx").value, +sel("fy").value);
  }
  async function paintCrop() {
    const c = await renderCrop(false);
    if (!c) return;
    const cv = cropCanvas(), g = cv.getContext("2d")!;
    cv.width = c.width; cv.height = c.height; g.drawImage(c, 0, 0);
    const [, rw, rh] = RATIOS[+sel("ratio").value], width = +sel("width").value;
    $(".crop-info", host).textContent = `Saves at ${width} × ${Math.round((width * rh) / rw)}`;
  }
  async function saveCrop(copy: boolean) {
    const v = getVideo();
    if (!v) return;
    const c = await renderCrop(true);
    if (!c) { toast("No thumbnail could be loaded"); return; }
    const blob = await canvasBlob(c, copy ? "png" : fmt);
    if (copy) { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); toast("Picture copied"); } catch { toast("Copying images isn't allowed here; use Save instead"); } return; }
    download(blob, `${fileBase(v)}-${c.width}x${c.height}.${fmt}`);
    toast(`Saved at ${c.width} × ${c.height}`);
  }
  host.addEventListener("input", (e) => { if ((e.target as HTMLElement).dataset.c) void paintCrop(); });
  host.addEventListener("change", (e) => { if ((e.target as HTMLElement).dataset.c) void paintCrop(); });

  // ----- feed preview -----
  const thumbSrcs = () => {
    const v = getVideo();
    const out: { url: string; own?: boolean }[] = [];
    if (v) { const s = sizesOf(v).find((x) => x.w >= 320 && x.h / x.w < 0.6) ?? sizesOf(v)[0]; if (s) out.push({ url: s.url }); }
    for (const x of extras) { const c = document.createElement("canvas"); c.width = x.bmp.width; c.height = x.bmp.height; c.getContext("2d")!.drawImage(x.bmp, 0, 0); out.push({ url: c.toDataURL("image/jpeg", 0.9), own: true }); }
    return out;
  };
  function paintFeed() {
    const v = getVideo();
    if (!v) return;
    const title = $<HTMLInputElement>('[data-f="title"]', host).value || v.title, author = $<HTMLInputElement>('[data-f="author"]', host).value || v.author;
    const srcs = thumbSrcs();
    const dur = v.duration ? clock(v.duration) : "12:34";
    const meta = `${esc(author)} · 1.2M views · 3 days ago`;
    const tile = (x: { url: string }, i: number) => `<div class="fd-card${i === 0 ? " mine" : ""}"><div class="fd-img"><img alt="" src="${esc(x.url)}"><span class="fd-dur">${dur}</span></div><div class="fd-row"><span class="fd-av"></span><div><b>${esc(title)}</b><span>${meta}</span></div></div></div>`;
    $(".feed-grid", host).innerHTML = srcs.map(tile).join("");
    const first = srcs[0]?.url ?? "";
    $(".feed-mobile", host).innerHTML = `<div class="fd-phone"><div class="fd-img"><img alt="" src="${esc(first)}"><span class="fd-dur">${dur}</span></div><div class="fd-row"><span class="fd-av"></span><div><b>${esc(title)}</b><span>${meta}</span></div></div></div>`;
    $(".feed-search", host).innerHTML = `<div class="fd-srch"><div class="fd-img"><img alt="" src="${esc(first)}"><span class="fd-dur">${dur}</span></div><div class="fd-info"><b>${esc(title)}</b><span>1.2M views · 3 days ago</span><span>${esc(author)}</span></div></div>`;
  }
  host.addEventListener("input", (e) => { if ((e.target as HTMLElement).dataset.f && (e.target as HTMLElement).dataset.f !== "file") paintFeed(); });
  async function addPictures(files: File[]) {
    for (const f of files.filter((x) => x.type.startsWith("image/"))) {
      if (extras.length >= 3) { toast("Up to 3 pictures to compare"); break; }
      try { extras.push({ name: f.name, bmp: await createImageBitmap(f) }); } catch { toast("That picture couldn't be read"); }
    }
    paintFeed();
  }
  $<HTMLInputElement>('[data-f="file"]', host).addEventListener("change", (e) => { void addPictures([...((e.target as HTMLInputElement).files ?? [])]); (e.target as HTMLInputElement).value = ""; });
  const feed = $(".feed", host);
  feed.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); feed.classList.add("over"); } });
  feed.addEventListener("dragleave", () => feed.classList.remove("over"));
  feed.addEventListener("drop", (e) => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); feed.classList.remove("over"); void addPictures([...e.dataTransfer.files]); });
  addEventListener("paste", (e) => { if (host.closest("[hidden]")) return; const files = [...(e.clipboardData?.files ?? [])]; if (files.some((f) => f.type.startsWith("image/"))) { e.preventDefault(); void addPictures(files); } });

  // ----- colours -----
  const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
  async function paintPalette(v: Video) {
    const bmp = await bestImage(v);
    if (!bmp || getVideo() !== v) { $(".pal", host).innerHTML = ""; return; }
    palette = dominant(bmp, 6);
    $(".pal", host).innerHTML = palette.map((c) => `<button class="sw" data-hex="${c}" style="--sw:${c}" title="Copy ${c}"><span class="sw-c"></span><span class="mono">${c}</span></button>`).join("");
  }
  function dominant(bmp: ImageBitmap, k: number): string[] {
    const c = document.createElement("canvas"), W = 64, H = Math.max(1, Math.round((64 * bmp.height) / bmp.width));
    c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, px: number[][] = [];
    for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
    // k-means on the picture's pixels, seeded evenly across the brightness range.
    const sorted = [...px].sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
    let cs = Array.from({ length: k }, (_, i) => [...sorted[Math.floor(((i + 0.5) / k) * sorted.length)]]);
    for (let it = 0; it < 8; it++) {
      const sum = cs.map(() => [0, 0, 0, 0]);
      for (const p of px) { let bi = 0, bd = 1e9; cs.forEach((q, i) => { const dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (dd < bd) { bd = dd; bi = i; } }); const s = sum[bi]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; }
      cs = cs.map((q, i) => (sum[i][3] ? [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3]] : q));
      (cs as number[][] & { n?: number[] }).n = sum.map((s) => s[3]);
    }
    const n = (cs as number[][] & { n?: number[] }).n ?? [];
    return cs.map((q, i) => ({ q, n: n[i] ?? 0 })).sort((a, b) => b.n - a.n).filter((x) => x.n > 0).map((x) => hex(Math.round(x.q[0]), Math.round(x.q[1]), Math.round(x.q[2])));
  }
  const paletteCss = () => `:root {\n${palette.map((c, i) => `  --color-${i + 1}: ${c};`).join("\n")}\n}`;

  // ----- hand-off to other apps -----
  async function send(app: string) {
    const v = getVideo();
    if (!v) return;
    let ok = false;
    try {
      if (app === "colour-studio") ok = await copyText(palette.join("\n"));
      else { const bmp = await bestImage(v); if (bmp) { const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d")!.drawImage(bmp, 0, 0); await navigator.clipboard.write([new ClipboardItem({ "image/png": await canvasBlob(c, "png") })]); ok = true; } }
    } catch { ok = false; }
    toast(ok ? (app === "colour-studio" ? "Colours copied; paste them in Colour Studio" : "Picture copied; paste it with Ctrl V in the app") : "Couldn't copy here; save the picture and add it in the app");
    open(`/${app}`, "_blank", "noopener");
  }

  host.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.fmt) { fmt = b.dataset.fmt as ImgType; $$("[data-fmt]", host).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }
    else if (b.dataset.ft) { $(".feed", host).dataset.theme = b.dataset.ft; $$("[data-ft]", host).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }
    else if (b.dataset.sw !== undefined) return;
    else if (b.dataset.hex) { void copyText(b.dataset.hex).then(() => toast(`${b.dataset.hex} copied`)); }
    else if (b.dataset.send) void send(b.dataset.send);
    else switch (b.dataset.th) {
      case "zip": return void saveAll();
      case "save-crop": return void saveCrop(false);
      case "copy-crop": return void saveCrop(true);
      case "add-compare": return void $<HTMLInputElement>('[data-f="file"]', host).click();
      case "pal-copy": return void copyText(paletteCss()).then(() => toast("CSS colours copied"));
    }
  });

  return {
    refresh() {
      const v = getVideo();
      if (!v) return;
      const token = ++paintToken;
      extras.length = 0;
      $<HTMLInputElement>('[data-f="title"]', host).value = ""; $<HTMLInputElement>('[data-f="author"]', host).value = "";
      $<HTMLInputElement>('[data-f="title"]', host).placeholder = v.title; $<HTMLInputElement>('[data-f="author"]', host).placeholder = v.author;
      paintSizes(v); paintFeed();
      void bestImage(v).then((b) => { if (token !== paintToken) return; $(".hd-src", host).textContent = b ? `${b.width} × ${b.height}` : "none found"; void paintCrop(); });
      void paintPalette(v);
    },
    /** When the title or channel arrives from the site after the first paint. */
    meta() { const v = getVideo(); if (!v) return; $<HTMLInputElement>('[data-f="title"]', host).placeholder = v.title; $<HTMLInputElement>('[data-f="author"]', host).placeholder = v.author; paintFeed(); },
  };
}
