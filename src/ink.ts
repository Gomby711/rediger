import { gsap } from "gsap";

/* Dark mode only: soft watercolour washes behind the page and a few ink splatters that land as they scroll into view, then drip very slowly.
   Everything is drawn once as vector art. Only transforms and a few thin drip lines move, so it stays light on low-end screens. */

const NS = "http://www.w3.org/2000/svg";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "dark";

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

interface Splat { x: number; y: number; r: number; color: string; op: number; drips: number; narrow?: boolean }
// x is a share of the page width, y a share of the page height (or pixels from the top when 1 or more). They sit in the margins, clear of the app grid and the text.
const SPLATS: Splat[] = [
  { x: 0.972, y: 118, r: 18, color: "#3aa0a8", op: 0.46, drips: 2 },
  { x: 0.03, y: 660, r: 26, color: "#e08a4a", op: 0.5, drips: 2 },
  { x: 0.975, y: 0.2, r: 32, color: "#b36bd0", op: 0.34, drips: 3, narrow: true },
  { x: 0.025, y: 0.38, r: 30, color: "#f0e4d4", op: 0.17, drips: 1, narrow: true },
  { x: 0.97, y: 0.56, r: 24, color: "#d9a441", op: 0.4, drips: 2 },
  { x: 0.03, y: 0.74, r: 28, color: "#3aa0a8", op: 0.4, drips: 3, narrow: true },
  { x: 0.975, y: 0.92, r: 24, color: "#e08a4a", op: 0.44, drips: 2 },
];
const WASHES = [
  { x: 0.02, y: 0.1, w: 620, h: 460, color: "#8f3d2a", op: 0.2 },
  { x: 0.98, y: 0.16, w: 640, h: 440, color: "#1f5f6b", op: 0.22 },
  { x: 0.96, y: 0.62, w: 700, h: 480, color: "#5b2a6e", op: 0.18 },
  { x: 0.04, y: 0.86, w: 620, h: 440, color: "#a8741f", op: 0.16 },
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
<filter id="ink-wc" x="-25%" y="-25%" width="150%" height="150%"><feTurbulence type="fractalNoise" baseFrequency=".009" numOctaves="4" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="150"/><feGaussianBlur stdDeviation="22"/></filter>
<filter id="ink-edge" x="-40%" y="-40%" width="180%" height="180%"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="16"/></filter>`;
  return s;
}

function wash(w: (typeof WASHES)[number]): HTMLDivElement {
  const box = document.createElement("div");
  box.className = "ink-wash";
  box.style.cssText = `left:${w.x * 100}%;width:${w.w}px;height:${w.h}px;margin:${-w.h / 2}px 0 0 ${-w.w / 2}px`;
  const s = el("svg", { width: w.w, height: w.h, viewBox: `0 0 ${w.w} ${w.h}` });
  s.append(
    el("ellipse", { cx: w.w / 2, cy: w.h / 2, rx: w.w * 0.34, ry: w.h * 0.32, fill: w.color, opacity: w.op, filter: "url(#ink-wc)" }),
    el("ellipse", { cx: w.w * 0.58, cy: w.h * 0.56, rx: w.w * 0.2, ry: w.h * 0.18, fill: w.color, opacity: w.op * 0.9, filter: "url(#ink-wc)" }),
  );
  box.append(s);
  return box;
}

function splat(p: Splat) {
  const R = p.r, half = R * 4.2, box = document.createElement("div");
  box.className = "ink-splat" + (p.narrow ? " ink-wide" : "");
  box.style.cssText = `left:${p.x * 100}%;width:${half * 2}px;height:${half * 2}px;margin:0 0 0 ${-half}px`;
  const s = el("svg", { width: half * 2, height: half * 2, viewBox: `${-half} ${-half} ${half * 2} ${half * 2}` });
  const core = el("g", { fill: p.color, opacity: p.op, filter: "url(#ink-edge)" });
  core.append(el("circle", { cx: 0, cy: 0, r: R }));
  for (let i = 0; i < 5; i++) {
    const a = rnd() * 6.28, d = R * (0.55 + rnd() * 0.5);
    core.append(el("circle", { cx: Math.cos(a) * d, cy: Math.sin(a) * d, r: R * (0.25 + rnd() * 0.3) }));
  }
  for (let i = 0; i < 7; i++) {
    const a = rnd() * 6.28, d2 = R * (1.5 + rnd() * 1.4);
    core.append(el("path", { d: `M${Math.cos(a) * R * 0.8} ${Math.sin(a) * R * 0.8}L${Math.cos(a + 0.06) * d2} ${Math.sin(a + 0.06) * d2}L${Math.cos(a - 0.06) * d2} ${Math.sin(a - 0.06) * d2}Z`, stroke: p.color, "stroke-width": 2, "stroke-linejoin": "round" }));
  }
  const spray = el("g", { fill: p.color, opacity: p.op * 0.9, class: "ink-spray" });
  for (let i = 0; i < 22; i++) {
    const a = rnd() * 6.28, d = R * (1.3 + rnd() * 2.5);
    spray.append(el("circle", { cx: Math.cos(a) * d, cy: Math.sin(a) * d, r: 1 + rnd() * R * 0.08 }));
  }
  // Drips: a thin line that lengthens by a few pixels a minute, with a bead at its tip.
  const drips = el("g", { class: "ink-drips", fill: p.color, stroke: p.color, opacity: p.op });
  for (let i = 0; i < p.drips; i++) {
    const x = (i - (p.drips - 1) / 2) * R * 0.7 + (rnd() - 0.5) * R * 0.3, w = 2 + rnd() * 2.2;
    drips.append(el("line", { x1: x, y1: R * 0.3, x2: x, y2: R * 0.3 + 2, "stroke-width": w, "stroke-linecap": "round", "data-max": 50 + rnd() * 90 }), el("circle", { cx: x, cy: R * 0.3 + 2, r: w * 0.85, stroke: "none" }));
  }
  s.append(core, spray, drips);
  box.append(s);
  return { box, core, spray, drips, y: p.y };
}

let root: HTMLDivElement | null = null;
let cleanup: (() => void) | null = null;

function mount() {
  if (root) return;
  seed = 11;
  const host = document.createElement("div");
  host.id = "ink";
  host.setAttribute("aria-hidden", "true");
  const washLayer = document.createElement("div");
  washLayer.className = "ink-washes";
  const washes = WASHES.map(wash);
  washLayer.append(...washes);
  const pageLayer = document.createElement("div");
  pageLayer.className = "ink-page";
  const splats = SPLATS.map(splat);
  pageLayer.append(...splats.map((s) => s.box));
  host.append(defs(), washLayer, pageLayer);
  document.body.prepend(host);
  root = host;

  const place = () => {
    pageLayer.style.height = "0px";
    const h = document.documentElement.scrollHeight;
    pageLayer.style.height = h + "px";
    splats.forEach((s) => { s.box.style.top = (s.y >= 1 ? s.y : s.y * h) + "px"; });
    washes.forEach((w, i) => { w.style.top = WASHES[i].y * innerHeight + "px"; });
  };
  place();
  const ro = new ResizeObserver(place);
  ro.observe(document.body);
  addEventListener("resize", place);

  const tweens: gsap.core.Animation[] = [];
  const ios: IntersectionObserver[] = [];

  // Splatters land as they scroll into view, then the drips start their slow descent.
  splats.forEach((s) => {
    const drips = [...s.drips.querySelectorAll("line")];
    const grow = () => drips.forEach((ln, i) => {
      const bead = ln.nextElementSibling as SVGCircleElement, max = +ln.dataset.max!, y0 = parseFloat(ln.getAttribute("y1")!);
      const o = { v: 0 };
      tweens.push(gsap.to(o, { v: max, duration: reduced ? 0 : 70 + i * 25, delay: 3 + i * 4, ease: "power2.out", onUpdate: () => { ln.setAttribute("y2", String(y0 + 2 + o.v)); bead.setAttribute("cy", String(y0 + 2 + o.v)); } }));
    });
    if (reduced) { grow(); return; }
    gsap.set([s.core, s.spray], { opacity: 0 });
    gsap.set(s.drips, { opacity: 0 });
    const io = new IntersectionObserver(([e], o) => {
      if (!e.isIntersecting) return;
      o.disconnect();
      const op = +s.core.getAttribute("opacity")!;
      const tl = gsap.timeline();
      tl.fromTo(s.core, { scale: 0.2, opacity: 0, svgOrigin: "0 0" }, { scale: 1, opacity: op, duration: 0.7, ease: "back.out(1.7)" })
        .fromTo(s.spray, { scale: 0.3, opacity: 0, svgOrigin: "0 0" }, { scale: 1, opacity: op * 0.9, duration: 1.1, ease: "expo.out" }, 0.08)
        .to(s.drips, { opacity: op, duration: 0.6 }, 0.7);
      tweens.push(tl);
      grow();
    }, { threshold: 0.2 });
    io.observe(s.box);
    ios.push(io);
  });

  // The washes drift on their own and slide a little more slowly than the page as it scrolls.
  const wq = washes.map((w) => gsap.quickSetter(w, "y", "px"));
  const onScroll = () => washes.forEach((_, i) => wq[i](-scrollY * (0.05 + i * 0.03)));
  if (!reduced) {
    addEventListener("scroll", onScroll, { passive: true });
    washes.forEach((w, i) => tweens.push(gsap.to(w.firstElementChild, { x: (i % 2 ? -1 : 1) * 26, y: (i % 2 ? 1 : -1) * 18, duration: 26 + i * 7, ease: "sine.inOut", yoyo: true, repeat: -1 })));
    onScroll();
  }

  cleanup = () => {
    removeEventListener("resize", place);
    removeEventListener("scroll", onScroll);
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
