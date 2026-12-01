/**
 * Everyday text operations: case conversion, slugs, statistics, diffing,
 * regex testing and filler text.
 */

/* -------------------------------------------------------------- case */

/** Split on every boundary a human might mean: spaces, punctuation, camelCase. */
function words(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

export type CaseStyle =
  | "lower" | "upper" | "title" | "sentence"
  | "camel" | "pascal" | "snake" | "kebab" | "constant" | "dot" | "alternating";

export function convertCase(input: string, style: CaseStyle): string {
  const w = words(input);
  const lower = w.map((x) => x.toLowerCase());

  switch (style) {
    case "lower": return input.toLowerCase();
    case "upper": return input.toUpperCase();
    case "title":
      // Minor words stay lowercase unless they open or close the title.
      return lower
        .map((x, i) =>
          i > 0 && i < lower.length - 1 && MINOR.has(x) ? x : x.charAt(0).toUpperCase() + x.slice(1),
        )
        .join(" ");
    case "sentence": {
      const s = input.toLowerCase().trim();
      // Capitalise after each sentence-ending mark, not just the first letter.
      return s.replace(/(^\s*\w)|([.!?]\s+\w)/g, (m) => m.toUpperCase());
    }
    case "camel": return lower.map((x, i) => (i === 0 ? x : x.charAt(0).toUpperCase() + x.slice(1))).join("");
    case "pascal": return lower.map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join("");
    case "snake": return lower.join("_");
    case "kebab": return lower.join("-");
    case "constant": return lower.join("_").toUpperCase();
    case "dot": return lower.join(".");
    case "alternating":
      return Array.from(input)
        .map((c, i) => (i % 2 === 0 ? c.toLowerCase() : c.toUpperCase()))
        .join("");
  }
}

const MINOR = new Set([
  "a", "an", "and", "as", "at", "but", "by", "for", "if", "in", "nor", "of",
  "on", "or", "per", "so", "the", "to", "up", "via", "vs", "yet",
]);

/**
 * URL slug. Normalises to NFD first so accented letters decompose and their
 * combining marks can be stripped - otherwise "café" becomes "caf".
 */
export function slugify(input: string, separator = "-"): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, separator)
    .replace(new RegExp(`^${separator}+|${separator}+$`, "g"), "");
}

/* -------------------------------------------------------------- stats */

export interface TextStats {
  characters: number;
  charactersNoSpaces: number;
  words: number;
  sentences: number;
  paragraphs: number;
  lines: number;
  readingTime: string;
  speakingTime: string;
  longestWord: string;
  averageWordLength: number;
  uniqueWords: number;
}

export function textStats(input: string): TextStats {
  // Count by grapheme where supported: an emoji is one character to a reader,
  // even though it is several UTF-16 code units.
  const chars = countGraphemes(input);
  const wordList = input.trim() ? input.trim().split(/\s+/) : [];
  const sentences = (input.match(/[^.!?]+[.!?]+/g) ?? []).length || (input.trim() ? 1 : 0);
  const paragraphs = input.split(/\n\s*\n/).filter((p) => p.trim()).length;
  const longest = wordList.reduce((a, b) => (b.replace(/\W/g, "").length > a.length ? b.replace(/\W/g, "") : a), "");

  const minutes = (n: number, wpm: number) => {
    const m = n / wpm;
    if (m < 1) return `${Math.max(1, Math.round(m * 60))} sec`;
    return `${Math.round(m)} min`;
  };

  return {
    characters: chars,
    charactersNoSpaces: countGraphemes(input.replace(/\s/g, "")),
    words: wordList.length,
    sentences,
    paragraphs,
    lines: input ? input.split("\n").length : 0,
    readingTime: minutes(wordList.length, 238),   // mean adult silent reading
    speakingTime: minutes(wordList.length, 130),  // mean presentation pace
    longestWord: longest,
    averageWordLength: wordList.length
      ? Number((wordList.reduce((a, w) => a + w.replace(/\W/g, "").length, 0) / wordList.length).toFixed(1))
      : 0,
    uniqueWords: new Set(wordList.map((w) => w.toLowerCase().replace(/\W/g, "")).filter(Boolean)).size,
  };
}

function countGraphemes(s: string): number {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new (Intl as unknown as { Segmenter: new (l: string, o: object) => { segment: (s: string) => Iterable<unknown> } })
      .Segmenter("en", { granularity: "grapheme" });
    let n = 0;
    for (const _ of seg.segment(s)) n++;
    return n;
  }
  return Array.from(s).length;
}

/* --------------------------------------------------------------- diff */

export interface DiffLine {
  type: "same" | "added" | "removed";
  text: string;
  leftNo: number | null;
  rightNo: number | null;
}

/**
 * Line diff via the longest common subsequence.
 *
 * O(n*m) in memory, which is fine for the sizes a paste-in-a-box tool sees and
 * produces a genuinely minimal diff - a greedy line-by-line comparison reports
 * everything after a single inserted line as changed.
 */
export function diffLines(left: string, right: string): { lines: DiffLine[]; added: number; removed: number } {
  const a = left.split("\n");
  const b = right.split("\n");

  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }

  const lines: DiffLine[] = [];
  let i = 0, j = 0, added = 0, removed = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      lines.push({ type: "same", text: a[i]!, leftNo: i + 1, rightNo: j + 1 });
      i++; j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      lines.push({ type: "removed", text: a[i]!, leftNo: i + 1, rightNo: null });
      removed++; i++;
    } else {
      lines.push({ type: "added", text: b[j]!, leftNo: null, rightNo: j + 1 });
      added++; j++;
    }
  }
  while (i < a.length) { lines.push({ type: "removed", text: a[i]!, leftNo: i + 1, rightNo: null }); removed++; i++; }
  while (j < b.length) { lines.push({ type: "added", text: b[j]!, leftNo: null, rightNo: j + 1 }); added++; j++; }

  return { lines, added, removed };
}

/* -------------------------------------------------------------- regex */

export interface RegexMatch {
  index: number;
  match: string;
  groups: string[];
  named: Record<string, string>;
}

export function testRegex(pattern: string, flags: string, subject: string, limit = 500): RegexMatch[] {
  let re: RegExp;
  try {
    // Always global: without it, matchAll throws and exec loops forever.
    re = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
  } catch (e) {
    throw new Error(`That pattern is not valid: ${e instanceof Error ? e.message : String(e)}`);
  }

  const out: RegexMatch[] = [];
  let guard = 0;
  for (const m of subject.matchAll(re)) {
    out.push({
      index: m.index ?? 0,
      match: m[0],
      groups: m.slice(1).map((g) => g ?? ""),
      named: { ...(m.groups ?? {}) } as Record<string, string>,
    });
    // A pattern that can match empty advances by zero; matchAll handles the
    // step, but a runaway pattern should still not hang the tab.
    if (++guard >= limit) break;
  }
  return out;
}

/* -------------------------------------------------------------- lorem */

const LOREM = (
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor " +
  "incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud " +
  "exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure " +
  "in reprehenderit voluptate velit esse cillum eu fugiat nulla pariatur excepteur " +
  "sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum"
).split(" ");

export function lorem(count: number, unit: "words" | "sentences" | "paragraphs", startClassic: boolean): string {
  let seed = 1;
  // Deterministic, so the same request gives the same text rather than
  // reshuffling under you every keystroke.
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const word = () => LOREM[Math.floor(rand() * LOREM.length)]!;

  const sentence = () => {
    const n = 8 + Math.floor(rand() * 12);
    const s = Array.from({ length: n }, word).join(" ");
    return s.charAt(0).toUpperCase() + s.slice(1) + ".";
  };

  if (unit === "words") {
    const w = Array.from({ length: count }, word);
    if (startClassic) w.splice(0, Math.min(2, w.length), "lorem", "ipsum");
    return w.join(" ");
  }

  const make = (n: number) => Array.from({ length: n }, sentence).join(" ");
  const text =
    unit === "sentences"
      ? make(count)
      : Array.from({ length: count }, () => make(3 + Math.floor(rand() * 3))).join("\n\n");

  return startClassic ? text.replace(/^\S+ \S+/, "Lorem ipsum") : text;
}
