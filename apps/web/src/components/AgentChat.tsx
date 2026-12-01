import { useCallback, useRef, useState } from "react";
import {
  Send, Loader2, CheckCircle2, AlertTriangle, KeyRound, Sparkles, CornerDownLeft, Paperclip, X, Play, RotateCcw, WifiOff,
} from "lucide-react";
import {
  AGENT_LIST, AGENTS, confirm as confirmPlan, getStoredKey, initialSession, reset, storeKey, submit,
  answer as answerQuestion, type SessionState,
} from "@toolbay/agent";
import { registry } from "@toolbay/engines";
import type { InputFile } from "@toolbay/toolkit";
import { humanBytes, toInputFiles } from "../lib/files.ts";
import { ResultPanel } from "./ResultPanel.tsx";

const ACCENT: Record<string, string> = {
  violet: "text-violet-soft border-violet-soft/30 bg-violet-soft/5",
  amber: "text-amber-soft border-amber-soft/30 bg-amber-soft/5",
  sky: "text-sky-soft border-sky-soft/30 bg-sky-soft/5",
  emerald: "text-emerald-soft border-emerald-soft/30 bg-emerald-soft/5",
};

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
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="space-y-5">
        {/* Transcript */}
        {session.transcript.length === 0 ? (
          <div className="rounded-xl border border-ink-800 bg-ink-850/50 p-6">
            <h2 className="font-semibold">Tell an agent what you need</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-300">
              Describe the outcome in plain words and attach your files. The agent will ask about
              anything genuinely ambiguous, show you the plan, and only touch your files once you
              approve it.
            </p>
            <div className="mt-5 space-y-4">
              {AGENT_LIST.filter((a) => a.id !== "scout").map((a) => (
                <div key={a.id}>
                  <p className={`text-xs font-semibold uppercase tracking-wide ${ACCENT[a.accent]!.split(" ")[0]}`}>
                    {a.name}
                  </p>
                  <ul className="mt-1.5 space-y-1.5">
                    {a.examples.map((ex) => (
                      <li key={ex}>
                        <button
                          type="button"
                          onClick={() => setInput(ex)}
                          className="text-left text-sm text-ink-300 underline decoration-ink-700 underline-offset-4 hover:text-accent-400 hover:decoration-accent-400"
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
          <ol className="space-y-3">
            {session.transcript.map((entry, i) => {
              const agent = entry.author !== "user" && entry.author !== "system" ? AGENTS[entry.author] : null;
              return (
                <li
                  key={i}
                  className={`rounded-xl border p-4 text-sm leading-relaxed ${
                    entry.author === "user"
                      ? "ml-auto max-w-[85%] border-ink-700 bg-ink-800"
                      : entry.author === "system"
                        ? "border-amber-500/30 bg-amber-500/5 text-amber-200"
                        : `max-w-[90%] ${agent ? ACCENT[agent.accent] : "border-ink-800 bg-ink-850"}`
                  }`}
                >
                  {agent && <p className="mb-1 text-xs font-semibold uppercase tracking-wide">{agent.name}</p>}
                  <p className="whitespace-pre-wrap text-ink-100">{entry.text}</p>
                </li>
              );
            })}
          </ol>
        )}

        {/* Clarifying question */}
        {phase.kind === "clarifying" && (
          <div className="rounded-xl border border-accent-600/35 bg-accent-600/5 p-5">
            <p className="font-medium">{phase.question.prompt}</p>
            {phase.question.because && (
              <p className="mt-1.5 text-xs leading-relaxed text-ink-300">{phase.question.because}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {phase.question.options.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  disabled={busy}
                  onClick={() => void reply(o.value)}
                  title={o.hint}
                  className={`rounded-lg border px-3 py-2 text-sm transition-colors disabled:opacity-50 ${
                    o.recommended
                      ? "border-accent-500 bg-accent-500/15 text-accent-400"
                      : "border-ink-700 hover:border-ink-600 hover:bg-ink-850"
                  }`}
                >
                  {o.label}
                  {o.recommended && <span className="ml-1.5 text-[0.65rem] uppercase">suggested</span>}
                </button>
              ))}
            </div>
            {phase.question.allowFreeText && (
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = new FormData(e.currentTarget).get("free");
                  if (typeof value === "string" && value.trim()) void reply(value.trim());
                  e.currentTarget.reset();
                }}
              >
                <input
                  name="free"
                  placeholder="Or type your own answer"
                  className="flex-1 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm"
                />
                <button type="submit" disabled={busy} className="rounded-lg border border-ink-700 px-3 py-2 text-sm hover:bg-ink-850">
                  <CornerDownLeft className="h-4 w-4" aria-hidden />
                </button>
              </form>
            )}
            <p className="mt-3 text-[0.7rem] text-ink-400">Question {phase.asked + 1} of at most 4.</p>
          </div>
        )}

        {/* Plan review */}
        {phase.kind === "review" && (
          <div className="rounded-xl border border-ink-700 bg-ink-850 p-5">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold">Here is the plan</h2>
              <span className="rounded-full border border-ink-700 px-2 py-0.5 text-[0.65rem] uppercase tracking-wide text-ink-400">
                {phase.plan.source === "model" ? "planned by Claude" : "planned offline"}
              </span>
            </div>
            <ol className="mt-4 space-y-2">
              {phase.plan.steps.map((s, i) => (
                <li key={i} className="flex gap-3 rounded-lg border border-ink-800 bg-ink-900 p-3 text-sm">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink-700 text-xs font-semibold">
                    {i + 1}
                  </span>
                  <span>
                    {s.describe}
                    <span className="mt-0.5 block font-mono text-[0.7rem] text-ink-400">{s.toolId}</span>
                  </span>
                </li>
              ))}
            </ol>
            {phase.plan.assumptions.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">What I assumed</p>
                <ul className="mt-1.5 list-inside list-disc space-y-1 text-xs leading-relaxed text-ink-300">
                  {phase.plan.assumptions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void execute()}
                className="inline-flex items-center gap-2 rounded-lg bg-accent-500 px-4 py-2.5 font-semibold text-ink-950 hover:bg-accent-400 disabled:opacity-60"
              >
                <Play className="h-4 w-4" aria-hidden />
                Run it
              </button>
              <button
                type="button"
                onClick={() => setSession(reset(session))}
                className="rounded-lg border border-ink-700 px-4 py-2.5 text-sm hover:bg-ink-900"
              >
                Change something
              </button>
            </div>
          </div>
        )}

        {phase.kind === "running" && (
          <div className="rounded-xl border border-ink-800 bg-ink-850 p-5">
            <div className="flex items-center gap-2.5 text-sm">
              <Loader2 className="h-4 w-4 animate-spin text-accent-400" aria-hidden />
              Step {phase.stepIndex + 1} of {phase.plan.steps.length}
              {phase.label && <span className="text-ink-300">- {phase.label}</span>}
              <span className="ml-auto font-mono text-xs text-ink-400">{Math.round(phase.progress * 100)}%</span>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-700">
              <div className="h-full bg-accent-500 transition-[width]" style={{ width: `${Math.max(2, phase.progress * 100)}%` }} />
            </div>
          </div>
        )}

        {phase.kind === "done" && (
          <div className="space-y-4">
            {phase.outcome.outcomes.map((o, i) => (
              <div key={i}>
                {o.error ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/5 p-4 text-sm">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden />
                    <div>
                      <p className="font-medium text-red-200">{o.toolName} failed</p>
                      <p className="mt-1 text-red-200/80">{o.error}</p>
                    </div>
                  </div>
                ) : (
                  o.result && (
                    <div>
                      <p className="mb-2.5 flex items-center gap-2 text-xs uppercase tracking-wide text-ink-400">
                        <CheckCircle2 className="h-3.5 w-3.5 text-accent-400" aria-hidden />
                        Step {i + 1}: {o.toolName}
                        <span className="font-mono normal-case">{Math.round(o.durationMs)}ms</span>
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
              className="inline-flex items-center gap-2 rounded-lg border border-ink-700 px-4 py-2 text-sm hover:bg-ink-850"
            >
              <RotateCcw className="h-4 w-4" aria-hidden />
              Start over
            </button>
          </div>
        )}

        {phase.kind === "error" && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/5 p-4 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden />
            <p className="text-red-200">{phase.message}</p>
          </div>
        )}

        {/* Composer */}
        {(phase.kind === "idle" || phase.kind === "done" || phase.kind === "error") && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="rounded-xl border border-ink-700 bg-ink-850 p-3"
          >
            {files.length > 0 && (
              <ul className="mb-2.5 flex flex-wrap gap-1.5">
                {files.map((f, i) => (
                  <li key={i} className="flex items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-900 px-2 py-1 text-xs">
                    <span className="max-w-[12rem] truncate">{f.name}</span>
                    <span className="font-mono text-ink-400">{humanBytes(f.bytes.byteLength)}</span>
                    <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>
                      <X className="h-3 w-3 text-ink-400 hover:text-ink-100" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="rounded-lg border border-ink-700 p-2.5 text-ink-300 hover:bg-ink-900 hover:text-ink-100"
                aria-label="Attach files"
              >
                <Paperclip className="h-4 w-4" aria-hidden />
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
                className="flex-1 resize-none rounded-lg border border-ink-700 bg-ink-900 px-3 py-2.5 text-sm"
              />
              <button
                type="submit"
                disabled={busy || (!input.trim() && files.length === 0)}
                className="rounded-lg bg-accent-500 p-2.5 text-ink-950 hover:bg-accent-400 disabled:bg-ink-700 disabled:text-ink-400"
                aria-label="Send"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Sidebar */}
      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <div className="rounded-xl border border-ink-800 bg-ink-850/60 p-4">
          <h2 className="text-sm font-semibold">The agents</h2>
          <ul className="mt-3 space-y-2.5">
            {AGENT_LIST.map((a) => (
              <li
                key={a.id}
                className={`rounded-lg border p-2.5 text-xs ${
                  activeAgent?.id === a.id ? ACCENT[a.accent] : "border-ink-800 bg-ink-900 text-ink-300"
                }`}
              >
                <p className="font-semibold">{a.name}</p>
                <p className="mt-0.5 leading-relaxed">{a.role}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-ink-800 bg-ink-850/60 p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            {hasKey ? <Sparkles className="h-4 w-4 text-accent-400" aria-hidden /> : <WifiOff className="h-4 w-4 text-ink-400" aria-hidden />}
            {hasKey ? "Claude planning on" : "Offline planning"}
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-ink-300">
            {hasKey
              ? "Plans are built by Claude, which handles vaguer requests and better chaining. Your request text and filenames are sent to Anthropic; file contents never are."
              : "Agents are planning with built-in rules, entirely on this device. That works well for clear requests. Add an Anthropic key for better handling of vague ones."}
          </p>

          {showKey ? (
            <form
              className="mt-3 space-y-2"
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
                className="w-full rounded-lg border border-ink-700 bg-ink-900 px-2.5 py-2 font-mono text-xs"
              />
              <p className="text-[0.7rem] leading-relaxed text-ink-400">
                Stored only in this browser's local storage. There is no server to send it to.
              </p>
              <div className="flex gap-2">
                <button type="submit" className="flex-1 rounded-lg bg-accent-500 px-3 py-1.5 text-xs font-semibold text-ink-950">
                  Save
                </button>
                <button type="button" onClick={() => setShowKey(false)} className="rounded-lg border border-ink-700 px-3 py-1.5 text-xs">
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowKey(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-ink-700 px-3 py-1.5 text-xs hover:bg-ink-900"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden />
              {hasKey ? "Change or remove key" : "Add an API key"}
            </button>
          )}

          {hasKey && (
            <button
              type="button"
              onClick={() => {
                storeKey(null);
                setHasKey(false);
              }}
              className="mt-2 block text-[0.7rem] text-ink-400 underline hover:text-ink-200"
            >
              Remove the stored key
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
