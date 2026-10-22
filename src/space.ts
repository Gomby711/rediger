/* Dark mode only: four space scenes sit behind the hub and fade into the page's own black, so the page is black with a few scenes in it.
   The fade is baked into the image files (with dither, so there is no banding or hard edge on low-resolution screens); this file only
   places them down the page and loads each as it nears the viewport. Light mode never sees any of it. */

const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "dark";

const SCENES = [
  { name: "nebula", at: () => -0.05 * sceneH() },
  { name: "giant", at: (h: number) => h * 0.2 },
  { name: "worlds", at: (h: number) => h * 0.46 },
  // The black hole is centred on the showcase heading.
  { name: "hole", at: (h: number) => {
    const t = document.getElementById("show-h");
    if (!t) return h * 0.79;
    const r = t.getBoundingClientRect();
    return r.top + scrollY + r.height / 2 - 30 - sceneH() / 2;
  } },
];
const sceneW = () => Math.min(Math.max(innerWidth * 1.3, 960), 2400);
const sceneH = () => sceneW() * 1141 / 2000;

let host: HTMLDivElement | null = null;
let stop: (() => void) | null = null;

function mount() {
  if (host) return;
  document.documentElement.setAttribute("data-space", "");
  const el = document.createElement("div");
  el.id = "space";
  el.setAttribute("aria-hidden", "true");
  const scenes = SCENES.map((s) => {
    const d = document.createElement("div");
    d.className = "sp";
    el.append(d);
    return { ...s, d, loaded: false };
  });
  document.body.prepend(el);
  host = el;

  const place = () => {
    el.style.height = "0px";
    const h = document.documentElement.scrollHeight;
    el.style.height = h + "px";
    const w = sceneW();
    for (const s of scenes) { s.d.style.width = w + "px"; s.d.style.top = s.at(h) + "px"; }
  };
  place();
  const ro = new ResizeObserver(place);
  ro.observe(document.body);
  addEventListener("resize", place);

  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      const s = scenes.find((x) => x.d === e.target)!;
      if (e.isIntersecting && !s.loaded) { s.loaded = true; s.d.style.backgroundImage = `url(/space/${s.name}.webp)`; io.unobserve(s.d); }
    }
  }, { rootMargin: "700px 0px" });
  scenes.forEach((s) => io.observe(s.d));
  // The showcase heading can move once fonts and images settle.
  const t = setTimeout(place, 1200);

  stop = () => { clearTimeout(t); ro.disconnect(); io.disconnect(); removeEventListener("resize", place); el.remove(); document.documentElement.removeAttribute("data-space"); };
}

function unmount() { stop?.(); stop = null; host = null; }

export function initSpace() {
  const sync = () => (isDark() ? mount() : unmount());
  sync();
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", sync);
}
