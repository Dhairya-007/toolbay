import { Link } from "react-router-dom";
import type { Tool } from "@toolbay/toolkit";

/**
 * A tool in a list, not a card.
 *
 * The catalog was a grid of bordered, tinted, rounded boxes - which is the
 * template look, and also wasteful: 27 cards is a wall of chrome around very
 * little text. A ruled list reads faster, scans like an index, and lets the
 * tool names sit at a size you can actually read.
 */
export function ToolRow({ tool, index }: { tool: Tool; index?: number }) {
  return (
    <Link
      to={`/tools/${tool.id}`}
      className="rule-b group grid grid-cols-[2.5rem_1fr] items-baseline gap-x-4 py-5 transition-colors sm:grid-cols-[3rem_minmax(0,14rem)_1fr_auto] sm:gap-x-8"
    >
      <span className="t-data text-ink-faint">
        {index !== undefined ? String(index + 1).padStart(2, "0") : ""}
      </span>

      <h3 className="text-[1.0625rem] font-medium tracking-[-0.012em] transition-colors group-hover:text-accent">
        {tool.name}
      </h3>

      <p className="col-start-2 mt-1.5 text-[0.9375rem] leading-snug text-ink-muted sm:col-start-3 sm:mt-0">
        {tool.blurb}
      </p>

      <span className="t-data col-start-2 mt-2 text-ink-faint sm:col-start-4 sm:mt-0 sm:text-right">
        {tool.weight === "heavy" ? "faster in app" : tool.category}
      </span>
    </Link>
  );
}
