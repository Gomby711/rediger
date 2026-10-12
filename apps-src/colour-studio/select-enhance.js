// ── Custom dropdown component ───────────────────────────────────────────
// Progressively enhances every native <select> on the page into a
// shadcn/Radix-style custom listbox (button trigger + animated popover
// panel with a checkmark on the selected row), site-wide, with zero
// changes to the per-page scripts that already listen for the select's
// native 'change' event (app.js, mixer.js, export.js) — this dispatches a
// real 'change' event on the underlying <select>, so that code keeps
// working untouched. The native <select> stays in the DOM (value/options
// stay the single source of truth); only its own box is hidden.
(function () {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGSAP = typeof window.gsap !== 'undefined';
  const gsap = window.gsap;

  function enhanceSelect(select) {
    if (select.dataset.uiEnhanced) return;
    select.dataset.uiEnhanced = '1';

    const parent = select.parentElement;
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';

    // The site's own markup already puts a plain-text arrow glyph next to
    // most selects — hide it, our trigger draws its own.
    const oldArrow = parent.querySelector(':scope > .select-arrow');
    if (oldArrow) oldArrow.style.display = 'none';

    const nativeClasses = select.className;
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    select.classList.add('ui-select-native');

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'ui-select-trigger ' + nativeClasses;
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    if (select.id) trigger.setAttribute('aria-labelledby', select.id + '-ui-label');

    const label = document.createElement('span');
    label.className = 'ui-select-label';
    trigger.appendChild(label);

    const arrow = document.createElement('span');
    arrow.className = 'ui-select-arrow-ico';
    arrow.setAttribute('aria-hidden', 'true');
    trigger.appendChild(arrow);

    const panel = document.createElement('div');
    panel.className = 'ui-select-panel';
    panel.setAttribute('role', 'listbox');

    const items = Array.from(select.options).map((opt) => {
      const item = document.createElement('div');
      item.className = 'ui-select-item';
      item.setAttribute('role', 'option');
      item.dataset.value = opt.value;
      if (opt.disabled) { item.setAttribute('aria-disabled', 'true'); item.classList.add('is-disabled'); }
      const check = document.createElement('span');
      check.className = 'ui-select-check';
      check.textContent = '✓';
      const text = document.createElement('span');
      text.className = 'ui-select-item-label';
      text.textContent = opt.textContent;
      item.appendChild(check);
      item.appendChild(text);
      panel.appendChild(item);
      return item;
    });

    parent.appendChild(trigger);
    parent.appendChild(panel);

    function sync() {
      const opt = select.options[select.selectedIndex];
      label.textContent = opt ? opt.textContent : '';
      items.forEach((it) => it.classList.toggle('is-selected', it.dataset.value === select.value));
    }
    sync();

    let open = false;
    let activeIndex = -1;

    function setActive(i) {
      activeIndex = i;
      items.forEach((it, idx) => it.classList.toggle('is-active', idx === i));
    }

    function openPanel() {
      sync(); // re-read in case another script set .value programmatically since last open
      open = true;
      panel.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
      setActive(items.findIndex((it) => it.classList.contains('is-selected')));
      if (hasGSAP && !prefersReduced) {
        gsap.fromTo(panel, { opacity: 0, y: -6, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.16, ease: 'power2.out' });
      }
      document.addEventListener('pointerdown', onDocPointer, true);
      document.addEventListener('keydown', onKeydown, true);
    }

    function closePanel() {
      if (!open) return;
      open = false;
      trigger.setAttribute('aria-expanded', 'false');
      if (hasGSAP && !prefersReduced) {
        gsap.to(panel, { opacity: 0, y: -6, scale: 0.97, duration: 0.12, ease: 'power2.in', onComplete: () => panel.classList.remove('is-open') });
      } else {
        panel.classList.remove('is-open');
      }
      document.removeEventListener('pointerdown', onDocPointer, true);
      document.removeEventListener('keydown', onKeydown, true);
    }

    function choose(item) {
      if (!item || item.classList.contains('is-disabled')) return;
      select.value = item.dataset.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
      closePanel();
      trigger.focus();
    }

    function onDocPointer(e) { if (!parent.contains(e.target)) closePanel(); }

    function onKeydown(e) {
      if (!open) return;
      if (e.key === 'Escape') { e.preventDefault(); closePanel(); trigger.focus(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(items.length - 1, activeIndex + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(0, activeIndex - 1)); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(items[activeIndex]); }
    }

    trigger.addEventListener('click', () => (open ? closePanel() : openPanel()));
    trigger.addEventListener('keydown', (e) => {
      if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPanel(); }
    });
    items.forEach((item) => item.addEventListener('click', () => choose(item)));
  }

  document.querySelectorAll('select').forEach(enhanceSelect);
})();
