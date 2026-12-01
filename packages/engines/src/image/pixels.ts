/**
 * Pixel-level operations shared by the adjustment and filter tools.
 *
 * Everything works on ImageData rather than CSS filters. The Canvas `filter`
 * property is simpler but it is not supported on OffscreenCanvas everywhere,
 * it cannot express a duotone or a threshold, and it gives no control over
 * how clipping is handled. Doing the arithmetic directly costs a few hundred
 * lines and works identically in every engine.
 */

export type Pixels = ImageData;

/** sRGB luminance weights. Using a plain average makes reds far too dark. */
export const LUMA_R = 0.2126;
export const LUMA_G = 0.7152;
export const LUMA_B = 0.0722;

export const clamp8 = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/**
 * Luma: the weighted sum of gamma-encoded sRGB values.
 *
 * Named luma rather than luminance on purpose. WCAG's relative luminance in
 * data/color.ts linearises each channel first and is the right measure for
 * contrast ratios; this one works on the encoded values and is what image
 * processing means by brightness. Two different functions, two correct names.
 */
export const luma = (r: number, g: number, b: number): number =>
  LUMA_R * r + LUMA_G * g + LUMA_B * b;

export interface Adjustments {
  /** -100..100 */
  brightness: number;
  /** -100..100 */
  contrast: number;
  /** -100..100, where -100 is fully grey */
  saturation: number;
  /** -180..180 degrees */
  hue: number;
  /** 0.1..3, applied as a power curve */
  gamma: number;
}

/**
 * Apply tone and colour adjustments in one pass.
 *
 * Order matters and is deliberate: exposure-like changes (gamma, brightness)
 * before contrast, and saturation last so it operates on the final tones
 * rather than being undone by a later contrast change.
 */
export function adjust(data: Pixels, a: Adjustments): Pixels {
  const d = data.data;

  // Standard contrast factor: maps -100..100 onto a curve through 1 at zero.
  const c = (259 * (a.contrast + 255)) / (255 * (259 - a.contrast));
  const sat = 1 + a.saturation / 100;
  const bright = (a.brightness / 100) * 255;
  const useGamma = a.gamma !== 1;
  const invGamma = 1 / a.gamma;

  // Hue rotation as a 3x3 matrix, precomputed once rather than per pixel.
  const rad = (a.hue * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const m = [
    LUMA_R + cos * (1 - LUMA_R) + sin * -LUMA_R,
    LUMA_G + cos * -LUMA_G + sin * -LUMA_G,
    LUMA_B + cos * -LUMA_B + sin * (1 - LUMA_B),
    LUMA_R + cos * -LUMA_R + sin * 0.143,
    LUMA_G + cos * (1 - LUMA_G) + sin * 0.14,
    LUMA_B + cos * -LUMA_B + sin * -0.283,
    LUMA_R + cos * -LUMA_R + sin * -(1 - LUMA_R),
    LUMA_G + cos * -LUMA_G + sin * LUMA_G,
    LUMA_B + cos * (1 - LUMA_B) + sin * LUMA_B,
  ];
  const useHue = a.hue !== 0;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i]!;
    let g = d[i + 1]!;
    let b = d[i + 2]!;

    if (useGamma) {
      r = 255 * (r / 255) ** invGamma;
      g = 255 * (g / 255) ** invGamma;
      b = 255 * (b / 255) ** invGamma;
    }

    r += bright;
    g += bright;
    b += bright;

    r = c * (r - 128) + 128;
    g = c * (g - 128) + 128;
    b = c * (b - 128) + 128;

    if (useHue) {
      const nr = r * m[0]! + g * m[1]! + b * m[2]!;
      const ng = r * m[3]! + g * m[4]! + b * m[5]!;
      const nb = r * m[6]! + g * m[7]! + b * m[8]!;
      r = nr;
      g = ng;
      b = nb;
    }

    if (sat !== 1) {
      const l = luma(r, g, b);
      r = l + (r - l) * sat;
      g = l + (g - l) * sat;
      b = l + (b - l) * sat;
    }

    d[i] = clamp8(r);
    d[i + 1] = clamp8(g);
    d[i + 2] = clamp8(b);
  }
  return data;
}

export type FilterName = "grayscale" | "sepia" | "invert" | "threshold" | "posterize" | "duotone";

export interface FilterOptions {
  /** threshold cut point, 0..255 */
  level: number;
  /** posterize steps, 2..32 */
  steps: number;
  /** duotone endpoints */
  shadow: [number, number, number];
  highlight: [number, number, number];
}

export function filter(data: Pixels, name: FilterName, o: FilterOptions): Pixels {
  const d = data.data;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!;
    const g = d[i + 1]!;
    const b = d[i + 2]!;

    switch (name) {
      case "grayscale": {
        const l = clamp8(luma(r, g, b));
        d[i] = d[i + 1] = d[i + 2] = l;
        break;
      }
      case "sepia": {
        // The conventional sepia matrix; warmer than a tinted greyscale.
        d[i] = clamp8(r * 0.393 + g * 0.769 + b * 0.189);
        d[i + 1] = clamp8(r * 0.349 + g * 0.686 + b * 0.168);
        d[i + 2] = clamp8(r * 0.272 + g * 0.534 + b * 0.131);
        break;
      }
      case "invert": {
        d[i] = 255 - r;
        d[i + 1] = 255 - g;
        d[i + 2] = 255 - b;
        break;
      }
      case "threshold": {
        const v = luma(r, g, b) >= o.level ? 255 : 0;
        d[i] = d[i + 1] = d[i + 2] = v;
        break;
      }
      case "posterize": {
        // Quantise to n levels. The divisor uses steps-1 so both black and
        // white survive; using steps alone loses pure white.
        const q = 255 / (o.steps - 1);
        d[i] = clamp8(Math.round(r / q) * q);
        d[i + 1] = clamp8(Math.round(g / q) * q);
        d[i + 2] = clamp8(Math.round(b / q) * q);
        break;
      }
      case "duotone": {
        const t = luma(r, g, b) / 255;
        d[i] = clamp8(o.shadow[0] + (o.highlight[0] - o.shadow[0]) * t);
        d[i + 1] = clamp8(o.shadow[1] + (o.highlight[1] - o.shadow[1]) * t);
        d[i + 2] = clamp8(o.shadow[2] + (o.highlight[2] - o.shadow[2]) * t);
        break;
      }
    }
  }
  return data;
}

/**
 * Separable box blur, run repeatedly.
 *
 * Three box passes approximate a Gaussian closely enough that the difference
 * is invisible, and a separable box blur is O(1) per pixel regardless of
 * radius - a true Gaussian convolution at radius 40 would be 6400 multiplies
 * per pixel and far too slow in a tab.
 */
export function blur(data: Pixels, radius: number, passes = 3): Pixels {
  if (radius < 1) return data;
  const { width: w, height: h } = data;
  let src = data.data;
  let tmp = new Uint8ClampedArray(src.length);

  for (let p = 0; p < passes; p++) {
    boxBlurH(src, tmp, w, h, radius);
    boxBlurV(tmp, src, w, h, radius);
  }
  return data;
}

function boxBlurH(src: Uint8ClampedArray, dst: Uint8ClampedArray, w: number, h: number, r: number): void {
  const span = r + r + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    let sr = 0, sg = 0, sb = 0, sa = 0;
    // Prime the running sum, clamping at the edges.
    for (let k = -r; k <= r; k++) {
      const x = Math.min(w - 1, Math.max(0, k)) * 4 + row;
      sr += src[x]!; sg += src[x + 1]!; sb += src[x + 2]!; sa += src[x + 3]!;
    }
    for (let x = 0; x < w; x++) {
      const o = row + x * 4;
      dst[o] = sr / span; dst[o + 1] = sg / span; dst[o + 2] = sb / span; dst[o + 3] = sa / span;
      const addX = Math.min(w - 1, x + r + 1) * 4 + row;
      const subX = Math.max(0, x - r) * 4 + row;
      sr += src[addX]! - src[subX]!;
      sg += src[addX + 1]! - src[subX + 1]!;
      sb += src[addX + 2]! - src[subX + 2]!;
      sa += src[addX + 3]! - src[subX + 3]!;
    }
  }
}

function boxBlurV(src: Uint8ClampedArray, dst: Uint8ClampedArray, w: number, h: number, r: number): void {
  const span = r + r + 1;
  for (let x = 0; x < w; x++) {
    let sr = 0, sg = 0, sb = 0, sa = 0;
    for (let k = -r; k <= r; k++) {
      const o = (Math.min(h - 1, Math.max(0, k)) * w + x) * 4;
      sr += src[o]!; sg += src[o + 1]!; sb += src[o + 2]!; sa += src[o + 3]!;
    }
    for (let y = 0; y < h; y++) {
      const o = (y * w + x) * 4;
      dst[o] = sr / span; dst[o + 1] = sg / span; dst[o + 2] = sb / span; dst[o + 3] = sa / span;
      const addO = (Math.min(h - 1, y + r + 1) * w + x) * 4;
      const subO = (Math.max(0, y - r) * w + x) * 4;
      sr += src[addO]! - src[subO]!;
      sg += src[addO + 1]! - src[subO + 1]!;
      sb += src[addO + 2]! - src[subO + 2]!;
      sa += src[addO + 3]! - src[subO + 3]!;
    }
  }
}

/**
 * Unsharp mask: subtract a blurred copy to exaggerate edges.
 *
 * This is what "sharpen" means in every photo editor. A naive 3x3 sharpen
 * kernel amplifies sensor noise as enthusiastically as it does detail; an
 * unsharp mask with a threshold leaves flat areas alone.
 */
export function sharpen(data: Pixels, amount: number, radius: number, threshold: number): Pixels {
  const original = new Uint8ClampedArray(data.data);
  const blurred = new ImageData(new Uint8ClampedArray(data.data), data.width, data.height);
  blur(blurred, Math.max(1, Math.round(radius)), 2);

  const d = data.data;
  const b = blurred.data;
  const k = amount / 100;

  for (let i = 0; i < d.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const diff = original[i + c]! - b[i + c]!;
      // Below the threshold the difference is almost certainly noise.
      d[i + c] = Math.abs(diff) < threshold ? original[i + c]! : clamp8(original[i + c]! + diff * k);
    }
  }
  return data;
}

/** Film-style grain. Monochrome noise reads as grain; per-channel reads as broken. */
export function grain(data: Pixels, amount: number, monochrome: boolean): Pixels {
  const d = data.data;
  const strength = (amount / 100) * 64;
  for (let i = 0; i < d.length; i += 4) {
    if (monochrome) {
      const n = (Math.random() - 0.5) * strength;
      d[i] = clamp8(d[i]! + n);
      d[i + 1] = clamp8(d[i + 1]! + n);
      d[i + 2] = clamp8(d[i + 2]! + n);
    } else {
      d[i] = clamp8(d[i]! + (Math.random() - 0.5) * strength);
      d[i + 1] = clamp8(d[i + 1]! + (Math.random() - 0.5) * strength);
      d[i + 2] = clamp8(d[i + 2]! + (Math.random() - 0.5) * strength);
    }
  }
  return data;
}

/** Darken toward the corners, falling off smoothly from a given radius. */
export function vignette(data: Pixels, amount: number, size: number): Pixels {
  const { width: w, height: h } = data;
  const d = data.data;
  const cx = w / 2;
  const cy = h / 2;
  const maxDist = Math.hypot(cx, cy);
  const inner = (size / 100) * maxDist;
  const strength = amount / 100;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= inner) continue;
      const t = Math.min(1, (dist - inner) / Math.max(1, maxDist - inner));
      // Smoothstep, so the edge of the vignette has no visible ring.
      const falloff = 1 - strength * (t * t * (3 - 2 * t));
      const o = (y * w + x) * 4;
      d[o] = clamp8(d[o]! * falloff);
      d[o + 1] = clamp8(d[o + 1]! * falloff);
      d[o + 2] = clamp8(d[o + 2]! * falloff);
    }
  }
  return data;
}

/** Mean difference per channel between two images, as a percentage. */
export function difference(a: Pixels, b: Pixels): { diff: Pixels; percent: number; changedPixels: number } {
  const out = new ImageData(a.width, a.height);
  const da = a.data;
  const db = b.data;
  const dd = out.data;
  let total = 0;
  let changed = 0;

  for (let i = 0; i < da.length; i += 4) {
    const dr = Math.abs(da[i]! - db[i]!);
    const dg = Math.abs(da[i + 1]! - db[i + 1]!);
    const dbl = Math.abs(da[i + 2]! - db[i + 2]!);
    const sum = dr + dg + dbl;
    if (sum > 12) changed++;
    total += sum;
    // Amplified so a subtle difference is actually visible.
    dd[i] = clamp8(dr * 4);
    dd[i + 1] = clamp8(dg * 4);
    dd[i + 2] = clamp8(dbl * 4);
    dd[i + 3] = 255;
  }

  const pixels = da.length / 4;
  return { diff: out, percent: (total / (pixels * 3 * 255)) * 100, changedPixels: changed };
}

/** Render as ASCII, sampling a character per cell. */
export function toAscii(data: Pixels, columns: number, ramp: string, invert: boolean): string {
  const { width: w, height: h } = data;
  const d = data.data;
  const cellW = w / columns;
  // Characters are roughly twice as tall as they are wide.
  const cellH = cellW * 2;
  const rows = Math.max(1, Math.floor(h / cellH));
  const chars = invert ? [...ramp].reverse().join("") : ramp;

  const lines: string[] = [];
  for (let row = 0; row < rows; row++) {
    let line = "";
    for (let col = 0; col < columns; col++) {
      // Average the cell rather than point-sampling, or fine detail aliases
      // into noise.
      let sum = 0;
      let n = 0;
      const x0 = Math.floor(col * cellW);
      const y0 = Math.floor(row * cellH);
      const x1 = Math.min(w, Math.floor((col + 1) * cellW));
      const y1 = Math.min(h, Math.floor((row + 1) * cellH));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const o = (y * w + x) * 4;
          sum += luma(d[o]!, d[o + 1]!, d[o + 2]!);
          n++;
        }
      }
      const avg = n ? sum / n : 0;
      line += chars[Math.min(chars.length - 1, Math.floor((avg / 256) * chars.length))];
    }
    lines.push(line);
  }
  return lines.join("\n");
}
