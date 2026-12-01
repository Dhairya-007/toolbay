import type { Category, Surface, Tool } from "./types.ts";

/**
 * A registry is an immutable index over tools. The web app and the desktop app
 * each build one at startup from the same engine package, filtered by surface.
 */
export class Registry {
  private readonly byId: Map<string, Tool>;
  readonly tools: readonly Tool[];

  constructor(tools: readonly Tool[]) {
    const seen = new Map<string, Tool>();
    for (const t of tools) {
      if (seen.has(t.id)) throw new Error(`Duplicate tool id: ${t.id}`);
      seen.set(t.id, t);
    }
    this.byId = seen;
    this.tools = Object.freeze([...tools]);
  }

  get(id: string): Tool | undefined {
    return this.byId.get(id);
  }

  /** Throwing variant, for plan execution where a missing tool is a bug. */
  require(id: string): Tool {
    const t = this.byId.get(id);
    if (!t) throw new Error(`Unknown tool: ${id}`);
    return t;
  }

  forSurface(surface: Surface): Registry {
    return new Registry(this.tools.filter((t) => t.surfaces.includes(surface)));
  }

  byCategory(category: Category): Tool[] {
    return this.tools.filter((t) => t.category === category);
  }

  categories(): Category[] {
    // Explicit order, so the catalogue reads in a deliberate sequence rather
    // than however the tools happen to be registered. Anything not listed here
    // simply would not appear, so a new category must be added.
    const order: Category[] = [
      "image", "video", "audio", "document", "developer", "text", "data", "math",
    ];
    const present = new Set(this.tools.map((t) => t.category));
    return order.filter((c) => present.has(c));
  }

  /**
   * Substring search over name, blurb and the agent verbs. Deliberately not
   * fuzzy: a catalog of this size does not need the false positives.
   */
  search(query: string): Tool[] {
    const q = query.trim().toLowerCase();
    if (!q) return [...this.tools];
    const terms = q.split(/\s+/);
    const scored: Array<{ tool: Tool; score: number }> = [];
    for (const t of this.tools) {
      const name = t.name.toLowerCase();
      const hay = `${name} ${t.blurb} ${t.agent.verbs.join(" ")} ${t.category}`.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (name.startsWith(term)) score += 4;
        else if (name.includes(term)) score += 3;
        else if (hay.includes(term)) score += 1;
      }
      if (score > 0) scored.push({ tool: t, score });
    }
    return scored.sort((a, b) => b.score - a.score).map((s) => s.tool);
  }

  /** Tools that can consume a given MIME type. Used by the agent planner. */
  accepting(mime: string): Tool[] {
    return this.tools.filter((t) =>
      t.agent.consumes.some((c) => (c === "" ? false : mime.startsWith(c))),
    );
  }
}
