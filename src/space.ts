/* Dark mode only: deep space. The page is black and the scenes (nebula, planet, planets and clouds, black hole) are far away, like the stars:
   they stay in the view while the cards scroll past in front. As you move down the page each scene fades up out of the black behind the
   section it belongs to and fades back out into black as you leave it, drifting a little against the scroll so it never feels pinned.
   The black hole sits behind the "Real tools" heading. Only opacity and transforms change. With reduced motion the scenes just cross-fade.
   Light mode never sees any of it. */

const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "dark";
const docY = (el: Element | null, fallback: number) => {
  if (!el) return fallback;
  const r = el.getBoundingClientRect();
  return r.top + scrollY + r.height / 2;
};

const SCENES = [
  { name: "nebula", at: () => 470 },
  { name: "giant", at: (h: number) => docY(document.querySelector(".g-head"), h * 0.16) + 700 },
  { name: "worlds", at: (h: number) => docY(document.querySelectorAll(".g-head")[2] ?? null, h * 0.46) },
  { name: "hole", at: (h: number) => docY(document.getElementById("show-h"), h * 0.79) },
];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const sceneW = () => Math.min(Math.max(innerWidth * 1.12, 900), 2000);
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

let stop: (() => void) | null = null;

function mount() {
  if (stop) return;
  document.documentElement.setAttribute("data-space", "");
  const el = document.createElement("div");
  el.id = "space";
  el.setAttribute("aria-hidden", "true");
  const sky = document.createElement("div");
  sky.className = "sky";
  const still = document.createElement("i");
  still.className = "st";
  sky.append(still);
  for (let i = 0; i < 34; i++) {
    const d = document.createElement("i");
    d.className = "tw";
    d.style.left = (Math.random() * 100).toFixed(1) + "%";
    d.style.top = (Math.random() * 100).toFixed(1) + "%";
    d.style.animationDuration = (3 + Math.random() * 6).toFixed(1) + "s";
    d.style.animationDelay = (-Math.random() * 9).toFixed(1) + "s";
    sky.append(d);
  }
  const page = document.createElement("div");
  page.className = "scenes";
  const scenes = SCENES.map((s) => {
    const d = document.createElement("div");
    d.className = "sp";
    page.append(d);
    return { ...s, d, y: 0, loaded: false, on: false };
  });
  el.append(page, sky);
  document.body.prepend(el);

  const measure = () => {
    const h = document.documentElement.scrollHeight, w = sceneW();
    for (const s of scenes) { s.y = s.at(h); s.d.style.width = w + "px"; }
  };
  let raf = 0;
  const draw = () => {
    raf = 0;
    const mid = scrollY + innerHeight / 2;
    for (const s of scenes) {
      const d = (mid - s.y) / innerHeight;            // 0 when the section is centred
      const ad = Math.abs(d);
      if (ad > 1.2) { if (s.on) { s.on = false; s.d.classList.remove("on"); s.d.style.opacity = "0"; } continue; }
      if (!s.on) { s.on = true; s.d.classList.add("on"); }
      if (!s.loaded) { s.loaded = true; s.d.style.backgroundImage = `url(/space/${s.name}.webp?v=9)`; }
      s.d.style.opacity = (0.95 * (1 - sstep(0.25, 1.15, ad))).toFixed(2);
      s.d.style.transform = `translate3d(-50%, calc(-50% + ${reduced ? 0 : Math.round(-d * innerHeight * 0.16)}px), 0)`;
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

  stop = () => { clearTimeout(t); cancelAnimationFrame(raf); ro.disconnect(); removeEventListener("scroll", kick); removeEventListener("resize", onResize); el.remove(); document.documentElement.removeAttribute("data-space"); };
}

function unmount() { stop?.(); stop = null; }

export function initSpace() {
  const sync = () => (isDark() ? mount() : unmount());
  sync();
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", sync);
}
