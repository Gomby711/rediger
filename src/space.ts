/* Dark mode only: the hub is one long poster wall of space, and scrolling is moving down it. Four scenes (nebula, planet, planets and
   clouds, black hole) are stacked end to end and blended into each other into a single tall image, then repeated down the page, with
   the second run of each mirrored. The wall scrolls exactly with the page: nothing zooms, slides or drifts. It is scaled so the black
   hole lands behind the "Real tools" heading, and the nebula sits behind the hero. Light mode never sees any of it. */

const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")) === "dark";

// The baked tile: 1800 x 5416 px, eight panels 676 px apart. Panel 0 (nebula) is centred at 513 and the black hole (panel 7) at 5245.
const TILE_W = 1800, TILE_H = 5416, NEBULA_Y = 513, HOLE_Y = 5245;

let stop: (() => void) | null = null;

function mount() {
  if (stop) return;
  document.documentElement.setAttribute("data-space", "");
  const el = document.createElement("div");
  el.id = "space";
  el.setAttribute("aria-hidden", "true");
  const wall = document.createElement("div");
  wall.className = "wall";
  el.append(wall);
  document.body.prepend(el);

  const place = () => {
    el.style.height = "0px";
    const h = document.documentElement.scrollHeight;
    el.style.height = h + "px";
    const vw = innerWidth;
    // Scale the wall so the black hole sits behind the showcase heading, within sensible limits for the screen width.
    const t = document.getElementById("show-h");
    const heading = t ? t.getBoundingClientRect().top + scrollY + t.getBoundingClientRect().height / 2 : h * 0.79;
    const want = ((heading - 480) / (HOLE_Y - NEBULA_Y)) * TILE_W;
    const w = Math.round(Math.min(Math.max(want, Math.max(vw * 1.12, 960)), Math.max(vw * 1.5, 1400)));
    const s = w / TILE_W;
    wall.style.backgroundSize = `${w}px ${Math.round(TILE_H * s)}px`;
    wall.style.backgroundPosition = `50% ${Math.round(480 - NEBULA_Y * s)}px`;
  };
  place();
  const ro = new ResizeObserver(place);
  ro.observe(document.body);
  addEventListener("resize", place);
  const t1 = setTimeout(place, 1200);
  // The picture is large, so it waits until the page has settled.
  const load = () => { wall.style.backgroundImage = "url(/space/wall.webp)"; };
  const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => number }).requestIdleCallback;
  const t2 = idle ? idle(load) : setTimeout(load, 300);

  stop = () => { clearTimeout(t1); if (!idle) clearTimeout(t2 as number); ro.disconnect(); removeEventListener("resize", place); el.remove(); document.documentElement.removeAttribute("data-space"); };
}

function unmount() { stop?.(); stop = null; }

export function initSpace() {
  const sync = () => (isDark() ? mount() : unmount());
  sync();
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", sync);
}
