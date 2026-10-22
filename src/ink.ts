import { gsap } from "gsap";

/* Dark mode only: faint hard-edged watercolour blooms in the page and ink splatters that land as they scroll into view.
   Everything is drawn once as vector art, with no blur and nothing animating at rest, so it stays crisp and light on low-resolution screens. */

const NS = "http://www.w3.org/2000/svg";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "dark";

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

interface Splat { x: number; y: number; r: number; color: string; op: number; narrow?: boolean }
// x is a share of the page width, y a share of the page height (or pixels from the top when 1 or more). They sit in the margins, clear of the app grid and the text.
const SPLATS: Splat[] = [
  { x: 0.985, y: 96, r: 18, color: "#3aa0a8", op: 0.62 },
  { x: 0.03, y: 660, r: 30, color: "#e08a4a", op: 0.68 },
  { x: 0.975, y: 0.11, r: 34, color: "#b36bd0", op: 0.5, narrow: true },
  { x: 0.025, y: 0.19, r: 30, color: "#d9a441", op: 0.58 },
  { x: 0.97, y: 0.27, r: 34, color: "#f0e4d4", op: 0.26, narrow: true },
  { x: 0.03, y: 0.35, r: 28, color: "#3aa0a8", op: 0.58, narrow: true },
  { x: 0.975, y: 0.44, r: 32, color: "#e08a4a", op: 0.64 },
  { x: 0.025, y: 0.52, r: 36, color: "#b36bd0", op: 0.5, narrow: true },
  { x: 0.97, y: 0.6, r: 28, color: "#3aa0a8", op: 0.58 },
  { x: 0.03, y: 0.69, r: 30, color: "#e08a4a", op: 0.64 },
  { x: 0.975, y: 0.78, r: 34, color: "#d9a441", op: 0.56, narrow: true },
  { x: 0.025, y: 0.86, r: 30, color: "#b36bd0", op: 0.5 },
  { x: 0.972, y: 0.94, r: 28, color: "#e08a4a", op: 0.62 },
];
// Watercolour blooms: small, faint, hard-edged (no blur, so there is no banding on low-resolution screens) with a darker rim where the pigment dried.
const WASHES = [
  { x: 0.03, y: 0.14, w: 480, h: 360, color: "#9a4630", op: 0.1 },
  { x: 0.97, y: 0.2, w: 500, h: 340, color: "#2a7480", op: 0.1 },
  { x: 0.96, y: 0.7, w: 520, h: 360, color: "#6c3a82", op: 0.09 },
  { x: 0.04, y: 0.88, w: 480, h: 340, color: "#b4822a", op: 0.08 },
];

const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, String(attrs[k]));
  return n;
};

function defs(): SVGSVGElement {
  const s = el("svg", { width: 0, height: 0, "aria-hidden": "true" });
  s.style.cssText = "position:absolute;width:0;height:0";
  s.innerHTML = `
<filter id="ink-wc" x="-25%" y="-25%" width="150%" height="150%"><feTurbulence type="fractalNoise" baseFrequency=".011" numOctaves="4" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="110"/></filter>
<filter id="ink-edge" x="-40%" y="-40%" width="180%" height="180%"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="18"/></filter>`;
  return s;
}

function wash(w: (typeof WASHES)[number]): HTMLDivElement {
  const box = document.createElement("div");
  box.className = "ink-wash";
  box.style.cssText = `left:${w.x * 100}%;width:${w.w}px;height:${w.h}px;margin:${-w.h / 2}px 0 0 ${-w.w / 2}px`;
  const s = el("svg", { width: w.w, height: w.h, viewBox: `0 0 ${w.w} ${w.h}` });
  const g = el("g", { filter: "url(#ink-wc)" });
  g.append(
    el("ellipse", { cx: w.w / 2, cy: w.h / 2, rx: w.w * 0.32, ry: w.h * 0.3, fill: w.color, "fill-opacity": w.op, stroke: w.color, "stroke-opacity": w.op * 1.6, "stroke-width": 3 }),
    el("ellipse", { cx: w.w * 0.57, cy: w.h * 0.55, rx: w.w * 0.18, ry: w.h * 0.16, fill: w.color, "fill-opacity": w.op * 0.8 }),
  );
  s.append(g);
  box.append(s);
  return box;
}

function splat(p: Splat) {
  const R = p.r, half = R * 4.6, box = document.createElement("div");
  box.className = "ink-splat" + (p.narrow ? " ink-wide" : "");
  box.style.cssText = `left:${p.x * 100}%;width:${half * 2}px;height:${half * 2}px;margin:0 0 0 ${-half}px`;
  const s = el("svg", { width: half * 2, height: half * 2, viewBox: `${-half} ${-half} ${half * 2} ${half * 2}` });
  const core = el("g", { fill: p.color, opacity: p.op, filter: "url(#ink-edge)" });
  core.append(el("circle", { cx: 0, cy: 0, r: R }));
  // Lobes, flicks and bigger satellites around the blot.
  for (let i = 0; i < 8; i++) {
    const a = rnd() * 6.28, d = R * (0.55 + rnd() * 0.6);
    core.append(el("circle", { cx: Math.cos(a) * d, cy: Math.sin(a) * d, r: R * (0.22 + rnd() * 0.32) }));
  }
  for (let i = 0; i < 14; i++) {
    const a = rnd() * 6.28, d2 = R * (1.6 + rnd() * 2.2), w = 0.04 + rnd() * 0.05;
    core.append(el("path", { d: `M${Math.cos(a) * R * 0.8} ${Math.sin(a) * R * 0.8}L${Math.cos(a + w) * d2} ${Math.sin(a + w) * d2}L${Math.cos(a - w) * d2} ${Math.sin(a - w) * d2}Z`, stroke: p.color, "stroke-width": 2, "stroke-linejoin": "round" }));
    if (i % 2) core.append(el("circle", { cx: Math.cos(a) * (d2 + R * 0.35), cy: Math.sin(a) * (d2 + R * 0.35), r: R * (0.1 + rnd() * 0.12) }));
  }
  // A fine spray of droplets; none is smaller than 1.6px so they do not drop out on low-resolution screens.
  const spray = el("g", { fill: p.color, opacity: Math.min(1, p.op * 1.05), class: "ink-spray" });
  for (let i = 0; i < 58; i++) {
    const a = rnd() * 6.28, d = R * (1.3 + rnd() * rnd() * 3.2);
    spray.append(el("circle", { cx: Math.cos(a) * d, cy: Math.sin(a) * d, r: 1.6 + rnd() * R * 0.1 }));
  }
  s.append(core, spray);
  box.append(s);
  return { box, core, spray, y: p.y };
}

let root: HTMLDivElement | null = null;
let cleanup: (() => void) | null = null;

function mount() {
  if (root) return;
  seed = 11;
  const host = document.createElement("div");
  host.id = "ink";
  host.setAttribute("aria-hidden", "true");
  const washes = WASHES.map(wash);
  const pageLayer = document.createElement("div");
  pageLayer.className = "ink-page";
  const splats = SPLATS.map(splat);
  pageLayer.append(...washes, ...splats.map((s) => s.box));
  host.append(defs(), pageLayer);
  document.body.prepend(host);
  root = host;

  const place = () => {
    pageLayer.style.height = "0px";
    const h = document.documentElement.scrollHeight;
    pageLayer.style.height = h + "px";
    splats.forEach((s) => { s.box.style.top = (s.y >= 1 ? s.y : s.y * h) + "px"; });
    washes.forEach((w, i) => { w.style.top = WASHES[i].y * h + "px"; });
  };
  place();
  const ro = new ResizeObserver(place);
  ro.observe(document.body);
  addEventListener("resize", place);

  const tweens: gsap.core.Animation[] = [];
  const ios: IntersectionObserver[] = [];

  // Splatters land as they scroll into view. The washes are part of the page and do not move.
  splats.forEach((s) => {
    if (reduced) return;
    const op = +s.core.getAttribute("opacity")!;
    gsap.set([s.core, s.spray], { opacity: 0 });
    const io = new IntersectionObserver(([e], o) => {
      if (!e.isIntersecting) return;
      o.disconnect();
      const tl = gsap.timeline();
      tl.fromTo(s.core, { scale: 0.2, opacity: 0, svgOrigin: "0 0" }, { scale: 1, opacity: op, duration: 0.7, ease: "back.out(1.7)" })
        .fromTo(s.spray, { scale: 0.3, opacity: 0, svgOrigin: "0 0" }, { scale: 1, opacity: Math.min(1, op * 1.05), duration: 1.1, ease: "expo.out" }, 0.08);
      tweens.push(tl);
    }, { threshold: 0.2 });
    io.observe(s.box);
    ios.push(io);
  });

  cleanup = () => {
    removeEventListener("resize", place);
    ro.disconnect();
    ios.forEach((i) => i.disconnect());
    tweens.forEach((t) => t.kill());
    host.remove();
  };
}

function unmount() { cleanup?.(); cleanup = null; root = null; }

export function initInk() {
  const sync = () => (isDark() ? mount() : unmount());
  sync();
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", sync);
}
