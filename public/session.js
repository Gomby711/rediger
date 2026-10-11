/* Keeps an active session alive and locks the page after 30 minutes without input. */
(function () {
  var IDLE = 30 * 60 * 1000, WARN = 60 * 1000, PING = 4 * 60 * 1000;
  var lastInput = Date.now(), lastPing = Date.now(), toast;
  function activity() { lastInput = Date.now(); if (toast) { toast.remove(); toast = null; } }
  ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "focus"].forEach(function (e) { addEventListener(e, activity, { passive: true, capture: true }); });
  function show(sec) {
    if (!toast) {
      toast = document.createElement("div");
      toast.setAttribute("role", "alert");
      var light = matchMedia("(prefers-color-scheme: light)").matches;
      toast.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483646;max-width:calc(100vw - 32px);padding:11px 16px;border-radius:10px;font:14px/1.4 'Geist Variable',ui-sans-serif,system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35);border:1px solid " + (light ? "#dcdde1;background:#fff;color:#15161a" : "#25272c;background:#15161a;color:#ececee");
      document.body.appendChild(toast);
    }
    toast.textContent = "Locking in " + sec + " seconds because of inactivity. Move the mouse to stay signed in.";
  }
  // Reload the whole window (not just an embedded frame) so the sign-in page takes over.
  function relock() { try { (window.top || window).location.reload(); } catch (e) { location.reload(); } }
  function ping() {
    lastPing = Date.now();
    fetch("/__ping", { cache: "no-store", credentials: "same-origin" }).then(function (r) { if (r.status === 401) relock(); }).catch(function () {});
  }
  setInterval(function () {
    var idle = Date.now() - lastInput;
    if (idle >= IDLE) { relock(); return; }
    if (idle >= IDLE - WARN) show(Math.ceil((IDLE - idle) / 1000));
    else if (Date.now() - lastPing >= PING && idle < PING) ping();
  }, 1000);
})();
