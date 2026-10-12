// ── Color Temperature page ────────────────────────────────────────────────

// Black-body (incandescent) temperature → sRGB.
// Tanner Helland's well-known approximation, valid ~1000K–40000K.
function kelvinToRgb(kelvin) {
  const t = Math.max(1000, Math.min(40000, kelvin)) / 100;
  const clamp = v => Math.round(Math.max(0, Math.min(255, v)));
  let r, g, b;

  // Red
  if (t <= 66) r = 255;
  else r = 329.698727446 * Math.pow(t - 60, -0.1332047592);

  // Green
  if (t <= 66) g = 99.4708025861 * Math.log(t) - 161.1195681661;
  else g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);

  // Blue
  if (t >= 66) b = 255;
  else if (t <= 19) b = 0;
  else b = 138.5177312231 * Math.log(t - 10) - 305.0447927307;

  return [clamp(r), clamp(g), clamp(b)];
}

// Friendly name for a kelvin value (real-world reference points).
function kelvinName(k) {
  if (k < 1900)  return 'Candle Flame';
  if (k < 2700)  return 'Warm Incandescent';
  if (k < 3300)  return 'Soft White Bulb';
  if (k < 4000)  return 'Sunrise / Sunset';
  if (k < 5000)  return 'Cool White / Fluorescent';
  if (k < 5800)  return 'Midday Daylight';
  if (k < 6800)  return 'Electronic Flash';
  if (k < 8000)  return 'Overcast Sky';
  if (k < 10000) return 'Open Shade';
  return 'Clear Blue Sky';
}

// Real-world preset reference points.
const TEMP_PRESETS = [
  { k: 1900,  label: 'Candle' },
  { k: 2700,  label: 'Bulb' },
  { k: 3400,  label: 'Sunset' },
  { k: 4300,  label: 'Fluorescent' },
  { k: 5500,  label: 'Daylight' },
  { k: 6500,  label: 'Overcast' },
  { k: 7500,  label: 'Shade' },
  { k: 10000, label: 'Blue Sky' },
];

// ── DOM refs ──
const slider     = document.getElementById('tempSlider');
const preview    = document.getElementById('tempPreview');
const kelvinBig  = document.getElementById('tempKelvin');
const nameEl     = document.getElementById('tempName');
const kNumEl     = document.getElementById('tempKnum');
const hexEl      = document.getElementById('tempHex');
const rgbEl      = document.getElementById('tempRgb');
const presetWrap = document.getElementById('tempPresets');

// Perceived luminance → pick legible text color over the preview.
function readableText(r, g, b) {
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? '#1a1320' : '#ffffff';
}

function update(kelvin) {
  const k = Math.round(kelvin);
  const [r, g, b] = kelvinToRgb(k);
  const hex = rgbToHex(r, g, b);
  const kStr = k.toLocaleString('en-US') + ' K';

  preview.style.background = hex;
  preview.style.color = readableText(r, g, b);
  kelvinBig.textContent = kStr;
  nameEl.textContent = kelvinName(k);
  kNumEl.textContent = kStr;
  hexEl.textContent = hex;
  rgbEl.textContent = `${r}, ${g}, ${b}`;

  // Highlight the closest preset chip.
  presetWrap.querySelectorAll('.temp-preset').forEach(chip => {
    chip.classList.toggle('active', Number(chip.dataset.k) === k);
  });
}

// ── Build preset chips ──
TEMP_PRESETS.forEach(p => {
  const [r, g, b] = kelvinToRgb(p.k);
  const chip = document.createElement('button');
  chip.className = 'temp-preset';
  chip.dataset.k = p.k;
  chip.innerHTML =
    `<span class="temp-preset-dot" style="background:${rgbToHex(r, g, b)}"></span>` +
    `<span class="temp-preset-label">${p.label}</span>` +
    `<span class="temp-preset-k">${(p.k / 1000).toFixed(p.k % 1000 ? 1 : 0)}k</span>`;
  chip.addEventListener('click', () => {
    slider.value = p.k;
    update(p.k);
  });
  presetWrap.appendChild(chip);
});

slider.addEventListener('input', () => update(Number(slider.value)));

// ── Warm / Cool swatch rows ──
function buildSwatches(container, hues) {
  hues.forEach(h => {
    const hex = swatchHex(h.h, h.s, h.l);
    const cell = document.createElement('div');
    cell.className = 'wc-swatch';
    cell.style.background = hex;
    cell.dataset.hex = hex;
    cell.innerHTML = `<span class="wc-swatch-name">${h.name}</span><span class="wc-swatch-hex">${hex}</span>`;
    container.appendChild(cell);
  });
}

buildSwatches(document.getElementById('warmSwatches'), [
  { name: 'Red',    h: 0,   s: 80, l: 52 },
  { name: 'Scarlet',h: 15,  s: 85, l: 53 },
  { name: 'Orange', h: 30,  s: 90, l: 53 },
  { name: 'Amber',  h: 45,  s: 90, l: 54 },
  { name: 'Yellow', h: 55,  s: 92, l: 55 },
]);

buildSwatches(document.getElementById('coolSwatches'), [
  { name: 'Green',  h: 140, s: 60, l: 48 },
  { name: 'Teal',   h: 175, s: 65, l: 45 },
  { name: 'Cyan',   h: 195, s: 75, l: 50 },
  { name: 'Blue',   h: 220, s: 75, l: 55 },
  { name: 'Violet', h: 265, s: 60, l: 58 },
]);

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

[document.getElementById('warmSwatches'), document.getElementById('coolSwatches')]
  .forEach(grid => grid.addEventListener('click', e => {
    const cell = e.target.closest('.wc-swatch');
    if (cell) copyWithFeedback(cell, cell.dataset.hex);
  }));

// ── Init ──
update(Number(slider.value));
