import { icons, type IconName } from "./icons";

let container: HTMLDivElement | null = null;

function getContainer(): HTMLDivElement {
  if (container && document.body.contains(container)) return container;
  container = document.createElement("div");
  container.className = "toast-container";
  document.body.appendChild(container);
  return container;
}

export function showToast(message: string, icon: IconName = "check") {
  const root = getContainer();
  const el = document.createElement("div");
  el.className = "toast toast-pop";
  el.innerHTML = `<span class="toast-icon">${icons[icon]}</span><span>${message}</span>`;
  root.appendChild(el);

  window.setTimeout(() => {
    el.classList.add("toast-out");
    el.addEventListener("animationend", () => el.remove(), { once: true });
  }, 2200);
}
