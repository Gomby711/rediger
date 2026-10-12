import { tweenBytes } from "./stats";

export function shouldPlayBoot(): boolean {
  if ((window as any).__bootPlayed) return false;
  (window as any).__bootPlayed = true;
  return true;
}

/**
 * One-time splash per browser session. The brand story in three beats:
 * a big file tile appears with a heavy size readout, two plates crush it
 * while the number drops, and the squeezed tile snaps into the app's mark.
 */
export function playBootIntro(root: HTMLElement, onComplete: () => void) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  root.innerHTML = `
    <div id="boot-intro">
      <div class="bi-backdrop"></div>
      <div class="bi-grid"></div>
      <div class="bx-stage">
        <div class="bx-press">
          <div class="bx-plate bx-plate-top"></div>
          <div class="bx-tile"><i></i><i></i><i></i><span class="bx-fold"></span></div>
          <img class="bx-logo" src="/icons/compressor.svg" alt="">
          <div class="bx-plate bx-plate-bottom"></div>
        </div>
        <div class="bx-size" id="bx-size">48.20 MB</div>
        <div class="bx-wordmark">
          ${[...__APP_NAME__]
            .map((ch, i) => `<span class="bi-char" style="animation-delay:${1.75 + i * 0.06}s">${ch}</span>`)
            .join("")}
        </div>
        <div class="bx-tagline">Smaller. Sharper. Private.</div>
      </div>
      <div class="bx-veil"></div>
    </div>
  `;

  if (!reduced) {
    const sizeEl = root.querySelector<HTMLElement>("#bx-size")!;
    window.setTimeout(() => tweenBytes(sizeEl, 48.2 * 1024 * 1024, 3.1 * 1024 * 1024, 1000), 650);
  }

  window.setTimeout(() => {
    root.querySelector("#boot-intro")?.remove();
    onComplete();
  }, reduced ? 50 : 3500);
}
