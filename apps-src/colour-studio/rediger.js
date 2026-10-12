// Rédiger: one light/dark setting for the whole site. Loaded in the <head> of every page so the right theme is
// applied before the first paint, follows the Rédiger window bar when it switches, and tells the Rédiger loading
// screen when the app is up.
(function () {
  var KEY = "rediger-theme";
  var root = document.documentElement;
  var system = function () { return matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"; };
  var valid = function (t) { return t === "light" || t === "dark"; };
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* storage blocked: follow the system */ }
  root.dataset.theme = valid(saved) ? saved : system();

  // The window bar around the app sends the new choice when its theme button is pressed.
  addEventListener("message", function (e) {
    if (e.origin !== location.origin || !e.data || e.data.type !== "rediger-theme" || !valid(e.data.theme)) return;
    root.dataset.theme = e.data.theme;
  });
  // A choice made in another tab (the hub, another app) applies here too.
  addEventListener("storage", function (e) { if (e.key === KEY && valid(e.newValue)) root.dataset.theme = e.newValue; });
  // With no saved choice, keep following the system as it changes.
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", function () {
    var t = null;
    try { t = localStorage.getItem(KEY); } catch (e) { /* ignore */ }
    if (!valid(t)) root.dataset.theme = system();
  });

  addEventListener("DOMContentLoaded", function () { dispatchEvent(new Event("TrunkApplicationStarted")); });
})();
