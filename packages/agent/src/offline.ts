import { seoFor, sniffMime, withDefaults, type ParamValues, type Registry, type Tool } from "@toolbay/toolkit";
import { AGENTS } from "./agents.ts";
import type { AgentId, Answer, Plan, PlanStep, Question } from "./types.ts";

/**
 * The offline planner.
 *
 * This exists so the agent feature is not a thin wrapper around an API key.
 * Without a key, the agents still route, still ask sensible questions and still
 * build runnable plans - they are just rule-driven rather than model-driven.
 * That matters for a product whose whole claim is that it works on your own
 * machine: an "AI feature" that stops working offline would undercut it.
 *
 * It is a slot-filling planner: score the tools against the request's verbs,
 * pull whatever parameters the sentence already states, then ask only about the
 * slots that are both undetermined and consequential.
 */

export interface PlanInput {
  request: string;
  files: Array<{ name: string; type: string; bytes: Uint8Array }>;
  answers: Answer[];
  registry: Registry;
}

/* ------------------------------------------------------------------ routing */

/**
 * Pick an agent. File types beat wording: someone who drops an MP4 and says
 * "make this smaller" wants Reel, even though "smaller" is also image wording.
 */
export function route(request: string, files: PlanInput["files"]): AgentId {
  const mimes = files.map((f) => sniffMime(f.bytes, f.name));
  if (mimes.some((m) => m.startsWith("video/"))) return "reel";
  if (mimes.some((m) => m.startsWith("image/"))) return "pixel";

  const q = request.toLowerCase();
  const score = (words: string[]) => words.reduce((n, w) => n + (q.includes(w) ? 1 : 0), 0);

  const video = score(["video", "clip", "mp4", "footage", "gif", "trim", "audio", "mute", "reels", "shorts", "tiktok", "frame"]);
  const image = score(["image", "photo", "picture", "png", "jpg", "jpeg", "webp", "exif", "watermark", "favicon", "crop", "thumbnail"]);
  const math = score(["calculate", "derivative", "differentiate", "matrix", "determinant", "eigen", "convert", "equation", "solve", "root", "integral", "units", "how many"]);

  if (video > image && video > math) return "reel";
  if (image > math && image >= video) return "pixel";
  if (math > 0) return "axiom";
  return "scout";
}

/* ------------------------------------------------------- phrase extraction */

interface Extracted {
  /** Target max dimension in pixels, from "1080px" / "1600 px wide". */
  pixels?: number;
  /** Percentage, from "50%" / "half size". */
  percent?: number;
  /** Target file size in bytes, from "under 200 KB" / "below 2 MB". */
  targetBytes?: number;
  /** Explicit output format token. */
  format?: string;
  /** Aspect ratio token like "9:16". */
  aspect?: string;
  /** Seconds, from "first 30 seconds" / "0:10 to 1:20". */
  start?: number;
  end?: number;
  /** A speed multiplier from "2x" / "speed up". */
  rate?: number;
}

const FORMAT_WORDS: Record<string, string> = {
  webp: "webp", jpeg: "jpeg", jpg: "jpeg", png: "png", avif: "avif",
  mp4: "mp4", webm: "webm", mov: "mov", gif: "gif",
  mp3: "mp3", wav: "wav", aac: "aac",
};

const ASPECT_WORDS: Record<string, string> = {
  square: "1:1", vertical: "9:16", portrait: "4:5", widescreen: "16:9", landscape: "16:9",
  reels: "9:16", reel: "9:16", shorts: "9:16", short: "9:16", tiktok: "9:16", story: "9:16",
};

export function extract(request: string): Extracted {
  const q = request.toLowerCase();
  const out: Extracted = {};

  const px = /(\d{2,5})\s*(?:px|pixels|p\b)/.exec(q) ?? /(?:to|at|max|under|width of)\s+(\d{3,5})\b/.exec(q);
  if (px) out.pixels = Number(px[1]);
  if (/\b1080p?\b/.test(q)) out.pixels = 1920;
  if (/\b720p?\b/.test(q)) out.pixels = 1280;
  if (/\b4k\b/.test(q)) out.pixels = 3840;

  const pct = /(\d{1,3})\s*%/.exec(q);
  if (pct) out.percent = Number(pct[1]);
  if (/\bhalf\b/.test(q)) out.percent = 50;
  if (/\bquarter\b/.test(q)) out.percent = 25;

  const size = /(?:under|below|less than|max|at most|smaller than)\s*([\d.]+)\s*(kb|mb|gb)/.exec(q);
  if (size) {
    const mult = { kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 }[size[2] as "kb" | "mb" | "gb"];
    out.targetBytes = Math.round(Number(size[1]) * mult);
  }

  // "as webp" / "to mp4" / "in png" - require a preposition so that a mention
  // of the SOURCE format ("these png files") is not read as the target.
  const fmt = /(?:to|as|into|in)\s+(?:an?\s+)?(webp|jpe?g|png|avif|mp4|webm|mov|gif|mp3|wav|aac)\b/.exec(q);
  if (fmt) out.format = FORMAT_WORDS[fmt[1]!];

  const ratio = /\b(\d{1,2})\s*[:x]\s*(\d{1,2})\b/.exec(q);
  if (ratio) out.aspect = `${ratio[1]}:${ratio[2]}`;
  else {
    for (const [word, aspect] of Object.entries(ASPECT_WORDS)) {
      if (new RegExp(`\\b${word}\\b`).test(q)) {
        out.aspect = aspect;
        break;
      }
    }
  }

  const range = /(\d{1,2}:\d{2}(?::\d{2})?|\d+(?:\.\d+)?s?)\s*(?:to|-|until|through)\s*(\d{1,2}:\d{2}(?::\d{2})?|\d+(?:\.\d+)?s?)/.exec(q);
  if (range) {
    out.start = toSeconds(range[1]!);
    out.end = toSeconds(range[2]!);
  } else {
    const firstN = /first\s+(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m)\b/.exec(q);
    if (firstN) {
      const n = Number(firstN[1]);
      const mins = /^m/.test(firstN[2]!);
      out.start = 0;
      out.end = mins ? n * 60 : n;
    }
    const lastN = /last\s+(\d+(?:\.\d+)?)\s*(seconds?|secs?|s)\b/.exec(q);
    if (lastN) out.start = -Number(lastN[1]); // negative = from the end
  }

  const rate = /(\d+(?:\.\d+)?)\s*x\b/.exec(q);
  if (rate) out.rate = Number(rate[1]);
  else if (/\bspeed up|faster|timelapse\b/.test(q)) out.rate = 2;
  else if (/\bslow (?:it )?down|slow motion\b/.test(q)) out.rate = 0.5;

  return out;
}

function toSeconds(token: string): number {
  if (token.includes(":")) {
    const parts = token.split(":").map(Number);
    if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
    return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  }
  return Number(token.replace(/s$/, ""));
}

/* ---------------------------------------------------------- tool selection */

interface Scored {
  tool: Tool;
  score: number;
  matched: string[];
}

/**
 * Words too generic to be evidence of anything.
 *
 * Without this list, "remove the gps data from this photo" scored the Data URI
 * encoder above the metadata remover, because its name contains "data" and
 * "image". Tool names are written for humans scanning a catalog, not for
 * matching, so their common words have to be discounted.
 */
const STOPWORDS = new Set([
  "a", "an", "and", "the", "this", "that", "these", "those", "my", "your", "it", "its",
  "to", "from", "for", "with", "of", "in", "on", "at", "by", "as", "into", "out",
  "is", "are", "be", "do", "does", "can", "please", "want", "need", "make", "makes",
  "image", "images", "photo", "photos", "picture", "pictures", "file", "files",
  "video", "videos", "clip", "clips", "data", "tool", "thing", "something", "some",
  "all", "then", "also", "just", "very", "more", "less",
]);

/** Split text into lowercase word tokens. */
function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 0);
}

/**
 * Does every word of `phrase` appear somewhere in `set`?
 *
 * Order-independent and non-contiguous on purpose. A contiguous match would
 * require the user to type the verb exactly: "remove gps" would miss "remove
 * the gps data", which is how people actually write. Requiring every word
 * keeps it from over-matching - "remove" alone will not satisfy "remove gps".
 */
function allWordsPresent(phrase: string, set: Set<string>): boolean {
  const words = tokens(phrase);
  if (words.length === 0) return false;
  return words.every((w) => set.has(w));
}

/**
 * Score each tool against the request.
 *
 * Three signals, in descending reliability:
 *   1. The tool's declared agent verbs - written specifically for matching.
 *   2. Its SEO keyword phrases - long-tail phrases people actually search for,
 *      which doubles as a ready-made synonym list, so it is reused here.
 *   3. Distinctive words from its name, after stopword removal.
 */
export function selectTools(request: string, agentId: AgentId, registry: Registry): Scored[] {
  const words = new Set(tokens(request));
  const agent = AGENTS[agentId]!;
  const pool =
    agent.domains.length === 0
      ? registry.tools
      : registry.tools.filter((t) => agent.domains.includes(t.category));

  const scored: Scored[] = [];
  for (const tool of pool) {
    let score = 0;
    const matched: string[] = [];

    for (const verb of tool.agent.verbs) {
      if (!allWordsPresent(verb, words)) continue;
      // A multi-word verb that fully matches is much stronger evidence than a
      // single common word, so weight by specificity.
      score += 4 + 3 * (tokens(verb).length - 1);
      matched.push(verb);
    }

    for (const keyword of seoFor(tool).keywords) {
      const kw = tokens(keyword).filter((w) => !STOPWORDS.has(w));
      if (kw.length < 2) continue;
      if (kw.every((w) => words.has(w))) {
        score += 3;
        matched.push(keyword);
      }
    }

    for (const word of tokens(tool.name)) {
      if (word.length <= 3 || STOPWORDS.has(word)) continue;
      if (words.has(word)) {
        score += 2;
        matched.push(word);
      }
    }

    if (score > 0) scored.push({ tool, score, matched });
  }

  return scored.sort((a, b) => b.score - a.score || a.tool.id.localeCompare(b.tool.id));
}

/**
 * Below this, a match is too weak to act on and the agent asks instead. One
 * stray stopword-surviving noun should never silently pick a tool.
 */
export const CONFIDENCE_FLOOR = 4;

/* --------------------------------------------------------- param inference */

/** Fill in whatever the sentence already told us. */
export function inferParams(tool: Tool, ex: Extracted, fileCount: number): ParamValues {
  const p = withDefaults(tool);
  const set = (id: string, v: string | number | boolean) => {
    if (tool.params.some((param) => param.id === id)) p[id] = v;
  };

  switch (tool.id) {
    case "image-compress":
      if (ex.format && ["webp", "jpeg", "png", "avif"].includes(ex.format)) set("format", ex.format);
      if (ex.pixels) set("maxWidth", ex.pixels);
      if (ex.targetBytes) {
        // Rough mapping from a byte goal to a quality. Honest about being a
        // starting point: the UI shows the achieved size so it can be retried.
        const perFile = ex.targetBytes / Math.max(1, fileCount);
        set("quality", perFile < 60_000 ? 55 : perFile < 150_000 ? 68 : perFile < 400_000 ? 78 : 85);
      }
      break;
    case "image-convert":
      if (ex.format) set("format", ex.format);
      break;
    case "image-resize":
      if (ex.percent) {
        set("mode", "scale");
        set("percent", ex.percent);
      } else if (ex.pixels) {
        set("mode", "width");
        set("width", ex.pixels);
      }
      break;
    case "image-crop":
      if (ex.aspect) set("aspect", ex.aspect);
      break;
    case "image-upscale":
      if (ex.rate && ex.rate > 1) set("factor", String(Math.min(4, ex.rate)));
      break;
    case "video-trim":
      if (ex.start !== undefined && ex.start >= 0) set("start", String(ex.start));
      if (ex.end !== undefined) set("end", String(ex.end));
      break;
    case "video-to-gif":
      if (ex.start !== undefined && ex.start >= 0) set("start", String(ex.start));
      if (ex.start !== undefined && ex.end !== undefined && ex.end > ex.start) {
        set("duration", Math.min(60, ex.end - ex.start));
      }
      if (ex.pixels) set("width", Math.min(1200, ex.pixels));
      break;
    case "video-resize":
      if (ex.aspect) set("target", ex.aspect);
      if (ex.pixels) set("width", ex.pixels);
      break;
    case "video-speed":
      if (ex.rate) set("rate", String(ex.rate));
      break;
    case "video-compress":
      if (ex.pixels) set("scale", ex.pixels >= 1920 ? "1080" : ex.pixels >= 1280 ? "720" : "480");
      if (ex.targetBytes) set("crf", 30);
      break;
    case "video-convert":
      if (ex.format && ["mp4", "webm", "mov"].includes(ex.format)) set("format", ex.format);
      break;
    case "video-extract-audio":
      if (ex.format && ["mp3", "wav", "aac"].includes(ex.format)) set("format", ex.format);
      break;
    case "math-units":
      break;
  }
  return p;
}

/* -------------------------------------------------------------- questioning */

/**
 * Decide the next question, or null when the agent has enough to plan.
 *
 * The restraint here is the point. Every tool param could be a question, and
 * an agent that asks eight of them is worse than no agent at all. So a param
 * is only asked about when the tool's `agent.asks` list names it AND the
 * request did not already settle it.
 */
export function nextQuestion(
  tool: Tool,
  params: ParamValues,
  ex: Extracted,
  answered: Set<string>,
): Question | null {
  const asks = tool.agent.asks ?? [];

  for (const paramId of asks) {
    const qid = `${tool.id}:${paramId}`;
    if (answered.has(qid)) continue;
    if (settledByRequest(tool.id, paramId, ex)) continue;

    const param = tool.params.find((p) => p.id === paramId);
    if (!param) continue;

    if (param.kind === "select") {
      return {
        id: qid,
        prompt: questionText(tool, param.id, param.label),
        because: param.hint,
        options: param.options.map((o) => ({
          value: o.value,
          label: o.label,
          recommended: o.value === param.default,
        })),
        allowFreeText: false,
        fills: { toolId: tool.id, param: param.id },
      };
    }

    if (param.kind === "number") {
      const current = Number(params[param.id] ?? param.default);
      const candidates = numberChoices(param.id, current, param.min, param.max);
      return {
        id: qid,
        prompt: questionText(tool, param.id, param.label),
        because: param.hint,
        options: candidates.map((v) => ({
          value: String(v),
          label: `${v}${param.unit ? ` ${param.unit}` : ""}`,
          recommended: v === current,
        })),
        allowFreeText: true,
        fills: { toolId: tool.id, param: param.id },
      };
    }

    if (param.kind === "text") {
      return {
        id: qid,
        prompt: questionText(tool, param.id, param.label),
        because: param.hint,
        options: [],
        allowFreeText: true,
        fills: { toolId: tool.id, param: param.id },
      };
    }
  }
  return null;
}

/** Was this slot already determined by what the user typed? */
function settledByRequest(toolId: string, paramId: string, ex: Extracted): boolean {
  if (paramId === "format") return ex.format !== undefined;
  if (paramId === "aspect" || paramId === "target") return ex.aspect !== undefined;
  if (paramId === "mode" && toolId === "image-resize") return ex.percent !== undefined || ex.pixels !== undefined;
  if (paramId === "quality" || paramId === "crf") return ex.targetBytes !== undefined;
  if (paramId === "start") return ex.start !== undefined;
  if (paramId === "end") return ex.end !== undefined;
  if (paramId === "rate") return ex.rate !== undefined;
  return false;
}

/** Phrase the question as a person would ask it, not as a form label. */
function questionText(tool: Tool, paramId: string, fallback: string): string {
  const key = `${tool.id}:${paramId}`;
  const phrasings: Record<string, string> = {
    "image-compress:format": "Which format should the compressed images be?",
    "image-compress:quality": "How hard should I compress them?",
    "image-convert:format": "What format do you want them converted to?",
    "image-resize:mode": "How should I size them?",
    "image-crop:aspect": "What shape do you want?",
    "image-watermark:text": "What should the watermark say?",
    "image-watermark:position": "Where should the watermark go?",
    "image-censor:method": "How should I obscure it?",
    "image-palette:count": "How many colours do you want?",
    "image-collage:columns": "How many columns in the grid?",
    "image-upscale:factor": "How much bigger?",
    "video-trim:start": "Where should the clip start?",
    "video-trim:end": "Where should it end?",
    "video-compress:crf": "How much quality are you willing to lose?",
    "video-compress:scale": "Should I reduce the resolution too?",
    "video-to-gif:start": "Where in the video should the GIF start?",
    "video-to-gif:duration": "How long should the GIF be?",
    "video-convert:format": "Which format do you need?",
    "video-resize:target": "What shape do you need it in?",
    "video-speed:rate": "How much faster or slower?",
    "video-extract-audio:format": "Which audio format?",
    "video-frames:mode": "What should I pull out?",
    "math-evaluate:mode": "What do you want me to do with it?",
    "math-matrix:operation": "Which operation?",
  };
  return phrasings[key] ?? `${fallback}?`;
}

function numberChoices(paramId: string, current: number, min: number, max: number): number[] {
  const presets: Record<string, number[]> = {
    quality: [60, 78, 90],
    crf: [20, 26, 32],
    count: [4, 6, 8],
    columns: [2, 3, 4],
    duration: [3, 5, 10],
    width: [480, 720, 1080],
  };
  const base = presets[paramId] ?? [current, Math.round(current * 1.5), Math.round(current / 1.5)];
  const uniq = [...new Set([current, ...base])].filter((v) => v >= min && v <= max);
  return uniq.slice(0, 4).sort((a, b) => a - b);
}

/* ------------------------------------------------------------- plan assembly */

export function buildPlan(input: PlanInput, agentId: AgentId): Plan | { needs: Question } {
  const { request, files, answers, registry } = input;
  const ex = extract(request);
  const answered = new Set(answers.map((a) => a.questionId));
  const answerMap = new Map(answers.map((a) => [a.questionId, a.value]));

  const candidates = selectTools(request, agentId, registry).filter((c) => c.score >= CONFIDENCE_FLOOR);

  // Nothing matched confidently. Rather than guess, hand back a question listing the
  // plausible tools - which is far more useful than "I did not understand".
  if (candidates.length === 0) {
    const agent = AGENTS[agentId]!;
    const pool =
      agent.domains.length === 0 ? registry.tools : registry.tools.filter((t) => agent.domains.includes(t.category));
    if (!answered.has("fallback:tool")) {
      return {
        needs: {
          id: "fallback:tool",
          prompt: "I am not certain which tool you want. Which of these is closest?",
          because: "Nothing in your request matched a tool's description closely enough to be sure.",
          options: pool.slice(0, 8).map((t) => ({ value: t.id, label: t.name, hint: t.blurb })),
          allowFreeText: true,
        },
      };
    }
    const chosen = registry.get(answerMap.get("fallback:tool") ?? "");
    if (chosen) candidates.push({ tool: chosen, score: 1, matched: ["your choice"] });
  }

  const primary = candidates[0]!.tool;

  // Chain detection: a second, clearly-matched tool whose input accepts what
  // the first emits. This is what makes "turn this into a GIF under 2 MB" two
  // steps rather than one that silently ignores half the request.
  const chained: Tool[] = [primary];
  for (const c of candidates.slice(1, 3)) {
    if (c.score < CONFIDENCE_FLOOR + 3) continue;
    const emits = chained[chained.length - 1]!.agent.emits;
    if (emits && c.tool.agent.consumes.some((m) => m !== "" && emits.startsWith(m))) {
      chained.push(c.tool);
    }
  }

  const steps: PlanStep[] = [];
  const assumptions: string[] = [];

  for (const tool of chained) {
    let params = inferParams(tool, ex, files.length);

    // Apply any answers that target this tool.
    for (const [qid, value] of answerMap) {
      const [toolId, paramId] = qid.split(":");
      if (toolId === tool.id && paramId) {
        const param = tool.params.find((p) => p.id === paramId);
        if (!param) continue;
        params[paramId] = param.kind === "number" ? Number(value) : param.kind === "toggle" ? value === "true" : value;
      }
    }

    const q = nextQuestion(tool, params, ex, answered);
    if (q) return { needs: q };

    steps.push({ toolId: tool.id, params, describe: describeStep(tool, params, ex) });
  }

  if (!ex.format && primary.params.some((p) => p.id === "format")) {
    assumptions.push(`Output format left at the default (${String(steps[0]!.params["format"] ?? "unchanged")}).`);
  }
  if (files.length > 1) assumptions.push(`Applying this to all ${files.length} files.`);
  if (ex.targetBytes) {
    assumptions.push(
      "Your size target was turned into a quality setting, which is an estimate - check the result and re-run lower if it missed.",
    );
  }

  return {
    agentId,
    steps,
    summary:
      steps.length === 1
        ? steps[0]!.describe
        : `${steps.length} steps: ${steps.map((s) => s.describe.replace(/\.$/, "")).join(", then ")}.`,
    assumptions,
    source: "offline",
  };
}

function describeStep(tool: Tool, params: ParamValues, ex: Extracted): string {
  const bits: string[] = [];
  for (const p of tool.params) {
    const v = params[p.id];
    if (v === undefined || v === p.default) continue;
    if (p.kind === "toggle" && v === false) continue;
    const label = p.kind === "select" ? (p.options.find((o) => o.value === v)?.label ?? String(v)) : String(v);
    bits.push(`${p.label.toLowerCase()}: ${label}${p.kind === "number" && p.unit ? ` ${p.unit}` : ""}`);
  }
  const detail = bits.length ? ` (${bits.slice(0, 3).join(", ")})` : "";
  void ex;
  return `${tool.name}${detail}.`;
}
