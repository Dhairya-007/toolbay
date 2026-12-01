/**
 * Generates the source app icon as a PNG, with no image library.
 *
 * Tauri needs real raster icons (.png/.icns/.ico) to bundle an app, and
 * `tauri icon` can derive every size from one 1024px PNG - but something has
 * to produce that first PNG. Rather than commit a binary blob nobody can
 * review or regenerate, the mark is defined here as polygons and rasterised
 * with Node's built-in zlib. Change a coordinate, re-run, and every icon in
 * the bundle follows.
 *
 *   node scripts/make-icon.mjs            # writes assets/icon.png
 *   npx tauri icon assets/icon.png        # expands to every bundle format
 */
import { deflateSync } from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SIZE = 1024;
const SS = 3; // supersampling factor per axis - 9 samples per pixel

const INK = [7, 9, 12];
const ACCENT = [45, 212, 191];

/** Normalised (0..1) polygon outlines, scaled to SIZE at raster time. */
const SHIELD = [
  [0.5, 0.165],
  [0.78, 0.268],
  [0.78, 0.5],
  [0.5, 0.835],
  [0.22, 0.5],
  [0.22, 0.268],
];

/** The tick, as a thick polyline turned into a polygon. */
const TICK = thickPolyline(
  [
    [0.385, 0.5],
    [0.468, 0.585],
    [0.625, 0.418],
  ],
  0.055,
);

/** Expand a polyline into a closed polygon of the given width. */
function thickPolyline(points, width) {
  const half = width / 2;
  const left = [];
  const right = [];

  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    // Normal to the direction of travel.
    const nx = -dy * half;
    const ny = dx * half;
    left.push([points[i][0] + nx, points[i][1] + ny]);
    right.push([points[i][0] - nx, points[i][1] - ny]);
  }
  return [...left, ...right.reverse()];
}

/** Even-odd point-in-polygon. */
function inside(poly, x, y) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Rounded-rectangle test in normalised coords. */
function inRoundedRect(x, y, radius) {
  const clamp = (v) => Math.min(Math.max(v, radius), 1 - radius);
  const cx = clamp(x);
  const cy = clamp(y);
  if (x >= radius && x <= 1 - radius) return y >= 0 && y <= 1;
  if (y >= radius && y <= 1 - radius) return x >= 0 && x <= 1;
  return Math.hypot(x - cx, y - cy) <= radius;
}

/** Colour at a normalised point, or null for transparent. */
function sample(x, y) {
  if (!inRoundedRect(x, y, 0.22)) return null;
  if (inside(TICK, x, y)) return ACCENT;
  if (inside(SHIELD, x, y)) return INK;
  return ACCENT;
}

const rgba = Buffer.alloc(SIZE * SIZE * 4);

for (let py = 0; py < SIZE; py++) {
  for (let px = 0; px < SIZE; px++) {
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const x = (px + (sx + 0.5) / SS) / SIZE;
        const y = (py + (sy + 0.5) / SS) / SIZE;
        const c = sample(x, y);
        if (c) {
          r += c[0];
          g += c[1];
          b += c[2];
          a += 255;
        }
      }
    }
    const n = SS * SS;
    const o = (py * SIZE + px) * 4;
    // Average only over covered samples so edge pixels keep their hue instead
    // of fading toward black.
    const covered = a / 255;
    rgba[o] = covered ? Math.round(r / covered) : 0;
    rgba[o + 1] = covered ? Math.round(g / covered) : 0;
    rgba[o + 2] = covered ? Math.round(b / covered) : 0;
    rgba[o + 3] = Math.round(a / n);
  }
}

/* ------------------------------------------------------------------- encode */

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

let table = null;
function crc32(buf) {
  if (!table) {
    table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of buf) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // colour type 6 = truecolour with alpha
ihdr[10] = 0; // deflate
ihdr[11] = 0; // adaptive filtering
ihdr[12] = 0; // no interlace

// Each scanline is prefixed with its filter type byte (0 = none).
const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  rgba.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "icon.png");
await mkdir(dirname(out), { recursive: true });
await writeFile(out, png);
console.log(`wrote ${out} (${SIZE}x${SIZE}, ${(png.length / 1024).toFixed(1)} KB)`);
