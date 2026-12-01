import { useCallback, useRef, useState } from "react";
import {
  AGENT_LIST, AGENTS, confirm as confirmPlan, getStoredKey, initialSession, reset, storeKey, submit,
  answer as answerQuestion, type SessionState,
} from "@toolbay/agent";
import { registry } from "@toolbay/engines";
import type { InputFile } from "@toolbay/toolkit";
import { humanBytes, toInputFiles } from "../lib/files.ts";
import { ResultPanel } from "./ResultPanel.tsx";

export function AgentChat() {
  const [session, setSession] = useState<SessionState>(initialSession);
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<InputFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [hasKey, setHasKey] = useState(() => !!getStoredKey());
  const fileRef = useRef<HTMLInputElement>(null);

  const deps = { registry, surface: "web" as const };

  const send = useCallback(async () => {
    if (!input.trim() && files.length === 0) return;
    setBusy(true);
    try {
      setSession(await submit(session, input, files, deps));
      setInput("");
    } finally {
      setBusy(false);
    }
  }, [input, files, session]);

  const reply = useCallback(
    async (value: string) => {
      setBusy(true);
      try {
        setSession(await answerQuestion(session, value, deps));
      } finally {
        setBusy(false);
      }
    },
    [session],
  );

  const execute = useCallback(async () => {
    setBusy(true);
    try {
      setSession(await confirmPlan(session, deps, setSession));
    } finally {
      setBusy(false);
    }
  }, [session]);

  const phase = session.phase;
  const activeAgent = session.agentId ? AGENTS[session.agentId] : null;

  return (
    <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div>
        {session.transcript.length === 0 ? (
          <div>
            <h2 className="t-label">Try asking for</h2>
            <div className="mt-6">
              {AGENT_LIST.filter((a) => a.id !== "scout").map((a) => (
                <div
                  key={a.id}
                  className="rule-b grid gap-x-8 gap-y-3 py-6 first:border-t first:border-rule sm:grid-cols-[8rem_1fr]"
                >
                  <div>
                    <p className="font-medium">{a.name}</p>
                    <p className="t-data mt-0.5 text-ink-faint">{a.domains.join(", ") || "routing"}</p>
                  </div>
                  <ul className="space-y-2">
                    {a.examples.map((ex) => (
                      <li key={ex}>
                        <button
                          type="button"
                          onClick={() => setInput(ex)}
                          className="link text-left text-[0.9375rem]"
                        >
                          {ex}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <ol className="space-y-6">
            {session.transcript.map((entry, i) => {
              const agent = entry.author !== "user" && entry.author !== "system" ? AGENTS[entry.author] : null;
              return (
                <li key={i}>
                  <p
                    className={`t-data ${
                      entry.author === "user"
                        ? "text-ink-faint"
                        : entry.author === "system"
                          ? "text-accent"
                          : "text-accent"
                    }`}
                  >
                    {entry.author === "user" ? "you" : agent ? agent.name : "note"}
                  </p>
                  <p className="measure-wide mt-1.5 whitespace-pre-wrap leading-relaxed">{entry.text}</p>
                </li>
              );
            })}
          </ol>
        )}

        {phase.kind === "clarifying" && (
          <div className="mt-10 border-l-2 border-accent pl-5">
            <p className="text-[1.0625rem] font-medium">{phase.question.prompt}</p>
            {phase.question.because && (
              <p className="measure mt-2 text-[0.875rem] leading-relaxed text-ink-muted">
                {phase.question.because}
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              {phase.question.options.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  disabled={busy}
                  onClick={() => void reply(o.value)}
                  title={o.hint}
                  className={`btn text-[0.875rem] ${o.recommended ? "btn-primary" : "btn-ghost"}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {phase.question.allowFreeText && (
              <form
                className="mt-3 flex max-w-md gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = new FormData(e.currentTarget).get("free");
                  if (typeof value === "string" && value.trim()) void reply(value.trim());
                  e.currentTarget.reset();
                }}
              >
                <input name="free" placeholder="Or type your own answer" className="field" />
                <button type="submit" disabled={busy} className="btn btn-ghost shrink-0">
                  Send
                </button>
              </form>
            )}
            <p className="t-data mt-4 text-ink-faint">question {phase.asked + 1} of at most 4</p>
          </div>
        )}

        {phase.kind === "review" && (
          <div className="mt-10">
            <div className="rule-b-strong flex flex-wrap items-baseline justify-between gap-4 pb-3">
              <h2 className="t-head">The plan</h2>
              <span className="t-data text-ink-faint">
                {phase.plan.source === "model" ? "planned by Claude" : "planned offline"}
              </span>
            </div>
            <ol>
              {phase.plan.steps.map((s, i) => (
                <li key={i} className="rule-b grid grid-cols-[2.5rem_1fr] gap-x-4 py-4">
                  <span className="t-data text-ink-faint">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <span className="block">{s.describe}</span>
                    <span className="t-data mt-0.5 block text-ink-faint">{s.toolId}</span>
                  </span>
                </li>
              ))}
            </ol>
            {phase.plan.assumptions.length > 0 && (
              <div className="mt-6">
                <p className="t-label">What I assumed</p>
                <ul className="mt-3 space-y-1.5">
                  {phase.plan.assumptions.map((a, i) => (
                    <li key={i} className="text-[0.875rem] leading-relaxed text-ink-muted">
                      {a}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" disabled={busy} onClick={() => void execute()} className="btn btn-primary">
                Run it
              </button>
              <button type="button" onClick={() => setSession(reset(session))} className="btn btn-ghost">
                Change something
              </button>
            </div>
          </div>
        )}

        {phase.kind === "running" && (
          <div className="mt-10">
            <div className="flex items-baseline justify-between">
              <span className="t-data">
                step {phase.stepIndex + 1} of {phase.plan.steps.length}
                {phase.label ? ` - ${phase.label}` : ""}
              </span>
              <span className="t-data text-accent">{Math.round(phase.progress * 100)}%</span>
            </div>
            <div className="mt-2.5 h-px w-full bg-rule">
              <div className="h-px bg-accent transition-[width]" style={{ width: `${Math.max(1, phase.progress * 100)}%` }} />
            </div>
          </div>
        )}

        {phase.kind === "done" && (
          <div className="mt-12 space-y-12">
            {phase.outcome.outcomes.map((o, i) => (
              <div key={i}>
                {o.error ? (
                  <div className="border-l-2 border-accent bg-accent-sunk px-5 py-4">
                    <p className="font-medium">{o.toolName} failed</p>
                    <p className="mt-1.5 text-[0.9375rem] text-ink-muted">{o.error}</p>
                  </div>
                ) : (
                  o.result && (
                    <div>
                      <p className="t-label mb-4">
                        step {i + 1} &middot; {o.toolName} &middot; {Math.round(o.durationMs)}ms
                      </p>
                      <ResultPanel result={o.result} />
                    </div>
                  )
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                setSession(initialSession());
                setFiles([]);
              }}
              className="btn btn-ghost"
            >
              Start over
            </button>
          </div>
        )}

        {phase.kind === "error" && (
          <div className="mt-10 border-l-2 border-accent bg-accent-sunk px-5 py-4">
            <p className="text-[0.9375rem]">{phase.message}</p>
          </div>
        )}

        {(phase.kind === "idle" || phase.kind === "done" || phase.kind === "error") && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="rule-t mt-12 pt-6"
          >
            {files.length > 0 && (
              <ul className="mb-4">
                {files.map((f, i) => (
                  <li key={i} className="rule-b flex items-baseline gap-4 py-2 first:border-t first:border-rule">
                    <span className="truncate text-[0.875rem]">{f.name}</span>
                    <span className="t-data ml-auto shrink-0 text-ink-faint">
                      {humanBytes(f.bytes.byteLength)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFiles(files.filter((_, j) => j !== i))}
                      className="t-data shrink-0 text-ink-faint hover:text-accent"
                      aria-label={`Remove ${f.name}`}
                    >
                      remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Strip the GPS data from these photos and resize them to 1600px"
              className="field resize-none"
            />
            <div className="mt-3 flex items-center gap-3">
              <button
                type="submit"
                disabled={busy || (!input.trim() && files.length === 0)}
                className="btn btn-primary"
              >
                {busy ? "Thinking" : "Send"}
              </button>
              <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-ghost">
                Attach files
              </button>
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                onChange={async (e) => {
                  if (e.target.files) setFiles([...files, ...(await toInputFiles(e.target.files))].slice(0, 100));
                  e.target.value = "";
                }}
              />
            </div>
          </form>
        )}
      </div>

      <aside className="space-y-12 lg:sticky lg:top-24 lg:self-start">
        <section>
          <h2 className="t-label">The agents</h2>
          <ul className="mt-4">
            {AGENT_LIST.map((a) => (
              <li key={a.id} className="rule-b py-3 first:border-t first:border-rule">
                <p className={`text-[0.9375rem] font-medium ${activeAgent?.id === a.id ? "text-accent" : ""}`}>
                  {a.name}
                </p>
                <p className="mt-0.5 text-[0.8125rem] leading-relaxed text-ink-muted">{a.role}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="rule-t pt-6">
          <h2 className="t-label">{hasKey ? "Claude planning" : "Offline planning"}</h2>
          <p className="mt-4 text-[0.8125rem] leading-relaxed text-ink-muted">
            {hasKey
              ? "Plans are built by Claude, which handles vaguer requests and better chaining. Your request text and filenames go to Anthropic; file contents never do."
              : "Agents plan with built-in rules, entirely on this device. That works well for clear requests. Add an Anthropic key for vaguer ones."}
          </p>

          {showKey ? (
            <form
              className="mt-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                storeKey(keyInput.trim() || null);
                setHasKey(!!keyInput.trim());
                setKeyInput("");
                setShowKey(false);
              }}
            >
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="sk-ant-..."
                autoComplete="off"
                className="field t-data"
              />
              <p className="text-[0.75rem] leading-relaxed text-ink-faint">
                Held in memory for this tab only &mdash; never written to disk, so a refresh
                clears it. There is no server to send it to.
              </p>
              <div className="flex gap-2">
                <button type="submit" className="btn btn-primary text-[0.875rem]">Save</button>
                <button type="button" onClick={() => setShowKey(false)} className="btn btn-ghost text-[0.875rem]">
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button type="button" onClick={() => setShowKey(true)} className="link mt-4 block text-[0.875rem]">
              {hasKey ? "Change key" : "Add an API key"}
            </button>
          )}

          {hasKey && !showKey && (
            <button
              type="button"
              onClick={() => {
                storeKey(null);
                setHasKey(false);
              }}
              className="link mt-2 block text-[0.875rem]"
            >
              Remove the stored key
            </button>
          )}
        </section>
      </aside>
    </div>
  );
}
