// A tooltip that follows the cursor instead of anchoring to a fixed
// corner — useful over a large, irregular hover surface like the compare
// canvas, where a corner-anchored tooltip would sit far from the pointer.
let el: HTMLDivElement | null = null;

function ensure(): HTMLDivElement {
  if (el && document.body.contains(el)) return el;
  el = document.createElement("div");
  el.className = "mouse-tooltip";
  document.body.appendChild(el);
  return el;
}

export function showMouseTooltip(x: number, y: number, html: string) {
  const node = ensure();
  node.innerHTML = html;
  node.classList.add("visible");
  positionTooltip(node, x, y);
}

export function moveMouseTooltip(x: number, y: number) {
  if (!el) return;
  positionTooltip(el, x, y);
}

export function hideMouseTooltip() {
  el?.classList.remove("visible");
}

function positionTooltip(node: HTMLDivElement, x: number, y: number) {
  const margin = 12;
  const width = node.offsetWidth || 140;
  const height = node.offsetHeight || 32;
  let left = x + 16;
  let top = y + 16;
  if (left + width + margin > window.innerWidth) left = x - width - 16;
  if (top + height + margin > window.innerHeight) top = y - height - 16;
  node.style.left = `${left}px`;
  node.style.top = `${top}px`;
}
