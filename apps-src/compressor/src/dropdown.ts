import { icons } from "./icons";

export interface DropdownOption {
  value: string;
  label: string;
  description?: string;
}

export function createDropdown(
  container: HTMLElement,
  options: DropdownOption[],
  value: string,
  onChange: (value: string) => void,
) {
  container.classList.add("dropdown");
  container.innerHTML = `
    <button type="button" class="dropdown-trigger" id="dropdown-trigger">
      <span class="dropdown-trigger-label" id="dropdown-trigger-label"></span>
      <span class="dropdown-chevron">${icons.chevron}</span>
    </button>
  `;

  const trigger = container.querySelector<HTMLButtonElement>("#dropdown-trigger")!;
  const triggerLabel = container.querySelector<HTMLSpanElement>("#dropdown-trigger-label")!;

  // The menu is portaled to <body> with fixed positioning so it can float
  // above the panel's own `overflow-y: auto` instead of being clipped by it.
  let menu: HTMLDivElement | null = null;

  function paintTrigger() {
    const active = options.find((o) => o.value === value);
    triggerLabel.textContent = active?.label ?? "";
  }

  function close() {
    menu?.remove();
    menu = null;
    trigger.classList.remove("open");
    document.removeEventListener("click", onOutsideClick, true);
    document.removeEventListener("keydown", onKeydown);
    window.removeEventListener("resize", close);
    window.removeEventListener("scroll", onScroll, true);
  }

  function onOutsideClick(e: MouseEvent) {
    if (menu && !menu.contains(e.target as Node) && !trigger.contains(e.target as Node)) close();
  }
  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") close();
  }
  function onScroll(e: Event) {
    // Scrolling the menu's own option list must not close it — only close
    // when something outside the menu scrolls (which could move the
    // trigger out from under the now-misaligned floating menu).
    if (menu && e.target instanceof Node && menu.contains(e.target)) return;
    close();
  }

  function open() {
    menu = document.createElement("div");
    menu.className = "dropdown-menu";
    menu.innerHTML = options
      .map(
        (o) => `
        <button type="button" class="dropdown-item ${o.value === value ? "active" : ""}" data-value="${o.value}">
          <span class="dropdown-item-check">${icons.check}</span>
          <span class="dropdown-item-text">
            <span class="dropdown-item-label">${o.label}</span>
            ${o.description ? `<span class="dropdown-item-desc">${o.description}</span>` : ""}
          </span>
        </button>`,
      )
      .join("");
    document.body.appendChild(menu);

    positionMenu();
    trigger.classList.add("open");

    menu.querySelectorAll<HTMLButtonElement>(".dropdown-item").forEach((item) => {
      item.addEventListener("click", () => {
        value = item.dataset.value!;
        paintTrigger();
        close();
        onChange(value);
      });
    });

    document.addEventListener("click", onOutsideClick, true);
    document.addEventListener("keydown", onKeydown);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", onScroll, true);
  }

  function positionMenu() {
    if (!menu) return;
    const rect = trigger.getBoundingClientRect();
    const menuHeight = menu.offsetHeight;
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceAbove > menuHeight + 12 && spaceAbove > spaceBelow;

    menu.style.left = `${rect.left}px`;
    menu.style.width = `${rect.width}px`;
    if (openUpward) {
      menu.style.top = `${rect.top - menuHeight - 8}px`;
      menu.classList.add("dropdown-menu-up");
    } else {
      menu.style.top = `${rect.bottom + 8}px`;
      menu.classList.remove("dropdown-menu-up");
    }
  }

  trigger.addEventListener("click", () => {
    if (menu) close();
    else open();
  });

  paintTrigger();

  return {
    setValue(next: string) {
      value = next;
      paintTrigger();
    },
  };
}
