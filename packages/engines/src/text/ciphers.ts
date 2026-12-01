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
  return code
    .trim()
    .split(/\s*\/\s*|\s{3,}/)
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
