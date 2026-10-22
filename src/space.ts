/* Dark mode only: four space scenes sit down the page and fade into the page's own black, so between them it is black. They scroll with
   the page, a little slower than the content (a gentle sense of depth), and each drifts very slowly on its own so none is ever a frozen
   picture. Nothing zooms. Only transforms and opacity change, so it runs on the compositor; with reduced motion they move with the page and stay still. */

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "dark";
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const docY = (el: Element | null, fallback: number) => (el ? el.getBoundingClientRect().top + scrollY + el.getBoundingClientRect().height / 2 : fallback);

const SCENES = [
  { name: "nebula", anchor: () => innerHeight * 0.5 },
  { name: "giant", anchor: (h: number) => docY(document.querySelector(".g-head"), h * 0.16) + 380 },
  { name: "worlds", anchor: (h: number) => docY(document.querySelectorAll(".g-head")[2] ?? null, h * 0.46) },
  { name: "hole", anchor: (h: number) => docY(document.getElementById("show-h"), h * 0.79) },
];
const sceneW = () => Math.min(Math.max(innerWidth * 1.3, 960), 2400);

let stop: (() => void) | null = null;

function mount() {
  if (stop) return;
  document.documentElement.setAttribute("data-space", "");
  const el = document.createElement("div");
  el.id = "space";
  el.setAttribute("aria-hidden", "true");
  const scenes = SCENES.map((s) => {
    const d = document.createElement("div");
    d.className = "sp";
    const inner = document.createElement("div");
    inner.className = "in";
    d.append(inner);
    el.append(d);
    return { ...s, d, inner, y: 0, loaded: false };
  });
  document.body.prepend(el);

  let docH = 0;
  const measure = () => {
    docH = document.documentElement.scrollHeight;
    const w = sceneW();
    for (const s of scenes) { s.y = s.anchor(docH); s.d.style.width = w + "px"; }
  };

  let raf = 0;
  const draw = () => {
    raf = 0;
    const sy = scrollY, half = innerHeight / 2;
    for (const s of scenes) {
      const d = (sy + half - s.y) / innerHeight;
      if (Math.abs(d) > 2.2) { s.d.style.opacity = "0"; continue; }
      if (!s.loaded) { s.loaded = true; s.inner.style.backgroundImage = `url(/space/${s.name}.webp)`; }
      const ty = -d * innerHeight * (reduced ? 1 : 0.82);
      s.d.style.opacity = (1 - sstep(1.5, 2.1, Math.abs(d))).toFixed(3);
      s.d.style.transform = `translate3d(-50%, calc(-50% + ${ty.toFixed(1)}px), 0)`;
    }
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(draw); };

  measure(); draw();
  const onResize = () => { measure(); kick(); };
  const ro = new ResizeObserver(() => { measure(); kick(); });
  ro.observe(document.body);
  addEventListener("scroll", kick, { passive: true });
  addEventListener("resize", onResize);
  const t = setTimeout(() => { measure(); kick(); }, 1200);

  stop = () => {
    clearTimeout(t); cancelAnimationFrame(raf); ro.disconnect();
    removeEventListener("scroll", kick); removeEventListener("resize", onResize);
    el.remove(); document.documentElement.removeAttribute("data-space");
  };
}

function unmount() { stop?.(); stop = null; }

export function initSpace() {
  const sync = () => (isDark() ? mount() : unmount());
  sync();
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", sync);
}
