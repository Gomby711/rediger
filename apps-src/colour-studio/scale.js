/* Color Scale — Tailwind-style 50–950 tonal ramp from a base color.
   Faithful port of the Figma ColorScale component. */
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

  function hexToHsl(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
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

  const STEPS = [
    { name: '50', l: 97, sm: 0.12 }, { name: '100', l: 94, sm: 0.22 },
    { name: '200', l: 86, sm: 0.42 }, { name: '300', l: 75, sm: 0.58 },
    { name: '400', l: 63, sm: 0.78 }, { name: '500', l: 51, sm: 1.0 },
    { name: '600', l: 41, sm: 1.0 }, { name: '700', l: 33, sm: 0.95 },
    { name: '800', l: 25, sm: 0.85 }, { name: '900', l: 17, sm: 0.7 },
    { name: '950', l: 11, sm: 0.55 },
  ];

  const $ = (id) => document.getElementById(id);
  const base = { h: 211, s: 92, l: 51 };

  const els = {
    swatch: $('baseSwatch'), hue: $('hueSlider'), sat: $('satSlider'), lit: $('litSlider'),
    hueVal: $('hueVal'), satVal: $('satVal'), litVal: $('litVal'), hex: $('baseHex'),
    readout: $('baseReadout'), bar: $('scaleBar'), rows: $('scaleRows'), copyVars: $('copyVars'),
  };

  let copyTimer = null;
  function flash(el, label, done) {
    el.classList.add('copied');
    if (label !== undefined) { const t = el.textContent; el.textContent = done; setTimeout(() => { el.textContent = t; }, 1400); }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => document.querySelectorAll('.copied').forEach((n) => n.classList.remove('copied')), 1400);
  }

  function compute() {
    return STEPS.map((step) => {
      const s = Math.min(100, base.s * step.sm);
      const hex = hslToHex(base.h, s, step.l);
      const lum = relLum(base.h, s, step.l);
      const aa = Math.max(contrast(lum, 0), contrast(lum, 1)) >= 4.5;
      const textColor = contrast(lum, 0) > contrast(lum, 1) ? '#000' : '#fff';
      return { name: step.name, h: base.h, s, l: step.l, hex, aa, textColor };
    });
  }

  function syncTracks() {
    els.hue.style.background = 'linear-gradient(to right,hsl(0,90%,55%),hsl(60,90%,55%),hsl(120,90%,55%),hsl(180,90%,55%),hsl(240,90%,55%),hsl(300,90%,55%),hsl(360,90%,55%))';
    els.sat.style.background = `linear-gradient(to right,hsl(${base.h},0%,${base.l}%),hsl(${base.h},100%,${base.l}%))`;
    els.lit.style.background = `linear-gradient(to right,#000,hsl(${base.h},${base.s}%,50%),#fff)`;
  }

  function render() {
    const scale = compute();
    els.swatch.style.background = hslToHex(base.h, base.s, base.l);
    if (document.activeElement !== els.hueVal) els.hueVal.value = Math.round(base.h);
    if (document.activeElement !== els.satVal) els.satVal.value = Math.round(base.s);
    if (document.activeElement !== els.litVal) els.litVal.value = Math.round(base.l);
    els.readout.innerHTML = `Base &mdash; ${hslToHex(base.h, base.s, base.l).toUpperCase()}`;
    if (document.activeElement !== els.hex) els.hex.value = hslToHex(base.h, base.s, base.l).toUpperCase();
    syncTracks();

    els.bar.innerHTML = '';
    scale.forEach((st) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'scale-cell';
      cell.style.background = st.hex;
      cell.style.color = st.textColor;
      cell.innerHTML = `<span class="scale-cell-name">${st.name}</span>` +
        `<span class="scale-cell-foot"><span class="scale-cell-hex">${st.hex.toUpperCase()}</span>` +
        `${st.aa ? '<span class="scale-cell-aa">AA</span>' : ''}</span>`;
      cell.addEventListener('click', () => { navigator.clipboard.writeText(st.hex.toUpperCase()); cell.classList.add('copied'); setTimeout(() => cell.classList.remove('copied'), 1000); });
      els.bar.appendChild(cell);
    });

    els.rows.innerHTML = '';
    scale.forEach((st) => {
      const row = document.createElement('div');
      row.className = 'scale-row';
      row.innerHTML =
        `<span class="scale-step"><span class="scale-chip" style="background:${st.hex}"></span>${st.name}</span>` +
        `<span class="scale-c-hex">${st.hex.toUpperCase()}</span>` +
        `<span class="scale-c-dim">${Math.round(st.h)}° ${Math.round(st.s)}%</span>` +
        `<span class="scale-c-dim">${st.l}%</span>` +
        `<span class="scale-wcag${st.aa ? ' pass' : ''}">${st.aa ? 'AA' : '—'}</span>` +
        `<span class="scale-c-copy">Copy</span>`;
      row.querySelector('.scale-c-copy').addEventListener('click', () => {
        navigator.clipboard.writeText(st.hex.toUpperCase());
        const c = row.querySelector('.scale-c-copy'); c.textContent = 'Copied'; c.classList.add('pass');
        setTimeout(() => { c.textContent = 'Copy'; c.classList.remove('pass'); }, 1400);
      });
      els.rows.appendChild(row);
    });
  }

  els.hue.addEventListener('input', () => { base.h = +els.hue.value; render(); });
  els.sat.addEventListener('input', () => { base.s = +els.sat.value; render(); });
  els.lit.addEventListener('input', () => { base.l = +els.lit.value; render(); });
  els.hex.addEventListener('input', () => {
    const hsl = hexToHsl(els.hex.value);
    if (hsl) { base.h = hsl.h; base.s = hsl.s; base.l = hsl.l; els.hue.value = hsl.h; els.sat.value = hsl.s; els.lit.value = hsl.l; render(); }
  });
  els.copyVars.addEventListener('click', () => {
    const lines = compute().map((s) => `  --color-${s.name}: ${s.hex};`).join('\n');
    navigator.clipboard.writeText(`:root {\n${lines}\n}`);
    els.copyVars.textContent = 'Copied'; els.copyVars.classList.add('copied');
    setTimeout(() => { els.copyVars.textContent = 'Copy CSS vars'; els.copyVars.classList.remove('copied'); }, 1500);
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
