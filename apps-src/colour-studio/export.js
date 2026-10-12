/* Export Palette — harmony palette generator + CSS/Tailwind/SCSS/JSON/Figma export.
   Faithful port of the Figma ExportPanel component. */
(function () {
  'use strict';

  function hslToHex(h, s, l) {
    const hd = l / 100;
    const a = (s * Math.min(hd, 1 - hd)) / 100;
    const f = (n) => {
      const k = (n + h / 30) % 12;
      return Math.round(255 * (hd - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)))
        .toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  }

  function hslToRgb(h, s, l) {
    const hd = l / 100;
    const a = (s * Math.min(hd, 1 - hd)) / 100;
    const f = (n) => {
      const k = (n + h / 30) % 12;
      return Math.round(255 * (hd - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)));
    };
    return { r: f(0), g: f(8), b: f(4) };
  }

  function hexToHsl(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec((hex || '').trim());
    if (!m) return null;
    let r = parseInt(m[1], 16) / 255, g = parseInt(m[2], 16) / 255, b = parseInt(m[3], 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0; const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  const NAMES = ['primary', 'secondary', 'tertiary', 'quaternary'];
  const $ = (id) => document.getElementById(id);
  const base = { h: 262, s: 72, l: 55 };
  let harmony = 'triadic';
  let fmt = 'css';

  const els = {
    swatch: $('baseSwatch'), hue: $('hueSlider'), sat: $('satSlider'), lit: $('litSlider'),
    hueVal: $('hueVal'), satVal: $('satVal'), litVal: $('litVal'),
    harmonySel: $('harmonySelect'), strip: $('expStrip'), tabs: $('expTabs'),
    code: $('expCode'), copy: $('expCopy'), download: $('expDownload'),
  };

  function harmonyColors() {
    const { h, s, l } = base;
    switch (harmony) {
      case 'complementary': return [{ h, s, l }, { h: (h + 180) % 360, s, l }];
      case 'split-complementary': return [{ h, s, l }, { h: (h + 150) % 360, s, l }, { h: (h + 210) % 360, s, l }];
      case 'analogous': return [{ h: (h - 30 + 360) % 360, s, l }, { h, s, l }, { h: (h + 30) % 360, s, l }];
      case 'triadic': return [{ h, s, l }, { h: (h + 120) % 360, s, l }, { h: (h + 240) % 360, s, l }];
      case 'tetradic': return [{ h, s, l }, { h: (h + 60) % 360, s, l }, { h: (h + 180) % 360, s, l }, { h: (h + 240) % 360, s, l }];
      case 'square': return [{ h, s, l }, { h: (h + 90) % 360, s, l }, { h: (h + 180) % 360, s, l }, { h: (h + 270) % 360, s, l }];
      default: return [{ h, s, l }];
    }
  }

  function generate(colors) {
    switch (fmt) {
      case 'css': {
        const lines = [':root {'];
        colors.forEach((c, i) => {
          const hex = hslToHex(c.h, c.s, c.l); const { r, g, b } = hslToRgb(c.h, c.s, c.l);
          const name = NAMES[i] || `color-${i + 1}`;
          lines.push(`  --color-${name}: ${hex};`);
          lines.push(`  --color-${name}-rgb: ${r}, ${g}, ${b};`);
          lines.push(`  --color-${name}-hsl: ${c.h}, ${c.s}%, ${c.l}%;`);
        });
        return lines.concat('}').join('\n');
      }
      case 'tailwind': {
        const entries = colors.map((c, i) => `      '${NAMES[i] || `color-${i + 1}`}': '${hslToHex(c.h, c.s, c.l)}',`);
        return `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n${entries.join('\n')}\n      },\n    },\n  },\n};`;
      }
      case 'scss': {
        const lines = [`// ${harmony} palette`];
        colors.forEach((c, i) => lines.push(`$${NAMES[i] || `color-${i + 1}`}: ${hslToHex(c.h, c.s, c.l)};`));
        lines.push('');
        colors.forEach((c, i) => lines.push(`$${NAMES[i] || `color-${i + 1}`}-hsl: hsl(${c.h}, ${c.s}%, ${c.l}%);`));
        return lines.join('\n');
      }
      case 'json': {
        const tokens = {};
        colors.forEach((c, i) => {
          const name = NAMES[i] || `color-${i + 1}`; const { r, g, b } = hslToRgb(c.h, c.s, c.l);
          tokens[name] = { $value: hslToHex(c.h, c.s, c.l), $type: 'color', hsl: `hsl(${c.h}, ${c.s}%, ${c.l}%)`, rgb: `rgb(${r}, ${g}, ${b})` };
        });
        return JSON.stringify({ harmony, colors: tokens }, null, 2);
      }
      case 'figma': {
        const vars = colors.map((c, i) => {
          const hex = hslToHex(c.h, c.s, c.l); const { r, g, b } = hslToRgb(c.h, c.s, c.l);
          const name = NAMES[i] || `color-${i + 1}`;
          return `  {\n    "name": "${harmony}/${name}",\n    "value": { "r": ${(r / 255).toFixed(4)}, "g": ${(g / 255).toFixed(4)}, "b": ${(b / 255).toFixed(4)}, "a": 1 },\n    "hex": "${hex}"\n  }`;
        });
        return `[\n${vars.join(',\n')}\n]`;
      }
    }
    return '';
  }

  function syncTracks() {
    els.hue.style.background = 'linear-gradient(to right,hsl(0,90%,55%),hsl(60,90%,55%),hsl(120,90%,55%),hsl(180,90%,55%),hsl(240,90%,55%),hsl(300,90%,55%),hsl(360,90%,55%))';
    els.sat.style.background = `linear-gradient(to right,hsl(${base.h},0%,${base.l}%),hsl(${base.h},100%,${base.l}%))`;
    els.lit.style.background = `linear-gradient(to right,#000,hsl(${base.h},${base.s}%,50%),#fff)`;
  }

  const FORMATS = [
    { id: 'css', label: 'CSS' }, { id: 'tailwind', label: 'Tailwind' },
    { id: 'scss', label: 'SCSS' }, { id: 'json', label: 'JSON' }, { id: 'figma', label: 'Figma' },
  ];

  function renderTabs() {
    els.tabs.innerHTML = '';
    FORMATS.forEach((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'exp-tab' + (fmt === t.id ? ' active' : '');
      b.textContent = t.label;
      b.addEventListener('click', () => { fmt = t.id; render(); });
      els.tabs.appendChild(b);
    });
  }

  function render() {
    const colors = harmonyColors();
    els.swatch.style.background = hslToHex(base.h, base.s, base.l);
    if (document.activeElement !== els.hueVal) els.hueVal.value = Math.round(base.h);
    if (document.activeElement !== els.satVal) els.satVal.value = Math.round(base.s);
    if (document.activeElement !== els.litVal) els.litVal.value = Math.round(base.l);
    syncTracks();

    els.strip.innerHTML = '';
    colors.forEach((c, i) => {
      const hex = hslToHex(c.h, c.s, c.l);
      const seg = document.createElement('div');
      seg.className = 'exp-seg';
      seg.style.background = hex;
      const dark = c.l > 50;
      seg.innerHTML = `<div class="exp-seg-meta" style="color:${dark ? 'rgba(0,0,0,0.65)' : 'rgba(255,255,255,0.75)'}">` +
        `<span>${NAMES[i] || `color-${i + 1}`}</span><span>${hex.toUpperCase()}</span></div>`;
      els.strip.appendChild(seg);
    });

    renderTabs();
    els.code.textContent = generate(colors);
  }

  els.hue.addEventListener('input', () => { base.h = +els.hue.value; render(); });
  els.sat.addEventListener('input', () => { base.s = +els.sat.value; render(); });
  els.lit.addEventListener('input', () => { base.l = +els.lit.value; render(); });
  els.harmonySel.addEventListener('change', () => { harmony = els.harmonySel.value; render(); });

  els.copy.addEventListener('click', () => {
    navigator.clipboard.writeText(els.code.textContent);
    els.copy.textContent = 'Copied'; els.copy.classList.add('copied');
    setTimeout(() => { els.copy.textContent = 'Copy'; els.copy.classList.remove('copied'); }, 1500);
  });
  els.download.addEventListener('click', () => {
    const exts = { css: 'css', tailwind: 'js', scss: 'scss', json: 'json', figma: 'json' };
    const blob = new Blob([els.code.textContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `colorlab-${harmony}.${exts[fmt]}`; a.click();
    URL.revokeObjectURL(url);
  });

  function bindNumInput(input, slider, key, max) {
    input.addEventListener('input', () => {
      let v = parseInt(input.value, 10);
      if (isNaN(v)) return;
      v = Math.max(0, Math.min(max, v));
      base[key] = v; slider.value = v; render();
    });
    input.addEventListener('blur', () => { input.value = Math.round(base[key]); });
  }
  bindNumInput(els.hueVal, els.hue, 'h', 360);
  bindNumInput(els.satVal, els.sat, 's', 100);
  bindNumInput(els.litVal, els.lit, 'l', 100);

  document.getElementById('resetBtn').addEventListener('click', () => {
    base.h = 180; base.s = 50; base.l = 50;
    els.hue.value = 180; els.sat.value = 50; els.lit.value = 50;
    render();
  });

  render();
})();
