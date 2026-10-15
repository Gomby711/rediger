// Timestamped notes on a video, kept on this device. Each note is a moment and some words; a note's time jumps the player there,
// and a whole video's notes (or every note) can be exported as Markdown where each moment is a link that opens the video at it.
import { icon } from "./icons";
import { type Video, keyOf, pageUrl, loadHistory } from "./model";
import { $, $$, clock, copyText, downloadText, esc, safeName, seconds, toast, emit } from "./util";

export interface Note { id: string; t: number; text: string; at: number }
const KEY = "rediger-video-links-notes";
type Store = Record<string, Note[]>;
export const loadNotes = (): Store => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const save = (s: Store) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked */ } };
export const notesOf = (v: Pick<Video, "provider" | "id" | "kind">) => (loadNotes()[keyOf(v)] ?? []).sort((a, b) => a.t - b.t);
export function addNote(v: Video, t: number, text: string) {
  const s = loadNotes(), k = keyOf(v);
  (s[k] ??= []).push({ id: Math.random().toString(36).slice(2, 10), t, text: text.trim(), at: Date.now() });
  save(s); emit("notes");
}
const removeNote = (v: Video, id: string) => { const s = loadNotes(), k = keyOf(v); s[k] = (s[k] ?? []).filter((n) => n.id !== id); if (!s[k].length) delete s[k]; save(s); emit("notes"); };
const editNote = (v: Video, id: string, text: string, t: number) => { const s = loadNotes(), n = (s[keyOf(v)] ?? []).find((x) => x.id === id); if (n) { n.text = text.trim() || n.text; n.t = t; save(s); emit("notes"); } };

export function notesMarkdown(v: Video, notes: Note[]) {
  return `## ${v.title || v.id}\n${v.author ? `${v.author} · ` : ""}${pageUrl(v)}\n\n${notes.map((n) => `- [${clock(n.t)}](${pageUrl(v, n.t)}) ${n.text.replace(/\n+/g, " ")}`).join("\n")}\n`;
}
/** Every video with notes, as one Markdown document. */
export function allNotesMarkdown() {
  const s = loadNotes(), known = new Map(loadHistory().map((v) => [keyOf(v), v]));
  return Object.entries(s).map(([k, notes]) => {
    const v = known.get(k) ?? ({ provider: k.split(":")[0], id: k.split(":").slice(-1)[0], kind: k.includes(":list:") ? "playlist" : "video", title: k, author: "", authorUrl: "", start: 0, opened: 0 } as Video);
    return notesMarkdown(v, [...notes].sort((a, b) => a.t - b.t));
  }).join("\n");
}

export function mountNotes(host: HTMLElement, getVideo: () => Video | null, getTime: () => number, seek: (t: number) => void) {
  host.innerHTML = `
    <div class="nt-add">
      <input class="txt mono nt-time" type="text" value="0:00" aria-label="Moment" title="The moment this note is about">
      <button class="btn btn-ghost btn-sm" data-n="now" title="Use the player's current time">${icon("timer")}Now</button>
      <textarea class="nt-text" rows="2" placeholder="Write a note about this moment… (Ctrl Enter to add)" aria-label="Note"></textarea>
      <button class="btn btn-primary btn-sm" data-n="add">Add note</button>
    </div>
    <div class="nt-bar"><span class="lbl nt-count"></span><span class="grow"></span><button class="btn btn-ghost btn-sm" data-n="copy">${icon("copy")}Copy as Markdown</button><button class="btn btn-ghost btn-sm" data-n="save">${icon("download")}Save .md</button></div>
    <div class="nt-list"></div>`;
  const time = $<HTMLInputElement>(".nt-time", host), text = $<HTMLTextAreaElement>(".nt-text", host);
  const paint = () => {
    const v = getVideo();
    if (!v) return;
    const notes = notesOf(v);
    $(".nt-count", host).textContent = notes.length ? `${notes.length} note${notes.length === 1 ? "" : "s"}` : "No notes yet";
    $$<HTMLElement>("[data-n=copy],[data-n=save]", host).forEach((b) => (b.hidden = !notes.length));
    $(".nt-list", host).innerHTML = notes.map((n) => `
      <div class="nt" data-id="${n.id}">
        <button class="nt-t mono" data-n="seek" title="Go to this moment">${clock(n.t)}</button>
        <p class="nt-body">${esc(n.text).replace(/\n/g, "<br>")}</p>
        <span class="nt-acts"><button class="ib" data-n="edit" title="Edit">${icon("text")}</button><button class="ib" data-n="del" title="Delete">${icon("trash")}</button></span>
      </div>`).join("");
  };
  const add = () => {
    const v = getVideo(), body = text.value.trim();
    if (!v) return;
    if (!body) { text.focus(); return; }
    addNote(v, seconds(time.value), body);
    text.value = ""; toast("Note added");
  };
  host.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-n]"), v = getVideo();
    if (!b || !v) return;
    const row = b.closest<HTMLElement>(".nt");
    switch (b.dataset.n) {
      case "now": time.value = clock(getTime()); return;
      case "add": return add();
      case "seek": return seek(seconds(row!.querySelector(".nt-t")!.textContent ?? ""));
      case "del": return removeNote(v, row!.dataset.id!);
      case "edit": {
        const n = notesOf(v).find((x) => x.id === row!.dataset.id)!;
        row!.innerHTML = `<input class="txt mono nt-et" value="${clock(n.t)}" aria-label="Moment"><textarea class="nt-text nt-etx" rows="2" aria-label="Note">${esc(n.text)}</textarea><span class="nt-acts"><button class="btn btn-primary btn-sm" data-n="ok">Save</button><button class="btn btn-ghost btn-sm" data-n="no">Cancel</button></span>`;
        return;
      }
      case "ok": return editNote(v, row!.dataset.id!, $<HTMLTextAreaElement>(".nt-etx", row!).value, seconds($<HTMLInputElement>(".nt-et", row!).value));
      case "no": return paint();
      case "copy": toast((await copyText(notesMarkdown(v, notesOf(v)))) ? "Notes copied" : "Couldn't copy here"); return;
      case "save": downloadText(notesMarkdown(v, notesOf(v)), `${safeName(v.title, v.id)}-notes.md`, "text/markdown"); return;
    }
  });
  text.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } });
  return { refresh: paint, focus: () => { time.value = clock(getTime()); text.focus(); } };
}
