import type { InputFile, Registry, RunContext, Surface, ToolResult } from "@toolbay/toolkit";
import type { Plan, RunOutcome, StepOutcome } from "./types.ts";

/**
 * Executes a plan.
 *
 * The chaining rule: each step's output files become the next step's input.
 * That is what makes a two-step plan meaningful rather than two unrelated runs.
 * A step that produces no files (a maths result, say) passes the original input
 * through instead, so a plan cannot silently lose the user's files.
 */
export interface RunPlanOptions {
  plan: Plan;
  files: InputFile[];
  text?: string;
  registry: Registry;
  surface: Surface;
  signal?: AbortSignal;
  onStep?: (index: number, toolName: string) => void;
  onProgress?: (index: number, fraction: number, label?: string) => void;
}

export async function runPlan(opts: RunPlanOptions): Promise<RunOutcome> {
  const { plan, registry, surface, signal } = opts;
  const outcomes: StepOutcome[] = [];
  let current: InputFile[] = opts.files;
  let ok = true;

  for (let i = 0; i < plan.steps.length; i++) {
    const step = plan.steps[i]!;
    const tool = registry.get(step.toolId);
    const started = performance.now();

    if (!tool) {
      outcomes.push({
        step,
        toolName: step.toolId,
        error: `Tool "${step.toolId}" is not available on this surface.`,
        durationMs: 0,
      });
      ok = false;
      break;
    }

    opts.onStep?.(i, tool.name);

    const ctx: RunContext = {
      surface,
      signal,
      onProgress: (fraction, label) => opts.onProgress?.(i, fraction, label),
    };

    try {
      signal?.throwIfAborted();
      const result: ToolResult = await tool.run({ files: current, text: opts.text }, step.params, ctx);
      outcomes.push({ step, toolName: tool.name, result, durationMs: performance.now() - started });

      if (result.files.length > 0) {
        current = result.files.map((f) => ({ name: f.name, type: f.type, bytes: f.bytes }));
      }
    } catch (e) {
      outcomes.push({
        step,
        toolName: tool.name,
        error: e instanceof Error ? e.message : String(e),
        durationMs: performance.now() - started,
      });
      ok = false;
      // Stop the chain: running step 2 on step 1's failed output would produce
      // a confusing second error rather than surfacing the real one.
      break;
    }
  }

  const lastGood = [...outcomes].reverse().find((o) => o.result && o.result.files.length > 0);
  return { outcomes, files: lastGood?.result?.files ?? [], ok };
}
