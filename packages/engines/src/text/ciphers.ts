/** Classical ciphers, binary representations and keyed hashes. */

/** Caesar shift. ROT13 is this with n = 13, and is its own inverse. */
export function caesar(text: string, shift: number): string {
  const s = ((shift % 26) + 26) % 26;
  return text.replace(/[a-z]/gi, (c) => {
    const base = c <= "Z" ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + s) % 26) + base);
  });
}

/**
 * Atbash: map each letter to its opposite in the alphabet. No key, and like
 * ROT13 it is its own inverse.
 */
export const atbash = (text: string): string =>
  text.replace(/[a-z]/gi, (c) => {
    const base = c <= "Z" ? 65 : 97;
    return String.fromCharCode(base + 25 - (c.charCodeAt(0) - base));
  });

/** Score a shift by how closely its letter frequencies match English. */
export function crackCaesar(text: string): Array<{ shift: number; score: number; preview: string }> {
  // Expected English letter frequencies, A to Z.
  const expected = [
    8.17, 1.49, 2.78, 4.25, 12.70, 2.23, 2.02, 6.09, 6.97, 0.15, 0.77, 4.03, 2.41,
    6.75, 7.51, 1.93, 0.10, 5.99, 6.33, 9.06, 2.76, 0.98, 2.36, 0.15, 1.97, 0.07,
  ];
  const out: Array<{ shift: number; score: number; preview: string }> = [];

  for (let shift = 0; shift < 26; shift++) {
    const candidate = caesar(text, -shift);
    const counts = new Array<number>(26).fill(0);
    let letters = 0;
    for (const ch of candidate.toUpperCase()) {
      const i = ch.charCodeAt(0) - 65;
      if (i >= 0 && i < 26) {
        counts[i]!++;
        letters++;
      }
    }
    // Chi-squared against the expected distribution: lower is more English.
    let chi = 0;
    for (let i = 0; i < 26; i++) {
      const e = (expected[i]! / 100) * letters;
      if (e > 0) chi += (counts[i]! - e) ** 2 / e;
    }
    out.push({ shift, score: chi, preview: candidate.slice(0, 60) });
  }
  return out.sort((a, b) => a.score - b.score);
}

/* ---------------------------------------------------------------- morse */

const MORSE: Record<string, string> = {
  a: ".-", b: "-...", c: "-.-.", d: "-..", e: ".", f: "..-.", g: "--.", h: "....",
  i: "..", j: ".---", k: "-.-", l: ".-..", m: "--", n: "-.", o: "---", p: ".--.",
  q: "--.-", r: ".-.", s: "...", t: "-", u: "..-", v: "...-", w: ".--", x: "-..-",
  y: "-.--", z: "--..", "0": "-----", "1": ".----", "2": "..---", "3": "...--",
  "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
  ".": ".-.-.-", ",": "--..--", "?": "..--..", "'": ".----.", "!": "-.-.--",
  "/": "-..-.", "(": "-.--.", ")": "-.--.-", "&": ".-...", ":": "---...",
  ";": "-.-.-.", "=": "-...-", "+": ".-.-.", "-": "-....-", "_": "..--.-",
  '"': ".-..-.", "@": ".--.-.",
};
const FROM_MORSE: Record<string, string> = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));

export function toMorse(text: string): string {
  // Words are separated by " / ", letters by a single space. Characters with no
  // Morse equivalent are dropped; morseUnsupported() names them, so the caller
  // can say so rather than silently losing them.
  const out = text
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word) =>
      [...word]
        .map((c) => MORSE[c] ?? "")
        .filter(Boolean)
        .join(" "),
    )
    .filter(Boolean)
    .join(" / ");

  if (!out) throw new Error("Nothing in that text can be written in Morse.");
  return out;
}

export function fromMorse(code: string): string {
  // A slash is normalised into a wide gap first, so the split needs one
  // unambiguous pattern instead of the alternation `\s*\/\s*|\s{3,}`. That
  // alternation measured linear in V8 - the second branch consumes the space
  // run the first one backtracks over - but a pattern where two branches can
  // match the same text is worth not having, and CodeQL is right to say so.
  return code
    .trim()
    .replace(/\//g, "   ")
    .split(/\s{3,}/)
    .map((word) =>
      word
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((sym) => FROM_MORSE[sym] ?? "?")
        .join(""),
    )
    .filter(Boolean)
    .join(" ");
}

export const morseUnsupported = (text: string): string[] =>
  [...new Set([...text.toLowerCase()].filter((c) => !/\s/.test(c) && !MORSE[c]))];

/* --------------------------------------------------------------- binary */

export type BinaryFormat = "binary" | "hex" | "decimal" | "octal";

export function textToBinary(text: string, format: BinaryFormat, separator: string): string {
  // Encode through UTF-8 so non-ASCII produces real byte values rather than
  // UTF-16 code units, which would be wrong for anything above U+00FF.
  const bytes = new TextEncoder().encode(text);
  const radix = { binary: 2, hex: 16, decimal: 10, octal: 8 }[format];
  const pad = { binary: 8, hex: 2, decimal: 0, octal: 3 }[format];
  return [...bytes].map((b) => b.toString(radix).padStart(pad, "0")).join(separator);
}

export function binaryToText(input: string, format: BinaryFormat): string {
  const radix = { binary: 2, hex: 16, decimal: 10, octal: 8 }[format];
  const tokens =
    format === "hex" && !/[\s,]/.test(input.trim())
      ? (input.trim().replace(/^0x/i, "").match(/.{1,2}/g) ?? [])
      : input.trim().split(/[\s,]+/).filter(Boolean);

  const bytes = tokens.map((t) => {
    const v = parseInt(t.replace(/^0[xbo]/i, ""), radix);
    if (Number.isNaN(v) || v < 0 || v > 255) {
      throw new Error(`"${t}" is not a valid byte in ${format}.`);
    }
    return v;
  });
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/** A classic hex dump: offset, hex columns, printable ASCII. */
export function hexDump(bytes: Uint8Array, width = 16): string {
  const lines: string[] = [];
  for (let i = 0; i < bytes.length; i += width) {
    const slice = bytes.subarray(i, i + width);
    const offset = i.toString(16).padStart(8, "0");
    const hex = [...slice].map((b) => b.toString(16).padStart(2, "0")).join(" ").padEnd(width * 3 - 1, " ");
    // Anything outside printable ASCII shows as a dot, as hexdump does.
    const ascii = [...slice].map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : ".")).join("");
    lines.push(`${offset}  ${hex}  |${ascii}|`);
  }
  return lines.join("\n");
}

/* ----------------------------------------------------------------- HMAC */

export async function hmac(
  message: string,
  secret: string,
  algorithm: "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512",
): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: algorithm },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* ----------------------------------------------- invisible characters */

/**
 * Characters that are invisible but carry data.
 *
 * Zero-width characters are the standard way to fingerprint a document: give
 * each recipient a different invisible pattern and a leak identifies itself.
 * They also arrive accidentally from word processors and break string
 * comparisons in ways that are very hard to see.
 */
const INVISIBLE: Array<{ code: number; name: string }> = [
  { code: 0x200b, name: "Zero-width space" },
  { code: 0x200c, name: "Zero-width non-joiner" },
  { code: 0x200d, name: "Zero-width joiner" },
  { code: 0x200e, name: "Left-to-right mark" },
  { code: 0x200f, name: "Right-to-left mark" },
  { code: 0x202a, name: "Left-to-right embedding" },
  { code: 0x202b, name: "Right-to-left embedding" },
  { code: 0x202c, name: "Pop directional formatting" },
  { code: 0x202d, name: "Left-to-right override" },
  { code: 0x202e, name: "Right-to-left override" },
  { code: 0x2060, name: "Word joiner" },
  { code: 0xfeff, name: "Byte-order mark / zero-width no-break space" },
  { code: 0x00ad, name: "Soft hyphen" },
  { code: 0x180e, name: "Mongolian vowel separator" },
  { code: 0x2061, name: "Function application" },
  { code: 0x2062, name: "Invisible times" },
  { code: 0x2063, name: "Invisible separator" },
  { code: 0x2064, name: "Invisible plus" },
];
const INVISIBLE_CODES = new Set(INVISIBLE.map((i) => i.code));
const NAMES = new Map(INVISIBLE.map((i) => [i.code, i.name]));

export interface InvisibleReport {
  found: Array<{ name: string; code: string; count: number; positions: number[] }>;
  cleaned: string;
  total: number;
}

export function findInvisible(text: string): InvisibleReport {
  const counts = new Map<number, number[]>();
  let cleaned = "";
  let index = 0;

  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (INVISIBLE_CODES.has(code)) {
      const list = counts.get(code) ?? [];
      list.push(index);
      counts.set(code, list);
    } else {
      cleaned += ch;
    }
    index++;
  }

  const found = [...counts.entries()]
    .map(([code, positions]) => ({
      name: NAMES.get(code) ?? "Unknown",
      code: `U+${code.toString(16).toUpperCase().padStart(4, "0")}`,
      count: positions.length,
      positions: positions.slice(0, 20),
    }))
    .sort((a, b) => b.count - a.count);

  return { found, cleaned, total: [...counts.values()].reduce((a, b) => a + b.length, 0) };
}

/* ------------------------------------------------------------- extract */

const PATTERNS: Record<string, RegExp> = {
  emails: /[\w.+-]+@[\w-]+\.[\w.-]+/g,
  urls: /https?:\/\/[^\s<>"')\]]+/g,
  ipv4: /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g,
  numbers: /-?\d[\d,]*\.?\d*/g,
  hashtags: /#[\w-]+/g,
  mentions: /@[\w.-]+/g,
  dates: /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g,
  hexColors: /#(?:[0-9a-f]{3}|[0-9a-f]{6})\b/gi,
};

export function extract(text: string, kind: keyof typeof PATTERNS, unique: boolean): string[] {
  // hasOwnProperty, not a truthiness check: PATTERNS["constructor"] resolves
  // up the prototype chain to a function, which is truthy, so a plain `if (!re)`
  // lets an inherited key through and then quietly returns no matches.
  const re = Object.prototype.hasOwnProperty.call(PATTERNS, kind) ? PATTERNS[kind] : undefined;
  if (!re) throw new Error(`Unknown extraction type: ${kind}`);
  const found = text.match(re) ?? [];
  return unique ? [...new Set(found)] : found;
}

export const extractKinds = Object.keys(PATTERNS);
