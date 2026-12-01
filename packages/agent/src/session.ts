import type { InputFile, Registry, Surface } from "@toolbay/toolkit";
import { buildPlan, route } from "./offline.ts";
import { getStoredKey, ModelPlanError, planWithModel } from "./model.ts";
import { runPlan } from "./runtime.ts";
import type { AgentId, Answer, Plan, Question, SessionPhase, TranscriptEntry } from "./types.ts";

/**
 * The conversation state machine.
 *
 * Framework-free on purpose: the web app and the desktop app drive the same
 * object, and a React hook wraps it rather than the logic living in a
 * component. Everything is a pure transition returning the next state, which
 * makes the clarify loop testable without a browser.
 *
 * The loop the user sees:
 *
 *   ask  ->  [agent asks a question]  ->  answer  ->  ...  ->  plan
 *         ->  review  ->  run  ->  done
 *
 * A question is only ever asked one at a time. Presenting six at once is a
 * form, not a conversation, and people abandon forms.
 */

/** Guard against a planner bug turning into an interrogation. */
const MAX_QUESTIONS = 4;

export interface SessionState {
  phase: SessionPhase;
  request: string;
  files: InputFile[];
  answers: Answer[];
  transcript: TranscriptEntry[];
  agentId: AgentId | null;
  /** Set when the model planner was tried and failed; we fell back. */
  fallbackNote: string | null;
}

export function initialSession(): SessionState {
  return {
    phase: { kind: "idle" },
    request: "",
    files: [],
    answers: [],
    transcript: [],
    agentId: null,
    fallbackNote: null,
  };
}

const say = (state: SessionState, author: TranscriptEntry["author"], text: string): TranscriptEntry[] => [
  ...state.transcript,
  { author, text, at: Date.now() },
];

export interface SessionDeps {
  registry: Registry;
  surface: Surface;
  /** Force a planner. Default: model when a key exists, otherwise offline. */
  planner?: "offline" | "model" | "auto";
  signal?: AbortSignal;
}

/**
 * Start a new request. Routes to an agent, then plans or asks.
 */
export async function submit(
  state: SessionState,
  request: string,
  files: InputFile[],
  deps: SessionDeps,
): Promise<SessionState> {
  const trimmed = request.trim();
  if (!trimmed && files.length === 0) {
    return { ...state, phase: { kind: "error", message: "Describe what you want done, or attach a file." } };
  }

  const agentId = route(trimmed, files);
  const next: SessionState = {
    ...state,
    request: trimmed,
    files,
    answers: [],
    agentId,
    fallbackNote: null,
    transcript: say({ ...state, transcript: [] }, "user", trimmed || `${files.length} file(s) attached`),
    phase: { kind: "planning", agentId },
  };

  return advance(next, deps);
}

/** Record an answer and continue. */
export async function answer(state: SessionState, value: string, deps: SessionDeps): Promise<SessionState> {
  if (state.phase.kind !== "clarifying") return state;
  const q = state.phase.question;

  const next: SessionState = {
    ...state,
    answers: [...state.answers, { questionId: q.id, value }],
    transcript: say(state, "user", value),
    phase: { kind: "planning", agentId: state.phase.agentId },
  };
  return advance(next, deps);
}

/**
 * Run the planner once and move to the next phase.
 *
 * Model first when a key is present, offline as the fallback. A model failure
 * is never fatal: we note it, plan offline, and tell the user what happened
 * rather than leaving them with an error and no result.
 */
async function advance(state: SessionState, deps: SessionDeps): Promise<SessionState> {
  const agentId = state.agentId ?? "scout";
  const asked = state.answers.length;

  if (asked >= MAX_QUESTIONS) {
    // Out of patience: plan with what we have, and say we stopped asking.
    const offline = buildPlan(
      { request: state.request, files: state.files, answers: state.answers, registry: deps.registry },
      agentId,
    );
    if ("needs" in offline) {
      return {
        ...state,
        phase: {
          kind: "error",
          message: "I could not pin this down after several questions. Try the tool directly, or rephrase the request.",
          agentId,
        },
      };
    }
    return toReview(state, { ...offline, assumptions: [...offline.assumptions, "Stopped asking after four questions and used defaults for the rest."] });
  }

  const key = deps.planner === "offline" ? null : getStoredKey();
  const useModel = deps.planner === "model" || (deps.planner !== "offline" && !!key);

  if (useModel && key) {
    try {
      const result = await planWithModel({
        request: state.request,
        files: state.files.map((f) => ({ name: f.name, type: f.type, size: f.bytes.byteLength })),
        answers: state.answers,
        registry: deps.registry,
        agentId,
        apiKey: key,
        signal: deps.signal,
      });
      if ("needs" in result) return toClarify(state, agentId, result.needs, asked);
      return toReview(state, result);
    } catch (e) {
      const note =
        e instanceof ModelPlanError
          ? `${e.message} Planned offline instead.`
          : "The model planner failed. Planned offline instead.";
      state = { ...state, fallbackNote: note, transcript: say(state, "system", note) };
      if (deps.planner === "model") {
        return { ...state, phase: { kind: "error", message: note, agentId } };
      }
    }
  }

  const offline = buildPlan(
    { request: state.request, files: state.files, answers: state.answers, registry: deps.registry },
    agentId,
  );
  if ("needs" in offline) return toClarify(state, agentId, offline.needs, asked);
  return toReview(state, offline);
}

function toClarify(state: SessionState, agentId: AgentId, question: Question, asked: number): SessionState {
  return {
    ...state,
    agentId,
    phase: { kind: "clarifying", agentId, question, asked },
    transcript: say(state, agentId, question.prompt),
  };
}

function toReview(state: SessionState, plan: Plan): SessionState {
  return {
    ...state,
    phase: { kind: "review", plan },
    transcript: say(state, plan.agentId, plan.summary),
  };
}

/** Execute the reviewed plan. */
export async function confirm(
  state: SessionState,
  deps: SessionDeps,
  onUpdate?: (s: SessionState) => void,
): Promise<SessionState> {
  if (state.phase.kind !== "review") return state;
  const plan = state.phase.plan;

  let working: SessionState = {
    ...state,
    phase: { kind: "running", plan, stepIndex: 0, progress: 0 },
  };
  onUpdate?.(working);

  const outcome = await runPlan({
    plan,
    files: state.files,
    text: state.request,
    registry: deps.registry,
    surface: deps.surface,
    signal: deps.signal,
    onStep: (stepIndex, toolName) => {
      working = { ...working, phase: { kind: "running", plan, stepIndex, progress: 0, label: toolName } };
      onUpdate?.(working);
    },
    onProgress: (stepIndex, progress, label) => {
      working = { ...working, phase: { kind: "running", plan, stepIndex, progress, label } };
      onUpdate?.(working);
    },
  });

  const summary = outcome.ok
    ? outcome.outcomes.map((o) => o.result?.summary).filter(Boolean).join(" ")
    : (outcome.outcomes.find((o) => o.error)?.error ?? "Something went wrong.");

  return {
    ...working,
    phase: { kind: "done", plan, outcome },
    transcript: say(working, plan.agentId, summary),
  };
}

/** Discard the plan and go back to an empty prompt, keeping the transcript. */
export function reset(state: SessionState): SessionState {
  return { ...state, phase: { kind: "idle" }, answers: [], fallbackNote: null };
}
