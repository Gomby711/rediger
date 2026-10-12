export interface ResizeOptions {
  enabled: boolean;
  width: number;
  height: number;
  maintainAspect: boolean;
  method: "triangle" | "catrom" | "mitchell" | "lanczos3" | "hqx" | "magicKernel" | "magicKernelSharp2013" | "magicKernelSharp2021";
}

export interface QuantizeOptions {
  enabled: boolean;
  colors: number;
  dither: boolean;
}

export async function applyResize(imageData: ImageData, options: ResizeOptions): Promise<ImageData> {
  const { default: resize } = await import("@jsquash/resize");
  return resize(imageData, {
    width: Math.max(1, Math.round(options.width)),
    height: Math.max(1, Math.round(options.height)),
    method: options.method,
  });
}

/**
 * Real median-cut colour quantizer with optional Floyd-Steinberg dithering.
 * Squoosh's own "Reduce palette" uses libimagequant, which isn't published
 * as a standalone browser wasm package, so this implements the same class
 * of algorithm (box-split quantization + error-diffusion dithering) rather
 * than faking the feature.
 */
export function applyQuantize(imageData: ImageData, options: QuantizeOptions): ImageData {
  const { width, height, data } = imageData;
  const pixelCount = width * height;

  // Sample at most 16384 pixels for palette generation to stay fast on large images
  const step = Math.max(1, Math.floor(pixelCount / 16384));
  const samplePixels: Array<[number, number, number]> = [];
  for (let i = 0; i < pixelCount; i += step) {
    const o = i * 4;
    samplePixels.push([data[o], data[o + 1], data[o + 2]]);
  }
  const palette = medianCut(samplePixels, Math.max(2, Math.min(256, options.colors)));

  // Build a 5-bit-per-channel lookup table (32³ = 32768 entries) for O(1) nearest-colour lookup
  const LUT = 32;
  const lut = new Uint8Array(LUT * LUT * LUT * 3);
  for (let ri = 0; ri < LUT; ri++) {
    for (let gi = 0; gi < LUT; gi++) {
      for (let bi = 0; bi < LUT; bi++) {
        const r = Math.round(ri * 255 / (LUT - 1));
        const g = Math.round(gi * 255 / (LUT - 1));
        const b = Math.round(bi * 255 / (LUT - 1));
        const [nr, ng, nb] = nearestColor(palette, r, g, b);
        const idx = (ri * LUT * LUT + gi * LUT + bi) * 3;
        lut[idx] = nr; lut[idx + 1] = ng; lut[idx + 2] = nb;
      }
    }
  }
  const lutNearest = (r: number, g: number, b: number): [number, number, number] => {
    const idx = ((r >> 3) * LUT * LUT + (g >> 3) * LUT + (b >> 3)) * 3;
    return [lut[idx], lut[idx + 1], lut[idx + 2]];
  };

  const out = new Uint8ClampedArray(data);

  if (!options.dither) {
    for (let i = 0; i < pixelCount; i++) {
      const o = i * 4;
      const [r, g, b] = lutNearest(out[o], out[o + 1], out[o + 2]);
      out[o] = r; out[o + 1] = g; out[o + 2] = b;
    }
    return new ImageData(out, width, height);
  }

  // Floyd-Steinberg error diffusion over a float working buffer.
  const buf = new Float32Array(pixelCount * 3);
  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    buf[i * 3] = data[o];
    buf[i * 3 + 1] = data[o + 1];
    buf[i * 3 + 2] = data[o + 2];
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const r = clamp255(buf[idx * 3]);
      const g = clamp255(buf[idx * 3 + 1]);
      const b = clamp255(buf[idx * 3 + 2]);
      const [nr, ng, nb] = lutNearest(r, g, b);

      const o = idx * 4;
      out[o] = nr; out[o + 1] = ng; out[o + 2] = nb;

      diffuseError(buf, width, height, x, y, r - nr, g - ng, b - nb);
    }
  }

  return new ImageData(out, width, height);
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function diffuseError(
  buf: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  er: number,
  eg: number,
  eb: number,
) {
  const add = (dx: number, dy: number, factor: number) => {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || nx >= width || ny < 0 || ny >= height) return;
    const i = (ny * width + nx) * 3;
    buf[i] += er * factor;
    buf[i + 1] += eg * factor;
    buf[i + 2] += eb * factor;
  };
  add(1, 0, 7 / 16);
  add(-1, 1, 3 / 16);
  add(0, 1, 5 / 16);
  add(1, 1, 1 / 16);
}

interface ColorBox {
  pixels: Array<[number, number, number]>;
}

function medianCut(pixels: Array<[number, number, number]>, numColors: number): Array<[number, number, number]> {
  let boxes: ColorBox[] = [{ pixels }];

  while (boxes.length < numColors) {
    let boxIndex = -1;
    let maxRange = -1;
    let channel = 0;

    boxes.forEach((box, i) => {
      if (box.pixels.length <= 1) return;
      for (let c = 0; c < 3; c++) {
        let min = 255;
        let max = 0;
        for (const p of box.pixels) {
          if (p[c] < min) min = p[c];
          if (p[c] > max) max = p[c];
        }
        const range = max - min;
        if (range > maxRange) {
          maxRange = range;
          boxIndex = i;
          channel = c;
        }
      }
    });

    if (boxIndex === -1) break;

    const box = boxes[boxIndex];
    box.pixels.sort((a, b) => a[channel] - b[channel]);
    const mid = Math.floor(box.pixels.length / 2);
    boxes.splice(boxIndex, 1, { pixels: box.pixels.slice(0, mid) }, { pixels: box.pixels.slice(mid) });
  }

  return boxes
    .filter((box) => box.pixels.length > 0)
    .map((box) => {
      const n = box.pixels.length;
      let r = 0;
      let g = 0;
      let b = 0;
      for (const p of box.pixels) {
        r += p[0];
        g += p[1];
        b += p[2];
      }
      return [Math.round(r / n), Math.round(g / n), Math.round(b / n)] as [number, number, number];
    });
}

function nearestColor(palette: Array<[number, number, number]>, r: number, g: number, b: number): [number, number, number] {
  let best = palette[0];
  let bestDist = Infinity;
  for (const c of palette) {
    const dr = r - c[0];
    const dg = g - c[1];
    const db = b - c[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  }
  return best;
}
