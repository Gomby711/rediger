// What a "video" is across the sites Video Links understands (YouTube, Vimeo, Dailymotion, SoundCloud): how a pasted link
// is read, which links and thumbnails belong to it, and what the site itself says about it.
import { seconds } from "./util";

export type Provider = "youtube" | "vimeo" | "dailymotion" | "soundcloud";
export type Status = "ok" | "private" | "missing" | "unknown";
export interface ThumbSize { key: string; label: string; w: number; h: number; url: string }
export interface Video {
  provider: Provider;
  id: string;
  kind: "video" | "playlist";
  title: string; author: string; authorUrl: string;
  start: number;
  opened: number;
  list?: string;             // a YouTube playlist the link also pointed at
  thumbs?: ThumbSize[];      // sizes reported by the site (every site but YouTube)
  duration?: number;
  status?: Status;
  pinned?: boolean;
  tags?: string[];
}
export const PROVIDERS: Record<Provider, { name: string; short: boolean }> = {
  youtube: { name: "YouTube", short: true },
  vimeo: { name: "Vimeo", short: false },
  dailymotion: { name: "Dailymotion", short: true },
  soundcloud: { name: "SoundCloud", short: false },
};
export const keyOf = (v: Pick<Video, "provider" | "id" | "kind">) => `${v.provider}:${v.kind === "playlist" ? "list:" : ""}${v.id}`;

export interface Parsed { provider: Provider; id: string; kind: "video" | "playlist"; start: number; list?: string }

/** The video behind any of the usual link shapes, and a start time if the link has one. */
export function parse(input: string): Parsed | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s) && !/^\d+$/.test(s)) return { provider: "youtube", id: s, kind: "video", start: 0 };
  if (/\s/.test(s)) return null;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music|player|w)\./, "");
  const q = u.searchParams;
  if (host === "youtu.be" || /(^|\.)youtube(-nocookie)?\.com$/.test(host)) {
    let id = host === "youtu.be" ? u.pathname.slice(1, 12) : q.get("v") ?? "";
    const m = u.pathname.match(/^\/(?:shorts|live|embed|v|e)\/([\w-]{11})/);
    if (!id && m) id = m[1];
    const list = q.get("list") ?? "";
    const start = seconds(q.get("t") ?? q.get("start") ?? "");
    if (/^[\w-]{11}$/.test(id)) return { provider: "youtube", id, kind: "video", start, ...(list ? { list } : {}) };
    if (/^[\w-]{10,64}$/.test(list)) return { provider: "youtube", id: list, kind: "playlist", start: 0 };
    return null;
  }
  if (host === "vimeo.com") {
    const m = u.pathname.match(/\/(?:video\/)?(\d{5,})(?:\/|$)/) ?? u.pathname.match(/\/(\d{5,})/);
    if (!m) return null;
    const t = /t=([\dhms:]+)/.exec(u.hash)?.[1] ?? "";
    return { provider: "vimeo", id: m[1], kind: "video", start: seconds(t) };
  }
  if (host === "dai.ly" || host === "dailymotion.com") {
    const id = host === "dai.ly" ? u.pathname.slice(1) : u.pathname.match(/\/(?:embed\/)?video\/([a-z0-9]+)/i)?.[1] ?? "";
    if (!/^[a-z0-9]{5,}$/i.test(id)) return null;
    return { provider: "dailymotion", id, kind: "video", start: seconds(q.get("start") ?? q.get("startTime") ?? "") };
  }
  if (host === "soundcloud.com") {
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length < 2 || ["discover", "stream", "you", "search", "upload"].includes(parts[0])) return null;
    return { provider: "soundcloud", id: parts.slice(0, parts[1] === "sets" ? 3 : 2).join("/"), kind: "video", start: seconds(/t=([\dhms:]+)/.exec(u.hash)?.[1] ?? "") };
  }
  return null;
}
/** Every link-looking piece of a block of text, for the batch box and for dropped text. */
export function findLinks(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(/[\s,;]+/)) if (part && parse(part)) out.push(part);
  return out;
}

const T = (t: number) => Math.floor(t);
export const pageUrl = (v: Pick<Video, "provider" | "id" | "kind">, t = 0) => {
  switch (v.provider) {
    case "youtube": return v.kind === "playlist" ? `https://www.youtube.com/playlist?list=${v.id}` : `https://www.youtube.com/watch?v=${v.id}${t ? `&t=${T(t)}s` : ""}`;
    case "vimeo": return `https://vimeo.com/${v.id}${t ? `#t=${T(t)}s` : ""}`;
    case "dailymotion": return `https://www.dailymotion.com/video/${v.id}${t ? `?start=${T(t)}` : ""}`;
    case "soundcloud": return `https://soundcloud.com/${v.id}${t ? `#t=${T(t)}` : ""}`;
  }
};
export const shortUrl = (v: Pick<Video, "provider" | "id" | "kind">, t = 0) => {
  switch (v.provider) {
    case "youtube": return v.kind === "playlist" ? pageUrl(v) : `https://youtu.be/${v.id}${t ? `?t=${T(t)}` : ""}`;
    case "dailymotion": return `https://dai.ly/${v.id}${t ? `?start=${T(t)}` : ""}`;
    default: return pageUrl(v, t);
  }
};

/** Every thumbnail the site keeps, largest first. YouTube's are fixed addresses; the others come with the video's details. */
export const YT_SIZES: Omit<ThumbSize, "url">[] = [
  { key: "maxresdefault", label: "Full HD", w: 1280, h: 720 },
  { key: "sddefault", label: "Standard", w: 640, h: 480 },
  { key: "hqdefault", label: "High", w: 480, h: 360 },
  { key: "mqdefault", label: "Medium", w: 320, h: 180 },
  { key: "default", label: "Small", w: 120, h: 90 },
  { key: "1", label: "Moment 1", w: 120, h: 90 },
  { key: "2", label: "Moment 2", w: 120, h: 90 },
  { key: "3", label: "Moment 3", w: 120, h: 90 },
];
export const ytThumb = (id: string, key: string) => `https://i.ytimg.com/vi/${id}/${key}.jpg`;
export function sizesOf(v: Video): ThumbSize[] {
  if (v.provider === "youtube" && v.kind === "video") return YT_SIZES.map((s) => ({ ...s, url: ytThumb(v.id, s.key) }));
  return v.thumbs ?? [];
}
/** A small picture for lists and cards. */
export const cardThumb = (v: Video) => (v.provider === "youtube" && v.kind === "video" ? ytThumb(v.id, "mqdefault") : v.thumbs?.[v.thumbs.length - 1]?.url ?? v.thumbs?.[0]?.url ?? "");

export interface Meta { title: string; author: string; authorUrl: string; thumbs?: ThumbSize[]; duration?: number; status: Status }
const get = async (url: string) => { const r = await fetch(url); return { r, j: r.ok ? await r.json().catch(() => null) : null }; };
const statusOf = (code: number): Status => (code === 401 || code === 403 ? "private" : code === 404 || code === 400 ? "missing" : "unknown");

/** What the site itself says about a video. Throws if the site can't be reached. */
export async function fetchMeta(v: Pick<Video, "provider" | "id" | "kind">): Promise<Meta> {
  const page = pageUrl(v);
  switch (v.provider) {
    case "youtube": {
      const { r, j } = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(page)}`);
      if (!j) return { title: "", author: "", authorUrl: "", status: statusOf(r.status) };
      const thumbs = v.kind === "playlist" && j.thumbnail_url ? [{ key: "cover", label: "Cover", w: j.thumbnail_width ?? 480, h: j.thumbnail_height ?? 360, url: j.thumbnail_url }] : undefined;
      return { title: j.title ?? "", author: j.author_name ?? "", authorUrl: j.author_url ?? "", thumbs, status: "ok" };
    }
    case "vimeo": {
      const { r, j } = await get(`https://vimeo.com/api/oembed.json?width=1280&url=${encodeURIComponent(page)}`);
      if (!j) return { title: "", author: "", authorUrl: "", status: statusOf(r.status) };
      const base = String(j.thumbnail_url ?? "");
      const thumbs: ThumbSize[] = base ? [{ key: "large", label: "Large", w: j.thumbnail_width ?? 1280, h: j.thumbnail_height ?? 720, url: base }, { key: "medium", label: "Medium", w: 640, h: 360, url: base.replace(/_\d+(x\d+)?(?=\.|$)/, "_640") }] : [];
      return { title: j.title ?? "", author: j.author_name ?? "", authorUrl: j.author_url ?? "", thumbs, duration: j.duration, status: "ok" };
    }
    case "dailymotion": {
      const { r, j } = await get(`https://api.dailymotion.com/video/${v.id}?fields=title,owner.screenname,owner.url,duration,thumbnail_1080_url,thumbnail_720_url,thumbnail_480_url,thumbnail_360_url,private`);
      if (!j) return { title: "", author: "", authorUrl: "", status: statusOf(r.status) };
      const sizes: [string, string, number, number][] = [["thumbnail_1080_url", "Full HD", 1920, 1080], ["thumbnail_720_url", "HD", 1280, 720], ["thumbnail_480_url", "Medium", 854, 480], ["thumbnail_360_url", "Small", 640, 360]];
      const thumbs = sizes.filter(([k]) => j[k]).map(([k, label, w, h]) => ({ key: k, label, w, h, url: j[k] as string }));
      return { title: j.title ?? "", author: j["owner.screenname"] ?? "", authorUrl: j["owner.url"] ?? "", thumbs, duration: j.duration, status: j.private ? "private" : "ok" };
    }
    case "soundcloud": {
      const { r, j } = await get(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(page)}`);
      if (!j) return { title: "", author: "", authorUrl: "", status: statusOf(r.status) };
      const base = String(j.thumbnail_url ?? "");
      const thumbs: ThumbSize[] = base ? [{ key: "art", label: "Artwork", w: 500, h: 500, url: base.replace(/-(large|t\d+x\d+)(?=\.)/, "-t500x500") }, { key: "small", label: "Small", w: 100, h: 100, url: base }] : [];
      return { title: j.title ?? "", author: j.author_name ?? "", authorUrl: j.author_url ?? "", thumbs, status: "ok" };
    }
  }
}

// ---------- saved videos (the recent list and everything attached to it) ----------
const HIST = "rediger-video-links";
const MAXH = 200;
export const loadHistory = (): Video[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(HIST) ?? "[]") as Partial<Video>[];
    // Older saves were YouTube only and had no provider or kind.
    return raw.filter((v) => v && v.id).map((v) => ({ provider: "youtube", kind: "video", title: "Video", author: "", authorUrl: "", start: 0, opened: 0, ...v }) as Video);
  } catch { return []; }
};
export const saveHistory = (h: Video[]) => {
  const ordered = [...h.filter((v) => v.pinned), ...h.filter((v) => !v.pinned)].slice(0, MAXH);
  try { localStorage.setItem(HIST, JSON.stringify(ordered)); } catch { /* storage blocked */ }
};
