// Small helpers shared by every part of Video Links.
import { icon } from "./icons";

export const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const $ = <T extends HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!;
export const $$ = <T extends HTMLElement>(s: string, root: ParentNode = document) => [...root.querySelectorAll<T>(s)];
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** "90", "1m30s", "1:30" or "01:02:03" as seconds. */
export function seconds(t: string) {
  t = t.trim();
  if (!t) return 0;
  if (/^\d+(\.\d+)?$/.test(t)) return +t;
  if (/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(t)) return t.split(":").reduce((a, p) => a * 60 + +p, 0);
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return m ? (+(m[1] ?? 0)) * 3600 + (+(m[2] ?? 0)) * 60 + +(m[3] ?? 0) : 0;
}
export const clock = (s: number) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(x).padStart(2, "0")}`; };
/** A file-name-safe version of a title. */
export const safeName = (s: string, fallback = "video") => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "").replace(/\s+/g, " ").slice(0, 80).trim() || fallback;

export function download(b: Blob, name: string) {
  const u = URL.createObjectURL(b), a = document.createElement("a");
  a.href = u; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(u), 2000);
}
export const downloadText = (text: string, name: string, type = "text/plain") => download(new Blob([text], { type: `${type};charset=utf-8` }), name);

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.cssText = "position:fixed;opacity:0"; document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch { /* blocked */ }
    ta.remove(); return ok;
  }
}

export function toast(msg: string) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = "toast glass";
  t.innerHTML = `${icon("check")}<span></span>`;
  t.querySelector("span")!.textContent = msg;
  document.body.appendChild(t);
  if (!reduced) t.animate([{ opacity: 0, transform: "translate(-50%, 12px) scale(.96)" }, { opacity: 1, transform: "translate(-50%, 0)" }], { duration: 340, easing: "cubic-bezier(.34,1.56,.64,1)" });
  setTimeout(() => t.remove(), 2600);
}

/** Runs async work over a list, a few at a time. */
export async function pool<T, R>(items: T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }));
  return out;
}

/** A tiny event bus so the parts of the app can react to the open video without knowing about each other. */
export const bus = new EventTarget();
export const emit = (name: string, detail?: unknown) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export const on = (name: string, fn: (d: any) => void) => bus.addEventListener(name, (e) => fn((e as CustomEvent).detail));

/** Canvas helpers. */
export type ImgType = "jpg" | "png" | "webp";
export const MIME: Record<ImgType, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
export const canvasBlob = (c: HTMLCanvasElement, type: ImgType, q = 0.95) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), MIME[type], q));
/** Draws a picture into a w × h canvas, filling it and cropping the overflow; fx and fy (0 to 1) choose which part stays. */
export function fillCanvas(src: CanvasImageSource, sw: number, sh: number, w: number, h: number, fx = 0.5, fy = 0.5) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  const k = Math.max(w / sw, h / sh), dw = sw * k, dh = sh * k;
  g.drawImage(src, (w - dw) * fx, (h - dh) * fy, dw, dh);
  return c;
}
