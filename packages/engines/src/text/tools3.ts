import { str, num, humanBytes, type Tool, type ToolResult } from "@toolbay/toolkit";
import {
  atbash, binaryToText, caesar, crackCaesar, fromMorse, hexDump, morseUnsupported,
  textToBinary, toMorse, type BinaryFormat,
} from "./ciphers.ts";

const enc = (s: string) => new TextEncoder().encode(s);
const need = (t: string | undefined, msg: string): string => {
  const v = (t ?? "").trim();
  if (!v) throw new Error(msg);
  return v;
};

export const cipherTool: Tool = {
  id: "caesar-cipher",
  name: "Caesar Cipher & ROT13",
  blurb: "Encode or decode a shift cipher - and crack an unknown shift by letter frequency.",
  category: "developer",
  tags: ["convert"],
  icon: "RotateCw",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "mode", label: "Mode", default: "rot13",
      options: [
        { value: "rot13", label: "ROT13 - its own inverse" },
        { value: "shift", label: "Caesar shift by n" },
        { value: "atbash", label: "Atbash - reverse the alphabet" },
        { value: "crack", label: "Crack an unknown shift" },
      ],
    },
    { kind: "number", id: "shift", label: "Shift", min: -25, max: 25, default: 3, visibleWhen: { param: "mode", equals: "shift" } },
  ],
  agent: {
    verbs: ["rot13", "caesar cipher", "decode cipher", "shift cipher", "atbash"],
    description: "Applies or breaks a Caesar-style shift cipher.",
    asks: ["mode"],
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    const src = need(input.text, "Enter some text.");
    const mode = str(params, "mode");

    if (mode === "crack") {
      const guesses = crackCaesar(src);
      const best = guesses[0]!;
      return {
        files: [],
        values: [
          { label: "Most likely shift", value: String(best.shift) },
          { label: "Decoded", value: caesar(src, -best.shift) },
          { label: "Other candidates", value: `${guesses.length - 1} ranked`, detail: guesses.slice(1, 6).map((g) => `shift ${String(g.shift).padStart(2)}  chi2 ${g.score.toFixed(1).padStart(8)}  ${g.preview}`).join("\n") },
        ],
        summary: `Most likely a shift of ${best.shift}.`,
        notes: ["Ranked by chi-squared against English letter frequencies - the lower the score, the more the result looks like English. Short texts are unreliable."],
      };
    }

    const out = mode === "atbash" ? atbash(src) : caesar(src, mode === "rot13" ? 13 : num(params, "shift"));
    return {
      files: [],
      values: [{ label: "Result", value: out.length > 90 ? `${out.length} characters` : out, detail: out.length > 90 ? out : undefined }],
      summary: out.length > 60 ? `Transformed ${src.length} characters.` : out,
      notes: ["A shift cipher is not encryption - it has 25 possible keys and is broken instantly. Treat it as an obfuscation, never as protection."],
    };
  },
};

export const morseTool: Tool = {
  id: "morse-code",
  name: "Morse Code Translator",
  blurb: "Translate text to Morse and back, with letters spaced and words separated by a slash.",
  category: "developer",
  tags: ["convert"],
  icon: "RadioTower",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "direction", label: "Direction", default: "encode",
      options: [{ value: "encode", label: "Text to Morse" }, { value: "decode", label: "Morse to text" }],
    },
  ],
  agent: {
    verbs: ["morse", "morse code", "translate morse", "sos"],
    description: "Converts between text and Morse code.",
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    const src = need(input.text, "Enter text, or Morse like ... --- ...");
    const encode = str(params, "direction") === "encode";
    const out = encode ? toMorse(src) : fromMorse(src);
    const dropped = encode ? morseUnsupported(src) : [];
    return {
      files: [],
      values: [{ label: encode ? "Morse" : "Text", value: out.length > 90 ? `${out.length} characters` : out, detail: out.length > 90 ? out : undefined }],
      summary: out.length > 60 ? `Converted ${src.length} characters.` : out,
      notes: [
        "Letters are separated by a space and words by a slash, which is the standard written convention.",
        ...(dropped.length ? [`These characters have no Morse equivalent and were dropped: ${dropped.join(" ")}`] : []),
      ],
    };
  },
};

export const binaryTool: Tool = {
  id: "text-binary",
  name: "Text to Binary Converter",
  blurb: "Convert text to binary, hex, decimal or octal bytes and back, encoded as UTF-8.",
  category: "developer",
  tags: ["convert"],
  icon: "Binary",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  params: [
    {
      kind: "select", id: "direction", label: "Direction", default: "encode",
      options: [{ value: "encode", label: "Text to bytes" }, { value: "decode", label: "Bytes to text" }],
    },
    {
      kind: "select", id: "format", label: "Format", default: "binary",
      options: [
        { value: "binary", label: "Binary" }, { value: "hex", label: "Hexadecimal" },
        { value: "decimal", label: "Decimal" }, { value: "octal", label: "Octal" },
      ],
    },
    { kind: "text", id: "separator", label: "Separator", default: " ", visibleWhen: { param: "direction", equals: "encode" } },
  ],
  agent: {
    verbs: ["text to binary", "binary to text", "ascii to binary", "text to hex"],
    description: "Converts text to byte values in binary, hex, decimal or octal, and back again.",
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    const src = need(input.text, "Enter text, or byte values.");
    const format = str(params, "format") as BinaryFormat;
    const encode = str(params, "direction") === "encode";
    const out = encode ? textToBinary(src, format, str(params, "separator")) : binaryToText(src, format);
    return {
      files: [],
      values: [
        { label: encode ? format : "Text", value: out.length > 90 ? `${out.length} characters` : out, detail: out.length > 90 ? out : undefined },
        ...(encode ? [{ label: "Bytes", value: String(new TextEncoder().encode(src).length) }] : []),
      ],
      summary: `Converted ${src.length} characters.`,
      notes: ["Encoded as UTF-8, so an accented or non-Latin character becomes several bytes rather than one wrong one."],
    };
  },
};

export const hexDumpTool: Tool = {
  id: "hex-dump",
  name: "Hex Viewer",
  blurb: "Inspect any file byte by byte - offset, hex columns and printable ASCII side by side.",
  category: "developer",
  tags: ["inspect"],
  icon: "ScanSearch",
  weight: "light",
  surfaces: ["web", "desktop"],
  takesText: true,
  files: { min: 0, max: 1, accept: [] },
  params: [
    {
      kind: "select", id: "width", label: "Bytes per row", default: "16",
      options: [{ value: "8", label: "8" }, { value: "16", label: "16" }, { value: "32", label: "32" }],
    },
    { kind: "number", id: "limit", label: "Show at most", min: 1, max: 512, default: 64, unit: "KB" },
  ],
  agent: {
    verbs: ["hex dump", "hex viewer", "inspect bytes", "file header", "magic bytes"],
    description: "Shows a file or text as a hex dump with an ASCII column.",
    consumes: [""],
  },
  async run(input, params): Promise<ToolResult> {
    const f = input.files[0];
    const all = f ? f.bytes : enc(need(input.text, "Enter text, or choose a file."));
    const limit = Math.round(num(params, "limit")) * 1024;
    const bytes = all.subarray(0, limit);
    const dump = hexDump(bytes, Number(str(params, "width")));

    // The first bytes identify most formats, which is the common reason to
    // open a hex viewer at all.
    const magic = [...bytes.subarray(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join(" ");
    const SIGNATURES: Array<[string, string]> = [
      ["89 50 4e 47", "PNG image"], ["ff d8 ff", "JPEG image"], ["47 49 46 38", "GIF image"],
      ["25 50 44 46", "PDF document"], ["50 4b 03 04", "ZIP archive (or docx/xlsx/jar)"],
      ["1f 8b", "gzip archive"], ["52 49 46 46", "RIFF container (WAV or WebP)"],
      ["00 00 00", "possibly MP4 or MOV"], ["7f 45 4c 46", "ELF executable"],
      ["4d 5a", "Windows executable"], ["ca fe ba be", "Java class or Mach-O fat binary"],
    ];
    const guess = SIGNATURES.find(([sig]) => magic.startsWith(sig));

    return {
      files: [{ name: "hexdump.txt", type: "text/plain", bytes: enc(dump) }],
      values: [
        { label: "Size", value: humanBytes(all.byteLength) },
        { label: "First bytes", value: magic },
        { label: "Looks like", value: guess ? guess[1] : "no recognised signature" },
        { label: "Dump", value: `${Math.ceil(bytes.length / Number(str(params, "width")))} rows`, detail: dump },
      ],
      summary: `${humanBytes(all.byteLength)}${guess ? ` - ${guess[1]}` : ""}.`,
      notes: all.byteLength > limit ? [`Showing the first ${humanBytes(limit)} of ${humanBytes(all.byteLength)}.`] : undefined,
    };
  },
};

export const cipherTools: Tool[] = [
  cipherTool, morseTool, binaryTool, hexDumpTool,
];
