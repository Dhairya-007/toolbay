/**
 * A YAML reader and writer for the subset configuration files actually use.
 *
 * YAML's full specification is enormous - anchors, aliases, merge keys, custom
 * tags, multiple documents, three different schemas - and almost none of it
 * appears in a docker-compose file or a CI workflow. This handles the part that
 * does, and refuses the rest by name rather than guessing.
 *
 * Supported: block mappings and sequences nested by indentation, flow
 * collections (`[a, b]`, `{a: 1}`), plain, single- and double-quoted scalars,
 * block scalars (`|` and `>`) with chomping indicators, comments, and the
 * `---` document marker.
 *
 * Not supported, and reported as an error naming the construct: anchors (`&x`),
 * aliases (`*x`), merge keys (`<<`), explicit tags (`!!str`), explicit keys
 * (`? `), and more than one document in a file.
 *
 * Also unsupported, and reported as an indentation error rather than by name:
 * a sequence nested directly under a dash (`- - 1`). Writing the inner list on
 * its own indented lines works; the compact form does not. Configuration files
 * do not use it, and recognising it properly means tracking a second
 * indentation origin per line.

 *
 * Booleans follow the YAML 1.2 core schema, so only `true` and `false` are
 * boolean. `yes`, `no`, `on` and `off` stay strings. That is deliberate: the
 * 1.1 behaviour is the reason a country code of `NO` becomes `false` and a
 * port of `on` becomes `true`, which has broken more configuration files than
 * any other feature of the format.
 */

export class YamlError extends Error {
  readonly line: number;

  constructor(message: string, line: number) {
    super(line > 0 ? `Line ${line}: ${message}` : message);
    this.name = "YamlError";
    this.line = line;
  }
}

/* --------------------------------------------------------------- reading */

interface Cursor {
  readonly raw: string[];
  at: number;
}

const TAB_IN_INDENT = /^ *\t/;

function indentOf(line: string): number {
  let n = 0;
  while (n < line.length && line[n] === " ") n++;
  return n;
}

/** Blank, or nothing but a comment. */
function isSkippable(line: string): boolean {
  const t = line.trim();
  return t === "" || t.startsWith("#");
}

/** Advances past blank and comment-only lines. */
function skipBlanks(c: Cursor): void {
  while (c.at < c.raw.length && isSkippable(c.raw[c.at]!)) c.at++;
}

/**
 * Removes a trailing comment, respecting quotes.
 *
 * A `#` only starts a comment when it follows whitespace or begins the value -
 * otherwise `http://x/#frag` and `pass#word` would be truncated.
 */
function stripComment(text: string): string {
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quote) {
      if (ch === "\\" && quote === '"') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "#" && (i === 0 || text[i - 1] === " " || text[i - 1] === "\t")) {
      return text.slice(0, i);
    }
  }
  return text;
}

export function parseYaml(text: string): unknown {
  const raw = text.replace(/\r\n?/g, "\n").split("\n");

  for (let i = 0; i < raw.length; i++) {
    if (TAB_IN_INDENT.test(raw[i]!)) {
      throw new YamlError(
        "a tab is used for indentation. YAML forbids tabs there - use spaces.",
        i + 1,
      );
    }
  }

  const c: Cursor = { raw, at: 0 };

  // A leading `---` is fine; a second one means multiple documents.
  skipBlanks(c);
  if (c.at < raw.length && raw[c.at]!.trim() === "---") c.at++;
  for (let i = c.at; i < raw.length; i++) {
    const t = raw[i]!.trim();
    if (t === "---") {
      throw new YamlError(
        "this file contains more than one document. Split it and convert each separately.",
        i + 1,
      );
    }
    if (t === "...") break;
  }

  skipBlanks(c);
  if (c.at >= raw.length) return null;

  const value = parseBlock(c, indentOf(raw[c.at]!));

  skipBlanks(c);
  if (c.at < raw.length && raw[c.at]!.trim() !== "..." && raw[c.at]!.trim() !== "---") {
    throw new YamlError(
      `unexpected content after the document: ${raw[c.at]!.trim().slice(0, 40)}`,
      c.at + 1,
    );
  }
  return value;
}

/** A mapping, a sequence, or a single scalar, at the given indentation. */
function parseBlock(c: Cursor, indent: number): unknown {
  skipBlanks(c);
  if (c.at >= c.raw.length) return null;

  const line = c.raw[c.at]!;
  const body = stripComment(line).trimEnd();
  const content = body.slice(indent);

  if (/^-(\s|$)/.test(content)) return parseSequence(c, indent);
  if (findKeySplit(content) >= 0) return parseMapping(c, indent);

  // A lone scalar document, e.g. a file containing just `hello`.
  c.at++;
  return parseScalar(content.trim(), c.at);
}

/**
 * The index of the `:` that separates a key from its value, or -1.
 *
 * Has to skip colons inside quotes and inside flow collections, so
 * `{a: 1}: x` and `"http://x": y` both split in the right place.
 *
 * In block context a colon only ends a key when whitespace or end of line
 * follows, which is what keeps `image: redis:7` from splitting at the wrong
 * one. Inside a flow mapping that rule does not apply: JSON is valid YAML, and
 * `{"a":1}` has no space after its colon.
 */
function findKeySplit(content: string, requireSpace = true): number {
  let quote: string | null = null;
  let depth = 0;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i]!;
    if (quote) {
      if (ch === "\\" && quote === '"') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") depth--;
    else if (ch === ":" && depth === 0) {
      if (!requireSpace) return i;
      const next = content[i + 1];
      if (next === undefined || next === " " || next === "\t") return i;
    }
  }
  return -1;
}

function parseMapping(c: Cursor, indent: number): Record<string, unknown> {
  // A plain object would resolve `constructor` and `__proto__` up the
  // prototype chain, and YAML keys come from the file being converted.
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;

  while (true) {
    skipBlanks(c);
    if (c.at >= c.raw.length) break;

    const line = c.raw[c.at]!;
    const lineIndent = indentOf(line);
    const trimmed = line.trim();
    if (trimmed === "..." || trimmed === "---") break;
    if (lineIndent < indent) break;
    if (lineIndent > indent) {
      throw new YamlError(
        `unexpected indentation - this line is indented further than the key above it but is not its value.`,
        c.at + 1,
      );
    }

    const body = stripComment(line).trimEnd();
    const content = body.slice(indent);
    rejectUnsupported(content, c.at + 1);

    const split = findKeySplit(content);
    if (split < 0) {
      throw new YamlError(
        `expected "key: value" here, found: ${content.slice(0, 40)}`,
        c.at + 1,
      );
    }

    const key = unquoteKey(content.slice(0, split).trim(), c.at + 1);
    const rest = content.slice(split + 1).trim();
    c.at++;

    if (Object.prototype.hasOwnProperty.call(out, key)) {
      throw new YamlError(`the key "${key}" appears twice in the same mapping.`, c.at);
    }

    out[key] = rest === "" ? parseNested(c, indent) : parseInlineOrBlock(c, rest, indent, c.at);
  }

  // Copied with defineProperty rather than Object.assign or a spread. Both of
  // those *assign*, and assigning to `__proto__` invokes the setter and
  // replaces the object's prototype instead of creating a key - so a document
  // with a `__proto__` key silently lost it.
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(out)) {
    Object.defineProperty(result, key, {
      value: out[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return result;
}

function parseSequence(c: Cursor, indent: number): unknown[] {
  const out: unknown[] = [];

  while (true) {
    skipBlanks(c);
    if (c.at >= c.raw.length) break;

    const line = c.raw[c.at]!;
    const lineIndent = indentOf(line);
    const trimmed = line.trim();
    if (trimmed === "..." || trimmed === "---") break;
    if (lineIndent < indent) break;

    const body = stripComment(line).trimEnd();
    const content = body.slice(lineIndent);
    if (lineIndent > indent) {
      throw new YamlError("unexpected indentation inside a list.", c.at + 1);
    }
    if (!/^-(\s|$)/.test(content)) break;

    rejectUnsupported(content.slice(1).trim(), c.at + 1);
    const rest = content.slice(1).trim();
    c.at++;

    if (rest === "") {
      out.push(parseNested(c, indent));
      continue;
    }

    // `- key: value` starts a mapping whose indentation is the text after the
    // dash, which is how nested structures under a list item are written.
    const inner = indent + (content.length - content.slice(1).trimStart().length);
    if (findKeySplit(rest) >= 0) {
      // Re-read this line as a mapping by rewinding to it with the deeper
      // indent, which is cheaper than parsing the pair by hand and then
      // continuing.
      //
      // The rewrite is undone in a `finally`, at the index it was made. An
      // earlier version read `saved` at `c.at` and restored it at `c.at - 1`
      // *after* parseMapping had advanced the cursor, so the saved line landed
      // on whichever line the mapping happened to end on. Parsing
      // `svc:\n  - n: a\n    p: 1\n    q: 2\n  - n: b\n    p: 3`
      // left four of its seven lines holding the wrong text. The output was
      // still correct, because every corrupted line had already been consumed -
      // which is exactly why it would have gone unnoticed until something read
      // a line twice, or until an error message quoted one.
      const itemLine = c.at - 1;
      const saved = c.raw[itemLine]!;
      c.raw[itemLine] = " ".repeat(inner) + rest;
      try {
        c.at = itemLine;
        out.push(parseMapping(c, inner));
      } finally {
        c.raw[itemLine] = saved;
      }
      continue;
    }

    out.push(parseInlineOrBlock(c, rest, indent, c.at));
  }

  return out;
}

/** The value of a key that had nothing after its colon: a nested block or null. */
function parseNested(c: Cursor, parentIndent: number): unknown {
  skipBlanks(c);
  if (c.at >= c.raw.length) return null;

  const line = c.raw[c.at]!;
  const lineIndent = indentOf(line);
  const trimmed = line.trim();
  if (trimmed === "..." || trimmed === "---") return null;

  // A list may sit at the same indentation as its key, which is legal and
  // extremely common in CI configuration.
  if (lineIndent === parentIndent && /^-(\s|$)/.test(trimmed)) {
    return parseSequence(c, lineIndent);
  }
  if (lineIndent <= parentIndent) return null;

  return parseBlock(c, lineIndent);
}

/** A value written after the colon: a flow collection, block scalar or scalar. */
function parseInlineOrBlock(c: Cursor, rest: string, indent: number, line: number): unknown {
  if (rest === "|" || rest === ">" || /^[|>][-+]?\d*$/.test(rest)) {
    return parseBlockScalar(c, rest, indent);
  }
  return parseScalar(rest, line);
}

/**
 * A literal (`|`) or folded (`>`) block scalar.
 *
 * Chomping: `-` strips the trailing newline, `+` keeps every trailing blank
 * line, and the default keeps exactly one.
 */
function parseBlockScalar(c: Cursor, header: string, indent: number): string {
  const folded = header[0] === ">";
  const chomp = header.includes("-") ? "strip" : header.includes("+") ? "keep" : "clip";

  const collected: string[] = [];
  let blockIndent = -1;

  while (c.at < c.raw.length) {
    const line = c.raw[c.at]!;
    if (line.trim() === "") {
      collected.push("");
      c.at++;
      continue;
    }
    const lineIndent = indentOf(line);
    if (lineIndent <= indent) break;
    if (blockIndent < 0) blockIndent = lineIndent;
    if (lineIndent < blockIndent) break;
    // Comments are content inside a block scalar, not comments.
    collected.push(line.slice(blockIndent));
    c.at++;
  }

  // Trailing blank lines are handled by the chomping indicator, so they are
  // removed here and re-added below.
  let trailing = 0;
  while (collected.length > 0 && collected[collected.length - 1] === "") {
    collected.pop();
    trailing++;
  }

  let body: string;
  if (folded) {
    // Folding joins consecutive non-empty lines with a space, and a blank line
    // becomes a single newline. A more-indented line keeps its break.
    const out: string[] = [];
    for (let i = 0; i < collected.length; i++) {
      const cur = collected[i]!;
      if (cur === "") {
        out.push("\n");
        continue;
      }
      if (out.length > 0 && !out[out.length - 1]!.endsWith("\n")) out.push(" ");
      out.push(cur);
    }
    body = out.join("");
  } else {
    body = collected.join("\n");
  }

  if (chomp === "strip") return body;
  if (chomp === "keep") return body + "\n".repeat(Math.max(1, trailing));
  return body === "" ? "" : body + "\n";
}

const UNSUPPORTED: ReadonlyArray<{ test: RegExp; what: string }> = [
  { test: /^&\S/, what: "an anchor (&name)" },
  { test: /^\*\S/, what: "an alias (*name)" },
  { test: /^<<\s*:/, what: "a merge key (<<)" },
  { test: /^!!?\S/, what: "an explicit tag (!!type)" },
  { test: /^\?\s/, what: "an explicit key (? )" },
];

function rejectUnsupported(content: string, line: number): void {
  for (const { test, what } of UNSUPPORTED) {
    if (test.test(content)) {
      throw new YamlError(
        `${what} is not supported. This converter handles the subset of YAML that configuration files use; rewrite that line without it.`,
        line,
      );
    }
  }
  // An anchor or alias may also follow a key, e.g. `base: &anchor`.
  const after = / (&|\*)[A-Za-z_][\w-]*\s*$/.exec(content);
  if (after) {
    throw new YamlError(
      `${after[1] === "&" ? "an anchor (&name)" : "an alias (*name)"} is not supported. ` +
        `This converter handles the subset of YAML that configuration files use.`,
      line,
    );
  }
}

function unquoteKey(key: string, line: number): string {
  if (key === "") throw new YamlError("a mapping key is empty.", line);
  const scalar = parseScalar(key, line);
  if (typeof scalar === "string") return scalar;
  if (scalar === null) return "null";
  return String(scalar);
}

/**
 * A decimal number, written so it cannot backtrack.
 *
 * The first attempt was `\d+\.?\d*`, which puts two variable-length digit
 * runs either side of an optional dot. On a long all-digit string that fails
 * to match, the engine tries every split between them: measured at 6ms for
 * 2,000 characters, 91ms for 8,000 and 367ms for 16,000, which is quadratic.
 * CodeQL flagged it as a polynomial ReDoS and was right - unlike the
 * `fromMorse` finding in docs/MISTAKES.md, which measured linear.
 *
 * Requiring the dot inside the optional group removes the ambiguity. Same
 * answers on every probe, and flat at 0.1ms for all three sizes.
 */
const DEC = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
const HEX = /^[-+]?0x[0-9a-fA-F]+$/;
const OCT = /^[-+]?0o[0-7]+$/;

/** A single scalar, typed per the YAML 1.2 core schema. */
export function parseScalar(text: string, line = 0): unknown {
  const t = text.trim();

  if (t === "" || t === "~" || t === "null" || t === "Null" || t === "NULL") return null;
  if (t === "true" || t === "True" || t === "TRUE") return true;
  if (t === "false" || t === "False" || t === "FALSE") return false;

  if (t.startsWith('"')) return parseDoubleQuoted(t, line);
  if (t.startsWith("'")) return parseSingleQuoted(t, line);
  if (t.startsWith("[") || t.startsWith("{")) return parseFlow(t, line);

  if (DEC.test(t)) {
    const n = Number(t);
    if (Number.isFinite(n)) {
      // A number with a leading zero, like an ISO week or a phone extension,
      // is far more likely to be an identifier than an octal literal.
      if (/^[-+]?0\d/.test(t)) return t;
      return n;
    }
  }
  if (HEX.test(t)) return Number.parseInt(t.replace("0x", ""), 16) * (t.startsWith("-") ? -1 : 1);
  if (OCT.test(t)) return Number.parseInt(t.replace("0o", ""), 8) * (t.startsWith("-") ? -1 : 1);
  if (t === ".inf" || t === ".Inf" || t === ".INF") return Number.POSITIVE_INFINITY;
  if (t === "-.inf" || t === "-.Inf" || t === "-.INF") return Number.NEGATIVE_INFINITY;
  if (t === ".nan" || t === ".NaN" || t === ".NAN") return Number.NaN;

  return t;
}

function parseDoubleQuoted(t: string, line: number): string {
  if (!t.endsWith('"') || t.length < 2) {
    throw new YamlError("a double-quoted string is not closed.", line);
  }
  const inner = t.slice(1, -1);
  let out = "";
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]!;
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = inner[++i];
    switch (next) {
      case "n": out += "\n"; break;
      case "t": out += "\t"; break;
      case "r": out += "\r"; break;
      case "0": out += "\0"; break;
      case '"': out += '"'; break;
      case "\\": out += "\\"; break;
      case "/": out += "/"; break;
      case "u": {
        const hex = inner.slice(i + 1, i + 5);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
          throw new YamlError("a \\u escape needs four hex digits.", line);
        }
        out += String.fromCharCode(Number.parseInt(hex, 16));
        i += 4;
        break;
      }
      default:
        out += next ?? "";
    }
  }
  return out;
}

function parseSingleQuoted(t: string, line: number): string {
  if (!t.endsWith("'") || t.length < 2) {
    throw new YamlError("a single-quoted string is not closed.", line);
  }
  // The only escape inside single quotes is '' for a literal quote.
  return t.slice(1, -1).replace(/''/g, "'");
}

/** A flow collection: `[a, b]` or `{a: 1, b: 2}`. */
function parseFlow(t: string, line: number): unknown {
  const items = splitFlow(t, line);
  if (t.startsWith("[")) return items.map((i) => parseScalar(i, line));

  const out: Record<string, unknown> = {};
  for (const item of items) {
    if (item.trim() === "") continue;
    const split = findKeySplit(item.trim(), false);
    if (split < 0) {
      throw new YamlError(`expected "key: value" inside { }, found: ${item.trim()}`, line);
    }
    const key = unquoteKey(item.trim().slice(0, split).trim(), line);
    out[key] = parseScalar(item.trim().slice(split + 1), line);
  }
  return out;
}

/** Splits a flow collection's body on top-level commas. */
function splitFlow(t: string, line: number): string[] {
  const open = t[0]!;
  const close = open === "[" ? "]" : "}";
  if (!t.endsWith(close)) {
    throw new YamlError(`a flow collection opened with ${open} is not closed with ${close}.`, line);
  }

  const body = t.slice(1, -1);
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (quote) {
      if (ch === "\\" && quote === '"') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") depth--;
    else if (ch === "," && depth === 0) {
      out.push(body.slice(start, i));
      start = i + 1;
    }
  }
  const tail = body.slice(start);
  if (tail.trim() !== "" || out.length > 0) out.push(tail);
  return out;
}

/* --------------------------------------------------------------- writing */

/**
 * Plain style is only safe when the text cannot be read as something else.
 *
 * Getting this wrong is how a version number of `1.0` comes back as a float,
 * or a value of `no` as a boolean, after a round trip through another parser.
 */
const NEEDS_QUOTES =
  /^$|^[\s]|[\s]$|^[-?:,[\]{}#&*!|>'"%@`]|: |[\n\t]|^(?:true|false|null|True|False|Null|TRUE|FALSE|NULL|~|yes|no|on|off|Yes|No|On|Off|YES|NO|ON|OFF)$|^-?\.(?:inf|Inf|INF|nan|NaN|NAN)$/;

function quoteScalar(text: string): string {
  if (NEEDS_QUOTES.test(text) || DEC.test(text) || HEX.test(text) || OCT.test(text)) {
    return JSON.stringify(text);
  }
  return text;
}

/**
 * Whether a multi-line string can be written as a literal block (`|`).
 *
 * Readability is the main reason to convert JSON to YAML at all, and a
 * paragraph emitted as `"line one\nline two\n"` throws that away. A block is
 * only safe when no line carries trailing whitespace, because YAML cannot
 * represent that unambiguously inside one - a reader would silently strip it.
 */
function blockScalarHeader(text: string): string | null {
  if (!text.includes("\n")) return null;
  if (text.includes("\r") || text.includes("\t")) return null;

  const lines = text.split("\n");
  // The final element after a trailing newline is "" and is not a content line.
  const content = text.endsWith("\n") ? lines.slice(0, -1) : lines;
  if (content.length === 0) return null;
  if (content.some((l) => / $/.test(l))) return null;
  // A leading blank or leading-space line needs an explicit indentation
  // indicator to be read back correctly; quoting is simpler than getting that
  // right.
  if (/^[ \n]/.test(text)) return null;

  if (!text.endsWith("\n")) return "|-";
  if (text.endsWith("\n\n")) return "|+";
  return "|";
}

export interface YamlWriteOptions {
  /** Spaces per level. Two is the convention. */
  readonly indent?: number;
}

export function toYaml(value: unknown, options: YamlWriteOptions = {}): string {
  const step = Math.max(1, Math.min(8, options.indent ?? 2));
  const lines: string[] = [];
  write(value, 0, lines, step, new Set());
  return lines.join("\n") + (lines.length > 0 ? "\n" : "");
}

function write(
  value: unknown,
  depth: number,
  lines: string[],
  step: number,
  seen: Set<object>,
): void {
  const pad = " ".repeat(depth * step);

  if (Array.isArray(value)) {
    if (value.length === 0) {
      lines.push(`${pad}[]`);
      return;
    }
    guard(value, seen);
    for (const item of value) {
      if (isContainer(item) && !isEmptyContainer(item)) {
        lines.push(`${pad}-`);
        write(item, depth + 1, lines, step, seen);
      } else if (typeof item === "string" && blockScalarHeader(item)) {
        writeBlockScalar(`${pad}-`, item, depth + 1, lines, step);
      } else {
        lines.push(`${pad}- ${inline(item)}`);
      }
    }
    seen.delete(value);
    return;
  }

  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.length === 0) {
      lines.push(`${pad}{}`);
      return;
    }
    guard(value, seen);
    for (const key of keys) {
      const v = (value as Record<string, unknown>)[key];
      const label = `${pad}${quoteScalar(key)}:`;
      if (isContainer(v) && !isEmptyContainer(v)) {
        lines.push(label);
        write(v, depth + 1, lines, step, seen);
      } else if (typeof v === "string" && blockScalarHeader(v)) {
        writeBlockScalar(label, v, depth + 1, lines, step);
      } else {
        lines.push(`${label} ${inline(v)}`);
      }
    }
    seen.delete(value);
    return;
  }

  lines.push(`${pad}${inline(value)}`);
}

/** Emits `key: |` followed by the indented body. */
function writeBlockScalar(
  label: string,
  text: string,
  depth: number,
  lines: string[],
  step: number,
): void {
  const header = blockScalarHeader(text);
  if (header === null) {
    lines.push(`${label} ${inline(text)}`);
    return;
  }
  lines.push(`${label} ${header}`);
  const pad = " ".repeat(depth * step);
  const body = text.endsWith("\n") ? text.slice(0, -1) : text;
  for (const line of body.split("\n")) {
    // A blank line stays blank rather than becoming trailing whitespace.
    lines.push(line === "" ? "" : pad + line);
  }
}

function guard(value: object, seen: Set<object>): void {
  if (seen.has(value)) {
    throw new YamlError("this value contains a circular reference, which YAML cannot represent here.", 0);
  }
  seen.add(value);
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isContainer = (v: unknown): v is object =>
  Array.isArray(v) || isPlainObject(v);

const isEmptyContainer = (v: unknown): boolean =>
  (Array.isArray(v) && v.length === 0) || (isPlainObject(v) && Object.keys(v).length === 0);

/** A scalar, or an empty collection, on one line. */
function inline(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (Number.isNaN(value)) return ".nan";
    if (value === Number.POSITIVE_INFINITY) return ".inf";
    if (value === Number.NEGATIVE_INFINITY) return "-.inf";
    return String(value);
  }
  if (typeof value === "string") {
    // A multi-line string is emitted as a literal block by the caller when it
    // can be; inline it has to be quoted.
    return quoteScalar(value);
  }
  if (Array.isArray(value)) return "[]";
  if (isPlainObject(value)) return "{}";
  return quoteScalar(String(value));
}
