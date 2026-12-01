/**
 * Hashes and random generators.
 *
 * SHA family comes from SubtleCrypto - the platform's own implementation,
 * which is constant-time and hardware-accelerated. MD5 is hand-written because
 * SubtleCrypto deliberately does not offer it, and people still need it to
 * check file manifests and legacy ETags.
 */

export type HashAlgorithm = "MD5" | "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512";

export function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

export async function hashBytes(data: Uint8Array, algorithm: HashAlgorithm): Promise<string> {
  if (algorithm === "MD5") return md5(data);
  const buf = data.byteOffset === 0 && data.byteLength === data.buffer.byteLength
    ? (data.buffer as ArrayBuffer)
    : (data.slice().buffer as ArrayBuffer);
  const digest = await crypto.subtle.digest(algorithm, buf);
  return toHex(new Uint8Array(digest));
}

/* -------------------------------------------------------------------- MD5 */

/**
 * RFC 1321. Kept because SubtleCrypto will not implement a broken hash, and
 * verifying a vendor's published MD5 checksum is still a real task.
 *
 * MD5 is NOT secure. Anything in this file that surfaces it says so.
 */
function md5(input: Uint8Array): string {
  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Int32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);

  const len = input.length;
  // Pad to 64-byte blocks: a 0x80 byte, zeros, then the bit length as 64-bit LE.
  const withPad = ((len + 8) >> 6) * 64 + 64;
  const msg = new Uint8Array(withPad);
  msg.set(input);
  msg[len] = 0x80;
  const bitLen = len * 8;
  const view = new DataView(msg.buffer);
  view.setUint32(withPad - 8, bitLen >>> 0, true);
  view.setUint32(withPad - 4, Math.floor(bitLen / 4294967296), true);

  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const M = new Int32Array(16);
  const rotl = (x: number, c: number) => (x << c) | (x >>> (32 - c));

  for (let off = 0; off < withPad; off += 64) {
    for (let i = 0; i < 16; i++) M[i] = view.getUint32(off + i * 4, true);
    let A = a0, B = b0, C = c0, D = d0;

    for (let i = 0; i < 64; i++) {
      let F: number, g: number;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }

      F = (F + A + K[i]! + M[g]!) | 0;
      A = D;
      D = C;
      C = B;
      B = (B + rotl(F, S[i]!)) | 0;
    }
    a0 = (a0 + A) | 0;
    b0 = (b0 + B) | 0;
    c0 = (c0 + C) | 0;
    d0 = (d0 + D) | 0;
  }

  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, a0 >>> 0, true);
  ov.setUint32(4, b0 >>> 0, true);
  ov.setUint32(8, c0 >>> 0, true);
  ov.setUint32(12, d0 >>> 0, true);
  return toHex(out);
}

/* ------------------------------------------------------------------ UUID */

/** Version 4: 122 bits of randomness. The general-purpose identifier. */
export function uuidV4(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = toHex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Version 7: a millisecond timestamp in the high bits, randomness below.
 *
 * Worth offering alongside v4 because v7 sorts chronologically, which stops
 * random primary keys from scattering writes across a B-tree index.
 */
export function uuidV7(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  const ms = Date.now();
  b[0] = (ms / 2 ** 40) & 0xff;
  b[1] = (ms / 2 ** 32) & 0xff;
  b[2] = (ms / 2 ** 24) & 0xff;
  b[3] = (ms / 2 ** 16) & 0xff;
  b[4] = (ms / 2 ** 8) & 0xff;
  b[5] = ms & 0xff;
  b[6] = (b[6]! & 0x0f) | 0x70;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = toHex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/* -------------------------------------------------------------- passwords */

export interface PasswordOptions {
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
  /** Drop characters that look alike in most fonts. */
  avoidAmbiguous: boolean;
}

const SETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/",
};
const AMBIGUOUS = /[Il1O0o|`'"~;:,.]/g;

export function generatePassword(opts: PasswordOptions): string {
  let alphabet = "";
  if (opts.lower) alphabet += SETS.lower;
  if (opts.upper) alphabet += SETS.upper;
  if (opts.digits) alphabet += SETS.digits;
  if (opts.symbols) alphabet += SETS.symbols;
  if (opts.avoidAmbiguous) alphabet = alphabet.replace(AMBIGUOUS, "");

  if (alphabet.length === 0) throw new Error("Choose at least one character set.");

  const n = alphabet.length;
  // Rejection sampling. Taking `random % n` biases toward the first
  // (256 % n) characters, which is a real weakness in a password generator
  // even though it looks random.
  const limit = Math.floor(256 / n) * n;
  const out: string[] = [];
  const buf = new Uint8Array(64);
  let i = buf.length;

  while (out.length < opts.length) {
    if (i >= buf.length) {
      crypto.getRandomValues(buf);
      i = 0;
    }
    const v = buf[i++]!;
    if (v >= limit) continue;
    out.push(alphabet[v % n]!);
  }
  return out.join("");
}

/** Shannon entropy in bits, assuming the generator above. */
export function passwordEntropy(length: number, alphabetSize: number): number {
  if (alphabetSize <= 1) return 0;
  return length * Math.log2(alphabetSize);
}

export function alphabetSize(opts: PasswordOptions): number {
  let a = "";
  if (opts.lower) a += SETS.lower;
  if (opts.upper) a += SETS.upper;
  if (opts.digits) a += SETS.digits;
  if (opts.symbols) a += SETS.symbols;
  if (opts.avoidAmbiguous) a = a.replace(AMBIGUOUS, "");
  return a.length;
}

/** A plain-language read on how long a password would stand up. */
export function crackTime(bits: number): string {
  // 10^12 guesses/second: a well-funded offline attack against a fast hash.
  const seconds = 2 ** (bits - 1) / 1e12;
  if (seconds < 1) return "instantly";
  const units: Array<[number, string]> = [
    [60, "seconds"], [60, "minutes"], [24, "hours"], [365, "days"], [1000, "years"],
  ];
  let v = seconds;
  let label = "seconds";
  for (const [div, next] of units) {
    if (v < div) break;
    v /= div;
    label = next;
  }
  if (label === "years" && v > 1000) return "longer than the universe has existed";
  return `about ${v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-US")} ${label}`;
}
