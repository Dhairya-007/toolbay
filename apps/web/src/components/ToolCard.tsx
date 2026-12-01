import { Link } from "react-router-dom";
import { ArrowRight, Zap } from "lucide-react";
import type { Tool } from "@toolbay/toolkit";
import { icon } from "../lib/icons.ts";

const ACCENT: Record<string, string> = {
  image: "text-amber-soft",
  video: "text-sky-soft",
  math: "text-emerald-soft",
  text: "text-violet-soft",
  data: "text-violet-soft",
};

export function ToolCard({ tool }: { tool: Tool }) {
  const Icon = icon(tool.icon);
  return (
    <Link
      to={`/tools/${tool.id}`}
      className="group flex flex-col rounded-xl border border-ink-800 bg-ink-850/60 p-5 transition-all hover:-translate-y-0.5 hover:border-ink-600 hover:bg-ink-850"
    >
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-ink-700 bg-ink-900">
          <Icon className={`h-5 w-5 ${ACCENT[tool.category] ?? "text-ink-200"}`} aria-hidden />
        </span>
        <h3 className="font-semibold leading-tight">{tool.name}</h3>
      </div>
      <p className="mt-3 flex-1 text-sm leading-relaxed text-ink-300">{tool.blurb}</p>
      <div className="mt-4 flex items-center gap-2 text-xs text-ink-400">
        {tool.weight === "heavy" && (
          <span className="inline-flex items-center gap-1 rounded-full border border-ink-700 px-2 py-0.5">
            <Zap className="h-3 w-3" aria-hidden />
            Faster in the app
          </span>
        )}
        <span className="ml-auto inline-flex items-center gap-1 text-accent-400 opacity-0 transition-opacity group-hover:opacity-100">
          Open
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      </div>
    </Link>
  );
}
