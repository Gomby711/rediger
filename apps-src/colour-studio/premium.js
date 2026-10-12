// ── Premium interaction layer ───────────────────────────────────────────
// Sits on top of motion.js (loader + page entrance). Adds the touches that
// make a tool feel crafted rather than templated: magnetic buttons, a
// floating value tooltip + glow ring while dragging any slider, a toast
// on copy actions, a hue-reactive aura behind the color wheel, and
// scroll-triggered reveal for card grids. No hover animation on cards —
// removed per feedback. Every effect no-ops cleanly if GSAP didn't load
// or the visitor prefers reduced motion.
(function () {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGSAP = typeof window.gsap !== 'undefined';
  const gsap = window.gsap;

  // ── Magnetic buttons ──
  if (hasGSAP && !prefersReduced) {
    const MAG_SEL = '.nav-btn, .mix-action-btn, .tb-reset, .exp-action, .scale-copyvars, .picker-close-btn';
    document.querySelectorAll(MAG_SEL).forEach((btn) => {
      btn.addEventListener('pointermove', (e) => {
        const r = btn.getBoundingClientRect();
        const mx = e.clientX - (r.left + r.width / 2);
        const my = e.clientY - (r.top + r.height / 2);
        gsap.to(btn, { x: mx * 0.16, y: my * 0.26, duration: 0.3, ease: 'power2.out', overwrite: 'auto' });
      });
      btn.addEventListener('pointerleave', () => {
        gsap.to(btn, { x: 0, y: 0, duration: 0.45, ease: 'elastic.out(1, 0.45)', overwrite: 'auto', clearProps: 'transform' });
      });
    });
  }

  // ── Slider active state + floating value tooltip ──
  let tipEl = null;
  function getTip() {
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.className = 'range-tip';
      document.body.appendChild(tipEl);
    }
    return tipEl;
  }
  document.querySelectorAll('input[type="range"]').forEach((el) => {
    const positionTip = () => {
      const tip = getTip();
      const min = +el.min || 0, max = +el.max || 100, val = +el.value;
      const pct = max > min ? (val - min) / (max - min) : 0;
      const r = el.getBoundingClientRect();
      tip.textContent = el.value;
      tip.style.left = (r.left + pct * r.width) + 'px';
      tip.style.top = (r.top - 8) + 'px';
      tip.classList.add('visible');
    };
    const start = () => { el.classList.add('range-active'); positionTip(); };
    const end = () => { el.classList.remove('range-active'); if (tipEl) tipEl.classList.remove('visible'); };
    el.addEventListener('pointerdown', start);
    el.addEventListener('input', () => { if (el.classList.contains('range-active')) positionTip(); });
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('blur', end);
  });

  // ── Copy-action toast ──
  // Every page's own script toggles a `.copied` class on successful
  // clipboard copy (already wired per-page); watch for that instead of
  // duplicating copy logic nine times.
  const COPY_SEL = '.value-block, .h-swatch-wrap, .ps-cell, .tst-chip, .cpbar-val, .mix-val-line, .temp-val, .ctr-swatch';
  function spawnToast(el) {
    const r = el.getBoundingClientRect();
    const toast = document.createElement('div');
    toast.className = 'copy-toast';
    toast.textContent = 'Copied';
    toast.style.left = (r.left + r.width / 2) + 'px';
    toast.style.top = r.top + 'px';
    document.body.appendChild(toast);
    if (hasGSAP && !prefersReduced) {
      gsap.fromTo(toast, { opacity: 0, y: 0, scale: 0.9 }, {
        opacity: 1, y: -10, scale: 1, duration: 0.22, ease: 'back.out(2)',
        onComplete() {
          gsap.to(toast, { opacity: 0, y: -24, duration: 0.4, delay: 0.5, ease: 'power2.in', onComplete: () => toast.remove() });
        },
      });
    } else {
      setTimeout(() => toast.remove(), 900);
    }
  }
  new MutationObserver((muts) => {
    muts.forEach((m) => {
      if (m.attributeName === 'class' && m.target.classList && m.target.classList.contains('copied') && m.target.matches(COPY_SEL)) {
        spawnToast(m.target);
      }
    });
  }).observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true });

  // ── Hue-reactive aura behind the main color wheel ──
  const hexVal = document.getElementById('hexVal');
  if (hexVal) {
    let raf = null;
    const sync = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        const hex = hexVal.textContent.trim();
        if (/^#[0-9a-f]{6}$/i.test(hex)) document.documentElement.style.setProperty('--wheel-glow', hex);
        raf = null;
      });
    };
    sync();
    new MutationObserver(sync).observe(hexVal, { childList: true, characterData: true, subtree: true });
  }

  // ── Scroll-triggered reveal for card-grid items ──
  // (Distinct from motion.js's top-level section fade-in: this targets the
  // individual cards *inside* those sections, which motion.js never touches.)
  const revealTargets = document.querySelectorAll(
    '.basics-card, .hcard, .mix-box, .wc-group, .prop-slider-row, .tst-group, .ctr-grid > *'
  );
  if ('IntersectionObserver' in window && revealTargets.length) {
    if (hasGSAP && !prefersReduced) gsap.set(revealTargets, { opacity: 0, y: 18 });
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        if (hasGSAP && !prefersReduced) {
          gsap.to(el, {
            opacity: 1, y: 0, duration: 0.55, ease: 'power2.out',
            delay: (el.__revealIndex || 0) * 0.05, clearProps: 'opacity,transform',
          });
        } else {
          el.style.opacity = ''; el.style.transform = '';
        }
        io.unobserve(el);
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -60px 0px' });
    revealTargets.forEach((el, i) => { el.__revealIndex = i % 6; io.observe(el); });
  }
})();
