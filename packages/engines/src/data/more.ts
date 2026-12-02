/**
 * Data-format tools: YAML conversion and CSV merging.
 */
import {
  humanBytes,
  str,
  bool,
  type Tool,
  type ToolResult,
} from "@toolbay/toolkit";
import { parseYaml, toYaml, YamlError } from "./yaml.ts";
import { parseCsv, toCsv } from "./csv.ts";
import { setJsonKey } from "../text/json-ops.ts";

const bytes = (s: string) => new TextEncoder().encode(s);

const requireText = (t: string | undefined, what: string): string => {
  const v = (t ?? "").trim();
  if (v === "") throw new Error(what);
  return v;
};

/* ------------------------------------------------------------- yaml-json */

export const yamlJson: Tool = {
  id: "yaml-json",
  name: "YAML and JSON Converter",
  blurb: "Convert YAML to JSON or back, with the error pointed at the line that caused it.",
  category: "data",
  tags: ["convert"],
  icon: "FileCode",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  files: { min: 0, max: 1, accept: ["text/yaml", "application/json", "text/plain"] },
  params: [
    {
      kind: "select",
      id: "direction",
      label: "Convert",
      default: "auto",
      options: [
        { value: "auto", label: "Detect automatically" },
        { value: "toJson", label: "YAML to JSON" },
        { value: "toYaml", label: "JSON to YAML" },
      ],
    },
    {
      kind: "select",
      id: "indent",
      label: "Indent",
      default: "2",
      options: [
        { value: "2", label: "2 spaces" },
        { value: "4", label: "4 spaces" },
      ],
    },
    {
      kind: "toggle",
      id: "sortKeys",
      label: "Sort keys alphabetically",
      default: false,
      hint: "Useful for comparing two files that list the same keys in a different order.",
    },
  ],
  agent: {
    verbs: ["yaml to json", "json to yaml", "convert yaml", "convert json to yaml", "yaml converter"],
    description:
      "Converts between YAML and JSON in either direction, detecting which was given. Handles the subset of YAML that configuration files use.",
    asks: ["direction"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const src = requireText(input.text, "Paste some YAML or JSON to convert.");
    const indent = Number(str(params, "indent"));
    const sort = bool(params, "sortKeys");
    let direction = str(params, "direction");

    if (direction === "auto") {
      // A JSON document starts with a brace or bracket once whitespace and
      // comments are out of the way. YAML can too, via a flow collection, but
      // a file written that way is JSON for every practical purpose.
      direction = /^\s*[[{]/.test(src) ? "toYaml" : "toJson";
    }

    const sorted = (v: unknown): unknown => {
      if (!sort) return v;
      if (Array.isArray(v)) return v.map(sorted);
      if (typeof v === "object" && v !== null) {
        const out: Record<string, unknown> = {};
        // Not `out[key] = ...`: a `__proto__` key would replace the
        // prototype instead of being copied.
        for (const key of Object.keys(v).sort()) {
          setJsonKey(out, key, sorted((v as Record<string, unknown>)[key]));
        }
        return out;
      }
      return v;
    };

    let value: unknown;
    try {
      value = direction === "toYaml" ? JSON.parse(src) : parseYaml(src);
    } catch (e) {
      if (e instanceof YamlError) throw new Error(`This is not valid YAML.\n\n${e.message}`);
      const why = e instanceof Error ? e.message : String(e);
      throw new Error(
        direction === "toYaml"
          ? `This is not valid JSON.\n\n${why}\n\nIf it is YAML, choose "YAML to JSON" instead.`
          : `Could not read this input.\n\n${why}`,
      );
    }

    const out =
      direction === "toYaml"
        ? toYaml(sorted(value), { indent })
        : JSON.stringify(sorted(value), null, indent) + "\n";

    const name = direction === "toYaml" ? "converted.yaml" : "converted.json";
    const mime = direction === "toYaml" ? "text/yaml" : "application/json";

    return {
      files: [{ name, type: mime, bytes: bytes(out) }],
      values: [
        { label: "Direction", value: direction === "toYaml" ? "JSON to YAML" : "YAML to JSON" },
        {
          label: "Size",
          value: `${src.length.toLocaleString("en-US")} to ${out.length.toLocaleString("en-US")} characters`,
        },
        { label: "Result", value: `${out.length} characters`, detail: out },
      ],
      summary:
        direction === "toYaml"
          ? `Converted JSON to YAML (${out.length} characters).`
          : `Converted YAML to JSON (${out.length} characters).`,
      notes: [
        direction === "toJson"
          ? "Anchors, aliases, merge keys, explicit tags and multi-document files are not supported and are reported rather than guessed at. Only true and false are booleans - yes, no, on and off stay strings, which is what YAML 1.2 specifies and what stops a country code of NO becoming false."
          : "Multi-line strings are written as literal blocks so they stay readable. A string that could be read as a number, a boolean or null is quoted, so it survives a round trip.",
      ],
    };
  },
};

/* ------------------------------------------------------------- csv-merge */

export const csvMerge: Tool = {
  id: "csv-merge",
  name: "CSV Merger",
  blurb: "Stack several CSV exports into one file, lining up the columns by their headers.",
  category: "data",
  tags: ["batch"],
  icon: "Rows3",
  weight: "light",
  surfaces: ["web", "desktop"],
  files: { min: 2, max: 100, accept: ["text/csv", "text/plain", "application/vnd.ms-excel"] },
  params: [
    {
      kind: "select",
      id: "columns",
      label: "When headers differ",
      default: "union",
      options: [
        { value: "union", label: "Keep every column, leaving gaps blank" },
        { value: "common", label: "Keep only columns present in every file" },
        { value: "strict", label: "Refuse unless the headers match exactly" },
      ],
    },
    {
      kind: "select",
      id: "delimiter",
      label: "Delimiter",
      default: ",",
      options: [
        { value: ",", label: "Comma" },
        { value: ";", label: "Semicolon" },
        { value: "\\t", label: "Tab" },
      ],
    },
    {
      kind: "toggle",
      id: "source",
      label: "Add a column naming the source file",
      default: false,
      hint: "Useful when the rows are indistinguishable once merged.",
    },
  ],
  agent: {
    verbs: ["merge csv", "combine csv", "join csv files", "concatenate csv", "stack csv", "append csv"],
    description:
      "Combines several CSV files into one, aligning columns by header name rather than by position, so files whose columns are in a different order still merge correctly.",
    asks: ["columns"],
    consumes: ["text/csv"],
    emits: "text/csv",
  },

  async run(input, params, ctx): Promise<ToolResult> {
    if (input.files.length < 2) throw new Error("Choose at least two CSV files to merge.");

    const mode = str(params, "columns");
    const delimiter = str(params, "delimiter");
    const addSource = bool(params, "source");

    const decoder = new TextDecoder();
    const parsed = input.files.map((f) => {
      // parseCsv reports "No rows found" with no idea which file it read.
      // Across a hundred inputs that is not a usable error.
      let rows: string[][];
      try {
        rows = parseCsv(decoder.decode(f.bytes), { delimiter, hasHeader: true });
      } catch (e) {
        throw new Error(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
      if (rows.length === 0) throw new Error(`${f.name} is empty.`);
      const header = rows[0]!.map((h) => h.trim());
      if (header.length === 0 || header.every((h) => h === "")) {
        throw new Error(`${f.name} has no header row, so its columns cannot be matched by name.`);
      }
      return { name: f.name, header, body: rows.slice(1) };
    });

    const headerKey = (h: string[]) => h.join("\u0001");
    if (mode === "strict") {
      const firstKey = headerKey(parsed[0]!.header);
      const odd = parsed.find((p) => headerKey(p.header) !== firstKey);
      if (odd) {
        throw new Error(
          `${odd.name} has different columns from ${parsed[0]!.name}.\n\n` +
            `${parsed[0]!.name}: ${parsed[0]!.header.join(", ")}\n` +
            `${odd.name}: ${odd.header.join(", ")}\n\n` +
            `Choose "Keep every column" or "Keep only common columns" to merge them anyway.`,
        );
      }
    }

    // Column order follows first appearance, so the first file's layout is
    // preserved and later files only append what they add.
    const order: string[] = [];
    for (const p of parsed) {
      for (const h of p.header) if (h !== "" && !order.includes(h)) order.push(h);
    }

    const columns =
      mode === "common"
        ? order.filter((h) => parsed.every((p) => p.header.includes(h)))
        : order;

    if (columns.length === 0) {
      throw new Error(
        "No columns are present in every file, so there is nothing to merge. " +
          'Choose "Keep every column" instead.',
      );
    }

    const out: string[][] = [[...columns, ...(addSource ? ["_source"] : [])]];

    parsed.forEach((p, fileIndex) => {
      ctx.onProgress?.(fileIndex / parsed.length, p.name);
      // Index by name once per file rather than per row.
      const at = columns.map((c) => p.header.indexOf(c));
      // Blank rows are already dropped by parseCsv, so there is nothing to
      // filter here.
      for (const row of p.body) {
        const mapped = at.map((i) => (i < 0 ? "" : (row[i] ?? "")));
        out.push([...mapped, ...(addSource ? [p.name] : [])]);
      }
    });
    ctx.onProgress?.(1);

    const csv = toCsv(out, delimiter === "\\t" ? "\t" : delimiter);
    const dropped = mode === "common" ? order.filter((h) => !columns.includes(h)) : [];

    const notes: string[] = [
      "Columns are matched by header name, not position, so files that list the same columns in a different order still line up.",
    ];
    if (dropped.length > 0) {
      notes.push(
        `Dropped ${dropped.length} column${dropped.length === 1 ? "" : "s"} missing from at least one file: ${dropped.join(", ")}.`,
      );
    }
    if (mode === "union") {
      const partial = order.filter((h) => !parsed.every((p) => p.header.includes(h)));
      if (partial.length > 0) {
        notes.push(
          `${partial.length} column${partial.length === 1 ? " is" : "s are"} absent from some files and left blank there: ${partial.join(", ")}.`,
        );
      }
    }

    return {
      files: [{ name: "merged.csv", type: "text/csv", bytes: bytes(csv) }],
      values: [
        { label: "Files merged", value: String(parsed.length) },
        { label: "Rows", value: (out.length - 1).toLocaleString("en-US") },
        { label: "Columns", value: String(out[0]!.length) },
        { label: "Size", value: humanBytes(csv.length) },
      ],
      summary: `Merged ${parsed.length} files into ${out.length - 1} rows across ${out[0]!.length} columns.`,
      notes,
    };
  },
};

export const moreDataTools: Tool[] = [yamlJson, csvMerge];
