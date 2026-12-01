/**
 * A QR Code encoder, byte mode, versions 1-10, all four error-correction
 * levels. ISO/IEC 18004.
 *
 * Written rather than imported because every "QR generator" site is a server
 * round trip, and people encode WiFi passwords and contact details with them.
 * A QR code is also one of the few formats small enough to implement
 * completely and correctly in a few hundred lines.
 *
 * The pipeline: text -> bit stream with mode and length headers -> pad to the
 * version's data capacity -> split into blocks -> Reed-Solomon parity per
 * block -> interleave -> lay out on the matrix with the function patterns ->
 * try all eight masks and keep the one with the lowest penalty.
 */

export type EcLevel = "L" | "M" | "Q" | "H";

/** Total codewords (data + error correction) per version. */
const TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];

/** Error-correction codewords per block, indexed [level][version]. */
const EC_PER_BLOCK: Record<EcLevel, number[]> = {
  L: [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
  M: [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
  Q: [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24],
  H: [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28],
};

/** Number of error-correction blocks, indexed [level][version]. */
const EC_BLOCKS: Record<EcLevel, number[]> = {
  L: [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
  M: [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
  Q: [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8],
  H: [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8],
};

/** Row/column centres of the alignment patterns, per version. */
const ALIGNMENT: number[][] = [
  [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
];

const EC_FORMAT_BITS: Record<EcLevel, number> = { L: 0b01, M: 0b00, Q: 0b11, H: 0b10 };

/* ------------------------------------------------------- GF(256) arithmetic */

// Reed-Solomon works over GF(256) with the QR generator polynomial 0x11d.
// Logarithm tables turn multiplication into addition, which is what makes the
// per-block parity cheap enough to run eight times for mask selection.
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
})();

const gfMul = (a: number, b: number): number =>
  a === 0 || b === 0 ? 0 : EXP[LOG[a]! + LOG[b]!]!;

/**
 * Generator polynomial for `degree` error-correction codewords:
 * the product of (x - alpha^i) for i in 0..degree-1.
 *
 * Coefficients are stored in DESCENDING order - index 0 is the leading term -
 * because the division below indexes gen[i + 1] to skip that leading 1. An
 * earlier version built the polynomial ascending, which silently produced
 * correct-looking parity that was in fact the reverse polynomial's, and every
 * code it generated would have failed to scan.
 */
function generatorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    for (let j = 0; j < poly.length; j++) {
      // Multiply by (x + alpha^i): x shifts the term up, alpha^i scales it.
      next[j] = next[j]! ^ poly[j]!;
      next[j + 1] = next[j + 1]! ^ gfMul(poly[j]!, EXP[i]!);
    }
    poly = next;
  }
  return poly;
}

/** Polynomial long division; the remainder is the parity. */
function reedSolomon(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = generatorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (const byte of data) {
    const factor = byte ^ rem[0]!;
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let i = 0; i < ecCount; i++) rem[i] = rem[i]! ^ gfMul(gen[i + 1]!, factor);
    }
  }
  return rem;
}

/* ------------------------------------------------------------- bit stream */

class BitBuffer {
  private bits: number[] = [];
  put(value: number, length: number): void {
    for (let i = length - 1; i >= 0; i--) this.bits.push((value >>> i) & 1);
  }
  get length(): number {
    return this.bits.length;
  }
  toBytes(): Uint8Array {
    const out = new Uint8Array(Math.ceil(this.bits.length / 8));
    this.bits.forEach((bit, i) => {
      if (bit) out[i >> 3]! |= 0x80 >> (i & 7);
    });
    return out;
  }
}

const dataCapacity = (version: number, ec: EcLevel): number =>
  TOTAL_CODEWORDS[version]! - EC_PER_BLOCK[ec][version]! * EC_BLOCKS[ec][version]!;

/** Smallest version that fits the payload, or null if it will not fit. */
function chooseVersion(byteLength: number, ec: EcLevel): number | null {
  for (let v = 1; v <= 10; v++) {
    // 4 bits mode + 8 or 16 bits length + payload.
    const lengthBits = v < 10 ? 8 : 16;
    const needed = 4 + lengthBits + byteLength * 8;
    if (needed <= dataCapacity(v, ec) * 8) return v;
  }
  return null;
}

function buildCodewords(bytes: Uint8Array, version: number, ec: EcLevel): Uint8Array {
  const capacity = dataCapacity(version, ec);
  const buf = new BitBuffer();

  buf.put(0b0100, 4);                                  // byte mode
  buf.put(bytes.length, version < 10 ? 8 : 16);        // character count
  for (const b of bytes) buf.put(b, 8);

  // Terminator, up to four zero bits, then pad to a byte boundary.
  const remaining = capacity * 8 - buf.length;
  buf.put(0, Math.min(4, remaining));
  while (buf.length % 8 !== 0) buf.put(0, 1);

  const data = new Uint8Array(capacity);
  data.set(buf.toBytes());

  // The spec's alternating pad bytes fill whatever is left.
  const PADS = [0xec, 0x11];
  for (let i = buf.toBytes().length, k = 0; i < capacity; i++, k++) {
    data[i] = PADS[k % 2]!;
  }

  /* --- split into blocks, compute parity, interleave --- */

  const blockCount = EC_BLOCKS[ec][version]!;
  const ecCount = EC_PER_BLOCK[ec][version]!;
  const shortLen = Math.floor(capacity / blockCount);
  const longBlocks = capacity % blockCount;

  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < blockCount; i++) {
    const len = shortLen + (i >= blockCount - longBlocks ? 1 : 0);
    const block = data.subarray(offset, offset + len);
    offset += len;
    dataBlocks.push(block);
    ecBlocks.push(reedSolomon(block, ecCount));
  }

  // Interleaving is what makes a burst of damage hit every block a little
  // rather than destroying one block entirely.
  const out: number[] = [];
  const maxData = shortLen + (longBlocks > 0 ? 1 : 0);
  for (let i = 0; i < maxData; i++) {
    for (const block of dataBlocks) if (i < block.length) out.push(block[i]!);
  }
  for (let i = 0; i < ecCount; i++) {
    for (const block of ecBlocks) out.push(block[i]!);
  }
  return new Uint8Array(out);
}

/* ------------------------------------------------------------- the matrix */

type Grid = Int8Array[]; // -1 free, 0 light, 1 dark

function blankGrid(size: number): Grid {
  return Array.from({ length: size }, () => new Int8Array(size).fill(-1));
}

function placeFinder(g: Grid, row: number, col: number): void {
  for (let r = -1; r <= 7; r++) {
    for (let c = -1; c <= 7; c++) {
      const rr = row + r;
      const cc = col + c;
      if (rr < 0 || cc < 0 || rr >= g.length || cc >= g.length) continue;
      const inRing = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6));
      const inCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      g[rr]![cc] = inRing || inCore ? 1 : 0;
    }
  }
}

function placeFunctionPatterns(g: Grid, version: number): void {
  const size = g.length;

  placeFinder(g, 0, 0);
  placeFinder(g, 0, size - 7);
  placeFinder(g, size - 7, 0);

  // Timing patterns: the alternating row and column that let a scanner work
  // out the module pitch.
  for (let i = 8; i < size - 8; i++) {
    const v: 0 | 1 = i % 2 === 0 ? 1 : 0;
    g[6]![i] = v;
    g[i]![6] = v;
  }

  for (const r of ALIGNMENT[version]!) {
    for (const c of ALIGNMENT[version]!) {
      // Alignment patterns never overlap the finders.
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const ring = Math.max(Math.abs(dr), Math.abs(dc));
          g[r + dr]![c + dc] = ring === 1 ? 0 : 1;
        }
      }
    }
  }

  g[size - 8]![8] = 1; // the always-dark module

  // Reserve the format areas so data never lands there.
  for (let i = 0; i < 9; i++) {
    if (g[8]![i] === -1) g[8]![i] = 0;
    if (g[i]![8] === -1) g[i]![8] = 0;
  }
  for (let i = 0; i < 8; i++) {
    if (g[8]![size - 1 - i] === -1) g[8]![size - 1 - i] = 0;
    if (g[size - 1 - i]![8] === -1) g[size - 1 - i]![8] = 0;
  }

  // Version information, for version 7 and above.
  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit: 0 | 1 = ((bits >> i) & 1) as 0 | 1;
      g[Math.floor(i / 3)]![size - 11 + (i % 3)] = bit;
      g[size - 11 + (i % 3)]![Math.floor(i / 3)] = bit;
    }
  }
}

/** BCH(18,6) for the version information block. */
function versionBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

/** BCH(15,5) plus the 0x5412 mask, for the format information block. */
function formatBits(ec: EcLevel, mask: number): number {
  const data = (EC_FORMAT_BITS[ec] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

function placeFormat(g: Grid, ec: EcLevel, mask: number): void {
  const size = g.length;
  const bits = formatBits(ec, mask);
  for (let i = 0; i < 15; i++) {
    const bit: 0 | 1 = ((bits >> i) & 1) as 0 | 1;
    // Copy one: around the top-left finder, skipping the timing column/row.
    if (i < 6) g[i]![8] = bit;
    else if (i < 8) g[i + 1]![8] = bit;
    else if (i === 8) g[8]![7] = bit;
    else g[8]![14 - i] = bit;

    // Copy two: split between the other two finders.
    if (i < 8) g[8]![size - 1 - i] = bit;
    else g[size - 15 + i]![8] = bit;
  }
}

const MASKS: Array<(r: number, c: number) => boolean> = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** Walk the zig-zag data path, writing bits and applying the mask. */
function placeData(g: Grid, codewords: Uint8Array, mask: number): void {
  const size = g.length;
  let bitIndex = 0;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    // Column 6 is the vertical timing pattern and is skipped entirely.
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let k = 0; k < 2; k++) {
        const col = right - k;
        if (g[row]![col] !== -1) continue;
        let bit = 0;
        if (bitIndex < codewords.length * 8) {
          bit = (codewords[bitIndex >> 3]! >> (7 - (bitIndex & 7))) & 1;
        }
        bitIndex++;
        g[row]![col] = (MASKS[mask]!(row, col) ? bit ^ 1 : bit) as 0 | 1;
      }
    }
    upward = !upward;
  }
}

/** The spec's four penalty rules. Lower is more reliably scannable. */
function penalty(g: Grid): number {
  const size = g.length;
  let score = 0;

  // Rule 1: runs of five or more same-coloured modules.
  const runScore = (line: number[]): number => {
    let total = 0;
    let run = 1;
    for (let i = 1; i < line.length; i++) {
      if (line[i] === line[i - 1]) {
        run++;
        if (run === 5) total += 3;
        else if (run > 5) total += 1;
      } else run = 1;
    }
    return total;
  };
  for (let i = 0; i < size; i++) {
    score += runScore(Array.from(g[i]!));
    score += runScore(Array.from({ length: size }, (_, j) => g[j]![i]!));
  }

  // Rule 2: 2x2 blocks of one colour.
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = g[r]![c];
      if (v === g[r]![c + 1] && v === g[r + 1]![c] && v === g[r + 1]![c + 1]) score += 3;
    }
  }

  // Rule 3: the finder-like 1:1:3:1:1 sequence appearing in the data.
  const P1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const P2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  const matches = (line: number[], at: number, pat: number[]) =>
    pat.every((p, i) => line[at + i] === p);
  for (let i = 0; i < size; i++) {
    const row = Array.from(g[i]!);
    const col = Array.from({ length: size }, (_, j) => g[j]![i]!);
    for (let j = 0; j + 11 <= size; j++) {
      if (matches(row, j, P1) || matches(row, j, P2)) score += 40;
      if (matches(col, j, P1) || matches(col, j, P2)) score += 40;
    }
  }

  // Rule 4: deviation from an even balance of dark and light.
  let dark = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (g[r]![c] === 1) dark++;
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;

  return score;
}

/* ------------------------------------------------------------------ public */

export interface QrResult {
  /** Row-major matrix of booleans. True is a dark module. */
  modules: boolean[][];
  size: number;
  version: number;
  ecLevel: EcLevel;
  mask: number;
}

export function encodeQr(text: string, ecLevel: EcLevel = "M"): QrResult {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length === 0) throw new Error("Enter some text or a URL to encode.");

  const version = chooseVersion(bytes.length, ecLevel);
  if (version === null) {
    const max = dataCapacity(10, ecLevel) - 3;
    throw new Error(
      `That is ${bytes.length} bytes, which does not fit at error-correction level ${ecLevel}. ` +
        `The limit here is about ${max} bytes - shorten it, or choose level L for more room.`,
    );
  }

  const codewords = buildCodewords(bytes, version, ecLevel);
  const size = version * 4 + 17;

  // Build with every mask and keep the most scannable.
  let best: Grid | null = null;
  let bestMask = 0;
  let bestScore = Infinity;

  for (let mask = 0; mask < 8; mask++) {
    const g = blankGrid(size);
    placeFunctionPatterns(g, version);
    placeData(g, codewords, mask);
    placeFormat(g, ecLevel, mask);
    const score = penalty(g);
    if (score < bestScore) {
      bestScore = score;
      best = g;
      bestMask = mask;
    }
  }

  const grid = best!;
  return {
    modules: grid.map((row) => Array.from(row, (v) => v === 1)),
    size,
    version,
    ecLevel,
    mask: bestMask,
  };
}

/** Render to SVG. Vector, so it stays sharp at any print size. */
export function qrToSvg(qr: QrResult, opts: { margin?: number; dark?: string; light?: string; scale?: number } = {}): string {
  const margin = opts.margin ?? 4;
  const scale = opts.scale ?? 10;
  const dark = opts.dark ?? "#000000";
  const light = opts.light ?? "#ffffff";
  const total = (qr.size + margin * 2) * scale;

  // One path for every dark module beats one <rect> each: a version 10 code
  // would otherwise be three thousand elements.
  let d = "";
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r]![c]) {
        d += `M${(c + margin) * scale} ${(r + margin) * scale}h${scale}v${scale}h-${scale}z`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="${total}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">
<rect width="${total}" height="${total}" fill="${light}"/>
<path d="${d}" fill="${dark}"/>
</svg>`;
}

/* ------------------------------------------------------------- payloads */

/** Escape the characters that are structural in a WiFi payload. */
const wifiEscape = (s: string): string => s.replace(/([\;,":])/g, "\\$1");

export function wifiPayload(ssid: string, password: string, security: "WPA" | "WEP" | "nopass", hidden: boolean): string {
  const parts = [`T:${security}`, `S:${wifiEscape(ssid)}`];
  if (security !== "nopass") parts.push(`P:${wifiEscape(password)}`);
  if (hidden) parts.push("H:true");
  return `WIFI:${parts.join(";")};;`;
}

export function vcardPayload(f: { name: string; org: string; phone: string; email: string; url: string }): string {
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `FN:${f.name}`];
  if (f.org) lines.push(`ORG:${f.org}`);
  if (f.phone) lines.push(`TEL;TYPE=CELL:${f.phone}`);
  if (f.email) lines.push(`EMAIL:${f.email}`);
  if (f.url) lines.push(`URL:${f.url}`);
  lines.push("END:VCARD");
  return lines.join("\n");
}
