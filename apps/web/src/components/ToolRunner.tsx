import { useCallback, useMemo, useRef, useState } from "react";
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

    // Progress is throttled to animation frames: a setState per file would make
    // a 200-image batch slower than the work itself.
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
      const result = await tool.run({ files, text }, params, {
        surface: "web",
        signal: controller.signal,
        onProgress: (progress, label) => {
          pending = { progress, label };
          if (!frame) frame = requestAnimationFrame(flush);
        },
      });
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
    () => (
      <ParamControls
        params={tool.params}
        values={params}
        onChange={setParams}
        disabled={status.kind === "running"}
      />
    ),
    [params, status.kind, tool.params],
  );

  return (
    <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div>
        {tool.takesText ? (
          <div>
            <label htmlFor="tool-text" className="t-label">
              Input
            </label>
            <textarea
              id="tool-text"
              rows={tool.id === "math-matrix" ? 7 : 3}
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
              className="field t-data mt-3 leading-relaxed"
              style={{ fontSize: "0.9375rem" }}
              spellCheck={false}
            />
          </div>
        ) : (
          <FileDrop tool={tool} files={files} onChange={setFiles} />
        )}

        {status.kind === "error" && (
          <div className="mt-10 border-l-2 border-accent bg-accent-sunk px-5 py-4">
            <p className="font-medium">That did not work</p>
            <p className="mt-1.5 whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed text-ink-muted">
              {status.message}
            </p>
          </div>
        )}

        {status.kind === "running" && (
          <div className="mt-10">
            <div className="flex items-baseline justify-between">
              <span className="t-data">{status.label ?? "Working"}</span>
              <span className="t-data text-accent">{Math.round(status.progress * 100)}%</span>
            </div>
            {/* A 1px rule that fills. A rounded, tinted progress bar is the
                template move; this reads as a measurement. */}
            <div className="mt-2.5 h-px w-full bg-rule">
              <div
                className="h-px bg-accent transition-[width] duration-150"
                style={{ width: `${Math.max(1, status.progress * 100)}%` }}
                role="progressbar"
                aria-valuenow={Math.round(status.progress * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              />
            </div>
          </div>
        )}

        {status.kind === "done" && (
          <div className="mt-14">
            <ResultPanel result={status.result} />
          </div>
        )}
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <h2 className="t-label">Options</h2>
        <div className="mt-4">{controls}</div>

        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void run()}
            disabled={!ready || status.kind === "running"}
            className="btn btn-primary flex-1 justify-center"
          >
            {status.kind === "running" ? "Working" : `Run ${tool.name}`}
          </button>
          {status.kind === "running" ? (
            <button type="button" onClick={() => abortRef.current?.abort()} className="btn btn-ghost">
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
                className="btn btn-ghost"
              >
                Reset
              </button>
            )
          )}
        </div>

        {!ready && (
          <p className="mt-4 text-[0.8125rem] text-ink-muted">
            {tool.takesText
              ? "Enter something above to begin."
              : `Choose ${minFiles > 1 ? `at least ${minFiles} files` : "a file"} to begin.`}
          </p>
        )}
      </aside>
    </div>
  );
}
