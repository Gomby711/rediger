import { icons } from "./icons";

export interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

let getActions: (() => PaletteAction[]) | null = null;
let root: HTMLDivElement | null = null;
let activeIndex = 0;

export function registerPaletteActions(fn: () => PaletteAction[]) {
  getActions = fn;
}

export function initCommandPalette() {
  window.addEventListener("keydown", (e) => {
    const isOpenShortcut = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
    if (isOpenShortcut) {
      e.preventDefault();
      root ? closePalette() : openPalette();
      return;
    }
    if (e.key === "Escape" && root) {
      closePalette();
    }
  });
}

function openPalette() {
  if (!getActions) return;
  activeIndex = 0;
  root = document.createElement("div");
  root.className = "palette-backdrop modal-backdrop-fade";
  root.innerHTML = `
    <div class="palette-card modal-pop">
      <div class="palette-input-row">
        ${icons.command}
        <input type="text" id="palette-input" placeholder="Type a command…" autocomplete="off" />
      </div>
      <div class="palette-list" id="palette-list"></div>
    </div>
  `;
  document.body.appendChild(root);

  const input = root.querySelector<HTMLInputElement>("#palette-input")!;
  const list = root.querySelector<HTMLDivElement>("#palette-list")!;

  const render = () => {
    const query = input.value.trim().toLowerCase();
    const actions = getActions!().filter((a) => a.label.toLowerCase().includes(query));
    list.innerHTML = actions
      .map(
        (a, i) => `
          <button type="button" class="palette-item ${i === activeIndex ? "active" : ""}" data-id="${a.id}">
            <span>${a.label}</span>
            ${a.hint ? `<span class="palette-hint">${a.hint}</span>` : ""}
          </button>`,
      )
      .join("") || `<div class="palette-empty">No matching commands</div>`;

    list.querySelectorAll<HTMLButtonElement>(".palette-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const action = actions.find((a) => a.id === btn.dataset.id);
        closePalette();
        action?.run();
      });
    });
  };

  input.addEventListener("input", () => {
    activeIndex = 0;
    render();
  });
  input.addEventListener("keydown", (e) => {
    const actions = getActions!().filter((a) => a.label.toLowerCase().includes(input.value.trim().toLowerCase()));
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIndex = Math.min(activeIndex + 1, actions.length - 1);
      render();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIndex = Math.max(activeIndex - 1, 0);
      render();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const action = actions[activeIndex];
      if (action) {
        closePalette();
        action.run();
      }
    }
  });

  root.addEventListener("click", (e) => {
    if (e.target === root) closePalette();
  });

  render();
  input.focus();
}

function closePalette() {
  root?.remove();
  root = null;
}
