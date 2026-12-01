import { bool, num, str, type Tool, type ToolResult } from "@toolbay/toolkit";
import { convertBase, envToJson, jsonToEnv, jsonToTypes, markdownToHtml, parseCron } from "./convert.ts";
import { findReplace, processLines, type SortMode } from "./lines.ts";

const bytes = (s: string) => new TextEncoder().encode(s);
const need = (t: string | undefined, msg: string): string => {
  const v = (t ?? "").trim();
  if (!v) throw new Error(msg);
  return v;
};

export const baseConvert: Tool = {
  id: "number-base",
  name: "Number Base Converter",
  blurb: "Convert between binary, octal, decimal, hex and base 36 - with big integers handled exactly.",
  category: "developer",
  tags: ["convert", "inspect"],
  icon: "Binary",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "from", label: "Input is", default: "10",
      options: [
        { value: "2", label: "Binary (base 2)" }, { value: "8", label: "Octal (base 8)" },
        { value: "10", label: "Decimal (base 10)" }, { value: "16", label: "Hexadecimal (base 16)" },
        { value: "36", label: "Base 36" },
      ],
    },
  ],
  agent: {
    verbs: ["base convert", "hex to decimal", "binary to decimal", "number base", "decimal to hex"],
    description: "Converts a number between bases 2, 8, 10, 16 and 36, using big integers so large values stay exact.",
    asks: ["from"],
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    const r = convertBase(need(input.text, "Enter a number."), Number(str(params, "from")));
    return {
      files: [],
      values: [
        { label: "Decimal", value: r.decimal },
        { label: "Hexadecimal", value: `0x${r.hex}` },
        { label: "Binary", value: r.binary },
        { label: "Octal", value: `0o${r.octal}` },
        { label: "Base 36", value: r.base36 },
        { label: "Bit length", value: `${r.bits} bits` },
        { label: "Bytes", value: r.bytes },
      ],
      summary: `${r.decimal} = 0x${r.hex} = ${r.binary}`,
      notes: ["Parsed with BigInt, so values beyond 2^53 keep every digit - a plain JavaScript number would silently round them."],
    };
  },
};

export const markdownTool: Tool = {
  id: "markdown-html",
  name: "Markdown to HTML",
  blurb: "Convert Markdown to clean HTML. Everything is escaped, so pasted content cannot inject script.",
  category: "developer",
  tags: ["convert", "web"],
  icon: "FileCode",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [{ kind: "toggle", id: "wrap", label: "Wrap in a full HTML document", default: false }],
  agent: {
    verbs: ["markdown", "md to html", "convert markdown", "render markdown"],
    description: "Converts Markdown text into HTML, escaping any raw HTML in the source.",
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    const html = markdownToHtml(need(input.text, "Paste some Markdown."));
    const out = bool(params, "wrap")
      ? `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Document</title>\n</head>\n<body>\n${html}\n</body>\n</html>`
      : html;
    return {
      files: [{ name: "output.html", type: "text/html", bytes: bytes(out) }],
      values: [{ label: "HTML", value: `${out.length} characters`, detail: out }],
      summary: `Converted to ${out.length} characters of HTML.`,
      notes: ["Raw HTML in the source is escaped rather than passed through, so a pasted script tag renders as text."],
    };
  },
};

export const cronTool: Tool = {
  id: "cron-parse",
  name: "Cron Expression Explainer",
  blurb: "Explain a cron expression in plain English and show exactly when it runs next.",
  category: "developer",
  tags: ["inspect"],
  icon: "CalendarClock",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [{ kind: "number", id: "count", label: "Next runs to show", min: 1, max: 20, default: 5 }],
  agent: {
    verbs: ["cron", "crontab", "explain cron", "cron schedule", "next run"],
    description: "Parses a five-field cron expression, explains each field and lists the next run times.",
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    const r = parseCron(need(input.text, "Enter a cron expression, such as 0 9 * * 1-5."), Math.round(num(params, "count")));
    return {
      files: [],
      values: [
        { label: "In plain English", value: r.description },
        ...r.fields.map((f) => ({ label: `${f.name} (${f.raw})`, value: f.meaning })),
        { label: "Next runs", value: `${r.nextRuns.length} scheduled`, detail: r.nextRuns.join("\n") },
      ],
      summary: r.description,
      notes: [
        "Times are in your own time zone. A server running this schedule will use its own, which is a classic source of surprise.",
        "When both day-of-month and day-of-week are restricted, cron fires if EITHER matches - not both. That rule catches almost everyone out.",
      ],
    };
  },
};

export const envTool: Tool = {
  id: "env-json",
  name: ".env to JSON Converter",
  blurb: "Convert a .env file to JSON or back. Handles quotes, comments and export prefixes.",
  category: "developer",
  tags: ["convert", "privacy"],
  icon: "FileKey",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "direction", label: "Convert", default: "env-to-json",
      options: [{ value: "env-to-json", label: ".env to JSON" }, { value: "json-to-env", label: "JSON to .env" }],
    },
  ],
  agent: {
    verbs: ["env", "dotenv", "env to json", "environment variables"],
    description: "Converts between dotenv format and JSON.",
    asks: ["direction"],
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    const src = need(input.text, "Paste a .env file or a JSON object.");
    const toJson = str(params, "direction") === "env-to-json";
    let out: string;
    let count: number;

    if (toJson) {
      const obj = envToJson(src);
      count = Object.keys(obj).length;
      out = JSON.stringify(obj, null, 2);
    } else {
      let parsed: unknown;
      try {
        parsed = JSON.parse(src);
      } catch {
        throw new Error("That is not valid JSON.");
      }
      out = jsonToEnv(parsed);
      count = out.split("\n").length;
    }

    return {
      files: [{ name: toJson ? "env.json" : ".env", type: "text/plain", bytes: bytes(out) }],
      values: [{ label: "Variables", value: String(count) }, { label: "Result", value: `${out.length} characters`, detail: out }],
      summary: `Converted ${count} variables.`,
      notes: ["A .env file usually holds live credentials. This runs in your browser and nothing is transmitted - which is the only acceptable way to do this conversion online."],
    };
  },
};

export const typesTool: Tool = {
  id: "json-types",
  name: "JSON to TypeScript",
  blurb: "Infer TypeScript interfaces from a sample JSON response, including nested objects.",
  category: "developer",
  tags: ["convert", "generate"],
  icon: "FileType2",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [{ kind: "text", id: "rootName", label: "Root interface name", default: "Root" }],
  agent: {
    verbs: ["json to typescript", "generate types", "infer types", "typescript interface"],
    description: "Infers TypeScript interfaces from a sample JSON document.",
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(need(input.text, "Paste a sample JSON response."));
    } catch {
      throw new Error("That is not valid JSON. Use the JSON Formatter to find the problem.");
    }
    const out = jsonToTypes(parsed, str(params, "rootName").trim() || "Root");
    return {
      files: [{ name: "types.ts", type: "text/plain", bytes: bytes(out) }],
      values: [{ label: "TypeScript", value: `${out.split("\n").length} lines`, detail: out }],
      summary: `Generated ${(out.match(/export interface/g) ?? []).length || 1} type declaration(s).`,
      notes: [
        "Inferred from one sample, so optional fields that happen to be present will look required. Treat the output as a starting point.",
        "A null value becomes an optional field, since null usually means the key is sometimes absent.",
      ],
    };
  },
};

export const linesTool: Tool = {
  id: "sort-lines",
  name: "Sort & Deduplicate Lines",
  blurb: "Sort, reverse, shuffle, number or de-duplicate lines of text, with natural number ordering.",
  category: "text",
  tags: ["batch"],
  icon: "ArrowDownUp",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "sort", label: "Order", default: "alpha",
      options: [
        { value: "alpha", label: "A to Z" }, { value: "alpha-desc", label: "Z to A" },
        { value: "numeric", label: "By the number in each line" }, { value: "length", label: "By length" },
        { value: "reverse", label: "Reverse current order" }, { value: "shuffle", label: "Shuffle" },
        { value: "none", label: "Leave the order alone" },
      ],
    },
    { kind: "toggle", id: "dedupe", label: "Remove duplicate lines", default: true },
    { kind: "toggle", id: "trim", label: "Trim whitespace", default: true },
    { kind: "toggle", id: "dropEmpty", label: "Drop blank lines", default: true },
    { kind: "toggle", id: "caseSensitive", label: "Case sensitive", default: false },
    { kind: "toggle", id: "numbered", label: "Number the result", default: false },
  ],
  agent: {
    verbs: ["sort lines", "deduplicate", "remove duplicates", "shuffle lines", "unique lines"],
    description: "Sorts, de-duplicates, trims, numbers or shuffles lines of text.",
    asks: ["sort"],
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    const src = need(input.text, "Paste some lines.");
    const r = processLines(src, {
      trim: bool(params, "trim"),
      dropEmpty: bool(params, "dropEmpty"),
      caseSensitive: bool(params, "caseSensitive"),
      sort: str(params, "sort") as SortMode,
      dedupe: bool(params, "dedupe"),
      numbered: bool(params, "numbered"),
    });
    const out = r.lines.join("\n");
    return {
      files: [{ name: "lines.txt", type: "text/plain", bytes: bytes(out) }],
      values: [
        { label: "Lines", value: `${src.split("\n").length} to ${r.lines.length}` },
        ...(r.removed > 0 ? [{ label: "Removed", value: String(r.removed) }] : []),
        { label: "Result", value: `${r.lines.length} lines`, detail: out },
      ],
      summary: `${r.lines.length} lines${r.removed > 0 ? `, ${r.removed} removed` : ""}.`,
      notes: ["A to Z uses natural ordering, so \"item 9\" sorts before \"item 10\" rather than after it."],
    };
  },
};

export const replaceTool: Tool = {
  id: "find-replace",
  name: "Find & Replace",
  blurb: "Replace text across a whole document, with optional regular expressions and backreferences.",
  category: "text",
  tags: ["batch"],
  icon: "Replace",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    { kind: "text", id: "find", label: "Find", default: "", placeholder: "text to find" },
    { kind: "text", id: "replace", label: "Replace with", default: "", placeholder: "replacement" },
    { kind: "toggle", id: "regex", label: "Treat as a regular expression", default: false, hint: "Enables $1, $2 backreferences in the replacement." },
    { kind: "toggle", id: "caseSensitive", label: "Case sensitive", default: true },
    { kind: "toggle", id: "wholeWord", label: "Whole words only", default: false, visibleWhen: { param: "regex", equals: false } },
  ],
  agent: {
    verbs: ["find replace", "replace text", "search and replace", "substitute"],
    description: "Finds and replaces text, literally or by regular expression.",
    asks: ["find", "replace"],
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    const src = need(input.text, "Paste the text to work on.");
    const r = findReplace(src, str(params, "find"), str(params, "replace"), {
      regex: bool(params, "regex"),
      caseSensitive: bool(params, "caseSensitive"),
      wholeWord: bool(params, "wholeWord"),
    });
    return {
      files: [{ name: "replaced.txt", type: "text/plain", bytes: bytes(r.output) }],
      values: [
        { label: "Replacements", value: String(r.count) },
        { label: "Result", value: `${r.output.length} characters`, detail: r.output },
      ],
      summary: r.count === 0 ? "Nothing matched." : `Made ${r.count} replacement${r.count === 1 ? "" : "s"}.`,
    };
  },
};

export const moreTextTools: Tool[] = [
  baseConvert, markdownTool, cronTool, envTool, typesTool, linesTool, replaceTool,
];
