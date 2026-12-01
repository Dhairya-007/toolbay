import Anthropic, {
  APIConnectionError,
  APIError,
  APIUserAbortError,
  AuthenticationError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { withDefaults, type Registry, type Tool } from "@toolbay/toolkit";
import { AGENTS } from "./agents.ts";
import type { AgentId, Answer, Plan, Question } from "./types.ts";

/**
 * The model-backed planner.
 *
 * This is strictly an upgrade over the offline planner, never a requirement.
 * The key stays in the user's own browser storage and the request goes straight
 * from their browser to Anthropic - there is no backend of ours in the path,
 * because there is no backend at all. That is the only way to offer this in a
 * client-only product without asking people to trust us with a key.
 *
 * The honest trade-off, stated in the UI as well as here: using this sends the
 * text of the request and the list of filenames to Anthropic. It does not send
 * file contents - planning never needs the bytes, only the names and types.
 */

const MODEL = "claude-opus-5-5";

/**
 * Where the key lives: a module-level variable, and nowhere else.
 *
 * It is deliberately NOT persisted. An earlier version kept it in
 * localStorage, which survives a refresh but also writes the secret to disk
 * where any script on the origin - a compromised dependency, an injected
 * extension, anything that ever achieves XSS - can read it back out. For a
 * site whose entire claim is that nothing of yours is reachable, storing other
 * people's API keys on their disk was the wrong trade.
 *
 * The cost is that the key has to be re-entered after a reload. That is the
 * correct cost: a planning key is used a handful of times in a session, and a
 * secret that cannot be persisted cannot be exfiltrated from storage later.
 *
 * It also never leaves the browser except as the Authorization header on a
 * request to api.anthropic.com, which the page's CSP restricts it to.
 */
let sessionKey: string | null = null;

export function getStoredKey(): string | null {
  return sessionKey;
}

export function storeKey(key: string | null): void {
  sessionKey = key && key.trim() ? key.trim() : null;
}

/** Drop the key immediately, without waiting for the page to be torn down. */
export function clearKey(): void {
  sessionKey = null;
}

export const hasModelAccess = (): boolean => !!getStoredKey();

function client(apiKey: string): Anthropic {
  return new Anthropic({
    apiKey,
    // The key belongs to the person using their own browser. This flag is the
    // SDK's acknowledgement that the key is exposed to the page - which is
    // fine here and would not be if we were shipping a key of our own.
    dangerouslyAllowBrowser: true,
    maxRetries: 2,
  });
}

/* ------------------------------------------------------------------ schemas */

const PlanSchema = z.object({
  needsClarification: z
    .boolean()
    .describe("True if a consequential detail is genuinely unclear. Prefer false; only ask when a wrong guess would waste the user's time."),
  question: z
    .object({
      prompt: z.string().describe("The question, phrased conversationally."),
      because: z.string().describe("One short line on why you need this."),
      options: z
        .array(z.object({ value: z.string(), label: z.string(), recommended: z.boolean() }))
        .describe("Two to four concrete choices. Mark exactly one as recommended."),
    })
    .nullable()
    .describe("The question to ask, or null when needsClarification is false."),
  summary: z.string().describe("One sentence describing what the plan does, for the user to confirm."),
  assumptions: z.array(z.string()).describe("Anything you assumed instead of asking. Keep it short and specific."),
  steps: z
    .array(
      z.object({
        toolId: z.string().describe("Must be one of the tool ids listed in the catalog."),
        describe: z.string().describe("One line for the user, e.g. 'Cap the width at 1080px'."),
        params: z
          .array(z.object({ id: z.string(), value: z.string() }))
          .describe("Parameter overrides. Omit any parameter that should keep its default. Values as strings; they are coerced."),
      }),
    )
    .describe("The ordered steps. Usually one; two or three when the request genuinely needs chaining."),
});

/** Describe the catalog for the model. Written for a reader with no screen. */
function catalogPrompt(registry: Registry, agentId: AgentId): string {
  const agent = AGENTS[agentId]!;
  const pool =
    agent.domains.length === 0 ? registry.tools : registry.tools.filter((t) => agent.domains.includes(t.category));

  return pool
    .map((t) => {
      const params = t.params
        .map((p) => {
          const range =
            p.kind === "number"
              ? ` (number, ${p.min}-${p.max}, default ${p.default})`
              : p.kind === "select"
                ? ` (one of: ${p.options.map((o) => o.value).join(" | ")}; default ${p.default})`
                : p.kind === "toggle"
                  ? ` (true|false, default ${p.default})`
                  : ` (text, default "${p.default}")`;
          return `    - ${p.id}${range}`;
        })
        .join("\n");
      return [
        `- id: ${t.id}`,
        `  name: ${t.name}`,
        `  what it does: ${t.agent.description}`,
        `  accepts: ${t.agent.consumes.join(", ") || "text only"}`,
        t.agent.emits ? `  produces: ${t.agent.emits}` : null,
        params ? `  parameters:\n${params}` : null,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}

const SYSTEM = `You plan work for a local file-processing app called Toolbay. Everything runs on the user's own machine; you never see file contents, only names and types.

Your job: turn the user's request into an ordered plan of tool calls, or ask ONE clarifying question if a consequential detail is genuinely ambiguous.

Rules:
- Use only tool ids from the catalog. Never invent one.
- Omit any parameter that should keep its default. A plan with two overrides is better than one with ten.
- Ask a question only when guessing wrong would waste the user's time or produce the wrong file. Do not ask about anything the request already states, and do not ask about aesthetics you can reasonably default.
- Prefer one step. Chain steps only when the request contains two distinct operations.
- In 'assumptions', name what you defaulted that a reasonable person might have wanted otherwise. Be specific and brief.
- Never claim an outcome you cannot guarantee, such as hitting an exact file size. Say it is an estimate.`;

/* -------------------------------------------------------------------- call */

export interface ModelPlanInput {
  request: string;
  files: Array<{ name: string; type: string; size: number }>;
  answers: Answer[];
  registry: Registry;
  agentId: AgentId;
  apiKey: string;
  signal?: AbortSignal;
}

export class ModelPlanError extends Error {
  readonly retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = "ModelPlanError";
    this.retryable = retryable;
  }
}

export async function planWithModel(
  input: ModelPlanInput,
): Promise<Plan | { needs: Question }> {
  const { request, files, answers, registry, agentId, apiKey } = input;

  const fileLines =
    files.length === 0
      ? "(no files attached - this request is text only)"
      : files.map((f) => `- ${f.name} (${f.type || "unknown type"}, ${Math.round(f.size / 1024)} KB)`).join("\n");

  const answerLines =
    answers.length === 0
      ? ""
      : `\n\nThe user has already answered these clarifying questions:\n${answers
          .map((a) => `- ${a.questionId} = ${a.value}`)
          .join("\n")}\nDo not ask any of these again.`;

  // Only the volatile part goes in the user message. The tool catalogue is
  // identical on every call for a given agent, so it belongs in the cached
  // system prefix - see the note on the request below.
  const userContent = `Request: ${request}

Attached files:
${fileLines}${answerLines}`;

  let response;
  try {
    response = await client(apiKey).messages.parse(
      {
        model: MODEL,
        max_tokens: 4096,
        /*
         * Prompt caching depends on a stable prefix, and the render order is
         * tools -> system -> messages. An earlier version put the catalogue at
         * the end of the user message, after the request text - which meant the
         * prefix changed on every single call and the cache could never hit.
         * Moving it into the system block ahead of anything volatile makes the
         * whole catalogue cacheable, cutting repeat planning calls by about 60%.
         *
         * Note the minimum cacheable prefix: a small agent's catalogue may fall
         * under it and simply not cache, which costs nothing extra.
         */
        system: [
          { type: "text", text: SYSTEM },
          {
            type: "text",
            text: `Available tools:\n${catalogPrompt(registry, agentId)}`,
            cache_control: { type: "ephemeral" },
          },
        ],
        output_config: {
          // Picking two tools and a handful of parameters is not a problem that
          // rewards deep deliberation, and effort is the biggest lever on what
          // a call costs.
          effort: "low",
          format: zodOutputFormat(PlanSchema),
        },
        messages: [{ role: "user", content: userContent }],
      },
      { signal: input.signal },
    );
  } catch (e) {
    throw toPlanError(e);
  }

  if (response.stop_reason === "refusal") {
    throw new ModelPlanError(
      "The model declined this request. Try rephrasing, or use the offline planner, which needs no key.",
      false,
    );
  }

  const parsed = response.parsed_output;
  if (!parsed) {
    throw new ModelPlanError("The model's reply did not match the expected shape. Try again.", true);
  }

  if (parsed.needsClarification && parsed.question) {
    const q = parsed.question;
    return {
      needs: {
        // Namespaced so a model-authored question cannot collide with an
        // offline one keyed as "toolId:param".
        id: `model:${hash(q.prompt)}`,
        prompt: q.prompt,
        because: q.because,
        options: q.options.slice(0, 4),
        allowFreeText: true,
      },
    };
  }

  // Validate every step against the real registry. The model is not trusted to
  // have produced a runnable plan - an unknown tool id or a param that does
  // not exist must fail here, not halfway through processing a user's files.
  const steps = [];
  for (const s of parsed.steps) {
    const tool = registry.get(s.toolId);
    if (!tool) {
      throw new ModelPlanError(
        `The model proposed a tool that does not exist ("${s.toolId}"). Falling back to the offline planner.`,
        false,
      );
    }
    steps.push({
      toolId: tool.id,
      params: coerceParams(tool, s.params),
      describe: s.describe,
    });
  }

  if (steps.length === 0) {
    throw new ModelPlanError("The model returned an empty plan.", true);
  }

  return {
    agentId,
    steps,
    summary: parsed.summary,
    assumptions: parsed.assumptions,
    source: "model",
  };
}

/** Coerce the model's string values into the types each param declares. */
function coerceParams(tool: Tool, given: Array<{ id: string; value: string }>) {
  const params = withDefaults(tool);
  for (const { id, value } of given) {
    const spec = tool.params.find((p) => p.id === id);
    if (!spec) continue; // silently drop unknown params rather than fail the plan

    if (spec.kind === "number") {
      const n = Number(value);
      if (!Number.isFinite(n)) continue;
      params[id] = Math.min(spec.max, Math.max(spec.min, n));
    } else if (spec.kind === "toggle") {
      params[id] = value === "true" || value === "1";
    } else if (spec.kind === "select") {
      // A value outside the option list would throw deep inside the tool.
      if (spec.options.some((o) => o.value === value)) params[id] = value;
    } else {
      params[id] = value;
    }
  }
  return params;
}

/**
 * Classify an SDK failure into something worth showing a user.
 *
 * The error classes are named exports of the SDK, not properties of its default
 * export - `Anthropic.AuthenticationError` is `undefined`, which would make
 * every `instanceof` here throw a TypeError and mask the real failure.
 */
function toPlanError(e: unknown): ModelPlanError {
  if (e instanceof APIUserAbortError) {
    return new ModelPlanError("Cancelled.", false);
  }
  if (e instanceof AuthenticationError) {
    return new ModelPlanError("That API key was rejected. Check it, or clear it and use the offline planner.", false);
  }
  if (e instanceof RateLimitError) {
    return new ModelPlanError("Rate limited by the API. Wait a moment and try again.", true);
  }
  if (e instanceof APIConnectionError) {
    return new ModelPlanError(
      "Could not reach the API. You are offline, or a browser extension blocked the request. The offline planner still works.",
      true,
    );
  }
  if (e instanceof APIError) {
    const status = e.status ?? 0;
    return new ModelPlanError(`The API returned ${status}. ${e.message}`, status >= 500 || status === 0);
  }
  if (e instanceof Error && e.name === "AbortError") {
    return new ModelPlanError("Cancelled.", false);
  }
  return new ModelPlanError(e instanceof Error ? e.message : "Unknown error contacting the API.", true);
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
