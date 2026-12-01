import { useCallback, useMemo, useRef, useState } from "react";
import { Play, Loader2, AlertTriangle, RotateCcw } from "lucide-react";
import {
  withDefaults,
  type InputFile,
  type ParamValues,
  type Tool,
  type ToolResult,
} from "@toolbay/toolkit";
import { FileDrop } from "./FileDrop.tsx";
import { ParamControls } from "./ParamControls.tsx";
import { ResultPanel } from "./ResultPanel.tsx";

type Status =
  | { kind: "idle" }
  | { kind: "running"; progress: number; label?: string }
  | { kind: "done"; result: ToolResult }
  | { kind: "error"; message: string };

export function ToolRunner({ tool }: { tool: Tool }) {
  const [files, setFiles] = useState<InputFile[]>([]);
  const [text, setText] = useState("");
  const [params, setParams] = useState<ParamValues>(() => withDefaults(tool));
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const abortRef = useRef<AbortController | null>(null);

  const minFiles = tool.files?.min ?? 0;
  const ready = tool.takesText ? text.trim().length > 0 : files.length >= Math.max(1, minFiles);

  const run = useCallback(async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus({ kind: "running", progress: 0 });

    // Throttle progress to animation frames. A tight loop calling setState per
    // file would make a 200-image batch slower than the work itself.
    let frame = 0;
    let pending: { progress: number; label?: string } | null = null;
    const flush = () => {
      frame = 0;
      if (pending) {
        const p = pending;
        pending = null;
        setStatus((s) => (s.kind === "running" ? { kind: "running", ...p } : s));
      }
    };

    try {
      const result = await tool.run(
        { files, text },
        params,
        {
          surface: "web",
          signal: controller.signal,
          onProgress: (progress, label) => {
            pending = { progress, label };
            if (!frame) frame = requestAnimationFrame(flush);
          },
        },
      );
      if (frame) cancelAnimationFrame(frame);
      setStatus({ kind: "done", result });
    } catch (e) {
      if (frame) cancelAnimationFrame(frame);
      if (e instanceof Error && e.name === "AbortError") {
        setStatus({ kind: "idle" });
        return;
      }
      setStatus({
        kind: "error",
        message: e instanceof Error ? e.message : "Something went wrong running this tool.",
      });
    } finally {
      abortRef.current = null;
    }
  }, [files, params, text, tool]);

  const controls = useMemo(
    () => <ParamControls params={tool.params} values={params} onChange={setParams} disabled={status.kind === "running"} />,
    [params, status.kind, tool.params],
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-6">
        {tool.takesText ? (
          <div>
            <label htmlFor="tool-text" className="mb-1.5 block text-sm font-medium">
              {tool.category === "math" ? "Your input" : "Text"}
            </label>
            <textarea
              id="tool-text"
              rows={tool.id === "math-matrix" ? 6 : 3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                tool.id === "math-matrix"
                  ? "1 2 3\n4 5 6\n7 8 10"
                  : tool.id === "math-evaluate"
                    ? "2*sin(pi/4) + sqrt(16)"
                    : tool.id === "math-units"
                      ? "12 miles to km"
                      : "Type your input"
              }
              className="w-full rounded-xl border border-ink-700 bg-ink-850 px-3.5 py-3 font-mono text-sm leading-relaxed"
              spellCheck={false}
            />
          </div>
        ) : (
          <FileDrop tool={tool} files={files} onChange={setFiles} />
        )}

        {status.kind === "error" && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/5 p-4">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" aria-hidden />
            <div className="min-w-0">
              <p className="font-medium text-red-200">That did not work</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-red-200/80">
                {status.message}
              </p>
            </div>
          </div>
        )}

        {status.kind === "done" && <ResultPanel result={status.result} />}

        {status.kind === "running" && (
          <div className="rounded-xl border border-ink-800 bg-ink-850 p-4">
            <div className="flex items-center gap-2.5 text-sm">
              <Loader2 className="h-4 w-4 animate-spin text-accent-400" aria-hidden />
              <span>{status.label ?? "Working"}</span>
              <span className="ml-auto font-mono text-xs text-ink-400">
                {Math.round(status.progress * 100)}%
              </span>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-700">
              <div
                className="h-full rounded-full bg-accent-500 transition-[width] duration-150"
                style={{ width: `${Math.max(2, status.progress * 100)}%` }}
                role="progressbar"
                aria-valuenow={Math.round(status.progress * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              />
            </div>
          </div>
        )}
      </div>

      <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
        <div className="rounded-xl border border-ink-800 bg-ink-850/60 p-5">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-ink-400">Options</h2>
          {controls}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void run()}
            disabled={!ready || status.kind === "running"}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-accent-500 px-4 py-3 font-semibold text-ink-950 transition-colors hover:bg-accent-400 disabled:cursor-not-allowed disabled:bg-ink-700 disabled:text-ink-400"
          >
            {status.kind === "running" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Working
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden />
                Run {tool.name}
              </>
            )}
          </button>
          {status.kind === "running" ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="rounded-xl border border-ink-700 px-4 py-3 text-sm hover:bg-ink-850"
            >
              Cancel
            </button>
          ) : (
            (status.kind === "done" || status.kind === "error") && (
              <button
                type="button"
                onClick={() => {
                  setStatus({ kind: "idle" });
                  setParams(withDefaults(tool));
                }}
                className="rounded-xl border border-ink-700 px-4 py-3 text-sm hover:bg-ink-850"
                aria-label="Reset options"
              >
                <RotateCcw className="h-4 w-4" aria-hidden />
              </button>
            )
          )}
        </div>

        {!ready && (
          <p className="text-xs text-ink-400">
            {tool.takesText ? "Enter something above to begin." : `Choose ${minFiles > 1 ? `at least ${minFiles} files` : "a file"} to begin.`}
          </p>
        )}
      </aside>
    </div>
  );
}
