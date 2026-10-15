// The embed builder: choose how the video should look and behave on someone else's page, see it live, copy the code.
import { type Video, PROVIDERS } from "./model";
import { $, $$, copyText, esc, seconds, clock, toast } from "./util";

export interface EmbedOpts {
  start?: number; end?: number; api?: boolean;
  autoplay?: boolean; mute?: boolean; loop?: boolean; controls?: boolean; modest?: boolean; related?: boolean; privacy?: boolean; playlist?: boolean;
  width?: number; height?: number; responsive?: boolean; lazy?: boolean; fullscreen?: boolean;
}
const D: Required<Pick<EmbedOpts, "autoplay" | "mute" | "loop" | "controls" | "modest" | "related" | "privacy" | "playlist" | "responsive" | "lazy" | "fullscreen">> & { width: number; height: number } = { autoplay: false, mute: false, loop: false, controls: true, modest: false, related: true, privacy: true, playlist: false, responsive: false, lazy: true, fullscreen: true, width: 560, height: 315 };

/** The address a player is loaded from. `api` is how the app's own player lets itself be controlled. */
export function embedFor(v: Video, o: EmbedOpts = {}): string {
  const x = { ...D, ...o };
  const q = new URLSearchParams();
  const t = Math.floor(x.start ?? 0);
  switch (v.provider) {
    case "youtube": {
      const host = x.privacy ? "www.youtube-nocookie.com" : "www.youtube.com";
      if (v.kind === "playlist") { q.set("list", v.id); return `https://${host}/embed/videoseries?${q}`; }
      if (t) q.set("start", String(t));
      if (x.end) q.set("end", String(Math.floor(x.end)));
      if (x.autoplay) q.set("autoplay", "1");
      if (x.mute || x.autoplay) q.set("mute", "1");
      if (x.loop) { q.set("loop", "1"); q.set("playlist", v.id); }
      if (!x.controls) q.set("controls", "0");
      if (x.modest) q.set("modestbranding", "1");
      if (!x.related) q.set("rel", "0");
      if (!x.fullscreen) q.set("fs", "0");
      q.set("playsinline", "1");
      if (x.api) { q.set("enablejsapi", "1"); q.set("rel", "0"); q.set("origin", location.origin); }
      return `https://${host}/embed/${v.id}?${q}`;
    }
    case "vimeo": {
      if (x.autoplay) q.set("autoplay", "1");
      if (x.mute || x.autoplay) q.set("muted", "1");
      if (x.loop) q.set("loop", "1");
      if (!x.controls) q.set("controls", "0");
      if (x.modest) { q.set("title", "0"); q.set("byline", "0"); q.set("portrait", "0"); }
      if (x.privacy) q.set("dnt", "1");
      const qs = q.toString();
      return `https://player.vimeo.com/video/${v.id}${qs ? `?${qs}` : ""}${t ? `#t=${t}s` : ""}`;
    }
    case "dailymotion": {
      if (t) q.set("startTime", String(t));
      if (x.autoplay) q.set("autoplay", "1");
      if (x.mute || x.autoplay) q.set("mute", "1");
      if (x.loop) q.set("loop", "1");
      if (!x.controls) q.set("controls", "0");
      const qs = q.toString();
      return `https://www.dailymotion.com/embed/video/${v.id}${qs ? `?${qs}` : ""}`;
    }
    case "soundcloud": {
      q.set("url", `https://soundcloud.com/${v.id}`);
      if (x.autoplay) q.set("auto_play", "true");
      if (!x.related) q.set("hide_related", "true");
      q.set("visual", x.modest ? "false" : "true");
      return `https://w.soundcloud.com/player/?${q}${t ? `#t=${clock(t)}` : ""}`;
    }
  }
}

const ALLOW = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
export function embedCode(v: Video, o: EmbedOpts = {}): string {
  const x = { ...D, ...o };
  const src = embedFor(v, o), name = esc(v.title || PROVIDERS[v.provider].name);
  const audio = v.provider === "soundcloud";
  const h = audio ? 166 : x.height;
  const attrs = `src="${esc(src)}" title="${name}" frameborder="0" allow="${ALLOW}" referrerpolicy="strict-origin-when-cross-origin"${x.fullscreen && !audio ? " allowfullscreen" : ""}${x.lazy ? ' loading="lazy"' : ""}`;
  if (x.responsive && !audio) return `<div style="position:relative;aspect-ratio:${x.width} / ${x.height};max-width:100%;">\n  <iframe ${attrs} style="position:absolute;inset:0;width:100%;height:100%;border:0;"></iframe>\n</div>`;
  return `<iframe width="${audio ? "100%" : x.width}" height="${h}" ${attrs}></iframe>`;
}

/** Builds the panel into `host` and keeps it in step with the open video. */
export function mountEmbed(host: HTMLElement, getVideo: () => Video | null, getMoment: () => number) {
  host.innerHTML = `
    <div class="eb">
      <div class="eb-opts">
        <div class="eb-row">
          <label>Width<input class="num" type="number" min="120" max="3840" data-o="width" value="560"></label>
          <label>Height<input class="num" type="number" min="60" max="2160" data-o="height" value="315"></label>
          <div class="seg" role="group" aria-label="Size presets"><button data-size="560x315" aria-pressed="false">560</button><button data-size="853x480" aria-pressed="false">853</button><button data-size="1280x720" aria-pressed="false">1280</button></div>
        </div>
        <div class="eb-row">
          <label>Start<input class="num mono" type="text" data-o="start" value="0:00"></label>
          <label>End<input class="num mono" type="text" data-o="end" value="" placeholder="none"></label>
          <button class="btn btn-ghost btn-sm" data-eb="moment" type="button">Use the moment above</button>
        </div>
        <div class="eb-checks">
          <label class="chk"><input type="checkbox" data-o="responsive"><span>Responsive (scales to its container)</span></label>
          <label class="chk"><input type="checkbox" data-o="autoplay"><span>Autoplay (starts muted)</span></label>
          <label class="chk"><input type="checkbox" data-o="mute"><span>Muted</span></label>
          <label class="chk"><input type="checkbox" data-o="loop"><span>Loop</span></label>
          <label class="chk"><input type="checkbox" data-o="controls" checked><span>Show controls</span></label>
          <label class="chk"><input type="checkbox" data-o="modest"><span data-lbl="modest">Minimal branding</span></label>
          <label class="chk"><input type="checkbox" data-o="related" checked><span>Suggest more videos</span></label>
          <label class="chk"><input type="checkbox" data-o="privacy" checked><span>Privacy mode (no tracking cookies)</span></label>
          <label class="chk"><input type="checkbox" data-o="lazy" checked><span>Load only when scrolled to</span></label>
          <label class="chk"><input type="checkbox" data-o="fullscreen" checked><span>Allow full screen</span></label>
        </div>
      </div>
      <div class="eb-out">
        <div class="eb-prev"><iframe title="Embed preview" allow="${ALLOW}" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
        <textarea class="eb-code mono" readonly rows="5" aria-label="Embed code"></textarea>
        <div class="eb-acts"><button class="btn btn-primary btn-sm" data-eb="copy" type="button">Copy the code</button><button class="btn btn-outline btn-sm" data-eb="reset" type="button">Reset</button><span class="dim eb-note"></span></div>
      </div>
    </div>`;
  const read = (): EmbedOpts => {
    const o: EmbedOpts = {};
    $$<HTMLInputElement>("[data-o]", host).forEach((el) => {
      const k = el.dataset.o as keyof EmbedOpts;
      if (el.type === "checkbox") (o as Record<string, unknown>)[k] = el.checked;
      else if (k === "start" || k === "end") (o as Record<string, unknown>)[k] = el.value.trim() ? seconds(el.value) : 0;
      else (o as Record<string, unknown>)[k] = Math.max(1, +el.value || 1);
    });
    return o;
  };
  const prev = $<HTMLIFrameElement>(".eb-prev iframe", host), code = $<HTMLTextAreaElement>(".eb-code", host);
  let last = "";
  const paint = () => {
    const v = getVideo();
    if (!v) return;
    const o = read();
    // Only the options this site understands are offered.
    const cannot: Record<Provider2, string[]> = { youtube: [], vimeo: ["related"], dailymotion: ["modest", "related", "privacy"], soundcloud: ["loop", "mute", "controls", "privacy"] };
    $$<HTMLInputElement>("[data-o]", host).forEach((el) => {
      const k = el.dataset.o!;
      const off = cannot[v.provider].includes(k) || (v.kind === "playlist" && ["start", "end", "loop", "mute", "autoplay", "controls", "modest"].includes(k));
      el.disabled = off; el.closest("label")?.classList.toggle("off", off);
    });
    $<HTMLElement>('[data-lbl="modest"]', host).textContent = v.provider === "youtube" ? "Minimal YouTube branding" : v.provider === "vimeo" ? "Hide title, byline and portrait" : v.provider === "soundcloud" ? "Compact player (no artwork)" : "Minimal branding";
    const src = embedFor(v, o);
    if (src !== last) { last = src; prev.src = src; }
    code.value = embedCode(v, o);
    $(".eb-note", host).textContent = v.kind === "playlist" ? "Plays the whole playlist." : v.provider === "soundcloud" ? "Audio player, 166 px tall." : "";
  };
  host.addEventListener("input", paint);
  host.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.size) { const [w, h] = b.dataset.size.split("x"); $<HTMLInputElement>('[data-o="width"]', host).value = w; $<HTMLInputElement>('[data-o="height"]', host).value = h; $$("[data-size]", host).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); paint(); }
    else if (b.dataset.eb === "moment") { $<HTMLInputElement>('[data-o="start"]', host).value = clock(getMoment()); paint(); }
    else if (b.dataset.eb === "copy") { toast((await copyText(code.value)) ? "Embed code copied" : "Press Ctrl C to copy the code"); }
    else if (b.dataset.eb === "reset") { host.querySelectorAll<HTMLInputElement>("[data-o]").forEach((el) => { const k = el.dataset.o!; if (el.type === "checkbox") el.checked = !!(D as Record<string, unknown>)[k]; else el.value = k === "width" ? "560" : k === "height" ? "315" : k === "start" ? "0:00" : ""; }); paint(); }
  });
  return { refresh: paint };
}
type Provider2 = "youtube" | "vimeo" | "dailymotion" | "soundcloud";
