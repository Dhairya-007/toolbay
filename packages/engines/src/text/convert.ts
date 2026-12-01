/**
 * Conversions between the small formats developers move between daily:
 * number bases, Markdown, cron expressions, dotenv and TypeScript types.
 */

/* ------------------------------------------------------------ number base */

export interface BaseResult {
  decimal: string;
  binary: string;
  octal: string;
  hex: string;
  base36: string;
  bits: number;
  bytes: string;
}

/** Parsed with BigInt so a 64-bit identifier does not lose its low digits. */
export function convertBase(input: string, fromBase: number): BaseResult {
  const cleaned = input.trim().replace(/[\s_,]/g, "").replace(/^0[xbo]/i, "");
  if (!cleaned) throw new Error("Enter a number.");

  const digits = "0123456789abcdefghijklmnopqrstuvwxyz".slice(0, fromBase);
  const negative = cleaned.startsWith("-");
  const body = negative ? cleaned.slice(1) : cleaned;

  let value = 0n;
  for (const ch of body.toLowerCase()) {
    const d = digits.indexOf(ch);
    if (d === -1) {
      throw new Error(`"${ch}" is not a valid digit in base ${fromBase}. Allowed: ${digits}`);
    }
    value = value * BigInt(fromBase) + BigInt(d);
  }
  if (negative) value = -value;

  const abs = value < 0n ? -value : value;
  const bits = abs === 0n ? 1 : abs.toString(2).length;
  const byteString = abs
    .toString(16)
    .padStart(Math.ceil(bits / 8) * 2, "0")
    .replace(/(.{2})/g, "$1 ")
    .trim();

  return {
    decimal: value.toString(10),
    binary: value.toString(2),
    octal: value.toString(8),
    hex: value.toString(16).toUpperCase(),
    base36: value.toString(36),
    bits,
    bytes: byteString,
  };
}

/* ------------------------------------------------------------- Markdown */

/**
 * A small CommonMark subset: headings, emphasis, code, links, images, lists,
 * block quotes, rules and tables.
 *
 * Every piece of text is HTML-escaped before any markup is inserted, so a
 * document containing a script tag renders as text rather than running.
 */
export function markdownToHtml(md: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  // Fenced code first, so nothing inside it is treated as markup.
  const fences: string[] = [];
  let src = md.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang: string, body: string) => {
    fences.push(`<pre><code${lang ? ` class="language-${esc(lang)}"` : ""}>${esc(body)}</code></pre>`);
    return `\u0000FENCE${fences.length - 1}\u0000`;
  });

  const inline = (s: string): string =>
    esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1">')
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" rel="noreferrer noopener">$1</a>')
      .replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
      .replace(/~~([^~]+)~~/g, "<del>$1</del>");

  const out: string[] = [];
  const lines = src.split("\n");
  let i = 0;
  let listType: "ul" | "ol" | null = null;

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  while (i < lines.length) {
    const line = lines[i]!;

    if (/^\u0000FENCE\d+\u0000$/.test(line.trim())) {
      closeList();
      out.push(line.trim());
      i++;
      continue;
    }
    if (!line.trim()) {
      closeList();
      i++;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1]!.length;
      out.push(`<h${level}>${inline(heading[2]!)}</h${level}>`);
      i++;
      continue;
    }

    // Three or more of the same marker, optionally spaced. A backreference
    // inside a character class is not valid, which is why this repeats the
    // group instead.
    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      closeList();
      out.push("<hr>");
      i++;
      continue;
    }

    // Table: a header row followed by a delimiter row of dashes.
    if (line.includes("|") && /^\s*\|?[\s:-]+\|[\s:|-]*$/.test(lines[i + 1] ?? "")) {
      closeList();
      const cells = (r: string) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const body: string[][] = [];
      while (i < lines.length && lines[i]!.includes("|")) {
        body.push(cells(lines[i]!));
        i++;
      }
      out.push(
        "<table><thead><tr>" +
          head.map((h) => `<th>${inline(h)}</th>`).join("") +
          "</tr></thead><tbody>" +
          body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("") +
          "</tbody></table>",
      );
      continue;
    }

    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      closeList();
      out.push(`<blockquote><p>${inline(quote[1]!)}</p></blockquote>`);
      i++;
      continue;
    }

    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      const want = ul ? "ul" : "ol";
      if (listType !== want) {
        closeList();
        out.push(`<${want}>`);
        listType = want;
      }
      out.push(`<li>${inline((ul ?? ol)![1]!)}</li>`);
      i++;
      continue;
    }

    closeList();
    // Join consecutive non-blank lines into one paragraph.
    const para: string[] = [line];
    i++;
    while (i < lines.length && lines[i]!.trim() && !/^(#{1,6}\s|>|\s*[-*+]\s|\s*\d+[.)]\s|\u0000FENCE)/.test(lines[i]!)) {
      para.push(lines[i]!);
      i++;
    }
    out.push(`<p>${inline(para.join(" "))}</p>`);
  }
  closeList();

  return out.join("\n").replace(/\u0000FENCE(\d+)\u0000/g, (_, n: string) => fences[Number(n)]!);
}

/* ----------------------------------------------------------------- cron */

const CRON_NAMES = ["minute", "hour", "day of month", "month", "day of week"];
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const DAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const RANGES: Array<[number, number]> = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 6]];

export interface CronResult {
  fields: Array<{ name: string; raw: string; meaning: string }>;
  description: string;
  nextRuns: string[];
}

/** Expand one field into the set of values it permits. */
function expandField(raw: string, index: number): number[] {
  const [min, max] = RANGES[index]!;
  const out = new Set<number>();

  for (const part of raw.split(",")) {
    const step = /^(.+)\/(\d+)$/.exec(part);
    const body = step ? step[1]! : part;
    const by = step ? Number(step[2]) : 1;
    if (by < 1) throw new Error(`Step must be 1 or more in "${part}".`);

    let lo = min;
    let hi = max;
    if (body !== "*") {
      const range = /^(\d+)-(\d+)$/.exec(body);
      if (range) {
        lo = Number(range[1]);
        hi = Number(range[2]);
      } else if (/^\d+$/.test(body)) {
        lo = hi = Number(body);
      } else {
        // Named months and weekdays.
        const names = index === 3 ? MONTHS : index === 4 ? DAYS : null;
        const n = names?.findIndex((m) => m.toLowerCase() === body.slice(0, 3).toLowerCase()) ?? -1;
        if (n === -1) throw new Error(`"${body}" is not valid for the ${CRON_NAMES[index]} field.`);
        lo = hi = index === 3 ? n + 1 : n;
      }
    }
    if (lo < min || hi > max || lo > hi) {
      throw new Error(`The ${CRON_NAMES[index]} field must be between ${min} and ${max}; got "${part}".`);
    }
    for (let v = lo; v <= hi; v += by) out.add(v);
  }
  return [...out].sort((a, b) => a - b);
}

function describeField(raw: string, index: number, values: number[]): string {
  const [min, max] = RANGES[index]!;
  if (raw === "*") return "every " + CRON_NAMES[index];
  if (values.length === max - min + 1) return "every " + CRON_NAMES[index];
  const step = /^\*\/(\d+)$/.exec(raw);
  if (step) return `every ${step[1]} ${CRON_NAMES[index]}s`;
  const pretty = index === 3 ? values.map((v) => MONTHS[v - 1]!) : index === 4 ? values.map((v) => DAYS[v]!) : values;
  return pretty.length > 6 ? `${pretty.length} values` : pretty.join(", ");
}

export function parseCron(expression: string, count = 5): CronResult {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) {
    throw new Error(
      `A cron expression has five fields (minute hour day month weekday); this has ${parts.length}. ` +
        `Six-field expressions include seconds and are not standard cron.`,
    );
  }

  const sets = parts.map((p, i) => expandField(p, i));
  const fields = parts.map((raw, i) => ({
    name: CRON_NAMES[i]!,
    raw,
    meaning: describeField(raw, i, sets[i]!),
  }));

  // Walk forward a minute at a time. Four years covers every schedule a
  // five-field expression can express, including 29 February.
  const nextRuns: string[] = [];
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  const limit = 366 * 4 * 24 * 60;

  for (let step = 0; step < limit && nextRuns.length < count; step++) {
    if (
      sets[0]!.includes(d.getMinutes()) &&
      sets[1]!.includes(d.getHours()) &&
      sets[3]!.includes(d.getMonth() + 1) &&
      // Cron ORs day-of-month with day-of-week when both are restricted.
      matchesDay(d, sets[2]!, sets[4]!, parts[2]!, parts[4]!)
    ) {
      nextRuns.push(d.toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" }));
    }
    d.setMinutes(d.getMinutes() + 1);
  }

  const description =
    `Runs ${fields[1]!.meaning === "every hour" && fields[0]!.raw !== "*" ? `at minute ${fields[0]!.meaning}` : `${fields[0]!.meaning}, ${fields[1]!.meaning}`}` +
    `, on ${fields[2]!.meaning}, in ${fields[3]!.meaning}, ${fields[4]!.meaning}.`;

  return { fields, description, nextRuns };
}

/**
 * Day matching is the one genuinely surprising rule in cron: when both
 * day-of-month and day-of-week are restricted, the schedule fires if EITHER
 * matches, not both.
 */
function matchesDay(d: Date, dom: number[], dow: number[], domRaw: string, dowRaw: string): boolean {
  const domRestricted = domRaw !== "*";
  const dowRestricted = dowRaw !== "*";
  const domHit = dom.includes(d.getDate());
  const dowHit = dow.includes(d.getDay());
  if (domRestricted && dowRestricted) return domHit || dowHit;
  if (domRestricted) return domHit;
  if (dowRestricted) return dowHit;
  return true;
}

/* --------------------------------------------------------------- dotenv */

export function envToJson(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(t);
    if (!m) continue;
    let v = m[2]!.trim();
    // Strip matching quotes, and honour escapes only inside double quotes.
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      const quote = v[0];
      v = v.slice(1, -1);
      if (quote === '"') v = v.replace(/\\n/g, "\n").replace(/\\"/g, '"');
    } else {
      v = v.replace(/\s+#.*$/, "").trim();
    }
    out[m[1]!] = v;
  }
  if (Object.keys(out).length === 0) throw new Error("No KEY=value lines found.");
  return out;
}

export function jsonToEnv(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Give a JSON object - an array or a bare value has no keys to turn into variables.");
  }
  return Object.entries(value as Record<string, unknown>)
    .map(([k, v]) => {
      const key = k.replace(/[^A-Za-z0-9_]/g, "_").toUpperCase();
      const raw = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
      const needsQuotes = /[\s#"'$`\\]|^$/.test(raw);
      return `${key}=${needsQuotes ? `"${raw.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"` : raw}`;
    })
    .join("\n");
}

/* --------------------------------------------------- JSON to TypeScript */

/** Infer a TypeScript interface from a sample JSON document. */
export function jsonToTypes(value: unknown, rootName = "Root"): string {
  const interfaces: string[] = [];
  const seen = new Map<string, string>();

  const nameFor = (key: string): string => {
    const base = key.replace(/[^A-Za-z0-9]/g, " ").replace(/\s+(.)/g, (_, c: string) => c.toUpperCase());
    const pascal = base.charAt(0).toUpperCase() + base.slice(1);
    return (pascal.endsWith("s") ? pascal.slice(0, -1) : pascal) || "Item";
  };

  const typeOf = (v: unknown, key: string): string => {
    if (v === null) return "null";
    if (Array.isArray(v)) {
      if (v.length === 0) return "unknown[]";
      // Union of the member types, so a mixed array is described honestly.
      const members = [...new Set(v.map((item) => typeOf(item, key)))];
      return members.length === 1 ? `${members[0]}[]` : `(${members.join(" | ")})[]`;
    }
    if (typeof v === "object") {
      const body = Object.entries(v as Record<string, unknown>)
        .map(([k, val]) => {
          const safe = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
          const optional = val === null ? "?" : "";
          return `  ${safe}${optional}: ${typeOf(val, k)};`;
        })
        .join("\n");
      const shape = `{\n${body}\n}`;
      const existing = seen.get(shape);
      if (existing) return existing;

      let name = nameFor(key);
      let n = 2;
      while ([...seen.values()].includes(name)) name = `${nameFor(key)}${n++}`;
      seen.set(shape, name);
      interfaces.push(`export interface ${name} ${shape}`);
      return name;
    }
    return typeof v;
  };

  const root = typeOf(value, rootName);
  if (interfaces.length === 0) return `export type ${rootName} = ${root};`;
  // Deepest first reads better: dependencies appear above their users.
  return interfaces.join("\n\n");
}
