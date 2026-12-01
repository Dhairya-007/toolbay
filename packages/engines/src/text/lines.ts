/** Line-oriented operations: sorting, de-duplicating, find and replace. */

export interface LineOptions {
  trim: boolean;
  dropEmpty: boolean;
  caseSensitive: boolean;
}

export type SortMode = "none" | "alpha" | "alpha-desc" | "length" | "numeric" | "reverse" | "shuffle";

export function processLines(
  input: string,
  opts: LineOptions & { sort: SortMode; dedupe: boolean; numbered: boolean },
): { lines: string[]; removed: number } {
  let lines = input.split("\n");
  const before = lines.length;

  if (opts.trim) lines = lines.map((l) => l.trim());
  if (opts.dropEmpty) lines = lines.filter((l) => l.trim() !== "");

  if (opts.dedupe) {
    const seen = new Set<string>();
    lines = lines.filter((l) => {
      const k = opts.caseSensitive ? l : l.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  const collator = new Intl.Collator("en", { numeric: true, sensitivity: opts.caseSensitive ? "variant" : "base" });
  switch (opts.sort) {
    case "alpha": lines.sort((a, b) => collator.compare(a, b)); break;
    case "alpha-desc": lines.sort((a, b) => collator.compare(b, a)); break;
    case "length": lines.sort((a, b) => a.length - b.length || collator.compare(a, b)); break;
    case "numeric":
      // Sort by the first number found, so "item 10" follows "item 9".
      lines.sort((a, b) => {
        const na = parseFloat(a.replace(/^\D*/, ""));
        const nb = parseFloat(b.replace(/^\D*/, ""));
        if (Number.isNaN(na) && Number.isNaN(nb)) return collator.compare(a, b);
        if (Number.isNaN(na)) return 1;
        if (Number.isNaN(nb)) return -1;
        return na - nb;
      });
      break;
    case "reverse": lines.reverse(); break;
    case "shuffle": {
      // Fisher-Yates with the crypto RNG; Math.random would be fine here but
      // the secure one is free and avoids anyone having to wonder.
      for (let i = lines.length - 1; i > 0; i--) {
        const j = crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1);
        [lines[i], lines[j]] = [lines[j]!, lines[i]!];
      }
      break;
    }
    case "none": break;
  }

  if (opts.numbered) {
    const width = String(lines.length).length;
    lines = lines.map((l, i) => `${String(i + 1).padStart(width, " ")}. ${l}`);
  }

  return { lines, removed: before - lines.length };
}

export interface ReplaceResult {
  output: string;
  count: number;
}

export function findReplace(
  input: string,
  find: string,
  replace: string,
  opts: { regex: boolean; caseSensitive: boolean; wholeWord: boolean },
): ReplaceResult {
  if (!find) throw new Error("Enter something to find.");

  let pattern: string;
  if (opts.regex) {
    pattern = find;
  } else {
    pattern = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (opts.wholeWord) pattern = `\\b${pattern}\\b`;
  }

  let re: RegExp;
  try {
    re = new RegExp(pattern, opts.caseSensitive ? "g" : "gi");
  } catch (e) {
    throw new Error(`That pattern is not valid: ${e instanceof Error ? e.message : String(e)}`);
  }

  let count = 0;
  const output = input.replace(re, (...args) => {
    count++;
    if (!opts.regex) return replace;
    // Support $1..$9 backreferences when a regular expression was used.
    const groups = args.slice(1, -2) as Array<string | undefined>;
    return replace.replace(/\$(\d)/g, (_, d: string) => groups[Number(d) - 1] ?? "");
  });

  return { output, count };
}
