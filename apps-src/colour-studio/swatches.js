/* Colour Library page: mounts the swatch lab (built from the hub's swatch component into swatch-lab.js). */
(function () {
  'use strict';
  var host = document.getElementById('swatchLab');
  if (host && window.RdSwatch) window.RdSwatch.mountSwatchLab(host);
})();
