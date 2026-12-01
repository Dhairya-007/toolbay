/**
 * CSV parsing and conversion, RFC 4180.
 *
 * Written as a character-level state machine rather than `split(",")`, because
 * the split approach breaks on the first quoted field containing a comma - and
 * real exports are full of them ("Smith, John"). It also handles escaped
 * quotes (""), newlines inside quoted fields, and CRLF.
 */

export interface CsvOptions {
  delimiter: string;
  hasHeader: boolean;
}

export function parseCsv(text: string, opts: CsvOptions): string[][] {
  const d = opts.delimiter === "\\t" ? "\t" : opts.delimiter;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;

  // Strip a UTF-8 BOM: Excel writes one, and it otherwise becomes part of the
  // first header name, which then fails to match anything.
  if (text.charCodeAt(0) === 0xfeff) i = 1;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    // Skip the blank row a trailing newline produces.
    if (!(row.length === 1 && row[0] === "")) rows.push(row);
    row = [];
  };

  while (i < text.length) {
    const c = text[i]!;

    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }

    if (c === '"' && field === "") {
      inQuotes = true;
      i++;
      continue;
    }
    if (c === d) {
      endField();
      i++;
      continue;
    }
    if (c === "\r") {
      if (text[i + 1] === "\n") i++;
      endRow();
      i++;
      continue;
    }
    if (c === "\n") {
      endRow();
      i++;
      continue;
    }
    field += c;
    i++;
  }

  if (field !== "" || row.length > 0) endRow();
  if (rows.length === 0) throw new Error("No rows found. Is the file empty?");
  return rows;
}

/** Quote a field only when it needs it, the way a careful writer does. */
function escapeField(value: string, d: string): string {
  if (value.includes('"') || value.includes(d) || /[\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function toCsv(rows: string[][], delimiter = ","): string {
  const d = delimiter === "\\t" ? "\t" : delimiter;
  return rows.map((r) => r.map((f) => escapeField(f, d)).join(d)).join("\n");
}

/** Convert rows to objects, keyed by the header row. */
export function csvToJson(text: string, opts: CsvOptions): Array<Record<string, string>> | string[][] {
  const rows = parseCsv(text, opts);
  if (!opts.hasHeader) return rows;

  const header = rows[0]!;
  // Duplicate column names would silently overwrite each other.
  const seen = new Map<string, number>();
  const keys = header.map((h) => {
    const base = h.trim() || "column";
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n === 0 ? base : `${base}_${n + 1}`;
  });

  return rows.slice(1).map((r) => {
    const o: Record<string, string> = {};
    keys.forEach((k, i) => {
      o[k] = r[i] ?? "";
    });
    return o;
  });
}

export function jsonToCsv(value: unknown, delimiter = ","): string {
  if (!Array.isArray(value)) {
    throw new Error("CSV needs an array. This JSON is a single value or an object - wrap it in [ ].");
  }
  if (value.length === 0) return "";

  if (Array.isArray(value[0])) {
    return toCsv((value as unknown[][]).map((r) => r.map(stringify)), delimiter);
  }

  // Union of every object's keys, in first-seen order, so a row missing a
  // field still lines up with the header.
  const keys: string[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") {
      throw new Error("Every entry must be an object or an array for this to become a table.");
    }
    for (const k of Object.keys(item as object)) if (!keys.includes(k)) keys.push(k);
  }

  const rows = [keys, ...value.map((item) => keys.map((k) => stringify((item as Record<string, unknown>)[k])))];
  return toCsv(rows, delimiter);
}

function stringify(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export interface CsvStats {
  rows: number;
  columns: number;
  emptyCells: number;
  raggedRows: number;
}

export function inspectCsv(rows: string[][]): CsvStats {
  const columns = rows[0]?.length ?? 0;
  let emptyCells = 0;
  let raggedRows = 0;
  for (const r of rows) {
    if (r.length !== columns) raggedRows++;
    for (const c of r) if (c.trim() === "") emptyCells++;
  }
  return { rows: rows.length, columns, emptyCells, raggedRows };
}
