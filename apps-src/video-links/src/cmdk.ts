// A command palette (Ctrl or ⌘ K) and the list of shortcuts.
import { icon } from "./icons";
import { $, esc } from "./util";

export interface Command { label: string; hint?: string; keys?: string; run: () => void; when?: () => boolean }

export function openPalette(commands: Command[]) {
  if (document.querySelector(".cmdk")) return;
  const list = commands.filter((c) => !c.when || c.when());
  const el = document.createElement("div");
  el.className = "cmdk";
  el.innerHTML = `<div class="cmdk-box glass" role="dialog" aria-modal="true" aria-label="Commands"><div class="cmdk-in">${icon("search")}<input type="text" placeholder="Type a command…" aria-label="Command" spellcheck="false"></div><div class="cmdk-list" role="listbox"></div></div>`;
  document.body.append(el);
  const input = $<HTMLInputElement>("input", el), box = $(".cmdk-list", el);
  let sel = 0, shown = list;
  const paint = () => {
    const q = input.value.trim().toLowerCase();
    shown = list.filter((c) => !q || `${c.label} ${c.hint ?? ""}`.toLowerCase().includes(q));
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    box.innerHTML = shown.length ? shown.map((c, i) => `<button class="cmdk-it${i === sel ? " on" : ""}" role="option" data-i="${i}"><span>${esc(c.label)}${c.hint ? `<i>${esc(c.hint)}</i>` : ""}</span>${c.keys ? `<kbd>${esc(c.keys)}</kbd>` : ""}</button>`).join("") : `<p class="empty">No command matches.</p>`;
    box.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  };
  const close = () => { el.remove(); removeEventListener("keydown", key, true); };
  const go = (c?: Command) => { close(); c?.run(); };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); sel = (sel + 1) % Math.max(1, shown.length); paint(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = (sel - 1 + shown.length) % Math.max(1, shown.length); paint(); }
    else if (e.key === "Enter") { e.preventDefault(); go(shown[sel]); }
  };
  addEventListener("keydown", key, true);
  input.addEventListener("input", () => { sel = 0; paint(); });
  box.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-i]"); if (b) go(shown[+b.dataset.i!]); });
  el.addEventListener("mousedown", (e) => { if (e.target === el) close(); });
  paint(); input.focus();
}

export const SHORTCUTS: [string, string][] = [
  ["Ctrl K  /  ⌘ K", "Open the command palette"],
  ["/", "Go to the link box"],
  ["V  B  F  L", "Video, Batch, Frames, Library"],
  ["1  2  3  4", "Links, Embed, Thumbnails, Notes"],
  ["N", "Add a note at the current moment"],
  ["[   ]", "Set the loop start and end"],
  ["\\", "Turn the loop on or off"],
  [",   .", "Step one frame back or forward"],
  ["−   =", "Play slower or faster"],
  ["← →", "Step one frame (Frames), Shift for one second"],
  ["?", "Show this list"],
];
export function openShortcuts() {
  if (document.querySelector(".cmdk")) return;
  const el = document.createElement("div");
  el.className = "cmdk";
  el.innerHTML = `<div class="cmdk-box glass keys" role="dialog" aria-modal="true" aria-label="Shortcuts"><h3>Shortcuts</h3>${SHORTCUTS.map(([k, d]) => `<div class="key-row"><kbd>${esc(k)}</kbd><span>${esc(d)}</span></div>`).join("")}</div>`;
  document.body.append(el);
  const close = () => { el.remove(); removeEventListener("keydown", key, true); };
  const key = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "?") { e.preventDefault(); close(); } };
  addEventListener("keydown", key, true);
  el.addEventListener("mousedown", close);
}
