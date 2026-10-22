/* Dark mode only: deep space. The page is black. Four scenes (nebula, planet, planets and clouds, black hole) hang in it down the page,
   each fading all the way out into black, so between them there is only dark and stars. The scenes scroll exactly with the page (nothing
   zooms, slides or drifts), and the stars sit behind them like distant ones, steady in the view, twinkling slowly. The black hole is
   centred on the "Real tools" heading and the nebula sits behind the hero. Light mode never sees any of it. */

const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "dark";
const docY = (el: Element | null, fallback: number) => {
  if (!el) return fallback;
  const r = el.getBoundingClientRect();
  return r.top + scrollY + r.height / 2;
};

const SCENES = [
  { name: "nebula", at: () => 470 },
  { name: "giant", at: (h: number) => docY(document.querySelector(".g-head"), h * 0.16) + 760 },
  { name: "worlds", at: (h: number) => docY(document.querySelectorAll(".g-head")[2] ?? null, h * 0.46) },
  { name: "hole", at: (h: number) => docY(document.getElementById("show-h"), h * 0.79) },
];
const sceneW = () => Math.min(Math.max(innerWidth * 1.25, 960), 2400);
const sceneH = () => (sceneW() * 1141) / 2000;

let stop: (() => void) | null = null;

function mount() {
  if (stop) return;
  document.documentElement.setAttribute("data-space", "");
  const el = document.createElement("div");
  el.id = "space";
  el.setAttribute("aria-hidden", "true");
  const sky = document.createElement("div");
  sky.className = "sky";
  ["a", "b", "c"].forEach((k) => { const s = document.createElement("i"); s.className = "st st-" + k; sky.append(s); });
  const page = document.createElement("div");
  page.className = "scenes";
  const scenes = SCENES.map((s) => {
    const d = document.createElement("div");
    d.className = "sp";
    page.append(d);
    return { ...s, d, y: 0, loaded: false };
  });
  el.append(sky, page);
  document.body.prepend(el);

  const place = () => {
    page.style.height = "0px";
    const h = document.documentElement.scrollHeight;
    page.style.height = h + "px";
    const w = sceneW(), ph = sceneH();
    let prev = -1e9;
    for (const s of scenes) {
      // Keep a stretch of plain black between neighbouring scenes.
      let y = s.at(h);
      y = Math.max(y, prev + ph * 0.92);
      prev = y;
      s.d.style.width = w + "px";
      s.d.style.top = Math.round(y - ph / 2) + "px";
    }
  };
  place();
  const ro = new ResizeObserver(place);
  ro.observe(document.body);
  addEventListener("resize", place);
  const t = setTimeout(place, 1200);
  // Each scene loads as it nears the viewport.
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      const s = scenes.find((x) => x.d === e.target)!;
      if (e.isIntersecting && !s.loaded) { s.loaded = true; s.d.style.backgroundImage = `url(/space/${s.name}.webp?v=4)`; io.unobserve(s.d); }
    }
  }, { rootMargin: "900px 0px" });
  scenes.forEach((s) => io.observe(s.d));

  stop = () => { clearTimeout(t); ro.disconnect(); io.disconnect(); removeEventListener("resize", place); el.remove(); document.documentElement.removeAttribute("data-space"); };
}

function unmount() { stop?.(); stop = null; }

export function initSpace() {
  const sync = () => (isDark() ? mount() : unmount());
  sync();
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", sync);
}
