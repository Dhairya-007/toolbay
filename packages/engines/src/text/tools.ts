import { bool, num, str, type Tool, type OutputValue, type ToolResult } from "@toolbay/toolkit";
import { formatJson, inspectJson, JsonParseError, minifyJson, parseJson, sortKeys } from "./json.ts";
import {
  decodeBase64, decodeJwt, decodeUrl, encodeBase64, encodeUrl, escapeHtml, unescapeHtml,
} from "./encoding.ts";
import {
  alphabetSize, crackTime, generatePassword, hashBytes, passwordEntropy, uuidV4, uuidV7,
  type HashAlgorithm,
} from "./hash.ts";
import { encodeQr, qrToSvg, vcardPayload, wifiPayload, type EcLevel } from "./qr.ts";
import { convertCase, diffLines, lorem, slugify, testRegex, textStats, type CaseStyle } from "./textops.ts";

const text = (s: string) => new TextEncoder().encode(s);
const requireText = (t: string | undefined, what: string): string => {
  const v = (t ?? "").trim();
  if (!v) throw new Error(what);
  return v;
};

/* ------------------------------------------------------------------- JSON */

export const jsonFormat: Tool = {
  id: "json-format",
  name: "JSON Formatter",
  blurb: "Format, validate and minify JSON - with the error pointed at the exact line and column.",
  category: "developer",
  icon: "Braces",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "mode", label: "What to do", default: "format",
      options: [
        { value: "format", label: "Format and indent" },
        { value: "minify", label: "Minify" },
        { value: "sort", label: "Format and sort keys" },
      ],
    },
    {
      kind: "select", id: "indent", label: "Indent", default: "2",
      options: [{ value: "2", label: "2 spaces" }, { value: "4", label: "4 spaces" }, { value: "\t", label: "Tabs" }],
      visibleWhen: { param: "mode", equals: "format" },
    },
  ],
  agent: {
    verbs: ["format json", "validate json", "pretty print", "minify json", "beautify json"],
    description: "Formats, validates, minifies or key-sorts a JSON document given as text.",
    asks: ["mode"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const src = requireText(input.text, "Paste some JSON to format.");
    const mode = str(params, "mode");
    const indentRaw = str(params, "indent");
    const indent = indentRaw === "\t" ? 2 : Number(indentRaw);

    try {
      const value = parseJson(src);
      const out =
        mode === "minify" ? minifyJson(src)
        : mode === "sort" ? JSON.stringify(sortKeys(value), null, indent)
        : formatJson(src, indent);

      const stats = inspectJson(value);
      const saved = src.length - out.length;

      return {
        files: [{ name: "formatted.json", type: "application/json", bytes: text(out) }],
        values: [
          { label: "Valid JSON", value: "yes" },
          { label: "Output", value: `${out.length.toLocaleString("en-US")} chars${saved > 0 ? ` (${saved.toLocaleString("en-US")} smaller)` : ""}` },
          { label: "Structure", value: `${stats.objects} objects, ${stats.arrays} arrays, ${stats.keys} keys, ${stats.depth} deep` },
          { label: "Result", value: `${out.length} characters`, detail: out },
        ],
        summary: `Valid JSON. ${stats.keys} keys across ${stats.depth} levels.`,
      };
    } catch (e) {
      if (e instanceof JsonParseError) {
        const d = e.detail;
        throw new Error(`${d.message}\n\nLine ${d.line}, column ${d.column}:\n\n${d.excerpt}`);
      }
      throw e;
    }
  },
};

/* -------------------------------------------------------------------- JWT */

export const jwtDecode: Tool = {
  id: "jwt-decode",
  name: "JWT Decoder",
  blurb: "Decode a JSON Web Token's header and payload, with expiry worked out. Never leaves the tab.",
  category: "developer",
  icon: "KeyRound",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [],
  agent: {
    verbs: ["decode jwt", "inspect token", "read jwt", "decode token"],
    description: "Decodes a JSON Web Token into its header and payload and reports expiry. Does not verify the signature.",
    consumes: [""],
  },

  async run(input): Promise<ToolResult> {
    const token = requireText(input.text, "Paste a JWT to decode.");
    const jwt = decodeJwt(token);

    const values: OutputValue[] = [
      { label: "Algorithm", value: String(jwt.header["alg"] ?? "unknown") },
      { label: "Type", value: String(jwt.header["typ"] ?? "not stated") },
    ];
    for (const t of jwt.timing) {
      values.push({ label: t.claim, value: `${t.iso}  (${t.note})` });
    }
    values.push({ label: "Header", value: `${Object.keys(jwt.header).length} fields`, detail: JSON.stringify(jwt.header, null, 2) });
    values.push({ label: "Payload", value: `${Object.keys(jwt.payload).length} claims`, detail: JSON.stringify(jwt.payload, null, 2) });

    return {
      files: [],
      values,
      summary: jwt.warnings.length ? jwt.warnings[0]! : "Decoded. The token looks current.",
      notes: [
        ...jwt.warnings,
        "The signature is shown but not verified - that needs the secret, which you should never paste into a web page. This tool only decodes.",
      ],
    };
  },
};

/* --------------------------------------------------------------- encoding */

export const base64Tool: Tool = {
  id: "base64-encode",
  name: "Base64 Encoder & Decoder",
  blurb: "Encode or decode Base64, including the URL-safe alphabet. Handles accents and emoji correctly.",
  category: "developer",
  icon: "Binary",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "direction", label: "Direction", default: "encode",
      options: [{ value: "encode", label: "Encode to Base64" }, { value: "decode", label: "Decode from Base64" }],
    },
    { kind: "toggle", id: "urlSafe", label: "URL-safe alphabet", default: false, hint: "Uses - and _ instead of + and /, with no padding. Required for JWTs and query strings.", visibleWhen: { param: "direction", equals: "encode" } },
  ],
  agent: {
    verbs: ["base64", "encode base64", "decode base64", "b64"],
    description: "Encodes text to Base64 or decodes Base64 back to text, with an optional URL-safe alphabet.",
    asks: ["direction"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const src = requireText(input.text, "Enter text to encode, or Base64 to decode.");
    const encode = str(params, "direction") === "encode";
    const out = encode ? encodeBase64(src, bool(params, "urlSafe")) : decodeBase64(src);
    return {
      files: [{ name: encode ? "encoded.txt" : "decoded.txt", type: "text/plain", bytes: text(out) }],
      values: [
        { label: encode ? "Encoded" : "Decoded", value: `${out.length} characters`, detail: out },
        { label: "Size change", value: `${src.length} to ${out.length} characters` },
      ],
      summary: `${encode ? "Encoded" : "Decoded"} ${src.length} characters.`,
    };
  },
};

export const urlTool: Tool = {
  id: "url-encode",
  name: "URL Encoder & Decoder",
  blurb: "Percent-encode or decode URLs and query parameters, with the right escaping for each.",
  category: "developer",
  icon: "Link",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "direction", label: "Direction", default: "encode",
      options: [{ value: "encode", label: "Encode" }, { value: "decode", label: "Decode" }],
    },
    {
      kind: "select", id: "scope", label: "Scope", default: "component",
      options: [
        { value: "component", label: "A value inside a URL (encodes / ? & =)" },
        { value: "full", label: "A whole URL (leaves the structure alone)" },
      ],
      hint: "Use the first for a query parameter, the second for a complete address.",
    },
  ],
  agent: {
    verbs: ["url encode", "url decode", "percent encode", "escape url"],
    description: "Percent-encodes or decodes a URL or a single query parameter value.",
    asks: ["direction"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const src = requireText(input.text, "Enter a URL or a value.");
    const component = str(params, "scope") === "component";
    const out = str(params, "direction") === "encode" ? encodeUrl(src, component) : decodeUrl(src, component);
    return {
      files: [],
      values: [{ label: "Result", value: `${out.length} characters`, detail: out }],
      summary: `${str(params, "direction") === "encode" ? "Encoded" : "Decoded"} ${src.length} characters.`,
    };
  },
};

export const htmlEntities: Tool = {
  id: "html-entities",
  name: "HTML Entity Encoder",
  blurb: "Escape text for safe insertion into HTML, or decode entities back to characters.",
  category: "developer",
  icon: "Code2",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "direction", label: "Direction", default: "encode",
      options: [{ value: "encode", label: "Escape for HTML" }, { value: "decode", label: "Decode entities" }],
    },
  ],
  agent: {
    verbs: ["html escape", "html entities", "encode html", "decode entities"],
    description: "Escapes the five characters that are structural in HTML, or decodes entities back.",
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const src = requireText(input.text, "Enter some text.");
    const out = str(params, "direction") === "encode" ? escapeHtml(src) : unescapeHtml(src);
    return {
      files: [],
      values: [{ label: "Result", value: `${out.length} characters`, detail: out }],
      summary: `${str(params, "direction") === "encode" ? "Escaped" : "Decoded"} ${src.length} characters.`,
    };
  },
};

/* ------------------------------------------------------------------ hash */

export const hashTool: Tool = {
  id: "hash-generator",
  name: "Hash Generator",
  blurb: "SHA-256, SHA-1, SHA-512 and MD5 of text or a file, computed on your own machine.",
  category: "developer",
  icon: "Fingerprint",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  files: { min: 0, max: 1, accept: [] },
  params: [
    {
      kind: "select", id: "algorithm", label: "Algorithm", default: "SHA-256",
      options: [
        { value: "SHA-256", label: "SHA-256 - the default choice" },
        { value: "SHA-512", label: "SHA-512" },
        { value: "SHA-384", label: "SHA-384" },
        { value: "SHA-1", label: "SHA-1 - broken, for legacy checks only" },
        { value: "MD5", label: "MD5 - broken, for file manifests only" },
      ],
    },
    { kind: "toggle", id: "uppercase", label: "Uppercase output", default: false },
  ],
  agent: {
    verbs: ["hash", "sha256", "md5", "checksum", "digest", "sha1"],
    description: "Computes a cryptographic hash of text or a file. Prefer SHA-256 unless matching a legacy checksum.",
    asks: ["algorithm"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const algorithm = str(params, "algorithm") as HashAlgorithm;
    const file = input.files[0];
    const data = file ? file.bytes : text(requireText(input.text, "Enter text, or choose a file."));

    let digest = await hashBytes(data, algorithm);
    if (bool(params, "uppercase")) digest = digest.toUpperCase();

    const notes: string[] = [];
    if (algorithm === "MD5" || algorithm === "SHA-1") {
      notes.push(
        `${algorithm} is cryptographically broken - collisions can be produced deliberately. ` +
          `It is fine for checking a download against a published checksum, and unfit for signatures or passwords.`,
      );
    }
    notes.push("Computed with your browser's own crypto implementation. Nothing was sent anywhere.");

    return {
      files: [],
      values: [
        { label: algorithm, value: digest },
        { label: "Input", value: file ? `${file.name} (${data.byteLength.toLocaleString("en-US")} bytes)` : `${data.byteLength} bytes of text` },
      ],
      summary: `${algorithm}: ${digest.slice(0, 24)}...`,
      notes,
    };
  },
};

/* --------------------------------------------------------------- generate */

export const passwordTool: Tool = {
  id: "password-generator",
  name: "Password Generator",
  blurb: "Generate strong passwords with the browser's cryptographic RNG, and see how long they would hold.",
  category: "developer",
  icon: "ShieldCheck",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: false,
  params: [
    { kind: "number", id: "length", label: "Length", min: 6, max: 128, default: 24, unit: "chars" },
    { kind: "number", id: "count", label: "How many", min: 1, max: 50, default: 5 },
    { kind: "toggle", id: "lower", label: "Lowercase a-z", default: true },
    { kind: "toggle", id: "upper", label: "Uppercase A-Z", default: true },
    { kind: "toggle", id: "digits", label: "Digits 0-9", default: true },
    { kind: "toggle", id: "symbols", label: "Symbols", default: true },
    { kind: "toggle", id: "avoidAmbiguous", label: "Avoid lookalike characters", default: false, hint: "Drops I l 1 O 0 and similar - useful when it will be read aloud or typed from paper." },
  ],
  agent: {
    verbs: ["password", "generate password", "random password", "passphrase"],
    description: "Generates cryptographically random passwords and reports their entropy.",
    asks: ["length"],
    consumes: [""],
  },

  async run(_input, params): Promise<ToolResult> {
    const opts = {
      length: Math.round(num(params, "length")),
      lower: bool(params, "lower"),
      upper: bool(params, "upper"),
      digits: bool(params, "digits"),
      symbols: bool(params, "symbols"),
      avoidAmbiguous: bool(params, "avoidAmbiguous"),
    };
    const count = Math.round(num(params, "count"));
    const list = Array.from({ length: count }, () => generatePassword(opts));
    const bits = passwordEntropy(opts.length, alphabetSize(opts));

    return {
      files: [],
      values: [
        ...list.map((p, i) => ({ label: `Password ${i + 1}`, value: p })),
        { label: "Entropy", value: `${Math.round(bits)} bits` },
        { label: "Offline attack", value: crackTime(bits) },
      ],
      summary: `Generated ${count} password${count === 1 ? "" : "s"} at ${Math.round(bits)} bits of entropy.`,
      notes: [
        "Generated with crypto.getRandomValues and rejection sampling, so every character is equally likely - taking a random byte modulo the alphabet size would quietly favour the first few characters.",
        "Nothing here is transmitted or stored. Reload the page and these are gone.",
      ],
    };
  },
};

export const uuidTool: Tool = {
  id: "uuid-generator",
  name: "UUID Generator",
  blurb: "Generate UUID v4, or v7 which sorts chronologically and indexes far better as a key.",
  category: "developer",
  icon: "Hash",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: false,
  params: [
    {
      kind: "select", id: "version", label: "Version", default: "4",
      options: [
        { value: "4", label: "v4 - random, the general default" },
        { value: "7", label: "v7 - time-ordered, better as a database key" },
      ],
    },
    { kind: "number", id: "count", label: "How many", min: 1, max: 500, default: 10 },
    { kind: "toggle", id: "uppercase", label: "Uppercase", default: false },
  ],
  agent: {
    verbs: ["uuid", "guid", "generate id", "unique id"],
    description: "Generates UUIDs. Version 7 embeds a timestamp so identifiers sort by creation time.",
    asks: ["version"],
    consumes: [""],
  },

  async run(_input, params): Promise<ToolResult> {
    const v7 = str(params, "version") === "7";
    const count = Math.round(num(params, "count"));
    const upper = bool(params, "uppercase");
    const list = Array.from({ length: count }, () => {
      const u = v7 ? uuidV7() : uuidV4();
      return upper ? u.toUpperCase() : u;
    });

    return {
      files: [{ name: "uuids.txt", type: "text/plain", bytes: text(list.join("\n")) }],
      values: [
        { label: `${count} UUID${count === 1 ? "" : "s"} (v${v7 ? "7" : "4"})`, value: list[0]!, detail: list.join("\n") },
      ],
      summary: `Generated ${count} version ${v7 ? "7" : "4"} UUID${count === 1 ? "" : "s"}.`,
      notes: v7
        ? ["Version 7 puts a millisecond timestamp in the high bits, so these sort by creation time. That keeps database inserts at the end of the index instead of scattering writes across it."]
        : undefined,
    };
  },
};

/* -------------------------------------------------------------------- QR */

export const qrTool: Tool = {
  id: "qr-code",
  name: "QR Code Generator",
  blurb: "Make a QR code for a link, WiFi network or contact card. Encoded here, not on a server.",
  category: "developer",
  icon: "QrCode",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "payload", label: "What it contains", default: "text",
      options: [
        { value: "text", label: "Link or plain text" },
        { value: "wifi", label: "WiFi network" },
        { value: "vcard", label: "Contact card" },
      ],
    },
    { kind: "text", id: "wifiSsid", label: "Network name", default: "", visibleWhen: { param: "payload", equals: "wifi" } },
    { kind: "text", id: "wifiPassword", label: "Password", default: "", visibleWhen: { param: "payload", equals: "wifi" } },
    {
      kind: "select", id: "wifiSecurity", label: "Security", default: "WPA",
      options: [{ value: "WPA", label: "WPA/WPA2/WPA3" }, { value: "WEP", label: "WEP" }, { value: "nopass", label: "Open" }],
      visibleWhen: { param: "payload", equals: "wifi" },
    },
    {
      kind: "select", id: "ec", label: "Error correction", default: "M",
      options: [
        { value: "L", label: "L - most capacity" },
        { value: "M", label: "M - balanced" },
        { value: "Q", label: "Q - tolerant of damage" },
        { value: "H", label: "H - most tolerant, least capacity" },
      ],
      hint: "Higher levels survive a scuffed or partly covered code, at the cost of how much fits.",
    },
    { kind: "number", id: "scale", label: "Module size", min: 4, max: 32, default: 10, unit: "px" },
    { kind: "text", id: "dark", label: "Foreground", default: "#000000" },
    { kind: "text", id: "light", label: "Background", default: "#ffffff" },
  ],
  agent: {
    verbs: ["qr", "qr code", "generate qr", "wifi qr", "barcode"],
    description: "Generates a QR code as SVG from a link, a WiFi network definition or a contact card.",
    asks: ["payload"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const kind = str(params, "payload");
    let content: string;

    if (kind === "wifi") {
      const ssid = str(params, "wifiSsid").trim();
      if (!ssid) throw new Error("Enter the network name.");
      content = wifiPayload(
        ssid,
        str(params, "wifiPassword"),
        str(params, "wifiSecurity") as "WPA" | "WEP" | "nopass",
        false,
      );
    } else if (kind === "vcard") {
      const name = requireText(input.text, "Enter the contact's name in the text box.");
      content = vcardPayload({ name, org: "", phone: "", email: "", url: "" });
    } else {
      content = requireText(input.text, "Enter a link or some text to encode.");
    }

    const qr = encodeQr(content, str(params, "ec") as EcLevel);
    const svg = qrToSvg(qr, {
      scale: Math.round(num(params, "scale")),
      dark: str(params, "dark"),
      light: str(params, "light"),
    });

    return {
      files: [{ name: "qr-code.svg", type: "image/svg+xml", bytes: text(svg) }],
      values: [
        { label: "Version", value: `${qr.version} (${qr.size} x ${qr.size} modules)` },
        { label: "Error correction", value: qr.ecLevel },
        { label: "Encoded", value: `${content.length} characters` },
      ],
      summary: `Generated a version ${qr.version} QR code at level ${qr.ecLevel}.`,
      notes: [
        "SVG, so it stays sharp at any size including print.",
        "Scan it with your phone before you use it anywhere that matters - that is the only real test.",
      ],
    };
  },
};

/* ------------------------------------------------------------- text ops */

export const caseTool: Tool = {
  id: "case-convert",
  name: "Case Converter",
  blurb: "camelCase, snake_case, kebab-case, Title Case and more - plus URL slugs.",
  category: "text",
  icon: "Type",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "style", label: "Convert to", default: "camel",
      options: [
        { value: "camel", label: "camelCase" }, { value: "pascal", label: "PascalCase" },
        { value: "snake", label: "snake_case" }, { value: "kebab", label: "kebab-case" },
        { value: "constant", label: "CONSTANT_CASE" }, { value: "dot", label: "dot.case" },
        { value: "title", label: "Title Case" }, { value: "sentence", label: "Sentence case" },
        { value: "lower", label: "lowercase" }, { value: "upper", label: "UPPERCASE" },
        { value: "slug", label: "url-slug" }, { value: "alternating", label: "aLtErNaTiNg" },
      ],
    },
  ],
  agent: {
    verbs: ["case", "camelcase", "snake case", "kebab case", "slug", "slugify", "title case"],
    description: "Converts text between naming conventions, or makes a URL slug.",
    asks: ["style"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const src = requireText(input.text, "Enter some text to convert.");
    const style = str(params, "style");
    const out = style === "slug" ? slugify(src) : convertCase(src, style as CaseStyle);
    return {
      files: [],
      values: [{ label: style, value: out.length > 90 ? `${out.length} characters` : out, detail: out.length > 90 ? out : undefined }],
      summary: out.length > 60 ? `Converted to ${style}.` : out,
    };
  },
};

export const textStatsTool: Tool = {
  id: "text-stats",
  name: "Word & Character Counter",
  blurb: "Words, characters, sentences and reading time - counting emoji as one character, as a reader does.",
  category: "text",
  icon: "AlignLeft",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [],
  agent: {
    verbs: ["word count", "character count", "count words", "reading time", "text stats"],
    description: "Counts words, characters, sentences and paragraphs, and estimates reading and speaking time.",
    consumes: [""],
  },

  async run(input): Promise<ToolResult> {
    const src = requireText(input.text, "Paste some text to count.");
    const s = textStats(src);
    return {
      files: [],
      values: [
        { label: "Words", value: s.words.toLocaleString("en-US") },
        { label: "Characters", value: s.characters.toLocaleString("en-US") },
        { label: "Characters (no spaces)", value: s.charactersNoSpaces.toLocaleString("en-US") },
        { label: "Sentences", value: String(s.sentences) },
        { label: "Paragraphs", value: String(s.paragraphs) },
        { label: "Lines", value: String(s.lines) },
        { label: "Unique words", value: String(s.uniqueWords) },
        { label: "Average word length", value: `${s.averageWordLength} characters` },
        { label: "Longest word", value: s.longestWord || "-" },
        { label: "Reading time", value: s.readingTime },
        { label: "Speaking time", value: s.speakingTime },
      ],
      summary: `${s.words.toLocaleString("en-US")} words, ${s.characters.toLocaleString("en-US")} characters, about ${s.readingTime} to read.`,
      notes: ["Reading time assumes 238 words a minute and speaking time 130, which are the usual measured averages for adults."],
    };
  },
};

export const diffTool: Tool = {
  id: "text-diff",
  name: "Text Compare",
  blurb: "Compare two blocks of text line by line and see exactly what changed.",
  category: "text",
  icon: "GitCompare",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    { kind: "text", id: "other", label: "Compare against", default: "", multiline: true, placeholder: "Paste the second version here" },
    { kind: "toggle", id: "ignoreWhitespace", label: "Ignore leading and trailing whitespace", default: false },
  ],
  agent: {
    verbs: ["diff", "compare text", "text difference", "compare"],
    description: "Compares two texts line by line and reports additions and removals.",
    asks: ["other"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const left = requireText(input.text, "Paste the original text.");
    const right = requireText(str(params, "other"), "Paste the text to compare against.");
    const trim = bool(params, "ignoreWhitespace");
    const prep = (s: string) => (trim ? s.split("\n").map((l) => l.trim()).join("\n") : s);

    const d = diffLines(prep(left), prep(right));
    const rendered = d.lines
      .map((l) => `${l.type === "added" ? "+" : l.type === "removed" ? "-" : " "} ${l.text}`)
      .join("\n");

    return {
      files: [{ name: "diff.txt", type: "text/plain", bytes: text(rendered) }],
      values: [
        { label: "Added", value: `${d.added} line${d.added === 1 ? "" : "s"}` },
        { label: "Removed", value: `${d.removed} line${d.removed === 1 ? "" : "s"}` },
        { label: "Unchanged", value: `${d.lines.filter((l) => l.type === "same").length} lines` },
        { label: "Diff", value: `${d.lines.length} lines`, detail: rendered },
      ],
      summary: d.added + d.removed === 0 ? "The two texts are identical." : `${d.added} added, ${d.removed} removed.`,
    };
  },
};

export const regexTool: Tool = {
  id: "regex-test",
  name: "Regex Tester",
  blurb: "Test a regular expression against text and see every match, group and named group.",
  category: "developer",
  icon: "Regex",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    { kind: "text", id: "pattern", label: "Pattern", default: "", placeholder: "(\\w+)@(\\w+)\\.com" },
    { kind: "text", id: "flags", label: "Flags", default: "g", placeholder: "gim", hint: "g all matches, i ignore case, m multiline, s dot matches newline, u unicode." },
  ],
  agent: {
    verbs: ["regex", "regular expression", "test regex", "pattern match"],
    description: "Runs a regular expression against a subject text and lists the matches and capture groups.",
    asks: ["pattern"],
    consumes: [""],
  },

  async run(input, params): Promise<ToolResult> {
    const subject = requireText(input.text, "Paste the text to search.");
    const pattern = requireText(str(params, "pattern"), "Enter a regular expression.");
    const matches = testRegex(pattern, str(params, "flags"), subject);

    if (matches.length === 0) {
      return {
        files: [],
        values: [{ label: "Matches", value: "none" }],
        summary: "That pattern matched nothing.",
        notes: ["Check the flags - without i the match is case sensitive, and without m the anchors ^ and $ only match the very start and end."],
      };
    }

    const values: OutputValue[] = [{ label: "Matches", value: String(matches.length) }];
    for (const m of matches.slice(0, 40)) {
      const extras = [
        ...m.groups.map((g, i) => `  group ${i + 1}: ${g}`),
        ...Object.entries(m.named).map(([k, val]) => `  ${k}: ${val}`),
      ];
      values.push({
        label: `At ${m.index}`,
        value: m.match,
        detail: extras.length ? extras.join("\n") : undefined,
      });
    }
    if (matches.length > 40) values.push({ label: "Note", value: `${matches.length - 40} further matches not shown` });

    return { files: [], values, summary: `${matches.length} match${matches.length === 1 ? "" : "es"}.` };
  },
};

export const loremTool: Tool = {
  id: "lorem-ipsum",
  name: "Lorem Ipsum Generator",
  blurb: "Generate placeholder text by words, sentences or paragraphs.",
  category: "text",
  icon: "FileText",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: false,
  params: [
    { kind: "number", id: "count", label: "How many", min: 1, max: 200, default: 3 },
    {
      kind: "select", id: "unit", label: "Of", default: "paragraphs",
      options: [{ value: "paragraphs", label: "Paragraphs" }, { value: "sentences", label: "Sentences" }, { value: "words", label: "Words" }],
    },
    { kind: "toggle", id: "classic", label: 'Start with "Lorem ipsum"', default: true },
  ],
  agent: {
    verbs: ["lorem", "lorem ipsum", "placeholder text", "dummy text", "filler text"],
    description: "Generates placeholder text by word, sentence or paragraph count.",
    asks: ["unit"],
    consumes: [""],
  },

  async run(_input, params): Promise<ToolResult> {
    const count = Math.round(num(params, "count"));
    const unit = str(params, "unit") as "words" | "sentences" | "paragraphs";
    const out = lorem(count, unit, bool(params, "classic"));
    return {
      files: [{ name: "lorem.txt", type: "text/plain", bytes: text(out) }],
      values: [{ label: `${count} ${unit}`, value: `${out.length} characters`, detail: out }],
      summary: `Generated ${count} ${unit}.`,
    };
  },
};

export const textTools: Tool[] = [
  jsonFormat, jwtDecode, base64Tool, urlTool, htmlEntities, hashTool,
  passwordTool, uuidTool, qrTool, caseTool, textStatsTool, diffTool, regexTool, loremTool,
];
