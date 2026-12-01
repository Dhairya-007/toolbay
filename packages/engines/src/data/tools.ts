import { bool, str, type Tool, type OutputValue, type ToolResult } from "@toolbay/toolkit";
import {
  colorToHex, contrastRatio, parseColor, rgbToHsl, rgbToOklch, suggestAccessible, wcag,
} from "./color.ts";
import { csvToJson, inspectCsv, jsonToCsv, parseCsv, toCsv } from "./csv.ts";
import { fromText } from "./time.ts";

const bytes = (s: string) => new TextEncoder().encode(s);
const need = (t: string | undefined, msg: string): string => {
  const v = (t ?? "").trim();
  if (!v) throw new Error(msg);
  return v;
};

/* ------------------------------------------------------------------ colour */

export const colorTool: Tool = {
  id: "color-convert",
  name: "Colour Converter",
  blurb: "Convert between hex, RGB, HSL and OKLCH, and check contrast against WCAG.",
  category: "data",
  icon: "Palette",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "text", id: "background", label: "Check contrast against", default: "#ffffff",
      hint: "The colour this one sits on. Used for the WCAG verdict below.",
    },
    {
      kind: "toggle", id: "suggest", label: "Suggest an accessible alternative if it fails", default: true,
    },
  ],
  agent: {
    verbs: ["colour", "color", "hex to rgb", "convert colour", "contrast", "wcag", "oklch"],
    description:
      "Converts a colour between hex, RGB, HSL and OKLCH, and reports its WCAG contrast ratio " +
      "against a background colour.",
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const src = need(input.text, "Enter a colour, for example #3b82f6, rgb(59 130 246) or hsl(217 91% 60%).");
    const c = parseColor(src);
    const bg = parseColor(str(params, "background"));

    const hsl = rgbToHsl(c);
    const ok = rgbToOklch(c);
    const verdict = wcag(c, bg);

    const values: OutputValue[] = [
      { label: "Hex", value: colorToHex(c, true) },
      { label: "RGB", value: `rgb(${c.r} ${c.g} ${c.b}${c.a < 1 ? ` / ${c.a.toFixed(2)}` : ""})` },
      { label: "HSL", value: `hsl(${hsl.h} ${hsl.s}% ${hsl.l}%)` },
      { label: "OKLCH", value: `oklch(${(ok.l * 100).toFixed(1)}% ${ok.c.toFixed(3)} ${ok.h.toFixed(1)})` },
      { label: "Contrast vs background", value: `${verdict.ratio.toFixed(2)}:1` },
      { label: "WCAG", value: verdict.summary },
      {
        label: "Passes",
        value: [
          `AA body ${verdict.aaNormal ? "yes" : "no"}`,
          `AA large ${verdict.aaLarge ? "yes" : "no"}`,
          `AAA body ${verdict.aaaNormal ? "yes" : "no"}`,
        ].join("  /  "),
      },
    ];

    const notes: string[] = [];
    if (!verdict.aaNormal && bool(params, "suggest")) {
      const better = suggestAccessible(c, bg, 4.5);
      if (better) {
        values.push({
          label: "Accessible alternative",
          value: `${colorToHex(better)}  (${contrastRatio(better, bg).toFixed(2)}:1)`,
        });
        notes.push(
          "The suggestion keeps the hue and chroma and moves lightness in OKLCH, so it stays recognisably the same colour rather than drifting toward grey.",
        );
      }
    }
    notes.push(
      "OKLCH is perceptually uniform: equal changes in its lightness look equal. HSL's lightness does not work that way, which is why 50% yellow and 50% blue look nothing alike.",
    );

    return { files: [], values, summary: `${colorToHex(c)} - ${verdict.ratio.toFixed(2)}:1 against ${colorToHex(bg)}.`, notes };
  },
};

/* --------------------------------------------------------------------- CSV */

export const csvTool: Tool = {
  id: "csv-json",
  name: "CSV to JSON Converter",
  blurb: "Convert CSV to JSON or back, with proper handling of quoted fields and embedded commas.",
  category: "data",
  icon: "Table",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  files: { min: 0, max: 1, accept: ["text/csv", "application/json", "text/plain"] },
  params: [
    {
      kind: "select", id: "direction", label: "Convert", default: "csv-to-json",
      options: [{ value: "csv-to-json", label: "CSV to JSON" }, { value: "json-to-csv", label: "JSON to CSV" }],
    },
    {
      kind: "select", id: "delimiter", label: "Delimiter", default: ",",
      options: [
        { value: ",", label: "Comma" }, { value: ";", label: "Semicolon" },
        { value: "\\t", label: "Tab" }, { value: "|", label: "Pipe" },
      ],
    },
    { kind: "toggle", id: "header", label: "First row is a header", default: true, visibleWhen: { param: "direction", equals: "csv-to-json" } },
    { kind: "toggle", id: "pretty", label: "Indent the JSON", default: true, visibleWhen: { param: "direction", equals: "csv-to-json" } },
  ],
  agent: {
    verbs: ["csv", "csv to json", "json to csv", "convert csv", "parse csv"],
    description: "Converts between CSV and JSON. Handles quoted fields, embedded commas and newlines.",
    asks: ["direction"],
    consumes: ["text/csv", "application/json"],
  },

  async run(input, params): Promise<ToolResult> {
    const file = input.files[0];
    const src = need(
      file ? new TextDecoder().decode(file.bytes) : input.text,
      "Paste CSV or JSON, or choose a file.",
    );
    const toJson = str(params, "direction") === "csv-to-json";
    const delimiter = str(params, "delimiter");

    if (toJson) {
      const opts = { delimiter, hasHeader: bool(params, "header") };
      const stats = inspectCsv(parseCsv(src, opts));
      const data = csvToJson(src, opts);
      const out = JSON.stringify(data, null, bool(params, "pretty") ? 2 : 0);

      const notes: string[] = [];
      if (stats.raggedRows > 0) {
        notes.push(`${stats.raggedRows} row${stats.raggedRows === 1 ? "" : "s"} had a different number of fields from the header. Missing values came through as empty strings.`);
      }
      if (stats.emptyCells > 0) notes.push(`${stats.emptyCells} cells were empty.`);
      notes.push("Every value is a string - CSV has no types, so nothing is guessed about numbers or booleans.");

      return {
        files: [{ name: "data.json", type: "application/json", bytes: bytes(out) }],
        values: [
          { label: "Rows", value: String(Array.isArray(data) ? data.length : 0) },
          { label: "Columns", value: String(stats.columns) },
          { label: "JSON", value: `${out.length.toLocaleString("en-US")} characters`, detail: out.slice(0, 4000) },
        ],
        summary: `Converted ${stats.rows} rows and ${stats.columns} columns to JSON.`,
        notes,
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(src);
    } catch {
      throw new Error("That is not valid JSON. Use the JSON Formatter to find the problem.");
    }
    const out = jsonToCsv(parsed, delimiter);
    const rows = out ? out.split("\n").length : 0;

    return {
      files: [{ name: "data.csv", type: "text/csv", bytes: bytes(out) }],
      values: [
        { label: "Rows", value: String(Math.max(0, rows - 1)) },
        { label: "CSV", value: `${out.length.toLocaleString("en-US")} characters`, detail: out.slice(0, 4000) },
      ],
      summary: `Converted to CSV: ${Math.max(0, rows - 1)} data rows.`,
      notes: ["Fields containing the delimiter, a quote or a newline are quoted, and quotes inside them are doubled, per RFC 4180."],
    };
  },
};

export const csvCleanTool: Tool = {
  id: "csv-clean",
  name: "CSV Cleaner",
  blurb: "Trim whitespace, drop empty rows and normalise a messy CSV export into something usable.",
  category: "data",
  icon: "Sparkles",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  files: { min: 0, max: 1, accept: ["text/csv", "text/plain"] },
  params: [
    { kind: "select", id: "delimiter", label: "Delimiter", default: ",", options: [
      { value: ",", label: "Comma" }, { value: ";", label: "Semicolon" }, { value: "\\t", label: "Tab" },
    ] },
    { kind: "toggle", id: "trim", label: "Trim whitespace around every field", default: true },
    { kind: "toggle", id: "dropEmptyRows", label: "Drop entirely empty rows", default: true },
    { kind: "toggle", id: "dedupe", label: "Remove duplicate rows", default: false },
    { kind: "toggle", id: "pad", label: "Pad short rows to the header width", default: true },
  ],
  agent: {
    verbs: ["clean csv", "tidy csv", "fix csv", "normalise csv", "deduplicate"],
    description: "Cleans a messy CSV: trims fields, drops blank rows, pads ragged rows and optionally removes duplicates.",
    consumes: ["text/csv"],
  },

  async run(input, params): Promise<ToolResult> {
    const file = input.files[0];
    const src = need(file ? new TextDecoder().decode(file.bytes) : input.text, "Paste a CSV, or choose a file.");
    const delimiter = str(params, "delimiter");
    let rows = parseCsv(src, { delimiter, hasHeader: false });
    const before = inspectCsv(rows);

    if (bool(params, "trim")) rows = rows.map((r) => r.map((f) => f.trim()));
    if (bool(params, "dropEmptyRows")) rows = rows.filter((r) => r.some((f) => f !== ""));
    if (bool(params, "pad")) {
      const width = rows[0]?.length ?? 0;
      rows = rows.map((r) => (r.length < width ? [...r, ...new Array<string>(width - r.length).fill("")] : r));
    }

    let removed = 0;
    if (bool(params, "dedupe")) {
      const seen = new Set<string>();
      const header = rows[0];
      const body = rows.slice(1).filter((r) => {
        const k = r.join("\u0000");
        if (seen.has(k)) {
          removed++;
          return false;
        }
        seen.add(k);
        return true;
      });
      rows = header ? [header, ...body] : body;
    }

    const out = toCsv(rows, delimiter);
    const after = inspectCsv(rows);

    return {
      files: [{ name: "cleaned.csv", type: "text/csv", bytes: bytes(out) }],
      values: [
        { label: "Rows", value: `${before.rows} to ${after.rows}` },
        { label: "Columns", value: String(after.columns) },
        { label: "Ragged rows", value: `${before.raggedRows} to ${after.raggedRows}` },
        ...(removed > 0 ? [{ label: "Duplicates removed", value: String(removed) }] : []),
        { label: "Result", value: `${out.length.toLocaleString("en-US")} characters`, detail: out.slice(0, 4000) },
      ],
      summary: `Cleaned ${before.rows} rows down to ${after.rows}.`,
    };
  },
};

/* -------------------------------------------------------------- timestamp */

export const timestampTool: Tool = {
  id: "timestamp-convert",
  name: "Timestamp Converter",
  blurb: "Convert Unix timestamps to dates and back - and it tells you which unit it detected.",
  category: "data",
  icon: "Clock",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [],
  agent: {
    verbs: ["timestamp", "epoch", "unix time", "convert date", "epoch converter"],
    description:
      "Converts a Unix timestamp or a date string into every common representation. Detects " +
      "whether a bare number is seconds, milliseconds, microseconds or nanoseconds.",
    consumes: [""],
  },

  async run(input): Promise<ToolResult> {
    const src = need(input.text, "Enter a timestamp like 1700000000, or a date like 2026-03-14T18:22:00Z.");
    const t = fromText(src);

    return {
      files: [],
      values: [
        { label: "Interpreted as", value: t.unit },
        { label: "ISO 8601", value: t.iso },
        { label: "UTC", value: t.utc },
        { label: `Local (${t.timeZone})`, value: t.local },
        { label: "Day", value: t.dayOfWeek },
        { label: "Relative", value: t.relative },
        { label: "Epoch seconds", value: String(t.epochSeconds) },
        { label: "Epoch milliseconds", value: String(t.epochMillis) },
      ],
      summary: `${t.iso} - ${t.relative}.`,
      notes: [
        `A bare number is ambiguous, so the magnitude decides: this one was read as ${t.unit}. If that is wrong, the value is off by a factor of a thousand.`,
      ],
    };
  },
};

export const dataTools: Tool[] = [colorTool, csvTool, csvCleanTool, timestampTool];
