// The ways a link can be written out, cleaning of tracking, and chapter lists turned into timed links.
import { type Video, pageUrl, shortUrl, PROVIDERS, parse } from "./model";
import { clock, esc, seconds } from "./util";

export interface Fmt { key: string; label: string; hint: string; make: (v: Video, t: number) => string }
const title = (v: Video) => v.title || PROVIDERS[v.provider].name;
export const FORMATS: Fmt[] = [
  { key: "plain", label: "Plain link", hint: "Just the address", make: (v, t) => pageUrl(v, t) },
  { key: "short", label: "Short link", hint: "The site's short form", make: (v, t) => shortUrl(v, t) },
  { key: "md", label: "Markdown", hint: "[title](link)", make: (v, t) => `[${title(v)}](${pageUrl(v, t)})` },
  { key: "html", label: "HTML link", hint: "<a href>", make: (v, t) => `<a href="${esc(pageUrl(v, t))}">${esc(title(v))}</a>` },
  { key: "bbcode", label: "BBCode", hint: "Forums", make: (v, t) => `[url=${pageUrl(v, t)}]${title(v)}[/url]` },
  { key: "slack", label: "Slack / Discord", hint: "<link|title>", make: (v, t) => `<${pageUrl(v, t)}|${title(v)}>` },
  { key: "email", label: "Email", hint: "Title, then the link", make: (v, t) => `${title(v)}\n${pageUrl(v, t)}` },
  { key: "cite", label: "Citation", hint: "Author, title, site, link", make: (v, t) => `${v.author ? `${v.author}. ` : ""}“${title(v)}.” ${PROVIDERS[v.provider].name}. ${pageUrl(v, t)}` },
];

const TRACKING = /^(utm_\w+|si|feature|pp|fbclid|gclid|igshid|mc_cid|mc_eid|ref|ref_src|source|share|app|ab_channel|spm|_ga)$/i;
/** The same link without tracking parameters (and, for a video link, rewritten in its plain form). */
export function cleanLink(raw: string): { clean: string; removed: string[] } | null {
  const s = raw.trim();
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const removed: string[] = [];
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) { removed.push(k); u.searchParams.delete(k); }
  const p = parse(s);
  if (p) return { clean: pageUrl({ provider: p.provider, id: p.id, kind: p.kind }, p.start) + (p.list && p.provider === "youtube" ? `&list=${p.list}` : ""), removed };
  return { clean: u.toString().replace(/\?$/, ""), removed };
}

export interface Chapter { t: number; label: string }
/** Lines like "0:00 Intro" or "01:02:03 - Closing" from a video's description. */
export function parseChapters(text: string): Chapter[] {
  const out: Chapter[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:[-•*▶►]\s*)?\(?((?:\d{1,2}:)?\d{1,2}:\d{2})\)?\s*[-–—:|.)]?\s*(.+?)\s*$/) ?? line.match(/^\s*(.+?)\s*[-–—:|]\s*\(?((?:\d{1,2}:)?\d{1,2}:\d{2})\)?\s*$/);
    if (!m) continue;
    const stamp = /^\d/.test(m[1]) && /:/.test(m[1]) ? m[1] : m[2], label = stamp === m[1] ? m[2] : m[1];
    out.push({ t: seconds(stamp), label });
  }
  return out.sort((a, b) => a.t - b.t);
}
export const chapterMarkdown = (v: Video, ch: Chapter[]) => ch.map((c) => `- [${clock(c.t)}](${pageUrl(v, c.t)}) ${c.label}`).join("\n");
