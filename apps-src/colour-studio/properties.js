// ── Properties of Color page (Hue / Saturation / Lightness) ────────────────

const hueSlider = document.getElementById('hueSlider');
const satSlider = document.getElementById('satSlider');
const litSlider = document.getElementById('litSlider');

const hueValEl = document.getElementById('hueVal');
const satValEl = document.getElementById('satVal');
const litValEl = document.getElementById('litVal');

const preview    = document.getElementById('propPreview');
const previewHex = document.getElementById('propPreviewHex');
const hexEl      = document.getElementById('propHex');
const rgbEl      = document.getElementById('propRgb');
const hslEl      = document.getElementById('propHsl');

// "Three Dimensions" demo bars that track the live selection.
const demoSat = document.getElementById('propDemoSat');
const demoLit = document.getElementById('propDemoLit');

// Perceived luminance → legible text over the preview.
function readableText(r, g, b) {
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? '#1a1320' : '#ffffff';
}

function update() {
  const h = Number(hueSlider.value);
  const s = Number(satSlider.value);
  const l = Number(litSlider.value);

  const [r, g, b] = hslToRgb(h, s, l);
  const hex = rgbToHex(r, g, b);

  // Live preview
  preview.style.background = hex;
  preview.style.color = readableText(r, g, b);
  previewHex.textContent = hex;

  // Numeric labels
  hueValEl.textContent = h + '°';
  satValEl.textContent = s + '%';
  litValEl.textContent = l + '%';

  // Readouts
  hexEl.textContent = hex;
  rgbEl.textContent = `${r}, ${g}, ${b}`;
  hslEl.textContent = `${h}°, ${s}%, ${l}%`;

  // Slider track gradients reflect the *other* two properties:
  // Saturation track: gray → full-chroma hue, at current hue & lightness
  const satLeft  = `hsl(${h}, 0%, ${l}%)`;
  const satRight = `hsl(${h}, 100%, ${l}%)`;
  satSlider.style.background = `linear-gradient(to right, ${satLeft}, ${satRight})`;

  // Lightness track: black → hue → white, at current hue & saturation
  litSlider.style.background =
    `linear-gradient(to right, hsl(${h}, ${s}%, 0%), hsl(${h}, ${s}%, 50%), hsl(${h}, ${s}%, 100%))`;

  // "Three Dimensions" demo bars mirror the live selection so they match
  // whatever hue is chosen above:
  //  · Saturation bar — gray → full-chroma hue, at the current hue & lightness
  if (demoSat) {
    demoSat.style.background = `linear-gradient(to right, ${satLeft}, ${satRight})`;
  }
  //  · Lightness bar — black → hue → white, at the current hue & saturation
  if (demoLit) {
    demoLit.style.background =
      `linear-gradient(to right, hsl(${h}, ${s}%, 0%), hsl(${h}, ${s}%, 50%), hsl(${h}, ${s}%, 100%))`;
  }
}

[hueSlider, satSlider, litSlider].forEach(el => el.addEventListener('input', update));

// ── Copy-to-clipboard ──
function copyWithFeedback(el, text) {
  if (!text) return;
  const write = () => {
    el.classList.add('copied');
    setTimeout(() => el.classList.remove('copied'), 1000);
  };
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(write).catch(write);
  } else {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta);
    ta.select(); document.execCommand('copy');
    document.body.removeChild(ta);
    write();
  }
}

document.querySelectorAll('.temp-val').forEach(chip => {
  chip.addEventListener('click', () =>
    copyWithFeedback(chip, chip.querySelector('.cpbar-num').textContent.trim()));
});

// Hue static rainbow track is set in CSS; init the rest.
update();
