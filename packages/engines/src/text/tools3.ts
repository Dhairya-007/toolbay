import { str, num, type Tool, type ToolResult } from "@toolbay/toolkit";
import {
  atbash, caesar, crackCaesar, fromMorse, morseUnsupported, toMorse,
} from "./ciphers.ts";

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

export const cipherTools: Tool[] = [
  cipherTool, morseTool,
];
