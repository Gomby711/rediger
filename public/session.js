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
      toast.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483646;padding:12px 18px;border-radius:12px;background:#17181d;color:#f2f3f7;border:1px solid #2c2d35;font:500 14px Inter,system-ui,sans-serif;box-shadow:0 18px 44px rgba(0,0,0,.5)";
      document.body.appendChild(toast);
    }
    toast.textContent = "Locking in " + sec + "s for inactivity. Move the mouse to stay signed in.";
  }
  function ping() {
    lastPing = Date.now();
    fetch("/__ping", { cache: "no-store", credentials: "same-origin" }).then(function (r) { if (r.status === 401) location.reload(); }).catch(function () {});
  }
  setInterval(function () {
    var idle = Date.now() - lastInput;
    if (idle >= IDLE) { location.reload(); return; }
    if (idle >= IDLE - WARN) show(Math.ceil((IDLE - idle) / 1000));
    else if (Date.now() - lastPing >= PING && idle < PING) ping();
  }, 1000);
})();
