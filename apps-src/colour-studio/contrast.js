/* Contrast Checker — WCAG 2.1 AA/AAA pairing check.
   Faithful port of the Figma ContrastChecker component. */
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

  function relLum(h, s, l) {
    const hd = l / 100;
    const a = (s * Math.min(hd, 1 - hd)) / 100;
    const f = (n) => {
      const k = (n + h / 30) % 12;
      return hd - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    };
    const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(f(0)) + 0.7152 * lin(f(8)) + 0.0722 * lin(f(4));
  }

  const contrast = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

  function badge(ratio, large) {
    const aa = large ? 3 : 4.5, aaa = large ? 4.5 : 7;
    if (ratio >= aaa) return { pass: true, level: 'AAA' };
    if (ratio >= aa) return { pass: true, level: 'AA' };
    return { pass: false, level: 'Fail' };
  }

  const $ = (id) => document.getElementById(id);
  const base = { h: 168, s: 76, l: 42 };

  const els = {
    swatch: $('baseSwatch'), hue: $('hueSlider'), sat: $('satSlider'), lit: $('litSlider'),
    hueVal: $('hueVal'), satVal: $('satVal'), litVal: $('litVal'), hex: $('baseHex'),
    ctrSwatch: $('ctrSwatch'), ctrHex: $('ctrHex'), ctrLum: $('ctrLum'), grid: $('ctrGrid'),
    fgColor: $('fgColor'), fgHex: $('fgHex'), bgColor: $('bgColor'), bgHex: $('bgHex'),
    preview: $('ctrPreview'), previewSmall: $('ctrPreviewSmall'), ratio: $('ctrRatio'), levels: $('ctrLevels'),
  };

  const wcagLevels = [
    { label: 'AA — Normal text', threshold: 4.5 },
    { label: 'AA — Large text (18pt / 14pt bold)', threshold: 3 },
    { label: 'AAA — Normal text', threshold: 7 },
    { label: 'AAA — Large text', threshold: 4.5 },
  ];

  function syncTracks() {
    els.hue.style.background = 'linear-gradient(to right,hsl(0,90%,55%),hsl(60,90%,55%),hsl(120,90%,55%),hsl(180,90%,55%),hsl(240,90%,55%),hsl(300,90%,55%),hsl(360,90%,55%))';
    els.sat.style.background = `linear-gradient(to right,hsl(${base.h},0%,${base.l}%),hsl(${base.h},100%,${base.l}%))`;
    els.lit.style.background = `linear-gradient(to right,#000,hsl(${base.h},${base.s}%,50%),#fff)`;
  }

  function badgeHTML(b) {
    const cls = b.pass ? 'pass' : 'fail';
    return `<span class="ctr-badge ${cls}">${b.level}</span>`;
  }

  function renderBase() {
    const hex = hslToHex(base.h, base.s, base.l);
    const lum = relLum(base.h, base.s, base.l);
    els.swatch.style.background = hex;
    els.ctrSwatch.style.background = hex;
    els.ctrHex.textContent = hex.toUpperCase();
    els.ctrLum.textContent = lum.toFixed(4);
    if (document.activeElement !== els.hueVal) els.hueVal.value = Math.round(base.h);
    if (document.activeElement !== els.satVal) els.satVal.value = Math.round(base.s);
    if (document.activeElement !== els.litVal) els.litVal.value = Math.round(base.l);
    if (document.activeElement !== els.hex) els.hex.value = hex.toUpperCase();
    syncTracks();

    const presets = [
      { label: 'Color on White', fg: base, bg: { h: 0, s: 0, l: 100 } },
      { label: 'Color on Black', fg: base, bg: { h: 0, s: 0, l: 4 } },
      { label: 'White on Color', fg: { h: 0, s: 0, l: 100 }, bg: base },
      { label: 'Black on Color', fg: { h: 0, s: 0, l: 4 }, bg: base },
      { label: 'Color on Dark', fg: base, bg: { h: 0, s: 0, l: 8 } },
      { label: 'Color on Paper', fg: base, bg: { h: 40, s: 10, l: 96 } },
    ];

    els.grid.innerHTML = '';
    presets.forEach((p) => {
      const fgHex = hslToHex(p.fg.h, p.fg.s, p.fg.l);
      const bgHex = hslToHex(p.bg.h, p.bg.s, p.bg.l);
      const ratio = contrast(relLum(p.fg.h, p.fg.s, p.fg.l), relLum(p.bg.h, p.bg.s, p.bg.l));
      const cell = document.createElement('div');
      cell.className = 'ctr-card';
      cell.innerHTML =
        `<div class="ctr-card-prev" style="background:${bgHex}">` +
          `<p class="ctr-card-aa" style="color:${fgHex}">Aa</p>` +
          `<p class="ctr-card-sample" style="color:${fgHex}">Sample text</p>` +
        `</div>` +
        `<p class="ctr-card-lbl">${p.label}</p>` +
        `<div class="ctr-card-foot">` +
          `<span class="ctr-card-ratio">${ratio.toFixed(2)}<span class="ctr-ratio-suffix">:1</span></span>` +
          `<span class="ctr-card-badges">${badgeHTML(badge(ratio, false))}<span class="ctr-lg">LG</span>${badgeHTML(badge(ratio, true))}</span>` +
        `</div>`;
      els.grid.appendChild(cell);
    });
  }

  function renderCustom() {
    const fg = els.fgHex.value, bg = els.bgHex.value;
    const fgHsl = hexToHsl(fg) || { h: 0, s: 0, l: 100 };
    const bgHsl = hexToHsl(bg) || { h: 0, s: 0, l: 0 };
    const ratio = contrast(relLum(fgHsl.h, fgHsl.s, fgHsl.l), relLum(bgHsl.h, bgHsl.s, bgHsl.l));
    els.preview.style.background = bg;
    els.preview.style.color = fg;
    els.previewSmall.textContent = `Small text · 12px · ${fg} on ${bg}`;
    els.ratio.textContent = ratio.toFixed(2);
    els.levels.innerHTML = '';
    wcagLevels.forEach((lv) => {
      const pass = ratio >= lv.threshold;
      const row = document.createElement('div');
      row.className = 'ctr-level';
      row.innerHTML =
        `<span class="ctr-level-mark ${pass ? 'pass' : 'fail'}">${pass ? '✓' : '✕'}</span>` +
        `<span class="ctr-level-lbl">${lv.label}</span>` +
        `<span class="ctr-level-th">${lv.threshold}:1</span>`;
      els.levels.appendChild(row);
    });
  }

  function isValidHex(v) { return /^#?([a-f\d]{6})$/i.test((v || '').trim()); }

  els.hue.addEventListener('input', () => { base.h = +els.hue.value; renderBase(); });
  els.sat.addEventListener('input', () => { base.s = +els.sat.value; renderBase(); });
  els.lit.addEventListener('input', () => { base.l = +els.lit.value; renderBase(); });
  els.hex.addEventListener('input', () => {
    const hsl = hexToHsl(els.hex.value);
    if (hsl) { base.h = hsl.h; base.s = hsl.s; base.l = hsl.l; els.hue.value = hsl.h; els.sat.value = hsl.s; els.lit.value = hsl.l; renderBase(); }
  });

  function bindPair(colorEl, hexEl) {
    colorEl.addEventListener('input', () => { hexEl.value = colorEl.value; renderCustom(); });
    hexEl.addEventListener('input', () => { if (isValidHex(hexEl.value)) { colorEl.value = hexEl.value.startsWith('#') ? hexEl.value : '#' + hexEl.value; } renderCustom(); });
  }
  bindPair(els.fgColor, els.fgHex);
  bindPair(els.bgColor, els.bgHex);

  function bindNumInput(input, slider, key, max) {
    input.addEventListener('input', () => {
      let v = parseInt(input.value, 10);
      if (isNaN(v)) return;
      v = Math.max(0, Math.min(max, v));
      base[key] = v; slider.value = v; renderBase();
    });
    input.addEventListener('blur', () => { input.value = Math.round(base[key]); });
  }
  bindNumInput(els.hueVal, els.hue, 'h', 360);
  bindNumInput(els.satVal, els.sat, 's', 100);
  bindNumInput(els.litVal, els.lit, 'l', 100);

  document.getElementById('resetBtn').addEventListener('click', () => {
    base.h = 180; base.s = 50; base.l = 50;
    els.hue.value = 180; els.sat.value = 50; els.lit.value = 50;
    renderBase();
  });

  renderBase();
  renderCustom();
})();
