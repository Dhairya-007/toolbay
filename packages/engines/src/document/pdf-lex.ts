/**
 * A tokenizer and object parser for PDF's native data syntax.
 *
 * PDF's body is a list of numbered objects built from eight types: null,
 * boolean, number, string, name, array, dictionary and stream. A ninth form,
 * `12 0 R`, is a reference to another object. That is the whole grammar, and
 * it is small enough to parse directly - which is the only reason reading PDFs
 * here is tractable without a dependency.
 *
 * Everything works on bytes rather than a decoded string. A PDF is binary:
 * stream payloads contain arbitrary octets, and `TextDecoder` would mangle
 * them. Literal strings are kept as raw bytes for the same reason, since their
 * encoding is only knowable from the font or metadata that references them.
 */

export type PdfName = { readonly kind: "name"; readonly name: string };
export type PdfRef = { readonly kind: "ref"; readonly num: number; readonly gen: number };
export type PdfString = { readonly kind: "string"; readonly bytes: Uint8Array };
export type PdfDict = { readonly kind: "dict"; readonly map: Map<string, PdfValue> };
export type PdfArray = { readonly kind: "array"; readonly items: PdfValue[] };
export type PdfStream = {
  readonly kind: "stream";
  readonly dict: PdfDict;
  /** Raw, still-encoded bytes between `stream` and `endstream`. */
  readonly raw: Uint8Array;
};

export type PdfValue =
  | null
  | boolean
  | number
  | PdfName
  | PdfRef
  | PdfString
  | PdfDict
  | PdfArray
  | PdfStream;

export const name = (n: string): PdfName => ({ kind: "name", name: n });
export const ref = (num: number, gen = 0): PdfRef => ({ kind: "ref", num, gen });
export const dict = (entries: Iterable<readonly [string, PdfValue]> = []): PdfDict => ({
  kind: "dict",
  map: new Map(entries),
});
export const array = (items: PdfValue[] = []): PdfArray => ({ kind: "array", items });

export const isName = (v: PdfValue, n?: string): v is PdfName =>
  typeof v === "object" && v !== null && v.kind === "name" && (n === undefined || v.name === n);
export const isRef = (v: PdfValue): v is PdfRef =>
  typeof v === "object" && v !== null && v.kind === "ref";
export const isDict = (v: PdfValue): v is PdfDict =>
  typeof v === "object" && v !== null && v.kind === "dict";
export const isArray = (v: PdfValue): v is PdfArray =>
  typeof v === "object" && v !== null && v.kind === "array";
export const isStream = (v: PdfValue): v is PdfStream =>
  typeof v === "object" && v !== null && v.kind === "stream";
export const isString = (v: PdfValue): v is PdfString =>
  typeof v === "object" && v !== null && v.kind === "string";

/**
 * Reads a dictionary entry.
 *
 * Goes through `Map.get`, so a key named `constructor` or `__proto__` is just a
 * key. A plain object here would resolve those up the prototype chain and hand
 * back a function - the defect this repository has now hit twice, in the
 * expression evaluator and in `extract()`.
 */
export function get(d: PdfDict | PdfStream | null | undefined, key: string): PdfValue {
  if (!d) return null;
  const map = d.kind === "stream" ? d.dict.map : d.map;
  return map.has(key) ? (map.get(key) ?? null) : null;
}

const SPACE = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIM = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);

const isSpace = (b: number) => SPACE.has(b);
const isDelim = (b: number) => DELIM.has(b);
const isRegular = (b: number) => !isSpace(b) && !isDelim(b);

/** Decodes the `#xx` escapes a name may contain. */
function decodeName(raw: string): string {
  if (!raw.includes("#")) return raw;
  return raw.replace(/#([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * A cursor over PDF syntax.
 *
 * Deliberately not a streaming parser: a PDF is read back-to-front via its
 * cross-reference table, so random access over the whole buffer is the access
 * pattern the format was designed for.
 */
export class Lexer {
  readonly bytes: Uint8Array;
  pos: number;

  constructor(bytes: Uint8Array, pos = 0) {
    this.bytes = bytes;
    this.pos = pos;
  }

  get atEnd(): boolean {
    return this.pos >= this.bytes.length;
  }

  /** Skips whitespace and `%` comments, which may appear between any two tokens. */
  skipSpace(): void {
    const b = this.bytes;
    while (this.pos < b.length) {
      const c = b[this.pos]!;
      if (isSpace(c)) {
        this.pos++;
      } else if (c === 0x25) {
        while (this.pos < b.length && b[this.pos] !== 0x0a && b[this.pos] !== 0x0d) this.pos++;
      } else {
        return;
      }
    }
  }

  /** The next run of regular characters, as Latin-1. Empty at a delimiter. */
  peekKeyword(): string {
    this.skipSpace();
    let i = this.pos;
    while (i < this.bytes.length && isRegular(this.bytes[i]!)) i++;
    return latin1(this.bytes, this.pos, i);
  }

  /** Consumes `word` if it is next, and reports whether it was. */
  eat(word: string): boolean {
    this.skipSpace();
    const start = this.pos;
    for (let i = 0; i < word.length; i++) {
      if (this.bytes[start + i] !== word.charCodeAt(i)) return false;
    }
    const after = this.bytes[start + word.length];
    // A keyword must end at a delimiter or whitespace, so `endobj` does not
    // match the start of `endobjx`.
    if (after !== undefined && isRegular(after) && isRegular(word.charCodeAt(word.length - 1))) {
      return false;
    }
    this.pos = start + word.length;
    return true;
  }

  /** Advances past `word` wherever it next appears, or to the end. */
  skipPast(word: string): boolean {
    const at = indexOfAscii(this.bytes, word, this.pos);
    if (at < 0) {
      this.pos = this.bytes.length;
      return false;
    }
    this.pos = at + word.length;
    return true;
  }

  /**
   * Parses one object.
   *
   * `resolveLength` is consulted when a stream's `/Length` is an indirect
   * reference, which is legal and common - the writer does not know the length
   * until the stream is written. When it cannot be resolved the extent is
   * recovered by searching for `endstream`.
   */
  parse(resolveLength?: (r: PdfRef) => PdfValue): PdfValue {
    this.skipSpace();
    if (this.atEnd) return null;

    const c = this.bytes[this.pos]!;

    if (c === 0x2f) return this.parseName();
    if (c === 0x28) return this.parseLiteralString();
    if (c === 0x5b) return this.parseArray(resolveLength);
    if (c === 0x3c) {
      return this.bytes[this.pos + 1] === 0x3c
        ? this.parseDictOrStream(resolveLength)
        : this.parseHexString();
    }
    if (c === 0x5d || c === 0x3e || c === 0x7b || c === 0x7d) {
      // A stray closing delimiter. Consume it so the caller cannot spin.
      this.pos++;
      return null;
    }

    if (this.eat("true")) return true;
    if (this.eat("false")) return false;
    if (this.eat("null")) return null;

    return this.parseNumberOrRef();
  }

  private parseName(): PdfName {
    this.pos++; // '/'
    const start = this.pos;
    while (this.pos < this.bytes.length && isRegular(this.bytes[this.pos]!)) this.pos++;
    return name(decodeName(latin1(this.bytes, start, this.pos)));
  }

  /**
   * A number, or an `N G R` reference.
   *
   * Only a lookahead distinguishes them: `12 0 R` is a reference while `12 0`
   * inside an array is two numbers. The lookahead is speculative and rewinds.
   */
  private parseNumberOrRef(): PdfValue {
    const first = this.readNumber();
    if (first === null) {
      // Not a number and not a keyword we know. Skip one byte rather than
      // looping forever on malformed input.
      this.pos++;
      return null;
    }

    if (!Number.isInteger(first) || first < 0) return first;

    const save = this.pos;
    const second = this.readNumber();
    if (second !== null && Number.isInteger(second) && second >= 0) {
      this.skipSpace();
      if (this.bytes[this.pos] === 0x52 /* R */ && !isRegular(this.bytes[this.pos + 1] ?? 0x20)) {
        this.pos++;
        return ref(first, second);
      }
    }
    this.pos = save;
    return first;
  }

  private readNumber(): number | null {
    this.skipSpace();
    const start = this.pos;
    const b = this.bytes;
    let i = start;
    if (i < b.length && (b[i] === 0x2b || b[i] === 0x2d)) i++;
    let digits = 0;
    while (i < b.length && ((b[i]! >= 0x30 && b[i]! <= 0x39) || b[i] === 0x2e)) {
      if (b[i] !== 0x2e) digits++;
      i++;
    }
    if (digits === 0) return null;
    // A number token ends at a delimiter or whitespace; anything else means
    // this was a keyword starting with digits, which is not a number.
    if (i < b.length && isRegular(b[i]!)) return null;
    const text = latin1(b, start, i);
    const value = Number.parseFloat(text);
    if (!Number.isFinite(value)) return null;
    this.pos = i;
    return value;
  }

  private parseLiteralString(): PdfString {
    this.pos++; // '('
    const out: number[] = [];
    let depth = 1;
    const b = this.bytes;

    while (this.pos < b.length) {
      let c = b[this.pos++]!;

      if (c === 0x5c) {
        // Backslash escape.
        if (this.pos >= b.length) break;
        c = b[this.pos++]!;
        switch (c) {
          case 0x6e: out.push(0x0a); break; // n
          case 0x72: out.push(0x0d); break; // r
          case 0x74: out.push(0x09); break; // t
          case 0x62: out.push(0x08); break; // b
          case 0x66: out.push(0x0c); break; // f
          case 0x28: out.push(0x28); break;
          case 0x29: out.push(0x29); break;
          case 0x5c: out.push(0x5c); break;
          case 0x0d:
            // A line continuation. CRLF counts as one break.
            if (b[this.pos] === 0x0a) this.pos++;
            break;
          case 0x0a:
            break;
          default:
            if (c >= 0x30 && c <= 0x37) {
              // Up to three octal digits.
              let v = c - 0x30;
              for (let k = 0; k < 2; k++) {
                const d = b[this.pos];
                if (d === undefined || d < 0x30 || d > 0x37) break;
                v = v * 8 + (d - 0x30);
                this.pos++;
              }
              out.push(v & 0xff);
            } else {
              out.push(c);
            }
        }
        continue;
      }

      if (c === 0x28) depth++;
      else if (c === 0x29) {
        depth--;
        if (depth === 0) break;
      }
      out.push(c);
    }

    return { kind: "string", bytes: new Uint8Array(out) };
  }

  private parseHexString(): PdfString {
    this.pos++; // '<'
    const out: number[] = [];
    let hi: number | null = null;
    const b = this.bytes;

    while (this.pos < b.length) {
      const c = b[this.pos++]!;
      if (c === 0x3e) break;
      const d = hexVal(c);
      if (d < 0) continue; // whitespace and junk are ignored inside a hex string
      if (hi === null) hi = d;
      else {
        out.push((hi << 4) | d);
        hi = null;
      }
    }
    // An odd number of digits means the last one is the high nibble of a
    // trailing zero. The specification says so explicitly.
    if (hi !== null) out.push(hi << 4);

    return { kind: "string", bytes: new Uint8Array(out) };
  }

  private parseArray(resolveLength?: (r: PdfRef) => PdfValue): PdfArray {
    this.pos++; // '['
    const items: PdfValue[] = [];
    while (true) {
      this.skipSpace();
      if (this.atEnd) break;
      if (this.bytes[this.pos] === 0x5d) {
        this.pos++;
        break;
      }
      const before = this.pos;
      items.push(this.parse(resolveLength));
      if (this.pos === before) {
        // Nothing consumed: malformed input. Bail rather than spin.
        this.pos++;
      }
      if (items.length > 500_000) break;
    }
    return array(items);
  }

  private parseDictOrStream(resolveLength?: (r: PdfRef) => PdfValue): PdfDict | PdfStream {
    this.pos += 2; // '<<'
    const map = new Map<string, PdfValue>();

    while (true) {
      this.skipSpace();
      if (this.atEnd) break;
      if (this.bytes[this.pos] === 0x3e && this.bytes[this.pos + 1] === 0x3e) {
        this.pos += 2;
        break;
      }
      if (this.bytes[this.pos] !== 0x2f) {
        // A key must be a name. Anything else is damage; step over it.
        const before = this.pos;
        this.parse(resolveLength);
        if (this.pos === before) this.pos++;
        continue;
      }
      const key = this.parseName().name;
      const value = this.parse(resolveLength);
      // First occurrence wins, matching how readers treat a duplicated key.
      if (!map.has(key)) map.set(key, value);
    }

    const d: PdfDict = { kind: "dict", map };

    const save = this.pos;
    this.skipSpace();
    if (!this.eat("stream")) {
      this.pos = save;
      return d;
    }

    // `stream` is followed by CRLF or LF, never by CR alone.
    if (this.bytes[this.pos] === 0x0d) this.pos++;
    if (this.bytes[this.pos] === 0x0a) this.pos++;
    const start = this.pos;

    let length: number | null = null;
    const declared = get(d, "Length");
    if (typeof declared === "number") length = declared;
    else if (isRef(declared) && resolveLength) {
      const resolved = resolveLength(declared);
      if (typeof resolved === "number") length = resolved;
    }

    let end: number;
    if (length !== null && length >= 0 && start + length <= this.bytes.length) {
      end = start + length;
      // Trust /Length only if `endstream` actually follows it. A wrong length
      // is common in damaged files, and silently truncating a content stream
      // produces a document that opens and renders nothing.
      const after = new Lexer(this.bytes, end);
      after.skipSpace();
      if (!after.eat("endstream")) {
        end = findEndstream(this.bytes, start);
      }
    } else {
      end = findEndstream(this.bytes, start);
    }

    this.pos = end;
    this.skipPast("endstream");

    return { kind: "stream", dict: d, raw: this.bytes.subarray(start, end) };
  }
}

/**
 * The payload extent when `/Length` is absent, indirect or wrong.
 *
 * Searches for `endstream` and trims the one end-of-line that belongs to the
 * keyword rather than the data.
 */
function findEndstream(bytes: Uint8Array, start: number): number {
  const at = indexOfAscii(bytes, "endstream", start);
  if (at < 0) return bytes.length;
  let end = at;
  if (bytes[end - 1] === 0x0a) end--;
  if (bytes[end - 1] === 0x0d) end--;
  return end;
}

function hexVal(c: number): number {
  if (c >= 0x30 && c <= 0x39) return c - 0x30;
  if (c >= 0x41 && c <= 0x46) return c - 0x41 + 10;
  if (c >= 0x61 && c <= 0x66) return c - 0x61 + 10;
  return -1;
}

/** Bytes as Latin-1. Every byte maps to one code point, so nothing is lost. */
export function latin1(bytes: Uint8Array, from = 0, to = bytes.length): string {
  let out = "";
  // Chunked so a large stream cannot exceed the argument limit of `apply`.
  for (let i = from; i < to; i += 8192) {
    out += String.fromCharCode(...bytes.subarray(i, Math.min(i + 8192, to)));
  }
  return out;
}

/** The index of an ASCII needle, or -1. Byte-wise, so it is binary-safe. */
export function indexOfAscii(bytes: Uint8Array, needle: string, from = 0): number {
  const n = needle.length;
  if (n === 0) return from;
  const first = needle.charCodeAt(0);
  const limit = bytes.length - n;
  outer: for (let i = Math.max(0, from); i <= limit; i++) {
    if (bytes[i] !== first) continue;
    for (let k = 1; k < n; k++) {
      if (bytes[i + k] !== needle.charCodeAt(k)) continue outer;
    }
    return i;
  }
  return -1;
}

/** The last index of an ASCII needle at or before `from`, or -1. */
export function lastIndexOfAscii(bytes: Uint8Array, needle: string, from = bytes.length): number {
  const n = needle.length;
  const first = needle.charCodeAt(0);
  outer: for (let i = Math.min(from, bytes.length - n); i >= 0; i--) {
    if (bytes[i] !== first) continue;
    for (let k = 1; k < n; k++) {
      if (bytes[i + k] !== needle.charCodeAt(k)) continue outer;
    }
    return i;
  }
  return -1;
}
