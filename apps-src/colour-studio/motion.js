// ── Motion layer ─────────────────────────────────────────────────────────
// Loading screen (shown once per browser session — first visit or a hard
// reload — not replayed on every internal navigation) + page-entrance
// choreography + small tactile click feedback on copyable swatches.
// GSAP-powered where available, with a plain-CSS fallback so the site
// still works without it.
(function () {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGSAP = typeof window.gsap !== 'undefined';

  // Show the loader once per browser session, not on every page-to-page
  // click — sessionStorage clears on tab close, so it still shows again on
  // a genuinely new visit.
  let showLoader = true;
  try {
    if (sessionStorage.getItem('cts-visited') === '1') showLoader = false;
    sessionStorage.setItem('cts-visited', '1');
  } catch (e) { /* storage disabled (private mode etc.) — just show it */ }

  const loaderEl = document.getElementById('loaderOverlay');
  if (loaderEl && !showLoader) loaderEl.remove();
  const loader = showLoader ? loaderEl : null;

  const header = document.querySelector('header');
  const mainChildren = Array.from(document.querySelectorAll('main > *'));
  const enterTargets = header ? [header, ...mainChildren] : mainChildren;
  const wheelWrapper = document.querySelector('.wheel-wrapper');

  // Hide the real page content the instant this runs — synchronous, before
  // the loader (or the reveal, on repeat visits) ever fades — so there is
  // no flash of the finished layout underneath.
  if (hasGSAP && !prefersReduced && enterTargets.length) {
    window.gsap.set(enterTargets, { opacity: 0, y: 14 });
    if (wheelWrapper) window.gsap.set(wheelWrapper, { opacity: 0, scale: 0.85, rotate: -8 });
  }

  function revealPage() {
    if (!hasGSAP || prefersReduced) {
      enterTargets.forEach(el => { el.style.opacity = ''; el.style.transform = ''; });
      return;
    }
    if (enterTargets.length) {
      window.gsap.to(enterTargets, {
        opacity: 1, y: 0, duration: 0.5, stagger: 0.06, ease: 'power2.out',
        clearProps: 'opacity,transform',
      });
    }
    if (wheelWrapper) {
      window.gsap.to(wheelWrapper, {
        opacity: 1, scale: 1, rotate: 0, duration: 0.7, delay: 0.15,
        ease: 'back.out(1.6)', clearProps: 'opacity,transform',
      });
    }
  }

  if (!showLoader) {
    // Repeat visit within this session: no loader, reveal right away.
    revealPage();
  } else {
    // ── Loading screen intro (ring + wordmark) ──
    if (loader && hasGSAP && !prefersReduced) {
      const ring = loader.querySelector('.loader-wheel');
      const mark = loader.querySelector('.loader-wordmark');
      window.gsap.set(ring, { scale: 0.6, opacity: 0 });
      window.gsap.set(mark, { opacity: 0, y: 8 });
      window.gsap.timeline()
        .to(ring, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(2)' })
        .to(mark, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out' }, '-=0.2');
    }

    const MIN_SHOW = prefersReduced ? 120 : 620;
    const bootedAt = performance.now();

    const hideLoader = () => {
      if (!loader) { revealPage(); return; }
      const wait = Math.max(0, MIN_SHOW - (performance.now() - bootedAt));
      setTimeout(() => {
        if (hasGSAP && !prefersReduced) {
          window.gsap.to(loader, {
            opacity: 0, duration: 0.45, ease: 'power2.inOut',
            onComplete: () => { loader.remove(); revealPage(); },
          });
        } else {
          loader.classList.add('hidden');
          setTimeout(() => loader.remove(), 250);
          revealPage();
        }
      }, wait);
    };

    if (document.readyState === 'complete') hideLoader();
    else window.addEventListener('load', hideLoader, { once: true });
  }

  // ── Tactile press feedback for copy-to-clipboard swatches/chips ──
  // (nav/button elements already carry their own CSS hover+active states;
  // this only covers targets that had none.)
  if (hasGSAP && !prefersReduced) {
    const FEEDBACK_SEL = '.value-block, .h-swatch-wrap, .ps-cell, .tst-chip, .cpbar-val, .main-swatch, #mainSwatch';
    document.addEventListener('pointerdown', (e) => {
      const el = e.target.closest(FEEDBACK_SEL);
      if (!el) return;
      window.gsap.to(el, { scale: 0.95, duration: 0.12, ease: 'power2.out', overwrite: 'auto' });
    });
    const release = (e) => {
      const el = e.target.closest(FEEDBACK_SEL);
      if (!el) return;
      window.gsap.to(el, {
        scale: 1, duration: 0.32, ease: 'elastic.out(1, 0.5)',
        overwrite: 'auto', clearProps: 'transform',
      });
    };
    document.addEventListener('pointerup', release);
    document.addEventListener('pointercancel', release);
  }
})();
