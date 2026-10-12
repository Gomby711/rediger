// Small shared helpers.
//
// The full-screen animations this app once played (intro, projector, press, clapperboard, canister, error tip-over)
// were removed so it matches the rest of Rédiger: flat, quiet and fast. The functions remain, resolving at once,
// so the callers in main.ts do not change.

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const done = () => Promise.resolve();

export const buildIntro = (_thumbs: (string | null)[], _title: string) => done();
export const verifiedSeal = (_pages: number, _sizeLabel: string, _fileName = "document.pdf") => done();
export const canister = (_parts: number, _fileName: string) => done();
export const errorMoment = (_message: string) => done();

export function uploadPortal(_names: string[], _sizes: number[] = []) {
  return { tick: (_n: number) => {}, finish: done };
}

/**
 * Live figure update. A plain number (such as "128" or "1,240.5") glides to its new value over a short ease-out, so
 * counters move smoothly instead of jumping; anything else (a time such as "0:12") is set directly.
 */
const tweens = new WeakMap<HTMLElement, { from: number; to: number; start: number; raf: number; decimals: number }>();
export function setOdometer(el: HTMLElement, text: string) {
  const num = /^-?[\d,]+(\.\d+)?$/.test(text) ? Number(text.replace(/,/g, "")) : NaN;
  const prev = tweens.get(el);
  if (Number.isNaN(num) || reducedMotion()) {
    if (prev) cancelAnimationFrame(prev.raf);
    tweens.delete(el);
    el.textContent = text;
    return;
  }
  const decimals = (text.split(".")[1] ?? "").length;
  const shown = prev ? Number((el.textContent ?? "0").replace(/,/g, "")) || 0 : num;
  if (prev) cancelAnimationFrame(prev.raf);
  const t = { from: shown, to: num, start: performance.now(), raf: 0, decimals };
  const fmt = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const step = (now: number) => {
    const k = Math.min(1, (now - t.start) / 380);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(t.from + (t.to - t.from) * e);
    if (k < 1) t.raf = requestAnimationFrame(step);
    else tweens.delete(el);
  };
  tweens.set(el, t);
  t.raf = requestAnimationFrame(step);
}
