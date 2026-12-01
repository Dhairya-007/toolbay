/**
 * Colour conversion and contrast.
 *
 * sRGB hex/rgb/hsl, plus OKLCH - which is worth having because it is
 * perceptually uniform: changing its lightness changes how light a colour
 * *looks*, where HSL's lightness does not (hsl(60,100%,50%) yellow and
 * hsl(240,100%,50%) blue are nowhere near equally bright).
 *
 * Contrast uses the WCAG 2.x relative-luminance formula, which is what
 * accessibility audits actually test against.
 */

export interface Rgb { r: number; g: number; b: number; a: number }

export function parseColor(input: string): Rgb {
  const s = input.trim().toLowerCase();

  const hex = /^#?([0-9a-f]{3,8})$/.exec(s);
  if (hex) {
    const h = hex[1]!;
    const expand = (c: string) => parseInt(c + c, 16);
    if (h.length === 3) return { r: expand(h[0]!), g: expand(h[1]!), b: expand(h[2]!), a: 1 };
    if (h.length === 4) return { r: expand(h[0]!), g: expand(h[1]!), b: expand(h[2]!), a: expand(h[3]!) / 255 };
    if (h.length === 6) {
      const n = parseInt(h, 16);
      return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
    }
    if (h.length === 8) {
      const n = parseInt(h, 16);
      return { r: (n >>> 24) & 255, g: (n >> 16) & 255, b: (n >> 8) & 255, a: (n & 255) / 255 };
    }
  }

  const rgb = /^rgba?\(([^)]+)\)$/.exec(s);
  if (rgb) {
    const parts = rgb[1]!.split(/[,/\s]+/).filter(Boolean).map((p) => p.trim());
    const num = (v: string, max: number) => (v.endsWith("%") ? (parseFloat(v) / 100) * max : parseFloat(v));
    return {
      r: clamp255(num(parts[0] ?? "0", 255)),
      g: clamp255(num(parts[1] ?? "0", 255)),
      b: clamp255(num(parts[2] ?? "0", 255)),
      a: parts[3] !== undefined ? Math.min(1, Math.max(0, num(parts[3], 1))) : 1,
    };
  }

  const hsl = /^hsla?\(([^)]+)\)$/.exec(s);
  if (hsl) {
    const parts = hsl[1]!.split(/[,/\s]+/).filter(Boolean);
    const h = parseFloat(parts[0] ?? "0");
    const sat = parseFloat(parts[1] ?? "0") / 100;
    const l = parseFloat(parts[2] ?? "0") / 100;
    const a = parts[3] !== undefined ? parseFloat(parts[3]) : 1;
    return { ...hslToRgb(h, sat, l), a };
  }

  if (s in NAMED) return parseColor(NAMED[s]!);

  throw new Error(`"${input}" is not a colour I recognise. Try #3b82f6, rgb(59 130 246) or hsl(217 91% 60%).`);
}

const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

/** A small set of names, so common words work without a 148-entry table. */
const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff",
  yellow: "#ffff00", orange: "#ffa500", purple: "#800080", grey: "#808080", gray: "#808080",
  pink: "#ffc0cb", brown: "#a52a2a", cyan: "#00ffff", magenta: "#ff00ff", transparent: "#00000000",
};

export function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r1, g1, b1] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: clamp255((r1 + m) * 255), g: clamp255((g1 + m) * 255), b: clamp255((b1 + m) * 255) };
}

export function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/**
 * Named `colorToHex` rather than `toHex`: the hash module already exports a
 * bytes-to-hex `toHex`, and two star-exports of the same name through the
 * package barrel resolve to undefined rather than erroring - a collision that
 * fails silently at the call site.
 */
export const colorToHex = ({ r, g, b, a }: Rgb, withAlpha = false): string => {
  const h = (v: number) => v.toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}${withAlpha && a < 1 ? h(Math.round(a * 255)) : ""}`;
};

/* ------------------------------------------------------------------ OKLCH */

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

export function rgbToOklch({ r, g, b }: Rgb): { l: number; c: number; h: number } {
  const lr = srgbToLinear(r / 255), lg = srgbToLinear(g / 255), lb = srgbToLinear(b / 255);
  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const A = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  const C = Math.sqrt(A * A + B * B);
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { l: L, c: C, h: H };
}

export function oklchToRgb(L: number, C: number, H: number): { r: number; g: number; b: number } {
  const hr = (H * Math.PI) / 180;
  const A = C * Math.cos(hr), B = C * Math.sin(hr);
  const l_ = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m_ = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s_ = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const lr = 4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_;
  const lg = -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_;
  const lb = -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_;
  return {
    r: clamp255(linearToSrgb(lr) * 255),
    g: clamp255(linearToSrgb(lg) * 255),
    b: clamp255(linearToSrgb(lb) * 255),
  };
}

/* --------------------------------------------------------------- contrast */

/** WCAG 2.x relative luminance. */
export function luminance({ r, g, b }: Rgb): number {
  const f = (v: number) => srgbToLinear(v / 255);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export interface WcagVerdict {
  ratio: number;
  aaNormal: boolean;
  aaLarge: boolean;
  aaaNormal: boolean;
  aaaLarge: boolean;
  summary: string;
}

export function wcag(a: Rgb, b: Rgb): WcagVerdict {
  const ratio = contrastRatio(a, b);
  const v = {
    ratio,
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3,
    aaaNormal: ratio >= 7,
    aaaLarge: ratio >= 4.5,
  };
  const summary = v.aaaNormal
    ? "Passes everything, including AAA for body text."
    : v.aaNormal
      ? "Passes AA for body text. Falls short of AAA."
      : v.aaLarge
        ? "Only passes for large text (18pt, or 14pt bold). Too low for body copy."
        : "Fails at every size. Not usable as a text colour on this background.";
  return { ...v, summary };
}

/** Shift lightness in OKLCH until the pair clears a target ratio. */
export function suggestAccessible(fg: Rgb, bg: Rgb, target = 4.5): Rgb | null {
  const { c, h } = rgbToOklch(fg);
  const bgLum = luminance(bg);
  // Move away from the background: darker on light, lighter on dark.
  const direction = bgLum > 0.5 ? -1 : 1;
  for (let step = 1; step <= 100; step++) {
    const L = Math.max(0, Math.min(1, rgbToOklch(fg).l + direction * step * 0.01));
    const candidate = { ...oklchToRgb(L, c, h), a: fg.a };
    if (contrastRatio(candidate, bg) >= target) return candidate;
  }
  return null;
}
