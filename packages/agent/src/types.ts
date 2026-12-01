import type { ParamValues, Tool, ToolResult } from "@toolbay/toolkit";

/**
 * The agent layer turns a sentence into a reviewed plan, then runs it.
 *
 * The rule the whole design serves: an agent never acts on a guess it could
 * have checked. It asks, it shows the plan, and only then does it touch a file.
 * Concretely that means three phases the user can see and interrupt -
 * clarifying, planning, running - rather than one opaque "thinking" spinner.
 */

export type AgentId = "scout" | "pixel" | "reel" | "axiom";

export interface AgentDef {
  id: AgentId;
  /** Shown in the UI. Short, so it fits a chat avatar label. */
  name: string;
  /** One line: what this agent is for. */
  role: string;
  /** Tailwind-ish accent token, resolved by the UI. */
  accent: "violet" | "amber" | "sky" | "emerald";
  /** Tool categories this agent owns. Scout owns none and routes instead. */
  domains: Array<Tool["category"]>;
  /** Shown as starter prompts on an empty conversation. */
  examples: string[];
}

/* ----------------------------------------------------------------- questions */

export interface QuestionOption {
  value: string;
  label: string;
  /** Marked in the UI as the agent's suggestion. */
  recommended?: boolean;
  hint?: string;
}

export interface Question {
  id: string;
  /** Written as a question to a person, not a param label. */
  prompt: string;
  /** Why the agent needs this. Shown smaller, under the question. */
  because?: string;
  options: QuestionOption[];
  /** Whether a typed answer is accepted alongside the options. */
  allowFreeText: boolean;
  /** Which tool param this answer fills, when it maps to one directly. */
  fills?: { toolId: string; param: string };
}

export type Answer = { questionId: string; value: string };

/* --------------------------------------------------------------------- plan */

export interface PlanStep {
  toolId: string;
  /** Resolved params. Missing entries fall back to the tool's defaults. */
  params: ParamValues;
  /** One line, written for the user: "Cap the width at 1080px". */
  describe: string;
}

export interface Plan {
  agentId: AgentId;
  steps: PlanStep[];
  /** Plain-language summary shown above the step list. */
  summary: string;
  /** Anything the agent assumed rather than asked about. Shown as caveats. */
  assumptions: string[];
  /** Set when the planner used the model rather than the offline rules. */
  source: "offline" | "model";
}

/* ---------------------------------------------------------------- execution */

export interface StepOutcome {
  step: PlanStep;
  toolName: string;
  result?: ToolResult;
  error?: string;
  durationMs: number;
}

export interface RunOutcome {
  outcomes: StepOutcome[];
  /** Files from the final successful step - what the user actually wants. */
  files: ToolResult["files"];
  ok: boolean;
}

/* ------------------------------------------------------------------ session */

export type SessionPhase =
  | { kind: "idle" }
  | { kind: "routing" }
  | { kind: "clarifying"; agentId: AgentId; question: Question; asked: number }
  | { kind: "planning"; agentId: AgentId }
  | { kind: "review"; plan: Plan }
  | { kind: "running"; plan: Plan; stepIndex: number; progress: number; label?: string }
  | { kind: "done"; plan: Plan; outcome: RunOutcome }
  | { kind: "error"; message: string; agentId?: AgentId };

export interface TranscriptEntry {
  author: "user" | AgentId | "system";
  text: string;
  at: number;
}
