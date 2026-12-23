/* Rédiger polish behaviour for the apps built in this repository (injected with polish.css). Nothing here depends on an app's markup:
   it only looks for common things (dialogs, images, tab panels, dragged items, numbers marked with class "rd-num") and does nothing
   when they are absent. All motion is skipped when the visitor asked for less of it. */
(function () {
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Dialogs grow out of the place that opened them. */
  var px = innerWidth / 2, py = innerHeight / 2;
  addEventListener("pointerdown", function (e) { px = e.clientX; py = e.clientY; }, { capture: true, passive: true });
  function origin(d) { var r = d.getBoundingClientRect(); d.style.setProperty("--rd-ox", Math.round(px - r.left) + "px"); d.style.setProperty("--rd-oy", Math.round(py - r.top) + "px"); }

  /* Pictures wait behind a shimmer and fade up once decoded. */
  function watchImg(img) {
    if (img.__rd || img.complete || img.loading === "lazy" && !img.src) return;
    img.__rd = 1;
    var host = img.parentElement, set = false;
    if (host) { if (getComputedStyle(host).position === "static") { host.style.position = "relative"; set = true; } host.classList.add("rd-skel-host", "rd-wait"); }
    img.classList.add("rd-ld");
    var done = function () { img.classList.add("rd-ld-on"); requestAnimationFrame(function () { img.classList.remove("rd-ld"); }); if (host) { host.classList.remove("rd-wait"); if (set) host.style.position = ""; } };
    img.addEventListener("load", done, { once: true }); img.addEventListener("error", done, { once: true });
  }

  /* Tab panels settle in when they open. */
  function panelIn(el) { if (reduce || el.hidden) return; el.classList.remove("rd-tab-in"); void el.offsetWidth; el.classList.add("rd-tab-in"); }

  /* Numbers glide to their new value (elements marked class "rd-num"). */
  var NUM = /-?\d[\d,]*\.?\d*/;
  function fmt(v, dec, grouped) { var s = v.toFixed(dec); return grouped ? Number(s).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s; }
  function count(el) {
    if (el.__rdBusy) return;
    var txt = el.textContent || "", m = NUM.exec(txt);
    if (!m) { el.__rdLast = null; return; }
    var raw = m[0], to = parseFloat(raw.replace(/,/g, "")), from = el.__rdLast;
    el.__rdLast = to;
    if (reduce || from == null || from === to || !isFinite(from) || Math.abs(to - from) < 1e-9) return;
    var dec = (raw.split(".")[1] || "").length, grouped = raw.indexOf(",") > -1, pre = txt.slice(0, m.index), post = txt.slice(m.index + raw.length);
    var t0 = performance.now(), dur = 650;
    if (el.__rdRaf) cancelAnimationFrame(el.__rdRaf);
    (function step(t) {
      var k = Math.min(1, (t - t0) / dur), e = k === 1 ? 1 : 1 - Math.pow(2, -10 * k), v = from + (to - from) * e;
      el.textContent = pre + fmt(k === 1 ? to : v, dec, grouped) + post; numObs.takeRecords();
      if (k < 1) el.__rdRaf = requestAnimationFrame(step);
    })(t0);
  }
  var numObs = new MutationObserver(function (list) { list.forEach(function (r) { var el = r.target.nodeType === 1 ? r.target : r.target.parentElement; if (el && el.classList && el.classList.contains("rd-num") && !el.__rdBusy) count(el); }); });
  function watchNum(el) { if (el.__rdW) return; el.__rdW = 1; el.__rdLast = null; var m = NUM.exec(el.textContent || ""); if (m) el.__rdLast = parseFloat(m[0].replace(/,/g, "")); numObs.observe(el, { childList: true, characterData: true, subtree: true }); }


  /* Opening: once the loading splash fades, the app's main blocks rise into place one after another. Only the first few
     visible blocks move, each just once, with opacity and translate (nothing that changes layout); a block that already
     has an entrance of its own is left to it. */
  function enter() {
    if (reduce || enter.done) return;
    enter.done = 1;
    var root = document.body, depth = 0;
    var kids = function (el) { return [].filter.call(el.children, function (c) {
      if (/^(SCRIPT|STYLE|LINK|DIALOG|TEMPLATE|NOSCRIPT)$/.test(c.tagName) || c.id === "rd-splash" || c.hidden) return false;
      var cs = getComputedStyle(c); return cs.display !== "none" && cs.position !== "fixed" && cs.visibility !== "hidden" && c.getBoundingClientRect().height > 0;
    }); };
    var list = kids(root);
    while (list.length === 1 && depth++ < 3 && kids(list[0]).length > 1) list = kids(list[0]);
    list.slice(0, 8).forEach(function (el, i) {
      if (getComputedStyle(el).animationName !== "none" || el.getBoundingClientRect().top > innerHeight) return;
      el.style.setProperty("--rd-i", String(i));
      el.classList.add("rd-enter");
      el.addEventListener("animationend", function () { el.classList.remove("rd-enter"); el.style.removeProperty("--rd-i"); }, { once: true });
    });
  }
  function enterWhenShown() {
    var sp = document.getElementById("rd-splash");
    if (!sp || sp.classList.contains("rd-out")) return enter();
    new MutationObserver(function (_, o) { if (sp.classList.contains("rd-out") || !sp.isConnected) { o.disconnect(); enter(); } }).observe(sp, { attributes: true, attributeFilter: ["class"] });
    new MutationObserver(function (_, o) { if (!sp.isConnected) { o.disconnect(); enter(); } }).observe(sp.parentNode || document.body, { childList: true });
  }

  /* A main or download button that becomes usable (its result is ready) glows once to say so. */
  function ready(b) {
    if (reduce || !b.matches || !b.matches('button[class*="primary"], button[class*="download"], button.dl, a[class*="download"]')) return;
    b.classList.remove("rd-ready"); void b.offsetWidth; b.classList.add("rd-ready");
    setTimeout(function () { b.classList.remove("rd-ready"); }, 1300);
  }

  function scan(root) {
    if (!root.querySelectorAll) return;
    root.querySelectorAll("img").forEach(watchImg);
    root.querySelectorAll(".rd-num").forEach(watchNum);
    root.querySelectorAll("dialog[open]").forEach(origin);
  }
  var obs = new MutationObserver(function (list) {
    list.forEach(function (r) {
      if (r.type === "attributes") {
        var t = r.target;
        if (r.attributeName === "open" && t.tagName === "DIALOG" && t.open) origin(t);
        else if (r.attributeName === "hidden" && t.matches && t.matches('[role="tabpanel"], .tabpanel')) panelIn(t);
        else if (r.attributeName === "disabled" && r.oldValue !== null && !t.disabled) ready(t);
        return;
      }
      r.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1) return;
        if (n.tagName === "IMG") watchImg(n);
        if (n.classList && n.classList.contains("rd-num")) watchNum(n);
        scan(n);
      });
    });
  });
  function start() { enterWhenShown(); scan(document); obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["open", "hidden", "disabled"] }); }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", start); else start();

  /* Dragging: a dragged item lifts and settles on release; a place that takes a dropped file gives a small nudge. */
  addEventListener("dragstart", function (e) { var t = e.target; if (t && t.classList && t.getAttribute && t.getAttribute("draggable") === "true") requestAnimationFrame(function () { t.classList.add("rd-lift"); }); }, true);
  addEventListener("dragend", function (e) { var t = e.target; if (t && t.classList && t.classList.contains("rd-lift")) { t.classList.remove("rd-lift"); if (!reduce) { t.classList.add("rd-settle"); setTimeout(function () { t.classList.remove("rd-settle"); }, 460); } } }, true);
  addEventListener("drop", function (e) {
    if (reduce || !e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
    var z = e.target.closest && e.target.closest('[class*="drop"], [class*="zone"], #drop, #stage, main');
    if (z) { z.classList.remove("rd-landed"); void z.offsetWidth; z.classList.add("rd-landed"); setTimeout(function () { z.classList.remove("rd-landed"); }, 520); }
  }, true);
})();
