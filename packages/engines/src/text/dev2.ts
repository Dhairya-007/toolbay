/**
 * Developer tools built on json-ops.ts and sql.ts.
 */
import { str, bool, type Tool, type ToolResult } from "@toolbay/toolkit";
import { parseJson, JsonParseError } from "./json.ts";
import {
  diffJson,
  dotStyleAmbiguities,
  flattenJson,
  formatJsonDiff,
  setJsonKey,
  unflattenJson,
  type FlatStyle,
} from "./json-ops.ts";
import { formatSql, tokenizeSql, type SqlCase } from "./sql.ts";

const bytes = (s: string) => new TextEncoder().encode(s);

const requireText = (t: string | undefined, what: string): string => {
  const v = (t ?? "").trim();
  if (v === "") throw new Error(what);
  return v;
};

/** Reads JSON and reports the line and column when it will not parse. */
function readJson(src: string, what: string): unknown {
  try {
    return parseJson(src);
  } catch (e) {
    if (e instanceof JsonParseError) {
      const d = e.detail;
      throw new Error(`${what}: ${d.message}\n\nLine ${d.line}, column ${d.column}:\n\n${d.excerpt}`);
    }
    throw e;
  }
}

/* ---------------------------------------------------------- json-flatten */

export const jsonFlatten: Tool = {
  id: "json-flatten",
  name: "JSON Flattener",
  blurb: "Collapse nested JSON into one level of dotted paths, or expand it back again.",
  category: "developer",
  tags: ["convert"],
  icon: "IndentDecrease",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  files: { min: 0, max: 1, accept: ["application/json", "text/plain"] },
  params: [
    {
      kind: "select",
      id: "mode",
      label: "What to do",
      default: "flatten",
      options: [
        { value: "flatten", label: "Flatten - nested into paths" },
        { value: "expand", label: "Expand - paths back into nested" },
      ],
    },
    {
      kind: "select",
      id: "style",
      label: "Path style",
      default: "bracket",
      options: [
        { value: "bracket", label: "a.b[0] - round-trips exactly" },
        { value: "dot", label: "a.b.0 - shorter, but ambiguous" },
      ],
      hint:
        "Bracket style quotes awkward keys, so flattening and expanding returns " +
        "the original. Dot style cannot represent a key that contains a dot.",
    },
  ],
  agent: {
    verbs: ["flatten json", "unflatten json", "expand json", "json to dotted paths", "json paths"],
    description:
      "Flattens nested JSON into a single level of path-to-value pairs, or expands such a map back into nested JSON.",
    asks: ["mode"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const src = requireText(input.text, "Paste some JSON to flatten.");
    const mode = str(params, "mode");
    const style = str(params, "style") as FlatStyle;
    const value = readJson(src, "This is not valid JSON");

    if (mode === "expand") {
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new Error(
          "Expanding needs a flat object of path-to-value pairs, like " +
            '{"a.b[0]": 1}. This input is not an object.',
        );
      }
      const out = JSON.stringify(unflattenJson(value as Record<string, unknown>, style), null, 2) + "\n";
      return {
        files: [{ name: "expanded.json", type: "application/json", bytes: bytes(out) }],
        values: [
          { label: "Paths read", value: String(Object.keys(value).length) },
          { label: "Result", value: `${out.length} characters`, detail: out },
        ],
        summary: `Expanded ${Object.keys(value).length} paths into nested JSON.`,
      };
    }

    const flat = flattenJson(value, style);
    const keys = Object.keys(flat);
    const out = JSON.stringify(flat, null, 2) + "\n";

    const notes: string[] = [];
    if (style === "dot") {
      const ambiguous = dotStyleAmbiguities(value);
      if (ambiguous.length > 0) {
        notes.push(
          `Dot style cannot represent ${ambiguous.length} of these keys unambiguously, ` +
            `so expanding this result will not return the original: ${ambiguous.slice(0, 8).join(", ")}` +
            `${ambiguous.length > 8 ? ", ..." : ""}. Use bracket style if you need to expand it again.`,
        );
      }
    }
    notes.push(
      "Empty objects and arrays are kept as values rather than dropped, so expanding the result returns the same document.",
    );

    return {
      files: [{ name: "flattened.json", type: "application/json", bytes: bytes(out) }],
      values: [
        { label: "Paths", value: String(keys.length) },
        {
          label: "Deepest",
          value: keys.reduce((a, k) => Math.max(a, k.split(/[.[]/).length), 0) + " levels",
        },
        { label: "Result", value: `${out.length} characters`, detail: out },
      ],
      summary: `Flattened to ${keys.length} path${keys.length === 1 ? "" : "s"}.`,
      notes,
    };
  },
};

/* ------------------------------------------------------------- json-diff */

export const jsonDiff: Tool = {
  id: "json-diff",
  name: "JSON Diff",
  blurb: "Compare two JSON documents by structure, so reordered keys and reformatting are not changes.",
  category: "developer",
  tags: ["inspect"],
  icon: "GitCompare",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "text",
      id: "separator",
      label: "Separator",
      default: "---",
      placeholder: "---",
      hint: "Paste both documents in the box, with this line between them.",
    },
    {
      kind: "toggle",
      id: "sortKeys",
      label: "Ignore key order",
      default: true,
      hint: "Key order is not meaningful in JSON, so this is on by default.",
    },
  ],
  agent: {
    verbs: ["diff json", "compare json", "json difference", "what changed json", "compare two json"],
    description:
      "Compares two JSON documents structurally and lists the paths that differ. The two documents are given as text separated by a marker line.",
    asks: ["separator"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const src = requireText(input.text, "Paste two JSON documents separated by a --- line.");
    const separator = str(params, "separator").trim() || "---";

    const lines = src.split(/\r\n?|\n/);
    const at = lines.findIndex((l) => l.trim() === separator);
    if (at < 0) {
      throw new Error(
        `Could not find a line containing only "${separator}".\n\n` +
          `Paste the first document, then a line with just ${separator}, then the second.`,
      );
    }

    const beforeText = lines.slice(0, at).join("\n").trim();
    const afterText = lines.slice(at + 1).join("\n").trim();
    if (beforeText === "" || afterText === "") {
      throw new Error(`One side of the "${separator}" line is empty.`);
    }

    const before = readJson(beforeText, "The first document is not valid JSON");
    const after = readJson(afterText, "The second document is not valid JSON");

    // Key order carries no meaning in JSON, so a diff that reports it is noise.
    // Sorting both sides before comparing is how that is ignored.
    const sortDeep = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.map(sortDeep);
      if (typeof v === "object" && v !== null) {
        const out: Record<string, unknown> = {};
        // Not `out[key] = ...`: see setJsonKey.
        for (const key of Object.keys(v).sort()) {
          setJsonKey(out, key, sortDeep((v as Record<string, unknown>)[key]));
        }
        return out;
      }
      return v;
    };

    const sort = bool(params, "sortKeys");
    const result = diffJson(sort ? sortDeep(before) : before, sort ? sortDeep(after) : after);
    const report = formatJsonDiff(result);

    return {
      files: result.identical
        ? []
        : [{ name: "diff.txt", type: "text/plain", bytes: bytes(report + "\n") }],
      values: [
        { label: "Identical", value: result.identical ? "yes" : "no" },
        { label: "Added", value: String(result.added) },
        { label: "Removed", value: String(result.removed) },
        { label: "Changed", value: String(result.changed) },
        { label: "Differences", value: `${result.changes.length} found`, detail: report },
      ],
      summary: result.identical
        ? "The two documents are structurally identical."
        : `${result.changes.length} difference${result.changes.length === 1 ? "" : "s"}: ` +
          `${result.added} added, ${result.removed} removed, ${result.changed} changed.`,
      notes: [
        "Arrays are compared by position. Inserting an element at the front therefore reports everything after it as changed, which is literal rather than clever - matching elements up by content needs a guess about what counts as the same element, and a wrong guess is more misleading than a noisy answer.",
      ],
    };
  },
};

/* ------------------------------------------------------------ sql-format */

export const sqlFormat: Tool = {
  id: "sql-format",
  name: "SQL Formatter",
  blurb: "Lay out a one-line query across readable lines, without changing what it does.",
  category: "developer",
  tags: ["convert"],
  icon: "Database",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  files: { min: 0, max: 1, accept: ["text/plain", "application/sql"] },
  params: [
    {
      kind: "select",
      id: "keywordCase",
      label: "Keywords",
      default: "upper",
      options: [
        { value: "upper", label: "UPPERCASE" },
        { value: "lower", label: "lowercase" },
        { value: "keep", label: "Leave as written" },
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
      id: "breakLists",
      label: "One column per line",
      default: true,
      hint: "Off keeps a select list on one line, which suits a short query.",
    },
  ],
  agent: {
    verbs: ["format sql", "pretty print sql", "beautify sql", "indent sql", "sql formatter"],
    description:
      "Formats a SQL query across lines with clauses aligned and keywords cased consistently. Does not parse or validate the SQL, so any dialect is accepted.",
    asks: ["keywordCase"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const src = requireText(input.text, "Paste a SQL query to format.");
    const keywordCase = str(params, "keywordCase") as SqlCase;
    const indent = Number(str(params, "indent"));
    const breakLists = bool(params, "breakLists");

    const out = formatSql(src, { keywordCase, indent, breakLists });
    const tokens = tokenizeSql(src);

    // The formatter only moves whitespace, so this must hold. Checking it here
    // means a bug in the layout surfaces as a refusal rather than as altered
    // SQL handed back to someone who will run it.
    const signature = (text: string) => tokenizeSql(text).map((t) => t.upper).join("\u0001");
    if (signature(src) !== signature(out)) {
      throw new Error(
        "Formatting this query would have changed its contents, so it was not " +
          "returned. This is a bug in the formatter - please report the query. " +
          "Your SQL is unchanged.",
      );
    }

    const statements = tokens.filter((t) => t.kind === "punct" && t.text === ";").length;

    return {
      files: [{ name: "formatted.sql", type: "application/sql", bytes: bytes(out + "\n") }],
      values: [
        { label: "Lines", value: `${src.split("\n").length} to ${out.split("\n").length}` },
        { label: "Tokens", value: String(tokens.length) },
        ...(statements > 1 ? [{ label: "Statements", value: String(statements) }] : []),
        { label: "Result", value: `${out.length} characters`, detail: out },
      ],
      summary: `Formatted ${tokens.length} tokens across ${out.split("\n").length} lines.`,
      notes: [
        "This formats without parsing, so every dialect is accepted and no valid query is rejected. The output is verified to contain the same tokens in the same order as the input, so it cannot change what the query does.",
        "A table name followed by a column list comes out as t(a, b) rather than t (a, b), because nothing distinguishes it from a function call without knowing the schema. Both are valid SQL.",
      ],
    };
  },
};

export const dev2Tools: Tool[] = [jsonFlatten, jsonDiff, sqlFormat];
