// ── Color Harmonies page — live harmony explorer ───────────────────────────

const BASE_S = 70;   // fixed saturation/lightness so swatches stay vivid
const BASE_L = 55;

// Each harmony: the colormath type, the angles involved, and why it works.
const HARMONIES = [
  {
    name: 'Complementary', type: 'complementary', angles: '180° apart',
    desc: 'Two opposite hues. Maximum contrast and energy — ideal when one color should command attention against the other.'
  },
  {
    name: 'Analogous', type: 'analogous', angles: '±30°',
    desc: 'A hue and its two neighbors. Low contrast and highly unified — serene, natural-looking palettes.'
  },
  {
    name: 'Split-Complementary', type: 'split', angles: '150° & 210°',
    desc: 'A base plus the two hues beside its complement. Strong contrast, but softer and easier to balance than pure complementary.'
  },
  {
    name: 'Triadic', type: 'triadic', angles: '120° apart',
    desc: 'Three evenly spaced hues. Vibrant and balanced, always spanning warm and cool — let one lead and keep the others as accents.'
  },
  {
    name: 'Tetradic (Rectangle)', type: 'rectangle', angles: 'two pairs',
    desc: 'Two complementary pairs forming a rectangle. Rich and varied; works best with one dominant color and careful warm/cool balance.'
  },
  {
    name: 'Square', type: 'tetradic', angles: '90° apart',
    desc: 'Four hues at equal quarter-turns. The fullest, most colorful scheme — bold, balanced, and demanding of restraint.'
  },
];

const grid       = document.getElementById('harmGrid');
const hueSlider  = document.getElementById('harmHue');
const hueValEl   = document.getElementById('harmHueVal');
const baseChip   = document.getElementById('harmBaseChip');

// Build the static card shells once; only swatches + hexes update on input.
HARMONIES.forEach((h, i) => {
  const card = document.createElement('div');
  card.className = 'harm-card';
  card.innerHTML =
    `<div class="harm-card-head">
       <h3 class="harm-card-title">${h.name}</h3>
       <span class="harm-card-angle">${h.angles}</span>
     </div>
     <div class="harm-swatches" data-idx="${i}"></div>
     <p class="harm-card-desc">${h.desc}</p>`;
  grid.appendChild(card);
});

function render(hue) {
  hueValEl.textContent = hue + '°';
  baseChip.style.background = swatchHex(hue, BASE_S, BASE_L);

  HARMONIES.forEach((h, i) => {
    const colors = harmonyColors(hue, BASE_S, BASE_L, h.type);
    const row = grid.querySelector(`.harm-swatches[data-idx="${i}"]`);
    row.innerHTML = colors.map((c, j) => {
      const hex = swatchHex(c.h, c.s, c.l);
      const base = j === 0 ? ' is-base' : '';
      return `<div class="harm-swatch${base}" style="background:${hex}" data-hex="${hex}" title="${hex}">
                <span class="harm-swatch-hex">${hex}</span>
              </div>`;
    }).join('');
  });
}

hueSlider.addEventListener('input', () => render(Number(hueSlider.value)));

// ── Copy-to-clipboard on swatches ──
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

grid.addEventListener('click', e => {
  const sw = e.target.closest('.harm-swatch');
  if (sw) copyWithFeedback(sw, sw.dataset.hex);
});

// Init
render(Number(hueSlider.value));
