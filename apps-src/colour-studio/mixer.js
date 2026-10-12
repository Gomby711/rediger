// ── Color Mixer ───────────────────────────────────────────────────────────
// Mixes a result color from weighted base colors. Each color can be added /
// subtracted (weight) and re-shaded with a per-hue saturation/value picker.

// ── Local color helpers (reuse rgbToHex / rgbToHsl / hslToRgb from colormath.js) ──
function hexToRgb(hex) {
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const n = parseInt(hex, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  v = Math.max(0, Math.min(1, v));
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60)       { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else              { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r)      h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else                h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max];
}

// sRGB → OKLab (reuses toLinear from colormath.js)
function rgbToOklab(r, g, b) {
  const rl = toLinear(r), gl = toLinear(g), bl = toLinear(b);
  const l = 0.4122214708 * rl + 0.5363325363 * gl + 0.0514459929 * bl;
  const m = 0.2119034982 * rl + 0.6806995451 * gl + 0.1073969566 * bl;
  const s = 0.0883024619 * rl + 0.2817188376 * gl + 0.6299787005 * bl;
  const l_ = Math.cbrt(l), m_ = Math.cbrt(m), s_ = Math.cbrt(s);
  return [
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  ];
}

// OKLab → sRGB
function oklabToRgb(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  const rl =  4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gl = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  const enc = c => {
    c = Math.max(0, Math.min(1, c));
    return Math.round((c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255);
  };
  return [enc(rl), enc(gl), enc(bl)];
}

// ── State ──────────────────────────────────────────────────────────────────
const SPACE = { value: 'rgb' };
let nextId = 1;

function baseColors() {
  return [
    { name: 'Red',    hex: '#FF0000', hue: 0,   weight: 1 },
    { name: 'Orange', hex: '#FFA500', hue: 38,  weight: 1 },
    { name: 'Yellow', hex: '#FFFF00', hue: 60,  weight: 0 },
    { name: 'Green',  hex: '#008000', hue: 120, weight: 0 },
    { name: 'Blue',   hex: '#0000FF', hue: 240, weight: 0 },
    { name: 'Purple', hex: '#4B0082', hue: 275, weight: 0 },
    { name: 'Pink',   hex: '#EE82EE', hue: 300, weight: 0 },
  ].map(c => ({ id: nextId++, removable: false, spectrum: false, ...c, original: c.hex }));
}

let colors = baseColors();

// ── Mixing ─────────────────────────────────────────────────────────────────
function computeMix() {
  const active = colors.filter(c => c.weight > 0);
  const total = active.reduce((s, c) => s + c.weight, 0);
  if (total === 0) return null;

  if (SPACE.value === 'hsl') {
    let x = 0, y = 0, sSum = 0, lSum = 0;
    for (const c of active) {
      const [h, s, l] = rgbToHsl(...hexToRgb(c.hex));
      const rad = h * Math.PI / 180;
      x += Math.cos(rad) * c.weight;
      y += Math.sin(rad) * c.weight;
      sSum += s * c.weight; lSum += l * c.weight;
    }
    let h = Math.atan2(y, x) * 180 / Math.PI; if (h < 0) h += 360;
    return hslToRgb(h, sSum / total, lSum / total);
  }

  if (SPACE.value === 'oklch') {
    let L = 0, A = 0, B = 0;
    for (const c of active) {
      const [l, a, bb] = rgbToOklab(...hexToRgb(c.hex));
      L += l * c.weight; A += a * c.weight; B += bb * c.weight;
    }
    return oklabToRgb(L / total, A / total, B / total);
  }

  let r = 0, g = 0, b = 0;
  for (const c of active) {
    const [cr, cg, cb] = hexToRgb(c.hex);
    r += cr * c.weight; g += cg * c.weight; b += cb * c.weight;
  }
  return [Math.round(r / total), Math.round(g / total), Math.round(b / total)];
}

// ── Output rendering ─────────────────────────────────────────────────────────
function renderOutput() {
  const mix = computeMix();
  const result = document.getElementById('mixResult');
  const meter  = document.getElementById('mixMeter');
  const hexEl  = document.getElementById('mixHex');
  const rgbEl  = document.getElementById('mixRgb');
  const hslEl  = document.getElementById('mixHsl');

  if (!mix) {
    result.classList.add('empty');
    result.style.background = '';
    meter.innerHTML = '';
    hexEl.textContent = '—'; rgbEl.textContent = '—'; hslEl.textContent = '—';
    return;
  }
  const [r, g, b] = mix;
  result.classList.remove('empty');
  result.style.background = `rgb(${r}, ${g}, ${b})`;
  hexEl.textContent = rgbToHex(r, g, b);
  rgbEl.textContent = `${r} ${g} ${b}`;
  const [h, s, l] = rgbToHsl(r, g, b);
  hslEl.textContent = `${h}deg ${s}% ${l}%`;

  const active = colors.filter(c => c.weight > 0);
  meter.innerHTML = '';
  for (const c of active) {
    const seg = document.createElement('div');
    seg.className = 'mix-seg';
    seg.style.flexGrow = c.weight;
    seg.style.background = c.hex;
    seg.title = `${c.name} × ${c.weight}`;
    meter.appendChild(seg);
  }
}

// ── Click-to-copy on output values ──────────────────────────────────────────
function copyText(el, text) {
  navigator.clipboard?.writeText(text);
  el.classList.add('copied');
  setTimeout(() => el.classList.remove('copied'), 700);
}

// ── Per-box rendering ────────────────────────────────────────────────────────
const ICON = {
  edit: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11.5 2.5l2 2L6 12l-2.7.7L4 10z"/></svg>',
  pick: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.5a6.5 6.5 0 0 0 0 13c1.1 0 1.5-.8 1.5-1.5 0-.4-.2-.7-.5-1-.3-.3-.5-.6-.5-1 0-.7.6-1.2 1.3-1.2H11A3.5 3.5 0 0 0 14.5 6C14.5 3.2 11.6 1.5 8 1.5z"/><circle cx="5" cy="6" r=".9" fill="currentColor" stroke="none"/><circle cx="8" cy="4.3" r=".9" fill="currentColor" stroke="none"/><circle cx="11" cy="6" r=".9" fill="currentColor" stroke="none"/></svg>',
  del:  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M5 4.5l.6 8.5h4.8L11 4.5"/></svg>',
};

function makeBox(c) {
  const box = document.createElement('div');
  box.className = 'mix-box';

  const swatch = document.createElement('button');
  swatch.className = 'mix-box-swatch';
  swatch.style.background = c.hex;
  swatch.title = `${c.name} — pick a shade`;
  swatch.addEventListener('click', () => openPicker(c, swatch));
  const hexLabel = document.createElement('span');
  hexLabel.className = 'mix-swatch-hex';
  hexLabel.textContent = c.hex;
  swatch.appendChild(hexLabel);
  c._hexLabel = hexLabel;

  const bar = document.createElement('div');
  bar.className = 'mix-box-bar';
  const count = document.createElement('span');
  count.className = 'mix-count';
  count.textContent = c.weight;
  const icons = document.createElement('div');
  icons.className = 'mix-icons';
  const mkIcon = (act, title) => {
    const b = document.createElement('button');
    b.className = 'mix-icon';
    b.innerHTML = ICON[act];
    b.title = title;
    return b;
  };
  const editBtn = mkIcon('edit', 'Enter a hex value');
  const pickBtn = mkIcon('pick', 'Pick a lighter / darker shade');
  const delBtn  = mkIcon('del', c.removable ? 'Remove this color' : 'Remove from mix');
  editBtn.addEventListener('click', () => openPicker(c, editBtn, true));
  pickBtn.addEventListener('click', () => openPicker(c, pickBtn));
  delBtn.addEventListener('click', () => removeColor(c));
  icons.append(editBtn, pickBtn, delBtn);
  bar.append(count, icons);

  const ctrl = document.createElement('div');
  ctrl.className = 'mix-box-ctrl';
  const minus = document.createElement('button');
  minus.className = 'mix-step';
  minus.textContent = '−';
  minus.title = 'Subtract';
  const plus = document.createElement('button');
  plus.className = 'mix-step';
  plus.textContent = '+';
  plus.title = 'Add';
  minus.addEventListener('click', () => { c.weight = Math.max(0, c.weight - 1); update(c); });
  plus.addEventListener('click',  () => { c.weight += 1; update(c); });
  ctrl.append(minus, plus);

  box.append(swatch, bar, ctrl);
  c._box = box; c._count = count; c._swatch = swatch;
  updateBoxState(c);
  return box;
}

function updateBoxState(c) {
  if (!c._box) return;
  c._count.textContent = c.weight;
  c._box.classList.toggle('active', c.weight > 0);
}

function update(c) {        // after a weight change
  updateBoxState(c);
  renderOutput();
}

function removeColor(c) {
  if (c.removable) {
    colors = colors.filter(x => x !== c);
    buildGrid();
  } else {
    c.weight = 0;
    updateBoxState(c);
  }
  closePicker();
  renderOutput();
}

function addCustomColor() {
  const c = { id: nextId++, name: 'Custom', hex: '#FF0000', hue: 0, weight: 1,
              removable: true, spectrum: true, original: '#FF0000' };
  colors.push(c);
  buildGrid();
  renderOutput();
  setTimeout(() => openPicker(c, c._swatch), 0);
}

function buildGrid() {
  const grid = document.getElementById('mixerGrid');
  grid.innerHTML = '';
  for (const c of colors) grid.appendChild(makeBox(c));
  const add = document.createElement('button');
  add.className = 'mix-add';
  add.innerHTML = '<span>+</span>';
  add.title = 'Add a custom color';
  add.addEventListener('click', addCustomColor);
  grid.appendChild(add);
}

// ── Shade picker (SV square for a fixed hue) ─────────────────────────────────
let picker, pickerColor = null;

function ensurePicker() {
  if (picker) return picker;
  picker = document.createElement('div');
  picker.className = 'mix-picker';
  picker.hidden = true;
  picker.innerHTML =
    '<div class="mix-picker-hd"><span class="mp-name"></span>' +
    '<button class="mp-close" title="Close">✕</button></div>' +
    '<canvas class="mp-canvas" width="240" height="160"></canvas>' +
    '<div class="mp-hue" hidden><div class="mp-hue-thumb"></div></div>' +
    '<div class="mix-picker-row"><span class="mp-prev"></span>' +
    '<input class="mp-hex" maxlength="7" spellcheck="false">' +
    '<button class="mp-reset" title="Restore original color">Reset</button></div>';
  document.body.appendChild(picker);

  // Saturation/value square
  const canvas = picker.querySelector('.mp-canvas');
  const pickSV = e => {
    const r = canvas.getBoundingClientRect();
    const s = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    const [rr, gg, bb] = hsvToRgb(pickerColor.hue, s, v);
    setColor(pickerColor, rgbToHex(rr, gg, bb), false);
  };
  let dragSV = false;
  canvas.addEventListener('pointerdown', e => { dragSV = true; canvas.setPointerCapture(e.pointerId); pickSV(e); });
  canvas.addEventListener('pointermove', e => { if (dragSV) pickSV(e); });
  canvas.addEventListener('pointerup',   () => { dragSV = false; });

  // Full-spectrum hue strip (custom colors only)
  const hue = picker.querySelector('.mp-hue');
  const pickHue = e => {
    const r = hue.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const [, s, v] = rgbToHsv(...hexToRgb(pickerColor.hex));
    pickerColor.hue = frac * 360;
    const [rr, gg, bb] = hsvToRgb(pickerColor.hue, s || 1, v || 1);
    setColor(pickerColor, rgbToHex(rr, gg, bb), false);
  };
  let dragHue = false;
  hue.addEventListener('pointerdown', e => { dragHue = true; hue.setPointerCapture(e.pointerId); pickHue(e); });
  hue.addEventListener('pointermove', e => { if (dragHue) pickHue(e); });
  hue.addEventListener('pointerup',   () => { dragHue = false; });

  picker.querySelector('.mp-close').addEventListener('click', closePicker);
  picker.querySelector('.mp-reset').addEventListener('click', () => setColor(pickerColor, pickerColor.original, true));
  const hexInput = picker.querySelector('.mp-hex');
  hexInput.addEventListener('change', () => {
    let v = hexInput.value.trim();
    if (!v.startsWith('#')) v = '#' + v;
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v)) setColor(pickerColor, v, true);
    else hexInput.value = pickerColor.hex;
  });
  return picker;
}

function updateHueThumb() {
  const thumb = picker.querySelector('.mp-hue-thumb');
  thumb.style.left = (pickerColor.hue / 360 * 100) + '%';
}

function drawPicker() {
  const canvas = picker.querySelector('.mp-canvas');
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const [pr, pg, pb] = hsvToRgb(pickerColor.hue, 1, 1);
  ctx.fillStyle = `rgb(${pr},${pg},${pb})`; ctx.fillRect(0, 0, w, h);
  const wg = ctx.createLinearGradient(0, 0, w, 0);
  wg.addColorStop(0, 'rgba(255,255,255,1)'); wg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = wg; ctx.fillRect(0, 0, w, h);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, 'rgba(0,0,0,0)'); bg.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  // cursor at current s/v
  const [, s, v] = rgbToHsv(...hexToRgb(pickerColor.hex));
  const cx = s * w, cy = (1 - v) * h;
  ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1; ctx.stroke();
}

function setColor(c, hex, syncHue) {
  c.hex = hex.toUpperCase();
  if (syncHue) c.hue = rgbToHsv(...hexToRgb(hex))[0];
  if (c._swatch) c._swatch.style.background = c.hex;
  if (c._hexLabel) c._hexLabel.textContent = c.hex;
  if (picker && !picker.hidden && pickerColor === c) {
    picker.querySelector('.mp-prev').style.background = c.hex;
    picker.querySelector('.mp-hex').value = c.hex;
    drawPicker();
    if (c.spectrum) updateHueThumb();
  }
  renderOutput();
}

function openPicker(c, anchor, focusHex) {
  ensurePicker();
  pickerColor = c;
  picker.querySelector('.mp-name').textContent = c.name;
  picker.querySelector('.mp-prev').style.background = c.hex;
  picker.querySelector('.mp-hex').value = c.hex;
  const hue = picker.querySelector('.mp-hue');
  hue.hidden = !c.spectrum;
  picker.hidden = false;
  drawPicker();
  if (c.spectrum) updateHueThumb();

  const r = anchor.getBoundingClientRect();
  const pw = 268, ph = c.spectrum ? 292 : 262;
  let left = r.left, top = r.bottom + 8;
  left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
  if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 8);
  picker.style.left = left + 'px';
  picker.style.top = top + 'px';
  if (focusHex) picker.querySelector('.mp-hex').focus();
}

function closePicker() {
  if (picker) picker.hidden = true;
  pickerColor = null;
}

document.addEventListener('pointerdown', e => {
  if (picker && !picker.hidden && !picker.contains(e.target) && !e.target.closest('.mix-box')) closePicker();
});

// ── Wire up ──────────────────────────────────────────────────────────────────
function init() {
  buildGrid();
  renderOutput();

  document.getElementById('mixSpace').addEventListener('change', e => {
    SPACE.value = e.target.value; renderOutput();
  });
  document.getElementById('mixReset').addEventListener('click', () => {
    colors = baseColors(); buildGrid(); closePicker(); renderOutput();
  });
  document.getElementById('mixClear').addEventListener('click', () => {
    for (const c of colors) c.weight = 0;
    colors.forEach(updateBoxState); renderOutput();
  });

  // copy output values on click
  [['mixHex', () => document.getElementById('mixHex').textContent],
   ['mixRgb', () => document.getElementById('mixRgb').textContent],
   ['mixHsl', () => document.getElementById('mixHsl').textContent]]
    .forEach(([id, get]) => {
      const el = document.getElementById(id);
      el.parentElement.classList.add('copyable');
      el.parentElement.addEventListener('click', () => {
        const t = get(); if (t && t !== '—') copyText(el.parentElement, t);
      });
    });
}

document.addEventListener('DOMContentLoaded', init);
