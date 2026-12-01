/**
 * JSON formatting and validation.
 *
 * JSON.parse's error messages are famously unhelpful ("Unexpected token } in
 * JSON at position 412"). Position 412 of what - the user is looking at a
 * 400-line document. This wraps the parse to turn that offset into a line,
 * column and the offending line itself, which is the whole value of a JSON
 * tool over pasting into a console.
 */

export interface JsonError {
  message: string;
  line: number;
  column: number;
  excerpt: string;
}

export class JsonParseError extends Error {
  readonly detail: JsonError;
  constructor(detail: JsonError) {
    super(detail.message);
    this.name = "JsonParseError";
    this.detail = detail;
  }
}

/** Turn a character offset into a 1-based line and column. */
function locate(text: string, offset: number): { line: number; column: number; excerpt: string } {
  const safe = Math.max(0, Math.min(offset, text.length));
  const before = text.slice(0, safe);
  const line = before.split("\n").length;
  const lastBreak = before.lastIndexOf("\n");
  const column = safe - lastBreak;
  const lines = text.split("\n");
  const src = lines[line - 1] ?? "";
  // A caret under the offending column, the way a compiler reports it.
  const excerpt = `${src}\n${" ".repeat(Math.max(0, column - 1))}^`;
  return { line, column, excerpt };
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    // Engines report the offset differently; cover the common shapes.
    const m =
      /position (\d+)/i.exec(raw) ??
      /at position (\d+)/i.exec(raw) ??
      /column (\d+)/i.exec(raw);
    const offset = m ? Number(m[1]) : 0;
    const where = locate(text, offset);
    throw new JsonParseError({
      message: raw.replace(/\s*in JSON at position \d+/i, "").replace(/^JSON\.parse:\s*/i, ""),
      ...where,
    });
  }
}

export function formatJson(text: string, indent: number): string {
  return JSON.stringify(parseJson(text), null, indent);
}

export function minifyJson(text: string): string {
  return JSON.stringify(parseJson(text));
}

/** Recursively sort object keys, so two documents can be compared. */
export function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      out[k] = sortKeys((value as Record<string, unknown>)[k]);
    }
    return out;
  }
  return value;
}

export interface JsonStats {
  keys: number;
  depth: number;
  arrays: number;
  objects: number;
  strings: number;
  numbers: number;
  nulls: number;
  booleans: number;
}

export function inspectJson(value: unknown): JsonStats {
  const s: JsonStats = { keys: 0, depth: 0, arrays: 0, objects: 0, strings: 0, numbers: 0, nulls: 0, booleans: 0 };
  const walk = (v: unknown, d: number) => {
    s.depth = Math.max(s.depth, d);
    if (v === null) return void s.nulls++;
    if (Array.isArray(v)) {
      s.arrays++;
      for (const item of v) walk(item, d + 1);
      return;
    }
    switch (typeof v) {
      case "object": {
        s.objects++;
        for (const [, val] of Object.entries(v as Record<string, unknown>)) {
          s.keys++;
          walk(val, d + 1);
        }
        return;
      }
      case "string": return void s.strings++;
      case "number": return void s.numbers++;
      case "boolean": return void s.booleans++;
    }
  };
  walk(value, 1);
  return s;
}
