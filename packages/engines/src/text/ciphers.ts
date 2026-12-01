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
