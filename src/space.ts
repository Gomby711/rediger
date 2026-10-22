/* Dark mode only: scrolling the hub is flying through space. Four scenes lie ahead along the page; as you scroll toward one it
   grows out of the dark, passes you and zips off (it scales up and slides faster than the page), and a few stars streak by with
   the speed of your scroll. The scenes are baked to fade into black, so between them the page is black.
   Only transforms and opacity change, so it runs on the compositor. With reduced motion the scenes just travel with the page. */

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
    el.append(d);
    return { ...s, d, y: 0, loaded: false };
  });
  const cv = document.createElement("canvas");
  cv.className = "warp";
  if (!reduced) el.append(cv);
  document.body.prepend(el);
  const ctx = cv.getContext("2d")!;

  // Stars on a few depth planes. At rest they are faint dots; when you scroll they streak.
  const stars = Array.from({ length: 170 }, () => ({ x: Math.random(), y: Math.random(), z: 0.12 + Math.random() * 0.88, c: Math.random() }));
  let vw = innerWidth, vh = innerHeight, dpr = 1;
  const size = () => {
    vw = innerWidth; vh = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
    cv.style.width = vw + "px"; cv.style.height = vh + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  let docH = 0;
  const measure = () => {
    docH = document.documentElement.scrollHeight;
    const w = sceneW();
    for (const s of scenes) { s.y = s.anchor(docH); s.d.style.width = w + "px"; }
  };

  let last = scrollY, vel = 0, raf = 0;
  const draw = () => {
    raf = 0;
    const sy = scrollY, dy = sy - last; last = sy;
    vel += (dy - vel) * 0.28;
    const half = innerHeight / 2;
    for (const s of scenes) {
      const d = (sy + half - s.y) / innerHeight;
      const near = Math.abs(d) < 2.4;
      if (near && !s.loaded) { s.loaded = true; s.d.style.backgroundImage = `url(/space/${s.name}.webp)`; }
      if (!near) { s.d.style.opacity = "0"; continue; }
      let ty: number, sc: number, op: number;
      if (reduced) { ty = -d * innerHeight; sc = 1; op = 1 - sstep(1.0, 1.7, Math.abs(d)); }
      else {
        const past = Math.max(d, 0);
        ty = -d * innerHeight * 0.5 - past * past * innerHeight * 0.38;
        sc = d < 0 ? 0.55 + 0.45 * sstep(-1.6, 0, d) : 1 + 0.95 * Math.pow(past, 1.25);
        op = sstep(-1.7, -0.45, d) * (1 - sstep(0.35, 1.45, d));
      }
      s.d.style.opacity = op.toFixed(3);
      s.d.style.transform = `translate3d(-50%, calc(-50% + ${ty.toFixed(1)}px), 0) scale(${sc.toFixed(3)})`;
    }
    if (!reduced) {
      ctx.clearRect(0, 0, vw, vh);
      const v = Math.abs(vel), len = Math.min(v * 1.6, 160);
      for (const st of stars) {
        const x = st.x * vw;
        let y = ((st.y * vh - sy * st.z * 0.5) % vh + vh) % vh;
        const a = (0.16 + 0.34 * st.z) + Math.min(0.35, v / 90) * st.z;
        ctx.strokeStyle = st.c < 0.2 ? `rgba(255,214,170,${a})` : st.c < 0.5 ? `rgba(200,215,255,${a})` : `rgba(240,244,255,${a})`;
        ctx.lineWidth = 0.6 + st.z * 1.1; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + (vel > 0 ? 1 : -1) * len * st.z + 0.01); ctx.stroke();
      }
    }
    if (Math.abs(vel) > 0.15) raf = requestAnimationFrame(draw); else vel = 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(draw); };

  size(); measure(); draw();
  const onResize = () => { size(); measure(); kick(); };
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
