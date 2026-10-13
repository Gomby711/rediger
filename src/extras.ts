// Small hub motions. Each moves with transforms only and belongs to its own element, so none of them run into
// another or into the motions in motion.ts.
import { gsap } from "gsap";

/** The search field's magnifier gives a small nod as you type (at most a few times a second). */
function searchNod() {
  const q = document.getElementById("q");
  const glass = document.querySelector<HTMLElement>(".field > svg");
  if (!q || !glass) return;
  let last = 0;
  q.addEventListener("input", () => {
    const now = performance.now();
    if (now - last < 260) return;
    last = now;
    gsap.fromTo(glass, { rotate: 0, scale: 1 }, { keyframes: [{ rotate: -14, scale: 1.12, duration: 0.1 }, { rotate: 8, scale: 1, duration: 0.12 }, { rotate: 0, duration: 0.2 }], ease: "power2.out", transformOrigin: "50% 50%" });
  });
}

export function extras(reduced: boolean) {
  if (reduced) return;
  searchNod();
}
