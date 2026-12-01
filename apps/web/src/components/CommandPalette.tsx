import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { registry } from "@toolbay/engines";
import type { Tool } from "@toolbay/toolkit";

/**
 * Jump to any tool with Cmd+K.
 *
 * At eighty-three tools, browsing is the slow path. Someone who knows they want
 * the JWT decoder should not have to find the right segment first - they
 * should type three letters and press Enter.
 *
 * Deliberately keyboard-first: arrows move, Enter opens, Escape closes, and
 * the list scrolls to follow the selection so the highlighted row is never
 * off-screen.
 */

interface Entry {
  tool: Tool;
  score: number;
}

/**
 * Rank matches so the obvious answer is first.
 *
 * A name that starts with the query beats one that merely contains it, which
 * beats a match found only in the blurb or the agent's verbs. Without the
 * weighting, typing "json" put "JSON to TypeScript" above "JSON Formatter"
 * purely by registration order.
 */
function rank(query: string, tool: Tool): number {
  const q = query.toLowerCase().trim();
  if (!q) return 1;

  const name = tool.name.toLowerCase();
  const id = tool.id.toLowerCase();

  if (name === q || id === q) return 100;
  if (name.startsWith(q) || id.startsWith(q)) return 80;

  // Initials: "jd" should find "JWT Decoder".
  const initials = tool.name.split(/\s+/).map((w) => w[0]?.toLowerCase() ?? "").join("");
  if (initials.startsWith(q)) return 70;

  if (name.includes(q)) return 55;
  if (id.includes(q)) return 50;
  if (tool.category.startsWith(q)) return 40;
  if (tool.agent.verbs.some((v) => v.toLowerCase().includes(q))) return 30;
  if (tool.blurb.toLowerCase().includes(q)) return 20;
  if (tool.tags?.some((t) => t.includes(q))) return 15;

  // Subsequence, so "imgcmp" still finds the Image Compressor.
  let at = 0;
  for (const ch of q) {
    at = name.indexOf(ch, at);
    if (at === -1) return 0;
    at++;
  }
  return 10;
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const navigate = useNavigate();

  const results = useMemo<Entry[]>(() => {
    const scored = registry.tools
      .map((tool) => ({ tool, score: rank(query, tool) }))
      .filter((e) => e.score > 0);
    scored.sort((a, b) => b.score - a.score || a.tool.name.localeCompare(b.tool.name));
    return scored.slice(0, 40);
  }, [query]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(0);
  }, []);

  const choose = useCallback(
    (tool: Tool) => {
      close();
      navigate(`/tools/${tool.id}`);
    },
    [close, navigate],
  );

  // Cmd+K from anywhere, and "/" when not already typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLElement &&
        /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      if (e.key === "/" && !typing && !open) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => setActive(0), [query]);

  // Keep the highlighted row in view when arrowing past the fold.
  useEffect(() => {
    const el = listRef.current?.children[active] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % Math.max(1, results.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % Math.max(1, results.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const picked = results[active];
      if (picked) choose(picked.tool);
    }
  };

  return (
    <div className="palette-backdrop" onClick={close} role="presentation">
      <div
        className="palette"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Find a tool"
      >
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Find a tool..."
          className="palette-input"
          aria-label="Search tools"
          autoComplete="off"
          spellCheck={false}
        />

        {results.length === 0 ? (
          <p className="palette-empty">Nothing matches &ldquo;{query}&rdquo;.</p>
        ) : (
          <ul className="palette-list" ref={listRef} role="listbox">
            {results.map((entry, i) => (
              <li key={entry.tool.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  className={`palette-row ${i === active ? "is-active" : ""}`}
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(entry.tool)}
                >
                  <span className="palette-name">{entry.tool.name}</span>
                  <span className="palette-blurb">{entry.tool.blurb}</span>
                  <span className="t-data palette-cat">{entry.tool.category}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="palette-hint t-data">
          <span>&uarr;&darr; move</span>
          <span>&crarr; open</span>
          <span>esc close</span>
          <span className="ml-auto">{results.length} of {registry.tools.length}</span>
        </div>
      </div>
    </div>
  );
}
