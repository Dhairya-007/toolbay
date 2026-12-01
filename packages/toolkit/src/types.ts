/**
 * The ToolForge tool contract.
 *
 * One tool is one object implementing `Tool`. The same object is consumed by
 * three different callers, which is why the metadata is as rich as it is:
 *
 *   1. The website  - renders the catalog card, the tool page and its controls.
 *   2. The desktop app - renders the same controls over a native file picker.
 *   3. The AI agents - read `agent` to decide whether this tool can serve a
 *      request, what it still needs to know, and how to chain it with others.
 *
 * A tool never reaches for `window`, `document` or `fetch`. It receives bytes
 * and returns bytes. That is what lets one implementation run in a browser tab,
 * in a Web Worker and inside the Tauri shell without a branch.
 */

/**
 * The primary segment a tool belongs to. One each, and it decides the URL.
 *
 * "text" used to carry every developer tool as well, which made it the
 * category nobody could predict the contents of. Developer tooling is now its
 * own segment, and audio and document are separated from video and image.
 */
export type Category =
  | "image"
  | "video"
  | "audio"
  | "document"
  | "developer"
  | "text"
  | "data"
  | "math";

/**
 * Cross-cutting labels. A category answers "what kind of file", a tag answers
 * "what am I trying to do" - and those are different questions. Metadata
 * removal is an image tool and a privacy tool; a QR generator is a developer
 * tool and a sharing tool. Tags let one tool appear wherever it is useful
 * without duplicating it.
 */
export type Tag =
  | "privacy"
  | "social"
  | "web"
  | "batch"
  | "convert"
  | "compress"
  | "generate"
  | "inspect"
  | "offline-only";

export type Surface = "web" | "desktop";

/** How expensive a tool is, which decides whether we steer users to the app. */
export type Weight =
  /** Milliseconds. Runs inline on the main thread. */
  | "light"
  /** Hundreds of ms to seconds. Runs in a Worker. */
  | "medium"
  /** Seconds to minutes, or needs a large WASM payload. Desktop is better. */
  | "heavy";

/* ------------------------------------------------------------------ params */

interface ParamBase {
  id: string;
  label: string;
  /** Shown under the control. Explain the trade-off, not the obvious. */
  hint?: string;
  /** Hide this control unless another param has a given value. */
  visibleWhen?: { param: string; equals: string | number | boolean };
}

export type Param =
  | (ParamBase & {
      kind: "number";
      min: number;
      max: number;
      step?: number;
      default: number;
      unit?: string;
    })
  | (ParamBase & {
      kind: "select";
      options: ReadonlyArray<{ value: string; label: string }>;
      default: string;
    })
  | (ParamBase & { kind: "toggle"; default: boolean })
  | (ParamBase & { kind: "text"; placeholder?: string; default: string; multiline?: boolean });

export type ParamValues = Record<string, string | number | boolean>;

/* ------------------------------------------------------------------- input */

/** A file handed to a tool. `bytes` is already resident; tools never do I/O. */
export interface InputFile {
  name: string;
  /** Best-effort MIME type. May be "" for files the OS could not classify. */
  type: string;
  bytes: Uint8Array;
}

export interface ToolInput {
  files: InputFile[];
  /** Free text, for tools whose subject is an expression rather than a file. */
  text?: string;
}

/* ------------------------------------------------------------------ output */

export interface OutputFile {
  name: string;
  type: string;
  bytes: Uint8Array;
}

/** A labelled scalar result, e.g. `{ label: "Determinant", value: "-14" }`. */
export interface OutputValue {
  label: string;
  value: string;
  /** Rendered in a monospace block when set - proofs, steps, derivations. */
  detail?: string;
}

export interface ToolResult {
  files: OutputFile[];
  values: OutputValue[];
  /** One line for the activity log and for the agent's transcript. */
  summary: string;
  /** Non-fatal notes: "3 of 12 frames were dropped", "EXIF had no GPS tag". */
  notes?: string[];
}

/* ------------------------------------------------------------------ context */

export interface RunContext {
  /** 0..1. Called often; the UI throttles it. */
  onProgress?: (fraction: number, label?: string) => void;
  /** Cooperative cancellation. Long loops must poll this. */
  signal?: AbortSignal;
  /** Which shell we are in. Tools may use a faster native path on desktop. */
  surface: Surface;
}

/* -------------------------------------------------------------- agent facet */

/**
 * What an agent needs in order to use this tool without a human present.
 * This is deliberately separate from the UI metadata: the planner sends these
 * descriptions to the model, so they are written for a reader who cannot see
 * the screen.
 */
export interface AgentFacet {
  /** Imperative phrasings a user might type. Used by the offline planner. */
  verbs: string[];
  /** One or two sentences, written for the model, not for a tooltip. */
  description: string;
  /**
   * Params the agent must settle before running, in the order it should ask.
   * Anything omitted here is left at its default rather than asked about -
   * this is the main lever against an agent that interrogates the user.
   */
  asks?: string[];
  /** MIME prefixes this tool consumes, e.g. ["image/"]. "" means text only. */
  consumes: string[];
  /** MIME type this tool emits, when it is predictable. Enables chaining. */
  emits?: string;
}

/* -------------------------------------------------------------------- tool */

export interface Tool {
  id: string;
  name: string;
  /** One sentence for the catalog card. No marketing. */
  blurb: string;
  category: Category;
  /** Cross-cutting labels, for task-based browsing. */
  tags?: Tag[];
  /** Lucide icon name. */
  icon: string;
  weight: Weight;
  surfaces: Surface[];
  params: Param[];
  agent: AgentFacet;

  /** Lower bound / upper bound on how many files make sense. */
  files?: { min: number; max: number; accept: string[] };
  /** Set when the tool reads `input.text` instead of files. */
  takesText?: boolean;

  /**
   * Why someone should install the desktop app for this tool. Shown on the web
   * tool page. Absent means the browser version is not compromised.
   */
  desktopAdvantage?: string;

  run(input: ToolInput, params: ParamValues, ctx: RunContext): Promise<ToolResult>;
}

/* ------------------------------------------------------------- param access */

/** Fill unset params with their declared defaults. */
export function withDefaults(tool: Tool, given: ParamValues = {}): ParamValues {
  const out: ParamValues = {};
  for (const p of tool.params) {
    out[p.id] = Object.prototype.hasOwnProperty.call(given, p.id) ? given[p.id]! : p.default;
  }
  return out;
}

/** Typed readers. These throw rather than coerce, so a bad plan fails loudly. */
export function num(p: ParamValues, id: string): number {
  const v = p[id];
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`Param "${id}" is not a number: ${String(v)}`);
  return n;
}

export function str(p: ParamValues, id: string): string {
  const v = p[id];
  if (v === undefined || v === null) throw new Error(`Param "${id}" is missing`);
  return String(v);
}

export function bool(p: ParamValues, id: string): boolean {
  const v = p[id];
  return v === true || v === "true" || v === 1;
}

/** Whether a param's `visibleWhen` guard is currently satisfied. */
export function paramVisible(p: Param, values: ParamValues): boolean {
  if (!p.visibleWhen) return true;
  return values[p.visibleWhen.param] === p.visibleWhen.equals;
}
