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

/** Plain text update for a figure (the rolling-digit counter was removed). */
export function setOdometer(el: HTMLElement, text: string) {
  el.textContent = text;
}
