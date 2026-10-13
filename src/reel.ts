// A curved reel: one row of screens streams right to left around the inside of a cylinder. The centre faces you
// flat, the ends bend toward you, and both ends fade into the page. Adapted from the Tilted Grid hero pattern.
//
// A box can't bend, so each tile is cut into vertical strips, each a flat facet of the cylinder showing its share of
// the image. The strips sit still inside their tile, each turned its own few degrees round the cylinder's axis, and
// the tile (preserve-3d) is what moves: one rotateY carries the whole tile along the arc, so its strips never drift
// apart. Only a tile's delay differs, which sets where on the arc it sits. Motion is transform-only, on the
// compositor; the fade is a static mask. A tile takes its next image each time it wraps, out of sight.

const SLICES = 16; // strips per tile
const CAMERA = 1.6; // camera distance as a multiple of the cylinder's radius
const MAX_WIDTH = 55; // a tile is never wider than this share of the frame

/** Cylinder radius, as a share of the frame's width, that puts the frame's edge `bend` radians round the arc. */
const arc = (bend: number) => (CAMERA - 1 + Math.cos(bend)) / (2 * CAMERA * Math.sin(bend));

function measure(width: number, height: number, tile: number, aspect: number, gap: number, bend: number) {
  const h = Math.min((tile / 100) * height, ((MAX_WIDTH / 100) * width) / aspect);
  const radius = width * arc(bend);
  if (!(h > 0) || !(radius > 0)) return { columns: 2, sweep: 0, unit: 0, limit: 0 };
  const deg = (rad: number) => (rad * 180) / Math.PI;
  const unit = deg(h / radius);
  const pitch = (aspect + gap / 100) * unit;
  const limit = deg(bend) + (aspect * unit) / 2;
  const columns = Math.min(60, Math.max(2, Math.ceil((2 * limit) / pitch)));
  const round = (n: number) => +n.toFixed(4);
  const sweep = round((columns * pitch) / 2);
  return { columns, sweep, unit: round(unit), limit: round(Math.min(sweep, limit)) };
}

export interface ReelOptions {
  /** Seconds for the row to advance by one tile. */ speed?: number;
  /** Tile height as a percentage of the frame's height. */ tileHeight?: number;
  /** Tile width divided by height. */ aspectRatio?: number;
  /** Gap between tiles as a percentage of a tile's height. */ gap?: number;
  /** Vertical centre of the row, as a percentage of the frame's height. */ axis?: number;
  /** How far the row has bent round by the frame's edge, in degrees (5 to 85). */ curve?: number;
  /** Width of the fade at each end, as a percentage of the frame's width. */ fade?: number;
  reduced?: boolean;
}

let seq = 0;

/** Builds the reel inside `host` (which must have a size) and returns a function that removes it. */
export function curvedReel(host: HTMLElement, images: string[], o: ReelOptions = {}) {
  const speed = o.speed ?? 4, tileHeight = o.tileHeight ?? 26, aspect = o.aspectRatio ?? 16 / 9, gap = o.gap ?? 6;
  const axis = o.axis ?? 56, fade = o.fade ?? 12;
  const bend = (Math.min(85, Math.max(5, o.curve ?? 80)) * Math.PI) / 180;
  const id = `reel${++seq}`;
  host.style.containerType = "size";
  host.classList.add("reel");

  const band = document.createElement("div");
  band.className = "reel-band"; band.setAttribute("aria-hidden", "true");
  const r = 100 * arc(bend);
  const radius = `${+r.toFixed(3)}cqw`;
  const mask = `linear-gradient(90deg,transparent,#000 ${fade}%,#000 ${100 - fade}%,transparent)`;
  Object.assign(band.style, { perspective: `${+(r * CAMERA).toFixed(3)}cqw`, perspectiveOrigin: `50% ${axis}%`, maskImage: mask, webkitMaskImage: mask, opacity: "0" });
  const style = document.createElement("style");
  host.append(style, band);

  // Every length is a multiple of the tile's height, which follows the frame's height until MAX_WIDTH caps it.
  const u = (n: number) => `calc(${+n.toFixed(4)} * min(${tileHeight}cqh, ${+(MAX_WIDTH / aspect).toFixed(4)}cqw))`;
  const turn = (deg: number) => `translateZ(${radius}) rotateY(${+deg.toFixed(4)}deg) translateZ(-${radius})`;
  const share = aspect / SLICES;

  // Fetch every image up front; a tile picks up its next one just before it comes back into view.
  for (const src of images) new Image().src = src;

  let last = "";
  const build = (width: number, height: number) => {
    const m = measure(width, height, tileHeight, aspect, gap, bend);
    const key = `${m.columns}|${m.sweep}|${m.unit}`;
    if (key === last) return;
    last = key;
    const { columns, sweep, unit, limit } = m;
    const hide = +(((sweep - limit) / (2 * sweep || 1)) * 100).toFixed(4);
    const duration = columns * speed;
    // Beyond `limit` a tile is wholly off-screen, so it is hidden there, which is where it wraps.
    style.textContent = `@keyframes ${id}{from{transform:${turn(-sweep)}}to{transform:${turn(sweep)}}` +
      `0%,${hide}%,${100 - hide}%,100%{visibility:hidden}${hide + 0.001}%,${100 - hide - 0.001}%{visibility:visible}}`;
    band.replaceChildren();
    for (let t = 0; t < columns; t++) {
      const first = columns - 1 - t; // tiles numbered in the order they come on
      const tile = document.createElement("div");
      tile.className = "reel-tile";
      Object.assign(tile.style, {
        left: `calc(50% - ${u(aspect / 2)})`, top: `calc(${axis}% - ${u(0.5)})`, width: u(aspect), height: u(1),
        animation: `${id} ${duration}s linear ${-t * speed}s infinite`, animationPlayState: o.reduced ? "paused" : "running",
      });
      const imgs: HTMLImageElement[] = [];
      const pick = (n: number) => images[n % Math.max(images.length, 1)];
      for (let k = 0; k < SLICES; k++) {
        const strip = document.createElement("div");
        strip.className = `reel-strip${k === 0 ? " l" : ""}${k === SLICES - 1 ? " r" : ""}`;
        Object.assign(strip.style, {
          left: u((aspect - share) / 2),
          // A pixel wider than its share, so neighbouring facets overlap and no hairline opens between them.
          width: k === SLICES - 1 ? u(share) : `calc(${u(share)} + 1px)`, height: u(1),
          transform: turn((aspect / 2 - (k + 0.5) * share) * unit),
        });
        const img = document.createElement("img");
        img.src = pick(first); img.alt = ""; img.draggable = false; img.decoding = "async";
        Object.assign(img.style, { left: u(-k * share), width: u(aspect), height: u(1) });
        strip.appendChild(img); tile.appendChild(strip); imgs.push(img);
      }
      // Each wrap happens out of sight; the tile then shows the next image in the run.
      tile.addEventListener("animationiteration", (e) => {
        const lap = Math.round(e.elapsedTime / duration);
        const src = pick(lap * columns + first);
        for (const im of imgs) if (im.getAttribute("src") !== src) im.src = src;
      });
      band.appendChild(tile);
    }
    band.style.opacity = "1";
  };

  const ro = new ResizeObserver(([e]) => build(e.contentRect.width, e.contentRect.height));
  ro.observe(host);
  return () => { ro.disconnect(); style.remove(); band.remove(); };
}
