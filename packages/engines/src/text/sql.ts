/**
 * A SQL formatter: tokenize, then lay out.
 *
 * Deliberately not a parser. SQL's grammar differs between every engine, and a
 * parser that does not know which dialect it is reading will reject valid
 * queries - which is a far worse failure for a formatter than laying something
 * out imperfectly. Tokenizing handles the parts that matter for layout
 * (strings, comments and quoted identifiers must not be touched) while leaving
 * the statement's meaning alone.
 *
 * What this means in practice: the output is always the same tokens in the same
 * order, only the whitespace differs. It cannot change what a query does.
 */

export type SqlCase = "upper" | "lower" | "keep";

export interface SqlFormatOptions {
  readonly indent?: number;
  readonly keywordCase?: SqlCase;
  /** Put each item of a select list or VALUES row on its own line. */
  readonly breakLists?: boolean;
}

type Kind =
  | "word"
  | "string"
  | "number"
  | "comment"
  | "punct"
  | "operator";

interface Token {
  kind: Kind;
  text: string;
  /** Uppercase form, for keyword comparison. */
  upper: string;
}

/** Keywords that start a clause and so begin a new line at the base indent. */
const CLAUSE = new Set([
  "SELECT", "FROM", "WHERE", "HAVING", "LIMIT", "OFFSET", "FETCH",
  "UNION", "INTERSECT", "EXCEPT", "VALUES", "SET", "RETURNING",
  "INSERT", "UPDATE", "DELETE", "WITH", "WINDOW",
]);

/** Two-word clause openers, matched as a pair so they stay together. */
const CLAUSE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["GROUP", "BY"],
  ["ORDER", "BY"],
  ["PARTITION", "BY"],
  ["INSERT", "INTO"],
  ["DELETE", "FROM"],
];

/** Join keywords, which begin a line but read better slightly indented. */
const JOIN = new Set(["JOIN", "INNER", "LEFT", "RIGHT", "FULL", "CROSS", "NATURAL", "STRAIGHT_JOIN"]);

/** Boolean connectors, which begin a line indented under their clause. */
const CONNECTOR = new Set(["AND", "OR"]);

const KEYWORDS = new Set([
  ...CLAUSE, ...JOIN, ...CONNECTOR,
  "AS", "ON", "USING", "BY", "INTO", "DISTINCT", "ALL", "ASC", "DESC",
  "CASE", "WHEN", "THEN", "ELSE", "END", "IN", "IS", "NULL", "NOT", "LIKE",
  "ILIKE", "BETWEEN", "EXISTS", "ANY", "SOME", "CAST", "COALESCE",
  "INNER", "OUTER", "TRUE", "FALSE", "CREATE", "TABLE", "VIEW", "INDEX",
  "ALTER", "DROP", "ADD", "COLUMN", "PRIMARY", "KEY", "FOREIGN", "REFERENCES",
  "UNIQUE", "DEFAULT", "CHECK", "CONSTRAINT", "CASCADE", "RESTRICT",
  "AUTOINCREMENT", "SERIAL", "RETURNING", "OVER", "FILTER", "WITHIN",
  "ROWS", "RANGE", "UNBOUNDED", "PRECEDING", "FOLLOWING", "CURRENT", "ROW",
  "LATERAL", "RECURSIVE", "NULLS", "FIRST", "LAST", "ONLY", "TIES",
  // The first words of the two-word clause openers. Without these, `group`
  // and `order` are not recognised as keywords and keep their input casing,
  // so `group by` formats as `group BY`.
  "GROUP", "ORDER", "PARTITION",
]);

/**
 * Keywords that are also function names.
 *
 * `COALESCE(a, b)` is a call and takes no space before its parenthesis, while
 * `IN (1, 2)` and `VALUES (1, 2)` are not. Without this distinction every
 * keyword gets the space and `COALESCE (a, b)` comes out looking wrong.
 */
const KEYWORD_FUNCTIONS = new Set(["COALESCE", "CAST", "COUNT", "SUM", "MIN", "MAX", "AVG", "NULLIF"]);

const OPERATOR_CHARS = new Set(["=", "<", ">", "!", "+", "-", "*", "/", "%", "|", "&", "^", "~"]);

/**
 * Splits SQL into tokens.
 *
 * Quoted things are single tokens so their contents are never reformatted: a
 * string literal containing the word `select` must survive untouched.
 */
export function tokenizeSql(sql: string): Token[] {
  const out: Token[] = [];
  const n = sql.length;
  let i = 0;

  const push = (kind: Kind, text: string) => out.push({ kind, text, upper: text.toUpperCase() });

  while (i < n) {
    const ch = sql[i]!;

    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i++;
      continue;
    }

    // -- line comment
    if (ch === "-" && sql[i + 1] === "-") {
      const end = sql.indexOf("\n", i);
      push("comment", sql.slice(i, end < 0 ? n : end));
      i = end < 0 ? n : end;
      continue;
    }

    // /* block comment */ - not nested, which is the common dialect behaviour
    if (ch === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      push("comment", sql.slice(i, end < 0 ? n : end + 2));
      i = end < 0 ? n : end + 2;
      continue;
    }

    // 'string', with '' as an escaped quote
    if (ch === "'") {
      let j = i + 1;
      while (j < n) {
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") j += 2;
          else break;
        } else if (sql[j] === "\\" && sql[j + 1] === "'") {
          j += 2;
        } else {
          j++;
        }
      }
      push("string", sql.slice(i, Math.min(j + 1, n)));
      i = j + 1;
      continue;
    }

    // "identifier", `identifier`, [identifier]
    if (ch === '"' || ch === "`" || ch === "[") {
      const close = ch === "[" ? "]" : ch;
      let j = i + 1;
      while (j < n && sql[j] !== close) j++;
      push("string", sql.slice(i, Math.min(j + 1, n)));
      i = j + 1;
      continue;
    }

    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(sql[i + 1] ?? ""))) {
      let j = i;
      while (j < n && /[0-9.eE]/.test(sql[j]!)) {
        // An exponent's sign is part of the number.
        if ((sql[j] === "e" || sql[j] === "E") && (sql[j + 1] === "+" || sql[j + 1] === "-")) j++;
        j++;
      }
      push("number", sql.slice(i, j));
      i = j;
      continue;
    }

    // An identifier may carry a leading $ or @ for a parameter or variable.
    if (/[A-Za-z_$@:#]/.test(ch)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_$@:#]/.test(sql[j]!)) j++;
      push("word", sql.slice(i, j));
      i = j;
      continue;
    }

    if (OPERATOR_CHARS.has(ch)) {
      let j = i;
      while (j < n && OPERATOR_CHARS.has(sql[j]!)) j++;
      push("operator", sql.slice(i, j));
      i = j;
      continue;
    }

    push("punct", ch);
    i++;
  }

  return out;
}

const isKeyword = (t: Token): boolean => t.kind === "word" && KEYWORDS.has(t.upper);

function applyCase(t: Token, mode: SqlCase): string {
  if (mode === "keep" || !isKeyword(t)) return t.text;
  return mode === "upper" ? t.upper : t.text.toLowerCase();
}

export function formatSql(sql: string, options: SqlFormatOptions = {}): string {
  const step = Math.max(1, Math.min(8, options.indent ?? 2));
  const keywordCase = options.keywordCase ?? "upper";
  const breakLists = options.breakLists ?? true;

  const tokens = tokenizeSql(sql);
  if (tokens.length === 0) return "";

  const lines: string[] = [];
  let current = "";
  let depth = 0;
  /** Extra indent for continuation lines inside a clause. */
  let clauseDepth = 0;
  /** Indent of the line being built, applied lazily on the first token. */
  let lineIndent = 0;

  const flush = () => {
    if (current.trim() !== "") lines.push(current.replace(/\s+$/, ""));
    current = "";
  };

  // Indent is applied when the first token lands rather than up front, so a
  // line that was flushed early - which is what a `--` comment forces - picks
  // its indentation back up instead of resuming at column zero.
  const startLine = (extra = 0) => {
    flush();
    lineIndent = (depth + extra) * step;
  };

  /**
   * Whether a space belongs between two tokens.
   *
   * One rule rather than a decision at each call site, which is where the
   * stray space in `count( o.id)` came from.
   */
  const needsSpace = (prev: Token | undefined, t: Token): boolean => {
    if (!prev) return false;
    if (prev.kind === "punct" && (prev.text === "(" || prev.text === ".")) return false;
    if (t.kind === "punct" && (t.text === ")" || t.text === "," || t.text === ";" || t.text === ".")) {
      return false;
    }
    return true;
  };

  const append = (text: string, spaceBefore = true) => {
    if (current === "") current = " ".repeat(lineIndent) + text;
    else current += (spaceBefore ? " " : "") + text;
  };

  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k]!;
    const prev = tokens[k - 1];
    const next = tokens[k + 1];
    const text = applyCase(t, keywordCase);

    if (t.kind === "comment") {
      const isLineComment = !t.text.startsWith("/*");

      if (prev && isLineComment) append(text);
      else if (isLineComment) {
        startLine(clauseDepth);
        append(text);
      } else {
        append(text, needsSpace(prev, t));
      }

      // A `--` comment runs to end of line, so anything emitted after it on
      // the same line would be commented out. Formatting must never change
      // what a query does, and this is the one way this formatter could.
      if (isLineComment) flush();
      continue;
    }

    if (t.kind === "punct") {
      if (t.text === "(") {
        // No space after a function name: `count(x)`, not `count (x)`. A
        // keyword is not a function, so `FROM (`, `VALUES (` and `IN (` keep
        // their space.
        const isCall =
          prev !== undefined &&
          ((prev.kind === "word" && (!isKeyword(prev) || KEYWORD_FUNCTIONS.has(prev.upper))) ||
            prev.text === ")");
        append("(", !isCall && needsSpace(prev, t));
        depth++;
        continue;
      }
      if (t.text === ")") {
        depth = Math.max(0, depth - 1);
        if (current === "") lineIndent = depth * step;
        append(")", false);
        continue;
      }
      if (t.text === ",") {
        append(",", false);
        // Only at clause level. Breaking inside a function call turns
        // `coalesce(a, b)` into three lines for no benefit.
        //
        // One level in, which puts a continued select list at the same indent
        // as a continued WHERE clause - the convention every SQL style guide
        // uses. Two levels looked arbitrary at indent 4.
        if (breakLists && depth === 0) startLine(clauseDepth);
        continue;
      }
      if (t.text === ";") {
        append(";", false);
        flush();
        depth = 0;
        clauseDepth = 0;
        continue;
      }
      append(t.text, needsSpace(prev, t));
      continue;
    }

    if (t.kind === "word") {
      // Two-word clause openers are emitted together.
      const pair = next
        ? CLAUSE_PAIRS.find(([a, b]) => a === t.upper && b === next.upper)
        : undefined;
      if (pair) {
        startLine();
        append(`${text} ${applyCase(next!, keywordCase)}`);
        clauseDepth = 1;
        k++;
        continue;
      }

      if (CLAUSE.has(t.upper)) {
        startLine();
        append(text);
        clauseDepth = 1;
        continue;
      }

      if (JOIN.has(t.upper)) {
        // Only break on the first word of a join phrase; LEFT OUTER JOIN is
        // one line.
        if (!prev || !JOIN.has(prev.upper)) startLine();
        append(text);
        clauseDepth = 1;
        continue;
      }

      if (CONNECTOR.has(t.upper)) {
        startLine(clauseDepth);
        append(text);
        continue;
      }

      if (t.upper === "ON" || t.upper === "USING") {
        startLine(clauseDepth);
        append(text);
        continue;
      }

      if (t.upper === "WHEN" || t.upper === "ELSE") {
        startLine(clauseDepth + 1);
        append(text);
        continue;
      }
      if (t.upper === "END") {
        startLine(clauseDepth);
        append(text);
        continue;
      }

      // A dotted name must not be split: schema.table reads as one thing.
      append(text, needsSpace(prev, t));
      continue;
    }

    // Numbers, strings and operators.
    append(text, needsSpace(prev, t));
  }

  flush();
  return lines.join("\n");
}
