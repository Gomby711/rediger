import { formatBytes, getLifetimeSaved, getSessionSaved, onTallyChange, tweenBytes, type Attempt } from "./stats";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Confetti burst ---------- */

export function launchConfetti(origin: HTMLElement) {
  if (reduced()) return;
  const canvas = document.createElement("canvas");
  canvas.className = "confetti-canvas";
  canvas.width = document.documentElement.clientWidth;
  canvas.height = document.documentElement.clientHeight;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  const rect = origin.getBoundingClientRect();
  const ox = rect.left + rect.width / 2;
  const oy = rect.top + rect.height / 2;
  const colors = ["#12a4c4", "#4cc6e0", "#ffffff", "#5cf29a", "#0c7f99", "#cdeef6"];
  const particles = Array.from({ length: 80 }, () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = 3 + Math.random() * 6;
    return {
      x: ox,
      y: oy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      size: 3 + Math.random() * 5,
      life: 1,
      decay: 0.012 + Math.random() * 0.01,
      rot: Math.random() * Math.PI * 2,
      rotV: (Math.random() - 0.5) * 0.2,
    };
  });
  const start = performance.now();
  const dur = 1200;
  function draw(now: number) {
    const elapsed = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    for (const p of particles) {
      if (p.life <= 0) continue;
      alive = true;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.18;
      p.life -= p.decay;
      p.rot += p.rotV;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.5);
      ctx.restore();
    }
    if (alive && elapsed < dur) {
      requestAnimationFrame(draw);
    } else {
      canvas.remove();
    }
  }
  requestAnimationFrame(draw);
}

/* ---------- 1. Crush loader (replaces the spinner) ---------- */

export interface Crush {
  start(originalBytes: number): void;
  finish(finalBytes: number): Promise<void>;
  hide(): void;
}

export function mountCrush(parent: HTMLElement): Crush {
  const el = document.createElement("div");
  el.className = "crush";
  el.innerHTML = `
    <div class="crush-plate crush-top"></div>
    <div class="crush-core">
      <div class="crush-file"><span class="crush-file-fold"></span></div>
      <div class="crush-size" id="crush-size">—</div>
      <div class="crush-caption">compressing</div>
    </div>
    <div class="crush-plate crush-bottom"></div>
  `;
  parent.appendChild(el);
  const sizeEl = el.querySelector<HTMLElement>("#crush-size")!;
  let orig = 0;
  return {
    start(originalBytes) {
      orig = originalBytes;
      sizeEl.textContent = formatBytes(orig);
      el.classList.remove("done");
      el.classList.add("visible", "running");
    },
    async finish(finalBytes) {
      if (!el.classList.contains("visible")) return;
      el.classList.remove("running");
      el.classList.add("done");
      el.querySelector<HTMLElement>(".crush-caption")!.textContent = "done";
      if (!reduced()) tweenBytes(sizeEl, orig, finalBytes, 650);
      else sizeEl.textContent = formatBytes(finalBytes);
      await new Promise((r) => setTimeout(r, reduced() ? 60 : 800));
      el.classList.remove("visible", "done");
      el.querySelector<HTMLElement>(".crush-caption")!.textContent = "compressing";
    },
    hide() {
      el.classList.remove("visible", "running", "done");
    },
  };
}

/* ---------- 2. Pixel dissolve: blocky → sharp reveal on each new result ---------- */

export async function pixelResolve(canvas: HTMLCanvasElement, source: CanvasImageSource, w: number, h: number) {
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  if (reduced()) {
    ctx.drawImage(source, 0, 0, w, h);
    return;
  }
  const tmp = document.createElement("canvas");
  for (const block of [40, 22, 11, 5, 2]) {
    tmp.width = Math.max(1, Math.round(w / block));
    tmp.height = Math.max(1, Math.round(h / block));
    tmp.getContext("2d")!.drawImage(source, 0, 0, tmp.width, tmp.height);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(tmp, 0, 0, w, h);
    await new Promise((r) => setTimeout(r, 55));
  }
  ctx.imageSmoothingEnabled = true;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
}

/* ---------- 3. Film-strip encode animation (video) ---------- */

export interface Filmstrip {
  el: HTMLElement;
  show(): void;
  update(fraction: number): void;
  hide(): void;
}

const CELLS = 16;

export async function captureThumbs(url: string, duration: number): Promise<string[]> {
  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  v.src = url;
  await new Promise<void>((res) => {
    v.onloadeddata = () => res();
    v.onerror = () => res();
  });
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = Math.max(24, Math.round((96 * (v.videoHeight || 9)) / (v.videoWidth || 16)));
  const ctx = canvas.getContext("2d")!;
  const out: string[] = [];
  for (let i = 0; i < CELLS; i++) {
    try {
      v.currentTime = Math.min(duration - 0.05, ((i + 0.5) / CELLS) * duration);
      await new Promise<void>((res) => {
        const t = setTimeout(res, 800);
        v.onseeked = () => {
          clearTimeout(t);
          res();
        };
      });
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
      out.push(canvas.toDataURL("image/jpeg", 0.6));
    } catch {
      out.push("");
    }
  }
  v.removeAttribute("src");
  v.load();
  return out;
}

export function mountFilmstrip(parent: HTMLElement, thumbs: string[]): Filmstrip {
  const el = document.createElement("div");
  el.className = "filmstrip";
  el.innerHTML = `
    <div class="filmstrip-track">
      ${Array.from({ length: CELLS }, (_, i) => `<div class="film-cell" style="${thumbs[i] ? `background-image:url(${thumbs[i]})` : ""}"><i></i></div>`).join("")}
    </div>
    <div class="filmstrip-label">Encoding frames</div>
  `;
  parent.appendChild(el);
  const cells = Array.from(el.querySelectorAll<HTMLElement>(".film-cell"));
  return {
    el,
    show() {
      cells.forEach((c) => c.classList.remove("crushed", "active"));
      el.classList.add("visible");
    },
    update(p) {
      const done = Math.floor(p * CELLS);
      cells.forEach((c, i) => {
        c.classList.toggle("crushed", i < done);
        c.classList.toggle("active", i === done);
      });
    },
    hide() {
      el.classList.remove("visible");
    },
  };
}

/* ---------- 4. Liquid gauge on the download button ---------- */

export function setGauge(btn: HTMLElement, pctSaved: number) {
  btn.style.setProperty("--fill", `${Math.max(6, Math.min(96, pctSaved))}%`);
  btn.classList.add("has-gauge");
  btn.classList.remove("gauge-pop");
  void btn.offsetWidth;
  btn.classList.add("gauge-pop");
}

/* ---------- 9. Ratio-reactive aurora background ---------- */

export function mountAura(parent: HTMLElement) {
  const aura = document.createElement("div");
  aura.className = "aura";
  aura.innerHTML = `<i class="aura-a"></i><i class="aura-b"></i><i class="aura-c"></i>`;
  parent.prepend(aura);
  return {
    /** ratio 0..1 of bytes removed. Low savings glow cool/blue-violet; big savings burn brand pink. */
    set(ratio: number) {
      const r = Math.max(0, Math.min(1, ratio));
      aura.style.setProperty("--aura-hue", String(Math.round(185 + r * 40))); // 185° teal → 225° blue
      aura.style.setProperty("--aura-strength", String(0.25 + r * 0.55));
    },
  };
}

/* ---------- 6. Bytes-saved tally chip ---------- */

export function mountTally(parent: HTMLElement) {
  const chip = document.createElement("div");
  chip.className = "tally-chip";
  chip.title = "Total bytes saved";
  chip.innerHTML = `<span class="tally-dot"></span><span>Saved <b id="tally-session">0 B</b> this session</span><span class="tally-sep">·</span><span><b id="tally-life">0 B</b> all time</span>`;
  parent.appendChild(chip);
  const sessionEl = chip.querySelector<HTMLElement>("#tally-session")!;
  const lifeEl = chip.querySelector<HTMLElement>("#tally-life")!;
  let shownSession = getSessionSaved();
  let shownLife = getLifetimeSaved();
  sessionEl.textContent = formatBytes(shownSession);
  lifeEl.textContent = formatBytes(shownLife);
  const off = onTallyChange(() => {
    const s = getSessionSaved();
    const l = getLifetimeSaved();
    tweenBytes(sessionEl, shownSession, s);
    tweenBytes(lifeEl, shownLife, l);
    shownSession = s;
    shownLife = l;
    chip.classList.remove("bump");
    void chip.offsetWidth;
    chip.classList.add("bump");
  });
  return () => {
    off();
    chip.remove();
  };
}

/* ---------- B2: Pixel scatter enter / exit (features 1 & 30) ---------- */

export function pixelScatterIn(
  source: HTMLCanvasElement,
  onDone: () => void,
  targetRect?: { left: number; top: number; width: number; height: number },
): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { onDone(); return; }
  const W = document.documentElement.clientWidth;
  const H = document.documentElement.clientHeight;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  canvas.style.cssText = "position:fixed;inset:0;z-index:9998;pointer-events:none;width:100%;height:100%;";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  const cols = 20; const rows = 15;
  const tLeft = targetRect?.left ?? 0;
  const tTop = targetRect?.top ?? 0;
  const tW = targetRect?.width ?? W;
  const tH = targetRect?.height ?? H;
  const tw = tW / cols; const th = tH / rows;
  const srcW = source.width; const srcH = source.height;
  const tiles = Array.from({ length: cols * rows }, (_, i) => {
    const col = i % cols; const row = Math.floor(i / cols);
    const angle = Math.random() * Math.PI * 2;
    const dist = W * 0.5 + Math.random() * W * 0.7;
    const tx = tLeft + col * tw;
    const ty = tTop + row * th;
    return { tx, ty, sx: tx + Math.cos(angle) * dist, sy: ty + Math.sin(angle) * dist, col, row };
  });
  const start = performance.now(); const dur = 600;
  const ease = (t: number) => 1 - Math.pow(1 - t, 3);
  function draw(now: number) {
    const t = ease(Math.min(1, (now - start) / dur));
    ctx.clearRect(0, 0, W, H);
    for (const tile of tiles) {
      const x = tile.sx + (tile.tx - tile.sx) * t;
      const y = tile.sy + (tile.ty - tile.sy) * t;
      const srcX = Math.round((tile.col / cols) * srcW);
      const srcY = Math.round((tile.row / rows) * srcH);
      ctx.drawImage(source, srcX, srcY, Math.ceil(srcW / cols), Math.ceil(srcH / rows), x, y, tw, th);
    }
    if (t < 1) requestAnimationFrame(draw);
    else { canvas.remove(); onDone(); }
  }
  requestAnimationFrame(draw);
}

export function pixelScatterOut(
  source: HTMLCanvasElement,
  onDone: () => void,
  sourceRect?: { left: number; top: number; width: number; height: number },
): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { onDone(); return; }
  const W = document.documentElement.clientWidth; const H = document.documentElement.clientHeight;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  canvas.style.cssText = "position:fixed;inset:0;z-index:9998;pointer-events:none;width:100%;height:100%;";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  const cols = 20; const rows = 15;
  const sLeft = sourceRect?.left ?? 0;
  const sTop = sourceRect?.top ?? 0;
  const sW = sourceRect?.width ?? W;
  const sH = sourceRect?.height ?? H;
  const tw = sW / cols; const th = sH / rows;
  const srcW = source.width; const srcH = source.height;
  const tiles = Array.from({ length: cols * rows }, (_, i) => {
    const col = i % cols; const row = Math.floor(i / cols);
    const angle = Math.random() * Math.PI * 2;
    const dist = W * 0.5 + Math.random() * W * 0.7;
    const tx = sLeft + col * tw;
    const ty = sTop + row * th;
    return { tx, ty, ex: tx + Math.cos(angle) * dist, ey: ty + Math.sin(angle) * dist, col, row };
  });
  const start = performance.now(); const dur = 500;
  const ease = (t: number) => t * t * t;
  function draw(now: number) {
    const t = ease(Math.min(1, (now - start) / dur));
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = 1 - t;
    for (const tile of tiles) {
      const x = tile.tx + (tile.ex - tile.tx) * t;
      const y = tile.ty + (tile.ey - tile.ty) * t;
      const srcX = Math.round((tile.col / cols) * srcW);
      const srcY = Math.round((tile.row / rows) * srcH);
      ctx.drawImage(source, srcX, srcY, Math.ceil(srcW / cols), Math.ceil(srcH / rows), x, y, tw, th);
    }
    ctx.globalAlpha = 1;
    if (t < 1) requestAnimationFrame(draw);
    else { canvas.remove(); onDone(); }
  }
  requestAnimationFrame(draw);
}

/* ---------- 8. History chart / 19. timeline scrubber ---------- */

export function renderHistoryChart(container: HTMLElement, attempts: Attempt[], active: number, originalBytes: number, onPick: (i: number) => void) {
  if (attempts.length === 0) {
    container.innerHTML = `<div class="hist-empty">Every setting you try shows up here.</div>`;
    return;
  }
  const max = Math.max(originalBytes, ...attempts.map((a) => a.bytes));
  const best = Math.min(...attempts.map((a) => a.bytes));
  const maxMs = Math.max(1, ...attempts.map((a) => a.ms ?? 0));
  container.innerHTML = `
    <div class="hist-bars">
      ${attempts
        .map((a, i) => {
          const h = Math.max(6, Math.round((a.bytes / max) * 100));
          const speedH = a.ms ? Math.max(1, Math.round((a.ms / maxMs) * 4)) : 0;
          const speedBar = speedH > 0 ? `<span class="hist-bar-speed" style="height:${speedH}px" title="${a.ms}ms"></span>` : "";
          return `<button class="hist-bar ${i === active ? "active" : ""} ${a.bytes === best ? "best" : ""}" data-i="${i}" draggable="true" title="${a.label} — ${formatBytes(a.bytes)}${a.ms ? ` · ${a.ms}ms` : ""}"><span style="height:${h}%"></span>${speedBar}</button>`;
        })
        .join("")}
    </div>
    <div class="hist-meta"><span>${attempts[Math.max(0, active)]?.label ?? ""}</span><b>${formatBytes(attempts[Math.max(0, active)]?.bytes ?? 0)}</b></div>
    <input type="range" class="hist-scrub" min="0" max="${attempts.length - 1}" value="${Math.max(0, active)}" ${attempts.length < 2 ? "disabled" : ""} />
  `;
  container.querySelectorAll<HTMLButtonElement>(".hist-bar").forEach((b) => b.addEventListener("click", () => onPick(Number(b.dataset.i))));
  container.querySelector<HTMLInputElement>(".hist-scrub")!.addEventListener("input", (e) => onPick(Number((e.target as HTMLInputElement).value)));
}
